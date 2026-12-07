//! Session engine: the single source of truth for the session lifecycle.
//!
//! * State manager: `Idle -> Active <-> Paused -> Finished`, enforced by [`transition`].
//! * Timer manager: time is never counted down tick by tick. While running, the
//!   engine measures focused time with a monotonic clock (`Instant`) and persists
//!   wall-clock timestamps (`deadline_at`, `pause_until`) for recovery.
//! * Policy: after every transition the engine derives a [`Policy`] and applies it
//!   (screen lock, AI blocking); other components never decide this themselves.

use crate::db::{Db, Session};
use serde::Serialize;
use serde_json::json;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

pub const MIN_MINUTES: i64 = 1;
pub const MAX_MINUTES: i64 = 12 * 60;
pub const MAX_PAUSE_MINUTES: i64 = 120;
/// The halfway break prompt is only offered for sessions at least this long.
const MIDPOINT_MIN_PLANNED_MS: i64 = 30 * 60_000;

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Idle,
    Active,
    Paused,
    Finished,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Trigger {
    Start,
    Pause,
    Resume,
    Expire,
    End,
}

/// Allowed transitions. Anything else is rejected.
pub fn transition(from: Phase, trigger: Trigger) -> Result<Phase, String> {
    use Phase::*;
    use Trigger::*;
    match (from, trigger) {
        (Idle | Finished, Start) => Ok(Active),
        (Active, Pause) => Ok(Paused),
        (Paused, Resume) => Ok(Active),
        (Active, Expire) => Ok(Finished),
        (Active | Paused, End) => Ok(Finished),
        _ => Err(format!("Can't {trigger:?} a session that is {from:?}")),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Policy {
    /// Fullscreen, on top, keyboard grabbed.
    pub lock_screen: bool,
    /// AI destinations blocked in the research browser.
    pub block_ai: bool,
}

pub fn policy_for(phase: Phase, lockdown: bool) -> Policy {
    match phase {
        Phase::Active => Policy { lock_screen: lockdown, block_ai: true },
        // A break releases the screen but the research browser stays AI-free.
        Phase::Paused => Policy { lock_screen: false, block_ai: true },
        Phase::Idle | Phase::Finished => Policy { lock_screen: false, block_ai: false },
    }
}

enum Run {
    Active { since: Instant },
    Paused { since: Instant, since_wall: i64, len_ms: i64 },
}

struct Live {
    id: String,
    planned_ms: i64,
    lockdown: bool,
    /// Focused time accumulated before the current active span.
    active_before_ms: i64,
    run: Run,
    midpoint_done: bool,
    away_since: Option<i64>,
}

fn ms_since(t: Instant, now: Instant) -> i64 {
    now.saturating_duration_since(t).as_millis() as i64
}

impl Live {
    fn active_ms(&self, now: Instant) -> i64 {
        let running = match self.run {
            Run::Active { since } => ms_since(since, now),
            Run::Paused { .. } => 0,
        };
        (self.active_before_ms + running).min(self.planned_ms)
    }
    fn remaining_ms(&self, now: Instant) -> i64 {
        (self.planned_ms - self.active_ms(now)).max(0)
    }
    fn pause_remaining_ms(&self, now: Instant) -> i64 {
        match self.run {
            Run::Paused { since, len_ms, .. } => (len_ms - ms_since(since, now)).max(0),
            Run::Active { .. } => 0,
        }
    }
    fn phase(&self) -> Phase {
        match self.run {
            Run::Active { .. } => Phase::Active,
            Run::Paused { .. } => Phase::Paused,
        }
    }
}

#[derive(Default)]
struct Inner {
    live: Option<Live>,
    /// The most recently finished session, until a new one starts.
    finished: Option<String>,
}

impl Inner {
    fn phase(&self) -> Phase {
        match (&self.live, &self.finished) {
            (Some(l), _) => l.phase(),
            (None, Some(_)) => Phase::Finished,
            (None, None) => Phase::Idle,
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub phase: Phase,
    pub session: Option<Session>,
    pub finished_id: Option<String>,
    pub remaining_ms: i64,
    pub active_ms: i64,
    pub pause_remaining_ms: i64,
    pub policy: Policy,
}

pub struct Engine {
    db: Arc<Db>,
    inner: Mutex<Inner>,
    app: OnceLock<AppHandle>,
    block_ai: AtomicBool,
}

type R<T> = Result<T, String>;

impl Engine {
    pub fn new(db: Arc<Db>) -> Engine {
        Engine { db, inner: Mutex::new(Inner::default()), app: OnceLock::new(), block_ai: AtomicBool::new(false) }
    }

    pub fn attach(&self, app: AppHandle) {
        let _ = self.app.set(app);
    }

    /// Fast check used by the browser's navigation handler.
    pub fn blocks_ai(&self) -> bool {
        self.block_ai.load(Ordering::Relaxed)
    }

    fn event(&self, session_id: &str, kind: &str, at: i64, meta: serde_json::Value) -> R<()> {
        let device = self.db.device_id.clone();
        self.db.tx(|tx| Db::insert_event(tx, &device, session_id, kind, at, &meta))
    }

    // ---------- recovery ----------

    /// Rebuild runtime state from the database after a launch.
    pub fn restore(&self) -> R<()> {
        let Some(s) = self.db.live_session()? else { return Ok(()) };
        let now = now_ms();
        let mut inner = self.inner.lock().unwrap();
        let midpoint_done = self.db.has_event(&s.id, "midpoint_prompt")?;
        let make_live = |active_before_ms: i64, run: Run| Live {
            id: s.id.clone(),
            planned_ms: s.planned_ms,
            lockdown: s.lockdown,
            active_before_ms,
            run,
            midpoint_done,
            away_since: None,
        };

        match s.status.as_str() {
            "active" => {
                let deadline = s.deadline_at.unwrap_or(s.started_at + s.planned_ms);
                if now >= deadline {
                    self.finish_row(&s.id, "completed", deadline, s.planned_ms, 0)?;
                    inner.finished = Some(s.id.clone());
                } else {
                    let active_before = (s.planned_ms - (deadline - now)).clamp(0, s.planned_ms);
                    inner.live = Some(make_live(active_before, Run::Active { since: Instant::now() }));
                    self.event(&s.id, "recovered", now, json!({ "status": "active" }))?;
                }
            }
            _ => {
                let remaining = s.remaining_ms.unwrap_or(s.planned_ms - s.active_ms).max(0);
                let paused_at = s.paused_at.unwrap_or(now);
                let until = s.pause_until.unwrap_or(now);
                if now < until {
                    inner.live = Some(make_live(
                        s.planned_ms - remaining,
                        Run::Paused { since: Instant::now(), since_wall: paused_at, len_ms: until - now },
                    ));
                    self.event(&s.id, "recovered", now, json!({ "status": "paused" }))?;
                } else {
                    // The break ended while the app was closed: it resumed at `until`.
                    let deadline = until + remaining;
                    let paused_for = (until - paused_at).max(0);
                    if now >= deadline {
                        self.finish_row(&s.id, "completed", deadline, s.planned_ms, paused_for)?;
                        inner.finished = Some(s.id.clone());
                    } else {
                        self.db.tx(|tx| {
                            tx.execute(
                                "UPDATE sessions SET status = 'active', deadline_at = ?2, remaining_ms = NULL,
                                   paused_at = NULL, pause_until = NULL, paused_ms = paused_ms + ?3,
                                   updated_at = ?4, version = version + 1 WHERE id = ?1",
                                rusqlite::params![s.id, deadline, paused_for, now],
                            )?;
                            Db::insert_event(tx, &self.db.device_id, &s.id, "resumed", until,
                                &json!({ "early": false, "pausedMs": paused_for }))
                        })?;
                        let active_before = (s.planned_ms - (deadline - now)).clamp(0, s.planned_ms);
                        inner.live = Some(make_live(active_before, Run::Active { since: Instant::now() }));
                    }
                }
            }
        }
        Ok(())
    }

    // ---------- transitions ----------

    pub fn start(&self, minutes: i64, goal: String, lockdown: bool) -> R<Snapshot> {
        if !(MIN_MINUTES..=MAX_MINUTES).contains(&minutes) {
            return Err(format!("Duration must be between {MIN_MINUTES} minute and {} hours", MAX_MINUTES / 60));
        }
        {
            let mut inner = self.inner.lock().unwrap();
            transition(inner.phase(), Trigger::Start)?;
            let now = now_ms();
            let planned_ms = minutes * 60_000;
            let id = crate::db::new_id();
            let goal = goal.trim().to_string();
            self.db.tx(|tx| {
                tx.execute(
                    "INSERT INTO sessions (id, status, started_at, planned_ms, deadline_at, lockdown, goal,
                       device_id, created_at, updated_at)
                     VALUES (?1, 'active', ?2, ?3, ?4, ?5, ?6, ?7, ?2, ?2)",
                    rusqlite::params![id, now, planned_ms, now + planned_ms, lockdown, goal, self.db.device_id],
                )?;
                Db::insert_event(tx, &self.db.device_id, &id, "started", now,
                    &json!({ "plannedMs": planned_ms, "lockdown": lockdown }))
            })?;
            inner.live = Some(Live {
                id,
                planned_ms,
                lockdown,
                active_before_ms: 0,
                run: Run::Active { since: Instant::now() },
                midpoint_done: false,
                away_since: None,
            });
            inner.finished = None;
        }
        self.after_transition();
        Ok(self.snapshot())
    }

    pub fn pause(&self, minutes: i64) -> R<Snapshot> {
        if !(1..=MAX_PAUSE_MINUTES).contains(&minutes) {
            return Err(format!("A break can be 1 to {MAX_PAUSE_MINUTES} minutes"));
        }
        {
            let mut inner = self.inner.lock().unwrap();
            transition(inner.phase(), Trigger::Pause)?;
            let live = inner.live.as_mut().unwrap();
            let now_i = Instant::now();
            let now = now_ms();
            let active = live.active_ms(now_i);
            let remaining = live.planned_ms - active;
            if remaining <= 1_000 {
                return Err("The session is about to finish".into());
            }
            let len_ms = minutes * 60_000;
            self.db.tx(|tx| {
                tx.execute(
                    "UPDATE sessions SET status = 'paused', active_ms = ?2, remaining_ms = ?3, deadline_at = NULL,
                       paused_at = ?4, pause_until = ?5, pause_count = pause_count + 1,
                       updated_at = ?4, version = version + 1 WHERE id = ?1",
                    rusqlite::params![live.id, active, remaining, now, now + len_ms],
                )?;
                Db::insert_event(tx, &self.db.device_id, &live.id, "paused", now,
                    &json!({ "minutes": minutes, "remainingMs": remaining }))
            })?;
            live.active_before_ms = active;
            live.run = Run::Paused { since: now_i, since_wall: now, len_ms };
            live.away_since = None;
        }
        self.after_transition();
        Ok(self.snapshot())
    }

    pub fn resume(&self) -> R<Snapshot> {
        {
            let mut inner = self.inner.lock().unwrap();
            self.do_resume(&mut inner, true)?;
        }
        self.after_transition();
        Ok(self.snapshot())
    }

    fn do_resume(&self, inner: &mut Inner, early: bool) -> R<()> {
        transition(inner.phase(), Trigger::Resume)?;
        let live = inner.live.as_mut().unwrap();
        let Run::Paused { since_wall, .. } = live.run else { unreachable!() };
        let now = now_ms();
        let paused_for = (now - since_wall).max(0);
        let remaining = live.planned_ms - live.active_before_ms;
        self.db.tx(|tx| {
            tx.execute(
                "UPDATE sessions SET status = 'active', deadline_at = ?2, remaining_ms = NULL, paused_at = NULL,
                   pause_until = NULL, paused_ms = paused_ms + ?3, updated_at = ?4, version = version + 1
                 WHERE id = ?1",
                rusqlite::params![live.id, now + remaining, paused_for, now],
            )?;
            Db::insert_event(tx, &self.db.device_id, &live.id, "resumed", now,
                &json!({ "early": early, "pausedMs": paused_for }))
        })?;
        live.run = Run::Active { since: Instant::now() };
        Ok(())
    }

    /// Manual end. Recorded as completed only if the timer had effectively run out.
    pub fn end(&self) -> R<Snapshot> {
        {
            let mut inner = self.inner.lock().unwrap();
            transition(inner.phase(), Trigger::End)?;
            let remaining = inner.live.as_ref().unwrap().remaining_ms(Instant::now());
            let outcome = if remaining <= 1_000 { "completed" } else { "ended_early" };
            self.do_finish(&mut inner, outcome)?;
        }
        self.after_transition();
        Ok(self.snapshot())
    }

    fn do_finish(&self, inner: &mut Inner, outcome: &str) -> R<()> {
        let live = inner.live.take().unwrap();
        let now_i = Instant::now();
        let now = now_ms();
        let paused_for = match live.run {
            Run::Paused { since_wall, .. } => (now - since_wall).max(0),
            Run::Active { .. } => 0,
        };
        let active = if outcome == "completed" { live.planned_ms } else { live.active_ms(now_i) };
        if let Some(since) = live.away_since {
            self.event(&live.id, "focus_gained", now, json!({ "awayMs": now - since }))?;
        }
        self.finish_row(&live.id, outcome, now, active, paused_for)?;
        inner.finished = Some(live.id);
        Ok(())
    }

    fn finish_row(&self, id: &str, outcome: &str, ended_at: i64, active_ms: i64, paused_add: i64) -> R<()> {
        let kind = if outcome == "completed" { "completed" } else { "ended_early" };
        self.db.tx(|tx| {
            tx.execute(
                "UPDATE sessions SET status = 'finished', outcome = ?2, ended_at = ?3, active_ms = ?4,
                   paused_ms = paused_ms + ?5, deadline_at = NULL, remaining_ms = NULL, paused_at = NULL,
                   pause_until = NULL, updated_at = ?3, version = version + 1
                 WHERE id = ?1 AND status != 'finished'",
                rusqlite::params![id, outcome, ended_at, active_ms, paused_add],
            )?;
            Db::insert_event(tx, &self.db.device_id, id, kind, ended_at, &json!({ "activeMs": active_ms }))
        })
    }

    /// Called a few times per second: expiry, end of a break, halfway prompt.
    pub fn tick(&self) {
        let mut changed = false;
        let mut midpoint = None;
        {
            let mut inner = self.inner.lock().unwrap();
            let Some(live) = inner.live.as_mut() else { return };
            let now = Instant::now();
            match live.run {
                Run::Active { .. } => {
                    if live.remaining_ms(now) == 0 {
                        if transition(Phase::Active, Trigger::Expire).is_ok() {
                            changed = self.do_finish(&mut inner, "completed").is_ok();
                        }
                    } else if !live.midpoint_done
                        && live.planned_ms >= MIDPOINT_MIN_PLANNED_MS
                        && live.active_ms(now) * 2 >= live.planned_ms
                    {
                        live.midpoint_done = true;
                        let id = live.id.clone();
                        let _ = self.event(&id, "midpoint_prompt", now_ms(), json!({}));
                        midpoint = Some(live.remaining_ms(now));
                    }
                }
                Run::Paused { .. } => {
                    if live.pause_remaining_ms(now) == 0 {
                        changed = self.do_resume(&mut inner, false).is_ok();
                    }
                }
            }
        }
        if changed {
            self.after_transition();
        }
        if let (Some(remaining), Some(app)) = (midpoint, self.app.get()) {
            let _ = app.emit_to("main", "session:midpoint", json!({ "remainingMs": remaining }));
        }
    }

    // ---------- side events ----------

    pub fn focus_changed(&self, focused: bool) {
        let mut inner = self.inner.lock().unwrap();
        let Some(live) = inner.live.as_mut() else { return };
        if live.phase() != Phase::Active {
            return;
        }
        let now = now_ms();
        let id = live.id.clone();
        if !focused && live.away_since.is_none() {
            live.away_since = Some(now);
            let _ = self.event(&id, "focus_lost", now, json!({}));
        } else if focused {
            if let Some(since) = live.away_since.take() {
                let _ = self.event(&id, "focus_gained", now, json!({ "awayMs": now - since }));
            }
        }
    }

    pub fn record(&self, kind: &str, meta: serde_json::Value) {
        let id = self.inner.lock().unwrap().live.as_ref().map(|l| l.id.clone());
        if let Some(id) = id {
            let _ = self.event(&id, kind, now_ms(), meta);
        }
    }

    /// Turn the screen lock off for the rest of the current session
    /// (emergency key or unresponsive UI).
    pub fn disable_lockdown(&self, reason: &str) {
        let id = {
            let mut inner = self.inner.lock().unwrap();
            let Some(live) = inner.live.as_mut() else { return };
            if !live.lockdown {
                return;
            }
            live.lockdown = false;
            live.id.clone()
        };
        let now = now_ms();
        let _ = self.db.tx(|tx| {
            tx.execute(
                "UPDATE sessions SET lockdown = 0, updated_at = ?2, version = version + 1 WHERE id = ?1",
                rusqlite::params![id, now],
            )?;
            Db::insert_event(tx, &self.db.device_id, &id, "lock_disabled", now, &json!({ "reason": reason }))
        });
        self.after_transition();
    }

    // ---------- queries ----------

    pub fn snapshot(&self) -> Snapshot {
        let inner = self.inner.lock().unwrap();
        let phase = inner.phase();
        let now = Instant::now();
        let (session, remaining_ms, active_ms, pause_remaining_ms, lockdown) = match &inner.live {
            Some(l) => (
                self.db.get_session(&l.id).ok(),
                l.remaining_ms(now),
                l.active_ms(now),
                l.pause_remaining_ms(now),
                l.lockdown,
            ),
            None => (None, 0, 0, 0, false),
        };
        Snapshot {
            phase,
            session,
            finished_id: inner.finished.clone(),
            remaining_ms,
            active_ms,
            pause_remaining_ms,
            policy: policy_for(phase, lockdown),
        }
    }

    /// Apply the policy for the current state and tell the UI.
    pub fn after_transition(&self) {
        let snap = self.snapshot();
        self.block_ai.store(snap.policy.block_ai, Ordering::Relaxed);
        if let Some(app) = self.app.get() {
            crate::lockdown::apply(app, snap.policy.lock_screen);
            let _ = app.emit_to("main", "session:changed", &snap);
        }
    }

    pub fn spawn_ticker(engine: Arc<Engine>) {
        std::thread::Builder::new()
            .name("session-ticker".into())
            .spawn(move || loop {
                std::thread::sleep(Duration::from_millis(250));
                engine.tick();
            })
            .expect("failed to start session ticker");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transition_table() {
        use Phase::*;
        use Trigger::*;
        assert_eq!(transition(Idle, Start), Ok(Active));
        assert_eq!(transition(Active, Pause), Ok(Paused));
        assert_eq!(transition(Paused, Resume), Ok(Active));
        assert_eq!(transition(Active, Expire), Ok(Finished));
        assert_eq!(transition(Active, End), Ok(Finished));
        assert_eq!(transition(Paused, End), Ok(Finished));
        assert_eq!(transition(Finished, Start), Ok(Active));
        assert!(transition(Idle, Pause).is_err());
        assert!(transition(Paused, Pause).is_err());
        assert!(transition(Paused, Expire).is_err());
        assert!(transition(Active, Start).is_err());
        assert!(transition(Idle, End).is_err());
    }

    #[test]
    fn policy_mapping() {
        assert_eq!(policy_for(Phase::Active, true), Policy { lock_screen: true, block_ai: true });
        assert_eq!(policy_for(Phase::Paused, true), Policy { lock_screen: false, block_ai: true });
        assert_eq!(policy_for(Phase::Finished, true).lock_screen, false);
    }

    fn engine() -> Engine {
        Engine::new(Arc::new(Db::memory()))
    }

    #[test]
    fn lifecycle_persists() {
        let e = engine();
        let s = e.start(60, "  goal ".into(), false).unwrap();
        assert_eq!(s.phase, Phase::Active);
        let id = s.session.unwrap().id;
        assert!(e.start(60, String::new(), false).is_err(), "only one live session");

        let p = e.pause(5).unwrap();
        assert_eq!(p.phase, Phase::Paused);
        let row = e.db.get_session(&id).unwrap();
        assert_eq!(row.status, "paused");
        assert_eq!(row.pause_count, 1);
        assert!(row.remaining_ms.unwrap() > 59 * 60_000);

        assert_eq!(e.resume().unwrap().phase, Phase::Active);
        let f = e.end().unwrap();
        assert_eq!(f.phase, Phase::Finished);
        assert_eq!(f.finished_id.as_deref(), Some(id.as_str()));
        let row = e.db.get_session(&id).unwrap();
        assert_eq!(row.status, "finished");
        assert_eq!(row.outcome.as_deref(), Some("ended_early"));
        assert_eq!(row.goal, "goal");
        let kinds: Vec<_> = e.db.events(&id).unwrap().into_iter().map(|e| e.event_type).collect();
        assert_eq!(kinds, ["started", "paused", "resumed", "ended_early"]);
    }

    #[test]
    fn restore_expired_and_running() {
        let e = engine();
        let id = e.start(60, String::new(), false).unwrap().session.unwrap().id;
        // Pretend the deadline passed while the app was closed.
        e.db.tx(|tx| tx.execute("UPDATE sessions SET deadline_at = 1 WHERE id = ?1", [&id])).unwrap();
        let fresh = Engine::new(e.db.clone());
        fresh.restore().unwrap();
        assert_eq!(fresh.snapshot().phase, Phase::Finished);
        assert_eq!(e.db.get_session(&id).unwrap().outcome.as_deref(), Some("completed"));

        let id2 = fresh.start(60, String::new(), false).unwrap().session.unwrap().id;
        let again = Engine::new(e.db.clone());
        again.restore().unwrap();
        let snap = again.snapshot();
        assert_eq!(snap.phase, Phase::Active);
        assert_eq!(snap.session.unwrap().id, id2);
        assert!(snap.remaining_ms > 59 * 60_000);
    }

    #[test]
    fn restore_break_that_ended_while_closed() {
        let e = engine();
        let id = e.start(60, String::new(), false).unwrap().session.unwrap().id;
        e.pause(10).unwrap();
        let now = now_ms();
        e.db.tx(|tx| {
            tx.execute(
                "UPDATE sessions SET paused_at = ?2, pause_until = ?3 WHERE id = ?1",
                rusqlite::params![id, now - 20 * 60_000, now - 10 * 60_000],
            )
        })
        .unwrap();
        let fresh = Engine::new(e.db.clone());
        fresh.restore().unwrap();
        let snap = fresh.snapshot();
        assert_eq!(snap.phase, Phase::Active);
        // Resumed 10 minutes ago, so roughly 50 minutes remain.
        assert!((snap.remaining_ms - 50 * 60_000).abs() < 5_000, "{}", snap.remaining_ms);
        assert!(e.db.get_session(&id).unwrap().paused_ms >= 10 * 60_000);
    }

    #[test]
    fn validates_input() {
        let e = engine();
        assert!(e.start(0, String::new(), false).is_err());
        assert!(e.start(MAX_MINUTES + 1, String::new(), false).is_err());
        e.start(10, String::new(), false).unwrap();
        assert!(e.pause(0).is_err());
        assert!(e.pause(MAX_PAUSE_MINUTES + 1).is_err());
        assert!(e.resume().is_err());
    }
}

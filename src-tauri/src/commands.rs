//! IPC surface for the session engine, checkpoint manager and statistics.

use crate::db::{Checkpoint, Db, Session, SessionPatch, Stats};
use crate::engine::{now_ms, Engine, Snapshot};
use serde::Serialize;
use std::sync::Arc;
use tauri::State;

type R<T> = Result<T, String>;

#[tauri::command]
pub fn session_snapshot(engine: State<Arc<Engine>>) -> Snapshot {
    engine.snapshot()
}

#[tauri::command]
pub fn session_start(engine: State<Arc<Engine>>, minutes: i64, goal: String, lockdown: bool) -> R<Snapshot> {
    engine.start(minutes, goal, lockdown)
}

#[tauri::command]
pub fn session_pause(engine: State<Arc<Engine>>, minutes: i64) -> R<Snapshot> {
    engine.pause(minutes)
}

#[tauri::command]
pub fn session_resume(engine: State<Arc<Engine>>) -> R<Snapshot> {
    engine.resume()
}

#[tauri::command]
pub fn session_end(engine: State<Arc<Engine>>) -> R<Snapshot> {
    engine.end()
}

#[tauri::command]
pub fn session_update(db: State<Arc<Db>>, id: String, patch: SessionPatch) -> R<()> {
    db.patch_session(&id, patch, now_ms())
}

#[tauri::command]
pub fn session_list(db: State<Arc<Db>>) -> R<Vec<Session>> {
    db.list_sessions(500)
}

#[tauri::command]
pub fn session_delete(db: State<Arc<Db>>, id: String) -> R<()> {
    db.delete_session(&id, now_ms())
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Insights {
    pub times_away: i64,
    pub away_ms: i64,
    pub ai_blocked: i64,
    pub lock_disabled: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDetail {
    pub session: Session,
    pub checkpoints: Vec<Checkpoint>,
    pub insights: Insights,
}

/// Session plus figures derived from its event log.
#[tauri::command]
pub fn session_detail(db: State<Arc<Db>>, id: String) -> R<SessionDetail> {
    let session = db.get_session(&id)?;
    let mut insights = Insights::default();
    for ev in db.events(&id)? {
        match ev.event_type.as_str() {
            "focus_gained" => {
                let away = ev.metadata.get("awayMs").and_then(|v| v.as_i64()).unwrap_or(0);
                // Ignore blips such as a file dialog opening.
                if away >= 3_000 {
                    insights.times_away += 1;
                    insights.away_ms += away;
                }
            }
            "ai_blocked" => insights.ai_blocked += 1,
            "lock_disabled" => {
                insights.lock_disabled =
                    ev.metadata.get("reason").and_then(|v| v.as_str()).map(str::to_string);
            }
            _ => {}
        }
    }
    Ok(SessionDetail { checkpoints: db.checkpoints(&id)?, session, insights })
}

#[tauri::command]
pub fn stats(db: State<Arc<Db>>) -> R<Stats> {
    db.stats()
}

// ---- checkpoints ----

fn valid_outcome(o: &str) -> R<()> {
    if matches!(o, "open" | "solved" | "learned" | "stuck") {
        Ok(())
    } else {
        Err("Unknown checkpoint outcome".into())
    }
}

#[tauri::command]
pub fn checkpoint_list(db: State<Arc<Db>>, session_id: String) -> R<Vec<Checkpoint>> {
    db.checkpoints(&session_id)
}

#[tauri::command]
pub fn checkpoint_add(
    db: State<Arc<Db>>,
    session_id: String,
    title: String,
    description: String,
    outcome: String,
) -> R<String> {
    valid_outcome(&outcome)?;
    let title = title.trim();
    if title.is_empty() {
        return Err("A checkpoint needs a title".into());
    }
    db.add_checkpoint(&session_id, title, description.trim(), &outcome, now_ms())
}

#[tauri::command]
pub fn checkpoint_update(
    db: State<Arc<Db>>,
    id: String,
    title: String,
    description: String,
    outcome: String,
) -> R<()> {
    valid_outcome(&outcome)?;
    db.update_checkpoint(&id, title.trim(), description.trim(), &outcome, now_ms())
}

#[tauri::command]
pub fn checkpoint_delete(db: State<Arc<Db>>, id: String) -> R<()> {
    db.delete_checkpoint(&id, now_ms())
}

//! Persistence manager: local SQLite storage.
//!
//! Tables follow the local-first design: UUID ids, `updated_at`/`version`
//! columns, tombstones (`deleted_at`) instead of hard deletes, an append-only
//! event log, and a `sync_outbox` filled by triggers so every change is queued
//! for a future sync engine in the same transaction that made it.

use rusqlite::{params, Connection, OptionalExtension, Row, Transaction};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

pub type DbResult<T> = Result<T, String>;

fn e(err: rusqlite::Error) -> String {
    err.to_string()
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub struct Db {
    conn: Mutex<Connection>,
    pub device_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    /// active | paused | finished
    pub status: String,
    /// completed | ended_early (finished sessions only)
    pub outcome: Option<String>,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub planned_ms: i64,
    /// Focused time accumulated up to the last transition (pauses excluded).
    pub active_ms: i64,
    /// Wall-clock end while active.
    pub deadline_at: Option<i64>,
    /// Time left when paused.
    pub remaining_ms: Option<i64>,
    pub paused_at: Option<i64>,
    pub pause_until: Option<i64>,
    pub pause_count: i64,
    pub paused_ms: i64,
    pub lockdown: bool,
    pub goal: String,
    pub notes: String,
    pub learned: String,
    pub difficult: String,
    pub clicked: String,
    pub unresolved: String,
    pub project_path: Option<String>,
    pub updated_at: i64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPatch {
    pub goal: Option<String>,
    pub notes: Option<String>,
    pub learned: Option<String>,
    pub difficult: Option<String>,
    pub clicked: Option<String>,
    pub unresolved: Option<String>,
    pub project_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub event_type: String,
    pub occurred_at: i64,
    pub metadata: serde_json::Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Checkpoint {
    pub id: String,
    pub session_id: String,
    pub title: String,
    pub description: String,
    /// open | solved | learned | stuck
    pub outcome: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Bookmark {
    pub id: i64,
    pub title: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayStat {
    /// YYYY-MM-DD, local time
    pub day: String,
    pub active_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub sessions: i64,
    pub completed: i64,
    pub focused_ms: i64,
    pub streak_days: i64,
    pub last7: Vec<DayStat>,
}

const SESSION_COLS: &str = "id, status, outcome, started_at, ended_at, planned_ms, active_ms, deadline_at, \
     remaining_ms, paused_at, pause_until, pause_count, paused_ms, lockdown, goal, notes, learned, \
     difficult, clicked, unresolved, project_path, updated_at";

fn row_to_session(r: &Row) -> rusqlite::Result<Session> {
    Ok(Session {
        id: r.get(0)?,
        status: r.get(1)?,
        outcome: r.get(2)?,
        started_at: r.get(3)?,
        ended_at: r.get(4)?,
        planned_ms: r.get(5)?,
        active_ms: r.get(6)?,
        deadline_at: r.get(7)?,
        remaining_ms: r.get(8)?,
        paused_at: r.get(9)?,
        pause_until: r.get(10)?,
        pause_count: r.get(11)?,
        paused_ms: r.get(12)?,
        lockdown: r.get(13)?,
        goal: r.get(14)?,
        notes: r.get(15)?,
        learned: r.get(16)?,
        difficult: r.get(17)?,
        clicked: r.get(18)?,
        unresolved: r.get(19)?,
        project_path: r.get(20)?,
        updated_at: r.get(21)?,
    })
}

const SCHEMA_V2: &str = "
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('active','paused','finished')),
  outcome TEXT CHECK (outcome IN ('completed','ended_early')),
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  planned_ms INTEGER NOT NULL,
  active_ms INTEGER NOT NULL DEFAULT 0,
  deadline_at INTEGER,
  remaining_ms INTEGER,
  paused_at INTEGER,
  pause_until INTEGER,
  pause_count INTEGER NOT NULL DEFAULT 0,
  paused_ms INTEGER NOT NULL DEFAULT 0,
  lockdown INTEGER NOT NULL DEFAULT 0,
  goal TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  learned TEXT NOT NULL DEFAULT '',
  difficult TEXT NOT NULL DEFAULT '',
  clicked TEXT NOT NULL DEFAULT '',
  unresolved TEXT NOT NULL DEFAULT '',
  project_path TEXT,
  device_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at INTEGER
);
CREATE INDEX sessions_by_start ON sessions(started_at DESC);
-- At most one live (active or paused) session per device.
CREATE UNIQUE INDEX sessions_one_live ON sessions(device_id)
  WHERE status IN ('active','paused') AND deleted_at IS NULL;

CREATE TABLE session_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  event_type TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  device_id TEXT NOT NULL
);
CREATE INDEX events_by_session ON session_events(session_id, occurred_at);

CREATE TABLE session_checkpoints (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL CHECK (outcome IN ('open','solved','learned','stuck')),
  device_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at INTEGER
);
CREATE INDEX checkpoints_by_session ON session_checkpoints(session_id, created_at);

-- Transactional outbox for a future sync engine. One row per changed record;
-- the sync engine deletes rows once the record is uploaded.
CREATE TABLE sync_outbox (
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  queued_at INTEGER NOT NULL,
  PRIMARY KEY (entity, entity_id)
);
CREATE TRIGGER outbox_session_ins AFTER INSERT ON sessions BEGIN
  INSERT OR REPLACE INTO sync_outbox VALUES ('session', NEW.id, NEW.updated_at); END;
CREATE TRIGGER outbox_session_upd AFTER UPDATE ON sessions BEGIN
  INSERT OR REPLACE INTO sync_outbox VALUES ('session', NEW.id, NEW.updated_at); END;
CREATE TRIGGER outbox_event_ins AFTER INSERT ON session_events BEGIN
  INSERT OR REPLACE INTO sync_outbox VALUES ('event', NEW.id, NEW.occurred_at); END;
CREATE TRIGGER outbox_checkpoint_ins AFTER INSERT ON session_checkpoints BEGIN
  INSERT OR REPLACE INTO sync_outbox VALUES ('checkpoint', NEW.id, NEW.updated_at); END;
CREATE TRIGGER outbox_checkpoint_upd AFTER UPDATE ON session_checkpoints BEGIN
  INSERT OR REPLACE INTO sync_outbox VALUES ('checkpoint', NEW.id, NEW.updated_at); END;
";

const DEFAULT_BOOKMARKS: &[(&str, &str)] = &[
    ("DevDocs", "https://devdocs.io/"),
    ("MDN", "https://developer.mozilla.org/"),
    ("Rust std", "https://doc.rust-lang.org/std/"),
    ("docs.rs", "https://docs.rs/"),
    ("Python", "https://docs.python.org/3/"),
    ("cppreference", "https://en.cppreference.com/"),
    ("Stack Overflow", "https://stackoverflow.com/"),
    ("GitHub", "https://github.com/"),
];

fn table_has_column(c: &Connection, table: &str, col: &str) -> rusqlite::Result<bool> {
    let mut st = c.prepare(&format!("PRAGMA table_info({table})"))?;
    let names = st.query_map([], |r| r.get::<_, String>(1))?;
    for n in names {
        if n? == col {
            return Ok(true);
        }
    }
    Ok(false)
}

fn migrate(c: &mut Connection) -> rusqlite::Result<String> {
    c.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS bookmarks (
           id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, url TEXT NOT NULL);",
    )?;

    let device_id: String = match c
        .query_row("SELECT value FROM settings WHERE key = 'device_id'", [], |r| r.get(0))
        .optional()?
    {
        Some(id) => id,
        None => {
            let id = new_id();
            c.execute("INSERT INTO settings (key, value) VALUES ('device_id', ?1)", [&id])?;
            id
        }
    };

    let version: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 2 {
        let tx = c.transaction()?;
        let has_v1 = table_has_column(&tx, "sessions", "ends_at")?;
        if has_v1 {
            tx.execute_batch("ALTER TABLE sessions RENAME TO sessions_v1; DROP INDEX IF EXISTS sessions_started;")?;
        }
        tx.execute_batch(SCHEMA_V2)?;
        if has_v1 {
            // Carry over sessions recorded by the first prototype.
            tx.execute(
                "INSERT INTO sessions (id, status, outcome, started_at, ended_at, planned_ms, active_ms,
                   deadline_at, goal, notes, learned, difficult, clicked, unresolved, project_path,
                   device_id, created_at, updated_at)
                 SELECT id,
                   CASE status WHEN 'active' THEN 'active' ELSE 'finished' END,
                   CASE status WHEN 'completed' THEN 'completed' WHEN 'exited' THEN 'ended_early' END,
                   started_at, ended_at, planned_ms,
                   CASE WHEN ended_at IS NULL THEN 0 ELSE MIN(planned_ms, ended_at - started_at) END,
                   CASE status WHEN 'active' THEN ends_at END,
                   goal, notes, learned, difficult, clicked, unresolved, project_path,
                   ?1, started_at, COALESCE(ended_at, started_at)
                 FROM sessions_v1",
                [&device_id],
            )?;
            tx.execute_batch("DROP TABLE sessions_v1;")?;
        }
        tx.execute_batch("PRAGMA user_version = 2;")?;
        tx.commit()?;
    }

    let seeded: Option<String> = c
        .query_row("SELECT value FROM settings WHERE key = 'bookmarks_seeded'", [], |r| r.get(0))
        .optional()?;
    if seeded.is_none() {
        for (title, url) in DEFAULT_BOOKMARKS {
            c.execute("INSERT INTO bookmarks (title, url) VALUES (?1, ?2)", params![title, url])?;
        }
        c.execute("INSERT INTO settings (key, value) VALUES ('bookmarks_seeded', '1')", [])?;
    }
    Ok(device_id)
}

impl Db {
    pub fn open(path: &Path) -> DbResult<Db> {
        let mut conn = Connection::open(path).map_err(e)?;
        let device_id = migrate(&mut conn).map_err(e)?;
        Ok(Db { conn: Mutex::new(conn), device_id })
    }

    #[cfg(test)]
    pub fn memory() -> Db {
        let mut conn = Connection::open_in_memory().unwrap();
        let device_id = migrate(&mut conn).unwrap();
        Db { conn: Mutex::new(conn), device_id }
    }

    pub fn tx<T>(&self, f: impl FnOnce(&Transaction) -> rusqlite::Result<T>) -> DbResult<T> {
        let mut c = self.conn.lock().unwrap();
        let tx = c.transaction().map_err(e)?;
        let out = f(&tx).map_err(e)?;
        tx.commit().map_err(e)?;
        Ok(out)
    }

    fn read<T>(&self, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> DbResult<T> {
        let c = self.conn.lock().unwrap();
        f(&c).map_err(e)
    }

    // ---- sessions ----

    pub fn live_session(&self) -> DbResult<Option<Session>> {
        self.read(|c| {
            c.query_row(
                &format!(
                    "SELECT {SESSION_COLS} FROM sessions
                     WHERE status IN ('active','paused') AND deleted_at IS NULL LIMIT 1"
                ),
                [],
                row_to_session,
            )
            .optional()
        })
    }

    pub fn get_session(&self, id: &str) -> DbResult<Session> {
        self.read(|c| {
            c.query_row(
                &format!("SELECT {SESSION_COLS} FROM sessions WHERE id = ?1"),
                [id],
                row_to_session,
            )
        })
    }

    pub fn list_sessions(&self, limit: i64) -> DbResult<Vec<Session>> {
        self.read(|c| {
            let mut st = c.prepare(&format!(
                "SELECT {SESSION_COLS} FROM sessions
                 WHERE status = 'finished' AND deleted_at IS NULL
                 ORDER BY started_at DESC LIMIT ?1"
            ))?;
            let rows = st.query_map([limit], row_to_session)?;
            rows.collect()
        })
    }

    pub fn patch_session(&self, id: &str, p: SessionPatch, now: i64) -> DbResult<()> {
        self.tx(|tx| {
            let fields: [(&str, Option<String>); 7] = [
                ("goal", p.goal),
                ("notes", p.notes),
                ("learned", p.learned),
                ("difficult", p.difficult),
                ("clicked", p.clicked),
                ("unresolved", p.unresolved),
                ("project_path", p.project_path),
            ];
            let mut changed = false;
            for (col, val) in fields {
                if let Some(v) = val {
                    // Column names come from the fixed list above, never from input.
                    tx.execute(&format!("UPDATE sessions SET {col} = ?2 WHERE id = ?1"), params![id, v])?;
                    changed = true;
                }
            }
            if changed {
                tx.execute(
                    "UPDATE sessions SET updated_at = ?2, version = version + 1 WHERE id = ?1",
                    params![id, now],
                )?;
            }
            Ok(())
        })
    }

    /// Tombstone a finished session.
    pub fn delete_session(&self, id: &str, now: i64) -> DbResult<()> {
        self.tx(|tx| {
            tx.execute(
                "UPDATE sessions SET deleted_at = ?2, updated_at = ?2, version = version + 1
                 WHERE id = ?1 AND status = 'finished'",
                params![id, now],
            )?;
            Ok(())
        })
    }

    // ---- events ----

    pub fn insert_event(
        tx: &Transaction,
        device_id: &str,
        session_id: &str,
        kind: &str,
        at: i64,
        metadata: &serde_json::Value,
    ) -> rusqlite::Result<()> {
        tx.execute(
            "INSERT INTO session_events (id, session_id, event_type, occurred_at, metadata, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![new_id(), session_id, kind, at, metadata.to_string(), device_id],
        )?;
        Ok(())
    }

    pub fn events(&self, session_id: &str) -> DbResult<Vec<Event>> {
        self.read(|c| {
            let mut st = c.prepare(
                "SELECT event_type, occurred_at, metadata FROM session_events
                 WHERE session_id = ?1 ORDER BY occurred_at, rowid",
            )?;
            let rows = st.query_map([session_id], |r| {
                let meta: String = r.get(2)?;
                Ok(Event {
                    event_type: r.get(0)?,
                    occurred_at: r.get(1)?,
                    metadata: serde_json::from_str(&meta).unwrap_or(serde_json::Value::Null),
                })
            })?;
            rows.collect()
        })
    }

    pub fn has_event(&self, session_id: &str, kind: &str) -> DbResult<bool> {
        self.read(|c| {
            c.query_row(
                "SELECT EXISTS(SELECT 1 FROM session_events WHERE session_id = ?1 AND event_type = ?2)",
                params![session_id, kind],
                |r| r.get(0),
            )
        })
    }

    // ---- checkpoints ----

    pub fn checkpoints(&self, session_id: &str) -> DbResult<Vec<Checkpoint>> {
        self.read(|c| {
            let mut st = c.prepare(
                "SELECT id, session_id, title, description, outcome, created_at, updated_at
                 FROM session_checkpoints WHERE session_id = ?1 AND deleted_at IS NULL
                 ORDER BY created_at",
            )?;
            let rows = st.query_map([session_id], |r| {
                Ok(Checkpoint {
                    id: r.get(0)?,
                    session_id: r.get(1)?,
                    title: r.get(2)?,
                    description: r.get(3)?,
                    outcome: r.get(4)?,
                    created_at: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            })?;
            rows.collect()
        })
    }

    pub fn add_checkpoint(
        &self,
        session_id: &str,
        title: &str,
        description: &str,
        outcome: &str,
        now: i64,
    ) -> DbResult<String> {
        let id = new_id();
        self.tx(|tx| {
            tx.execute(
                "INSERT INTO session_checkpoints
                   (id, session_id, title, description, outcome, device_id, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
                params![id, session_id, title, description, outcome, self.device_id, now],
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn update_checkpoint(
        &self,
        id: &str,
        title: &str,
        description: &str,
        outcome: &str,
        now: i64,
    ) -> DbResult<()> {
        self.tx(|tx| {
            tx.execute(
                "UPDATE session_checkpoints SET title = ?2, description = ?3, outcome = ?4,
                   updated_at = ?5, version = version + 1 WHERE id = ?1",
                params![id, title, description, outcome, now],
            )?;
            Ok(())
        })
    }

    pub fn delete_checkpoint(&self, id: &str, now: i64) -> DbResult<()> {
        self.tx(|tx| {
            tx.execute(
                "UPDATE session_checkpoints SET deleted_at = ?2, updated_at = ?2, version = version + 1
                 WHERE id = ?1",
                params![id, now],
            )?;
            Ok(())
        })
    }

    // ---- statistics ----

    pub fn stats(&self) -> DbResult<Stats> {
        self.read(|c| {
            let (sessions, completed, focused_ms): (i64, i64, i64) = c.query_row(
                "SELECT COUNT(*), COALESCE(SUM(outcome = 'completed'), 0), COALESCE(SUM(active_ms), 0)
                 FROM sessions WHERE status = 'finished' AND deleted_at IS NULL",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;

            let mut st = c.prepare(
                "SELECT date(started_at / 1000, 'unixepoch', 'localtime') AS d, SUM(active_ms)
                 FROM sessions WHERE status = 'finished' AND deleted_at IS NULL
                   AND started_at >= (strftime('%s', 'now', 'localtime', 'start of day', '-6 days', 'utc') * 1000)
                 GROUP BY d",
            )?;
            let per_day: std::collections::HashMap<String, i64> = st
                .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?
                .collect::<rusqlite::Result<_>>()?;
            let mut last7 = Vec::with_capacity(7);
            for back in (0..7).rev() {
                let day: String = c.query_row(
                    "SELECT date('now', 'localtime', ?1)",
                    [format!("-{back} days")],
                    |r| r.get(0),
                )?;
                let active_ms = per_day.get(&day).copied().unwrap_or(0);
                last7.push(DayStat { day, active_ms });
            }

            // Consecutive days (ending today or yesterday) with a completed session.
            let mut st = c.prepare(
                "SELECT DISTINCT date(started_at / 1000, 'unixepoch', 'localtime') AS d FROM sessions
                 WHERE outcome = 'completed' AND deleted_at IS NULL ORDER BY d DESC LIMIT 400",
            )?;
            let days: Vec<String> = st.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
            let local_day = |back: i64| -> rusqlite::Result<String> {
                c.query_row("SELECT date('now', 'localtime', ?1)", [format!("-{back} days")], |r| r.get(0))
            };
            let mut streak_days = 0;
            let mut offset: i64 = match days.first() {
                Some(d) if *d == local_day(0)? => 0,
                Some(d) if *d == local_day(1)? => 1, // nothing today yet, streak ends yesterday
                _ => -1,
            };
            if offset >= 0 {
                for d in &days {
                    if *d != local_day(offset)? {
                        break;
                    }
                    streak_days += 1;
                    offset += 1;
                }
            }

            Ok(Stats { sessions, completed, focused_ms, streak_days, last7 })
        })
    }

    // ---- bookmarks ----

    pub fn list_bookmarks(&self) -> DbResult<Vec<Bookmark>> {
        self.read(|c| {
            let mut st = c.prepare("SELECT id, title, url FROM bookmarks ORDER BY id")?;
            let rows = st.query_map([], |r| Ok(Bookmark { id: r.get(0)?, title: r.get(1)?, url: r.get(2)? }))?;
            rows.collect()
        })
    }

    pub fn add_bookmark(&self, title: &str, url: &str) -> DbResult<()> {
        self.read(|c| c.execute("INSERT INTO bookmarks (title, url) VALUES (?1, ?2)", params![title, url]))
            .map(|_| ())
    }

    pub fn remove_bookmark(&self, id: i64) -> DbResult<()> {
        self.read(|c| c.execute("DELETE FROM bookmarks WHERE id = ?1", [id])).map(|_| ())
    }

    // ---- settings ----

    pub fn get_setting(&self, key: &str) -> DbResult<Option<String>> {
        self.read(|c| {
            c.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0)).optional()
        })
    }

    pub fn set_setting(&self, key: &str, value: &str) -> DbResult<()> {
        self.read(|c| {
            c.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
        })
        .map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_prototype_sessions() {
        let mut c = Connection::open_in_memory().unwrap();
        c.execute_batch(
            "CREATE TABLE sessions (id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, planned_ms INTEGER NOT NULL,
               ends_at INTEGER NOT NULL, ended_at INTEGER, status TEXT NOT NULL, goal TEXT NOT NULL DEFAULT '',
               notes TEXT NOT NULL DEFAULT '', learned TEXT NOT NULL DEFAULT '', difficult TEXT NOT NULL DEFAULT '',
               clicked TEXT NOT NULL DEFAULT '', unresolved TEXT NOT NULL DEFAULT '', project_path TEXT);
             CREATE INDEX sessions_started ON sessions(started_at DESC);
             INSERT INTO sessions VALUES ('a', 1000, 3600000, 3601000, 3601000, 'completed', 'g', 'n', '', '', '', '', NULL);
             INSERT INTO sessions VALUES ('b', 1000, 3600000, 3601000, 61000, 'exited', '', '', '', '', '', '', '/p');",
        )
        .unwrap();
        migrate(&mut c).unwrap();
        let db = Db { conn: Mutex::new(c), device_id: String::new() };
        let a = db.get_session("a").unwrap();
        assert_eq!((a.status.as_str(), a.outcome.as_deref(), a.goal.as_str()), ("finished", Some("completed"), "g"));
        let b = db.get_session("b").unwrap();
        assert_eq!(b.outcome.as_deref(), Some("ended_early"));
        assert_eq!(b.active_ms, 60_000);
        assert_eq!(b.project_path.as_deref(), Some("/p"));
        assert_eq!(db.list_sessions(10).unwrap().len(), 2);
        // Running migrations again is a no-op.
        let mut c = db.conn.into_inner().unwrap();
        migrate(&mut c).unwrap();
    }
}

//! Bookmarks, preferences and the editable part of the blocklist.

use crate::blocklist::Blocklist;
use crate::db::{Bookmark, Db};
use crate::engine::{Engine, Phase};
use serde::Serialize;
use std::sync::Arc;
use tauri::State;

pub const KEY_SEARCH_ENGINE: &str = "search_engine";
pub const KEY_CUSTOM_RULES: &str = "custom_rules";
pub const KEY_THEME: &str = "theme";

#[tauri::command]
pub fn bookmark_list(db: State<Arc<Db>>) -> Result<Vec<Bookmark>, String> {
    db.list_bookmarks()
}

#[tauri::command]
pub fn bookmark_add(db: State<Arc<Db>>, title: String, url: String) -> Result<(), String> {
    let parsed = url::Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Only http(s) bookmarks are supported".into());
    }
    let title = if title.trim().is_empty() {
        parsed.host_str().unwrap_or(&url).to_string()
    } else {
        title.trim().chars().take(80).collect()
    };
    db.add_bookmark(&title, parsed.as_str())
}

#[tauri::command]
pub fn bookmark_remove(db: State<Arc<Db>>, id: i64) -> Result<(), String> {
    db.remove_bookmark(id)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    search_engine: String,
    theme: Option<String>,
    custom_rules: String,
}

#[tauri::command]
pub fn settings_get(db: State<Arc<Db>>) -> Result<Settings, String> {
    Ok(Settings {
        search_engine: db.get_setting(KEY_SEARCH_ENGINE)?.unwrap_or_else(|| "duckduckgo".into()),
        theme: db.get_setting(KEY_THEME)?,
        custom_rules: db.get_setting(KEY_CUSTOM_RULES)?.unwrap_or_default(),
    })
}

#[tauri::command]
pub fn settings_set_search_engine(db: State<Arc<Db>>, engine: String) -> Result<(), String> {
    if !matches!(engine.as_str(), "duckduckgo" | "google" | "bing") {
        return Err("Unknown search engine".into());
    }
    db.set_setting(KEY_SEARCH_ENGINE, &engine)
}

#[tauri::command]
pub fn settings_set_theme(db: State<Arc<Db>>, theme: String) -> Result<(), String> {
    let ok = !theme.is_empty() && theme.len() <= 40 && theme.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !ok {
        return Err("Invalid theme id".into());
    }
    db.set_setting(KEY_THEME, &theme)
}

/// Rules can only change between sessions so the blocklist can't be loosened mid-session.
#[tauri::command]
pub fn settings_set_custom_rules(
    app: tauri::AppHandle,
    db: State<Arc<Db>>,
    engine: State<Arc<Engine>>,
    blocklist: State<Blocklist>,
    rules: String,
) -> Result<(), String> {
    if matches!(engine.snapshot().phase, Phase::Active | Phase::Paused) {
        return Err("The blocklist can't be edited during a session".into());
    }
    db.set_setting(KEY_CUSTOM_RULES, &rules)?;
    blocklist.set_custom(&rules);
    // Rebuild the request-level blocker so custom rules cover in-page requests too.
    #[cfg(target_os = "linux")]
    {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || crate::browser::compile_filter(&handle));
    }
    #[cfg(not(target_os = "linux"))]
    let _ = app;
    Ok(())
}

mod blocklist;
mod browser;
mod commands;
#[cfg(target_os = "linux")]
mod content_filter;
mod db;
mod engine;
mod lockdown;
mod project;
mod settings;
mod terminal;

use std::sync::Arc;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db = Arc::new(db::Db::open(&data_dir.join("mono-session.db"))?);
            let custom = db.get_setting(settings::KEY_CUSTOM_RULES)?.unwrap_or_default();

            let engine = Arc::new(engine::Engine::new(db.clone()));
            engine.attach(app.handle().clone());
            engine.restore()?;

            app.manage(blocklist::Blocklist::new(&custom));
            app.manage(db);
            app.manage(engine.clone());
            app.manage(lockdown::Lockdown::default());
            app.manage(project::ProjectState::default());
            app.manage(terminal::Terminals::default());
            app.manage(browser::BrowserConfig { data_dir: data_dir.join("browser") });

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Mono Session")
                .inner_size(1440.0, 900.0)
                .min_inner_size(960.0, 600.0)
                // The app UI never navigates away from its own bundle.
                .on_navigation(|u| {
                    u.scheme() == "tauri" || matches!(u.host_str(), Some("tauri.localhost") | Some("localhost"))
                })
                .build()?;

            #[cfg(target_os = "linux")]
            browser::install_host(&window)?;
            #[cfg(target_os = "linux")]
            browser::compile_filter(app.handle());
            lockdown::setup(app.handle());

            let handle = app.handle().clone();
            window.on_window_event(move |e| match e {
                WindowEvent::Focused(focused) => handle.state::<Arc<engine::Engine>>().focus_changed(*focused),
                WindowEvent::Destroyed => handle.state::<terminal::Terminals>().kill_all(),
                _ => {}
            });

            // Apply the restored session's policy (e.g. re-lock after a restart).
            engine.after_transition();
            engine::Engine::spawn_ticker(engine);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::session_snapshot,
            commands::session_start,
            commands::session_pause,
            commands::session_resume,
            commands::session_end,
            commands::session_update,
            commands::session_list,
            commands::session_delete,
            commands::session_detail,
            commands::stats,
            commands::checkpoint_list,
            commands::checkpoint_add,
            commands::checkpoint_update,
            commands::checkpoint_delete,
            settings::bookmark_list,
            settings::bookmark_add,
            settings::bookmark_remove,
            settings::settings_get,
            settings::settings_set_search_engine,
            settings::settings_set_theme,
            settings::settings_set_custom_rules,
            lockdown::lock_heartbeat,
            lockdown::lock_status,
            project::project_open,
            project::project_close,
            project::project_list_files,
            project::project_search,
            project::fs_read_dir,
            project::fs_read_file,
            project::fs_write_file,
            project::fs_create_file,
            project::fs_create_dir,
            project::fs_rename,
            project::fs_delete,
            terminal::term_spawn,
            terminal::term_write,
            terminal::term_resize,
            terminal::term_kill,
            browser::browser_navigate,
            browser::browser_check,
            browser::browser_action,
            browser::browser_url,
            browser::browser_layout,
            browser::browser_close_tab,
            browser::browser_close_all,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mono Session");
}

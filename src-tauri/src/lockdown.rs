//! Screen lock for an active session: fullscreen, always on top, and the
//! keyboard grabbed so Alt+Tab / Super go to the app instead of the desktop.
//!
//! Safety valves (the lock must never trap the user):
//! * The in-app "End session" flow always works.
//! * Ctrl+Alt+Shift+Escape is handled natively (GTK main thread), so it works even
//!   if the web UI hangs. It turns the lock off for the rest of the session.
//! * A watchdog releases the lock if the UI stops sending heartbeats.
//! * Grabs are owned by this process, so the OS drops them if the app crashes.
//! * Nothing here touches shutdown, logout, power keys or other processes.
//!
//! On Wayland the keyboard grab becomes a "keyboard shortcuts inhibitor"
//! request; whether the compositor honours it (KWin, Mutter...) is up to it.

use crate::engine::{now_ms, Engine};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};

const HEARTBEAT_TIMEOUT_MS: i64 = 20_000;

#[derive(Default)]
pub struct Lockdown {
    engaged: AtomicBool,
    keyboard: AtomicBool,
    heartbeat: AtomicI64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LockStatus {
    pub engaged: bool,
    pub keyboard: bool,
    pub platform: &'static str,
}

fn platform() -> &'static str {
    if cfg!(target_os = "linux") {
        match std::env::var("XDG_SESSION_TYPE").as_deref() {
            Ok("wayland") => "wayland",
            _ => "x11",
        }
    } else {
        std::env::consts::OS
    }
}

fn status(app: &AppHandle) -> LockStatus {
    let l = app.state::<Lockdown>();
    LockStatus {
        engaged: l.engaged.load(Ordering::Relaxed),
        keyboard: l.keyboard.load(Ordering::Relaxed),
        platform: platform(),
    }
}

fn emit_status(app: &AppHandle) {
    let _ = app.emit_to("main", "lock:status", status(app));
}

/// Engage or release the lock. Safe to call from any thread.
pub fn apply(app: &AppHandle, lock: bool) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let engaged = handle.state::<Lockdown>().engaged.load(Ordering::Relaxed);
        if lock && !engaged {
            engage(&handle);
        } else if !lock && engaged {
            release(&handle, "policy");
        }
    });
}

fn engage(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let state = app.state::<Lockdown>();
    state.engaged.store(true, Ordering::Relaxed);
    state.heartbeat.store(now_ms(), Ordering::Relaxed);
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_fullscreen(true);
    let _ = win.set_always_on_top(true);
    let _ = win.set_focus();
    #[cfg(target_os = "linux")]
    linux::grab_with_retry(app.clone());
    app.state::<Arc<Engine>>().record("lock_engaged", serde_json::json!({ "platform": platform() }));
    emit_status(app);
}

fn release(app: &AppHandle, reason: &str) {
    let state = app.state::<Lockdown>();
    state.engaged.store(false, Ordering::Relaxed);
    #[cfg(target_os = "linux")]
    linux::ungrab(app);
    state.keyboard.store(false, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(false);
        let _ = win.set_fullscreen(false);
    }
    app.state::<Arc<Engine>>().record("lock_released", serde_json::json!({ "reason": reason }));
    emit_status(app);
}

/// Release now and keep it off for the rest of the session.
fn emergency(app: &AppHandle, reason: &str) {
    if app.state::<Lockdown>().engaged.load(Ordering::Relaxed) {
        release(app, reason);
    }
    app.state::<Arc<Engine>>().disable_lockdown(reason);
    let _ = app.emit_to("main", "lock:emergency", reason);
}

/// Install native handlers. Must run on the main thread after the window exists.
pub fn setup(app: &AppHandle) {
    #[cfg(target_os = "linux")]
    linux::setup(app);
    #[cfg(not(target_os = "linux"))]
    {
        // Watchdog without GTK: a plain thread that hops to the main thread to release.
        let handle = app.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_secs(3));
            watchdog(&handle);
        });
    }
}

fn watchdog(app: &AppHandle) {
    let l = app.state::<Lockdown>();
    if l.engaged.load(Ordering::Relaxed)
        && now_ms() - l.heartbeat.load(Ordering::Relaxed) > HEARTBEAT_TIMEOUT_MS
    {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || emergency(&handle, "ui_unresponsive"));
    }
}

#[tauri::command]
pub fn lock_heartbeat(state: tauri::State<Lockdown>) {
    state.heartbeat.store(now_ms(), Ordering::Relaxed);
}

#[tauri::command]
pub fn lock_status(app: AppHandle) -> LockStatus {
    status(&app)
}

#[cfg(target_os = "linux")]
mod linux {
    use super::*;
    use gtk::gdk;
    use gtk::glib;
    use gtk::prelude::*;
    use std::time::Duration;

    fn gdk_window(app: &AppHandle) -> Option<gdk::Window> {
        app.get_webview_window("main")?.gtk_window().ok()?.window()
    }

    fn try_grab(app: &AppHandle) -> bool {
        let Some(win) = gdk_window(app) else { return false };
        let Some(seat) = win.display().default_seat() else { return false };
        // owner_events = true: keys still reach this app's own widgets (editor, dialogs).
        let ok = seat.grab(&win, gdk::SeatCapabilities::KEYBOARD, true, None, None, None)
            == gdk::GrabStatus::Success;
        app.state::<Lockdown>().keyboard.store(ok, Ordering::Relaxed);
        ok
    }

    /// The window has to be mapped and focused before a grab succeeds, which
    /// takes a moment after going fullscreen.
    pub fn grab_with_retry(app: AppHandle) {
        let mut attempts = 0;
        glib::timeout_add_local(Duration::from_millis(150), move || {
            attempts += 1;
            if !app.state::<Lockdown>().engaged.load(Ordering::Relaxed) {
                return glib::ControlFlow::Break;
            }
            if try_grab(&app) || attempts >= 40 {
                emit_status(&app);
                return glib::ControlFlow::Break;
            }
            glib::ControlFlow::Continue
        });
    }

    pub fn ungrab(app: &AppHandle) {
        if let Some(seat) = gdk_window(app).and_then(|w| w.display().default_seat()) {
            seat.ungrab();
        }
    }

    pub fn setup(app: &AppHandle) {
        let Some(gtk_win) = app.get_webview_window("main").and_then(|w| w.gtk_window().ok()) else {
            return;
        };

        let handle = app.clone();
        gtk_win.connect_key_press_event(move |_, ev| {
            let mods = gdk::ModifierType::CONTROL_MASK | gdk::ModifierType::SHIFT_MASK | gdk::ModifierType::MOD1_MASK;
            if ev.keyval() == gdk::keys::constants::Escape
                && ev.state().contains(mods)
                && handle.state::<Lockdown>().engaged.load(Ordering::Relaxed)
            {
                emergency(&handle, "emergency_key");
                return glib::Propagation::Stop;
            }
            glib::Propagation::Proceed
        });

        // Re-grab if focus came back (e.g. after a system dialog).
        let handle = app.clone();
        gtk_win.connect_focus_in_event(move |_, _| {
            let l = handle.state::<Lockdown>();
            if l.engaged.load(Ordering::Relaxed) && !l.keyboard.load(Ordering::Relaxed) {
                try_grab(&handle);
                emit_status(&handle);
            }
            glib::Propagation::Proceed
        });

        let handle = app.clone();
        glib::timeout_add_local(Duration::from_secs(3), move || {
            watchdog(&handle);
            glib::ControlFlow::Continue
        });
    }
}

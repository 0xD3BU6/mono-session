// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // WebKitGTK's DMA-BUF renderer causes flicker and stale frames with several
    // webviews in one window on many Linux GPU/compositor setups. Set
    // MONO_SESSION_DMABUF=1 to keep it on.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
        && std::env::var_os("MONO_SESSION_DMABUF").is_none()
    {
        // Safe: runs before any other thread is started.
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    mono_session_lib::run()
}

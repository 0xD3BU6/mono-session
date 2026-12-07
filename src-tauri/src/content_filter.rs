//! WebKit content blocker for research-browser tabs (Linux).
//!
//! The navigation handler only sees page loads. This filter is enforced by
//! WebKit's network layer for every request a page makes: scripts, iframes,
//! fetch/XHR, websockets, images, media. It stops embedded "Ask AI" widgets and
//! pages that call AI APIs straight from the browser.
//!
//! The safe webkit2gtk bindings don't wrap UserContentFilterStore, so this uses
//! the C API. Everything here runs on the GTK main thread.

use std::cell::Cell;
use std::ffi::{c_void, CString};
use std::path::Path;

use gtk::gio;
use gtk::glib;
use gtk::glib::translate::ToGlibPtr;
use webkit2gtk::ffi;
use webkit2gtk::WebViewExt;

thread_local! {
    static FILTER: Cell<*mut ffi::WebKitUserContentFilter> = const { Cell::new(std::ptr::null_mut()) };
    static STORE: Cell<*mut ffi::WebKitUserContentFilterStore> = const { Cell::new(std::ptr::null_mut()) };
}

struct Pending {
    bytes: *mut glib::ffi::GBytes,
    on_ready: Box<dyn FnOnce()>,
}

unsafe extern "C" fn saved(source: *mut glib::gobject_ffi::GObject, res: *mut gio::ffi::GAsyncResult, data: glib::ffi::gpointer) {
    // SAFETY: `data` is the Box<Pending> leaked in `compile`; reclaimed exactly once here.
    let pending = unsafe { Box::from_raw(data as *mut Pending) };
    let mut err: *mut glib::ffi::GError = std::ptr::null_mut();
    // SAFETY: `source` is the store the save was started on, `res` its result.
    let filter = unsafe { ffi::webkit_user_content_filter_store_save_finish(source as *mut _, res, &mut err) };
    unsafe { glib::ffi::g_bytes_unref(pending.bytes) };
    if filter.is_null() {
        let msg = if err.is_null() {
            "unknown error".to_string()
        } else {
            // SAFETY: non-null GError from WebKit; freed after reading.
            let m = unsafe { std::ffi::CStr::from_ptr((*err).message) }.to_string_lossy().into_owned();
            unsafe { glib::ffi::g_error_free(err) };
            m
        };
        eprintln!("mono-session: AI content filter failed to compile: {msg}");
        return;
    }
    FILTER.with(|f| {
        let old = f.replace(filter);
        if !old.is_null() {
            unsafe { ffi::webkit_user_content_filter_unref(old) };
        }
    });
    (pending.on_ready)();
}

/// Compile `json` (WebKit content-blocker rules) in the background, then call
/// `on_ready` so open tabs can pick it up.
pub fn compile(store_dir: &Path, json: String, on_ready: impl FnOnce() + 'static) {
    let _ = std::fs::create_dir_all(store_dir);
    let store = STORE.with(|s| {
        if s.get().is_null() {
            let path = CString::new(store_dir.to_string_lossy().as_bytes()).unwrap_or_default();
            // SAFETY: valid C string; the store lives for the rest of the process.
            s.set(unsafe { ffi::webkit_user_content_filter_store_new(path.as_ptr()) });
        }
        s.get()
    });
    let bytes = unsafe { glib::ffi::g_bytes_new(json.as_ptr() as *const c_void, json.len()) };
    let pending = Box::into_raw(Box::new(Pending { bytes, on_ready: Box::new(on_ready) }));
    let id = c"mono-ai-blocklist";
    // SAFETY: store and bytes are valid; `pending` is reclaimed in `saved`.
    unsafe {
        ffi::webkit_user_content_filter_store_save(store, id.as_ptr(), bytes, std::ptr::null_mut(), Some(saved), pending as glib::ffi::gpointer);
    }
}

/// Attach the compiled filter to a tab. No-op until compilation has finished.
pub fn apply(webview: &webkit2gtk::WebView) {
    let filter = FILTER.with(|f| f.get());
    if filter.is_null() {
        return;
    }
    if let Some(ucm) = webview.user_content_manager() {
        let ptr: *mut ffi::WebKitUserContentManager = ucm.to_glib_none().0;
        // SAFETY: both pointers are live GObjects; WebKit refs the filter.
        unsafe {
            ffi::webkit_user_content_manager_remove_all_filters(ptr);
            ffi::webkit_user_content_manager_add_filter(ptr, filter);
        }
    }
}

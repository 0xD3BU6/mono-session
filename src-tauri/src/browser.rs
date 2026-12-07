//! Research browser. Each tab is a native wry webview placed over the browser
//! panel of the app UI. Tabs have no IPC access to the app.
//!
//! Linux: Tauri packs child webviews into a vertical GtkBox, which ignores
//! positions. Instead the app UI webview becomes the main child of a GtkOverlay
//! and each tab webview is an overlay child. The overlay's `get-child-position`
//! signal returns the browser panel's exact rectangle, so GTK allocates the tab
//! precisely that size and the page reflows whenever the panel moves or resizes.
//!
//! Whether AI destinations are blocked is decided by the session engine's
//! policy, not by the browser.

use crate::blocklist::{Blocklist, Verdict};
use crate::db::Db;
use crate::engine::Engine;
use crate::settings::KEY_SEARCH_ENGINE;
use serde::Serialize;
use std::cell::RefCell;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use url::Url;

thread_local! {
    // wry webviews are not Send; they live on the main thread only.
    static TABS: RefCell<HashMap<String, wry::WebView>> = RefCell::new(HashMap::new());
    static CONTEXT: RefCell<Option<wry::WebContext>> = const { RefCell::new(None) };
    #[cfg(target_os = "linux")]
    static HOST: RefCell<Option<gtk::Overlay>> = const { RefCell::new(None) };
    /// Rectangle (x, y, width, height) of the browser panel, in overlay coordinates.
    #[cfg(target_os = "linux")]
    static PANEL_RECT: std::cell::Cell<(i32, i32, i32, i32)> = const { std::cell::Cell::new((0, 0, 1, 1)) };
}

pub struct BrowserConfig {
    pub data_dir: PathBuf,
}

/// Compile the AI content blocker from the current blocklist and attach it to
/// open tabs when ready. Main thread only (Linux).
#[cfg(target_os = "linux")]
pub fn compile_filter(app: &AppHandle) {
    let dir = app.state::<BrowserConfig>().data_dir.join("content-filters");
    let json = app.state::<Blocklist>().content_blocker_json();
    let handle = app.clone();
    crate::content_filter::compile(&dir, json, move || refresh_filters(&handle));
}

/// Re-attach the compiled filter to every open tab (only while AI is blocked).
#[cfg(target_os = "linux")]
fn refresh_filters(app: &AppHandle) {
    use wry::WebViewExtUnix;
    if !app.state::<Arc<Engine>>().blocks_ai() {
        return;
    }
    TABS.with(|t| {
        for wv in t.borrow().values() {
            crate::content_filter::apply(&wv.webview());
        }
    });
}

/// Linux only: move the app UI webview into an overlay that hosts the tabs.
#[cfg(target_os = "linux")]
pub fn install_host(win: &tauri::WebviewWindow) -> Result<(), String> {
    use gtk::glib::translate::ToGlibPtr;
    use gtk::prelude::*;

    /// Every overlay child is a tab webview; only the active one is visible
    /// (GTK doesn't allocate hidden children), and it gets the panel rect.
    unsafe extern "C" fn child_position(
        _overlay: *mut gtk::ffi::GtkOverlay,
        _widget: *mut gtk::ffi::GtkWidget,
        alloc: *mut gtk::gdk::ffi::GdkRectangle,
        _data: gtk::glib::ffi::gpointer,
    ) -> gtk::glib::ffi::gboolean {
        let (x, y, w, h) = PANEL_RECT.with(|r| r.get());
        // SAFETY: GTK passes a valid out-pointer for the allocation.
        unsafe {
            (*alloc).x = x;
            (*alloc).y = y;
            (*alloc).width = w.max(1);
            (*alloc).height = h.max(1);
        }
        gtk::glib::ffi::GTRUE
    }

    let vbox = win.default_vbox().map_err(|e| e.to_string())?;
    let ui = vbox
        .children()
        .into_iter()
        .find(|w| w.type_().name() == "WebKitWebView")
        .ok_or("App webview not found")?;
    let overlay = gtk::Overlay::new();
    vbox.remove(&ui);
    overlay.add(&ui);
    // SAFETY: the callback signature matches GtkOverlay::get-child-position; the
    // closure data is a boxed unit that glib frees when the overlay is destroyed.
    unsafe {
        let obj: *mut gtk::glib::gobject_ffi::GObject = overlay.upcast_ref::<gtk::glib::Object>().to_glib_none().0;
        gtk::glib::signal::connect_raw(
            obj,
            c"get-child-position".as_ptr(),
            Some(std::mem::transmute::<*const (), unsafe extern "C" fn()>(child_position as *const ())),
            Box::into_raw(Box::new(())),
        );
    }
    vbox.pack_start(&overlay, true, true, 0);
    overlay.show_all();
    HOST.with(|h| *h.borrow_mut() = Some(overlay));
    Ok(())
}

fn valid_id(id: &str) -> Result<(), String> {
    if !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        Ok(())
    } else {
        Err("Invalid tab id".into())
    }
}

#[derive(Clone, Serialize)]
struct PageEvent {
    id: String,
    url: String,
    loading: bool,
}

#[derive(Clone, Serialize)]
struct TitleEvent {
    id: String,
    title: String,
}

#[derive(Clone, Serialize)]
struct BlockedEvent {
    id: String,
    url: String,
    rule: Option<String>,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NavResult {
    Navigated { url: String },
    Blocked { url: String, rule: Option<String> },
}

/// Address-bar input -> URL: a full URL, a bare domain, or a search query.
pub fn resolve_input(input: &str, engine: &str) -> Result<Url, String> {
    let s = input.trim();
    if s.is_empty() {
        return Err("Empty address".into());
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("about:") {
        return Url::parse(s).map_err(|e| e.to_string());
    }
    let looks_like_host = !s.contains(char::is_whitespace)
        && (s.contains('.') || lower.starts_with("localhost"))
        && !s.starts_with('.')
        && !s.ends_with('.');
    if looks_like_host {
        let scheme = if lower.starts_with("localhost") || lower.starts_with("127.0.0.1") { "http" } else { "https" };
        if let Ok(u) = Url::parse(&format!("{scheme}://{s}")) {
            return Ok(u);
        }
    }
    let q: String = url::form_urlencoded::byte_serialize(s.as_bytes()).collect();
    let u = match engine {
        // udm=14 is Google's plain "Web" results view, without AI Overviews.
        "google" => format!("https://www.google.com/search?udm=14&q={q}"),
        "bing" => format!("https://www.bing.com/search?q={q}"),
        // DuckDuckGo's no-AI endpoint disables AI-assisted answers.
        _ => format!("https://noai.duckduckgo.com/?q={q}"),
    };
    Url::parse(&u).map_err(|e| e.to_string())
}

/// The engine policy decides whether AI rules apply; disallowed schemes are always blocked.
fn verdict(app: &AppHandle, url: &Url) -> Verdict {
    let v = app.state::<Blocklist>().check(url);
    match v {
        Verdict::BlockedAi(_) if !app.state::<Arc<Engine>>().blocks_ai() => Verdict::Allow,
        v => v,
    }
}

fn report_block(app: &AppHandle, id: &str, url: &str, rule: Option<String>) {
    if let Some(r) = &rule {
        // Only the matched rule is stored (not the URL) so no browsing history is kept.
        app.state::<Arc<Engine>>().record("ai_blocked", serde_json::json!({ "rule": r }));
    }
    let _ = app.emit_to("main", "browser:blocked", BlockedEvent { id: id.into(), url: url.into(), rule });
}

/// Injected into every page: catches client-side route changes (pushState) to
/// blocked paths, which never reach the native navigation handler.
fn guard_script(app: &AppHandle) -> String {
    if !app.state::<Arc<Engine>>().blocks_ai() {
        return String::new();
    }
    let rules = serde_json::to_string(&app.state::<Blocklist>().rules()).unwrap_or_else(|_| "[]".into());
    format!(
        r#"(function(){{
  if (window.__monoGuard) return; window.__monoGuard = true;
  var rules = {rules};
  function match(href) {{
    try {{
      var u = new URL(href, location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      var h = u.hostname.replace(/\.$/, '').toLowerCase();
      for (var i = 0; i < rules.length; i++) {{
        var r = rules[i];
        if (!(h === r.host || h.endsWith('.' + r.host))) continue;
        if (r.path && !(u.pathname === r.path || u.pathname.indexOf(r.path + '/') === 0)) continue;
        if (r.query.every(function(kv) {{ return u.searchParams.getAll(kv[0]).indexOf(kv[1]) !== -1; }})) return r.raw;
      }}
    }} catch (e) {{}}
    return null;
  }}
  function show(rule) {{
    try {{ window.stop(); }} catch (e) {{}}
    var root = document.documentElement; if (!root) return;
    root.innerHTML = '';
    var body = document.createElement('body');
    body.style.cssText = 'margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#282c33;color:#c8ccd4;font:14px system-ui,sans-serif';
    var box = document.createElement('div'); box.style.cssText = 'max-width:420px;text-align:center';
    var h = document.createElement('h2'); h.textContent = 'Blocked during your AI-free session'; h.style.cssText = 'color:#dec184;font-weight:600';
    var p = document.createElement('p'); p.textContent = 'This page matches the rule "' + rule + '". Use Back to return.';
    box.appendChild(h); box.appendChild(p); body.appendChild(box); root.appendChild(body);
  }}
  ['pushState', 'replaceState'].forEach(function(m) {{
    var orig = history[m];
    history[m] = function(state, title, url) {{
      if (url != null) {{ var r = match(String(url)); if (r) {{ show(r); return; }} }}
      return orig.apply(this, arguments);
    }};
  }});
  function guard() {{ var r = match(location.href); if (r) show(r); }}
  window.addEventListener('popstate', guard);
  window.addEventListener('hashchange', guard);
  window.__monoShow = show;
}})();"#
    ) + AI_PAGE_DETECTOR
}

/// Blocks unknown AI chat sites (wrappers, mirrors, new model playgrounds) that
/// no list could keep up with. A page is blocked only when BOTH appear:
///   1. a prompt box: a textarea / contenteditable / text input whose placeholder
///      or label reads like a chat prompt ("Message…", "Ask anything", "Enter a prompt")
///   2. AI branding in the page chrome: title, meta tags, headings, buttons, a
///      model picker ("GPT-4o", "Claude", "Llama 3", "temperature"…)
/// Only page chrome is read, never post bodies, so a Stack Overflow question that
/// mentions ChatGPT stays readable.
const AI_PAGE_DETECTOR: &str = r#"
(function(){
  if (window.__monoDetector) return; window.__monoDetector = true;
  var SAFE = /(^|\.)(stackoverflow\.com|stackexchange\.com|github\.com|gitlab\.com|developer\.mozilla\.org|docs\.rs|crates\.io|rust-lang\.org|python\.org|devdocs\.io|cppreference\.com|wikipedia\.org|duckduckgo\.com|google\.com|bing\.com|reddit\.com|youtube\.com|npmjs\.com|pypi\.org|go\.dev|kernel\.org|man7\.org)$/;
  if (SAFE.test(location.hostname)) return;
  var PROMPT = /(message\s+\S|ask\s+(me\s+)?anything|ask\s+(ai|a\s+question|.*\bai\b)|send\s+a\s+message|chat\s+with|talk\s+to|type\s+(your|a)\s+(prompt|message)|enter\s+(a|your)\s+prompt|your\s+prompt|write\s+a\s+prompt|how\s+can\s+i\s+help|what\s+can\s+i\s+help|describe\s+what\s+you\s+want|what\s+do\s+you\s+want\s+to\s+(build|create|know))/i;
  var AI = /\b(chat\s?gpt|gpt[-\s]?[345o]|openai|claude|anthropic|gemini|llama\s?\d|mistral|mixtral|deepseek|qwen|grok|copilot|perplexity|llms?|large\s+language\s+model|language\s+model|ai\s+(assistant|chat|chatbot|model|agent|answer|search|writer|tutor|coder|code)|chatbot|ask\s+ai|model\s*:|temperature|max\s+tokens|system\s+prompt|new\s+chat|regenerate)\b/i;

  function chromeText() {
    var parts = [document.title];
    document.querySelectorAll('meta[name=description],meta[property="og:title"],meta[property="og:site_name"],meta[name=application-name]')
      .forEach(function(m){ parts.push(m.getAttribute('content') || ''); });
    document.querySelectorAll('h1,h2,header,nav,button,[role=button],select,option,label,[aria-label]').forEach(function(el, i){
      if (i > 400) return;
      parts.push(el.getAttribute('aria-label') || '', (el.textContent || '').slice(0, 80));
    });
    return parts.join(' \n ');
  }
  function promptBox() {
    var els = document.querySelectorAll('textarea, [contenteditable=""], [contenteditable=true], input[type=text], input:not([type])');
    for (var i = 0; i < els.length && i < 60; i++) {
      var el = els[i], r = el.getBoundingClientRect();
      if (r.width < 200 || r.height < 18) continue;
      var hint = [el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('data-placeholder'), el.getAttribute('title')].join(' ');
      if (PROMPT.test(hint)) return true;
      // Big empty textarea with a send button next to it is the classic chat layout.
      if (el.tagName === 'TEXTAREA' && r.width > 400) {
        var box = el.closest('form, div');
        if (box && box.querySelector('button[type=submit], button[aria-label*="end" i], button[data-testid*="send" i]')) return true;
      }
    }
    return false;
  }
  var done = false;
  function scan() {
    if (done || !document.body) return;
    if (promptBox() && AI.test(chromeText())) {
      done = true;
      if (window.__monoShow) window.__monoShow('AI chat page');
    }
  }
  document.addEventListener('DOMContentLoaded', scan);
  window.addEventListener('load', scan);
  // Chat apps render late; keep checking for the first 20 seconds.
  var n = 0, t = setInterval(function(){ scan(); if (++n > 20 || done) clearInterval(t); }, 1000);
})();
"#;

/// Create a tab webview. Main thread only.
fn create_tab(app: &AppHandle, id: &str, url: &Url) -> Result<(), String> {
    let data_dir = app.state::<BrowserConfig>().data_dir.clone();
    let script = guard_script(app);
    let (a_nav, a_new, a_load, a_title) = (app.clone(), app.clone(), app.clone(), app.clone());
    let (i_nav, i_new, i_load, i_title) = (id.to_string(), id.to_string(), id.to_string(), id.to_string());

    let webview = CONTEXT.with(|ctx| -> Result<wry::WebView, String> {
        let mut ctx = ctx.borrow_mut();
        let ctx = ctx.get_or_insert_with(|| wry::WebContext::new(Some(data_dir)));
        let builder = wry::WebViewBuilder::new_with_web_context(ctx)
            .with_url(url.as_str())
            .with_initialization_script(script)
            .with_visible(false)
            .with_devtools(false)
            .with_background_color((40, 44, 51, 255))
            .with_navigation_handler(move |u: String| {
                let Ok(parsed) = Url::parse(&u) else { return false };
                match verdict(&a_nav, &parsed) {
                    Verdict::Allow => true,
                    Verdict::BlockedAi(rule) => {
                        report_block(&a_nav, &i_nav, &u, Some(rule));
                        false
                    }
                    Verdict::BlockedScheme => {
                        report_block(&a_nav, &i_nav, &u, None);
                        false
                    }
                }
            })
            // Popups and target=_blank links open as tabs in our tab strip.
            .with_new_window_req_handler(move |u: String, _features| {
                if let Ok(parsed) = Url::parse(&u) {
                    match verdict(&a_new, &parsed) {
                        Verdict::Allow => {
                            let _ = a_new.emit_to("main", "browser:new-tab", serde_json::json!({ "url": u }));
                        }
                        Verdict::BlockedAi(rule) => report_block(&a_new, &i_new, &u, Some(rule)),
                        Verdict::BlockedScheme => {}
                    }
                }
                wry::NewWindowResponse::Deny
            })
            .with_on_page_load_handler(move |ev, url| {
                let loading = matches!(ev, wry::PageLoadEvent::Started);
                let _ = a_load.emit_to("main", "browser:page", PageEvent { id: i_load.clone(), url, loading });
            })
            .with_document_title_changed_handler(move |title| {
                let _ = a_title.emit_to("main", "browser:title", TitleEvent { id: i_title.clone(), title });
            })
            // Downloads are outside the research workflow.
            .with_download_started_handler(|_, _| false);

        #[cfg(target_os = "linux")]
        {
            use gtk::prelude::*;
            use wry::{WebViewBuilderExtUnix, WebViewExtUnix};
            HOST.with(|h| {
                let h = h.borrow();
                let overlay = h.as_ref().ok_or("Browser host is not ready")?;
                // wry adds the view to a container on creation; build it in a
                // temporary box, then move it into the overlay as an overlay child.
                let holder = gtk::Box::new(gtk::Orientation::Vertical, 0);
                let wv = builder.build_gtk(&holder).map_err(|e| e.to_string())?;
                let widget = wv.webview();
                if app.state::<Arc<Engine>>().blocks_ai() {
                    crate::content_filter::apply(&widget);
                }
                holder.remove(&widget);
                overlay.add_overlay(&widget);
                widget.set_visible(false);
                Ok(wv)
            })
        }
        #[cfg(not(target_os = "linux"))]
        {
            let win = app.get_webview_window("main").ok_or("Main window missing")?;
            builder.build_as_child(&win).map_err(|e| e.to_string())
        }
    })?;
    TABS.with(|t| t.borrow_mut().insert(id.to_string(), webview));
    Ok(())
}

fn with_tab(id: &str, f: impl FnOnce(&wry::WebView)) {
    TABS.with(|t| {
        if let Some(wv) = t.borrow().get(id) {
            f(wv);
        }
    });
}

fn on_main(app: &AppHandle, f: impl FnOnce(&AppHandle) + Send + 'static) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || f(&handle));
}

/// Run on the GTK main thread and await the result without blocking an async worker.
async fn on_main_result<T: Send + 'static>(
    app: &AppHandle,
    timeout_ms: u64,
    f: impl FnOnce(&AppHandle) -> T + Send + 'static,
) -> Result<T, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    on_main(app, move |app| {
        let _ = tx.send(f(app));
    });
    tokio::time::timeout(std::time::Duration::from_millis(timeout_ms), rx)
        .await
        .map_err(|_| "Browser did not respond".to_string())?
        .map_err(|_| "Browser did not respond".to_string())
}

#[tauri::command]
pub async fn browser_navigate(app: AppHandle, db: State<'_, Arc<Db>>, id: String, input: String) -> Result<NavResult, String> {
    valid_id(&id)?;
    let engine = db.get_setting(KEY_SEARCH_ENGINE)?.unwrap_or_default();
    let url = resolve_input(&input, &engine)?;
    match verdict(&app, &url) {
        Verdict::Allow => {}
        Verdict::BlockedAi(rule) => {
            app.state::<Arc<Engine>>().record("ai_blocked", serde_json::json!({ "rule": rule }));
            return Ok(NavResult::Blocked { url: url.to_string(), rule: Some(rule) });
        }
        Verdict::BlockedScheme => return Ok(NavResult::Blocked { url: url.to_string(), rule: None }),
    }
    let target = url.clone();
    on_main_result(&app, 10_000, move |app| {
        let exists = TABS.with(|t| t.borrow().contains_key(&id));
        if exists {
            let mut r = Ok(());
            with_tab(&id, |wv| r = wv.load_url(target.as_str()).map_err(|e| e.to_string()));
            r
        } else {
            create_tab(app, &id, &target)
        }
    })
    .await??;
    Ok(NavResult::Navigated { url: url.to_string() })
}

#[tauri::command]
pub fn browser_check(app: AppHandle, db: State<Arc<Db>>, input: String) -> Result<NavResult, String> {
    let engine = db.get_setting(KEY_SEARCH_ENGINE)?.unwrap_or_default();
    let url = resolve_input(&input, &engine)?;
    // The test tool on the home screen always shows what a session would block.
    Ok(match app.state::<Blocklist>().check(&url) {
        Verdict::Allow => NavResult::Navigated { url: url.to_string() },
        Verdict::BlockedAi(rule) => NavResult::Blocked { url: url.to_string(), rule: Some(rule) },
        Verdict::BlockedScheme => NavResult::Blocked { url: url.to_string(), rule: None },
    })
}

#[tauri::command]
pub async fn browser_action(app: AppHandle, id: String, action: String) -> Result<(), String> {
    let js = match action.as_str() {
        "back" => Some("history.back()"),
        "forward" => Some("history.forward()"),
        "stop" => Some("window.stop()"),
        "reload" => None,
        _ => return Err("Unknown action".into()),
    };
    on_main(&app, move |_| {
        with_tab(&id, |wv| {
            let _ = match js {
                Some(js) => wv.evaluate_script(js),
                None => wv.reload(),
            };
        })
    });
    Ok(())
}

#[tauri::command]
pub async fn browser_url(app: AppHandle, id: String) -> Option<String> {
    on_main_result(&app, 2_000, move |_| {
        let mut url = None;
        with_tab(&id, |wv| url = wv.url().ok());
        url
    })
    .await
    .ok()
    .flatten()
}

/// Place the active tab over the browser panel (CSS pixels) and hide the rest.
#[tauri::command]
pub async fn browser_layout(
    app: AppHandle,
    active: Option<String>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    visible: bool,
) -> Result<(), String> {
    on_main(&app, move |_| {
        #[cfg(target_os = "linux")]
        PANEL_RECT.with(|r| r.set((x.round() as i32, y.round() as i32, width.round() as i32, height.round() as i32)));
        TABS.with(|tabs| {
            for (id, wv) in tabs.borrow().iter() {
                let show = visible && width >= 1.0 && height >= 1.0 && active.as_deref() == Some(id.as_str());
                #[cfg(target_os = "linux")]
                {
                    use gtk::prelude::*;
                    use wry::WebViewExtUnix;
                    let widget = wv.webview();
                    if widget.is_visible() != show {
                        widget.set_visible(show);
                    }
                }
                #[cfg(not(target_os = "linux"))]
                {
                    if show {
                        let _ = wv.set_bounds(wry::Rect {
                            position: wry::dpi::LogicalPosition::new(x, y).into(),
                            size: wry::dpi::LogicalSize::new(width, height).into(),
                        });
                    }
                    let _ = wv.set_visible(show);
                }
            }
        });
        #[cfg(target_os = "linux")]
        HOST.with(|h| {
            use gtk::prelude::*;
            if let Some(overlay) = h.borrow().as_ref() {
                overlay.queue_allocate();
            }
        });
    });
    Ok(())
}

#[tauri::command]
pub async fn browser_close_tab(app: AppHandle, id: String) {
    on_main(&app, move |_| {
        // Dropping the wry webview destroys the native widget.
        TABS.with(|t| t.borrow_mut().remove(&id));
    });
}

#[tauri::command]
pub async fn browser_close_all(app: AppHandle) {
    on_main(&app, |_| TABS.with(|t| t.borrow_mut().clear()));
}

#[cfg(test)]
mod tests {
    use super::resolve_input;

    #[test]
    fn resolves_inputs() {
        assert_eq!(resolve_input("docs.rs", "").unwrap().as_str(), "https://docs.rs/");
        assert_eq!(resolve_input("localhost:3000", "").unwrap().as_str(), "http://localhost:3000/");
        assert!(resolve_input("rust borrow checker", "")
            .unwrap()
            .as_str()
            .starts_with("https://noai.duckduckgo.com/?q=rust+borrow+checker"));
        assert!(resolve_input("vec push", "google").unwrap().as_str().contains("udm=14"));
        assert_eq!(
            resolve_input("https://example.com/a?b=1", "").unwrap().as_str(),
            "https://example.com/a?b=1"
        );
    }
}

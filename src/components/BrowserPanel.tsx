import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeft, ArrowRight, Globe, Lock, Plus, RotateCw, Search, ShieldCheck, ShieldOff, Star, X } from "lucide-react";
import { api } from "../lib/api";
import type { Bookmark } from "../lib/types";
import { useBrowser, type Tab } from "../state/browser";
import { useUi } from "../state/ui";
import { IconButton } from "./FileTree";

let focusAddress: (() => void) | null = null;
export function focusBrowserAddress() {
  focusAddress?.();
}

export function BrowserPanel() {
  const tabs = useBrowser((s) => s.tabs);
  const activeId = useBrowser((s) => s.active);
  const { newTab, closeTab, setActive } = useBrowser.getState();
  const tab = tabs.find((t) => t.id === activeId) ?? null;
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);

  const reloadBookmarks = () => void api.bookmarkList().then(setBookmarks, () => {});
  useEffect(reloadBookmarks, []);

  useBrowserEvents();
  const viewport = useNativeLayout(tab);

  return (
    <div className="browser">
      <div className="tab-bar browser-tabs" onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
        {tabs.map((t) => (
          <div
            key={t.id}
            className={`browser-tab ${t.id === activeId ? "active" : ""}`}
            title={t.url || t.title}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                closeTab(t.id);
              } else if (e.button === 0) setActive(t.id);
            }}
          >
            {t.loading ? <span className="spinner" /> : t.blocked ? <ShieldOff size={12} className="blocked-icon" /> : <Globe size={12} />}
            <span className="tab-label">{t.title || t.url || "New tab"}</span>
            <button
              className="tab-close"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                closeTab(t.id);
              }}
            >
              <X size={12} className="x" />
            </button>
          </div>
        ))}
        <IconButton title="New tab (Ctrl+T)" onClick={() => void newTab()}>
          <Plus size={14} />
        </IconButton>
        <div className="tab-bar-fill" />
      </div>

      {tab && <Toolbar tab={tab} bookmarks={bookmarks} onBookmarksChanged={reloadBookmarks} />}

      {tab && tab.hasView && !tab.blocked && bookmarks.length > 0 && (
        <div className="bookmarks-bar">
          {bookmarks.map((b) => (
            <button key={b.id} title={b.url} onClick={() => void useBrowser.getState().navigate(tab.id, b.url)}>
              {b.title}
            </button>
          ))}
        </div>
      )}

      {tab?.notice && (
        <div className="browser-notice">
          <ShieldOff size={13} />
          <span>
            Blocked {hostOf(tab.notice.url)}
            {tab.notice.rule ? ` (AI rule "${tab.notice.rule}")` : " (link type not allowed)"}
          </span>
          <IconButton title="Dismiss" onClick={() => useBrowser.getState().update(tab.id, { notice: null })}>
            <X size={12} />
          </IconButton>
        </div>
      )}

      <div className="browser-viewport" ref={viewport}>
        {!tab && (
          <div className="browser-empty">
            <button className="button" onClick={() => void newTab()}>
              <Plus size={13} /> New tab
            </button>
          </div>
        )}
        {tab?.blocked && <BlockedPage tab={tab} />}
        {tab && !tab.blocked && !tab.hasView && (
          <NewTabPage tab={tab} bookmarks={bookmarks} onBookmarksChanged={reloadBookmarks} />
        )}
      </div>
    </div>
  );
}

function Toolbar({ tab, bookmarks, onBookmarksChanged }: { tab: Tab; bookmarks: Bookmark[]; onBookmarksChanged: () => void }) {
  const [value, setValue] = useState(tab.url);
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setValue(tab.blocked ? tab.blocked.url : tab.url);
  }, [tab.url, tab.blocked, tab.id, editing]);

  useEffect(() => {
    focusAddress = () => {
      input.current?.focus();
      input.current?.select();
    };
    return () => {
      focusAddress = null;
    };
  }, []);

  const bookmark = bookmarks.find((b) => b.url === tab.url);
  const act = (a: "back" | "forward" | "reload" | "stop") => {
    if (tab.blocked) {
      useBrowser.getState().update(tab.id, { blocked: null });
      return;
    }
    void api.browserAction(tab.id, a);
  };

  async function toggleBookmark() {
    if (!tab.url) return;
    if (bookmark) await api.bookmarkRemove(bookmark.id);
    else await api.bookmarkAdd(tab.title, tab.url);
    onBookmarksChanged();
  }

  const secure = tab.url.startsWith("https://");

  return (
    <div className="browser-toolbar">
      <IconButton title="Back" onClick={() => act("back")}>
        <ArrowLeft size={14} />
      </IconButton>
      <IconButton title="Forward" disabled={!!tab.blocked} onClick={() => act("forward")}>
        <ArrowRight size={14} />
      </IconButton>
      <IconButton title={tab.loading ? "Stop" : "Reload"} disabled={!tab.hasView} onClick={() => act(tab.loading ? "stop" : "reload")}>
        {tab.loading ? <X size={14} /> : <RotateCw size={13} />}
      </IconButton>
      <form
        className="address"
        onSubmit={(e) => {
          e.preventDefault();
          setEditing(false);
          input.current?.blur();
          void useBrowser.getState().navigate(tab.id, value);
        }}
      >
        {secure ? <Lock size={11} className="address-lock" /> : <Globe size={11} className="address-lock" />}
        <input
          ref={input}
          value={value}
          spellCheck={false}
          placeholder="Search or enter address"
          onFocus={(e) => {
            setEditing(true);
            e.currentTarget.select();
          }}
          onBlur={() => setEditing(false)}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setValue(tab.url);
              input.current?.blur();
            }
          }}
        />
      </form>
      <IconButton
        title={bookmark ? "Remove bookmark" : "Bookmark this page"}
        active={!!bookmark}
        disabled={!tab.url}
        onClick={() => void toggleBookmark()}
      >
        <Star size={13} fill={bookmark ? "currentColor" : "none"} />
      </IconButton>
    </div>
  );
}

function BlockedPage({ tab }: { tab: Tab }) {
  const info = tab.blocked!;
  return (
    <div className="blocked-page">
      <ShieldOff size={32} className="blocked-icon" />
      <h2>Blocked during your AI-free session</h2>
      <code className="blocked-url">{info.url}</code>
      <p className="muted">
        {info.rule
          ? `This address matches the AI blocklist rule "${info.rule}".`
          : "This kind of link can't be opened in the research browser."}
      </p>
      <p className="muted small">Try the official docs, a search engine, GitHub issues or Stack Overflow instead.</p>
      <button className="button" onClick={() => useBrowser.getState().update(tab.id, { blocked: null })}>
        {tab.hasView ? "Back to previous page" : "Back to new tab"}
      </button>
    </div>
  );
}

/** Where a new-tab search goes. "web" uses the configured engine (no-AI mode). */
const SCOPES: { id: string; label: string; url?: (q: string) => string }[] = [
  { id: "web", label: "Web" },
  { id: "so", label: "Stack Overflow", url: (q) => `https://stackoverflow.com/search?q=${q}` },
  { id: "gh", label: "GitHub", url: (q) => `https://github.com/search?q=${q}` },
  { id: "mdn", label: "MDN", url: (q) => `https://developer.mozilla.org/en-US/search?q=${q}` },
  { id: "docsrs", label: "docs.rs", url: (q) => `https://docs.rs/releases/search?query=${q}` },
  { id: "py", label: "Python", url: (q) => `https://docs.python.org/3/search.html?q=${q}` },
  { id: "devdocs", label: "DevDocs", url: (q) => `https://devdocs.io/#q=${q}` },
];

function NewTabPage({
  tab,
  bookmarks,
  onBookmarksChanged,
}: {
  tab: Tab;
  bookmarks: Bookmark[];
  onBookmarksChanged: () => void;
}) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState(() => localStorage.getItem("mono:search-scope") ?? "web");
  const input = useRef<HTMLInputElement>(null);
  const active = SCOPES.find((s) => s.id === scope) ?? SCOPES[0];

  useEffect(() => input.current?.focus(), [tab.id]);

  function pickScope(id: string) {
    setScope(id);
    localStorage.setItem("mono:search-scope", id);
    input.current?.focus();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    const target = active.url ? active.url(encodeURIComponent(q)) : q;
    void useBrowser.getState().navigate(tab.id, target);
  }

  return (
    <div className="newtab">
      <div className="newtab-inner">
        <div className="newtab-mark">
          <span className="logo">◐</span> Research
        </div>
        <h2 className="newtab-title">Read the source. Find the answer.</h2>

        <form className="newtab-search" onSubmit={submit}>
          <Search size={16} className="newtab-search-icon" />
          <input
            ref={input}
            value={query}
            spellCheck={false}
            placeholder={active.id === "web" ? "Search the web, or type an address" : `Search ${active.label}`}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Tab cycles through search scopes, like a search engine switcher.
              if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                const i = SCOPES.findIndex((s) => s.id === active.id);
                pickScope(SCOPES[(i + 1) % SCOPES.length].id);
              }
            }}
          />
          <kbd>↵</kbd>
        </form>
        <div className="scope-row">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`scope ${s.id === active.id ? "active" : ""}`}
              onClick={() => pickScope(s.id)}
            >
              {s.label}
            </button>
          ))}
          <span className="scope-hint">Tab to switch</span>
        </div>

        {bookmarks.length > 0 && (
          <>
            <div className="newtab-section">Quick links</div>
            <div className="quick-grid">
              {bookmarks.map((b) => (
                <div key={b.id} className="quick-link" title={b.url}>
                  <button className="quick-main" onClick={() => void useBrowser.getState().navigate(tab.id, b.url)}>
                    <SiteIcon url={b.url} title={b.title} />
                    <span className="quick-text">
                      <span className="quick-title">{b.title}</span>
                      <span className="quick-host">{hostOf(b.url).replace(/^www\./, "")}</span>
                    </span>
                  </button>
                  <button
                    className="quick-remove"
                    title="Remove"
                    onClick={() => void api.bookmarkRemove(b.id).then(onBookmarksChanged)}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="newtab-foot">
          <ShieldCheck size={13} /> AI assistants and AI answer engines are blocked in this browser.
        </div>
      </div>
    </div>
  );
}

/** The site's own favicon (requested from the site itself), or its first letter. */
function SiteIcon({ url, title }: { url: string; title: string }) {
  const [failed, setFailed] = useState(false);
  let origin = "";
  try {
    origin = new URL(url).origin;
  } catch {
    /* letter fallback */
  }
  return (
    <span className="site-icon">
      {!failed && origin ? (
        <img src={`${origin}/favicon.ico`} alt="" onError={() => setFailed(true)} />
      ) : (
        <span>{title.slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** Wire native webview events to the tab store. */
function useBrowserEvents() {
  useEffect(() => {
    const store = useBrowser.getState;
    const unlisten = [
      listen<{ id: string; url: string; loading: boolean }>("browser:page", ({ payload }) => {
        const tab = store().tabs.find((t) => t.id === payload.id);
        if (!tab) return;
        store().update(payload.id, { url: payload.url, loading: payload.loading, title: tab.title || payload.url });
      }),
      listen<{ id: string; title: string }>("browser:title", ({ payload }) => {
        if (payload.title) store().update(payload.id, { title: payload.title });
      }),
      listen<{ id: string; url: string; rule: string | null }>("browser:blocked", ({ payload }) => {
        store().onBlocked(payload.id, { url: payload.url, rule: payload.rule });
      }),
      listen<{ url: string }>("browser:new-tab", ({ payload }) => void store().newTab(payload.url)),
    ];
    // Single-page apps change the URL without a page load; poll the active tab.
    const poll = window.setInterval(async () => {
      const { active, tabs } = store();
      const tab = tabs.find((t) => t.id === active);
      if (!tab?.hasView || tab.blocked) return;
      const url = await api.browserUrl(tab.id);
      if (url && url !== tab.url && url !== "about:blank") store().update(tab.id, { url });
    }, 1500);
    return () => {
      unlisten.forEach((p) => void p.then((f) => f()));
      window.clearInterval(poll);
    };
  }, []);
}

/**
 * Keep the active tab's native webview over the viewport element. It follows
 * the panel live while docks are dragged; it only hides for modals and pickers
 * because native views draw above the app UI.
 */
function useNativeLayout(tab: Tab | null) {
  const ref = useRef<HTMLDivElement>(null);
  const showNative = !!tab && tab.hasView && !tab.blocked;
  const tabId = tab?.id ?? null;
  const browserOpen = useUi((s) => s.browserOpen);
  const modals = useUi((s) => s.modals);
  const overlay = useUi((s) => s.overlay);
  const visible = showNative && browserOpen && modals === 0 && overlay === null;

  useEffect(() => {
    let last = "";
    let frame = 0;
    const sync = () => {
      frame = 0;
      const r = ref.current?.getBoundingClientRect();
      const args = {
        active: tabId,
        // Whole pixels: sub-pixel rects would trigger a native relayout on every tiny change.
        x: Math.round(r?.left ?? 0),
        y: Math.round(r?.top ?? 0),
        width: Math.round(r?.width ?? 0),
        height: Math.round(r?.height ?? 0),
        visible: visible && !!r && r.width > 0,
      };
      const key = JSON.stringify(args);
      if (key !== last) {
        last = key;
        void api.browserLayout(args).catch(() => {});
      }
    };
    // Coalesce bursts (window resize, dock toggles) into one native update per frame.
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    sync();
    const ro = new ResizeObserver(schedule);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener("resize", schedule);
    // Safety net for layout shifts that don't resize the viewport (e.g. a dock opening on the left).
    const t = window.setInterval(schedule, 1000);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.clearInterval(t);
    };
  }, [tabId, visible]);

  useEffect(
    () => () => void api.browserLayout({ active: null, x: 0, y: 0, width: 0, height: 0, visible: false }).catch(() => {}),
    [],
  );

  return ref;
}

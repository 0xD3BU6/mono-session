import { create } from "zustand";
import { api, errorMessage } from "../lib/api";

export interface BlockInfo {
  url: string;
  rule: string | null;
}

export interface Tab {
  id: string;
  /** Last committed URL. Empty for a new-tab page. */
  url: string;
  title: string;
  loading: boolean;
  /** True once a native webview exists for this tab. */
  hasView: boolean;
  /** Full-page block state (address bar / new tab hit a blocked destination). */
  blocked: BlockInfo | null;
  /** Transient banner when an in-page navigation was blocked. */
  notice: BlockInfo | null;
}

interface BrowserState {
  tabs: Tab[];
  active: string | null;
  error: string | null;

  newTab: (input?: string) => Promise<void>;
  navigate: (id: string, input: string) => Promise<void>;
  closeTab: (id: string) => void;
  setActive: (id: string) => void;
  update: (id: string, patch: Partial<Tab>) => void;
  onBlocked: (id: string, info: BlockInfo) => void;
  reset: () => void;
}

const newId = () => crypto.randomUUID();

function blankTab(id: string): Tab {
  return { id, url: "", title: "New tab", loading: false, hasView: false, blocked: null, notice: null };
}

const noticeTimers = new Map<string, number>();

export const useBrowser = create<BrowserState>((set, get) => ({
  tabs: [],
  active: null,
  error: null,

  newTab: async (input) => {
    const id = newId();
    set({ tabs: [...get().tabs, blankTab(id)], active: id });
    if (input) await get().navigate(id, input);
  },

  navigate: async (id, input) => {
    if (!input.trim()) return;
    try {
      const res = await api.browserNavigate(id, input);
      if (!get().tabs.some((t) => t.id === id)) {
        // Tab was closed while navigating.
        void api.browserCloseTab(id);
        return;
      }
      if (res.kind === "blocked") {
        get().update(id, { blocked: { url: res.url, rule: res.rule } });
      } else {
        get().update(id, { url: res.url, hasView: true, blocked: null, loading: true });
      }
    } catch (e) {
      set({ error: errorMessage(e) });
    }
  },

  closeTab: (id) => {
    const tabs = get().tabs;
    const idx = tabs.findIndex((t) => t.id === id);
    const next = tabs.filter((t) => t.id !== id);
    let active = get().active;
    if (active === id) active = next[Math.min(idx, next.length - 1)]?.id ?? null;
    set({ tabs: next, active });
    void api.browserCloseTab(id);
  },

  setActive: (id) => set({ active: id }),

  update: (id, patch) =>
    set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) }),

  onBlocked: (id, info) => {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab) return;
    if (!tab.url) {
      // Nothing was ever shown in this tab, so show the full blocked page.
      get().update(id, { blocked: info, loading: false });
      return;
    }
    get().update(id, { notice: info, loading: false });
    window.clearTimeout(noticeTimers.get(id));
    noticeTimers.set(
      id,
      window.setTimeout(() => get().update(id, { notice: null }), 8000),
    );
  },

  reset: () => {
    set({ tabs: [], active: null, error: null });
    void api.browserCloseAll();
  },
}));

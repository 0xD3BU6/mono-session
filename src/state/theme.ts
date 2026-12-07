import { create } from "zustand";
import { api } from "../lib/api";
import { applyCssVars, DEFAULT_THEME, themeById } from "../lib/themes";

const CACHE_KEY = "mono:theme";

interface ThemeStore {
  /** Saved theme. */
  id: string;
  /** Theme currently shown (differs from `id` while previewing in the picker). */
  shown: string;
  select: (id: string) => void;
  preview: (id: string | null) => void;
}

const initial = themeById(localStorage.getItem(CACHE_KEY) ?? DEFAULT_THEME).id;
// Apply before first paint to avoid a flash of the default theme.
applyCssVars(themeById(initial));

export const useTheme = create<ThemeStore>((set, get) => ({
  id: initial,
  shown: initial,
  select: (id) => {
    const t = themeById(id);
    localStorage.setItem(CACHE_KEY, t.id);
    set({ id: t.id, shown: t.id });
    void api.setTheme(t.id).catch(() => {});
  },
  preview: (id) => set({ shown: id ? themeById(id).id : get().id }),
}));

useTheme.subscribe((s, prev) => {
  if (s.shown !== prev.shown) applyCssVars(themeById(s.shown));
});

/** The local cache can be stale (e.g. a fresh WebKit profile); SQLite is the source of truth. */
export function syncThemeFromSettings() {
  void api.settingsGet().then((s) => {
    if (s.theme && s.theme !== useTheme.getState().id) {
      localStorage.setItem(CACHE_KEY, themeById(s.theme).id);
      useTheme.setState({ id: themeById(s.theme).id, shown: themeById(s.theme).id });
    }
  }, () => {});
}

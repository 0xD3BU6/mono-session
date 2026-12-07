import { useSyncExternalStore } from "react";
// Single source of truth: the palettes the desktop app ships.
import { THEMES, type AppTheme } from "../../../src/lib/themes";

export { THEMES, type AppTheme };

const KEY = "mono-site-theme";

function mix(a: string, b: string, pct: number) {
  return `color-mix(in srgb, ${a} ${pct}%, ${b})`;
}

/** Map an app palette onto shadcn's tokens. */
function apply(t: AppTheme) {
  const u = t.ui;
  const vars: Record<string, string> = {
    "--background": u.editor,
    "--foreground": u.text,
    "--card": u.panel,
    "--card-foreground": u.text,
    "--popover": u.elevated,
    "--popover-foreground": u.text,
    "--primary": u.accent,
    "--primary-foreground": u.onAccent,
    "--secondary": mix(u.text, u.panel, 8),
    "--secondary-foreground": u.text,
    "--muted": u.panel,
    "--muted-foreground": u.muted,
    "--accent": mix(u.text, u.panel, 9),
    "--accent-foreground": u.text,
    "--destructive": u.red,
    "--border": u.borderSoft,
    "--input": u.border,
    "--ring": u.accent,
    "--chrome": u.chrome,
    "--faint": u.faint,
    "--c-green": u.green,
    "--c-yellow": u.yellow,
    "--c-red": u.red,
    "--c-purple": u.purple,
    "--c-cyan": u.cyan,
  };
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.appearance = t.appearance;
  root.classList.toggle("dark", t.appearance === "dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", u.editor);
}

let current = THEMES.find((t) => t.id === safeGet())?.id ?? THEMES[0].id;
const listeners = new Set<() => void>();

function safeGet() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setTheme(id: string) {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0];
  current = t.id;
  apply(t);
  try {
    localStorage.setItem(KEY, t.id);
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

export function initTheme() {
  apply(THEMES.find((t) => t.id === current) ?? THEMES[0]);
}

export function useThemeId() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => current,
  );
}

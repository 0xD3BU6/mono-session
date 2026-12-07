/**
 * App themes. Each theme sets the UI palette (CSS variables), the Shiki
 * TextMate theme used for syntax colours, and derived editor/terminal colours.
 */
export interface Palette {
  chrome: string; // title bar, status bar
  panel: string; // docks, tab bars
  editor: string; // editor, active tab
  elevated: string; // menus, dialogs
  border: string;
  borderSoft: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  onAccent: string; // text on accent-coloured buttons
  green: string;
  yellow: string;
  red: string;
  purple: string;
  cyan: string;
}

export interface AppTheme {
  id: string;
  name: string;
  appearance: "dark" | "light";
  shiki: string;
  ui: Palette;
}

export const THEMES: AppTheme[] = [
  {
    id: "one-dark",
    name: "One Dark",
    appearance: "dark",
    shiki: "one-dark-pro",
    ui: {
      chrome: "#3b414d", panel: "#2f343e", editor: "#282c33", elevated: "#2f343e",
      border: "#464b57", borderSoft: "#363c46", text: "#dce0e5", muted: "#a9afbc", faint: "#878a98",
      accent: "#74ade8", onAccent: "#1c2027", green: "#a1c181", yellow: "#dec184", red: "#d07277",
      purple: "#b477cf", cyan: "#6eb4bf",
    },
  },
  {
    id: "one-light",
    name: "One Light",
    appearance: "light",
    shiki: "one-light",
    ui: {
      chrome: "#dcdcdd", panel: "#ebebec", editor: "#fafafa", elevated: "#ffffff",
      border: "#c9c9ca", borderSoft: "#dfdfe0", text: "#242529", muted: "#58585a", faint: "#7f8188",
      accent: "#5c78e2", onAccent: "#ffffff", green: "#669f59", yellow: "#a48819", red: "#d36151",
      purple: "#a449ab", cyan: "#3a82b7",
    },
  },
  {
    id: "ayu-dark",
    name: "Ayu Dark",
    appearance: "dark",
    shiki: "ayu-dark",
    ui: {
      chrome: "#0b0e14", panel: "#131721", editor: "#0d1017", elevated: "#1b202a",
      border: "#2d3640", borderSoft: "#1b222b", text: "#bfbdb6", muted: "#8a8986", faint: "#5c6773",
      accent: "#e6b450", onAccent: "#0b0e14", green: "#aad94c", yellow: "#ffb454", red: "#f07178",
      purple: "#d2a6ff", cyan: "#95e6cb",
    },
  },
  {
    id: "gruvbox-dark",
    name: "Gruvbox Dark",
    appearance: "dark",
    shiki: "gruvbox-dark-medium",
    ui: {
      chrome: "#3c3836", panel: "#32302f", editor: "#282828", elevated: "#3c3836",
      border: "#504945", borderSoft: "#3c3836", text: "#ebdbb2", muted: "#bdae93", faint: "#928374",
      accent: "#83a598", onAccent: "#1d2021", green: "#b8bb26", yellow: "#fabd2f", red: "#fb4934",
      purple: "#d3869b", cyan: "#8ec07c",
    },
  },
  {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    appearance: "dark",
    shiki: "catppuccin-mocha",
    ui: {
      chrome: "#11111b", panel: "#181825", editor: "#1e1e2e", elevated: "#24273a",
      border: "#45475a", borderSoft: "#313244", text: "#cdd6f4", muted: "#a6adc8", faint: "#7f849c",
      accent: "#89b4fa", onAccent: "#11111b", green: "#a6e3a1", yellow: "#f9e2af", red: "#f38ba8",
      purple: "#cba6f7", cyan: "#94e2d5",
    },
  },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    appearance: "dark",
    shiki: "tokyo-night",
    ui: {
      chrome: "#13141c", panel: "#16161e", editor: "#1a1b26", elevated: "#1f2335",
      border: "#2f3549", borderSoft: "#232433", text: "#c0caf5", muted: "#a9b1d6", faint: "#565f89",
      accent: "#7aa2f7", onAccent: "#13141c", green: "#9ece6a", yellow: "#e0af68", red: "#f7768e",
      purple: "#bb9af7", cyan: "#7dcfff",
    },
  },
  {
    id: "rose-pine",
    name: "Rosé Pine",
    appearance: "dark",
    shiki: "rose-pine",
    ui: {
      chrome: "#26233a", panel: "#1f1d2e", editor: "#191724", elevated: "#26233a",
      border: "#403d52", borderSoft: "#2a2740", text: "#e0def4", muted: "#908caa", faint: "#6e6a86",
      accent: "#c4a7e7", onAccent: "#191724", green: "#9ccfd8", yellow: "#f6c177", red: "#eb6f92",
      purple: "#c4a7e7", cyan: "#9ccfd8",
    },
  },
  {
    id: "github-light",
    name: "GitHub Light",
    appearance: "light",
    shiki: "github-light",
    ui: {
      chrome: "#eaeef2", panel: "#f6f8fa", editor: "#ffffff", elevated: "#ffffff",
      border: "#d0d7de", borderSoft: "#e5e9ee", text: "#1f2328", muted: "#59636e", faint: "#818b98",
      accent: "#0969da", onAccent: "#ffffff", green: "#1a7f37", yellow: "#9a6700", red: "#cf222e",
      purple: "#8250df", cyan: "#1b7c83",
    },
  },
];

export const DEFAULT_THEME = "one-dark";

export function themeById(id: string | null | undefined): AppTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

const VAR_NAMES: Record<keyof Palette, string> = {
  chrome: "--chrome", panel: "--panel", editor: "--editor", elevated: "--elevated",
  border: "--border", borderSoft: "--border-soft", text: "--text", muted: "--muted", faint: "--faint",
  accent: "--accent", onAccent: "--on-accent", green: "--green", yellow: "--yellow", red: "--red",
  purple: "--purple", cyan: "--cyan",
};

export function applyCssVars(theme: AppTheme) {
  const root = document.documentElement;
  for (const [key, name] of Object.entries(VAR_NAMES)) {
    root.style.setProperty(name, theme.ui[key as keyof Palette]);
  }
  root.style.colorScheme = theme.appearance;
  root.dataset.appearance = theme.appearance;
}

/** #rrggbb + alpha (0..1) -> #rrggbbaa, the format Monaco and xterm accept. */
export function alpha(hex: string, a: number): string {
  return hex.slice(0, 7) + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");
}

/** Editor chrome colours from the palette so the editor blends with the UI. */
export function editorColors(t: AppTheme): Record<string, string> {
  const u = t.ui;
  return {
    "editor.background": u.editor,
    "editor.foreground": u.text,
    "editorLineNumber.foreground": u.faint,
    "editorLineNumber.activeForeground": u.text,
    "editor.lineHighlightBackground": alpha(u.text, 0.045),
    "editor.lineHighlightBorder": "#00000000",
    "editor.selectionBackground": alpha(u.accent, 0.25),
    "editor.inactiveSelectionBackground": alpha(u.accent, 0.12),
    "editor.wordHighlightBackground": alpha(u.accent, 0.1),
    "editorCursor.foreground": u.accent,
    "editorIndentGuide.background1": u.borderSoft,
    "editorIndentGuide.activeBackground1": u.border,
    "editorBracketMatch.background": alpha(u.accent, 0.15),
    "editorBracketMatch.border": "#00000000",
    "editorGutter.background": u.editor,
    "editorWidget.background": u.elevated,
    "editorWidget.border": u.border,
    "editorHoverWidget.background": u.elevated,
    "editorHoverWidget.border": u.border,
    "editorSuggestWidget.background": u.elevated,
    "editorSuggestWidget.border": u.border,
    "editorSuggestWidget.selectedBackground": alpha(u.text, 0.1),
    "editorStickyScroll.background": u.editor,
    "editorStickyScrollHover.background": u.panel,
    "scrollbarSlider.background": alpha(u.text, 0.13),
    "scrollbarSlider.hoverBackground": alpha(u.text, 0.22),
    "scrollbarSlider.activeBackground": alpha(u.text, 0.3),
    "scrollbar.shadow": "#00000000",
    "input.background": u.editor,
    "input.border": u.border,
    focusBorder: u.accent,
  };
}

export function terminalTheme(t: AppTheme) {
  const u = t.ui;
  const dark = t.appearance === "dark";
  return {
    background: u.editor,
    foreground: u.text,
    cursor: u.accent,
    cursorAccent: u.editor,
    selectionBackground: alpha(u.accent, 0.3),
    black: dark ? u.borderSoft : u.text,
    red: u.red,
    green: u.green,
    yellow: u.yellow,
    blue: u.accent,
    magenta: u.purple,
    cyan: u.cyan,
    white: dark ? u.muted : u.faint,
    brightBlack: u.faint,
    brightRed: u.red,
    brightGreen: u.green,
    brightYellow: u.yellow,
    brightBlue: u.accent,
    brightMagenta: u.purple,
    brightCyan: u.cyan,
    brightWhite: dark ? u.text : u.muted,
  };
}

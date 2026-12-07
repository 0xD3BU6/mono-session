import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import TsWorker from "monaco-editor/language/typescript/ts.worker?worker";
import JsonWorker from "monaco-editor/language/json/json.worker?worker";
import CssWorker from "monaco-editor/language/css/css.worker?worker";
import HtmlWorker from "monaco-editor/language/html/html.worker?worker";
import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { shikiToMonaco } from "@shikijs/monaco";
import { LANGUAGES } from "./languages";
import { editorColors, THEMES } from "./themes";
import { useTheme } from "../state/theme";

const THEME_LOADERS: Record<string, () => Promise<{ default: Record<string, any> }>> = {
  "one-dark-pro": () => import("@shikijs/themes/one-dark-pro"),
  "one-light": () => import("@shikijs/themes/one-light"),
  "ayu-dark": () => import("@shikijs/themes/ayu-dark"),
  "gruvbox-dark-medium": () => import("@shikijs/themes/gruvbox-dark-medium"),
  "catppuccin-mocha": () => import("@shikijs/themes/catppuccin-mocha"),
  "tokyo-night": () => import("@shikijs/themes/tokyo-night"),
  "rose-pine": () => import("@shikijs/themes/rose-pine"),
  "github-light": () => import("@shikijs/themes/github-light"),
};

declare global {
  interface Window {
    MonacoEnvironment?: monaco.Environment;
  }
}

window.MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    switch (label) {
      case "typescript":
      case "javascript":
        return new TsWorker();
      case "json":
        return new JsonWorker();
      case "css":
      case "scss":
        return new CssWorker();
      case "html":
        return new HtmlWorker();
      default:
        return new EditorWorker();
    }
  },
};

// Files open one at a time without a project-wide program, so semantic errors
// (unresolved imports) would be noise. Keep syntax checking.
for (const d of [monaco.typescript.typescriptDefaults, monaco.typescript.javascriptDefaults]) {
  d.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
  d.setCompilerOptions({
    target: monaco.typescript.ScriptTarget.ESNext,
    allowNonTsExtensions: true,
    jsx: monaco.typescript.JsxEmit.Preserve,
    allowJs: true,
  });
}

/** TextMate grammars via Shiki replace Monaco's simpler built-in tokenizers. */
async function setupHighlighting() {
  const highlighter = await createHighlighterCore({
    // Each app theme gets its own Monaco theme: TextMate token colours from
    // Shiki, editor surfaces from the app palette.
    themes: THEMES.map((t) =>
      (THEME_LOADERS[t.shiki] ?? THEME_LOADERS["one-dark-pro"])().then((m) => ({
        ...m.default,
        name: t.id,
        colors: { ...m.default.colors, ...editorColors(t) },
      })),
    ),
    langs: [
      import("@shikijs/langs/rust"),
      import("@shikijs/langs/toml"),
      import("@shikijs/langs/typescript"),
      import("@shikijs/langs/tsx"),
      import("@shikijs/langs/javascript"),
      import("@shikijs/langs/python"),
      import("@shikijs/langs/go"),
      import("@shikijs/langs/c"),
      import("@shikijs/langs/cpp"),
      import("@shikijs/langs/java"),
      import("@shikijs/langs/kotlin"),
      import("@shikijs/langs/csharp"),
      import("@shikijs/langs/zig"),
      import("@shikijs/langs/swift"),
      import("@shikijs/langs/ruby"),
      import("@shikijs/langs/php"),
      import("@shikijs/langs/lua"),
      import("@shikijs/langs/haskell"),
      import("@shikijs/langs/elixir"),
      import("@shikijs/langs/json"),
      import("@shikijs/langs/jsonc"),
      import("@shikijs/langs/yaml"),
      import("@shikijs/langs/markdown"),
      import("@shikijs/langs/html"),
      import("@shikijs/langs/css"),
      import("@shikijs/langs/scss"),
      import("@shikijs/langs/xml"),
      import("@shikijs/langs/sql"),
      import("@shikijs/langs/shellscript"),
      import("@shikijs/langs/docker"),
      import("@shikijs/langs/make"),
      import("@shikijs/langs/ini"),
      import("@shikijs/langs/diff"),
      import("@shikijs/langs/vue"),
      import("@shikijs/langs/svelte"),
    ],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  // Shiki only attaches to languages Monaco knows about; register the rest.
  const known = new Set(monaco.languages.getLanguages().map((l) => l.id));
  for (const l of LANGUAGES) {
    if (!known.has(l.id)) monaco.languages.register({ id: l.id, aliases: [l.label] });
  }
  shikiToMonaco(highlighter, monaco as never);
  monaco.editor.setTheme(useTheme.getState().shown);
  useTheme.subscribe((st, prev) => {
    if (st.shown !== prev.shown) monaco.editor.setTheme(st.shown);
  });
}

export function currentEditorTheme(): string {
  return useTheme.getState().shown;
}

export const ready: Promise<void> = setupHighlighting().catch((e) => {
  console.error("Syntax highlighting unavailable", e);
});

export { monaco };

/**
 * File -> language id. Ids match Shiki grammar names so TextMate highlighting
 * (the same grammars VS Code and Zed-like editors use) applies directly.
 */
interface Lang {
  id: string;
  label: string;
  exts?: string[];
  names?: string[];
}

export const LANGUAGES: Lang[] = [
  { id: "rust", label: "Rust", exts: ["rs"] },
  { id: "toml", label: "TOML", exts: ["toml"], names: ["cargo.lock", "pipfile", "poetry.lock"] },
  { id: "typescript", label: "TypeScript", exts: ["ts", "mts", "cts"] },
  { id: "tsx", label: "TSX", exts: ["tsx"] },
  { id: "javascript", label: "JavaScript", exts: ["js", "mjs", "cjs", "jsx"] },
  { id: "python", label: "Python", exts: ["py", "pyi", "pyw"] },
  { id: "go", label: "Go", exts: ["go"], names: ["go.mod", "go.sum"] },
  { id: "c", label: "C", exts: ["c", "h"] },
  { id: "cpp", label: "C++", exts: ["cpp", "cc", "cxx", "hpp", "hh", "hxx"] },
  { id: "java", label: "Java", exts: ["java"] },
  { id: "kotlin", label: "Kotlin", exts: ["kt", "kts"] },
  { id: "csharp", label: "C#", exts: ["cs"] },
  { id: "zig", label: "Zig", exts: ["zig"] },
  { id: "swift", label: "Swift", exts: ["swift"] },
  { id: "ruby", label: "Ruby", exts: ["rb"], names: ["gemfile", "rakefile"] },
  { id: "php", label: "PHP", exts: ["php"] },
  { id: "lua", label: "Lua", exts: ["lua"] },
  { id: "haskell", label: "Haskell", exts: ["hs"] },
  { id: "elixir", label: "Elixir", exts: ["ex", "exs"] },
  { id: "json", label: "JSON", exts: ["json", "jsonl"], names: [".prettierrc"] },
  { id: "jsonc", label: "JSON with Comments", exts: ["jsonc"], names: ["tsconfig.json", ".eslintrc"] },
  { id: "yaml", label: "YAML", exts: ["yaml", "yml"] },
  { id: "markdown", label: "Markdown", exts: ["md", "markdown", "mdx"] },
  { id: "html", label: "HTML", exts: ["html", "htm"] },
  { id: "css", label: "CSS", exts: ["css"] },
  { id: "scss", label: "SCSS", exts: ["scss"] },
  { id: "xml", label: "XML", exts: ["xml", "svg", "plist"] },
  { id: "sql", label: "SQL", exts: ["sql"] },
  { id: "shellscript", label: "Shell", exts: ["sh", "bash", "zsh", "fish"], names: [".bashrc", ".zshrc", ".profile"] },
  { id: "docker", label: "Dockerfile", exts: ["dockerfile"], names: ["dockerfile", "containerfile"] },
  { id: "make", label: "Makefile", exts: ["mk"], names: ["makefile", "gnumakefile"] },
  { id: "ini", label: "INI", exts: ["ini", "cfg", "conf"], names: [".editorconfig", ".gitconfig"] },
  { id: "diff", label: "Diff", exts: ["diff", "patch"] },
  { id: "vue", label: "Vue", exts: ["vue"] },
  { id: "svelte", label: "Svelte", exts: ["svelte"] },
];

const byName = new Map<string, string>();
const byExt = new Map<string, string>();
for (const l of LANGUAGES) {
  l.names?.forEach((n) => byName.set(n, l.id));
  l.exts?.forEach((e) => byExt.set(e, l.id));
}

export function languageForPath(path: string): string {
  const name = (path.split(/[\\/]/).pop() ?? "").toLowerCase();
  const known = byName.get(name);
  if (known) return known;
  const dot = name.lastIndexOf(".");
  if (dot >= 0) return byExt.get(name.slice(dot + 1)) ?? "plaintext";
  return "plaintext";
}

export function languageLabel(id: string): string {
  return LANGUAGES.find((l) => l.id === id)?.label ?? "Plain Text";
}

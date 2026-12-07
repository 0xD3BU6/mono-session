import {
  Braces,
  ChevronDown,
  ChevronRight,
  Cog,
  Database,
  File,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Hash,
  Image,
  Lock,
  Package,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";

interface IconSpec {
  icon: LucideIcon;
  color: string;
}

const CODE = (color: string): IconSpec => ({ icon: FileCode2, color });

const BY_NAME: Record<string, IconSpec> = {
  "cargo.toml": { icon: Package, color: "#dea584" },
  "package.json": { icon: Package, color: "#a1c181" },
  "cargo.lock": { icon: Lock, color: "#878a98" },
  "package-lock.json": { icon: Lock, color: "#878a98" },
  "pnpm-lock.yaml": { icon: Lock, color: "#878a98" },
  "yarn.lock": { icon: Lock, color: "#878a98" },
  ".gitignore": { icon: GitBranch, color: "#d07277" },
  ".gitattributes": { icon: GitBranch, color: "#d07277" },
  dockerfile: { icon: Cog, color: "#6eb4bf" },
  makefile: { icon: Cog, color: "#bf956a" },
};

const BY_EXT: Record<string, IconSpec> = {
  rs: CODE("#dea584"),
  ts: CODE("#519aba"),
  tsx: CODE("#519aba"),
  mts: CODE("#519aba"),
  js: CODE("#dec184"),
  jsx: CODE("#dec184"),
  mjs: CODE("#dec184"),
  py: CODE("#6eb4bf"),
  go: CODE("#6eb4bf"),
  c: CODE("#74ade8"),
  h: CODE("#74ade8"),
  cpp: CODE("#b477cf"),
  hpp: CODE("#b477cf"),
  java: CODE("#d07277"),
  kt: CODE("#b477cf"),
  cs: CODE("#a1c181"),
  zig: CODE("#dec184"),
  swift: CODE("#d07277"),
  rb: CODE("#d07277"),
  php: CODE("#b477cf"),
  lua: CODE("#74ade8"),
  html: CODE("#d07277"),
  vue: CODE("#a1c181"),
  svelte: CODE("#d07277"),
  json: { icon: Braces, color: "#dec184" },
  jsonc: { icon: Braces, color: "#dec184" },
  toml: { icon: Cog, color: "#a9afbc" },
  yaml: { icon: Cog, color: "#a9afbc" },
  yml: { icon: Cog, color: "#a9afbc" },
  ini: { icon: Cog, color: "#a9afbc" },
  md: { icon: FileText, color: "#74ade8" },
  txt: { icon: FileText, color: "#a9afbc" },
  css: { icon: Hash, color: "#74ade8" },
  scss: { icon: Hash, color: "#d07277" },
  sh: { icon: SquareTerminal, color: "#a1c181" },
  bash: { icon: SquareTerminal, color: "#a1c181" },
  zsh: { icon: SquareTerminal, color: "#a1c181" },
  sql: { icon: Database, color: "#dec184" },
  db: { icon: Database, color: "#878a98" },
  sqlite: { icon: Database, color: "#878a98" },
  lock: { icon: Lock, color: "#878a98" },
  png: { icon: Image, color: "#b477cf" },
  jpg: { icon: Image, color: "#b477cf" },
  jpeg: { icon: Image, color: "#b477cf" },
  gif: { icon: Image, color: "#b477cf" },
  svg: { icon: Image, color: "#dec184" },
  webp: { icon: Image, color: "#b477cf" },
};

const DEFAULT: IconSpec = { icon: File, color: "#a9afbc" };

export function fileIconSpec(name: string): IconSpec {
  const lower = name.toLowerCase();
  if (BY_NAME[lower]) return BY_NAME[lower];
  const dot = lower.lastIndexOf(".");
  return (dot >= 0 && BY_EXT[lower.slice(dot + 1)]) || DEFAULT;
}

export function FileIcon({ name, size = 14 }: { name: string; size?: number }) {
  const { icon: Icon, color } = fileIconSpec(name);
  return <Icon size={size} color={color} strokeWidth={1.75} className="file-icon" />;
}

export function FolderIcon({ open, size = 14 }: { open: boolean; size?: number }) {
  const Icon = open ? FolderOpen : Folder;
  return <Icon size={size} color="#a9afbc" strokeWidth={1.75} className="file-icon" />;
}

export function Chevron({ open, size = 14 }: { open: boolean; size?: number }) {
  const Icon = open ? ChevronDown : ChevronRight;
  return <Icon size={size} strokeWidth={1.75} className="chevron" />;
}

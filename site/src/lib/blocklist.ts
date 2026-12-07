// The exact rule file the desktop app compiles in.
import RAW from "../../../src-tauri/default-blocklist.txt?raw";

interface Rule {
  raw: string;
  host: string;
  path: string;
  query: [string, string][];
}

/** Same rule format and matching as src-tauri/src/blocklist.rs. */
export const RULES: Rule[] = RAW.split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"))
  .map((raw) => {
    const rest = raw.replace(/^https?:\/\//, "").replace(/^\*\./, "");
    const cut = rest.search(/[/?]/);
    const host = (cut === -1 ? rest : rest.slice(0, cut)).replace(/^www\./, "").toLowerCase();
    const [p, q = ""] = (cut === -1 ? "" : rest.slice(cut)).split("?");
    return { raw, host, path: p.replace(/\/$/, ""), query: [...new URLSearchParams(q)] };
  });

export type Verdict =
  | { kind: "blocked"; rule: string; url: string }
  | { kind: "allowed"; url: string }
  | { kind: "scheme"; url: string }
  | { kind: "invalid" };

export function check(input: string): Verdict | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { kind: "invalid" };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { kind: "scheme", url: u.href };
  const h = u.hostname.replace(/\.$/, "").toLowerCase();
  for (const r of RULES) {
    if (!(h === r.host || h.endsWith("." + r.host))) continue;
    if (r.path && !(u.pathname === r.path || u.pathname.startsWith(r.path + "/"))) continue;
    if (r.query.every(([k, v]) => u.searchParams.getAll(k).includes(v))) return { kind: "blocked", rule: r.raw, url: u.href };
  }
  return { kind: "allowed", url: u.href };
}

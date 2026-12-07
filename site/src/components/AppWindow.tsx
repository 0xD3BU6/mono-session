import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { ChevronDown, ChevronRight, FileCode2, Folder, Globe, Lock, ShieldCheck, ShieldOff } from "lucide-react";

type Tok = [string, "" | "k" | "t" | "f" | "c" | "s"];

// "\n" breaks lines. Token classes map to theme colours below.
const CODE: Tok[] = [
  ["use", "k"], [" std::collections::", ""], ["HashMap", "t"], [";\n\n", ""],
  ["// written by a human, at 2am, on purpose\n", "c"],
  ["pub struct ", "k"], ["Lru", "t"], ["<K, V> {\n", ""],
  ["    cap", ""], [": ", ""], ["usize", "t"], [",\n", ""],
  ["    map", ""], [": ", ""], ["HashMap", "t"], ["<K, ", ""], ["usize", "t"], [">,\n", ""],
  ["}\n\n", ""],
  ["impl", "k"], ["<K: ", ""], ["Hash", "t"], [" + ", ""], ["Eq", "t"], [", V> ", ""], ["Lru", "t"], ["<K, V> {\n", ""],
  ["    pub fn ", "k"], ["get", "f"], ["(&", ""], ["mut ", "k"], ["self", "k"], [", k: &K) -> ", ""], ["Option", "t"], ["<&V> {\n", ""],
  ["        let ", "k"], ["idx", ""], [" = *", ""], ["self", "k"], [".map.", ""], ["get", "f"], ["(k)?;\n", ""],
  ["        self", "k"], [".", ""], ["touch", "f"], ["(idx);  ", ""], ["// it clicked.\n", "c"],
  ["        ", ""], ["Some", "t"], ["(&", ""], ["self", "k"], [".nodes[idx].val)\n", ""],
  ["    }\n}", ""],
];
const TOTAL = CODE.reduce((n, [t]) => n + t.length, 0);
const COLOR: Record<Tok[1], string> = {
  "": "",
  k: "text-violet",
  t: "text-warn",
  f: "text-primary",
  c: "text-faint italic",
  s: "text-ok",
};

function useTyped() {
  const reduce = useReducedMotion();
  const [n, setN] = useState(reduce ? TOTAL : 0);
  useEffect(() => {
    if (reduce) return;
    let i = 0;
    let t: number;
    const step = () => {
      i = Math.min(TOTAL, i + 1 + Math.floor(Math.random() * 3));
      setN(i);
      t = window.setTimeout(step, i >= TOTAL ? 7000 : 16 + Math.random() * 40);
      if (i >= TOTAL) i = 0;
    };
    t = window.setTimeout(step, 700);
    return () => window.clearTimeout(t);
  }, [reduce]);
  return n;
}

function useCountdown(start: number) {
  const [s, setS] = useState(start);
  useEffect(() => {
    const t = window.setInterval(() => setS((x) => (x > 0 ? x - 1 : start)), 1000);
    return () => window.clearInterval(t);
  }, [start]);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((v) => String(v).padStart(2, "0")).join(":");
}

function Code() {
  const n = useTyped();
  let left = n;
  const out: React.ReactNode[] = [];
  CODE.forEach(([text, cls], i) => {
    if (left <= 0) return;
    const part = text.slice(0, left);
    left -= part.length;
    out.push(
      <span key={i} className={COLOR[cls]}>
        {part}
      </span>,
    );
  });
  const lines = (CODE.map((c) => c[0]).join("").match(/\n/g)?.length ?? 0) + 1;
  return (
    <div className="flex min-h-0 flex-1 overflow-hidden font-mono text-[12.5px] leading-[1.75]">
      <div className="select-none py-3 pr-3 pl-4 text-right text-faint/60">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <pre className="m-0 flex-1 overflow-hidden py-3 pr-4 whitespace-pre text-foreground">
        {out}
        <span className="ml-px inline-block h-[1.15em] w-[2px] translate-y-[3px] animate-blink bg-primary" />
      </pre>
    </div>
  );
}

function TreeRow({ depth = 0, icon, label, active }: { depth?: number; icon: React.ReactNode; label: string; active?: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 py-[3px] pr-2 whitespace-nowrap ${active ? "bg-accent shadow-[inset_2px_0_0_var(--primary)]" : ""}`}
      style={{ paddingLeft: 10 + depth * 12 }}
    >
      {icon}
      <span className={active ? "text-foreground" : "text-muted-foreground"}>{label}</span>
    </div>
  );
}

/** A faithful mock of the Mono Session workspace, drawn with plain elements. */
export function AppWindow() {
  const time = useCountdown(2 * 3600 - 23);
  const rs = <FileCode2 className="size-3 text-[#dea584]" />;
  return (
    <div className="group [perspective:1600px]">
      <div className="overflow-hidden rounded-xl border border-input bg-background shadow-[0_30px_80px_-24px_rgb(0_0_0/0.5)] transition-transform duration-700 ease-out lg:[transform:rotateY(-6deg)_rotateX(3deg)] lg:group-hover:[transform:none]">
        {/* title bar */}
        <div className="grid h-10 grid-cols-[1fr_auto_1fr] items-center border-b bg-chrome px-3.5 text-[12px]">
          <div className="flex items-center gap-3">
            <div className="flex gap-1.5">
              <span className="size-2.5 rounded-full bg-bad/80" />
              <span className="size-2.5 rounded-full bg-warn/80" />
              <span className="size-2.5 rounded-full bg-ok/80" />
            </div>
            <span className="flex items-center gap-1 font-medium">
              lru-cache <ChevronDown className="size-3 text-muted-foreground" />
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-input bg-background py-0.5 pr-3 pl-2.5 font-mono font-medium tabular-nums">
            <span className="size-1.5 rounded-full bg-ok" />
            {time}
          </div>
          <div className="flex justify-end">
            <span className="flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] text-primary">
              <Lock className="size-2.5" /> Locked
            </span>
          </div>
        </div>

        <div className="grid h-[400px] grid-cols-1 text-[11.5px] sm:grid-cols-[132px_1fr] lg:h-[460px] xl:grid-cols-[128px_1fr_184px]">
          {/* project panel */}
          <div className="hidden border-r bg-card py-2 sm:block">
            <div className="px-3 pb-2 text-[10px] font-semibold tracking-wide text-muted-foreground">LRU-CACHE</div>
            <TreeRow icon={<><ChevronDown className="size-3 text-faint" /><Folder className="size-3 text-muted-foreground" /></>} label="src" />
            <TreeRow depth={1} icon={rs} label="lib.rs" active />
            <TreeRow depth={1} icon={rs} label="node.rs" />
            <TreeRow icon={<><ChevronRight className="size-3 text-faint" /><Folder className="size-3 text-muted-foreground" /></>} label="tests" />
            <TreeRow icon={<FileCode2 className="ml-[18px] size-3 text-muted-foreground" />} label="Cargo.toml" />
          </div>

          {/* editor */}
          <div className="flex min-w-0 flex-col">
            <div className="flex h-8 items-stretch border-b bg-card">
              <div className="flex items-center gap-1.5 border-r bg-background px-3">
                {rs} lib.rs
              </div>
              <div className="flex items-center gap-1.5 border-r px-3 text-muted-foreground">
                {rs} node.rs
              </div>
            </div>
            <Code />
          </div>

          {/* research browser */}
          <div className="hidden flex-col border-l bg-card xl:flex">
            <div className="flex h-8 items-stretch border-b">
              <div className="flex items-center gap-1 border-r px-2 text-muted-foreground">
                <Globe className="size-3" /> docs.rs
              </div>
              <div className="flex items-center gap-1 bg-background px-2">
                <ShieldOff className="size-3 text-bad" /> chatgpt.com
              </div>
            </div>
            <div className="m-1.5 truncate rounded-md border border-input bg-card px-2 py-1 text-[10px] text-muted-foreground">
              https://chatgpt.com/
            </div>
            <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-background px-4 text-center">
              <ShieldOff className="size-7 text-bad" />
              <div className="text-[12px] leading-snug font-semibold text-warn">
                Blocked during your
                <br />
                AI-free session
              </div>
              <div className="text-[10px] leading-snug text-faint">
                matches the AI blocklist
                <br />
                rule "chatgpt.com"
              </div>
            </div>
          </div>
        </div>

        {/* status bar */}
        <div className="flex h-7 items-center justify-between border-t bg-chrome px-3.5 text-[11px] text-muted-foreground">
          <span>Ln 14, Col 9 · Rust</span>
          <span className="flex items-center gap-1 text-ok">
            <ShieldCheck className="size-3" /> AI-free
          </span>
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CornerDownLeft } from "lucide-react";
import { Heading, Parallax, Section } from "@/components/Section";
import { check, RULES, type Verdict } from "@/lib/blocklist";
import { setTheme, THEMES, useThemeId } from "@/lib/theme";
import { cn } from "@/lib/utils";

// ------------------------------------------------------------- bouncer

const ROASTS = [
  "bounced. the answer is in the error message. read it.",
  "nope. your brain called, it wants a turn.",
  "denied. stack overflow is right there, champ.",
  "blocked. have you tried thinking about it?",
  "not today. go read the docs.",
];
const TRY = ["claude.ai", "github.com/copilot", "perplexity.ai", "google.com/search?udm=50&q=rust", "stackoverflow.com", "doc.rust-lang.org"];

type Entry = { input: string; v: Verdict; roast: string; id: number };

export function Bouncer() {
  const [value, setValue] = useState("");
  const [log, setLog] = useState<Entry[]>([]);

  function run(input: string) {
    const v = check(input);
    if (!v) return;
    setLog((l) => [{ input: input.trim(), v, roast: ROASTS[Math.floor(Math.random() * ROASTS.length)], id: Date.now() }, ...l].slice(0, 4));
    setValue("");
  }

  return (
    <Section id="bouncer">
      <div className="grid items-start gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <Heading eyebrow="try the bouncer" title="Go on. Try to sneak one past.">
          This runs the {RULES.length} rules built into the app, in your browser, with the same matching: domains,
          subdomains, paths, even query strings like Google's AI mode.
        </Heading>

        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center gap-2 border-b px-4 py-2.5 font-mono text-[12px] text-muted-foreground">
            <span className="flex gap-1.5">
              <span className="size-2.5 rounded-full bg-border" />
              <span className="size-2.5 rounded-full bg-border" />
              <span className="size-2.5 rounded-full bg-border" />
            </span>
            <span className="ml-2">mono-session --check</span>
          </div>

          <div className="bg-background p-4 font-mono text-[13.5px]">
            <form
              className="flex items-center gap-3 rounded-lg border border-input bg-card px-3.5 focus-within:border-ring"
              onSubmit={(e) => {
                e.preventDefault();
                run(value);
              }}
            >
              <span className="shrink-0 whitespace-nowrap text-ok select-none">$ open</span>
              <input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="chatgpt.com"
                spellCheck={false}
                autoComplete="off"
                aria-label="URL to check"
                className="h-11 min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-faint"
              />
              <button
                type="submit"
                className="flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                <CornerDownLeft className="size-3.5" /> enter
              </button>
            </form>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {TRY.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => run(t)}
                  className="rounded-md border border-dashed border-input px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:border-solid hover:text-foreground"
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="mt-4 min-h-[184px] space-y-3 border-t pt-4">
              {log.length === 0 && <p className="text-faint">waiting for your best attempt…</p>}
              <AnimatePresence initial={false}>
                {log.map((e, i) => (
                  <motion.div
                    key={e.id}
                    layout
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: i === 0 ? 1 : 0.45, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                  >
                    <div className="truncate text-muted-foreground">
                      <span className="text-ok">$</span> open {e.input}
                    </div>
                    <Result e={e} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

function Result({ e }: { e: Entry }) {
  const v = e.v;
  if (v.kind === "invalid") return <div className="text-warn">that's not a url. that's a cry for help.</div>;
  if (v.kind === "allowed")
    return (
      <div>
        <span className="text-ok">✓ allowed</span> <span className="text-faint">· go learn something</span>
      </div>
    );
  if (v.kind === "scheme") return <div className="text-bad">⊘ that kind of link doesn't open in the research browser</div>;
  return (
    <div>
      <span className="text-bad">⊘ {e.roast}</span>
      <div className="text-faint">
        matched rule <span className="text-foreground">"{v.rule}"</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- session as git log

const COMMITS: { hash: string; time: string; tag?: [string, string]; msg: string; dim?: boolean }[] = [
  { hash: "a3f9c21", time: "14:00", msg: "start session · 2h · \"implement an LRU cache, no tutorials\"" },
  { hash: "7be04d1", time: "14:02", tag: ["stuck", "text-bad"], msg: "eviction order is backwards" },
  { hash: "19c2e8a", time: "14:19", tag: ["open", "text-primary"], msg: "do I actually need a doubly linked list?" },
  { hash: "e01b7f4", time: "14:33", msg: "⊘ blocked claude.ai (rule \"claude.ai\")", dim: true },
  { hash: "4d0a6f3", time: "14:40", msg: "break · 10 min · timer paused, AI block still on", dim: true },
  { hash: "c81f7b2", time: "15:02", tag: ["learned", "text-violet"], msg: "HashMap + Vec indices beats raw pointers" },
  { hash: "5f9e1d0", time: "15:31", tag: ["solved", "text-ok"], msg: "get() and put() both O(1). no tutorial." },
  { hash: "0f13b4e", time: "16:10", msg: "complete · 2h focused · 1 break · 4 checkpoints · 0 chatbots" },
];

export function SessionLog() {
  return (
    <Section id="session">
      <Heading eyebrow="a session" title="A two-hour session, as seen by git log.">
        Start, get stuck, take a break, figure it out. Every step is recorded locally and ends up in your session
        summary.
      </Heading>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-3 font-mono text-[13px] text-muted-foreground">
          <span className="text-ok">$</span> git log --session lru-cache --oneline --graph
        </div>
        <div className="overflow-x-auto bg-background px-5 py-4 font-mono text-[13.5px] leading-[2.15]">
          {COMMITS.map((c, i) => (
            <motion.div
              key={c.hash}
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.12, duration: 0.35 }}
              className="flex min-w-max items-center gap-4"
            >
              <span className="relative flex w-3 justify-center self-stretch">
                {i < COMMITS.length - 1 && <span className="absolute top-1/2 h-full w-px bg-input" />}
                <span
                  className={cn(
                    "relative z-10 mt-[0.95em] size-2.5 rounded-full border-2 bg-background",
                    i === 0 || i === COMMITS.length - 1 ? "border-primary" : "border-faint",
                  )}
                />
              </span>
              <span className="text-warn">{c.hash}</span>
              <span className="text-faint">{c.time}</span>
              {c.tag && <span className={cn("w-[72px]", c.tag[1])}>[{c.tag[0]}]</span>}
              <span className={c.dim ? "text-muted-foreground" : "text-foreground"}>{c.msg}</span>
              {i === COMMITS.length - 1 && <span className="text-primary">(HEAD → you, but smarter)</span>}
            </motion.div>
          ))}
        </div>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------- shortcuts

/** Only shortcuts that exist in the app. */
const SHORTCUTS: [string[], string][] = [
  [["Ctrl", "P"], "go to file"],
  [["Ctrl", "Shift", "P"], "command palette"],
  [["Ctrl", "Shift", "F"], "search the project"],
  [["Ctrl", "`"], "toggle terminal"],
  [["Ctrl", "T"], "new browser tab"],
  [["Ctrl", "L"], "focus address bar"],
  [["Ctrl", "Shift", "K"], "log a checkpoint"],
  [["Ctrl", "K", "Ctrl", "T"], "switch theme"],
];

function Key({ k }: { k: string }) {
  return (
    <kbd className="inline-flex h-8 min-w-8 items-center justify-center rounded-md border border-b-[3px] border-input bg-card px-2 font-mono text-[12px] text-foreground shadow-[0_1px_0_rgb(0_0_0/0.15)]">
      {k}
    </kbd>
  );
}

export function Shortcuts() {
  return (
    <Section>
      <Heading eyebrow="hands on the keyboard" title="Your mouse can take the afternoon off.">
        Zed-style keybindings. In the terminal, plain Ctrl shortcuts go to your shell, not the app.
      </Heading>
      <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {SHORTCUTS.map(([keys, label], i) => (
          <Parallax key={label} depth={(i % 4) * 0.7} className="flex flex-col gap-4 bg-card p-5 transition-colors hover:bg-accent">
            <div className="flex flex-wrap items-center gap-1">
              {keys.map((k, i) => (
                <Key key={i} k={k} />
              ))}
            </div>
            <span className="font-mono text-[13px] text-muted-foreground">{label}</span>
          </Parallax>
        ))}
      </div>
    </Section>
  );
}

// ------------------------------------------------------------- themes

export function Themes() {
  const active = useThemeId();
  return (
    <Section id="themes">
      <Heading eyebrow="themes" title="Eight themes. Click one. Yes, the whole site changes.">
        The same palettes ship in the app and apply to the editor, terminal and UI together.
      </Heading>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {THEMES.map((t, i) => {
          const u = t.ui;
          const on = t.id === active;
          return (
            <Parallax key={t.id} depth={(i % 4) * 0.9 + Math.floor(i / 4) * 0.6}>
            <button onClick={() => setTheme(t.id)} className="group w-full text-left">
              <div
                className={cn(
                  "overflow-hidden rounded-lg border transition-transform duration-200 group-hover:-translate-y-1",
                  on && "outline-2 outline-offset-4 outline-primary",
                )}
                style={{ background: u.editor, borderColor: u.borderSoft }}
              >
                <div className="flex h-4 items-center gap-1 px-2" style={{ background: u.chrome }}>
                  {[u.red, u.yellow, u.green].map((c) => (
                    <span key={c} className="size-1.5 rounded-full" style={{ background: c }} />
                  ))}
                </div>
                <div className="flex h-24">
                  <div className="w-1/4" style={{ background: u.panel }} />
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    {[
                      [u.purple, "38%"],
                      [u.accent, "72%"],
                      [u.green, "54%"],
                      [u.yellow, "30%"],
                      [u.faint, "62%"],
                    ].map(([c, w], i) => (
                      <span key={i} className="h-1.5 rounded-full" style={{ background: c, width: w, marginLeft: i === 1 || i === 2 ? 10 : 0 }} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between font-mono text-[13px]">
                <span className={on ? "text-foreground" : "text-muted-foreground"}>{t.name.toLowerCase()}</span>
                {on && <Check className="size-4 text-primary" />}
              </div>
            </button>
            </Parallax>
          );
        })}
      </div>
    </Section>
  );
}

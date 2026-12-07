import { useEffect, useState } from "react";
import { Coffee, Database, HardDrive, KeyRound, Lock, Search, SquareTerminal, WifiOff } from "lucide-react";
import { motion } from "motion/react";
import { Heading, Kbd, Section, useDepth } from "@/components/Section";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function Tile({
  className,
  title,
  body,
  depth = 1,
  children,
}: {
  className?: string;
  title: string;
  body: React.ReactNode;
  depth?: number;
  children?: React.ReactNode;
}) {
  const y = useDepth(depth);
  return (
    <motion.div
      style={y ? { y } : undefined}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-input",
        className,
      )}
    >
      {children && <div className="relative flex flex-1 items-center justify-center p-6 pb-0">{children}</div>}
      <div className="relative p-6">
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        <p className="mt-1.5 text-sm text-pretty text-muted-foreground">{body}</p>
      </div>
    </motion.div>
  );
}

/** Ring that fills like a session timer. */
function TimerDemo() {
  const [p, setP] = useState(0.62);
  useEffect(() => {
    const t = window.setInterval(() => setP((x) => (x >= 1 ? 0 : x + 0.0025)), 60);
    return () => window.clearInterval(t);
  }, []);
  const r = 46;
  const c = 2 * Math.PI * r;
  const left = Math.round((1 - p) * 120);
  return (
    <div className="relative grid size-36 place-items-center">
      <svg viewBox="0 0 110 110" className="absolute inset-0 -rotate-90">
        <circle cx="55" cy="55" r={r} fill="none" stroke="var(--border)" strokeWidth="6" />
        <circle
          cx="55"
          cy="55"
          r={r}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
        />
      </svg>
      <div className="text-center">
        <div className="font-mono text-2xl font-semibold tabular-nums">
          {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}
        </div>
        <div className="text-[11px] text-faint">left</div>
      </div>
    </div>
  );
}

function CheckpointDemo() {
  const rows: [string, string, string][] = [
    ["stuck", "bg-bad/15 text-bad", "borrow checker is personally attacking me"],
    ["learned", "bg-violet/15 text-violet", "Rc<RefCell<T>> exists for a reason"],
    ["solved", "bg-ok/15 text-ok", "O(1) eviction, no tutorial"],
  ];
  return (
    <div className="w-full space-y-2">
      {rows.map(([tag, cls, text]) => (
        <div key={tag} className="flex items-center gap-3 rounded-lg border bg-background/70 px-3 py-2.5 text-sm">
          <span className={cn("rounded-full px-2 py-0.5 font-mono text-[10px]", cls)}>{tag}</span>
          <span className="truncate text-muted-foreground">{text}</span>
        </div>
      ))}
    </div>
  );
}

function TerminalDemo() {
  return (
    <div className="w-full overflow-hidden rounded-lg border bg-background font-mono text-[12px] leading-relaxed">
      <div className="flex items-center gap-1.5 border-b bg-chrome px-3 py-1.5 text-[10px] text-muted-foreground">
        <SquareTerminal className="size-3" /> zsh
      </div>
      <div className="p-3">
        <div>
          <span className="text-ok">❯</span> cargo test
        </div>
        <div className="text-muted-foreground">running 4 tests</div>
        <div className="text-bad">test evicts_oldest ... FAILED</div>
        <div>
          <span className="text-ok">❯</span> <span className="text-faint">*stares at screen for 20 minutes*</span>
        </div>
        <div className="text-ok">test result: ok. 4 passed</div>
      </div>
    </div>
  );
}

function SearchDemo() {
  const scopes = ["Web", "Stack Overflow", "GitHub", "MDN", "docs.rs"];
  const [i, setI] = useState(1);
  useEffect(() => {
    const t = window.setInterval(() => setI((x) => (x + 1) % scopes.length), 1800);
    return () => window.clearInterval(t);
  }, [scopes.length]);
  return (
    <div className="w-full">
      <div className="flex h-11 items-center gap-2.5 rounded-xl border border-input bg-background px-4 text-sm shadow-sm">
        <Search className="size-4 text-faint" />
        <span className="text-muted-foreground">lifetime may not live long enough</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {scopes.map((s, j) => (
          <span
            key={s}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
              j === i ? "border-primary/50 bg-primary/15 text-primary" : "border-transparent text-muted-foreground",
            )}
          >
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Features() {
  return (
    <Section id="features">
      <Heading eyebrow="what's inside" title="A proper workspace. Not a timer with a browser duct-taped on.">
        Everything you need to solve the problem yourself, and nothing that solves it for you.
      </Heading>
      <div className="grid auto-rows-[minmax(0,auto)] gap-4 md:grid-cols-6">
        <Tile
          depth={0.5}
          className="md:col-span-4"
          title="An editor worth living in"
          body={
            <>
              Monaco with TextMate grammars for 35 languages, a project panel, <Kbd>Ctrl</Kbd> <Kbd>P</Kbd> fuzzy
              open, project search and a command palette. Inline AI completions: none. There's nothing to turn off.
            </>
          }
        >
          <div className="w-full overflow-hidden rounded-lg border bg-background p-4 font-mono text-[12.5px] leading-[1.8] text-muted-foreground">
            <div>
              <span className="text-violet">fn</span> <span className="text-primary">evict</span>(&amp;
              <span className="text-violet">mut</span> <span className="text-violet">self</span>) {"{"}
            </div>
            <div className="pl-6 text-faint italic">// the docs said this would be easy</div>
            <div className="pl-6">
              <span className="text-violet">let</span> tail = <span className="text-violet">self</span>.tail.
              <span className="text-primary">take</span>()<span className="text-bad">?</span>;
            </div>
            <div className="pl-6">
              <span className="text-violet">self</span>.map.<span className="text-primary">remove</span>(&amp;tail.key);
            </div>
            <div>{"}"}</div>
          </div>
        </Tile>
        <Tile depth={1.6} className="md:col-span-2" title="A timer you can't cheat by accident" body="Deadline-based, not a counter. Close the app, reboot, spill coffee. It picks up exactly where it should.">
          <TimerDemo />
        </Tile>

        <Tile depth={1.4} className="md:col-span-3" title="Research browser" body="Tabs, bookmarks, and a new-tab page that searches Stack Overflow, GitHub, MDN, docs.rs and more. AI answer modes stay off.">
          <SearchDemo />
        </Tile>
        <Tile depth={2.4} className="md:col-span-3" title="Checkpoints" body="Log what you hit as open, stuck, solved or learned. It all lands in your session summary, so future you has receipts.">
          <CheckpointDemo />
        </Tile>

        <Tile depth={2.2} className="md:col-span-2" title="A real terminal" body="Your own shell in tabs, WebGL-rendered when your GPU allows. Run the tests. Watch them fail. Grow as a person.">
          <TerminalDemo />
        </Tile>
        <Tile depth={3} className="md:col-span-2" title="Optional screen lock" body="Fullscreen with Alt+Tab captured. The emergency exit always works. We're not monsters.">
          <div className="flex items-center gap-3">
            <div className="grid size-14 place-items-center rounded-2xl border bg-background">
              <Lock className="size-6 text-primary" />
            </div>
            <div className="flex gap-1">
              <Kbd>Ctrl</Kbd>
              <Kbd>Alt</Kbd>
              <Kbd>Shift</Kbd>
              <Kbd>Esc</Kbd>
            </div>
          </div>
        </Tile>
        <Tile depth={3.8} className="md:col-span-2" title="Breaks that don't break it" body="Pause whenever you need. It asks once at halfway. The timer stops; the AI block doesn't.">
          <div className="flex items-center gap-3 rounded-full border bg-background py-2 pr-5 pl-3">
            <Coffee className="size-5 text-warn" />
            <span className="font-mono text-xl font-semibold text-warn tabular-nums">09:41</span>
            <span className="text-xs text-faint">on a break</span>
          </div>
        </Tile>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card px-6 py-5 md:col-span-6">
          <div>
            <h3 className="font-semibold tracking-tight">Local-first, on purpose</h3>
            <p className="text-sm text-muted-foreground">Your sessions are a SQLite file on your disk. That's the whole data policy.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              [WifiOff, "Works offline"],
              [KeyRound, "No account"],
              [HardDrive, "Stays on your disk"],
              [Database, "No telemetry"],
            ].map(([Icon, label]) => {
              const I = Icon as typeof WifiOff;
              return (
                <Badge key={label as string} variant="secondary" className="gap-1.5 rounded-full px-3 py-1 font-normal">
                  <I className="size-3.5" /> {label as string}
                </Badge>
              );
            })}
          </div>
        </div>
      </div>
    </Section>
  );
}

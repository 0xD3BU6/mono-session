import { useState } from "react";
import { motion } from "motion/react";
import { ArrowUp, Check, Copy, Download, X } from "lucide-react";
import { toast } from "sonner";
import { Heading, Kbd, Panel, Parallax, Section } from "@/components/Section";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RELEASE } from "@/lib/release";

// ------------------------------------------------------------- honest

const DOES = [
  "Block AI destinations inside its own browser",
  "Keep the timer honest through crashes and reboots",
  "Optionally go fullscreen and capture Alt+Tab",
  "Keep every byte of your data on your machine",
];
const DOESNT = [
  "Stop you using your phone. That's between you and your phone.",
  "Know about every AI site on the internet",
  "Block shutdown, logout or the power button. Ever.",
  "Judge you. (Much.)",
];

export function Honest() {
  return (
    <Section id="honest">
      <Heading eyebrow="the fine print, but readable" title="Let's be honest about what this is.">
        A commitment device, not a prison. Leaving is always possible. It just takes a decision instead of a reflex.
      </Heading>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          { title: "It does", items: DOES, icon: Check, tone: "text-ok", bg: "bg-ok/15" },
          { title: "It doesn't", items: DOESNT, icon: X, tone: "text-bad", bg: "bg-bad/15" },
        ].map(({ title, items, icon: Icon, tone, bg }) => (
          <Card key={title} className="gap-0 rounded-xl py-0">
            <CardContent className="p-7">
              <h3 className={`font-mono text-xs tracking-widest uppercase ${tone}`}>{title}</h3>
              <ul className="mt-5 space-y-4">
                {items.map((it) => (
                  <li key={it} className="flex gap-3">
                    <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${bg} ${tone}`}>
                      <Icon className="size-3" strokeWidth={3} />
                    </span>
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </Section>
  );
}

// ------------------------------------------------------------- install

function CodeBlock({ lines }: { lines: { c?: string; cmd?: string }[] }) {
  const commands = lines.filter((l) => l.cmd).map((l) => l.cmd!);
  return (
    <div className="relative overflow-hidden rounded-xl border bg-background">
      <div className="flex items-center justify-between border-b bg-chrome px-4 py-2">
        <div className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-bad/70" />
          <span className="size-2.5 rounded-full bg-warn/70" />
          <span className="size-2.5 rounded-full bg-ok/70" />
        </div>
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={() =>
            navigator.clipboard.writeText(commands.join("\n")).then(
              () => toast.success(commands.length > 1 ? "Copied both commands. Paste them in a terminal." : "Copied. Paste it in a terminal."),
              () => toast.error("Couldn't copy. Select the text instead."),
            )
          }
        >
          <Copy /> Copy
        </Button>
      </div>
      <pre className="overflow-x-auto p-5 font-mono text-[13.5px] leading-7">
        {lines.map((l, i) =>
          l.c ? (
            <div key={i} className="text-faint">
              # {l.c}
            </div>
          ) : l.cmd ? (
            <div key={i}>
              <span className="text-ok select-none">$ </span>
              {l.cmd}
            </div>
          ) : (
            <div key={i}>&nbsp;</div>
          ),
        )}
      </pre>
    </div>
  );
}

const installUrl = () => `${RELEASE.site}/install.sh`;

export function Install() {
  return (
    <Section id="install">
      <Heading eyebrow="install" title="Ready to touch grass? Metaphorically.">
        One package. apt pulls in WebKitGTK and GTK for you. No account, no sign-up, no "start your free trial".
      </Heading>
      <div className="grid gap-6 rounded-xl border bg-card p-6 md:grid-cols-[1fr_1.3fr] md:p-10">
        <div className="flex flex-col justify-center">
          <Button asChild size="lg" className="h-14 justify-start gap-3 rounded-xl px-6 text-base">
            <a href={RELEASE.url} download>
              <Download className="size-5" />
              <span className="flex flex-col items-start leading-tight">
                <span>Download .deb</span>
                <span className="text-xs font-normal opacity-75">
                  v{RELEASE.version} · amd64 · {RELEASE.sizeMb} MB
                </span>
              </span>
            </a>
          </Button>
          <p className="mt-4 text-sm text-muted-foreground">{RELEASE.distros}</p>
          <Separator className="my-5" />
          <p className="text-xs text-faint">SHA-256</p>
          <code className="mt-1 font-mono text-[11px] break-all text-muted-foreground">{RELEASE.sha256}</code>
        </div>
        <Tabs defaultValue="oneline">
          <TabsList className="mb-3">
            <TabsTrigger value="oneline">One line</TabsTrigger>
            <TabsTrigger value="apt">.deb</TabsTrigger>
            <TabsTrigger value="run">Run</TabsTrigger>
            <TabsTrigger value="remove">Uninstall</TabsTrigger>
          </TabsList>
          <TabsContent value="oneline">
            <CodeBlock lines={[{ c: "downloads to /tmp, checks the sha256, installs with apt" }, { cmd: `curl -fsSL ${installUrl()} | bash` }]} />
            <p className="mt-3 text-xs text-faint">
              Asks for your password once, for apt. <a className="underline underline-offset-2 hover:text-foreground" href="install.sh">Read the script</a> first if you like.
            </p>
          </TabsContent>
          <TabsContent value="apt">
            <CodeBlock
              lines={[
                { c: "download to /tmp, where apt can read it, then install" },
                { cmd: `cd /tmp && curl -fLO ${RELEASE.site}/${RELEASE.url}` },
                { cmd: `sudo apt install ./${RELEASE.file}` },
              ]}
            />
            <p className="mt-3 text-xs text-faint">
              Installing from /tmp instead of ~/Downloads avoids apt's <code className="font-mono">'_apt'</code> notice: apt can't read files inside your private home folder.
            </p>
          </TabsContent>
          <TabsContent value="run">
            <CodeBlock lines={[{ c: "or find Mono Session in your app menu" }, { cmd: "mono-session" }]} />
          </TabsContent>
          <TabsContent value="remove">
            <CodeBlock lines={[{ c: "your session history stays in ~/.local/share" }, { cmd: "sudo apt remove mono-session" }]} />
          </TabsContent>
        </Tabs>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------- faq

interface Entry {
  flag: string;
  q: string;
  a: React.ReactNode;
  see?: [string, string];
}

const C = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded bg-background px-1.5 py-0.5 font-mono text-[0.88em] text-foreground">{children}</code>
);

const FAQ: Entry[] = [
  {
    flag: "--anti-ai",
    q: "Is this anti-AI?",
    a: "Nope. AI is a power tool and this is the gym. You can own a forklift and still want to lift things yourself sometimes. We used AI to build this. Outside a session.",
  },
  {
    flag: "--other-browser",
    q: "Can't I just open another browser?",
    a: "Yes. Turn on the screen lock and it gets a lot more annoying, which is the point. Nothing stops a determined person, and nothing should. This is a commitment device, not a prison.",
    see: ["the fine print", "#honest"],
  },
  {
    flag: "--emergency",
    q: "How do I get out in an emergency?",
    a: (
      <>
        End the session from the title bar, or press <Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>Shift</Kbd> <Kbd>Esc</Kbd> to drop the
        screen lock instantly. It also lets go on its own if the app ever stops responding. Shutdown, logout and the
        power button always work.
      </>
    ),
  },
  {
    flag: "--blocklist",
    q: "Can I block more sites?",
    a: (
      <>
        Yes. Settings → Your blocklist rules. One per line: <C>example.com</C> blocks the domain and its subdomains,{" "}
        <C>example.com/path</C> a path. You can only edit rules between sessions, so you can't quietly loosen them
        mid-session. Nice try.
      </>
    ),
    see: ["try the bouncer", "#bouncer"],
  },
  {
    flag: "--data",
    q: "What happens to my data?",
    a: (
      <>
        It's a SQLite file in <C>~/.local/share/dev.monosession.app/</C>. No servers, no accounts, no analytics. We
        genuinely don't know you downloaded it.
      </>
    ),
  },
  {
    flag: "--10x",
    q: "Will this make me a 10x developer?",
    a: "No. It'll make you a 1x developer who understands their own code, which is rarer.",
  },
  {
    flag: "--platforms",
    q: "Windows or macOS?",
    a: "Linux first. It's built on Tauri, so the other two are on the table later.",
  },
  {
    flag: "--it-broke",
    q: "Something broke.",
    a: (
      <>
        Run <C>mono-session</C> from a terminal to see what went wrong. If the browser panel flickers, try{" "}
        <C>MONO_SESSION_DMABUF=1 mono-session</C>. Then tell us, preferably without asking a chatbot to write the bug
        report.
      </>
    ),
    see: ["install", "#install"],
  },
];

export function Faq() {
  const [value, setValue] = useState(FAQ[0].flag);
  const index = FAQ.findIndex((f) => f.flag === value);

  return (
    <Section id="faq">
      <Heading eyebrow="faq" title="Questions you were about to ask.">
        Formatted as a man page, because of course it is.
      </Heading>

      <div className="overflow-hidden rounded-xl border bg-card font-mono">
        {/* terminal title bar */}
        <div className="flex items-center gap-3 border-b px-4 py-2.5 text-[12px] text-muted-foreground">
          <span className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
          </span>
          <span>
            <span className="text-ok">$</span> man mono-session
          </span>
        </div>

        {/* man header */}
        <div className="flex justify-between gap-4 bg-background px-5 pt-4 text-[12px] font-semibold text-muted-foreground md:px-7">
          <span>MONO-SESSION(1)</span>
          <span className="hidden sm:inline">User Commands</span>
          <span>MONO-SESSION(1)</span>
        </div>

        <Tabs
          value={value}
          onValueChange={setValue}
          orientation="vertical"
          className="gap-0 bg-background md:flex-row"
        >
          <div className="border-b px-5 py-5 md:w-[290px] md:shrink-0 md:border-r md:border-b-0 md:px-7 md:py-6">
            <p className="mb-3 text-[12px] font-semibold tracking-wide">SYNOPSIS</p>
            <TabsList className="h-auto w-full items-stretch gap-0.5 bg-transparent p-0">
              {FAQ.map((f) => (
                <TabsTrigger
                  key={f.flag}
                  value={f.flag}
                  className="group h-auto w-full justify-start gap-2 rounded-md border-0 px-2.5 py-1.5 font-mono text-[13px] text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-0 dark:data-[state=active]:bg-card"
                >
                  <span className="w-3 text-primary opacity-0 group-data-[state=active]:opacity-100">▸</span>
                  {f.flag}
                </TabsTrigger>
              ))}
            </TabsList>
            <p className="mt-4 hidden text-[11px] text-faint md:block">↑ ↓ to navigate</p>
          </div>

          <div className="min-h-[260px] flex-1 px-5 py-6 md:px-9">
            {FAQ.map((f) => (
              <TabsContent key={f.flag} value={f.flag} className="mt-0 outline-none">
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
                  <p className="text-[12px] font-semibold tracking-wide">
                    {f.flag.slice(2).toUpperCase().replace(/-/g, " ")}
                  </p>
                  <h3 className="mt-3 font-sans text-2xl font-semibold tracking-tight">{f.q}</h3>
                  <div className="mt-3 max-w-xl font-sans text-[15.5px] leading-relaxed text-muted-foreground">{f.a}</div>
                  {f.see && (
                    <p className="mt-6 text-[13px] text-faint">
                      SEE ALSO{" "}
                      <a href={f.see[1]} className="text-primary underline-offset-4 hover:underline">
                        {f.see[0]}(7)
                      </a>
                    </p>
                  )}
                </motion.div>
              </TabsContent>
            ))}
          </div>
        </Tabs>

        {/* less-style status line */}
        <div className="flex justify-between gap-4 border-t bg-foreground px-4 py-1.5 text-[12px] text-background">
          <span>
            Manual page mono-session(1) line {index + 1}/{FAQ.length}
          </span>
          <span className="hidden sm:inline">(press q to quit. you won't.)</span>
        </div>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------- cta + footer

const FOOTER_LINKS: { title: string; links: [string, string][] }[] = [
  { title: "product", links: [["features", "#features"], ["the bouncer", "#bouncer"], ["a session", "#session"], ["themes", "#themes"]] },
  { title: "get it", links: [["download .deb", RELEASE.url], ["install guide", "#install"], ["faq", "#faq"]] },
];

/** Closing banner and footer share the last panel, so they slide up together. */
export function FinalCta() {
  return (
    <Panel>
      <div className="mx-auto w-full max-w-6xl px-6 pt-20 pb-16 md:pt-24">
        <JpBanner />
      </div>
      <Footer />
    </Panel>
  );
}

/**
 * Closing banner, in the manner of a Japanese poster or book plate: one
 * vertical brush word with a red seal as its signature, generous space, and a
 * dictionary entry explaining it.
 *   自力 (jiriki)   "one's own strength"
 *   集中 (shūchū)   "focus", on the seal
 *   終  (owari)     "the end", as on a film's closing card
 *   ドキュメントを読め "read the docs"
 */
function JpBanner() {
  return (
    <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      {/* plate */}
      <div className="relative flex items-center justify-center border-b bg-background/50 px-8 py-16 md:border-r md:border-b-0 md:py-20">
        <span className="absolute top-5 left-6 flex items-baseline gap-2 font-mono text-[11px] text-faint">
          <span className="font-jp text-[15px] text-muted-foreground">終</span> fin
        </span>
        <span
          aria-hidden
          className="absolute top-5 right-6 bottom-5 hidden font-jp text-[13px] tracking-[0.3em] text-faint select-none [writing-mode:vertical-rl] md:block"
        >
          ドキュメントを読め
        </span>

        <div className="flex items-end gap-5">
          <Parallax depth={2.5}>
            <span lang="ja" className="block font-jp text-[clamp(132px,15vw,200px)] leading-[0.92] text-foreground [writing-mode:vertical-rl]">
              自力
            </span>
          </Parallax>
          <Parallax depth={-1.5}>
            <div
              aria-hidden
              className="mb-2 grid size-[46px] rotate-[4deg] place-items-center rounded-[6px] border-2 border-bad text-bad select-none"
            >
              <span className="font-jp text-[17px] leading-[1.02] [writing-mode:vertical-rl]">集中</span>
            </div>
          </Parallax>
        </div>
      </div>

      {/* copy */}
      <div className="flex flex-col justify-center px-8 py-14 md:px-14">
        <p className="font-mono text-sm text-muted-foreground">
          <span className="text-primary">//</span> one last thing
        </p>
        <h2 className="mt-4 text-4xl font-semibold tracking-tight text-balance md:text-[52px] md:leading-[1.05]">
          Close the chat tab.
          <br />
          <span className="text-primary">Open the docs.</span>
        </h2>
        <p className="mt-5 max-w-md text-muted-foreground">
          Your next bug is going to be so satisfying. Set a timer and find out how much you already know.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <Button asChild size="lg" className="h-12 px-7 font-mono text-[14px]">
            <a href="#install">
              <Download /> Get Mono Session
            </a>
          </Button>
          <a href="#faq" className="font-mono text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            read the faq
          </a>
        </div>

        <Separator className="my-9" />

        <dl lang="ja">
          <dt className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-jp text-2xl">自力</span>
            <span className="font-jp text-muted-foreground">じりき</span>
            <span className="font-mono text-xs text-faint">jiriki · noun</span>
          </dt>
          <dd lang="en" className="mt-2 max-w-md text-sm text-muted-foreground">
            One's own strength; doing a thing without outside help. <span className="text-faint">See also: you, at 2&nbsp;a.m.</span>
          </dd>
        </dl>
      </div>
    </div>
  );
}

function Footer() {
  return (
    <footer className="relative overflow-hidden border-t">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 pt-14 pb-10 sm:grid-cols-2 md:grid-cols-[1.6fr_1fr_1fr]">
        <div>
          <a href="#top" className="flex items-center gap-2 font-mono text-[15px] font-medium">
            <span className="text-primary">◐</span> mono session
          </a>
          <p className="mt-3 max-w-xs text-sm text-muted-foreground">
            A coding workspace with the AI switched off. Local-first, free, and stubbornly human.
          </p>
          <div className="mt-6 w-fit rounded-lg border bg-card px-3.5 py-2.5 font-mono text-[12.5px]">
            <div className="text-muted-foreground">
              <span className="text-ok">$</span> mono-session --version
            </div>
            <div>
              v{RELEASE.version} <span className="text-faint">· linux · amd64</span>
            </div>
          </div>
        </div>

        {FOOTER_LINKS.map((col) => (
          <div key={col.title}>
            <p className="font-mono text-xs text-faint">
              <span className="text-primary">//</span> {col.title}
            </p>
            <ul className="mt-4 space-y-2.5">
              {col.links.map(([label, href]) => (
                <li key={label}>
                  <a
                    href={href}
                    {...(href === RELEASE.url ? { download: true } : {})}
                    className="font-mono text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Oversized faint tag along the bottom, same graffiti face as the hero. */}
      <div
        aria-hidden
        className="pointer-events-none -mb-[0.32em] text-center font-tag text-[clamp(72px,17vw,230px)] leading-none whitespace-nowrap text-foreground/[0.06] select-none"
      >
        mono session
      </div>

      <div className="relative border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-5 font-mono text-[12px] text-faint">
          <span>© {new Date().getFullYear()} mono session · made by humans who still read man pages</span>
          <span className="flex items-center gap-4">
            no cookies. not even the edible kind.
            <a
              href="#top"
              className="flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowUp className="size-3.5" /> top
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}

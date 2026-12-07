import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { Panel, useCover } from "@/components/Section";
import { ArrowRight, Download } from "lucide-react";
import { AppWindow } from "@/components/AppWindow";
import { Button } from "@/components/ui/button";
import { RELEASE } from "@/lib/release";

const LINKS = [
  ["features", "#features"],
  ["the bouncer", "#bouncer"],
  ["a session", "#session"],
  ["themes", "#themes"],
  ["faq", "#faq"],
];

export function Nav() {
  return (
    <header className="sticky top-0 z-50 border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-6">
        <a href="#top" className="group flex items-center gap-2 font-mono text-[15px] font-medium">
          <span className="text-primary transition-transform duration-500 group-hover:rotate-180">◐</span>
          mono session
        </a>
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map(([label, href]) => (
            <a
              key={href}
              href={href}
              className="rounded-md px-3 py-1.5 font-mono text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {label}
            </a>
          ))}
        </nav>
        <Button asChild size="sm" className="ml-auto font-mono">
          <a href="#install">
            <Download /> get it
          </a>
        </Button>
      </div>
    </header>
  );
}

const up = (delay: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.55, delay, ease: [0.21, 0.6, 0.35, 1] as const },
});

export function Hero() {
  return (
    <Panel id="top" first>
      <HeroBody />
    </Panel>
  );
}

function HeroBody() {
  const reduce = useReducedMotion();
  const cover = useCover();
  const fallback = useScroll().scrollYProgress;
  const p = cover ?? fallback;
  // While the next panel slides over, the copy drifts up and the window lags behind.
  const textY = useTransform(p, [0, 1], [0, -90]);
  const winY = useTransform(p, [0, 1], [0, 70]);
  const dotsY = useTransform(p, [0, 1], [0, 120]);
  const still = reduce || !cover;
  return (
    <section className="relative">
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
        style={{
          backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          y: still ? 0 : dotsY,
        }}
      />
      <div className="mx-auto grid max-w-[1360px] items-center gap-12 px-6 pt-16 pb-20 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.3fr)] lg:pt-20 xl:gap-14">
        <motion.div style={still ? undefined : { y: textY }}>
          <motion.p {...up(0)} className="mb-6 font-mono text-[13px] tracking-wide text-primary">
            <span className="animate-blink">▍</span> v{RELEASE.version} · linux · free
          </motion.p>
          <motion.h1
            {...up(0.06)}
            className="text-[42px] leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-[56px] lg:text-[48px] xl:text-[58px]"
          >
            Remember when you{" "}
            {/* Spray-painted tag: own line, never wraps, tilted like it was sprayed on the wall. */}
            <span className="my-1 block w-fit -rotate-[3deg] font-tag text-[1em] leading-[1] font-normal tracking-normal whitespace-nowrap text-primary [text-shadow:3px_3px_0_color-mix(in_srgb,var(--foreground)_14%,transparent)]">
              figured stuff out
            </span>{" "}
            yourself?
          </motion.h1>
          <motion.p {...up(0.12)} className="mt-7 max-w-[480px] text-lg text-pretty text-muted-foreground">
            Mono Session is a coding workspace that blocks AI assistants for as long as you tell it to. You get an
            editor, a terminal, a browser full of docs, and a timer. You don't get a chatbot.{" "}
            <span className="text-foreground">Good luck. You won't need it.</span>
          </motion.p>
          <motion.div {...up(0.18)} className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-11 px-5 font-mono text-[14px]">
              <a href="#install">
                <Download /> download .deb
              </a>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-11 px-5 font-mono text-[14px]">
              <a href="#features">
                what's inside <ArrowRight />
              </a>
            </Button>
          </motion.div>
          <motion.p {...up(0.24)} className="mt-5 text-[13px] text-faint">
            {RELEASE.distros.split(" · ").join(", ")} · amd64 · {RELEASE.sizeMb} MB. No account. No telemetry.
            No vibes-based coding.
          </motion.p>
        </motion.div>

        <motion.div
          style={still ? undefined : { y: winY }}
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.2, ease: [0.21, 0.6, 0.35, 1] }}
        >
          <AppWindow />
        </motion.div>
      </div>
    </section>
  );
}

const JOKES = [
  "read the docs",
  "segfaults build character",
  "stack overflow is back, baby",
  "no autocomplete overlords",
  "printf debugging is a lifestyle",
  "rtfm (lovingly)",
  "your brain has a context window too",
  "git blame yourself",
];

/** Slanted ticker. Inverted foreground/background, so it suits every theme without glow. */
export function Ticker() {
  const row = [...JOKES, ...JOKES, ...JOKES];
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  // Scrolling pushes the band sideways on top of its own loop.
  const x = useSpring(useTransform(scrollY, [0, 2000], [0, -420]), { stiffness: 120, damping: 30 });
  return (
    <div aria-hidden className="relative z-10 -mx-4 -rotate-[1.4deg] overflow-hidden bg-foreground py-3.5 text-background">
      <motion.div style={reduce ? undefined : { x }}>
      <div className="flex w-max animate-marquee items-center gap-7 font-mono text-[14px] font-medium tracking-wide uppercase">
        {row.map((j, i) => (
          <span key={i} className="flex items-center gap-7 whitespace-nowrap">
            {j}
            <span className="opacity-40">✦</span>
          </span>
        ))}
      </div>
      </motion.div>
    </div>
  );
}

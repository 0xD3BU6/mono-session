import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Slide-over parallax ("stacked cards").
 *
 * Every Panel is `position: sticky`. A panel scrolls normally until its bottom
 * reaches the bottom of the viewport, then pins. The next panel scrolls up over
 * it at full speed while the pinned one drifts up slowly and dims. Panels keep
 * their full width the whole time, so no background shows around them.
 *
 * Progress is measured on zero-height sentinels in normal flow, because sticky
 * elements report their stuck position, not their layout position.
 */

/** 0 → 1 while the panel's top travels from the viewport bottom to 60% up. */
const EnterCtx = createContext<MotionValue<number> | null>(null);
/** 0 → 1 while the next panel slides over this one. */
const CoverCtx = createContext<MotionValue<number> | null>(null);

export function useCover() {
  return useContext(CoverCtx);
}

export function Panel({
  id,
  first,
  className,
  children,
}: {
  id?: string;
  first?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ top: 0, height: 0, vh: 800 });
  // Scroll positions (document px) where the next panel starts and finishes covering this one.
  const range = useRef({ from: Infinity, to: Infinity });

  // Pin when the bottom edge reaches the viewport bottom, so tall panels are fully readable first.
  useLayoutEffect(() => {
    const el = panel.current;
    const endEl = end.current;
    if (!el || !endEl) return;
    const update = () => {
      const vh = window.innerHeight;
      const h = el.offsetHeight;
      setBox({ top: Math.min(0, vh - h), height: h, vh });
      // Once pinned, the panel's bottom sits at min(h, vh). The next panel (starting at
      // the end marker) covers it while that marker travels from there up to the top.
      const endTop = endEl.getBoundingClientRect().top + window.scrollY;
      range.current = { from: endTop - Math.min(h, vh), to: endTop };
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    ro.observe(document.body);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  const enter = useScroll({ target: start, offset: ["start end", "start 0.6"] }).scrollYProgress;
  const enterSmooth = useSpring(enter, { stiffness: 140, damping: 26, mass: 0.35 });
  // Computed from scrollY directly. A viewport-relative offset would report progress > 0
  // at page load for panels shorter than the screen (the hero), dimming them too early.
  const { scrollY } = useScroll();
  const cover = useTransform(scrollY, (v) => {
    const { from, to } = range.current;
    if (!(to > from)) return 0;
    return Math.min(1, Math.max(0, (v - from) / (to - from)));
  });

  // The covered panel moves up at ~15% of scroll speed: slower than the incoming one, which is the parallax.
  const y = useTransform(cover, [0, 1], [0, -Math.min(box.height, box.vh) * 0.15]);
  const dim = useTransform(cover, [0, 1], [0, 0.55]);

  if (reduce) {
    return (
      <div id={id} className="scroll-mt-16 bg-background">
        <EnterCtx.Provider value={null}>
          <CoverCtx.Provider value={null}>{children}</CoverCtx.Provider>
        </EnterCtx.Provider>
      </div>
    );
  }

  return (
    <>
      {/* Anchor target lives here: in normal flow, so #links land at the panel's real position. */}
      <div ref={start} id={id} aria-hidden className="h-0 scroll-mt-16" />
      <motion.div
        ref={panel}
        style={{ top: box.top, y }}
        className={cn(
          "sticky overflow-hidden bg-background will-change-transform",
          !first && "rounded-t-[28px] border-t border-input shadow-[0_-24px_48px_-24px_rgb(0_0_0/0.45)]",
          className,
        )}
      >
        <EnterCtx.Provider value={enterSmooth}>
          <CoverCtx.Provider value={cover}>{children}</CoverCtx.Provider>
        </EnterCtx.Provider>
        <motion.div aria-hidden style={{ opacity: dim }} className="pointer-events-none absolute inset-0 bg-black" />
      </motion.div>
      <div ref={end} aria-hidden className="h-0" />
    </>
  );
}

/** Standard content section, as a slide-over panel. */
export function Section({ id, className, children }: { id?: string; className?: string; children: React.ReactNode }) {
  return (
    <Panel id={id}>
      <div className={cn("mx-auto w-full max-w-6xl px-6 py-20 md:py-24", className)}>{children}</div>
    </Panel>
  );
}

/** Vertical offset that settles as the panel slides in. Higher depth = arrives later. */
export function useDepth(depth: number) {
  const p = useContext(EnterCtx);
  const fallback = useScroll().scrollYProgress;
  const y = useTransform(p ?? fallback, [0, 1], [depth * 30, 0]);
  return p ? y : undefined;
}

export function Parallax({ depth, className, children }: { depth: number; className?: string; children: React.ReactNode }) {
  const y = useDepth(depth);
  return (
    <motion.div style={y ? { y } : undefined} className={className}>
      {children}
    </motion.div>
  );
}

export function Heading({
  eyebrow,
  title,
  children,
  center,
}: {
  eyebrow: string;
  title: React.ReactNode;
  children?: React.ReactNode;
  center?: boolean;
}) {
  const yTitle = useDepth(1);
  const yBody = useDepth(2);
  return (
    <div className={cn("mb-10 max-w-2xl", center && "mx-auto text-center")}>
      <p className="mb-4 font-mono text-sm text-muted-foreground">
        <span className="text-primary">//</span> {eyebrow}
      </p>
      <motion.h2
        style={yTitle ? { y: yTitle } : undefined}
        className="text-3xl font-semibold tracking-tight text-balance md:text-5xl md:leading-[1.08]"
      >
        {title}
      </motion.h2>
      {children && (
        <motion.p style={yBody ? { y: yBody } : undefined} className="mt-5 text-lg text-pretty text-muted-foreground">
          {children}
        </motion.p>
      )}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-b-2 border-input bg-card px-1.5 font-mono text-[11px] text-muted-foreground">
      {children}
    </kbd>
  );
}

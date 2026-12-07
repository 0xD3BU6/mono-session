import { motion } from "motion/react";
import { FileText, GitPullRequest } from "lucide-react";
import { Heading, Section } from "@/components/Section";
import { cn } from "@/lib/utils";

type Line = { kind: "ctx" | "del" | "add" | "hunk"; text: string };

const DIFF: Line[] = [
  { kind: "hunk", text: "@@ -1,6 +1,8 @@ fn debug(error: &Error)" },
  { kind: "ctx", text: "  hit an error" },
  { kind: "del", text: "  paste it into a chat box before reading line two" },
  { kind: "del", text: "  accept the answer. don't read it. ship it." },
  { kind: "del", text: "  nod confidently in standup" },
  { kind: "del", text: "  forget all of it by thursday" },
  { kind: "add", text: "  read the error message. all of it. even the scary part." },
  { kind: "add", text: "  search the docs, find the 2019 github issue" },
  { kind: "add", text: "  try three wrong things. then the right one." },
  { kind: "add", text: "  feel briefly omnipotent at 2am" },
  { kind: "add", text: "  actually remember it" },
  { kind: "ctx", text: "  commit" },
];

const STYLE: Record<Line["kind"], string> = {
  hunk: "bg-primary/[0.07] text-muted-foreground",
  ctx: "text-muted-foreground",
  del: "bg-bad/[0.09] text-foreground/80",
  add: "bg-ok/[0.09] text-foreground",
};
const SIGN: Record<Line["kind"], string> = { hunk: "", ctx: " ", del: "-", add: "+" };

export function Problem() {
  let oldN = 0;
  let newN = 0;
  return (
    <Section>
      <div className="grid items-start gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <Heading eyebrow="the problem" title="You didn't forget how to code. You stopped practising.">
          AI tools are great. Keep using them. Just not for every single thing, every single time. Mono Session is
          the room where you choose to think it through yourself.
        </Heading>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="overflow-hidden rounded-xl border bg-card"
        >
          <div className="flex items-center justify-between gap-4 border-b px-4 py-3 font-mono text-[13px]">
            <span className="flex items-center gap-2">
              <FileText className="size-4 text-muted-foreground" />
              your-workflow.md
            </span>
            <span className="flex items-center gap-3">
              <span className="text-ok">+5</span>
              <span className="text-bad">−4</span>
              <span className="hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground sm:flex">
                <GitPullRequest className="size-3.5" /> refactor: use brain
              </span>
            </span>
          </div>
          <div className="overflow-x-auto bg-background py-1 font-mono text-[13px] leading-[1.9]">
            {DIFF.map((l, i) => {
              if (l.kind !== "add" && l.kind !== "hunk") oldN++;
              if (l.kind !== "del" && l.kind !== "hunk") newN++;
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -6 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.15 + i * 0.05, duration: 0.3 }}
                  className={cn("flex min-w-max", STYLE[l.kind])}
                >
                  <span className="w-10 shrink-0 pr-2 text-right text-faint/70 select-none">
                    {l.kind === "hunk" || l.kind === "add" ? "" : oldN}
                  </span>
                  <span className="w-10 shrink-0 pr-2 text-right text-faint/70 select-none">
                    {l.kind === "hunk" || l.kind === "del" ? "" : newN}
                  </span>
                  <span
                    className={cn(
                      "w-5 shrink-0 text-center select-none",
                      l.kind === "add" && "text-ok",
                      l.kind === "del" && "text-bad",
                    )}
                  >
                    {SIGN[l.kind]}
                  </span>
                  <span className={cn("pr-6 whitespace-pre", l.kind === "del" && "line-through decoration-bad/40")}>
                    {l.text}
                  </span>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </Section>
  );
}

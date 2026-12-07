import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Hero, Nav, Ticker } from "@/sections/Hero";
import { Problem } from "@/sections/Problem";
import { Features } from "@/sections/Features";
import { Bouncer, SessionLog, Shortcuts, Themes } from "@/sections/Interactive";
import { Faq, FinalCta, Honest, Install } from "@/sections/Closing";

export function App() {
  return (
    <TooltipProvider>
      <Nav />
      <main>
        <Hero />
        <Ticker />
        <Problem />
        <Features />
        <Bouncer />
        <SessionLog />
        <Shortcuts />
        <Themes />
        <Honest />
        <Install />
        <Faq />
        <FinalCta />
      </main>
      <Toaster position="bottom-center" />
    </TooltipProvider>
  );
}

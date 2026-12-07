import { useEffect, useState } from "react";
import { ChevronDown, Coffee, Lock, LockOpen, Pause, Play, Square } from "lucide-react";
import { formatClock } from "../lib/format";
import { basename } from "../lib/format";
import { useEditor } from "../state/editor";
import { pauseRemainingNow, remainingNow, useSession } from "../state/session";

/** Zed-style title bar: project on the left, session timer in the middle. */
export function TitleBar({
  onOpenFolder,
  onPause,
  onResume,
  onEnd,
}: {
  onOpenFolder: () => void;
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
}) {
  const snap = useSession((s) => s.snap);
  const lock = useSession((s) => s.lock);
  const root = useEditor((s) => s.root);
  const [, setTick] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 250);
    return () => window.clearInterval(t);
  }, []);

  if (!snap?.session) return <div className="titlebar" />;
  const s = snap.session;
  const paused = snap.phase === "paused";
  const remaining = remainingNow();
  const progress = Math.min(1, Math.max(0, 1 - remaining / s.plannedMs));

  return (
    <div className="titlebar">
      <div className="titlebar-left">
        <span className="logo" aria-hidden>
          ◐
        </span>
        <button className="title-button" onClick={onOpenFolder} title="Open folder (Ctrl+O)">
          {root ? basename(root) : "Open folder"}
          <ChevronDown size={12} />
        </button>
        {s.goal && (
          <span className="title-goal" title={s.goal}>
            {s.goal}
          </span>
        )}
      </div>

      <div className={`session-pill ${paused ? "paused" : ""}`}>
        {paused ? (
          <>
            <Coffee size={13} />
            <span className="pill-label">Break</span>
            <span className="pill-time">{formatClock(pauseRemainingNow())}</span>
            <button className="pill-button" title="Resume now" onClick={onResume}>
              <Play size={12} />
            </button>
          </>
        ) : (
          <>
            <span className="pill-dot" />
            <span className="pill-time">{formatClock(remaining)}</span>
            <button className="pill-button" title="Take a break" onClick={onPause}>
              <Pause size={12} />
            </button>
          </>
        )}
        <button className="pill-button danger" title="End session" onClick={onEnd}>
          <Square size={11} />
        </button>
        <div className="pill-progress" style={{ width: `${progress * 100}%` }} />
      </div>

      <div className="titlebar-right">
        {s.lockdown ? (
          <span
            className={`lock-badge ${lock?.engaged ? "on" : ""}`}
            title={
              lock?.engaged
                ? `Screen locked${lock.keyboard ? ", keyboard captured" : ", keyboard not captured"}. Emergency unlock: Ctrl+Alt+Shift+Esc`
                : "Lock is released during breaks"
            }
          >
            {lock?.engaged ? <Lock size={12} /> : <LockOpen size={12} />}
            {lock?.engaged ? "Locked" : "Unlocked"}
          </span>
        ) : (
          <span className="lock-badge" title="This session runs without the screen lock">
            <LockOpen size={12} /> No lock
          </span>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Coffee, Play, Square } from "lucide-react";
import { formatClock } from "../lib/format";
import { useEditor } from "../state/editor";
import { pauseRemainingNow, remainingNow } from "../state/session";
import { useModal } from "./useModal";

function useEscape(onEscape: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onEscape();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onEscape]);
}

function useTicker(ms = 500) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => set((n) => n + 1), ms);
    return () => window.clearInterval(t);
  }, [ms]);
}

const BREAKS = [5, 10, 15, 20];

/** Ask whether to take a break and for how long. Also used for the halfway prompt. */
export function BreakDialog({
  halfway,
  onCancel,
  onPause,
}: {
  halfway: boolean;
  onCancel: () => void;
  onPause: (minutes: number) => void;
}) {
  useModal();
  useEscape(onCancel);
  useTicker();
  const [custom, setCustom] = useState("");
  const customMinutes = Number(custom);
  const customValid = custom.trim() !== "" && Number.isInteger(customMinutes) && customMinutes >= 1 && customMinutes <= 120;

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-icon">
          <Coffee size={18} />
        </div>
        <h2>{halfway ? "You're halfway there. Take a break?" : "Take a break?"}</h2>
        <p className="muted">
          {formatClock(remainingNow())} of focus left. The timer stops during the break and the screen lock is
          released. The session resumes on its own when the break ends.
        </p>
        <div className="break-grid">
          {BREAKS.map((m) => (
            <button key={m} className="button" onClick={() => onPause(m)}>
              {m} min
            </button>
          ))}
        </div>
        <div className="row">
          <input
            className="input"
            inputMode="numeric"
            placeholder="Custom minutes (1–120)"
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && customValid && onPause(customMinutes)}
          />
          <button className="button" disabled={!customValid} onClick={() => onPause(customMinutes)}>
            Start break
          </button>
        </div>
        <div className="row end">
          <button className="button primary" autoFocus onClick={onCancel}>
            {halfway ? "No, keep going" : "Keep going"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Full-screen overlay while on a break. */
export function PausedOverlay({ onResume, onEnd }: { onResume: () => void; onEnd: () => void }) {
  useModal();
  useTicker(250);
  return (
    <div className="modal-backdrop solid">
      <div className="paused">
        <Coffee size={28} className="paused-icon" />
        <h1>On a break</h1>
        <div className="paused-time">{formatClock(pauseRemainingNow())}</div>
        <p className="muted">
          The session resumes automatically. {formatClock(remainingNow())} of focus left after the break.
        </p>
        <div className="row center">
          <button className="button primary" onClick={onResume}>
            <Play size={13} /> Resume now
          </button>
          <button className="button" onClick={onEnd}>
            <Square size={12} /> End session
          </button>
        </div>
      </div>
    </div>
  );
}

const COUNTDOWN = 5;

/** End early: confirm, then a short cancellable countdown. */
export function ExitDialog({ onCancel, onExit }: { onCancel: () => void; onExit: (saveFirst: boolean) => void }) {
  useModal();
  useEscape(onCancel);
  useTicker();
  const files = useEditor((s) => s.files);
  const dirty = files.filter((f) => f.dirty);
  const [save, setSave] = useState(true);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (count === null) return;
    if (count <= 0) {
      onExit(save);
      return;
    }
    const t = window.setTimeout(() => setCount(count - 1), 1000);
    return () => window.clearTimeout(t);
  }, [count, save, onExit]);

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        {count === null ? (
          <>
            <h2>End this session early?</h2>
            <p className="muted">
              {formatClock(remainingNow())} left. The session will be recorded as ended early.
            </p>
            {dirty.length > 0 && (
              <label className="checkbox">
                <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
                Save {dirty.length} unsaved file{dirty.length > 1 ? "s" : ""} first
              </label>
            )}
            <div className="row end">
              <button className="button danger" onClick={() => setCount(COUNTDOWN)}>
                End session
              </button>
              <button className="button primary" autoFocus onClick={onCancel}>
                Keep going
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>Ending in {count}…</h2>
            <div className="countdown">
              <div className="countdown-fill" style={{ width: `${((COUNTDOWN - count) / COUNTDOWN) * 100}%` }} />
            </div>
            <div className="row end">
              <button className="button primary" autoFocus onClick={onCancel}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

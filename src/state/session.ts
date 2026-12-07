import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api } from "../lib/api";
import type { LockStatus, Snapshot } from "../lib/types";

/**
 * Mirror of the Rust session engine. The engine is authoritative; the UI only
 * interpolates between snapshots with a monotonic clock (performance.now).
 */
interface SessionStore {
  snap: Snapshot | null;
  receivedAt: number;
  lock: LockStatus | null;
  midpointTick: number;
  setSnap: (s: Snapshot) => void;
}

export const useSession = create<SessionStore>((set) => ({
  snap: null,
  receivedAt: 0,
  lock: null,
  midpointTick: 0,
  setSnap: (snap) => set({ snap, receivedAt: performance.now() }),
}));

export function remainingNow(): number {
  const { snap, receivedAt } = useSession.getState();
  if (!snap) return 0;
  if (snap.phase !== "active") return snap.remainingMs;
  return Math.max(0, snap.remainingMs - (performance.now() - receivedAt));
}

export function pauseRemainingNow(): number {
  const { snap, receivedAt } = useSession.getState();
  if (!snap || snap.phase !== "paused") return 0;
  return Math.max(0, snap.pauseRemainingMs - (performance.now() - receivedAt));
}

let started = false;

/** Subscribe to engine events, resync periodically and send lock heartbeats. */
export function startSessionSync(onChange: (prev: Snapshot | null, next: Snapshot) => void) {
  if (started) return;
  started = true;
  const apply = (next: Snapshot) => {
    const prev = useSession.getState().snap;
    useSession.getState().setSnap(next);
    onChange(prev, next);
  };
  void listen<Snapshot>("session:changed", (e) => apply(e.payload));
  void listen("session:midpoint", () => useSession.setState((s) => ({ midpointTick: s.midpointTick + 1 })));
  void listen<LockStatus>("lock:status", (e) => useSession.setState({ lock: e.payload }));
  void api.lockStatus().then((lock) => useSession.setState({ lock }));
  void api.snapshot().then(apply);
  window.setInterval(() => void api.snapshot().then(apply).catch(() => {}), 5000);
  // The lock watchdog releases the screen if these stop (e.g. the UI hangs).
  window.setInterval(() => void api.lockHeartbeat().catch(() => {}), 3000);
}

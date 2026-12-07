import { create } from "zustand";

export type View =
  | { name: "loading" }
  | { name: "home" }
  | { name: "workspace" }
  | { name: "summary"; sessionId: string; autosaved?: string[] };

interface AppState {
  view: View;
  error: string | null;
  setView: (v: View) => void;
  setError: (e: string | null) => void;
}

export const useApp = create<AppState>((set) => ({
  view: { name: "loading" },
  error: null,
  setView: (view) => set({ view }),
  setError: (error) => set({ error }),
}));

/** The workspace registers this so notes and files are saved before the summary opens. */
let beforeFinish: (() => Promise<string[]>) | null = null;
export function setBeforeFinish(f: (() => Promise<string[]>) | null) {
  beforeFinish = f;
}
export function getBeforeFinish() {
  return beforeFinish;
}

export type Phase = "idle" | "active" | "paused" | "finished";

export interface Session {
  id: string;
  status: "active" | "paused" | "finished";
  outcome: "completed" | "ended_early" | null;
  startedAt: number;
  endedAt: number | null;
  plannedMs: number;
  activeMs: number;
  deadlineAt: number | null;
  remainingMs: number | null;
  pausedAt: number | null;
  pauseUntil: number | null;
  pauseCount: number;
  pausedMs: number;
  lockdown: boolean;
  goal: string;
  notes: string;
  learned: string;
  difficult: string;
  clicked: string;
  unresolved: string;
  projectPath: string | null;
  updatedAt: number;
}

export interface Policy {
  lockScreen: boolean;
  blockAi: boolean;
}

export interface Snapshot {
  phase: Phase;
  session: Session | null;
  finishedId: string | null;
  remainingMs: number;
  activeMs: number;
  pauseRemainingMs: number;
  policy: Policy;
}

export type SessionPatch = Partial<
  Pick<Session, "goal" | "notes" | "learned" | "difficult" | "clicked" | "unresolved" | "projectPath">
>;

export type CheckpointOutcome = "open" | "solved" | "learned" | "stuck";

export interface Checkpoint {
  id: string;
  sessionId: string;
  title: string;
  description: string;
  outcome: CheckpointOutcome;
  createdAt: number;
  updatedAt: number;
}

export interface Insights {
  timesAway: number;
  awayMs: number;
  aiBlocked: number;
  lockDisabled: string | null;
}

export interface SessionDetail {
  session: Session;
  checkpoints: Checkpoint[];
  insights: Insights;
}

export interface Stats {
  sessions: number;
  completed: number;
  focusedMs: number;
  streakDays: number;
  last7: { day: string; activeMs: number }[];
}

export interface LockStatus {
  engaged: boolean;
  keyboard: boolean;
  platform: string;
}

export interface Bookmark {
  id: number;
  title: string;
  url: string;
}

export type SearchEngine = "duckduckgo" | "google" | "bing";

export interface Settings {
  searchEngine: SearchEngine;
  theme: string | null;
  customRules: string;
}

export interface Entry {
  name: string;
  path: string;
  isDir: boolean;
}

export interface SearchMatch {
  path: string;
  rel: string;
  line: number;
  column: number;
  text: string;
}

export type NavResult =
  | { kind: "navigated"; url: string }
  | { kind: "blocked"; url: string; rule: string | null };

export type TermEvent = { kind: "data"; data: string } | { kind: "exit" };

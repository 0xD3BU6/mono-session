import { Channel, invoke } from "@tauri-apps/api/core";
import type {
  Bookmark,
  Checkpoint,
  CheckpointOutcome,
  Entry,
  LockStatus,
  NavResult,
  SearchEngine,
  SearchMatch,
  Session,
  SessionDetail,
  SessionPatch,
  Settings,
  Snapshot,
  Stats,
  TermEvent,
} from "./types";

export const api = {
  // session engine
  snapshot: () => invoke<Snapshot>("session_snapshot"),
  start: (minutes: number, goal: string, lockdown: boolean) =>
    invoke<Snapshot>("session_start", { minutes, goal, lockdown }),
  pause: (minutes: number) => invoke<Snapshot>("session_pause", { minutes }),
  resume: () => invoke<Snapshot>("session_resume"),
  end: () => invoke<Snapshot>("session_end"),
  sessionUpdate: (id: string, patch: SessionPatch) => invoke<void>("session_update", { id, patch }),
  sessionList: () => invoke<Session[]>("session_list"),
  sessionDelete: (id: string) => invoke<void>("session_delete", { id }),
  sessionDetail: (id: string) => invoke<SessionDetail>("session_detail", { id }),
  stats: () => invoke<Stats>("stats"),

  // checkpoints
  checkpointList: (sessionId: string) => invoke<Checkpoint[]>("checkpoint_list", { sessionId }),
  checkpointAdd: (sessionId: string, title: string, description: string, outcome: CheckpointOutcome) =>
    invoke<string>("checkpoint_add", { sessionId, title, description, outcome }),
  checkpointUpdate: (id: string, title: string, description: string, outcome: CheckpointOutcome) =>
    invoke<void>("checkpoint_update", { id, title, description, outcome }),
  checkpointDelete: (id: string) => invoke<void>("checkpoint_delete", { id }),

  // lock
  lockHeartbeat: () => invoke<void>("lock_heartbeat"),
  lockStatus: () => invoke<LockStatus>("lock_status"),

  // bookmarks & settings
  bookmarkList: () => invoke<Bookmark[]>("bookmark_list"),
  bookmarkAdd: (title: string, url: string) => invoke<void>("bookmark_add", { title, url }),
  bookmarkRemove: (id: number) => invoke<void>("bookmark_remove", { id }),
  settingsGet: () => invoke<Settings>("settings_get"),
  setSearchEngine: (engine: SearchEngine) => invoke<void>("settings_set_search_engine", { engine }),
  setCustomRules: (rules: string) => invoke<void>("settings_set_custom_rules", { rules }),
  setTheme: (theme: string) => invoke<void>("settings_set_theme", { theme }),

  // project & files
  projectOpen: (path: string) => invoke<string>("project_open", { path }),
  projectClose: () => invoke<void>("project_close"),
  listFiles: () => invoke<string[]>("project_list_files"),
  search: (query: string, caseSensitive: boolean) =>
    invoke<SearchMatch[]>("project_search", { query, caseSensitive }),
  readDir: (path: string) => invoke<Entry[]>("fs_read_dir", { path }),
  readFile: (path: string) => invoke<string>("fs_read_file", { path }),
  writeFile: (path: string, content: string) => invoke<void>("fs_write_file", { path, content }),
  createFile: (path: string) => invoke<string>("fs_create_file", { path }),
  createDir: (path: string) => invoke<string>("fs_create_dir", { path }),
  rename: (from: string, to: string) => invoke<string>("fs_rename", { from, to }),
  remove: (path: string) => invoke<void>("fs_delete", { path }),

  // terminal
  termSpawn: (cwd: string | null, cols: number, rows: number, onEvent: (e: TermEvent) => void) => {
    const channel = new Channel<TermEvent>();
    channel.onmessage = onEvent;
    return invoke<number>("term_spawn", { cwd, cols, rows, onEvent: channel });
  },
  termWrite: (id: number, data: string) => invoke<void>("term_write", { id, data }),
  termResize: (id: number, cols: number, rows: number) => invoke<void>("term_resize", { id, cols, rows }),
  termKill: (id: number) => invoke<void>("term_kill", { id }),

  // research browser
  browserNavigate: (id: string, input: string) => invoke<NavResult>("browser_navigate", { id, input }),
  browserCheck: (input: string) => invoke<NavResult>("browser_check", { input }),
  browserAction: (id: string, action: "back" | "forward" | "reload" | "stop") =>
    invoke<void>("browser_action", { id, action }),
  browserUrl: (id: string) => invoke<string | null>("browser_url", { id }),
  browserLayout: (args: {
    active: string | null;
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
  }) => invoke<void>("browser_layout", args),
  browserCloseTab: (id: string) => invoke<void>("browser_close_tab", { id }),
  browserCloseAll: () => invoke<void>("browser_close_all"),
};

export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}

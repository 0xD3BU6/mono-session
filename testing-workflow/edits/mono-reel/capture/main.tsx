/**
 * Runs the real Mono Session UI in a plain browser for screenshots, with the
 * Rust backend replaced by Tauri's official IPC mock. Pick a screen with
 * ?scene=home | workspace | blocked | summary
 */
import { mockIPC } from "@tauri-apps/api/mocks";

const scene = new URLSearchParams(location.search).get("scene") ?? "home";
const now = Date.UTC(2026, 10, 21, 14, 0, 0);
const ROOT = "/home/dev/lru-cache";
const SID = "demo-session";

const LIB_RS = `use std::collections::HashMap;

/// A least-recently-used cache with O(1) get and put.
/// Written without looking anything up. It took a while.
pub struct Lru<K, V> {
    cap: usize,
    map: HashMap<K, usize>,
    nodes: Vec<Node<K, V>>,
    head: Option<usize>,
    tail: Option<usize>,
}

struct Node<K, V> {
    key: K,
    val: V,
    prev: Option<usize>,
    next: Option<usize>,
}

impl<K: std::hash::Hash + Eq + Clone, V> Lru<K, V> {
    pub fn new(cap: usize) -> Self {
        Self { cap, map: HashMap::new(), nodes: Vec::new(), head: None, tail: None }
    }

    pub fn get(&mut self, k: &K) -> Option<&V> {
        let idx = *self.map.get(k)?;
        self.touch(idx); // move to front: it clicked.
        Some(&self.nodes[idx].val)
    }
}
`;

const session = {
  id: SID,
  status: scene === "summary" ? "finished" : "active",
  outcome: scene === "summary" ? "completed" : null,
  startedAt: now,
  endedAt: scene === "summary" ? now + 7200_000 : null,
  plannedMs: 7200_000,
  activeMs: scene === "summary" ? 7200_000 : 3122_000,
  deadlineAt: null,
  remainingMs: null,
  pausedAt: null,
  pauseUntil: null,
  pauseCount: 1,
  pausedMs: 600_000,
  lockdown: true,
  goal: "Implement an LRU cache without looking up a solution",
  notes: "",
  learned: "Storing indices instead of pointers keeps the borrow checker happy.",
  difficult: "Eviction order. I had it backwards for a good 20 minutes.",
  clicked: "Moving a node to the front is just two index swaps.",
  unresolved: "",
  projectPath: ROOT,
  updatedAt: now,
};

const live = scene === "workspace" || scene === "blocked";
const snapshot = live
  ? { phase: "active", session, finishedId: null, remainingMs: 4078_000, activeMs: 3122_000, pauseRemainingMs: 0, policy: { lockScreen: true, blockAi: true } }
  : scene === "summary"
    ? { phase: "finished", session: null, finishedId: SID, remainingMs: 0, activeMs: 0, pauseRemainingMs: 0, policy: { lockScreen: false, blockAi: false } }
    : { phase: "idle", session: null, finishedId: null, remainingMs: 0, activeMs: 0, pauseRemainingMs: 0, policy: { lockScreen: false, blockAi: false } };

const checkpoints = [
  ["stuck", "Eviction order is backwards"],
  ["open", "Do I actually need a doubly linked list?"],
  ["learned", "HashMap + Vec indices beats raw pointers"],
  ["solved", "get() and put() both O(1)"],
].map(([outcome, title], i) => ({
  id: `c${i}`, sessionId: SID, title, description: "", outcome, createdAt: now + (i + 1) * 1500_000, updatedAt: now,
}));

const day = (back: number) => new Date(now - back * 86400_000).toISOString().slice(0, 10);
const stats = {
  sessions: 14, completed: 11, focusedMs: 21 * 3600_000, streakDays: 6,
  last7: [1.5, 2, 0, 3, 2, 1, 2.2].map((h, i) => ({ day: day(6 - i), activeMs: h * 3600_000 })),
};

const tree: Record<string, { name: string; path: string; isDir: boolean }[]> = {
  [ROOT]: [
    { name: "src", path: `${ROOT}/src`, isDir: true },
    { name: "tests", path: `${ROOT}/tests`, isDir: true },
    { name: "Cargo.toml", path: `${ROOT}/Cargo.toml`, isDir: false },
    { name: "README.md", path: `${ROOT}/README.md`, isDir: false },
  ],
  [`${ROOT}/src`]: [
    { name: "lib.rs", path: `${ROOT}/src/lib.rs`, isDir: false },
    { name: "node.rs", path: `${ROOT}/src/node.rs`, isDir: false },
  ],
  [`${ROOT}/tests`]: [{ name: "lru.rs", path: `${ROOT}/tests/lru.rs`, isDir: false }],
};

const bookmarks = [
  ["DevDocs", "https://devdocs.io/"], ["MDN", "https://developer.mozilla.org/"],
  ["Rust std", "https://doc.rust-lang.org/std/"], ["docs.rs", "https://docs.rs/"],
  ["Python", "https://docs.python.org/3/"], ["cppreference", "https://en.cppreference.com/"],
  ["Stack Overflow", "https://stackoverflow.com/"], ["GitHub", "https://github.com/"],
].map(([title, url], id) => ({ id, title, url }));

mockIPC(
  (cmd, args: any) => {
    switch (cmd) {
      case "session_snapshot": return snapshot;
      case "lock_status": return { engaged: live, keyboard: live, platform: "x11" };
      case "lock_heartbeat": return null;
      case "stats": return stats;
      case "session_list": return [session, { ...session, id: "s2", goal: "Parse a binary file format by hand", activeMs: 3600_000, plannedMs: 3600_000, outcome: "completed" }, { ...session, id: "s3", goal: "Write a tokenizer for a tiny language", activeMs: 2400_000, plannedMs: 3600_000, outcome: "ended_early" }];
      case "session_detail": return { session, checkpoints, insights: { timesAway: 2, awayMs: 95_000, aiBlocked: 3, lockDisabled: null } };
      case "checkpoint_list": return checkpoints;
      case "settings_get": return { searchEngine: "duckduckgo", theme: "one-dark", customRules: "", defaultRules: "chatgpt.com\nclaude.ai\n" };
      case "bookmark_list": return bookmarks;
      case "project_open": return ROOT;
      case "fs_read_dir": return tree[args.path] ?? [];
      case "fs_read_file": return args.path.endsWith("lib.rs") ? LIB_RS : "";
      case "project_list_files": return ["src/lib.rs", "src/node.rs", "tests/lru.rs", "Cargo.toml"];
      case "browser_navigate":
        return /chatgpt|claude/.test(args.input)
          ? { kind: "blocked", url: "https://chatgpt.com/", rule: "chatgpt.com" }
          : { kind: "navigated", url: args.input };
      case "browser_url": return null;
      default: return null;
    }
  },
  { shouldMockEvents: true },
);

// Workspace layout: sidebar on the project panel, browser open, terminal closed.
localStorage.setItem("mono:theme", "one-dark");
localStorage.setItem("mono:layout", JSON.stringify({ sidebarWidth: 250, terminalHeight: 220, browserWidth: 560, sidebarOpen: true, terminalOpen: false, browserOpen: true }));
localStorage.setItem(
  `mono:ws:${SID}`,
  JSON.stringify({ files: [`${ROOT}/src/lib.rs`], active: `${ROOT}/src/lib.rs`, tabs: scene === "blocked" ? ["chatgpt.com"] : [], activeTab: 0 }),
);

const { App } = await import("../../../../src/App");
const { default: ReactDOM } = await import("react-dom/client");
await import("@fontsource/ibm-plex-sans/400.css");
await import("@fontsource/ibm-plex-sans/500.css");
await import("@fontsource/ibm-plex-sans/600.css");
await import("@fontsource/ibm-plex-mono/400.css");
await import("@fontsource/ibm-plex-mono/500.css");
await import("../../../../src/styles.css");
const { createElement } = await import("react");

if (scene === "summary") {
  const { useApp } = await import("../../../../src/state/app");
  // App switches to the summary when it sees a finished session on load.
  useApp.getState().setView({ name: "summary", sessionId: SID });
}
ReactDOM.createRoot(document.getElementById("root")!).render(createElement(App));

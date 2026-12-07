import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  Flame,
  History as HistoryIcon,
  Lock,
  Palette,
  Play,
  Search,
  Settings as SettingsIcon,
  Target,
  Timer,
  Trophy,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { basename, formatDuration } from "../lib/format";
import { THEMES, type AppTheme } from "../lib/themes";
import type { NavResult, SearchEngine, Session, Settings, Stats } from "../lib/types";
import { useApp } from "../state/app";
import { useSession } from "../state/session";
import { syncThemeFromSettings, useTheme } from "../state/theme";

type Tab = "start" | "history" | "settings";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "start", label: "Session", icon: <Timer size={14} /> },
  { id: "history", label: "History", icon: <HistoryIcon size={14} /> },
  { id: "settings", label: "Settings", icon: <SettingsIcon size={14} /> },
];

export function Home() {
  const [tab, setTab] = useState<Tab>("start");
  useEffect(syncThemeFromSettings, []);
  return (
    <div className="home">
      <header className="home-header">
        <div className="brand">
          <span className="logo">◐</span> Mono Session
        </div>
        <nav className="home-tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
        <div className="home-header-end" />
      </header>
      <main className="home-main">
        {tab === "start" && <StartSession onShowHistory={() => setTab("history")} />}
        {tab === "history" && <History />}
        {tab === "settings" && <SettingsPage />}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- session

const PRESETS = [
  { minutes: 60, big: "1", unit: "hour" },
  { minutes: 120, big: "2", unit: "hours" },
  { minutes: 180, big: "3", unit: "hours" },
];

/** Whole number in range from a text field; null while empty or invalid. */
function parseField(text: string, max: number): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

function StartSession({ onShowHistory }: { onShowHistory: () => void }) {
  const [preset, setPreset] = useState<number | "custom">(60);
  // Text, not numbers, so the fields can be cleared and retyped freely.
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [goal, setGoal] = useState("");
  const [lockdown, setLockdown] = useState(() => localStorage.getItem("mono:lockdown") !== "0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const platform = useSession((s) => s.lock?.platform);
  const now = useMinuteClock();

  const h = parseField(hours, 12);
  const m = parseField(minutes, 59);
  const customInvalid = (hours.trim() !== "" && h === null) || (minutes.trim() !== "" && m === null);
  const total = preset === "custom" ? (h ?? 0) * 60 + (m ?? 0) : preset;
  const valid = !customInvalid && total >= 1 && total <= 720;
  const endsAt = new Date(now + total * 60_000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  async function start() {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    localStorage.setItem("mono:lockdown", lockdown ? "1" : "0");
    try {
      // The engine broadcasts the new state and App opens the workspace.
      await api.start(total, goal, lockdown);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") void start();
  };

  return (
    <div className="start-page">
      <section className="start-main">
        <div className="eyebrow">
          <Target size={13} /> New AI-free session
        </div>
        <h1 className="start-title">What are you solving today?</h1>
        <input
          autoFocus
          className="goal-input"
          placeholder="e.g. Implement an LRU cache without looking up a solution"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onKeyDown={onEnter}
        />

        <div className="section-label">Duration</div>
        <div className="duration-grid">
          {PRESETS.map((p) => (
            <button
              key={p.minutes}
              className={`duration-tile ${preset === p.minutes ? "selected" : ""}`}
              onClick={() => setPreset(p.minutes)}
            >
              <span className="duration-big">{p.big}</span>
              <span className="duration-unit">{p.unit}</span>
            </button>
          ))}
          <div
            className={`duration-tile custom ${preset === "custom" ? "selected" : ""}`}
            onClick={() => setPreset("custom")}
            role="button"
            tabIndex={0}
          >
            {preset === "custom" ? (
              <div className="custom-fields" onClick={(e) => e.stopPropagation()}>
                <label>
                  <input
                    autoFocus
                    inputMode="numeric"
                    placeholder="0"
                    value={hours}
                    onChange={(e) => setHours(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
                    onKeyDown={onEnter}
                  />
                  <span>h</span>
                </label>
                <label>
                  <input
                    inputMode="numeric"
                    placeholder="45"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
                    onKeyDown={onEnter}
                  />
                  <span>m</span>
                </label>
              </div>
            ) : (
              <>
                <Clock size={20} className="duration-clock" />
                <span className="duration-unit">custom</span>
              </>
            )}
          </div>
        </div>
        {preset === "custom" && customInvalid && <p className="error-text small">Hours 0–12, minutes 0–59.</p>}

        <button className={`switch-row ${lockdown ? "on" : ""}`} onClick={() => setLockdown(!lockdown)} type="button">
          <span className="switch" aria-hidden>
            <span className="switch-knob" />
          </span>
          <span className="switch-text">
            <span className="switch-title">
              <Lock size={13} /> Lock the screen
            </span>
            <span className="muted small">
              Fullscreen with Alt+Tab and Super captured. Released during breaks. Emergency unlock{" "}
              <kbd>Ctrl</kbd>
              <kbd>Alt</kbd>
              <kbd>Shift</kbd>
              <kbd>Esc</kbd>
              {platform === "wayland" && ". On Wayland the compositor decides whether keys are captured."}
            </span>
          </span>
        </button>

        {error && <p className="error-text">{error}</p>}
        <div className="start-cta">
          <div className="ends-at">
            {valid ? (
              <>
                <span className="muted small">Ends at</span>
                <span className="ends-time">{endsAt}</span>
              </>
            ) : (
              <span className="muted small">Enter a duration</span>
            )}
          </div>
          <button className="button primary large start-button" disabled={!valid || busy} onClick={() => void start()}>
            <Play size={15} fill="currentColor" />
            Start {valid ? formatDuration(total * 60000) : ""} session
          </button>
        </div>
      </section>

      <aside className="start-aside">
        <StatsCard />
        <RecentSessions onShowAll={onShowHistory} />
      </aside>
    </div>
  );
}

function StatsCard() {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    api.stats().then(setStats, () => {});
  }, []);
  const week = stats?.last7.reduce((sum, d) => sum + d.activeMs, 0) ?? 0;
  const max = Math.max(1, ...(stats?.last7.map((d) => d.activeMs) ?? [1]));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="aside-card">
      <div className="aside-head">
        <span>This week</span>
        <span className="week-total">{formatDuration(week)}</span>
      </div>
      <div className="week">
        {(stats?.last7 ?? Array.from({ length: 7 }, (_, i) => ({ day: String(i), activeMs: 0 }))).map((d) => (
          <div key={d.day} className={`week-day ${d.day === today ? "today" : ""}`} title={`${d.day}: ${formatDuration(d.activeMs)}`}>
            <div className="week-bar">
              <div className="week-fill" style={{ height: `${(d.activeMs / max) * 100}%` }} />
            </div>
            <span>{stats ? new Date(d.day + "T12:00:00").toLocaleDateString(undefined, { weekday: "narrow" }) : ""}</span>
          </div>
        ))}
      </div>
      <div className="stat-row">
        <Stat icon={<Flame size={14} />} value={`${stats?.streakDays ?? 0}`} label="day streak" />
        <Stat icon={<Trophy size={14} />} value={`${stats?.completed ?? 0}`} label="completed" />
        <Stat icon={<Timer size={14} />} value={formatDuration(stats?.focusedMs ?? 0)} label="all time" />
      </div>
    </section>
  );
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="stat">
      <div className="stat-value">
        {icon}
        {value}
      </div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function RecentSessions({ onShowAll }: { onShowAll: () => void }) {
  const setView = useApp((s) => s.setView);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  useEffect(() => {
    api.sessionList().then((l) => setSessions(l.slice(0, 4)), () => setSessions([]));
  }, []);
  if (!sessions || sessions.length === 0) return null;
  return (
    <section className="aside-card">
      <div className="aside-head">
        <span>Recent</span>
        <button className="link-button" onClick={onShowAll}>
          All <ArrowRight size={12} />
        </button>
      </div>
      <div className="recent-list">
        {sessions.map((s) => (
          <button key={s.id} className="recent-row" onClick={() => setView({ name: "summary", sessionId: s.id })}>
            <span className={`status-dot ${s.outcome ?? ""}`} />
            <span className="recent-goal">{s.goal || "Untitled session"}</span>
            <span className="muted small">{formatDuration(s.activeMs)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- history

type Filter = "all" | "completed" | "ended_early";

function History() {
  const setView = useApp((s) => s.setView);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    api.sessionList().then(setSessions, () => setSessions([]));
    api.stats().then(setStats, () => {});
  }, []);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (sessions ?? []).filter(
      (s) =>
        (filter === "all" || s.outcome === filter) &&
        (!q || s.goal.toLowerCase().includes(q) || (s.projectPath ?? "").toLowerCase().includes(q)),
    );
    const m = new Map<string, Session[]>();
    for (const s of list) {
      const key = dayLabel(s.startedAt);
      m.set(key, [...(m.get(key) ?? []), s]);
    }
    return [...m.entries()];
  }, [sessions, filter, query]);

  if (!sessions) return null;
  if (sessions.length === 0)
    return (
      <div className="empty-state">
        <HistoryIcon size={30} />
        <h3>No sessions yet</h3>
        <p className="muted">Finished sessions and their reflections show up here.</p>
      </div>
    );

  const rate = stats?.sessions ? Math.round((stats.completed / stats.sessions) * 100) : 0;

  return (
    <div className="page">
      <div className="page-head">
        <h1>History</h1>
        <div className="summary-strip">
          <Stat icon={<Timer size={14} />} value={formatDuration(stats?.focusedMs ?? 0)} label="focused" />
          <Stat icon={<Check size={14} />} value={`${stats?.sessions ?? 0}`} label="sessions" />
          <Stat icon={<Trophy size={14} />} value={`${rate}%`} label="completed" />
          <Stat icon={<Flame size={14} />} value={`${stats?.streakDays ?? 0}`} label="day streak" />
        </div>
      </div>

      <div className="toolbar-row">
        <div className="segmented">
          {(
            [
              ["all", "All"],
              ["completed", "Completed"],
              ["ended_early", "Ended early"],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button key={id} className={filter === id ? "active" : ""} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={13} />
          <input placeholder="Filter by goal or project" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      {groups.length === 0 && <p className="muted center-text">No sessions match.</p>}
      {groups.map(([day, list]) => (
        <section key={day} className="history-group">
          <h4 className="history-day">{day}</h4>
          <div className="history-list">
            {list.map((s) => {
              const pct = Math.min(100, (s.activeMs / Math.max(1, s.plannedMs)) * 100);
              return (
                <button key={s.id} className="history-row" onClick={() => setView({ name: "summary", sessionId: s.id })}>
                  <span className={`status-dot ${s.outcome ?? ""}`} />
                  <span className="history-main">
                    <span className="history-goal">{s.goal || "Untitled session"}</span>
                    <span className="history-meta">
                      {new Date(s.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      {s.projectPath && <> · {basename(s.projectPath)}</>}
                      {s.pauseCount > 0 && <> · {s.pauseCount} break{s.pauseCount > 1 ? "s" : ""}</>}
                    </span>
                  </span>
                  <span className="history-progress">
                    <span className="progress-track">
                      <span className={`progress-fill ${s.outcome ?? ""}`} style={{ width: `${pct}%` }} />
                    </span>
                    <span className="history-duration">
                      {formatDuration(s.activeMs)} <span className="muted">/ {formatDuration(s.plannedMs)}</span>
                    </span>
                  </span>
                  <ChevronRight size={14} className="row-chevron" />
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function dayLabel(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

// ---------------------------------------------------------------- settings

const ENGINES: { id: SearchEngine; name: string; note: string }[] = [
  { id: "duckduckgo", name: "DuckDuckGo", note: "No-AI mode" },
  { id: "google", name: "Google", note: "Web results, no AI Overviews" },
  { id: "bing", name: "Bing", note: "May show AI answers" },
];

function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [custom, setCustom] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testInput, setTestInput] = useState("");
  const [testResult, setTestResult] = useState<NavResult | null>(null);
  const themeId = useTheme((s) => s.id);

  useEffect(() => {
    api.settingsGet().then((s) => {
      setSettings(s);
      setCustom(s.customRules);
    });
  }, []);

  if (!settings) return null;

  async function saveRules() {
    setError(null);
    try {
      await api.setCustomRules(custom);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function setEngine(engine: SearchEngine) {
    await api.setSearchEngine(engine);
    setSettings({ ...settings!, searchEngine: engine });
  }

  async function test() {
    if (!testInput.trim()) return;
    try {
      setTestResult(await api.browserCheck(testInput));
    } catch (e) {
      setError(errorMessage(e));
    }
  }


  return (
    <div className="page">
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      <section className="settings-section">
        <div className="settings-label">
          <h3>
            <Palette size={14} /> Theme
          </h3>
          <p className="muted small">
            Applies to the app, editor and terminal. In a session, press <kbd>Ctrl</kbd>
            <kbd>K</kbd> <kbd>Ctrl</kbd>
            <kbd>T</kbd> to switch with a live preview.
          </p>
        </div>
        <div className="theme-grid">
          {THEMES.map((t) => (
            <ThemeCard key={t.id} theme={t} selected={t.id === themeId} onSelect={() => useTheme.getState().select(t.id)} />
          ))}
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-label">
          <h3>Search engine</h3>
          <p className="muted small">Used for searches typed into the browser's address bar.</p>
        </div>
        <div className="choice-list">
          {ENGINES.map((e) => (
            <button
              key={e.id}
              className={`choice ${settings.searchEngine === e.id ? "selected" : ""}`}
              onClick={() => void setEngine(e.id)}
            >
              <span className="radio" />
              <span className="choice-name">{e.name}</span>
              <span className="muted small">{e.note}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-label">
          <h3>Test a URL</h3>
          <p className="muted small">Check whether an address would be blocked during a session.</p>
        </div>
        <div>
          <div className="inline-form">
            <input
              className="input"
              placeholder="chatgpt.com, or a search"
              value={testInput}
              onChange={(e) => {
                setTestInput(e.target.value);
                setTestResult(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && void test()}
            />
            <button className="button" onClick={() => void test()}>
              Check
            </button>
          </div>
          {testResult && (
            <p className={`test-result ${testResult.kind}`}>
              {testResult.kind === "blocked"
                ? `Blocked${testResult.rule ? ` by "${testResult.rule}"` : " (scheme not allowed)"}`
                : "Allowed"}
              <code>{testResult.url}</code>
            </p>
          )}
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-label">
          <h3>Your blocklist rules</h3>
          <p className="muted small">
            One per line. <code>example.com</code> blocks the domain and subdomains, <code>example.com/path</code>{" "}
            a path prefix, <code>example.com/s?mode=ai</code> also needs the query. Editable only between sessions.
          </p>
        </div>
        <div>
          <textarea
            className="input mono"
            rows={7}
            value={custom}
            spellCheck={false}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={"some-ai-tool.dev\nexample.com/assistant"}
          />
          <div className="inline-form">
            <button className="button primary" onClick={() => void saveRules()}>
              Save rules
            </button>
            {saved && (
              <span className="ok-text small">
                <Check size={12} /> Saved
              </span>
            )}
            {error && <span className="error-text small">{error}</span>}
          </div>
        </div>
      </section>
    </div>
  );
}

function ThemeCard({ theme, selected, onSelect }: { theme: AppTheme; selected: boolean; onSelect: () => void }) {
  const u = theme.ui;
  return (
    <button className={`theme-card ${selected ? "selected" : ""}`} onClick={onSelect} title={theme.name}>
      <span className="theme-preview" style={{ background: u.editor, borderColor: u.borderSoft }}>
        <span className="tp-bar" style={{ background: u.chrome }} />
        <span className="tp-body">
          <span className="tp-side" style={{ background: u.panel }} />
          <span className="tp-code">
            <span style={{ background: u.purple, width: "34%" }} />
            <span style={{ background: u.accent, width: "58%", marginLeft: 8 }} />
            <span style={{ background: u.green, width: "46%", marginLeft: 8 }} />
            <span style={{ background: u.yellow, width: "28%" }} />
            <span style={{ background: u.faint, width: "50%" }} />
          </span>
        </span>
      </span>
      <span className="theme-name">
        {theme.name}
        {selected && <Check size={13} />}
      </span>
    </button>
  );
}

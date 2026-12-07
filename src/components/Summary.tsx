import { useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { ArrowLeft, CheckCircle2, Coffee, Eye, ShieldOff, Trash2, Undo2 } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { formatDate, formatDuration } from "../lib/format";
import type { CheckpointOutcome, SessionDetail, SessionPatch } from "../lib/types";
import { useApp } from "../state/app";
import { OUTCOMES } from "./CheckpointsPanel";

const FIELDS: { key: keyof SessionPatch; label: string; placeholder: string }[] = [
  { key: "learned", label: "What did you figure out?", placeholder: "Solutions found, concepts learned" },
  { key: "difficult", label: "What was difficult?", placeholder: "Where you got stuck, dead ends" },
  { key: "clicked", label: "What finally clicked?", placeholder: "The moment it made sense" },
  { key: "unresolved", label: "What's still unresolved?", placeholder: "Open questions for next time" },
];

export function Summary({ sessionId, autosaved }: { sessionId: string; autosaved?: string[] }) {
  const setView = useApp((s) => s.setView);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<SessionPatch>({});

  useEffect(() => {
    api.sessionDetail(sessionId).then(
      (d) => {
        setDetail(d);
        const s = d.session;
        setFields({ goal: s.goal, notes: s.notes, learned: s.learned, difficult: s.difficult, clicked: s.clicked, unresolved: s.unresolved });
      },
      (e) => setError(errorMessage(e)),
    );
  }, [sessionId]);

  const flush = async () => {
    window.clearTimeout(timer.current);
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length) await api.sessionUpdate(sessionId, patch).catch((e) => setError(errorMessage(e)));
  };
  useEffect(() => () => void flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function edit(key: keyof SessionPatch, value: string) {
    setFields((f) => ({ ...f, [key]: value }));
    pending.current[key] = value;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 600);
  }

  async function back() {
    await flush();
    setView({ name: "home" });
  }

  async function remove() {
    const ok = await ask("Delete this session from your history?", { kind: "warning", okLabel: "Delete" });
    if (!ok) return;
    await api.sessionDelete(sessionId);
    setView({ name: "home" });
  }

  if (error) return <div className="splash error-text">{error}</div>;
  if (!detail) return <div className="splash" />;

  const { session: s, checkpoints, insights } = detail;
  const completed = s.outcome === "completed";
  const counts = OUTCOMES.map((o) => ({ ...o, n: checkpoints.filter((c) => c.outcome === o.id).length })).filter((o) => o.n > 0);

  return (
    <div className="summary">
      <div className="summary-inner">
        <button className="button ghost" onClick={() => void back()}>
          <ArrowLeft size={14} /> Home
        </button>

        <div className={`summary-hero ${completed ? "completed" : "ended"}`}>
          <div className="summary-icon">{completed ? <CheckCircle2 size={26} /> : <Undo2 size={24} />}</div>
          <div>
            <h1>{completed ? "Session complete" : "Session ended early"}</h1>
            <p className="muted">
              {formatDate(s.startedAt)}
              {s.projectPath && <> · {s.projectPath}</>}
            </p>
          </div>
        </div>

        <div className="metric-row">
          <Metric value={formatDuration(s.activeMs)} label={`focused of ${formatDuration(s.plannedMs)}`} />
          <Metric icon={<Coffee size={13} />} value={`${s.pauseCount}`} label={s.pauseCount ? `breaks · ${formatDuration(s.pausedMs)}` : "breaks"} />
          <Metric icon={<Eye size={13} />} value={`${insights.timesAway}`} label={insights.timesAway ? `times away · ${formatDuration(insights.awayMs)}` : "times away"} />
          <Metric icon={<ShieldOff size={13} />} value={`${insights.aiBlocked}`} label="AI sites blocked" />
        </div>

        {insights.lockDisabled && (
          <p className="notice warn">
            The screen lock was turned off mid-session ({insights.lockDisabled === "emergency_key" ? "emergency key" : "the app stopped responding"}).
          </p>
        )}
        {autosaved && autosaved.length > 0 && <p className="notice">Saved when the session ended: {autosaved.join(", ")}</p>}

        <section className="card">
          <label className="field-label first">Goal</label>
          <input className="input" value={fields.goal ?? ""} placeholder="What were you working on?" onChange={(e) => edit("goal", e.target.value)} />
        </section>

        {checkpoints.length > 0 && (
          <section className="card">
            <h3>
              Checkpoints
              <span className="counts">
                {counts.map((c) => (
                  <span key={c.id} className={`chip ${c.id} selected`}>
                    {c.n} {c.label.toLowerCase()}
                  </span>
                ))}
              </span>
            </h3>
            <div className="summary-checkpoints">
              {checkpoints.map((c) => (
                <div key={c.id} className="summary-checkpoint">
                  <span className={`chip ${c.outcome as CheckpointOutcome} selected`}>{OUTCOMES.find((o) => o.id === c.outcome)?.label}</span>
                  <div>
                    <div>{c.title}</div>
                    {c.description && <div className="muted small">{c.description}</div>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="card">
          <h3>Reflection</h3>
          {FIELDS.map((f) => (
            <div key={f.key}>
              <label className="field-label">{f.label}</label>
              <textarea className="input" rows={2} value={fields[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => edit(f.key, e.target.value)} />
            </div>
          ))}
          {fields.notes && (
            <>
              <label className="field-label">Scratch notes</label>
              <textarea className="input" rows={3} value={fields.notes} onChange={(e) => edit("notes", e.target.value)} />
            </>
          )}
          <p className="muted small">Saved automatically.</p>
        </section>

        <div className="row between">
          <button className="button primary large" onClick={() => void back()}>
            Start another session
          </button>
          <button className="button ghost danger" onClick={() => void remove()}>
            <Trash2 size={13} /> Delete
          </button>
        </div>
      </div>
    </div>
  );
}

function Metric({ icon, value, label }: { icon?: React.ReactNode; value: string; label: string }) {
  return (
    <div className="metric">
      <div className="metric-value">
        {icon}
        {value}
      </div>
      <div className="muted small">{label}</div>
    </div>
  );
}

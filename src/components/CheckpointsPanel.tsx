import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import type { Checkpoint, CheckpointOutcome } from "../lib/types";
import { useApp } from "../state/app";
import { useSession } from "../state/session";
import { IconButton } from "./FileTree";

export const OUTCOMES: { id: CheckpointOutcome; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "stuck", label: "Stuck" },
  { id: "solved", label: "Solved" },
  { id: "learned", label: "Learned" },
];

let flushNotes: (() => Promise<void>) | null = null;
let focusNewCheckpoint: (() => void) | null = null;

/** Save notes typed in the last moments. Called before a session ends. */
export async function flushSessionNotes() {
  await flushNotes?.();
}
export function focusCheckpointInput() {
  focusNewCheckpoint?.();
}

/** Checkpoint manager UI: problems hit, solutions found, and free-form notes. */
export function CheckpointsPanel() {
  const session = useSession((s) => s.snap?.session ?? null);
  const setError = useApp((s) => s.setError);
  const sessionId = session?.id ?? null;
  const [items, setItems] = useState<Checkpoint[]>([]);
  const [title, setTitle] = useState("");
  const [outcome, setOutcome] = useState<CheckpointOutcome>("open");
  const [goal, setGoal] = useState(session?.goal ?? "");
  const [notes, setNotes] = useState(session?.notes ?? "");
  const pending = useRef<{ goal?: string; notes?: string }>({});
  const timer = useRef<number | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);

  const reload = () => sessionId && api.checkpointList(sessionId).then(setItems, () => {});

  useEffect(() => {
    void reload();
    if (session) {
      setGoal(session.goal);
      setNotes(session.notes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const flush = async () => {
    window.clearTimeout(timer.current);
    const patch = pending.current;
    pending.current = {};
    if (!sessionId || Object.keys(patch).length === 0) return;
    await api.sessionUpdate(sessionId, patch).catch((e) => setError(errorMessage(e)));
  };

  useEffect(() => {
    flushNotes = flush;
    focusNewCheckpoint = () => input.current?.focus();
    return () => {
      flushNotes = null;
      focusNewCheckpoint = null;
      void flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  function edit(key: "goal" | "notes", value: string) {
    if (key === "goal") setGoal(value);
    else setNotes(value);
    pending.current[key] = value;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 500);
  }

  async function add() {
    if (!sessionId || !title.trim()) return;
    try {
      await api.checkpointAdd(sessionId, title, "", outcome);
      setTitle("");
      setOutcome("open");
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function update(c: Checkpoint, patch: Partial<Checkpoint>) {
    const next = { ...c, ...patch };
    setItems((list) => list.map((x) => (x.id === c.id ? next : x)));
    await api.checkpointUpdate(c.id, next.title, next.description, next.outcome).catch((e) => setError(errorMessage(e)));
  }

  async function remove(c: Checkpoint) {
    setItems((list) => list.filter((x) => x.id !== c.id));
    await api.checkpointDelete(c.id).catch((e) => setError(errorMessage(e)));
  }

  if (!session) return <div className="panel" />;

  return (
    <div className="panel">
      <div className="panel-header">
        <span className="panel-title">Session</span>
      </div>
      <div className="panel-scroll">
        <label className="field-label">Goal</label>
        <input
          className="input"
          value={goal}
          placeholder="What are you solving?"
          onChange={(e) => edit("goal", e.target.value)}
        />

        <label className="field-label">Checkpoints</label>
        <div className="checkpoint-add">
          <input
            ref={input}
            className="input"
            value={title}
            placeholder="Problem hit, idea, solution…"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void add()}
          />
          <IconButton title="Add checkpoint" onClick={() => void add()} disabled={!title.trim()}>
            <Plus size={14} />
          </IconButton>
        </div>
        <div className="outcome-row">
          {OUTCOMES.map((o) => (
            <button
              key={o.id}
              className={`chip ${o.id} ${outcome === o.id ? "selected" : ""}`}
              onClick={() => setOutcome(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>

        <div className="checkpoint-list">
          {items.length === 0 && <p className="muted small">Record what you hit and what you figured out.</p>}
          {items.map((c) => (
            <div key={c.id} className="checkpoint">
              <div className="checkpoint-head">
                <select
                  className={`outcome-select ${c.outcome}`}
                  value={c.outcome}
                  onChange={(e) => void update(c, { outcome: e.target.value as CheckpointOutcome })}
                >
                  {OUTCOMES.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <span className="checkpoint-time">
                  {new Date(c.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
                <IconButton title="Delete checkpoint" onClick={() => void remove(c)}>
                  <Trash2 size={12} />
                </IconButton>
              </div>
              <div className="checkpoint-title">{c.title}</div>
              <textarea
                className="input checkpoint-desc"
                rows={1}
                defaultValue={c.description}
                placeholder="Details (optional)"
                onBlur={(e) => e.target.value !== c.description && void update(c, { description: e.target.value })}
              />
            </div>
          ))}
        </div>

        <label className="field-label">Scratch notes</label>
        <textarea
          className="input notes"
          value={notes}
          spellCheck={false}
          placeholder="Anything else worth remembering"
          onChange={(e) => edit("notes", e.target.value)}
        />
      </div>
    </div>
  );
}

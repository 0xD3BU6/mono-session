import { lazy, Suspense, useEffect } from "react";
import { X } from "lucide-react";
import { getBeforeFinish, useApp } from "./state/app";
import { startSessionSync } from "./state/session";
import { Home } from "./components/Home";
import { Summary } from "./components/Summary";
import type { Snapshot } from "./lib/types";

// Monaco, Shiki and xterm are large; load them only for the workspace.
const Workspace = lazy(() => import("./components/Workspace"));

async function onSessionChange(prev: Snapshot | null, next: Snapshot) {
  const { setView, view } = useApp.getState();
  const live = next.phase === "active" || next.phase === "paused";
  if (live) {
    if (view.name !== "workspace") setView({ name: "workspace" });
    return;
  }
  const wasLive = prev?.phase === "active" || prev?.phase === "paused";
  if (next.phase === "finished" && next.finishedId && (wasLive || view.name === "loading")) {
    const beforeFinish = getBeforeFinish();
    const autosaved = wasLive && beforeFinish ? await beforeFinish().catch(() => []) : [];
    setView({ name: "summary", sessionId: next.finishedId, autosaved });
    return;
  }
  if (view.name === "loading" || view.name === "workspace") setView({ name: "home" });
}

export function App() {
  const view = useApp((s) => s.view);
  const error = useApp((s) => s.error);
  const setError = useApp((s) => s.setError);

  useEffect(() => startSessionSync((p, n) => void onSessionChange(p, n)), []);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 6000);
    return () => window.clearTimeout(t);
  }, [error, setError]);

  return (
    <>
      {view.name === "loading" && <div className="splash" />}
      {view.name === "home" && <Home />}
      {view.name === "workspace" && (
        <Suspense fallback={<div className="splash">Opening workspace…</div>}>
          <Workspace />
        </Suspense>
      )}
      {view.name === "summary" && <Summary sessionId={view.sessionId} autosaved={view.autosaved} />}
      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button className="icon-button" onClick={() => setError(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );
}

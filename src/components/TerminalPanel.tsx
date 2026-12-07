import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebglAddon } from "@xterm/addon-webgl";
import { terminalTheme, themeById } from "../lib/themes";
import { useTheme } from "../state/theme";
import { ChevronDown, Plus, SquareTerminal, X } from "lucide-react";
import { IconButton } from "./FileTree";
import { api, errorMessage } from "../lib/api";
import { useEditor } from "../state/editor";
import { useUi } from "../state/ui";

interface TermTab {
  key: number;
  title: string;
}

let nextKey = 1;

export function TerminalPanel() {
  const open = useUi((s) => s.terminalOpen);
  const toggle = useUi((s) => s.toggleTerminal);
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [active, setActive] = useState<number | null>(null);

  const add = () => {
    const key = nextKey++;
    setTabs((t) => [...t, { key, title: `Terminal ${key}` }]);
    setActive(key);
  };

  const close = (key: number) => {
    setTabs((t) => {
      const next = t.filter((x) => x.key !== key);
      setActive((a) => (a === key ? (next[next.length - 1]?.key ?? null) : a));
      return next;
    });
  };

  // Open a first terminal the first time the panel is shown.
  useEffect(() => {
    if (open && tabs.length === 0) add();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <div className="terminal-panel">
      <div className="panel-tabs">
        {tabs.map((t) => (
          <div
            key={t.key}
            className={`panel-tab ${t.key === active ? "active" : ""}`}
            onClick={() => setActive(t.key)}
          >
            <SquareTerminal size={12} />
            {t.title}
            <button
              className="tab-close"
              onClick={(e) => {
                e.stopPropagation();
                close(t.key);
              }}
            >
              <X size={11} className="x" />
            </button>
          </div>
        ))}
        <IconButton title="New terminal" onClick={add}>
          <Plus size={14} />
        </IconButton>
        <div className="spacer" />
        <IconButton title="Hide terminal (Ctrl+`)" onClick={toggle}>
          <ChevronDown size={14} />
        </IconButton>
      </div>
      <div className="terminal-body">
        {tabs.map((t) => (
          <XTerm key={t.key} visible={open && t.key === active} onExit={() => close(t.key)} />
        ))}
      </div>
    </div>
  );
}


function XTerm({ visible, onExit }: { visible: boolean; onExit: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  useEffect(() => {
    const t = new Terminal({
      fontFamily: "'IBM Plex Mono', 'JetBrains Mono', 'DejaVu Sans Mono', monospace",
      fontSize: 13,
      cursorBlink: true,
      allowProposedApi: false,
      scrollback: 5000,
      theme: terminalTheme(themeById(useTheme.getState().shown)),
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current!);
    // GPU renderer; falls back to the DOM renderer if WebGL is unavailable or lost.
    try {
      const gl = new WebglAddon();
      gl.onContextLoss(() => gl.dispose());
      t.loadAddon(gl);
    } catch {
      /* DOM renderer */
    }
    const unsubTheme = useTheme.subscribe((st, prev) => {
      if (st.shown !== prev.shown) t.options.theme = terminalTheme(themeById(st.shown));
    });
    term.current = t;
    fit.current = f;

    let id: number | null = null;
    let disposed = false;
    try {
      f.fit();
    } catch {
      /* not visible yet */
    }
    const cwd = useEditor.getState().root;
    api
      .termSpawn(cwd, Math.max(t.cols, 20), Math.max(t.rows, 5), (ev) => {
        if (ev.kind === "data") t.write(ev.data);
        else {
          t.write("\r\n\x1b[2m[process exited]\x1b[0m\r\n");
          setTimeout(() => onExitRef.current(), 600);
        }
      })
      .then((tid) => {
        if (disposed) void api.termKill(tid);
        else id = tid;
      })
      .catch((e) => t.write(`\x1b[31mCould not start shell: ${errorMessage(e)}\x1b[0m\r\n`));

    const dataSub = t.onData((d) => id !== null && void api.termWrite(id, d));
    const resizeSub = t.onResize(({ cols, rows }) => id !== null && void api.termResize(id, cols, rows));

    const ro = new ResizeObserver(() => {
      if (host.current && host.current.offsetWidth > 0 && host.current.offsetHeight > 0) {
        try {
          f.fit();
        } catch {
          /* ignore */
        }
      }
    });
    ro.observe(host.current!);

    return () => {
      disposed = true;
      unsubTheme();
      ro.disconnect();
      dataSub.dispose();
      resizeSub.dispose();
      if (id !== null) void api.termKill(id);
      t.dispose();
    };
  }, []);

  useEffect(() => {
    if (visible) {
      requestAnimationFrame(() => {
        try {
          fit.current?.fit();
        } catch {
          /* ignore */
        }
        term.current?.focus();
      });
    }
  }, [visible]);

  return <div ref={host} className="xterm-host" style={{ display: visible ? "block" : "none" }} />;
}

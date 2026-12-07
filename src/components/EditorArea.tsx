import { useEffect, useRef, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { getBuffer, useEditor } from "../state/editor";
import { currentEditorTheme, monaco, ready } from "../lib/monaco";
import { relativePath } from "../lib/format";
import { FileIcon } from "./FileIcon";

export function EditorArea({ onOpenFolder }: { onOpenFolder: () => void }) {
  const files = useEditor((s) => s.files);
  const active = useEditor((s) => s.active);
  const root = useEditor((s) => s.root);
  const setActive = useEditor((s) => s.setActive);
  const closeFile = useEditor((s) => s.closeFile);
  const tabs = useRef<HTMLDivElement>(null);

  // Keep the active tab scrolled into view.
  useEffect(() => {
    tabs.current?.querySelector(".editor-tab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  const crumbs = active ? relativePath(root, active).split(/[\\/]/) : [];

  return (
    <div className="editor-area">
      {files.length > 0 && (
        <div className="tab-bar" ref={tabs} onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
          {files.map((f) => (
            <div
              key={f.path}
              className={`editor-tab ${f.path === active ? "active" : ""}`}
              title={relativePath(root, f.path)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  void closeFile(f.path);
                } else if (e.button === 0) setActive(f.path);
              }}
            >
              <FileIcon name={f.name} />
              <span className="tab-label">{f.name}</span>
              <button
                className={`tab-close ${f.dirty ? "dirty" : ""}`}
                title="Close (Ctrl+W)"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  void closeFile(f.path);
                }}
              >
                <span className="dot" />
                <X size={12} className="x" />
              </button>
            </div>
          ))}
          <div className="tab-bar-fill" />
        </div>
      )}
      {files.length > 0 && active && (
        <div className="breadcrumbs">
          {crumbs.map((c, i) => (
            <span key={i} className="crumb">
              {i > 0 && <ChevronRight size={12} className="crumb-sep" />}
              {i === crumbs.length - 1 && <FileIcon name={c} size={12} />}
              <span className={i === crumbs.length - 1 ? "crumb-last" : ""}>{c}</span>
            </span>
          ))}
        </div>
      )}
      <MonacoView visible={files.length > 0} />
      {files.length === 0 && <Welcome hasRoot={!!root} onOpenFolder={onOpenFolder} />}
    </div>
  );
}

/** One Monaco instance; switching tabs swaps the model and restores view state. */
function MonacoView({ visible }: { visible: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const shownPath = useRef<string | null>(null);
  const [isReady, setReady] = useState(false);
  const active = useEditor((s) => s.active);
  const reveal = useEditor((s) => s.reveal);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void ready.then(() => {
      if (disposed || !host.current) return;
      const ed = monaco.editor.create(host.current, {
        model: null,
        theme: currentEditorTheme(),
        automaticLayout: true,
        fontFamily: "'IBM Plex Mono', 'JetBrains Mono', 'DejaVu Sans Mono', monospace",
        fontSize: 14,
        lineHeight: 1.6,
        letterSpacing: 0,
        minimap: { enabled: false },
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        // Smooth scrolling and caret animation make typing feel delayed in WebKitGTK.
        smoothScrolling: false,
        cursorBlinking: "blink",
        cursorSmoothCaretAnimation: "off",
        mouseWheelScrollSensitivity: 1,
        cursorWidth: 2,
        bracketPairColorization: { enabled: true },
        guides: { bracketPairs: false, indentation: true, highlightActiveIndentation: true },
        renderWhitespace: "selection",
        renderLineHighlight: "line",
        scrollBeyondLastLine: false,
        stickyScroll: { enabled: true, maxLineCount: 3 },
        padding: { top: 6, bottom: 6 },
        lineNumbersMinChars: 4,
        lineDecorationsWidth: 12,
        folding: true,
        showFoldingControls: "mouseover",
        detectIndentation: true,
        tabSize: 4,
        // Plain language-service completions only; no AI completion provider exists.
        inlineSuggest: { enabled: false },
        fixedOverflowWidgets: true,
      });
      editor.current = ed;
      const sub = ed.onDidChangeCursorPosition((e) =>
        useEditor.getState().setCursor({ line: e.position.lineNumber, column: e.position.column }),
      );
      cleanup = () => {
        sub.dispose();
        ed.dispose();
      };
      setReady(true);
    });
    return () => {
      disposed = true;
      cleanup();
      editor.current = null;
    };
  }, []);

  useEffect(() => {
    const ed = editor.current;
    if (!ed) return;
    if (shownPath.current) {
      const prev = getBuffer(shownPath.current);
      if (prev && !prev.model.isDisposed()) prev.viewState = ed.saveViewState();
    }
    const buf = active ? getBuffer(active) : undefined;
    if (!buf) {
      ed.setModel(null);
      shownPath.current = null;
      useEditor.getState().setCursor(null);
      return;
    }
    ed.setModel(buf.model);
    if (buf.viewState) ed.restoreViewState(buf.viewState);
    shownPath.current = active;
    const pos = ed.getPosition();
    if (pos) useEditor.getState().setCursor({ line: pos.lineNumber, column: pos.column });
    ed.focus();
  }, [active, isReady]);

  useEffect(() => {
    const ed = editor.current;
    if (!ed || !reveal || reveal.path !== active) return;
    const pos = { lineNumber: reveal.line, column: reveal.column };
    ed.setPosition(pos);
    ed.revealPositionInCenter(pos);
    ed.focus();
  }, [reveal, active, isReady]);

  return <div ref={host} className="monaco-host" style={{ display: visible ? "block" : "none" }} />;
}

const SHORTCUTS: [string, string][] = [
  ["Go to file", "Ctrl P"],
  ["Command palette", "Ctrl Shift P"],
  ["Search project", "Ctrl Shift F"],
  ["Toggle terminal", "Ctrl `"],
  ["New browser tab", "Ctrl T"],
  ["Add checkpoint", "Ctrl Shift K"],
];

function Welcome({ hasRoot, onOpenFolder }: { hasRoot: boolean; onOpenFolder: () => void }) {
  return (
    <div className="welcome">
      <div className="welcome-inner">
        {!hasRoot && (
          <button className="button primary" onClick={onOpenFolder}>
            Open a project folder
          </button>
        )}
        <div className="shortcut-list">
          {SHORTCUTS.map(([label, keys]) => (
            <div key={label} className="shortcut-row">
              <span>{label}</span>
              <span className="keys">
                {keys.split(" ").map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

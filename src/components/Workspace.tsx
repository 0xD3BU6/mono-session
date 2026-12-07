import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { open } from "@tauri-apps/plugin-dialog";
import { api, errorMessage } from "../lib/api";
import { setBeforeFinish, useApp } from "../state/app";
import { useBrowser } from "../state/browser";
import { useEditor } from "../state/editor";
import { useSession } from "../state/session";
import { useUi } from "../state/ui";
import { BrowserPanel, focusBrowserAddress } from "./BrowserPanel";
import { CheckpointsPanel, flushSessionNotes, focusCheckpointInput } from "./CheckpointsPanel";
import { EditorArea } from "./EditorArea";
import { FileTree } from "./FileTree";
import { CommandPalette, QuickOpen, ThemePicker, type PickerItem } from "./Picker";
import { SearchPanel } from "./SearchPanel";
import { BreakDialog, ExitDialog, PausedOverlay } from "./SessionDialogs";
import { Splitter } from "./Splitter";
import { StatusBar } from "./StatusBar";
import { TerminalPanel } from "./TerminalPanel";
import { TitleBar } from "./TitleBar";

interface SavedWorkspace {
  files: string[];
  active: string | null;
  tabs: string[];
  activeTab: number;
}

const wsKey = (id: string) => `mono:ws:${id}`;

function loadSaved(id: string): SavedWorkspace | null {
  try {
    return JSON.parse(localStorage.getItem(wsKey(id)) ?? "null");
  } catch {
    return null;
  }
}

/** Whether unsaved files are written when the session finishes (unchecked in the exit dialog = no). */
let autosaveOnFinish = true;

export default function Workspace() {
  // Select primitives only: the snapshot object is replaced on every engine
  // update, and re-rendering the whole workspace for that is wasted work.
  const sessionId = useSession((s) => s.snap?.session?.id ?? null);
  const projectPath = useSession((s) => s.snap?.session?.projectPath ?? null);
  const phase = useSession((s) => s.snap?.phase);
  const midpointTick = useSession((s) => s.midpointTick);
  const setError = useApp((s) => s.setError);
  const ui = useUi(
    useShallow((s) => ({
      sidebarOpen: s.sidebarOpen,
      sidebarView: s.sidebarView,
      sidebarWidth: s.sidebarWidth,
      terminalOpen: s.terminalOpen,
      terminalHeight: s.terminalHeight,
      browserOpen: s.browserOpen,
      browserWidth: s.browserWidth,
      overlay: s.overlay,
      setSize: s.setSize,
    })),
  );
  const [dialog, setDialog] = useState<null | "break" | "halfway" | "exit">(null);
  const leftDock = useRef<HTMLElement>(null);
  const bottomDock = useRef<HTMLDivElement>(null);
  const rightDock = useRef<HTMLDivElement>(null);

  useRestoreAndPersist(sessionId, projectPath);

  useEffect(() => {
    autosaveOnFinish = true;
    setBeforeFinish(async () => {
      await flushSessionNotes();
      const saved = autosaveOnFinish ? await useEditor.getState().saveAll() : [];
      if (sessionId) localStorage.removeItem(wsKey(sessionId));
      return saved;
    });
    return () => setBeforeFinish(null);
  }, [sessionId]);

  // The engine asks once, at the halfway mark.
  useEffect(() => {
    if (midpointTick > 0 && phase === "active") setDialog((d) => d ?? "halfway");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [midpointTick]);

  useEffect(() => {
    if (phase === "paused" && (dialog === "break" || dialog === "halfway")) setDialog(null);
  }, [phase, dialog]);

  const openFolder = useCallback(async () => {
    const picked = await open({ directory: true, multiple: false, title: "Open project folder" });
    if (typeof picked !== "string" || !sessionId) return;
    const editor = useEditor.getState();
    if (editor.dirtyFiles().length > 0) {
      setError("Save or close files with unsaved changes before switching folders.");
      return;
    }
    try {
      const root = await api.projectOpen(picked);
      editor.closeAll();
      editor.setRoot(root);
      await api.sessionUpdate(sessionId, { projectPath: root });
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [sessionId, setError]);

  const run = useCallback(
    async (f: () => Promise<unknown>) => {
      try {
        await f();
      } catch (e) {
        setError(errorMessage(e));
      }
    },
    [setError],
  );

  const pause = (minutes: number) => {
    setDialog(null);
    void run(() => api.pause(minutes));
  };
  const resume = () => void run(() => api.resume());
  const endNow = useCallback(
    (saveFirst: boolean) => {
      setDialog(null);
      autosaveOnFinish = saveFirst;
      void run(async () => {
        await flushSessionNotes();
        await api.end();
      });
    },
    [run],
  );

  const commands = useMemo<PickerItem[]>(() => {
    const c = (id: string, label: string, run: () => void, detail?: string): PickerItem => ({ id, label, run, detail });
    const s = useUi.getState;
    const e = useEditor.getState;
    return [
      c("open-folder", "Open folder", openFolder, "Ctrl+O"),
      c("go-to-file", "Go to file", () => setTimeout(() => s().setOverlay("quickOpen")), "Ctrl+P"),
      c("save", "Save file", () => void e().save(), "Ctrl+S"),
      c("save-all", "Save all files", () => void e().saveAll(), "Ctrl+Alt+S"),
      c("close-file", "Close file", () => e().active && void e().closeFile(e().active!), "Ctrl+W"),
      c("explorer", "Show project panel", () => s().showSidebar("files"), "Ctrl+Shift+E"),
      c("search", "Search in project", () => s().showSidebar("search"), "Ctrl+Shift+F"),
      c("checkpoint", "Add checkpoint", () => openCheckpoints(), "Ctrl+Shift+K"),
      c("sidebar", "Toggle left dock", () => s().toggleSidebar(), "Ctrl+B"),
      c("terminal", "Toggle terminal", () => s().toggleTerminal(), "Ctrl+`"),
      c("browser", "Toggle browser", () => s().toggleBrowser(), "Ctrl+Shift+B"),
      c("new-tab", "New browser tab", () => newBrowserTab(), "Ctrl+T"),
      c("refresh-tree", "Refresh project panel", () => e().refreshTree()),
      c("theme", "Theme: select theme", () => setTimeout(() => s().setOverlay("theme")), "Ctrl+K Ctrl+T"),
      c("break", "Take a break", () => setDialog("break")),
      c("end", "End session", () => setDialog("exit"), "Ctrl+Shift+Q"),
    ];
  }, [openFolder]);

  useShortcuts(openFolder, () => setDialog("exit"));

  if (!sessionId) return null;

  return (
    <div className="workspace">
      <TitleBar
        onOpenFolder={openFolder}
        onPause={() => setDialog("break")}
        onResume={resume}
        onEnd={() => setDialog("exit")}
      />
      <div className="ws-body">
        {ui.sidebarOpen && (
          <>
            <aside className="dock dock-left" ref={leftDock} style={{ width: ui.sidebarWidth }}>
              {ui.sidebarView === "files" && <FileTree onOpenFolder={openFolder} />}
              {ui.sidebarView === "search" && <SearchPanel />}
              {ui.sidebarView === "session" && <CheckpointsPanel />}
            </aside>
            <Splitter
              axis="x"
              target={leftDock}
              sign={1}
              min={180}
              max={() => window.innerWidth * 0.4}
              onResize={(px) => ui.setSize("sidebarWidth", px)}
            />
          </>
        )}
        <div className="center-column">
          <EditorArea onOpenFolder={openFolder} />
          {ui.terminalOpen && (
            <Splitter
              axis="y"
              target={bottomDock}
              sign={-1}
              min={100}
              max={() => window.innerHeight * 0.75}
              onResize={(px) => ui.setSize("terminalHeight", px)}
            />
          )}
          <div className="dock dock-bottom" ref={bottomDock} style={{ height: ui.terminalHeight, display: ui.terminalOpen ? "flex" : "none" }}>
            <TerminalPanel />
          </div>
        </div>
        {ui.browserOpen && (
          <Splitter
            axis="x"
            target={rightDock}
            sign={-1}
            min={360}
            max={() => window.innerWidth * 0.7}
            onResize={(px) => ui.setSize("browserWidth", px)}
          />
        )}
        <div className="dock dock-right" ref={rightDock} style={{ width: ui.browserWidth, display: ui.browserOpen ? "flex" : "none" }}>
          <BrowserPanel />
        </div>
      </div>
      <StatusBar />

      {ui.overlay === "quickOpen" && <QuickOpen />}
      {ui.overlay === "palette" && <CommandPalette commands={commands} />}
      {ui.overlay === "theme" && <ThemePicker />}
      {phase === "paused" && dialog !== "exit" && <PausedOverlay onResume={resume} onEnd={() => setDialog("exit")} />}
      {(dialog === "break" || dialog === "halfway") && phase === "active" && (
        <BreakDialog halfway={dialog === "halfway"} onCancel={() => setDialog(null)} onPause={pause} />
      )}
      {dialog === "exit" && <ExitDialog onCancel={() => setDialog(null)} onExit={endNow} />}
    </div>
  );
}

function newBrowserTab() {
  const ui = useUi.getState();
  if (!ui.browserOpen) ui.toggleBrowser();
  void useBrowser.getState().newTab();
}

function openCheckpoints() {
  const ui = useUi.getState();
  if (!ui.sidebarOpen || ui.sidebarView !== "session") ui.showSidebar("session");
  setTimeout(focusCheckpointInput, 0);
}

/** Global shortcuts. Inside the terminal, plain Ctrl+<key> goes to the shell. */
function useShortcuts(openFolder: () => void, endSession: () => void) {
  useEffect(() => {
    let chordUntil = 0;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (!e.shiftKey && k === "k" && !(e.target as HTMLElement | null)?.closest?.(".xterm-host")) {
        chordUntil = Date.now() + 1500;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (chordUntil > Date.now()) {
        chordUntil = 0;
        if (k === "t") {
          e.preventDefault();
          e.stopPropagation();
          useUi.getState().setOverlay("theme");
          return;
        }
      }
      const inTerminal = (e.target as HTMLElement | null)?.closest?.(".xterm-host");
      const key = e.key.toLowerCase();
      const ui = useUi.getState();
      const ed = useEditor.getState();
      let handled = true;

      if (e.code === "Backquote") ui.toggleTerminal();
      else if (e.shiftKey && key === "p") ui.setOverlay(ui.overlay === "palette" ? null : "palette");
      else if (e.shiftKey && key === "f") ui.showSidebar("search");
      else if (e.shiftKey && key === "e") ui.showSidebar("files");
      else if (e.shiftKey && key === "k") openCheckpoints();
      else if (e.shiftKey && key === "b") ui.toggleBrowser();
      else if (e.shiftKey && key === "q") endSession();
      else if (inTerminal) handled = false;
      else if (key === "p") ui.setOverlay(ui.overlay === "quickOpen" ? null : "quickOpen");
      else if (key === "b") ui.toggleSidebar();
      else if (e.altKey && key === "s") void ed.saveAll();
      else if (key === "s") void ed.save();
      else if (key === "w") ed.active && void ed.closeFile(ed.active);
      else if (key === "o") openFolder();
      else if (key === "t") newBrowserTab();
      else if (key === "l") {
        if (!ui.browserOpen) ui.toggleBrowser();
        focusBrowserAddress();
      } else handled = false;

      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [openFolder, endSession]);
}

/** Reopen project, files and browser tabs after a restart; tear down when the session ends. */
function useRestoreAndPersist(sessionId: string | null, projectPath: string | null) {
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    const saved = loadSaved(sessionId);

    (async () => {
      if (projectPath) {
        try {
          const root = await api.projectOpen(projectPath);
          if (cancelled) return;
          useEditor.getState().setRoot(root);
          for (const f of saved?.files ?? []) {
            if (cancelled) return;
            await useEditor.getState().openFile(f);
          }
          if (saved?.active && !cancelled) useEditor.getState().setActive(saved.active);
        } catch {
          // Folder moved or deleted; start without it.
        }
      }
      if (cancelled) return;
      const browser = useBrowser.getState();
      const urls = saved?.tabs.filter(Boolean) ?? [];
      if (urls.length === 0) await browser.newTab();
      for (const url of urls) {
        if (cancelled) return;
        await browser.newTab(url);
      }
      const tabs = useBrowser.getState().tabs;
      if (saved && tabs[saved.activeTab]) browser.setActive(tabs[saved.activeTab].id);
    })();

    let timer: number | undefined;
    const persist = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (cancelled) return;
        const ed = useEditor.getState();
        const br = useBrowser.getState();
        const withUrl = br.tabs.filter((t) => t.url);
        const data: SavedWorkspace = {
          files: ed.files.map((f) => f.path),
          active: ed.active,
          tabs: withUrl.map((t) => t.url),
          activeTab: Math.max(0, withUrl.findIndex((t) => t.id === br.active)),
        };
        localStorage.setItem(wsKey(sessionId), JSON.stringify(data));
      }, 500);
    };
    const unsubs = [useEditor.subscribe(persist), useBrowser.subscribe(persist)];

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsubs.forEach((u) => u());
      useBrowser.getState().reset();
      useEditor.getState().closeAll();
      useEditor.getState().setRoot(null);
      useUi.getState().setOverlay(null);
      void api.projectClose();
    };
    // Only re-run for a different session; projectPath changes come from openFolder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
}

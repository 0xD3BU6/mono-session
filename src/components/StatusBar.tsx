import { Flag, FolderTree, Globe, Search, ShieldCheck, SquareTerminal } from "lucide-react";
import { languageLabel } from "../lib/languages";
import { useEditor } from "../state/editor";
import { useShallow } from "zustand/react/shallow";
import { Palette } from "lucide-react";
import { useUi, type SidebarView } from "../state/ui";
import { IconButton } from "./FileTree";

/** Zed-style status bar: dock toggles on the edges, editor info on the right. */
export function StatusBar() {
  const status = useEditor((s) => s.status);
  const cursor = useEditor((s) => s.cursor);
  const files = useEditor((s) => s.files);
  const active = useEditor((s) => s.active);
  const ui = useUi(
    useShallow((s) => ({
      sidebarOpen: s.sidebarOpen,
      sidebarView: s.sidebarView,
      terminalOpen: s.terminalOpen,
      browserOpen: s.browserOpen,
      showSidebar: s.showSidebar,
      toggleTerminal: s.toggleTerminal,
      toggleBrowser: s.toggleBrowser,
      setOverlay: s.setOverlay,
    })),
  );
  const file = files.find((f) => f.path === active);
  const dirty = files.filter((f) => f.dirty).length;

  const dock = (view: SidebarView, title: string, icon: React.ReactNode) => (
    <IconButton title={title} active={ui.sidebarOpen && ui.sidebarView === view} onClick={() => ui.showSidebar(view)}>
      {icon}
    </IconButton>
  );

  return (
    <div className="statusbar">
      <div className="status-group">
        {dock("files", "Project panel (Ctrl+Shift+E)", <FolderTree size={14} />)}
        {dock("search", "Search (Ctrl+Shift+F)", <Search size={14} />)}
        {dock("session", "Checkpoints & notes (Ctrl+Shift+K)", <Flag size={14} />)}
        {dirty > 0 && <span className="status-text">{dirty} unsaved</span>}
        {status && <span className="status-text flash">{status}</span>}
      </div>
      <div className="status-group">
        {cursor && (
          <span className="status-text">
            {cursor.line}:{cursor.column}
          </span>
        )}
        {file && <span className="status-text">{languageLabel(file.language)}</span>}
        <span className="status-text ok" title="AI destinations are blocked in the built-in browser">
          <ShieldCheck size={13} /> AI-free
        </span>
        <IconButton title="Theme (Ctrl+K Ctrl+T)" onClick={() => ui.setOverlay("theme")}>
          <Palette size={14} />
        </IconButton>
        <IconButton title="Terminal (Ctrl+`)" active={ui.terminalOpen} onClick={ui.toggleTerminal}>
          <SquareTerminal size={14} />
        </IconButton>
        <IconButton title="Browser (Ctrl+Shift+B)" active={ui.browserOpen} onClick={ui.toggleBrowser}>
          <Globe size={14} />
        </IconButton>
      </div>
    </div>
  );
}

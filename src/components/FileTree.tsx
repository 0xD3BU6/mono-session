import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { FilePlus, FolderPlus, ListCollapse, RefreshCw } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { basename, dirname, joinPath } from "../lib/format";
import type { Entry } from "../lib/types";
import { useEditor } from "../state/editor";
import { Chevron, FileIcon, FolderIcon } from "./FileIcon";

type Pending = { kind: "newFile" | "newFolder"; dir: string } | { kind: "rename"; entry: Entry };

interface Menu {
  x: number;
  y: number;
  entry: Entry | null;
}

const INDENT = 14;

export function FileTree({ onOpenFolder }: { onOpenFolder: () => void }) {
  const root = useEditor((s) => s.root);
  const active = useEditor((s) => s.active);
  const treeVersion = useEditor((s) => s.treeVersion);
  const openFile = useEditor((s) => s.openFile);
  const flash = useEditor((s) => s.flash);

  const [children, setChildren] = useState<Map<string, Entry[]>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);

  const load = useCallback(
    async (dir: string) => {
      try {
        const entries = await api.readDir(dir);
        setChildren((m) => new Map(m).set(dir, entries));
      } catch (e) {
        flash(errorMessage(e));
      }
    },
    [flash],
  );

  useEffect(() => {
    setExpanded(new Set());
    setChildren(new Map());
  }, [root]);

  useEffect(() => {
    if (!root) return;
    void load(root);
    expanded.forEach((d) => void load(d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, treeVersion]);

  // Reveal the active file: expand its ancestors.
  useEffect(() => {
    if (!root || !active || !active.startsWith(root)) return;
    const dirs: string[] = [];
    let d = dirname(active);
    while (d.length > root.length && d.startsWith(root)) {
      dirs.push(d);
      d = dirname(d);
    }
    if (dirs.every((x) => expanded.has(x))) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      dirs.forEach((x) => next.add(x));
      return next;
    });
    dirs.forEach((x) => void load(x));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, root]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  if (!root) {
    return (
      <div className="panel">
        <div className="panel-empty">
          <p>No folder open</p>
          <button className="button primary" onClick={onOpenFolder}>
            Open folder
          </button>
        </div>
      </div>
    );
  }

  function toggle(dir: string) {
    const next = new Set(expanded);
    if (next.has(dir)) next.delete(dir);
    else {
      next.add(dir);
      void load(dir);
    }
    setExpanded(next);
  }

  function startCreate(kind: "newFile" | "newFolder", dir: string) {
    if (dir !== root && !expanded.has(dir)) toggle(dir);
    setPending({ kind, dir });
  }

  async function commit(name: string) {
    const p = pending;
    setPending(null);
    name = name.trim();
    if (!p || !name) return;
    try {
      if (p.kind === "rename") {
        if (name === p.entry.name) return;
        if (/[\\/]/.test(name)) {
          flash("Names can't contain slashes");
          return;
        }
        const result = await api.rename(p.entry.path, joinPath(dirname(p.entry.path), name));
        await useEditor.getState().onRenamed(p.entry.path, result);
        await load(dirname(p.entry.path));
      } else if (p.kind === "newFile") {
        const path = await api.createFile(joinPath(p.dir, name));
        await load(p.dir);
        await openFile(path);
      } else {
        await api.createDir(joinPath(p.dir, name));
        await load(p.dir);
      }
    } catch (e) {
      flash(errorMessage(e));
    }
  }

  async function remove(entry: Entry) {
    const ok = await ask(
      `Delete ${entry.isDir ? "folder" : "file"} "${entry.name}"${entry.isDir ? " and everything in it" : ""}? This can't be undone.`,
      { title: "Delete", kind: "warning", okLabel: "Delete", cancelLabel: "Cancel" },
    );
    if (!ok) return;
    try {
      await api.remove(entry.path);
      useEditor.getState().onDeleted(entry.path);
      await load(dirname(entry.path));
    } catch (e) {
      flash(errorMessage(e));
    }
  }

  const guides = (depth: number) =>
    Array.from({ length: depth }, (_, i) => <span key={i} className="indent-guide" style={{ left: 12 + i * INDENT }} />);

  function renderDir(dir: string, depth: number): React.ReactNode {
    const entries = children.get(dir);
    const creating = pending && pending.kind !== "rename" && pending.dir === dir ? pending : null;
    return (
      <>
        {creating && (
          <InlineInput
            depth={depth}
            guides={guides(depth)}
            icon={creating.kind === "newFolder" ? <FolderIcon open={false} /> : <FileIcon name="" />}
            initial=""
            onCommit={commit}
            onCancel={() => setPending(null)}
          />
        )}
        {entries?.map((entry) => {
          if (pending?.kind === "rename" && pending.entry.path === entry.path) {
            return (
              <InlineInput
                key={entry.path}
                depth={depth}
                guides={guides(depth)}
                icon={entry.isDir ? <FolderIcon open={false} /> : <FileIcon name={entry.name} />}
                initial={entry.name}
                onCommit={commit}
                onCancel={() => setPending(null)}
              />
            );
          }
          const isOpen = expanded.has(entry.path);
          return (
            <div key={entry.path}>
              <div
                className={`tree-row ${active === entry.path ? "active" : ""} ${selected === entry.path ? "selected" : ""}`}
                style={{ paddingLeft: 6 + depth * INDENT }}
                onClick={() => {
                  setSelected(entry.path);
                  if (entry.isDir) toggle(entry.path);
                  else void openFile(entry.path);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelected(entry.path);
                  setMenu({ x: e.clientX, y: e.clientY, entry });
                }}
                title={entry.path}
              >
                {guides(depth)}
                <span className="tree-chevron">{entry.isDir && <Chevron open={isOpen} size={12} />}</span>
                {entry.isDir ? <FolderIcon open={isOpen} /> : <FileIcon name={entry.name} />}
                <span className="tree-name">{entry.name}</span>
              </div>
              {entry.isDir && isOpen && renderDir(entry.path, depth + 1)}
            </div>
          );
        })}
      </>
    );
  }

  const targetDir = (entry: Entry | null) => (entry ? (entry.isDir ? entry.path : dirname(entry.path)) : root);

  return (
    <div className="panel">
      <div className="panel-header">
        <span className="panel-title" title={root}>
          {basename(root)}
        </span>
        <div className="panel-actions">
          <IconButton title="New file" onClick={() => startCreate("newFile", targetDir(selectedEntry()))}>
            <FilePlus size={14} />
          </IconButton>
          <IconButton title="New folder" onClick={() => startCreate("newFolder", targetDir(selectedEntry()))}>
            <FolderPlus size={14} />
          </IconButton>
          <IconButton title="Refresh" onClick={() => useEditor.getState().refreshTree()}>
            <RefreshCw size={13} />
          </IconButton>
          <IconButton title="Collapse all" onClick={() => setExpanded(new Set())}>
            <ListCollapse size={14} />
          </IconButton>
        </div>
      </div>
      <div
        className="tree-body"
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY, entry: null });
        }}
      >
        {renderDir(root, 0)}
      </div>
      {menu && (
        <div className="context-menu" style={{ left: menu.x, top: menu.y }}>
          <button onClick={() => startCreate("newFile", targetDir(menu.entry))}>New file</button>
          <button onClick={() => startCreate("newFolder", targetDir(menu.entry))}>New folder</button>
          {menu.entry && (
            <>
              <div className="menu-sep" />
              <button onClick={() => setPending({ kind: "rename", entry: menu.entry! })}>Rename</button>
              <button onClick={() => void navigator.clipboard.writeText(menu.entry!.path)}>Copy path</button>
              <div className="menu-sep" />
              <button className="danger" onClick={() => void remove(menu.entry!)}>
                Delete
              </button>
            </>
          )}
          {!menu.entry && (
            <>
              <div className="menu-sep" />
              <button onClick={onOpenFolder}>Open another folder…</button>
            </>
          )}
        </div>
      )}
    </div>
  );

  function selectedEntry(): Entry | null {
    if (!selected) return null;
    for (const list of children.values()) {
      const hit = list.find((e) => e.path === selected);
      if (hit) return hit;
    }
    return null;
  }
}

export function IconButton({
  title,
  onClick,
  children,
  active,
  disabled,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      className={`icon-button ${active ? "active" : ""}`}
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

function InlineInput({
  depth,
  guides,
  icon,
  initial,
  onCommit,
  onCancel,
}: {
  depth: number;
  guides: React.ReactNode;
  icon: React.ReactNode;
  initial: string;
  onCommit: (v: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const dot = initial.lastIndexOf(".");
    el.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [initial]);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (commit) onCommit(ref.current?.value ?? "");
    else onCancel();
  };
  return (
    <div className="tree-row editing" style={{ paddingLeft: 6 + depth * INDENT }}>
      {guides}
      <span className="tree-chevron" />
      {icon}
      <input
        ref={ref}
        defaultValue={initial}
        className="tree-input"
        spellCheck={false}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(true);
          if (e.key === "Escape") finish(false);
        }}
        onBlur={() => finish(true)}
      />
    </div>
  );
}

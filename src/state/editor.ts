import { create } from "zustand";
import { ask } from "@tauri-apps/plugin-dialog";
import { api, errorMessage } from "../lib/api";
import { basename } from "../lib/format";
import { monaco } from "../lib/monaco";
import { languageForPath } from "../lib/languages";

export interface OpenFile {
  path: string;
  name: string;
  language: string;
  dirty: boolean;
}

interface Buffer {
  model: monaco.editor.ITextModel;
  savedVersion: number;
  viewState: monaco.editor.ICodeEditorViewState | null;
  listener: monaco.IDisposable;
}

/** Monaco models live outside React state; the store only holds metadata. */
const buffers = new Map<string, Buffer>();

export function getBuffer(path: string): Buffer | undefined {
  return buffers.get(path);
}

interface Reveal {
  path: string;
  line: number;
  column: number;
  tick: number;
}

interface EditorState {
  root: string | null;
  files: OpenFile[];
  active: string | null;
  reveal: Reveal | null;
  cursor: { line: number; column: number } | null;
  treeVersion: number;
  status: string | null;

  setRoot: (root: string | null) => void;
  openFile: (path: string, at?: { line: number; column: number }) => Promise<void>;
  setActive: (path: string) => void;
  closeFile: (path: string, force?: boolean) => Promise<boolean>;
  closeAll: () => void;
  save: (path?: string) => Promise<void>;
  saveAll: () => Promise<string[]>;
  dirtyFiles: () => OpenFile[];
  onRenamed: (from: string, to: string) => Promise<void>;
  onDeleted: (path: string) => void;
  refreshTree: () => void;
  setCursor: (c: { line: number; column: number } | null) => void;
  flash: (msg: string) => void;
}

let flashTimer: number | undefined;

export const useEditor = create<EditorState>((set, get) => {
  const markDirty = (path: string) => {
    const b = buffers.get(path);
    if (!b) return;
    const dirty = b.model.getAlternativeVersionId() !== b.savedVersion;
    const f = get().files.find((x) => x.path === path);
    if (f && f.dirty !== dirty) {
      set({ files: get().files.map((x) => (x.path === path ? { ...x, dirty } : x)) });
    }
  };

  const disposeBuffer = (path: string) => {
    const b = buffers.get(path);
    if (b) {
      b.listener.dispose();
      b.model.dispose();
      buffers.delete(path);
    }
  };

  return {
    root: null,
    files: [],
    active: null,
    reveal: null,
    cursor: null,
    treeVersion: 0,
    status: null,

    setRoot: (root) => set({ root }),

    openFile: async (path, at) => {
      if (!buffers.has(path)) {
        let content: string;
        try {
          content = await api.readFile(path);
        } catch (e) {
          get().flash(errorMessage(e));
          return;
        }
        if (buffers.has(path)) return get().openFile(path, at); // opened concurrently
        const language = languageForPath(path);
        const model = monaco.editor.createModel(content, language, monaco.Uri.file(path));
        const listener = model.onDidChangeContent(() => markDirty(path));
        buffers.set(path, { model, savedVersion: model.getAlternativeVersionId(), viewState: null, listener });
        set({ files: [...get().files, { path, name: basename(path), language, dirty: false }] });
      }
      const prev = get().reveal;
      set({
        active: path,
        reveal: at ? { path, line: at.line, column: at.column, tick: (prev?.tick ?? 0) + 1 } : prev,
      });
    },

    setActive: (path) => set({ active: path }),

    closeFile: async (path, force = false) => {
      const f = get().files.find((x) => x.path === path);
      if (!f) return true;
      if (f.dirty && !force) {
        const discard = await ask(`${f.name} has unsaved changes. Close it and discard them?`, {
          title: "Unsaved changes",
          kind: "warning",
          okLabel: "Discard",
          cancelLabel: "Cancel",
        });
        if (!discard) return false;
      }
      const files = get().files;
      const idx = files.findIndex((x) => x.path === path);
      const next = files.filter((x) => x.path !== path);
      let active = get().active;
      if (active === path) active = next[Math.min(idx, next.length - 1)]?.path ?? null;
      set({ files: next, active });
      disposeBuffer(path);
      return true;
    },

    closeAll: () => {
      for (const p of [...buffers.keys()]) disposeBuffer(p);
      set({ files: [], active: null, cursor: null });
    },

    save: async (path) => {
      const p = path ?? get().active;
      if (!p) return;
      const b = buffers.get(p);
      if (!b) return;
      try {
        const version = b.model.getAlternativeVersionId();
        await api.writeFile(p, b.model.getValue());
        b.savedVersion = version;
        markDirty(p);
        get().flash(`Saved ${basename(p)}`);
      } catch (e) {
        get().flash(`Save failed: ${errorMessage(e)}`);
      }
    },

    saveAll: async () => {
      const dirty = get().files.filter((f) => f.dirty);
      for (const f of dirty) await get().save(f.path);
      return dirty.map((f) => f.name);
    },

    dirtyFiles: () => get().files.filter((f) => f.dirty),

    onRenamed: async (from, to) => {
      const affected = get().files.filter((f) => f.path === from || f.path.startsWith(from + "/"));
      for (const f of affected) {
        const newPath = to + f.path.slice(from.length);
        const b = buffers.get(f.path);
        if (!b) continue;
        const language = languageForPath(newPath);
        const model = monaco.editor.createModel(b.model.getValue(), language, monaco.Uri.file(newPath));
        const listener = model.onDidChangeContent(() => markDirty(newPath));
        const wasDirty = f.dirty;
        disposeBuffer(f.path);
        buffers.set(newPath, {
          model,
          savedVersion: wasDirty ? -1 : model.getAlternativeVersionId(),
          viewState: null,
          listener,
        });
        set({
          files: get().files.map((x) =>
            x.path === f.path ? { path: newPath, name: basename(newPath), language, dirty: wasDirty } : x,
          ),
          active: get().active === f.path ? newPath : get().active,
        });
      }
    },

    onDeleted: (path) => {
      const affected = get().files.filter((f) => f.path === path || f.path.startsWith(path + "/"));
      for (const f of affected) void get().closeFile(f.path, true);
    },

    refreshTree: () => set({ treeVersion: get().treeVersion + 1 }),
    setCursor: (cursor) => set({ cursor }),
    flash: (msg) => {
      set({ status: msg });
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => set({ status: null }), 4000);
    },
  };
});

import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { fuzzyMatch } from "../lib/fuzzy";
import { joinPath } from "../lib/format";
import { useEditor } from "../state/editor";
import { useUi } from "../state/ui";
import { useTheme } from "../state/theme";
import { THEMES } from "../lib/themes";

export interface PickerItem {
  id: string;
  label: string;
  detail?: string;
  run: () => void;
}

/** Shared list UI for quick-open and the command palette. */
function Picker({
  placeholder,
  items,
  loading,
  emptyText,
  initialId,
  onHighlight,
  onDismiss,
}: {
  placeholder: string;
  items: PickerItem[];
  loading?: boolean;
  emptyText: string;
  initialId?: string;
  onHighlight?: (item: PickerItem) => void;
  onDismiss?: () => void;
}) {
  const close = () => {
    onDismiss?.();
    useUi.getState().setOverlay(null);
  };
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex((i) => i.id === initialId)));
  const list = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const scored = items
      .map((item) => ({ item, m: fuzzyMatch(query, item.label) }))
      .filter((x) => x.m !== null) as { item: PickerItem; m: { score: number; indices: number[] } }[];
    if (query) scored.sort((a, b) => b.m.score - a.m.score);
    return scored.slice(0, 100);
  }, [items, query]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setIndex(0);
  }, [query]);
  useEffect(() => {
    const r = results[index];
    if (r) onHighlight?.(r.item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, results]);
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [index]);

  function choose(i: number) {
    const r = results[i];
    if (!r) return;
    useUi.getState().setOverlay(null);
    r.item.run();
  }

  return (
    <div className="picker-backdrop" onMouseDown={close}>
      <div className="picker" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="picker-input"
          placeholder={placeholder}
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(results.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(index);
            } else if (e.key === "Escape") {
              e.preventDefault();
              close();
            }
          }}
        />
        <div className="picker-list" ref={list}>
          {loading && <div className="picker-empty">Loading…</div>}
          {!loading && results.length === 0 && <div className="picker-empty">{emptyText}</div>}
          {results.map(({ item, m }, i) => (
            <div
              key={item.id}
              className={`picker-item ${i === index ? "selected" : ""}`}
              onMouseMove={() => setIndex(i)}
              onClick={() => choose(i)}
            >
              <span className="picker-label">
                <Marked text={item.label} indices={m.indices} />
              </span>
              {item.detail && <span className="picker-detail">{item.detail}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Marked({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) return <>{text}</>;
  const set = new Set(indices);
  return (
    <>
      {[...text].map((ch, i) => (set.has(i) ? <b key={i}>{ch}</b> : <span key={i}>{ch}</span>))}
    </>
  );
}

export function QuickOpen() {
  const root = useEditor((s) => s.root);
  const [files, setFiles] = useState<string[] | null>(null);

  useEffect(() => {
    if (!root) {
      setFiles([]);
      return;
    }
    api.listFiles().then(setFiles, () => setFiles([]));
  }, [root]);

  const items = useMemo<PickerItem[]>(
    () =>
      (files ?? []).map((rel) => ({
        id: rel,
        label: rel,
        run: () => root && void useEditor.getState().openFile(joinPath(root, rel)),
      })),
    [files, root],
  );

  return (
    <Picker
      placeholder={root ? "Go to file…" : "Open a folder first"}
      items={items}
      loading={files === null}
      emptyText={root ? "No matching files" : "No folder open"}
    />
  );
}

export function CommandPalette({ commands }: { commands: PickerItem[] }) {
  return <Picker placeholder="Run a command…" items={commands} emptyText="No matching commands" />;
}

/** Zed-style theme selector: moving through the list previews each theme. */
export function ThemePicker() {
  const saved = useTheme((s) => s.id);
  const items = useMemo<PickerItem[]>(
    () =>
      THEMES.map((t) => ({
        id: t.id,
        label: t.name,
        detail: t.appearance === "light" ? "Light" : "Dark",
        run: () => useTheme.getState().select(t.id),
      })),
    [],
  );
  return (
    <Picker
      placeholder="Select theme…"
      items={items}
      emptyText="No matching themes"
      initialId={saved}
      onHighlight={(item) => useTheme.getState().preview(item.id)}
      onDismiss={() => useTheme.getState().preview(null)}
    />
  );
}

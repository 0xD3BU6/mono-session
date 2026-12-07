import { useEffect, useMemo, useRef, useState } from "react";
import { CaseSensitive } from "lucide-react";
import { FileIcon } from "./FileIcon";
import { IconButton } from "./FileTree";
import { api, errorMessage } from "../lib/api";
import type { SearchMatch } from "../lib/types";
import { useEditor } from "../state/editor";
import { useUi } from "../state/ui";

export function SearchPanel() {
  const root = useEditor((s) => s.root);
  const openFile = useEditor((s) => s.openFile);
  const focusTick = useUi((s) => s.searchFocusTick);
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [results, setResults] = useState<SearchMatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [focusTick]);

  useEffect(() => {
    if (!root || query.length < 2) {
      setResults(null);
      return;
    }
    const id = ++seq.current;
    const t = window.setTimeout(async () => {
      setBusy(true);
      try {
        const r = await api.search(query, caseSensitive);
        if (id === seq.current) {
          setResults(r);
          setError(null);
        }
      } catch (e) {
        if (id === seq.current) setError(errorMessage(e));
      } finally {
        if (id === seq.current) setBusy(false);
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [query, caseSensitive, root]);

  const grouped = useMemo(() => {
    const m = new Map<string, SearchMatch[]>();
    for (const r of results ?? []) {
      const list = m.get(r.rel) ?? [];
      list.push(r);
      m.set(r.rel, list);
    }
    return [...m.entries()];
  }, [results]);

  return (
    <div className="panel">
      <div className="panel-header">
        <span className="panel-title">Search</span>
      </div>
      <div className="search-input-row">
        <input
          ref={input}
          className="input"
          placeholder={root ? "Search in project" : "Open a folder to search"}
          disabled={!root}
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
        />
        <IconButton title="Match case" active={caseSensitive} onClick={() => setCaseSensitive(!caseSensitive)}>
          <CaseSensitive size={15} />
        </IconButton>
      </div>
      {error && <p className="error-text small panel-pad">{error}</p>}
      {results && (
        <p className="muted small panel-pad">
          {busy ? "Searching…" : `${results.length}${results.length >= 2000 ? "+" : ""} results in ${grouped.length} files`}
        </p>
      )}
      <div className="search-results">
        {grouped.map(([rel, matches]) => (
          <div key={rel} className="search-file">
            <div className="search-file-name" title={rel}>
              <FileIcon name={rel.split(/[\\/]/).pop() ?? rel} size={13} />
              <span className="search-file-path">{rel}</span>
              <span className="count">{matches.length}</span>
            </div>
            {matches.map((m) => (
              <div
                key={`${m.line}:${m.column}`}
                className="search-match"
                onClick={() => openFile(m.path, { line: m.line, column: m.column })}
              >
                <span className="line-no">{m.line}</span>
                <Highlight text={m.text} query={query} caseSensitive={caseSensitive} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Highlight({ text, query, caseSensitive }: { text: string; query: string; caseSensitive: boolean }) {
  const trimmed = text.trimStart();
  const hay = caseSensitive ? trimmed : trimmed.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const i = hay.indexOf(needle);
  if (i < 0) return <span className="match-text">{trimmed}</span>;
  const start = Math.max(0, i - 30);
  return (
    <span className="match-text">
      {start > 0 && "…"}
      {trimmed.slice(start, i)}
      <mark>{trimmed.slice(i, i + query.length)}</mark>
      {trimmed.slice(i + query.length)}
    </span>
  );
}

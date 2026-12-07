/**
 * Small subsequence fuzzy matcher for quick-open and the command palette.
 * Returns null when `query` is not a subsequence of `text`, otherwise a score
 * (higher is better) and the matched character indices.
 */
export function fuzzyMatch(query: string, text: string): { score: number; indices: number[] } | null {
  if (!query) return { score: 0, indices: [] };
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const indices: number[] = [];
  let score = 0;
  let ti = 0;
  let prev = -2;
  const lastSep = Math.max(t.lastIndexOf("/"), t.lastIndexOf("\\"));
  for (let qi = 0; qi < q.length; qi++) {
    const ch = q[qi];
    if (ch === " ") continue;
    const found = t.indexOf(ch, ti);
    if (found === -1) return null;
    indices.push(found);
    score += 1;
    if (found === prev + 1) score += 5; // consecutive run
    const before = t[found - 1];
    if (found === 0 || before === "/" || before === "\\" || before === "_" || before === "-" || before === ".")
      score += 4; // word start
    if (found > lastSep) score += 2; // inside file name
    prev = found;
    ti = found + 1;
  }
  score -= t.length * 0.02;
  return { score, indices };
}

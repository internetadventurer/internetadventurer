/**
 * A line diff for Admin › Content's version history: what changed between two versions, as hunks with a few lines of
 * context, like `git diff`. The common start and end are set aside first, so a typical edit to a long file only compares
 * the lines around it; a very large change in the middle is shown as removed then added rather than aligned.
 */
type DiffLine = { op: " " | "-" | "+"; text: string; a: number | null; b: number | null };
export type Hunk = { a_start: number; b_start: number; lines: DiffLine[] };

const ALIGN_LIMIT = 4_000_000;   // cells in the alignment table (a few MB); past this, the middle is replaced whole

/** The edit script between two lists of lines (every line kept, removed or added, in order). */
function script(a: string[], b: string[]): DiffLine[] {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const out: DiffLine[] = [];
  for (let i = 0; i < s; i++) out.push({ op: " ", text: a[i], a: i + 1, b: i + 1 });
  const n = ea - s, m = eb - s;
  if (n * m > ALIGN_LIMIT) {
    for (let i = s; i < ea; i++) out.push({ op: "-", text: a[i], a: i + 1, b: null });
    for (let j = s; j < eb; j++) out.push({ op: "+", text: b[j], a: null, b: j + 1 });
  } else if (n || m) {
    // longest common subsequence, filled from the end so the walk forward is greedy
    const w = m + 1, L = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        L[i * w + j] = a[s + i] === b[s + j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[s + i] === b[s + j]) { out.push({ op: " ", text: a[s + i], a: s + i + 1, b: s + j + 1 }); i++; j++; }
      else if (i < n && (j >= m || L[(i + 1) * w + j] >= L[i * w + j + 1])) { out.push({ op: "-", text: a[s + i], a: s + i + 1, b: null }); i++; }   // removals first
      else { out.push({ op: "+", text: b[s + j], a: null, b: s + j + 1 }); j++; }
    }
  }
  for (let i = ea, j = eb; i < a.length; i++, j++) out.push({ op: " ", text: a[i], a: i + 1, b: j + 1 });
  return out;
}

const lines = (t: string) => (t === "" ? [] : t.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n"));

/** The changes from `before` to `after`, grouped into hunks with `context` unchanged lines around each. */
export function diff(before: string, after: string, context = 3): { added: number; removed: number; hunks: Hunk[] } {
  const all = script(lines(before), lines(after));
  const added = all.filter((l) => l.op === "+").length, removed = all.filter((l) => l.op === "-").length;
  // each change with `context` lines either side; ranges that touch merge into one hunk
  const ranges: [number, number][] = [];
  all.forEach((l, i) => {
    if (l.op === " ") return;
    const lo = Math.max(0, i - context), hi = Math.min(all.length - 1, i + context), last = ranges.at(-1);
    if (last && lo <= last[1] + 1) last[1] = hi; else ranges.push([lo, hi]);
  });
  const hunks: Hunk[] = ranges.map(([lo, hi]) => {
    const ls = all.slice(lo, hi + 1);
    return { a_start: ls.find((l) => l.a)?.a ?? 0, b_start: ls.find((l) => l.b)?.b ?? 0, lines: ls };
  });
  return { added, removed, hunks };
}

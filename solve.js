// solve.js — a faster drop-in for makefun-diff 1.0.0.
//
// The answer is makefun-diff's patch, byte for byte. The search is Myers's
// greedy forward search, exactly the vendor's (same diagonals, same
// deletion-wins tie-break, no edge pruning, the snake running as far as it
// goes), but the lines are interned to 32-bit ids, the V table is kept as
// one Int32Array per depth, and the script is rebuilt by backtracking
// through the stored V rows instead of through linked path objects. The
// patch is rendered by the vendor's own rules (change runs, hunks, the "%"
// marker for a line without a trailing newline).
//
// Determinism: no Date, no randomness, no I/O, no network, no state kept
// between calls. Every call allocates its own working data; nothing is
// cached from one case to the next.

const KEEP = '=';
const DELETE = '-';
const INSERT = '+';
const CONTEXT = 3;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(parts[i] + '\n');
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/** The runs of the edit script of the interned middle lines A into B: [{ kind, count }], in order. */
function editRuns(A, B) {
  const N = A.length;
  const M = B.length;
  const kEnd = N - M;
  // rows[d] is the V row of depth d: an Int32Array of length 2d+1, index
  // j = k + d, holding x (old lines consumed) on diagonal k, or -1 when
  // that diagonal is unreachable at that depth. Only even j are used
  // (k and d share parity); odd slots are never read.
  const rows = [];
  // Depth 0: the snake from (0, 0).
  let row = new Int32Array(1);
  let x = 0;
  while (x < N && x < M && A[x] === B[x]) x++;
  row[0] = x;
  rows.push(row);
  let D = -1;
  if (kEnd === 0 && x === N) {
    D = 0;
  } else {
    for (let d = 1; d <= N + M; d++) {
      const prev = rows[d - 1];
      row = new Int32Array(2 * d + 1);
      // j steps by 2 (k steps by 2); k = j - d. prev[j - 2] is the
      // (d-1) point on diagonal k - 1, prev[j] the one on k + 1. Either
      // read is undefined outside the previous row, which the comparisons
      // below treat exactly like an unreachable diagonal (-1).
      for (let j = 0; j <= 2 * d; j += 2) {
        const k = j - d;
        const px1 = prev[j - 2];
        const px2 = prev[j];
        // A deletion from k - 1 needs an old line left to delete; an
        // insertion from k + 1 needs a new line left to insert. The
        // resulting x of each candidate, or -1 when it is no candidate.
        const delX = px1 >= 0 && px1 < N ? px1 + 1 : -1;
        const insX = px2 >= 0 && px2 - (k + 1) < M ? px2 : -1;
        // The deletion wins a tie, exactly the vendor's rule.
        let xx = delX >= insX ? delX : insX;
        // Guard: when both candidates are invalid xx is -1, and the
        // snake must be skipped. Without it, A[-1] === B[-1] reads as
        // undefined === undefined (true) whenever yy is also below 0
        // (diagonal k >= 0), and the snake would walk off a phantom
        // path that never existed. With the guard the diagonal is
        // stored unreachable, as the vendor stores it.
        if (xx >= 0) {
          let yy = xx - k;
          while (xx < N && yy < M && A[xx] === B[yy]) { xx++; yy++; }
        }
        row[j] = xx;
        // Both ends are reachable only on diagonal kEnd.
        if (k === kEnd && xx === N) { D = d; break; }
      }
      rows.push(row);
      if (D >= 0) break;
    }
  }
  if (D < 0) throw new Error('diff-speed: the search ended without reaching both ends');
  // The whole middle is common (or empty): one KEEP run, or none.
  if (D === 0) return N === 0 ? [] : [{ kind: KEEP, count: N }];
  // Backtrack from (D, kEnd): recompute each depth's two candidates from
  // the stored V rows with the same validity and tie-break as the forward
  // search, so the path rebuilt is the forward path, edit for edit.
  const rev = [];
  x = N;
  let k = kEnd;
  for (let d = D; d >= 1; d--) {
    const prev = rows[d - 1];
    const px1 = prev[k + d - 2];
    const px2 = prev[k + d];
    const delX = px1 >= 0 && px1 < N ? px1 + 1 : -1;
    const insX = px2 >= 0 && px2 - (k + 1) < M ? px2 : -1;
    let xs;
    let isDel;
    if (delX >= insX) { xs = delX; isDel = true; } else { xs = insX; isDel = false; }
    const keep = x - xs;
    if (keep > 0) rev.push({ kind: KEEP, count: keep });
    rev.push({ kind: isDel ? DELETE : INSERT, count: 1 });
    if (isDel) { x = xs - 1; k = k - 1; } else { x = xs; k = k + 1; }
  }
  if (x > 0) rev.push({ kind: KEEP, count: x });
  // Reverse into forward order, merging runs of one kind that meet.
  const runs = [];
  for (let i = rev.length - 1; i >= 0; i--) {
    const r = rev[i];
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === r.kind) last.count += r.count;
    else runs.push({ kind: r.kind, count: r.count });
  }
  return runs;
}

/** make.fun's own patch of input.old into input.new (the header). */
function diffPatch(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  // Intern the middle lines to 32-bit ids through one shared map, so a
  // line comparison is one integer comparison and equality is exact.
  const ids = new Map();
  const midA = a.slice(prefix, n - suffix);
  const midB = b.slice(prefix, m - suffix);
  const A = new Int32Array(midA.length);
  const B = new Int32Array(midB.length);
  for (let i = 0; i < midA.length; i++) {
    const s = midA[i];
    let id = ids.get(s);
    if (id === undefined) { id = ids.size; ids.set(s, id); }
    A[i] = id;
  }
  for (let i = 0; i < midB.length; i++) {
    const s = midB[i];
    let id = ids.get(s);
    if (id === undefined) { id = ids.size; ids.set(s, id); }
    B[i] = id;
  }
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...editRuns(A, B));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) { o += r.count; p += r.count; continue; }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) { c.dels += r.count; o += r.count; deleted += r.count; }
    else { c.ins += r.count; p += r.count; inserted += r.count; }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, a[at]));
  }
  return out.join('');
}

/** The entrypoint: makefun-diff's patch of the input, as one string. */
export function run(input) {
  return diffPatch(input);
}

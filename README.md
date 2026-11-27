# entry-diff-speed-01 — a faster drop-in for makefun-diff 1.0.0

- `solve.js`: an ES module. `run(input)` returns makefun-diff 1.0.0's patch
  of `{ old, new }` as one string, byte for byte.
- `main.ts`: the house baseline's driver, kept verbatim. It reads
  `MAKEFUN_INPUT_DIR ?? '/input'` + `/cases.json`, answers every case with
  `run`, and writes `MAKEFUN_OUTPUT_DIR ?? '/output'` + `/answers.json` as
  `JSON.stringify(answers)`.
- `package.json`: `{"type": "module"}` so `solve.js` loads as an ES module
  (same as the house baseline).

## Algorithm (solve.js)

- Tokenize exactly like the vendor: split on `\n` only; a trailing line
  without `\n` stays a line.
- Trim the common prefix and suffix on the string lines, exactly like the
  vendor.
- Intern the middle lines to 32-bit ids through one shared `Map` (exact
  equality, no hash).
- Myers's greedy forward search over the ids, with one `Int32Array` V row
  per depth d (index `k + d`, value = old lines consumed, `-1` =
  unreachable). Same diagonals, same validity rules, same
  deletion-wins-tie-break as the vendor; no edge pruning; the snake runs
  as far as it goes. Termination is only checked on diagonal `k = N - M`.
- Backtrack from `(D, N - M)` through the stored V rows, recomputing each
  depth's two candidates with the same rules, so the rebuilt script is the
  forward path, edit for edit.
- Render the patch by the vendor's own rules (change runs, hunks with
  3 lines of context, the `%` marker for a line without a trailing
  newline).

## Determinism and cross-case state

- No `Date`, no randomness, no I/O, no network. Two executions give
  byte-identical `answers.json`.
- Nothing is cached from one case to the next. The V rows, the intern map
  and the id arrays are allocated fresh for every call to `run`. No
  scratch buffer is shared between cases, so the entry is safe under the
  strictest reading of "each case answered alone" (the flat-buffer reuse
  of DESIGN §c.3.6 was deliberately not used; its cost is only GC churn
  of tens of milliseconds per set).
- One deliberate guard, worth knowing: when both candidates of a diagonal
  are invalid the search stores `-1` and the snake is skipped. An
  unguarded snake from `x = -1` would compare `A[-1] === B[-1]` as
  `undefined === undefined` (true) whenever `yy` is also below 0
  (diagonal `k >= 0`), and would walk off a phantom path that never
  existed. The `xx >= 0` guard before the snake prevents that; it is
  covered by the fuzz script's small-text pairs, where unreachable
  diagonals are common.

## Files

- `solve.js`, `main.ts`, `package.json`, `README.md`, `CHECKLIST.md`,
  `LICENSE` (from `makefun init`). Total well under the 1 MiB cap.

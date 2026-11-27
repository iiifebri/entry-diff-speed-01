# Pre-submit checklist — diff-speed-01-run-20261126

- [ ] `grade-local --driver process`: 4/4 practice, `passed=1`.
- [ ] Two consecutive grade-local runs: `answers.json` byte-identical.
- [ ] Fuzz (`node ~/workspace/makefun/diff-speed-fuzz.mjs`): Fuzz B 6,000
      pairs + Fuzz C explicit cases + invalid inputs, 0 mismatches vs
      vendor makefun-diff 1.0.0.
- [ ] Repo ≤ 1 MiB total.
- [ ] LICENSE is the MIT license from `makefun init`; `.makefun/freshness.json`
      anchor is post-opening (drand round 34319151).
- [ ] `main.ts` is the baseline driver verbatim; `setFlagsFromString`
      runs before the `solve.js` import.
- [ ] No `Date` / `Math.random` / clock / network / I/O outside the
      input/output dirs; no state carried between cases.
- [ ] `check --transcripts <bundle>`: 0 failed (the transcript gate is
      optional for this bounty; `min_authored_coverage: 0`).
- [ ] Submit before the deadline (Sun 29 Nov 2026 13:07 WIB).

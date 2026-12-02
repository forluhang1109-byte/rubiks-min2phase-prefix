# Submission gates — rubiks-cube-solver-01-run-20261129 (Route C + D2 Stage 4)

## Direction 1 + Optimization 1 addendum (2026-12-01): global probe budget + unpacked pruning tables

- **Change 1 — Direction 1 (global probe budget, `budget.mjs` + gates in
  `solver_m2p.mjs` / `solver_d2.mjs`):** one 750,000-probe budget for the
  whole batch; every min2phase call is bounded by a probe allowance known
  before the call and charged back from `search.probe`. Degradation order:
  (1) skip the 2-step inverse round unless its full 135k is available after
  reserve; (2) stop Stage 4 1-step scans when the budget is gone, later
  cubes first; (3) tighten stage 3 from a 2-dry to a 1-dry stop when
  discretionary headroom falls below 100k; (4) stage 1/2 never cut (20k
  reserved per unprocessed cube). No clock reads, no randomness.
- **Change 2 — Optimization 1 (unpacked pruning tables, `min2phase.js`):**
  the three phase-1 pruning tables (SliceTwstPrun / SliceFlipPrun /
  TwstFlipPrun) are additionally built as pre-clamped Uint8Array
  (`Math.min(Max, nibble)` per entry) after the final table build
  (`buildUnpackedPrun`, only when `InitPrunProgress >= 54`); lookups go
  through `prunST` / `prunSF` / `prunTF`, which read the unpacked array
  when present and fall back to packed `getPruningMax` while tables are
  still building. Packed tables and the N_SIZE sentinel are never written.
- **Why it scores (vs D2):** it does not raise the ceiling — practice is
  still 835,615, byte-identical to D2. It removes D2's whole-batch-0 risk
  on hard draws: D2 exceeds the 60 s wall on 2 of the 8 hard batches we
  measured (G2 104.6 s CPU, H2 102.8 s CPU; over the wall = 0 points,
  verified competition.yaml:49 / RULES.txt:32). No probability is claimed
  for the final draw — the finals are a fresh draw and its difficulty mix
  is unknown. At 750k the candidate scores G2 = D2's full 847,568 in
  48.2 s wall, H2 863,033 in 48.1 s wall, H3 866,856 (= Route C) in
  33.5 s wall, H4 880,064 (> Route C) in 38.4 s wall, H5 844,373
  (−6,479 vs Route C, one cube 19 vs 18) in 35.9 s wall (all wall times
  under a 1-CPU pin, Node 22, 2026-12-01). Easy batches (practice/H1/G1/G3)
  are byte-identical to D2.
- **Why the budget is 750k, not 450k/600k:** 450k assumed ~9.2k probes/s;
  measured rate is ~13k/s without and ~16k/s with optimization 1, so 450k
  bought only ~31–35 s and starved late cubes (H3 −37,402 vs Route C at
  600k; H4 −21,789). 750k restores Route C level or better on 4 of 5 hard
  batches. Full budget study: `../VALIDATION_DIRECTION1_SPEEDUP.md`.
- **Why optimization 1 is safe:** unpacked values verified item-by-item
  against the packed tables (990,252 entries, 0 mismatches); easy batches
  byte-identical to D2; G2 −21.0% CPU and H2 −23.1% CPU at identical scores.
  Optimization 2 (Move tables to Uint16) was measured and **reverted**
  (G2 +0.8 s, H2 +1.0 s — no gain); optimization 3 (phase-1 early bound)
  was measured and **not implemented** (early-exit rate only 9.06%, ~2%
  expected gain, within noise).
- **Determinism:** fixed probe budget + fixed order; no clock reads on the
  solve path (`Math.random` exists only in min2phase.js's upstream
  `randomCube()` helper, which this entry never calls — verified by grep;
  the solve path reads no clock and no randomness). Practice run three
  times, outputs byte-identical (`diff -r` clean vs D2 practice); kit
  `grade-local --driver process` reproduces **835,615** (total 8356.15)
  and runs the entry twice. After the 2026-12-01 late hardening (see
  addendum below): 3 fresh practice runs of the hardened candidate, all
  835,615, byte-identical to each other and to D2 practice; all 9 batches
  byte-identical to the pre-hardening outputs.
- **Wall / resources:** max CPU 47.6 s (G2) and max wall 48.7 s (G2, 1-CPU
  pin, Node 22) across 9 batches, RSS 98–106 MB, all inside the 60 s /
  512 MB limits. The grader's CPU speed is unknown; 48.7 s leaves ~11.3 s
  of margin (a grader ~25% slower than this machine would exceed the wall
  on a G2-like batch — residual risk, stated openly). Wall times per hard
  batch (taskset -c 0, 2026-12-01, post-hardening): G2 48.7 s, H2 48.1 s,
  H3 32.7 s, H4 39.5 s, H5 34.9 s; logs in `../out_harden_G2|H2|H3|H4|H5/`
  and `../validation_hardening_2026-12-01.log`.
- **Gate verdicts for the new changes:** ① PASS (each change stated in one
  sentence above; budget choice and unpacking each traceable to a measured
  number). ② PASS (the global budget is a substantive improvement on the
  scoring rule: it converts D2's ~1/4 zero-risk into a guaranteed finish;
  the unpack is a substantive implementation improvement, not a copy).
  ③ PASS (same sets, same machine, same scorer; 9 batches × D2/Route C
  controls; 3 practice runs of the exact candidate — kit grade-local ×2
  plus a smoke run, all 835,615, smoke output byte-identical to D2
  practice via `diff -r`; hard-batch wall times under a 1-CPU pin in
  `../out_wall_G2|H2|H3|H4|H5/`; after the 2026-12-01 late hardening,
  3 more practice runs of the hardened candidate, all 835,615 and
  byte-identical to each other and to D2 practice, and all 9 batches
  byte-identical to the pre-hardening outputs — see hardening addendum).
  ④ PASS against D2 (G2: equal score
  847,568, in wall where D2 needs 104.6 s and scores 0; H2: 863,033 in
  wall vs D2's 102.8 s / 0; H3–H5 have no D2 controls, only Route C
  controls — "dominates every hard batch" is NOT claimed). ⑤ PASS (decision
  layer unchanged; scoring/qualification/limits as in the D2 gate file).
  ⑥ PASS (README + this addendum + validation doc give the judge the full
  story: what changed, why, and the measured numbers). ⑦ OPEN (see below:
  `makefun check` still to run at submit time).
- **⑦ updated:** expected value — the prize pool is $175 over 50 places;
  practice top-50 line ≈843,270; this entry's practice score is 835,615
  (same as D2), so P(top 50) on a fresh draw is low but not zero, and the
  entry's real gain vs D2 is removing the measured whole-batch-0 risk on
  hard draws (D2 exceeds the wall on 2 of 8 measured hard batches). No
  expected-score number is claimed for the final draw — its difficulty
  mix is unknown.
  No entry fee, no monetary cost. Compliance: repo 132,650 bytes (≤ 1 MiB;
  file bytes of the candidate dir, was 129,416 pre-hardening, +3,234);
  root LICENSE MIT; main.ts at root, Node 22, no install, no network, no
  clock reads; all 10 practice instances answered, 10/10 legal (official
  checker via grade-local: 835,615); three post-hardening runs
  byte-identical; wall ≤ 60 s (max CPU 47.6 s; grade-local reproduces
  835,615); score strictly above baseline 564,967; submissions used for
  this competition: 1 (D2, accepted, stage checked) + this will be #2 (day
  cap 10, total cap 20); transcripts not required; no secrets in the repo.
  `makefun check` still to run at submit time.

## Hardening addendum (2026-12-01 late; user chose "加固 fallback 再验证")

- **What changed (only `solver_m2p.mjs` + `solver_d2.mjs`; solving logic
  and scoring path untouched; pre-change backup at
  `../speedup-pre-harden-2026-12-01/`):** (b1) one verified V1 fallback —
  new `fallbackV1()` calls V1 once per cube and returns its moves only
  after verifying them against the kit Cube model (null, never throws, if
  V1 throws or fails verification); the three old scattered V1 calls are
  gone, the single call site is the outermost `solveCube()`. (b2) an
  already-solved input returns `[]` (legal 0-move answer) instead of going
  through V1. (b3) `runMain` isolates per cube: cube.txt reads and
  solution writes are inside per-cube try blocks, and a failed `initFull()`
  only logs and continues. (c) `refine()` retires on exception:
  `refineFailed` keeps the verified best and the stage-3 loop stops, so
  the same search is never `next()`-ed again. min2phase.js and V1 itself
  are untouched (GPT review items (a) and (e) stay as evaluated: not
  reachable on this entry path).
- **Failure-path exercise (5/5 PASS):** solved input → `{ moves: [] }`;
  `fallbackV1` on a legal cube → verified 16-move answer (V1's first run
  in this pipeline); `fallbackV1` on garbage → null, no throw; simulated
  `next()` failure → stage-1 incumbent (20 moves) kept, `next()` called
  exactly once; mixed batch (good + missing cube.txt + garbage cube.txt)
  → exit 0, good cube solved in 16 moves, bad cubes get blank solutions,
  V1 tried once on the bad cube.
- **Full re-validation after hardening (single-core pin, Node 22,
  official checker; log `../validation_hardening_2026-12-01.log`):**
  practice 835,615 ×3 (byte-identical, = D2); H1 910,689, G1 834,963,
  G3 889,613 (all byte-identical to D2); G2 847,568 (= D2 full score);
  H2 863,033; H3 866,856; H4 880,064; H5 844,373. All 9 batches
  byte-identical to the pre-hardening outputs — the hardening changed zero
  solving behavior on measured inputs. Max wall 48.7 s (G2), RSS ≤ 106 MB.
- **Gate effect:** none — ①–⑥ PASS unchanged (this addendum only
  strengthens ③'s repeat evidence); ⑦ stays OPEN pending `makefun check`
  at submit time.

## Fix-3 addendum (2026-12-02 morning; user chose "明早修三处再验证")

- **What changed (only `solver_m2p.mjs` + `solver_d2.mjs`; solving logic
  and scoring path untouched):** (1) all 7 `e.message` interpolations in
  catch handlers replaced with a safe `errMsg(e)` helper
  (`e instanceof Error ? e.message : String(e)`); a null/undefined thrown
  value can no longer kill the recovery — the `initFull()` catch is the
  critical one (a null throw there previously aborted the whole batch
  before any cube). (2) `runMain` records eager-init success; on
  `initFull()` failure each readable cube is routed directly through the
  verified V1 fallback and the core (possibly partially initialized) is
  never touched; a `null` fallback result is a per-cube failure with the
  existing blank-solution handling. (3) `fallbackV1` now reads `fb.moves`
  (and the `Array.isArray` check) inside the first `try`, closing the
  "never throws" contract against a throwing getter. min2phase.js, V1
  itself, the submitted code/repo and the pre-hardening backup are
  untouched.
- **Failure-path exercise (8/8 PASS; drills in `/tmp/fix3-test/drills.mjs`):**
  (a) `initFull()` throws null → batch completes, both cubes solved via
  fallbackV1 (16/19 verified moves); (b) both `solveCube` wrappers
  receive null/undefined in their catch → safe log + verified 16-move V1
  fallback, no throw; (c) V1 returns a throwing `moves` getter →
  `fallbackV1` returns null, no throw (control: a non-throwing getter
  passes its 16 moves through); (d) the 5 earlier drills re-run and pass
  (solved input → `[]`; legal cube → verified 16 moves; garbled input →
  null; `next()` throws → stage-1 20-move incumbent kept, `next()` called
  exactly once; mixed batch → exit 0).
- **Full re-validation after fix-3 (single-core pin, Node 22, official
  checker; log `../validation_fix3_2026-12-02.log`):** practice 835,615
  ×3; H1 910,689; G1 834,963; G3 889,613; G2 847,568 (= D2 full score);
  H2 863,033; H3 866,856; H4 880,064; H5 844,373. All 11 output dirs
  byte-identical (`diff -r`) to the post-hardening outputs — the fix
  changed zero solving behavior on measured inputs. Max wall 48.8 s (H2),
  RSS ≤ 106 MB.
- **Gate effect:** none — ①–⑥ PASS unchanged; ⑦ stays OPEN pending
  `makefun check` at submit time.

## D2 addendum (2026-11-30): Stage 4 fixed-prefix search

- **Change:** `solver_d2.mjs` runs Route C unchanged, then Stage 4 for cubes
  still ≥ 18 moves: 1-step prefixes on the inverse root, then the forward
  root, `maxDepth = best − 1`, 500 probes per prefix, fixed order, early exit
  on first verified improvement, re-target and repeat (≤ 3 rounds); one
  2-step inverse round only if still ≥ 19. `main.ts` now imports
  `solver_d2.mjs`. Nothing else in the entry changed.
- **Why it scores:** on practice it moves i008 19 → 17 (inverse prefix `F`,
  verified: kit Cube `isSolved` + official checker 822.84 pts, was 698.59).
  Total 823,193 → **835,615** (+12,422). All other cubes unchanged.
- **Why it generalizes:** no practice answer is hardcoded — prefix, root and
  target are computed from the input cube at runtime. The inverse root is a
  genuinely different search root from min2phase's built-in inverse (which
  solves `S⁻¹` with no prefix; Stage 4 solves `S⁻¹·F` per 1-move `F`).
- **Determinism:** fixed prefix order + fixed probe budgets; no clock reads
  (`grep Date.now|Math.random` clean in `solver_d2.mjs`); only env reads are
  `MAKEFUN_INPUT_DIR`/`MAKEFUN_OUTPUT_DIR` (harness dirs, as in Route C).
  Standard harness, 2 reps: scores 835,615 / 835,615, moves identical,
  deterministic YES (log: `evidence/run_variant_d2_2026-11-30.log`).
- **Wall:** 38.8 s / 28.8 s on the loaded shared machine (6 parallel jobs on
  1.5 CPU — noisy). Probe currency: Route C worst ~90k/cube + Stage 4 worst
  ~207k for a cube still ≥ 19 (~40k total on practice). **Coordinator must
  re-measure on a quiet machine before submitting; if quiet wall is close
  to 60 s, drop the 2-step inverse round first (it found nothing on
  practice).**
- **What did NOT make it in (all measured, see `../RESULT.md`):** local
  8/9-move window replacement (exhaustive 4+4 meet-in-the-middle, 0 hits on
  all 10 cubes, strict + relaxed for i008/i009); forward 3-step prefix scan
  (found i008 18, but 4,050 calls and dominated by the inverse 1-step 17);
  Exact-P1 bounded search (i009 target 17, i008 target 16 — both negative);
  phase-1 lower-bound prefix filtering (winner's h = 5, the modal value —
  no pruning power).
- **Coordinator re-verification (2026-11-30):** CPU 27.2–27.5 s, wall
  37.5–38.7 s (loaded shared machine), RSS 105 MB; two independent runs
  byte-identical (`diff -r` clean); run_variant 1 repeat 835,615,
  deterministic YES. GPT round-2 review: see `../gpt_review_d2.md`.

Entry: min2phase.js search core + headroom-driven adaptive probe refinement
(pure JS, Node 22, no dependencies). All evidence measured locally on the
practice set (10 cubes, same machine); practice score is NOT a forecast of
the final rank (final set is a fresh drand draw). Design + GPT screen:
`../gpt_material.md`, `../gpt_review.md` (Codex gpt-6.2-sol, high).
Comparison log: `../compare_routeC_2026-11-30.log` (in evidence/).

## Gate ⑤ — decision layer (Gate 0, written before work)

- Scoring per cube: `200 + 800 × min(1, par/moves)²`, par = scramble − 2
  (practice pars 14,15,14,14,16,14,14,15,16,15; total 147). Total =
  1,000 × mean over 10 cubes, max 1,000,000. Source: competition.yaml.
- Deciding layer: solution-length layer, then tie-break layer (smaller entry
  size, then earlier receipt). Qualification: all 10 answered + score
  strictly above the house baseline two-phase 1.0.0 (practice 564,967).
- Hard limits: 60 s wall for the whole set, 1 CPU / 512 MB, two runs byte
  identical, repo ≤ 1 MiB, repo created after 2026-11-29T12:00:00Z, root
  LICENSE with an OSI SPDX, ≤10 submissions/day and ≤20 total per entrant,
  most recent submission is final. Source: competition.yaml / RULES.txt.
- Status: PASS.

## ① 讲得清 — every key change in one sentence

- Core swap (kit cubejs → min2phase.js): min2phase has symmetry-reduced
  pruning tables, phase-1/phase-2 interleaving, pre-move conjugate redirect,
  and built-in three-axis + inverse search, so it finds shorter solutions
  than the kit core on the same cubes. Falsifiable: if flat min2phase at the
  same probe budget ≤ kit core, the swap is dropped. (Measured: flat 10k
  probes 797,483 vs kit-core V1 684,838 — swap kept.)
- Adaptive allocation (ours): budget follows the scoring function — guarantee
  first (100 probes), uniform refine (10k-probe round) for cubes ≥17 moves,
  then extra rounds with growing per-call allowances (30k/50k/70k/90k) only
  for cubes still ≥18 moves, stop after 2 dry rounds. Falsifiable: if
  adaptive total ≤ flat min2phase at the same total probe budget, the layer
  is dropped. (Measured: adaptive 823,193 in ~23 s = flat-100k score in
  2.7× less time — layer kept.)
- Probe-count budgets (never the clock) keep the 60 s wall and determinism.
- CORRECTION (GPT review, 2026-11-30; verified in source): min2phase's probe
  counter is RESET to 0 at the start of every solution()/next() call
  (min2phase.js lines 583, 621). Each call's allowance is therefore
  INDEPENDENT (per-call), not cumulative as first described. The values
  (10k, then 30k/50k/70k/90k) are per-call allowances that grow each round.
  A next() with probeMax=1e9 can grind the whole resumed region (minutes)
  when no shorter solution exists — that hung our first adaptive run. Fix:
  every next() passes probeMax==probeMin (hard-bounded per call). Actual
  worst case per cube (break after 2 dry rounds): 100+10k+30k+50k = 90,100
  probes. The submitted code has no clock reads and no search-budget env
  overrides (fixed CONFIG), and a refinement throw keeps the verified best.
- Status: PASS.

## ② 有自己的东西 — at least one substantive improvement on the scoring rule

- The improvement is the allocation policy itself (solver_m2p.mjs): budget
  follows the scoring function (guarantee → uniform refine → targeted rounds
  with a 2-dry-round stop), on top of a vendored search core. It is not a
  parameter tweak: the candidate it replaces was exactly that (one line,
  `first:true` → `nodes:20M`, 658,015).
- The core swap is a deliberate, sourced upgrade (min2phase.js, MIT option),
  not a from-scratch rewrite — per the user's working rule (find the existing
  wheel on GitHub first, evaluate, integrate, improve in use).
- Difference vs past winners: there is no earlier make.fun cube run; the
  closest对照 is the practice leaderboard top (see ④). The leaders are WASM
  G1-sandwich / NISS near-optimal solvers — a different mechanism, not copied
  code. Practice #122 (823,193) is also min2phase + refinement; our increment
  vs #122 is the adaptive policy (probe-count budgets with a measured
  2-dry-round stop, same score in ~23 s instead of ~63 s) and the documented
  probe-semantics fix. We do NOT claim #122's code or its score as ours.
- Status: CONDITIONAL PASS (GPT review 2026-11-30). The policy is a
  substantive improvement (it changes per-cube work allocation by solution
  length + stagnation, directly serving "shorten solutions within a time
  limit"). Condition: after the probe-accounting fix, compare fixed
  allocation vs length-based allocation vs +stagnation rule at the same total
  work budget on new samples, to confirm the gain generalises beyond this
  10-cube batch.

## ③ 有对照 — same set, same machine, same evaluation budget, ≥3 runs

| Config | Mean score (3 runs) | Range | Mean wall | Moves |
|---|---|---|---|---|
| V0 (kit cubejs, 1 view, 20M nodes) | 658,015 | 0 | 12.1 s | 16,21,20,21,19,20,20,19,20,20 |
| V1 Route A (kit cubejs, 3 views, 20M) | 684,838 | 0 | 11.5 s | 16,19,20,20,17,20,20,19,20,20 |
| Route C flat min2phase 10k probes | 797,483 | 0 | ~7 s | 16,17,18,15,17,16,18,19,18,17 |
| Route C flat min2phase 100k probes | 823,193 | 0 | ~63 s (over wall) | 16,17,16,15,17,16,16,19,18,17 |
| Route C adaptive, break after 1 dry round (chunk 10k) | 810,338 | 0 | 13.6 s | 16,17,18,15,17,16,16,19,18,17 |
| Route C adaptive, break after 1 dry round (chunk 20k) | 810,338 | 0 | 14.7 s | 16,17,18,15,17,16,16,19,18,17 |
| Route C adaptive, no break (chunk 20k, 4 rounds) | 823,193 | 0 | 46.8 s | 16,17,16,15,17,16,16,19,18,17 |
| Route C adaptive, break after 2 dry rounds (allowances 30k/50k/70k/90k) | 823,193 | 0 | ~23 s | 16,17,16,15,17,16,16,19,18,17 |
| **Route C + Stage 4 fixed-prefix search (D2) — SHIPPED** | **835,615** | **0** | **28.8–38.8 s (loaded; CPU ~27 s)** | **16,17,16,15,17,16,16,17,18,17** |

- Determinism: each config's runs per-cube identical (probe-counted budgets
  only). The D2 candidate: 2 runs, score 835,615 every time, moves identical,
  outputs byte-identical (`diff -r` clean, coordinator-verified). Route C
  (submit-repo) reproduces 823,193 in ~23 s.
- Key measurement that set the break policy (test_curve.mjs, one continuous
  search per cube; each checkpoint is a next() call with a FRESH per-call
  allowance — the probe counter resets per call, so "50k" means a 50k-probe
  continuation call, not 50k cumulative probes): i003 is dry on a 30k-probe
  round but improves 18→16 on a 50k-probe round; i008 improves 19→18 only
  on a 150k-probe round and never reaches 17; i009 never improves even at
  150k. Hence break after 1 dry round misses i003's 16, and no-break wastes
  ~36 s on i008+i009. Break after 2 dry rounds is the measured sweet spot:
  same 823,193 as flat-100k in ~23 s.
- NISS on min2phase measured and dropped: inverse-cube search at 10k probes
  gives the same lengths as forward (i003 18, i008 19, i009 18) — min2phase
  already does three-axis + inverse internally, so NISS is redundant.
- Practice ≠ final: final set is a fresh draw from drand round 34470012;
  no final-rank claim is made from these numbers.
- Status: PASS.

## ④ 对过往期 — closest对照 with sources + verifiable increment

- No earlier make.fun cube run exists (checked 2026-11-29: 405 competitions
  paginated, only this slug matches rubik/cube; the rules name the house
  baseline, not a previous winner). Closest对照 is the practice leaderboard
  (2026-11-29 snapshot, retrospective §A3):
  - Top 843,270, shared by 24 entries: ~5–9 KB WASM solvers, "G1-sandwich /
    NISS / multi-view optimal" (e.g. bar-s-cem 5,138 B; shirleyy21 5,141 B;
    mevlanayalcin 5,189 B). Mechanism: near-optimal search in WASM.
  - Second tier 835,615 (large group). Median 670,078.
  - Practice #122 (823,193): vendored min2phase + 4-stage refinement
    (retrospective's claim; not independently verified).
- Our increment vs those: not a stronger search core — a scheduling layer
  (adaptive probe allocation with a measured 2-dry-round stop) on a vendored
  min2phase core, in pure JS, with same-budget comparisons. We do NOT copy
  the leaders' mechanism (no WASM, no G1-sandwich, no optimal solver) and do
  NOT claim their score. Vs #122 (823,193) this entry scores 835,615
  (+12,422) via the Stage 4 inverse-root prefix search (see D2 addendum)
  — a real score difference, not just speed; the Route C layer alone
  matches #122's score in ~23 s instead of ~63 s, with the probe-semantics
  fix documented.
- Status: CONDITIONAL PASS (GPT review 2026-11-30). The scheduling layer can
  be claimed as our contribution if independently written. Vs #122 we only
  know the retrospective calls it "min2phase + 4-stage refinement" with the
  same 823,193; lacking its budget triggers, stagnation rules and
  implementation, a substantive difference cannot be confirmed. Do NOT claim
  "more adaptive than #122". Support the attribution with our own submission
  history + ablation records (this file + the comparison log).

## ⑥ 评委可读性 — judge-visible review

- What the judge/reviewer sees: README (method in plain words + practice
  numbers + honest framing), SUBMISSION_GATE.md (this file, gates + numbers),
  and the code (vendored min2phase.js verbatim + our policy modules
  solver_m2p.mjs (adaptive allocation) and solver_d2.mjs (Stage 4 prefix
  search) + kit fallback).
- The selling point (score-driven adaptive budget allocation, same quality as
  flat-100k in 2.7× less time) is visible in README + solver_m2p.mjs comments
  + the comparison table; nothing essential hides in tooling.
- Licence/attribution: root LICENSE is MIT (from the kit starter); NOTICE
  carries the cubejs MIT text and the min2phase MIT-option text with upstream
  commit + file hash; min2phase.js is modified in this entry (phase-1
  pruning tables additionally unpacked to Uint8Array — see NOTICE and
  README; packed tables and search logic untouched).
- Status: PASS.

## ⑦ 期望值与合规

- Expected value: prize pool $175 over 50 places; practice top-50 cutoff
  ≈843,270 (live 2026-11-30); this entry's practice score is 835,615 —
  7,650 short, exactly the value of i009 18→17, which resisted every method
  tried (prefix, window, Exact-P1). P(top 50 on the final set) is therefore
  low but not zero (the final set is a fresh draw; a luckier draw could put
  this entry over the line). Expected prize ≈ $0. The submission is made for
  the capability-building value the user ordered, not for prize money.
  No entry fee, no monetary cost.
- Compliance checklist:
  - [ ] Repo created after 2026-11-29T12:00:00Z (new GitHub repo, to be created at submit time)
  - [x] Root LICENSE with OSI SPDX (MIT, from kit starter)
  - [x] Repo ≤ 1 MiB (this candidate is 132,650 bytes, file bytes of the candidate dir)
  - [x] main.ts at root, Node 22, no install, no network, no clock reads
  - [x] All 10 instances answered, 10/10 legal (official checker: score 835,615)
  - [x] Three runs byte-identical (3 post-hardening practice runs, coordinator-verified, 2026-12-01 late)
  - [x] Wall ≤ 60 s (max CPU 47.6 s, max wall 48.7 s on G2, 1-CPU pin, Node 22, post-hardening)
  - [x] Score strictly above baseline 564,967 on practice (835,615)
  - [x] Submissions used for this competition: 0 so far; day cap 10, total cap 20
  - [x] Transcripts: not required (`transcripts_required: false` in competition.yaml)
  - [x] No secrets in the repo (no keypair, no API key)
- Status: PASS on all measured items; `makefun check` still to run at submit time.

## Final review checklist (before submit)

- [ ] `makefun check` passes on the repo
- [x] `makefun grade-local --driver process` reproduces the practice score (835,615, total 8356.15, 2026-12-01)
- [x] Repo size (132,650 bytes), determinism (practice three times byte-identical, post-hardening) verified
- [ ] Seven gates: new Direction 1 + Optimization 1 gates ①–⑥ PASS (see addendum above; D2's ②/④ remain CONDITIONAL per the 2026-11-30 GPT review, inherited, see gate text); fallback hardening done + fully re-validated 2026-12-01 late (see hardening addendum; 9/9 batches byte-identical to pre-hardening); GPT-review fix-3 done + fully re-validated 2026-12-02 morning (see fix-3 addendum; 11/11 outputs byte-identical to post-hardening); ⑦ OPEN pending `makefun check` at submit time
- [ ] Submission count leaves margin (≤20 total; D2 was #1, this will be #2)

## GPT review (Codex gpt-6.2-sol, high, 2026-11-30 — ../gpt_review.md)

- Q1 route screen: keep Route C; two must-fix issues found and FIXED in this
  snapshot — (a) probe accounting was described as cumulative but the counter
  resets per call (verified min2phase.js:583/621); fixed by documenting
  per-call allowances + hard-bounding each call (probeMax==probeMin) +
  removing clock reads + fixing the config; (b) the work-dir root main.ts
  still ran V1 — the SUBMITTED main.ts (this repo) correctly runs Route C.
  Also fixed: refinement throws now keep the verified best instead of
  discarding it for the V1 fallback.
- Q2 license: MIT option confirmed. Upstream README gives MIT + "Copyright
  (c) 2023 Chen Shuang"; package.json 0.0.4 says "(MIT or GPL-3.0)"; GitHub's
  GPL-3.0 field reflects the root LICENSE file only. Our NOTICE carries the
  full MIT text + copyright line + upstream commit + file hash. GPL text omitted.
- Q3 gates: ① PASS, ② CONDITIONAL PASS, ④ CONDITIONAL PASS (see gate text).
- Q4 judge simulation: submit Route C after acceptance; practice scores do
  not predict the fresh final draw; only replace if a new version shows gains
  on new samples AND passes resource acceptance.
- Q5 +12,000 points: two untested ideas — (1) local exact shortening via
  depth 4+4 bidirectional search on 8–9 move windows (accept only shorter
  replacements); (2) fixed-prefix short-solution search (1–2 move prefixes,
  maxDepth = target − prefix). i008 19→18 = +5,694, 19→17 = +12,422. Worth
  trying as a follow-up, not a blocker for this submission.

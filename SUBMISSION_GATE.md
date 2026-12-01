# Submission gates — rubiks-cube-solver-01-run-20261129 (Route C + D2 Stage 4)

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
  commit + file hash; min2phase.js is used verbatim, unmodified.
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
  - [x] Repo ≤ 1 MiB (this candidate is 117,553 bytes)
  - [x] main.ts at root, Node 22, no install, no network, no clock reads
  - [x] All 10 instances answered, 10/10 legal (official checker: score 835,615)
  - [x] Two runs byte-identical (2 comparison runs, coordinator-verified)
  - [x] Wall ≤ 60 s (CPU 27.2–27.5 s; wall 37.5–38.7 s on a loaded shared machine; quiet-wall re-measure at submit time via grade-local)
  - [x] Score strictly above baseline 564,967 on practice (835,615)
  - [x] Submissions used for this competition: 0 so far; day cap 10, total cap 20
  - [x] Transcripts: not required (`transcripts_required: false` in competition.yaml)
  - [x] No secrets in the repo (no keypair, no API key)
- Status: PASS on all measured items; `makefun check` still to run at submit time.

## Final review checklist (before submit)

- [ ] `makefun check` passes on the repo
- [ ] `makefun grade-local --driver process` reproduces the practice score
- [ ] Repo size, cold start, determinism (2 runs byte-identical) verified
- [ ] Seven gates above all PASS (②/④ CONDITIONAL per GPT — see gate text)
- [ ] Submission count leaves margin (≤20 total; this will be #1)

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

# Rubik's Cube solver — min2phase core + global probe budget + prefix search

Entry for make.fun `rubiks-cube-solver-01-run-20261129`. Pure JavaScript, Node 22,
no dependencies, no network, no clock reads. Deterministic: every budget is a
probe count, never the wall clock, so two runs write byte-identical outputs.

This entry is D2 (Route C + Stage 4, 835,615 on practice) **plus two changes**:
1. **Direction 1 — a global probe budget with graceful degradation** (750,000
   probes per batch; see `budget.mjs`). D2 spends probes per cube with no
   cap, so on a hard fresh batch it can exceed the 60 s wall and score **0
   for the whole batch** (verified rule). The budget caps total work so the
   batch finishes inside the wall on every batch we measured (9 batches;
   worst elapsed 48.2 s on G2 under a 1-CPU pin, ~12 s of margin). On easy
   batches the budget never binds and the output is
   byte-identical to D2.
2. **Optimization 1 — phase-1 pruning tables unpacked to pre-clamped
   Uint8Array** (see `min2phase.js`, `buildUnpackedPrun`). Each lookup becomes
   one typed-array read instead of shift+mask+`Math.min`, ~21% faster on hard
   batches, with byte-identical outputs. The packed tables and the N_SIZE
   sentinel are untouched; the unpack is built only after the final table
   build and falls back to the packed path while tables are still building.

## Method (in plain words)

The search core is **min2phase.js** (Chen Shuang, dual-licensed MIT-or-GPL-3.0;
we use the MIT option — see NOTICE). It is a two-phase solver with
symmetry-reduced pruning tables, phase-1/phase-2 interleaving, pre-move
conjugate redirect, and built-in three-axis + inverse search. It finds much
shorter solutions than the kit's cubejs two-phase core on the same cubes,
because its pruning tables are symmetry-reduced and it searches all three axes
and the inverse cube internally.

Our own layer is the **adaptive probe allocation** (`solver_m2p.mjs`) — the
budget follows the scoring function, not a flat per-cube number:

1. **Stage 1 — guarantee.** A cheap `solution(probeMin=100)` first, so every
   cube always has a legal answer. If min2phase ever fails a cube, we fall
   back to the kit two-phase solver (`solver.mjs`) for that cube.
2. **Stage 2 — uniform refine.** Every cube not already short (≥17 moves)
   gets a 10,000-probe continuation.
3. **Stage 3 — targeted refine.** Cubes still at ≥18 moves get extra probe
   rounds with growing per-call allowances (30k/50k/70k/90k), up to 4 rounds,
   and stop after 2 consecutive rounds with no improvement. (Per-call: the
   probe counter resets at the start of every min2phase call, so each round's
   allowance is independent.) The allocation uses only the solution length
   found so far (observable at runtime), never the practice-set pars.

Every candidate solution is verified against the kit cube model (`isSolved`)
before it is accepted.

## Stage 4 — fixed-prefix short-solution search (D2, new in this entry)

For cubes still long after Stage 3 (best ≥ 18 moves — observable at runtime,
never par), the search root itself is changed: try every fixed 1-step prefix
on the **inverse cube** first, then on the forward cube, solving the prefixed
cube with `maxDepth = best − 1` at a fixed 500-probe budget per prefix, in
fixed lexicographic order, stopping at the first verified improvement; then
re-target (`best − 1`) and repeat, at most 3 rounds. A cube still ≥ 19 after
that gets one 2-step inverse-root round at the same budget. The inverse root
is the key: min2phase's built-in inverse search solves the inverse cube with
*no* prefix, while this scan solves `S⁻¹·F` for each 1-move `F` — 18
different roots — and inverts the full solution back. On the practice set
that is what unlocked i008: prefix `F` on the inverse root yields a verified
17-move solution (`F2 R' U' D' B' D' B' U' F B' L2 U2 B R2 L B F'`),
where 150,000 probes of plain min2phase never got below 19. The 3-step
forward scan that also found an 18 for i008 is *not* in the runtime solver:
it costs 4,050 prefix calls and is dominated by the inverse 1-step hit.
No practice-set answer is hardcoded: the prefix, the root and the target are
all computed from the cube in front of the solver, so the same code runs
unchanged on the fresh final set.

## Direction 1 — global probe budget + graceful degradation (new in this entry)

D2 has no cap on total work: on a hard fresh batch it runs 104.6 s CPU
(G2) and the whole batch scores 0 (over the 60 s wall). The root cause is
Route C's stage 3, not Stage 4 — Route C alone needs 69 s on G2 — so
cutting Stage 4 cannot save the wall. Direction 1 puts **one budget on the
whole batch** (750,000 probes, `budget.mjs`) and degrades in this order
(lowest expected value per probe first). One scheduling caveat, found by
the GPT pre-submit review: work runs cube by cube in order, so the list
below is the order in which *kinds* of work get cut, not a strict
cross-cube priority — an early cube can still spend its 135k two-step
scan before a later cube reaches stage 3, and the 1-dry tightening can
cut a stage-3 round while 1-step prefixes still fit. The reserve (20k
per unprocessed cube) is what protects later cubes' stage 1+2, not the
cut order itself.

1. The 2-step inverse round is skipped unless its full 135k cost is
   available after reserve (practice gain 0, lowest value).
2. Stage 4 1-step scans stop when the budget is gone — later cubes first.
3. Stage 3 tightens from a 2-dry-round stop to a 1-dry-round stop when the
   discretionary headroom falls below 100k.
4. Stage 1 and stage 2 are never cut (20k probes reserved per unprocessed cube).

The budget was set from measurement: 450k (the first estimate, from a wrong
~9.2k probes/s rate) starved late cubes on hard batches (H3 −37,402 vs
Route C); 750k restores Route C level or better on 4 of 5 hard batches
(G2 = D2's full 847,568; H3 = Route C; H4 above Route C; H2 above Route C;
H5 −6,479, one cube 19 vs 18 — H5 diagnostic 2026-12-01: disabling the
1-dry tightening entirely (dry-limit always 2) changes nothing on H5,
same score and moves, so the loss is the 750k cap itself, not the
tightening rule). Measured CPU at 750k is 10.8–47.3 s across 9 batches;
elapsed time under a 1-CPU pin (`taskset -c 0`, Node 22) on the hard
batches is G2 48.2 s, H2 48.1 s, H3 33.5 s, H4 38.4 s, H5 35.9 s — max
wall 48.2 s, ~12 s of margin. Residual risk, stated openly: the grader's
CPU speed is unknown; a grader ~25% slower than this machine would exceed
the wall on a G2-like batch. Easy batches never bind the budget:
practice/H1/G1/G3 outputs are byte-identical to D2.

Probe semantics (verified against min2phase.js source): the probe counter
resets to 0 at the start of every `solution()`/`next()` call, so every
allowance in this entry is per-call. Every refinement call passes
`probeMax == probeMin`, which hard-bounds it even when no shorter solution
exists in the searched region; stage 1 is the exception — it passes
`probeMin=100, probeMax=10,000` (a bounded first search that exits early
once a solution is found).

## Practice numbers (same 10-cube set, same machine, official scoring)

| Config | Score | Moves | Wall |
|---|---|---|---|
| Kit two-phase baseline (official) | 564,967 | — | — |
| V1 cross-view on kit core (our earlier entry) | 684,838 | 16,19,20,20,17,20,20,19,20,20 | ~11.5 s |
| Flat min2phase, 10k probes | 797,483 | 16,17,18,15,17,16,18,19,18,17 | ~7 s |
| Flat min2phase, 100k probes | 823,193 | 16,17,16,15,17,16,16,19,18,17 | ~63 s (over the 60 s wall) |
| Route C (adaptive, no Stage 4) | 823,193 | 16,17,16,15,17,16,16,19,18,17 | ~23 s |
| **This entry (Route C + Stage 4 + budget + unpack)** | **835,615** | **16,17,16,15,17,16,16,17,18,17** | **~21 s** |

Three runs of this entry (2026-12-01): score 835,615 every time, moves
identical, outputs byte-identical (`diff -r` clean vs D2 practice),
deterministic YES. 10/10 solutions legal
(kit Cube model + official checker + kit `grade-local`, which reproduces
835,615 and runs the entry twice). The deterministic currency is probe
counts (this entry spends 400,500 probes on the practice set, vs D2's
unbounded spend). Hard fresh batches (same machine, official scoring;
CPU / wall under a 1-CPU pin):
G2 847,568 in 47.3 s / 48.2 s (D2's full score; D2 itself needs 104.6 s and would
score 0), H2 863,033 in 47.0 s / 48.1 s, H3 866,856 in 32.4 s / 33.5 s, H4 880,064 in 38.4 s / 38.4 s,
H5 844,373 in 35.4 s / 35.9 s — all inside the 60 s wall; D2 exceeds it on G2/H2.

Honest framing: 835,615 equals the practice top-50 line snapshot (~835,615,
2026-11-29; live line 843,270 on 2026-11-30). The remaining gap on practice
is i009 (18 moves, par 16): it resisted every prefix mode we tried
(forward/inverse × 1–3 steps × targets 17/16, 14,166 prefix evaluations
in total), local 8/9-move window replacement, and bounded exact phase-1
search. The final set is a fresh draw, so no practice number is a forecast
of the final rank.

## Files

- `main.ts` — entry point (reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt`).
- `solver_d2.mjs` — Route C + Stage 4 fixed-prefix search + Direction 1 budget gates (ours).
- `solver_m2p.mjs` — the adaptive allocation policy + Direction 1 budget gates (ours).
- `budget.mjs` — the global probe budget and degradation policy (ours).
- `min2phase.js` — the search core (upstream, MIT option; **modified**: phase-1
  pruning tables are additionally unpacked to pre-clamped Uint8Array after
  the final table build — see `buildUnpackedPrun` — packed tables untouched).
- `solver.mjs`, `twophase.mjs`, `rotate.mjs`, `cube.mjs` — kit two-phase
  solver, used only as the per-cube fallback.
- `LICENSE` (MIT), `NOTICE` (attribution), `SUBMISSION_GATE.md` (gates +
  comparison table).

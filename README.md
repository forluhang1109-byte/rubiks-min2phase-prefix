# Rubik's Cube solver — min2phase core + adaptive probe refinement + prefix search

Entry for make.fun `rubiks-cube-solver-01-run-20261129`. Pure JavaScript, Node 22,
no dependencies, no network, no clock reads. Deterministic: every budget is a
probe count, never the wall clock, so two runs write byte-identical outputs.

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

Probe semantics (verified against min2phase.js source): the probe counter
resets to 0 at the start of every `solution()`/`next()` call, so every
allowance in this entry is per-call, and every call passes
`probeMax == probeMin`, which hard-bounds it even when no shorter solution
exists in the searched region.

## Practice numbers (same 10-cube set, same machine, official scoring)

| Config | Score | Moves | Wall |
|---|---|---|---|
| Kit two-phase baseline (official) | 564,967 | — | — |
| V1 cross-view on kit core (our earlier entry) | 684,838 | 16,19,20,20,17,20,20,19,20,20 | ~11.5 s |
| Flat min2phase, 10k probes | 797,483 | 16,17,18,15,17,16,18,19,18,17 | ~7 s |
| Flat min2phase, 100k probes | 823,193 | 16,17,16,15,17,16,16,19,18,17 | ~63 s (over the 60 s wall) |
| Route C (adaptive, no Stage 4) | 823,193 | 16,17,16,15,17,16,16,19,18,17 | ~23 s |
| **This entry (Route C + Stage 4)** | **835,615** | **16,17,16,15,17,16,16,17,18,17** | **~29–39 s loaded** |

Two repeats of this entry (standard `run_variant.mjs` harness, 2026-11-30):
score 835,615 both times, moves identical, deterministic YES. 10/10 solutions
legal (kit Cube model + official checker). Wall was measured on a shared
1.5-CPU machine running six parallel jobs, so it is noisy; the deterministic
currency is probe counts (Route C worst ~90k/cube + Stage 4 worst ~207k for a
cube still ≥ 19, ~40k total on the practice set). Re-measure on a quiet
machine before submitting.

Honest framing: 835,615 equals the practice top-50 line snapshot (~835,615,
2026-11-29; live line 843,270 on 2026-11-30). The remaining gap on practice
is i009 (18 moves, par 16): it resisted every prefix mode we tried
(forward/inverse × 1–3 steps × targets 17/16, 14,166 prefix evaluations
in total), local 8/9-move window replacement, and bounded exact phase-1
search. The final set is a fresh draw, so no practice number is a forecast
of the final rank.

## Files

- `main.ts` — entry point (reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt`).
- `solver_d2.mjs` — Route C + Stage 4 fixed-prefix search (ours).
- `solver_m2p.mjs` — the adaptive allocation policy (ours).
- `min2phase.js` — the search core (upstream, verbatim, MIT option).
- `solver.mjs`, `twophase.mjs`, `rotate.mjs`, `cube.mjs` — kit two-phase
  solver, used only as the per-cube fallback.
- `LICENSE` (MIT), `NOTICE` (attribution), `SUBMISSION_GATE.md` (gates +
  comparison table), `evidence/` (verification logs).

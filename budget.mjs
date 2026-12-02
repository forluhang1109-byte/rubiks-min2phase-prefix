// Direction 1: global deterministic probe budget + graceful degradation.
//
// The whole batch shares ONE probe budget. Every min2phase call is bounded
// by a probe allowance known before the call (probeMax == probeMin, except
// stage 1 whose cap is 10k but which normally spends ~100 probes); the
// actual spend is read back from `search.probe` after the call, so the
// ledger is exact, not an upper-bound estimate. All decisions use only
// probe counts and solution lengths — no clock reads, no environment,
// fully deterministic (two runs write identical bytes).
//
// Budget: 750,000 probes for the batch. Set from measurement, not from the
// original 450k estimate: the 450k figure assumed ~9.2k probes/s, but the
// measured rate is ~13k/s without and ~16k/s with optimization 1 (pruning
// tables unpacked to Uint8Array, see min2phase.js), so 450k bought only
// ~31-35 s and starved late cubes on hard batches (H3 -37,402 vs Route C,
// H4 -21,789 at 600k). At 750k the batch spends 730-750k probes on hard
// batches and 179-517k on easy ones; measured CPU 20.9-47.3 s across 9
// batches (max 47.3 s on G2, inside the ~50 s design target, ~13 s of
// margin under the 60 s wall). Scores at 750k: practice/H1/G1/G3 byte-
// identical to D2; G2 = D2 full 847,568; H2 863,033 and H4 880,064 above
// Route C; H3 = Route C 866,856; H5 844,373 (-6,479 vs Route C, one cube
// 19 vs 18 — the 1-dry stage-3 tightening, see VALIDATION doc). Reserve:
// stage 1 + stage 2 are never cut, so before any discretionary spend we
// reserve 20,000 probes per not-yet-processed cube (stage-1 cap 10k +
// stage-2 10k). Degradation order (lowest expected value per probe first):
//   (1) the 2-step inverse round is skipped unless the full 135k it can
//       cost is available after reserve (practice gain 0, lowest value);
//   (2) Stage 4 1-step scans stop when the budget is gone — later cubes
//       first, since cubes run in order;
//   (3) stage 3 tightens from a 2-dry-round stop to a 1-dry-round stop
//       when the discretionary headroom falls below 100k;
//   (4) stage 1 and stage 2 are never cut.
// A rejected/over-budget call simply does not run; the verified incumbent
// is always kept, so the batch always finishes with 10 legal solutions.

export const BUDGET_TOTAL = 750000;
export const RESERVE_PER_CUBE = 20000; // stage-1 cap 10k + stage-2 10k
export const CRITICAL_HEADROOM = 100000; // below this, stage 3 uses a 1-dry stop
export const TWO_STEP_FULL_COST = 135000; // 270 prefixes x 500 probes

let spent = 0;

export function beginBatch(_n) {
  spent = 0;
}

export function charge(n) {
  spent += Number.isFinite(n) ? n : 0;
}

export function getSpent() {
  return spent;
}

// Can we afford `amount` more probes while still reserving stage 1+2 for
// the `cubesLeft` cubes not yet processed (excluding the current cube)?
export function canSpend(amount, cubesLeft) {
  return spent + amount + RESERVE_PER_CUBE * cubesLeft <= BUDGET_TOTAL;
}

// Discretionary headroom after reserving stage 1+2 for cubesLeft cubes.
export function headroom(cubesLeft) {
  return BUDGET_TOTAL - spent - RESERVE_PER_CUBE * cubesLeft;
}

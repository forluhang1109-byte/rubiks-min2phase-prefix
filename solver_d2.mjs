// D2 candidate: Route C + Stage 4 fixed-prefix short-solution search.
// Route C (solver_m2p.mjs) is unchanged. Stage 4 runs only for cubes still
// long after Route C (best >= 18 moves, observable at runtime, never par):
// try 1-step prefixes on the inverse root and on the forward root with
// maxDepth = best-1 and a fixed 500-probe budget per prefix, in fixed
// lexicographic prefix order, early exit on the first verified improvement;
// re-target (best-1) and repeat, at most 3 rounds. If a cube is still
// >= 19 after that, one 2-step inverse-root round @500 probes.
// Why inverse first: on the practice set the inverse 1-step scan found
// i008 19 -> 17 (prefix F, 7th prefix tried, needs >= 500 probes; budgets
// 50/100/200 found nothing), while forward 1-2-step scans at 2000 probes
// found nothing for i008/i009. Every candidate is verified against the kit
// Cube model before adoption. All budgets are probe counts, fixed constants:
// no clock reads, no environment overrides, fully deterministic.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { Cube, moveName } from './cube.mjs';
import { solveCubeM2P, parseSolution, fallbackV1 } from './solver_m2p.mjs';
import { beginBatch, canSpend, charge, getSpent, TWO_STEP_FULL_COST } from './budget.mjs';

const require = createRequire(import.meta.url);
const min2phase = require('./min2phase.js');

const FACES = 'URFDLB';
// A caught value is arbitrary (it can be null/undefined, not only Error):
// never read .message on it directly — a throwing diagnostic inside a
// catch would kill the recovery the catch exists for (GPT harden review).
const errMsg = (e) => (e instanceof Error ? e.message : String(e));
const faceOf = (m) => (m / 3) | 0;
const invMove = (m) => faceOf(m) * 3 + (m % 3 === 1 ? 1 : m % 3 === 0 ? 2 : 0);

const STAGE4 = {
  triggerMoves: 18, // run the cheap 1-step scans only if best >= this
  plen2Moves: 19, // run the 2-step inverse scan only if best >= this
  prefixBudget: 500, // probes per prefix call (measured: i008's hit needs >= 500)
  maxRounds: 3,
};

function invertCube(c) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}

function prefixesOfLen(n) {
  const out = [];
  const rec = (seq) => {
    if (seq.length === n) { out.push(seq.slice()); return; }
    for (let m = 0; m < 18; m++) {
      if (seq.length && faceOf(m) === faceOf(seq[seq.length - 1])) continue;
      seq.push(m); rec(seq); seq.pop();
    }
  };
  rec([]);
  return out;
}
const PREFIX1 = prefixesOfLen(1);
const PREFIX2 = prefixesOfLen(2);

// Try every prefix of length plen on one root (forward or inverse cube).
// Returns the first verified solution shorter than bestLen, or null.
// Fixed prefix order, fixed probe budget: deterministic.
// Direction 1: each prefix call costs `budget` probes from the shared
// batch budget; when it no longer fits after reserving stage 1+2 for the
// cubes still to come, the scan stops and the incumbent is kept.
function scanRoot(cube, rootCube, mode, plen, target, budget, bestLen, cubesLeft) {
  const prefs = plen === 1 ? PREFIX1 : PREFIX2;
  for (const p of prefs) {
    if (!canSpend(budget, cubesLeft)) return null;
    const pc = new Cube(rootCube).apply(p);
    let text;
    const search = new min2phase.Search();
    try {
      text = search.solution(pc.toFacelets(), target - plen, budget, budget, 0);
    } catch {
      text = null;
    } finally {
      charge(search.probe);
    }
    if (typeof text !== 'string' || text.startsWith('Error')) continue;
    const q = parseSolution(text);
    if (q === null) continue;
    const full = mode === 'inverse' ? [...p, ...q].map(invMove).reverse() : [...p, ...q];
    if (full.length >= bestLen) continue;
    if (!new Cube(cube).apply(full).isSolved()) continue;
    return full;
  }
  return null;
}

export function solveCubeD2(cubeTxt, opts = {}) {
  const cubesLeft = opts.cubesLeft ?? 0;
  const cube = Cube.fromFacelets(cubeTxt);
  if (cube === null) throw new Error('cube.txt names no cube');
  let best;
  try {
    best = solveCubeM2P(cubeTxt, { cubesLeft });
  } catch {
    // No verified incumbent: rethrow — the single verified V1 fallback lives
    // in solveCube() (outermost wrapper), so V1 is tried once, verified, and
    // never retried by multiple layers (GPT review §5b).
    throw new Error('route C failed; no verified incumbent');
  }
  if (best === null) throw new Error('route C returned no solution');
  // best.length === 0 is the already-solved input (solveCubeM2P returns []
  // there); 0 moves is the legal answer, not a reason to call V1.
  if (best.length === 0) return [];
  if (best.length < STAGE4.triggerMoves) return best;

  const invRoot = invertCube(cube);
  // Stage 4 must never lose the verified Route C incumbent: any exception
  // escaping the scans (e.g. a malformed solution string reaching apply())
  // returns best as-is instead of falling through to V1 (GPT round-2 review:
  // the old path let such an exception reach solveCube's outer catch, which
  // ran V1 and discarded the incumbent). scanRoot already catches per-prefix
  // search failures; this guards everything else after Route C succeeded.
  try {
    // Rounds of cheap 1-step scans (inverse root first: it is the proven one),
    // re-targeting best-1 after each improvement.
    let improved = true;
    let rounds = 0;
    while (improved && rounds < STAGE4.maxRounds) {
      improved = false;
      rounds++;
      const target = best.length - 1;
      for (const [mode, root] of [['inverse', invRoot], ['forward', cube]]) {
        const hit = scanRoot(cube, root, mode, 1, target, STAGE4.prefixBudget, best.length, cubesLeft);
        if (hit !== null) { best = hit; improved = true; break; }
      }
    }
    // One expensive 2-step inverse round, only for cubes still >= 19.
    // Direction 1: it is the first thing cut — it runs only if its full
    // worst-case cost (270 prefixes x 500 probes) fits the shared budget
    // after reserving stage 1+2 for the cubes still to come.
    if (best.length >= STAGE4.plen2Moves && canSpend(TWO_STEP_FULL_COST, cubesLeft)) {
      const hit = scanRoot(cube, invRoot, 'inverse', 2, best.length - 1, STAGE4.prefixBudget, best.length, cubesLeft);
      if (hit !== null) {
        best = hit;
        const target = best.length - 1;
        for (const [mode, root] of [['inverse', invRoot], ['forward', cube]]) {
          const h2 = scanRoot(cube, root, mode, 1, target, STAGE4.prefixBudget, best.length, cubesLeft);
          if (h2 !== null) { best = h2; break; }
        }
      }
    }
  } catch {
    // keep the verified incumbent (best is at least the Route C answer)
  }
  return best;
}

export function solveCube(cubeTxt, opts = {}) {
  try {
    const moves = solveCubeD2(cubeTxt, opts);
    if (moves) return { moves }; // [] is a legal answer (already-solved input)
  } catch (e) {
    console.error(`D2 solver failed (${errMsg(e)}); falling back to V1`);
  }
  // Single verified V1 fallback for this cube: tried once, verified against
  // the kit Cube model; null means V1 threw or its moves did not verify.
  const fb = fallbackV1(cubeTxt);
  if (fb !== null) return { moves: fb };
  throw new Error('D2 and V1 both failed; no solution for this cube');
}

export function runMain() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  // Record whether eager init succeeded. If it failed, the core tables may
  // be only partially built and lazy init is not guaranteed to repair them
  // (GPT harden review) — so no cube is ever sent through the core in this
  // batch; each readable cube goes straight to the verified V1 fallback.
  let eagerInitOk = false;
  try {
    min2phase.initFull();
    eagerInitOk = true;
  } catch (e) {
    console.error(`initFull failed (${errMsg(e)}); continuing per-cube via verified V1 fallback`);
  }
  const ids = readdirSync(I).sort().filter((id) => {
    try { return statSync(join(I, id)).isDirectory(); } catch { return false; }
  });
  // Direction 1: one shared probe budget for the whole batch (see budget.mjs).
  beginBatch(ids.length);
  ids.forEach((id, idx) => {
    // A missing/unreadable cube.txt must not abort the batch: isolate it to
    // this cube (blank solution, 0 points for that cube) and keep going.
    let moves = null;
    try {
      const cubeTxt = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
      if (eagerInitOk) {
        ({ moves } = solveCube(cubeTxt, { cubesLeft: ids.length - 1 - idx }));
      } else {
        // Eager init failed: core state may be partial — never touch it.
        // fallbackV1 returns null on failure, which the existing output
        // handling below turns into a blank solution for this cube only.
        moves = fallbackV1(cubeTxt);
      }
    } catch (e) {
      console.error(`${id}: ${errMsg(e)}`);
    }
    try {
      mkdirSync(join(O, id), { recursive: true });
      writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
    } catch (e) {
      console.error(`${id}: cannot write solution (${errMsg(e)})`);
    }
  });
  if (process.env.DIRECTION1_DEBUG) {
    console.error(`direction1: total probes spent ${getSpent()}`);
  }
}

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
import { solveCubeM2P, parseSolution } from './solver_m2p.mjs';
import { solveCube as solveCubeV1 } from './solver.mjs';

const require = createRequire(import.meta.url);
const min2phase = require('./min2phase.js');

const FACES = 'URFDLB';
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
function scanRoot(cube, rootCube, mode, plen, target, budget, bestLen) {
  const prefs = plen === 1 ? PREFIX1 : PREFIX2;
  for (const p of prefs) {
    const pc = new Cube(rootCube).apply(p);
    let text;
    try {
      const search = new min2phase.Search();
      text = search.solution(pc.toFacelets(), target - plen, budget, budget, 0);
    } catch {
      continue;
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

export function solveCubeD2(cubeTxt) {
  const cube = Cube.fromFacelets(cubeTxt);
  if (cube === null) throw new Error('cube.txt names no cube');
  let best;
  try {
    best = solveCubeM2P(cubeTxt, {});
  } catch {
    return solveCubeV1(cubeTxt, {}).moves;
  }
  if (!best || best.length === 0) return solveCubeV1(cubeTxt, {}).moves;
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
        const hit = scanRoot(cube, root, mode, 1, target, STAGE4.prefixBudget, best.length);
        if (hit !== null) { best = hit; improved = true; break; }
      }
    }
    // One expensive 2-step inverse round, only for cubes still >= 19.
    if (best.length >= STAGE4.plen2Moves) {
      const hit = scanRoot(cube, invRoot, 'inverse', 2, best.length - 1, STAGE4.prefixBudget, best.length);
      if (hit !== null) {
        best = hit;
        const target = best.length - 1;
        for (const [mode, root] of [['inverse', invRoot], ['forward', cube]]) {
          const h2 = scanRoot(cube, root, mode, 1, target, STAGE4.prefixBudget, best.length);
          if (h2 !== null) { best = h2; break; }
        }
      }
    }
  } catch {
    // keep the verified incumbent (best is at least the Route C answer)
  }
  return best;
}

export function solveCube(cubeTxt) {
  try {
    const moves = solveCubeD2(cubeTxt);
    if (moves && moves.length > 0) return { moves };
  } catch (e) {
    console.error(`D2 solver failed (${e.message}); falling back to V1`);
  }
  return solveCubeV1(cubeTxt, {});
}

export function runMain() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  min2phase.initFull();
  for (const id of readdirSync(I).sort()) {
    let st;
    try {
      st = statSync(join(I, id));
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    const cubeTxt = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    let moves = null;
    try {
      ({ moves } = solveCube(cubeTxt));
    } catch (e) {
      console.error(`${id}: ${e.message}`);
    }
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
  }
}

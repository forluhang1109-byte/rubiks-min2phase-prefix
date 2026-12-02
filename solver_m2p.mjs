// Route C: min2phase.js core (MIT licence option, see NOTICE) + our own
// headroom-driven adaptive refinement (the decision layer).
//
// Why this core: cubejs two-phase (the kit solver) has no symmetry reduction
// and finds ~19-20 move solutions on the practice set. min2phase.js (Chen
// Shuang's two-phase, dual GPLv3/MIT — we use the MIT option) has
// symmetry-reduced pruning tables, phase-1/phase-2 interleaving, pre-move
// conjugate redirect, and built-in three-axis + inverse search, and its budget
// is a probe count (deterministic, never the clock). Measured on the practice
// set: probeMin=10k -> 797,483 in ~7 s; probeMin=100k -> 823,193 in ~63 s
// (over the 60 s wall, so not usable flat).
//
// Why the adaptive layer is ours (not #122's): instead of one flat probeMin,
// we spend probes where the official score has headroom — cheap guarantee
// first, uniform refine to 10k probes, then extra probe rounds only for cubes
// still at >=18 moves (the ones that demonstrably improve with more probes).
// That reproduces the 100k quality in ~23 s instead of ~63 s. All budgets
// are probe counts, never the clock, so two runs write identical bytes.
// If min2phase ever fails a cube, we fall back to the proven V1 solver
// (cubejs + cross-view) for that cube, so 10/10 legal is never at risk.
//
// PROBE SEMANTICS (verified against min2phase.js source, lines 583/621):
// `this.probe` is RESET to 0 at the start of every solution() and next()
// call. Each call's probe allowance is therefore INDEPENDENT (per-call), not
// cumulative. The values below (10k, then 30k/50k/70k/90k) are per-call
// allowances that grow each round, because a later round needs a larger
// single-call budget to find a shorter solution in a fresh search segment.
// A next() with probeMax=1e9 can grind the whole resumed region (minutes)
// when no shorter solution exists there — that hung our first adaptive run.
// Fix: every next() passes probeMax==probeMin, so each call is hard-bounded
// to at most its allowance whether or not a shorter solution is found.
// Actual worst case per cube (break after 2 dry rounds): 100 + 10k + 30k +
// 50k = 90,100 probes. Theoretical max (all 4 rounds + stage-1 cap):
// 10k + 10k + 30k + 50k + 70k + 90k = 260,000 probes.

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { Cube, moveName } from './cube.mjs';
import { solveCube as solveCubeV1 } from './solver.mjs';
import { canSpend, charge, headroom, CRITICAL_HEADROOM } from './budget.mjs';

const require = createRequire(import.meta.url);
const min2phase = require('./min2phase.js');

const FACES = 'URFDLB';
// A caught value is arbitrary (it can be null/undefined, not only Error):
// never read .message on it directly — a throwing diagnostic inside a
// catch would kill the recovery the catch exists for (GPT harden review).
const errMsg = (e) => (e instanceof Error ? e.message : String(e));
let inited = false;
function ensureInit() {
  if (!inited) {
    min2phase.initFull();
    inited = true;
  }
}

/** Parse a min2phase solution string ("U R2 F' ...") to kit move numbers. */
export function parseSolution(text) {
  if (typeof text !== 'string') return null;
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (toks.length === 0) return null;
  const out = [];
  for (const tok of toks) {
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// Fixed configuration (verified 2026-11-30: 823,193 in ~23 s local, 3 runs
// byte-identical). No environment overrides and no clock reads in the
// submitted program, so the search is fully deterministic.

/** Single verified V1 fallback (GPT review §5b): one call site per cube.
// Calls the kit two-phase solver once and returns its moves only if they
// solve the cube under the kit Cube model. Returns null (never throws) if
// V1 throws or its moves do not verify — the caller then isolates the cube
// instead of retrying V1 or writing an unverified answer. */
export function fallbackV1(cubeTxt) {
  let mv;
  try {
    const fb = solveCubeV1(cubeTxt, {});
    // Read fb.moves inside the try: a throwing getter must return null,
    // not escape (the helper's "never throws" contract, GPT harden review).
    mv = fb && fb.moves;
    if (!Array.isArray(mv)) return null;
  } catch {
    return null;
  }
  let cube;
  try {
    cube = Cube.fromFacelets(cubeTxt);
  } catch {
    return null;
  }
  if (cube === null) return null;
  try {
    if (!new Cube(cube).apply(mv).isSolved()) return null;
  } catch {
    return null;
  }
  return mv;
}
const CONFIG = {
  stage1Probes: 100,
  stage1ProbeMax: 10000, // safety cap only; a solution is found within ~100 probes
  stage2Probes: 10000, // per-call allowance for the uniform-refine round
  stage2MinMoves: 17, // refine only if moves >= this
  stage3Step: 20000, // each stage-3 round's allowance grows by this
  stage3Rounds: 4, // max rounds; allowances 30k/50k/70k/90k
  stage3MinMoves: 18, // extra rounds only if moves >= this
};

/** Solve one cube with the adaptive min2phase policy. Returns move numbers.
 * opts.cubesLeft: cubes still to come after this one (for the global probe
 * budget reserve — stage 1+2 of later cubes are never cut). */
export function solveCubeM2P(cubeTxt, opts = {}) {
  const cfg = { ...CONFIG, ...opts };
  const cubesLeft = opts.cubesLeft ?? 0;
  ensureInit();
  const cube = Cube.fromFacelets(cubeTxt);
  if (cube === null) throw new Error('cube.txt names no cube');
  // An already-solved input is a legal 0-move answer: return it instead of
  // sending the empty core solution through V1 (GPT review §5b).
  if (cube.isSolved()) return [];

  const search = new min2phase.Search();
  let best = null;
  const consider = (text) => {
    const mv = parseSolution(text);
    if (mv === null) return false;
    // Verify against the kit cube model before trusting it.
    const check = new Cube(cube).apply(mv);
    if (!check.isSolved()) return false;
    if (best === null || mv.length < best.length) best = mv;
    return true;
  };
  // A refinement call that throws must not discard a verified best: keep
  // the best solution found so far and stop refining this cube.
  // Every call is charged to the global probe budget (actual spend read back
  // from search.probe; a call with probeMin==probeMax spends exactly its
  // allowance unless it exits early on an error).
  let refineFailed = false;
  const refine = (allowance) => {
    if (refineFailed) return;
    try {
      consider(search.next(allowance, allowance, 0));
    } catch {
      // keep best; do not fall through to the V1 fallback below, and never
      // call next() on this search again (GPT review §5c).
      refineFailed = true;
    } finally {
      charge(search.probe);
    }
  };

  // Stage 1 — guarantee: a cheap legal answer. Never cut: the global
  // budget reserve guarantees this always fits (see budget.mjs).
  let stage1Text;
  try {
    stage1Text = search.solution(cubeTxt, 21, cfg.stage1ProbeMax, cfg.stage1Probes, 0);
  } finally {
    charge(search.probe);
  }
  let ok = consider(stage1Text);
  if (!ok || best === null) {
    // No verified incumbent (stage 1 returned Error 7/8, threw, or gave an
    // unverified answer): do NOT call V1 here — the single verified fallback
    // lives in the outermost wrapper (solveCube), so a throwing V1 is tried
    // once, verified, and never retried by multiple layers (GPT review §5b).
    throw new Error('stage 1 failed; no verified incumbent');
  }
  // Stage 2 — uniform refine: one 10k-probe continuation for every
  // not-yet-short cube. probeMax==probeMin bounds the call even if no
  // shorter solution exists in the resumed region.
  if (best.length >= cfg.stage2MinMoves) {
    refine(cfg.stage2Probes);
  }
  // Stage 3 — targeted refine: extra rounds only for long cubes, with
  // growing per-call allowances (30k/50k/70k/90k).
  // Break policy (measured 2026-11-30, test_curve.mjs): i003 is dry on a
  // 30k-probe round but improves 18->16 on a 50k-probe round, while i008/i009
  // are dry through 50k (i009 never improves even at 150k). So one dry round
  // is NOT enough evidence to stop — break only after TWO consecutive dry
  // rounds. That lets i003 reach its 16 while capping the waste on stuck cubes.
  // NOTE: allocation uses only the solution length found so far (observable
  // at runtime), never the practice-set pars — par is not in the input.
  // Direction 1 (global probe budget): a stage-3 round runs only if its
  // allowance fits after reserving stage 1+2 for the cubes still to come.
  // When the discretionary headroom falls below CRITICAL_HEADROOM the stop
  // tightens from 2 dry rounds to 1, leaving probes for Stage 4 and for
  // later cubes. Stage 1 and stage 2 above are never cut.
  let dry = 0;
  for (let round = 0; round < cfg.stage3Rounds; round++) {
    if (best.length < cfg.stage3MinMoves) break;
    if (refineFailed) break; // a refinement exception retires this search (GPT review §5c)
    const allowance = cfg.stage2Probes + (round + 1) * cfg.stage3Step;
    if (!canSpend(allowance, cubesLeft)) break;
    const before = best.length;
    refine(allowance);
    dry = best.length < before ? 0 : dry + 1;
    const dryLimit = headroom(cubesLeft) < CRITICAL_HEADROOM ? 1 : 2;
    if (dry >= dryLimit) break;
  }
  return best;
}

export function solveCube(cubeTxt, opts = {}) {
  try {
    const moves = solveCubeM2P(cubeTxt, opts);
    if (moves) return { moves }; // [] is a legal answer (already-solved input)
  } catch (e) {
    console.error(`min2phase failed (${errMsg(e)}); falling back to V1`);
  }
  const fb = fallbackV1(cubeTxt);
  if (fb !== null) return { moves: fb };
  throw new Error('min2phase and V1 both failed; no solution for this cube');
}

export function runMain() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  ensureInit();
  for (const id of readdirSync(I).sort()) {
    let st;
    try {
      st = statSync(join(I, id));
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    // A missing/unreadable cube.txt or a failed write must not abort the
    // batch: isolate it to this cube (blank solution, 0 points for that
    // cube) and keep going (GPT review §5b).
    let moves = null;
    try {
      const cubeTxt = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
      ({ moves } = solveCube(cubeTxt, {}));
    } catch (e) {
      console.error(`${id}: ${errMsg(e)}`);
    }
    try {
      mkdirSync(join(O, id), { recursive: true });
      writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
    } catch (e) {
      console.error(`${id}: cannot write solution (${errMsg(e)})`);
    }
  }
}

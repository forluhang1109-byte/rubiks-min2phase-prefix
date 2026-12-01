// Policy solver: the kit's two-phase search (twophase.mjs, unchanged) driven by
// our own cross-view budget allocation (see DESIGN.md):
//   Route A — the same cube is solved from 3 axes (UD, FB, RL as the solver's
//     UD axis, via whole-cube rotations in rotate.mjs), because Kociemba's
//     phase-1 subgroup depends on which faces are UD. A cheap first:true pass
//     guarantees a legal answer in every view; the remaining node budget is
//     split across views (equally, or probe-then-concentrate), each view only
//     searching for strictly shorter than the current best.
//   Route B (boundary precise re-search) was implemented, measured and DROPPED:
//     V2 - V1b = 0 over 3 runs (compare_2026-11-30.log); the budgeted search
//     already tightens to best-1 by itself, so a fresh first:true re-run only
//     re-traverses the same search (GPT design screen agreed, expected gain 0).
// All budgets are node counts, never the clock, so two runs write identical bytes.

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';
import { ROT_X, ROT_Z, IDENTITY, viewFacelets, unrotateMove } from './rotate.mjs';

export const VIEWS = [
  { name: 'UD', rot: IDENTITY },
  { name: 'FB', rot: ROT_X },
  { name: 'RL', rot: ROT_Z },
];

// A solution of 14 moves or fewer is provably worth 1,000 points: par is the
// scramble length less 2, scrambles are 16-18 moves, so par is at least 14 and
// min(1, par/moves) is 1 whenever moves <= 14 <= par. No headroom left below 15.
const AT_PAR = 14;

export function solveCube(cubeTxt, opts = {}) {
  const totalNodes = opts.totalNodes ?? 20_000_000;
  if (!Number.isInteger(totalNodes) || totalNodes < 0) {
    throw new Error('totalNodes must be a non-negative integer');
  }
  const views = opts.views ?? VIEWS;
  initTables();
  const viewCubes = views.map((v) => Cube.fromFacelets(viewFacelets(cubeTxt, v.rot)));
  if (viewCubes.some((c) => c === null)) throw new Error('cube.txt names no cube');
  let best = null;
  let bestLen = Infinity;
  let bestView = 0;
  let spent = 0;

  // Stage 1 — guarantee: a first (legal) solution in every view. The per-view
  // cap is sized so the whole cube stays inside its total node budget in every
  // path: 3M per view at the default 20M budget (first solutions on 16-18-move
  // scrambles empirically need at most ~1.2M nodes, so 3M is ~2.5x margin),
  // scaled down to totalNodes/3 for smaller budgets so the cap never exceeds
  // the budget it is meant to enforce. Worst case for the stage is 3 caps.
  // If every capped call failed, one last first:true runs on the identity
  // view with only the nodes left of the total budget — bounded, never
  // uncapped, so a pathological cube can cost at most one cube's budget, never
  // the 60 s wall for the whole set.
  const guaranteePerView = Math.min(3_000_000, Math.floor(totalNodes / views.length));
  for (let vi = 0; vi < views.length; vi++) {
    const r = solve(viewCubes[vi], { maxLength: 22, first: true, nodes: guaranteePerView });
    spent += r.nodes;
    if (r.moves && r.moves.length < bestLen) {
      best = r.moves.map((m) => unrotateMove(m, views[vi].rot));
      bestLen = r.moves.length;
      bestView = vi;
    }
  }
  if (best === null) {
    const r = solve(viewCubes[0], { maxLength: 22, first: true, nodes: Math.max(0, totalNodes - spent) });
    spent += r.nodes;
    if (!r.moves) throw new Error('no solution in any view');
    best = r.moves.map((m) => unrotateMove(m, views[0].rot));
    bestLen = r.moves.length;
    bestView = 0;
  }

  // Stage 2 — improvement: the remaining nodes, split equally across views; each
  // view only searches for strictly shorter than the current best. (A
  // probe-then-concentrate variant was measured too — V3a/V3b, same 684,838 —
  // and dropped: equal split is simpler for the same score.)
  if (bestLen > AT_PAR) {
    const share = Math.floor(Math.max(0, totalNodes - spent) / views.length);
    for (let vi = 0; vi < views.length; vi++) {
      if (bestLen <= AT_PAR) break;
      const r = solve(viewCubes[vi], { maxLength: bestLen - 1, nodes: share });
      spent += r.nodes;
      if (r.moves && r.moves.length < bestLen) {
        best = r.moves.map((m) => unrotateMove(m, views[vi].rot));
        bestLen = r.moves.length;
        bestView = vi;
      }
    }
  }

  return { moves: best, nodes: spent, bestView: views[bestView].name };
}

export function runMain() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  // The budget comes from the environment only as an override; a bad value
  // (non-numeric, negative, non-integer) must never silently disable the
  // node cap — fall back to the default and say so, so a stray variable
  // cannot zero the score.
  const rawBudget = Number(process.env.SOLVER_TOTAL_NODES ?? 20_000_000);
  const budget = Number.isInteger(rawBudget) && rawBudget >= 0
    ? rawBudget
    : 20_000_000;
  if (budget !== rawBudget) {
    console.error(`SOLVER_TOTAL_NODES=${process.env.SOLVER_TOTAL_NODES} is not a non-negative integer; using default 20_000_000`);
  }
  const opts = {
    totalNodes: budget,
    views: process.env.SOLVER_VIEWS === '1' ? VIEWS.slice(0, 1) : VIEWS,
  };
  initTables();
  for (const id of readdirSync(I).sort()) {
    // Only instance directories hold a cube; stray files (e.g. a manifest
    // sitting beside the instances in local test sets) are skipped rather
    // than crashing the run.
    let st;
    try {
      st = statSync(join(I, id));
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    const cubeTxt = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    // A cube that throws still gets an (empty, 0-point) answer file so one bad
    // cube cannot take down the other nine; solveCube's guarantee stage makes
    // this practically unreachable.
    let moves = null;
    try {
      ({ moves } = solveCube(cubeTxt, opts));
    } catch (e) {
      console.error(`${id}: ${e.message}`);
    }
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
  }
}

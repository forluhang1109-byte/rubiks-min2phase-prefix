// Whole-cube rotations, derived from 3D coordinates (no hand-written tables).
// A facelet is identified by (centre position, outward normal): at corners/edges
// several facelets share one centre position, so the position alone does not
// identify a facelet — the normal must rotate with it.
// Facelet index: face order U,R,F,D,L,B; idx = face*9 + row*3 + col, rows/cols as
// seen from outside the face (U's top row adjacent to B, D's top row adjacent to F).
// A rotation is a rigid motion, so it maps facelets to facelets and face turns to
// face turns (clockwise stays clockwise). Conjugation rule: if C' = R(C) and M'
// solves C', then M solves C where each move of face f' in M' becomes the move of
// face R^-1(f') with the same power.

export const FACES = 'URFDLB';

// Outward normal of each face. Axes: x=R, y=U, z=F.
const NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

// 3D centre position of facelet (face, row, col).
function pos(face, row, col) {
  switch (face) {
    case 0: return [col - 1, 1, row - 1]; // U: top row adjacent to B
    case 1: return [1, 1 - row, 1 - col]; // R: col 0 adjacent to F
    case 2: return [col - 1, 1 - row, 1]; // F
    case 3: return [col - 1, -1, 1 - row]; // D: top row adjacent to F
    case 4: return [-1, 1 - row, col - 1]; // L: col 0 adjacent to B
    case 5: return [1 - col, 1 - row, -1]; // B: col 0 adjacent to R
    default: throw new Error('bad face');
  }
}

// (row, col) of the facelet at 3D position p on the given face.
function rowCol(face, [x, y, z]) {
  switch (face) {
    case 0: return [z + 1, x + 1]; // U
    case 1: return [1 - y, 1 - z]; // R
    case 2: return [1 - y, x + 1]; // F
    case 3: return [1 - z, x + 1]; // D
    case 4: return [1 - y, z + 1]; // L
    case 5: return [1 - y, 1 - x]; // B
    default: throw new Error('bad face');
  }
}

function faceOfNormal([x, y, z]) {
  if (y === 1) return 0;
  if (y === -1) return 3;
  if (x === 1) return 1;
  if (x === -1) return 4;
  if (z === 1) return 2;
  if (z === -1) return 5;
  throw new Error('not a face normal');
}

// Right-hand-rule 90-degree rotations: rotX about the R axis (U->F), rotZ about
// the F axis (U->L). Each returns { perm, faceInv } where perm[oldIdx] = newIdx
// (newStr[perm[i]] = oldStr[i]) and faceInv maps a face on the rotated cube back
// to the face on the original cube (R^-1 as a face map).
function makeRotation(fn) {
  const perm = new Array(54);
  for (let f = 0; f < 6; f++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const p2 = fn(...pos(f, r, c));
        const f2 = faceOfNormal(fn(...NORMAL[f]));
        const [r2, c2] = rowCol(f2, p2);
        perm[f * 9 + r * 3 + c] = f2 * 9 + r2 * 3 + c2;
      }
    }
  }
  // Face map R: the face whose normal is R(normal(f)).
  const faceMap = new Array(6);
  for (let f = 0; f < 6; f++) faceMap[f] = faceOfNormal(fn(...NORMAL[f]));
  const faceInv = new Array(6);
  for (let f = 0; f < 6; f++) faceInv[faceMap[f]] = f;
  return { perm, faceMap, faceInv };
}

export const ROT_X = makeRotation((x, y, z) => [x, -z, y]);
export const ROT_Z = makeRotation((x, y, z) => [-y, x, z]);
export const IDENTITY = { perm: Array.from({ length: 54 }, (_, i) => i), faceMap: [0, 1, 2, 3, 4, 5], faceInv: [0, 1, 2, 3, 4, 5] };

export function rotateFacelets(str, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[rot.perm[i]] = str[i];
  return out.join('');
}

// The solver's cubie model keeps centres fixed (U,R,F,D,L,B), so a physically
// rotated cube must also be relabelled: the face that rotation moved to position
// R(f) is renamed R(f). The result is the same cube seen from another angle,
// with a different pair of faces on the solver's UD axis — that is the view
// the two-phase search runs in. (Without relabelling, fromFacelets rejects the
// string: its centres are no longer in solved positions.)
export function viewFacelets(str, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[rot.perm[i]] = FACES[rot.faceMap[FACES.indexOf(str[i])]];
  return out.join('');
}

// Map a move index (0..17, face*3+power as in cube.mjs/twophase.mjs) solved on the
// rotated cube back to the equivalent move index on the original cube.
export function unrotateMove(m, rot) {
  return rot.faceInv[(m / 3) | 0] * 3 + (m % 3);
}

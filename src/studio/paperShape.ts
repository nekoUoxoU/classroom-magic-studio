import type { PaperEdgeStyle } from './types';

/**
 * Procedural parchment outline and noise helpers (pure, no DOM / three.js).
 *
 * Coordinates are millimetres on the sheet at paperSize = 1 (448 x 288 mm): x from the left
 * edge, y from the back edge (the top row of the paper textures). Features scale with the
 * sheet, because the textures do.
 */

export const PAPER_OUTLINE_W_MM = 448;
export const PAPER_OUTLINE_H_MM = 288;
export const PAPER_SHAPE_SEED = 0x51a7e;

// ---------------------------------------------------------------------------
// Seeded value noise
// ---------------------------------------------------------------------------

function hashInt(x: number, y: number, seed: number): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1]. */
export function valueNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hashInt(ix, iy, seed);
  const b = hashInt(ix + 1, iy, seed);
  const c = hashInt(ix, iy + 1, seed);
  const d = hashInt(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Fractal value noise in [0, 1]. Each octave is rotated and offset so the lattice never
 * lines up into a visible grid.
 */
export function fbm2(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = x;
  let py = y;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2(px, py, seed + o * 1013);
    norm += amp;
    const nx = px * 0.8 - py * 0.6;
    const ny = px * 0.6 + py * 0.8;
    px = nx * 2.03 + 17.3;
    py = ny * 2.03 - 9.1;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Deterministic random sequence in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Outline
// ---------------------------------------------------------------------------

/** 0 = back (top of the texture), 1 = right, 2 = front, 3 = left. */
export type PaperSide = 0 | 1 | 2 | 3;

interface EdgeStyleParams {
  base: number; // mm of even wear along every edge
  wobble: number; // mm of slow waviness
  wobbleScale: number; // mm wavelength of the waviness
  fine: number; // mm of fine fibrous jaggedness
  fineScale: number;
  chips: number; // small bites per sheet
  chipDepth: [number, number];
  chipWidth: [number, number];
  jagged: boolean; // torn (V-shaped, ragged) bites instead of rounded wear
  cornerRadius: [number, number];
  cornerCut: number; // mm: one corner broken off diagonally (0 = none)
}

const EDGE_STYLE_PARAMS: Record<PaperEdgeStyle, EdgeStyleParams> = {
  // Natural, lightly worn sheet: soft waviness, a few small nicks, rounded corners.
  normal: {
    base: 0.7, wobble: 1.1, wobbleScale: 34, fine: 0.28, fineScale: 2.2,
    chips: 4, chipDepth: [1.0, 2.6], chipWidth: [4, 11], jagged: false,
    cornerRadius: [2.5, 7], cornerCut: 0,
  },
  // Hand-made deckle: fuzzy, fibrous rim.
  deckle: {
    base: 1.2, wobble: 0.9, wobbleScale: 22, fine: 0.9, fineScale: 0.8,
    chips: 3, chipDepth: [0.8, 2.0], chipWidth: [3, 8], jagged: false,
    cornerRadius: [3, 8], cornerCut: 0,
  },
  // Old torn paper: deeper ragged bites and one corner torn away.
  torn: {
    base: 1.0, wobble: 1.6, wobbleScale: 28, fine: 0.6, fineScale: 1.6,
    chips: 9, chipDepth: [2.5, 7.5], chipWidth: [6, 24], jagged: true,
    cornerRadius: [2, 5], cornerCut: 13,
  },
  // Burnt rim: scalloped, shrunken edge with burnt-away bites.
  charred: {
    base: 1.8, wobble: 2.3, wobbleScale: 18, fine: 0.5, fineScale: 1.4,
    chips: 6, chipDepth: [2.0, 6.0], chipWidth: [10, 30], jagged: false,
    cornerRadius: [4, 10], cornerCut: 0,
  },
};

interface Chip {
  side: PaperSide;
  center: number;
  halfWidth: number;
  depth: number;
}

export interface PaperOutline {
  readonly style: PaperEdgeStyle;
  /** Inward offset (mm, >= 0) of the edge on `side` at position t (mm along that side). */
  insetMm(side: PaperSide, t: number): number;
  /** Signed distance (mm) to the outline: > 0 inside the sheet, < 0 outside. */
  signedDistanceMm(x: number, y: number): number;
  /** Same as signedDistanceMm with the four side insets already known (fast path for rasterising). */
  signedDistanceFromInsets(
    x: number,
    y: number,
    insetBack: number,
    insetRight: number,
    insetFront: number,
    insetLeft: number,
  ): number;
}

function sideLength(side: PaperSide): number {
  return side === 0 || side === 2 ? PAPER_OUTLINE_W_MM : PAPER_OUTLINE_H_MM;
}

/**
 * Builds a deterministic irregular outline for an edge style: no edge is a straight line,
 * wear and nicks vary along the perimeter, and the corners are individually rounded (or,
 * for torn paper, one is broken off). The insets stay small (a few mm, at most ~2 cm for a
 * torn corner) so the sheet always keeps almost all of its area.
 */
export function createPaperOutline(
  style: PaperEdgeStyle,
  seed: number = PAPER_SHAPE_SEED,
): PaperOutline {
  const p = EDGE_STYLE_PARAMS[style] ?? EDGE_STYLE_PARAMS.normal;
  const rand = seededRandom(seed ^ (style.length * 7919));

  const chips: Chip[] = [];
  for (let i = 0; i < p.chips; i++) {
    const side = Math.floor(rand() * 4) as PaperSide;
    const len = sideLength(side);
    const halfWidth = (p.chipWidth[0] + rand() * (p.chipWidth[1] - p.chipWidth[0])) / 2;
    // keep bites away from the corners (corners have their own shaping)
    const center = 18 + halfWidth + rand() * (len - 36 - halfWidth * 2);
    const depth = p.chipDepth[0] + rand() * (p.chipDepth[1] - p.chipDepth[0]);
    chips.push({ side, center, halfWidth, depth });
  }

  // corners: 0 = back-left, 1 = back-right, 2 = front-right, 3 = front-left
  const cornerRadius = [0, 1, 2, 3].map(
    () => p.cornerRadius[0] + rand() * (p.cornerRadius[1] - p.cornerRadius[0]),
  );
  // one corner a little more worn than the others
  const wornCorner = Math.floor(rand() * 4);
  cornerRadius[wornCorner] *= 1.6;
  const cutCorner = p.cornerCut > 0 ? Math.floor(rand() * 4) : -1;
  const cutDepth = p.cornerCut * (0.8 + rand() * 0.4);
  const sideSeed = [0, 1, 2, 3].map(() => Math.floor(rand() * 1e6));

  const insetMm = (side: PaperSide, t: number): number => {
    const s = sideSeed[side];
    const wobble = (valueNoise2(t / p.wobbleScale, 0.37, s) - 0.5) * 2 * p.wobble;
    const slow = (valueNoise2(t / (p.wobbleScale * 3.1), 4.1, s + 11) - 0.5) * 2 * p.wobble * 0.8;
    const fine =
      (valueNoise2(t / p.fineScale, 1.7, s + 23) * 0.65 +
        valueNoise2(t / (p.fineScale * 0.37), 7.3, s + 29) * 0.35) *
      p.fine;
    let inset = p.base + Math.abs(wobble * 0.7 + slow) + fine;
    for (const c of chips) {
      if (c.side !== side) continue;
      const u = (t - c.center) / c.halfWidth;
      if (u <= -1 || u >= 1) continue;
      let profile: number;
      if (p.jagged) {
        const rag = 0.7 + 0.3 * valueNoise2(t / 1.3, 3.3, s + 41);
        profile = Math.pow(1 - Math.abs(u), 0.75) * rag;
      } else {
        profile = Math.sqrt(1 - u * u);
      }
      inset = Math.max(inset, p.base + c.depth * profile + fine * 0.6);
    }
    return Math.max(0, inset);
  };

  const signedDistanceFromInsets = (
    x: number,
    y: number,
    insetBack: number,
    insetRight: number,
    insetFront: number,
    insetLeft: number,
  ): number => {
    const dL = x - insetLeft;
    const dR = PAPER_OUTLINE_W_MM - x - insetRight;
    const dT = y - insetBack;
    const dB = PAPER_OUTLINE_H_MM - y - insetFront;
    let d = Math.min(dL, dR, dT, dB);
    const pairs: Array<[number, number]> = [
      [dL, dT],
      [dR, dT],
      [dR, dB],
      [dL, dB],
    ];
    for (let k = 0; k < 4; k++) {
      const [a, b] = pairs[k];
      const r = cornerRadius[k];
      if (a < r && b < r) d = Math.min(d, r - Math.hypot(r - a, r - b));
      if (k === cutCorner) {
        const rough = (valueNoise2((a - b) / 2.1, 5.5, seed + 77) - 0.5) * 2.2;
        d = Math.min(d, (a + b) / Math.SQRT2 - cutDepth + rough);
      }
    }
    return d;
  };

  return {
    style,
    insetMm,
    signedDistanceFromInsets,
    signedDistanceMm(x: number, y: number): number {
      return signedDistanceFromInsets(
        x,
        y,
        insetMm(0, x),
        insetMm(1, y),
        insetMm(2, x),
        insetMm(3, y),
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Mask contour (marching squares)
// ---------------------------------------------------------------------------

/**
 * Iso-line segments of a scalar mask (row-major, w x h) at `iso`, as a flat array
 * [x0, y0, x1, y1, ...] in pixel-centre coordinates (pixel (i, j) is at (i, j)). Values
 * outside the mask count as 0, so every region is closed. Used for the paper side walls.
 */
export function extractMaskContourSegments(
  mask: ArrayLike<number>,
  w: number,
  h: number,
  iso = 0.5,
): Float32Array {
  const out: number[] = [];
  const at = (i: number, j: number): number =>
    i < 0 || j < 0 || i >= w || j >= h ? 0 : mask[j * w + i];

  for (let j = -1; j < h; j++) {
    for (let i = -1; i < w; i++) {
      const v0 = at(i, j);
      const v1 = at(i + 1, j);
      const v2 = at(i + 1, j + 1);
      const v3 = at(i, j + 1);
      const idx = (v0 >= iso ? 1 : 0) | (v1 >= iso ? 2 : 0) | (v2 >= iso ? 4 : 0) | (v3 >= iso ? 8 : 0);
      if (idx === 0 || idx === 15) continue;

      const lerp = (a: number, b: number) => {
        const d = b - a;
        return Math.abs(d) < 1e-9 ? 0.5 : (iso - a) / d;
      };
      // edge points: 0 top (v0-v1), 1 right (v1-v2), 2 bottom (v3-v2), 3 left (v0-v3)
      const ex = (e: number): [number, number] => {
        switch (e) {
          case 0:
            return [i + lerp(v0, v1), j];
          case 1:
            return [i + 1, j + lerp(v1, v2)];
          case 2:
            return [i + lerp(v3, v2), j + 1];
          default:
            return [i, j + lerp(v0, v3)];
        }
      };
      const seg = (a: number, b: number) => {
        const p = ex(a);
        const q = ex(b);
        out.push(p[0], p[1], q[0], q[1]);
      };
      const centerIn = (v0 + v1 + v2 + v3) / 4 >= iso;
      switch (idx) {
        case 1: seg(3, 0); break;
        case 2: seg(0, 1); break;
        case 3: seg(3, 1); break;
        case 4: seg(1, 2); break;
        case 5:
          if (centerIn) { seg(0, 1); seg(2, 3); } else { seg(3, 0); seg(1, 2); }
          break;
        case 6: seg(0, 2); break;
        case 7: seg(3, 2); break;
        case 8: seg(2, 3); break;
        case 9: seg(0, 2); break;
        case 10:
          if (centerIn) { seg(3, 0); seg(1, 2); } else { seg(0, 1); seg(2, 3); }
          break;
        case 11: seg(1, 2); break;
        case 12: seg(1, 3); break;
        case 13: seg(0, 1); break;
        case 14: seg(3, 0); break;
      }
    }
  }
  return new Float32Array(out);
}

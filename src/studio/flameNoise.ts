/**
 * Shared candle-flame noise model (TypeScript side).
 *
 * The same functions exist in GLSL (src/three/flameNoiseGlsl.ts, generated from the
 * constants below) so the flame shape on the GPU and the PointLight / halo on the CPU
 * are driven by one source of motion:
 *
 * - Lattice hashing uses 32-bit integer arithmetic, so TS and GLSL pick identical
 *   gradients; only float rounding differs (~1e-6).
 * - `flameSpineOffset` is the flame's centre line. Its noise coordinate is advected
 *   upward (u = h * SPINE_FREQ - t * RISE), so a disturbance born at the wick travels
 *   to the tip instead of the whole flame leaning as one rigid stick.
 * - Nothing here is periodic: every signal is fractal gradient noise.
 */

/** Height (normalized 0..1) at which the light samples the spine for its tilt. */
export const FLAME_LIGHT_SAMPLE_HEIGHT = 0.6;
/**
 * Light tilt = spine offset at FLAME_LIGHT_SAMPLE_HEIGHT * gain, and light flicker =
 * (0.75 * breath + 0.45 * flutter) * gain. The gains keep the RMS of the previous
 * sine-based tilt (~2.2 mm) and flicker (~0.048) so lighting strength is unchanged.
 */
export const FLAME_LIGHT_TILT_GAIN = 1.55;
export const FLAME_LIGHT_FLICKER_GAIN = 0.255;

export const FLAME_NOISE = {
  /** Spine: spatial frequency along the flame height (noise units per flame height). */
  SPINE_FREQ: 1.6,
  /** Spine: upward advection speed (noise units per second at flickerSpeed 1). */
  SPINE_RISE: 0.75,
  /** Spine: slow evolution of the pattern itself (second noise axis, per second). */
  SPINE_EVOLVE: 0.2,
  /** Spine: lateral amplitude at the tip (metres, before flameScale). */
  SPINE_AMP: 0.011,
  /** Spine: amplitude growth exponent with height (root stays anchored). */
  SPINE_POW: 1.7,
  /** Spine: fractal octaves (few, so the sway stays slow and large rather than jittery). */
  SPINE_OCTAVES: 2,
  /** Slow whole-flame draft lean (metres at the tip) and its speed. */
  DRAFT_AMP: 0.0078,
  DRAFT_SPEED: 0.12,
  DRAFT_POW: 2.0,
  /** Breathing (height stretch / brightness), per second. */
  BREATH_SPEED: 0.6,
  /** Fast brightness flutter, per second. */
  FLUTTER_SPEED: 2.3,
} as const;

/** lowbias32 integer hash (Chris Wellons). Mirrors flameHashU32 in GLSL. */
export function hashU32(x: number): number {
  x >>>= 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

function latticeHash(ix: number, iy: number, seed: number): number {
  return hashU32((ix >>> 0) ^ hashU32(((iy >>> 0) ^ hashU32(seed >>> 0)) >>> 0));
}

/** 2D gradient (Perlin-style) noise in about [-1, 1]. Mirrors flameNoise2 in GLSL. */
export function gradientNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const grad = (cx: number, cy: number, dx: number, dy: number): number => {
    // 24-bit angle so float(uint) is exact on the GPU as well
    const a = (latticeHash(cx, cy, seed) >>> 8) * (6.283185307179586 / 16777216);
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const n00 = grad(ix, iy, fx, fy);
  const n10 = grad(ix + 1, iy, fx - 1, fy);
  const n01 = grad(ix, iy + 1, fx, fy - 1);
  const n11 = grad(ix + 1, iy + 1, fx - 1, fy - 1);
  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return (nx0 + (nx1 - nx0) * uy) * 1.4142135;
}

/** Fractal sum of gradientNoise2, normalized to about [-1, 1]. Mirrors flameFbm2. */
export function fbm2(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let fx = x;
  let fy = y;
  for (let o = 0; o < octaves; o++) {
    sum += gradientNoise2(fx, fy, seed + o * 1013) * amp;
    norm += amp;
    amp *= 0.5;
    fx = fx * 2.03 + 17.31;
    fy = fy * 2.03 - 9.17;
  }
  return sum / norm;
}

export interface FlameSpineOffset {
  x: number;
  z: number;
}

/**
 * Lateral centre-line offset (metres, before flameScale) at normalized height h
 * for animation time t (= elapsed seconds * flickerSpeed). Root offset is 0.
 * Mirrors flameSpineOffset in GLSL.
 */
export function flameSpineOffset(
  h: number,
  t: number,
  seed: number,
  out: FlameSpineOffset = { x: 0, z: 0 },
): FlameSpineOffset {
  const N = FLAME_NOISE;
  const hc = Math.min(1, Math.max(0, h));
  const u = hc * N.SPINE_FREQ - t * N.SPINE_RISE;
  const v = t * N.SPINE_EVOLVE;
  const amp = N.SPINE_AMP * Math.pow(hc, N.SPINE_POW);
  const draft = N.DRAFT_AMP * Math.pow(hc, N.DRAFT_POW);
  const s = seed * 4;
  out.x =
    fbm2(u, v, s + 1, N.SPINE_OCTAVES) * amp + fbm2(t * N.DRAFT_SPEED, 0.5, s + 3, 2) * draft;
  out.z =
    fbm2(u + 31.7, v - 12.9, s + 2, N.SPINE_OCTAVES) * amp * 0.85 +
    fbm2(t * N.DRAFT_SPEED, 7.5, s + 4, 2) * draft * 0.8;
  return out;
}

/** Slow breathing in about [-1, 1] (flame height and brightness). Mirrors flameBreath. */
export function flameBreath(t: number, seed: number): number {
  return fbm2(t * FLAME_NOISE.BREATH_SPEED, 3.7, seed * 4 + 5, 3);
}

/** Faster brightness flutter in about [-1, 1]. Mirrors flameFlutter. */
export function flameFlutter(t: number, seed: number): number {
  return fbm2(t * FLAME_NOISE.FLUTTER_SPEED, 11.3, seed * 4 + 6, 2);
}

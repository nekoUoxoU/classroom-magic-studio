import { clamp } from './presets';

/**
 * "発動" effect: a warm flash at the circle centre and a burst of embers (火の粉), triggered
 * only by the button. Runtime only (never saved in StudioState), so it changes no setting,
 * the burn / appear progress or the spin.
 *
 * Embers are not falling sparks: thrown outwards from the centre, they lose their speed to
 * the air within a fraction of a second, then drift upwards on the heat, swaying slowly,
 * and fade out over a few seconds. No gravity.
 */

export const FLASH_STRENGTH_MAX = 3;
export const FLASH_DEFAULT_STRENGTH = 1;
export const SPARK_AMOUNT_MAX = 2;
export const SPARK_DEFAULT_AMOUNT = 1;
/** Embers per press at amount 1. */
export const SPARKS_PER_BURST = 72;
/**
 * Hard cap on live embers. When a press would exceed it, the most faded embers are reused
 * first, so mashing never grows memory and never cuts off a bright ember.
 */
export const SPARK_CAPACITY = 320;

/** Flash: quick rise, then a smooth fade. */
export const FLASH_RISE_SEC = 0.06;
export const FLASH_DECAY_SEC = 0.32;
/** After this the flash counts as over (value < ~1 % of its peak). */
export const FLASH_END_SEC = FLASH_RISE_SEC + FLASH_DECAY_SEC * 4.6;

export function sanitizeFlashStrength(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return FLASH_DEFAULT_STRENGTH;
  return clamp(value, 0, FLASH_STRENGTH_MAX);
}

export function sanitizeSparkAmount(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return SPARK_DEFAULT_AMOUNT;
  return clamp(value, 0, SPARK_AMOUNT_MAX);
}

export function computeSparkBurstCount(amount: number | undefined): number {
  return Math.min(SPARK_CAPACITY, Math.round(SPARKS_PER_BURST * sanitizeSparkAmount(amount)));
}

// ---------------------------------------------------------------- flash

export interface FlashState {
  /** Seconds since the last trigger; Infinity = no flash. */
  t: number;
  /** Value at the moment of the trigger (so a re-trigger rises from where it is, no dip). */
  from: number;
  peak: number;
}

export const IDLE_FLASH: FlashState = { t: Number.POSITIVE_INFINITY, from: 0, peak: 0 };

export function evaluateFlash(state: FlashState): number {
  const { t, from, peak } = state;
  if (!(t >= 0) || t >= FLASH_END_SEC) return 0;
  if (t < FLASH_RISE_SEC) {
    const k = t / FLASH_RISE_SEC;
    return from + (peak - from) * k * k * (3 - 2 * k);
  }
  return peak * Math.exp(-(t - FLASH_RISE_SEC) / FLASH_DECAY_SEC);
}

/**
 * New press: a fresh flash to the set strength. Re-triggering while a flash is still bright
 * never adds up: the peak is the larger of the two, capped at FLASH_STRENGTH_MAX.
 */
export function triggerFlash(prev: FlashState, strength: number | undefined): FlashState {
  const current = evaluateFlash(prev);
  const peak = Math.min(FLASH_STRENGTH_MAX, Math.max(sanitizeFlashStrength(strength), current));
  return { t: 0, from: current, peak };
}

export function stepFlash(state: FlashState, dt: number): FlashState {
  if (!(dt > 0) || !Number.isFinite(state.t)) return state;
  const t = state.t + dt;
  return t >= FLASH_END_SEC ? IDLE_FLASH : { ...state, t };
}

// ---------------------------------------------------------------- embers

/** Air drag (1/s): the initial throw dies down in ~0.3-0.5 s. */
export const EMBER_DRAG = 3.2;
/** Upward pull of the heat (m/s²) at birth; fades as the ember cools. */
export const EMBER_BUOYANCY = 0.22;
/** Slow sway: amplitude of the smooth wandering acceleration (m/s²). */
export const EMBER_SWAY = 0.12;
export const EMBER_LIFE_MIN_SEC = 1.6;
export const EMBER_LIFE_MAX_SEC = 4.2;

/** Fixed warm palette (linear RGB): dark red, deep vermilion, vivid red-orange, warm orange. */
export const EMBER_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [0.5, 0.045, 0.012],
  [0.82, 0.13, 0.025],
  [1.0, 0.26, 0.04],
  [1.0, 0.42, 0.09],
];

export interface SparkPool {
  readonly capacity: number;
  readonly pos: Float32Array; // xyz (m, ritual props group frame)
  readonly vel: Float32Array; // xyz (m/s)
  readonly age: Float32Array; // s
  readonly life: Float32Array; // s; 0 = free slot
  readonly seed: Float32Array; // 0..1: shape / sway phase
  /** Per ember: length (m), width (m), brightness, buoyancy factor. */
  readonly shape: Float32Array; // 4 per ember
  readonly color: Float32Array; // rgb base colour, 3 per ember
  /** Orientation axis when slow (unit xyz), so a drifting ember keeps a direction. */
  readonly axis: Float32Array;
}

export function createSparkPool(capacity = SPARK_CAPACITY): SparkPool {
  return {
    capacity,
    pos: new Float32Array(capacity * 3),
    vel: new Float32Array(capacity * 3),
    age: new Float32Array(capacity),
    life: new Float32Array(capacity),
    seed: new Float32Array(capacity),
    shape: new Float32Array(capacity * 4),
    color: new Float32Array(capacity * 3),
    axis: new Float32Array(capacity * 3),
  };
}

export function isSparkAlive(pool: SparkPool, i: number): boolean {
  return pool.life[i] > 0 && pool.age[i] < pool.life[i];
}

export function countLiveSparks(pool: SparkPool): number {
  let n = 0;
  for (let i = 0; i < pool.capacity; i++) if (isSparkAlive(pool, i)) n++;
  return n;
}

/** Normalised age 0..1 (1 = gone). */
export function sparkAgeNorm(pool: SparkPool, i: number): number {
  return pool.life[i] > 0 ? Math.min(1, pool.age[i] / pool.life[i]) : 1;
}

/** Slots to write `n` embers into: free ones first, then the most faded. */
function pickSlots(pool: SparkPool, n: number): number[] {
  const free: number[] = [];
  const used: number[] = [];
  for (let i = 0; i < pool.capacity; i++) (isSparkAlive(pool, i) ? used : free).push(i);
  if (free.length >= n) return free.slice(0, n);
  used.sort((a, b) => sparkAgeNorm(pool, b) - sparkAgeNorm(pool, a));
  return free.concat(used.slice(0, n - free.length));
}

/**
 * Emits `count` embers from around `origin` (within `spreadRadius`): thrown outwards in all
 * horizontal directions and somewhat upwards, each with its own speed, size, brightness,
 * colour, buoyancy and life.
 */
export function emitSparkBurst(
  pool: SparkPool,
  count: number,
  origin: { x: number; y: number; z: number },
  random: () => number = Math.random,
  spreadRadius = 0.012,
): void {
  const n = Math.min(pool.capacity, Math.max(0, Math.floor(count)));
  for (const i of pickSlots(pool, n)) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * spreadRadius;
    pool.pos[i * 3] = origin.x + Math.cos(a) * r;
    pool.pos[i * 3 + 1] = origin.y + random() * 0.004;
    pool.pos[i * 3 + 2] = origin.z + Math.sin(a) * r;
    // Outwards from the centre (with some scatter), mostly flat to slightly rising.
    const dir = a + (random() - 0.5) * 1.2;
    const speed = 0.12 + Math.pow(random(), 1.5) * 0.46;
    const lift = 0.06 + random() * 0.32;
    pool.vel[i * 3] = Math.cos(dir) * speed;
    pool.vel[i * 3 + 1] = lift;
    pool.vel[i * 3 + 2] = Math.sin(dir) * speed;
    pool.age[i] = 0;
    pool.life[i] = EMBER_LIFE_MIN_SEC + Math.pow(random(), 0.8) * (EMBER_LIFE_MAX_SEC - EMBER_LIFE_MIN_SEC);
    pool.seed[i] = random();
    // Shape: most embers small and fine, ~1 in 5 large and bright.
    const big = random() < 0.2;
    const len = big ? 0.013 + random() * 0.014 : 0.0045 + random() * 0.0075;
    const width = (big ? 0.0022 : 0.0012) + random() * 0.0011;
    const bright = (big ? 1.0 : 0.6) + random() * 0.5;
    const buoy = 0.6 + random() * 0.8;
    pool.shape[i * 4] = len;
    pool.shape[i * 4 + 1] = width;
    pool.shape[i * 4 + 2] = bright;
    pool.shape[i * 4 + 3] = buoy;
    // Colour: a mix of the palette (no white / yellow).
    const p = random() * (EMBER_PALETTE.length - 1);
    const k = Math.floor(p);
    const f = p - k;
    const c0 = EMBER_PALETTE[k];
    const c1 = EMBER_PALETTE[Math.min(EMBER_PALETTE.length - 1, k + 1)];
    pool.color[i * 3] = c0[0] + (c1[0] - c0[0]) * f;
    pool.color[i * 3 + 1] = c0[1] + (c1[1] - c0[1]) * f;
    pool.color[i * 3 + 2] = c0[2] + (c1[2] - c0[2]) * f;
    // Drift axis: random 3D direction, leaning upwards.
    const ax = random() * 2 - 1;
    const ay = 0.15 + random() * 0.55;
    const az = random() * 2 - 1;
    const al = Math.hypot(ax, ay, az) || 1;
    pool.axis[i * 3] = ax / al;
    pool.axis[i * 3 + 1] = ay / al;
    pool.axis[i * 3 + 2] = az / al;
  }
}

/**
 * Advances every live ember: air drag slows the throw, the heat lifts it (less as it
 * cools), a smooth per-ember wander makes the path curve. Positions change continuously
 * (no jitter, no jumps). Never below `floorY` (the paper).
 */
export function stepSparks(pool: SparkPool, dt: number, floorY: number): void {
  if (!(dt > 0)) return;
  const h = Math.min(dt, 0.1);
  const drag = Math.exp(-EMBER_DRAG * h);
  for (let i = 0; i < pool.capacity; i++) {
    if (!isSparkAlive(pool, i)) continue;
    pool.age[i] += dt;
    if (pool.age[i] >= pool.life[i]) {
      pool.life[i] = 0;
      continue;
    }
    const o = i * 3;
    const t = pool.age[i];
    const s = pool.seed[i] * 6.2832;
    const cool = 1 - pool.age[i] / pool.life[i];
    // Smooth wander: low-frequency sines with per-ember phase / frequency.
    const wx = Math.sin(t * (1.1 + pool.seed[i]) + s) + 0.5 * Math.sin(t * 2.3 + s * 1.7);
    const wz = Math.cos(t * (0.9 + pool.seed[i] * 0.8) + s * 1.3) + 0.5 * Math.sin(t * 1.9 + s * 0.6);
    const ax = EMBER_SWAY * wx;
    const az = EMBER_SWAY * wz;
    const ay =
      EMBER_BUOYANCY * pool.shape[i * 4 + 3] * (0.35 + 0.65 * cool) +
      EMBER_SWAY * 0.3 * Math.sin(t * 1.5 + s);
    pool.vel[o] = pool.vel[o] * drag + ax * h;
    pool.vel[o + 1] = pool.vel[o + 1] * drag + ay * h;
    pool.vel[o + 2] = pool.vel[o + 2] * drag + az * h;
    pool.pos[o] += pool.vel[o] * h;
    pool.pos[o + 1] += pool.vel[o + 1] * h;
    pool.pos[o + 2] += pool.vel[o + 2] * h;
    if (pool.pos[o + 1] < floorY) {
      pool.pos[o + 1] = floorY;
      if (pool.vel[o + 1] < 0) pool.vel[o + 1] = 0;
    }
  }
}

/**
 * Brightness of an ember at normalised age 0..1: bright soon after birth, then a long,
 * smooth fade to nothing (with a gentle, slow flicker).
 */
export function computeEmberBrightness(ageNorm: number, seed: number, ageSec: number): number {
  const t = clamp(ageNorm, 0, 1);
  const rise = Math.min(1, t / 0.04);
  const fade = Math.pow(1 - t, 1.7);
  const flicker = 0.86 + 0.14 * Math.sin(ageSec * (7 + seed * 5) + seed * 40);
  return rise * fade * flicker;
}

/** Length factor 1 -> 0.55 as the ember cools (it keeps its streak shape to the end). */
export function computeEmberLengthFactor(ageNorm: number): number {
  return 0.55 + 0.45 * (1 - clamp(ageNorm, 0, 1));
}

/** Sum of live ember brightness (for the lingering warm light while they drift). */
export function computeEmberGlowSum(pool: SparkPool): number {
  let sum = 0;
  for (let i = 0; i < pool.capacity; i++) {
    if (!isSparkAlive(pool, i)) continue;
    sum += computeEmberBrightness(sparkAgeNorm(pool, i), pool.seed[i], pool.age[i]) * pool.shape[i * 4 + 2];
  }
  return sum;
}

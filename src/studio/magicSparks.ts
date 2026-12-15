import { clamp } from './presets';

/**
 * "発動" effect: a flash at the circle centre and a burst of sparks, triggered only by the
 * button. Runtime only (never saved in StudioState), so it changes no setting, the burn /
 * appear progress or the spin.
 */

export const FLASH_STRENGTH_MAX = 3;
export const FLASH_DEFAULT_STRENGTH = 1;
export const SPARK_AMOUNT_MAX = 2;
export const SPARK_DEFAULT_AMOUNT = 1;
/** Sparks per press at amount 1. */
export const SPARKS_PER_BURST = 72;
/** Hard cap on live sparks: presses beyond it reuse the oldest slots (ring buffer). */
export const SPARK_CAPACITY = 256;

/** Flash: quick rise, then an exponential fade. */
export const FLASH_RISE_SEC = 0.05;
export const FLASH_DECAY_SEC = 0.28;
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
  if (t < FLASH_RISE_SEC) return from + (peak - from) * (t / FLASH_RISE_SEC);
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

// ---------------------------------------------------------------- sparks

/** Motion: floaty embers (reduced gravity, air drag), landing on the paper. */
export const SPARK_GRAVITY = 4.0; // m/s²
export const SPARK_DRAG = 1.8; // 1/s
export const SPARK_BOUNCE = 0.28;
export const SPARK_LIFE_MIN_SEC = 0.6;
export const SPARK_LIFE_MAX_SEC = 1.4;

export interface SparkPool {
  readonly capacity: number;
  readonly pos: Float32Array; // xyz
  readonly vel: Float32Array; // xyz
  readonly age: Float32Array; // s
  readonly life: Float32Array; // s; 0 = free slot
  readonly seed: Float32Array; // 0..1 (flicker phase)
  /** Next slot to write (oldest first once full). */
  next: number;
}

export function createSparkPool(capacity = SPARK_CAPACITY): SparkPool {
  return {
    capacity,
    pos: new Float32Array(capacity * 3),
    vel: new Float32Array(capacity * 3),
    age: new Float32Array(capacity),
    life: new Float32Array(capacity),
    seed: new Float32Array(capacity),
    next: 0,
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

/**
 * Emits `count` sparks from around `origin` (within `spreadRadius`), in random horizontal
 * directions and mostly upwards. Never more than the capacity: the oldest slots are reused.
 */
export function emitSparkBurst(
  pool: SparkPool,
  count: number,
  origin: { x: number; y: number; z: number },
  random: () => number = Math.random,
  spreadRadius = 0.01,
): void {
  const n = Math.min(pool.capacity, Math.max(0, Math.floor(count)));
  for (let k = 0; k < n; k++) {
    const i = pool.next;
    pool.next = (pool.next + 1) % pool.capacity;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * spreadRadius;
    pool.pos[i * 3] = origin.x + Math.cos(a) * r;
    pool.pos[i * 3 + 1] = origin.y;
    pool.pos[i * 3 + 2] = origin.z + Math.sin(a) * r;
    const dir = random() * Math.PI * 2;
    const horizontal = 0.15 + random() * 0.35;
    pool.vel[i * 3] = Math.cos(dir) * horizontal;
    pool.vel[i * 3 + 1] = 0.45 + random() * 0.8;
    pool.vel[i * 3 + 2] = Math.sin(dir) * horizontal;
    pool.age[i] = 0;
    pool.life[i] = SPARK_LIFE_MIN_SEC + random() * (SPARK_LIFE_MAX_SEC - SPARK_LIFE_MIN_SEC);
    pool.seed[i] = random();
  }
}

/** Advances every live spark: drag, gravity, landing on the paper (floorY), ageing. */
export function stepSparks(pool: SparkPool, dt: number, floorY: number): void {
  if (!(dt > 0)) return;
  const h = Math.min(dt, 0.1); // a stalled frame never throws sparks through the desk
  const dragFactor = Math.exp(-SPARK_DRAG * h);
  for (let i = 0; i < pool.capacity; i++) {
    if (!isSparkAlive(pool, i)) continue;
    pool.age[i] += dt;
    if (pool.age[i] >= pool.life[i]) {
      pool.life[i] = 0;
      continue;
    }
    const o = i * 3;
    pool.vel[o] *= dragFactor;
    pool.vel[o + 2] *= dragFactor;
    pool.vel[o + 1] = pool.vel[o + 1] * dragFactor - SPARK_GRAVITY * h;
    pool.pos[o] += pool.vel[o] * h;
    pool.pos[o + 1] += pool.vel[o + 1] * h;
    pool.pos[o + 2] += pool.vel[o + 2] * h;
    if (pool.pos[o + 1] < floorY) {
      pool.pos[o + 1] = floorY;
      pool.vel[o + 1] = Math.abs(pool.vel[o + 1]) * SPARK_BOUNCE;
      pool.vel[o] *= 0.5;
      pool.vel[o + 2] *= 0.5;
    }
  }
}

/**
 * Spark colour (linear RGB, HDR so the bloom picks it up) at normalised age 0..1: white-hot
 * -> the circle's glow colour -> dark ember, fading out, with a small flicker.
 */
export function computeSparkColor(
  ageNorm: number,
  seed: number,
  glow: { r: number; g: number; b: number },
  out: { r: number; g: number; b: number },
): void {
  const t = clamp(ageNorm, 0, 1);
  let r: number;
  let g: number;
  let b: number;
  if (t < 0.15) {
    const k = t / 0.15;
    r = 1.0 + (glow.r - 1.0) * k;
    g = 0.92 + (glow.g - 0.92) * k;
    b = 0.7 + (glow.b - 0.7) * k;
  } else {
    const k = (t - 0.15) / 0.85;
    r = glow.r + (0.6 - glow.r) * k;
    g = glow.g + (0.12 - glow.g) * k;
    b = glow.b + (0.02 - glow.b) * k;
  }
  const fade = Math.pow(1 - t, 1.5);
  const flicker = 0.75 + 0.25 * Math.sin(seed * 50 + t * 40);
  const hdr = 3.2 * fade * flicker;
  out.r = r * hdr;
  out.g = g * hdr;
  out.b = b * hdr;
}

import { clamp } from './presets';
import { sanitizeSparkAmount, type EmberField } from './magicSparks';

/**
 * Fine sparks (繊細な火花): an alternative to the round embers for "発動". Three things make
 * them read as real sparks:
 * - motion: thrown out fast, braked hard by the air, then falling in small arcs and skipping
 *   off the desk (embers only drift);
 * - bursting: like a sparkler (線香花火), a spark can pop in flight into a few thinner ones,
 *   which can pop once more;
 * - cooling: colour and brightness follow one falling temperature, gold -> orange -> deep red.
 * A few cool to slow dust that hangs in the air after the burst.
 *
 * Runtime only, no THREE. All randomness of a spark (its bursts too) comes from its seed, so a
 * step needs no random source and a replayed animation shows the same sparks.
 */

export const FINE_SPARK_CAPACITY = 3000;
/** Sparks thrown per press at amount 1 (before they burst into more). */
export const FINE_SPARKS_PER_BURST = 150;

/** Fall (m/s²), well below real gravity: the scene is small and should feel slowed down. */
export const FINE_SPARK_GRAVITY = 1.5;
export const FINE_SPARK_DRAG = 4.2;
/** Speed kept when a spark skips off the desk (up / along). */
const BOUNCE_UP = 0.38;
const BOUNCE_ALONG = 0.6;

/** Generations: 0 = thrown, 1 and 2 = pieces of a burst. */
const MAX_GENERATION = 2;
const BURST_CHANCE = [0.42, 0.3, 0] as const;

export interface FineSparkPool {
  readonly capacity: number;
  readonly pos: Float32Array; // xyz (m, ritual props group frame)
  readonly vel: Float32Array; // xyz (m/s)
  readonly acc: Float32Array; // xyz (m/s²): bends the drawn trail
  readonly age: Float32Array; // s; negative = not born yet
  readonly life: Float32Array; // s; 0 = free slot
  readonly seed: Float32Array; // 0..1
  /** Per spark: core width (m), heat at birth (0..1), drag (1/s), age at which it bursts (s; 0 = never). */
  readonly shape: Float32Array;
  /** Per spark: generation, dust (1 = slow dust), age of its last skip or birth (the trail starts there), unused. */
  readonly kind: Float32Array;
}

export function createFineSparkPool(capacity = FINE_SPARK_CAPACITY): FineSparkPool {
  return {
    capacity,
    pos: new Float32Array(capacity * 3),
    vel: new Float32Array(capacity * 3),
    acc: new Float32Array(capacity * 3),
    age: new Float32Array(capacity),
    life: new Float32Array(capacity),
    seed: new Float32Array(capacity),
    shape: new Float32Array(capacity * 4),
    kind: new Float32Array(capacity * 4),
  };
}

/** The arrays that hold a pool's whole state (to copy and restore it). */
export function fineSparkArrays(p: FineSparkPool): Float32Array[] {
  return [p.pos, p.vel, p.acc, p.age, p.life, p.seed, p.shape, p.kind];
}

export function computeFineSparkCount(amount: number | undefined): number {
  return Math.round(FINE_SPARKS_PER_BURST * sanitizeSparkAmount(amount));
}

export function isFineSparkAlive(p: FineSparkPool, i: number): boolean {
  return p.life[i] > 0 && p.age[i] < p.life[i];
}

export function countLiveFineSparks(p: FineSparkPool): number {
  let n = 0;
  for (let i = 0; i < p.capacity; i++) if (isFineSparkAlive(p, i)) n++;
  return n;
}

/** Small deterministic random source (mulberry32) from a 0..1 seed. */
function seededRandom(seed: number): () => number {
  let s = Math.floor(seed * 4294967296) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeSpark(
  p: FineSparkPool,
  i: number,
  s: {
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    age: number; life: number; seed: number;
    width: number; heat: number; drag: number;
    generation: number; dust: boolean;
  },
  random: () => number,
): void {
  p.pos.set([s.x, s.y, s.z], i * 3);
  p.vel.set([s.vx, s.vy, s.vz], i * 3);
  p.acc.fill(0, i * 3, i * 3 + 3);
  p.age[i] = s.age;
  p.life[i] = s.life;
  p.seed[i] = s.seed;
  const bursts = !s.dust && random() < BURST_CHANCE[s.generation];
  p.shape.set([s.width, s.heat, s.drag, bursts ? s.life * (0.3 + random() * 0.4) : 0], i * 4);
  p.kind.set([s.generation, s.dust ? 1 : 0, 0, 0], i * 4);
}

/** Next free slot from `from` on, or -1. */
function nextFree(p: FineSparkPool, from: number): number {
  for (let i = from; i < p.capacity; i++) if (!isFineSparkAlive(p, i)) return i;
  return -1;
}

/**
 * Throws `count` sparks from around `origin` (within `spreadRadius`), births spread over
 * `stagger` seconds. When the pool is full the rest are dropped.
 */
export function emitFineSparks(
  p: FineSparkPool,
  count: number,
  origin: { x: number; y: number; z: number },
  random: () => number,
  spreadRadius: number,
  stagger: number,
): void {
  let slot = -1;
  for (let k = 0; k < count; k++) {
    slot = nextFree(p, slot + 1);
    if (slot < 0) return;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * spreadRadius;
    const dir = a + (random() - 0.5) * 1.1;
    const dust = random() < 0.24;
    // Many slow, few fast; the fast ones leave flatter, the slow ones pop upwards.
    const fast = Math.pow(random(), 1.7);
    const speed = dust ? 0.15 + random() * 0.45 : 0.38 + fast * 0.95;
    const rise = dust ? 0.7 + random() * 0.6 : 0.35 + random() * (1.05 - 0.4 * fast);
    // Mostly hair-thin; about 1 in 12 is a thick, hot one that leads the burst.
    const lead = !dust && random() < 0.085;
    const width = lead ? 0.0011 + random() * 0.0005 : 0.00045 + Math.pow(random(), 2) * 0.0006;
    writeSpark(
      p,
      slot,
      {
        x: origin.x + Math.cos(a) * r,
        y: origin.y + 0.001,
        z: origin.z + Math.sin(a) * r,
        vx: Math.cos(dir) * Math.cos(rise) * speed,
        vy: Math.sin(rise) * speed,
        vz: Math.sin(dir) * Math.cos(rise) * speed,
        age: -random() * stagger,
        life: dust ? 1.3 + random() * 1.5 : 0.5 + random() * 0.75 + (lead ? 0.2 : 0),
        seed: random(),
        width: dust ? 0.0006 + random() * 0.0005 : width,
        heat: dust ? 0.6 + random() * 0.25 : lead ? 1 : 0.68 + random() * 0.3,
        drag: FINE_SPARK_DRAG * (0.8 + random() * 0.5),
        generation: 0,
        dust,
      },
      random,
    );
  }
}

/** A spark pops: 3 - 6 thinner, shorter-lived pieces fly apart from where it is. */
function burst(p: FineSparkPool, i: number): void {
  const random = seededRandom(p.seed[i]);
  const generation = p.kind[i * 4] + 1;
  const heat = fineSparkTemperature(p, i);
  const pieces = 3 + Math.floor(random() * 4);
  let slot = -1;
  for (let k = 0; k < pieces; k++) {
    slot = nextFree(p, slot + 1);
    if (slot < 0) break;
    // Even over the sphere, plus part of the parent's own motion.
    const a = random() * Math.PI * 2;
    const y = random() * 2 - 1;
    const h = Math.sqrt(1 - y * y);
    const speed = (0.28 + random() * 0.42) / generation;
    writeSpark(
      p,
      slot,
      {
        x: p.pos[i * 3],
        y: p.pos[i * 3 + 1],
        z: p.pos[i * 3 + 2],
        vx: p.vel[i * 3] * 0.45 + Math.cos(a) * h * speed,
        vy: p.vel[i * 3 + 1] * 0.45 + y * speed,
        vz: p.vel[i * 3 + 2] * 0.45 + Math.sin(a) * h * speed,
        age: 0,
        life: 0.2 + random() * 0.32,
        seed: random(),
        width: Math.max(0.0003, p.shape[i * 4] * 0.62),
        // The break bares a hot inside: a burst flares up a little.
        heat: Math.min(1, heat + 0.3),
        drag: FINE_SPARK_DRAG * 1.7,
        generation: Math.min(MAX_GENERATION, generation),
        dust: false,
      },
      random,
    );
  }
  p.life[i] = 0;
}

/** Temperature 0..1 now: hot at birth, falling along a cooling curve to 0 at the end. */
export function fineSparkTemperature(p: FineSparkPool, i: number): number {
  const t = p.life[i] > 0 ? clamp(p.age[i] / p.life[i], 0, 1) : 1;
  return p.shape[i * 4 + 1] * (1 - Math.pow(t, 2));
}

/** Desk top (props frame, centred on 0): sparks skip on it, and fall past its edge. */
export interface SparkDesk {
  halfWidth: number;
  halfDepth: number;
}

export function stepFineSparks(p: FineSparkPool, dt: number, field: EmberField, desk: SparkDesk): void {
  if (!(dt > 0)) return;
  // Sub-steps: bursts and skips stay in place on a slow frame.
  const steps = Math.min(8, Math.ceil(dt / (1 / 60)));
  for (let k = 0; k < steps; k++) stepOnce(p, Math.min(dt, 8 / 60) / steps, field, desk);
}

function stepOnce(p: FineSparkPool, h: number, field: EmberField, desk: SparkDesk): void {
  for (let i = 0; i < p.capacity; i++) {
    if (!isFineSparkAlive(p, i)) continue;
    p.age[i] += h;
    const age = p.age[i];
    if (age < 0) continue;
    if (age >= p.life[i]) {
      p.life[i] = 0;
      continue;
    }
    const popAt = p.shape[i * 4 + 3];
    if (popAt > 0 && age >= popAt) {
      burst(p, i);
      continue;
    }
    const o = i * 3;
    const dust = p.kind[i * 4 + 1] > 0.5;
    const s = p.seed[i] * 6.2832;
    const drag = p.shape[i * 4 + 2];
    const x = p.pos[o];
    const y = p.pos[o + 1];
    const z = p.pos[o + 2];
    // Air eddies shared by neighbours (they depend on place and time), a little per spark.
    const eddy = dust ? 0.5 : 0.7;
    const ax = eddy * (Math.sin(z * 31 + age * 3.1 + s * 0.4) + 0.5 * Math.sin(y * 57 - age * 4.3 + s));
    const ay = eddy * 0.5 * Math.sin(x * 37 + age * 2.7 + s * 0.6) - (dust ? 0.05 : FINE_SPARK_GRAVITY);
    const az = eddy * (Math.cos(x * 31 - age * 2.9 + s * 0.4) + 0.5 * Math.cos(y * 53 + age * 3.7 + s));
    p.acc[o] = ax - p.vel[o] * drag;
    p.acc[o + 1] = ay - p.vel[o + 1] * drag;
    p.acc[o + 2] = az - p.vel[o + 2] * drag;
    const k = Math.exp(-drag * h);
    p.vel[o] = p.vel[o] * k + ax * h;
    p.vel[o + 1] = p.vel[o + 1] * k + ay * h;
    p.vel[o + 2] = p.vel[o + 2] * k + az * h;
    p.pos[o] += p.vel[o] * h;
    p.pos[o + 1] += p.vel[o + 1] * h;
    p.pos[o + 2] += p.vel[o + 2] * h;
    const overDesk = Math.abs(p.pos[o]) <= desk.halfWidth && Math.abs(p.pos[o + 2]) <= desk.halfDepth;
    // Only when it came from above: one that fell past the edge does not jump back up.
    if (overDesk && p.pos[o + 1] < field.floorY && y >= field.floorY - 0.002) {
      p.pos[o + 1] = field.floorY;
      p.vel[o + 1] = Math.abs(p.vel[o + 1]) * BOUNCE_UP;
      p.vel[o] *= BOUNCE_ALONG;
      p.vel[o + 2] *= BOUNCE_ALONG;
      p.kind[i * 4 + 2] = age;
    }
  }
}

/** Brightness now: follows the temperature steeply, with a lively flicker as it dies down. */
export function fineSparkBrightness(p: FineSparkPool, i: number): number {
  const age = p.age[i];
  if (age < 0) return 0;
  const T = fineSparkTemperature(p, i);
  const seed = p.seed[i];
  const dust = p.kind[i * 4 + 1] > 0.5;
  const cool = 1 - T;
  const flicker = 1 - (dust ? 0.5 : 0.35) * cool * (0.5 + 0.5 * Math.sin(age * (26 + seed * 22) + seed * 50));
  return Math.pow(T, 1.35) * flicker * Math.min(1, age / 0.02 + 0.25);
}

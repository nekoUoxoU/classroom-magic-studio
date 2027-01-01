import { clamp } from './presets';
import {
  EMBER_BUOYANCY,
  EMBER_CENTRE_PULL,
  EMBER_DRAG,
  EMBER_FLOAT_HEIGHT_M,
  EMBER_HOVER_HEIGHT_M,
  EMBER_RANGE_RADII,
  EMBER_REFERENCE_RADIUS_M,
  EMBER_SWIRL,
  EMBER_TURBULENCE,
  computeEmberTightness,
  sanitizeSparkAmount,
  type EmberField,
} from './magicSparks';

/**
 * Fine sparks (繊細な火花): an alternative to the round embers for "発動". Three things make
 * them read as real sparks:
 * - motion: thrown out fast, braked hard by the air, then falling in small arcs and skipping
 *   off the desk (embers only drift);
 * - bursting: like a sparkler (線香花火), a spark can pop in flight into a few thinner ones,
 *   which can pop once more;
 * - cooling: colour and brightness follow one falling temperature, gold -> orange -> deep red.
 * A few cool to slow dust that hangs in the air after the burst. A chosen share of them float
 * instead (floatShare): they swirl and drift round the circle for a few seconds, as the round
 * embers do, and still burst and cool on the way.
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
/** Radius (m) that holds nine in ten sparks thrown at reach 1 (measured). */
const DEFAULT_THROW_M = 0.224;

/** How far sparks are thrown compared with the default, from the range the swarm is given. */
export function fineSparkReach(field: Pick<EmberField, 'radius' | 'limit'>): number {
  const { limit = 0 } = field;
  return clamp(limit > 0 ? limit / DEFAULT_THROW_M : field.radius / EMBER_REFERENCE_RADIUS_M, 0.008, 3);
}

/** Speed kept when a spark skips off the desk (up / along). */
const BOUNCE_UP = 0.38;
const BOUNCE_ALONG = 0.6;

/** How a spark moves. */
const MOTION_THROWN = 0;
const MOTION_DUST = 1;
const MOTION_FLOAT = 2;

/** Drawn trail: exposure (s) and longest length (m). Floating sparks are slow: a longer exposure. */
const TRAIL_SEC = 0.022;
const FLOAT_TRAIL_SEC = 0.06;
const TRAIL_MAX_M = 0.02;

/** Share of the fine sparks that float (0 = all thrown, the default; 1 = all float). */
export function sanitizeFineSparkFloat(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return clamp(value, 0, 1);
}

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
  /** Per spark: generation, motion (MOTION_*), age of its last skip or birth (the trail starts there), swirl sign. */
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
    generation: number; motion: number;
  },
  random: () => number,
): void {
  p.pos.set([s.x, s.y, s.z], i * 3);
  p.vel.set([s.vx, s.vy, s.vz], i * 3);
  p.acc.fill(0, i * 3, i * 3 + 3);
  p.age[i] = s.age;
  p.life[i] = s.life;
  p.seed[i] = s.seed;
  const bursts = s.motion !== MOTION_DUST && random() < BURST_CHANCE[s.generation];
  p.shape.set([s.width, s.heat, s.drag, bursts ? s.life * (0.3 + random() * 0.4) : 0], i * 4);
  p.kind.set([s.generation, s.motion, 0, s.seed < 0.8 ? 1 : -1], i * 4);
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
  floatShare = 0,
  /** From fineSparkReach: 1 = the default range. */
  reach = 1,
  lifeScale = 1,
): void {
  // Height changes less than width: wide does not shoot up, narrow is a small fountain.
  const lift = Math.pow(reach, reach < 1 ? 0.7 : 0.5);
  let slot = -1;
  // Every k-th spark by share (not by chance), so even a few sparks keep the set mix.
  const share = sanitizeFineSparkFloat(floatShare);
  for (let k = 0; k < count; k++) {
    slot = nextFree(p, slot + 1);
    if (slot < 0) return;
    if (Math.floor((k + 1) * share) > Math.floor(k * share)) {
      emitFloating(p, slot, origin, random, spreadRadius, stagger, reach, lifeScale);
      continue;
    }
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
        vx: Math.cos(dir) * Math.cos(rise) * speed * reach,
        vy: Math.sin(rise) * speed * lift,
        vz: Math.sin(dir) * Math.cos(rise) * speed * reach,
        age: -random() * stagger,
        life: (dust ? 1.3 + random() * 1.5 : 0.5 + random() * 0.75 + (lead ? 0.2 : 0)) * lifeScale,
        seed: random(),
        width: dust ? 0.0006 + random() * 0.0005 : width,
        heat: dust ? 0.6 + random() * 0.25 : lead ? 1 : 0.68 + random() * 0.3,
        drag: FINE_SPARK_DRAG * (0.8 + random() * 0.5),
        generation: 0,
        motion: dust ? MOTION_DUST : MOTION_THROWN,
      },
      random,
    );
  }
}

/** One floating spark: wells up gently and lives a few seconds, like a round ember. */
function emitFloating(
  p: FineSparkPool,
  slot: number,
  origin: { x: number; y: number; z: number },
  random: () => number,
  spreadRadius: number,
  stagger: number,
  reach: number,
  lifeScale: number,
): void {
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(random()) * spreadRadius;
  const dir = a + (random() - 0.5) * 0.9;
  const speed = (0.08 + Math.pow(random(), 1.4) * 0.3) * reach;
  const lead = random() < 0.085;
  writeSpark(
    p,
    slot,
    {
      x: origin.x + Math.cos(a) * r,
      y: origin.y + 0.001,
      z: origin.z + Math.sin(a) * r,
      vx: Math.cos(dir) * speed,
      vy: (0.02 + random() * 0.15) * Math.min(1, Math.pow(reach, 0.7)),
      vz: Math.sin(dir) * speed,
      age: -random() * stagger,
      life: (1.8 + random() * 2) * lifeScale,
      seed: random(),
      width: lead ? 0.0011 + random() * 0.0005 : 0.0005 + Math.pow(random(), 2) * 0.0006,
      heat: lead ? 1 : 0.68 + random() * 0.3,
      drag: EMBER_DRAG,
      generation: 0,
      motion: MOTION_FLOAT,
    },
    random,
  );
}

/** A spark pops: 3 - 6 thinner, shorter-lived pieces fly apart from where it is. */
function burst(p: FineSparkPool, i: number, reach: number, lifeScale: number): void {
  const random = seededRandom(p.seed[i]);
  const generation = p.kind[i * 4] + 1;
  const heat = fineSparkTemperature(p, i);
  // Pieces of a floating spark pop more softly and float on.
  const floating = p.kind[i * 4 + 1] === MOTION_FLOAT;
  const pieces = 3 + Math.floor(random() * 4);
  let slot = -1;
  for (let k = 0; k < pieces; k++) {
    slot = nextFree(p, slot + 1);
    if (slot < 0) break;
    // Even over the sphere, plus part of the parent's own motion.
    const a = random() * Math.PI * 2;
    const y = random() * 2 - 1;
    const h = Math.sqrt(1 - y * y);
    const speed = ((0.28 + random() * 0.42) * (floating ? 0.6 : 1) * Math.min(1, reach * 1.5)) / generation;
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
        life: (0.2 + random() * 0.32) * (floating ? 2 : 1) * lifeScale,
        seed: random(),
        width: Math.max(0.0003, p.shape[i * 4] * 0.62),
        // The break bares a hot inside: a burst flares up a little.
        heat: Math.min(1, heat + 0.3),
        drag: FINE_SPARK_DRAG * 1.7,
        generation: Math.min(MAX_GENERATION, generation),
        motion: floating ? MOTION_FLOAT : MOTION_THROWN,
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

export function stepFineSparks(
  p: FineSparkPool,
  dt: number,
  field: EmberField,
  desk: SparkDesk,
  /** For the pieces of a burst. */
  lifeScale = 1,
): void {
  if (!(dt > 0)) return;
  // Sub-steps: bursts and skips stay in place on a slow frame.
  const steps = Math.min(8, Math.ceil(dt / (1 / 60)));
  for (let k = 0; k < steps; k++) stepOnce(p, Math.min(dt, 8 / 60) / steps, field, desk, lifeScale);
}

/** Floating fine sparks move livelier than the round embers: thin ones would look still. */
const FLOAT_LIVELINESS = 1.7;

function stepOnce(p: FineSparkPool, h: number, field: EmberField, desk: SparkDesk, lifeScale: number): void {
  const reach = fineSparkReach(field);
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
      burst(p, i, reach, lifeScale);
      continue;
    }
    const o = i * 3;
    const dust = p.kind[i * 4 + 1] === MOTION_DUST;
    const s = p.seed[i] * 6.2832;
    const drag = p.shape[i * 4 + 2];
    const x = p.pos[o];
    const y = p.pos[o + 1];
    const z = p.pos[o + 2];
    // Air eddies shared by neighbours (they depend on place and time), a little per spark.
    const eddy = (dust ? 0.5 : 0.7) * Math.min(1, reach);
    let ax = eddy * (Math.sin(z * 31 + age * 3.1 + s * 0.4) + 0.5 * Math.sin(y * 57 - age * 4.3 + s));
    let ay = eddy * 0.5 * Math.sin(x * 37 + age * 2.7 + s * 0.6) - (dust ? 0.05 : FINE_SPARK_GRAVITY);
    let az = eddy * (Math.cos(x * 31 - age * 2.9 + s * 0.4) + 0.5 * Math.cos(y * 53 + age * 3.7 + s));
    if (p.kind[i * 4 + 1] === MOTION_FLOAT) {
      // The round embers' dance: swirl round the circle, slow turbulence, a lift that fades
      // as it cools, eased back towards the circle and below the hover height.
      // Kept to a narrow range the same way too (see stepSparks).
      const R = Math.max(0.0015, field.radius);
      const tight = computeEmberTightness(R);
      const push = FLOAT_LIVELINESS * Math.pow(tight, 0.6);
      const pullIn = EMBER_CENTRE_PULL / Math.pow(tight, 0.6);
      const low = Math.pow(tight, 0.7);
      const dx = x - field.x;
      const dz = z - field.z;
      const r = Math.hypot(dx, dz) || 1e-6;
      const height = y - field.floorY;
      const sw = push * EMBER_SWIRL * p.kind[i * 4 + 3] * Math.min(1, r / (R * 0.5));
      const turb = push * EMBER_TURBULENCE;
      const out = Math.max(0, r - R * EMBER_RANGE_RADII) * 30;
      // Each keeps to its own height, so they fill the air over the circle, not one layer.
      const level = low * EMBER_FLOAT_HEIGHT_M * (0.35 + 1.3 * ((p.seed[i] * 13.7) % 1));
      const f = 0.9 + p.seed[i] * 0.8;
      ax = (-dz / r) * sw - dx * pullIn - (dx / r) * out;
      az = (dx / r) * sw - dz * pullIn - (dz / r) * out;
      ax += turb * (Math.sin(age * f + s + z * 9) + 0.5 * Math.sin(age * 2.6 + s * 1.7));
      az += turb * (Math.cos(age * f * 0.9 + s * 1.3 + x * 9) + 0.5 * Math.sin(age * 2.2 + s * 0.6));
      ay =
        FLOAT_LIVELINESS * EMBER_BUOYANCY * (1 - (0.7 * age) / p.life[i]) * (1 - height / level) +
        turb * 0.5 * Math.sin(age * 1.7 + s * 2.1) -
        Math.max(0, height - EMBER_HOVER_HEIGHT_M * low) * 6 +
        Math.max(0, 0.01 * low - height) * 20;
    }
    p.acc[o] = ax - p.vel[o] * drag;
    p.acc[o + 1] = ay - p.vel[o + 1] * drag;
    p.acc[o + 2] = az - p.vel[o + 2] * drag;
    const k = Math.exp(-drag * h);
    p.vel[o] = p.vel[o] * k + ax * h;
    p.vel[o + 1] = p.vel[o + 1] * k + ay * h;
    p.vel[o + 2] = p.vel[o + 2] * k + az * h;
    // A set range holds: near its edge only the outward part of the motion is braked, so a
    // spark that gets there curls round or drops instead of flying on.
    const limit = field.limit ?? 0;
    if (limit > 0) {
      const dx = x - field.x;
      const dz = z - field.z;
      const r = Math.hypot(dx, dz) || 1e-6;
      const out = (p.vel[o] * dx + p.vel[o + 2] * dz) / r;
      const edge = clamp((r / limit - 0.7) / 0.3, 0, 1);
      if (out > 0 && edge > 0) {
        const brake = out * (1 - Math.exp(-60 * edge * h));
        p.vel[o] -= (dx / r) * brake;
        p.vel[o + 2] -= (dz / r) * brake;
      }
    }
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
  const dust = p.kind[i * 4 + 1] === MOTION_DUST;
  const cool = 1 - T;
  const flicker = 1 - (dust ? 0.5 : 0.35) * cool * (0.5 + 0.5 * Math.sin(age * (26 + seed * 22) + seed * 50));
  return Math.pow(T, 1.35) * flicker * Math.min(1, age / 0.02 + 0.25);
}

/** How far back in time (s) the trail drawn behind a spark reaches, at trail setting `scale`. */
export function fineSparkTrailSec(p: FineSparkPool, i: number, scale: number): number {
  const exposure = p.kind[i * 4 + 1] === MOTION_FLOAT ? FLOAT_TRAIL_SEC : TRAIL_SEC;
  const speed = Math.hypot(p.vel[i * 3], p.vel[i * 3 + 1], p.vel[i * 3 + 2]);
  // Never back past the spark's birth or its last skip off the desk.
  const available = Math.max(0, p.age[i] - p.kind[i * 4 + 2]);
  return Math.min(Math.min(exposure, TRAIL_MAX_M / Math.max(speed, 1e-4)) * scale, available);
}

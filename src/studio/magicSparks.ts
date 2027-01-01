import { clamp } from './presets';

/**
 * "発動" effect: a warm flash at the circle centre and a burst of embers (火の粉), triggered
 * only by the button. Runtime only (never saved in StudioState), so it changes no setting,
 * the burn / appear progress or the spin.
 *
 * Embers are soft, round glowing grains, not falling sparks: they well up from the centre,
 * then swirl and drift gently around the circle (no gravity, no flying off upwards), twinkle,
 * and fade out over a few seconds.
 */

export const FLASH_STRENGTH_MAX = 3;
export const FLASH_DEFAULT_STRENGTH = 1;
export const SPARK_AMOUNT_MAX = 5;
export const SPARK_DEFAULT_AMOUNT = 1;
/** Embers per press at amount 1. */
export const SPARKS_PER_BURST = 72;
/**
 * Hard cap on live embers: large enough that pressing again and again keeps the earlier
 * embers (at the default amount ~30 presses within an ember's life, at the maximum ~6).
 * Only beyond that are the most faded embers reused first, so memory never grows.
 */
export const SPARK_CAPACITY = 2400;

/** Flash: quick rise, then a smooth fade. */
export const FLASH_RISE_SEC = 0.12;
export const FLASH_DECAY_SEC = 0.3;
/** After this the flash counts as over (value < ~1 % of its peak). */
export const FLASH_END_SEC = FLASH_RISE_SEC + FLASH_DECAY_SEC * 4.6;

export const FLASH_SIZE_MIN = 0.3;
export const FLASH_SIZE_MAX = 2.5;

/** Flash glow size multiplier (1 = default); missing / invalid -> 1. */
export function sanitizeFlashSize(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return clamp(value, FLASH_SIZE_MIN, FLASH_SIZE_MAX);
}

// Bloom embers (the few tiniest embers that glow past the bloom threshold).
export const BLOOM_EMBER_BRIGHTNESS_MIN = 1;
export const BLOOM_EMBER_BRIGHTNESS_MAX = 15;
export const BLOOM_EMBER_BRIGHTNESS_DEFAULT = 7;
export const BLOOM_EMBER_SHARE_SCALE_MAX = 5;

/** Core brightness of bloom embers, x times a normal ember (1 - 15, default 7). */
export function sanitizeBloomEmberBrightness(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return BLOOM_EMBER_BRIGHTNESS_DEFAULT;
  return clamp(value, BLOOM_EMBER_BRIGHTNESS_MIN, BLOOM_EMBER_BRIGHTNESS_MAX);
}

/** Multiplier on the automatic bloom-ember share (0 - 5, default 1; the share itself tops out at 100%). */
export function sanitizeBloomEmberShareScale(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return clamp(value, 0, BLOOM_EMBER_SHARE_SCALE_MAX);
}

/** Overall ember size multiplier (0.3 - 3, default 1); on screen only, the sim is unchanged. */
export const EMBER_SIZE_MIN = 0.3;
export const EMBER_SIZE_MAX = 3;
export function sanitizeEmberSize(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return clamp(value, EMBER_SIZE_MIN, EMBER_SIZE_MAX);
}

/** Swarm range (radius, cm): 0 = auto (follows the magic circle), else 0.2 - 40 cm. */
export const EMBER_RANGE_CM_MIN = 0.2;
export const EMBER_RANGE_CM_MAX = 40;
export function sanitizeEmberRangeCm(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return clamp(value, EMBER_RANGE_CM_MIN, EMBER_RANGE_CM_MAX);
}

/**
 * Radius (m) the embers roam within: the set range, or (auto) the circle radius x
 * EMBER_RANGE_RADII. Shared by every spark style so one setting moves them all.
 */
export function computeEmberRangeM(rangeCm: number | undefined, circleRadiusM: number): number {
  const cm = sanitizeEmberRangeCm(rangeCm);
  return cm > 0 ? cm / 100 : circleRadiusM * EMBER_RANGE_RADII;
}

/** Field radius (m) the motion is tuned for: the default magic circle's. */
export const EMBER_REFERENCE_RADIUS_M = 0.1296;

/**
 * How narrow the swarm is kept, 1 (the default range or wider: motion unchanged) towards 0.
 * A narrow range needs weaker pushes and a stronger pull to the centre, not only a limit
 * further in: the embers would keep shooting past it.
 */
export function computeEmberTightness(fieldRadiusM: number): number {
  return clamp(fieldRadiusM / EMBER_REFERENCE_RADIUS_M, 0.01, 1);
}

/** Motion-trail length multiplier (0 = none, default 1, up to 2). */
export const EMBER_TRAIL_MAX = 2;
export function sanitizeEmberTrail(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return clamp(value, 0, EMBER_TRAIL_MAX);
}

/** How strongly the ember swarm lights the candle wax (0 = off, default 1, up to 3). */
export const EMBER_CANDLE_GLOW_MAX = 3;
export function sanitizeEmberCandleGlow(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return clamp(value, 0, EMBER_CANDLE_GLOW_MAX);
}

/** Candle-wax glow level 0..1 from the summed live ember brightness (saturates gently). */
export function computeEmberCandleGlowLevel(glowSum: number): number {
  if (!(glowSum > 0)) return 0;
  return 1 - Math.exp(-glowSum / 40);
}

/** Glow (halo) boost of bloom embers that goes with the core brightness: 1.8x at the default 7x. */
export function computeBloomEmberGlowBoost(brightness: number | undefined): number {
  const b = sanitizeBloomEmberBrightness(brightness);
  return 1 + (0.8 * (b - 1)) / (BLOOM_EMBER_BRIGHTNESS_DEFAULT - 1);
}

export function sanitizeFlashStrength(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return FLASH_DEFAULT_STRENGTH;
  return clamp(value, 0, FLASH_STRENGTH_MAX);
}

export function sanitizeSparkAmount(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return SPARK_DEFAULT_AMOUNT;
  return clamp(value, 0, SPARK_AMOUNT_MAX);
}

/** How fast a burst plays, flash and sparks together (1 = default, 0.5 = slow motion). */
export const SPARK_SPEED_MIN = 0.1;
export const SPARK_SPEED_MAX = 3;
export function sanitizeSparkSpeed(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return clamp(value, SPARK_SPEED_MIN, SPARK_SPEED_MAX);
}

/** How long the sparks live, x their usual time (the motion and the flash stay as they are). */
export const SPARK_LIFE_MIN = 0.1;
export const SPARK_LIFE_MAX = 2;
export function sanitizeSparkLife(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return clamp(value, SPARK_LIFE_MIN, SPARK_LIFE_MAX);
}

/** Short-lived sparks also appear faster: otherwise they would be gone before they shine. */
export const sparkOnsetScale = (life: number | undefined): number => Math.min(1, sanitizeSparkLife(life));

export function computeSparkBurstCount(amount: number | undefined): number {
  return Math.min(SPARK_CAPACITY, Math.round(SPARKS_PER_BURST * sanitizeSparkAmount(amount)));
}

/**
 * Share of the tiniest embers that burn hot enough for a touch of bloom: 20 % at the default
 * amount and above, rising to 40 % as the amount goes down to 0 (few embers stay visible).
 */
export function computeHotEmberShare(amount: number | undefined, shareScale?: number): number {
  const k = sanitizeBloomEmberShareScale(shareScale);
  return clamp(computeAutoHotEmberShare(amount) * k, 0, 1);
}

function computeAutoHotEmberShare(amount: number | undefined): number {
  const raw = sanitizeSparkAmount(amount);
  if (raw <= 1) return 0.4 - 0.2 * clamp(raw, 0, 1);
  // Above the default amount the share rises a little again (20% → 28% at the maximum).
  return 0.2 + (0.08 * (clamp(raw, 1, SPARK_AMOUNT_MAX) - 1)) / (SPARK_AMOUNT_MAX - 1);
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

/** Air drag (1/s): soft, so the slow drift keeps going. */
export const EMBER_DRAG = 1.6;
/** Upward pull of the heat (m/s²) at birth; fades as the ember cools. */
export const EMBER_BUOYANCY = 0.12;
/** Swirl around the circle centre (m/s² tangential, at the circle radius). */
export const EMBER_SWIRL = 0.16;
/** Smooth air turbulence (m/s²). */
export const EMBER_TURBULENCE = 0.22;
/** Height above the paper the embers float around (m). */
export const EMBER_FLOAT_HEIGHT_M = 0.06;
/** Embers hover below this height above the paper (m); above it they are eased back down. */
export const EMBER_HOVER_HEIGHT_M = 0.12;
/** Spring towards the circle centre (1/s²), horizontal. */
export const EMBER_CENTRE_PULL = 2.6;
/** Beyond this many circle radii from the centre they are eased back in. */
export const EMBER_RANGE_RADII = 1.15;
export const EMBER_LIFE_MIN_SEC = 2.0;
export const EMBER_LIFE_MAX_SEC = 3.8;

/**
 * Fixed ember colours (linear RGB), chosen by "heat" (0..1, see computeEmberHeat): hot embers
 * (bright, young, near the circle centre) are a saturated amber yellow (never white), cooler
 * ones orange, most red-orange; all cool to deep red as they fade.
 */
export const EMBER_COLOR_YELLOW: readonly [number, number, number] = [1.0, 0.55, 0.085];
export const EMBER_COLOR_ORANGE: readonly [number, number, number] = [1.0, 0.24, 0.036];
export const EMBER_COLOR_RED_ORANGE: readonly [number, number, number] = [1.0, 0.14, 0.026];
/** The outermost embers (negative heat) go towards this deep red. */
export const EMBER_COLOR_DEEP_RED: readonly [number, number, number] = [0.72, 0.035, 0.01];
export const EMBER_COLOR_END: readonly [number, number, number] = [0.45, 0.05, 0.012];
/** Heat of the orange stop (below: towards red-orange, above: towards yellow). */
export const EMBER_HEAT_ORANGE = 0.6;
/** Core ellipse: largest length / width ratio. */
export const EMBER_CORE_ASPECT_MAX = 2.2;

/** Where the embers live: circle centre (x, z), its radius and the paper top (m). */
export interface EmberField {
  x: number;
  z: number;
  radius: number;
  floorY: number;
  /** Set range (m) the sparks must stay within; 0 / missing = auto, no hard limit. */
  limit?: number;
}

export interface SparkPool {
  readonly capacity: number;
  readonly pos: Float32Array; // xyz (m, ritual props group frame)
  readonly vel: Float32Array; // xyz (m/s)
  readonly age: Float32Array; // s
  readonly life: Float32Array; // s; 0 = free slot
  readonly seed: Float32Array; // 0..1: sway / twinkle phase
  /** Per ember: size (diameter, m), unused, brightness, swirl sign (+1 / -1). */
  readonly shape: Float32Array; // 4 per ember
  /** Current colour (rgb), updated every step from the ember's age. */
  readonly color: Float32Array;
  /** Per ember: hue shift (-1..1), colour family pick (0..1), core ellipse aspect (1..max). */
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
 * Emits `count` embers welling up from around `origin` (within `spreadRadius`): gently pushed
 * outwards and up, each with its own size, brightness, colour shade, swirl and life.
 */
export function emitSparkBurst(
  pool: SparkPool,
  count: number,
  origin: { x: number; y: number; z: number },
  random: () => number = Math.random,
  spreadRadius = 0.015,
  /** Births spread over this many seconds (each ember waits a random part of it). */
  stagger = 0,
  /** Faster, shorter-lived embers (streak sparks); default = normal embers. */
  motion: { speedScale: number; lifeScale: number } = { speedScale: 1, lifeScale: 1 },
  /** From computeEmberTightness: 1 = the default range or wider. */
  tightness = 1,
): void {
  const n = Math.min(pool.capacity, Math.max(0, Math.floor(count)));
  for (const i of pickSlots(pool, n)) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * spreadRadius;
    pool.pos[i * 3] = origin.x + Math.cos(a) * r;
    pool.pos[i * 3 + 1] = origin.y + random() * 0.004;
    pool.pos[i * 3 + 2] = origin.z + Math.sin(a) * r;
    const dir = a + (random() - 0.5) * 0.9;
    const speed = (0.04 + Math.pow(random(), 1.4) * 0.16) * motion.speedScale * tightness;
    pool.vel[i * 3] = Math.cos(dir) * speed;
    pool.vel[i * 3 + 1] = (0.03 + random() * 0.1) * Math.sqrt(tightness);
    pool.vel[i * 3 + 2] = Math.sin(dir) * speed;
    pool.age[i] = stagger > 0 ? -random() * stagger : 0;
    pool.life[i] = (EMBER_LIFE_MIN_SEC + random() * (EMBER_LIFE_MAX_SEC - EMBER_LIFE_MIN_SEC)) * motion.lifeScale;
    pool.seed[i] = random();
    // Size: mostly small, ~1 in 10 large.
    const big = random() < 0.1;
    pool.shape[i * 4] = big ? 0.007 + random() * 0.006 : 0.0025 + random() * 0.003;
    pool.shape[i * 4 + 1] = 0;
    pool.shape[i * 4 + 2] = (big ? 0.9 : 0.6) + random() * 0.45;
    pool.shape[i * 4 + 3] = random() < 0.8 ? 1 : -1;
    pool.axis[i * 3] = random() * 2 - 1;
    pool.axis[i * 3 + 1] = random();
    // Core shape: about a third round, the rest ellipses of varied length.
    const e = random();
    pool.axis[i * 3 + 2] = e < 0.35 ? 1 : 1 + (EMBER_CORE_ASPECT_MAX - 1) * Math.pow((e - 0.35) / 0.65, 1.3);
    writeEmberColor(pool, i, computeEmberHeat(0, 0, pool.shape[i * 4 + 2], pool.axis[i * 3 + 1]));
  }
}

const lerp3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  out: Float32Array,
  o: number,
) => {
  out[o] = a[0] + (b[0] - a[0]) * t;
  out[o + 1] = a[1] + (b[1] - a[1]) * t;
  out[o + 2] = a[2] + (b[2] - a[2]) * t;
};

const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/**
 * Heat -1..1 of an ember: high near the circle centre (`radial` = distance / circle radius),
 * for bright embers (`brightness` = its base brightness, 0.6..1.35) and while young
 * (`ageNorm`), plus a small per-ember jitter (`pick` 0..1). Most embers end up cool; the
 * outermost (beyond ~0.6 radii) go negative, towards deep red.
 */
export function computeEmberHeat(radial: number, ageNorm: number, brightness: number, pick: number): number {
  const near = 1 - smooth(0.0, 0.45, radial);
  const bright = 0.55 + 0.45 * clamp((brightness - 0.6) / 0.75, 0, 1);
  const young = 1 - smooth(0.04, 0.32, ageNorm);
  const heat = near * bright * young;
  const outer = smooth(0.6, 1.1, radial);
  return clamp(heat * heat * (1.6 - 0.6 * heat) + (pick - 0.5) * 0.12 - outer, -1, 1);
}

/**
 * Colour at normalised age `t` for an ember of the given heat, with a slight per-ember
 * `shade` (-1..1): red-orange -> orange -> amber yellow by heat, cooling to deep red over
 * the second half of its life.
 */
export function computeEmberColor(t: number, shade: number, heat: number, out: Float32Array, o = 0): void {
  const h = clamp(heat, -1, 1);
  if (h < 0) lerp3(EMBER_COLOR_RED_ORANGE, EMBER_COLOR_DEEP_RED, -h, out, o);
  else if (h < EMBER_HEAT_ORANGE) lerp3(EMBER_COLOR_RED_ORANGE, EMBER_COLOR_ORANGE, h / EMBER_HEAT_ORANGE, out, o);
  else lerp3(EMBER_COLOR_ORANGE, EMBER_COLOR_YELLOW, (h - EMBER_HEAT_ORANGE) / (1 - EMBER_HEAT_ORANGE), out, o);
  const k = clamp((clamp(t, 0, 1) - 0.4) / 0.6, 0, 1);
  const k2 = k * k;
  out[o] += (EMBER_COLOR_END[0] - out[o]) * k2;
  out[o + 1] += (EMBER_COLOR_END[1] - out[o + 1]) * k2;
  out[o + 2] += (EMBER_COLOR_END[2] - out[o + 2]) * k2;
  out[o + 1] = Math.max(0, out[o + 1] * (1 + 0.12 * shade));
}

function writeEmberColor(pool: SparkPool, i: number, heat: number): void {
  computeEmberColor(sparkAgeNorm(pool, i), pool.axis[i * 3], heat, pool.color, i * 3);
}

/**
 * Advances every live ember. Soft drag, a fading lift, a slow swirl around the circle and
 * smooth turbulence make it wander and dance around the circle; past the hover height or the
 * circle's range it is eased back (no hard walls). Continuous motion: no jitter, no jumps.
 */
export function stepSparks(pool: SparkPool, dt: number, field: EmberField): void {
  if (!(dt > 0)) return;
  const h = Math.min(dt, 0.1);
  const drag = Math.exp(-EMBER_DRAG * h);
  const R = Math.max(0.0015, field.radius);
  // Narrow range: pushes down, pull up (so the swarm's size follows the range), and lower.
  const tight = computeEmberTightness(R);
  const push = Math.pow(tight, 0.6);
  const pullIn = EMBER_CENTRE_PULL / Math.pow(tight, 0.6);
  const low = Math.sqrt(tight);
  const range = R * EMBER_RANGE_RADII;
  for (let i = 0; i < pool.capacity; i++) {
    if (!isSparkAlive(pool, i)) continue;
    pool.age[i] += dt;
    // Not born yet (staggered burst): waits where it is, unseen.
    if (pool.age[i] < 0) continue;
    if (pool.age[i] >= pool.life[i]) {
      pool.life[i] = 0;
      continue;
    }
    const o = i * 3;
    const t = pool.age[i];
    const s = pool.seed[i] * 6.2832;
    const cool = 1 - pool.age[i] / pool.life[i];
    const dx = pool.pos[o] - field.x;
    const dz = pool.pos[o + 2] - field.z;
    const r = Math.hypot(dx, dz) || 1e-6;
    const height = pool.pos[o + 1] - field.floorY;
    // Swirl: tangential push around the centre, strongest near the circle radius.
    const sw = push * EMBER_SWIRL * pool.shape[i * 4 + 3] * Math.min(1, r / (R * 0.5));
    let ax = (-dz / r) * sw;
    let az = (dx / r) * sw;
    // Turbulence: slow, smooth, per-ember (sum of low-frequency sines of time and position).
    const f1 = 0.7 + pool.seed[i] * 0.6;
    ax += push * EMBER_TURBULENCE * (Math.sin(t * f1 + s + pool.pos[o + 2] * 9) + 0.5 * Math.sin(t * 1.9 + s * 1.7));
    az += push * EMBER_TURBULENCE * (Math.cos(t * f1 * 0.9 + s * 1.3 + pool.pos[o] * 9) + 0.5 * Math.sin(t * 1.6 + s * 0.6));
    // Gentle pull towards the circle centre: with the swirl, embers orbit and weave over it.
    ax -= dx * pullIn;
    az -= dz * pullIn;
    let ay =
      EMBER_BUOYANCY * (0.3 + 0.7 * cool) * (1 - height / (EMBER_FLOAT_HEIGHT_M * low)) +
      low * EMBER_TURBULENCE * 0.35 * Math.sin(t * 1.3 + s * 2.1);
    // Soft limits: ease back below the hover height and inside the circle's range.
    if (height > EMBER_HOVER_HEIGHT_M * low) ay -= (height - EMBER_HOVER_HEIGHT_M * low) * 6;
    if (height < 0.01 * low) ay += (0.01 * low - height) * 20;
    if (r > range) {
      const pull = (r - range) * 30;
      ax -= (dx / r) * pull;
      az -= (dz / r) * pull;
    }
    pool.vel[o] = pool.vel[o] * drag + ax * h;
    pool.vel[o + 1] = pool.vel[o + 1] * drag + ay * h;
    pool.vel[o + 2] = pool.vel[o + 2] * drag + az * h;
    pool.pos[o] += pool.vel[o] * h;
    pool.pos[o + 1] += pool.vel[o + 1] * h;
    pool.pos[o + 2] += pool.vel[o + 2] * h;
    if (pool.pos[o + 1] < field.floorY) {
      pool.pos[o + 1] = field.floorY;
      if (pool.vel[o + 1] < 0) pool.vel[o + 1] = 0;
    }
    const rNow = Math.hypot(pool.pos[o] - field.x, pool.pos[o + 2] - field.z) / R;
    writeEmberColor(
      pool,
      i,
      computeEmberHeat(rNow, sparkAgeNorm(pool, i), pool.shape[i * 4 + 2], pool.axis[i * 3 + 1]),
    );
  }
}

/**
 * Brightness at normalised age 0..1: soft rise, long smooth fade, and a per-ember twinkle
 * (two slow-ish sines, so it shimmers rather than strobes).
 */
/** Streak sparks fly out faster and burn out sooner (like a short, bright burst). */
export const STREAK_SPARK_MOTION = { speedScale: 1.7, lifeScale: 0.45 } as const;

/** Seconds an ember takes to fade in after its birth. */
export const EMBER_FADE_IN_SEC = 0.3;
/** Embers of one burst are born over this many seconds, not all at once. */
export const EMBER_BIRTH_STAGGER_SEC = 0.35;
/** Embers are born across this share of the circle radius (not in one clump at the centre). */
export const EMBER_BIRTH_SPREAD_RADII = 0.45;

export function computeEmberBrightness(
  ageNorm: number,
  seed: number,
  ageSec: number,
  fadeInSec = EMBER_FADE_IN_SEC,
): number {
  const t = clamp(ageNorm, 0, 1);
  // Fades in gently (no bright start).
  const r = clamp(ageSec / fadeInSec, 0, 1);
  const rise = r * r * (3 - 2 * r);
  const fade = Math.pow(1 - t, 1.3);
  const twinkle =
    0.7 +
    0.18 * Math.sin(ageSec * (5 + seed * 6) + seed * 40) +
    0.12 * Math.sin(ageSec * (11 + seed * 7) + seed * 17);
  return rise * fade * twinkle;
}

/**
 * Brief pop of light right after an ember is born (added to its brightness, on screen only;
 * the lingering room light does not use it): up within 0.025 s, mostly gone by ~0.3 s.
 */
export const EMBER_POP_PEAK = 1.8;
export const EMBER_POP_DECAY_SEC = 0.12;
export function computeEmberPop(ageSec: number): number {
  if (!(ageSec >= 0)) return 0;
  return EMBER_POP_PEAK * Math.min(1, ageSec / 0.025) * Math.exp(-ageSec / EMBER_POP_DECAY_SEC);
}

/** Size factor 1 -> 0.6 as the ember cools. */
export function computeEmberSizeFactor(ageNorm: number): number {
  return 0.6 + 0.4 * (1 - clamp(ageNorm, 0, 1));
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

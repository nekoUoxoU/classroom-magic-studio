import { THUNDER_MIN_GAP_SEC, type ThunderSettings } from './weather';

/**
 * Lightning flash timing. Pure and deterministic (seeded), so it can be tested without a
 * renderer. The engine steps it once per frame and gets one number, the flash level 0..1;
 * it then raises the sky and the existing lights by that amount. No lights, meshes or
 * particles are ever created for the lightning.
 *
 * A strike is 1-4 short flickers. Each flicker rises in ~30 ms to a random peak, then decays
 * exponentially (decaySec = time to 1/e). Overlapping flickers combine with a saturating
 * curve (1 - (1-a)(1-b)), so the level never exceeds 1. Once a strike has faded below
 * THUNDER_LEVEL_EPSILON the level is exactly 0, and the next strike is at least
 * THUNDER_MIN_GAP_SEC away, so the picture can never stay washed out.
 */

export const THUNDER_ATTACK_SEC = 0.03;
export const THUNDER_LEVEL_EPSILON = 0.002;
/** A new strike can be asked for once the last one has faded to this level. */
export const THUNDER_RESTRIKE_LEVEL = 0.25;
/** Gap between flickers of one strike (s). */
export const THUNDER_FLICKER_GAP_MIN_SEC = 0.06;
export const THUNDER_FLICKER_GAP_MAX_SEC = 0.18;

/**
 * How much each existing light is raised at flash level 1 × intensity 1 × 室内への影響 1.
 * Kept here so the look can be tuned in one place.
 */
export const THUNDER_LIGHT_GAIN = {
  sun: 3.0,
  windowFill: 1.2,
  hemi: 0.5,
  ambient: 0.08,
  environment: 0.15,
} as const;

export interface ThunderPulse {
  start: number;
  peak: number;
}

export interface ThunderRuntime {
  time: number;
  nextStrikeAt: number;
  pulses: ThunderPulse[];
  rngState: number;
  /** Direction of the current strike in the sky (deg, same convention as the sun). */
  flashAzimuthDeg: number;
  flashElevationDeg: number;
  level: number;
}

function nextRandom(rt: ThunderRuntime): number {
  // mulberry32
  rt.rngState = (rt.rngState + 0x6d2b79f5) >>> 0;
  let t = rt.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randRange(rt: ThunderRuntime, lo: number, hi: number): number {
  return lo + (hi - lo) * nextRandom(rt);
}

export function createThunderRuntime(
  settings: ThunderSettings,
  seed = 0x5eed,
  time = 0,
): ThunderRuntime {
  const rt: ThunderRuntime = {
    time,
    nextStrikeAt: 0,
    pulses: [],
    rngState: seed >>> 0,
    flashAzimuthDeg: 0,
    flashElevationDeg: 18,
    level: 0,
  };
  // The first strike comes fairly soon after turning thunder on.
  rt.nextStrikeAt = time + randRange(rt, 0.8, Math.max(1, Math.min(settings.intervalMinSec, 4)));
  return rt;
}

function pulseValue(p: ThunderPulse, t: number, decaySec: number): number {
  const dt = t - p.start;
  if (dt < 0) return 0;
  if (dt < THUNDER_ATTACK_SEC) return p.peak * (dt / THUNDER_ATTACK_SEC);
  return p.peak * Math.exp(-(dt - THUNDER_ATTACK_SEC) / Math.max(0.01, decaySec));
}

/** Time after a pulse's start when it has faded below the epsilon. */
function pulseEnd(p: ThunderPulse, decaySec: number): number {
  if (p.peak <= THUNDER_LEVEL_EPSILON) return p.start;
  return p.start + THUNDER_ATTACK_SEC + Math.max(0.01, decaySec) * Math.log(p.peak / THUNDER_LEVEL_EPSILON);
}

/** Starts a strike at the runtime's current time (and schedules the next one). */
export function startThunderStrike(rt: ThunderRuntime, settings: ThunderSettings): void {
  const t0 = rt.time;
  const max = Math.max(1, Math.min(4, Math.round(settings.maxFlashes)));
  let count = 1;
  if (max > 1 && nextRandom(rt) < settings.multiFlashChance) {
    count = 2 + Math.floor(nextRandom(rt) * (max - 1));
    count = Math.min(max, count);
  }
  let start = t0;
  for (let i = 0; i < count; i++) {
    const peak = i === 0 ? randRange(rt, 0.6, 1) : randRange(rt, 0.45, 1);
    rt.pulses.push({ start, peak });
    start += randRange(rt, THUNDER_FLICKER_GAP_MIN_SEC, THUNDER_FLICKER_GAP_MAX_SEC);
  }
  rt.flashAzimuthDeg = randRange(rt, -55, 55);
  rt.flashElevationDeg = randRange(rt, 8, 30);
  const last = rt.pulses[rt.pulses.length - 1];
  const strikeEnd = pulseEnd(last, settings.decaySec);
  const wait = randRange(rt, settings.intervalMinSec, Math.max(settings.intervalMinSec, settings.intervalMaxSec));
  rt.nextStrikeAt = Math.max(strikeEnd + THUNDER_MIN_GAP_SEC, t0 + wait);
}

/** "今すぐ光らせる": a strike right now (unless one is still bright). */
export function triggerThunderNow(rt: ThunderRuntime, settings: ThunderSettings): boolean {
  // A strike that is still bright or flickering goes on; one that is fading away makes room.
  if (rt.level > THUNDER_RESTRIKE_LEVEL || rt.pulses.some((p) => p.start >= rt.time)) return false;
  startThunderStrike(rt, settings);
  rt.level = computeThunderLevel(rt, settings);
  return true;
}

export function computeThunderLevel(rt: ThunderRuntime, settings: ThunderSettings): number {
  let dark = 1;
  for (const p of rt.pulses) {
    const v = Math.min(1, Math.max(0, pulseValue(p, rt.time, settings.decaySec)));
    dark *= 1 - v;
  }
  const level = 1 - dark;
  return level < THUNDER_LEVEL_EPSILON ? 0 : Math.min(1, level);
}

/** Advances the clock by dt (s) and returns the flash level 0..1. */
export function stepThunder(rt: ThunderRuntime, dt: number, settings: ThunderSettings): number {
  rt.time += Math.max(0, dt);
  if (rt.pulses.length === 0 && rt.time >= rt.nextStrikeAt) {
    startThunderStrike(rt, settings);
  }
  rt.level = computeThunderLevel(rt, settings);
  // Drop flickers that have fully faded (keeps the list empty between strikes).
  rt.pulses = rt.pulses.filter((p) => rt.time < pulseEnd(p, settings.decaySec) || rt.time < p.start);
  if (rt.pulses.length === 0) rt.level = rt.level < THUNDER_LEVEL_EPSILON ? 0 : rt.level;
  return rt.level;
}

/** Unit direction of the current strike's glow in the sky. */
export function thunderFlashDirection(rt: Pick<ThunderRuntime, 'flashAzimuthDeg' | 'flashElevationDeg'>): [number, number, number] {
  const e = (rt.flashElevationDeg * Math.PI) / 180;
  const a = (rt.flashAzimuthDeg * Math.PI) / 180;
  const cosE = Math.cos(e);
  return [-cosE * Math.cos(a), Math.sin(e), cosE * Math.sin(a)];
}

import { clamp } from './presets';
import type { MagicBurnRuntimeState } from './magicBurn';

/**
 * Magic circle light: one PointLight just above the circle centre, in a fixed warm
 * red-orange (independent of the circle's own glow colour and of the ember colour).
 *
 * It is not always on. It comes only with events:
 *  - the circle's appear ("出現時に周囲を照らす", on by default): rises with the appear,
 *    holds briefly after it completes, then fades slowly;
 *  - the "発動" button: a quick warm flash, whatever the appear setting. (The embers' own
 *    glow does not light the surroundings: the rig passes emberGlowSum 0.)
 * The parts are combined with a saturating curve (overlapping events never spike) and the
 * result is smoothed (quick rise, slow release).
 *
 * The candle shadows of this light are not a shadow map: they are projected decals (see
 * computeCandleShadowStrip), so the light casts no shadow cube and costs no shadow renders.
 */

export const CIRCLE_LIGHT_INTENSITY_MAX = 3;
export const CIRCLE_LIGHT_DEFAULT_INTENSITY = 1;
/** Fixed light colour (sRGB hex): warm red-orange. */
/** How strongly the circle's appear / flash light shows on the candle wax (0 - 3, default 1). */
export const CIRCLE_CANDLE_REFLECT_MAX = 3;
export function sanitizeCircleCandleReflect(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.min(CIRCLE_CANDLE_REFLECT_MAX, Math.max(0, value));
}

/** How glossy the circle's reflection on the candle wax is (0 = soft, 1 = mirror-like; default 0.85). */
export function sanitizeCircleCandleGloss(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0.85;
  return Math.min(1, Math.max(0, value));
}

export const CIRCLE_LIGHT_COLOR_HEX = '#ff4418';
/** Height of the light above the paper top (m). Below the candle tops, so their shadows run long. */
export const CIRCLE_LIGHT_HEIGHT_M = 0.06;
/** Range of the light (m). */
export const CIRCLE_LIGHT_DISTANCE_M = 1.6;
/** Gentle falloff so the paper under the light is not a hard hotspot. */
export const CIRCLE_LIGHT_DECAY = 1.0;
/** Light (cd) while the circle appears, at intensity 1. */
export const CIRCLE_LIGHT_APPEAR_CD = 0.32;
/** Light (cd) per unit of flash. */
export const CIRCLE_LIGHT_FLASH_CD = 0.25;
/** Most light (cd) the drifting embers add. */
export const CIRCLE_LIGHT_EMBER_CD = 0.2;
/** Ember brightness sum that gives ~63 % of CIRCLE_LIGHT_EMBER_CD. */
export const CIRCLE_LIGHT_EMBER_SUM_REF = 40;
/** Saturation of the combined light (cd) at intensity 1: overlapping events never exceed it. */
export const CIRCLE_LIGHT_MAX_CD = 0.8;
/** Smoothing time constants (s). */
export const CIRCLE_LIGHT_ATTACK_SEC = 0.08;
export const CIRCLE_LIGHT_RELEASE_SEC = 0.6;
/** The appear light starts fading at this point of the appear animation (progress)... */
export const CIRCLE_LIGHT_APPEAR_FADE_FROM = 0.65;
/** ...and fades this fast (its own smoothing; the flash keeps the slow release). */
export const CIRCLE_LIGHT_APPEAR_RELEASE_SEC = 0.35;

export function sanitizeCircleLightIntensity(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return CIRCLE_LIGHT_DEFAULT_INTENSITY;
  return clamp(value, 0, CIRCLE_LIGHT_INTENSITY_MAX);
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Appear part (0..1): rises with the appear and fades over its last third (from
 * `CIRCLE_LIGHT_APPEAR_FADE_FROM`), so it is nearly gone when the appear completes; 0 after
 * that. Never on for a disappear or at rest. `_sinceAppearDoneSec` (seconds since this
 * appear completed) is kept for callers but no longer used.
 */
export function computeAppearLightLevel(burn: MagicBurnRuntimeState, _sinceAppearDoneSec: number): number {
  if (burn.action !== 'appear') return 0;
  if (burn.status === 'playing' || burn.status === 'paused') {
    // Rises over the first 30 %, starts fading at 65 % and is nearly gone by the end.
    const p = clamp(burn.progress, 0, 1);
    return smoothstep(0, 0.3, p) * (1 - smoothstep(CIRCLE_LIGHT_APPEAR_FADE_FROM, 1, p));
  }
  if (burn.status === 'completed') return 0;
  return 0;
}

/** Flash part (cd), saturating: 1 -> 1×, 3 -> ~1.5×. */
export function computeFlashCircleLight(flash: number): number {
  return (CIRCLE_LIGHT_FLASH_CD * (1 - Math.exp(-Math.max(0, flash)))) / (1 - Math.exp(-1));
}

/** Same saturating curve for the flash visuals, 0..~1.5. */
export function computeFlashVisualLevel(flash: number): number {
  return (1 - Math.exp(-Math.max(0, flash))) / (1 - Math.exp(-1));
}

/** Lingering ember part (cd) from the live embers' brightness sum. */
export function computeEmberCircleLight(emberGlowSum: number): number {
  return CIRCLE_LIGHT_EMBER_CD * (1 - Math.exp(-Math.max(0, emberGlowSum) / CIRCLE_LIGHT_EMBER_SUM_REF));
}

export interface CircleLightInputs {
  visible: boolean;
  /** "出現時に周囲を照らす". */
  appearLightEnabled: boolean;
  intensity: number | undefined;
  burn: MagicBurnRuntimeState;
  sinceAppearDoneSec: number;
  flash: number;
  emberGlowSum: number;
}

/** Appear part (cd, before intensity / saturation). */
export function computeAppearLightTarget(inp: CircleLightInputs): number {
  if (!inp.visible || !inp.appearLightEnabled) return 0;
  return CIRCLE_LIGHT_APPEAR_CD * computeAppearLightLevel(inp.burn, inp.sinceAppearDoneSec);
}

/** Flash (+ ember) part (cd, before intensity / saturation). */
export function computeFlashLightTarget(inp: CircleLightInputs): number {
  if (!inp.visible) return 0;
  return computeFlashCircleLight(inp.flash) + computeEmberCircleLight(inp.emberGlowSum);
}

/**
 * Light (cd) from the two (separately smoothed) parts: scaled by the intensity slider and
 * saturating, so overlapping events never spike.
 */
export function combineCircleLight(appearCd: number, flashCd: number, intensity: number | undefined): number {
  const k = sanitizeCircleLightIntensity(intensity);
  if (k <= 0) return 0;
  const raw = Math.max(0, appearCd) + Math.max(0, flashCd);
  return k * CIRCLE_LIGHT_MAX_CD * (1 - Math.exp(-raw / CIRCLE_LIGHT_MAX_CD));
}

/** Target light (cd) for this frame, before smoothing (both parts together). */
export function computeCircleLightTarget(inp: CircleLightInputs): number {
  if (!inp.visible) return 0;
  return combineCircleLight(computeAppearLightTarget(inp), computeFlashLightTarget(inp), inp.intensity);
}

/**
 * One smoothing step from `current` to `target`: quick rise, slow release (or the given
 * release time). dt <= 0 keeps it.
 */
export function smoothCircleLight(
  current: number,
  target: number,
  dt: number,
  releaseSec = CIRCLE_LIGHT_RELEASE_SEC,
): number {
  if (!(dt > 0)) return current;
  const tau = target > current ? CIRCLE_LIGHT_ATTACK_SEC : releaseSec;
  const next = current + (target - current) * (1 - Math.exp(-dt / tau));
  return next < 1e-4 && target === 0 ? 0 : next;
}

/** Darkness (0..CANDLE_SHADOW_MAX) of the candle shadows for a light level (cd). */
export const CANDLE_SHADOW_MAX = 0.86;
/** Light level (cd) at which the shadows reach full darkness. */
export const CANDLE_SHADOW_FULL_CD = 0.22;
export function computeCandleShadowDarkness(lightCd: number): number {
  return CANDLE_SHADOW_MAX * smoothstep(0, CANDLE_SHADOW_FULL_CD, lightCd);
}

/**
 * Light position in the ritual props group's frame: over the circle centre (paper UV pivot
 * -> sheet x / z; uv.y = 1 is the far edge, -z), `heightAbove` the paper top.
 */
export function computeCircleCentreLocal(
  pivotUv: { x: number; y: number },
  paper: { width: number; depth: number },
  paperTopY: number,
  heightAbove: number,
): { x: number; y: number; z: number } {
  return {
    x: (pivotUv.x - 0.5) * paper.width,
    y: paperTopY + heightAbove,
    z: (0.5 - pivotUv.y) * paper.depth,
  };
}

export interface CandleShadowStrip {
  /** Unit direction (x, z) from the light away through the candle. */
  dirX: number;
  dirZ: number;
  /** Horizontal distances from the light (m) where the shadow starts / ends. */
  start: number;
  end: number;
  /** Distance from the light to the candle axis (m). */
  candleDist: number;
  /** Half width (m) at the candle (= its radius); grows as halfWidthAt(). */
  radius: number;
}

/**
 * Shadow of an upright candle (cylinder of `radius`, top `height` above the surface) cast by
 * a point light `lightHeight` above the surface. Shadows of candles taller than the light
 * never end; they are cut at `maxLen` from the light. Null when the candle is (almost) on
 * the light.
 */
export function computeCandleShadowStrip(
  light: { x: number; z: number },
  lightHeight: number,
  candle: { x: number; z: number; radius: number; height: number },
  maxLen: number,
): CandleShadowStrip | null {
  const dx = candle.x - light.x;
  const dz = candle.z - light.z;
  const d = Math.hypot(dx, dz);
  if (d <= candle.radius * 1.5 || lightHeight <= 0) return null;
  const start = Math.max(0, d - candle.radius);
  let end = maxLen;
  if (candle.height < lightHeight) end = Math.min(maxLen, (d * lightHeight) / (lightHeight - candle.height));
  if (end <= d) return null;
  return { dirX: dx / d, dirZ: dz / d, start, end, candleDist: d, radius: candle.radius };
}

/** Half width (m) of a strip's umbra at distance `s` from the light (a cylinder's wedge). */
export function candleShadowHalfWidthAt(strip: CandleShadowStrip, s: number): number {
  return strip.radius * Math.max(1, s / strip.candleDist);
}

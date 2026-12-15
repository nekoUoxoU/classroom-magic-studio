import { clamp } from './presets';
import type { MagicBurnRuntimeState } from './magicBurn';
import type { MagicBurnDirection } from './types';

/**
 * Magic circle light: one PointLight just above the circle centre that really lights (and,
 * with shadows on, lets the candles cast shadows away from) the circle.
 *
 * Two independent parts drive it:
 *  - the steady light ("周囲への光", off by default), following the circle's glow, its
 *    appear / disappear and the burn edge;
 *  - the flash of the "発動" button, which always lights the surroundings, also with the
 *    steady light off.
 */

export const CIRCLE_LIGHT_INTENSITY_MAX = 3;
export const CIRCLE_LIGHT_DEFAULT_INTENSITY = 1;
/** Height of the light above the paper top (m). Below the candle tops, so their shadows run long. */
export const CIRCLE_LIGHT_HEIGHT_M = 0.06;
/** Range of the light (m); also the far plane of its shadow cube. */
export const CIRCLE_LIGHT_DISTANCE_M = 1.6;
/** Gentle falloff so the paper under the light is not a hard hotspot. */
export const CIRCLE_LIGHT_DECAY = 1.0;
/** Light intensity (cd) of the steady light at intensity 1 and the default glow. */
export const CIRCLE_LIGHT_STEADY_CD = 0.3;
/** Extra light while a burn edge is crossing the circle (fraction of the steady light). */
export const CIRCLE_LIGHT_BURN_BOOST = 0.8;
/** Light intensity (cd) per unit of flash. */
export const CIRCLE_LIGHT_FLASH_CD = 0.55;
/** The circle's default glow (MagicSettings.glowIntensity); the steady light is scaled from it. */
const REFERENCE_GLOW = 0.12;

export interface CircleLightSettings {
  visible: boolean;
  circleGlowEnabled: boolean;
  burnGlowEnabled: boolean;
  burnDirection: MagicBurnDirection;
  circleLightEnabled?: boolean;
  circleLightIntensity?: number;
}

export function sanitizeCircleLightIntensity(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return CIRCLE_LIGHT_DEFAULT_INTENSITY;
  return clamp(value, 0, CIRCLE_LIGHT_INTENSITY_MAX);
}

/** How much of the circle is shown (0..1), as area: the centre-out front grows a disc. */
export function computeCircleRevealFraction(
  burn: MagicBurnRuntimeState,
  direction: MagicBurnDirection,
): number {
  const p = clamp(burn.progress, 0, 1);
  const reveal = burn.action === 'appear' ? p : 1 - p;
  return direction === 'center-out' ? reveal * reveal : reveal;
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 0..1 while a burn edge is on the circle (the shader's burnActiveEnv). */
export function computeBurnEdgeEnvelope(burn: MagicBurnRuntimeState): number {
  const p = clamp(burn.progress, 0, 1);
  return smoothstep(0, 0.035, p) * (1 - smoothstep(0.965, 1, p));
}

/**
 * Steady light intensity (cd). `emissiveIntensity` is the circle material's current emissive
 * intensity (glow × pulse, 0 with the glow off), so light and glow pulse together.
 */
export function computeSteadyCircleLight(
  settings: CircleLightSettings,
  burn: MagicBurnRuntimeState,
  emissiveIntensity: number,
): number {
  if (!settings.circleLightEnabled || !settings.visible) return 0;
  const intensity = sanitizeCircleLightIntensity(settings.circleLightIntensity);
  if (intensity <= 0) return 0;
  const glow = settings.circleGlowEnabled
    ? Math.min(4.6, Math.sqrt(Math.max(0, emissiveIntensity) / REFERENCE_GLOW))
    : 0;
  const reveal = computeCircleRevealFraction(burn, settings.burnDirection);
  const edge = settings.burnGlowEnabled ? computeBurnEdgeEnvelope(burn) * CIRCLE_LIGHT_BURN_BOOST : 0;
  return CIRCLE_LIGHT_STEADY_CD * intensity * (glow * reveal + edge);
}

/**
 * Flash part of the light (cd); independent of the steady light's on / off. Saturating, so a
 * strong flash (up to 3) lights up more without washing the whole desk out: 1 -> 1×, 3 -> ~1.5×.
 */
export function computeFlashCircleLight(flash: number): number {
  return (CIRCLE_LIGHT_FLASH_CD * (1 - Math.exp(-Math.max(0, flash)))) / (1 - Math.exp(-1));
}

/** Same saturating curve for the flash visuals (glow pool / core opacity), 0..~1.5. */
export function computeFlashVisualLevel(flash: number): number {
  return (1 - Math.exp(-Math.max(0, flash))) / (1 - Math.exp(-1));
}

/**
 * Light position in the ritual props group's frame: over the circle centre (paper UV pivot
 * -> sheet x / z; uv.y = 1 is the far edge, -z), CIRCLE_LIGHT_HEIGHT_M above the paper top.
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

/** Shadow cube face size for a sun shadow map size (quality preset): a quarter, 256..1024. */
export function computeCircleShadowMapSize(sunShadowMapSize: number): number {
  return clamp(Math.round(sunShadowMapSize / 4), 256, 1024);
}

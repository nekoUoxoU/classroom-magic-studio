import {
  clampCurtainGapsCm,
  curtainGapsFromCm,
  type CurtainGaps,
} from './curtainLayout';
import type { SceneSettings } from './types';

/**
 * How the window curtains block daylight: one "遮光率" (blackout, 0..1) drives
 *  1. the cloth's look (opacity, how much backlight glows through),
 *  2. the sun's shadow (fraction of the cloth that blocks the sun in the shadow map),
 *  3. the room's indirect daylight (window fill, sky / ambient light, environment), scaled by how
 *     much of the windows the curtains cover.
 * The default (0.45) reproduces the former curtains exactly; no light is added.
 */

export const CURTAIN_BLACKOUT_DEFAULT = 0.45;

export const CURTAIN_COLOR_IDS = ['linen', 'beige', 'lightGray', 'green', 'navy', 'black'] as const;
export type CurtainColorId = (typeof CURTAIN_COLOR_IDS)[number];
export const CURTAIN_COLOR_DEFAULT: CurtainColorId = 'linen';

export interface CurtainColorSpec {
  labelJa: string;
  /** Cloth base colour (sRGB hex). */
  color: string;
  sheen: number;
  sheenColor: string;
  roughness: number;
  /** Colour glowing through the cloth when backlit; null = the cloth colour itself. */
  transmitColor: [number, number, number] | null;
}

export const CURTAIN_COLORS: Record<CurtainColorId, CurtainColorSpec> = {
  // The former curtain (unchanged values)
  linen: { labelJa: '生成り', color: '#f7f2e7', sheen: 0.26, sheenColor: '#fcf8ef', roughness: 0.92, transmitColor: null },
  beige: { labelJa: 'ベージュ', color: '#e3d0b0', sheen: 0.28, sheenColor: '#f4e8d4', roughness: 0.9, transmitColor: null },
  lightGray: { labelJa: '薄い灰', color: '#c8cacd', sheen: 0.3, sheenColor: '#e8eaee', roughness: 0.9, transmitColor: null },
  green: { labelJa: '若草', color: '#a8c08a', sheen: 0.3, sheenColor: '#dbe8c8', roughness: 0.9, transmitColor: null },
  navy: { labelJa: '紺', color: '#2f3c5e', sheen: 0.5, sheenColor: '#7f8db0', roughness: 0.84, transmitColor: [0.16, 0.19, 0.3] },
  // Dark charcoal, not pure black, with a stronger fabric sheen so folds and light stay readable
  black: { labelJa: '黒', color: '#1d1d21', sheen: 0.62, sheenColor: '#6a6a74', roughness: 0.8, transmitColor: [0.2, 0.15, 0.11] },
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function resolveCurtainColorId(v: unknown): CurtainColorId {
  return typeof v === 'string' && (CURTAIN_COLOR_IDS as readonly string[]).includes(v)
    ? (v as CurtainColorId)
    : CURTAIN_COLOR_DEFAULT;
}

export function clampCurtainBlackout(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 1) : CURTAIN_BLACKOUT_DEFAULT;
}

/** Curtain gaps of a scene (missing values = defaults), in metres. */
export function resolveCurtainGaps(
  scene: Pick<SceneSettings, 'curtainGapCenterCm' | 'curtainGapEdgeCm' | 'curtainGapHemCm'>,
): CurtainGaps {
  return curtainGapsFromCm(
    clampCurtainGapsCm(scene.curtainGapCenterCm, scene.curtainGapEdgeCm, scene.curtainGapHemCm),
  );
}

/** Piecewise-linear through (0, a), (default, b), (1, c): the default lands exactly on b. */
function throughDefault(b: number, atZero: number, atDefault: number, atOne: number): number {
  const d = CURTAIN_BLACKOUT_DEFAULT;
  if (b <= d) return atZero + (atDefault - atZero) * (b / d);
  return atDefault + (atOne - atDefault) * ((b - d) / (1 - d));
}

export interface CurtainClothParams {
  /** Material opacity. */
  opacity: number;
  /** 0 = former per-fold alpha, 1 = fully opaque cloth. */
  opaqueMix: number;
  /** Multiplier on the backlit glow through the cloth. */
  transmission: number;
}

export function computeCurtainClothParams(blackout: number): CurtainClothParams {
  const b = clamp(blackout, 0, 1);
  return {
    opacity: throughDefault(b, 0.6, 0.87, 1.0),
    opaqueMix: b <= CURTAIN_BLACKOUT_DEFAULT ? 0 : (b - CURTAIN_BLACKOUT_DEFAULT) / (1 - CURTAIN_BLACKOUT_DEFAULT),
    transmission: throughDefault(b, 1.6, 1.0, 0.04),
  };
}

/**
 * Fraction of the cloth that blocks the sun in the shadow map, for a fold's thinness (0 thick ..
 * 1 thin). Default: the former mix(0.64, 0.30, thinness); 100%: everything blocks.
 * (Mirrored in the curtain depth shader.)
 */
export function computeCurtainShadowBlock(blackout: number, thinness: number): number {
  const t = clamp(thinness, 0, 1);
  const former = 0.64 + (0.3 - 0.64) * t;
  const sheer = 0.3 + (0.1 - 0.3) * t;
  return throughDefault(clamp(blackout, 0, 1), sheer, former, 1.0);
}

/**
 * How much the curtains dim the room's indirect daylight (0..1): the covered share of the
 * windows times how far the blackout is above the default (sheerer curtains never dim it).
 */
export function computeCurtainRoomDimming(
  windowCoverage: readonly number[],
  blackout: number,
  curtainsVisible: boolean,
): number {
  if (!curtainsVisible || windowCoverage.length === 0) return 0;
  const cover = windowCoverage.reduce((a, c) => a + clamp(c, 0, 1), 0) / windowCoverage.length;
  const b = clamp(blackout, 0, 1);
  const k = b <= CURTAIN_BLACKOUT_DEFAULT ? 0 : (b - CURTAIN_BLACKOUT_DEFAULT) / (1 - CURTAIN_BLACKOUT_DEFAULT);
  return clamp(cover * k, 0, 1);
}

/** Multipliers on the daylight sources for a room dimming. Ceiling lights / candles / magic are not affected. */
export function computeDaylightScales(dimming: number): {
  windowFill: number;
  hemi: number;
  ambient: number;
  environment: number;
} {
  const r = clamp(dimming, 0, 1);
  return {
    windowFill: 1 - 0.9 * r,
    hemi: 1 - 0.75 * r,
    ambient: 1 - 0.6 * r,
    environment: 1 - 0.7 * r,
  };
}

/** Extra strength of the light shafts while the room is dimmed (gap light stands out), capped. */
export function computeGapShaftBoost(dimming: number, boost: unknown): number {
  const k = typeof boost === 'number' && Number.isFinite(boost) ? clamp(boost, 0, 2) : 1;
  return 1 + Math.min(0.9, clamp(dimming, 0, 1) * 0.6 * k);
}

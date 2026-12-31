/**
 * 夜 with 月光の筋 / 雲間の月: where the moon is drawn and how the clouds cross it.
 *
 * The cloud banks are a wave that travels past the moon. The sky shader draws them from the same
 * numbers (uMoonBank), so the room dims exactly when a cloud is in front of the moon.
 */

/**
 * The windows only show the sky up to about 10° from inside the room, but light that low would
 * hardly reach the floor. The moon is drawn at this share of the height its light comes from.
 */
const MOON_HEIGHT_SHARE = 0.49;

export function moonElevationDeg(lightElevationDeg: number): number {
  return lightElevationDeg * MOON_HEIGHT_SHARE;
}

/** Distance between two cloud banks (radians along the sky) and their speed (radians per second). */
export const MOON_BANK_LENGTH = 1.2;
export const MOON_BANK_SPEED = 0.02;
/** The wave height from which a bank starts / is solid. */
export const MOON_BANK_EDGE = [0.55, 0.9] as const;

/** Light left in the room with a bank right in front of the moon. */
const HIDDEN_MOONLIGHT = 0.12;

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far the banks have travelled; at 0 the moon is in the middle of a gap. */
export function moonBankShift(cloudClockSec: number): number {
  return cloudClockSec * MOON_BANK_SPEED;
}

/** Cloud in front of the moon, 0 (clear) - 1 (hidden). */
export function moonCloudCover(cloudClockSec: number): number {
  const wave = 0.5 - 0.5 * Math.cos((2 * Math.PI * moonBankShift(cloudClockSec)) / MOON_BANK_LENGTH);
  return smoothstep(MOON_BANK_EDGE[0], MOON_BANK_EDGE[1], wave);
}

/** Multiplier of the direct moonlight. */
export function moonlightLevel(cloudClockSec: number): number {
  return 1 - (1 - HIDDEN_MOONLIGHT) * moonCloudCover(cloudClockSec);
}

/** Angular radius of the drawn moon (radians); smaller among the stars of 星降る夜. */
export const MOON_RADIUS = { standard: 0.054, stars: 0.037 } as const;
/** 星降る夜: a darker sky, so that the Milky Way shows. */
export const STARRY_SKY = { topColor: '#03060f', horizonColor: '#101d3a' } as const;
/** 雲間の月: dark clouds, lit up around the moon by the shader. */
export const MOON_CLOUDS = { baseColor: '#0a1020', litColor: '#3a5688' } as const;

/** What the sky dome draws for 夜の雰囲気. */
export interface MoonlitSky {
  direction: { x: number; y: number; z: number };
  clouds: boolean;
  stars: boolean;
  /** 深夜の雰囲気: size (radians), colour and star brightness; missing = as in 夜. */
  radius?: number;
  tint?: [number, number, number];
  starGain?: number;
}

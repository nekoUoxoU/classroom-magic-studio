import { EVENING_STYLES, resolveEveningStyle } from './evening';
import { MIDNIGHT_STYLES, resolveMidnightStyle } from './midnight';
import type { CameraSettings, EnvironmentSettings, MorningSwitches, NightSwitches, SceneSettings, TimeOfDay } from './types';

/**
 * Extra light / grading of a time of day, on top of its TimeOfDayPreset. Multipliers act on
 * what the sliders set, so the sliders keep their meaning. NEUTRAL_LOOK changes nothing.
 */
export interface CinematicLook {
  /** Direct sunlight multiplier (a low sun hits desk tops at a grazing angle). */
  sunGain: number;
  /** Outdoor sky multiplier (r, g, b): a sky brighter than the room reads as backlight. */
  skyGain: [number, number, number];
  exposureGain: number;
  bloomGain: number;
  dustGain: number;
  /** Candle flames: brighter, so they still glow in a sunlit room. */
  flameGain: number;
  /** Light the candles throw on what is around them. */
  candleGain: number;
  /** Extra roughness of the wooden desks and chairs, so a low moon does not bleach them. */
  woodMatte: number;
  /** Light shafts: strength multiplier, phase floor / forward peak / anisotropy. */
  shaftGain: number;
  shaftPhase: [number, number, number];
  /**
   * Separation of the beams: above 1, thin haze darkens and full beams brighten around the
   * mid level (1 = as measured). Needs shaftSmooth.
   */
  shaftContrast: number;
  /** How fast shafts fade away from the windows (1 = as before, lower reaches further). */
  shaftFalloff: number;
  /** Splits wide shafts into soft separate rays, 0 - 1 (0 = even light). */
  shaftRays: number;
  /**
   * Share of the shafts left when looking away from the sun, 0 - 1 (1 = same all around).
   * With the light behind the camera they are a veil over the room, not beams.
   */
  shaftAway: number;
  /**
   * 0 - 1: how far shafts take on the colour and brightness of what they cross, so furniture
   * is not washed out to white (0 = simply added). Needs shaftSmooth.
   */
  shaftBlend: number;
  /** Share of the shafts over the view outside, 0 - 1: less keeps the moon and stars crisp. Needs shaftBlend. */
  shaftOutdoors: number;
  /** Shafts are blurred along the dither pattern (0 / 1): needed once they are this strong. */
  shaftSmooth: boolean;
  /** Reflections brighter than this are rolled off before bloom (0 = off). */
  highlightKnee: number;
  /** The same for the floor, higher so that the sun's glare on the varnish still glows. */
  floorKnee: number;
  /** Sunlight on the floor: multipliers of its lit wood colour and (r, g, b) of the glare on its varnish. */
  floorSunLit: number;
  floorSunGlare: [number, number, number];
  /** Colour multipliers of dark / bright parts of the graded frame. */
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  /** Darkening towards the corners of the frame. */
  vignette: number;
  /** 0 - 1: how grey dull colours turn. Strong ones (candlelight, magic) keep their colour. */
  desaturate: number;
  /** Lightning: extra shafts at full flash, and multipliers of its light in the room and in the sky. */
  flashShaftGain: number;
  flashRoomGain: number;
  flashSkyGain: number;
}

export const NEUTRAL_LOOK: CinematicLook = {
  sunGain: 1,
  skyGain: [1, 1, 1],
  exposureGain: 1,
  bloomGain: 1,
  dustGain: 1,
  flameGain: 1,
  candleGain: 1,
  woodMatte: 0,
  shaftGain: 1,
  shaftPhase: [0.11, 1.85, 0.62],
  shaftContrast: 1,
  shaftFalloff: 1,
  shaftRays: 0,
  shaftAway: 1,
  shaftBlend: 0,
  shaftOutdoors: 1,
  shaftSmooth: false,
  highlightKnee: 0,
  floorKnee: 0,
  floorSunLit: 1,
  floorSunGlare: [1, 1, 1],
  shadowTint: [1, 1, 1],
  highlightTint: [1, 1, 1],
  vignette: 0,
  desaturate: 0,
  flashShaftGain: 0,
  flashRoomGain: 1,
  flashSkyGain: 1,
};

/** 朝日の光芒: a low sun through half-drawn curtains, bright windows, the far side in shade. */
const SOFT_SUNBEAM_LOOK: CinematicLook = {
  ...NEUTRAL_LOOK,
  sunGain: 2.1,
  skyGain: [2.6, 2.45, 2.3],
  exposureGain: 1.25,
  bloomGain: 1.35,
  dustGain: 1.6,
  flameGain: 1.5,
  candleGain: 1,
  woodMatte: 0,
  shaftGain: 3.2,
  shaftPhase: [0.26, 1.5, 0.55],
  shaftContrast: 1,
  shaftFalloff: 1,
  shaftRays: 0,
  shaftAway: 0.08,
  shaftBlend: 0,
  shaftOutdoors: 1,
  shaftSmooth: true,
  highlightKnee: 0.75,
  floorKnee: 2.4,
  floorSunLit: 0.3,
  floorSunGlare: [0.5, 0.38, 0.25],
  shadowTint: [0.95, 0.98, 1.06],
  highlightTint: [1.03, 1, 0.96],
  vignette: 0.2,
};

/** 夜明けの青と金: deep blue shade against pale gold sunlight. */
const SOFT_DAWN_LOOK: CinematicLook = {
  ...SOFT_SUNBEAM_LOOK,
  sunGain: 3,
  skyGain: [2.1, 1.85, 1.95],
  exposureGain: 1.42,
  dustGain: 1.3,
  shaftGain: 2.2,
  shadowTint: [0.82, 0.98, 1.2],
  highlightTint: [1.03, 1, 0.97],
  vignette: 0.3,
};

/** 木漏れ日: a higher, brighter sun through leaves. */
const SOFT_LEAFY_LOOK: CinematicLook = {
  ...SOFT_SUNBEAM_LOOK,
  sunGain: 1.6,
  skyGain: [2.2, 2.3, 2.1],
  exposureGain: 1.4,
  shaftGain: 3,
  shadowTint: [0.95, 1.02, 0.98],
  highlightTint: [1, 1, 1],
  vignette: 0.15,
};

/**
 * Each morning light without / with くっきりした光の筋: separate rays that reach deep into a
 * slightly darker room.
 */
const MORNING_LOOKS = {
  sunbeam: {
    soft: SOFT_SUNBEAM_LOOK,
    rays: {
      ...SOFT_SUNBEAM_LOOK,
      sunGain: 2.6,
      exposureGain: 0.95,
      shaftGain: 7,
      shaftContrast: 2.1,
      shaftFalloff: 0.4,
      shaftRays: 1,
      shaftBlend: 1,
    },
  },
  dawn: {
    soft: SOFT_DAWN_LOOK,
    rays: {
      ...SOFT_DAWN_LOOK,
      sunGain: 3.6,
      exposureGain: 1.15,
      shaftGain: 3.9,
      shaftContrast: 1.9,
      shaftFalloff: 0.4,
      shaftRays: 1,
      shaftBlend: 1,
    },
  },
  leafy: {
    soft: SOFT_LEAFY_LOOK,
    rays: {
      ...SOFT_LEAFY_LOOK,
      sunGain: 1.9,
      exposureGain: 1.12,
      shaftGain: 8,
      shaftContrast: 1.8,
      shaftFalloff: 0.4,
      shaftRays: 0.5,
      shaftBlend: 1,
    },
  },
} satisfies Record<string, { soft: CinematicLook; rays: CinematicLook }>;

const STYLE_LOOKS = new Map(
  [...Object.values(EVENING_STYLES), ...Object.values(MIDNIGHT_STYLES)].map((style) => [
    style,
    style.look ? { ...NEUTRAL_LOOK, ...style.look } : NEUTRAL_LOOK,
  ]),
);

/** What decides the light: the time of day, the switches of 朝 and 夜, the styles of 夕方 and 深夜. */
export type LightEnvironment = Pick<EnvironmentSettings, 'timeOfDay' | 'eveningStyle' | 'midnightStyle'> & MorningSwitches & NightSwitches;
/** 月光の筋: pale blue beams from a full moon into a dark, blue room. */
const MOONBEAM_LOOK: CinematicLook = {
  ...NEUTRAL_LOOK,
  sunGain: 3.4,
  skyGain: [1.25, 1.3, 1.4],
  exposureGain: 1.05,
  bloomGain: 1.4,
  dustGain: 1.4,
  flameGain: 1.2,
  woodMatte: 0.6,
  shaftGain: 2.9,
  shaftPhase: [0.26, 1.5, 0.55],
  shaftContrast: 1.7,
  shaftFalloff: 0.5,
  shaftRays: 0.9,
  shaftAway: 0.1,
  shaftBlend: 1,
  shaftOutdoors: 0.4,
  shaftSmooth: true,
  highlightKnee: 0.75,
  floorKnee: 1.6,
  floorSunLit: 0.6,
  floorSunGlare: [0.3, 0.36, 0.45],
  shadowTint: [0.86, 0.98, 1.14],
  highlightTint: [1, 1, 1.02],
  vignette: 0.3,
};

/** 雲間の月 without 月光の筋: the same night with a softer, even haze instead of beams. */
const SOFT_MOON_LOOK: CinematicLook = {
  ...MOONBEAM_LOOK,
  sunGain: 2.8,
  skyGain: [1.1, 1.12, 1.18],
  shaftGain: 1.3,
  shaftContrast: 1,
  shaftRays: 0,
};

export type MorningEnvironment = LightEnvironment;

export const NIGHT_MOONBEAMS_RANGE = { min: 0.1, max: 2, initial: 1 } as const;

export interface NightStyle {
  /** 月光の筋: 0 = off, 1 = standard, up to 2. */
  beams: number;
  /** 雲間の月 */
  clouds: boolean;
  /** 蝋燭の灯りと月の青 */
  candles: boolean;
  /** 星降る夜 */
  stars: boolean;
  /** Any of them: the low full moon in the windows and its blue light. All off = the plain night. */
  moonlit: boolean;
}

export function resolveNightStyle(environment: MorningEnvironment): NightStyle {
  const night = environment.timeOfDay === 'night';
  const beams =
    night && environment.nightMoonbeams === true
      ? resolveAmount(environment.nightMoonbeamsAmount, NIGHT_MOONBEAMS_RANGE)
      : 0;
  const clouds = night && environment.nightClouds === true;
  const candles = night && environment.nightCandles === true;
  const stars = night && environment.nightStars === true;
  return { beams, clouds, candles, stars, moonlit: beams > 0 || clouds || candles || stars };
}

/** The switches can all be combined: beams set the haze, candles and stars change it from there. */
function getNightLook(environment: MorningEnvironment): CinematicLook {
  const { beams, candles, stars, moonlit } = resolveNightStyle(environment);
  if (!moonlit) return NEUTRAL_LOOK;
  let look = beams > 0 ? MOONBEAM_LOOK : SOFT_MOON_LOOK;
  if (beams > 0 && beams !== 1) {
    look = { ...look, sunGain: look.sunGain * (0.7 + 0.3 * beams), shaftGain: look.shaftGain * beams };
  }
  if (stars) look = { ...look, sunGain: look.sunGain * 0.8, shaftGain: look.shaftGain * 0.6, skyGain: [1.35, 1.35, 1.4] };
  if (candles) {
    look = {
      ...look,
      sunGain: look.sunGain * 0.7,
      shaftGain: look.shaftGain * 0.75,
      exposureGain: 1.1,
      bloomGain: 1.8,
      dustGain: 0.8,
      flameGain: 1.6,
      candleGain: 2.4,
      shadowTint: [0.78, 0.95, 1.22],
      highlightTint: [1.05, 1, 0.93],
      vignette: 0.4,
    };
  }
  return look;
}

export interface MorningStyle {
  dawn: boolean;
  leaves: boolean;
  /** くっきりした光の筋: 0 = off, 1 = standard, up to 2 (on unless switched off). */
  rays: number;
  /** 夜明けの青と金 also moves the sun: 0 = not, 1 = all the way to its dawn position. */
  dawnSun: number;
}

export const MORNING_RAYS_RANGE = { min: 0.1, max: 2, initial: 1 } as const;
export const MORNING_FLOOR_GLARE_RANGE = { min: 0, max: 2, initial: 1 } as const;
export const MORNING_DAWN_SUN_RANGE = { min: 0.1, max: 1, initial: 1 } as const;

/** Amount of a switch from (possibly older or broken) settings. */
export function resolveAmount(value: number | undefined, range: { min: number; max: number; initial: number }): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return range.initial;
  return Math.min(range.max, Math.max(range.min, value));
}

export function resolveMorningStyle(environment: LightEnvironment): MorningStyle {
  const morning = environment.timeOfDay === 'morning';
  const dawn = morning && environment.morningDawn === true;
  return {
    dawn,
    leaves: morning && environment.morningLeaves === true,
    rays:
      morning && environment.morningRays !== false
        ? resolveAmount(environment.morningRaysAmount, MORNING_RAYS_RANGE)
        : 0,
    dawnSun:
      dawn && environment.morningDawnSun === true
        ? resolveAmount(environment.morningDawnSunAmount, MORNING_DAWN_SUN_RANGE)
        : 0,
  };
}

/** With dawn and leaves both on, the colours are the dawn's and the leaves split its beams. */
export function getCinematicLook(environment: LightEnvironment): CinematicLook {
  if (environment.timeOfDay === 'night') return getNightLook(environment);
  if (environment.timeOfDay === 'midnight') return STYLE_LOOKS.get(resolveMidnightStyle(environment)) ?? NEUTRAL_LOOK;
  if (environment.timeOfDay !== 'morning') return STYLE_LOOKS.get(resolveEveningStyle(environment)) ?? NEUTRAL_LOOK;
  const style = resolveMorningStyle(environment);
  const look = MORNING_LOOKS[style.dawn ? 'dawn' : style.leaves ? 'leafy' : 'sunbeam'];
  const rays =
    style.rays === 0 ? look.soft : style.rays === 1 ? look.rays : mixRays(look.soft, look.rays, style.rays);
  const glare = resolveAmount(environment.morningFloorGlare, MORNING_FLOOR_GLARE_RANGE);
  return glare === 1 ? rays : withFloorGlare(rays, glare);
}

/** 床の照り返し: a stronger glare also needs a higher limit, or it would only grow wider. */
function withFloorGlare(look: CinematicLook, amount: number): CinematicLook {
  const [r, g, b] = look.floorSunGlare;
  return {
    ...look,
    floorKnee: look.highlightKnee + (look.floorKnee - look.highlightKnee) * amount,
    floorSunGlare: [r * amount, g * amount, b * amount],
  };
}

/**
 * Between the two looks of a morning light, and stronger than the second one for amounts
 * above 1. Splitting and contrast multiply, so they are eased to look half as strong at 0.5.
 */
function mixRays(soft: CinematicLook, rays: CinematicLook, amount: number): CinematicLook {
  const share = Math.min(1, amount) ** 0.6;
  const extra = Math.max(0, amount - 1);
  const mix = (key: 'sunGain' | 'exposureGain' | 'shaftGain' | 'shaftContrast' | 'shaftFalloff' | 'shaftRays' | 'shaftBlend') =>
    soft[key] + (rays[key] - soft[key]) * share;
  return {
    ...rays,
    sunGain: mix('sunGain') * (1 + extra * 0.15),
    exposureGain: mix('exposureGain') * (1 - extra * 0.12),
    shaftGain: mix('shaftGain') * (1 + extra * 1.6),
    shaftContrast: mix('shaftContrast') + extra * 0.3,
    shaftFalloff: mix('shaftFalloff') * (1 - extra * 0.5),
    shaftRays: mix('shaftRays'),
    shaftBlend: mix('shaftBlend'),
  };
}

type CurtainPair = Pick<SceneSettings, 'curtainOpenness' | 'curtainBlackout'>;
const STANDARD_CURTAINS = { curtainOpenness: 0.72, curtainBlackout: 0.45 };
/** Narrower, thicker curtains split the morning sun into separate beams. */
export const MORNING_CURTAINS = { curtainOpenness: 0.5, curtainBlackout: 0.8 };

/** Wider open, so that the moon shows between them. */
export const NIGHT_CURTAINS = { curtainOpenness: 0.88, curtainBlackout: 0.7 };

const sameCurtains = (scene: CurtainPair, c: typeof STANDARD_CURTAINS) =>
  Math.abs(scene.curtainOpenness - c.curtainOpenness) < 1e-6 &&
  Math.abs((scene.curtainBlackout ?? STANDARD_CURTAINS.curtainBlackout) - c.curtainBlackout) < 1e-6;

type CurtainEnvironment = Pick<EnvironmentSettings, 'timeOfDay' | 'eveningStyle' | 'midnightStyle'>;

const curtainsOf = (environment: CurtainEnvironment) =>
  environment.timeOfDay === 'morning'
    ? MORNING_CURTAINS
    : environment.timeOfDay === 'night'
      ? NIGHT_CURTAINS
      : (resolveEveningStyle(environment).curtains ?? resolveMidnightStyle(environment).curtains ?? STANDARD_CURTAINS);

/**
 * Curtains when the time of day or the style of the 夕方 / 深夜 changes: each has its standard ones.
 * Curtains the user has set to anything else are never touched.
 */
export function curtainsForEnvironment<T extends CurtainPair>(
  scene: T,
  from: CurtainEnvironment,
  to: CurtainEnvironment,
): T {
  const before = curtainsOf(from);
  const after = curtainsOf(to);
  return !sameCurtains(after, before) && sameCurtains(scene, before) ? { ...scene, ...after } : scene;
}

export interface CinemaCamera {
  enabled: boolean;
  /** Background blur, 0 - 1. */
  blur: number;
  /** Warm glow around bright light, 0 - 1. */
  glow: number;
  /** Film grain, 0 - 1. */
  grain: number;
  focus: 'auto' | 'center';
}

export const DEFAULT_CINEMA = { blur: 0.5, glow: 0.5, grain: 0.35, focus: 'auto' } as const;

/** Cinema camera values for the renderer, from (possibly older) settings. */
export function resolveCinemaCamera(
  camera: Partial<
    Pick<CameraSettings, 'cinemaEnabled' | 'cinemaBlur' | 'cinemaGlow' | 'cinemaGrain' | 'cinemaFocus'>
  >,
): CinemaCamera {
  const num = (v: number | undefined, def: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : def;
  return {
    enabled: camera.cinemaEnabled === true,
    blur: num(camera.cinemaBlur, DEFAULT_CINEMA.blur),
    glow: num(camera.cinemaGlow, DEFAULT_CINEMA.glow),
    grain: num(camera.cinemaGrain, DEFAULT_CINEMA.grain),
    focus: camera.cinemaFocus === 'center' ? 'center' : 'auto',
  };
}

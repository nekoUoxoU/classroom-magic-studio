import type { CameraSettings, EnvironmentSettings, SceneSettings, TimeOfDay } from './types';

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
  /** Shafts are blurred along the dither pattern (0 / 1): needed once they are this strong. */
  shaftSmooth: boolean;
  /** Reflections brighter than this are rolled off before bloom (0 = off). */
  highlightKnee: number;
  /** Colour multipliers of dark / bright parts of the graded frame. */
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  /** Darkening towards the corners of the frame. */
  vignette: number;
}

export const NEUTRAL_LOOK: CinematicLook = {
  sunGain: 1,
  skyGain: [1, 1, 1],
  exposureGain: 1,
  bloomGain: 1,
  dustGain: 1,
  shaftGain: 1,
  shaftPhase: [0.11, 1.85, 0.62],
  shaftContrast: 1,
  shaftFalloff: 1,
  shaftRays: 0,
  shaftSmooth: false,
  highlightKnee: 0,
  shadowTint: [1, 1, 1],
  highlightTint: [1, 1, 1],
  vignette: 0,
};

/** 朝日の光芒: a low sun through half-drawn curtains, bright windows, the far side in shade. */
export const SUNBEAM_MORNING_LOOK: CinematicLook = {
  sunGain: 2.6,
  skyGain: [2.6, 2.45, 2.3],
  exposureGain: 0.95,
  bloomGain: 1.35,
  dustGain: 1.6,
  shaftGain: 7,
  shaftPhase: [0.26, 1.5, 0.55],
  shaftContrast: 2.1,
  shaftFalloff: 0.4,
  shaftRays: 1,
  shaftSmooth: true,
  highlightKnee: 0.75,
  shadowTint: [0.95, 0.98, 1.06],
  highlightTint: [1.03, 1, 0.96],
  vignette: 0.2,
};

/** 夜明けの青と金: deep blue shade against a pale gold sun just above the horizon. */
export const DAWN_MORNING_LOOK: CinematicLook = {
  ...SUNBEAM_MORNING_LOOK,
  sunGain: 3.6,
  skyGain: [2.1, 1.85, 1.95],
  exposureGain: 1.15,
  dustGain: 1.3,
  shaftGain: 3.9,
  shadowTint: [0.82, 0.98, 1.2],
  highlightTint: [1.03, 1, 0.97],
  vignette: 0.3,
  shaftContrast: 1.9,
};

/** 木漏れ日: a higher, brighter sun through leaves. */
export const LEAFY_MORNING_LOOK: CinematicLook = {
  ...SUNBEAM_MORNING_LOOK,
  sunGain: 1.9,
  skyGain: [2.2, 2.3, 2.1],
  exposureGain: 1.12,
  shaftGain: 8,
  shadowTint: [0.95, 1.02, 0.98],
  highlightTint: [1, 1, 1],
  vignette: 0.15,
  shaftContrast: 1.8,
  shaftRays: 0.5,
};

export interface MorningStyle {
  dawn: boolean;
  leaves: boolean;
}

export function resolveMorningStyle(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'morningDawn' | 'morningLeaves'>,
): MorningStyle {
  const morning = environment.timeOfDay === 'morning';
  return {
    dawn: morning && environment.morningDawn === true,
    leaves: morning && environment.morningLeaves === true,
  };
}

/** With both switches on, the colours are the dawn's and the leaves split its beams. */
export function getCinematicLook(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'morningDawn' | 'morningLeaves'>,
): CinematicLook {
  if (environment.timeOfDay !== 'morning') return NEUTRAL_LOOK;
  const style = resolveMorningStyle(environment);
  if (style.dawn) return DAWN_MORNING_LOOK;
  return style.leaves ? LEAFY_MORNING_LOOK : SUNBEAM_MORNING_LOOK;
}

type CurtainPair = Pick<SceneSettings, 'curtainOpenness' | 'curtainBlackout'>;
const STANDARD_CURTAINS = { curtainOpenness: 0.72, curtainBlackout: 0.45 };
/** Narrower, thicker curtains split the morning sun into separate beams. */
export const MORNING_CURTAINS = { curtainOpenness: 0.5, curtainBlackout: 0.8 };

const sameCurtains = (scene: CurtainPair, c: typeof STANDARD_CURTAINS) =>
  Math.abs(scene.curtainOpenness - c.curtainOpenness) < 1e-6 &&
  Math.abs((scene.curtainBlackout ?? STANDARD_CURTAINS.curtainBlackout) - c.curtainBlackout) < 1e-6;

/**
 * Curtains when the time of day changes: morning draws them halfway, leaving morning puts
 * them back. Curtains the user has set to anything else are never touched.
 */
export function curtainsForTimeOfDay<T extends CurtainPair>(scene: T, from: TimeOfDay, to: TimeOfDay): T {
  if (to === 'morning' && from !== 'morning' && sameCurtains(scene, STANDARD_CURTAINS)) {
    return { ...scene, ...MORNING_CURTAINS };
  }
  if (from === 'morning' && to !== 'morning' && sameCurtains(scene, MORNING_CURTAINS)) {
    return { ...scene, ...STANDARD_CURTAINS };
  }
  return scene;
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

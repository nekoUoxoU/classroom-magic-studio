import { curtainsForTimeOfDay } from './cinematic';
import { getTimeOfDayExteriorPatch } from './exterior';
import { clampLightingPatch, getTimeOfDayLightingPatch } from './lighting';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_PRESETS } from './presets';
import type { EnvironmentSettings, NightSwitches, StudioState } from './types';

/**
 * What a click on a number goes back to: the settings of a fresh start, with the ones that
 * follow the time of day (sun, fog, ...) as they are right after choosing the current one.
 */
export function getInitialSettings(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'morningDawn' | 'morningLeaves' | keyof NightSwitches>,
): StudioState {
  const base = DEFAULT_STUDIO_STATE;
  // Switches not given are the standard ones, so the light matches the switches it is shown with.
  const env = {
    morningDawn: base.environment.morningDawn,
    morningLeaves: base.environment.morningLeaves,
    nightMoonbeams: base.environment.nightMoonbeams,
    nightClouds: base.environment.nightClouds,
    nightCandles: base.environment.nightCandles,
    nightStars: base.environment.nightStars,
    ...environment,
  };
  const { timeOfDay } = env;
  return {
    ...base,
    scene: curtainsForTimeOfDay(base.scene, base.environment.timeOfDay, timeOfDay),
    lighting: clampLightingPatch(base.lighting, getTimeOfDayLightingPatch(env)),
    environment: {
      ...base.environment,
      timeOfDay,
      morningDawn: env.morningDawn,
      morningLeaves: env.morningLeaves,
      nightMoonbeams: env.nightMoonbeams,
      nightClouds: env.nightClouds,
      nightCandles: env.nightCandles,
      nightStars: env.nightStars,
      fogDensity: TIME_OF_DAY_PRESETS[timeOfDay].fogDensity,
    },
    exterior: getTimeOfDayExteriorPatch(timeOfDay, base.exterior),
  };
}

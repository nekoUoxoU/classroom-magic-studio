import { curtainsForEnvironment } from './cinematic';
import { getTimeOfDayExteriorPatch } from './exterior';
import { clampLightingPatch, getTimeOfDayLightingPatch } from './lighting';
import { weatherForEnvironment } from './midnight';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_PRESETS } from './presets';
import type { EnvironmentSettings, NightSwitches, StudioState } from './types';

/**
 * What a click on a number goes back to: the settings of a fresh start, with the ones that
 * follow the time of day (sun, fog, ...) as they are right after choosing the current one.
 */
export function getInitialSettings(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'morningDawn' | 'morningLeaves' | 'eveningStyle' | 'midnightStyle' | keyof NightSwitches>,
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
    eveningStyle: base.environment.eveningStyle,
    midnightStyle: base.environment.midnightStyle,
    ...environment,
  };
  const { timeOfDay } = env;
  return {
    ...base,
    scene: curtainsForEnvironment(base.scene, base.environment, env),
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
      eveningStyle: env.eveningStyle,
      midnightStyle: env.midnightStyle,
      fogDensity: TIME_OF_DAY_PRESETS[timeOfDay].fogDensity,
    },
    exterior: getTimeOfDayExteriorPatch(timeOfDay, base.exterior),
    weather: weatherForEnvironment(base.weather, base.environment, env),
  };
}

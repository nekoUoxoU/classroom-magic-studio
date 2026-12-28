import { curtainsForTimeOfDay } from './cinematic';
import { getTimeOfDayExteriorPatch } from './exterior';
import { clampLightingPatch, getTimeOfDayLightingPatch } from './lighting';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_PRESETS } from './presets';
import type { EnvironmentSettings, StudioState } from './types';

/**
 * What a click on a number goes back to: the settings of a fresh start, with the ones that
 * follow the time of day (sun, fog, ...) as they are right after choosing the current one.
 */
export function getInitialSettings(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'morningDawn' | 'morningLeaves'>,
): StudioState {
  const base = DEFAULT_STUDIO_STATE;
  const { timeOfDay } = environment;
  return {
    ...base,
    scene: curtainsForTimeOfDay(base.scene, base.environment.timeOfDay, timeOfDay),
    lighting: clampLightingPatch(base.lighting, getTimeOfDayLightingPatch(environment)),
    environment: { ...base.environment, timeOfDay, fogDensity: TIME_OF_DAY_PRESETS[timeOfDay].fogDensity },
    exterior: getTimeOfDayExteriorPatch(timeOfDay, base.exterior),
  };
}

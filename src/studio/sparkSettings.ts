import { clampMagicSettings } from './magic';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSettings } from './types';

/**
 * The settings of one 発動 (flash + sparks). The magic tab holds the usual ones; a spark cue of
 * a camera animation can carry a set of its own.
 */
export const SPARK_SETTING_KEYS = [
  'flashStrength',
  'flashSize',
  'sparkAmount',
  'sparkSpeed',
  'sparkLife',
  'emberRangeCm',
  'emberSize',
  'bloomEmberBrightness',
  'bloomEmberShare',
  'emberFineEnabled',
  'emberFineFloat',
  'emberStreakEnabled',
  'emberRimEnabled',
  'emberSpreadEnabled',
  'emberStaggerEnabled',
  'emberPopEnabled',
  'emberTrail',
  'emberDepthEnabled',
  'emberCandleGlow',
] as const satisfies ReadonlyArray<keyof MagicSettings>;

export type SparkSettings = Pick<MagicSettings, (typeof SPARK_SETTING_KEYS)[number]>;

/** Only the spark settings out of a wider set, every value in range. */
export function sparkSettingsOf(from: Partial<MagicSettings>): SparkSettings {
  const defaults = DEFAULT_STUDIO_STATE.magic;
  // Values of the wrong type (damaged saved data) count as missing.
  const given = SPARK_SETTING_KEYS.filter((key) => typeof from[key] === typeof defaults[key]);
  const checked = clampMagicSettings(defaults, Object.fromEntries(given.map((key) => [key, from[key]])));
  return Object.fromEntries(SPARK_SETTING_KEYS.map((key) => [key, checked[key]])) as unknown as SparkSettings;
}

/** Saved spark settings of a cue; nothing when it has none (then the magic tab's count). */
export const sparksFrom = (v: unknown): { sparks?: SparkSettings } =>
  v && typeof v === 'object' && !Array.isArray(v) ? { sparks: sparkSettingsOf(v) } : {};

export const sameSparkSettings = (a: SparkSettings, b: SparkSettings): boolean =>
  SPARK_SETTING_KEYS.every((key) => a[key] === b[key]);

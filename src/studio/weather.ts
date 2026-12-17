/**
 * Weather (天気). Independent of the time of day, so any combination works (e.g. 魔界＋雷).
 * 'clear' = no weather effect (the scene looks exactly as before weather existed).
 * 'thunder' = lightning flashes only (no rain): see thunder.ts.
 */

export type WeatherType = 'clear' | 'thunder';

export const WEATHER_ORDER: WeatherType[] = ['clear', 'thunder'];

export const WEATHER_LABELS: Record<WeatherType, { labelJa: string; descJa: string }> = {
  clear: { labelJa: 'なし', descJa: '天気の演出なし' },
  thunder: { labelJa: '雷', descJa: '不定期に強い閃光（雨なし）' },
};

export interface ThunderSettings {
  /** Shortest / longest time between two strikes (s); each wait is random in between. */
  intervalMinSec: number;
  intervalMaxSec: number;
  /** Peak strength of a flash (0-2). */
  intensity: number;
  /** Time for a flash to fall to 1/e of its peak (s). */
  decaySec: number;
  /** Chance that a strike flickers 2+ times. */
  multiFlashChance: number;
  /** Most flickers in one strike (1-4). */
  maxFlashes: number;
  /** How much the flash lights the sky and clouds (0-2). */
  skyAmount: number;
  /** How much the flash lights the room through the windows (0-2). */
  roomAmount: number;
  /** Flash colour for 朝・昼・夕方・夜・深夜 (blue-white). */
  flashColor: string;
  /** Flash colour for 魔界 (warm). Used automatically while 魔界 is selected. */
  flashColorMakai: string;
}

export interface WeatherSettings {
  type: WeatherType;
  thunder: ThunderSettings;
}

export const DEFAULT_THUNDER_SETTINGS: ThunderSettings = {
  intervalMinSec: 5,
  intervalMaxSec: 15,
  intensity: 1,
  decaySec: 0.35,
  multiFlashChance: 0.6,
  maxFlashes: 3,
  skyAmount: 1,
  roomAmount: 1,
  flashColor: '#dfe6ff',
  flashColorMakai: '#ffe2d2',
};

export const DEFAULT_WEATHER_SETTINGS: WeatherSettings = {
  type: 'clear',
  thunder: DEFAULT_THUNDER_SETTINGS,
};

/** Never two strikes closer than this (s), so the picture can't stay washed out. */
export const THUNDER_MIN_GAP_SEC = 1.5;

export const THUNDER_RANGES = {
  intervalMinSec: [THUNDER_MIN_GAP_SEC, 60],
  intervalMaxSec: [2, 120],
  intensity: [0, 2],
  decaySec: [0.08, 1.5],
  multiFlashChance: [0, 1],
  maxFlashes: [1, 4],
  skyAmount: [0, 2],
  roomAmount: [0, 2],
} as const;

function clampNum(v: unknown, def: number, range: readonly [number, number]): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
  return Math.min(range[1], Math.max(range[0], n));
}

function colorOr(v: unknown, def: string): string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : def;
}

export function resolveThunderSettings(t: Partial<ThunderSettings> | undefined | null): ThunderSettings {
  const d = DEFAULT_THUNDER_SETTINGS;
  const r = THUNDER_RANGES;
  const intervalMinSec = clampNum(t?.intervalMinSec, d.intervalMinSec, r.intervalMinSec);
  const intervalMaxSec = Math.max(
    intervalMinSec,
    clampNum(t?.intervalMaxSec, d.intervalMaxSec, r.intervalMaxSec),
  );
  return {
    intervalMinSec,
    intervalMaxSec,
    intensity: clampNum(t?.intensity, d.intensity, r.intensity),
    decaySec: clampNum(t?.decaySec, d.decaySec, r.decaySec),
    multiFlashChance: clampNum(t?.multiFlashChance, d.multiFlashChance, r.multiFlashChance),
    maxFlashes: Math.round(clampNum(t?.maxFlashes, d.maxFlashes, r.maxFlashes)),
    skyAmount: clampNum(t?.skyAmount, d.skyAmount, r.skyAmount),
    roomAmount: clampNum(t?.roomAmount, d.roomAmount, r.roomAmount),
    flashColor: colorOr(t?.flashColor, d.flashColor),
    flashColorMakai: colorOr(t?.flashColorMakai, d.flashColorMakai),
  };
}

/** Full, clamped weather settings from possibly missing (older) values. */
export function resolveWeather(w: Partial<WeatherSettings> | undefined | null): WeatherSettings {
  return {
    type: w?.type === 'thunder' ? 'thunder' : 'clear',
    thunder: resolveThunderSettings(w?.thunder),
  };
}

export function patchWeather(
  prev: WeatherSettings | undefined,
  patch: { type?: WeatherType; thunder?: Partial<ThunderSettings> },
): WeatherSettings {
  const base = resolveWeather(prev);
  return resolveWeather({
    type: patch.type ?? base.type,
    thunder: { ...base.thunder, ...patch.thunder },
  });
}

/** The flash colour in use: warm for 魔界, blue-white for every other time of day. */
export function thunderFlashColorFor(timeOfDay: string, thunder: ThunderSettings): string {
  return timeOfDay === 'makai' ? thunder.flashColorMakai : thunder.flashColor;
}

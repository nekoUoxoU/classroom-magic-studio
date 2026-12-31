import type { TimeOfDay } from './types';

type Rgb = readonly [number, number, number];

/** Colours of the extinguish smoke (linear), before exposure. */
export interface CandleSmokeLook {
  light: Rgb;
  shade: Rgb;
  glow: Rgb;
}

/** Warm grey lit by the last of the candle light, made for a dark room. */
const DARK_ROOM: CandleSmokeLook = {
  light: [0.47, 0.285, 0.165],
  shade: [0.045, 0.058, 0.08],
  glow: [0.55, 0.088, 0.0066],
};
/** Whitish: the warm grey reads as dirt against a daylit or lamp-lit room. */
const BRIGHT_ROOM: CandleSmokeLook = {
  light: [0.6, 0.6, 0.62],
  shade: [0.12, 0.12, 0.14],
  glow: [0.3, 0.06, 0.01],
};

/** day: how whitish (0..1). gain: dims the smoke with the room, or it would glow in the dark. */
const ROOM: Record<TimeOfDay, { day: number; gain: number }> = {
  morning: { day: 0.85, gain: 0.7 },
  day: { day: 1, gain: 1 },
  evening: { day: 0.35, gain: 0.85 },
  night: { day: 0, gain: 0.6 },
  midnight: { day: 0, gain: 0.4 },
  makai: { day: 0, gain: 0.45 },
};
const LAMP_LIT = { day: 0.8, gain: 1 };

const mix = (a: Rgb, b: Rgb, t: number, gain: number): Rgb => [
  (a[0] + (b[0] - a[0]) * t) * gain,
  (a[1] + (b[1] - a[1]) * t) * gain,
  (a[2] + (b[2] - a[2]) * t) * gain,
];

export function candleSmokeLook(timeOfDay: TimeOfDay, ceilingLightsOn: boolean): CandleSmokeLook {
  const room = ROOM[timeOfDay] ?? ROOM.night;
  const t = Math.max(room.day, ceilingLightsOn ? LAMP_LIT.day : 0);
  const gain = Math.max(room.gain, ceilingLightsOn ? LAMP_LIT.gain : 0);
  return {
    light: mix(DARK_ROOM.light, BRIGHT_ROOM.light, t, gain),
    shade: mix(DARK_ROOM.shade, BRIGHT_ROOM.shade, t, gain),
    glow: mix(DARK_ROOM.glow, BRIGHT_ROOM.glow, t, gain),
  };
}

/** How far each candle's smoke runs ahead, so that four put out together do not move alike. */
const RATE = [1, 1.09, 1.05, 1.15];

/** Frame (0..SILK_SMOKE_LAST_FRAME) of the precomputed smoke, or null once it has dissolved. */
export const SILK_SMOKE_LAST_FRAME = 63;
export function candleSmokeFrame(normalizedAge: number, candleIndex: number): number | null {
  const f = normalizedAge * RATE[candleIndex % RATE.length] * SILK_SMOKE_LAST_FRAME;
  return f < SILK_SMOKE_LAST_FRAME ? f : null;
}

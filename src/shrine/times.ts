import type { Vec3 } from './layout';

/** Light of each time of day. Colours given as numbers are linear light, the others are CSS. */
export type TimeId = 'morning' | 'day' | 'evening' | 'night';

export interface Mood {
  label: string;
  /** Towards the sun, or the moon at night. */
  sun: Vec3;
  sunColour: string;
  sunPower: number;
  exposure: number;
  /** Light from all around: the far forest's own, and the sky above against the ground below. */
  ambient: number;
  sky: [string, string, number];
  /** Light thrown back onto the shrine's front. */
  bounce: [string, number];
  /** The far forest: how much of its colour stays, a tint, light around the opening, sky overhead. */
  far: { colour: number; tint: Vec3; glow: Vec3; overhead: Vec3 };
  /** Moist air: where it begins (m), how dense, and its colour low, high and around the opening. */
  air: { from: number; density: number; low: Vec3; high: Vec3; glow: Vec3 };
  /** Colour and strength of the shafts of light. */
  shafts: Vec3;
  /** Mist on the ground: its own colour, and what the sun adds to it. */
  mist: { shade: Vec3; sunny: Vec3 };
  /** How brightly the stone lanterns seem to burn against the light of the time. */
  lamps: number;
  /** How far the blue filter goes at most: a sunset must still burn, moonlight is blue already. */
  blue: number;
  /** Floating dust, or fireflies. */
  motes: { colour: Vec3; fireflies: boolean };
  /** Tint of the out-of-focus leaves close to the eye. */
  nearLeaves: string;
  /** Tints of dark and bright parts while the cinema camera is on. */
  film: { shade: Vec3; light: Vec3 };
  /** How far bright places bleed. */
  bloom: number;
  moon: boolean;
}

export const TIMES: Record<TimeId, Mood> = {
  // Low pale gold from the left through thick mist, the shade still blue.
  morning: {
    label: '朝',
    sun: [-0.62, 0.72, -0.62],
    sunColour: '#ffb066',
    sunPower: 20,
    exposure: 0.95,
    ambient: 0.5,
    sky: ['#6fa6f2', '#22365a', 1.7],
    bounce: ['#ffe6c8', 3],
    far: { colour: 0.55, tint: [0.3, 0.45, 0.68], glow: [0.75, 0.4, 0.14], overhead: [0.7, 0.8, 1.2] },
    air: { from: 7.5, density: 0.085, low: [0.075, 0.13, 0.215], high: [0.15, 0.235, 0.34], glow: [0.44, 0.25, 0.09] },
    shafts: [0.2, 0.128, 0.052],
    mist: { shade: [0.17, 0.25, 0.37], sunny: [0.16, 0.1, 0.045] },
    lamps: 0.45,
    blue: 0.8,
    motes: { colour: [1, 0.94, 0.78], fireflies: false },
    nearLeaves: '#dfe9e6',
    film: { shade: [0.88, 0.99, 1.14], light: [1.05, 1, 0.93] },
    bloom: 0.32,
    moon: false,
  },
  day: {
    label: '昼',
    sun: [0.3, 1, -0.55],
    sunColour: '#ffe2b0',
    sunPower: 20,
    exposure: 1.02,
    ambient: 0.82,
    sky: ['#9cc6ee', '#22343a', 0.95],
    bounce: ['#fff0dc', 3.4],
    far: { colour: 1, tint: [1, 1, 1], glow: [0, 0, 0], overhead: [0.9, 0.95, 1.5] },
    air: { from: 12, density: 0.06, low: [0.1, 0.165, 0.15], high: [0.24, 0.36, 0.26], glow: [0.17, 0.27, 0.36] },
    shafts: [0.15, 0.135, 0.099],
    mist: { shade: [0.24, 0.31, 0.29], sunny: [0.13, 0.12, 0.085] },
    lamps: 0.2,
    blue: 1,
    motes: { colour: [0.95, 1, 0.78], fireflies: false },
    nearLeaves: '#ffffff',
    film: { shade: [0.92, 1.01, 1.04], light: [1.03, 1.01, 0.95] },
    bloom: 0.28,
    moon: false,
  },
  // The sun stands low behind the shrine: everything towards it burns, everything else sinks.
  evening: {
    label: '夕方',
    sun: [0.34, 0.52, -0.84],
    sunColour: '#ff8a3c',
    sunPower: 22,
    exposure: 0.98,
    ambient: 0.42,
    sky: ['#7a7ed8', '#2c2230', 1.25],
    bounce: ['#ffb27a', 3.2],
    far: { colour: 0.35, tint: [0.62, 0.34, 0.27], glow: [1.25, 0.36, 0.06], overhead: [0.7, 0.35, 0.35] },
    air: { from: 8, density: 0.06, low: [0.085, 0.055, 0.085], high: [0.25, 0.115, 0.09], glow: [0.6, 0.19, 0.03] },
    shafts: [0.2, 0.082, 0.024],
    mist: { shade: [0.15, 0.09, 0.12], sunny: [0.24, 0.09, 0.025] },
    lamps: 0.85,
    blue: 0.4,
    motes: { colour: [1, 0.68, 0.35], fireflies: false },
    nearLeaves: '#d8a888',
    film: { shade: [0.95, 0.92, 1.12], light: [1.06, 0.99, 0.9] },
    bloom: 0.34,
    moon: false,
  },
  // Moonlight, and fireflies among the ferns.
  night: {
    label: '夜',
    sun: [0.26, 1, -0.6],
    sunColour: '#8fb4ff',
    sunPower: 4.2,
    exposure: 1.0,
    ambient: 0.75,
    sky: ['#5a7ec8', '#101a2c', 0.6],
    bounce: ['#a9c0ff', 1.3],
    far: { colour: 0.25, tint: [0.022, 0.04, 0.085], glow: [0.075, 0.13, 0.26], overhead: [0.6, 0.9, 1.6] },
    air: { from: 8, density: 0.06, low: [0.007, 0.014, 0.03], high: [0.018, 0.034, 0.068], glow: [0.055, 0.1, 0.2] },
    shafts: [0.02, 0.034, 0.066],
    mist: { shade: [0.02, 0.036, 0.07], sunny: [0.018, 0.03, 0.055] },
    lamps: 0.8,
    blue: 0.7,
    motes: { colour: [0.85, 1.25, 0.25], fireflies: true },
    nearLeaves: '#26344e',
    film: { shade: [0.88, 0.97, 1.16], light: [0.98, 1.01, 1.03] },
    bloom: 0.5,
    moon: true,
  },
};

export const TIME_ORDER: TimeId[] = ['morning', 'day', 'evening', 'night'];

export function timeFrom(value: string | null | undefined): TimeId | null {
  return TIME_ORDER.find((id) => id === value) ?? null;
}

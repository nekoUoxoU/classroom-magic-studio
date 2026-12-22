/**
 * 魔界 (makai) sky: the red gradient, the large black moon with a glowing red rim and the
 * long, horizontally stretched grey clouds. Everything is drawn inside the existing sky-dome
 * shader (no extra meshes); this module only holds the adjustable values, their defaults
 * and their ranges, so each part can be tuned on its own later.
 *
 * The values only affect the sky. The room's light in 魔界 comes from the time-of-day preset
 * (night-level brightness), never from these colours.
 */

export interface MakaiMoonSettings {
  /** Across the window wall, like the sun: negative = chalkboard side, positive = back. */
  azimuthDeg: number;
  /** Above the horizon. */
  elevationDeg: number;
  /** Apparent radius. */
  radiusDeg: number;
  /** Body colour: a soft, dark grey-black (not pure black). */
  bodyColor: string;
  /** Colour of the glowing outline. */
  rimColor: string;
  /** Brightness of the outline (0 = no outline). */
  rimIntensity: number;
  /** Width of the outline, as a fraction of the radius. */
  rimWidth: number;
  /** Soft red glow outside the outline (0 = none). */
  glow: number;
  /** true = the moon is drawn over the clouds; false = clouds pass in front of it. */
  inFrontOfClouds: boolean;
}

export interface MakaiCloudSettings {
  /** Lit side of the clouds (dark grey). */
  color: string;
  /** Shaded side of the clouds. */
  shadeColor: string;
  /** How much the clouds are stretched sideways (1 = round puffs like the other times). */
  stretch: number;
  /** Lowest / highest sky height (0 = horizon, 1 = zenith) where the clouds sit. */
  bandLow: number;
  bandHigh: number;
  /** Opacity multiplier (1 = like the other times). */
  opacity: number;
  /** Extra cloud cover on top of the shared 「雲の量」 slider (0 = same as the other times). */
  cover: number;
  /** How much low clouds take on the horizon colour (1 = like the other times, 0 = stay dark). */
  horizonBlend: number;
  /** Drift speed multiplier (1 = like the other times). */
  speed: number;
}

export interface MakaiSkySettings {
  /** Zenith: deep, dark crimson. */
  topColor: string;
  /** Horizon: lighter, brighter red-orange. */
  horizonColor: string;
  /** Height (0 = horizon, 1 = zenith) where the gradient reaches the zenith colour. */
  gradientHeight: number;
  /** Slow, uneasy churning of the sky's brightness (0 = flat gradient). */
  veil: number;
  /** 教室の赤み: tints the whole classroom picture red (0 = none, 1 = deep red monochrome). */
  roomTint: number;
  /** 教室の明るさ: multiplies the 魔界 room light (1 = default, about as dark as 深夜). Candles are not affected. */
  roomBrightness: number;
  moon: MakaiMoonSettings;
  clouds: MakaiCloudSettings;
}

export const DEFAULT_MAKAI_SKY: MakaiSkySettings = {
  topColor: '#3a0608',
  horizonColor: '#d0532c',
  gradientHeight: 0.3,
  veil: 0.6,
  roomTint: 0.5,
  roomBrightness: 1,
  moon: {
    azimuthDeg: 14,
    elevationDeg: 14,
    radiusDeg: 6.5,
    bodyColor: '#2b2426',
    rimColor: '#ff3a1a',
    rimIntensity: 1,
    rimWidth: 0.06,
    glow: 0.6,
    inFrontOfClouds: true,
  },
  clouds: {
    color: '#3a3638',
    shadeColor: '#1e1b1c',
    stretch: 4.5,
    bandLow: 0.03,
    bandHigh: 0.5,
    opacity: 0.85,
    cover: 0.3,
    horizonBlend: 0.15,
    speed: 0.6,
  },
};

export const MAKAI_SKY_RANGES = {
  veil: [0, 1],
  roomTint: [0, 1],
  roomBrightness: [0.3, 2.5],
  gradientHeight: [0.1, 1],
  moon: {
    azimuthDeg: [-60, 60],
    elevationDeg: [5, 70],
    radiusDeg: [2, 14],
    rimIntensity: [0, 3],
    rimWidth: [0.01, 0.2],
    glow: [0, 2],
  },
  clouds: {
    stretch: [1, 8],
    bandLow: [0, 0.6],
    bandHigh: [0.1, 1],
    opacity: [0, 1],
    cover: [0, 0.6],
    horizonBlend: [0, 1],
    speed: [0, 3],
  },
} as const;

function clampNum(v: unknown, def: number, range: readonly [number, number]): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
  return Math.min(range[1], Math.max(range[0], n));
}

function colorOr(v: unknown, def: string): string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : def;
}

export type MakaiSkyPatch = Partial<Omit<MakaiSkySettings, 'moon' | 'clouds'>> & {
  moon?: Partial<MakaiMoonSettings>;
  clouds?: Partial<MakaiCloudSettings>;
};

/** Full, clamped settings from possibly missing / older / partial values. */
export function resolveMakaiSky(s: MakaiSkyPatch | undefined | null): MakaiSkySettings {
  const d = DEFAULT_MAKAI_SKY;
  const r = MAKAI_SKY_RANGES;
  const m = s?.moon ?? {};
  const c = s?.clouds ?? {};
  const bandLow = clampNum(c.bandLow, d.clouds.bandLow, r.clouds.bandLow);
  const bandHigh = Math.max(
    bandLow + 0.05,
    clampNum(c.bandHigh, d.clouds.bandHigh, r.clouds.bandHigh),
  );
  return {
    topColor: colorOr(s?.topColor, d.topColor),
    horizonColor: colorOr(s?.horizonColor, d.horizonColor),
    gradientHeight: clampNum(s?.gradientHeight, d.gradientHeight, r.gradientHeight),
    veil: clampNum(s?.veil, d.veil, r.veil),
    roomTint: clampNum(s?.roomTint, d.roomTint, r.roomTint),
    roomBrightness: clampNum(s?.roomBrightness, d.roomBrightness, r.roomBrightness),
    moon: {
      azimuthDeg: clampNum(m.azimuthDeg, d.moon.azimuthDeg, r.moon.azimuthDeg),
      elevationDeg: clampNum(m.elevationDeg, d.moon.elevationDeg, r.moon.elevationDeg),
      radiusDeg: clampNum(m.radiusDeg, d.moon.radiusDeg, r.moon.radiusDeg),
      bodyColor: colorOr(m.bodyColor, d.moon.bodyColor),
      rimColor: colorOr(m.rimColor, d.moon.rimColor),
      rimIntensity: clampNum(m.rimIntensity, d.moon.rimIntensity, r.moon.rimIntensity),
      rimWidth: clampNum(m.rimWidth, d.moon.rimWidth, r.moon.rimWidth),
      glow: clampNum(m.glow, d.moon.glow, r.moon.glow),
      inFrontOfClouds:
        typeof m.inFrontOfClouds === 'boolean' ? m.inFrontOfClouds : d.moon.inFrontOfClouds,
    },
    clouds: {
      color: colorOr(c.color, d.clouds.color),
      shadeColor: colorOr(c.shadeColor, d.clouds.shadeColor),
      stretch: clampNum(c.stretch, d.clouds.stretch, r.clouds.stretch),
      bandLow,
      bandHigh: Math.min(r.clouds.bandHigh[1], bandHigh),
      opacity: clampNum(c.opacity, d.clouds.opacity, r.clouds.opacity),
      cover: clampNum(c.cover, d.clouds.cover, r.clouds.cover),
      horizonBlend: clampNum(c.horizonBlend, d.clouds.horizonBlend, r.clouds.horizonBlend),
      speed: clampNum(c.speed, d.clouds.speed, r.clouds.speed),
    },
  };
}

/** Applies a partial change (moon / clouds merged field by field) and clamps the result. */
export function patchMakaiSky(
  prev: MakaiSkySettings | undefined,
  patch: MakaiSkyPatch | undefined,
): MakaiSkySettings {
  const base = resolveMakaiSky(prev);
  if (!patch) return base;
  return resolveMakaiSky({
    ...base,
    ...patch,
    moon: { ...base.moon, ...patch.moon },
    clouds: { ...base.clouds, ...patch.clouds },
  });
}

/**
 * Unit direction of the moon (same convention as the sun: the windows face -X, so a moon at
 * azimuth 0 sits straight out of the windows).
 */
export function makaiMoonDirection(moon: Pick<MakaiMoonSettings, 'azimuthDeg' | 'elevationDeg'>): [number, number, number] {
  const e = (moon.elevationDeg * Math.PI) / 180;
  const a = (moon.azimuthDeg * Math.PI) / 180;
  const cosE = Math.cos(e);
  return [-cosE * Math.cos(a), Math.sin(e), cosE * Math.sin(a)];
}

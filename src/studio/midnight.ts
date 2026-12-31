import type { CinematicLook } from './cinematic';
import type { EveningStyleSpec } from './evening';
import type { EnvironmentSettings, MidnightStyle } from './types';
import { patchWeather, resolveWeather, type WeatherSettings } from './weather';

export interface MidnightStyleSpec extends EveningStyleSpec {
  /** Colours of its button (the midnight skies all look black there). */
  swatch: [string, string];
  /** The moon of the window view; missing = the plain midnight sky, where the moon is out of sight. */
  moon?: {
    /** Height in the sky, as a share of the height its light comes from. Null = below the horizon. */
    heightShare: number | null;
    /** Angular radius (radians) */
    radius?: number;
    tint?: [number, number, number];
    /** Brightness of the stars around it (1 = as in 夜). */
    stars?: number;
  };
  /** Green light of the emergency exit sign, through the glass of the front corridor door. */
  exitLight?: boolean;
  /** Choosing this style switches the weather to 雷, leaving it switches it off. */
  thunder?: boolean;
}

/** Wide open, so that the moon and the flashes show between them. */
const OPEN = { curtainOpenness: 0.88, curtainBlackout: 0.7 };

const MIDNIGHT_LOOK: Partial<CinematicLook> = {
  bloomGain: 1.4,
  dustGain: 1.2,
  flameGain: 1.4,
  woodMatte: 0.6,
  shaftPhase: [0.26, 1.5, 0.55],
  shaftAway: 0.1,
  shaftBlend: 1,
  shaftOutdoors: 0.4,
  shaftSmooth: true,
  highlightKnee: 0.75,
  floorKnee: 1.6,
  floorSunLit: 0.6,
  floorSunGlare: [0.3, 0.33, 0.38],
};

export const MIDNIGHT_STYLE_ORDER: readonly MidnightStyle[] = [
  'candlelight',
  'coppermoon',
  'silver',
  'exitlight',
  'thunder',
  'plain',
];

export const MIDNIGHT_STYLES: Record<MidnightStyle, MidnightStyleSpec> = {
  candlelight: {
    labelJa: '蝋燭だけの闇',
    swatch: ['#05070d', '#e0701c'],
    description: '月のない夜。蝋燭の届く範囲だけが浮かび上がります',
    preset: {
      skyTopColor: '#03050c',
      skyHorizonColor: '#0c1424',
      fogColor: '#05070c',
      sunDiscIntensity: 0,
      sunColor: '#33466e',
      sunIntensity: 0.12,
      volumetricIntensity: 0.03,
      hemiSkyColor: '#18233c',
      hemiGroundColor: '#0a0806',
      hemiIntensity: 0.13,
      windowFillIntensity: 0.1,
      ambientIntensity: 0.035,
      environmentLight: 0.025,
      shadowDarknessNote: '月のない闇に、蝋燭の灯りだけが浮かぶ教室',
    },
    mood: {},
    moon: { heightShare: null },
    look: {
      ...MIDNIGHT_LOOK,
      exposureGain: 1.15,
      bloomGain: 2.2,
      flameGain: 2.1,
      candleGain: 5.5,
      shaftGain: 0.4,
      shadowTint: [0.92, 0.97, 1.1],
      highlightTint: [1.07, 1, 0.9],
      vignette: 0.4,
    },
    curtains: OPEN,
  },
  coppermoon: {
    labelJa: '沈みかけの赤銅の月',
    swatch: ['#12142c', '#d98a4e'],
    description: '山際に沈みかけた大きな月から、赤銅色の光が低く差し込みます',
    preset: {
      skyTopColor: '#03040b',
      skyHorizonColor: '#0e1022',
      fogColor: '#140c16',
      sunDiscIntensity: 0.12,
      sunColor: '#d98a4e',
      sunIntensity: 0.95,
      sunElevationDeg: 14,
      sunAzimuthDeg: -29,
      volumetricColor: '#c98452',
      volumetricIntensity: 0.4,
      hemiSkyColor: '#2c3666',
      hemiGroundColor: '#120a0c',
      hemiIntensity: 0.16,
      windowFillIntensity: 0.12,
      ambientColor: '#1e1834',
      ambientIntensity: 0.05,
      environmentLight: 0.035,
      shadowDarknessNote: '沈みかけた月の赤銅色の光と、藍色の陰',
    },
    mood: { ridgeColor: '#0c0a14', groundTint: '#15110f' },
    // Redder than this and it reads as 魔界
    moon: { heightShare: 0.57, radius: 0.07, tint: [2.1, 1, 0.45] },
    look: {
      ...MIDNIGHT_LOOK,
      sunGain: 1.6,
      exposureGain: 1.05,
      bloomGain: 1.1,
      candleGain: 1.6,
      shaftGain: 1.7,
      shaftContrast: 1.7,
      shaftFalloff: 0.5,
      shaftRays: 0.7,
      shaftOutdoors: 0.12,
      floorSunGlare: [0.3, 0.2, 0.13],
      shadowTint: [0.88, 0.95, 1.2],
      highlightTint: [1.04, 0.99, 0.95],
      vignette: 0.4,
    },
    curtains: OPEN,
  },
  silver: {
    labelJa: '色の消えた月夜',
    swatch: ['#17181b', '#c9ccd2'],
    description: '教室は白黒に近づき、蝋燭と魔法のまわりだけに色が残ります',
    // Nearly neutral light: anything bluer would count as magic and keep its colour (desaturate)
    preset: {
      skyTopColor: '#060608',
      skyHorizonColor: '#222428',
      fogColor: '#0a0c10',
      sunColor: '#e6eaf0',
      sunIntensity: 1,
      sunElevationDeg: 24,
      sunAzimuthDeg: -29,
      volumetricColor: '#dde1e8',
      volumetricIntensity: 0.5,
      hemiSkyColor: '#4e5156',
      hemiGroundColor: '#0c0c0e',
      hemiIntensity: 0.06,
      windowFillIntensity: 0.08,
      ambientColor: '#20242c',
      ambientIntensity: 0.02,
      environmentLight: 0.02,
      shadowDarknessNote: '白黒の月夜に、蝋燭の色だけが残る教室',
    },
    mood: { ridgeColor: '#0a0c10', groundTint: '#141618' },
    moon: { heightShare: 0.39 },
    look: {
      ...MIDNIGHT_LOOK,
      desaturate: 0.92,
      sunGain: 4,
      exposureGain: 1.05,
      bloomGain: 1,
      flameGain: 2,
      candleGain: 2.8,
      shaftGain: 1.5,
      shaftContrast: 1.6,
      shaftFalloff: 0.5,
      shaftRays: 0.4,
      shaftOutdoors: 0.12,
      floorKnee: 1,
      floorSunLit: 1,
      floorSunGlare: [0.16, 0.17, 0.19],
      shadowTint: [0.95, 0.99, 1.07],
      vignette: 0.5,
    },
    curtains: { curtainOpenness: 0.95, curtainBlackout: 0.7 },
  },
  exitlight: {
    labelJa: '非常灯の緑',
    swatch: ['#06140f', '#38d692'],
    description: '廊下の非常灯が前の扉のガラスから漏れ、蝋燭の橙とぶつかります',
    preset: {
      sunColor: '#4a6a8a',
      sunIntensity: 0.35,
      volumetricIntensity: 0.1,
      hemiSkyColor: '#142c2c',
      hemiGroundColor: '#060a08',
      hemiIntensity: 0.2,
      windowFillIntensity: 0.1,
      ambientColor: '#0c2018',
      ambientIntensity: 0.07,
      environmentLight: 0.035,
      shadowDarknessNote: '廊下から漏れる非常灯の緑と、蝋燭の橙',
    },
    mood: {},
    exitLight: true,
    look: {
      ...MIDNIGHT_LOOK,
      exposureGain: 1.15,
      bloomGain: 1.8,
      flameGain: 1.5,
      candleGain: 3,
      shadowTint: [0.88, 1.04, 1],
      highlightTint: [1.03, 1, 0.94],
      vignette: 0.45,
    },
    curtains: OPEN,
  },
  thunder: {
    labelJa: '遠雷',
    swatch: ['#0a0c18', '#a9b8f0'],
    description: 'ほぼ真っ暗な教室を、稲光の瞬間だけ青白い光の筋が照らします',
    preset: {
      skyTopColor: '#04050b',
      skyHorizonColor: '#10141f',
      sunDiscIntensity: 0,
      sunIntensity: 0.12,
      sunElevationDeg: 19,
      sunAzimuthDeg: -29,
      volumetricColor: '#a9b8f0',
      volumetricIntensity: 0.5,
      hemiIntensity: 0.06,
      windowFillIntensity: 0.06,
      ambientIntensity: 0.02,
      environmentLight: 0.015,
      shadowDarknessNote: '稲光の瞬間だけ現れる教室',
    },
    mood: {
      cloudBaseColor: '#0a0c14',
      cloudLitColor: '#1c2233',
      cloudCover: 0.4,
      ridgeColor: '#05060a',
      groundTint: '#0c0e10',
    },
    moon: { heightShare: null, stars: 0 },
    thunder: true,
    look: {
      ...MIDNIGHT_LOOK,
      exposureGain: 1.05,
      flameGain: 1.6,
      candleGain: 2.5,
      shaftGain: 0,
      flashShaftGain: 11,
      flashRoomGain: 0.32,
      flashSkyGain: 0.7,
      shaftContrast: 1.7,
      shaftFalloff: 0.4,
      shaftRays: 0.8,
      shadowTint: [0.9, 0.95, 1.14],
      vignette: 0.5,
    },
    curtains: OPEN,
  },
  plain: {
    labelJa: 'これまでの深夜',
    swatch: ['#02040a', '#0a1222'],
    description: '演出を加えない、もとの深夜です',
    preset: {},
    mood: {},
    look: null,
  },
};

/** The style in use: only in the 深夜; missing (older settings) or unknown = the plain midnight. */
export function resolveMidnightStyle(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'midnightStyle'>,
): MidnightStyleSpec {
  const id = environment.timeOfDay === 'midnight' ? environment.midnightStyle : undefined;
  return id !== undefined && MIDNIGHT_STYLE_ORDER.includes(id) ? MIDNIGHT_STYLES[id] : MIDNIGHT_STYLES.plain;
}

/** 遠雷 brings its lightning along, and takes it away again. Every other change leaves the weather alone. */
export function weatherForEnvironment(
  weather: WeatherSettings | undefined,
  from: Pick<EnvironmentSettings, 'timeOfDay' | 'midnightStyle'>,
  to: Pick<EnvironmentSettings, 'timeOfDay' | 'midnightStyle'>,
): WeatherSettings {
  const before = resolveMidnightStyle(from).thunder === true;
  const after = resolveMidnightStyle(to).thunder === true;
  return before === after ? resolveWeather(weather) : patchWeather(weather, { type: after ? 'thunder' : 'clear' });
}

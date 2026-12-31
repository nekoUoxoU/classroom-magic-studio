import type { CinematicLook } from './cinematic';
import type { ExteriorTimeMood } from './exterior';
import type { EnvironmentSettings, EveningStyle, SceneSettings, TimeOfDayPreset } from './types';

export interface EveningStyleSpec {
  labelJa: string;
  description: string;
  /** Changes to the 夕方 preset (light and sky colours, sun direction). */
  preset: Partial<TimeOfDayPreset>;
  /** Changes to the 夕方 sky and landscape. */
  mood: Partial<ExteriorTimeMood>;
  /** Changes to NEUTRAL_LOOK. Null = the plain evening, drawn exactly as before the styles. */
  look: Partial<CinematicLook> | null;
  /** Standard curtains of this evening; undefined = the ones of the other times of day. */
  curtains?: Pick<SceneSettings, 'curtainOpenness'> & { curtainBlackout: number };
}

/** Narrow, thick curtains split the low sun into separate beams, as in the morning. */
const HALF_DRAWN = { curtainOpenness: 0.5, curtainBlackout: 0.8 };

const SUNSET_LOOK: Partial<CinematicLook> = {
  bloomGain: 1.3,
  dustGain: 1.6,
  flameGain: 1.5,
  shaftPhase: [0.26, 1.5, 0.55],
  shaftFalloff: 0.4,
  shaftAway: 0.08,
  shaftBlend: 1,
  shaftSmooth: true,
  highlightKnee: 0.75,
  floorKnee: 2.4,
  floorSunLit: 0.3,
};

export const EVENING_STYLE_ORDER: readonly EveningStyle[] = ['beams', 'silhouette', 'afterglow', 'clouds', 'plain'];

export const EVENING_STYLES: Record<EveningStyle, EveningStyleSpec> = {
  beams: {
    labelJa: '朱の光芒',
    description: 'カーテンの間から、朱色の光の筋が差し込みます',
    preset: {
      skyTopColor: '#5a3a6a',
      skyHorizonColor: '#ff8a42',
      sunColor: '#ff8038',
      sunIntensity: 5.5,
      volumetricColor: '#ff8a42',
      volumetricIntensity: 0.9,
      hemiSkyColor: '#8a6aa0',
      hemiIntensity: 0.2,
      windowFillIntensity: 0.14,
      ambientIntensity: 0.05,
      environmentLight: 0.24,
      reflectionTint: '#ffdcc0',
      shadowDarknessNote: 'カーテンの間から伸びる朱色の光の筋',
    },
    mood: {},
    look: {
      ...SUNSET_LOOK,
      // Floor, desks and chairs shine about as strongly as in the plain evening
      bloomGain: 1,
      highlightKnee: 3,
      floorKnee: 6,
      floorSunLit: 0.35,
      sunGain: 2.4,
      skyGain: [2.3, 1.9, 1.7],
      exposureGain: 1.05,
      shaftGain: 6.5,
      shaftContrast: 2,
      shaftRays: 1,
      floorSunGlare: [0.6, 0.5, 0.42],
      shadowTint: [0.95, 0.94, 1.1],
      highlightTint: [1.05, 1, 0.93],
      vignette: 0.25,
    },
    curtains: HALF_DRAWN,
  },
  silhouette: {
    labelJa: '沈む間際の影絵',
    description: '低い太陽の赤い光と、奥の壁まで届く長い影です',
    preset: {
      skyTopColor: '#6a2438',
      skyHorizonColor: '#ff6a28',
      fogColor: '#b04a2c',
      sunColor: '#ff5a1e',
      sunIntensity: 6,
      sunElevationDeg: 7,
      sunAzimuthDeg: -32,
      volumetricColor: '#ff6426',
      volumetricIntensity: 0.9,
      hemiSkyColor: '#4a3560',
      hemiIntensity: 0.08,
      windowFillIntensity: 0.06,
      ambientIntensity: 0.02,
      environmentLight: 0.06,
      reflectionTint: '#ffb898',
      shadowDarknessNote: '沈む間際の赤い光と、奥の壁まで届く長い影',
    },
    mood: { sunDiscSize: 1.6, ridgeColor: '#2a1822', groundTint: '#1c1512' },
    look: {
      ...SUNSET_LOOK,
      sunGain: 3.2,
      skyGain: [3, 2.3, 1.9],
      exposureGain: 1.1,
      shaftGain: 2.6,
      shaftContrast: 1.8,
      shaftRays: 0.7,
      floorSunGlare: [0.7, 0.34, 0.14],
      shadowTint: [0.95, 0.88, 1.05],
      highlightTint: [1.06, 0.98, 0.9],
      vignette: 0.4,
    },
    curtains: HALF_DRAWN,
  },
  afterglow: {
    labelJa: '残照と蝋燭',
    description: '日が沈んだ直後の桃色の空と青紫の陰。蝋燭が目立ちます',
    preset: {
      skyTopColor: '#1f2a66',
      skyHorizonColor: '#f07a82',
      skyBottomColor: '#5a3a66',
      fogColor: '#6a4a78',
      sunDiscIntensity: 0.25,
      sunColor: '#ff7f8a',
      sunIntensity: 1.6,
      sunElevationDeg: 6,
      volumetricColor: '#c88ad0',
      volumetricIntensity: 0.3,
      hemiSkyColor: '#5a66c8',
      hemiGroundColor: '#2a2440',
      hemiIntensity: 0.34,
      windowFillIntensity: 0.25,
      ambientColor: '#4a4a98',
      ambientIntensity: 0.12,
      environmentLight: 0.09,
      reflectionTint: '#dcd2ff',
      shadowDarknessNote: '桃色の残照と青紫の陰に浮かぶ蝋燭の炎',
    },
    mood: {
      cloudBaseColor: '#4a3f78',
      cloudLitColor: '#ff8f8f',
      starAmount: 0.5,
      ridgeColor: '#2c2648',
      groundTint: '#2e2c40',
    },
    look: {
      ...SUNSET_LOOK,
      sunGain: 1.2,
      skyGain: [1.6, 1.5, 1.8],
      exposureGain: 1.15,
      flameGain: 2.6,
      shaftGain: 0.8,
      shaftBlend: 0,
      floorSunGlare: [0.6, 0.4, 0.5],
      shadowTint: [0.88, 0.92, 1.2],
      highlightTint: [1.04, 0.98, 1],
      vignette: 0.3,
    },
  },
  clouds: {
    labelJa: '焼ける雲',
    description: '空いっぱいの雲が、赤く染まります',
    preset: {
      skyTopColor: '#2a1f6e',
      skyHorizonColor: '#ff7a30',
      fogColor: '#c0584a',
      sunColor: '#ff7040',
      sunIntensity: 5,
      sunElevationDeg: 11,
      volumetricColor: '#ff8450',
      volumetricIntensity: 0.45,
      hemiSkyColor: '#b0587a',
      hemiGroundColor: '#4a2020',
      hemiIntensity: 0.34,
      windowFillIntensity: 0.35,
      ambientColor: '#8a4458',
      ambientIntensity: 0.08,
      environmentLight: 0.14,
      reflectionTint: '#ffd2be',
      shadowDarknessNote: '赤く焼けた雲と、教室に回る夕焼けの色',
    },
    mood: {
      cloudBaseColor: '#4a1f52',
      cloudLitColor: '#ff3d18',
      cloudCover: 0.52,
      sunDiscSize: 1.5,
      hazeColor: '#8a3a40',
      ridgeColor: '#2c1830',
      groundTint: '#2a1e1e',
    },
    look: {
      ...SUNSET_LOOK,
      sunGain: 2,
      skyGain: [2.4, 1.9, 2],
      shaftGain: 2,
      shaftBlend: 0.5,
      floorSunGlare: [0.6, 0.32, 0.2],
      shadowTint: [1.02, 0.9, 1.08],
      highlightTint: [1.05, 0.98, 0.94],
      vignette: 0.2,
    },
    curtains: { curtainOpenness: 0.85, curtainBlackout: 0.45 },
  },
  plain: {
    labelJa: 'これまでの夕方',
    description: '演出を加えない、もとの夕方です',
    preset: {},
    mood: {},
    look: null,
  },
};

/** The style in use: only in the 夕方; missing (older settings) or unknown = the plain evening. */
export function resolveEveningStyle(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'eveningStyle'>,
): EveningStyleSpec {
  const id = environment.timeOfDay === 'evening' ? environment.eveningStyle : undefined;
  return id !== undefined && EVENING_STYLE_ORDER.includes(id) ? EVENING_STYLES[id] : EVENING_STYLES.plain;
}

import { DEFAULT_CINEMA, MORNING_CURTAINS, resolveMorningStyle, resolveNightStyle, type LightEnvironment, type MorningEnvironment } from './cinematic';
import { EVENING_STYLES, resolveEveningStyle, type EveningStyleSpec } from './evening';
import { DEFAULT_SKYBOX_SETTINGS } from './skybox';
import { DEFAULT_SCHOOL_PROPS_SETTINGS } from './schoolProps';
import { MIDNIGHT_STYLES, resolveMidnightStyle } from './midnight';
import { DEFAULT_WEATHER_SETTINGS } from './weather';
import { DEFAULT_MAKAI_SKY } from './makaiSky';
import type {
  CameraBookmark,
  CameraMode,
  CameraPose,
  StudioState,
  TimeOfDay,
  TimeOfDayPreset,
} from './types';

// Resolve against Vite's base so the app also works when served from a
// sub-path (e.g. the GitHub Pages previews under /<repo>/pr-12/).
const BASE_URL = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/?$/, '/');

export const DEFAULT_MAGIC_CIRCLE_URL = `${BASE_URL}assets/aistudio/1796964289273_d0fbbbba.jpg`;

// Single source of truth for classroom & ritual desk world coordinates (meters)
export const CLASSROOM_DIMENSIONS = {
  width: 9.8,
  depth: 12.8,
  height: 3.2,
  windowWallX: -4.9,
  corridorWallX: 4.9,
  frontWallZ: -6.4,
  backWallZ: 6.4,
} as const;

export const DESK_DIMENSIONS = {
  width: 0.68,
  depth: 0.48,
  height: 0.74,
  topThickness: 0.024,
  paperSize: 0.39,
  candleCornerOffset: 0.16,
} as const;

// 35 Student Desks Grid (5 Columns x 7 Rows = 35 Desks & 35 Chairs)
// Natural Japanese high school classroom spacing: 1.40m column spacing, 1.30m row spacing
export const CLASSROOM_DESK_COLUMNS = [-2.35, -0.95, 0.45, 1.85, 3.25] as const;
export const CLASSROOM_DESK_ROWS = [-3.45, -2.15, -0.85, 0.45, 1.75, 3.05, 4.35] as const;

/** Distance from the desk's centre back to the centre of a pulled-out chair. */
const PULLED_CHAIR_DISTANCE = 0.42;

export interface ClassroomDeskSpot {
  col: number;
  row: number;
  x: number;
  z: number;
  isRitual: boolean;
  /** Where a pulled-out chair stands. See computeStudentChairPose for the chair's real place. */
  chairZ: number;
}

/**
 * Floor pose of the student desk at (col, row): the grid spot plus the small, fixed per-desk
 * X shift and Y rotation that keep the rows from looking machine-placed. The classroom desks,
 * the bags hanging on them and the ritual props moved onto a desk all use this one formula.
 */
export function computeStudentDeskPose(
  col: number,
  row: number,
): { x: number; z: number; jitterX: number; rotationY: number } {
  const jitterX = ((row * 7 + col * 13) % 5 - 2) * 0.008;
  const rotationY = ((row * 3 + col * 5) % 5 - 2) * 0.008;
  return {
    x: CLASSROOM_DESK_COLUMNS[col] + jitterX,
    z: CLASSROOM_DESK_ROWS[row],
    jitterX,
    rotationY,
  };
}

/**
 * Which student chairs are pushed in under their desk ('i') and which are pulled out ('o').
 * One line per row from the chalkboard, one letter per column from the windows. The ritual
 * chair ('-') has its own place (see ritualPlacement.ts).
 *
 * The user's low camera route passes under the desks at (3,0), (4,2) and (4,4), where a
 * pushed-in chair would be in its way: keep those three pulled out.
 */
const STUDENT_CHAIR_LAYOUT = [
  'iiooi',
  'oiioi',
  'iooio',
  'i-ioi',
  'oiiio',
  'ioooi',
  'oiioi',
] as const;

/** Distance from the desk's centre back to the centre of a pushed-in chair. */
const TUCKED_CHAIR_DISTANCE = 0.125;

export function isStudentChairTucked(col: number, row: number): boolean {
  return STUDENT_CHAIR_LAYOUT[row]?.[col] === 'i';
}

/**
 * Floor pose of the student chair at (col, row), with a small fixed shift and turn per chair.
 * A pushed-in chair has its seat under the desk top and its backrest 4 to 9 cm behind the
 * desk's edge; it is turned less than a pulled-out one so it stays clear of the desk legs.
 */
export function computeStudentChairPose(
  col: number,
  row: number,
): { x: number; z: number; rotationY: number } {
  const { jitterX } = computeStudentDeskPose(col, row);
  const x = CLASSROOM_DESK_COLUMNS[col] + jitterX * 1.5;
  const deskZ = CLASSROOM_DESK_ROWS[row];
  const turn = ((row + col * 2) % 5) - 2;
  if (isStudentChairTucked(col, row)) {
    return {
      x,
      z: deskZ + TUCKED_CHAIR_DISTANCE + ((row * 2 + col) % 4) * 0.015,
      rotationY: turn * 0.015,
    };
  }
  return {
    x,
    z: deskZ + PULLED_CHAIR_DISTANCE + ((row + col) % 3) * 0.015,
    rotationY: turn * 0.035,
  };
}

export function computeClassroomDeskGrid(): ClassroomDeskSpot[] {
  const spots: ClassroomDeskSpot[] = [];
  for (let r = 0; r < CLASSROOM_DESK_ROWS.length; r++) {
    for (let c = 0; c < CLASSROOM_DESK_COLUMNS.length; c++) {
      const x = CLASSROOM_DESK_COLUMNS[c];
      const z = CLASSROOM_DESK_ROWS[r];
      const isRitual =
        Math.abs(x - RITUAL_DESK_POS.x) < 0.05 &&
        Math.abs(z - RITUAL_DESK_POS.z) < 0.05;
      spots.push({
        col: c,
        row: r,
        x,
        z,
        isRitual,
        chairZ: z + PULLED_CHAIR_DISTANCE,
      });
    }
  }
  return spots;
}

// Ritual desk placed in row 3, column 1 from the windows for rich natural window light + classroom depth
export const RITUAL_DESK_POS = {
  x: -0.95,
  y: 0,
  z: 0.45,
} as const;

export const TIME_OF_DAY_ORDER: TimeOfDay[] = [
  'morning',
  'day',
  'evening',
  'night',
  'midnight',
  'makai',
];

export const TIME_OF_DAY_PRESETS: Record<TimeOfDay, TimeOfDayPreset> = {
  morning: {
    id: 'morning',
    labelJa: '朝',
    labelEn: 'Morning',
    timeHint: '06:45',
    skyTopColor: '#5c89c4',
    skyHorizonColor: '#f3cdb4',
    skyBottomColor: '#d9d4df',
    sunDiscColor: '#ffe3b8',
    sunDiscIntensity: 0.85,
    fogColor: '#dce3ee',
    fogDensity: 0.01,
    sunColor: '#ffd29c',
    sunIntensity: 5.2,
    sunElevationDeg: 15,
    sunAzimuthDeg: -20,
    sunPosition: [-16.9, 5.5, -5.9],
    volumetricColor: '#ffdcb0',
    volumetricIntensity: 0.9,
    hemiSkyColor: '#8fb0dd',
    hemiGroundColor: '#5c4e42',
    hemiIntensity: 0.24,
    windowFillColor: '#c9e0ff',
    windowFillIntensity: 0.15,
    ambientColor: '#9eb6d4',
    ambientIntensity: 0.06,
    shadowDarknessNote: 'カーテンの間から差す低い朝日と、青みを帯びた陰',
    defaultCeilingLightsOn: false,
  },
  day: {
    id: 'day',
    labelJa: '昼',
    labelEn: 'Day',
    timeHint: '12:30',
    skyTopColor: '#3176c9',
    skyHorizonColor: '#b9daf5',
    skyBottomColor: '#d8e7f2',
    sunDiscColor: '#fffbe8',
    sunDiscIntensity: 1.0,
    fogColor: '#c9dff2',
    fogDensity: 0.007,
    sunColor: '#fff6e5',
    sunIntensity: 4.4,
    sunElevationDeg: 40,
    sunAzimuthDeg: 12,
    sunPosition: [-14.0, 12.4, 2.9],
    volumetricColor: '#fff5de',
    volumetricIntensity: 0.45,
    hemiSkyColor: '#b8dcff',
    hemiGroundColor: '#695848',
    hemiIntensity: 0.42,
    windowFillColor: '#e0efff',
    windowFillIntensity: 0.32,
    ambientColor: '#bfd4e8',
    ambientIntensity: 0.1,
    shadowDarknessNote: '明瞭で自然な昼間のコントラスト',
    defaultCeilingLightsOn: false,
  },
  evening: {
    id: 'evening',
    labelJa: '夕方',
    labelEn: 'Evening',
    timeHint: '17:40',
    skyTopColor: '#2d3561',
    skyHorizonColor: '#e87846',
    skyBottomColor: '#633748',
    sunDiscColor: '#ff7d3b',
    sunDiscIntensity: 1.18,
    fogColor: '#99584a',
    fogDensity: 0.012,
    sunColor: '#ff8a47',
    sunIntensity: 4.2,
    sunElevationDeg: 16,
    // Reaches the flower on the back shelf and throws its shadow on the wall behind it.
    sunAzimuthDeg: -36,
    sunPosition: [-14.5, 5.2, -10.5],
    volumetricColor: '#ff9c54',
    volumetricIntensity: 0.85,
    hemiSkyColor: '#7a6899',
    hemiGroundColor: '#45281e',
    hemiIntensity: 0.26,
    windowFillColor: '#ff9e66',
    windowFillIntensity: 0.22,
    ambientColor: '#6e4e6e',
    ambientIntensity: 0.07,
    shadowDarknessNote: '朱色の斜光と床へ伸びる長い影',
    defaultCeilingLightsOn: false,
  },
  night: {
    id: 'night',
    labelJa: '夜',
    labelEn: 'Night',
    timeHint: '21:15',
    skyTopColor: '#091124',
    skyHorizonColor: '#1b2b4a',
    skyBottomColor: '#111827',
    sunDiscColor: '#b7cff5',
    sunDiscIntensity: 0.45,
    fogColor: '#111b2e',
    fogDensity: 0.018,
    sunColor: '#7ea6e0',
    sunIntensity: 0.95,
    sunElevationDeg: 28,
    sunAzimuthDeg: -6,
    sunPosition: [-15.7, 10.4, -1.6],
    volumetricColor: '#7aa7e8',
    volumetricIntensity: 0.42,
    hemiSkyColor: '#2a4270',
    hemiGroundColor: '#16151d',
    hemiIntensity: 0.13,
    windowFillColor: '#4c71ab',
    windowFillIntensity: 0.12,
    ambientColor: '#243452',
    ambientIntensity: 0.05,
    shadowDarknessNote: '青白い月明かりと深い闇の輪郭',
    defaultCeilingLightsOn: false,
  },
  midnight: {
    id: 'midnight',
    labelJa: '深夜',
    labelEn: 'Midnight',
    timeHint: '02:00',
    skyTopColor: '#02040a',
    skyHorizonColor: '#0a1222',
    skyBottomColor: '#05070e',
    sunDiscColor: '#8ba8d8',
    sunDiscIntensity: 0.28,
    fogColor: '#070b14',
    fogDensity: 0.024,
    sunColor: '#5878ad',
    sunIntensity: 0.55,
    sunElevationDeg: 36,
    sunAzimuthDeg: 14,
    sunPosition: [-14.7, 11.4, 3.5],
    volumetricColor: '#5b82bf',
    volumetricIntensity: 0.25,
    hemiSkyColor: '#16233d',
    hemiGroundColor: '#0c0c12',
    hemiIntensity: 0.16,
    windowFillColor: '#2d4775',
    windowFillIntensity: 0.2,
    ambientColor: '#121929',
    ambientIntensity: 0.08,
    shadowDarknessNote: '蝋燭の炎が際立つ極限の暗闇',
    defaultCeilingLightsOn: false,
  },
  makai: {
    id: 'makai',
    labelJa: '魔界',
    labelEn: 'Makai',
    timeHint: '—',
    // Sky colours are the UI swatch / defaults; the drawn sky uses exterior.makai (makaiSky.ts).
    skyTopColor: '#3a0608',
    skyHorizonColor: '#d0532c',
    skyBottomColor: '#4a140c',
    // The ordinary sun / moon disc is hidden in 魔界: the black moon replaces it.
    sunDiscColor: '#ff5a3a',
    sunDiscIntensity: 0,
    fogColor: '#2a0b09',
    fogDensity: 0.016,
    // Room light: midnight-level darkness so sparks stand out, only the colours lean to a dull red.
    sunColor: '#c03a28',
    sunIntensity: 0.48,
    sunElevationDeg: 14,
    sunAzimuthDeg: 14,
    sunPosition: [-17.5, 5.2, 4.2],
    volumetricColor: '#a02818',
    volumetricIntensity: 0.22,
    hemiSkyColor: '#7a1a12',
    hemiGroundColor: '#1a0606',
    hemiIntensity: 0.08,
    windowFillColor: '#a02818',
    windowFillIntensity: 0.075,
    ambientColor: '#3a0e0a',
    ambientIntensity: 0.03,
    shadowDarknessNote: '赤黒い空と黒い月、深夜並みに暗い赤い教室（火の粉が映える）',
    defaultCeilingLightsOn: false,
  },
};

export const CAMERA_MODE_LABELS: Record<
  CameraMode,
  { labelJa: string; shortDesc: string }
> = {
  overhead: { labelJa: '真上', shortDesc: '儀式机を真上から俯瞰' },
  angle: { labelJa: '斜め上', shortDesc: '教室の奥行きを斜俯瞰' },
  closeup: { labelJa: '接写', shortDesc: '魔法陣と蝋燭の接写' },
  free: { labelJa: '自由操作', shortDesc: '回転・ズーム・平行移動' },
};

const DAWN_MORNING_PRESET: Partial<TimeOfDayPreset> = {
  fogColor: '#8fa6cc',
  sunColor: '#ffb78a',
  sunIntensity: 5,
  volumetricColor: '#ffc6a4',
  hemiSkyColor: '#4f86d8',
  hemiGroundColor: '#1f2a40',
  hemiIntensity: 0.6,
  windowFillIntensity: 0.1,
  ambientColor: '#3f6cb8',
  ambientIntensity: 0.14,
  environmentLight: 0.085,
  shadowDarknessNote: '深い青の陰と、淡い金色の夜明けの光',
};

/** 光の向きも変える: a sun just above the horizon. */
const DAWN_SUN = { sunElevationDeg: 9, sunAzimuthDeg: -22 };

const LEAFY_MORNING_PRESET: Partial<TimeOfDayPreset> = {
  sunColor: '#ffe4be',
  sunElevationDeg: 24,
  sunAzimuthDeg: -14,
  volumetricColor: '#ffecd0',
  hemiSkyColor: '#b4cbd0',
  ambientIntensity: 0.07,
  shadowDarknessNote: '葉の間から差す細い光の筋と、明るい木漏れ日',
};

/** 夜 with 月光の筋 or 雲間の月. The light comes in steeper than the moon is drawn (see moonElevationDeg). */
const MOONLIT_NIGHT_PRESET: Partial<TimeOfDayPreset> = {
  sunColor: '#b4cbf2',
  sunElevationDeg: 19,
  sunAzimuthDeg: -29,
  volumetricColor: '#9db8e6',
  volumetricIntensity: 0.9,
  hemiSkyColor: '#3a5c98',
  hemiGroundColor: '#0e1424',
  hemiIntensity: 0.16,
  windowFillColor: '#5b86d0',
  windowFillIntensity: 0.2,
  ambientColor: '#1c2f5a',
  ambientIntensity: 0.06,
  environmentLight: 0.05,
  shadowDarknessNote: '窓の満月から差す青白い光の筋と、深い青の陰',
};

/** On top of it, 蝋燭の灯りと月の青: less light besides the candles. */
const CANDLE_NIGHT_PRESET: Partial<TimeOfDayPreset> = {
  sunColor: '#86aef5',
  volumetricColor: '#7fa6f0',
  hemiSkyColor: '#2c4f8c',
  hemiGroundColor: '#0a0e1a',
  hemiIntensity: 0.09,
  windowFillColor: '#4673c4',
  windowFillIntensity: 0.14,
  ambientColor: '#16264c',
  ambientIntensity: 0.04,
  environmentLight: 0.025,
  shadowDarknessNote: '深い青に沈んだ教室と、蝋燭の暖かい灯り',
};
const MIDNIGHT_PRESETS = new Map<EveningStyleSpec, TimeOfDayPreset>(
  Object.values(MIDNIGHT_STYLES).map((style) => [
    style,
    style.look ? { ...TIME_OF_DAY_PRESETS.midnight, ...style.preset } : TIME_OF_DAY_PRESETS.midnight,
  ]),
);
const EVENING_PRESETS = new Map<EveningStyleSpec, TimeOfDayPreset>(
  Object.values(EVENING_STYLES).map((style) => [
    style,
    style.look ? { ...TIME_OF_DAY_PRESETS.evening, ...style.preset } : TIME_OF_DAY_PRESETS.evening,
  ]),
);

/** The studio opens in the morning, set up just as when 朝 is picked. */
const START = getEnvironmentPreset({ timeOfDay: 'morning', morningDawn: true, morningLeaves: true });

export const DEFAULT_STUDIO_STATE: StudioState = {
  scene: {
    showOtherDesks: true,
    showCurtains: true,
    ...MORNING_CURTAINS,
    curtainCount: 8,
    curtainColor: 'linen',
    curtainGapCenterCm: 1.5,
    curtainGapEdgeCm: 1.0,
    curtainGapHemCm: 3.0,
    curtainGapLightBoost: 1,
    chalkboardNotesVisible: false,
    showRitualChair: true,
    ritualPropsDesk: 'ritual',
    showRitualProps: true,
    ritualOffsetX: 0,
    ritualOffsetZ: 0,
  },
  schoolProps: DEFAULT_SCHOOL_PROPS_SETTINGS,
  windows: {
    isOpen: true,
    openness: 0.5,
    animationSpeed: 1.0,
    individualOpenness: null,
  },
  curtainWind: {
    enabled: true,
    strength: 0.85,
    speed: 1.0,
    directionDeg: 20,
  },
  camera: {
    mode: 'overhead',
    fov: 40,
    damping: 0.08,
    activeBookmarkId: null,
    filterVignetteEnabled: false,
    filterVignetteOpacity: 0.75,
    filterVignetteRadius: 0.45,
    filterVignetteSoftness: 0.7,
    filterVignetteShape: 'ellipse',
    filterVignettePierce: 0.8,
    cinemaEnabled: false,
    cinemaBlur: DEFAULT_CINEMA.blur,
    cinemaGlow: DEFAULT_CINEMA.glow,
    cinemaGrain: DEFAULT_CINEMA.grain,
    cinemaFocus: DEFAULT_CINEMA.focus,
  },
  lighting: {
    qualityPreset: 'HIGH',
    ceilingLightsOn: false,
    ceilingIntensity: 1.15,
    ceilingWarmth: 0.25,
    sunIntensity: START.sunIntensity,
    sunColor: START.sunColor,
    sunElevationDeg: START.sunElevationDeg,
    sunAzimuthDeg: START.sunAzimuthDeg,
    shadowsEnabled: true,
    shadowQuality: 'HIGH',
    shadowDarkness: 0.94,
    shadowSoftness: 2.0,
    volumetricEnabled: true,
    volumetricIntensity: START.volumetricIntensity,
    volumetricColor: START.volumetricColor,
    volumetricDensity: 1.0,
    dustAmount: 0.85,
    aoEnabled: true,
    aoIntensity: 1.0,
    aoRadius: 0.42,
    bloomEnabled: true,
    bloomStrength: 0.22,
    exposure: 0.96,
    contrast: 1.08,
    colorTone: 0.06,
  },
  candles: {
    lit: true,
    individualLit: [true, true, true, true],
    intensity: 0.25,
    flickerSpeed: 1.0,
    warmth: 0.72,
    waxColor: '#f3ead8',
    flameScale: 1.0,
    transitionAnimationEnabled: true,
    smokeEnabled: true,
    igniteDurationSec: 0.24,
    extinguishDurationSec: 0.18,
    smokeDensity: 1.0,
    smokeDurationSec: 5.6,
    smokeRiseCm: 30,
  },
  magic: {
    paperTextureUrl: null,
    paperTextureName: null,
    paperTint: '#c9b08a',
    paperAging: 0.62,
    paperRoughness: 0.86,
    paperThickness: 0.0024,
    paperEdgeStyle: 'normal',
    paperCurl: 0.38,
    paperSize: 1.0,
    paperImageFit: 'cover',
    paperImageScaleX: 1.0,
    paperImageScaleY: 1.0,
    paperImageAspectLocked: true,
    paperImageOffsetX: 0.0,
    paperImageOffsetY: 0.0,
    paperWhiteKeyEnabled: false,
    paperWhiteKeyThreshold: 0.12,
    paperWhiteKeySoftness: 0.08,
    paperWhiteKeyEdgeOnly: true,
    visible: true,
    customImageUrl: null,
    customImageName: null,
    circleColor: '#281811',
    circleScale: 0.9,
    circleOffsetX: 0.0,
    circleOffsetY: 0.0,
    circleRotationDeg: 0,
    circleOpacity: 0.94,
    glowIntensity: 0.12,
    glowColor: '#ffb347',
    animationEnabled: true,
    spinAfterAppear: 'stop',
    spinSpeedDegPerSec: 45,
    spinEaseInSec: 0.8,
    spinEaseOutSec: 0.8,
    burnDirection: 'left-to-right',
    burnSpeed: 1.0,
    burnEdgeWidth: 0.09,
    burnIrregularity: 0.55,
    burnGlowEnabled: true,
    circleGlowEnabled: true,
    burnColor: 'redOrange',
    spinOnAppear: true,
    circleLightEnabled: true,
    circleLightIntensity: 1,
    circleLightShadows: true,
    flashStrength: 1,
    sparkAmount: 1,
    sparkSpeed: 1,
    sparkLife: 1,
    flashSize: 1,
    bloomEmberBrightness: 7,
    bloomEmberShare: 1,
    emberPopEnabled: false,
    emberStaggerEnabled: true,
    emberSpreadEnabled: true,
    emberRimEnabled: true,
    emberStreakEnabled: false,
    emberFineEnabled: false,
    emberFineFloat: 0,
    emberRangeCm: 0,
    circleCandleReflect: 1,
    circleCandleGloss: 0.85,
    emberTrail: 1,
    emberSize: 1,
    emberDepthEnabled: true,
    emberCandleGlow: 1,
  },
  environment: {
    timeOfDay: START.id,
    // The standard morning: 夜明けの青と金 with 木漏れ日. Settings saved without them stay as they were.
    morningDawn: true,
    morningLeaves: true,
    // The standard night: 月光の筋 with 雲間の月.
    nightMoonbeams: true,
    nightClouds: true,
    nightCandles: false,
    nightStars: false,
    // 朱の光芒; shown when 夕方 is picked.
    eveningStyle: 'beams',
    // 色の消えた月夜; shown when 深夜 is picked.
    midnightStyle: 'silver',
    sunIntensityMultiplier: 1.0,
    fogDensity: START.fogDensity,
    windowReflection: 0.65,
  },
  exterior: {
    sky: {
      skyColorOverride: null,
      cloudsEnabled: true,
      cloudAmount: 0.48,
      cloudThickness: 0.5,
    },
    trees: {
      selectedTreeId: 'builtin:mixed',
      count: 26,
      heightScale: 0.96,
      sizeScale: 1.0,
      spacing: 4.5,
      distanceFromWindow: 9.8,
      leafColor: '#486d3b',
      leafDensity: 1.0,
    },
    wind: {
      enabled: true,
      speed: 1.05,
      strength: 0.85,
      directionDeg: 35,
    },
    atmosphere: {
      fogEnabled: true,
      hazeStrength: START.fogDensity,
      hazeColorOverride: null,
      farVisibility: 0.95,
    },
    building: { rotationDeg: 0, scale: 1, offsetX: 0, offsetZ: 0, offsetY: 0 },
    mountains: { heightScale: 1 },
    makai: DEFAULT_MAKAI_SKY,
  },
  skybox: DEFAULT_SKYBOX_SETTINGS,
  weather: DEFAULT_WEATHER_SETTINGS,
};

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeFov(fov: number): number {
  return Math.round(clamp(fov, 18, 85));
}

/** Colours and strength only: the direction of the light has its own switch (DAWN_SUN). */
/** The light of an environment, including the switches of 朝 and the styles of 夕方 and 深夜 (see getCinematicLook). */
export function getEnvironmentPreset(
  environment: LightEnvironment,
): TimeOfDayPreset {
  const base = TIME_OF_DAY_PRESETS[environment.timeOfDay] ?? TIME_OF_DAY_PRESETS.evening;
  const night = resolveNightStyle(environment);
  if (night.moonlit) return { ...base, ...MOONLIT_NIGHT_PRESET, ...(night.candles && CANDLE_NIGHT_PRESET) };
  const { dawn, leaves, dawnSun } = resolveMorningStyle(environment);
  if (environment.timeOfDay === 'midnight') return MIDNIGHT_PRESETS.get(resolveMidnightStyle(environment)) ?? base;
  if (environment.timeOfDay === 'evening') return EVENING_PRESETS.get(resolveEveningStyle(environment)) ?? base;
  const style = leaves ? { ...base, ...LEAFY_MORNING_PRESET } : base;
  if (!dawn) return style;
  const towardsDawn = (key: keyof typeof DAWN_SUN) =>
    Math.round((style[key] + (DAWN_SUN[key] - style[key]) * dawnSun) * 10) / 10;
  return {
    ...style,
    ...DAWN_MORNING_PRESET,
    sunElevationDeg: towardsDawn('sunElevationDeg'),
    sunAzimuthDeg: towardsDawn('sunAzimuthDeg'),
  };
}

/**
 * Camera pose for a framing mode. `ritualOffset` is the ritual set's (already clamped)
 * X / Z offset, so the ritual-desk framings follow the set when it is moved.
 */
export function computeCameraPoseForMode(
  mode: CameraMode,
  fov = 40,
  ritualOffset: { x: number; z: number } = { x: 0, z: 0 },
): CameraPose {
  const rx = RITUAL_DESK_POS.x + ritualOffset.x;
  const rz = RITUAL_DESK_POS.z + ritualOffset.z;
  const topY = DESK_DIMENSIONS.height;

  switch (mode) {
    case 'overhead':
      // Slight Z offset (0.03) avoids OrbitControls gimbal lock while remaining truly top-down
      return {
        position: [rx, topY + 0.96, rz + 0.03],
        target: [rx, topY + 0.01, rz],
        fov: normalizeFov(fov),
      };
    case 'angle':
      return {
        position: [rx + 1.22, topY + 0.98, rz + 1.28],
        target: [rx - 0.05, topY + 0.04, rz - 0.05],
        fov: normalizeFov(fov),
      };
    case 'closeup':
      return {
        position: [rx + 0.34, topY + 0.25, rz + 0.44],
        target: [rx - 0.02, topY + 0.05, rz - 0.02],
        fov: normalizeFov(fov),
      };
    case 'free':
    default:
      return {
        position: [rx + 3.2, 2.25, rz + 3.4],
        target: [rx - 0.25, topY + 0.12, rz - 0.4],
        fov: normalizeFov(fov),
      };
  }
}

export function sanitizeBookmarkName(raw: string, fallbackIndex: number): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return `アングル ${fallbackIndex}`;
  }
  return trimmed.slice(0, 32);
}

export function createCameraBookmark(
  name: string,
  pose: CameraPose,
  existingCount: number,
): CameraBookmark {
  return {
    id: `cam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeBookmarkName(name, existingCount + 1),
    position: [
      Number(pose.position[0].toFixed(3)),
      Number(pose.position[1].toFixed(3)),
      Number(pose.position[2].toFixed(3)),
    ],
    target: [
      Number(pose.target[0].toFixed(3)),
      Number(pose.target[1].toFixed(3)),
      Number(pose.target[2].toFixed(3)),
    ],
    fov: normalizeFov(pose.fov),
    createdAt: Date.now(),
  };
}

export const DEFAULT_BOOKMARKS: CameraBookmark[] = [
  {
    id: 'preset-overhead-ritual',
    name: '儀式机 真上フィックス',
    ...computeCameraPoseForMode('overhead', 40),
    createdAt: 1,
  },
  {
    id: 'preset-window-silhouette',
    name: '窓際・黒板ワイド',
    position: [3.4, 1.75, 3.2],
    target: [-1.6, 1.05, -2.1],
    fov: 46,
    createdAt: 2,
  },
  {
    id: 'preset-candle-macro',
    name: '蝋燭越しの魔法陣',
    position: [RITUAL_DESK_POS.x - 0.32, DESK_DIMENSIONS.height + 0.16, RITUAL_DESK_POS.z + 0.38],
    target: [RITUAL_DESK_POS.x + 0.04, DESK_DIMENSIONS.height + 0.03, RITUAL_DESK_POS.z - 0.04],
    fov: 34,
    createdAt: 3,
  },
  {
    id: 'preset-classroom-all-35',
    name: '教室全景（35机）',
    position: [3.8, 2.35, 4.8],
    target: [-0.6, 0.75, -0.9],
    fov: 50,
    createdAt: 4,
  },
  {
    id: 'preset-corridor-wall',
    name: '廊下側の壁（黒板・掲示板）',
    position: [-3.3, 1.62, 0.1],
    target: [4.9, 1.55, 0],
    fov: 50,
    createdAt: 5,
  },
];

/** Camera filter ① (edge vignette) values for the shader, from (possibly older) settings. */
export function resolveCameraVignette(camera: {
  filterVignetteEnabled?: boolean;
  filterVignetteOpacity?: number;
  filterVignetteRadius?: number;
  filterVignetteSoftness?: number;
  filterVignetteShape?: 'ellipse' | 'circle';
  filterVignettePierce?: number;
}): { opacity: number; radius: number; softness: number; circle: boolean; pierce: number } {
  const num = (v: number | undefined, def: number, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def;
  return {
    opacity: camera.filterVignetteEnabled ? num(camera.filterVignetteOpacity, 0.75, 0, 1) : 0,
    radius: num(camera.filterVignetteRadius, 0.45, 0, 1.2),
    softness: num(camera.filterVignetteSoftness, 0.7, 0.02, 1.5),
    circle: camera.filterVignetteShape === 'circle',
    pierce: num(camera.filterVignettePierce, 0.8, 0, 1),
  };
}

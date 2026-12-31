import { resolveNightStyle, type LightEnvironment, type MorningEnvironment } from './cinematic';
import type { LightingSettings, MorningSwitches, NightSwitches, QualityPreset } from './types';
import { clamp, getEnvironmentPreset } from './presets';

export interface QualityTierConfig {
  id: QualityPreset;
  label: string;
  shadowMapSize: 512 | 1024 | 2048 | 4096;
  pixelRatioCap: number;
  aoSamples: number;
  aoScale: number;
  volumetricSteps: number;
  dustCount: number;
  defaultAoEnabled: boolean;
  defaultBloomEnabled: boolean;
}

export const QUALITY_PRESET_ORDER: QualityPreset[] = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];

export const QUALITY_CONFIGS: Record<QualityPreset, QualityTierConfig> = {
  LOW: {
    id: 'LOW',
    label: 'LOW',
    shadowMapSize: 512,
    pixelRatioCap: 1.0,
    aoSamples: 8,
    aoScale: 0.5,
    volumetricSteps: 10,
    dustCount: 140,
    defaultAoEnabled: false,
    defaultBloomEnabled: false,
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'MEDIUM',
    shadowMapSize: 1024,
    pixelRatioCap: 1.5,
    aoSamples: 12,
    aoScale: 0.7,
    volumetricSteps: 14,
    dustCount: 280,
    defaultAoEnabled: true,
    defaultBloomEnabled: true,
  },
  HIGH: {
    id: 'HIGH',
    label: 'HIGH',
    shadowMapSize: 2048,
    pixelRatioCap: 2.0,
    aoSamples: 16,
    aoScale: 0.85,
    volumetricSteps: 20,
    dustCount: 460,
    defaultAoEnabled: true,
    defaultBloomEnabled: true,
  },
  ULTRA: {
    id: 'ULTRA',
    label: 'ULTRA',
    shadowMapSize: 4096,
    pixelRatioCap: 2.0,
    aoSamples: 24,
    aoScale: 1.0,
    volumetricSteps: 26,
    dustCount: 680,
    defaultAoEnabled: true,
    defaultBloomEnabled: true,
  },
};

export const SUN_TARGET_CENTER: [number, number, number] = [-0.55, 0.85, 0.0];

/**
 * Converts solar elevation (degrees above horizon) and azimuth (degrees across the
 * left window wall: negative = chalkboard side -Z, positive = back locker side +Z)
 * into a 3D world position around `target`.
 */
export function computeSunPosition(
  elevationDeg: number,
  azimuthDeg: number,
  target: [number, number, number] = SUN_TARGET_CENTER,
  distance = 18,
): [number, number, number] {
  const elev = (clamp(elevationDeg, 4, 80) * Math.PI) / 180;
  const azim = (clamp(azimuthDeg, -65, 65) * Math.PI) / 180;

  const cosE = Math.cos(elev);
  const dx = -cosE * Math.cos(azim);
  const dy = Math.sin(elev);
  const dz = cosE * Math.sin(azim);

  return [
    Number((target[0] + dx * distance).toFixed(4)),
    Number((target[1] + dy * distance).toFixed(4)),
    Number((target[2] + dz * distance).toFixed(4)),
  ];
}

export function getTimeOfDayLightingPatch(
  environment: LightEnvironment,
): Pick<
  LightingSettings,
  | 'sunIntensity'
  | 'sunColor'
  | 'sunElevationDeg'
  | 'sunAzimuthDeg'
  | 'volumetricColor'
  | 'volumetricIntensity'
> {
  const preset = getEnvironmentPreset(environment);
  return {
    sunIntensity: preset.sunIntensity,
    sunColor: preset.sunColor,
    sunElevationDeg: preset.sunElevationDeg,
    sunAzimuthDeg: preset.sunAzimuthDeg,
    volumetricColor: preset.volumetricColor,
    volumetricIntensity: preset.volumetricIntensity,
  };
}

/**
 * Lighting after a switch of 朝の雰囲気 was changed. Only 木漏れ日 and 光の向きも変える move the
 * sun; otherwise it stays where it is, also when it was moved with the sliders.
 */
export function getMorningStyleLightingPatch(
  environment: LightEnvironment,
  switched: MorningSwitches,
): Partial<LightingSettings> {
  const { sunElevationDeg, sunAzimuthDeg, ...light } = getTimeOfDayLightingPatch(environment);
  const has = (key: keyof MorningSwitches) => switched[key] !== undefined;
  const movesSun =
    has('morningLeaves') ||
    has('morningDawnSun') ||
    (has('morningDawnSunAmount') && environment.morningDawnSun === true) ||
    (has('morningDawn') && environment.morningDawnSun === true);
  return {
    ...(has('morningDawn') || has('morningLeaves') ? light : {}),
    ...(movesSun ? { sunElevationDeg, sunAzimuthDeg } : {}),
  };
}

/**
 * Lighting after a switch of 夜の雰囲気 was changed. The moon only moves when the first switch goes
 * on or the last one off, so a moon placed with the sliders otherwise stays.
 */
export function getNightStyleLightingPatch(
  before: MorningEnvironment,
  after: MorningEnvironment,
  switched: NightSwitches,
): Partial<LightingSettings> {
  if (Object.keys(switched).every((key) => key === 'nightMoonbeamsAmount')) return {};
  const { sunElevationDeg, sunAzimuthDeg, ...light } = getTimeOfDayLightingPatch(after);
  const moves = resolveNightStyle(before).moonlit !== resolveNightStyle(after).moonlit;
  return moves ? { ...light, sunElevationDeg, sunAzimuthDeg } : light;
}

export function applyQualityPresetPatch(preset: QualityPreset): Partial<LightingSettings> {
  const cfg = QUALITY_CONFIGS[preset] ?? QUALITY_CONFIGS.HIGH;
  return {
    qualityPreset: cfg.id,
    shadowQuality: cfg.id,
    aoEnabled: cfg.defaultAoEnabled,
    bloomEnabled: cfg.defaultBloomEnabled,
  };
}

export function clampLightingPatch(
  current: LightingSettings,
  patch: Partial<LightingSettings>,
): LightingSettings {
  const next = { ...current, ...patch };
  return {
    ...next,
    ceilingIntensity: clamp(next.ceilingIntensity, 0, 2.4),
    ceilingWarmth: clamp(next.ceilingWarmth, 0, 1),
    sunIntensity: clamp(next.sunIntensity, 0, 6.0),
    sunElevationDeg: clamp(next.sunElevationDeg, 4, 78),
    sunAzimuthDeg: clamp(next.sunAzimuthDeg, -60, 60),
    shadowDarkness: clamp(next.shadowDarkness, 0.1, 1.0),
    shadowSoftness: clamp(next.shadowSoftness, 0.5, 5.0),
    volumetricIntensity: clamp(next.volumetricIntensity, 0, 2.0),
    volumetricDensity: clamp(next.volumetricDensity, 0.1, 2.0),
    dustAmount: clamp(next.dustAmount, 0, 1.5),
    aoIntensity: clamp(next.aoIntensity, 0, 2.0),
    aoRadius: clamp(next.aoRadius, 0.15, 1.2),
    bloomStrength: clamp(next.bloomStrength, 0, 1.2),
    exposure: clamp(next.exposure, 0.45, 2.0),
    contrast: clamp(next.contrast, 0.75, 1.45),
    colorTone: clamp(next.colorTone, -1.0, 1.0),
  };
}

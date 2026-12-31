import {
  CLASSROOM_DIMENSIONS,
  DEFAULT_STUDIO_STATE,
  TIME_OF_DAY_PRESETS,
  clamp,
} from './presets';
import { resolveEveningStyle } from './evening';
import { resolveMidnightStyle } from './midnight';
import { patchMakaiSky, type MakaiSkyPatch } from './makaiSky';
import type {
  EnvironmentSettings,
  ExteriorAtmosphereSettings,
  ExteriorBuildingSettings,
  ExteriorMountainSettings,
  ExteriorSettings,
  ExteriorSkySettings,
  ExteriorTreeSettings,
  ExteriorWindSettings,
  TimeOfDay,
} from './types';

export type BuiltinTreeSpeciesId =
  | 'builtin:mixed'
  | 'builtin:zelkova'
  | 'builtin:cedar'
  | 'builtin:sakura';

export interface TreeSpeciesOption {
  id: BuiltinTreeSpeciesId;
  labelJa: string;
  descJa: string;
  defaultLeafColor: string;
}

export const BUILTIN_TREE_SPECIES: TreeSpeciesOption[] = [
  {
    id: 'builtin:mixed',
    labelJa: 'ミックス林',
    descJa: '欅・杉・桜の自然な混成林',
    defaultLeafColor: '#486d3b',
  },
  {
    id: 'builtin:zelkova',
    labelJa: '欅（広葉樹）',
    descJa: '枝張りの美しい校庭の広葉樹',
    defaultLeafColor: '#476e38',
  },
  {
    id: 'builtin:cedar',
    labelJa: '杉（針葉樹）',
    descJa: '縦に伸びる層状の常緑針葉樹',
    defaultLeafColor: '#2d4f32',
  },
  {
    id: 'builtin:sakura',
    labelJa: '桜（春木）',
    descJa: '淡紅の花冠が広がる校庭の桜',
    defaultLeafColor: '#eab8c6',
  },
];

export interface ExteriorTimeMood {
  cloudBaseColor: string;
  cloudLitColor: string;
  /** Added to the user's amount of clouds (default 0). */
  cloudCover?: number;
  starAmount: number;
  sunDiscSize: number;
  hazeColor: string;
  hazeStrength: number;
  ridgeColor: string;
  groundTint: string;
}

export const EXTERIOR_TIME_MOODS: Record<TimeOfDay, ExteriorTimeMood> = {
  morning: {
    cloudBaseColor: '#c2cde0',
    cloudLitColor: '#ffe7cb',
    starAmount: 0.0,
    sunDiscSize: 0.92,
    hazeColor: TIME_OF_DAY_PRESETS.morning.fogColor,
    hazeStrength: TIME_OF_DAY_PRESETS.morning.fogDensity,
    ridgeColor: '#5c7291',
    groundTint: '#596b4d',
  },
  day: {
    cloudBaseColor: '#d9e7f4',
    cloudLitColor: '#ffffff',
    starAmount: 0.0,
    sunDiscSize: 0.78,
    hazeColor: TIME_OF_DAY_PRESETS.day.fogColor,
    hazeStrength: TIME_OF_DAY_PRESETS.day.fogDensity,
    ridgeColor: '#5c7a96',
    groundTint: '#617451',
  },
  evening: {
    cloudBaseColor: '#694a63',
    cloudLitColor: '#ffad69',
    starAmount: 0.14,
    sunDiscSize: 1.15,
    hazeColor: TIME_OF_DAY_PRESETS.evening.fogColor,
    hazeStrength: TIME_OF_DAY_PRESETS.evening.fogDensity,
    ridgeColor: '#4b384c',
    groundTint: '#504b3d',
  },
  night: {
    cloudBaseColor: '#162138',
    cloudLitColor: '#4e6f9e',
    starAmount: 0.72,
    sunDiscSize: 0.85,
    hazeColor: TIME_OF_DAY_PRESETS.night.fogColor,
    hazeStrength: TIME_OF_DAY_PRESETS.night.fogDensity,
    ridgeColor: '#172236',
    groundTint: '#2b342d',
  },
  midnight: {
    cloudBaseColor: '#0c1322',
    cloudLitColor: '#314b75',
    starAmount: 0.96,
    sunDiscSize: 0.75,
    hazeColor: TIME_OF_DAY_PRESETS.midnight.fogColor,
    hazeStrength: TIME_OF_DAY_PRESETS.midnight.fogDensity,
    ridgeColor: '#0e1422',
    groundTint: '#1b211e',
  },
  makai: {
    // Cloud colours here are the fallback; the drawn 魔界 clouds use exterior.makai.clouds.
    cloudBaseColor: '#1e1b1c',
    cloudLitColor: '#3a3638',
    starAmount: 0.0,
    sunDiscSize: 1.0,
    hazeColor: TIME_OF_DAY_PRESETS.makai.fogColor,
    hazeStrength: TIME_OF_DAY_PRESETS.makai.fogDensity,
    ridgeColor: '#1c0a0a',
    groundTint: '#1e1310',
  },
};

export const DEFAULT_EXTERIOR_SETTINGS: ExteriorSettings =
  DEFAULT_STUDIO_STATE.exterior;

/** Sky and landscape of an environment, including the style of the 夕方 / 深夜. */
export function getExteriorMood(
  environment: Pick<EnvironmentSettings, 'timeOfDay' | 'eveningStyle' | 'midnightStyle'>,
): ExteriorTimeMood {
  return {
    ...EXTERIOR_TIME_MOODS[environment.timeOfDay],
    ...resolveEveningStyle(environment).mood,
    ...resolveMidnightStyle(environment).mood,
  };
}

export function getTimeOfDayExteriorPatch(
  tod: TimeOfDay,
  prev: ExteriorSettings,
): ExteriorSettings {
  const mood = EXTERIOR_TIME_MOODS[tod];
  return {
    ...prev,
    sky: {
      ...prev.sky,
      skyColorOverride: null,
    },
    atmosphere: {
      ...prev.atmosphere,
      hazeStrength: mood.hazeStrength,
      hazeColorOverride: null,
    },
  };
}

/** Share of the light that clouds of this amount and thickness keep out. */
function cloudBlock({ cloudAmount, cloudThickness }: ExteriorSkySettings): number {
  const start = 0.48;
  const covered =
    cloudAmount < start ? (0.3 * cloudAmount) / start : 0.3 + (0.7 * (cloudAmount - start)) / (2 - start);
  const solid = cloudThickness < 0.5 ? 1.2 * cloudThickness : 0.6 + 0.66 * (cloudThickness - 0.5);
  return covered * solid;
}

/**
 * 日差し left by the clouds, about 0.1 (a dark, closed sky) - 1. The initial clouds count as 1, so
 * that rooms made before this keep their light; fewer or thinner clouds do not brighten it.
 */
export function sunThroughClouds(sky: ExteriorSkySettings): number {
  if (!sky.cloudsEnabled) return 1;
  const initial = { ...sky, cloudAmount: 0.48, cloudThickness: 0.5 };
  return Math.min(1, (1 - cloudBlock(sky)) / (1 - cloudBlock(initial)));
}

export function clampExteriorSettings(
  prev: ExteriorSettings,
  patch: {
    sky?: Partial<ExteriorSkySettings>;
    trees?: Partial<ExteriorTreeSettings>;
    wind?: Partial<ExteriorWindSettings>;
    atmosphere?: Partial<ExteriorAtmosphereSettings>;
    building?: Partial<ExteriorBuildingSettings>;
    mountains?: Partial<ExteriorMountainSettings>;
    makai?: MakaiSkyPatch;
  },
): ExteriorSettings {
  const nextSky: ExteriorSkySettings = {
    ...prev.sky,
    ...patch.sky,
    cloudAmount: clamp(patch.sky?.cloudAmount ?? prev.sky.cloudAmount, 0, 2),
    cloudThickness: clamp(patch.sky?.cloudThickness ?? prev.sky.cloudThickness ?? 0.5, 0, 1),
  };

  const nextTrees: ExteriorTreeSettings = {
    ...prev.trees,
    ...patch.trees,
    count: Math.round(clamp(patch.trees?.count ?? prev.trees.count, 0, 64)),
    heightScale: clamp(patch.trees?.heightScale ?? prev.trees.heightScale, 0.5, 2.2),
    sizeScale: clamp(patch.trees?.sizeScale ?? prev.trees.sizeScale, 0.5, 2.0),
    spacing: clamp(patch.trees?.spacing ?? prev.trees.spacing, 2.2, 8.0),
    distanceFromWindow: clamp(
      patch.trees?.distanceFromWindow ?? prev.trees.distanceFromWindow,
      4.0,
      22.0,
    ),
    leafDensity: clamp(patch.trees?.leafDensity ?? prev.trees.leafDensity, 0.2, 1.5),
  };

  const nextWind: ExteriorWindSettings = {
    ...prev.wind,
    ...patch.wind,
    speed: clamp(patch.wind?.speed ?? prev.wind.speed, 0, 3.0),
    strength: clamp(patch.wind?.strength ?? prev.wind.strength, 0, 4.0),
    directionDeg:
      ((Math.round(patch.wind?.directionDeg ?? prev.wind.directionDeg) % 360) + 360) %
      360,
  };

  const nextAtmosphere: ExteriorAtmosphereSettings = {
    ...prev.atmosphere,
    ...patch.atmosphere,
    hazeStrength: clamp(
      patch.atmosphere?.hazeStrength ?? prev.atmosphere.hazeStrength,
      0,
      0.06,
    ),
    farVisibility: clamp(
      patch.atmosphere?.farVisibility ?? prev.atmosphere.farVisibility,
      0.2,
      1.5,
    ),
  };

  return {
    sky: nextSky,
    trees: nextTrees,
    wind: nextWind,
    atmosphere: nextAtmosphere,
    building: clampExteriorBuilding({ ...resolveExteriorBuilding(prev.building), ...patch.building }),
    mountains: resolveExteriorMountains({ ...resolveExteriorMountains(prev.mountains), ...patch.mountains }),
    makai: patchMakaiSky(prev.makai, patch.makai),
  };
}

/** Allowed range of the mountain height (1 = the original ridges). */
export const MOUNTAIN_HEIGHT_RANGE = { min: 0.5, max: 2.0 } as const;

/** Above this height the 魔界 moon's lower edge or the evening sun can drop behind the far ridge. */
export const MOUNTAIN_HEIGHT_SKY_HINT = 1.5;

export const EXTERIOR_MOUNTAIN_DEFAULTS: ExteriorMountainSettings = { heightScale: 1 };

/** Mountain settings from (possibly older or broken) data; missing or invalid values = 100%. */
export function resolveExteriorMountains(
  m: Partial<ExteriorMountainSettings> | undefined,
): ExteriorMountainSettings {
  const v = m?.heightScale;
  const heightScale =
    typeof v === 'number' && Number.isFinite(v)
      ? clamp(v, MOUNTAIN_HEIGHT_RANGE.min, MOUNTAIN_HEIGHT_RANGE.max)
      : EXTERIOR_MOUNTAIN_DEFAULTS.heightScale;
  return { heightScale };
}

/** Ground level outside the windows (the classroom is on the 2nd floor). */
export const EXTERIOR_GROUND_Y = -3.8;

/**
 * Vertical placement of one ridge layer (a plane of height `maxHeight` whose upper half carries the
 * ridge line). Scaling happens around the ground, so the foot stays buried and only the visible
 * height above the ground grows or shrinks. scale 1 = the original position.
 */
export function ridgeLayerPlacement(
  maxHeight: number,
  heightScale: number,
): { centerY: number; scaleY: number } {
  return { centerY: EXTERIOR_GROUND_Y + maxHeight * 0.34 * heightScale, scaleY: heightScale };
}

export const EXTERIOR_BUILDING_DEFAULTS: ExteriorBuildingSettings = {
  rotationDeg: 0,
  scale: 1,
  offsetX: 0,
  offsetZ: 0,
  offsetY: 0,
};

export function resolveExteriorBuilding(
  b: Partial<ExteriorBuildingSettings> | undefined,
): ExteriorBuildingSettings {
  return clampExteriorBuilding({ ...EXTERIOR_BUILDING_DEFAULTS, ...b });
}

export function clampExteriorBuilding(b: ExteriorBuildingSettings): ExteriorBuildingSettings {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    rotationDeg: ((Math.round(num(b.rotationDeg, 0)) % 360) + 360) % 360,
    scale: clamp(num(b.scale, 1), 0.25, 4),
    offsetX: clamp(num(b.offsetX, 0), -25, 20),
    offsetZ: clamp(num(b.offsetZ, 0), -30, 30),
    offsetY: clamp(num(b.offsetY, 0), -5, 10),
  };
}

export function computeEffectiveFogDensity(
  atmosphere: ExteriorAtmosphereSettings,
): number {
  if (!atmosphere.fogEnabled) return 0;
  // Lower farVisibility increases effective atmospheric haze for distant planes
  const visScale = clamp(1.45 - 0.52 * atmosphere.farVisibility, 0.45, 1.65);
  return clamp(atmosphere.hazeStrength * visScale, 0, 0.085);
}

export interface TreeInstancePlacement {
  index: number;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  tiltX: number;
  tiltZ: number;
  scaleXZ: number;
  scaleY: number;
  speciesVariant: 'zelkova' | 'cedar' | 'sakura';
  colorShade: number; // 0.85 - 1.15
  phase: number;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a natural, non-uniform grove layout outside the classroom's left windows (-X).
 * Trees stay safely beyond `windowWallX - distanceFromWindow` and stretch outward in depth
 * bands so aerial perspective and skyline layers read organically from every camera angle.
 */
export function generateTreePlacements(
  trees: ExteriorTreeSettings,
  seed = 4219,
): TreeInstancePlacement[] {
  const count = Math.round(clamp(trees.count, 0, 64));
  if (count === 0) return [];

  const rand = mulberry32(seed);
  const minX = CLASSROOM_DIMENSIONS.windowWallX - Math.max(4.0, trees.distanceFromWindow);
  const spacing = clamp(trees.spacing, 2.2, 8.0);

  // Number of lateral slots per depth band (spanning z = -22..+20 outside windows)
  const zSpan = Math.max(22, Math.min(44, spacing * 7.5));
  const colsPerBand = Math.max(4, Math.min(10, Math.round(zSpan / spacing)));
  const minDistSq = Math.pow(spacing * 0.56, 2);

  const placements: TreeInstancePlacement[] = [];
  let cursor = 0;

  for (let i = 0; i < count; i++) {
    let placed = false;
    let attempts = 0;

    while (!placed && attempts < 24) {
      attempts++;
      const slot = cursor++;
      const band = Math.floor(slot / colsPerBand);
      const col = slot % colsPerBand;

      // Alternate row offset for organic staggered grove (never a rigid checkerboard)
      const bandFrac = col / Math.max(1, colsPerBand - 1);
      const stagger = (band % 2) * (spacing * 0.45);
      const baseZ = (bandFrac - 0.5) * zSpan + stagger - 0.8;
      const jitterZ = (rand() - 0.5) * spacing * 0.72;
      const z = baseZ + jitterZ;

      const bandDepth = band * spacing * 0.92;
      const jitterX = rand() * spacing * 0.82;
      const x = minX - bandDepth - jitterX;

      // Keep a natural sun-sightline clearing in the nearest front row directly opposite
      // the classroom center windows so golden sunbeams reach the desks & floor cleanly
      if (band === 0 && trees.distanceFromWindow < 11.5 && z > -2.3 && z < 2.4) {
        continue;
      }

      // Keep clear of opposite campus wing footprint around x in [-42, -33], z in [-30, -12]
      if (x < -32.5 && x > -43.5 && z < -11.0 && z > -31.0) {
        continue;
      }

      // Check minimum separation against already placed neighbors
      let tooClose = false;
      for (let j = 0; j < placements.length; j++) {
        const dx = placements[j].x - x;
        const dz = placements[j].z - z;
        if (dx * dx + dz * dz < minDistSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose && attempts < 18) continue;

      const rSpecies = rand();
      const speciesVariant: 'zelkova' | 'cedar' | 'sakura' =
        rSpecies < 0.52 ? 'zelkova' : rSpecies < 0.84 ? 'cedar' : 'sakura';

      // Slight height boost on deeper bands so distant tree line builds natural horizon layers
      const depthLift = 1 + Math.min(0.28, band * 0.06);
      const scaleY = trees.heightScale * depthLift * (0.84 + rand() * 0.34);
      const scaleXZ = trees.sizeScale * (0.82 + rand() * 0.36);

      placements.push({
        index: placements.length,
        x: Number(x.toFixed(3)),
        y: -3.8,
        z: Number(z.toFixed(3)),
        yawRad: rand() * Math.PI * 2,
        tiltX: (rand() - 0.5) * 0.09,
        tiltZ: (rand() - 0.5) * 0.09,
        scaleXZ: Number(scaleXZ.toFixed(3)),
        scaleY: Number(scaleY.toFixed(3)),
        speciesVariant,
        colorShade: Number((0.86 + rand() * 0.28).toFixed(3)),
        phase: Number((rand() * Math.PI * 2).toFixed(3)),
      });
      placed = true;
    }
  }

  return placements;
}

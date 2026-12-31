import { clampCandleSettings } from './candles';
import {
  clampCandleSequenceSettings,
  DEFAULT_CANDLE_SEQUENCE_SETTINGS,
  type CandleSequenceSettings,
} from './candleSequence';
import { CURTAIN_COLOR_IDS } from './curtainLight';
import { EVENING_STYLE_ORDER } from './evening';
import { MIDNIGHT_STYLE_ORDER } from './midnight';
import { clampExteriorSettings } from './exterior';
import { clampLightingPatch } from './lighting';
import { clampMagicSettings } from './magic';
import { sanitizePosterSettings, resolvePosterSettings } from './posters/settings';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_PRESETS } from './presets';
import { sanitizeRitualPropsDesk } from './ritualProps';
import { sanitizeRouteModels, type RouteModels } from './routeModels';
import { clampSchoolPropsSettings } from './schoolProps';
import { clampSkyboxSettings } from './skybox';
import type {
  CameraSettings,
  EveningStyle, MidnightStyle,
  LightingSettings,
  PlacedPoster,
  SkyboxSettings,
  StudioState,
} from './types';
import { resolveWeather, type WeatherSettings } from './weather';
import { clampCurtainWindSettings, clampWindowSettings } from './windAndWindow';

/** The route says where the camera is; how fast this computer draws is not part of the picture. */
type RouteCamera = Omit<CameraSettings, 'mode' | 'fov' | 'damping' | 'activeBookmarkId'>;

/** The look of the studio, kept with a camera route: every setting except the ones above. */
export interface RouteScene
  extends Pick<
    StudioState,
    'scene' | 'schoolProps' | 'windows' | 'curtainWind' | 'candles' | 'magic' | 'environment' | 'exterior'
  > {
  camera: RouteCamera;
  lighting: Omit<LightingSettings, 'performanceBoost'>;
  skybox: Omit<SkyboxSettings, 'resolutionTier'>;
  posters: PlacedPoster[];
  weather: WeatherSettings;
  candleSequence: CandleSequenceSettings;
  /** Imported models. Missing (routes saved before they were kept) = they stay as they are. */
  models?: RouteModels;
}

// ---------------------------------------------------------------- pictures

/** The user's own pictures are too large to sit in the route; it only names them. */
const IMAGE_REF = 'route-image:';
export const isImageRef = (url: string | null): url is string => url?.startsWith(IMAGE_REF) ?? false;

const refs = new Map<string, string>();
/** The name of a picture, made from its content: the same picture always has the same one. */
export function imageRef(dataUrl: string): string {
  const known = refs.get(dataUrl);
  if (known) return known;
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < dataUrl.length; i++) {
    const c = dataUrl.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15);
  }
  const ref = `${IMAGE_REF}${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${dataUrl.length}`;
  refs.set(dataUrl, ref);
  return ref;
}

const asRef = (url: string | null) => (url === null || isImageRef(url) ? url : imageRef(url));

/** The pictures (data URLs) that have to be stored along with these settings. */
export const picturesOf = ({ magic }: Pick<StudioState, 'magic'>): string[] =>
  [magic.paperTextureUrl, magic.customImageUrl].filter((u): u is string => u !== null && !isImageRef(u));

// ---------------------------------------------------------------- reading

const DEFAULTS = {
  ...DEFAULT_STUDIO_STATE,
  // Routes saved before 朝 and 夜 started with their switches on, and before 夕方 and 深夜 had styles, keep the plain ones.
  environment: {
    ...DEFAULT_STUDIO_STATE.environment,
    morningDawn: false,
    morningLeaves: false,
    nightMoonbeams: false,
    nightClouds: false,
    eveningStyle: 'plain' as EveningStyle,
    midnightStyle: 'plain' as MidnightStyle,
  },
  exterior: clampExteriorSettings(DEFAULT_STUDIO_STATE.exterior, {}),
  weather: resolveWeather(undefined),
  candleSequence: DEFAULT_CANDLE_SEQUENCE_SETTINGS,
};

const QUALITY = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];
/** Settings with a fixed choice that the clamp functions let through unchecked. */
const CHOICES: Record<string, readonly string[]> = {
  timeOfDay: Object.keys(TIME_OF_DAY_PRESETS),
  eveningStyle: EVENING_STYLE_ORDER,
  midnightStyle: MIDNIGHT_STYLE_ORDER,
  curtainColor: CURTAIN_COLOR_IDS,
  qualityPreset: QUALITY,
  shadowQuality: QUALITY,
  paperEdgeStyle: ['normal', 'deckle', 'torn', 'charred'],
  filterVignetteShape: ['ellipse', 'circle'],
  cinemaFocus: ['auto', 'center'],
  mode: ['all', 'sequential', 'random', 'individual'],
  action: ['ignite', 'extinguish'],
};

/** Takes over what has the kind of the default; anything else stays at the default. */
function merge<T>(standard: T, saved: unknown, key = ''): T {
  if (saved === undefined) return standard;
  if (key === 'circleColor' && saved === null) return null as T;
  if (key === 'individualOpenness') {
    return (Array.isArray(saved) && saved.every((v) => typeof v === 'number') ? saved : null) as T;
  }
  // null = "not set"; what can be set there is a colour, a name or an id.
  if (standard === null) return (typeof saved === 'string' ? saved : null) as T;
  if (Array.isArray(standard)) {
    const fits =
      Array.isArray(saved) &&
      saved.length === standard.length &&
      saved.every((v, i) => typeof v === typeof standard[i]);
    return (fits ? saved : standard) as T;
  }
  if (typeof standard === 'object') {
    if (saved === null || typeof saved !== 'object') return standard;
    const from = saved as Record<string, unknown>;
    // Optional settings have no default to compare with; plain values are kept.
    const optional = Object.keys(from)
      .filter((k) => !(k in standard) && ['string', 'number', 'boolean'].includes(typeof from[k]))
      .sort();
    return Object.fromEntries([
      ...Object.entries(standard as object).map(([k, v]) => [k, merge(v, from[k], k)]),
      ...optional.map((k) => [k, from[k]]),
    ]) as T;
  }
  if (typeof saved !== typeof standard) return standard;
  if (typeof saved === 'number' && !Number.isFinite(saved)) return standard;
  if (CHOICES[key] && !CHOICES[key].includes(saved as string)) return standard;
  return saved as T;
}

/** Repairs saved (possibly older, broken or pasted) settings. Null when there are none. */
export function sanitizeRouteScene(raw: unknown): RouteScene | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const m = merge(DEFAULTS, raw);
  const { performanceBoost: _p, ...lighting } = clampLightingPatch(m.lighting, {});
  const { resolutionTier: _r, ...skybox } = clampSkyboxSettings(m.skybox, {});
  const { mode: _m, fov: _f, damping: _d, activeBookmarkId: _b, ...camera } = m.camera;
  // Only pictures of this browser: a pasted text must not make the page load something else.
  const { models: rawModels, shelf } = raw as Record<string, unknown>;
  const models = sanitizeRouteModels(rawModels, shelf);
  const own = (url: string | null) => (isImageRef(url) ? url : null);
  return {
    scene: { ...m.scene, ritualPropsDesk: sanitizeRitualPropsDesk(m.scene.ritualPropsDesk) },
    schoolProps: clampSchoolPropsSettings(m.schoolProps, {}),
    windows: clampWindowSettings(m.windows, {}),
    curtainWind: clampCurtainWindSettings(m.curtainWind, {}),
    camera,
    lighting,
    candles: clampCandleSettings(m.candles, {}),
    magic: {
      ...clampMagicSettings(m.magic, {}),
      paperTextureUrl: own(m.magic.paperTextureUrl),
      customImageUrl: own(m.magic.customImageUrl),
    },
    environment: m.environment,
    exterior: clampExteriorSettings(m.exterior, {}),
    skybox,
    posters: sanitizePosterSettings({ items: (raw as Record<string, unknown>).posters }).items,
    weather: resolveWeather(m.weather),
    candleSequence: clampCandleSequenceSettings(m.candleSequence, {}),
    ...(models && { models }),
  };
}

// ---------------------------------------------------------------- saving and calling up

/** The settings of the studio as they are now, in the form a route keeps them. */
export function captureRouteScene(
  state: StudioState,
  candleSequence: CandleSequenceSettings,
  models?: RouteModels,
): RouteScene {
  const { magic } = state;
  return sanitizeRouteScene({
    ...state,
    magic: {
      ...magic,
      paperTextureUrl: asRef(magic.paperTextureUrl),
      customImageUrl: asRef(magic.customImageUrl),
    },
    posters: resolvePosterSettings(state.posters).items,
    candleSequence,
    models,
  })!;
}

/** The studio with the saved settings. `pictures`: the stored ones, by name. */
export function applyRouteScene(
  state: StudioState,
  saved: RouteScene,
  pictures: ReadonlyMap<string, string>,
): StudioState {
  const { candleSequence: _c, models: _m, posters, camera, lighting, skybox, magic, ...rest } = saved;
  const picture = (ref: string | null, name: string | null) => {
    const url = (ref && pictures.get(ref)) ?? null;
    return { url, name: url && name };
  };
  const paper = picture(magic.paperTextureUrl, magic.paperTextureName);
  const circle = picture(magic.customImageUrl, magic.customImageName);
  return {
    ...state,
    ...rest,
    camera: { ...state.camera, ...camera },
    lighting: { ...state.lighting, ...lighting },
    skybox: { ...state.skybox, ...skybox },
    posters: { ...resolvePosterSettings(state.posters), items: posters },
    magic: {
      ...magic,
      paperTextureUrl: paper.url,
      paperTextureName: paper.name,
      customImageUrl: circle.url,
      customImageName: circle.name,
    },
  };
}

/**
 * Whether the settings are still the ones the studio started with. The school building outside
 * does not count: this browser brings its last position back by itself.
 */
export function isUntouchedScene(start: RouteScene, now: RouteScene): boolean {
  const { building } = now.exterior;
  return sameRouteScene({ ...start, exterior: { ...start.exterior, building } }, now);
}

/** The settings only; see sameRouteModels for the models. */
export function sameRouteScene(a: RouteScene, b: RouteScene): boolean {
  const text = (s: RouteScene) => JSON.stringify({ ...s, models: undefined });
  return text(a) === text(b);
}

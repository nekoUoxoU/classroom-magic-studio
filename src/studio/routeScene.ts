import { clampTransform, createPlacedInstance, isOnRearShelf } from './assets';
import { clampCandleSettings } from './candles';
import {
  clampCandleSequenceSettings,
  DEFAULT_CANDLE_SEQUENCE_SETTINGS,
  type CandleSequenceSettings,
} from './candleSequence';
import { CURTAIN_COLOR_IDS } from './curtainLight';
import { clampExteriorSettings } from './exterior';
import { clampLightingPatch } from './lighting';
import { clampMagicSettings } from './magic';
import { isTransform } from './modelChoice';
import { sanitizePosterSettings, resolvePosterSettings } from './posters/settings';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_PRESETS } from './presets';
import { sanitizeRitualPropsDesk } from './ritualProps';
import { clampSchoolPropsSettings } from './schoolProps';
import { clampSkyboxSettings } from './skybox';
import type {
  AssetTransform,
  CameraSettings,
  ImportedAssetMeta,
  LightingSettings,
  PlacedAssetInstance,
  PlacedPoster,
  SkyboxSettings,
  StudioState,
} from './types';
import { resolveWeather, type WeatherSettings } from './weather';
import { clampCurtainWindSettings, clampWindowSettings } from './windAndWindow';

/** The route says where the camera is; how fast this computer draws is not part of the picture. */
type RouteCamera = Omit<CameraSettings, 'mode' | 'fov' | 'damping' | 'activeBookmarkId'>;

/** A model shown on the shelf at the back. The file stays in the browser; the route only names it. */
export interface RouteShelfModel {
  model: string;
  transform: AssetTransform;
}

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
  /** Missing (routes saved before it was kept) = the shelf stays as it is. */
  shelf?: RouteShelfModel[];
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
  // Routes saved before 朝 started with its switches on keep the plain morning.
  environment: { ...DEFAULT_STUDIO_STATE.environment, morningDawn: false, morningLeaves: false },
  exterior: clampExteriorSettings(DEFAULT_STUDIO_STATE.exterior, {}),
  weather: resolveWeather(undefined),
  candleSequence: DEFAULT_CANDLE_SEQUENCE_SETTINGS,
};

const QUALITY = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];
/** Settings with a fixed choice that the clamp functions let through unchecked. */
const CHOICES: Record<string, readonly string[]> = {
  timeOfDay: Object.keys(TIME_OF_DAY_PRESETS),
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

function sanitizeShelf(raw: unknown): RouteShelfModel[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((e) => typeof e?.model === 'string' && isTransform(e.transform))
    .map((e) => ({ model: e.model, transform: clampTransform(e.transform) }));
}

/** Repairs saved (possibly older, broken or pasted) settings. Null when there are none. */
export function sanitizeRouteScene(raw: unknown): RouteScene | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const m = merge(DEFAULTS, raw);
  const { performanceBoost: _p, ...lighting } = clampLightingPatch(m.lighting, {});
  const { resolutionTier: _r, ...skybox } = clampSkyboxSettings(m.skybox, {});
  const { mode: _m, fov: _f, damping: _d, activeBookmarkId: _b, ...camera } = m.camera;
  // Only pictures of this browser: a pasted text must not make the page load something else.
  const shelf = sanitizeShelf((raw as Record<string, unknown>).shelf);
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
    ...(shelf && { shelf }),
  };
}

// ---------------------------------------------------------------- saving and calling up

/** The settings of the studio as they are now, in the form a route keeps them. */
export function captureRouteScene(
  state: StudioState,
  candleSequence: CandleSequenceSettings,
  shelf?: RouteShelfModel[],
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
    shelf,
  })!;
}

/** The studio with the saved settings. `pictures`: the stored ones, by name. */
export function applyRouteScene(
  state: StudioState,
  saved: RouteScene,
  pictures: ReadonlyMap<string, string>,
): StudioState {
  const { candleSequence: _c, shelf: _s, posters, camera, lighting, skybox, magic, ...rest } = saved;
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

/** The shelf only counts when both say what is on it. */
export function sameRouteScene(a: RouteScene, b: RouteScene): boolean {
  const text = (s: RouteScene) => JSON.stringify(a.shelf && b.shelf ? s : { ...s, shelf: undefined });
  return text(a) === text(b);
}

// ---------------------------------------------------------------- the shelf at the back

/** What is to be seen on the shelf now. */
export function captureShelf(
  placed: readonly PlacedAssetInstance[],
  assets: readonly ImportedAssetMeta[],
): RouteShelfModel[] {
  return placed
    .filter((i) => i.visible && isOnRearShelf(i))
    .map((i) => ({ model: assets.find((a) => a.id === i.assetId)?.name ?? i.label, transform: i.transform }));
}

/**
 * Puts the saved models on the shelf. Those already standing there are moved, others are placed
 * new, and what was not on the shelf is hidden (not removed). `missing`: names this browser has no model for.
 */
export function applyShelf(
  placed: readonly PlacedAssetInstance[],
  shelf: readonly RouteShelfModel[],
  assets: readonly ImportedAssetMeta[],
): { placed: PlacedAssetInstance[]; missing: string[] } {
  const free = placed.filter(isOnRearShelf);
  const moved = new Map<string, AssetTransform>();
  const added: PlacedAssetInstance[] = [];
  const missing: string[] = [];
  for (const { model, transform } of shelf) {
    const named = assets.filter((a) => a.name === model);
    let at = free.findIndex((i) => named.some((a) => a.id === i.assetId));
    // The same flower may have been given another name in this browser.
    if (named.length === 0 && transform.droopDeg !== undefined) {
      at = free.findIndex((i) => i.transform.droopDeg !== undefined);
    }
    if (at >= 0) moved.set(free.splice(at, 1)[0].id, transform);
    else if (named.length > 0) {
      const count = [...placed, ...added].filter((i) => i.assetId === named[0].id).length;
      added.push({ ...createPlacedInstance(named[0], count), transform, initialTransform: transform });
    } else missing.push(model);
  }
  const left = new Set(missing.length === 0 ? free.map((i) => i.id) : []);
  return {
    placed: [
      ...placed.map((i) => {
        const transform = moved.get(i.id);
        if (transform) return { ...i, visible: true, transform, initialTransform: transform };
        return left.has(i.id) ? { ...i, visible: false } : i;
      }),
      ...added,
    ],
    missing,
  };
}

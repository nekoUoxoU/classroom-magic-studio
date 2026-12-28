import { clamp } from '../presets';
import type {
  PlacedPoster,
  PosterImageSource,
  PosterKind,
  PosterPinStyle,
  PosterQuality,
  PosterSettings,
  PosterSurfaceId,
} from '../types';
import { POSTER_KINDS, isPosterKind } from './catalog';
import {
  POSTER_SCALE_RANGE,
  POSTER_SURFACES,
  POSTER_TILT_RANGE,
  clampPosterOffset,
  findFreeSpot,
  isPosterSurfaceId,
  posterRect,
  posterSize,
  type PosterRect,
} from './layout';

export const POSTER_PIN_STYLES: { id: PosterPinStyle; labelJa: string }[] = [
  { id: 'pushpinRed', labelJa: '画鋲（赤）' },
  { id: 'pushpinBlue', labelJa: '画鋲（青）' },
  { id: 'pushpinYellow', labelJa: '画鋲（黄）' },
  { id: 'pushpinGreen', labelJa: '画鋲（緑）' },
  { id: 'magnet', labelJa: 'マグネット' },
  { id: 'tape', labelJa: 'テープ' },
];

const PIN_IDS = new Set<string>(POSTER_PIN_STYLES.map((p) => p.id));
const QUALITIES = new Set<PosterQuality>(['auto', 'high', 'standard']);

/**
 * Default layout: the 小船町 map as the centrepiece of the corridor green board with traffic safety,
 * the school map and two colourful posters; the year calendar on the bare rear wall by the
 * windows; the annual events table and a third poster above the rear storage shelf.
 */
export const DEFAULT_POSTER_ITEMS: readonly PlacedPoster[] = [
  { id: 'default-kofune-map', kind: 'kofuneMap', variant: 0, surface: 'corridorBoard', du: -0.93, dv: -0.01, scale: 1.1, rotationDeg: 0, pin: 'pushpinRed', visible: true },
  { id: 'default-traffic', kind: 'trafficSafety', variant: 0, surface: 'corridorBoard', du: 0.0, dv: -0.08, scale: 1, rotationDeg: 0.8, pin: 'pushpinBlue', visible: true },
  { id: 'default-school-map', kind: 'schoolMap', variant: 0, surface: 'corridorBoard', du: 0.56, dv: 0.3, scale: 1, rotationDeg: -0.6, pin: 'pushpinYellow', visible: true },
  { id: 'default-color-reading', kind: 'colorPoster', variant: 0, surface: 'corridorBoard', du: 0.48, dv: -0.3, scale: 1, rotationDeg: 1.2, pin: 'pushpinGreen', visible: true },
  { id: 'default-color-festival', kind: 'colorPoster', variant: 1, surface: 'corridorBoard', du: 1.24, dv: -0.02, scale: 1, rotationDeg: -1, pin: 'pushpinRed', visible: true },
  { id: 'default-year-calendar', kind: 'yearCalendar', variant: 0, surface: 'rearWallLeft', du: 0, dv: 0.05, scale: 1, rotationDeg: 0, pin: 'tape', visible: true },
  { id: 'default-annual-events', kind: 'annualEvents', variant: 0, surface: 'rearAboveShelf', du: -0.25, dv: 0, scale: 1, rotationDeg: 0, pin: 'tape', visible: true },
  { id: 'default-color-greeting', kind: 'colorPoster', variant: 4, surface: 'rearAboveShelf', du: 0.62, dv: 0, scale: 1, rotationDeg: 0.6, pin: 'tape', visible: true },
];

export const DEFAULT_POSTER_SETTINGS: PosterSettings = {
  items: DEFAULT_POSTER_ITEMS.map((p) => ({ ...p })),
  quality: 'auto',
};

export function defaultPosterSettings(): PosterSettings {
  return { items: DEFAULT_POSTER_ITEMS.map((p) => ({ ...p })), quality: 'auto' };
}

/** Aspect ratio (width / height) of an image poster's picture, when known. */
export function posterImageAspect(item: Pick<PlacedPoster, 'image'>): number | null {
  const img = item.image;
  if (img && img.type === 'uploaded' && img.width > 0 && img.height > 0) {
    return img.width / img.height;
  }
  return null;
}

/** Size, after the surface fit, of a placed poster. Built-in map uses the A0 paper ratio. */
export function placedPosterSize(item: PlacedPoster): { width: number; height: number } {
  return posterSize(item, posterImageAspect(item));
}

export function placedPosterRect(item: PlacedPoster): PosterRect {
  return posterRect(item, placedPosterSize(item), POSTER_SURFACES[item.surface]);
}

function sanitizeImage(v: unknown): PosterImageSource | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  if (o.type === 'builtin') return { type: 'builtin' };
  if (
    o.type === 'uploaded' &&
    typeof o.id === 'string' &&
    o.id.length > 0 &&
    typeof o.width === 'number' &&
    typeof o.height === 'number' &&
    Number.isFinite(o.width) &&
    Number.isFinite(o.height) &&
    o.width > 0 &&
    o.height > 0
  ) {
    return {
      type: 'uploaded',
      id: o.id,
      name: typeof o.name === 'string' ? o.name.slice(0, 120) : '画像',
      width: Math.round(o.width),
      height: Math.round(o.height),
    };
  }
  return undefined;
}

/** Repair one poster from (possibly broken) data. Null when it cannot be used at all. */
export function sanitizePoster(v: unknown): PlacedPoster | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== 'string' || o.id.length === 0 || o.id.length > 80) return null;
  if (!isPosterKind(o.kind) || !isPosterSurfaceId(o.surface)) return null;
  const kind: PosterKind = o.kind;
  const surface: PosterSurfaceId = o.surface;
  const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
  const variants = POSTER_KINDS[kind].variants;
  const item: PlacedPoster = {
    id: o.id,
    kind,
    variant: clamp(Math.round(num(o.variant, 0)), 0, variants - 1),
    surface,
    du: num(o.du, 0),
    dv: num(o.dv, 0),
    scale: clamp(num(o.scale, 1), POSTER_SCALE_RANGE.min, POSTER_SCALE_RANGE.max),
    rotationDeg: clamp(num(o.rotationDeg, 0), POSTER_TILT_RANGE.min, POSTER_TILT_RANGE.max),
    pin: typeof o.pin === 'string' && PIN_IDS.has(o.pin) ? (o.pin as PosterPinStyle) : 'pushpinRed',
    visible: o.visible !== false,
  };
  if (POSTER_KINDS[kind].imageBased) {
    const image = sanitizeImage(o.image);
    if (image && image.type === 'uploaded') item.image = image;
  }
  const off = clampPosterOffset(item.du, item.dv, placedPosterSize(item), POSTER_SURFACES[surface]);
  item.du = off.du;
  item.dv = off.dv;
  return item;
}

/**
 * Repair poster settings from (possibly older, broken or hand-edited) data. Bad posters are
 * dropped one by one; data that is not a poster list at all gives the default layout.
 */
export function sanitizePosterSettings(v: unknown): PosterSettings {
  if (!v || typeof v !== 'object') return defaultPosterSettings();
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.items)) return defaultPosterSettings();
  const seen = new Set<string>();
  const items: PlacedPoster[] = [];
  for (const raw of o.items.slice(0, 60)) {
    const p = sanitizePoster(raw);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    items.push(p);
  }
  const quality =
    typeof o.quality === 'string' && QUALITIES.has(o.quality as PosterQuality)
      ? (o.quality as PosterQuality)
      : 'auto';
  return { items, quality };
}

export function resolvePosterSettings(p: PosterSettings | undefined): PosterSettings {
  return p ?? DEFAULT_POSTER_SETTINGS;
}

let idCounter = 0;
export function newPosterId(): string {
  idCounter = (idCounter + 1) % 1e6;
  return `poster-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

/**
 * A new poster of `kind` on `surface`, put in the first free spot. When nothing is free it goes to
 * the centre and `crowded` is true (the UI then says so).
 */
/** Place, size and tilt a poster goes back to; one the user added or moved to another place starts in its middle. */
export function posterInitialPlacement(
  p: PlacedPoster,
): Pick<PlacedPoster, 'du' | 'dv' | 'scale' | 'rotationDeg'> {
  const original = DEFAULT_POSTER_ITEMS.find((d) => d.id === p.id && d.surface === p.surface);
  return original ?? { du: 0, dv: 0, scale: 1, rotationDeg: 0 };
}

export function createPoster(
  kind: PosterKind,
  variant: number,
  surface: PosterSurfaceId,
  existing: readonly PlacedPoster[],
): { poster: PlacedPoster; crowded: boolean } {
  const poster: PlacedPoster = {
    id: newPosterId(),
    kind,
    variant: clamp(Math.round(variant), 0, POSTER_KINDS[kind].variants - 1),
    surface,
    du: 0,
    dv: 0,
    scale: 1,
    rotationDeg: 0,
    pin: surface === 'rearWallLeft' || surface === 'rearAboveShelf' ? 'tape' : 'pushpinRed',
    visible: true,
  };
  const others = existing
    .filter((p) => p.surface === surface && p.visible)
    .map((p) => placedPosterRect(p));
  const spot = findFreeSpot(POSTER_SURFACES[surface], placedPosterSize(poster), others);
  if (spot) {
    poster.du = spot.du;
    poster.dv = spot.dv;
  }
  return { poster, crowded: spot === null };
}

/** Apply a UI edit to one poster and keep it inside its surface. */
export function updatePoster(item: PlacedPoster, patch: Partial<PlacedPoster>): PlacedPoster {
  const next = sanitizePoster({ ...item, ...patch, id: item.id });
  return next ?? item;
}

// ---------------------------------------------------------------------------
// localStorage
// ---------------------------------------------------------------------------

export const POSTER_STORAGE_KEY = 'classroom-studio-posters-v1';
const STORAGE_VERSION = 1;

export function serializePosterSettings(p: PosterSettings): string {
  return JSON.stringify({ version: STORAGE_VERSION, items: p.items, quality: p.quality });
}

/** Parse saved text; anything unreadable gives the default layout. */
export function parseSavedPosterSettings(text: string | null): PosterSettings {
  if (!text) return defaultPosterSettings();
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object') return defaultPosterSettings();
    if ((parsed as { version?: unknown }).version !== STORAGE_VERSION) return defaultPosterSettings();
    return sanitizePosterSettings(parsed);
  } catch {
    return defaultPosterSettings();
  }
}

export function loadSavedPosterSettings(): PosterSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return defaultPosterSettings();
    return parseSavedPosterSettings(window.localStorage.getItem(POSTER_STORAGE_KEY));
  } catch {
    return defaultPosterSettings();
  }
}

export function savePosterSettings(p: PosterSettings): void {
  try {
    window.localStorage.setItem(POSTER_STORAGE_KEY, serializePosterSettings(p));
  } catch {
    // Quota or privacy mode: keep working without saving.
  }
}

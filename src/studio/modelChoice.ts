/**
 * Which imported model each object uses, plus the tweaks made to it. Every model keeps its own
 * rotation / size / flame position, so switching back and forth never applies one model's tweaks
 * to another. Saved in localStorage; the model files are in modelLibraryStorage.
 */
import { DEFAULT_SLOT_REPLACEMENTS, REAR_SHELF, REAR_SHELF_ENLARGE, REAR_SHELF_FLOWER_SCALE, isOnRearShelf, clampTransform, resolveCandleFlameOffset, resolveSlotAdjustment } from './assets';
import type {
  AssetTransform,
  CandleFlameOffset,
  ExteriorBuildingSettings,
  PlacedAssetInstance,
  ReplacementSlot,
  SlotAdjustment,
  SlotAdjustmentMap,
  SlotReplacementMap,
} from './types';

export interface ModelTweaks {
  /** Keyed by tweakKey(slot, assetId). */
  slots: Record<string, SlotAdjustment>;
  /** Keyed by assetId. */
  flames: Record<string, CandleFlameOffset>;
  /** Candle models that stand on the built-in saucer or not, keyed by assetId. Missing = they do. */
  saucers: Record<string, boolean>;
}

/** Models already used for each object, in the order they were first picked (one-tap buttons). */
export type SlotModelHistory = Partial<Record<ReplacementSlot, string[]>>;

export interface ModelChoice {
  replacements: SlotReplacementMap;
  history: SlotModelHistory;
  tweaks: ModelTweaks;
  exteriorBuilding?: Partial<ExteriorBuildingSettings>;
  /** Models standing in the classroom (floor, desk, shelf) or outside. */
  placed: PlacedAssetInstance[];
  /**
   * What saved shelf decorations already have (missing = nothing below). 2 = enlarged size and
   * quarter turn, 4 = flowers three times as large, 5 = first spot in the evening sun instead of
   * one of FORMER_FIRST_SPOTS_X, 6 = flowers a little smaller again (4.5 to 3.8).
   */
  placedVersion: 6;
}

const SLOTS = Object.keys(DEFAULT_SLOT_REPLACEMENTS) as ReplacementSlot[];

export function emptyModelChoice(): ModelChoice {
  return { replacements: { ...DEFAULT_SLOT_REPLACEMENTS }, history: {}, tweaks: { slots: {}, flames: {}, saucers: {} }, placed: [], placedVersion: 6 };
}

const FORMER_FIRST_SPOTS_X = [-0.75, -2.55];

const isVec3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n));
export const isTransform = (t: AssetTransform | undefined): t is AssetTransform =>
  !!t && isVec3(t.position) && isVec3(t.rotationDeg) && Number.isFinite(t.scale);

function sanitizePlaced(raw: unknown, known: (id: unknown) => boolean): PlacedAssetInstance[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, PlacedAssetInstance>();
  for (const item of raw as Array<Partial<PlacedAssetInstance> | null>) {
    const t = item?.transform;
    if (!item || typeof item.id !== 'string' || !item.assetId || !known(item.assetId)) continue;
    if (!isTransform(t)) continue;
    const zone = item.zone === 'exterior' ? item.zone : undefined;
    out.set(item.id, {
      id: item.id,
      assetId: item.assetId,
      label: typeof item.label === 'string' ? item.label : '',
      transform: clampTransform(t, zone),
      ...(isTransform(item.initialTransform) && { initialTransform: clampTransform(item.initialTransform, zone) }),
      visible: item.visible !== false,
      ...(zone && { zone }),
    });
  }
  return [...out.values()];
}

export function tweakKey(slot: ReplacementSlot, assetId: string): string {
  return `${slot}|${assetId}`;
}

export function slotAdjustmentFor(tweaks: ModelTweaks, slot: ReplacementSlot, assetId: string | null): SlotAdjustment {
  return resolveSlotAdjustment(assetId ? tweaks.slots[tweakKey(slot, assetId)] : undefined);
}

export function activeSlotAdjustments(tweaks: ModelTweaks, replacements: SlotReplacementMap): SlotAdjustmentMap {
  return Object.fromEntries(SLOTS.map((slot) => [slot, slotAdjustmentFor(tweaks, slot, replacements[slot])]));
}

export function flameOffsetFor(tweaks: ModelTweaks, assetId: string | null): CandleFlameOffset {
  return resolveCandleFlameOffset(assetId ? tweaks.flames[assetId] : undefined);
}

export function candleSaucerFor(tweaks: ModelTweaks, assetId: string | null): boolean {
  return assetId ? (tweaks.saucers[assetId] ?? true) : true;
}

export function addToHistory(history: SlotModelHistory, slot: ReplacementSlot, assetId: string): SlotModelHistory {
  const used = history[slot] ?? [];
  return used.includes(assetId) ? history : { ...history, [slot]: [...used, assetId] };
}

/** Keeps only what refers to a model for which `exists` is true, and drops malformed values. */
export function sanitizeModelChoice(raw: unknown, exists: (assetId: string) => boolean): ModelChoice {
  const out = emptyModelChoice();
  if (!raw || typeof raw !== 'object') return out;
  const data = raw as Partial<ModelChoice>;
  const known = (id: unknown): id is string => typeof id === 'string' && exists(id);
  for (const slot of SLOTS) {
    const id = data.replacements?.[slot];
    if (known(id)) out.replacements[slot] = id;
    const used = data.history?.[slot];
    const kept = Array.isArray(used) ? used.filter(known) : [];
    if (kept.length > 0) out.history[slot] = kept;
  }
  for (const [key, value] of Object.entries(data.tweaks?.slots ?? {})) {
    const [slot, id] = key.split('|');
    if (SLOTS.includes(slot as ReplacementSlot) && known(id)) out.tweaks.slots[key] = resolveSlotAdjustment(value);
  }
  for (const [id, value] of Object.entries(data.tweaks?.flames ?? {})) {
    if (known(id)) out.tweaks.flames[id] = resolveCandleFlameOffset(value);
  }
  for (const [id, value] of Object.entries(data.tweaks?.saucers ?? {})) {
    if (known(id) && typeof value === 'boolean') out.tweaks.saucers[id] = value;
  }
  out.placed = sanitizePlaced(data.placed, known);
  const savedVersion = Number(data.placedVersion ?? 1);
  if (savedVersion < 2) {
    out.placed = out.placed.map((i) =>
      i.transform.scale === 1 && i.transform.position[1] === REAR_SHELF.topY
        ? {
            ...i,
            transform: {
              ...i.transform,
              scale: REAR_SHELF_ENLARGE,
              rotationDeg: i.transform.rotationDeg.every((d) => d === 0)
                ? [0, REAR_SHELF.yawDeg, 0]
                : i.transform.rotationDeg,
            },
          }
        : i,
    );
  }
  if (savedVersion < 5) {
    const onShelf = out.placed.filter(isOnRearShelf);
    const [firstX] = REAR_SHELF.spotsX;
    const former = onShelf.find((i) => FORMER_FIRST_SPOTS_X.includes(i.transform.position[0]));
    if (former && onShelf.every((i) => Math.abs(i.transform.position[0] - firstX) >= 0.25)) {
      const toFirst = (t: AssetTransform): AssetTransform => ({ ...t, position: [firstX, t.position[1], t.position[2]] });
      former.transform = toFirst(former.transform);
      if (former.initialTransform) former.initialTransform = toFirst(former.initialTransform);
    }
  }
  if (savedVersion < 6) {
    // The standard size flowers had before; sizes set by hand stay.
    const former = savedVersion < 4 ? REAR_SHELF_ENLARGE : 4.5;
    const resize = (t: AssetTransform): AssetTransform =>
      t.scale === former ? { ...t, scale: REAR_SHELF_FLOWER_SCALE } : t;
    out.placed = out.placed.map((i) =>
      isOnRearShelf(i) && i.transform.droopDeg !== undefined
        ? {
            ...i,
            transform: resize(i.transform),
            ...(i.initialTransform && { initialTransform: resize(i.initialTransform) }),
          }
        : i,
    );
  }
  if (data.exteriorBuilding && typeof data.exteriorBuilding === 'object') out.exteriorBuilding = data.exteriorBuilding;
  return out;
}

const STORAGE_KEY = 'classroom-studio-model-choice-v1';

export function loadModelChoice(exists: (assetId: string) => boolean): ModelChoice {
  try {
    return sanitizeModelChoice(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'), exists);
  } catch {
    return emptyModelChoice();
  }
}

export function saveModelChoice(choice: ModelChoice): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // Storage full or blocked: the choice just isn't kept after a reload.
  }
}

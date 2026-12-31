/**
 * The imported models a camera route keeps with its settings: which one stands in for the desks,
 * chairs, candles …, how each was adjusted, and what was placed in the room or outside.
 * The files stay in the browser's model library; the route only names them.
 */
import {
  clampMaterialOverride,
  clampTransform,
  createPlacedInstance,
  DEFAULT_MATERIAL_OVERRIDE,
  DEFAULT_SLOT_REPLACEMENTS,
  isOnRearShelf,
  resolveCandleFlameOffset,
  resolveSlotAdjustment,
} from './assets';
import { candleSaucerFor, flameOffsetFor, isTransform, slotAdjustmentFor, tweakKey, type ModelTweaks } from './modelChoice';
import type {
  AssetMaterialOverride,
  AssetTransform,
  CandleFlameOffset,
  ImportedAssetMeta,
  PlacedAssetInstance,
  ReplacementSlot,
  SlotAdjustment,
  SlotReplacementMap,
} from './types';

export interface RouteModel {
  /** Only means something in the browser that saved the route; elsewhere the name decides. */
  id?: string;
  name: string;
  material?: AssetMaterialOverride;
}

export interface RouteSlotModel {
  /** Index in `used`. */
  model: number;
  adjustment: SlotAdjustment;
  /** Candles only. */
  flame?: CandleFlameOffset;
  saucer?: boolean;
}

export interface RoutePlacedModel {
  /** Index in `used`. */
  model: number;
  transform: AssetTransform;
  zone?: 'exterior';
}

export interface RouteModels {
  used: RouteModel[];
  /** null = the standard object. Missing as a whole = only the shelf at the back was saved. */
  slots?: Record<ReplacementSlot, RouteSlotModel | null>;
  placed: RoutePlacedModel[];
}

const SLOTS = Object.keys(DEFAULT_SLOT_REPLACEMENTS) as ReplacementSlot[];

// ---------------------------------------------------------------- saving

/** The imported models that are to be seen now. */
export function captureRouteModels(
  replacements: SlotReplacementMap,
  tweaks: ModelTweaks,
  placed: readonly PlacedAssetInstance[],
  assets: readonly ImportedAssetMeta[],
): RouteModels {
  const used: RouteModel[] = [];
  const indexOf = (assetId: string | null): number => {
    const known = used.findIndex((m) => m.id === assetId);
    const asset = assets.find((a) => a.id === assetId);
    if (known >= 0 || !asset) return known;
    return used.push({ id: asset.id, name: asset.name, material: asset.materialOverride }) - 1;
  };
  const slots = Object.fromEntries(
    SLOTS.map((slot): [ReplacementSlot, RouteSlotModel | null] => {
      const id = replacements[slot];
      const model = indexOf(id);
      if (model < 0) return [slot, null];
      const adjustment = slotAdjustmentFor(tweaks, slot, id);
      if (slot !== 'candle') return [slot, { model, adjustment }];
      return [slot, { model, adjustment, flame: flameOffsetFor(tweaks, id), saucer: candleSaucerFor(tweaks, id) }];
    }),
  ) as Record<ReplacementSlot, RouteSlotModel | null>;
  // Through the same checks as a saved one, so that the two can be compared.
  return sanitizeRouteModels({
    used,
    slots,
    placed: placed
      .filter((i) => i.visible)
      .map((i) => ({
        model: indexOf(i.assetId),
        transform: i.transform,
        ...(i.zone === 'exterior' && { zone: i.zone }),
      }))
      .filter((p) => p.model >= 0),
  })!;
}

// ---------------------------------------------------------------- reading

const records = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? v.filter((e) => e !== null && typeof e === 'object') : [];

/** Repairs saved or pasted data. `formerShelf`: routes that only kept the shelf at the back, by name. */
export function sanitizeRouteModels(raw: unknown, formerShelf?: unknown): RouteModels | undefined {
  if (!raw || typeof raw !== 'object') {
    if (!Array.isArray(formerShelf)) return undefined;
    const shelf = records(formerShelf).filter((e) => typeof e.model === 'string');
    return sanitizeRouteModels({
      used: shelf.map((e) => ({ name: e.model })),
      placed: shelf.map((e, model) => ({ model, transform: e.transform })),
    });
  }
  const data = raw as Record<string, unknown>;
  // Entries are found by their place in the list, so none may be dropped from it.
  const used = (Array.isArray(data.used) ? data.used : []).map((m): RouteModel => ({
    ...(typeof m?.id === 'string' && { id: m.id }),
    name: typeof m?.name === 'string' ? m.name : '',
    ...(m?.material && typeof m.material === 'object' && { material: clampMaterialOverride(m.material) }),
  }));
  const isModel = (v: unknown): v is number => Number.isInteger(v) && used[v as number] !== undefined;
  const slots = data.slots as Record<string, Partial<RouteSlotModel> | null> | undefined;
  return {
    used,
    ...(slots &&
      typeof slots === 'object' && {
        slots: Object.fromEntries(
          SLOTS.map((slot) => {
            const s = slots[slot];
            if (!s || !isModel(s.model)) return [slot, null];
            const candle = slot === 'candle' && {
              flame: resolveCandleFlameOffset(s.flame),
              saucer: s.saucer !== false,
            };
            return [slot, { model: s.model, adjustment: resolveSlotAdjustment(s.adjustment), ...candle }];
          }),
        ) as Record<ReplacementSlot, RouteSlotModel | null>,
      }),
    placed: records(data.placed).flatMap((p) => {
      if (!isModel(p.model) || !isTransform(p.transform as AssetTransform | undefined)) return [];
      const zone = p.zone === 'exterior' ? p.zone : undefined;
      return [{ model: p.model, transform: clampTransform(p.transform as AssetTransform, zone), ...(zone && { zone }) }];
    }),
  };
}

/** The names of the models kept, saying whose material (色・ツヤなど) was changed. */
export function routeModelNames({ used }: RouteModels): string[] {
  const standard = JSON.stringify(clampMaterialOverride({}, DEFAULT_MATERIAL_OVERRIDE));
  return used.map(({ name, material }) =>
    material && JSON.stringify(material) !== standard ? `${name}（質感も調整）` : name,
  );
}

// ---------------------------------------------------------------- calling up

/** The models of this browser for `used`, in its order; null = not there. */
export function findRouteModels(
  { used, placed: wanted }: RouteModels,
  assets: readonly ImportedAssetMeta[],
  placed: readonly PlacedAssetInstance[],
): Array<ImportedAssetMeta | null> {
  return used.map(({ id, name }, model) => {
    const found = assets.find((a) => a.id === id) ?? assets.find((a) => a.name === name);
    if (found || id) return found ?? null;
    // A flower from a route text may have another name here: the one on the shelf is meant.
    const isFlower = wanted.some((p) => p.model === model && p.transform.droopDeg !== undefined);
    const flower = isFlower && placed.find((i) => isOnRearShelf(i) && i.transform.droopDeg !== undefined);
    return (flower && assets.find((a) => a.id === flower.assetId)) || null;
  });
}

/** Whether both show the same, wherever they were saved and in whatever order things were placed. */
export function sameRouteModels(a: RouteModels, b: RouteModels, assets: readonly ImportedAssetMeta[]): boolean {
  const text = (m: RouteModels) => {
    const found = findRouteModels(m, assets, []);
    const named = <T extends { model: number }>(e: T) => ({ ...e, model: found[e.model]?.id ?? m.used[e.model].name });
    return JSON.stringify([
      m.used.map((u, i) => JSON.stringify([found[i]?.id ?? u.name, u.material])).sort(),
      m.slots && SLOTS.map((s) => (m.slots?.[s] ? named(m.slots[s]) : null)),
      m.placed.map((p) => JSON.stringify(named(p))).sort(),
    ]);
  };
  return text(a) === text(b);
}

/** The adjustments saved for the models in the slots, on top of the ones of all other models. */
export function withRouteTweaks(
  tweaks: ModelTweaks,
  { slots }: RouteModels,
  found: ReadonlyArray<ImportedAssetMeta | null>,
): ModelTweaks {
  const out = { slots: { ...tweaks.slots }, flames: { ...tweaks.flames }, saucers: { ...tweaks.saucers } };
  for (const slot of SLOTS) {
    const saved = slots?.[slot];
    const id = saved && found[saved.model]?.id;
    if (!id) continue;
    out.slots[tweakKey(slot, id)] = saved.adjustment;
    if (saved.flame) out.flames[id] = saved.flame;
    if (saved.saucer !== undefined) out.saucers[id] = saved.saucer;
  }
  return out;
}

/**
 * Places the saved models. Those already placed are moved, others are added, and what was not
 * there is hidden (not removed) – unless a model is missing, so that nothing leaves an empty spot.
 */
export function placeRouteModels(
  placed: readonly PlacedAssetInstance[],
  { slots, placed: wanted }: RouteModels,
  found: ReadonlyArray<ImportedAssetMeta | null>,
): PlacedAssetInstance[] {
  const free = slots ? [...placed] : placed.filter(isOnRearShelf);
  const moved = new Map<string, AssetTransform>();
  const added: PlacedAssetInstance[] = [];
  let missing = false;
  for (const { model, transform, zone } of wanted) {
    const asset = found[model];
    if (!asset) {
      missing = true;
      continue;
    }
    const at = free.findIndex((i) => i.assetId === asset.id && (i.zone === 'exterior') === (zone === 'exterior'));
    if (at >= 0) moved.set(free.splice(at, 1)[0].id, transform);
    else {
      const count = [...placed, ...added].filter((i) => i.assetId === asset.id).length;
      added.push({ ...createPlacedInstance(asset, count, zone), transform, initialTransform: transform });
    }
  }
  const left = new Set(missing ? [] : free.map((i) => i.id));
  return [
    ...placed.map((i) => {
      const transform = moved.get(i.id);
      if (transform) return { ...i, visible: true, transform, initialTransform: transform };
      return left.has(i.id) ? { ...i, visible: false } : i;
    }),
    ...added,
  ];
}

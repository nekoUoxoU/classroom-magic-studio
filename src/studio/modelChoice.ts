/**
 * Which imported model each object uses, plus the tweaks made to it. Every model keeps its own
 * rotation / size / flame position, so switching back and forth never applies one model's tweaks
 * to another. Saved in localStorage; the model files are in modelLibraryStorage.
 */
import { DEFAULT_SLOT_REPLACEMENTS, resolveCandleFlameOffset, resolveSlotAdjustment } from './assets';
import type {
  CandleFlameOffset,
  ExteriorBuildingSettings,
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
}

const SLOTS = Object.keys(DEFAULT_SLOT_REPLACEMENTS) as ReplacementSlot[];

export function emptyModelChoice(): ModelChoice {
  return { replacements: { ...DEFAULT_SLOT_REPLACEMENTS }, history: {}, tweaks: { slots: {}, flames: {}, saucers: {} } };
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

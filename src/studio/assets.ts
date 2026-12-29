import { WINDOW_GEOMETRY_SPEC } from './windAndWindow';
import {
  EXTERIOR_POSITION_RANGE,
  EXTERIOR_SCALE_RANGE,
  computeExteriorDefaultPosition,
  computeExteriorFitScale,
  type AssetZone,
  type ModelFormat,
} from './modelFiles';
import { DESK_DIMENSIONS, RITUAL_DESK_POS, clamp } from './presets';
import type {
  AssetMaterialOverride,
  AssetStats,
  AssetTransform,
  ImportedAssetMeta,
  PlacedAssetInstance,
  ReplacementSlot,
  CandleFlameOffset,
  SlotAdjustment,
  SlotReplacementMap,
} from './types';

export const DEFAULT_MATERIAL_OVERRIDE: AssetMaterialOverride = {
  colorTint: '#ffffff',
  roughnessFactor: 1.0,
  metalnessFactor: 1.0,
  normalScale: 1.0,
  emissiveFactor: 1.0,
};

export const DEFAULT_SLOT_REPLACEMENTS: SlotReplacementMap = {
  studentDesk: null,
  studentChair: null,
  candle: null,
  chalkboard: null,
  window: null,
  curtain: null,
  exteriorBuilding: null,
  exteriorTree: null,
};

export const REPLACEMENT_SLOT_INFO: Record<
  ReplacementSlot,
  { labelJa: string; targetDims: [number, number, number]; hint: string }
> = {
  studentDesk: {
    labelJa: '学生用机',
    targetDims: [DESK_DIMENSIONS.width, DESK_DIMENSIONS.height, DESK_DIMENSIONS.depth],
    hint: '教室内の全生徒用机（儀式用の机を含む）を置き換え',
  },
  studentChair: {
    labelJa: '学生用椅子',
    targetDims: [0.42, 0.78, 0.42],
    hint: '教室内の全生徒用椅子を置き換え',
  },
  candle: {
    labelJa: '蝋燭（4本）',
    targetDims: [0.052, 0.088, 0.052],
    hint: '炎アニメーション・光源を維持したまま蝋燭本体を置き換え',
  },
  chalkboard: {
    labelJa: '黒板',
    targetDims: [3.95, 1.32, 0.12],
    hint: '正面の黒板を外部モデルに置き換え',
  },
  window: {
    labelJa: '窓',
    targetDims: [0.08, WINDOW_GEOMETRY_SPEC.bayHeight, WINDOW_GEOMETRY_SPEC.bayWidth],
    hint: '左壁の4つの窓サッシを置き換え（外光は維持）',
  },
  curtain: {
    labelJa: 'カーテン',
    targetDims: [1.18, 1.85, 0.08],
    hint: '開閉設定を維持したままカーテンを置き換え',
  },
  exteriorBuilding: {
    labelJa: '窓の外の建物（向かいの校舎）',
    targetDims: [6.2, 7.2, 18],
    hint: '窓の外に見えている校舎を置き換え。長い辺を窓と平行にして、同じ場所・同じくらいの大きさに合わせます（向き・大きさ・位置は下で調整）',
  },
  exteriorTree: {
    labelJa: '窓の外の木',
    targetDims: [4.5, 5.4, 4.5],
    hint: '窓の外の木をすべて置き換え。風でも揺れます（本数・高さ・葉の色は EXTERIOR タブで調整）',
  },
};

/** Slots whose replacement model can be rotated / resized / raised by the user. */
export const ADJUSTABLE_SLOTS: readonly ReplacementSlot[] = [
  'studentDesk',
  'studentChair',
  'chalkboard',
  'window',
  'curtain',
];

export const DEFAULT_SLOT_ADJUSTMENT: SlotAdjustment = { rotationDeg: 0, scale: 1, offsetY: 0 };

export function resolveSlotAdjustment(a: Partial<SlotAdjustment> | undefined): SlotAdjustment {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const merged = { ...DEFAULT_SLOT_ADJUSTMENT, ...a };
  return {
    rotationDeg: ((Math.round(num(merged.rotationDeg, 0)) % 360) + 360) % 360,
    scale: clamp(num(merged.scale, 1), 0.25, 3),
    offsetY: clamp(num(merged.offsetY, 0), -0.5, 0.5),
  };
}

export const DEFAULT_CANDLE_FLAME_OFFSET: CandleFlameOffset = { x: 0, y: 0, z: 0 };
export const CANDLE_FLAME_OFFSET_LIMITS = { horizontal: 0.05, vertical: 0.15 } as const;

export function resolveCandleFlameOffset(o: Partial<CandleFlameOffset> | undefined): CandleFlameOffset {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const h = CANDLE_FLAME_OFFSET_LIMITS.horizontal;
  const v = CANDLE_FLAME_OFFSET_LIMITS.vertical;
  return {
    x: clamp(num(o?.x), -h, h),
    y: clamp(num(o?.y), -v, v),
    z: clamp(num(o?.z), -h, h),
  };
}

export function detectModelFormat(fileName: string): ModelFormat | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.glb')) return 'glb';
  if (lower.endsWith('.gltf')) return 'gltf';
  if (lower.endsWith('.fbx')) return 'fbx';
  return null;
}

export function sanitizeAssetName(fileName: string): string {
  const withoutExt = fileName.trim().replace(/\.(glb|gltf|fbx|zip)$/i, '').trim();
  return (withoutExt || '無題モデル').slice(0, 48);
}

export function computeFitScale(
  sourceDims: [number, number, number],
  targetMaxDim = 0.8,
): number {
  const maxSrc = Math.max(sourceDims[0], sourceDims[1], sourceDims[2], 0.001);
  return Number(clamp(targetMaxDim / maxSrc, 0.02, 25).toFixed(4));
}

export function computeSlotFitScale(
  sourceDims: [number, number, number],
  slot: ReplacementSlot,
): [number, number, number] {
  const target = REPLACEMENT_SLOT_INFO[slot].targetDims;
  const sx = Math.max(sourceDims[0], 0.001);
  const sy = Math.max(sourceDims[1], 0.001);
  const sz = Math.max(sourceDims[2], 0.001);

  // A chair modelled at real size (metres) keeps it, instead of shrinking to the built-in footprint.
  if (slot === 'studentChair' && Math.abs(sy / target[1] - 1) <= 0.15 && Math.max(sx, sz) <= 0.6) {
    return [1, 1, 1];
  }

  if (slot === 'candle' || slot === 'studentChair') {
    const uniform = Math.min(target[0] / sx, target[1] / sy, target[2] / sz);
    const s = clamp(uniform, 0.01, 50);
    return [s, s, s];
  }

  if (slot === 'studentDesk') {
    const uniform = Math.min(target[0] / sx, target[1] / sy, target[2] / sz);
    const s = clamp(uniform, 0.01, 50);
    return [s, target[1] / sy, s];
  }

  if (slot === 'window') {
    // Fit the window bay (width x height); the model may be authored with width along X or Z
    const span = Math.max(sx, sz);
    const s = clamp(Math.min(target[2] / span, target[1] / sy), 0.01, 50);
    return [s, s, s];
  }

  if (slot === 'exteriorBuilding') {
    // Long horizontal side runs along the window wall (Z) like the built-in wing; fit the
    // footprint and height of the wing, without stretching.
    const span = Math.max(sx, sz);
    const s = clamp(Math.min(target[2] / span, (target[1] * 1.6) / sy), 0.0005, 1000);
    return [s, s, s];
  }

  if (slot === 'curtain') {
    const span = Math.max(sx, sz);
    const s = clamp(Math.min(1.18 / span, target[1] / sy), 0.01, 50);
    return [s, s, s];
  }

  const uniform = Math.min(target[0] / sx, target[1] / sy, target[2] / sz);
  const s = clamp(uniform, 0.01, 50);
  return [s, s, s];
}

/**
 * Quarter turn (radians, around Y) that brings a chair's backrest to +Z, where the built-in chair
 * has it. `topX` / `topZ` are the mean position of the model's upper part relative to its centre.
 * 0 when the top is roughly centred (a stool), since there is no backrest to go by.
 */
export function chairYawFromBackrest(topX: number, topZ: number, dims: readonly [number, number, number]): number {
  const x = topX / Math.max(dims[0] / 2, 0.001);
  const z = topZ / Math.max(dims[2] / 2, 0.001);
  if (Math.max(Math.abs(x), Math.abs(z)) < 0.25) return 0;
  if (Math.abs(z) >= Math.abs(x)) return z > 0 ? 0 : Math.PI;
  return x > 0 ? -Math.PI / 2 : Math.PI / 2;
}

export function createPlacedInstance(
  asset: ImportedAssetMeta,
  existingCount: number,
  placementMode: 'floor' | 'ritualDesk' | 'exterior' = 'floor',
  ritualOffset: { x: number; z: number } = { x: 0, z: 0 },
): PlacedAssetInstance {
  if (placementMode === 'exterior') {
    const scale = computeExteriorFitScale(asset.stats.dimensions);
    return {
      id: `inst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      assetId: asset.id,
      label: `${asset.name} #${existingCount + 1}`,
      transform: {
        position: computeExteriorDefaultPosition(asset.stats.dimensions, scale, existingCount),
        rotationDeg: [0, 0, 0],
        scale,
      },
      visible: true,
      zone: 'exterior',
    };
  }
  // 'ritualDesk' follows where the ritual set currently is; 'floor' keeps the original fixed
  // spot and ignores the ritual offset. Instances already placed are never moved.
  const deskX = RITUAL_DESK_POS.x + ritualOffset.x;
  const deskZ = RITUAL_DESK_POS.z + ritualOffset.z;
  const fitScale = computeFitScale(
    asset.stats.dimensions,
    placementMode === 'ritualDesk' ? 0.16 : 0.72,
  );
  const offset = (existingCount % 5) * 0.22 - 0.44;
  const position: [number, number, number] =
    placementMode === 'ritualDesk'
      ? [
          Number((deskX + offset * 0.25).toFixed(3)),
          Number(DESK_DIMENSIONS.height.toFixed(3)),
          Number((deskZ + 0.02).toFixed(3)),
        ]
      : [
          Number((RITUAL_DESK_POS.x + 0.85 + offset * 0.5).toFixed(3)),
          0,
          Number((RITUAL_DESK_POS.z + 0.45).toFixed(3)),
        ];

  return {
    id: `inst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    assetId: asset.id,
    label: `${asset.name} #${existingCount + 1}`,
    transform: {
      position,
      rotationDeg: [0, 0, 0],
      scale: fitScale,
    },
    visible: true,
  };
}

/** Nod of a flower on the back shelf: the blossom faces the middle of the classroom. */
export const DEFAULT_DROOP_DEG = 50;
export const MAX_DROOP_DEG = 90;
/** Light on a flower alone: enough to show its colour where the morning sun does not reach. */
export const DEFAULT_FLOWER_LIGHT = 0.35;

/** Top of the student lockers along the back wall (metres). */
export const REAR_SHELF = {
  topY: 1.053,
  centerZ: 6.2,
  /** Usable depth between the front edge and the wall. */
  depth: 0.34,
  /** Models are turned a quarter, so their X side runs along the depth of the shelf. */
  yawDeg: 90,
  /** Clear spots between the bags on the shelf, in the order they are used. The first one
   * catches the evening sun, with bare wall next to it for the shadow. */
  spotsX: [-3.7, -3.1, -1.85, -1.3, -0.75],
} as const;

/** The places on the shelf a decoration can be moved to with one press. */
export const REAR_SHELF_POSITIONS = [
  { id: 1, label: 'ポジション1', desc: '窓側の端', x: REAR_SHELF.spotsX[0] },
  // Bare wall between the open shelf and the cork board, between the ball and the tray on the shelf.
  { id: 2, label: 'ポジション2', desc: '棚と掲示板の間', x: 0.96 },
] as const;

/** Decorations look tiny from the middle of the room at real size, so they stand on the shelf larger. */
export const REAR_SHELF_ENLARGE = 1.5;
/** Flowers in a vase are the eye-catcher of the shelf: a 18 cm model stands about 70 cm tall. */
export const REAR_SHELF_FLOWER_SCALE = 3.8;
const REAR_SHELF_FLOWER_MAX_SIZE = 0.9;

/** The blossom may lean out over the front of the shelf, so only the overall size is limited. */
function computeShelfFlowerScale(dims: readonly [number, number, number]): number {
  return Number(Math.min(REAR_SHELF_FLOWER_SCALE, REAR_SHELF_FLOWER_MAX_SIZE / Math.max(...dims, 0.001)).toFixed(4));
}

/** Shelf-sized models are enlarged a little (up to 0.6 m); bigger or tiny models are resized to fit. */
export function computeRearShelfScale(dims: readonly [number, number, number]): number {
  const largest = Math.max(...dims, 0.001);
  const base = largest >= 0.05 && largest <= 0.6 ? clamp(0.6 / largest, 1, REAR_SHELF_ENLARGE) : 0.3 / largest;
  return Number(clamp(Math.min(base, REAR_SHELF.depth / Math.max(dims[0], 0.001)), 0.02, 8).toFixed(4));
}

export function isOnRearShelf({ zone, transform: { position } }: PlacedAssetInstance): boolean {
  return (
    zone !== 'exterior' &&
    Math.abs(position[1] - REAR_SHELF.topY) < 0.1 &&
    Math.abs(position[2] - REAR_SHELF.centerZ) < 0.3
  );
}

/** Whether the model stands at this x on the shelf, or close enough to be in the way of another one. */
export function isAtRearShelfX(inst: PlacedAssetInstance, x: number, reach = 0.02): boolean {
  return isOnRearShelf(inst) && Math.abs(inst.transform.position[0] - x) < reach;
}

/** Moves a placed model along the shelf. Its size, turn and droop stay, and the position sliders reset to the new place. */
export function moveToRearShelfX(inst: PlacedAssetInstance, x: number): PlacedAssetInstance {
  const position: AssetTransform['position'] = [x, REAR_SHELF.topY, REAR_SHELF.centerZ];
  return {
    ...inst,
    transform: { ...inst.transform, position },
    initialTransform: { ...(inst.initialTransform ?? inst.transform), position },
  };
}

/** Stands a model on the shelf at the back of the classroom, on the first spot nothing placed is using. */
export function createRearShelfInstance(
  asset: ImportedAssetMeta,
  placed: readonly PlacedAssetInstance[],
  canDroop = false,
): PlacedAssetInstance {
  const onShelf = placed.filter(isOnRearShelf);
  const isFree = (x: number) => onShelf.every((i) => Math.abs(i.transform.position[0] - x) >= 0.25);
  const { spotsX } = REAR_SHELF;
  const x = spotsX.find(isFree) ?? spotsX[onShelf.length % spotsX.length] + 0.3;
  const base = createPlacedInstance(asset, placed.filter((i) => i.assetId === asset.id).length);
  return {
    ...base,
    transform: {
      position: [Number(x.toFixed(3)), REAR_SHELF.topY, REAR_SHELF.centerZ],
      rotationDeg: [0, REAR_SHELF.yawDeg, 0],
      scale: canDroop ? computeShelfFlowerScale(asset.stats.dimensions) : computeRearShelfScale(asset.stats.dimensions),
      ...(canDroop && { droopDeg: DEFAULT_DROOP_DEG, flowerLight: DEFAULT_FLOWER_LIGHT }),
    },
  };
}

export function clampTransform(t: AssetTransform, zone: AssetZone = 'interior'): AssetTransform {
  if (zone === 'exterior') {
    const r = EXTERIOR_POSITION_RANGE;
    return {
      position: [
        clamp(t.position[0], r.x[0], r.x[1]),
        clamp(t.position[1], r.y[0], r.y[1]),
        clamp(t.position[2], r.z[0], r.z[1]),
      ],
      rotationDeg: [
        clamp(t.rotationDeg[0], -180, 180),
        clamp(t.rotationDeg[1], -180, 180),
        clamp(t.rotationDeg[2], -180, 180),
      ],
      scale: clamp(t.scale, EXTERIOR_SCALE_RANGE[0], EXTERIOR_SCALE_RANGE[1]),
    };
  }
  return {
    position: [
      clamp(t.position[0], -4.7, 4.7),
      clamp(t.position[1], 0, 3.0),
      clamp(t.position[2], -6.2, 6.2),
    ],
    rotationDeg: [
      clamp(t.rotationDeg[0], -180, 180),
      clamp(t.rotationDeg[1], -180, 180),
      clamp(t.rotationDeg[2], -180, 180),
    ],
    scale: clamp(t.scale, 0.02, 8.0),
    ...(typeof t.droopDeg === 'number' && {
      droopDeg: clamp(t.droopDeg, 0, MAX_DROOP_DEG),
      // Flowers saved before there was a light get the usual one.
      flowerLight: clamp(typeof t.flowerLight === 'number' ? t.flowerLight : DEFAULT_FLOWER_LIGHT, 0, 1),
    }),
  };
}

export function clampMaterialOverride(
  patch: Partial<AssetMaterialOverride>,
  prev: AssetMaterialOverride = DEFAULT_MATERIAL_OVERRIDE,
): AssetMaterialOverride {
  return {
    colorTint: patch.colorTint ?? prev.colorTint,
    roughnessFactor: clamp(
      patch.roughnessFactor ?? prev.roughnessFactor,
      0,
      2,
    ),
    metalnessFactor: clamp(
      patch.metalnessFactor ?? prev.metalnessFactor,
      0,
      2,
    ),
    normalScale: clamp(patch.normalScale ?? prev.normalScale, 0, 3),
    emissiveFactor: clamp(patch.emissiveFactor ?? prev.emissiveFactor, 0, 3),
  };
}

export function clearAssetFromReplacements(
  slots: SlotReplacementMap,
  assetId: string,
): SlotReplacementMap {
  const next = { ...slots };
  for (const key of Object.keys(next) as ReplacementSlot[]) {
    if (next[key] === assetId) {
      next[key] = null;
    }
  }
  return next;
}

export function evaluateAssetBudget(stats: AssetStats): {
  level: 'optimal' | 'heavy';
  message: string;
} {
  if (stats.triangles > 80000 || stats.maxTextureSize > 2048) {
    return {
      level: 'heavy',
      message: '高精細モデルのため、机・椅子等の複数置換時は描画負荷にご注意ください',
    };
  }
  return {
    level: 'optimal',
    message: 'リアルタイム描画に適した軽量サイズです',
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

import type { PosterKind, PosterQuality } from '../types';

/** Paper sizes in metres (long side x short side). */
export const PAPER_SIZES = {
  A0: [1.189, 0.841],
  B1: [1.03, 0.728],
  A1: [0.841, 0.594],
  A2: [0.594, 0.42],
  B3: [0.515, 0.364],
  A3: [0.42, 0.297],
} as const;

export type PaperSize = keyof typeof PAPER_SIZES;

/** 'high' = PC, 'standard' = phones. */
export type PosterTextureTier = 'high' | 'standard';

export interface PosterKindDef {
  kind: PosterKind;
  labelJa: string;
  descJa: string;
  paper: PaperSize;
  orientation: 'landscape' | 'portrait';
  /** Long side of the texture in pixels, per tier (short side follows the √2 paper ratio). */
  textureLongSide: Record<PosterTextureTier, number>;
  /** Number of designs (1 = no choice). */
  variants: number;
  variantLabelsJa?: readonly string[];
  /** The picture comes from an image (built-in default or uploaded) instead of being drawn. */
  imageBased?: boolean;
}

export const COLOR_POSTER_VARIANTS = [
  '読書週間',
  '文化祭',
  '手洗い・うがい',
  '部活動紹介',
  'あいさつ運動',
] as const;

export const POSTER_KINDS: Record<PosterKind, PosterKindDef> = {
  kofuneMap: {
    kind: 'kofuneMap',
    labelJa: '小船町の地図',
    descJa: '大判の地域案内図（画像を差し替えできます）',
    paper: 'A0',
    orientation: 'landscape',
    textureLongSide: { high: 2048, standard: 1448 },
    variants: 1,
    imageBased: true,
  },
  yearCalendar: {
    kind: 'yearCalendar',
    labelJa: '年間カレンダー',
    descJa: '2025年 1月〜12月',
    paper: 'B1',
    orientation: 'portrait',
    textureLongSide: { high: 2048, standard: 1448 },
    variants: 1,
  },
  annualEvents: {
    kind: 'annualEvents',
    labelJa: '年間行事予定表',
    descJa: '令和7年度（4月〜3月）',
    paper: 'A1',
    orientation: 'landscape',
    textureLongSide: { high: 1448, standard: 1024 },
    variants: 1,
  },
  schoolMap: {
    kind: 'schoolMap',
    labelJa: '校内地図',
    descJa: '小船高等学校 校内案内図',
    paper: 'A2',
    orientation: 'landscape',
    textureLongSide: { high: 1448, standard: 1024 },
    variants: 1,
  },
  trafficSafety: {
    kind: 'trafficSafety',
    labelJa: '交通安全ポスター',
    descJa: '坂道とバスの町の交通安全',
    paper: 'B3',
    orientation: 'portrait',
    textureLongSide: { high: 1024, standard: 724 },
    variants: 1,
  },
  colorPoster: {
    kind: 'colorPoster',
    labelJa: 'カラフルなポスター',
    descJa: '学校らしい色とりどりのポスター',
    paper: 'A3',
    orientation: 'portrait',
    textureLongSide: { high: 1024, standard: 724 },
    variants: COLOR_POSTER_VARIANTS.length,
    variantLabelsJa: COLOR_POSTER_VARIANTS,
  },
};

export const POSTER_KIND_ORDER: PosterKind[] = [
  'kofuneMap',
  'yearCalendar',
  'annualEvents',
  'schoolMap',
  'trafficSafety',
  'colorPoster',
];

export function isPosterKind(v: unknown): v is PosterKind {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(POSTER_KINDS, v);
}

/** Paper width x height in metres at scale 1. */
export function posterPaperSize(kind: PosterKind): { width: number; height: number } {
  const def = POSTER_KINDS[kind];
  const [long, short] = PAPER_SIZES[def.paper];
  return def.orientation === 'landscape'
    ? { width: long, height: short }
    : { width: short, height: long };
}

/** Texture size in pixels for a drawn poster (keeps the √2 paper ratio). */
export function posterTextureSize(
  kind: PosterKind,
  tier: PosterTextureTier,
): { width: number; height: number } {
  const def = POSTER_KINDS[kind];
  const long = def.textureLongSide[tier];
  const short = Math.round(long / Math.SQRT2);
  return def.orientation === 'landscape'
    ? { width: long, height: short }
    : { width: short, height: long };
}

/**
 * Texture size for an image poster: the image's own size, shrunk (never enlarged) so its long side
 * fits the tier's limit. The aspect ratio is kept.
 */
export function imageTextureSize(
  imageWidth: number,
  imageHeight: number,
  maxLongSide: number,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(imageWidth));
  const h = Math.max(1, Math.round(imageHeight));
  const k = Math.min(1, maxLongSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** GPU memory of one uncompressed RGBA texture in bytes, with or without its mipmap chain. */
export function textureBytes(width: number, height: number, mipmaps = true): number {
  const base = width * height * 4;
  return mipmaps ? Math.round((base * 4) / 3) : base;
}

/**
 * 'auto' follows the device: phones/tablets (coarse pointer or a small screen) get 標準, others 高.
 * It does not follow 描画の軽量化, which is on by default on every device.
 */
export function resolvePosterTier(
  quality: PosterQuality,
  env: { phoneLike: boolean },
): PosterTextureTier {
  if (quality === 'high') return 'high';
  if (quality === 'standard') return 'standard';
  return env.phoneLike ? 'standard' : 'high';
}

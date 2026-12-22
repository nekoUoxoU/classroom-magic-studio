import {
  POSTER_KINDS,
  imageTextureSize,
  posterTextureSize,
  type PosterTextureTier,
} from '../../studio/posters/catalog';
import { loadPosterImage } from '../../studio/posters/posterImageStore';
import type { PosterImageSource, PosterKind } from '../../studio/types';
import type { PosterCanvas } from './PosterTextureCache';
import { paintPoster } from './painters';

/** Built-in default 小船町 map (served under the site's base path). */
export function builtinMapUrl(): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}assets/posters/kofune-map-default.png`;
}

let fontsReady: Promise<void> | null = null;

/** Wait (at most 4 s) for the Japanese web font so posters do not bake in a fallback font. */
export function ensurePosterFonts(): Promise<void> {
  if (fontsReady) return fontsReady;
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts) return (fontsReady = Promise.resolve());
  const loads = Promise.all(
    ['500', '700'].map((w) => fonts.load(`${w} 32px "Noto Sans JP"`, '小船町').catch(() => [])),
  ).then(() => undefined);
  const timeout = new Promise<void>((r) => setTimeout(r, 4000));
  fontsReady = Promise.race([loads, timeout]);
  return fontsReady;
}

function newCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return { canvas, ctx };
}

export function drawnPosterKey(kind: PosterKind, variant: number, tier: PosterTextureTier): string {
  return `draw:${kind}:${POSTER_KINDS[kind].variants > 1 ? variant : 0}:${tier}`;
}

export function imagePosterKey(source: PosterImageSource | undefined, tier: PosterTextureTier): string {
  return source && source.type === 'uploaded' ? `img:${source.id}:${tier}` : `img:builtin:${tier}`;
}

export async function createDrawnPosterCanvas(
  kind: PosterKind,
  variant: number,
  tier: PosterTextureTier,
): Promise<PosterCanvas> {
  await ensurePosterFonts();
  const { width, height } = posterTextureSize(kind, tier);
  await warmUpGlyphs(kind, variant, width, height);
  const { canvas, ctx } = newCanvas(width, height);
  paintPoster(ctx, width, height, kind, variant);
  return { canvas };
}

/**
 * The web font is split by character ranges, and the browser fetches a range only when a glyph
 * from it is drawn. Paint once on a tiny canvas so every range this poster needs is fetched,
 * then wait (at most 3 s) before the real paint.
 */
async function warmUpGlyphs(kind: PosterKind, variant: number, w: number, h: number): Promise<void> {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts) return;
  try {
    const k = 160 / Math.max(w, h);
    const { ctx } = newCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    paintPoster(ctx, Math.round(w * k), Math.round(h * k), kind, variant);
  } catch {
    return;
  }
  await Promise.race([fonts.ready, new Promise((r) => setTimeout(r, 3000))]);
}

async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Decode a picture file; rejects when it is not a readable image. */
export async function readImageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const img = await decode(blob);
  const size = { width: img.width, height: img.height };
  if ('close' in img) img.close();
  if (!(size.width > 0 && size.height > 0)) throw new Error('empty image');
  return size;
}

async function loadSourceBlob(source: PosterImageSource | undefined): Promise<Blob> {
  if (source && source.type === 'uploaded') {
    const rec = await loadPosterImage(source.id);
    if (rec) return rec.blob;
    console.warn('[posters] uploaded picture not found, using the default map');
  }
  const res = await fetch(builtinMapUrl());
  if (!res.ok) throw new Error(`default map: HTTP ${res.status}`);
  return res.blob();
}

/**
 * Picture of an image poster, shrunk (never enlarged) to the tier's long side, aspect kept.
 * Missing upload -> built-in map; unreadable built-in map -> a plain "地図画像なし" sheet.
 */
export async function createImagePosterCanvas(
  kind: PosterKind,
  source: PosterImageSource | undefined,
  tier: PosterTextureTier,
): Promise<PosterCanvas> {
  const maxLong = POSTER_KINDS[kind].textureLongSide[tier];
  try {
    const img = await decode(await loadSourceBlob(source));
    const { width, height } = imageTextureSize(img.width, img.height, maxLong);
    const { canvas, ctx } = newCanvas(width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    if ('close' in img) img.close();
    return { canvas };
  } catch (err) {
    console.warn('[posters] map picture could not be loaded', err);
    await ensurePosterFonts();
    const { width, height } = posterTextureSize(kind, tier);
    const { canvas, ctx } = newCanvas(width, height);
    paintPoster(ctx, width, height, kind, 0);
    return { canvas };
  }
}

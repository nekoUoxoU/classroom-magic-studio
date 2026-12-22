import * as gifencModule from 'gifenc';
import type { GifencPalette } from 'gifenc';
import type { MagicBurnAction } from './types';

// gifenc ships CommonJS as `main`/`browser`. Bundlers expose its functions as named
// exports, while Node's ESM loader only offers them on `default`; accept both.
type Gifenc = Pick<typeof gifencModule, 'GIFEncoder' | 'applyPalette' | 'quantize'>;
const gifenc: Gifenc =
  typeof (gifencModule as Partial<Gifenc>).GIFEncoder === 'function'
    ? gifencModule
    : (gifencModule as unknown as { default: Gifenc }).default;
const { GIFEncoder, applyPalette, quantize } = gifenc;

/**
 * Transparent GIF conversion of the PNG frames the existing PNG-ZIP export produces.
 *
 * GIF has 1-bit transparency, so every pixel ends up either fully transparent or
 * fully opaque. Alpha below the threshold is always transparent (palette index 0).
 *
 * Default (no matte): nothing is baked in, kept pixels keep their own colour, so
 * the GIF sits on any background. Dither modes (4×4 ordered/Bayer):
 *  - 'off':  every pixel at/above the threshold is opaque.
 *  - 'edge': threshold..2×threshold is a dithered band whose opaque share ramps
 *            from 0 to 1; everything above it is opaque (solid lines stay solid).
 *  - 'full': at/above the threshold the opaque share equals alpha, so over any
 *            background the dots average back to the original translucency
 *            (most faithful glow, but semi-transparent lines turn dotted).
 *
 * Optional matte: semi-transparent pixels are composited over a chosen colour
 * from colour × alpha (premultiplied), for one known background only. 'full' is
 * not combined with a matte (it would dim the glow twice) and falls back to 'edge'.
 */

export type MagicGifScalePercent = 100 | 75 | 50 | 33;
export type MagicGifMaxColors = 256 | 128 | 64;
export type MagicGifDitherMode = 'off' | 'edge' | 'full';

export interface MagicGifOptions {
  /** 1..254. Pixels with alpha below this become fully transparent. */
  alphaThreshold: number;
  /** How the transparent/opaque boundary is dithered (see above). */
  dither: MagicGifDitherMode;
  /** Off by default: composite semi-transparent pixels over matteColor. */
  matteEnabled: boolean;
  /** '#rrggbb' colour used only when matteEnabled. */
  matteColor: string;
  scalePercent: MagicGifScalePercent;
  maxColors: MagicGifMaxColors;
  /** Crop to the area any frame actually draws into. */
  cropToContent: boolean;
}

export const DEFAULT_MAGIC_GIF_OPTIONS: MagicGifOptions = {
  alphaThreshold: 24,
  dither: 'edge',
  matteEnabled: false,
  matteColor: '#000000',
  scalePercent: 50,
  maxColors: 256,
  cropToContent: true,
};

export const MAGIC_GIF_SCALE_OPTIONS: MagicGifScalePercent[] = [100, 75, 50, 33];
export const MAGIC_GIF_COLOR_OPTIONS: MagicGifMaxColors[] = [256, 128, 64];
export const MAGIC_GIF_DITHER_MODES: Array<{ id: MagicGifDitherMode; label: string }> = [
  { id: 'off', label: 'なし' },
  { id: 'edge', label: '境界のみ' },
  { id: 'full', label: '半透明全体' },
];
export const MAGIC_GIF_MATTE_SWATCHES: Array<{ label: string; color: string }> = [
  { label: '黒', color: '#000000' },
  { label: '濃紺', color: '#0b1020' },
  { label: 'グレー', color: '#808080' },
  { label: '白', color: '#ffffff' },
];

/** Browsers treat GIF delays of 0–1 cs as 10 cs, so frames must stay at ≥ 2 cs (≤ 50 fps). */
export const MAGIC_GIF_MAX_FPS = 50;
/** Palette index reserved for the transparent colour. */
export const MAGIC_GIF_TRANSPARENT_INDEX = 0;
const CONTENT_PADDING_PX = 2;

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function clampMagicGifOptions(
  options: Partial<MagicGifOptions> = {},
): MagicGifOptions {
  const d = DEFAULT_MAGIC_GIF_OPTIONS;
  const threshold = Math.round(Number(options.alphaThreshold ?? d.alphaThreshold));
  const matteEnabled = options.matteEnabled ?? d.matteEnabled;
  const dither: MagicGifDitherMode =
    options.dither === 'off' || options.dither === 'edge' || options.dither === 'full'
      ? options.dither
      : d.dither;
  return {
    alphaThreshold: Number.isFinite(threshold)
      ? Math.min(254, Math.max(1, threshold))
      : d.alphaThreshold,
    dither: dither === 'full' && matteEnabled ? 'edge' : dither,
    matteEnabled,
    matteColor: /^#[0-9a-fA-F]{6}$/.test(options.matteColor ?? '')
      ? (options.matteColor as string).toLowerCase()
      : d.matteColor,
    scalePercent: MAGIC_GIF_SCALE_OPTIONS.includes(
      options.scalePercent as MagicGifScalePercent,
    )
      ? (options.scalePercent as MagicGifScalePercent)
      : d.scalePercent,
    maxColors: MAGIC_GIF_COLOR_OPTIONS.includes(options.maxColors as MagicGifMaxColors)
      ? (options.maxColors as MagicGifMaxColors)
      : d.maxColors,
    cropToContent: options.cropToContent ?? d.cropToContent,
  };
}

export function parseHexColor(hex: string): [number, number, number] {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Bayer level of a pixel, in (0, 1). */
function bayerLevel(x: number, y: number): number {
  return (BAYER_4X4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

/** Whether a pixel stays opaque in the GIF. Alpha below the threshold is always transparent. */
export function gifKeepsPixel(
  alpha: number,
  x: number,
  y: number,
  threshold: number,
  dither: MagicGifDitherMode,
): boolean {
  if (alpha === 0 || alpha < threshold) return false;
  if (dither === 'off') return true;
  const level = bayerLevel(x, y);
  if (dither === 'full') return alpha > level * 255;
  // 'edge': cut-off spread over threshold..2×threshold, opaque above.
  return alpha >= Math.min(255, threshold + threshold * level);
}

/**
 * Converts straight-alpha RGBA (as decoded from PNG) into GIF-ready RGBA whose alpha is
 * only 0 or 255. With `matte` null the kept pixels keep their own colour (nothing is
 * baked in); with a matte colour they are composited over it from colour × alpha.
 * Returns the new buffer and how many pixels stayed opaque.
 */
export function processGifFrame(
  src: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: Pick<MagicGifOptions, 'alphaThreshold' | 'dither'>,
  matte: [number, number, number] | null,
): { rgba: Uint8ClampedArray; opaqueCount: number } {
  const out = new Uint8ClampedArray(width * height * 4);
  let opaqueCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = src[i + 3];
      if (!gifKeepsPixel(a, x, y, options.alphaThreshold, options.dither)) {
        continue; // stays 0,0,0,0 = transparent
      }
      if (matte) {
        const af = a / 255;
        const inv = 1 - af;
        out[i] = Math.round(src[i] * af + matte[0] * inv);
        out[i + 1] = Math.round(src[i + 1] * af + matte[1] * inv);
        out[i + 2] = Math.round(src[i + 2] * af + matte[2] * inv);
      } else {
        out[i] = src[i];
        out[i + 1] = src[i + 1];
        out[i + 2] = src[i + 2];
      }
      out[i + 3] = 255;
      opaqueCount++;
    }
  }
  return { rgba: out, opaqueCount };
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Bounding box of opaque pixels in GIF-ready RGBA, or null when none. */
export function findOpaqueBounds(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PixelRect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (rgba[row + x * 4 + 3] !== 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

export function unionRects(a: PixelRect | null, b: PixelRect | null): PixelRect | null {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/** Final crop rect: the content box padded a little and kept inside the frame; the whole frame when there is no content. */
export function resolveGifCrop(
  content: PixelRect | null,
  width: number,
  height: number,
  cropToContent: boolean,
): PixelRect {
  if (!cropToContent || !content) return { x: 0, y: 0, width, height };
  const x = Math.max(0, content.x - CONTENT_PADDING_PX);
  const y = Math.max(0, content.y - CONTENT_PADDING_PX);
  const right = Math.min(width, content.x + content.width + CONTENT_PADDING_PX);
  const bottom = Math.min(height, content.y + content.height + CONTENT_PADDING_PX);
  return { x, y, width: right - x, height: bottom - y };
}

export function computeGifScaledSize(
  width: number,
  height: number,
  scalePercent: MagicGifScalePercent,
): { width: number; height: number } {
  const s = scalePercent / 100;
  return {
    width: Math.max(1, Math.round(width * s)),
    height: Math.max(1, Math.round(height * s)),
  };
}

/**
 * Which rendered frames go into the GIF and at what rate. Rates above 50 fps are
 * thinned (60 → every 2nd frame at 30 fps) so no frame falls under 2 cs.
 */
export function selectGifFrames(
  totalFrames: number,
  fps: number,
): { indices: number[]; fps: number } {
  const step = fps > MAGIC_GIF_MAX_FPS ? Math.ceil(fps / MAGIC_GIF_MAX_FPS) : 1;
  const indices: number[] = [];
  for (let i = 0; i < totalFrames; i += step) indices.push(i);
  return { indices, fps: fps / step };
}

/**
 * Per-frame delays in 1/100 s. Rounding is done on the running total, so the
 * GIF's length is round(frameCount / fps × 100) cs instead of drifting.
 */
export function computeGifFrameDelaysCs(frameCount: number, fps: number): number[] {
  const delays: number[] = [];
  for (let i = 0; i < frameCount; i++) {
    delays.push(Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps));
  }
  return delays;
}

/** Global palette: index 0 is the transparent slot, the rest come from the opaque samples. */
export function buildGifPalette(
  opaqueSamples: Uint8Array | Uint8ClampedArray,
  maxColors: MagicGifMaxColors,
): GifencPalette {
  const transparentSlot = [0, 0, 0];
  if (opaqueSamples.length < 4) return [transparentSlot, [0, 0, 0]];
  const colors = quantize(opaqueSamples, maxColors - 1, { format: 'rgb565' });
  return [transparentSlot, ...colors];
}

/** Maps GIF-ready RGBA onto the palette; transparent pixels get the reserved index. */
export function indexGifFrame(
  rgba: Uint8ClampedArray | Uint8Array,
  palette: GifencPalette,
): Uint8Array {
  const index = applyPalette(rgba, palette.slice(1), 'rgb565');
  for (let p = 0; p < index.length; p++) {
    index[p] = rgba[p * 4 + 3] === 0 ? MAGIC_GIF_TRANSPARENT_INDEX : index[p] + 1;
  }
  return index;
}

export interface GifFrameWriter {
  write(index: Uint8Array, delayCs: number): void;
  finish(): Uint8Array<ArrayBuffer>;
}

/** Looping, transparent GIF writer. Each frame is cleared to transparent after display (dispose 2). */
export function createGifFrameWriter(
  width: number,
  height: number,
  palette: GifencPalette,
): GifFrameWriter {
  const gif = GIFEncoder();
  let first = true;
  return {
    write(index, delayCs) {
      gif.writeFrame(index, width, height, {
        palette: first ? palette : undefined,
        transparent: true,
        transparentIndex: MAGIC_GIF_TRANSPARENT_INDEX,
        delay: delayCs * 10,
        repeat: 0,
        dispose: 2,
      });
      first = false;
    },
    finish() {
      gif.finish();
      return gif.bytes();
    },
  };
}

export function generateGifFileName(
  action: MagicBurnAction,
  width: number,
  height: number,
  fps: number,
  date = new Date(),
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
  const actionTag = action === 'appear' ? 'appear' : 'disappear';
  return `magic_circle_${actionTag}_${width}x${height}_${Math.round(fps)}fps_${stamp}.gif`;
}

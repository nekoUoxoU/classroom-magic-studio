import type { PaperImageFit } from './types';

/**
 * Placement and background keying of the custom paper image (pure; used by the 3D paper
 * and by the inspector preview).
 */

export const PAPER_IMAGE_SCALE_MIN = 0.2;
export const PAPER_IMAGE_SCALE_MAX = 3;
export const PAPER_IMAGE_OFFSET_LIMIT = 0.5;
export const PAPER_WHITE_KEY_THRESHOLD_MAX = 0.6;
export const PAPER_WHITE_KEY_SOFTNESS_MAX = 0.3;

export interface PaperImageTransform {
  fit: PaperImageFit;
  scaleX: number;
  scaleY: number;
  /** Fraction of the sheet width / height (positive = right / toward the front). */
  offsetX: number;
  offsetY: number;
}

export interface PaperImageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where to draw a srcW x srcH image on a dstW x dstH sheet. 'cover' (default, as before)
 * fills the sheet and crops; 'contain' shows the whole image. scaleX / scaleY multiply that
 * size about the sheet centre (equal values keep the image's own aspect ratio).
 */
export function computePaperImagePlacement(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  t: PaperImageTransform,
): PaperImageRect {
  const sw = Math.max(1, srcW);
  const sh = Math.max(1, srcH);
  const base = t.fit === 'contain' ? Math.min(dstW / sw, dstH / sh) : Math.max(dstW / sw, dstH / sh);
  const width = sw * base * t.scaleX;
  const height = sh * base * t.scaleY;
  const cx = dstW / 2 + t.offsetX * dstW;
  const cy = dstH / 2 + t.offsetY * dstH;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

export interface WhiteKeyOptions {
  /** 0..0.6: how far from pure white (largest channel shortfall / 255) still counts as background. */
  threshold: number;
  /** 0..0.3: width of the soft ramp above the threshold (smooth, anti-aliased boundary). */
  softness: number;
  /**
   * true: only white connected to the image border (or to already transparent pixels) is
   * removed, so white text / shapes enclosed by the image are kept. false: every near-white
   * pixel is removed.
   */
  edgeOnly: boolean;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Removes a white (near-white) background from RGBA pixels in place. Only alpha is reduced
 * (existing transparency is kept), and the white fringe left in partly transparent edge
 * pixels is taken out of their colour so edges do not glow white.
 * Returns the number of pixels whose alpha was reduced.
 */
export function applyWhiteBackgroundKey(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  opts: WhiteKeyOptions,
): number {
  const thr = Math.min(PAPER_WHITE_KEY_THRESHOLD_MAX, Math.max(0, opts.threshold));
  const soft = Math.max(0.004, Math.min(PAPER_WHITE_KEY_SOFTNESS_MAX, opts.softness));
  const n = w * h;
  const bg = new Float32Array(n); // background amount 0..1 for candidate pixels
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (data[i + 3] === 0) continue;
    const dist = Math.max(255 - data[i], 255 - data[i + 1], 255 - data[i + 2]) / 255;
    bg[p] = 1 - smoothstep(thr, thr + soft, dist);
  }

  let keep: Uint8Array | null = null;
  if (opts.edgeOnly) {
    // Flood fill through candidate pixels from the border and from transparent pixels.
    keep = new Uint8Array(n);
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    const isTransparent = (p: number) => data[p * 4 + 3] <= 8;
    const seed = (p: number) => {
      if (keep![p] || bg[p] <= 0) return;
      keep![p] = 1;
      queue[qt++] = p;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (bg[p] <= 0) continue;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
          seed(p);
          continue;
        }
        if (isTransparent(p - 1) || isTransparent(p + 1) || isTransparent(p - w) || isTransparent(p + w)) {
          seed(p);
        }
      }
    }
    while (qh < qt) {
      const p = queue[qh++];
      const x = p % w;
      if (x > 0) seed(p - 1);
      if (x < w - 1) seed(p + 1);
      if (p >= w) seed(p - w);
      if (p < n - w) seed(p + w);
    }
  }

  let changed = 0;
  for (let p = 0; p < n; p++) {
    const amount = bg[p];
    if (amount <= 0 || (keep && !keep[p])) continue;
    const i = p * 4;
    const k = 1 - amount; // foreground share
    if (k < 0.004) {
      data[i + 3] = 0;
    } else {
      data[i + 3] = Math.round(data[i + 3] * k);
      for (let c = 0; c < 3; c++) {
        data[i + c] = Math.round(Math.min(255, Math.max(0, (data[i + c] - 255 * amount) / k)));
      }
    }
    changed++;
  }
  return changed;
}

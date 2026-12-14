import * as THREE from 'three';
import { computePaperSheetLift } from '../studio/magic';
import {
  PAPER_OUTLINE_H_MM,
  PAPER_OUTLINE_W_MM,
  PAPER_SHAPE_SEED,
  createPaperOutline,
  extractMaskContourSegments,
  fbm2,
  seededRandom,
  valueNoise2,
} from '../studio/paperShape';
import {
  applyWhiteBackgroundKey,
  computePaperImagePlacement,
} from '../studio/paperImage';
import type { MagicSettings, PaperEdgeStyle } from '../studio/types';
import { heightCanvasToNormalTexture } from './textures';

/**
 * Parchment sheet: procedural surface maps, the paper mask (irregular outline x custom image
 * alpha) and the sheet geometry (top / bottom surfaces + side walls traced from the mask).
 */

export const PAPER_TEX_W = 1120; // exact 14:9 (1120 / 720)
export const PAPER_TEX_H = 720;
const MM_PER_PX = PAPER_OUTLINE_W_MM / PAPER_TEX_W; // 0.4 mm
const LOW_RES_STEP = 4; // low-frequency fields are computed on a 4x coarser grid
const GRID_X = 140;
const GRID_Z = 90;
const OVERLAY_CLEARANCE = 0.00028;

// ---------------------------------------------------------------------------
// Noise fields (cached per edge style; independent of the user's colour settings)
// ---------------------------------------------------------------------------

interface PaperFields {
  dist: Float32Array; // signed distance to the outline (mm)
  low: Float32Array; // large, domain-warped mottling
  mid: Float32Array; // medium cloudiness
  stain: Float32Array; // irregular stain field
  edgeW: Float32Array; // varies the width of the darkened rim along the perimeter
  char: Float32Array; // where the rim is locally burnt / sooty
  fine: Float32Array; // fine grain
  fiber: Float32Array; // short fibrous streaks
  speck: Uint8Array; // sparse tiny dark specks
}

const fieldCache = new Map<string, PaperFields>();

function upsample(low: Float32Array, lw: number, lh: number, out: Float32Array): void {
  const w = PAPER_TEX_W;
  const h = PAPER_TEX_H;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(lh - 1.001, Math.max(0, (y + 0.5) / LOW_RES_STEP - 0.5));
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(lw - 1.001, Math.max(0, (x + 0.5) / LOW_RES_STEP - 0.5));
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const i0 = y0 * lw + x0;
      const a = low[i0];
      const b = low[i0 + 1];
      const c = low[i0 + lw];
      const d = low[i0 + lw + 1];
      out[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
}

function getPaperFields(style: PaperEdgeStyle): PaperFields {
  const cached = fieldCache.get(style);
  if (cached) return cached;

  const w = PAPER_TEX_W;
  const h = PAPER_TEX_H;
  const n = w * h;
  const s = PAPER_SHAPE_SEED;
  const outline = createPaperOutline(style, s);

  // 1. Outline distance (insets depend on one coordinate only, so precompute them)
  const insetBack = new Float32Array(w);
  const insetFront = new Float32Array(w);
  const insetLeft = new Float32Array(h);
  const insetRight = new Float32Array(h);
  for (let x = 0; x < w; x++) {
    const t = (x + 0.5) * MM_PER_PX;
    insetBack[x] = outline.insetMm(0, t);
    insetFront[x] = outline.insetMm(2, t);
  }
  for (let y = 0; y < h; y++) {
    const t = (y + 0.5) * MM_PER_PX;
    insetRight[y] = outline.insetMm(1, t);
    insetLeft[y] = outline.insetMm(3, t);
  }
  const dist = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const ym = (y + 0.5) * MM_PER_PX;
    for (let x = 0; x < w; x++) {
      dist[y * w + x] = outline.signedDistanceFromInsets(
        (x + 0.5) * MM_PER_PX,
        ym,
        insetBack[x],
        insetRight[y],
        insetFront[x],
        insetLeft[y],
      );
    }
  }

  // 2. Low-frequency fields on a coarse grid
  const lw = Math.ceil(w / LOW_RES_STEP) + 1;
  const lh = Math.ceil(h / LOW_RES_STEP) + 1;
  const lowL = new Float32Array(lw * lh);
  const midL = new Float32Array(lw * lh);
  const stainL = new Float32Array(lw * lh);
  const edgeWL = new Float32Array(lw * lh);
  const charL = new Float32Array(lw * lh);
  const angleL = new Float32Array(lw * lh);
  for (let j = 0; j < lh; j++) {
    for (let i = 0; i < lw; i++) {
      const xm = (i + 0.5) * LOW_RES_STEP * MM_PER_PX;
      const ym = (j + 0.5) * LOW_RES_STEP * MM_PER_PX;
      const k = j * lw + i;
      const wx = fbm2(xm / 150, ym / 150, s + 1, 2) - 0.5;
      const wy = fbm2(xm / 150, ym / 150, s + 2, 2) - 0.5;
      const qx = xm + 70 * wx;
      const qy = ym + 70 * wy;
      lowL[k] = fbm2(qx / 95, qy / 95, s + 3, 4);
      midL[k] = fbm2(qx / 26, qy / 26, s + 4, 3);
      stainL[k] = fbm2((xm + 45 * wy) / 58, (ym + 45 * wx) / 58, s + 5, 3);
      edgeWL[k] = fbm2(xm / 42, ym / 42, s + 6, 2);
      charL[k] = fbm2(xm / 30, ym / 30, s + 7, 3);
      angleL[k] = fbm2(xm / 60, ym / 60, s + 8, 2) * Math.PI * 4.0;
    }
  }
  const low = new Float32Array(n);
  const mid = new Float32Array(n);
  const stain = new Float32Array(n);
  const edgeW = new Float32Array(n);
  const char = new Float32Array(n);
  const angle = new Float32Array(n);
  upsample(lowL, lw, lh, low);
  upsample(midL, lw, lh, mid);
  upsample(stainL, lw, lh, stain);
  upsample(edgeWL, lw, lh, edgeW);
  upsample(charL, lw, lh, char);
  upsample(angleL, lw, lh, angle);

  // 3. Full-resolution grain, fibres and specks
  const fine = new Float32Array(n);
  const fiber = new Float32Array(n);
  const speck = new Uint8Array(n);
  const rand = seededRandom(s + 9);
  for (let y = 0; y < h; y++) {
    const ym = (y + 0.5) * MM_PER_PX;
    for (let x = 0; x < w; x++) {
      const xm = (x + 0.5) * MM_PER_PX;
      const k = y * w + x;
      fine[k] =
        valueNoise2(xm / 0.85, ym / 0.85, s + 10) * 0.6 + valueNoise2(xm / 0.33, ym / 0.33, s + 11) * 0.4;
      const a = angle[k];
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rx = xm * ca + ym * sa;
      const ry = -xm * sa + ym * ca;
      fiber[k] =
        valueNoise2(rx / 3.2, ry / 0.5, s + 12) * 0.55 + valueNoise2(rx / 1.4, ry / 0.45, s + 13) * 0.45;
    }
  }
  const speckCount = Math.round(n * 0.00022);
  for (let i = 0; i < speckCount; i++) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * h);
    speck[y * w + x] = 1 + Math.floor(rand() * 3);
  }

  const fields: PaperFields = { dist, low, mid, stain, edgeW, char, fine, fiber, speck };
  fieldCache.clear(); // keep only the current style (~30 MB of fields)
  fieldCache.set(style, fields);
  return fields;
}

// ---------------------------------------------------------------------------
// Custom image -> placed, keyed RGBA at texture resolution
// ---------------------------------------------------------------------------

export type PaperImageSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

/** Draws the custom image onto the sheet (placement + optional white key). */
export function rasterizeCustomPaperImage(
  source: PaperImageSource,
  settings: MagicSettings,
  w = PAPER_TEX_W,
  h = PAPER_TEX_H,
): ImageData {
  const srcW =
    (source as HTMLImageElement).naturalWidth || (source as { width: number }).width || w;
  const srcH =
    (source as HTMLImageElement).naturalHeight || (source as { height: number }).height || h;
  const rect = computePaperImagePlacement(srcW, srcH, w, h, {
    fit: settings.paperImageFit,
    scaleX: settings.paperImageScaleX,
    scaleY: settings.paperImageScaleY,
    offsetX: settings.paperImageOffsetX,
    offsetY: settings.paperImageOffsetY,
  });
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Always drawn from the original image, so resizing never compounds resampling loss.
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height);
  const img = ctx.getImageData(0, 0, w, h);
  if (settings.paperWhiteKeyEnabled) {
    applyWhiteBackgroundKey(img.data, w, h, {
      threshold: settings.paperWhiteKeyThreshold,
      softness: settings.paperWhiteKeySoftness,
      edgeOnly: settings.paperWhiteKeyEdgeOnly,
    });
  }
  return img;
}

// ---------------------------------------------------------------------------
// Surface maps + mask
// ---------------------------------------------------------------------------

export interface PaperSurfaceMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
  /** Paper presence 0..1 per texel (row 0 = back edge). */
  mask: Float32Array;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function hexToUnitRgb(hex: string): [number, number, number] {
  // The canvas works in sRGB bytes (like the previous fillStyle = paperTint).
  const out = { r: 0, g: 0, b: 0 };
  new THREE.Color(hex).getRGB(out, THREE.SRGBColorSpace);
  return [out.r, out.g, out.b];
}

function makeTexture(canvas: HTMLCanvasElement, maxAnisotropy: number, srgb = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the parchment's colour / height / roughness / AO maps and the paper mask.
 *
 * Colour is layered, not painted in one tone: a light cream centre, warm beige mottling and
 * faint irregular stains in between, and a rim that browns toward the outline with a width
 * and darkness that change along the perimeter, plus a few locally scorched / sooty places.
 * Everything comes from rotated, domain-warped noise (no repeated dots or rings).
 */
export function generateParchmentMaps(
  settings: MagicSettings,
  customImage: ImageData | null,
  maxAnisotropy: number,
): PaperSurfaceMaps {
  const w = PAPER_TEX_W;
  const h = PAPER_TEX_H;
  const n = w * h;
  const style = settings.paperEdgeStyle;
  const f = getPaperFields(style);
  const A = Math.max(0, Math.min(1, settings.paperAging));
  const R = Math.max(0.15, Math.min(1, settings.paperRoughness));
  const [tr, tg, tb] = hexToUnitRgb(settings.paperTint);
  const charred = style === 'charred';
  const img = customImage?.data ?? null;
  const overlay = img ? 0.55 : 1; // aging overlay strength on a custom image

  const mask = new Float32Array(n);
  const colorData = new Uint8ClampedArray(n * 4);
  const heightData = new Uint8ClampedArray(n * 4);
  const roughData = new Uint8ClampedArray(n * 4);
  const aoData = new Uint8ClampedArray(n * 4);
  const maskData = new Uint8ClampedArray(n * 4);

  const baseRough = Math.min(250, Math.max(40, R * 238));
  const rimBase = 6 + 30 * A + (charred ? 10 : 0);
  const pxPerMm = 1 / MM_PER_PX;

  for (let k = 0; k < n; k++) {
    const d = f.dist[k];
    const low = f.low[k];
    const mid = f.mid[k];
    const stain = f.stain[k];
    const ew = f.edgeW[k];
    const ch = f.char[k];
    const fine = f.fine[k];
    const fiber = f.fiber[k];

    // paper presence: anti-aliased outline x custom image alpha
    const outlineA = Math.min(1, Math.max(0, d * pxPerMm + 0.5));
    const imgA = img ? img[k * 4 + 3] / 255 : 1;
    const m = outlineA * imgA;
    mask[k] = m;

    // --- colour ---
    let r: number;
    let g: number;
    let b: number;
    if (img) {
      // keep the image's own colours, harmonised with the tint as before
      r = (img[k * 4] / 255) * (0.45 + 0.55 * tr);
      g = (img[k * 4 + 1] / 255) * (0.45 + 0.55 * tg);
      b = (img[k * 4 + 2] / 255) * (0.45 + 0.55 * tb);
    } else {
      r = tr;
      g = tg;
      b = tb;
    }

    const mott = (low - 0.5) * 1.1 + (mid - 0.5) * 0.6;
    const shade = 1 + mott * (0.12 + 0.16 * A) * overlay;
    // darker mottles drift toward ochre / tea brown with age
    const ochre = Math.min(0.85, (0.28 * A + Math.max(0, -mott) * 0.75 * A) * overlay);
    r *= shade * (1 - ochre * 0.06);
    g *= shade * (1 - ochre * 0.2);
    b *= shade * (1 - ochre * 0.42);

    // brighter, cleaner centre
    const centre = smooth(30, 120, d) * (0.035 + 0.03 * A) * overlay;
    r *= 1 + centre;
    g *= 1 + centre;
    b *= 1 + centre * 0.8;

    // irregular faint stains with a slightly darker tide line
    const st = smooth(0.6, 0.78, stain) * A * 0.5 * overlay;
    const tide = smooth(0.55, 0.6, stain) * (1 - smooth(0.6, 0.68, stain)) * A * 0.025 * overlay;
    r *= 1 - st * 0.1 - tide;
    g *= 1 - st * 0.2 - tide * 1.3;
    b *= 1 - st * 0.36 - tide * 1.8;

    // browning toward the outline, uneven in width and depth along the perimeter
    const rimW = rimBase * (0.35 + 1.35 * ew * ew) * (0.8 + 0.4 * mid);
    let e = 1 - smooth(0, rimW, d);
    e = e * e * (0.7 + 0.6 * low) * (0.5 + 0.55 * A) * overlay;
    e = Math.min(1, e);
    // plus a wide, faint age vignette so the darkening grows gradually toward the rim
    const vig = (1 - smooth(0, 70 + 40 * ew, d)) * 0.16 * A * overlay;
    r *= (1 - e * 0.5) * (1 - vig * 0.5);
    g *= (1 - e * 0.68) * (1 - vig * 0.75);
    b *= (1 - e * 0.86) * (1 - vig);

    // locally scorched / sooty spots right at the rim
    const spot = smooth(0.52, 0.78, ch);
    const charW = (0.5 + 3.2 * spot) * (0.4 + A) + (charred ? 2.2 + 5 * spot : 0);
    const c = (1 - smooth(-0.6, charW, d)) * (charred ? 0.95 : 0.45 + 0.4 * A) * (img ? 0.6 : 1);
    r += (0.16 - r) * c;
    g += (0.09 - g) * c;
    b += (0.05 - b) * c;

    // grain, fibres and rare specks
    const grain = 1 + (fine - 0.5) * 0.075 + (fiber - 0.5) * 0.065;
    r *= grain;
    g *= grain;
    b *= grain;
    const sp = f.speck[k];
    if (sp && !img && A > 0.05) {
      const dark = (0.18 + 0.12 * sp) * A * (0.6 + e);
      r *= 1 - dark;
      g *= 1 - dark * 1.15;
      b *= 1 - dark * 1.3;
    }

    const o = k * 4;
    colorData[o] = r * 255;
    colorData[o + 1] = g * 255;
    colorData[o + 2] = b * 255;
    colorData[o + 3] = 255;

    // --- height (normal / bump) ---
    const rough = 0.4 + 0.8 * R;
    let hv =
      0.5 +
      (fine - 0.5) * 0.1 * rough +
      (fiber - 0.5) * 0.07 * rough +
      (mid - 0.5) * 0.12 +
      (low - 0.5) * 0.08 -
      c * 0.05;
    hv += (fine - 0.5) * 0.1 * e;
    if (img) {
      const lum = (0.299 * img[o] + 0.587 * img[o + 1] + 0.114 * img[o + 2]) / 255;
      hv = hv * 0.7 + (0.5 + (lum - 0.5) * 0.35) * 0.3;
    }
    const hb = Math.min(255, Math.max(0, hv * 255));
    heightData[o] = hb;
    heightData[o + 1] = hb;
    heightData[o + 2] = hb;
    heightData[o + 3] = 255;

    // --- roughness: worn / scorched rim is more matte ---
    const rb = Math.min(255, Math.max(40, baseRough + (fine - 0.5) * 34 + e * 26 + c * 40));
    roughData[o] = rb;
    roughData[o + 1] = rb;
    roughData[o + 2] = rb;
    roughData[o + 3] = 255;

    // --- AO: a little darker in the worn rim ---
    const ao = Math.max(0, 1 - e * 0.16 - c * 0.18) * 255;
    aoData[o] = ao;
    aoData[o + 1] = ao;
    aoData[o + 2] = ao;
    aoData[o + 3] = 255;

    const mb = m * 255;
    maskData[o] = mb;
    maskData[o + 1] = mb;
    maskData[o + 2] = mb;
    maskData[o + 3] = 255;
  }

  if (img) dilateColorIntoVoid(colorData, mask, w, h);

  const toCanvas = (data: Uint8ClampedArray<ArrayBuffer>) => {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    cv.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0);
    return cv;
  };
  const heightCanvas = toCanvas(heightData);
  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.1 + R * 1.35, maxAnisotropy, 1, 1);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  const aoMap = makeTexture(toCanvas(aoData), maxAnisotropy);
  aoMap.channel = 1;

  return {
    map: makeTexture(toCanvas(colorData), maxAnisotropy, true),
    normalMap,
    bumpMap: makeTexture(heightCanvas, maxAnisotropy),
    roughnessMap: makeTexture(toCanvas(roughData), maxAnisotropy),
    aoMap,
    alphaMap: makeTexture(toCanvas(maskData), maxAnisotropy),
    mask,
  };
}

/** Pulls edge colours outward into masked-out texels so filtering leaves no dark fringe. */
function dilateColorIntoVoid(data: Uint8ClampedArray, mask: Float32Array, w: number, h: number): void {
  const filled = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) filled[k] = mask[k] >= 0.5 ? 1 : 0;
  for (let pass = 0; pass < 4; pass++) {
    const next = filled.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = y * w + x;
        if (filled[k]) continue;
        const nb =
          x > 0 && filled[k - 1] ? k - 1 :
          x < w - 1 && filled[k + 1] ? k + 1 :
          y > 0 && filled[k - w] ? k - w :
          y < h - 1 && filled[k + w] ? k + w : -1;
        if (nb < 0) continue;
        data[k * 4] = data[nb * 4];
        data[k * 4 + 1] = data[nb * 4 + 1];
        data[k * 4 + 2] = data[nb * 4 + 2];
        next[k] = 1;
      }
    }
    filled.set(next);
  }
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

export interface PaperSheetShape {
  width: number;
  depth: number;
  thickness: number;
  curl: number;
  edgeStyle: PaperEdgeStyle;
}

function liftAt(shape: PaperSheetShape, x: number, z: number): number {
  return computePaperSheetLift(
    x / (shape.width / 2),
    z / (shape.depth / 2),
    shape.curl,
    shape.edgeStyle,
  );
}

function sampleMask(mask: Float32Array, px: number, py: number): number {
  const w = PAPER_TEX_W;
  const h = PAPER_TEX_H;
  const x = Math.min(w - 1.001, Math.max(0, px));
  const y = Math.min(h - 1.001, Math.max(0, py));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const i = y0 * w + x0;
  const a = mask[i];
  const b = mask[i + 1];
  const c = mask[i + w];
  const d = mask[i + w + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/** Whether there is paper at normalized sheet coordinates (nx, nz in -1..1). */
export function paperMaskHasPaper(mask: Float32Array, nx: number, nz: number): boolean {
  const px = ((nx + 1) / 2) * PAPER_TEX_W - 0.5;
  const py = ((nz + 1) / 2) * PAPER_TEX_H - 0.5;
  return sampleMask(mask, px, py) >= 0.5;
}

/**
 * Sheet geometry: a finely subdivided top and bottom surface (cut by the alpha map) and
 * side walls built from the mask's 0.5 iso-line, so the cut edge has a real thickness that
 * follows torn edges, chips and image transparency. Grid cells with no paper are skipped.
 */
export function buildPaperSheetGeometry(shape: PaperSheetShape, mask: Float32Array): THREE.BufferGeometry {
  const { width, depth, thickness } = shape;
  const W = PAPER_TEX_W;
  const H = PAPER_TEX_H;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // --- cells that contain paper ---
  const cellHasPaper = new Uint8Array(GRID_X * GRID_Z);
  for (let cz = 0; cz < GRID_Z; cz++) {
    const py0 = Math.max(0, Math.floor((cz / GRID_Z) * H) - 2);
    const py1 = Math.min(H - 1, Math.ceil(((cz + 1) / GRID_Z) * H) + 2);
    for (let cx = 0; cx < GRID_X; cx++) {
      const px0 = Math.max(0, Math.floor((cx / GRID_X) * W) - 2);
      const px1 = Math.min(W - 1, Math.ceil(((cx + 1) / GRID_X) * W) + 2);
      let any = 0;
      for (let y = py0; y <= py1 && !any; y++) {
        for (let x = px0; x <= px1; x++) {
          if (mask[y * W + x] >= 0.35) {
            any = 1;
            break;
          }
        }
      }
      cellHasPaper[cz * GRID_X + cx] = any;
    }
  }

  // --- top & bottom grids ---
  const vx = GRID_X + 1;
  const vz = GRID_Z + 1;
  const eps = 0.0015;
  const addGrid = (top: boolean) => {
    const base = positions.length / 3;
    for (let k = 0; k < vz; k++) {
      const z = (k / GRID_Z - 0.5) * depth;
      for (let i = 0; i < vx; i++) {
        const x = (i / GRID_X - 0.5) * width;
        const lift = liftAt(shape, x, z);
        positions.push(x, lift + (top ? thickness : 0), z);
        const dx = (liftAt(shape, x + eps, z) - liftAt(shape, x - eps, z)) / (2 * eps);
        const dz = (liftAt(shape, x, z + eps) - liftAt(shape, x, z - eps)) / (2 * eps);
        const len = Math.hypot(dx, 1, dz);
        const sgn = top ? 1 : -1;
        normals.push((-dx / len) * sgn, (1 / len) * sgn, (-dz / len) * sgn);
        uvs.push(i / GRID_X, 1 - k / GRID_Z);
      }
    }
    for (let cz = 0; cz < GRID_Z; cz++) {
      for (let cx = 0; cx < GRID_X; cx++) {
        if (!cellHasPaper[cz * GRID_X + cx]) continue;
        const a = base + cz * vx + cx;
        const b = a + 1;
        const d = a + vx;
        const c = d + 1;
        if (top) indices.push(a, d, b, b, d, c);
        else indices.push(a, b, d, b, c, d);
      }
    }
  };
  addGrid(true);
  addGrid(false);

  // --- side walls along the mask outline ---
  const segs = extractMaskContourSegments(mask, W, H, 0.5);
  const maxSegs = 160000;
  const segCount = Math.min(segs.length / 4, maxSegs);
  const toLocal = (px: number, py: number): [number, number] => [
    ((px + 0.5) / W - 0.5) * width,
    ((py + 0.5) / H - 0.5) * depth,
  ];
  const inward = 2.5; // texels: wall UVs sample just inside the cut so the alpha test keeps them
  for (let s = 0; s < segCount; s++) {
    const x0 = segs[s * 4];
    const y0 = segs[s * 4 + 1];
    const x1 = segs[s * 4 + 2];
    const y1 = segs[s * 4 + 3];
    const dxp = x1 - x0;
    const dyp = y1 - y0;
    const lenp = Math.hypot(dxp, dyp);
    if (lenp < 1e-4) continue;
    // outward (toward less paper) in pixel space
    let nxp = -dyp / lenp;
    let nyp = dxp / lenp;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    if (sampleMask(mask, mx + nxp, my + nyp) > sampleMask(mask, mx - nxp, my - nyp)) {
      nxp = -nxp;
      nyp = -nyp;
    }
    const [ax, az] = toLocal(x0, y0);
    const [bx, bz] = toLocal(x1, y1);
    // world-space outward normal (pixel x -> +x, pixel y -> +z; aspect is uniform)
    const nlen = Math.hypot(nxp, nyp);
    const wnx = nxp / nlen;
    const wnz = nyp / nlen;
    const la = liftAt(shape, ax, az);
    const lb = liftAt(shape, bx, bz);
    const ua = (x0 - nxp * inward + 0.5) / W;
    const va = 1 - (y0 - nyp * inward + 0.5) / H;
    const ub = (x1 - nxp * inward + 0.5) / W;
    const vb = 1 - (y1 - nyp * inward + 0.5) / H;
    const base = positions.length / 3;
    positions.push(ax, la, az, bx, lb, bz, bx, lb + thickness, bz, ax, la + thickness, az);
    for (let q = 0; q < 4; q++) normals.push(wnx, 0, wnz);
    uvs.push(ua, va, ub, vb, ub, vb, ua, va);
    // front face must point outward: (b - a) x up = (-dz, 0, dx)
    const fx = -(bz - az);
    const fz = bx - ax;
    if (fx * wnx + fz * wnz >= 0) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else indices.push(base + 1, base, base + 3, base + 1, base + 3, base + 2);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Magic circle overlay: full-sheet grid riding just above the paper's top surface (same lift
 * function and resolution as the sheet), unmasked so the circle and the burn effect never
 * disappear with the paper mask.
 */
export function buildPaperOverlayGeometry(shape: PaperSheetShape): THREE.BufferGeometry {
  const { width, depth, thickness } = shape;
  const vx = GRID_X + 1;
  const vz = GRID_Z + 1;
  const positions = new Float32Array(vx * vz * 3);
  const uvs = new Float32Array(vx * vz * 2);
  for (let k = 0; k < vz; k++) {
    const z = (k / GRID_Z - 0.5) * depth;
    for (let i = 0; i < vx; i++) {
      const x = (i / GRID_X - 0.5) * width;
      const p = k * vx + i;
      positions[p * 3] = x;
      positions[p * 3 + 1] = liftAt(shape, x, z) + thickness + OVERLAY_CLEARANCE;
      positions[p * 3 + 2] = z;
      uvs[p * 2] = i / GRID_X;
      uvs[p * 2 + 1] = 1 - k / GRID_Z;
    }
  }
  const indices: number[] = [];
  for (let cz = 0; cz < GRID_Z; cz++) {
    for (let cx = 0; cx < GRID_X; cx++) {
      const a = cz * vx + cx;
      const b = a + 1;
      const d = a + vx;
      const c = d + 1;
      indices.push(a, d, b, b, d, c);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Soft contact shadow following the paper mask (no shadow where there is no paper).
 * Covers the sheet plus `marginM` on each side (the shadow plane is scaled to match).
 */
export function buildPaperContactShadowTexture(
  mask: Float32Array,
  width: number,
  depth: number,
  marginM: number,
): THREE.CanvasTexture {
  const sw = 300;
  const sh = Math.max(8, Math.round((sw * (depth + marginM * 2)) / (width + marginM * 2)));
  const alpha = new Float32Array(sw * sh);
  const sheetX0 = (marginM / (width + marginM * 2)) * sw;
  const sheetY0 = (marginM / (depth + marginM * 2)) * sh;
  const sheetW = (width / (width + marginM * 2)) * sw;
  const sheetH = (depth / (depth + marginM * 2)) * sh;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const u = (x + 0.5 - sheetX0) / sheetW;
      const v = (y + 0.5 - sheetY0) / sheetH;
      if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      alpha[y * sw + x] = sampleMask(mask, u * PAPER_TEX_W - 0.5, v * PAPER_TEX_H - 0.5);
    }
  }
  // two separable box-blur passes ~ soft penumbra (a few mm)
  const radius = 3;
  const tmp = new Float32Array(sw * sh);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let sum = 0;
        let cnt = 0;
        for (let k = -radius; k <= radius; k++) {
          const xx = x + k;
          if (xx < 0 || xx >= sw) continue;
          sum += alpha[y * sw + xx];
          cnt++;
        }
        tmp[y * sw + x] = sum / cnt;
      }
    }
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let sum = 0;
        let cnt = 0;
        for (let k = -radius; k <= radius; k++) {
          const yy = y + k;
          if (yy < 0 || yy >= sh) continue;
          sum += tmp[yy * sw + x];
          cnt++;
        }
        alpha[y * sw + x] = sum / cnt;
      }
    }
  }
  const data = new Uint8ClampedArray(sw * sh * 4);
  for (let i = 0; i < sw * sh; i++) {
    data[i * 4] = 18;
    data[i * 4 + 1] = 10;
    data[i * 4 + 2] = 4;
    data[i * 4 + 3] = Math.round(Math.min(1, alpha[i]) * 0.37 * 255);
  }
  const cv = document.createElement('canvas');
  cv.width = sw;
  cv.height = sh;
  cv.getContext('2d')!.putImageData(new ImageData(data, sw, sh), 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  return tex;
}

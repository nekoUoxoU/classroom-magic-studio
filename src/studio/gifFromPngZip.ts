import JSZip from 'jszip';
import {
  buildGifPalette,
  clampMagicGifOptions,
  computeGifFrameDelaysCs,
  computeGifScaledSize,
  createGifFrameWriter,
  findOpaqueBounds,
  indexGifFrame,
  parseHexColor,
  processGifFrame,
  resolveGifCrop,
  selectGifFrames,
  unionRects,
  type MagicGifOptions,
  type PixelRect,
} from './gifExport';

/**
 * Browser side of the GIF export: reads the PNG frames from the ZIP produced by the
 * existing PNG-ZIP export and encodes them into one looping transparent GIF.
 * Pass 1 finds the content box and samples colours for one global palette;
 * pass 2 crops, indexes and writes the frames.
 */

export interface GifConversionProgress {
  /** Frames handled so far across both passes. */
  done: number;
  total: number;
}

export interface GifConversionResult {
  blob: Blob;
  width: number;
  height: number;
  frameCount: number;
  fps: number;
  durationSec: number;
}

/** Thrown when isCancelled() turns true mid-conversion. */
export class GifConversionCancelled extends Error {
  constructor() {
    super('GIF conversion cancelled');
    this.name = 'GifConversionCancelled';
  }
}

const MAX_PALETTE_SAMPLES = 400_000;

// MessageChannel yields keep the UI responsive without setTimeout's background-tab throttling.
function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(null);
  });
}

export async function convertPngZipToGif(
  zipBlob: Blob,
  params: {
    fps: number;
    options: MagicGifOptions;
    onProgress: (p: GifConversionProgress) => void;
    isCancelled: () => boolean;
  },
): Promise<GifConversionResult> {
  const options = clampMagicGifOptions(params.options);
  // No matte by default: kept pixels keep their own colour, nothing is baked in.
  const matte = options.matteEnabled ? parseHexColor(options.matteColor) : null;

  const zip = await JSZip.loadAsync(zipBlob);
  const frameNames = Object.keys(zip.files)
    .filter((n) => /^frame_\d+\.png$/.test(n))
    .sort();
  if (frameNames.length === 0) {
    throw new Error('PNG連番にフレームが含まれていません。');
  }

  const { indices, fps } = selectGifFrames(frameNames.length, params.fps);
  const names = indices.map((i) => frameNames[i]);
  const total = names.length * 2;
  let done = 0;

  const checkCancel = () => {
    if (params.isCancelled()) throw new GifConversionCancelled();
  };

  let canvas: OffscreenCanvas | null = null;
  let ctx: OffscreenCanvasRenderingContext2D | null = null;
  let size = { width: 0, height: 0 };

  const decodeScaled = async (name: string): Promise<ImageData> => {
    const file = zip.file(name);
    if (!file) throw new Error(`フレーム ${name} を読み込めませんでした。`);
    const bitmap = await createImageBitmap(await file.async('blob'));
    try {
      if (!canvas || !ctx) {
        size = computeGifScaledSize(bitmap.width, bitmap.height, options.scalePercent);
        canvas = new OffscreenCanvas(size.width, size.height);
        ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('GIF変換用のCanvasを作成できませんでした。');
        ctx.imageSmoothingQuality = 'high';
      }
      ctx.clearRect(0, 0, size.width, size.height);
      ctx.drawImage(bitmap, 0, 0, size.width, size.height);
      return ctx.getImageData(0, 0, size.width, size.height);
    } finally {
      bitmap.close();
    }
  };

  // Pass 1: content bounds + palette samples.
  let bounds: PixelRect | null = null;
  const samples: number[] = [];
  let sampleStride = 0;
  for (const name of names) {
    checkCancel();
    const img = await decodeScaled(name);
    const { rgba, opaqueCount } = processGifFrame(
      img.data,
      img.width,
      img.height,
      options,
      matte,
    );
    bounds = unionRects(bounds, findOpaqueBounds(rgba, img.width, img.height));
    if (sampleStride === 0) {
      sampleStride = Math.max(
        1,
        Math.ceil((img.width * img.height * names.length) / MAX_PALETTE_SAMPLES),
      );
    }
    if (opaqueCount > 0) {
      for (let p = 0; p < rgba.length; p += 4 * sampleStride) {
        if (rgba[p + 3] !== 0) samples.push(rgba[p], rgba[p + 1], rgba[p + 2], 255);
      }
    }
    params.onProgress({ done: ++done, total });
    await yieldToBrowser();
  }

  const crop = resolveGifCrop(bounds, size.width, size.height, options.cropToContent);
  const palette = buildGifPalette(Uint8Array.from(samples), options.maxColors);
  const delays = computeGifFrameDelaysCs(names.length, fps);
  const writer = createGifFrameWriter(crop.width, crop.height, palette);

  // Pass 2: crop, index and write.
  for (let f = 0; f < names.length; f++) {
    checkCancel();
    const img = await decodeScaled(names[f]);
    const { rgba } = processGifFrame(img.data, img.width, img.height, options, matte);
    const cropped =
      crop.x === 0 && crop.y === 0 && crop.width === img.width && crop.height === img.height
        ? rgba
        : cropRgba(rgba, img.width, crop);
    writer.write(indexGifFrame(cropped, palette), delays[f]);
    params.onProgress({ done: ++done, total });
    await yieldToBrowser();
  }
  checkCancel();

  const bytes = writer.finish();
  const durationCs = delays.reduce((s, d) => s + d, 0);
  return {
    blob: new Blob([bytes], { type: 'image/gif' }),
    width: crop.width,
    height: crop.height,
    frameCount: names.length,
    fps,
    durationSec: durationCs / 100,
  };
}

function cropRgba(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  crop: PixelRect,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(crop.width * crop.height * 4);
  for (let y = 0; y < crop.height; y++) {
    const from = ((crop.y + y) * srcWidth + crop.x) * 4;
    out.set(rgba.subarray(from, from + crop.width * 4), y * crop.width * 4);
  }
  return out;
}

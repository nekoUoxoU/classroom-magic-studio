import JSZip from 'jszip';
import { videoEncoder } from '../studio/lazyParts';

/**
 * Turns rendered frames into a file: MP4 (WebCodecs + mediabunny) or numbered PNG images.
 * Frames are rendered larger than the output and scaled down, which smooths all edges.
 */

export type RecordFormat = 'mp4' | 'png';

export interface RecordOptions {
  format: RecordFormat;
  width: number;
  height: number;
  fps: number;
  /** Render size relative to the output size (1 = same, 2 = twice as large each way). */
  supersample: number;
  /** MP4 only: average bits per second. */
  bitrate: number;
  /** File name without extension. */
  name: string;
}

export interface RecordProgress {
  frame: number;
  totalFrames: number;
  elapsedSec: number;
  /** Null until it can be estimated. */
  remainingSec: number | null;
}

export interface RecordResult {
  cancelled: boolean;
  /** The finished file to save, unless it was already written to disk. */
  file: { blob: Blob; name: string } | null;
  /** For the user: what was made. */
  summary: string;
}

const CANCELLED: RecordResult = { cancelled: true, file: null, summary: '録画を中止しました' };

/** Largest number of pixels rendered per frame (3840 x 2160, twice). */
const MAX_RENDER_PIXELS = 3840 * 2160 * 2;
/** PNG images are zipped in parts of about this size, so memory use stays bounded. */
const ZIP_PART_BYTES = 400 * 1024 * 1024;

export function renderSizeFor(
  options: Pick<RecordOptions, 'width' | 'height' | 'supersample'>,
  maxSide: number,
): { width: number; height: number } {
  const { width, height } = options;
  const scale = Math.min(
    Math.max(1, options.supersample),
    Math.max(1, Math.sqrt(MAX_RENDER_PIXELS / (width * height))),
    maxSide / Math.max(width, height),
  );
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** H.264 needs far fewer bits per pixel at larger sizes and frame rates. */
export function bitrateFor(width: number, height: number, fps: number, best: boolean): number {
  const megapixels = (width * height) / 1e6;
  const base = 11e6 * Math.pow(megapixels, 0.85) * Math.pow(fps / 30, 0.6);
  return Math.round(base * (best ? 2.2 : 1));
}

export function frameCount(durationSec: number, fps: number): number {
  return Math.max(1, Math.round(durationSec * fps));
}

export function frameFileName(index: number): string {
  return `frame_${String(index + 1).padStart(5, '0')}.png`;
}

interface FrameSink {
  add(canvas: HTMLCanvasElement, index: number): Promise<void>;
  finish(): Promise<RecordResult>;
  cancel(): Promise<void>;
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function createMp4Sink(canvas: HTMLCanvasElement, options: RecordOptions): Promise<FrameSink> {
  const mb = await videoEncoder();
  const { width, height, bitrate, fps } = options;
  // H.264 plays everywhere; the others are for browsers that cannot encode it (at this size).
  const codec = await mb.getFirstEncodableVideoCodec(['avc', 'hevc', 'av1', 'vp9'], {
    width,
    height,
    bitrate,
  });
  if (!codec) {
    throw new Error(
      'このブラウザではこの大きさのMP4を作れません。解像度を下げるか、PNG連番を選ぶか、ChromeやEdgeの最新版でお試しください。',
    );
  }
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new mb.CanvasSource(canvas, {
    codec,
    bitrate,
    keyFrameInterval: 1,
    latencyMode: 'quality',
  });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  const label = { avc: 'H.264', hevc: 'H.265', av1: 'AV1', vp9: 'VP9', vp8: 'VP8' }[codec as string] ?? codec;
  return {
    add: (_canvas, index) => source.add(index / fps, 1 / fps),
    finish: async () => {
      await output.finalize();
      if (!target.buffer) throw new Error('MP4を書き出せませんでした。');
      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      return {
        cancelled: false,
        file: { blob, name: `${options.name}.mp4` },
        summary: `MP4（${label}）${width}×${height} · ${fps}fps · ${(blob.size / 1e6).toFixed(1)}MB`,
      };
    },
    cancel: () => output.cancel(),
  };
}

const toPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('画像を書き出せませんでした。'))),
      'image/png',
    ),
  );

type DirectoryPicker = (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;

/** Asks for a folder (Chrome / Edge). Null when the browser has no folder access. */
async function pickFolder(): Promise<FileSystemDirectoryHandle | null> {
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  return picker ? picker.call(window, { mode: 'readwrite' }) : null;
}

async function createPngSink(options: RecordOptions): Promise<FrameSink> {
  const size = `${options.width}×${options.height} · ${options.fps}fps`;
  const parent = await pickFolder();
  let count = 0;
  if (parent) {
    const folder = await parent.getDirectoryHandle(options.name, { create: true });
    return {
      add: async (canvas, index) => {
        const file = await folder.getFileHandle(frameFileName(index), { create: true });
        const stream = await file.createWritable();
        await stream.write(await toPng(canvas));
        await stream.close();
        count++;
      },
      finish: async () => ({
        cancelled: false,
        file: null,
        summary: `PNG連番 ${count}枚（${size}）を「${parent.name}/${options.name}」に保存しました`,
      }),
      cancel: async () => {},
    };
  }

  let zip = new JSZip();
  let bytes = 0;
  let part = 1;
  const pack = () => zip.generateAsync({ type: 'blob', compression: 'STORE' });
  return {
    add: async (canvas, index) => {
      const png = await toPng(canvas);
      zip.file(frameFileName(index), png);
      bytes += png.size;
      count++;
      if (bytes > ZIP_PART_BYTES) {
        saveBlob(await pack(), `${options.name}_${part}.zip`);
        zip = new JSZip();
        bytes = 0;
        part++;
      }
    },
    finish: async () => ({
      cancelled: false,
      file:
        bytes > 0
          ? { blob: await pack(), name: part > 1 ? `${options.name}_${part}.zip` : `${options.name}.zip` }
          : null,
      summary: `PNG連番 ${count}枚（${size}）${part > 1 ? ` · ZIP ${bytes > 0 ? part : part - 1}個` : ''}`,
    }),
    cancel: async () => {},
  };
}

/** Lets the page breathe between frames; unlike a timer it is not slowed down in the background. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

export async function recordFrames(
  source: HTMLCanvasElement,
  options: RecordOptions,
  durationSec: number,
  host: {
    renderAt(time: number): void;
    isCancelled(): boolean;
    onProgress(p: RecordProgress): void;
  },
): Promise<RecordResult> {
  const canvas = document.createElement('canvas');
  canvas.width = options.width;
  canvas.height = options.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('録画用の画面を用意できませんでした。');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const totalFrames = frameCount(durationSec, options.fps);
  let sink: FrameSink;
  try {
    sink = options.format === 'mp4' ? await createMp4Sink(canvas, options) : await createPngSink(options);
  } catch (err) {
    // The folder dialog was closed without choosing.
    if (err instanceof DOMException && err.name === 'AbortError') return CANCELLED;
    throw err;
  }
  const startedAt = performance.now();
  try {
    for (let i = 0; i < totalFrames; i++) {
      if (host.isCancelled()) {
        await sink.cancel();
        return CANCELLED;
      }
      host.renderAt(i / options.fps);
      ctx.drawImage(source, 0, 0, options.width, options.height);
      await sink.add(canvas, i);
      const elapsedSec = (performance.now() - startedAt) / 1000;
      const done = i + 1;
      host.onProgress({
        frame: done,
        totalFrames,
        elapsedSec,
        remainingSec: done >= 5 ? (elapsedSec / done) * (totalFrames - done) : null,
      });
      await nextTask();
    }
    return await sink.finish();
  } catch (err) {
    await sink.cancel().catch(() => {});
    throw err;
  }
}

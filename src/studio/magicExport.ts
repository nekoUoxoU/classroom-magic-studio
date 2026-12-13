import { clamp } from './presets';
import {
  DEFAULT_MAGIC_EXPORT_CONFIG,
  MAGIC_EXPORT_PRESETS,
  type MagicExportConfig,
  type MagicExportFps,
  type MagicExportResolutionPreset,
} from './magicExportTypes';

export function computeExportDimensions(config: MagicExportConfig): {
  width: number;
  height: number;
} {
  if (config.resolutionPreset === 'custom') {
    const w = Math.round(clamp(config.customWidth, 256, 3840));
    const h = Math.round(clamp(config.customHeight, 256, 2160));
    return {
      width: w % 2 === 0 ? w : w + 1,
      height: h % 2 === 0 ? h : h + 1,
    };
  }
  const preset = MAGIC_EXPORT_PRESETS.find((p) => p.id === config.resolutionPreset);
  if (!preset) {
    return { width: 1920, height: 1080 };
  }
  return { width: preset.width, height: preset.height };
}

export function computeExportTotalFrames(
  durationSec: number,
  fps: MagicExportFps,
): number {
  const safeDuration = clamp(durationSec, 0.5, 10.0);
  const safeFps = fps === 60 ? 60 : fps === 24 ? 24 : 30;
  return Math.max(2, Math.round(safeDuration * safeFps));
}

export function computeFrameProgress(
  frameIndex: number,
  totalFrames: number,
  startProgress: number,
  endProgress: number,
): number {
  if (totalFrames <= 1) return clamp(startProgress, 0, 1);
  const t = clamp(frameIndex / (totalFrames - 1), 0, 1);
  const safeStart = clamp(startProgress, 0, 1);
  const safeEnd = clamp(endProgress, 0, 1);
  return safeStart + (safeEnd - safeStart) * t;
}

export function computeCameraFrustum(
  width: number,
  height: number,
  marginPercent: number,
): { camWidth: number; camHeight: number } {
  const safeMargin = clamp(marginPercent, 2, 45) / 100;
  const usableFraction = Math.max(0.1, 1.0 - safeMargin * 2);
  const aspect = width / height;

  // The circular magic circle inscribed inside the 14:9 sheet has a normalized unit height of 1.0.
  // We want the circle to fit within the usable fraction of the canvas viewport without clipping.
  let camHeight: number;
  let camWidth: number;

  if (aspect >= 1.0) {
    // Landscape or Square: constrain by height first
    camHeight = 1.0 / usableFraction;
    camWidth = camHeight * aspect;
  } else {
    // Portrait (e.g. 1080x1920): constrain by width
    camWidth = 1.0 / usableFraction;
    camHeight = camWidth / aspect;
  }

  return { camWidth, camHeight };
}

export function clampExportConfig(
  config: Partial<MagicExportConfig> = {},
): MagicExportConfig {
  const resolutionPreset: MagicExportResolutionPreset =
    config.resolutionPreset &&
    ['1920x1080', '1080x1080', '1080x1920', '1680x1080', 'custom'].includes(
      config.resolutionPreset,
    )
      ? config.resolutionPreset
      : DEFAULT_MAGIC_EXPORT_CONFIG.resolutionPreset;

  const fps: MagicExportFps =
    config.fps === 60 || config.fps === 24 || config.fps === 30
      ? config.fps
      : DEFAULT_MAGIC_EXPORT_CONFIG.fps;

  const customWidth = Math.round(
    clamp(config.customWidth ?? DEFAULT_MAGIC_EXPORT_CONFIG.customWidth, 256, 3840),
  );
  const customHeight = Math.round(
    clamp(config.customHeight ?? DEFAULT_MAGIC_EXPORT_CONFIG.customHeight, 256, 2160),
  );

  const durationSec = clamp(
    config.durationSec ?? DEFAULT_MAGIC_EXPORT_CONFIG.durationSec,
    0.5,
    10.0,
  );

  let startProgress = clamp(
    config.startProgress ?? DEFAULT_MAGIC_EXPORT_CONFIG.startProgress,
    0.0,
    1.0,
  );
  let endProgress = clamp(
    config.endProgress ?? DEFAULT_MAGIC_EXPORT_CONFIG.endProgress,
    0.0,
    1.0,
  );
  if (startProgress > endProgress) {
    const temp = startProgress;
    startProgress = endProgress;
    endProgress = temp;
  }

  const marginPercent = clamp(
    config.marginPercent ?? DEFAULT_MAGIC_EXPORT_CONFIG.marginPercent,
    5,
    35,
  );

  const format =
    config.format === 'webm' ? 'webm' : DEFAULT_MAGIC_EXPORT_CONFIG.format;

  const action =
    config.action === 'disappear' ? 'disappear' : 'appear';

  const haloSpread = clamp(
    config.haloSpread ?? DEFAULT_MAGIC_EXPORT_CONFIG.haloSpread,
    0.0,
    1.0,
  );

  return {
    resolutionPreset,
    customWidth,
    customHeight,
    fps,
    durationSec,
    startProgress,
    endProgress,
    marginPercent,
    format,
    action,
    haloSpread,
  };
}

export function formatTimeRemaining(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return '0秒';
  const s = Math.ceil(seconds);
  if (s < 60) return `約${s}秒`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  return `約${m}分${remS}秒`;
}

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function generateExportFileName(
  config: MagicExportConfig,
  date = new Date(),
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
  const dim = computeExportDimensions(config);
  const actionTag = config.action === 'appear' ? 'appear' : 'disappear';
  const ext = config.format === 'webm' ? 'webm' : 'zip';
  return `magic_circle_${actionTag}_${dim.width}x${dim.height}_${config.fps}fps_${stamp}.${ext}`;
}

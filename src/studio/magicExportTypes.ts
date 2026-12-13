import type { MagicBurnAction } from './types';

export type MagicExportResolutionPreset =
  | '1920x1080'
  | '1080x1080'
  | '1080x1920'
  | '1680x1080'
  | 'custom';

export type MagicExportFps = 24 | 30 | 60;

export type MagicExportFormat = 'png-zip' | 'webm';

export interface MagicExportPresetMeta {
  id: MagicExportResolutionPreset;
  labelJa: string;
  width: number;
  height: number;
  aspectDesc: string;
}

export const MAGIC_EXPORT_PRESETS: MagicExportPresetMeta[] = [
  {
    id: '1920x1080',
    labelJa: '1920×1080 (16:9 横)',
    width: 1920,
    height: 1080,
    aspectDesc: 'YouTube / フルHD映像制作に最適',
  },
  {
    id: '1080x1080',
    labelJa: '1080×1080 (1:1 正方形)',
    width: 1080,
    height: 1080,
    aspectDesc: 'SNS投稿 / 正方形素材用',
  },
  {
    id: '1080x1920',
    labelJa: '1080×1920 (9:16 縦)',
    width: 1080,
    height: 1920,
    aspectDesc: '縦型ショート動画・リール用',
  },
  {
    id: '1680x1080',
    labelJa: '1680×1080 (14:9 原寸)',
    width: 1680,
    height: 1080,
    aspectDesc: '魔法陣シートの14:9原寸比率',
  },
  {
    id: 'custom',
    labelJa: 'カスタムサイズ',
    width: 1680,
    height: 1080,
    aspectDesc: '元比率(14:9)維持または任意サイズ',
  },
];

export const MAGIC_EXPORT_FPS_OPTIONS: Array<{
  fps: MagicExportFps;
  labelJa: string;
  descJa: string;
}> = [
  { fps: 24, labelJa: '24 fps', descJa: '映画調・シネマティック' },
  { fps: 30, labelJa: '30 fps', descJa: '標準動画・Web制作 (推奨)' },
  { fps: 60, labelJa: '60 fps', descJa: '高滑らか・スロー再生対応' },
];

export interface MagicExportConfig {
  resolutionPreset: MagicExportResolutionPreset;
  customWidth: number;
  customHeight: number;
  keepAspectRatio: boolean;
  fps: MagicExportFps;
  durationSec: number;
  playbackSpeed: number; // 0.25..2.5
  startProgress: number; // 0..1
  endProgress: number; // 0..1
  marginPercent: number; // 5..35
  format: MagicExportFormat;
  action: MagicBurnAction;
  haloSpread: number; // 0..1
}

export const DEFAULT_MAGIC_EXPORT_CONFIG: MagicExportConfig = {
  resolutionPreset: '1920x1080',
  customWidth: 1680,
  customHeight: 1080,
  keepAspectRatio: true,
  fps: 30,
  durationSec: 2.4,
  playbackSpeed: 1.0,
  startProgress: 0.0,
  endProgress: 1.0,
  marginPercent: 15,
  format: 'png-zip',
  action: 'appear',
  haloSpread: 0.55,
};

export type MagicExportPhase =
  | 'idle'
  | 'rendering'
  | 'zipping'
  | 'encoding'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface MagicExportProgressState {
  phase: MagicExportPhase;
  currentFrame: number;
  totalFrames: number;
  percent: number; // 0..100
  elapsedSec: number;
  estimatedRemainingSec: number;
  outputBlob: Blob | null;
  outputFileName: string;
  outputFileSizeBytes: number;
  errorMessage?: string;
}

export const INITIAL_MAGIC_EXPORT_PROGRESS: MagicExportProgressState = {
  phase: 'idle',
  currentFrame: 0,
  totalFrames: 0,
  percent: 0,
  elapsedSec: 0,
  estimatedRemainingSec: 0,
  outputBlob: null,
  outputFileName: '',
  outputFileSizeBytes: 0,
};

export interface WebmAlphaCapability {
  supported: boolean;
  alphaReliable: boolean;
  mimeType: string | null;
  noteJa: string;
}

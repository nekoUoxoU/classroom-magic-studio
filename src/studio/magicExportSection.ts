import {
  clampExportConfig,
  computeDurationFromSpeed,
  computeExportDimensions,
  computeExportTotalFrames,
} from './magicExport';
import type {
  MagicExportConfig,
  MagicExportPhase,
} from './magicExportTypes';

/** Minimum start→end span, matching computeDurationFromSpeed's floor. */
export const MAGIC_EXPORT_MIN_PROGRESS_SPAN = 0.05;

export const MAGIC_EXPORT_PHASE_LABELS: Record<MagicExportPhase, string> = {
  idle: '待機中',
  rendering: 'フレーム描画中',
  zipping: 'ZIP圧縮中',
  encoding: 'WebMエンコード中',
  completed: '書き出し完了',
  cancelled: '書き出しをキャンセルしました',
  error: '書き出しエラー',
};

/** Output chosen in the export UI. GIF is produced from the PNG-ZIP export. */
export type MagicExportOutputKind = 'png-zip' | 'webm' | 'gif';

export function getMagicExportPhaseLabel(
  phase: MagicExportPhase,
  kind: MagicExportOutputKind,
): string {
  if (phase === 'encoding' && kind === 'gif') return 'GIF変換中';
  return MAGIC_EXPORT_PHASE_LABELS[phase];
}

export function isMagicExportRunning(phase: MagicExportPhase): boolean {
  return phase === 'rendering' || phase === 'zipping' || phase === 'encoding';
}

/**
 * Applies a UI edit to the export config.
 * Speed and start/end progress changes re-derive the clip duration through
 * computeDurationFromSpeed; a direct duration edit is kept as-is.
 * The result always passes through clampExportConfig.
 */
export function applyMagicExportConfigPatch(
  prev: MagicExportConfig,
  patch: Partial<MagicExportConfig>,
): MagicExportConfig {
  const merged: MagicExportConfig = { ...prev, ...patch };

  if ('startProgress' in patch) {
    merged.startProgress = Math.min(
      merged.startProgress,
      merged.endProgress - MAGIC_EXPORT_MIN_PROGRESS_SPAN,
    );
  }
  if ('endProgress' in patch) {
    merged.endProgress = Math.max(
      merged.endProgress,
      merged.startProgress + MAGIC_EXPORT_MIN_PROGRESS_SPAN,
    );
  }

  const retime =
    'playbackSpeed' in patch || 'startProgress' in patch || 'endProgress' in patch;
  if (retime && !('durationSec' in patch)) {
    merged.durationSec = computeDurationFromSpeed(
      merged.playbackSpeed,
      merged.startProgress,
      merged.endProgress,
    );
  }

  return clampExportConfig(merged);
}

export function summarizeMagicExport(config: MagicExportConfig): {
  width: number;
  height: number;
  totalFrames: number;
} {
  const { width, height } = computeExportDimensions(config);
  return {
    width,
    height,
    totalFrames: computeExportTotalFrames(config.durationSec, config.fps),
  };
}

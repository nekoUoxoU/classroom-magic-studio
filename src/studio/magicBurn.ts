import { clamp } from './presets';
import type {
  MagicBurnAction,
  MagicBurnDirection,
  MagicBurnPlaybackStatus,
} from './types';

export const MAGIC_BURN_BASE_DURATION_SEC = 2.4;

export interface MagicBurnRuntimeState {
  action: MagicBurnAction;
  status: MagicBurnPlaybackStatus;
  progress: number; // 0..1
}

export const MAGIC_BURN_DIRECTIONS: Array<{
  id: MagicBurnDirection;
  labelJa: string;
  shortDesc: string;
  shaderCode: number;
}> = [
  { id: 'left-to-right', labelJa: '左から右', shortDesc: '左端から右端へ進行', shaderCode: 0 },
  { id: 'right-to-left', labelJa: '右から左', shortDesc: '右端から左端へ進行', shaderCode: 1 },
  { id: 'top-to-bottom', labelJa: '上から下', shortDesc: '上端から下端へ進行', shaderCode: 2 },
  { id: 'bottom-to-top', labelJa: '下から上', shortDesc: '下端から上端へ進行', shaderCode: 3 },
  { id: 'center-out', labelJa: '中心から外へ', shortDesc: '魔法陣の中心から外側へ燃え広がる', shaderCode: 4 },
];

/**
 * Radius (in paper heights) the 'center-out' burn front travels: from the circle centre to the
 * circle's outer edge. The circle image is drawn with its longer side = circleScale paper
 * heights, so this is half of that. Anything beyond it (corners of a non-circular image) is
 * revealed as the front leaves the circle at the end of the appear.
 */
export function computeCenterOutBurnRadius(settings: { circleScale: number }): number {
  return Math.max(0.05, clamp(settings.circleScale, 0.35, 1.25) * 0.5);
}

export function directionToShaderCode(direction: MagicBurnDirection): number {
  switch (direction) {
    case 'left-to-right':
      return 0;
    case 'right-to-left':
      return 1;
    case 'top-to-bottom':
      return 2;
    case 'bottom-to-top':
      return 3;
    case 'center-out':
      return 4;
    default:
      return 0;
  }
}

/**
 * Initial state: magic circle starts completely hidden (appear mode, progress = 0, idle).
 */
export function createInitialMagicBurnRuntime(): MagicBurnRuntimeState {
  return {
    action: 'appear',
    status: 'idle',
    progress: 0,
  };
}

/**
 * Selects and immediately starts an appear or disappear Burn Away transition.
 */
export function triggerMagicBurnAction(
  prev: MagicBurnRuntimeState,
  action: MagicBurnAction,
): MagicBurnRuntimeState {
  if (action === 'appear') {
    // If paused mid-disappear at e.g. 0.4, reset cleanly or start from 0 if already hidden
    return {
      action: 'appear',
      status: 'playing',
      progress: prev.action === 'appear' && prev.status === 'paused' ? prev.progress : 0,
    };
  }
  return {
    action: 'disappear',
    status: 'playing',
    progress: prev.action === 'disappear' && prev.status === 'paused' ? prev.progress : 0,
  };
}

/**
 * Plays or resumes the current Burn Away animation; if already completed, replays from 0.
 */
export function playMagicBurn(
  prev: MagicBurnRuntimeState,
): MagicBurnRuntimeState {
  const shouldRestart = prev.status === 'completed' || prev.progress >= 0.9999;
  return {
    action: prev.action,
    status: 'playing',
    progress: shouldRestart ? 0 : clamp(prev.progress, 0, 1),
  };
}

/**
 * Pauses the Burn Away animation at its current 0..1 progress.
 */
export function pauseMagicBurn(
  prev: MagicBurnRuntimeState,
): MagicBurnRuntimeState {
  if (prev.status !== 'playing') {
    return prev;
  }
  return {
    ...prev,
    status: 'paused',
  };
}

/**
 * Replays the active action (appear or disappear) cleanly from progress = 0.
 */
export function replayMagicBurn(
  prev: MagicBurnRuntimeState,
): MagicBurnRuntimeState {
  return {
    action: prev.action,
    status: 'playing',
    progress: 0,
  };
}

/** Real-time length of a full appear / disappear transition at the given burnSpeed. */
export function computeMagicBurnDurationSec(burnSpeed: number): number {
  return MAGIC_BURN_BASE_DURATION_SEC / clamp(burnSpeed, 0.25, 2.5);
}

/**
 * Steps the Burn Away animation forward by dt seconds at burnSpeed multiplier.
 */
export function stepMagicBurn(
  prev: MagicBurnRuntimeState,
  dt: number,
  burnSpeed: number,
): MagicBurnRuntimeState {
  if (prev.status !== 'playing' || dt <= 0) {
    return prev;
  }
  const duration = computeMagicBurnDurationSec(burnSpeed);
  const nextProgress = Math.min(1, prev.progress + dt / duration);
  if (nextProgress >= 1) {
    return {
      ...prev,
      progress: 1,
      status: 'completed',
    };
  }
  return {
    ...prev,
    progress: nextProgress,
  };
}

/**
 * Summarizes logical visibility of the magic circle for a given Burn Away runtime state.
 */
export function evaluateMagicBurnVisibility(rt: MagicBurnRuntimeState): {
  isCompletelyHidden: boolean;
  isCompletelyVisible: boolean;
  isBoundaryActive: boolean;
  revealProgress: number;
} {
  const p = clamp(rt.progress, 0, 1);
  if (rt.action === 'appear') {
    return {
      isCompletelyHidden: p <= 0.0001,
      isCompletelyVisible: p >= 0.9999,
      isBoundaryActive: p > 0.0001 && p < 0.9999,
      revealProgress: p,
    };
  }
  return {
    isCompletelyHidden: p >= 0.9999,
    isCompletelyVisible: p <= 0.0001,
    isBoundaryActive: p > 0.0001 && p < 0.9999,
    revealProgress: 1 - p,
  };
}

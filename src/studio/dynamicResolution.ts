/**
 * Dynamic render resolution for the live preview.
 *
 * While the camera moves (or the magic effects play and the frame rate drops), the live
 * view renders at a lower resolution; once things settle it returns to full resolution.
 * Hysteresis (separate slow / fast thresholds, minimum durations and a cooldown after every
 * change) keeps it from switching back and forth. Snapshots and exports always use full
 * resolution (the engine forces level 0 for them).
 */

/** Render scales (multiplied with the normal pixel ratio); index 0 = full resolution. */
export const DYN_RES_LEVELS = [1, 0.75, 0.6, 0.5] as const;
/** Level used as soon as the camera is being moved. */
export const DYN_RES_INTERACT_LEVEL = 1;
/** Camera must move this long before the resolution drops (ignores single clicks). */
export const DYN_RES_INTERACT_DELAY_SEC = 0.15;
/** After everything is still this long, full resolution comes back. */
export const DYN_RES_IDLE_RESTORE_SEC = 0.5;
/** Frame time above this (ms, ~45 fps) counts as slow... */
export const DYN_RES_SLOW_MS = 1000 / 45;
/** ...below this (ms, ~55 fps) as fast. */
export const DYN_RES_FAST_MS = 1000 / 55;
/** Slow this long -> one level down; fast this long -> one level up. */
export const DYN_RES_SLOW_HOLD_SEC = 1.0;
export const DYN_RES_FAST_HOLD_SEC = 2.0;
/** No load-based change for this long after any change. */
export const DYN_RES_COOLDOWN_SEC = 1.5;

export interface DynResState {
  level: number;
  /** Smoothed frame time (ms). */
  frameMs: number;
  interactSec: number;
  idleSec: number;
  slowSec: number;
  fastSec: number;
  cooldownSec: number;
}

export interface DynResInput {
  /** Seconds since the last frame. */
  dt: number;
  /** The camera is being moved (drag, zoom, damping, preset transition). */
  interacting: boolean;
  /** Embers / flash / appear animation running. */
  effectsActive: boolean;
}

export function createDynResState(): DynResState {
  return {
    level: 0,
    frameMs: 1000 / 60,
    interactSec: 0,
    idleSec: 0,
    slowSec: 0,
    fastSec: 0,
    cooldownSec: 0,
  };
}

export function dynResScale(state: DynResState): number {
  return DYN_RES_LEVELS[Math.max(0, Math.min(DYN_RES_LEVELS.length - 1, state.level))];
}

/** Back to full resolution right away (snapshots, turning the feature off). */
export function resetDynRes(state: DynResState): void {
  state.level = 0;
  state.interactSec = 0;
  state.idleSec = DYN_RES_IDLE_RESTORE_SEC;
  state.slowSec = 0;
  state.fastSec = 0;
  state.cooldownSec = DYN_RES_COOLDOWN_SEC;
}

/** Advances the controller by one frame (mutates `state`); returns true if the level changed. */
export function stepDynRes(state: DynResState, input: DynResInput): boolean {
  const dt = Number.isFinite(input.dt) ? Math.max(0, Math.min(input.dt, 0.25)) : 0;
  if (dt <= 0) return false;
  const before = state.level;
  // Smoothed frame time (about a quarter-second window).
  state.frameMs += (dt * 1000 - state.frameMs) * Math.min(1, dt / 0.25);
  state.cooldownSec = Math.max(0, state.cooldownSec - dt);

  state.interactSec = input.interacting ? state.interactSec + dt : 0;
  const active = input.interacting || input.effectsActive;

  if (!active) {
    // Still: full resolution after a short pause (static quality is kept).
    state.idleSec += dt;
    state.slowSec = 0;
    state.fastSec = 0;
    if (state.idleSec >= DYN_RES_IDLE_RESTORE_SEC && state.level !== 0) {
      state.level = 0;
      state.cooldownSec = DYN_RES_COOLDOWN_SEC;
    }
    return state.level !== before;
  }
  state.idleSec = 0;

  // Moving the camera: at least the interaction level (after a short delay).
  const moving = state.interactSec >= DYN_RES_INTERACT_DELAY_SEC;
  const minLevel = moving ? DYN_RES_INTERACT_LEVEL : 0;
  if (state.level < minLevel) {
    state.level = minLevel;
    state.cooldownSec = DYN_RES_COOLDOWN_SEC;
    state.slowSec = 0;
    state.fastSec = 0;
    return true;
  }

  // Load: step down while slow, back up while fast (never below minLevel).
  if (state.frameMs > DYN_RES_SLOW_MS) {
    state.slowSec += dt;
    state.fastSec = 0;
  } else if (state.frameMs < DYN_RES_FAST_MS) {
    state.fastSec += dt;
    state.slowSec = 0;
  } else {
    state.slowSec = 0;
    state.fastSec = 0;
  }
  if (state.cooldownSec <= 0) {
    if (state.slowSec >= DYN_RES_SLOW_HOLD_SEC && state.level < DYN_RES_LEVELS.length - 1) {
      state.level++;
      state.cooldownSec = DYN_RES_COOLDOWN_SEC;
      state.slowSec = 0;
    } else if (state.fastSec >= DYN_RES_FAST_HOLD_SEC && state.level > minLevel) {
      state.level--;
      state.cooldownSec = DYN_RES_COOLDOWN_SEC;
      state.fastSec = 0;
    }
  }
  return state.level !== before;
}

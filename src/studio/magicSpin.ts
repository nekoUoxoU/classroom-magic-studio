import { clamp } from './presets';
import type { MagicBurnRuntimeState } from './magicBurn';
import type { MagicSettings, MagicSpinAfterAppear } from './types';

/**
 * Magic circle spin (clockwise, fixed direction), sharing the appear animation's timeline.
 *
 * Only the circle's own textures (ink + emissive mask) are rotated, by rotating their
 * sampling coordinates in the shader. The Burn Away front, flames, sparks, the paper and
 * the background stay in paper / screen space and are not affected.
 *
 * The angle is an analytic function of the spin time (seconds since appear start): the
 * angular velocity follows smoothstep ramps (ease in when starting, ease out when stopping),
 * and the angle is its exact integral. Nothing is integrated frame by frame, so the live
 * preview and the exported frames give the same angle for the same time, at any frame rate.
 *
 * After the appear completes the spin either continues ('continue', default) or eases out so
 * that it comes to rest exactly at the appear-completion moment ('stop').
 */

/** Rotation speed limits (degrees per second). 0 = no spin at all. */
export const MAGIC_SPIN_SPEED_MIN_DEG = 0;
export const MAGIC_SPIN_SPEED_MAX_DEG = 180;
export const MAGIC_SPIN_SPEED_DEFAULT_DEG = 45;
/** Ease-in / ease-out duration limits (seconds). 0 = instant start / stop (constant speed). */
export const MAGIC_SPIN_EASE_MIN_SEC = 0;
export const MAGIC_SPIN_EASE_MAX_SEC = 3;
export const MAGIC_SPIN_EASE_DEFAULT_SEC = 0.8;

/** One full turn at the default speed (45°/s). Kept for reference / UI text. */
export const MAGIC_CIRCLE_SPIN_PERIOD_SEC = 360 / MAGIC_SPIN_SPEED_DEFAULT_DEG;

/** Paper width / height (14:9). Paper UVs are converted to paper-height units with it. */
export const MAGIC_PAPER_UV_ASPECT = 14 / 9;

/**
 * Pixel density of the baked circle texture: pixels per paper height. Same density as the
 * former 1120×720 paper-shaped texture, so strokes keep their exact sharpness and width.
 */
export const MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT = 720;

/** Fully transparent border (px) kept around the circle in its square texture. */
export const MAGIC_CIRCLE_TEX_PADDING_PX = 4;

const TWO_PI = Math.PI * 2;

export type MagicSpinSettings = Pick<
  MagicSettings,
  'spinSpeedDegPerSec' | 'spinEaseInSec' | 'spinEaseOutSec' | 'spinAfterAppear' | 'spinOnAppear'
>;

/** "出現時に回転する": on unless explicitly false (older settings keep spinning on appear). */
export function spinsDuringAppear(settings: Pick<MagicSettings, 'spinOnAppear'>): boolean {
  return settings.spinOnAppear !== false;
}

export interface ClampedSpinSettings {
  speedDegPerSec: number;
  easeInSec: number;
  easeOutSec: number;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Clamps the spin settings; missing values (older settings) fall back to the defaults. */
export function clampSpinSettings(
  s: Partial<Pick<MagicSettings, 'spinSpeedDegPerSec' | 'spinEaseInSec' | 'spinEaseOutSec'>>,
): ClampedSpinSettings {
  return {
    speedDegPerSec: clamp(
      finiteOr(s.spinSpeedDegPerSec, MAGIC_SPIN_SPEED_DEFAULT_DEG),
      MAGIC_SPIN_SPEED_MIN_DEG,
      MAGIC_SPIN_SPEED_MAX_DEG,
    ),
    easeInSec: clamp(
      finiteOr(s.spinEaseInSec, MAGIC_SPIN_EASE_DEFAULT_SEC),
      MAGIC_SPIN_EASE_MIN_SEC,
      MAGIC_SPIN_EASE_MAX_SEC,
    ),
    easeOutSec: clamp(
      finiteOr(s.spinEaseOutSec, MAGIC_SPIN_EASE_DEFAULT_SEC),
      MAGIC_SPIN_EASE_MIN_SEC,
      MAGIC_SPIN_EASE_MAX_SEC,
    ),
  };
}

/** smoothstep(x) = 3x² − 2x³ on [0, 1]: zero slope at both ends. */
export function spinSmoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** ∫₀ˣ smoothstep = x³ − x⁴ / 2 on [0, 1] (equals 1/2 at x = 1). */
export function spinSmoothstepIntegral(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t - (t * t * t * t) / 2;
}

/**
 * One velocity ramp of a spin track: from time `t0` the angular velocity moves from whatever
 * it is at `t0` to `targetVel` (rad/s) along a smoothstep over `durSec`, then stays there.
 * `durSec` = 0 changes the velocity instantly.
 */
export interface SpinSegment {
  t0: number;
  targetVel: number;
  durSec: number;
}

/** A spin track: the state at `startTime` plus velocity ramps in increasing `t0` order. */
export interface SpinTrack {
  startTime: number;
  startAngle: number;
  startVel: number;
  segments: SpinSegment[];
}

export interface SpinState {
  /** Clockwise angle in radians (not wrapped). */
  angle: number;
  /** Angular velocity in rad/s. */
  velocity: number;
}

function evalSegment(seg: SpinSegment, a0: number, v0: number, u: number): SpinState {
  const dv = seg.targetVel - v0;
  if (!(seg.durSec > 0)) {
    return { angle: a0 + seg.targetVel * u, velocity: seg.targetVel };
  }
  if (u < seg.durSec) {
    const x = u / seg.durSec;
    return {
      angle: a0 + v0 * u + dv * seg.durSec * spinSmoothstepIntegral(x),
      velocity: v0 + dv * spinSmoothstep(x),
    };
  }
  return {
    angle: a0 + v0 * seg.durSec + dv * seg.durSec * 0.5 + seg.targetVel * (u - seg.durSec),
    velocity: seg.targetVel,
  };
}

/** Exact angle and angular velocity of a track at time `t` (times before the start hold). */
export function evaluateSpinTrack(track: SpinTrack, t: number): SpinState {
  let angle = track.startAngle;
  let velocity = track.startVel;
  let segStart = track.startTime;
  if (!(t > track.startTime) || track.segments.length === 0) {
    if (track.segments.length === 0 && t > track.startTime) {
      return { angle: angle + velocity * (t - track.startTime), velocity };
    }
    return { angle, velocity: t >= track.startTime ? velocity : 0 };
  }
  // Coast at the start velocity until the first segment begins.
  const first = track.segments[0];
  if (first.t0 > segStart) {
    const until = Math.min(t, first.t0);
    angle += velocity * (until - segStart);
    if (t <= first.t0) return { angle, velocity };
    segStart = first.t0;
  }
  for (let i = 0; i < track.segments.length; i++) {
    const seg = track.segments[i];
    const next = track.segments[i + 1];
    const segEnd = next ? Math.max(next.t0, seg.t0) : Infinity;
    const until = Math.min(t, segEnd);
    const state = evalSegment(seg, angle, velocity, until - seg.t0);
    // Right-continuous: exactly at a boundary the next segment's (instant) velocity applies.
    if (t < segEnd) return state;
    angle = state.angle;
    velocity = state.velocity;
  }
  return { angle, velocity };
}

/**
 * Ease-in / ease-out durations actually used in 'stop' mode: when they don't both fit in the
 * appear (D), both are shortened in proportion so the spin still comes to rest exactly at D.
 */
export function computeStopModeEases(
  spin: ClampedSpinSettings,
  appearDurationSec: number,
): { easeInSec: number; easeOutSec: number } {
  const total = spin.easeInSec + spin.easeOutSec;
  const d = Math.max(0, appearDurationSec);
  if (total <= d || total <= 0) return { easeInSec: spin.easeInSec, easeOutSec: spin.easeOutSec };
  const k = d / total;
  return { easeInSec: spin.easeInSec * k, easeOutSec: spin.easeOutSec * k };
}

/**
 * The spin of an appear started from the very beginning (time 0, angle 0, at rest):
 * ease in to the set speed; in 'stop' mode ease out so it rests exactly at the appear
 * completion (D). Used by the live preview and by every exported frame.
 */
export function createCanonicalSpinTrack(
  settings: MagicSpinSettings,
  appearDurationSec: number,
): SpinTrack {
  const spin = clampSpinSettings(settings);
  const omega = (spin.speedDegPerSec * Math.PI) / 180;
  if (!(omega > 0)) {
    return { startTime: 0, startAngle: 0, startVel: 0, segments: [] };
  }
  if (!spinsDuringAppear(settings)) {
    // No spin while the appear plays. 'continue' starts turning (with its ease-in) at the
    // appear completion; 'stop' never turns.
    if (settings.spinAfterAppear === 'stop') {
      return { startTime: 0, startAngle: 0, startVel: 0, segments: [] };
    }
    return {
      startTime: 0,
      startAngle: 0,
      startVel: 0,
      segments: [{ t0: Math.max(0, appearDurationSec), targetVel: omega, durSec: spin.easeInSec }],
    };
  }
  if (settings.spinAfterAppear === 'stop') {
    const eases = computeStopModeEases(spin, appearDurationSec);
    const d = Math.max(0, appearDurationSec);
    return {
      startTime: 0,
      startAngle: 0,
      startVel: 0,
      segments: [
        { t0: 0, targetVel: omega, durSec: eases.easeInSec },
        { t0: Math.max(0, d - eases.easeOutSec), targetVel: 0, durSec: eases.easeOutSec },
      ],
    };
  }
  return {
    startTime: 0,
    startAngle: 0,
    startVel: 0,
    segments: [{ t0: 0, targetVel: omega, durSec: spin.easeInSec }],
  };
}

/**
 * Re-plans the live spin from time `t` when a spin setting (speed, eases, continue / stop,
 * appear length) changes mid-animation. It starts from the exact current angle and velocity,
 * so the angle never jumps and the velocity changes smoothly:
 *  - 'stop' while the appear still runs: ramp to the new speed, rest at the appear completion.
 *  - 'stop' after the appear (or during a disappear): ease out from now.
 *  - 'continue': ramp to the new speed (ease-in time when speeding up, ease-out when slowing).
 */
export function replanSpinTrack(
  track: SpinTrack,
  t: number,
  settings: MagicSpinSettings,
  runtime: MagicBurnRuntimeState,
  appearDurationSec: number,
): SpinTrack {
  const spin = clampSpinSettings(settings);
  const omega = (spin.speedDegPerSec * Math.PI) / 180;
  const cur = evaluateSpinTrack(track, t);
  const base = { startTime: t, startAngle: cur.angle, startVel: cur.velocity };
  const rampTo = (target: number): SpinSegment => ({
    t0: t,
    targetVel: target,
    durSec: target >= cur.velocity ? spin.easeInSec : spin.easeOutSec,
  });

  const d = Math.max(0, appearDurationSec);
  if (!spinsDuringAppear(settings) && runtime.action === 'appear' && runtime.status !== 'completed' && t < d) {
    // Switched off mid-appear: come to rest, then (in 'continue') start at the appear completion.
    const segments: SpinSegment[] = [{ t0: t, targetVel: 0, durSec: spin.easeOutSec }];
    if (settings.spinAfterAppear !== 'stop' && omega > 0) {
      segments.push({ t0: Math.max(d, t + spin.easeOutSec), targetVel: omega, durSec: spin.easeInSec });
    }
    return { ...base, segments };
  }

  if (settings.spinAfterAppear === 'stop') {
    const appearRunning = runtime.action === 'appear' && runtime.status !== 'completed';
    const eases = computeStopModeEases(spin, appearDurationSec);
    const stopAt = Math.max(0, appearDurationSec) - eases.easeOutSec;
    if (appearRunning && t < stopAt && omega > 0) {
      return {
        ...base,
        segments: [
          { t0: t, targetVel: omega, durSec: omega >= cur.velocity ? eases.easeInSec : eases.easeOutSec },
          { t0: stopAt, targetVel: 0, durSec: eases.easeOutSec },
        ],
      };
    }
    return { ...base, segments: [{ t0: t, targetVel: 0, durSec: spin.easeOutSec }] };
  }
  return { ...base, segments: [rampTo(omega)] };
}

/** Identity of everything the spin plan depends on; a change triggers a re-plan. */
export function computeSpinPlanKey(
  settings: MagicSpinSettings,
  appearDurationSec: number,
): string {
  const spin = clampSpinSettings(settings);
  return `${spinsDuringAppear(settings) ? 1 : 0}|${settings.spinAfterAppear}|${spin.speedDegPerSec}|${spin.easeInSec}|${spin.easeOutSec}|${appearDurationSec}`;
}

/** Wraps an angle into [0, 2π) so the shader never sees huge values (float precision). */
export function wrapSpinAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  return ((angle % TWO_PI) + TWO_PI) % TWO_PI;
}

/**
 * Advances the live spin clock alongside the Burn Away runtime (pass the state *before*
 * stepping it by the same dt). The clock runs while the circle is animating (appear or
 * disappear playing, or the appear completed and visible); the spin track decides whether
 * the circle actually turns, so a 'stop' spin simply stays at rest.
 * Paused / idle / disappear completed (hidden): the clock holds.
 */
export function advanceCircleSpinTime(
  spinTime: number,
  dt: number,
  runtime: MagicBurnRuntimeState,
): number {
  if (!(dt > 0)) return spinTime;
  const running =
    runtime.status === 'playing' || (runtime.status === 'completed' && runtime.action === 'appear');
  return running ? spinTime + dt : spinTime;
}

/** The spin restarts from 0 exactly when an appear animation (re)starts from the beginning. */
export function shouldResetCircleSpin(next: MagicBurnRuntimeState): boolean {
  return next.action === 'appear' && next.status === 'playing' && next.progress <= 0;
}

interface ExportSpinConfig {
  action: 'appear' | 'disappear';
  durationSec: number;
  startProgress: number;
  endProgress: number;
}

/** Length of the full (0→1) transition an export clip is paced at. */
export function exportFullTransitionSec(config: ExportSpinConfig): number {
  const span = Math.abs(config.endProgress - config.startProgress);
  return span > 1e-4 ? config.durationSec / span : config.durationSec;
}

/**
 * Spin time at the first frame of an exported clip, on the same timeline as the live preview:
 * a clip starting at progress p begins p × (full transition length) after appear start.
 * Disappear clips continue from where a full appear clip with the same pacing ends.
 */
export function computeExportSpinTimeOffset(config: ExportSpinConfig): number {
  const full = exportFullTransitionSec(config);
  const start = Math.min(1, Math.max(0, config.startProgress));
  const appearOffset = config.action === 'disappear' ? full : 0;
  return appearOffset + start * full;
}

/** Spin time of an exported frame at clip time `timeSec` (frame / fps). */
export function computeExportSpinTime(config: ExportSpinConfig, timeSec: number): number {
  return computeExportSpinTimeOffset(config) + Math.max(0, timeSec);
}

/**
 * Clockwise spin angle (radians, wrapped) of an exported frame. Same canonical track as the
 * live preview, paced by the clip's full transition length.
 */
export function computeExportSpinAngle(
  config: ExportSpinConfig,
  settings: MagicSpinSettings,
  timeSec: number,
): number {
  const track = createCanonicalSpinTrack(settings, exportFullTransitionSec(config));
  return wrapSpinAngle(evaluateSpinTrack(track, computeExportSpinTime(config, timeSec)).angle);
}

/**
 * Circle centre in paper UV space (v up). Mirrors the canvas placement the circle has always
 * used: centre = (0.5 + offsetX × 0.8, 0.5 + offsetY × 0.8) of the sheet, canvas y down.
 */
export function computeCircleSpinPivotUv(
  settings: Pick<MagicSettings, 'circleOffsetX' | 'circleOffsetY'>,
): { x: number; y: number } {
  return {
    x: 0.5 + settings.circleOffsetX * 0.8,
    y: 0.5 - settings.circleOffsetY * 0.8,
  };
}

/**
 * Side (px) of the square circle texture: large enough that the drawn image (drawW × drawH,
 * at any static or spin angle) always fits, plus a transparent border. Rounded up to even.
 */
export function computeCircleTextureSidePx(drawW: number, drawH: number): number {
  const side = Math.ceil(Math.hypot(drawW, drawH)) + MAGIC_CIRCLE_TEX_PADDING_PX * 2;
  return side + (side % 2);
}

/** Side of the square circle texture expressed in paper heights (shader uniform). */
export function computeCircleTextureSpan(sidePx: number): number {
  return sidePx / MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT;
}

/**
 * Maps a paper UV to the square circle texture's UV, rotated clockwise by `angle` around the
 * circle centre (CPU mirror of the GLSL in RitualPaperRig, used by tests).
 * `span` is the square texture's side in paper heights; its centre is the circle centre.
 */
export function paperUvToCircleTexUv(
  uv: { x: number; y: number },
  pivot: { x: number; y: number },
  angle: number,
  span: number,
): { x: number; y: number } {
  const dx = (uv.x - pivot.x) * MAGIC_PAPER_UV_ASPECT;
  const dy = uv.y - pivot.y;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {
    x: (c * dx - s * dy) / span + 0.5,
    y: (s * dx + c * dy) / span + 0.5,
  };
}

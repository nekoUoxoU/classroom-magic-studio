import {
  computeMagicBurnDurationSec,
  type MagicBurnRuntimeState,
} from './magicBurn';
import type { MagicSettings, MagicSpinAfterAppear } from './types';

/**
 * Magic circle spin (clockwise only), on the appear animation's timeline.
 *
 * The angle is computed analytically from the "spin clock" (seconds since the appear
 * started) — never by accumulating a per-frame velocity — so the live preview and the
 * exported frames evaluate the very same function and give the same angle for the same time.
 *
 * Angular velocity profile (ω0 = spin speed):
 *   - ease-in   0 … Ti : ω = ω0 · smoothstep(t / Ti)        (starts at 0 with zero acceleration)
 *   - cruise    Ti … ts: ω = ω0
 *   - ease-out  ts … ts + To: ω = ω(ts) · (1 − smoothstep((t − ts) / To))  (ends at 0, zero accel.)
 * where ts is the stop moment ('stop' mode: the instant the appear completes; 'continue'
 * mode never stops). The integrals of these polynomials give the angle in closed form.
 * Ti = 0 / To = 0 reduce to the former constant-speed spin / instant hold.
 *
 * Only the circle's own textures (ink + emissive mask) are rotated, by rotating their
 * sampling coordinates in the shader. The Burn Away front, flames, sparks, the paper and the
 * background stay in paper / screen space and are not affected. The static
 * `circleRotationDeg` is baked into the texture and is independent of this spin.
 */

export const CIRCLE_SPIN_SPEED_MIN_DEG = 0;
export const CIRCLE_SPIN_SPEED_MAX_DEG = 180;
export const CIRCLE_SPIN_SPEED_DEFAULT_DEG = 45;
export const CIRCLE_SPIN_EASE_MIN_SEC = 0;
export const CIRCLE_SPIN_EASE_MAX_SEC = 3;
export const CIRCLE_SPIN_EASE_IN_DEFAULT_SEC = 0.8;
export const CIRCLE_SPIN_EASE_OUT_DEFAULT_SEC = 0.8;

const TWO_PI = Math.PI * 2;
const DEG2RAD = Math.PI / 180;

/** Paper width / height (14:9). Paper UVs are converted to paper-height units with it. */
export const MAGIC_PAPER_UV_ASPECT = 14 / 9;

/**
 * Pixel density of the baked circle texture: pixels per paper height. Same density as the
 * former 1120×720 paper-shaped texture, so strokes keep their exact sharpness and width.
 */
export const MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT = 720;

/** Fully transparent border (px) kept around the circle in its square texture. */
export const MAGIC_CIRCLE_TEX_PADDING_PX = 4;

export interface CircleSpinProfile {
  /** Cruise angular speed, rad/s (clockwise). 0 = no spin. */
  omega: number;
  /** Ease-in duration (s). */
  easeIn: number;
  /** Ease-out duration (s). */
  easeOut: number;
}

function clampFinite(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

export function clampCircleSpinSpeedDeg(v: unknown): number {
  return clampFinite(v, CIRCLE_SPIN_SPEED_MIN_DEG, CIRCLE_SPIN_SPEED_MAX_DEG, CIRCLE_SPIN_SPEED_DEFAULT_DEG);
}

export function clampCircleSpinEaseSec(v: unknown, fallback: number): number {
  return clampFinite(v, CIRCLE_SPIN_EASE_MIN_SEC, CIRCLE_SPIN_EASE_MAX_SEC, fallback);
}

/** Spin profile from the settings (missing / invalid values fall back to the defaults). */
export function getCircleSpinProfile(
  settings: Partial<MagicSettings>,
): CircleSpinProfile {
  return {
    omega: clampCircleSpinSpeedDeg(settings.circleSpinSpeedDeg) * DEG2RAD,
    easeIn: clampCircleSpinEaseSec(settings.circleSpinEaseInSec, CIRCLE_SPIN_EASE_IN_DEFAULT_SEC),
    easeOut: clampCircleSpinEaseSec(settings.circleSpinEaseOutSec, CIRCLE_SPIN_EASE_OUT_DEFAULT_SEC),
  };
}

/** Wraps an angle into [0, 2π). */
export function wrapAngle(a: number): number {
  if (!Number.isFinite(a)) return 0;
  return ((a % TWO_PI) + TWO_PI) % TWO_PI;
}

/** smoothstep(u) = 3u² − 2u³ and its integral ∫0..u = u³ − u⁴/2. */
const smooth = (u: number) => u * u * (3 - 2 * u);
const smoothInt = (u: number) => u * u * u * (1 - 0.5 * u);

/** Angular velocity (rad/s) before any stop, at spin-clock time t. */
function rampVelocity(t: number, p: CircleSpinProfile): number {
  if (!(t > 0) || !(p.omega > 0)) return 0;
  if (p.easeIn <= 0 || t >= p.easeIn) return p.omega;
  return p.omega * smooth(t / p.easeIn);
}

/** Unwrapped angle (rad) before any stop, at spin-clock time t. */
function rampAngle(t: number, p: CircleSpinProfile): number {
  if (!(t > 0) || !(p.omega > 0)) return 0;
  if (p.easeIn <= 0) return p.omega * t;
  if (t <= p.easeIn) return p.omega * p.easeIn * smoothInt(t / p.easeIn);
  return p.omega * (p.easeIn * 0.5 + (t - p.easeIn));
}

/**
 * Unwrapped clockwise angle (radians) at spin-clock time `t`, for a spin that stops (eases
 * out) from `stopAt` (Infinity = never stops). Closed form, no frame accumulation.
 */
export function computeCircleSpinAngleUnwrapped(
  t: number,
  profile: CircleSpinProfile,
  stopAt = Number.POSITIVE_INFINITY,
): number {
  if (!(profile.omega > 0) || !(t > 0)) return 0;
  if (!(t > stopAt)) return rampAngle(t, profile);
  const ts = Math.max(0, stopAt);
  const base = rampAngle(ts, profile);
  const ws = rampVelocity(ts, profile);
  if (profile.easeOut <= 0 || ws <= 0) return base;
  const v = Math.min(1, (t - ts) / profile.easeOut);
  // ∫ (1 − smoothstep) = v − (v³ − v⁴/2)
  return base + ws * profile.easeOut * (v - smoothInt(v));
}

/** Angular velocity (rad/s) at spin-clock time `t` (for tests / diagnostics). */
export function computeCircleSpinVelocity(
  t: number,
  profile: CircleSpinProfile,
  stopAt = Number.POSITIVE_INFINITY,
): number {
  if (!(t > stopAt)) return rampVelocity(t, profile);
  const ts = Math.max(0, stopAt);
  const ws = rampVelocity(ts, profile);
  if (profile.easeOut <= 0) return 0;
  const v = (t - ts) / profile.easeOut;
  return v >= 1 ? 0 : ws * (1 - smooth(v));
}

/** Clockwise angle in [0, 2π) — what the shader receives. */
export function computeCircleSpinAngle(
  t: number,
  profile: CircleSpinProfile,
  stopAt = Number.POSITIVE_INFINITY,
): number {
  return wrapAngle(computeCircleSpinAngleUnwrapped(t, profile, stopAt));
}

// ---------------------------------------------------------------------------------------
// Live preview tracker
// ---------------------------------------------------------------------------------------

/**
 * Live preview spin state. The angle is always `offset + angle(clock, stopAt)`; `offset`
 * only changes when the user edits the spin settings mid-playback, so the angle stays
 * continuous instead of jumping to the new curve. A preview played from the start with
 * unchanged settings therefore has offset 0 and matches the export exactly.
 */
export interface CircleSpinTracker {
  /** Seconds since the appear started (unwrapped). */
  clock: number;
  /** Spin-clock time the ease-out started at; Infinity while not stopping. */
  stopAt: number;
  /** Angle offset (rad) from mid-playback setting changes. */
  offset: number;
  profile: CircleSpinProfile;
  mode: MagicSpinAfterAppear;
}

export function createCircleSpinTracker(
  settings: Partial<MagicSettings> = {},
): CircleSpinTracker {
  return {
    clock: 0,
    stopAt: Number.POSITIVE_INFINITY,
    offset: 0,
    profile: getCircleSpinProfile(settings),
    mode: settings.spinAfterAppear === 'stop' ? 'stop' : 'continue',
  };
}

export function getTrackerSpinAngle(tr: CircleSpinTracker): number {
  return wrapAngle(tr.offset + computeCircleSpinAngleUnwrapped(tr.clock, tr.profile, tr.stopAt));
}

function sameProfile(a: CircleSpinProfile, b: CircleSpinProfile): boolean {
  return a.omega === b.omega && a.easeIn === b.easeIn && a.easeOut === b.easeOut;
}

/** Whether the spin is in a "should be stopping" state for 'stop' mode. */
function isPastAppear(rt: MagicBurnRuntimeState): boolean {
  return rt.action === 'disappear' || (rt.action === 'appear' && rt.status === 'completed');
}

/**
 * Applies changed spin settings (speed / easing / mode) at the current clock without an angle
 * jump. In 'stop' mode with the appear already over, the ease-out starts now.
 */
export function syncCircleSpinSettings(
  tr: CircleSpinTracker,
  settings: Partial<MagicSettings>,
  runtime: MagicBurnRuntimeState,
): CircleSpinTracker {
  const profile = getCircleSpinProfile(settings);
  const mode: MagicSpinAfterAppear = settings.spinAfterAppear === 'stop' ? 'stop' : 'continue';
  let stopAt = tr.stopAt;
  if (mode === 'continue') stopAt = Number.POSITIVE_INFINITY;
  else if (!Number.isFinite(stopAt) && isPastAppear(runtime) && tr.clock > 0) stopAt = tr.clock;
  if (sameProfile(profile, tr.profile) && mode === tr.mode && stopAt === tr.stopAt) return tr;
  const before = getTrackerSpinAngle(tr);
  const next: CircleSpinTracker = { ...tr, profile, mode, stopAt, offset: 0 };
  const after = getTrackerSpinAngle(next);
  next.offset = wrapAngle(before - after);
  return next;
}

/** The spin restarts from 0 exactly when an appear animation (re)starts from the beginning. */
export function shouldResetCircleSpin(next: MagicBurnRuntimeState): boolean {
  return next.action === 'appear' && next.status === 'playing' && next.progress <= 0;
}

export function resetCircleSpinTracker(tr: CircleSpinTracker): CircleSpinTracker {
  return { ...tr, clock: 0, stopAt: Number.POSITIVE_INFINITY, offset: 0 };
}

/**
 * Advances the live spin clock alongside the Burn Away runtime (pass the state *before*
 * stepping it by the same dt).
 *  - appear playing / appear completed / disappear playing: the clock runs (the angle
 *    itself saturates once a 'stop' ease-out has finished).
 *  - paused / idle / disappear completed (hidden): the clock holds.
 * In 'stop' mode the stop moment is the exact appear-completion instant inside the frame
 * (not the frame boundary), so the result is independent of the frame rate.
 */
export function advanceCircleSpinTracker(
  tr: CircleSpinTracker,
  dt: number,
  runtime: MagicBurnRuntimeState,
  burnSpeed = 1,
): CircleSpinTracker {
  if (!(dt > 0)) return tr;
  const running =
    (runtime.status === 'playing' && (runtime.action === 'appear' || runtime.action === 'disappear')) ||
    (runtime.status === 'completed' && runtime.action === 'appear');
  if (!running) return tr;
  let stopAt = tr.stopAt;
  if (tr.mode === 'stop' && !Number.isFinite(stopAt)) {
    if (runtime.action === 'appear' && runtime.status === 'playing') {
      const remaining = Math.max(0, 1 - runtime.progress) * computeMagicBurnDurationSec(burnSpeed);
      if (remaining <= dt) stopAt = tr.clock + remaining;
    } else {
      stopAt = tr.clock;
    }
  }
  return { ...tr, clock: tr.clock + dt, stopAt };
}

// ---------------------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------------------

interface ExportSpinConfig {
  action: 'appear' | 'disappear';
  durationSec: number;
  startProgress: number;
  endProgress: number;
}

/** Length of the full (0→1) transition an export clip is paced at. */
function exportFullTransitionSec(config: ExportSpinConfig): number {
  const span = Math.abs(config.endProgress - config.startProgress);
  return span > 1e-4 ? config.durationSec / span : config.durationSec;
}

/**
 * Spin clock at the first frame of an exported clip, on the same timeline as the live preview:
 * a clip starting at progress p begins p × (full transition length) after appear start.
 * Disappear clips continue from where a full appear clip with the same pacing ends.
 */
export function computeExportSpinTimeOffset(config: ExportSpinConfig): number {
  const full = exportFullTransitionSec(config);
  const start = Math.min(1, Math.max(0, config.startProgress));
  const appearOffset = config.action === 'disappear' ? full : 0;
  return appearOffset + start * full;
}

/**
 * Clockwise spin angle of an exported frame at clip time `timeSec` (frame / fps), using the
 * same closed-form function as the live preview.
 *  - 'continue': never stops.
 *  - 'stop': eases out from the appear-completion moment (clip time (1 − start) × full);
 *    disappear clips show the settled angle the preview has after the ease-out.
 */
export function computeExportSpinAngle(
  config: ExportSpinConfig,
  settings: Partial<MagicSettings>,
  timeSec: number,
): number {
  const profile = getCircleSpinProfile(settings);
  const clock = computeExportSpinTimeOffset(config) + Math.max(0, timeSec);
  if (settings.spinAfterAppear !== 'stop') return computeCircleSpinAngle(clock, profile);
  const full = exportFullTransitionSec(config);
  if (config.action === 'disappear') {
    return computeCircleSpinAngle(Number.MAX_VALUE, profile, full);
  }
  return computeCircleSpinAngle(clock, profile, full);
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

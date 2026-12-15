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
 * angular velocity follows eased ramps (ease in when starting, ease out when stopping) whose
 * curve shape is set by an ease strength, and the angle is its exact integral. Nothing is integrated frame by frame, so the live
 * preview and the exported frames give the same angle for the same time, at any frame rate.
 *
 * After the appear completes the spin either continues ('continue', default) or eases out so
 * that it comes to rest exactly at the appear-completion moment ('stop').
 *
 * 'stop' keeps a fixed total turn: speed × appear length. The time lost to easing is made up
 * by a slightly higher cruise speed, so changing ease lengths or strengths never changes how
 * far the circle turns or where it stops.
 */

/** Rotation speed limits (degrees per second). 0 = no spin at all. */
export const MAGIC_SPIN_SPEED_MIN_DEG = 0;
export const MAGIC_SPIN_SPEED_MAX_DEG = 180;
export const MAGIC_SPIN_SPEED_DEFAULT_DEG = 45;
/** Ease-in / ease-out duration limits (seconds). 0 = instant start / stop (constant speed). */
export const MAGIC_SPIN_EASE_MIN_SEC = 0;
export const MAGIC_SPIN_EASE_MAX_SEC = 3;
export const MAGIC_SPIN_EASE_DEFAULT_SEC = 0.8;
/**
 * Ease strength limits (curve shape of a ramp). 0 = linear ramp (constant acceleration),
 * 1 = smoothstep (default, the original curve), 2 = smootherstep, 3 = 7th-order smoothstep.
 * Values in between blend the neighbouring curves. Every curve covers exactly half the area
 * of the ramp, so the strength never changes the angle turned.
 */
export const MAGIC_SPIN_STRENGTH_MIN = 0;
export const MAGIC_SPIN_STRENGTH_MAX = 3;
export const MAGIC_SPIN_STRENGTH_DEFAULT = 1;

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

type SpinSettingKeys =
  | 'spinSpeedDegPerSec'
  | 'spinEaseInSec'
  | 'spinEaseOutSec'
  | 'spinEaseInStrength'
  | 'spinEaseOutStrength';

/** Spin settings; the strengths are optional so older saved settings keep working. */
export type MagicSpinSettings = Pick<
  MagicSettings,
  'spinSpeedDegPerSec' | 'spinEaseInSec' | 'spinEaseOutSec' | 'spinAfterAppear'
> &
  Partial<Pick<MagicSettings, 'spinEaseInStrength' | 'spinEaseOutStrength'>>;

export interface ClampedSpinSettings {
  speedDegPerSec: number;
  easeInSec: number;
  easeOutSec: number;
  easeInStrength: number;
  easeOutStrength: number;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Clamps the spin settings; missing values (older settings) fall back to the defaults. */
export function clampSpinSettings(
  s: Partial<Pick<MagicSettings, SpinSettingKeys>>,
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
    easeInStrength: clamp(
      finiteOr(s.spinEaseInStrength, MAGIC_SPIN_STRENGTH_DEFAULT),
      MAGIC_SPIN_STRENGTH_MIN,
      MAGIC_SPIN_STRENGTH_MAX,
    ),
    easeOutStrength: clamp(
      finiteOr(s.spinEaseOutStrength, MAGIC_SPIN_STRENGTH_DEFAULT),
      MAGIC_SPIN_STRENGTH_MIN,
      MAGIC_SPIN_STRENGTH_MAX,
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
 * The four base ease curves (velocity fraction over the ramp, x in [0, 1]) and their exact
 * integrals. Each is point-symmetric about (1/2, 1/2), so each integral is 1/2 at x = 1.
 */
const EASE_CURVES: ReadonlyArray<{ f: (x: number) => number; i: (x: number) => number }> = [
  // 0: linear
  { f: (x) => x, i: (x) => (x * x) / 2 },
  // 1: smoothstep 3x² − 2x³
  { f: (x) => x * x * (3 - 2 * x), i: (x) => x * x * x - (x * x * x * x) / 2 },
  // 2: smootherstep 6x⁵ − 15x⁴ + 10x³
  {
    f: (x) => x * x * x * (x * (6 * x - 15) + 10),
    i: (x) => x * x * x * x * (x * (x - 3) + 2.5),
  },
  // 3: 7th-order smoothstep −20x⁷ + 70x⁶ − 84x⁵ + 35x⁴
  {
    f: (x) => x * x * x * x * (x * (x * (-20 * x + 70) - 84) + 35),
    i: (x) => x * x * x * x * x * (x * (x * (-2.5 * x + 10) - 14) + 7),
  },
];

function strengthBlend(strength: number | undefined): { lo: number; w: number } {
  const s = clamp(
    finiteOr(strength, MAGIC_SPIN_STRENGTH_DEFAULT),
    MAGIC_SPIN_STRENGTH_MIN,
    MAGIC_SPIN_STRENGTH_MAX,
  );
  const lo = Math.min(EASE_CURVES.length - 2, Math.floor(s));
  return { lo, w: s - lo };
}

/** Velocity fraction (0 → 1) of a ramp at x in [0, 1] for an ease strength. */
export function spinEaseCurve(x: number, strength?: number): number {
  const t = Math.min(1, Math.max(0, x));
  const { lo, w } = strengthBlend(strength);
  const a = EASE_CURVES[lo].f(t);
  return w > 0 ? a + (EASE_CURVES[lo + 1].f(t) - a) * w : a;
}

/** ∫₀ˣ spinEaseCurve(u, strength) du; exactly 1/2 at x = 1 for every strength. */
export function spinEaseCurveIntegral(x: number, strength?: number): number {
  const t = Math.min(1, Math.max(0, x));
  const { lo, w } = strengthBlend(strength);
  const a = EASE_CURVES[lo].i(t);
  return w > 0 ? a + (EASE_CURVES[lo + 1].i(t) - a) * w : a;
}

/**
 * One velocity ramp of a spin track: from time `t0` the angular velocity moves from whatever
 * it is at `t0` to `targetVel` (rad/s) along the ease curve of `strength` (default 1 =
 * smoothstep) over `durSec`, then stays there. `durSec` = 0 changes the velocity instantly.
 */
export interface SpinSegment {
  t0: number;
  targetVel: number;
  durSec: number;
  strength?: number;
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
      angle: a0 + v0 * u + dv * seg.durSec * spinEaseCurveIntegral(x, seg.strength),
      velocity: v0 + dv * spinEaseCurve(x, seg.strength),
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
 * Total clockwise turn (radians) of a 'stop' spin over an appear of `appearDurationSec`:
 * speed × appear length, whatever the ease lengths and strengths.
 */
export function computeStopModeTotalAngle(
  spin: ClampedSpinSettings,
  appearDurationSec: number,
): number {
  return ((spin.speedDegPerSec * Math.PI) / 180) * Math.max(0, appearDurationSec);
}

/**
 * Cruise speed (rad/s) of a 'stop' spin started at rest at time 0: high enough to make up the
 * time lost while easing in and out, so the total turn is speed × appear length.
 * With no easing it is the set speed itself; it is at most twice the set speed.
 */
export function computeStopModeCruiseVelocity(
  spin: ClampedSpinSettings,
  appearDurationSec: number,
): number {
  const omega = (spin.speedDegPerSec * Math.PI) / 180;
  const d = Math.max(0, appearDurationSec);
  if (!(omega > 0) || !(d > 0)) return 0;
  const eases = computeStopModeEases(spin, d);
  return (omega * d) / (d - (eases.easeInSec + eases.easeOutSec) / 2);
}

/**
 * The spin of an appear started from the very beginning (time 0, angle 0, at rest):
 * ease in to the set speed; in 'stop' mode ease in to the cruise speed and ease out so it
 * rests exactly at the appear completion (D) after turning speed × D. Used by the live
 * preview and by every exported frame.
 */
export function createCanonicalSpinTrack(
  settings: MagicSpinSettings,
  appearDurationSec: number,
): SpinTrack {
  const spin = clampSpinSettings(settings);
  const omega = (spin.speedDegPerSec * Math.PI) / 180;
  const rest: SpinTrack = { startTime: 0, startAngle: 0, startVel: 0, segments: [] };
  if (!(omega > 0)) return rest;
  if (settings.spinAfterAppear === 'stop') {
    const d = Math.max(0, appearDurationSec);
    if (!(d > 0)) return rest;
    const eases = computeStopModeEases(spin, d);
    return {
      ...rest,
      segments: [
        {
          t0: 0,
          targetVel: computeStopModeCruiseVelocity(spin, d),
          durSec: eases.easeInSec,
          strength: spin.easeInStrength,
        },
        {
          t0: d - eases.easeOutSec,
          targetVel: 0,
          durSec: eases.easeOutSec,
          strength: spin.easeOutStrength,
        },
      ],
    };
  }
  return {
    ...rest,
    segments: [{ t0: 0, targetVel: omega, durSec: spin.easeInSec, strength: spin.easeInStrength }],
  };
}

/**
 * Re-plans the live spin from time `t` when a spin setting (speed, eases, strengths,
 * continue / stop, appear length) changes mid-animation. It starts from the exact current
 * angle and velocity, so the angle never jumps and the velocity changes smoothly:
 *  - 'stop' while the appear still runs: ramp to a cruise speed chosen so the circle still
 *    rests at the appear completion on the total turn (speed × appear length), when that is
 *    reachable turning clockwise.
 *  - 'stop' after the appear (or during a disappear): ease out from now.
 *  - 'continue': ramp to the new speed (ease-in curve when speeding up, ease-out when slowing).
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
  const rampTo = (target: number, durIn: number, durOut: number): SpinSegment =>
    target >= cur.velocity
      ? { t0: t, targetVel: target, durSec: durIn, strength: spin.easeInStrength }
      : { t0: t, targetVel: target, durSec: durOut, strength: spin.easeOutStrength };

  if (settings.spinAfterAppear === 'stop') {
    const d = Math.max(0, appearDurationSec);
    const appearRunning = runtime.action === 'appear' && runtime.status !== 'completed';
    const eases = computeStopModeEases(spin, d);
    const stopAt = d - eases.easeOutSec;
    if (appearRunning && t < stopAt && omega > 0) {
      const remainingAngle = computeStopModeTotalAngle(spin, d) - cur.angle;
      // Cruise c reached after a ramp of length r (clipped to fit before the stop ramp):
      // angle gained by D = v0·r/2 + c·(D − t − r/2 − To/2).
      const cruiseFor = (r: number) => {
        const denom = d - t - (r + eases.easeOutSec) / 2;
        return denom > 1e-9 ? Math.max(0, (remainingAngle - (cur.velocity * r) / 2) / denom) : 0;
      };
      const window = stopAt - t;
      const rIn = Math.min(eases.easeInSec, window);
      const rOut = Math.min(eases.easeOutSec, window);
      // Ease-in length/curve when speeding up, ease-out when slowing down.
      let cruise = cruiseFor(rIn);
      const slowing = cruise < cur.velocity;
      if (slowing) cruise = cruiseFor(rOut);
      const ramp: SpinSegment = slowing
        ? { t0: t, targetVel: cruise, durSec: rOut, strength: spin.easeOutStrength }
        : { t0: t, targetVel: cruise, durSec: rIn, strength: spin.easeInStrength };
      return {
        ...base,
        segments: [
          ramp,
          { t0: stopAt, targetVel: 0, durSec: eases.easeOutSec, strength: spin.easeOutStrength },
        ],
      };
    }
    return {
      ...base,
      segments: [{ t0: t, targetVel: 0, durSec: spin.easeOutSec, strength: spin.easeOutStrength }],
    };
  }
  return { ...base, segments: [rampTo(omega, spin.easeInSec, spin.easeOutSec)] };
}

export interface SpinVelocityProfile {
  /** Time span shown (seconds from appear start). */
  spanSec: number;
  /** Appear length (seconds). */
  appearSec: number;
  /** Samples of the angular velocity (deg/s) at evenly spaced times over spanSec. */
  samples: { t: number; degPerSec: number }[];
  /** Set speed (deg/s). */
  setDegPerSec: number;
  /** Highest speed reached (deg/s): the cruise speed in 'stop' mode. */
  peakDegPerSec: number;
  /** Ease lengths actually used (shortened in 'stop' mode when they don't fit). */
  easeInSec: number;
  easeOutSec: number;
  /** 'stop' only: total clockwise turn over the appear (deg); null in 'continue'. */
  totalDeg: number | null;
}

/** Velocity curve of the canonical spin, for the settings panel's graph. */
export function computeSpinVelocityProfile(
  settings: MagicSpinSettings,
  appearDurationSec: number,
  sampleCount = 96,
): SpinVelocityProfile {
  const spin = clampSpinSettings(settings);
  const d = Math.max(0, appearDurationSec);
  const stop = settings.spinAfterAppear === 'stop';
  const eases = stop
    ? computeStopModeEases(spin, d)
    : { easeInSec: spin.easeInSec, easeOutSec: spin.easeOutSec };
  const spanSec = stop ? d * 1.15 + 0.05 : Math.max(d, spin.easeInSec * 1.6, 1) * 1.15;
  const track = createCanonicalSpinTrack(settings, d);
  const samples: { t: number; degPerSec: number }[] = [];
  let peak = 0;
  for (let i = 0; i <= sampleCount; i++) {
    const t = (spanSec * i) / sampleCount;
    const degPerSec = (evaluateSpinTrack(track, t).velocity * 180) / Math.PI;
    peak = Math.max(peak, degPerSec);
    samples.push({ t, degPerSec });
  }
  if (stop) {
    peak = Math.max(peak, (computeStopModeCruiseVelocity(spin, d) * 180) / Math.PI);
  }
  return {
    spanSec,
    appearSec: d,
    samples,
    setDegPerSec: spin.speedDegPerSec,
    peakDegPerSec: peak,
    easeInSec: eases.easeInSec,
    easeOutSec: eases.easeOutSec,
    totalDeg: stop ? spin.speedDegPerSec * d : null,
  };
}

/** Identity of everything the spin plan depends on; a change triggers a re-plan. */
export function computeSpinPlanKey(
  settings: MagicSpinSettings,
  appearDurationSec: number,
): string {
  const spin = clampSpinSettings(settings);
  return `${settings.spinAfterAppear}|${spin.speedDegPerSec}|${spin.easeInSec}|${spin.easeOutSec}|${spin.easeInStrength}|${spin.easeOutStrength}|${appearDurationSec}`;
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

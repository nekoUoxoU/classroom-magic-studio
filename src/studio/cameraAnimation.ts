import {
  buildCandleSequencePlan,
  type CandleSequenceSettings,
} from './candleSequence';
import { CANDLE_COUNT } from './candles';
import { clamp, computeCameraPoseForMode } from './presets';
import { sanitizeRouteScene, type RouteScene } from './routeScene';
import { sparksFrom, type SparkSettings } from './sparkSettings';
import type { CameraPose } from './types';

/**
 * Camera animation (カメラアニメーション): a timeline in seconds with three tracks.
 *  - keys:  where the camera is and what it looks at, and how it travels to the next key
 *  - zooms: アップ / ルーズ, an optical zoom on top of the camera path
 *  - cues:  candles, magic circle, lightning, ... fired at a set time
 *
 * Everything here is pure: the pose at any time is a function of the time alone, so
 * scrubbing, preview and recording always show the same picture.
 */

export type Vec3 = [number, number, number];

export type CameraPathKind = 'smooth' | 'straight' | 'orbit' | 'cut';
export type CameraEasing =
  | 'auto'
  | 'linear'
  | 'easeInOut'
  | 'easeIn'
  | 'easeOut'
  | 'strongInOut'
  | 'strongIn'
  | 'strongOut';
export type OrbitDirection = 'short' | 'left' | 'right';

export interface CameraKey {
  id: string;
  /** Seconds from the start. */
  time: number;
  position: Vec3;
  target: Vec3;
  fov: number;
  /** How the camera travels from this key to the next one. */
  path: CameraPathKind;
  easing: CameraEasing;
  /** How strongly the easing works; see EASE_AMOUNT_MAX. Missing = 1. */
  easeAmount?: number;
  orbitDirection: OrbitDirection;
}

export interface ZoomMove {
  id: string;
  /** The zoom starts changing here and arrives at `zoom` after `duration` seconds. */
  time: number;
  duration: number;
  /** 1 = as framed by the camera keys, 2 = twice as close (アップ), 0.5 = half (ルーズ). */
  zoom: number;
  /** 'auto' starts and stops gently. */
  easing: CameraEasing;
  easeAmount?: number;
}

export type CueKind =
  | 'candlesIgnite'
  | 'candlesExtinguish'
  | 'magicAppear'
  | 'magicDisappear'
  | 'magicFlash'
  | 'thunder'
  | 'ceilingOn'
  | 'ceilingOff';

export interface AnimationCue {
  id: string;
  time: number;
  kind: CueKind;
  /** magicFlash: settings of this one burst. Missing = those of the magic tab. */
  sparks?: SparkSettings;
}

/** 'auto' picks what the first cue needs (first cue lights the candles -> start unlit). */
export type StartChoice = 'auto' | 'on' | 'off';

export interface AnimationStart {
  candles: StartChoice;
  circle: StartChoice;
  ceiling: StartChoice;
}

export interface CameraAnimation {
  id: string;
  name: string;
  duration: number;
  keys: CameraKey[];
  zooms: ZoomMove[];
  cues: AnimationCue[];
  start: AnimationStart;
  /** The look of the studio saved with the route, if any. */
  scene?: RouteScene;
}

export interface CameraSample {
  position: Vec3;
  target: Vec3;
  up: Vec3;
  /** Vertical field of view (deg), zoom included. */
  fov: number;
  /** The zoom part on its own. */
  zoom: number;
}

export const ANIMATION_MIN_SEC = 1;
export const ANIMATION_MAX_SEC = 300;
/** 0 = no easing (steady speed), 1 = the usual one, 2 = far more pronounced. */
/** Length of a new route (s). */
export const NEW_ANIMATION_SEC = 10;
export const EASE_AMOUNT_MAX = 2;
export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 6;
/** Two keys are never closer than this (s). */
export const KEY_MIN_GAP_SEC = 0.1;
/** Time added when a key is appended after the last one (s). */
export const APPEND_GAP_SEC = 3;

export const CUE_LABELS: Record<CueKind, { labelJa: string; shortJa: string; color: string }> = {
  candlesIgnite: { labelJa: '蝋燭をつける', shortJa: '蝋燭 点', color: '#ffb35c' },
  candlesExtinguish: { labelJa: '蝋燭を消す', shortJa: '蝋燭 消', color: '#a08c78' },
  magicAppear: { labelJa: '魔法陣が出現', shortJa: '陣 出現', color: '#ff7a45' },
  magicDisappear: { labelJa: '魔法陣が消滅', shortJa: '陣 消滅', color: '#b0604a' },
  magicFlash: { labelJa: '魔法陣の火花', shortJa: '火花', color: '#ffd166' },
  thunder: { labelJa: '雷を落とす', shortJa: '雷', color: '#9db8ff' },
  ceilingOn: { labelJa: '電気をつける', shortJa: '電気 点', color: '#e8f1ff' },
  ceilingOff: { labelJa: '電気を消す', shortJa: '電気 消', color: '#7d8798' },
};
export const CUE_KINDS = Object.keys(CUE_LABELS) as CueKind[];

export const PATH_LABELS: Record<CameraPathKind, string> = {
  smooth: 'なめらかな曲線',
  straight: 'まっすぐ',
  orbit: '被写体を回り込む',
  cut: 'カット（一瞬で切替）',
};
export const EASING_LABELS: Record<CameraEasing, string> = {
  auto: '自然につなぐ',
  linear: '一定の速さ',
  easeInOut: 'ゆっくり始めて止まる',
  easeIn: 'ゆっくり始める',
  easeOut: 'ゆっくり止まる',
  strongInOut: '溜めて一気に動き、止まる',
  strongIn: 'だんだん急加速',
  strongOut: '勢いよく入り、すっと止まる',
};
export const ORBIT_LABELS: Record<OrbitDirection, string> = {
  short: '近い方から',
  left: '左回り（反時計）',
  right: '右回り（時計）',
};

let idCounter = 0;
export function newAnimationId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ---------------------------------------------------------------- vectors

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, mul(sub(b, a), t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth01 = (x: number) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};

/** Camera offset from its target as distance, angle from straight up, and heading. */
function toSpherical(offset: Vec3): { r: number; polar: number; azimuth: number } {
  const r = Math.max(1e-6, len(offset));
  return {
    r,
    polar: Math.acos(clamp(offset[1] / r, -1, 1)),
    azimuth: Math.atan2(offset[0], offset[2]),
  };
}

/** Level (roll-free) "up" of the picture; well defined even looking straight down. */
function upFor(polar: number, azimuth: number): Vec3 {
  return [
    -Math.cos(polar) * Math.sin(azimuth),
    Math.sin(polar),
    -Math.cos(polar) * Math.cos(azimuth),
  ];
}

function upOf(position: Vec3, target: Vec3): Vec3 {
  const s = toSpherical(sub(position, target));
  return upFor(s.polar, s.azimuth);
}

// ---------------------------------------------------------------- camera path

/** Progress 0..1 along a segment, from its speed at both ends (0 = at rest, 1 = steady). */
function easedProgress(u: number, startSpeed: number, endSpeed: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return startSpeed * (u3 - 2 * u2 + u) + (3 * u2 - 2 * u3) + endSpeed * (u3 - u2);
}

const fromRest = (u: number, power: number) => u ** power;
const toRest = (u: number, power: number) => 1 - (1 - u) ** power;
const bothRest = (u: number, power: number) =>
  u < 0.5 ? (2 * u) ** power / 2 : 1 - (2 * (1 - u)) ** power / 2;

/** Progress 0..1 at u for an easing that does not depend on the moves beside it. */
function easeProgress(easing: CameraEasing, u: number, amount = 1): number {
  if (easing === 'linear') return u;
  let usual: number;
  let pronounced: number;
  switch (easing) {
    case 'strongIn':
      [usual, pronounced] = [fromRest(u, 4), fromRest(u, 10)];
      break;
    case 'strongOut':
      [usual, pronounced] = [toRest(u, 4), toRest(u, 10)];
      break;
    case 'strongInOut':
      [usual, pronounced] = [bothRest(u, 4), bothRest(u, 10)];
      break;
    case 'easeIn':
      [usual, pronounced] = [easedProgress(u, 0, 1), fromRest(u, 4)];
      break;
    case 'easeOut':
      [usual, pronounced] = [easedProgress(u, 1, 0), toRest(u, 4)];
      break;
    default:
      [usual, pronounced] = [easedProgress(u, 0, 0), bothRest(u, 4)];
  }
  return amount <= 1 ? lerp(u, usual, amount) : lerp(usual, pronounced, amount - 1);
}

const amountOf = (k: { easeAmount?: number }) => k.easeAmount ?? 1;
/** What is left of the full speed where 'auto' starts or stops (0 = from a standstill). */
const speedAtRest = (k: { easeAmount?: number }) => 1 - Math.min(1, amountOf(k));

/**
 * Velocity (per second) through a key for a curve with an easing of its own: the time-weighted
 * average of the two neighbouring segments, limited so the curve never swings past a key. Zero
 * next to a standstill or a cut, and at the ends of the animation.
 */
function curveVelocity(keys: CameraKey[], i: number, pick: (k: CameraKey) => Vec3): Vec3 {
  const prev = keys[i - 1];
  const next = keys[i + 1];
  if (!prev || !next || prev.path === 'cut' || keys[i].path === 'cut') return [0, 0, 0];
  const h0 = next && prev ? keys[i].time - prev.time : 0;
  const h1 = next.time - keys[i].time;
  const d0 = mul(sub(pick(keys[i]), pick(prev)), 1 / h0);
  const d1 = mul(sub(pick(next), pick(keys[i])), 1 / h1);
  const v = mul(add(mul(d0, h1), mul(d1, h0)), 1 / (h0 + h1));
  const limit = 2 * Math.min(len(d0), len(d1));
  const l = len(v);
  return l > limit ? mul(v, l > 0 ? limit / l : 0) : v;
}

/** Easings that go through a key without stopping; such moves in a row are one movement. */
const flows = (k: CameraKey) => k.easing === 'auto' || k.easing === 'linear';

/** The camera stands still just before (`side` -1) or after (1) key i. */
function restsBeside(keys: CameraKey[], i: number, side: -1 | 1): boolean {
  const from = keys[side < 0 ? i - 1 : i];
  const to = keys[side < 0 ? i : i + 1];
  if (!from || !to || from.path === 'cut' || isSameFraming(from, to)) return true;
  return side < 0
    ? ['easeInOut', 'easeOut', 'strongInOut', 'strongOut'].includes(from.easing)
    : ['easeInOut', 'easeIn', 'strongInOut', 'strongIn'].includes(from.easing);
}

/** First and last key of the movement that segment i is part of: same path, never stopping. */
function movementOf(keys: CameraKey[], i: number): [number, number] {
  const joins = (n: number) =>
    keys[n].path === keys[i].path && flows(keys[n]) && !isSameFraming(keys[n], keys[n + 1]);
  let from = i;
  let to = i + 1;
  while (from > 0 && joins(from - 1)) from--;
  while (to < keys.length - 1 && joins(to)) to++;
  return [from, to];
}

/**
 * Speeds at the knots of a curve through `values` whose speed and acceleration both change
 * without a jump (cubic spline). `start` / `end`: the speed there; null leaves it free.
 */
function splineSpeeds(
  times: number[],
  values: number[],
  start: number | null,
  end: number | null,
): number[] {
  const n = times.length - 1;
  const h = (i: number) => times[i + 1] - times[i];
  const slope = (i: number) => (values[i + 1] - values[i]) / h(i);
  // Tridiagonal system, solved from the first row down and back up.
  const upper: number[] = [];
  const right: number[] = [];
  for (let i = 0; i <= n; i++) {
    let row: [number, number, number, number];
    if (i === 0) row = start === null ? [0, 2, 1, 3 * slope(0)] : [0, 1, 0, start];
    else if (i === n) row = end === null ? [1, 2, 0, 3 * slope(n - 1)] : [0, 1, 0, end];
    else {
      const before = h(i - 1);
      const after = h(i);
      row = [after, 2 * (before + after), before, 3 * (after * slope(i - 1) + before * slope(i))];
    }
    const [low, middle, high, value] = row;
    const pivot = middle - low * (upper[i - 1] ?? 0);
    upper.push(high / pivot);
    right.push((value - low * (right[i - 1] ?? 0)) / pivot);
  }
  for (let i = n - 1; i >= 0; i--) right[i] -= upper[i] * right[i + 1];
  return right;
}

/** `splineSpeeds` with ends given as a speed, as left free, or as a share of the free speed. */
type CurveEnd = { speed: number } | { share: number };
const FREE: CurveEnd = { share: 1 };
function curveSpeeds(times: number[], values: number[], start: CurveEnd, end: CurveEnd): number[] {
  const free = splineSpeeds(times, values, null, null);
  const speed = (e: CurveEnd, own: number) =>
    'speed' in e ? e.speed : e.share === 1 ? null : e.share * own;
  return splineSpeeds(times, values, speed(start, free[0]), speed(end, free[free.length - 1]));
}

/** Keeps the curve from swinging past a value or running backwards between two knots. */
function limitSpeeds(times: number[], values: number[], speeds: number[]): number[] {
  return speeds.map((speed, i) => {
    const slopes = [i - 1, i]
      .filter((k) => k >= 0 && k < times.length - 1)
      .map((k) => (values[k + 1] - values[k]) / (times[k + 1] - times[k]));
    if (slopes.some((d) => d * speed <= 0)) return 0;
    return Math.sign(speed) * Math.min(Math.abs(speed), ...slopes.map((d) => 3 * Math.abs(d)));
  });
}

const hermiteValue = (p0: number, p1: number, m0: number, m1: number, u: number, span: number) =>
  hermite([p0, 0, 0], [p1, 0, 0], [m0 * span, 0, 0], [m1 * span, 0, 0], u)[0];

/** Camera on its way round the subject, as distance, tilt and heading. */
function orbitPose(target: Vec3, r: number, polar: number, azimuth: number, fov: number) {
  const flat = r * Math.sin(polar);
  return {
    position: add(target, [flat * Math.sin(azimuth), r * Math.cos(polar), flat * Math.cos(azimuth)]),
    target,
    up: upFor(polar, azimuth),
    fov,
  };
}

/** Several orbit moves in a row (keys from..to) as one turn, without a jolt at the keys between. */
function sampleOrbitMovement(keys: CameraKey[], from: number, to: number, time: number) {
  const run = keys.slice(from, to + 1);
  const times = run.map((k) => k.time);
  const spheres = run.map((k) => toSpherical(sub(k.position, k.target)));
  const headings = [spheres[0].azimuth];
  for (let i = 1; i < run.length; i++) {
    headings.push(
      headings[i - 1] +
        orbitTurn(spheres[i - 1].azimuth, spheres[i].azimuth, run[i - 1].orbitDirection),
    );
  }
  const endAt = (n: number, side: -1 | 1, move: CameraKey): CurveEnd =>
    move.easing === 'auto' && restsBeside(keys, n, side) ? { share: speedAtRest(move) } : FREE;
  const start = endAt(from, -1, run[0]);
  const end = endAt(to, 1, run[run.length - 2]);
  let i = 0;
  while (times[i + 1] <= time) i++;
  const span = times[i + 1] - times[i];
  const at = (values: number[]) => {
    const speeds = limitSpeeds(times, values, curveSpeeds(times, values, start, end));
    const u = (time - times[i]) / span;
    return hermiteValue(values[i], values[i + 1], speeds[i], speeds[i + 1], u, span);
  };
  return orbitPose(
    [0, 1, 2].map((c) => at(run.map((k) => k.target[c]))) as Vec3,
    at(spheres.map((s) => s.r)),
    at(spheres.map((s) => s.polar)),
    at(headings),
    at(run.map((k) => k.fov)),
  );
}

/** Velocity at key i of the orbit or straight move beside it; a curve there takes it over. */
function neighbourVelocity(
  keys: CameraKey[],
  i: number,
  side: -1 | 1,
  pick: (k: CameraKey) => Vec3,
): Vec3 {
  const from = keys[side < 0 ? i - 1 : i];
  const to = keys[side < 0 ? i : i + 1];
  if (from.path !== 'orbit' || !flows(from)) {
    return mul(sub(pick(to), pick(from)), 1 / (to.time - from.time));
  }
  const step = Math.min(1e-3, (to.time - from.time) / 10);
  const near = sampleOrbitMovement(
    keys,
    ...movementOf(keys, side < 0 ? i - 1 : i),
    keys[i].time + side * step,
  );
  // `pick` only reads the position or the target.
  return mul(sub(pick({ ...keys[i], ...near }), pick(keys[i])), side / step);
}

/** Position or target on a curve through keys from..to, for a time in segment i. */
function sampleCurve(
  keys: CameraKey[],
  [from, to]: [number, number],
  i: number,
  time: number,
  pick: (k: CameraKey) => Vec3,
): Vec3 {
  const run = keys.slice(from, to + 1);
  const times = run.map((k) => k.time);
  const points = run.map(pick);
  const endAt = (n: number, side: -1 | 1, move: CameraKey) => {
    if (restsBeside(keys, n, side)) {
      const end = move.easing === 'auto' ? { share: speedAtRest(move) } : FREE;
      return () => end;
    }
    const velocity = neighbourVelocity(keys, n, side, pick);
    return (axis: number): CurveEnd => ({ speed: velocity[axis] });
  };
  const start = endAt(from, -1, run[0]);
  const end = endAt(to, 1, run[run.length - 2]);
  const perAxis = [0, 1, 2].map((c) =>
    curveSpeeds(times, points.map((p) => p[c]), start(c), end(c)),
  );
  const speed = (n: number): Vec3 => {
    const v: Vec3 = [perAxis[0][n], perAxis[1][n], perAxis[2][n]];
    const slowest = Math.min(
      ...[n - 1, n]
        .filter((k) => k >= 0 && k < run.length - 1)
        .map((k) => len(sub(points[k + 1], points[k])) / (times[k + 1] - times[k])),
    );
    return len(v) > 2 * slowest ? mul(v, (2 * slowest) / len(v)) : v;
  };
  const n = i - from;
  const span = times[n + 1] - times[n];
  const u = (time - times[n]) / span;
  return hermite(points[n], points[n + 1], mul(speed(n), span), mul(speed(n + 1), span), u);
}

/** Progress on a straight move that goes over into the straight moves beside it at one speed. */
function straightProgress(keys: CameraKey[], i: number, u: number): number {
  const pace = (n: number) =>
    (len(sub(keys[n + 1].position, keys[n].position)) + len(sub(keys[n + 1].target, keys[n].target))) /
    (keys[n + 1].time - keys[n].time);
  const own = pace(i);
  const edge = (n: number, side: -1 | 1) => {
    if (restsBeside(keys, n, side)) return keys[i].easing === 'auto' ? speedAtRest(keys[i]) : 1;
    const other = side < 0 ? n - 1 : n;
    if (keys[other].path !== 'straight' || !flows(keys[other]) || own < 1e-6) return 1;
    return Math.min((own + pace(other)) / 2, 2.5 * own, 2.5 * pace(other)) / own;
  };
  return easedProgress(u, edge(i, -1), edge(i + 1, 1));
}

function hermite(p0: Vec3, p1: Vec3, m0: Vec3, m1: Vec3, u: number): Vec3 {
  const u2 = u * u;
  const u3 = u2 * u;
  return add(
    add(mul(p0, 2 * u3 - 3 * u2 + 1), mul(m0, u3 - 2 * u2 + u)),
    add(mul(p1, 3 * u2 - 2 * u3), mul(m1, u3 - u2)),
  );
}

const TAU = Math.PI * 2;
/** Turn from heading a to b. 'right' = clockwise and 'left' = counter-clockwise seen from above. */
export function orbitTurn(a: number, b: number, direction: OrbitDirection): number {
  const d = ((((b - a) % TAU) + TAU) % TAU); // 0..2π, counter-clockwise seen from above
  const nearlyNone = d < 0.02 || d > TAU - 0.02;
  if (direction === 'left') return nearlyNone ? TAU + (d > Math.PI ? d - TAU : d) : d;
  if (direction === 'right') return nearlyNone ? -TAU + (d > Math.PI ? d - TAU : d) : d - TAU;
  return d > Math.PI ? d - TAU : d;
}

/** Two keys in a row with the same framing hold the picture still between them. */
export function isSameFraming(a: CameraKey, b: CameraKey): boolean {
  if (a.path === 'orbit' && a.orbitDirection !== 'short') return false; // a full turn
  return (
    len(sub(a.position, b.position)) < 1e-3 &&
    len(sub(a.target, b.target)) < 1e-3 &&
    Math.abs(a.fov - b.fov) < 0.01
  );
}

/** The amount changes something on the move from key i: 'auto' only eases where the camera rests. */
export function easeAmountMatters(keys: CameraKey[], i: number): boolean {
  const a = keys[i];
  const b = keys[i + 1];
  if (!b || a.path === 'cut' || a.easing === 'linear' || isSameFraming(a, b)) return false;
  return a.easing !== 'auto' || restsBeside(keys, i, -1) || restsBeside(keys, i + 1, 1);
}

/** Camera path at `time` without the zoom track. Null when there is no key yet. */
export function samplePath(
  animation: Pick<CameraAnimation, 'keys'>,
  time: number,
): Omit<CameraSample, 'zoom'> | null {
  const keys = animation.keys;
  if (keys.length === 0) return null;
  const still = (k: CameraKey) => ({
    position: k.position,
    target: k.target,
    up: upOf(k.position, k.target),
    fov: k.fov,
  });
  if (time <= keys[0].time) return still(keys[0]);
  const lastKey = keys[keys.length - 1];
  if (time >= lastKey.time) return still(lastKey);

  let i = 0;
  while (keys[i + 1].time <= time) i++;
  const a = keys[i];
  const b = keys[i + 1];
  if (a.path === 'cut') return still(a);

  const span = b.time - a.time;
  let u = (time - a.time) / span;
  if (isSameFraming(a, b)) return still(a);
  const startsStill = a.easing === 'auto' && restsBeside(keys, i, -1);
  const stops = a.easing === 'auto' && restsBeside(keys, i + 1, 1);
  if (amountOf(a) > 1 && (startsStill || stops)) {
    // Lingers at the standstill; where the camera moves on, the speed stays as it is.
    u = lerp(u, easedProgress(u, startsStill ? 0 : 1, stops ? 0 : 1), amountOf(a) - 1);
    time = a.time + u * span;
    if (time >= b.time) return still(b); // rounding, just before the end
  }
  const flowing = flows(a);
  if (a.path === 'orbit' && flowing) return sampleOrbitMovement(keys, ...movementOf(keys, i), time);

  const p = !flowing
    ? easeProgress(a.easing, u, amountOf(a))
    : a.path === 'straight'
      ? straightProgress(keys, i, u)
      : easedProgress(
          u,
          startsStill ? speedAtRest(a) : 1,
          stops ? speedAtRest(a) : 1,
        );
  const fov = lerp(a.fov, b.fov, p);

  if (a.path === 'orbit') {
    const from = toSpherical(sub(a.position, a.target));
    const to = toSpherical(sub(b.position, b.target));
    return orbitPose(
      mix(a.target, b.target, p),
      lerp(from.r, to.r, p),
      lerp(from.polar, to.polar, p),
      from.azimuth + orbitTurn(from.azimuth, to.azimuth, a.orbitDirection) * p,
      fov,
    );
  }

  let position: Vec3;
  let target: Vec3;
  if (a.path === 'smooth' && flowing) {
    const movement = movementOf(keys, i);
    position = sampleCurve(keys, movement, i, time, (k) => k.position);
    target = sampleCurve(keys, movement, i, time, (k) => k.target);
  } else if (a.path === 'smooth') {
    const first = i === 0 || keys[i - 1].path === 'cut' || isSameFraming(keys[i - 1], a);
    const last = i + 1 === keys.length - 1 || b.path === 'cut' || isSameFraming(b, keys[i + 2]);
    const curve = (pick: (k: CameraKey) => Vec3): Vec3 => {
      const line = mul(sub(pick(b), pick(a)), 1 / span);
      const m0 = first ? line : curveVelocity(keys, i, pick);
      const m1 = last ? line : curveVelocity(keys, i + 1, pick);
      return hermite(pick(a), pick(b), mul(m0, span), mul(m1, span), p);
    };
    position = curve((k) => k.position);
    target = curve((k) => k.target);
  } else {
    position = mix(a.position, b.position, p);
    target = mix(a.target, b.target, p);
  }

  // Looking (almost) straight down, the level "up" spins quickly; there the picture turns
  // steadily from one key's orientation to the other's instead.
  const offset = sub(position, target);
  const steep = Math.abs(offset[1]) / Math.max(1e-6, len(offset));
  const level = upOf(position, target);
  const steady = mix(upOf(a.position, a.target), upOf(b.position, b.target), smooth01(u));
  const blend = smooth01((steep - 0.8) / 0.17);
  const up = mix(level, steady, blend);
  return { position, target, up: len(up) > 1e-3 ? mul(up, 1 / len(up)) : level, fov };
}

/** Zoom factor at `time`: each move starts from wherever the zoom is at that moment. */
export function sampleZoom(zooms: ZoomMove[], time: number): number {
  let value = 0; // log2 of the zoom, so アップ and ルーズ change at an even pace
  for (let i = 0; i < zooms.length; i++) {
    const z = zooms[i];
    if (time < z.time) break;
    const until = Math.min(time, zooms[i + 1]?.time ?? Number.POSITIVE_INFINITY);
    const u = z.duration > 0 ? (until - z.time) / z.duration : 1;
    value = lerp(value, Math.log2(z.zoom), easeProgress(z.easing, clamp(u, 0, 1), amountOf(z)));
  }
  return Math.pow(2, value);
}

export function applyZoomToFov(fov: number, zoom: number): number {
  const half = Math.tan((fov * Math.PI) / 360) / zoom;
  return clamp((Math.atan(half) * 360) / Math.PI, 2, 120);
}

export function sampleCamera(animation: CameraAnimation, time: number): CameraSample | null {
  const path = samplePath(animation, time);
  if (!path) return null;
  const zoom = sampleZoom(animation.zooms, time);
  return { ...path, zoom, fov: applyZoomToFov(path.fov, zoom) };
}

// ---------------------------------------------------------------- cues

export type CueAction =
  | { type: 'candle'; index: number; lit: boolean }
  | { type: 'magicBurn'; action: 'appear' | 'disappear' }
  | { type: 'magicFlash'; sparks?: SparkSettings }
  | { type: 'thunder' }
  | { type: 'ceiling'; on: boolean };

export interface TimedAction {
  id: string;
  time: number;
  action: CueAction;
}

/** Small seeded random generator (mulberry32), so every playback is identical. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** One cue as the actions it causes. Candles use the order and intervals of the CANDLES tab. */
export function expandCue(cue: AnimationCue, candles: CandleSequenceSettings): TimedAction[] {
  const one = (action: CueAction): TimedAction[] => [{ id: cue.id, time: cue.time, action }];
  switch (cue.kind) {
    case 'candlesIgnite':
    case 'candlesExtinguish': {
      const plan = buildCandleSequencePlan(
        {
          ...candles,
          action: cue.kind === 'candlesIgnite' ? 'ignite' : 'extinguish',
          initialDelaySec: 0,
        },
        { candleCount: CANDLE_COUNT, rng: seededRandom(hashString(cue.id)) },
      );
      return plan.steps.map((s) => ({
        id: `${cue.id}:${s.stepIndex}`,
        time: cue.time + s.triggerAtMs / 1000,
        action: { type: 'candle', index: s.candleIndex, lit: s.targetLit },
      }));
    }
    case 'magicAppear':
      return one({ type: 'magicBurn', action: 'appear' });
    case 'magicDisappear':
      return one({ type: 'magicBurn', action: 'disappear' });
    case 'magicFlash':
      return one({ type: 'magicFlash', ...(cue.sparks && { sparks: cue.sparks }) });
    case 'thunder':
      return one({ type: 'thunder' });
    case 'ceilingOn':
      return one({ type: 'ceiling', on: true });
    case 'ceilingOff':
      return one({ type: 'ceiling', on: false });
  }
}

export function expandCues(cues: AnimationCue[], candles: CandleSequenceSettings): TimedAction[] {
  return cues.flatMap((c) => expandCue(c, candles)).sort((a, b) => a.time - b.time);
}

/** What the scene looks like at 0 s; null = as it is in the studio right now. */
export interface ResolvedStart {
  candlesLit: boolean | null;
  circleShown: boolean | null;
  /** The route itself says so: then it also counts while the circle is switched off in its tab. */
  circleChosen: boolean;
  ceilingOn: boolean | null;
}

export function resolveStart(animation: Pick<CameraAnimation, 'cues' | 'start'>): ResolvedStart {
  const pick = (choice: StartChoice, on: CueKind, off: CueKind): boolean | null => {
    if (choice !== 'auto') return choice === 'on';
    const first = animation.cues.find((c) => c.kind === on || c.kind === off);
    return first ? first.kind === off : null;
  };
  const { start } = animation;
  return {
    candlesLit: pick(start.candles, 'candlesIgnite', 'candlesExtinguish'),
    circleShown: pick(start.circle, 'magicAppear', 'magicDisappear'),
    circleChosen: start.circle !== 'auto',
    ceilingOn: pick(start.ceiling, 'ceilingOn', 'ceilingOff'),
  };
}

// ---------------------------------------------------------------- editing

const round = (v: number, digits: number) => Number(v.toFixed(digits));
/** Times are kept in hundredths of a second. */
export const roundTime = (t: number) => round(t, 2);

const byTime = (a: { time: number }, b: { time: number }) => a.time - b.time;

/** Sorts the tracks and keeps every value in range; the length grows to fit the last key. */
export function normalizeAnimation(a: CameraAnimation): CameraAnimation {
  const keys = a.keys
    .map((k) => ({ ...k, time: roundTime(clamp(k.time, 0, ANIMATION_MAX_SEC)) }))
    .sort(byTime);
  for (let i = 1; i < keys.length; i++) {
    if (keys[i].time < keys[i - 1].time + KEY_MIN_GAP_SEC) {
      keys[i].time = roundTime(keys[i - 1].time + KEY_MIN_GAP_SEC);
    }
  }
  const lastKey = keys.length > 0 ? keys[keys.length - 1].time : 0;
  const duration = roundTime(
    Math.max(clamp(a.duration, ANIMATION_MIN_SEC, ANIMATION_MAX_SEC), lastKey),
  );
  return {
    ...a,
    duration,
    keys,
    zooms: a.zooms
      .map((z) => ({
        ...z,
        time: roundTime(clamp(z.time, 0, duration)),
        duration: roundTime(clamp(z.duration, 0, 60)),
        zoom: clamp(z.zoom, ZOOM_MIN, ZOOM_MAX),
      }))
      .sort(byTime),
    cues: a.cues.map((c) => ({ ...c, time: roundTime(clamp(c.time, 0, duration)) })).sort(byTime),
  };
}

export function createAnimation(name: string): CameraAnimation {
  return {
    id: newAnimationId('anim'),
    name,
    duration: NEW_ANIMATION_SEC,
    keys: [],
    zooms: [],
    cues: [],
    start: { candles: 'auto', circle: 'auto', ceiling: 'auto' },
  };
}

export function createKey(pose: CameraPose, time: number): CameraKey {
  const v = (p: Vec3): Vec3 => [round(p[0], 4), round(p[1], 4), round(p[2], 4)];
  return {
    id: newAnimationId('key'),
    time,
    position: v(pose.position),
    target: v(pose.target),
    fov: pose.fov,
    path: 'smooth',
    easing: 'auto',
    orbitDirection: 'short',
  };
}

export type KeyFraming = Pick<CameraKey, 'position' | 'target' | 'fov'>;

/** How far the camera may go (m from the middle of the room, and height); as in the live view. */
const ROOM_LIMITS = { x: 4.6, z: 6, yMin: 0.26, yMax: 3 };
/** Closer than this to what it looks at, the camera has no direction left (m). */
const MIN_REACH = 0.15;

const intoRoom = ([x, y, z]: Vec3): Vec3 => [
  clamp(x, -ROOM_LIMITS.x, ROOM_LIMITS.x),
  clamp(y, ROOM_LIMITS.yMin, ROOM_LIMITS.yMax),
  clamp(z, -ROOM_LIMITS.z, ROOM_LIMITS.z),
];

export const keyDistance = (key: KeyFraming) => len(sub(key.position, key.target));

/** The camera moved along its line of sight; it stops at the walls, so the angle stays. */
export function moveKeyToDistance(key: KeyFraming, distance: number): Vec3 {
  const direction = mul(sub(key.position, key.target), 1 / Math.max(1e-6, keyDistance(key)));
  let reach = distance;
  const limits: Vec3 = [ROOM_LIMITS.x, 0, ROOM_LIMITS.z];
  direction.forEach((d, i) => {
    if (Math.abs(d) < 1e-6) return;
    const wall = i === 1 ? (d > 0 ? ROOM_LIMITS.yMax : ROOM_LIMITS.yMin) : Math.sign(d) * limits[i];
    reach = Math.min(reach, Math.max(MIN_REACH, (wall - key.target[i]) / d));
  });
  return add(key.target, mul(direction, Math.max(MIN_REACH, reach)));
}

/**
 * Gives a key another framing. A picture that is held still (two equal keys joined by a straight
 * line) moves as one, so the camera does not start to drift there.
 */
export function reframeKey(
  animation: CameraAnimation,
  id: string,
  change: Partial<KeyFraming>,
): CameraAnimation {
  const { keys } = animation;
  const at = keys.findIndex((k) => k.id === id);
  if (at < 0) return animation;
  const held = (i: number) => keys[i].path === 'straight' && isSameFraming(keys[i], keys[i + 1]);
  let first = at;
  let last = at;
  while (first > 0 && held(first - 1)) first--;
  while (last < keys.length - 1 && held(last)) last++;
  const v = (p: Vec3): Vec3 => [round(p[0], 4), round(p[1], 4), round(p[2], 4)];
  const framing: KeyFraming = {
    position: v(intoRoom(change.position ?? keys[at].position)),
    target: v(change.target ?? keys[at].target),
    fov: clamp(change.fov ?? keys[at].fov, 10, 100),
  };
  if (keyDistance(framing) < MIN_REACH) return animation;
  return {
    ...animation,
    keys: keys.map((k, i) => (i >= first && i <= last ? { ...k, ...framing } : k)),
  };
}

/** The heading change (rad) of an orbit from a to b; + = counter-clockwise seen from above. */
export function turnBetween(a: CameraKey, b: CameraKey, direction: OrbitDirection): number {
  const heading = (k: CameraKey) => toSpherical(sub(k.position, k.target)).azimuth;
  return orbitTurn(heading(a), heading(b), direction);
}

const BACKWARDS: Partial<Record<CameraEasing, CameraEasing>> = {
  easeIn: 'easeOut',
  easeOut: 'easeIn',
  strongIn: 'strongOut',
  strongOut: 'strongIn',
};
const OTHER_WAY: Record<OrbitDirection, OrbitDirection> = { short: 'short', left: 'right', right: 'left' };

type Move = Pick<CameraKey, 'path' | 'easing' | 'easeAmount' | 'orbitDirection'>;
const moveOf = ({ path, easing, easeAmount, orbitDirection }: CameraKey): Move => ({
  path,
  easing,
  ...easeAmountFrom(easeAmount),
  orbitDirection,
});

/** The move from keys[from] to keys[to] that stays closest to the way the route takes between them. */
function moveAlongRoute(keys: CameraKey[], from: number, to: number): Move {
  const back = from > to;
  const [first, last] = back ? [to, from] : [from, to];
  const steps = keys.slice(first, last);
  const easings = steps.map((k) => (back ? (BACKWARDS[k.easing] ?? k.easing) : k.easing));
  const easing = easings.every((e) => e === easings[0]) ? easings[0] : 'auto';
  const paths = new Set(steps.map((k) => k.path));
  const path: CameraPathKind = paths.has('cut') ? 'cut' : paths.size === 1 ? steps[0].path : 'smooth';
  let orbitDirection: OrbitDirection = 'short';
  if (path === 'orbit') {
    if (steps.length === 1) {
      orbitDirection = back ? OTHER_WAY[steps[0].orbitDirection] : steps[0].orbitDirection;
    } else {
      const turn = steps.reduce((sum, k, i) => sum + turnBetween(k, keys[first + i + 1], k.orbitDirection), 0);
      const shortWay = turnBetween(keys[first], keys[last], 'short');
      const anyWay = steps.every((k) => k.orbitDirection === 'short') && Math.abs(turn - shortWay) < 1e-6;
      // Back where it began: 'left' or 'right' would add a full circle.
      if (!anyWay && Math.abs(turn) > 0.02) orbitDirection = turn > 0 !== back ? 'left' : 'right';
    }
  }
  const easeAmount = steps.every((k) => k.easeAmount === steps[0].easeAmount) ? steps[0].easeAmount : 1;
  return { path, easing, ...easeAmountFrom(easeAmount ?? 1), orbitDirection };
}

/** Keys as they are passed: a picture that is held still (two or more equal keys) is one stop. */
function stopsOf(keys: CameraKey[]): number[][] {
  const stops: number[][] = [];
  keys.forEach((k, i) => {
    if (i > 0 && keys[i - 1].path !== 'cut' && isSameFraming(keys[i - 1], k)) stops[stops.length - 1].push(i);
    else stops.push([i]);
  });
  return stops;
}

/**
 * Puts key `id` in the place of key `placeOf`, or one place earlier / later. Framings stay, and
 * between two keys the camera keeps to the way it took before (backwards where needed). The time
 * for each move stays in its place, so the total length and the effects do not shift.
 */
export function moveKeyInOrder(
  animation: CameraAnimation,
  id: string,
  place: 'earlier' | 'later' | { placeOf: string },
): CameraAnimation {
  const { keys } = animation;
  const stops = stopsOf(keys);
  const stopOf = (key: string) => stops.findIndex((s) => s.some((i) => keys[i].id === key));
  const from = stopOf(id);
  const to = place === 'earlier' ? from - 1 : place === 'later' ? from + 1 : stopOf(place.placeOf);
  if (from < 0 || to < 0 || to >= stops.length || from === to) return animation;
  const order = [...stops];
  order.splice(to, 0, ...order.splice(from, 1));

  const moved: CameraKey[] = [];
  let time = keys[0].time;
  order.forEach((stop, n) => {
    const start = keys[stop[0]].time;
    const end = stop[stop.length - 1];
    for (const i of stop) moved.push({ ...keys[i], time: roundTime(time + keys[i].time - start) });
    time += keys[end].time - start;
    if (n === order.length - 1) return;
    const { easeAmount: _old, ...key } = moved[moved.length - 1];
    moved[moved.length - 1] = { ...key, ...moveAlongRoute(keys, end, order[n + 1][0]) };
    const before = stops[n];
    time += keys[stops[n + 1][0]].time - keys[before[before.length - 1]].time;
  });
  return normalizeAnimation({ ...animation, keys: moved });
}

export type MergePlace = 'first' | 'middle' | 'second';

/**
 * Makes one key out of key `id` and the one after it: with the framing of either, or the one the
 * camera has halfway between them. The start and the stop keep their time, and the camera keeps
 * to the way it took before.
 */
export function mergeWithNext(animation: CameraAnimation, id: string, place: MergePlace): CameraAnimation {
  const { keys } = animation;
  const i = keys.findIndex((k) => k.id === id);
  if (i < 0 || i === keys.length - 1) return animation;
  const [a, b] = [keys[i], keys[i + 1]];
  const halfway = (a.time + b.time) / 2;
  const { position, target, fov } =
    place === 'first' ? a : place === 'second' ? b : samplePath(animation, halfway)!;
  const time =
    i === 0 ? a.time : i + 1 === keys.length - 1 || place === 'second' ? b.time : place === 'first' ? a.time : halfway;

  // A move that now covers the stretch between the two follows it; a cut between them just goes.
  const covers = a.path !== 'cut';
  const leave: Move = covers && place === 'first' && keys[i + 2] ? moveAlongRoute(keys, i, i + 2) : moveOf(b);
  const merged: CameraKey = { ...createKey({ position, target, fov }, time), id: a.id, ...leave };
  const before = keys.slice(0, i);
  if (covers && place === 'second' && i > 0) {
    const { easeAmount: _old, ...key } = keys[i - 1];
    before[i - 1] = { ...key, ...moveAlongRoute(keys, i - 1, i + 1) };
  }
  return normalizeAnimation({ ...animation, keys: [...before, merged, ...keys.slice(i + 2)] });
}

/**
 * Where a newly registered framing goes: at the playhead, or a few seconds after the last key
 * when the playhead already sits on a key (so "frame, add, frame, add" just works).
 */
export function timeForNewKey(animation: CameraAnimation, playhead: number): number {
  const { keys } = animation;
  if (keys.length === 0) return 0;
  const taken = keys.some((k) => Math.abs(k.time - playhead) < KEY_MIN_GAP_SEC);
  return taken
    ? roundTime(Math.min(ANIMATION_MAX_SEC, keys[keys.length - 1].time + APPEND_GAP_SEC))
    : roundTime(clamp(playhead, 0, ANIMATION_MAX_SEC));
}

/** Ready-made example: wide shot, move in on the desk, circle around it, end from above. */
export function createSampleAnimation(ritualOffset: { x: number; z: number }): CameraAnimation {
  const pose = (mode: 'free' | 'angle' | 'closeup' | 'overhead') =>
    computeCameraPoseForMode(mode, 40, ritualOffset);
  const angle = pose('angle');
  const swing: CameraPose = {
    ...angle,
    position: [
      2 * angle.target[0] - angle.position[0],
      angle.position[1] - 0.35,
      angle.position[2] + 0.1,
    ],
  };
  const key = (p: CameraPose, time: number, patch: Partial<CameraKey> = {}) => ({
    ...createKey(p, time),
    ...patch,
  });
  const cue = (kind: CueKind, time: number): AnimationCue => ({ id: newAnimationId('cue'), kind, time });
  return normalizeAnimation({
    ...createAnimation('見本：儀式のはじまり'),
    duration: 16,
    keys: [
      key(pose('free'), 0),
      key(angle, 5, { path: 'orbit' }),
      key(swing, 10),
      key(pose('overhead'), 14),
    ],
    zooms: [
      { id: newAnimationId('zoom'), time: 6, duration: 2, zoom: 1.5, easing: 'auto' },
      { id: newAnimationId('zoom'), time: 10, duration: 2.5, zoom: 1, easing: 'auto' },
    ],
    cues: [
      cue('candlesIgnite', 1.5),
      cue('magicAppear', 6),
      cue('thunder', 9.5),
      cue('magicFlash', 14),
    ],
  });
}

// ---------------------------------------------------------------- storage

export const ANIMATIONS_STORAGE_KEY = 'classroom-studio-camera-animations-v1';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNum);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
const records = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [];

/** Only written down where it is not the usual one. */
export const easeAmountFrom = (v: unknown): { easeAmount?: number } =>
  isNum(v) && v !== 1 ? { easeAmount: clamp(v, 0, EASE_AMOUNT_MAX) } : {};

/** Reads saved data; broken entries are dropped instead of breaking the app. */
export function sanitizeAnimation(raw: unknown): CameraAnimation | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = (x: Record<string, unknown>, prefix: string) =>
    typeof x.id === 'string' ? x.id : newAnimationId(prefix);
  const start = (r.start ?? {}) as Record<string, unknown>;
  const choice = (v: unknown) => oneOf<StartChoice>(v, ['auto', 'on', 'off'], 'auto');
  const scene = sanitizeRouteScene(r.scene);
  return normalizeAnimation({
    id: id(r, 'anim'),
    name: typeof r.name === 'string' && r.name.trim() ? r.name.slice(0, 40) : 'カメラアニメーション',
    duration: isNum(r.duration) ? r.duration : 10,
    keys: records(r.keys)
      .filter((k) => isNum(k.time) && isVec(k.position) && isVec(k.target))
      .map((k) => ({
        id: id(k, 'key'),
        time: k.time as number,
        position: k.position as Vec3,
        target: k.target as Vec3,
        fov: isNum(k.fov) ? clamp(k.fov, 10, 100) : 40,
        path: oneOf(k.path, Object.keys(PATH_LABELS) as CameraPathKind[], 'smooth'),
        easing: oneOf(k.easing, Object.keys(EASING_LABELS) as CameraEasing[], 'auto'),
        ...easeAmountFrom(k.easeAmount),
        orbitDirection: oneOf(k.orbitDirection, Object.keys(ORBIT_LABELS) as OrbitDirection[], 'short'),
      })),
    zooms: records(r.zooms)
      .filter((z) => isNum(z.time) && isNum(z.zoom))
      .map((z) => ({
        id: id(z, 'zoom'),
        time: z.time as number,
        duration: isNum(z.duration) ? z.duration : 1.5,
        zoom: z.zoom as number,
        easing: oneOf(z.easing, Object.keys(EASING_LABELS) as CameraEasing[], 'auto'),
        ...easeAmountFrom(z.easeAmount),
      })),
    cues: records(r.cues)
      .filter((c) => isNum(c.time) && CUE_KINDS.includes(c.kind as CueKind))
      .map((c) => ({
        id: id(c, 'cue'),
        time: c.time as number,
        kind: c.kind as CueKind,
        ...(c.kind === 'magicFlash' && sparksFrom(c.sparks)),
      })),
    start: {
      candles: choice(start.candles),
      circle: choice(start.circle),
      ceiling: choice(start.ceiling),
    },
    ...(scene && { scene }),
  });
}

/** Marks a copied text as camera routes of this app. */
const ROUTES_TEXT_KIND = 'classroom-studio-camera-routes';

/** Routes as text to paste elsewhere: complete, but without ids and needless digits. */
export function routesToText(animations: CameraAnimation[]): string {
  const routes = animations.map(({ scene, ...route }) => ({
    ...JSON.parse(
      JSON.stringify(route, (name, value) =>
        name === 'id' ? undefined : typeof value === 'number' ? Math.round(value * 1000) / 1000 : value,
      ),
    ),
    scene, // as it is: small numbers and the ids of posters count here
  }));
  return JSON.stringify({ kind: ROUTES_TEXT_KIND, version: 1, routes });
}

/** Reads such a text, also with other words around it. Empty when it holds no route. */
export function routesFromText(text: string): CameraAnimation[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    return [];
  }
  const { kind, routes } = raw as Record<string, unknown>;
  if (kind !== ROUTES_TEXT_KIND) return [];
  return records(routes)
    .map((route) =>
      // New ids: the same text may be read in twice.
      sanitizeAnimation({
        ...JSON.parse(JSON.stringify(route, (name, v) => (name === 'id' ? undefined : v))),
        scene: route.scene,
      }),
    )
    .filter((a): a is CameraAnimation => a !== null && a.keys.length > 0);
}

export function loadAnimations(): CameraAnimation[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(ANIMATIONS_STORAGE_KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.map(sanitizeAnimation).filter((a): a is CameraAnimation => a !== null)
      : [];
  } catch {
    return [];
  }
}

const OPEN_ROUTE_STORAGE_KEY = 'classroom-studio-camera-open-route-v1';

export function loadOpenRouteId(): string | null {
  try {
    return window.localStorage.getItem(OPEN_ROUTE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveOpenRouteId(id: string): void {
  try {
    window.localStorage.setItem(OPEN_ROUTE_STORAGE_KEY, id);
  } catch {
    // The first route opens next time.
  }
}

/** False when the browser refused to store them. */
export function saveAnimations(animations: CameraAnimation[]): boolean {
  try {
    window.localStorage.setItem(ANIMATIONS_STORAGE_KEY, JSON.stringify(animations));
    return true;
  } catch {
    return false;
  }
}

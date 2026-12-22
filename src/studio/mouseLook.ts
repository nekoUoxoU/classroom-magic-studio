/** Pure maths for the mouse-look mode (look with the mouse, walk with the keyboard). */

export interface LookAngles {
  /** Heading of the view direction around the vertical axis (rad, atan2(x, z)). */
  yaw: number;
  /** Angle of the view direction from straight up (rad): 0 = up, PI = down. */
  polar: number;
}

type Vec3 = [number, number, number];

export interface Bounds3 {
  min: Vec3;
  max: Vec3;
}

/** Radians per mouse pixel at a 60° field of view; narrower lenses turn more slowly. */
const LOOK_RAD_PER_PX = 0.0022;
/** Some browsers report rare, huge jumps while the pointer is locked; cap one event. */
const MAX_EVENT_PX = 250;
/** A right press that moves less than this (px) is a click, more is a pan drag. */
export const LOOK_CLICK_SLOP_PX = 5;
/** Shortest distance (m) from the camera to the orbit target after looking around. */
export const LOOK_MIN_TARGET_DISTANCE = 0.3;
// Straight down is a singularity for the orbit camera; stay just short of it.
const MAX_LOOK_POLAR = Math.PI - 0.005;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function anglesFromDirection([x, y, z]: Vec3): LookAngles {
  const len = Math.hypot(x, y, z) || 1;
  return { yaw: Math.atan2(x, z), polar: Math.acos(clamp(y / len, -1, 1)) };
}

export function directionFromAngles({ yaw, polar }: LookAngles): Vec3 {
  const s = Math.sin(polar);
  return [s * Math.sin(yaw), Math.cos(polar), s * Math.cos(yaw)];
}

/** Mouse right looks right, mouse up looks up. `minPolar` limits how far up one can look. */
export function applyLookDelta(
  angles: LookAngles,
  dxPx: number,
  dyPx: number,
  fovDeg: number,
  minPolar: number,
): LookAngles {
  const k = LOOK_RAD_PER_PX * (fovDeg / 60);
  return {
    yaw: angles.yaw - clamp(dxPx, -MAX_EVENT_PX, MAX_EVENT_PX) * k,
    polar: clamp(
      angles.polar + clamp(dyPx, -MAX_EVENT_PX, MAX_EVENT_PX) * k,
      minPolar,
      MAX_LOOK_POLAR,
    ),
  };
}

/**
 * How far in front of the camera to put the orbit target: `preferred`, shortened so the
 * target stays inside `bounds`, but never less than LOOK_MIN_TARGET_DISTANCE.
 */
export function lookTargetDistance(
  origin: Vec3,
  dir: Vec3,
  preferred: number,
  bounds: Bounds3,
): number {
  let d = preferred;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-6) continue;
    const edge = dir[i] > 0 ? bounds.max[i] : bounds.min[i];
    d = Math.min(d, (edge - origin[i]) / dir[i]);
  }
  return Math.max(d, LOOK_MIN_TARGET_DISTANCE);
}

export type MoveAction = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down' | 'fast';

/** By physical key, so it also works with a Japanese IME switched on. */
export const MOVE_KEYS: Readonly<Record<string, MoveAction>> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyE: 'up',
  KeyQ: 'down',
  ShiftLeft: 'fast',
  ShiftRight: 'fast',
};

const WALK_SPEED = 1.6; // m/s
const FAST_FACTOR = 2.2;

/** Wanted velocity (m/s). Forward follows the heading only, so looking down keeps the height. */
export function walkVelocity(yaw: number, actions: ReadonlySet<MoveAction>): Vec3 {
  const axis = (plus: MoveAction, minus: MoveAction) =>
    Number(actions.has(plus)) - Number(actions.has(minus));
  const f = axis('forward', 'back');
  const r = axis('right', 'left');
  const u = axis('up', 'down');
  const len = Math.hypot(f, r, u);
  if (len === 0) return [0, 0, 0];
  const k = (WALK_SPEED * (actions.has('fast') ? FAST_FACTOR : 1)) / len;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return [(f * sin - r * cos) * k, u * k, (f * cos + r * sin) * k];
}

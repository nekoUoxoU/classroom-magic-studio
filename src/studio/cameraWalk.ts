import { clamp } from './presets';
import type { Vec3 } from './cameraAnimation';

/** Walking keys held: x = right (D) minus left (A), z = forward (W) minus back (S). */
export interface WalkInput {
  x: -1 | 0 | 1;
  z: -1 | 0 | 1;
  /** Shift held. */
  fast: boolean;
}

export const NO_WALK: WalkInput = { x: 0, z: 0, fast: false };

const WALK_M_PER_SEC = 1.5;
const FAST_M_PER_SEC = 4;

/** Where the camera may go when walking, and where the point it looks at has to stay (± m). */
const CAMERA_ROOM = { x: 4.6, z: 6.05 };
const TARGET_ROOM = { x: 4.5, yMin: 0.1, yMax: 2.9, z: 6.2 };
/** The point looked at stays at least this far ahead of the camera (m). */
const MIN_AHEAD = 0.3;

/**
 * Wanted velocity (m/s) over the floor. `right` is the camera's right-hand direction: level in
 * every view, so W is "up in the picture" even when looking straight down.
 */
export function walkVelocity(input: WalkInput, right: { x: number; z: number }): { x: number; z: number } {
  const length = Math.hypot(right.x, right.z);
  if ((input.x === 0 && input.z === 0) || length < 1e-6) return { x: 0, z: 0 };
  const rx = right.x / length;
  const rz = right.z / length;
  const speed = (input.fast ? FAST_M_PER_SEC : WALK_M_PER_SEC) / Math.hypot(input.x, input.z);
  return { x: (rx * input.x + rz * input.z) * speed, z: (rz * input.x - rx * input.z) * speed };
}

/** How far along the view the looked-at point can be without leaving the room; at most `wanted`. */
function reachInRoom(position: Vec3, direction: Vec3, wanted: number): number {
  const low = [-TARGET_ROOM.x, TARGET_ROOM.yMin, -TARGET_ROOM.z];
  const high = [TARGET_ROOM.x, TARGET_ROOM.yMax, TARGET_ROOM.z];
  let reach = wanted;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(direction[k]) < 1e-9) continue;
    reach = Math.min(reach, ((direction[k] > 0 ? high[k] : low[k]) - position[k]) / direction[k]);
  }
  return reach;
}

/**
 * Moves the camera and the point it looks at together over the floor, so the view keeps its
 * direction. At a wall the camera slides along it; the looked-at point comes closer instead of
 * going through the wall.
 */
export function walk(
  position: Vec3,
  target: Vec3,
  step: { x: number; z: number },
): { position: Vec3; target: Vec3 } {
  const offset: Vec3 = [target[0] - position[0], target[1] - position[1], target[2] - position[2]];
  const distance = Math.max(1e-6, Math.hypot(...offset));
  const direction: Vec3 = [offset[0] / distance, offset[1] / distance, offset[2] / distance];
  const next: Vec3 = [...position];
  for (const [axis, by, limit] of [
    [0, step.x, CAMERA_ROOM.x],
    [2, step.z, CAMERA_ROOM.z],
  ] as const) {
    const to = clamp(next[axis] + by, Math.min(-limit, next[axis]), Math.max(limit, next[axis]));
    const moved: Vec3 = [...next];
    moved[axis] = to;
    const inward = Math.abs(to) < Math.abs(next[axis]);
    if (inward || reachInRoom(moved, direction, distance) >= Math.min(MIN_AHEAD, distance)) {
      next[axis] = to;
    }
  }
  const ahead = Math.max(Math.min(MIN_AHEAD, distance), reachInRoom(next, direction, distance));
  return {
    position: next,
    target: [
      next[0] + direction[0] * ahead,
      next[1] + direction[1] * ahead,
      next[2] + direction[2] * ahead,
    ],
  };
}

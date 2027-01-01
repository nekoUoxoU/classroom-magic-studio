/**
 * Where things stand in the shrine scene (metres). The shrine's floor is y = 0 at z = 0 and the
 * stone steps go down towards +z. No three.js here, so the shapes can be tested on their own.
 */
export type Vec3 = [number, number, number];

/** The opening view. Everything that frames the picture is placed from this pose. */
export const HOME = {
  position: [0, -2.72, 10.6] as Vec3,
  target: [0, -2.1, 2.6] as Vec3,
  fov: 50,
};

/** Slope at which the bright opening behind the shrine stands over the opening view. */
export const OPENING = 0.42;

/** Repeatable random numbers: the forest is the same on every visit. */
export type Rnd = () => number;
export function seeded(seed: number): Rnd {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Step {
  /** Height of the tread, its front edge, and half its width. */
  y: number;
  front: number;
  half: number;
  rise: number;
}

/** From the shrine's platform down to the path, about 40 degrees steep. Lower steps are bigger. */
export const STEPS: Step[] = (() => {
  const steps: Step[] = [];
  let y = 0;
  let front = 0.75;
  for (let i = 0; i < 11; i++) {
    const rise = 0.285 + i * 0.011;
    steps.push({ y, front, half: 0.92 + i * 0.105, rise });
    y -= rise;
    front += 0.39 + i * 0.006;
  }
  return steps;
})();

export const FOOT = STEPS[STEPS.length - 1];
const PATH_Y = FOOT.y - FOOT.rise;

/** Height of the middle of the way: the platform, the steps, the path below. */
export function wayHeight(z: number): number {
  for (const s of STEPS) if (z <= s.front) return s.y;
  return PATH_Y - (z - FOOT.front) * 0.05;
}

function wayHalfWidth(z: number): number {
  const t = Math.min(1, Math.max(0, (z - STEPS[0].front) / (FOOT.front - STEPS[0].front)));
  return STEPS[0].half + t * (FOOT.half - STEPS[0].half);
}

/** The hillside without the steps themselves: a hollow for them, banks on both sides. */
export function groundHeight(x: number, z: number): number {
  const slope =
    z < 0.6
      ? -0.12 - smooth(-2, -9, z) * 0.9
      : z < FOOT.front
        ? -0.12 + ((PATH_Y + 0.12) * (z - 0.6)) / (FOOT.front - 0.6)
        : PATH_Y - (z - FOOT.front) * 0.05;
  const out = Math.max(0, Math.abs(x) - wayHalfWidth(z));
  const bank = 1.5 * (1 - Math.exp(-out * 0.55)) * (z < 0 ? 1 - smooth(0, -5, z) * 0.7 : 1);
  const bumps = Math.sin(x * 1.7 + z * 0.6) * Math.cos(z * 1.3 - x * 0.4) * 0.12;
  return slope + bank + bumps * Math.min(1, out);
}

/** What one stands on: a step in the middle, the hillside beside it. */
export function surfaceHeight(x: number, z: number): number {
  const onWay = z > -1.6 && Math.abs(x) < wayHalfWidth(z);
  return onWay ? Math.max(wayHeight(z), groundHeight(x, z)) : groundHeight(x, z);
}

const ROOM = { x: 5.5, back: -4.5, front: 13.5, top: 7 };
const EYE_CLEARANCE = 0.35;

/** Keeps the camera inside the part of the forest that was built, and out of the ground. */
export function keepInForest(p: Vec3): Vec3 {
  const x = Math.min(ROOM.x, Math.max(-ROOM.x, p[0]));
  const z = Math.min(ROOM.front, Math.max(ROOM.back, p[2]));
  return [x, Math.min(ROOM.top, Math.max(surfaceHeight(x, z) + EYE_CLEARANCE, p[1])), z];
}

/** Vertical field of view: the reference is a tall picture, so narrow phones look a bit wider. */
export function fovFor(aspect: number): number {
  const half = Math.max(Math.tan((HOME.fov * Math.PI) / 360), 0.27 / aspect);
  return (Math.atan(half) * 360) / Math.PI;
}

/** The point `distance` m ahead that shows at (u, v) of the opening view; v runs down 0..1 and
 *  u is measured from the middle in picture heights, so it does not depend on the window. */
export function fromPicture(u: number, v: number, distance: number): Vec3 {
  const [px, py, pz] = HOME.position;
  const dy = HOME.target[1] - py;
  const dz = HOME.target[2] - pz;
  const len = Math.hypot(dy, dz);
  const fy = dy / len;
  const fz = dz / len;
  const tan = 2 * Math.tan((HOME.fov * Math.PI) / 360);
  const right = u * tan * distance;
  const up = (0.5 - v) * tan * distance;
  // Looking along (0, fy, fz) with fz < 0, the picture's up is (0, -fz, fy).
  return [px + right, py + fy * distance - fz * up, pz + fz * distance + fy * up];
}

/** Like fromPicture, but on whatever surface shows there. */
export function onSurface(u: number, v: number, lift: number): Vec3 | null {
  for (let d = 3; d < 16; d += 0.04) {
    const p = fromPicture(u, v, d);
    if (p[1] < surfaceHeight(p[0], p[2]) + lift) return p;
  }
  return null;
}

/** How wide a fern frond is for its length; its texture is drawn stretched by as much. */
export const FROND_WIDTH = 0.42;

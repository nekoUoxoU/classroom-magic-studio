import { CLASSROOM_DIMENSIONS } from './presets';
import { REAR_EQUIPMENT_RECTS } from './schoolProps';

/** Width of a wall pillar along the wall (z). */
export const WALL_PILLAR_WIDTH = 0.34;
/**
 * How far a pillar stands out from the wall surface into the room. Limited on the window side
 * by the curtain track (x = -4.78) running in front of the wall.
 */
export const WALL_PILLAR_PROTRUSION = 0.11;
/** Depth the pillar is let into the wall so it reads as connected (no visible seam). */
export const WALL_PILLAR_EMBED = 0.01;
/**
 * Protrusion of the lower part of the corridor-side rear pillar, which sits behind the
 * cleaning locker (locker reaches x = +4.85, wall surface is +4.90).
 */
export const WALL_PILLAR_LOCKER_PROTRUSION = 0.04;
/** Clearance kept above the cleaning locker before the pillar returns to full depth. */
export const WALL_PILLAR_LOCKER_HEADROOM = 0.04;

export type WallPillarSide = 'window' | 'corridor';

/** One axis-aligned box of a pillar, in classroom world coordinates (metres). */
export interface WallPillarSegment {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  zMin: number;
  zMax: number;
}

export interface WallPillarSpec {
  id: string;
  side: WallPillarSide;
  /** Centre of the pillar along the wall. */
  z: number;
  segments: WallPillarSegment[];
}

/**
 * Three pillars per long wall (window side x = -4.9, corridor side x = +4.9): one in each
 * corner and one in the middle, evenly spaced, from floor to ceiling.
 */
export function computeWallPillarSpecs(): WallPillarSpec[] {
  const { height, depth, windowWallX, corridorWallX } = CLASSROOM_DIMENSIONS;
  const halfD = depth / 2;
  const endZ = halfD - WALL_PILLAR_WIDTH / 2;
  const zs = [-endZ, 0, endZ];

  const locker = REAR_EQUIPMENT_RECTS.cleaningLocker;
  const lockerTop = locker.y + locker.height / 2;

  const specs: WallPillarSpec[] = [];
  for (const side of ['window', 'corridor'] as const) {
    const wallX = side === 'window' ? windowWallX : corridorWallX;
    const inward = side === 'window' ? 1 : -1;
    const xRange = (protrusion: number) => {
      const back = wallX - inward * WALL_PILLAR_EMBED;
      const front = wallX + inward * protrusion;
      return { xMin: Math.min(back, front), xMax: Math.max(back, front) };
    };

    zs.forEach((z, idx) => {
      const zMin = z - WALL_PILLAR_WIDTH / 2;
      const zMax = z + WALL_PILLAR_WIDTH / 2;
      const behindLocker =
        side === 'corridor' && zMax > locker.zMin && zMin < locker.zMax;

      const segments: WallPillarSegment[] = behindLocker
        ? [
            {
              ...xRange(WALL_PILLAR_LOCKER_PROTRUSION),
              yMin: 0,
              yMax: lockerTop + WALL_PILLAR_LOCKER_HEADROOM,
              zMin,
              zMax,
            },
            {
              ...xRange(WALL_PILLAR_PROTRUSION),
              yMin: lockerTop + WALL_PILLAR_LOCKER_HEADROOM,
              yMax: height,
              zMin,
              zMax,
            },
          ]
        : [{ ...xRange(WALL_PILLAR_PROTRUSION), yMin: 0, yMax: height, zMin, zMax }];

      specs.push({ id: `${side}-${idx}`, side, z, segments });
    });
  }
  return specs;
}

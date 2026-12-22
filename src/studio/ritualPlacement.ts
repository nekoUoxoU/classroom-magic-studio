import { RITUAL_DESK_POS, clamp } from './presets';
import type { SceneSettings } from './types';

/**
 * Ritual set placement: the ritual desk, its paper / magic circle / candles and the ritual
 * chair move together as one set, offset from their home spot in the desk grid.
 *
 * The range is limited so the set never overlaps the neighbouring student desks and chairs
 * (column spacing 1.40 m, row spacing 1.30 m).
 */
export const RITUAL_OFFSET_LIMIT_X = 0.5; // metres, left / right (towards window / corridor)
export const RITUAL_OFFSET_LIMIT_Z = 0.4; // metres, front / back (towards chalkboard / rear)

/** Ritual chair position relative to the ritual desk (unchanged from the original layout). */
export const RITUAL_CHAIR_LOCAL_POS = { x: 0.04, z: 0.44 } as const;
export const RITUAL_CHAIR_ROTATION_Y = -0.14;

export interface RitualOffset {
  x: number;
  z: number;
}

export const ZERO_RITUAL_OFFSET: RitualOffset = { x: 0, z: 0 };

function sanitizeAxis(value: number | undefined, limit: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return clamp(value, -limit, limit);
}

/** Clamps a ritual set offset; missing or invalid values (settings from older versions) are 0. */
export function clampRitualOffset(x: number | undefined, z: number | undefined): RitualOffset {
  return {
    x: sanitizeAxis(x, RITUAL_OFFSET_LIMIT_X),
    z: sanitizeAxis(z, RITUAL_OFFSET_LIMIT_Z),
  };
}

export function getRitualOffset(
  scene: Pick<SceneSettings, 'ritualOffsetX' | 'ritualOffsetZ'>,
): RitualOffset {
  return clampRitualOffset(scene.ritualOffsetX, scene.ritualOffsetZ);
}

/** World position (floor level) of the ritual desk for an offset. */
export function computeRitualDeskWorldPos(offset: RitualOffset): [number, number, number] {
  return [RITUAL_DESK_POS.x + offset.x, 0, RITUAL_DESK_POS.z + offset.z];
}

/** World position (floor level) of the ritual chair for an offset; it keeps its place at the desk. */
export function computeRitualChairWorldPos(offset: RitualOffset): [number, number, number] {
  return [
    RITUAL_DESK_POS.x + RITUAL_CHAIR_LOCAL_POS.x + offset.x,
    0,
    RITUAL_DESK_POS.z + RITUAL_CHAIR_LOCAL_POS.z + offset.z,
  ];
}

export function isRitualOffsetZero(offset: RitualOffset): boolean {
  return offset.x === 0 && offset.z === 0;
}

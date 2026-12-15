import {
  CLASSROOM_DESK_COLUMNS,
  CLASSROOM_DESK_ROWS,
  RITUAL_DESK_POS,
  computeStudentDeskPose,
} from './presets';
import { getRitualOffset, type RitualOffset } from './ritualPlacement';
import type { RitualPropsDeskChoice, SceneSettings } from './types';

/**
 * Ritual props (paper / magic circle + 4 candles) moved on their own onto a neighbouring
 * desk. No desk or chair moves: the props group is re-parented onto the chosen desk, so it
 * sits on that desk's top with exactly the same layout, height and orientation it has on
 * the ritual desk (and follows that desk's small fixed shift / tilt).
 *
 * Independent of the ritual set offset (desk + props + chair moved together, see
 * ritualPlacement.ts): that offset moves the props only while they are on the ritual desk.
 */

export const RITUAL_PROPS_DESK_CHOICES: readonly RitualPropsDeskChoice[] = [
  'ritual',
  'front',
  'back',
  'window',
  'corridor',
];

export const RITUAL_PROPS_DESK_LABELS: Record<RitualPropsDeskChoice, string> = {
  ritual: '儀式机',
  front: '前（黒板側）',
  back: '後ろ',
  window: '窓側',
  corridor: '廊下側',
};

function indexOfClosest(values: readonly number[], v: number): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) {
    if (Math.abs(values[i] - v) < Math.abs(values[best] - v)) best = i;
  }
  return best;
}

/** Grid cell (column from the windows, row from the chalkboard) of the ritual desk. */
export const RITUAL_DESK_GRID_CELL = {
  col: indexOfClosest(CLASSROOM_DESK_COLUMNS, RITUAL_DESK_POS.x),
  row: indexOfClosest(CLASSROOM_DESK_ROWS, RITUAL_DESK_POS.z),
} as const;

const NEIGHBOUR_STEP: Record<Exclude<RitualPropsDeskChoice, 'ritual'>, { dc: number; dr: number }> = {
  front: { dc: 0, dr: -1 }, // towards the chalkboard (smaller z)
  back: { dc: 0, dr: 1 },
  window: { dc: -1, dr: 0 }, // windows are on the -x wall
  corridor: { dc: 1, dr: 0 },
};

/** Grid cell of the neighbouring desk in a direction, or null when there is none. */
export function getNeighbourDeskCell(
  choice: Exclude<RitualPropsDeskChoice, 'ritual'>,
): { col: number; row: number } | null {
  const step = NEIGHBOUR_STEP[choice];
  const col = RITUAL_DESK_GRID_CELL.col + step.dc;
  const row = RITUAL_DESK_GRID_CELL.row + step.dr;
  if (col < 0 || col >= CLASSROOM_DESK_COLUMNS.length) return null;
  if (row < 0 || row >= CLASSROOM_DESK_ROWS.length) return null;
  return { col, row };
}

/** Valid choice for a stored value; anything unknown (or a missing neighbour) is 'ritual'. */
export function sanitizeRitualPropsDesk(value: unknown): RitualPropsDeskChoice {
  if (typeof value !== 'string') return 'ritual';
  if (!(RITUAL_PROPS_DESK_CHOICES as readonly string[]).includes(value)) return 'ritual';
  const choice = value as RitualPropsDeskChoice;
  if (choice !== 'ritual' && getNeighbourDeskCell(choice) === null) return 'ritual';
  return choice;
}

export function getRitualPropsDesk(
  scene: Pick<SceneSettings, 'ritualPropsDesk'>,
): RitualPropsDeskChoice {
  return sanitizeRitualPropsDesk(scene.ritualPropsDesk);
}

/** Grid cell the props sit on: null = the ritual desk (wherever the ritual set offset puts it). */
export function getRitualPropsDeskCell(
  scene: Pick<SceneSettings, 'ritualPropsDesk'>,
): { col: number; row: number } | null {
  const choice = getRitualPropsDesk(scene);
  return choice === 'ritual' ? null : getNeighbourDeskCell(choice);
}

/**
 * Floor position (x, z) of the desk the props sit on: the framing point of the fixed
 * camera modes. On the ritual desk it is exactly the ritual desk position with its offset.
 */
export function computeRitualPropsDeskFloorPos(
  scene: Pick<SceneSettings, 'ritualPropsDesk' | 'ritualOffsetX' | 'ritualOffsetZ'>,
): { x: number; z: number } {
  const cell = getRitualPropsDeskCell(scene);
  if (!cell) {
    const offset = getRitualOffset(scene);
    return { x: RITUAL_DESK_POS.x + offset.x, z: RITUAL_DESK_POS.z + offset.z };
  }
  const pose = computeStudentDeskPose(cell.col, cell.row);
  return { x: pose.x, z: pose.z };
}

/**
 * Offset to pass to computeCameraPoseForMode so the fixed camera modes frame the desk the
 * props sit on. Equals the ritual set offset while the props are on the ritual desk, so the
 * framing there is unchanged.
 */
export function computeRitualFramingOffset(
  scene: Pick<SceneSettings, 'ritualPropsDesk' | 'ritualOffsetX' | 'ritualOffsetZ'>,
): RitualOffset {
  if (!getRitualPropsDeskCell(scene)) return getRitualOffset(scene);
  const pos = computeRitualPropsDeskFloorPos(scene);
  return { x: pos.x - RITUAL_DESK_POS.x, z: pos.z - RITUAL_DESK_POS.z };
}

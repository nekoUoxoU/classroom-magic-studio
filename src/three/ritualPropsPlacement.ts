import type * as THREE from 'three';
import {
  type RitualOffset,
  ZERO_RITUAL_OFFSET,
  computeRitualChairWorldPos,
  computeRitualDeskWorldPos,
  getRitualOffset,
} from '../studio/ritualPlacement';
import {
  RITUAL_PROPS_DESK_CHOICES,
  getNeighbourDeskCell,
  getRitualPropsDeskCell,
} from '../studio/ritualProps';
import type { SceneSettings } from '../studio/types';

/** The parts of the classroom rig the ritual props placement works on. */
export interface RitualPropsPlacementRig {
  ritualDeskGroup: THREE.Object3D;
  ritualChairGroup: THREE.Object3D;
  ritualPropsMount: THREE.Object3D;
  otherDesksGroup: THREE.Object3D;
  getDeskHolder: (col: number, row: number) => THREE.Object3D | null;
  getChairHolder: (col: number, row: number) => THREE.Object3D | null;
}

export type RitualPropsPlacementScene = Pick<
  SceneSettings,
  'ritualPropsDesk' | 'showOtherDesks' | 'showRitualChair' | 'showRitualProps'
>;

/**
 * Puts the ritual props mount (paper / magic circle + candles) on the chosen desk and sets
 * which desks and chairs are shown. Moves no desk or chair. Returns which desk the props
 * are on: 'ritual' or 'col,row'.
 *
 * Placement: the mount is re-parented with Object3D.add, NOT attach. attach would keep its
 * world transform (leaving the props floating where they were); add keeps its local
 * transform (identity), so the props keep their desk-top-relative layout, height and
 * orientation and land on the new desk's top, including that desk's own small shift / tilt.
 * On the ritual desk the hierarchy is exactly the original one (ritualDeskGroup > mount >
 * props), so the ritual set offset still carries the props along.
 *
 * Visibility, decided from where the props currently are (the "set desk"):
 *  - Show other desks on: every desk is shown, as before.
 *  - Show other desks off: only the set desk and its chair are shown. With the props on a
 *    neighbouring desk the (now empty) ritual desk and ritual chair are hidden.
 *  - "Show ritual chair" applies to the chair of the set desk, so it follows the props.
 *  - "Show ritual props" only toggles the mount: placement, hierarchy and the burn / spin
 *    progress are untouched, and the props reappear where they are placed.
 */
export function placeRitualProps(
  rig: RitualPropsPlacementRig,
  scene: RitualPropsPlacementScene,
): string {
  const cell = getRitualPropsDeskCell(scene);
  const holder = cell ? rig.getDeskHolder(cell.col, cell.row) : null;
  const onNeighbour = holder !== null;
  const parent = holder ?? rig.ritualDeskGroup;
  if (rig.ritualPropsMount.parent !== parent) {
    parent.add(rig.ritualPropsMount);
  }
  rig.ritualPropsMount.visible = scene.showRitualProps !== false;

  const showOthers = scene.showOtherDesks;
  const showSetChair = scene.showRitualChair;
  const setChair = onNeighbour && cell ? rig.getChairHolder(cell.col, cell.row) : null;

  // The ritual desk and chair: the set desk / chair when the props are on them; otherwise
  // an ordinary desk and chair, shown with the other desks.
  rig.ritualDeskGroup.visible = onNeighbour ? showOthers : true;
  rig.ritualChairGroup.visible = onNeighbour ? showOthers : showSetChair;

  const others = rig.otherDesksGroup;
  if (!onNeighbour) {
    // Original behaviour: the whole group toggles, its children always visible.
    others.visible = showOthers;
    for (const child of others.children) child.visible = true;
  } else {
    others.visible = true;
    for (const child of others.children) {
      if (child === holder) child.visible = true;
      else if (child === setChair) child.visible = showSetChair;
      else child.visible = showOthers;
    }
  }

  return onNeighbour && cell ? `${cell.col},${cell.row}` : 'ritual';
}

/** The parts of the classroom rig the desk position adjustment (ritual set offset) works on. */
export type RitualDeskOffsetRig = Pick<
  RitualPropsPlacementRig,
  'ritualDeskGroup' | 'ritualChairGroup' | 'getDeskHolder' | 'getChairHolder'
>;

/** Where a student desk / chair holder stands before any adjustment (set by the builder). */
export function getHolderBasePosition(holder: THREE.Object3D): [number, number, number] {
  const base = holder.userData.basePosition as [number, number, number] | undefined;
  return base ?? [holder.position.x, holder.position.y, holder.position.z];
}

/**
 * Applies the desk position adjustment (ritual set offset) to the desk the props are on.
 *
 *  - Props on the ritual desk: the ritual desk and chair are at their offset (original
 *    behaviour) and every neighbouring desk / chair stands at its own place.
 *  - Props on a neighbouring desk: that desk and its chair are shifted by the offset; the
 *    ritual desk and chair go back to their home spot (offset 0), the other neighbours stay
 *    at their own place.
 *
 * Only positions change; rotation, visibility and the props' desk-relative layout are left
 * alone. Returns the offset applied to the ritual desk (0 while the props are elsewhere).
 */
export function placeRitualDeskOffset(
  rig: RitualDeskOffsetRig,
  scene: Pick<SceneSettings, 'ritualPropsDesk' | 'ritualOffsetX' | 'ritualOffsetZ'>,
): RitualOffset {
  const offset = getRitualOffset(scene);
  const targetCell = getRitualPropsDeskCell(scene);

  for (const choice of RITUAL_PROPS_DESK_CHOICES) {
    if (choice === 'ritual') continue;
    const cell = getNeighbourDeskCell(choice);
    if (!cell) continue;
    const isTarget = targetCell !== null && targetCell.col === cell.col && targetCell.row === cell.row;
    const dx = isTarget ? offset.x : 0;
    const dz = isTarget ? offset.z : 0;
    for (const holder of [rig.getDeskHolder(cell.col, cell.row), rig.getChairHolder(cell.col, cell.row)]) {
      if (!holder) continue;
      const [bx, by, bz] = getHolderBasePosition(holder);
      holder.position.set(bx + dx, by, bz + dz);
    }
  }

  const ritualOffset = targetCell === null ? offset : ZERO_RITUAL_OFFSET;
  rig.ritualDeskGroup.position.set(...computeRitualDeskWorldPos(ritualOffset));
  rig.ritualChairGroup.position.set(...computeRitualChairWorldPos(ritualOffset));
  return ritualOffset;
}

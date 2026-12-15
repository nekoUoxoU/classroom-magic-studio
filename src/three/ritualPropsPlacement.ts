import type * as THREE from 'three';
import { getRitualPropsDeskCell } from '../studio/ritualProps';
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

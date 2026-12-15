import type * as THREE from 'three';
import { getRitualPropsDeskCell } from '../studio/ritualProps';
import type { SceneSettings } from '../studio/types';

/** The parts of the classroom rig the ritual props placement works on. */
export interface RitualPropsPlacementRig {
  ritualDeskGroup: THREE.Object3D;
  ritualPropsMount: THREE.Object3D;
  otherDesksGroup: THREE.Object3D;
  getDeskHolder: (col: number, row: number) => THREE.Object3D | null;
}

/**
 * Puts the ritual props mount (paper / magic circle + candles) on the chosen desk and applies
 * "show other desks". Moves no desk or chair. Returns which desk the props are on:
 * 'ritual' or 'col,row'.
 *
 * The mount is re-parented with Object3D.add, NOT attach: attach would keep its world
 * transform (leaving the props floating where they were); add keeps its local transform
 * (identity), so the props keep their desk-top-relative layout, height and orientation and
 * land on the new desk's top, including that desk's own small shift / tilt. On the ritual
 * desk the hierarchy is exactly the original one (ritualDeskGroup > mount > props), so the
 * ritual set offset still carries the props along.
 *
 * Show other desks off: with the props on the ritual desk the whole group is hidden as
 * before; with the props on a student desk only that desk's holder stays visible.
 */
export function placeRitualProps(
  rig: RitualPropsPlacementRig,
  scene: Pick<SceneSettings, 'ritualPropsDesk' | 'showOtherDesks'>,
): string {
  const cell = getRitualPropsDeskCell(scene);
  const holder = cell ? rig.getDeskHolder(cell.col, cell.row) : null;
  const parent = holder ?? rig.ritualDeskGroup;
  if (rig.ritualPropsMount.parent !== parent) {
    parent.add(rig.ritualPropsMount);
  }

  const others = rig.otherDesksGroup;
  const show = scene.showOtherDesks;
  if (!holder) {
    others.visible = show;
    for (const child of others.children) child.visible = true;
  } else {
    others.visible = true;
    for (const child of others.children) child.visible = show || child === holder;
  }

  return holder && cell ? `${cell.col},${cell.row}` : 'ritual';
}

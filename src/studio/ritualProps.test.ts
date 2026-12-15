import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { placeRitualProps } from '../three/ritualPropsPlacement';
import { computeCandleCornerPlacements } from './magic';
import {
  CLASSROOM_DESK_COLUMNS,
  CLASSROOM_DESK_ROWS,
  DEFAULT_STUDIO_STATE,
  DESK_DIMENSIONS,
  RITUAL_DESK_POS,
  computeCameraPoseForMode,
  computeClassroomDeskGrid,
  computeStudentDeskPose,
} from './presets';
import { getRitualOffset } from './ritualPlacement';
import {
  RITUAL_DESK_GRID_CELL,
  RITUAL_PROPS_DESK_CHOICES,
  computeRitualFramingOffset,
  computeRitualPropsDeskFloorPos,
  getNeighbourDeskCell,
  getRitualPropsDesk,
  getRitualPropsDeskCell,
  sanitizeRitualPropsDesk,
} from './ritualProps';
import type { CameraMode, RitualPropsDeskChoice, SceneSettings } from './types';

const EPS = 1e-9;
const closeVec = (a: THREE.Vector3, b: THREE.Vector3, eps = EPS, msg = '') =>
  assert.ok(a.distanceTo(b) <= eps, `${msg} (${a.toArray()}) ≈ (${b.toArray()})`);
const NEIGHBOURS = ['front', 'back', 'window', 'corridor'] as const;

const scene = (patch: Partial<SceneSettings> = {}): SceneSettings => ({
  ...DEFAULT_STUDIO_STATE.scene,
  ...patch,
});

/**
 * The classroom hierarchy as classroomBuilder.ts builds it (desk holders at
 * computeStudentDeskPose, ritual desk > props mount > props group > paper + 4 candles at
 * desk-top height), with the real placement function.
 */
function buildRig() {
  const root = new THREE.Group();
  const otherDesksGroup = new THREE.Group();
  const teacherDesk = new THREE.Group();
  otherDesksGroup.add(teacherDesk);
  const holders = new Map<string, THREE.Group>();
  const chairs: THREE.Group[] = [];
  for (const spot of computeClassroomDeskGrid()) {
    if (spot.isRitual) continue;
    const pose = computeStudentDeskPose(spot.col, spot.row);
    const holder = new THREE.Group();
    holder.position.set(pose.x, 0, pose.z);
    holder.rotation.y = pose.rotationY;
    otherDesksGroup.add(holder);
    holders.set(`${spot.col},${spot.row}`, holder);
    const chair = new THREE.Group();
    chair.position.set(pose.x, 0, spot.chairZ);
    otherDesksGroup.add(chair);
    chairs.push(chair);
  }
  root.add(otherDesksGroup);

  const ritualDeskGroup = new THREE.Group();
  ritualDeskGroup.position.set(RITUAL_DESK_POS.x, 0, RITUAL_DESK_POS.z);
  root.add(ritualDeskGroup);
  const ritualChairGroup = new THREE.Group();
  ritualChairGroup.position.set(RITUAL_DESK_POS.x + 0.04, 0, RITUAL_DESK_POS.z + 0.44);
  root.add(ritualChairGroup);

  const ritualPropsMount = new THREE.Group();
  ritualDeskGroup.add(ritualPropsMount);
  const ritualPropsGroup = new THREE.Group();
  ritualPropsMount.add(ritualPropsGroup);
  const deskTopY = DESK_DIMENSIONS.height;
  const paper = new THREE.Group();
  paper.position.set(0, deskTopY + 0.0012, 0);
  paper.rotation.x = -Math.PI / 2;
  ritualPropsGroup.add(paper);
  const candles = computeCandleCornerPlacements(1.0, 0.0024, 0.38, 'normal').map((s) => {
    const c = new THREE.Group();
    c.position.set(s.x, deskTopY + s.yOffset, s.z);
    ritualPropsGroup.add(c);
    return c;
  });

  const rig = {
    ritualDeskGroup,
    ritualPropsMount,
    otherDesksGroup,
    getDeskHolder: (col: number, row: number) => holders.get(`${col},${row}`) ?? null,
  };
  return { root, rig, holders, chairs, teacherDesk, ritualChairGroup, ritualPropsGroup, paper, candles };
}

type Rig = ReturnType<typeof buildRig>;
const props = (r: Rig) => [r.paper, ...r.candles];
const worldPos = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, false);
  return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
};
const worldQuat = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, false);
  return new THREE.Quaternion().setFromRotationMatrix(o.matrixWorld);
};
/** Position of an object in the frame of a desk origin (floor level, desk shift / tilt). */
const inDeskFrame = (desk: THREE.Object3D, o: THREE.Object3D) => {
  desk.updateWorldMatrix(true, false);
  return desk.worldToLocal(worldPos(o));
};

test('setting: older / invalid values stay on the ritual desk', () => {
  assert.equal(DEFAULT_STUDIO_STATE.scene.ritualPropsDesk, 'ritual');
  const { ritualPropsDesk: _d, ...legacyScene } = DEFAULT_STUDIO_STATE.scene;
  const legacy: SceneSettings = legacyScene;
  assert.equal(getRitualPropsDesk(legacy), 'ritual');
  for (const bad of [undefined, null, 3, '', 'left', 'RITUAL', {}]) {
    assert.equal(sanitizeRitualPropsDesk(bad), 'ritual');
  }
  for (const c of RITUAL_PROPS_DESK_CHOICES) assert.equal(sanitizeRitualPropsDesk(c), c);
  assert.equal(getRitualPropsDeskCell(scene()), null);
});

test('the four neighbours of the ritual desk (column 1, row 3)', () => {
  assert.deepEqual(RITUAL_DESK_GRID_CELL, { col: 1, row: 3 });
  assert.equal(CLASSROOM_DESK_COLUMNS[1], RITUAL_DESK_POS.x);
  assert.equal(CLASSROOM_DESK_ROWS[3], RITUAL_DESK_POS.z);
  assert.deepEqual(getNeighbourDeskCell('front'), { col: 1, row: 2 }); // towards the chalkboard
  assert.deepEqual(getNeighbourDeskCell('back'), { col: 1, row: 4 });
  assert.deepEqual(getNeighbourDeskCell('window'), { col: 0, row: 3 }); // windows on the -x wall
  assert.deepEqual(getNeighbourDeskCell('corridor'), { col: 2, row: 3 });
  const grid = computeClassroomDeskGrid();
  for (const n of NEIGHBOURS) {
    const cell = getNeighbourDeskCell(n)!;
    const spot = grid.find((s) => s.col === cell.col && s.row === cell.row)!;
    assert.equal(spot.isRitual, false, n);
  }
});

test('computeStudentDeskPose is the formula the classroom and the bags used (all 35 desks)', () => {
  for (let row = 0; row < CLASSROOM_DESK_ROWS.length; row++) {
    for (let col = 0; col < CLASSROOM_DESK_COLUMNS.length; col++) {
      const jitterX = ((row * 7 + col * 13) % 5 - 2) * 0.008;
      const jitterRot = ((row * 3 + col * 5) % 5 - 2) * 0.008;
      const p = computeStudentDeskPose(col, row);
      assert.equal(p.jitterX, jitterX);
      assert.equal(p.x, CLASSROOM_DESK_COLUMNS[col] + jitterX);
      assert.equal(p.z, CLASSROOM_DESK_ROWS[row]);
      assert.equal(p.rotationY, jitterRot);
    }
  }
});

test('default: hierarchy and world positions exactly as before', () => {
  const r = buildRig();
  const before = props(r).map(worldPos);
  assert.equal(placeRitualProps(r.rig, scene()), 'ritual');
  assert.equal(r.rig.ritualPropsMount.parent, r.rig.ritualDeskGroup);
  props(r).forEach((o, i) => closeVec(worldPos(o), before[i], 0, 'unchanged'));
});

for (const choice of NEIGHBOURS) {
  test(`move to ${choice}: props land on that desk top with the same layout; nothing else moves`, () => {
    const r = buildRig();
    const cell = getNeighbourDeskCell(choice)!;
    const target = r.holders.get(`${cell.col},${cell.row}`)!;
    const deskWorld = [r.rig.ritualDeskGroup, r.ritualChairGroup, ...r.holders.values(), ...r.chairs].map(
      (o) => [worldPos(o), worldQuat(o)] as const,
    );
    const localOnRitual = props(r).map((o) => inDeskFrame(r.rig.ritualDeskGroup, o));
    const quatOnRitual = props(r).map((o) =>
      worldQuat(r.rig.ritualDeskGroup).invert().multiply(worldQuat(o)),
    );

    assert.equal(placeRitualProps(r.rig, scene({ ritualPropsDesk: choice })), `${cell.col},${cell.row}`);
    assert.equal(r.rig.ritualPropsMount.parent, target);
    // Local transform kept (add, not attach): identity.
    assert.deepEqual(r.rig.ritualPropsMount.position.toArray(), [0, 0, 0]);
    assert.equal(r.rig.ritualPropsMount.quaternion.equals(new THREE.Quaternion()), true);

    props(r).forEach((o, i) => {
      // Same place relative to the new desk as it had on the ritual desk: same height
      // (desk top), same layout, same orientation relative to the desk.
      closeVec(inDeskFrame(target, o), localOnRitual[i], 1e-9, `${choice} prop ${i} desk-relative`);
      const relQuat = worldQuat(target).invert().multiply(worldQuat(o));
      assert.ok(relQuat.angleTo(quatOnRitual[i]) < 1e-9, `${choice} prop ${i} orientation`);
      const w = worldPos(o);
      assert.ok(Math.abs(w.y - localOnRitual[i].y) < 1e-12, 'world height = desk-top height');
      assert.ok(w.y >= DESK_DIMENSIONS.height, 'on (not into) the desk top');
      // Inside the desk top footprint.
      const l = inDeskFrame(target, o);
      assert.ok(Math.abs(l.x) <= DESK_DIMENSIONS.width / 2 && Math.abs(l.z) <= DESK_DIMENSIONS.depth / 2);
    });
    // The world distances between paper and candles are unchanged.
    const before = localOnRitual;
    const after = props(r).map(worldPos);
    for (let i = 0; i < after.length; i++) {
      for (let j = i + 1; j < after.length; j++) {
        assert.ok(Math.abs(after[i].distanceTo(after[j]) - before[i].distanceTo(before[j])) < 1e-12);
      }
    }
    // No desk or chair moved.
    [r.rig.ritualDeskGroup, r.ritualChairGroup, ...r.holders.values(), ...r.chairs].forEach((o, i) => {
      closeVec(worldPos(o), deskWorld[i][0], 0, 'desk/chair position');
      assert.ok(worldQuat(o).angleTo(deskWorld[i][1]) === 0, 'desk/chair rotation');
    });
  });
}

test('back to the ritual desk restores the exact original world positions (also with a set offset)', () => {
  const r = buildRig();
  r.rig.ritualDeskGroup.position.set(RITUAL_DESK_POS.x + 0.3, 0, RITUAL_DESK_POS.z - 0.2);
  const original = props(r).map(worldPos);
  for (const choice of [...NEIGHBOURS, 'front', 'window'] as const) {
    placeRitualProps(r.rig, scene({ ritualPropsDesk: choice }));
  }
  placeRitualProps(r.rig, scene({ ritualPropsDesk: 'ritual' }));
  assert.equal(r.rig.ritualPropsMount.parent, r.rig.ritualDeskGroup);
  props(r).forEach((o, i) => closeVec(worldPos(o), original[i], 1e-12, `prop ${i}`));
});

test('independent of the desk + props + chair offset: it carries the props only on the ritual desk', () => {
  const r = buildRig();
  // On the ritual desk the offset moves the props along (existing behaviour).
  placeRitualProps(r.rig, scene());
  const p0 = worldPos(r.paper);
  r.rig.ritualDeskGroup.position.x += 0.4;
  closeVec(worldPos(r.paper), p0.clone().add(new THREE.Vector3(0.4, 0, 0)), 1e-12);
  // On a neighbour, moving the ritual desk leaves the props where they are.
  placeRitualProps(r.rig, scene({ ritualPropsDesk: 'back' }));
  const p1 = worldPos(r.paper);
  r.rig.ritualDeskGroup.position.set(RITUAL_DESK_POS.x - 0.5, 0, RITUAL_DESK_POS.z + 0.4);
  closeVec(worldPos(r.paper), p1, 0);
});

test('custom desk height (props group lifted / lowered) is kept on the new desk', () => {
  const r = buildRig();
  r.ritualPropsGroup.position.y = 0.06; // custom desk 6 cm taller
  const onRitual = props(r).map((o) => inDeskFrame(r.rig.ritualDeskGroup, o));
  placeRitualProps(r.rig, scene({ ritualPropsDesk: 'corridor' }));
  const target = r.holders.get('2,3')!;
  props(r).forEach((o, i) => closeVec(inDeskFrame(target, o), onRitual[i], 1e-9));
  assert.ok(Math.abs(worldPos(r.paper).y - (DESK_DIMENSIONS.height + 0.0012 + 0.06)) < 1e-12);
});

test('show other desks off: the desk holding the props stays visible, everything else as before', () => {
  const r = buildRig();
  const all = r.rig.otherDesksGroup.children;
  // Props on the ritual desk: original behaviour (whole group toggles).
  placeRitualProps(r.rig, scene({ showOtherDesks: false }));
  assert.equal(r.rig.otherDesksGroup.visible, false);
  assert.ok(all.every((c) => c.visible));
  placeRitualProps(r.rig, scene({ showOtherDesks: true }));
  assert.equal(r.rig.otherDesksGroup.visible, true);
  assert.ok(all.every((c) => c.visible));
  // Props on a neighbour, other desks hidden: only that desk shows (not its chair, not the teacher desk).
  placeRitualProps(r.rig, scene({ showOtherDesks: false, ritualPropsDesk: 'window' }));
  const target = r.holders.get('0,3')!;
  assert.equal(r.rig.otherDesksGroup.visible, true);
  assert.deepEqual(all.filter((c) => c.visible), [target]);
  assert.equal(r.teacherDesk.visible, false);
  // Showing them again: everything visible.
  placeRitualProps(r.rig, scene({ showOtherDesks: true, ritualPropsDesk: 'window' }));
  assert.ok(all.every((c) => c.visible));
  // Back to the ritual desk with desks hidden: children restored, group hidden (original state).
  placeRitualProps(r.rig, scene({ showOtherDesks: false, ritualPropsDesk: 'window' }));
  placeRitualProps(r.rig, scene({ showOtherDesks: false, ritualPropsDesk: 'ritual' }));
  assert.equal(r.rig.otherDesksGroup.visible, false);
  assert.ok(all.every((c) => c.visible));
});

test('fixed camera framings: unchanged on the ritual desk, centred on the props desk otherwise', () => {
  const modes: CameraMode[] = ['overhead', 'angle', 'closeup', 'free'];
  for (const off of [{ ritualOffsetX: 0, ritualOffsetZ: 0 }, { ritualOffsetX: 0.3, ritualOffsetZ: -0.25 }]) {
    const s = scene(off);
    assert.deepEqual(computeRitualFramingOffset(s), getRitualOffset(s));
    for (const mode of modes) {
      assert.deepEqual(
        computeCameraPoseForMode(mode, 40, computeRitualFramingOffset(s)),
        computeCameraPoseForMode(mode, 40, getRitualOffset(s)),
      );
    }
    for (const choice of NEIGHBOURS) {
      const sc = scene({ ...off, ritualPropsDesk: choice as RitualPropsDeskChoice });
      const cell = getNeighbourDeskCell(choice)!;
      const pose = computeStudentDeskPose(cell.col, cell.row);
      const pos = computeRitualPropsDeskFloorPos(sc);
      assert.ok(Math.abs(pos.x - pose.x) < EPS && Math.abs(pos.z - pose.z) < EPS);
      const overhead = computeCameraPoseForMode('overhead', 40, computeRitualFramingOffset(sc));
      assert.ok(Math.abs(overhead.target[0] - pose.x) < EPS, `${choice} target x`);
      assert.ok(Math.abs(overhead.target[2] - pose.z) < EPS, `${choice} target z`);
    }
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlacedInstance } from './assets';
import {
  CLASSROOM_DESK_COLUMNS,
  CLASSROOM_DESK_ROWS,
  DEFAULT_STUDIO_STATE,
  DESK_DIMENSIONS,
  RITUAL_DESK_POS,
  computeCameraPoseForMode,
} from './presets';
import {
  RITUAL_CHAIR_LOCAL_POS,
  RITUAL_OFFSET_LIMIT_X,
  RITUAL_OFFSET_LIMIT_Z,
  ZERO_RITUAL_OFFSET,
  clampRitualOffset,
  computeRitualChairWorldPos,
  computeRitualDeskWorldPos,
  getRitualOffset,
  isRitualOffsetZero,
} from './ritualPlacement';
import type { CameraMode, ImportedAssetMeta, SceneSettings } from './types';

test('ritual offset limits are X ±0.5 m and Z ±0.4 m', () => {
  assert.equal(RITUAL_OFFSET_LIMIT_X, 0.5);
  assert.equal(RITUAL_OFFSET_LIMIT_Z, 0.4);
  assert.deepEqual(clampRitualOffset(2, -3), { x: 0.5, z: -0.4 });
  assert.deepEqual(clampRitualOffset(-0.9, 0.9), { x: -0.5, z: 0.4 });
  assert.deepEqual(clampRitualOffset(0.25, -0.15), { x: 0.25, z: -0.15 });
});

test('missing or invalid offsets (older settings) fall back to the original position', () => {
  assert.deepEqual(clampRitualOffset(undefined, undefined), { x: 0, z: 0 });
  assert.deepEqual(clampRitualOffset(Number.NaN, Number.POSITIVE_INFINITY), { x: 0, z: 0 });
  const { ritualOffsetX: _x, ritualOffsetZ: _z, ...legacyScene } = DEFAULT_STUDIO_STATE.scene;
  const legacy: SceneSettings = legacyScene;
  assert.deepEqual(getRitualOffset(legacy), { x: 0, z: 0 });
});

test('default settings keep the ritual set exactly where it was', () => {
  const offset = getRitualOffset(DEFAULT_STUDIO_STATE.scene);
  assert.ok(isRitualOffsetZero(offset));
  assert.deepEqual(computeRitualDeskWorldPos(offset), [RITUAL_DESK_POS.x, 0, RITUAL_DESK_POS.z]);
  // Original hard-coded chair placement: desk + (0.04, 0.44)
  const [cx, , cz] = computeRitualChairWorldPos(offset);
  assert.ok(Math.abs(cx - (RITUAL_DESK_POS.x + 0.04)) < 1e-9);
  assert.ok(Math.abs(cz - (RITUAL_DESK_POS.z + 0.44)) < 1e-9);
  // Default camera framings are unchanged
  for (const mode of ['overhead', 'angle', 'closeup', 'free'] as CameraMode[]) {
    assert.deepEqual(
      computeCameraPoseForMode(mode, 40, offset),
      computeCameraPoseForMode(mode, 40),
    );
  }
});

test('desk and chair move together, keeping their relative position', () => {
  const offset = clampRitualOffset(-0.5, 0.4);
  const desk = computeRitualDeskWorldPos(offset);
  const chair = computeRitualChairWorldPos(offset);
  assert.ok(Math.abs(chair[0] - desk[0] - RITUAL_CHAIR_LOCAL_POS.x) < 1e-9);
  assert.ok(Math.abs(chair[2] - desk[2] - RITUAL_CHAIR_LOCAL_POS.z) < 1e-9);
  assert.equal(desk[1], 0);
  assert.equal(chair[1], 0);
});

test('the full offset range never overlaps the neighbouring student desks', () => {
  const halfW = DESK_DIMENSIONS.width / 2;
  const halfD = DESK_DIMENSIONS.depth / 2;
  const corners = [
    clampRitualOffset(-1, -1),
    clampRitualOffset(1, -1),
    clampRitualOffset(-1, 1),
    clampRitualOffset(1, 1),
  ];
  for (const offset of corners) {
    const [rx, , rz] = computeRitualDeskWorldPos(offset);
    for (const x of CLASSROOM_DESK_COLUMNS) {
      for (const z of CLASSROOM_DESK_ROWS) {
        if (Math.abs(x - RITUAL_DESK_POS.x) < 0.05 && Math.abs(z - RITUAL_DESK_POS.z) < 0.05) continue;
        const overlapX = Math.abs(rx - x) < halfW * 2;
        const overlapZ = Math.abs(rz - z) < halfD * 2;
        assert.ok(!(overlapX && overlapZ), `desk at offset (${offset.x}, ${offset.z}) overlaps (${x}, ${z})`);
      }
    }
  }
});

test('ritual-desk camera framings follow the offset exactly', () => {
  const offset = clampRitualOffset(0.3, -0.2);
  for (const mode of ['overhead', 'angle', 'closeup', 'free'] as CameraMode[]) {
    const base = computeCameraPoseForMode(mode, 40);
    const moved = computeCameraPoseForMode(mode, 40, offset);
    assert.ok(Math.abs(moved.position[0] - base.position[0] - 0.3) < 1e-9);
    assert.equal(moved.position[1], base.position[1]);
    assert.ok(Math.abs(moved.position[2] - base.position[2] + 0.2) < 1e-9);
    assert.ok(Math.abs(moved.target[0] - base.target[0] - 0.3) < 1e-9);
    assert.ok(Math.abs(moved.target[2] - base.target[2] + 0.2) < 1e-9);
    assert.equal(moved.fov, base.fov);
  }
});

test('"place on ritual desk" uses the moved desk position; default matches the original', () => {
  const asset = {
    id: 'asset-test',
    name: 'Test',
    stats: { dimensions: [0.2, 0.2, 0.2] },
  } as unknown as ImportedAssetMeta;
  const original = createPlacedInstance(asset, 0, 'ritualDesk');
  const zero = createPlacedInstance(asset, 0, 'ritualDesk', ZERO_RITUAL_OFFSET);
  assert.deepEqual(zero.transform.position, original.transform.position);

  const moved = createPlacedInstance(asset, 0, 'ritualDesk', { x: 0.4, z: -0.3 });
  assert.ok(Math.abs(moved.transform.position[0] - original.transform.position[0] - 0.4) < 1e-6);
  assert.ok(Math.abs(moved.transform.position[2] - original.transform.position[2] + 0.3) < 1e-6);
  assert.equal(moved.transform.position[1], original.transform.position[1]);
});

test('"place on floor" keeps the original fixed spot and ignores the ritual offset', () => {
  const asset = {
    id: 'asset-test',
    name: 'Test',
    stats: { dimensions: [0.2, 0.2, 0.2] },
  } as unknown as ImportedAssetMeta;
  for (let count = 0; count < 6; count++) {
    const original = createPlacedInstance(asset, count, 'floor');
    // Pinned to the pre-Phase-A formula so the floor spot can never drift with the set.
    const slot = (count % 5) * 0.22 - 0.44;
    assert.deepEqual(original.transform.position, [
      Number((RITUAL_DESK_POS.x + 0.85 + slot * 0.5).toFixed(3)),
      0,
      Number((RITUAL_DESK_POS.z + 0.45).toFixed(3)),
    ]);
    for (const offset of [
      { x: 0.4, z: -0.3 },
      { x: -0.5, z: 0.4 },
      { x: 0.5, z: 0.4 },
    ]) {
      const moved = createPlacedInstance(asset, count, 'floor', offset);
      assert.deepEqual(moved.transform.position, original.transform.position);
      assert.deepEqual(moved.transform.scale, original.transform.scale);
    }
  }
});

test('instances already placed keep their position when the ritual set moves later', () => {
  const asset = {
    id: 'asset-test',
    name: 'Test',
    stats: { dimensions: [0.2, 0.2, 0.2] },
  } as unknown as ImportedAssetMeta;
  const deskInst = createPlacedInstance(asset, 0, 'ritualDesk', ZERO_RITUAL_OFFSET);
  const floorInst = createPlacedInstance(asset, 0, 'floor', ZERO_RITUAL_OFFSET);
  const deskBefore = [...deskInst.transform.position];
  const floorBefore = [...floorInst.transform.position];
  // Moving the set only affects the next placement, never stored transforms.
  const nextDesk = createPlacedInstance(asset, 1, 'ritualDesk', { x: 0.3, z: 0.2 });
  createPlacedInstance(asset, 1, 'floor', { x: 0.3, z: 0.2 });
  assert.deepEqual(deskInst.transform.position, deskBefore);
  assert.deepEqual(floorInst.transform.position, floorBefore);
  assert.ok(Math.abs(nextDesk.transform.position[2] - (deskBefore[2] + 0.2)) < 1e-6);
});

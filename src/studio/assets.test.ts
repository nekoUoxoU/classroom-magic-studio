import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MATERIAL_OVERRIDE,
  DEFAULT_SLOT_REPLACEMENTS,
  clampMaterialOverride,
  clampTransform,
  clearAssetFromReplacements,
  computeFitScale,
  computeSlotFitScale,
  createPlacedInstance,
  createRearShelfInstance,
  isAtRearShelfX,
  moveToRearShelfX,
  REAR_SHELF_POSITIONS,
  REAR_SHELF,
  REAR_SHELF_ENLARGE,
  detectModelFormat,
  evaluateAssetBudget,
  sanitizeAssetName,
} from './assets';
import { DESK_DIMENSIONS } from './presets';
import type { ImportedAssetMeta } from './types';

const SAMPLE_ASSET: ImportedAssetMeta = {
  id: 'asset-1',
  name: 'Antique Desk',
  format: 'glb',
  fileSizeBytes: 256000,
  previewUrl: null,
  author: 'Studio Artist',
  license: 'CC-BY-4.0',
  notes: '',
  stats: {
    triangles: 4200,
    meshCount: 3,
    textureCount: 2,
    maxTextureSize: 1024,
    dimensions: [1.4, 1.5, 1.0],
    pbrChannels: {
      baseColor: true,
      roughness: true,
      metalness: false,
      normalMap: true,
      emissiveMap: false,
    },
  },
  materialOverride: DEFAULT_MATERIAL_OVERRIDE,
  createdAt: 1000,
};

test('detectModelFormat prioritizes glb/gltf and rejects unsupported files', () => {
  assert.equal(detectModelFormat('desk.glb'), 'glb');
  assert.equal(detectModelFormat('CHAIR.GLTF'), 'gltf');
  assert.equal(detectModelFormat('model.obj'), null);
  assert.equal(sanitizeAssetName('  my_desk_v2.glb '), 'my_desk_v2');
});

test('computeFitScale and computeSlotFitScale scale arbitrary dimensions cleanly', () => {
  const s = computeFitScale([2.0, 4.0, 1.0], 0.8);
  assert.equal(s, 0.2);

  const [sx, sy, sz] = computeSlotFitScale([1.36, 1.48, 0.96], 'studentDesk');
  assert.ok(Math.abs(sy - DESK_DIMENSIONS.height / 1.48) < 0.001);
  assert.ok(sx > 0 && sz > 0);
});

test('createPlacedInstance places floor and ritualDesk instances within classroom bounds', () => {
  const floorInst = createPlacedInstance(SAMPLE_ASSET, 0, 'floor');
  assert.equal(floorInst.transform.position[1], 0);
  const deskInst = createPlacedInstance(SAMPLE_ASSET, 1, 'ritualDesk');
  assert.equal(deskInst.transform.position[1], DESK_DIMENSIONS.height);
});

test('clampTransform and clampMaterialOverride enforce safe ranges', () => {
  const t = clampTransform({
    position: [20, -2, -20],
    rotationDeg: [300, -250, 45],
    scale: 0.0001,
  });
  assert.deepEqual(t.position, [4.7, 0, -6.2]);
  assert.deepEqual(t.rotationDeg, [180, -180, 45]);
  assert.equal(t.scale, 0.02);

  const mat = clampMaterialOverride({
    roughnessFactor: 5,
    metalnessFactor: -1,
    normalScale: 2.2,
    emissiveFactor: 9,
  });
  assert.equal(mat.roughnessFactor, 2);
  assert.equal(mat.metalnessFactor, 0);
  assert.equal(mat.normalScale, 2.2);
  assert.equal(mat.emissiveFactor, 3);
});

test('clearAssetFromReplacements unassigns deleted asset across all slots', () => {
  const slots = {
    ...DEFAULT_SLOT_REPLACEMENTS,
    studentDesk: 'asset-1',
    candle: 'asset-2',
  };
  const updated = clearAssetFromReplacements(slots, 'asset-1');
  assert.equal(updated.studentDesk, null);
  assert.equal(updated.candle, 'asset-2');
});

test('evaluateAssetBudget flags high-poly or oversized-texture models', () => {
  assert.equal(evaluateAssetBudget(SAMPLE_ASSET.stats).level, 'optimal');
  assert.equal(
    evaluateAssetBudget({ ...SAMPLE_ASSET.stats, triangles: 120000 }).level,
    'heavy',
  );
});

test('createRearShelfInstance enlarges a vase and uses the next free spot', () => {
  const vase = { ...SAMPLE_ASSET, stats: { ...SAMPLE_ASSET.stats, dimensions: [0.1, 0.18, 0.08] as [number, number, number] } };
  const placed = [createRearShelfInstance(vase, [])];
  assert.deepEqual(placed[0].transform.position, [REAR_SHELF.spotsX[0], REAR_SHELF.topY, REAR_SHELF.centerZ]);
  assert.equal(placed[0].transform.scale, REAR_SHELF_ENLARGE);
  assert.deepEqual(placed[0].transform.rotationDeg, [0, 90, 0]);
  assert.deepEqual(clampTransform(placed[0].transform), placed[0].transform);
  assert.equal(createRearShelfInstance(vase, [], true).transform.scale, 4.5);
  placed.push(createRearShelfInstance(vase, placed));
  assert.equal(placed[1].transform.position[0], REAR_SHELF.spotsX[1]);
  // A desk-sized model is made small enough for the shelf.
  const desk = createRearShelfInstance(SAMPLE_ASSET, placed);
  assert.ok(SAMPLE_ASSET.stats.dimensions[0] * desk.transform.scale <= REAR_SHELF.depth);
});

test('moveToRearShelfX changes only the place, for the reset values too', () => {
  const made = createRearShelfInstance({ ...SAMPLE_ASSET, stats: { ...SAMPLE_ASSET.stats, dimensions: [0.08, 0.18, 0.09] } }, [], true);
  const flower = { ...made, initialTransform: made.transform, transform: { ...made.transform, scale: 3 } };
  const [first, second] = REAR_SHELF_POSITIONS;
  assert.ok(isAtRearShelfX(flower, first.x));
  const moved = moveToRearShelfX(flower, second.x);
  assert.ok(isAtRearShelfX(moved, second.x) && !isAtRearShelfX(moved, first.x));
  assert.deepEqual(moved.transform, { ...flower.transform, position: [second.x, REAR_SHELF.topY, REAR_SHELF.centerZ] });
  assert.equal(moved.initialTransform?.scale, made.transform.scale);
  assert.deepEqual(moved.initialTransform?.position, moved.transform.position);
  assert.deepEqual(moveToRearShelfX(moved, first.x), flower);
});

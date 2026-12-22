import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXTERIOR_MAX_NEAR_X,
  ModelFileLookup,
  baseNameOf,
  computeExteriorDefaultPosition,
  computeExteriorFitScale,
  computeExteriorPushX,
  isPassthroughUrl,
  normalizeModelPath,
  pickPrimaryModelName,
  resolveUnitScale,
  shininessToRoughness,
} from './modelFiles';
import { clampTransform, createPlacedInstance, detectModelFormat, sanitizeAssetName } from './assets';
import type { ImportedAssetMeta } from './types';

test('primary model priority is glb > gltf > fbx and ignores textures', () => {
  assert.equal(pickPrimaryModelName(['a.png', 'b.FBX', 'c.gltf']), 'c.gltf');
  assert.equal(pickPrimaryModelName(['x.fbx', 'y.glb']), 'y.glb');
  assert.equal(pickPrimaryModelName(['tex/wood.png', 'House.Fbx']), 'House.Fbx');
  assert.equal(pickPrimaryModelName(['a.png', 'b.bin']), null);
  assert.equal(detectModelFormat('Building.FBX'), 'fbx');
  assert.equal(sanitizeAssetName('school.fbx'), 'school');
});

test('paths are normalized across slashes, case, drive letters and encoding', () => {
  assert.equal(normalizeModelPath('C:\\Users\\Me\\Tex\\Wall_D.PNG'), '/users/me/tex/wall_d.png');
  assert.equal(normalizeModelPath('./textures/My%20Tex.jpg?x=1'), 'textures/my tex.jpg');
  assert.equal(baseNameOf('..\\maps\\Roof.tga'), 'roof.tga');
});

test('lookup resolves by path suffix, base name and image stem', () => {
  const l = new ModelFileLookup<string>();
  l.add('house/textures/Wall.png', 'u1');
  l.add('house/house.fbx', 'u2');
  l.add('Roof.jpg', 'u3');
  assert.equal(l.resolve('textures/wall.png'), 'u1');
  assert.equal(l.resolve('D:\\work\\house\\textures\\WALL.PNG'), 'u1');
  assert.equal(l.resolve('somewhere/else/Wall.png'), 'u1');
  // FBX often points at the authoring format
  assert.equal(l.resolve('C:\\art\\roof.psd'), 'u3');
  assert.equal(l.resolve('missing.png'), undefined);
  assert.equal(isPassthroughUrl('blob:http://x/1'), true);
  assert.equal(isPassthroughUrl('/draco/draco_decoder.wasm'), true);
  assert.equal(isPassthroughUrl('wall.png'), false);
});

test('unit scale: explicit modes win, auto treats huge FBX as centimetres', () => {
  assert.equal(resolveUnitScale('m', 500, 'fbx'), 1);
  assert.equal(resolveUnitScale('cm', 2, 'glb'), 0.01);
  assert.equal(resolveUnitScale('auto', 180, 'fbx'), 0.01);
  assert.equal(resolveUnitScale('auto', 12, 'fbx'), 1);
  assert.equal(resolveUnitScale('auto', 180, 'glb'), 1);
});

test('phong shininess maps to a sane roughness range', () => {
  assert.ok(shininessToRoughness(0) >= 0.99);
  assert.ok(shininessToRoughness(30) > 0.2 && shininessToRoughness(30) < 0.3);
  assert.ok(shininessToRoughness(1000) >= 0.04);
  assert.ok(shininessToRoughness(undefined) > 0);
  assert.ok(shininessToRoughness(100) < shininessToRoughness(10));
});

test('exterior buildings never cross the window wall', () => {
  assert.equal(computeExteriorPushX(-10), 0);
  assert.equal(computeExteriorPushX(EXTERIOR_MAX_NEAR_X), 0);
  assert.ok(Math.abs(computeExteriorPushX(-2) - (EXTERIOR_MAX_NEAR_X + 2)) < 1e-9);
  assert.ok(EXTERIOR_MAX_NEAR_X <= -5.4 + 1e-9);
  const pos = computeExteriorDefaultPosition([40, 10, 20], 1, 0);
  assert.ok(pos[0] + 20 <= EXTERIOR_MAX_NEAR_X - 3.9, 'wide building is pushed further out');
  assert.equal(pos[1], -3.8);
  const t = clampTransform({ position: [0, 0, 0], rotationDeg: [0, 0, 0], scale: 30 }, 'exterior');
  assert.ok(t.position[0] <= EXTERIOR_MAX_NEAR_X);
  assert.equal(t.scale, 30);
  // interior clamp is unchanged
  assert.equal(clampTransform({ position: [9, 9, 9], rotationDeg: [0, 0, 0], scale: 30 }).scale, 8);
});

test('exterior fit scale keeps metre models 1:1 and fixes tiny ones', () => {
  assert.equal(computeExteriorFitScale([20, 12, 15]), 1);
  assert.equal(computeExteriorFitScale([1, 0.5, 1]), 24);
  const meta = {
    id: 'a', name: 'school', format: 'fbx', fileSizeBytes: 1, previewUrl: null,
    author: '', license: '', notes: '', createdAt: 0,
    stats: { triangles: 1, meshCount: 1, textureCount: 0, maxTextureSize: 0, dimensions: [30, 12, 18],
      pbrChannels: { baseColor: false, roughness: false, metalness: false, normalMap: false, emissiveMap: false } },
    materialOverride: { colorTint: '#ffffff', roughnessFactor: 1, metalnessFactor: 1, normalScale: 1, emissiveFactor: 1 },
  } as ImportedAssetMeta;
  const inst = createPlacedInstance(meta, 0, 'exterior');
  assert.equal(inst.zone, 'exterior');
  assert.equal(inst.transform.scale, 1);
  assert.ok(inst.transform.position[0] + 15 < EXTERIOR_MAX_NEAR_X);
  assert.equal(createPlacedInstance(meta, 0, 'floor').zone, undefined);
});

test('exterior default positions spread along the wall starting at the centre', () => {
  const zs = [0, 1, 2, 3, 4, 5].map((i) => computeExteriorDefaultPosition([10, 10, 10], 1, i)[2]);
  assert.deepEqual(zs, [0, 6, -6, 12, -12, 0]);
});

test('exterior building slot: long side along the wall, fitted to the built-in wing', async () => {
  const { computeSlotFitScale, DEFAULT_SLOT_REPLACEMENTS } = await import('./assets');
  const { clampExteriorSettings, resolveExteriorBuilding } = await import('./exterior');
  const { DEFAULT_STUDIO_STATE } = await import('./presets');
  assert.equal(DEFAULT_SLOT_REPLACEMENTS.exteriorBuilding, null);
  const [s] = computeSlotFitScale([36, 10, 12], 'exteriorBuilding');
  assert.ok(Math.abs(36 * s - 18) < 1e-6, 'long side fits the 18 m wing');
  const [t] = computeSlotFitScale([4, 40, 4], 'exteriorBuilding');
  assert.ok(40 * t <= 7.2 * 1.6 + 1e-6, 'tall towers are capped');
  // older settings have no building block
  assert.deepEqual(resolveExteriorBuilding(undefined), { rotationDeg: 0, scale: 1, offsetX: 0, offsetZ: 0, offsetY: 0 });
  const next = clampExteriorSettings(DEFAULT_STUDIO_STATE.exterior, { building: { rotationDeg: -90, scale: 9 } });
  assert.equal(next.building?.rotationDeg, 270);
  assert.equal(next.building?.scale, 4);
  assert.equal(next.building?.offsetX, 0);
});

test('replacement tweaks: defaults keep the automatic fit, values are clamped', async () => {
  const { resolveSlotAdjustment, ADJUSTABLE_SLOTS } = await import('./assets');
  assert.deepEqual(resolveSlotAdjustment(undefined), { rotationDeg: 0, scale: 1, offsetY: 0 });
  assert.deepEqual(resolveSlotAdjustment({ rotationDeg: -90, scale: 10, offsetY: -2 }), {
    rotationDeg: 270,
    scale: 3,
    offsetY: -0.5,
  });
  assert.ok(ADJUSTABLE_SLOTS.includes('studentDesk') && ADJUSTABLE_SLOTS.includes('studentChair'));
});

test('candle flame offset: defaults to the automatic spot, values are clamped', async () => {
  const { resolveCandleFlameOffset } = await import('./assets');
  assert.deepEqual(resolveCandleFlameOffset(undefined), { x: 0, y: 0, z: 0 });
  assert.deepEqual(resolveCandleFlameOffset({ x: 1, y: -1, z: Number.NaN }), { x: 0.05, y: -0.15, z: 0 });
  assert.deepEqual(resolveCandleFlameOffset({ x: -0.01, y: 0.02, z: 0.03 }), { x: -0.01, y: 0.02, z: 0.03 });
});

test('student chair slot: a real-size chair keeps its size, others are fitted', async () => {
  const { computeSlotFitScale } = await import('./assets');
  assert.deepEqual(computeSlotFitScale([0.372, 0.778, 0.451], 'studentChair'), [1, 1, 1]);
  const [s] = computeSlotFitScale([42, 78, 42], 'studentChair');
  assert.ok(Math.abs(s - 0.01) < 1e-9);
});

test('student chair slot: the backrest is turned to the built-in side', async () => {
  const { chairYawFromBackrest } = await import('./assets');
  const dims = [0.4, 0.8, 0.4] as const;
  for (const [x, z] of [[0, 0.18], [0, -0.18], [0.18, 0], [-0.18, 0]]) {
    const yaw = chairYawFromBackrest(x, z, dims);
    assert.ok(-x * Math.sin(yaw) + z * Math.cos(yaw) > 0.17, `${x},${z}`);
  }
  assert.equal(chairYawFromBackrest(0.01, -0.02, dims), 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPlacedInstance,
  createRearShelfInstance,
  DEFAULT_MATERIAL_OVERRIDE,
  DEFAULT_SLOT_REPLACEMENTS,
  moveToRearShelfX,
  REAR_SHELF_POSITIONS,
} from './assets';
import { createAnimation, createKey, routesFromText, routesToText } from './cameraAnimation';
import { DEFAULT_CANDLE_SEQUENCE_SETTINGS } from './candleSequence';
import { candleSaucerFor, emptyModelChoice, flameOffsetFor, slotAdjustmentFor, tweakKey } from './modelChoice';
import { DEFAULT_STUDIO_STATE } from './presets';
import {
  captureRouteModels,
  findRouteModels,
  placeRouteModels,
  routeModelNames,
  sameRouteModels,
  sanitizeRouteModels,
  withRouteTweaks,
} from './routeModels';
import { captureRouteScene } from './routeScene';
import type { ImportedAssetMeta } from './types';

const asset = (id: string, name: string, colorTint = '#ffffff') =>
  ({
    id,
    name,
    stats: { dimensions: [0.08, 0.18, 0.09] },
    materialOverride: { ...DEFAULT_MATERIAL_OVERRIDE, colorTint },
  }) as ImportedAssetMeta;
const desk = asset('d', 'desk', '#ccbbaa');
const chair = asset('c', 'chair');
const candle = asset('k', 'candle');
const flower = asset('f', 'flower');
const school = asset('s', 'school');
const library = [desk, chair, candle, flower, school];

const replacements = { ...DEFAULT_SLOT_REPLACEMENTS, studentDesk: 'd', studentChair: 'c', candle: 'k' };
const none = emptyModelChoice().tweaks;
const tweaks = {
  slots: { [tweakKey('studentDesk', 'd')]: { rotationDeg: 90, scale: 1.1, offsetY: 0.02 } },
  flames: { k: { x: 0, y: 0.03, z: 0 } },
  saucers: { k: false },
};
const onShelf = moveToRearShelfX(createRearShelfInstance(flower, [], true), REAR_SHELF_POSITIONS[1].x);
const outside = createPlacedInstance(school, 0, 'exterior');
const models = captureRouteModels(replacements, tweaks, [onShelf, outside], library);

test('a route keeps the models of desks, chairs and candles, their adjustments and what is placed', () => {
  assert.deepEqual(models.used.map((m) => m.name), ['desk', 'chair', 'candle', 'flower', 'school']);
  assert.equal(models.used[0].material?.colorTint, '#ccbbaa');
  assert.equal(models.slots?.curtain, null);
  const route = {
    ...createAnimation('朝'),
    keys: [createKey({ position: [0, 1.5, 2], target: [0, 0.8, 0], fov: 40 }, 0)],
    scene: captureRouteScene(DEFAULT_STUDIO_STATE, DEFAULT_CANDLE_SEQUENCE_SETTINGS, models),
  };
  assert.deepEqual(routesFromText(routesToText([route]))[0].scene?.models, models);
});

test('called up, everything is back, also in a browser that knows the models under other ids', () => {
  const there = library.map((a) => ({ ...a, id: `${a.id}2` }));
  const found = findRouteModels(models, there, []);
  assert.deepEqual(found.map((a) => a?.id), ['d2', 'c2', 'k2', 'f2', 's2']);
  const back = withRouteTweaks(none, models, found);
  assert.deepEqual(slotAdjustmentFor(back, 'studentDesk', 'd2'), tweaks.slots['studentDesk|d']);
  assert.equal(flameOffsetFor(back, 'k2').y, 0.03);
  assert.equal(candleSaucerFor(back, 'k2'), false);
  const placed = placeRouteModels([], models, found);
  assert.deepEqual(placed.map((i) => [i.assetId, i.zone]), [['f2', undefined], ['s2', 'exterior']]);
  const slots = { ...DEFAULT_SLOT_REPLACEMENTS, studentDesk: 'd2', studentChair: 'c2', candle: 'k2' };
  const now = captureRouteModels(slots, back, [...placed].reverse(), there);
  assert.ok(sameRouteModels(models, now, there));
  assert.ok(!sameRouteModels(models, captureRouteModels({ ...slots, studentDesk: null }, back, placed, there), there));
});

test('of two models with the same name, the one that was saved is used', () => {
  const twins = [asset('new', 'desk'), desk];
  assert.equal(findRouteModels(models, twins, [])[0]?.id, 'd');
});

test('what stands there is moved, the rest is hidden, and a missing model hides nothing', () => {
  const found = findRouteModels(models, library, []);
  const first = createRearShelfInstance(flower, [], true);
  const onFloor = createPlacedInstance(chair, 0);
  const placed = placeRouteModels([first, onFloor], models, found);
  assert.deepEqual(placed.map((i) => [i.assetId, i.visible]), [['f', true], ['c', false], ['s', true]]);
  assert.equal(placed[0].id, first.id);
  assert.deepEqual(placed[0].transform, onShelf.transform);
  const without = library.filter((a) => a !== school);
  const partly = placeRouteModels([first, onFloor], models, findRouteModels(models, without, []));
  assert.deepEqual(partly.map((i) => i.visible), [true, true]);
});

test('routes that only kept the shelf still change nothing but the shelf', () => {
  const former = sanitizeRouteModels(undefined, [{ model: 'flower', transform: onShelf.transform }])!;
  assert.equal(former.slots, undefined);
  const first = createRearShelfInstance(flower, [], true);
  const onFloor = createPlacedInstance(chair, 0);
  const placed = placeRouteModels([onFloor, first], former, findRouteModels(former, library, []));
  assert.deepEqual(placed.map((i) => i.visible), [true, true]);
  assert.deepEqual(placed[1].transform, onShelf.transform);
  // The flower has another name in this browser.
  const renamed = [asset('f', 'renamed')];
  assert.equal(findRouteModels(former, renamed, [first])[0]?.id, 'f');
  assert.equal(sanitizeRouteModels(undefined, undefined), undefined);
});

test('broken entries are dropped without mixing up the others', () => {
  const got = sanitizeRouteModels({
    used: [null, { id: 'd', name: 'desk' }],
    slots: { studentDesk: { model: 1 }, studentChair: { model: 7 }, candle: 'x' },
    placed: [null, { model: 1 }, { model: 1, transform: onShelf.transform }],
  })!;
  assert.equal(got.slots?.studentDesk?.model, 1);
  assert.equal(got.slots?.studentDesk?.adjustment.scale, 1);
  assert.equal(got.slots?.studentChair, null);
  assert.equal(got.slots?.candle, null);
  assert.equal(got.placed.length, 1);
});

test('the material of each model is kept for each route', () => {
  const look = { colorTint: '#ff8080', roughnessFactor: 0.3, metalnessFactor: 1.5, normalScale: 2, emissiveFactor: 2 };
  const own = { used: [{ name: '椅子', material: look }, { name: '花', material: DEFAULT_MATERIAL_OVERRIDE }], placed: [] };
  const back = sanitizeRouteModels(JSON.parse(JSON.stringify(own)))!;
  assert.deepEqual(back.used[0].material, look);
  const plain = { ...back, used: back.used.map((m) => ({ ...m, material: { ...DEFAULT_MATERIAL_OVERRIDE } })) };
  assert.ok(!sameRouteModels(back, plain, []));
  assert.deepEqual(routeModelNames(back), ['椅子（質感も調整）', '花']);
});

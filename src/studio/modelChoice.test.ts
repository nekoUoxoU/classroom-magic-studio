import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SLOT_REPLACEMENTS } from './assets';
import {
  activeSlotAdjustments,
  addToHistory,
  candleSaucerFor,
  emptyModelChoice,
  flameOffsetFor,
  sanitizeModelChoice,
  slotAdjustmentFor,
  tweakKey,
} from './modelChoice';
import { splitModelSelection } from './modelFiles';

test('each model keeps its own tweaks; the built-in object has none', () => {
  const tweaks = {
    slots: { [tweakKey('studentDesk', 'a')]: { rotationDeg: 180, scale: 1.5, offsetY: 0 } },
    flames: { c: { x: 0, y: 0.05, z: 0 } },
    saucers: { c: false },
  };
  assert.equal(slotAdjustmentFor(tweaks, 'studentDesk', 'a').scale, 1.5);
  assert.equal(slotAdjustmentFor(tweaks, 'studentDesk', 'b').scale, 1);
  assert.equal(slotAdjustmentFor(tweaks, 'studentChair', 'a').scale, 1);
  assert.equal(slotAdjustmentFor(tweaks, 'studentDesk', null).rotationDeg, 0);
  assert.equal(flameOffsetFor(tweaks, 'c').y, 0.05);
  assert.equal(flameOffsetFor(tweaks, null).y, 0);
  assert.equal(candleSaucerFor(tweaks, 'c'), false);
  assert.equal(candleSaucerFor(tweaks, 'd'), true);
  assert.equal(candleSaucerFor(tweaks, null), true);
  const active = activeSlotAdjustments(tweaks, { ...DEFAULT_SLOT_REPLACEMENTS, studentDesk: 'a' });
  assert.equal(active.studentDesk?.rotationDeg, 180);
  assert.equal(active.studentChair?.scale, 1);
});

test('history lists each used model once per object', () => {
  const h = addToHistory(addToHistory(addToHistory({}, 'candle', 'a'), 'candle', 'b'), 'candle', 'a');
  assert.deepEqual(h, { candle: ['a', 'b'] });
});

test('saved choice drops deleted models and malformed values', () => {
  const choice = {
    replacements: { studentDesk: 'a', candle: 'gone', nope: 'a' },
    history: { studentDesk: ['a', 'gone'], candle: ['gone'], window: 'a' },
    tweaks: {
      slots: { 'studentDesk|a': { scale: 99 }, 'studentDesk|gone': { scale: 2 }, 'nope|a': {} },
      flames: { a: { y: 'x' }, gone: {} },
      saucers: { a: false, gone: false, b: 'x' },
    },
  };
  const got = sanitizeModelChoice(choice, (id) => id === 'a');
  assert.equal(got.replacements.studentDesk, 'a');
  assert.equal(got.replacements.candle, null);
  assert.deepEqual(got.history, { studentDesk: ['a'] });
  assert.deepEqual(got.tweaks.slots, { 'studentDesk|a': { rotationDeg: 0, scale: 3, offsetY: 0 } });
  assert.deepEqual(got.tweaks.saucers, { a: false });
  assert.deepEqual(got.tweaks.flames, { a: { x: 0, y: 0, z: 0 } });
  assert.deepEqual(sanitizeModelChoice(JSON.parse(JSON.stringify(got)), () => true), got);
  for (const raw of [null, 1, [], {}]) assert.deepEqual(sanitizeModelChoice(raw, () => true), emptyModelChoice());
});

test('picking several models at once gives one import per model', () => {
  const names = (list: string[]) => splitModelSelection(list, (n) => n);
  assert.deepEqual(names(['a.glb', 'b.GLB', 'c.zip']), [['a.glb'], ['b.GLB'], ['c.zip']]);
  // loose textures go with every glTF / FBX, which ignore the ones they do not use
  assert.deepEqual(names(['a.fbx', 'b.fbx', 't.png']), [['a.fbx', 't.png'], ['b.fbx', 't.png']]);
  // the same model in several formats is imported once, GLB first
  assert.deepEqual(names(['x/desk.fbx', 'x/desk.glb', 'x/t.png']), [['x/desk.glb', 'x/t.png']]);
  // a single model or nothing usable is passed on unchanged
  assert.deepEqual(names(['a.gltf', 'a.bin', 't.png']), [['a.gltf', 'a.bin', 't.png']]);
  assert.deepEqual(names(['readme.txt']), [['readme.txt']]);
});

test('saved placements survive a reload; broken ones and deleted models are dropped', () => {
  const vase = {
    id: 'i1',
    assetId: 'a',
    label: 'vase #1',
    transform: { position: [-0.75, 1.053, 6.2], rotationDeg: [0, 30, 0], scale: 1 },
    visible: true,
  };
  const placed = [vase, { ...vase, id: 'i2', assetId: 'gone' }, { ...vase, id: 'i3', transform: { scale: 1 } }, null];
  assert.deepEqual(sanitizeModelChoice({ placed, placedVersion: 6 }, (id) => id === 'a').placed, [vase]);
  const adjusted = { ...vase, initialTransform: { ...vase.transform, scale: 2 } };
  const keep = (i: unknown) => sanitizeModelChoice({ placed: [i], placedVersion: 6 }, () => true).placed;
  assert.deepEqual(keep(adjusted), [adjusted]);
  assert.deepEqual(keep({ ...vase, initialTransform: { scale: 1 } }), [vase]);
  // Saved before shelf decorations were enlarged.
  assert.equal(sanitizeModelChoice({ placed }, (id) => id === 'a').placed[0].transform.scale, 1.5);
  // Saved before the first spot was in the evening sun.
  const moved = sanitizeModelChoice({ placed, placedVersion: 2 }, (id) => id === 'a').placed[0].transform;
  assert.deepEqual([moved.position, moved.scale], [[-3.7, 1.053, 6.2], 1]);
});

test('flowers saved in a former standard size get the new one, hand-set sizes stay', () => {
  const flower = (scale: number) => ({
    id: `f${scale}`,
    assetId: 'a',
    label: 'flower',
    transform: { position: [-2.55, 1.053, 6.2], rotationDeg: [0, 90, 0], scale, droopDeg: 50 },
    initialTransform: { position: [-2.55, 1.053, 6.2], rotationDeg: [0, 90, 0], scale: 1.5, droopDeg: 50 },
    visible: true,
  });
  const got = sanitizeModelChoice({ placed: [flower(1.5), flower(2)], placedVersion: 3 }, () => true).placed;
  assert.deepEqual(got.map((i) => i.transform.scale), [3.8, 2]);
  assert.deepEqual(got.map((i) => i.initialTransform?.scale), [3.8, 3.8]);
  const later = sanitizeModelChoice({ placed: [flower(4.5), flower(2)], placedVersion: 5 }, () => true).placed;
  assert.deepEqual(later.map((i) => i.transform.scale), [3.8, 2]);
});

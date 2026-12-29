import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnimation, createKey, routesFromText, routesToText, sanitizeAnimation } from './cameraAnimation';
import { createRearShelfInstance, moveToRearShelfX, REAR_SHELF_POSITIONS } from './assets';
import { DEFAULT_CANDLE_SEQUENCE_SETTINGS } from './candleSequence';
import { defaultPosterSettings } from './posters/settings';
import { DEFAULT_STUDIO_STATE } from './presets';
import {
  applyRouteScene,
  applyShelf,
  captureShelf,
  captureRouteScene,
  imageRef,
  picturesOf,
  sameRouteScene,
  sanitizeRouteScene,
} from './routeScene';
import type { ImportedAssetMeta, StudioState } from './types';

const PAPER = 'data:image/png;base64,AAAA';
const night: StudioState = {
  ...DEFAULT_STUDIO_STATE,
  scene: { ...DEFAULT_STUDIO_STATE.scene, curtainOpenness: 0.1, curtainColor: 'navy' },
  windows: { ...DEFAULT_STUDIO_STATE.windows, individualOpenness: [0, 0.25, 0.5, 1] },
  curtainWind: { ...DEFAULT_STUDIO_STATE.curtainWind, strength: 2.345678 },
  camera: { ...DEFAULT_STUDIO_STATE.camera, mode: 'free', fov: 61, cinemaEnabled: true },
  lighting: { ...DEFAULT_STUDIO_STATE.lighting, performanceBoost: false, exposure: 1.2345 },
  candles: { ...DEFAULT_STUDIO_STATE.candles, individualLit: [true, false, true, false] },
  magic: {
    ...DEFAULT_STUDIO_STATE.magic,
    sparkAmount: 4,
    circleColor: null,
    paperTextureUrl: PAPER,
    paperTextureName: '紙.png',
  },
  environment: { ...DEFAULT_STUDIO_STATE.environment, timeOfDay: 'night', fogDensity: 0.01234 },
  posters: { ...defaultPosterSettings(), items: defaultPosterSettings().items.slice(0, 2) },
  weather: { type: 'thunder' } as StudioState['weather'],
};
const sequence = { ...DEFAULT_CANDLE_SEQUENCE_SETTINGS, igniteIntervalSec: 1.25 };
const saved = captureRouteScene(night, sequence);

test('saved settings bring the studio back, apart from the view and the drawing speed', () => {
  const back = applyRouteScene(DEFAULT_STUDIO_STATE, saved, new Map([[imageRef(PAPER), PAPER]]));
  assert.ok(sameRouteScene(captureRouteScene(back, saved.candleSequence), saved));
  assert.equal(back.environment.timeOfDay, 'night');
  assert.equal(back.magic.paperTextureUrl, PAPER);
  assert.equal(back.magic.circleColor, null);
  assert.deepEqual(back.windows.individualOpenness, [0, 0.25, 0.5, 1]);
  assert.equal(back.posters?.items.length, 2);
  assert.equal(back.weather?.type, 'thunder');
  assert.equal(back.camera.cinemaEnabled, true);
  assert.equal(back.camera.mode, DEFAULT_STUDIO_STATE.camera.mode);
  assert.equal(back.camera.fov, DEFAULT_STUDIO_STATE.camera.fov);
  assert.equal(back.lighting.performanceBoost, DEFAULT_STUDIO_STATE.lighting.performanceBoost);
  assert.equal(saved.candleSequence.igniteIntervalSec, 1.25);
});

test('pictures are kept by name only, and a missing one gives the standard paper', () => {
  assert.deepEqual(picturesOf(night), [PAPER]);
  assert.ok(!JSON.stringify(saved).includes(PAPER));
  const back = applyRouteScene(DEFAULT_STUDIO_STATE, saved, new Map());
  assert.equal(back.magic.paperTextureUrl, null);
  assert.equal(back.magic.paperTextureName, null);
});

test('a route keeps its settings through storage and through the copied text', () => {
  const route = {
    ...createAnimation('夜'),
    keys: [createKey({ position: [0, 1.5, 2], target: [0, 0.8, 0], fov: 40 }, 0)],
    scene: saved,
  };
  assert.deepEqual(sanitizeAnimation(JSON.parse(JSON.stringify(route)))?.scene, saved);
  assert.deepEqual(routesFromText(routesToText([route]))[0].scene, saved);
  assert.ok(!('scene' in routesFromText(routesToText([{ ...route, scene: undefined }]))[0]));
});

test('broken or foreign settings are repaired', () => {
  assert.equal(sanitizeRouteScene(undefined), null);
  assert.equal(sanitizeRouteScene('x'), null);
  const s = sanitizeRouteScene({
    environment: { timeOfDay: 'noon', fogDensity: 'x' },
    magic: { customImageUrl: 'https://example.com/x.png', sparkAmount: 99 },
    windows: { individualOpenness: 'abc' },
    exterior: null,
  })!;
  assert.equal(s.environment.timeOfDay, DEFAULT_STUDIO_STATE.environment.timeOfDay);
  assert.equal(s.environment.fogDensity, DEFAULT_STUDIO_STATE.environment.fogDensity);
  assert.equal(s.magic.customImageUrl, null);
  assert.equal(s.magic.sparkAmount, 5);
  assert.equal(s.windows.individualOpenness, null);
  assert.ok(s.exterior.trees);
});

test('optional settings without a default are kept', () => {
  const environment = { ...night.environment, addedLater: true };
  assert.equal(
    (captureRouteScene({ ...night, environment }, sequence).environment as typeof environment).addedLater,
    true,
  );
});

test('the flower on the shelf is kept with the route by name, and comes back in size and place', () => {
  const asset = (id: string, name: string) => ({ id, name, stats: { dimensions: [0.08, 0.18, 0.09] } }) as ImportedAssetMeta;
  const flower = asset('a', 'flower');
  const vase = asset('b', 'vase');
  const first = createRearShelfInstance(flower, [], true);
  const second = moveToRearShelfX(first, REAR_SHELF_POSITIONS[1].x);
  const shelf = captureShelf([second], [flower]);
  const scene = captureRouteScene(night, sequence, shelf);
  assert.deepEqual(sanitizeRouteScene(JSON.parse(JSON.stringify(scene)))?.shelf, [
    { model: 'flower', transform: second.transform },
  ]);
  assert.ok(!sameRouteScene(scene, captureRouteScene(night, sequence, captureShelf([first], [flower]))));
  assert.ok(sameRouteScene(scene, saved), 'routes without a shelf do not say anything about it');

  // Standing there: moved, and what is not saved is hidden.
  const other = createRearShelfInstance(vase, [first]);
  const moved = applyShelf([first, other], shelf, [flower, vase]).placed;
  assert.deepEqual(moved.map((i) => [i.id, i.visible]), [[first.id, true], [other.id, false]]);
  assert.deepEqual(captureShelf(moved, [flower, vase]), shelf);
  // Not placed yet: placed. Under another name: the flower that is there. No model: said so, nothing hidden.
  assert.deepEqual(captureShelf(applyShelf([], shelf, [flower]).placed, [flower]), shelf);
  assert.deepEqual(applyShelf([first], shelf, [asset('a', 'renamed')]).placed[0].transform, second.transform);
  assert.deepEqual(applyShelf([other], shelf, [vase]), { placed: [other], missing: ['flower'] });
});

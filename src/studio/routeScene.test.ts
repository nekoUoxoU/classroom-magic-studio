import assert from 'node:assert/strict';
import test from 'node:test';
import { startHistory } from './animationHistory';
import { createAnimation, createKey, routesFromText, routesToText, sanitizeAnimation } from './cameraAnimation';
import { DEFAULT_CANDLE_SEQUENCE_SETTINGS } from './candleSequence';
import { defaultPosterSettings } from './posters/settings';
import { DEFAULT_STUDIO_STATE } from './presets';
import {
  applyRouteScene,
  captureRouteScene,
  imageRef,
  isUntouchedScene,
  picturesOf,
  sameRouteScene,
  sanitizeRouteScene,
} from './routeScene';
import type { StudioState } from './types';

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

test('the building that this browser puts back by itself does not count as a change by hand', () => {
  const start = captureRouteScene(DEFAULT_STUDIO_STATE, sequence);
  const { exterior } = DEFAULT_STUDIO_STATE;
  const moved = { ...DEFAULT_STUDIO_STATE, exterior: { ...exterior, building: { ...exterior.building!, rotationDeg: 20 } } };
  assert.ok(!sameRouteScene(start, captureRouteScene(moved, sequence)));
  assert.ok(isUntouchedScene(start, captureRouteScene(moved, sequence)));
  assert.ok(!isUntouchedScene(start, captureRouteScene({ ...moved, curtainWind: night.curtainWind }, sequence)));
});

test('the route that was open last opens again', () => {
  const routes = [createAnimation('1'), { ...createAnimation('2'), id: 'second' }];
  assert.equal(startHistory(routes, 'second').currentId, 'second');
  assert.equal(startHistory(routes, 'gone').currentId, routes[0].id);
  assert.equal(startHistory(routes).currentId, routes[0].id);
});

test('a route keeps the evening style; without one or with an unknown one it is the plain evening', () => {
  const saved = (environment: object) =>
    sanitizeRouteScene({ environment: { timeOfDay: 'evening', ...environment } })!.environment.eveningStyle;
  assert.equal(saved({ eveningStyle: 'clouds' }), 'clouds');
  assert.equal(saved({}), 'plain');
  assert.equal(saved({ eveningStyle: 'storm' }), 'plain');
});

test('a route keeps the midnight style; older routes keep the plain midnight', () => {
  const saved = (environment: object) =>
    sanitizeRouteScene({ environment: { timeOfDay: 'midnight', ...environment } })!.environment.midnightStyle;
  assert.equal(saved({ midnightStyle: 'silver' }), 'silver');
  assert.equal(saved({}), 'plain');
  assert.equal(saved({ midnightStyle: 'storm' }), 'plain');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAKAI_SKY,
  MAKAI_SKY_RANGES,
  makaiMoonDirection,
  patchMakaiSky,
  resolveMakaiSky,
} from './makaiSky';
import { DEFAULT_STUDIO_STATE } from './presets';
import { clampExteriorSettings, EXTERIOR_TIME_MOODS } from './exterior';

test('missing 魔界 settings resolve to the defaults', () => {
  assert.deepEqual(resolveMakaiSky(undefined), DEFAULT_MAKAI_SKY);
  assert.deepEqual(resolveMakaiSky({}), DEFAULT_MAKAI_SKY);
  assert.deepEqual(DEFAULT_STUDIO_STATE.exterior.makai, DEFAULT_MAKAI_SKY);
});

test('moon, clouds and sky values are clamped to their ranges', () => {
  const s = resolveMakaiSky({
    veil: 9,
    moon: { radiusDeg: 100, elevationDeg: -5, azimuthDeg: 400, rimIntensity: -1, rimWidth: 3, glow: NaN, bodyColor: 'red' },
    clouds: { stretch: 0, opacity: 2, speed: -3, bandLow: 0.5, bandHigh: 0.2 },
  });
  assert.equal(s.veil, MAKAI_SKY_RANGES.veil[1]);
  assert.equal(s.moon.radiusDeg, MAKAI_SKY_RANGES.moon.radiusDeg[1]);
  assert.equal(s.moon.elevationDeg, MAKAI_SKY_RANGES.moon.elevationDeg[0]);
  assert.equal(s.moon.azimuthDeg, MAKAI_SKY_RANGES.moon.azimuthDeg[1]);
  assert.equal(s.moon.rimIntensity, 0);
  assert.equal(s.moon.rimWidth, MAKAI_SKY_RANGES.moon.rimWidth[1]);
  assert.equal(s.moon.glow, DEFAULT_MAKAI_SKY.moon.glow);
  assert.equal(s.moon.bodyColor, DEFAULT_MAKAI_SKY.moon.bodyColor);
  assert.equal(s.clouds.stretch, 1);
  assert.equal(s.clouds.opacity, 1);
  assert.equal(s.clouds.speed, 0);
  assert.ok(s.clouds.bandHigh > s.clouds.bandLow);
});

test('a patch changes only the given fields', () => {
  const s = patchMakaiSky(DEFAULT_MAKAI_SKY, { moon: { radiusDeg: 9 } });
  assert.equal(s.moon.radiusDeg, 9);
  assert.equal(s.moon.rimColor, DEFAULT_MAKAI_SKY.moon.rimColor);
  assert.deepEqual(s.clouds, DEFAULT_MAKAI_SKY.clouds);
  const ext = clampExteriorSettings(DEFAULT_STUDIO_STATE.exterior, { makai: { clouds: { stretch: 6 } } });
  assert.equal(ext.makai?.clouds.stretch, 6);
  assert.equal(ext.makai?.moon.radiusDeg, DEFAULT_MAKAI_SKY.moon.radiusDeg);
});

test('the default moon sits out of the windows (-X), above the horizon', () => {
  const [x, y, z] = makaiMoonDirection(DEFAULT_MAKAI_SKY.moon);
  assert.ok(x < -0.9);
  assert.ok(y > 0.2);
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
  assert.ok(Math.abs(z) < 0.3);
});

test('魔界 has an exterior mood without stars', () => {
  assert.equal(EXTERIOR_TIME_MOODS.makai.starAmount, 0);
});

test('教室の明るさ defaults to 1 and is clamped to its range', () => {
  assert.equal(resolveMakaiSky(undefined).roomBrightness, 1);
  assert.equal(resolveMakaiSky({ ...DEFAULT_MAKAI_SKY, roomBrightness: 9 }).roomBrightness, 2.5);
  assert.equal(resolveMakaiSky({ ...DEFAULT_MAKAI_SKY, roomBrightness: 0 }).roomBrightness, 0.3);
});

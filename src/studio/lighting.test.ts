import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUALITY_CONFIGS,
  QUALITY_PRESET_ORDER,
  SUN_TARGET_CENTER,
  applyQualityPresetPatch,
  clampLightingPatch,
  computeSunPosition,
  getTimeOfDayLightingPatch,
} from './lighting';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_ORDER } from './presets';

test('quality presets scale shadow map resolution and sampling monotonically', () => {
  assert.deepEqual(QUALITY_PRESET_ORDER, ['LOW', 'MEDIUM', 'HIGH', 'ULTRA']);
  for (let i = 1; i < QUALITY_PRESET_ORDER.length; i++) {
    const prev = QUALITY_CONFIGS[QUALITY_PRESET_ORDER[i - 1]];
    const curr = QUALITY_CONFIGS[QUALITY_PRESET_ORDER[i]];
    assert.ok(curr.shadowMapSize > prev.shadowMapSize);
    assert.ok(curr.volumetricSteps > prev.volumetricSteps);
    assert.ok(curr.dustCount > prev.dustCount);
  }
  const lowPatch = applyQualityPresetPatch('LOW');
  assert.equal(lowPatch.aoEnabled, false);
  assert.equal(lowPatch.bloomEnabled, false);
  const ultraPatch = applyQualityPresetPatch('ULTRA');
  assert.equal(ultraPatch.shadowQuality, 'ULTRA');
  assert.equal(ultraPatch.aoEnabled, true);
});

test('computeSunPosition places sun outside left window wall (-X) and responds to elevation/azimuth', () => {
  const lowSun = computeSunPosition(12, 0);
  const highSun = computeSunPosition(55, 0);
  assert.ok(lowSun[0] < -4.3, 'sun must remain outside the left window wall');
  assert.ok(highSun[1] > lowSun[1], 'higher elevation raises sun Y');
  assert.ok(Math.abs(lowSun[2] - SUN_TARGET_CENTER[2]) < 0.01);

  const frontAngled = computeSunPosition(20, -35);
  const backAngled = computeSunPosition(20, 35);
  assert.ok(frontAngled[2] < SUN_TARGET_CENTER[2]);
  assert.ok(backAngled[2] > SUN_TARGET_CENTER[2]);
});

test('time of day lighting patches differentiate evening warm low angle from day bright high angle', () => {
  for (const tod of TIME_OF_DAY_ORDER) {
    const patch = getTimeOfDayLightingPatch({ timeOfDay: tod });
    assert.ok(patch.sunIntensity > 0);
    assert.ok(patch.sunColor.startsWith('#'));
    assert.ok(patch.volumetricColor.startsWith('#'));
  }
  const day = getTimeOfDayLightingPatch({ timeOfDay: 'day' });
  const evening = getTimeOfDayLightingPatch({ timeOfDay: 'evening' });
  assert.ok(day.sunElevationDeg > evening.sunElevationDeg + 20);
  assert.ok(evening.volumetricIntensity > day.volumetricIntensity);
});

test('clampLightingPatch enforces valid optical and shader bounds', () => {
  const clamped = clampLightingPatch(DEFAULT_STUDIO_STATE.lighting, {
    sunIntensity: 99,
    sunElevationDeg: -10,
    shadowDarkness: 0,
    shadowSoftness: 20,
    exposure: 5,
    contrast: 0.1,
    colorTone: -5,
    aoRadius: 10,
    dustAmount: -1,
  });
  assert.equal(clamped.sunIntensity, 6.0);
  assert.equal(clamped.sunElevationDeg, 4);
  assert.equal(clamped.shadowDarkness, 0.1);
  assert.equal(clamped.shadowSoftness, 5.0);
  assert.equal(clamped.exposure, 2.0);
  assert.equal(clamped.contrast, 0.75);
  assert.equal(clamped.colorTone, -1.0);
  assert.equal(clamped.aoRadius, 1.2);
  assert.equal(clamped.dustAmount, 0);
});

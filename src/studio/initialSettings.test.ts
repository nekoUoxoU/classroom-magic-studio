import assert from 'node:assert/strict';
import test from 'node:test';
import { getInitialSettings } from './initialSettings';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS } from './presets';

test('the starting time of day gives the starting settings', () => {
  const { timeOfDay } = DEFAULT_STUDIO_STATE.environment;
  const initial = getInitialSettings({ timeOfDay });
  assert.deepEqual(initial.lighting, DEFAULT_STUDIO_STATE.lighting);
  assert.deepEqual(initial.scene, DEFAULT_STUDIO_STATE.scene);
});

test('sun and fog go back to the values of the chosen time of day', () => {
  for (const timeOfDay of TIME_OF_DAY_ORDER) {
    const initial = getInitialSettings({ timeOfDay });
    assert.equal(initial.environment.fogDensity, TIME_OF_DAY_PRESETS[timeOfDay].fogDensity);
    assert.equal(initial.lighting.exposure, DEFAULT_STUDIO_STATE.lighting.exposure);
  }
  const day = getInitialSettings({ timeOfDay: 'day' });
  assert.equal(day.lighting.sunElevationDeg, TIME_OF_DAY_PRESETS.day.sunElevationDeg);
  assert.equal(getInitialSettings({ timeOfDay: 'morning' }).scene.curtainOpenness, 0.5);
  assert.equal(day.scene.curtainOpenness, 0.72);
});

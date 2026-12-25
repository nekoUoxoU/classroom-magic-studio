import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MORNING_CURTAINS,
  NEUTRAL_LOOK,
  curtainsForTimeOfDay,
  getCinematicLook,
  resolveCinemaCamera,
} from './cinematic';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_ORDER } from './presets';

test('only the morning has a cinematic look', () => {
  for (const tod of TIME_OF_DAY_ORDER) {
    assert.equal(getCinematicLook(tod) === NEUTRAL_LOOK, tod !== 'morning', tod);
  }
});

test('morning draws the standard curtains and puts them back afterwards', () => {
  const scene = DEFAULT_STUDIO_STATE.scene;
  const morning = curtainsForTimeOfDay(scene, 'evening', 'morning');
  assert.equal(morning.curtainOpenness, MORNING_CURTAINS.curtainOpenness);
  assert.equal(morning.curtainBlackout, MORNING_CURTAINS.curtainBlackout);
  assert.deepEqual(curtainsForTimeOfDay(morning, 'morning', 'day'), scene);
});

test('curtains the user has set are left alone', () => {
  const scene = { ...DEFAULT_STUDIO_STATE.scene, curtainOpenness: 0.9 };
  assert.equal(curtainsForTimeOfDay(scene, 'evening', 'morning'), scene);
  assert.equal(curtainsForTimeOfDay(scene, 'morning', 'day'), scene);
  const reopened = { ...scene, ...MORNING_CURTAINS, curtainOpenness: 1 };
  assert.equal(curtainsForTimeOfDay(reopened, 'morning', 'day'), reopened);
  // Pressing 朝 again keeps curtains that were opened by hand during the morning
  assert.equal(curtainsForTimeOfDay(DEFAULT_STUDIO_STATE.scene, 'morning', 'morning'), DEFAULT_STUDIO_STATE.scene);
});

test('the cinema camera is off by default and old / broken settings are safe', () => {
  assert.equal(resolveCinemaCamera(DEFAULT_STUDIO_STATE.camera).enabled, false);
  assert.deepEqual(resolveCinemaCamera({}), { enabled: false, blur: 0.5, glow: 0.5, grain: 0.35, focus: 'auto' });
  const broken = resolveCinemaCamera({ cinemaEnabled: true, cinemaBlur: 9, cinemaGlow: Number.NaN, cinemaGrain: -1 });
  assert.deepEqual(broken, { enabled: true, blur: 1, glow: 0.5, grain: 0, focus: 'auto' });
});

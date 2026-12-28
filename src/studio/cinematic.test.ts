import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MORNING_CURTAINS,
  NEUTRAL_LOOK,
  curtainsForTimeOfDay,
  getCinematicLook,
  resolveCinemaCamera,
  resolveMorningStyle,
} from './cinematic';
import { getTimeOfDayExteriorPatch } from './exterior';
import { clampLightingPatch, getTimeOfDayLightingPatch } from './lighting';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS, getEnvironmentPreset } from './presets';

test('only the morning has a cinematic look', () => {
  for (const tod of TIME_OF_DAY_ORDER) {
    assert.equal(getCinematicLook({ timeOfDay: tod, morningDawn: true }) === NEUTRAL_LOOK, tod !== 'morning', tod);
  }
});

test('morning draws the standard curtains and puts them back afterwards', () => {
  const scene = curtainsForTimeOfDay(DEFAULT_STUDIO_STATE.scene, 'morning', 'evening');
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

test('the morning switches combine, and do nothing at other times of day', () => {
  const morning = { timeOfDay: 'morning' } as const;
  const off = getEnvironmentPreset(morning);
  assert.equal(off, TIME_OF_DAY_PRESETS.morning);
  const dawn = getEnvironmentPreset({ ...morning, morningDawn: true });
  const leaves = getEnvironmentPreset({ ...morning, morningLeaves: true });
  const both = { ...morning, morningDawn: true, morningLeaves: true };
  assert.notEqual(dawn.sunColor, off.sunColor);
  assert.notEqual(leaves.sunColor, off.sunColor);
  // Both on: dawn colours, leaf beams
  assert.deepEqual(getEnvironmentPreset(both), dawn);
  assert.equal(getCinematicLook(both), getCinematicLook({ ...morning, morningDawn: true }));
  assert.deepEqual(resolveMorningStyle(both), { dawn: true, leaves: true });
  const day = { ...both, timeOfDay: 'day' } as const;
  assert.equal(getEnvironmentPreset(day), TIME_OF_DAY_PRESETS.day);
  assert.deepEqual(resolveMorningStyle(day), { dawn: false, leaves: false });
  assert.equal(getTimeOfDayLightingPatch(both).sunColor, dawn.sunColor);
});

test('the studio opens in the morning, just as if 朝 had been picked', () => {
  const start = DEFAULT_STUDIO_STATE;
  assert.equal(start.environment.timeOfDay, 'morning');
  const evening = {
    scene: curtainsForTimeOfDay(start.scene, 'morning', 'evening'),
    lighting: clampLightingPatch(start.lighting, getTimeOfDayLightingPatch({ timeOfDay: 'evening' })),
    exterior: getTimeOfDayExteriorPatch('evening', start.exterior),
  };
  assert.notDeepEqual(evening.scene, start.scene);
  assert.deepEqual(curtainsForTimeOfDay(evening.scene, 'evening', 'morning'), start.scene);
  assert.deepEqual(clampLightingPatch(evening.lighting, getTimeOfDayLightingPatch({ timeOfDay: 'morning' })), start.lighting);
  assert.deepEqual(getTimeOfDayExteriorPatch('morning', evening.exterior), start.exterior);
  assert.equal(start.environment.fogDensity, TIME_OF_DAY_PRESETS.morning.fogDensity);
});

test('every morning style splits the light into rays, and contrast only runs with smoothing', () => {
  assert.equal(NEUTRAL_LOOK.shaftRays, 0);
  assert.equal(NEUTRAL_LOOK.shaftContrast, 1);
  assert.equal(NEUTRAL_LOOK.shaftFalloff, 1);
  for (const morningDawn of [false, true]) {
    for (const morningLeaves of [false, true]) {
      const look = getCinematicLook({ timeOfDay: 'morning', morningDawn, morningLeaves });
      assert.ok(look.shaftRays > 0 && look.shaftContrast > 1);
      assert.ok(look.shaftSmooth);
    }
  }
});

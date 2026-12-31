import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MORNING_CURTAINS,
  NEUTRAL_LOOK,
  curtainsForEnvironment,
  getCinematicLook,
  resolveCinemaCamera,
  resolveMorningStyle,
} from './cinematic';
import { EVENING_STYLES, EVENING_STYLE_ORDER } from './evening';
import { EXTERIOR_TIME_MOODS, getExteriorMood, getTimeOfDayExteriorPatch } from './exterior';
import { clampLightingPatch, getMorningStyleLightingPatch, getNightStyleLightingPatch, getTimeOfDayLightingPatch } from './lighting';
import { DEFAULT_STUDIO_STATE, TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS, getEnvironmentPreset } from './presets';
import { MIDNIGHT_STYLES, MIDNIGHT_STYLE_ORDER, weatherForEnvironment } from './midnight';
import type { EveningStyle, MidnightStyle, MorningSwitches } from './types';
import { DEFAULT_WEATHER_SETTINGS, patchWeather } from './weather';

test('only the morning has a cinematic look', () => {
  for (const tod of TIME_OF_DAY_ORDER) {
    assert.equal(getCinematicLook({ timeOfDay: tod, morningDawn: true }) === NEUTRAL_LOOK, tod !== 'morning', tod);
  }
});

test('morning draws the standard curtains and puts them back afterwards', () => {
  const scene = curtainsForEnvironment(DEFAULT_STUDIO_STATE.scene, { timeOfDay: 'morning' }, { timeOfDay: 'evening' });
  const morning = curtainsForEnvironment(scene, { timeOfDay: 'evening' }, { timeOfDay: 'morning' });
  assert.equal(morning.curtainOpenness, MORNING_CURTAINS.curtainOpenness);
  assert.equal(morning.curtainBlackout, MORNING_CURTAINS.curtainBlackout);
  assert.deepEqual(curtainsForEnvironment(morning, { timeOfDay: 'morning' }, { timeOfDay: 'day' }), scene);
});

test('curtains the user has set are left alone', () => {
  const scene = { ...DEFAULT_STUDIO_STATE.scene, curtainOpenness: 0.9 };
  assert.equal(curtainsForEnvironment(scene, { timeOfDay: 'evening' }, { timeOfDay: 'morning' }), scene);
  assert.equal(curtainsForEnvironment(scene, { timeOfDay: 'morning' }, { timeOfDay: 'day' }), scene);
  const reopened = { ...scene, ...MORNING_CURTAINS, curtainOpenness: 1 };
  assert.equal(curtainsForEnvironment(reopened, { timeOfDay: 'morning' }, { timeOfDay: 'day' }), reopened);
  // Pressing 朝 again keeps curtains that were opened by hand during the morning
  assert.equal(curtainsForEnvironment(DEFAULT_STUDIO_STATE.scene, { timeOfDay: 'morning' }, { timeOfDay: 'morning' }), DEFAULT_STUDIO_STATE.scene);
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
  // Both on: dawn colours, leaf beams from the leaves' direction
  const { sunElevationDeg, sunAzimuthDeg } = leaves;
  assert.deepEqual(getEnvironmentPreset(both), { ...dawn, sunElevationDeg, sunAzimuthDeg });
  assert.equal(getCinematicLook(both), getCinematicLook({ ...morning, morningDawn: true }));
  assert.deepEqual(resolveMorningStyle(both), { dawn: true, leaves: true, rays: 1, dawnSun: 0 });
  const day = { ...both, timeOfDay: 'day' } as const;
  assert.equal(getEnvironmentPreset(day), TIME_OF_DAY_PRESETS.day);
  assert.deepEqual(resolveMorningStyle(day), { dawn: false, leaves: false, rays: 0, dawnSun: 0 });
  assert.equal(getTimeOfDayLightingPatch(both).sunColor, dawn.sunColor);
});

test('the studio opens in the morning, just as if 朝 had been picked', () => {
  const start = DEFAULT_STUDIO_STATE;
  assert.equal(start.environment.timeOfDay, 'morning');
  const evening = {
    scene: curtainsForEnvironment(start.scene, { timeOfDay: 'morning' }, { timeOfDay: 'evening' }),
    lighting: clampLightingPatch(start.lighting, getTimeOfDayLightingPatch({ timeOfDay: 'evening' })),
    exterior: getTimeOfDayExteriorPatch('evening', start.exterior),
  };
  assert.notDeepEqual(evening.scene, start.scene);
  assert.deepEqual(curtainsForEnvironment(evening.scene, { timeOfDay: 'evening' }, { timeOfDay: 'morning' }), start.scene);
  assert.deepEqual(clampLightingPatch(evening.lighting, getTimeOfDayLightingPatch(start.environment)), start.lighting);
  assert.deepEqual(getTimeOfDayExteriorPatch('morning', evening.exterior), start.exterior);
  assert.equal(start.environment.fogDensity, TIME_OF_DAY_PRESETS.morning.fogDensity);
});

test('picking the morning starts with the dawn and the leaves', () => {
  const { environment } = DEFAULT_STUDIO_STATE;
  const picked = resolveMorningStyle({ ...environment, timeOfDay: 'morning' });
  assert.deepEqual(picked, { dawn: true, leaves: true, rays: 1, dawnSun: 0 });
  // Settings saved before the switches were on by default keep their look
  assert.deepEqual(resolveMorningStyle({ timeOfDay: 'morning' }), { dawn: false, leaves: false, rays: 1, dawnSun: 0 });
});

const morning = { timeOfDay: 'morning' } as const;

test('the dawn only moves the sun with its own switch', () => {
  for (const morningLeaves of [false, true]) {
    const off = getEnvironmentPreset({ ...morning, morningLeaves });
    const on = getEnvironmentPreset({ ...morning, morningLeaves, morningDawn: true });
    assert.equal(on.sunElevationDeg, off.sunElevationDeg);
    assert.equal(on.sunAzimuthDeg, off.sunAzimuthDeg);
    const low = getEnvironmentPreset({ ...morning, morningLeaves, morningDawn: true, morningDawnSun: true });
    assert.ok(low.sunElevationDeg < off.sunElevationDeg);
    // Without the dawn its sun switch does nothing
    assert.equal(getEnvironmentPreset({ ...morning, morningLeaves, morningDawnSun: true }).sunElevationDeg, off.sunElevationDeg);
  }
});

test('morning switches only touch the sun sliders they are about', () => {
  // A sun moved with the sliders
  const plain = clampLightingPatch(DEFAULT_STUDIO_STATE.lighting, getTimeOfDayLightingPatch(morning));
  const moved = { ...plain, sunElevationDeg: 33, sunAzimuthDeg: 12, sunIntensity: 3 };
  const change = (before: MorningSwitches, patch: MorningSwitches) =>
    clampLightingPatch(moved, getMorningStyleLightingPatch({ ...morning, ...before, ...patch }, patch));
  const base = getEnvironmentPreset(morning);

  const dawn = change({}, { morningDawn: true });
  assert.deepEqual([dawn.sunElevationDeg, dawn.sunAzimuthDeg], [33, 12]);
  assert.notEqual(dawn.sunColor, moved.sunColor);

  const low = change({ morningDawn: true }, { morningDawnSun: true });
  assert.deepEqual([low.sunElevationDeg, low.sunAzimuthDeg, low.sunIntensity], [9, -22, 3]);
  const back = change({ morningDawn: true, morningDawnSun: true }, { morningDawnSun: false });
  assert.equal(back.sunElevationDeg, base.sunElevationDeg);
  // Leaving the dawn takes its low sun along
  assert.equal(change({ morningDawn: true, morningDawnSun: true }, { morningDawn: false }).sunElevationDeg, base.sunElevationDeg);

  assert.deepEqual(change({}, { morningRays: false }), clampLightingPatch(moved, {}));
});

test('every morning style has distinct rays, which can be switched off', () => {
  assert.equal(NEUTRAL_LOOK.shaftRays, 0);
  assert.equal(NEUTRAL_LOOK.shaftContrast, 1);
  assert.equal(NEUTRAL_LOOK.shaftFalloff, 1);
  assert.equal(NEUTRAL_LOOK.shaftAway, 1);
  assert.equal(NEUTRAL_LOOK.shaftBlend, 0);
  assert.equal(NEUTRAL_LOOK.flameGain, 1);
  for (const morningDawn of [false, true]) {
    for (const morningLeaves of [false, true]) {
      const rays = getCinematicLook({ ...morning, morningDawn, morningLeaves });
      const soft = getCinematicLook({ ...morning, morningDawn, morningLeaves, morningRays: false });
      assert.ok(rays.shaftRays > 0 && rays.shaftContrast > 1);
      assert.ok(soft.shaftRays === 0 && soft.shaftContrast === 1);
      // Strong rays settle on the furniture instead of washing it out
      assert.ok(rays.shaftBlend === 1 && soft.shaftBlend === 0);
      for (const look of [rays, soft]) {
        // Contrast needs smoothing; only a trace is left with the sun behind the camera
        assert.ok(look.shaftSmooth);
        assert.ok(look.shaftAway < 0.2);
      }
    }
  }
});

test('the amounts grade the rays and the turn of the sun', () => {
  const looks = [0.1, 0.5, 1, 1.5, 2].map((morningRaysAmount) => getCinematicLook({ ...morning, morningRaysAmount }));
  for (let i = 1; i < looks.length; i++) {
    assert.ok(looks[i].shaftGain > looks[i - 1].shaftGain);
    assert.ok(looks[i].shaftContrast > looks[i - 1].shaftContrast);
    assert.ok(looks[i].shaftFalloff < looks[i - 1].shaftFalloff && looks[i].shaftFalloff >= 0);
    assert.ok(looks[i].shaftRays >= looks[i - 1].shaftRays && looks[i].shaftRays <= 1);
  }
  // Older and broken settings get the standard rays; the amount does not undo the switch
  assert.equal(getCinematicLook({ ...morning, morningRaysAmount: Number.NaN }), getCinematicLook(morning));
  assert.equal(getCinematicLook({ ...morning, morningRays: false, morningRaysAmount: 2 }).shaftRays, 0);

  const dawn = { ...morning, morningDawn: true, morningDawnSun: true };
  const elevation = (morningDawnSunAmount: number) =>
    getEnvironmentPreset({ ...dawn, morningDawnSunAmount }).sunElevationDeg;
  assert.deepEqual([elevation(0.5), elevation(1), elevation(9)], [12, 9, 9]);
  // Only the turn of the sun moves it, and only while it is switched on
  assert.deepEqual(getMorningStyleLightingPatch({ ...dawn, morningDawnSunAmount: 0.5 }, { morningDawnSunAmount: 0.5 }), {
    sunElevationDeg: 12,
    sunAzimuthDeg: -21,
  });
  assert.deepEqual(getMorningStyleLightingPatch({ ...dawn, morningDawnSun: false }, { morningDawnSunAmount: 0.5 }), {});
  assert.deepEqual(getMorningStyleLightingPatch({ ...morning, morningRaysAmount: 0.5 }, { morningRaysAmount: 0.5 }), {});
});

test('only the morning changes how the floor answers the sun, with every switch', () => {
  assert.equal(NEUTRAL_LOOK.floorKnee, NEUTRAL_LOOK.highlightKnee);
  assert.equal(NEUTRAL_LOOK.floorSunLit, 1);
  assert.deepEqual(NEUTRAL_LOOK.floorSunGlare, [1, 1, 1]);
  for (const morningDawn of [true, false]) {
    for (const morningLeaves of [true, false]) {
      for (const morningRays of [true, false]) {
        const look = getCinematicLook({ timeOfDay: 'morning', morningDawn, morningLeaves, morningRays });
        // The glare glows past the limit that keeps desks from washing out ...
        assert.ok(look.floorKnee > look.highlightKnee);
        // ... and the wood around it stays darker, so the glare stands out
        assert.ok(look.floorSunLit < 1);
      }
    }
  }
});

test('床の照り返し grades the glare on the floor and nothing else', () => {
  const standard = getCinematicLook(morning);
  const at = (morningFloorGlare: number) => getCinematicLook({ ...morning, morningFloorGlare });
  assert.equal(at(1), standard);
  assert.equal(at(Number.NaN), standard);
  assert.deepEqual(at(0).floorSunGlare, [0, 0, 0]);
  assert.ok(at(2).floorSunGlare[0] > standard.floorSunGlare[0] && at(2).floorKnee > standard.floorKnee);
  for (const amount of [0, 0.5, 2]) {
    const { floorKnee, floorSunGlare } = standard;
    assert.deepEqual({ ...at(amount), floorKnee, floorSunGlare }, standard);
  }
  assert.equal(getCinematicLook({ timeOfDay: 'evening', morningFloorGlare: 2 }), NEUTRAL_LOOK);
});

test('夜: the four switches combine; all off is the plain night', () => {
  const plain = { timeOfDay: 'night' } as const;
  assert.equal(getCinematicLook(plain), NEUTRAL_LOOK);
  assert.equal(getEnvironmentPreset(plain), TIME_OF_DAY_PRESETS.night);
  for (const key of ['nightMoonbeams', 'nightClouds', 'nightCandles', 'nightStars'] as const) {
    const on = { ...plain, [key]: true };
    assert.notEqual(getCinematicLook(on), NEUTRAL_LOOK, key);
    assert.equal(getEnvironmentPreset(on).sunAzimuthDeg, -29, key);
    assert.equal(getCinematicLook({ ...on, timeOfDay: 'midnight' }), NEUTRAL_LOOK, key);
  }
  const beams = getCinematicLook({ ...plain, nightMoonbeams: true });
  const strong = getCinematicLook({ ...plain, nightMoonbeams: true, nightMoonbeamsAmount: 2 });
  const withCandles = getCinematicLook({ ...plain, nightMoonbeams: true, nightCandles: true });
  assert.ok(strong.shaftGain > beams.shaftGain);
  assert.ok(withCandles.candleGain > 1 && withCandles.sunGain < beams.sunGain);
  assert.ok(withCandles.shaftRays > 0);
});

test('夜: switching between the moods keeps a moon placed with the sliders', () => {
  const a = { timeOfDay: 'night', nightMoonbeams: true } as const;
  const none = { timeOfDay: 'night', nightMoonbeams: false } as const;
  assert.equal('sunAzimuthDeg' in getNightStyleLightingPatch(a, { ...a, nightStars: true }, { nightStars: true }), false);
  assert.equal(getNightStyleLightingPatch(a, none, { nightMoonbeams: false }).sunElevationDeg, TIME_OF_DAY_PRESETS.night.sunElevationDeg);
  assert.deepEqual(getNightStyleLightingPatch(a, a, { nightMoonbeamsAmount: 0.5 }), {});
});

test('each evening style has its own light, sky and look; the plain one is the old evening', () => {
  const evening = { timeOfDay: 'evening' } as const;
  const presets = new Set<string>();
  for (const eveningStyle of EVENING_STYLE_ORDER) {
    const env = { ...evening, eveningStyle };
    presets.add(JSON.stringify([getEnvironmentPreset(env), getExteriorMood(env)]));
    assert.equal(getCinematicLook(env) === NEUTRAL_LOOK, eveningStyle === 'plain', eveningStyle);
    // The sliders hold what the style asks for, unclamped
    const patch = getTimeOfDayLightingPatch(env);
    assert.deepEqual(clampLightingPatch(DEFAULT_STUDIO_STATE.lighting, patch), { ...DEFAULT_STUDIO_STATE.lighting, ...patch });
  }
  assert.equal(presets.size, EVENING_STYLE_ORDER.length);
  // Older settings have no style
  assert.equal(getEnvironmentPreset(evening), TIME_OF_DAY_PRESETS.evening);
  assert.deepEqual(getExteriorMood(evening), EXTERIOR_TIME_MOODS.evening);
  assert.equal(getEnvironmentPreset({ timeOfDay: 'night', eveningStyle: 'beams' }), TIME_OF_DAY_PRESETS.night);
});

test('evening styles change standard curtains only, and other times of day put them back', () => {
  const start = DEFAULT_STUDIO_STATE;
  const env = (eveningStyle: EveningStyle) => ({ ...start.environment, timeOfDay: 'evening', eveningStyle }) as const;
  const day = { ...start.environment, timeOfDay: 'day' } as const;
  const standard = curtainsForEnvironment(start.scene, start.environment, day);
  let scene = standard;
  let from: Parameters<typeof curtainsForEnvironment>[1] = day;
  for (const id of EVENING_STYLE_ORDER) {
    scene = curtainsForEnvironment(scene, from, env(id));
    from = env(id);
    assert.equal(scene.curtainOpenness, EVENING_STYLES[id].curtains?.curtainOpenness ?? standard.curtainOpenness, id);
  }
  assert.deepEqual(curtainsForEnvironment(scene, from, day), standard);
  const own = { ...standard, curtainOpenness: 0.3 };
  assert.equal(curtainsForEnvironment(own, day, env('beams')), own);
});

test('each midnight style has its own light, sky and look; the plain one is the old midnight', () => {
  const midnight = { timeOfDay: 'midnight' } as const;
  const presets = new Set<string>();
  for (const midnightStyle of MIDNIGHT_STYLE_ORDER) {
    const env = { ...midnight, midnightStyle };
    presets.add(JSON.stringify([getEnvironmentPreset(env), getExteriorMood(env)]));
    assert.equal(getCinematicLook(env) === NEUTRAL_LOOK, midnightStyle === 'plain', midnightStyle);
    const patch = getTimeOfDayLightingPatch(env);
    assert.deepEqual(clampLightingPatch(DEFAULT_STUDIO_STATE.lighting, patch), { ...DEFAULT_STUDIO_STATE.lighting, ...patch });
  }
  assert.equal(presets.size, MIDNIGHT_STYLE_ORDER.length);
  assert.equal(getEnvironmentPreset(midnight), TIME_OF_DAY_PRESETS.midnight);
  assert.deepEqual(getExteriorMood(midnight), EXTERIOR_TIME_MOODS.midnight);
  assert.equal(getEnvironmentPreset({ timeOfDay: 'night', midnightStyle: 'silver' }), TIME_OF_DAY_PRESETS.night);
  assert.equal(getCinematicLook({ timeOfDay: 'evening', midnightStyle: 'silver' }), NEUTRAL_LOOK);
});

test('midnight styles change standard curtains only, and the day puts them back', () => {
  const start = DEFAULT_STUDIO_STATE;
  const env = (midnightStyle: MidnightStyle) => ({ ...start.environment, timeOfDay: 'midnight', midnightStyle }) as const;
  const day = { ...start.environment, timeOfDay: 'day' } as const;
  const standard = curtainsForEnvironment(start.scene, start.environment, day);
  let scene = standard;
  let from: Parameters<typeof curtainsForEnvironment>[1] = day;
  for (const id of MIDNIGHT_STYLE_ORDER) {
    scene = curtainsForEnvironment(scene, from, env(id));
    from = env(id);
    assert.equal(scene.curtainOpenness, MIDNIGHT_STYLES[id].curtains?.curtainOpenness ?? standard.curtainOpenness, id);
  }
  assert.deepEqual(curtainsForEnvironment(scene, from, day), standard);
});

test('遠雷 switches the lightning on and off again; other changes leave the weather alone', () => {
  const thunder = { timeOfDay: 'midnight', midnightStyle: 'thunder' } as const;
  const silver = { timeOfDay: 'midnight', midnightStyle: 'silver' } as const;
  const own = patchWeather(DEFAULT_WEATHER_SETTINGS, { thunder: { intervalMinSec: 7 } });
  const on = weatherForEnvironment(own, silver, thunder);
  assert.equal(on.type, 'thunder');
  assert.equal(on.thunder.intervalMinSec, 7);
  assert.equal(weatherForEnvironment(on, thunder, silver).type, 'clear');
  assert.equal(weatherForEnvironment(on, thunder, { ...thunder, timeOfDay: 'day' }).type, 'clear');
  assert.equal(weatherForEnvironment(on, silver, { ...silver, timeOfDay: 'makai' }).type, 'thunder');
  assert.equal(weatherForEnvironment(own, { ...thunder, timeOfDay: 'day' }, thunder).type, 'thunder');
});

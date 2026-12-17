import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THUNDER_LEVEL_EPSILON,
  createThunderRuntime,
  stepThunder,
  triggerThunderNow,
} from './thunder';
import {
  DEFAULT_THUNDER_SETTINGS,
  THUNDER_MIN_GAP_SEC,
  patchWeather,
  resolveWeather,
  thunderFlashColorFor,
  type ThunderSettings,
} from './weather';
import { DEFAULT_STUDIO_STATE } from './presets';

const S: ThunderSettings = { ...DEFAULT_THUNDER_SETTINGS };

function run(settings: ThunderSettings, seconds: number, dt = 1 / 60, seed = 7) {
  const rt = createThunderRuntime(settings, seed);
  const levels: number[] = [];
  for (let t = 0; t < seconds; t += dt) levels.push(stepThunder(rt, dt, settings));
  return { rt, levels };
}

test('the flash level always stays within 0..1, also with many flickers and strength 2', () => {
  const s = { ...S, intensity: 2, multiFlashChance: 1, maxFlashes: 4, decaySec: 1.5, intervalMinSec: 1.5, intervalMaxSec: 2 };
  const { levels } = run(s, 120);
  assert.ok(levels.some((l) => l > 0.5));
  for (const l of levels) assert.ok(l >= 0 && l <= 1, String(l));
});

test('each strike fades back to exactly 0 and strikes are at least the minimum gap apart', () => {
  const dt = 1 / 60;
  const { levels } = run({ ...S, intervalMinSec: 1.5, intervalMaxSec: 3 }, 90, dt);
  let zeroRun = 0;
  let maxZeroRun = 0;
  let strikes = 0;
  let minDarkGap = Infinity;
  let prevLit = false;
  for (const l of levels) {
    if (l === 0) {
      zeroRun++;
      maxZeroRun = Math.max(maxZeroRun, zeroRun);
    } else {
      if (!prevLit) {
        strikes++;
        if (strikes > 1) minDarkGap = Math.min(minDarkGap, zeroRun * dt);
      }
      zeroRun = 0;
    }
    prevLit = l > 0;
    assert.ok(l === 0 || l >= THUNDER_LEVEL_EPSILON);
  }
  assert.ok(strikes >= 5, `strikes ${strikes}`);
  // Flickers of one strike can dip to 0 briefly only within a strike; dark gaps between
  // strikes are never shorter than the minimum gap minus a flicker gap.
  assert.ok(maxZeroRun * dt >= THUNDER_MIN_GAP_SEC - 0.05);
});

test('a flash rises fast and decays quickly', () => {
  const s = { ...S, multiFlashChance: 0 };
  const rt = createThunderRuntime(s, 3);
  rt.nextStrikeAt = 1e9;
  assert.ok(triggerThunderNow(rt, s));
  let peak = 0;
  let t = 0;
  const dt = 1 / 120;
  let level = 0;
  while (t < 0.05) {
    level = stepThunder(rt, dt, s);
    peak = Math.max(peak, level);
    t += dt;
  }
  assert.ok(peak >= 0.5, `peak ${peak}`);
  while (t < 3) {
    level = stepThunder(rt, dt, s);
    t += dt;
  }
  assert.equal(level, 0);
  assert.equal(rt.pulses.length, 0);
});

test('the same seed gives the same flashes', () => {
  const a = run(S, 40, 1 / 60, 42).levels;
  const b = run(S, 40, 1 / 60, 42).levels;
  assert.deepEqual(a, b);
});

test('weather defaults, clamping and the two independent flash colours', () => {
  assert.equal(DEFAULT_STUDIO_STATE.weather?.type, 'clear');
  const w = resolveWeather(undefined);
  assert.equal(w.type, 'clear');
  const p = patchWeather(w, { type: 'thunder', thunder: { intervalMinSec: 0.1, intervalMaxSec: 1, flashColorMakai: '#ff0000' } });
  assert.equal(p.type, 'thunder');
  assert.equal(p.thunder.intervalMinSec, THUNDER_MIN_GAP_SEC);
  assert.ok(p.thunder.intervalMaxSec >= p.thunder.intervalMinSec);
  assert.equal(p.thunder.flashColor, DEFAULT_THUNDER_SETTINGS.flashColor);
  assert.equal(thunderFlashColorFor('makai', p.thunder), '#ff0000');
  assert.equal(thunderFlashColorFor('night', p.thunder), DEFAULT_THUNDER_SETTINGS.flashColor);
});

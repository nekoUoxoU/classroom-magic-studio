import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DYN_RES_LEVELS,
  createDynResState,
  dynResScale,
  resetDynRes,
  stepDynRes,
  type DynResState,
} from './dynamicResolution';

const run = (s: DynResState, sec: number, frameMs: number, effectsActive: boolean) => {
  let changes = 0;
  const dt = frameMs / 1000;
  for (let t = 0; t < sec; t += dt) {
    if (stepDynRes(s, { dt, effectsActive })) changes++;
  }
  return changes;
};

test('dynamic resolution: full without effects (still or moving the camera), even when slow', () => {
  const s = createDynResState();
  run(s, 5, 40, false);
  assert.equal(dynResScale(s), 1);
});

test('dynamic resolution: low fps while active steps down slowly with hysteresis, never flaps', () => {
  const s = createDynResState();
  const changes = run(s, 10, 40, true);
  assert.equal(s.level, DYN_RES_LEVELS.length - 1);
  assert.ok(changes <= DYN_RES_LEVELS.length - 1);
  // Around the thresholds (between slow and fast) nothing changes.
  const lvl = s.level;
  assert.equal(run(s, 10, 20, true), 0);
  assert.equal(s.level, lvl);
  // Fast again: steps all the way back up.
  run(s, 20, 10, true);
  assert.equal(s.level, 0);
});

test('dynamic resolution: effects with good fps keep full resolution; slow effects drop', () => {
  const s = createDynResState();
  run(s, 5, 14, true);
  assert.equal(s.level, 0);
  run(s, 3, 40, true);
  assert.ok(s.level > 0);
  run(s, 0.3, 40, false);
  assert.ok(s.level > 0, 'not right after they end');
  run(s, 0.4, 40, false);
  assert.equal(s.level, 0, 'back to full once the effects end');
});

test('dynamic resolution: reset goes straight back to full; bad dt is ignored', () => {
  const s = createDynResState();
  run(s, 3, 40, true);
  assert.ok(s.level > 0);
  resetDynRes(s);
  assert.equal(dynResScale(s), 1);
  assert.equal(stepDynRes(s, { dt: Number.NaN, effectsActive: true }), false);
  assert.equal(stepDynRes(s, { dt: 0, effectsActive: true }), false);
});

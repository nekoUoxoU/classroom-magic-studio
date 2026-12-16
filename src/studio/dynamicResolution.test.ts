import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DYN_RES_INTERACT_LEVEL,
  DYN_RES_LEVELS,
  createDynResState,
  dynResScale,
  resetDynRes,
  stepDynRes,
  type DynResState,
} from './dynamicResolution';

const run = (s: DynResState, sec: number, frameMs: number, interacting: boolean, effectsActive = false) => {
  let changes = 0;
  const dt = frameMs / 1000;
  for (let t = 0; t < sec; t += dt) {
    if (stepDynRes(s, { dt, interacting, effectsActive })) changes++;
  }
  return changes;
};

test('dynamic resolution: full while still, even when slow', () => {
  const s = createDynResState();
  run(s, 5, 40, false);
  assert.equal(dynResScale(s), 1);
});

test('dynamic resolution: drops while the camera moves (not for a click), restores when still', () => {
  const s = createDynResState();
  run(s, 0.08, 16, true); // a click
  assert.equal(s.level, 0);
  run(s, 0.5, 16, false);
  run(s, 0.5, 16, true);
  assert.equal(s.level, DYN_RES_INTERACT_LEVEL);
  run(s, 0.3, 16, false);
  assert.equal(s.level, DYN_RES_INTERACT_LEVEL, 'not right after stopping');
  run(s, 0.4, 16, false);
  assert.equal(s.level, 0);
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
  // Fast again: steps back up, but not below the interaction level while moving.
  run(s, 20, 10, true);
  assert.equal(s.level, DYN_RES_INTERACT_LEVEL);
});

test('dynamic resolution: effects with good fps keep full resolution; slow effects drop', () => {
  const s = createDynResState();
  run(s, 5, 14, false, true);
  assert.equal(s.level, 0);
  run(s, 3, 40, false, true);
  assert.ok(s.level > 0);
  run(s, 1, 40, false, false);
  assert.equal(s.level, 0, 'back to full once the effects end');
});

test('dynamic resolution: reset goes straight back to full; bad dt is ignored', () => {
  const s = createDynResState();
  run(s, 1, 16, true);
  resetDynRes(s);
  assert.equal(dynResScale(s), 1);
  assert.equal(stepDynRes(s, { dt: Number.NaN, interacting: true, effectsActive: false }), false);
  assert.equal(stepDynRes(s, { dt: 0, interacting: true, effectsActive: false }), false);
});

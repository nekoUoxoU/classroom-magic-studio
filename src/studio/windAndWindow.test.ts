import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WINDOW_BAY_COUNT,
  WINDOW_GEOMETRY_SPEC,
  clampCurtainWindSettings,
  clampWindowSettings,
  computeSlidingSashPositions,
  computeWindowWindCoupling,
  getTargetBayOpenness,
  matchWindStrengthPreset,
  stepWindowOpenness,
} from './windAndWindow';
import type { CurtainWindSettings, WindowSettings } from './types';

const BASE_WINDOWS: WindowSettings = {
  isOpen: true,
  openness: 0.5,
  animationSpeed: 1.0,
  individualOpenness: null,
};

const BASE_WIND: CurtainWindSettings = {
  enabled: true,
  strength: 0.85,
  speed: 1.0,
  directionDeg: 0,
};

test('clampWindowSettings clamps ranges and keeps isOpen synced with openness', () => {
  const closed = clampWindowSettings(BASE_WINDOWS, { isOpen: false });
  assert.equal(closed.isOpen, false);
  assert.equal(closed.openness, 0);

  const reopened = clampWindowSettings(closed, { isOpen: true });
  assert.equal(reopened.isOpen, true);
  assert.equal(reopened.openness, 1);

  const partial = clampWindowSettings(closed, { openness: 1.4, animationSpeed: 5 });
  assert.equal(partial.openness, 1);
  assert.equal(partial.isOpen, true);
  assert.equal(partial.animationSpeed, 3.0);

  const zeroOpen = clampWindowSettings(BASE_WINDOWS, { openness: 0 });
  assert.equal(zeroOpen.isOpen, false);
  assert.equal(zeroOpen.openness, 0);
});

test('clampCurtainWindSettings bounds strength, speed, and inflow angle', () => {
  const res = clampCurtainWindSettings(BASE_WIND, {
    enabled: false,
    strength: 99,
    speed: -3,
    directionDeg: 180,
  });
  assert.equal(res.enabled, false);
  assert.equal(res.strength, 4.0);
  assert.equal(res.speed, 0.2);
  assert.equal(res.directionDeg, 65);
});

test('computeSlidingSashPositions moves left and right sashes in opposite directions inside frame bounds', () => {
  const closed = computeSlidingSashPositions(0);
  const half = computeSlidingSashPositions(0.5);
  const open = computeSlidingSashPositions(1);

  // Left sash moves +Z, right sash moves -Z
  assert.ok(open.leftSashZ > half.leftSashZ && half.leftSashZ > closed.leftSashZ);
  assert.ok(open.rightSashZ < half.rightSashZ && half.rightSashZ < closed.rightSashZ);

  // Every sash outer edge stays strictly within frameClearWidth / 2 (no pier/wall clipping)
  const clearHalf = WINDOW_GEOMETRY_SPEC.frameClearWidth / 2;
  const sashHalf = WINDOW_GEOMETRY_SPEC.sashWidth / 2;
  for (const pos of [closed, half, open]) {
    assert.ok(pos.leftSashZ - sashHalf >= -clearHalf - 1e-6);
    assert.ok(pos.leftSashZ + sashHalf <= clearHalf + 1e-6);
    assert.ok(pos.rightSashZ - sashHalf >= -clearHalf - 1e-6);
    assert.ok(pos.rightSashZ + sashHalf <= clearHalf + 1e-6);
  }
});

test('stepWindowOpenness converges monotonically and snaps cleanly near target', () => {
  let o = 0;
  for (let i = 0; i < 120; i++) {
    o = stepWindowOpenness(o, 1, 1.0, 1 / 60);
  }
  assert.ok(o > 0.99);
  for (let i = 0; i < 120; i++) {
    o = stepWindowOpenness(o, 1, 1.0, 1 / 60);
  }
  assert.equal(o, 1);

  // Higher speed moves faster in the same dt
  const slow = stepWindowOpenness(0, 1, 0.5, 0.1);
  const fast = stepWindowOpenness(0, 1, 2.5, 0.1);
  assert.ok(fast > slow);
});

test('wind multiplier rises smoothly from a closed to a fully open window', () => {
  // Coupling increases smoothly from near-still (closed) -> gentle (partial) -> full (open)
  const closedCoupling = computeWindowWindCoupling(0);
  const slightCoupling = computeWindowWindCoupling(0.2);
  const fullCoupling = computeWindowWindCoupling(1);
  assert.ok(closedCoupling < 0.05);
  assert.ok(slightCoupling > 0.2 && slightCoupling < 0.5);
  assert.equal(fullCoupling, 1);
});

test('getTargetBayOpenness respects individual overrides and wind presets match accurately', () => {
  const custom: WindowSettings = {
    ...BASE_WINDOWS,
    openness: 0.2,
    individualOpenness: [0, 0.4, 0.8, 1],
  };
  assert.equal(WINDOW_BAY_COUNT, 4);
  assert.equal(getTargetBayOpenness(custom, 0), 0);
  assert.equal(getTargetBayOpenness(custom, 2), 0.8);
  assert.equal(getTargetBayOpenness(custom, 3), 1);
  // Out of range falls back to the shared openness
  assert.equal(getTargetBayOpenness(custom, 4), 0.2);

  assert.equal(matchWindStrengthPreset(0.38), 'weak');
  assert.equal(matchWindStrengthPreset(0.85), 'medium');
  assert.equal(matchWindStrengthPreset(1.55), 'strong');
  assert.equal(matchWindStrengthPreset(3.2), 'storm');
  assert.equal(matchWindStrengthPreset(1.2), null);
});

test('older 5-window settings load as 4 windows (ends kept, middle three averaged)', () => {
  const legacy = { ...BASE_WINDOWS, individualOpenness: [0, 0.4, 0.8, 0.4, 1] } as unknown as WindowSettings;
  const next = clampWindowSettings(legacy, {});
  assert.deepEqual(next.individualOpenness, [0, (0.4 + 0.8) / 2, (0.8 + 0.4) / 2, 1]);
  assert.equal(getTargetBayOpenness(legacy, 3), 1);
  const patched = clampWindowSettings(BASE_WINDOWS, {
    individualOpenness: [2, -1, 0.5, 0.25] as [number, number, number, number],
  });
  assert.deepEqual(patched.individualOpenness, [1, 0, 0.5, 0.25]);
});

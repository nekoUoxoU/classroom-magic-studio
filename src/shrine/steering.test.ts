import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOOT, STEPS } from './layout';
import { EYE_HEIGHT, clearOf, smoothGround } from './steering';

test('the opening view is at the height of a person', () => {
  assert.ok(EYE_HEIGHT > 1.1 && EYE_HEIGHT < 1.7, String(EYE_HEIGHT));
});

test('walking up the steps rises evenly', () => {
  for (let z = FOOT.front; z > STEPS[0].front; z -= 0.1) {
    const climb = smoothGround(0, z - 0.1) - smoothGround(0, z);
    assert.ok(climb >= 0 && climb < 0.2, `${z}: ${climb}`);
  }
});

test('one walks around trunks and the shrine', () => {
  const trunk = { base: [2, 0, 5], through: [2, 5, 5], radius: 0.3 } as const;
  const pillars = [{ ...trunk, base: [...trunk.base], through: [...trunk.through] }] as Parameters<typeof clearOf>[3];
  const [x, z] = clearOf(2.1, 5, 1, pillars);
  assert.ok(Math.abs(x - 2.55) < 1e-9 && z === 5);
  assert.deepEqual(clearOf(0, 0.6, 1, pillars), [0, 0.95]);
  assert.deepEqual(clearOf(-0.9, 0, 1, pillars), [-1.15, 0]);
  assert.deepEqual(clearOf(0, 0, 3, pillars), [0, 0]);
});

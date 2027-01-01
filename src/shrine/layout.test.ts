import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOT, HOME, STEPS, fovFor, fromPicture, keepInForest, onSurface, surfaceHeight } from './layout';

test('the steps go down evenly from the platform and never overlap', () => {
  for (let i = 1; i < STEPS.length; i++) {
    assert.ok(Math.abs(STEPS[i - 1].y - STEPS[i].y - STEPS[i - 1].rise) < 1e-9);
    assert.ok(STEPS[i].front - STEPS[i - 1].front > 0.38);
  }
  assert.equal(surfaceHeight(0, 0), 0);
  assert.ok(Math.abs(surfaceHeight(0, FOOT.front - 0.1) - FOOT.y) < 1e-9);
});

test('the middle of the picture is where the opening view looks', () => {
  const d = Math.hypot(HOME.target[1] - HOME.position[1], HOME.target[2] - HOME.position[2]);
  fromPicture(0, 0.5, d).forEach((v, i) => assert.ok(Math.abs(v - HOME.target[i]) < 1e-9));
  assert.ok(fromPicture(0.2, 0.5, d)[0] > 0);
  assert.ok(fromPicture(0, 0.1, d)[1] > HOME.target[1]);
});

test('plants read off the picture land on the ground they show on', () => {
  const p = onSurface(0, 0.7, 0.05);
  assert.ok(p);
  assert.ok(p[1] <= surfaceHeight(p[0], p[2]) + 0.05);
  assert.equal(onSurface(0, 0, 0.05), null);
});

test('the camera stays above the ground and inside the forest', () => {
  assert.deepEqual(keepInForest(HOME.position), HOME.position);
  const [x, y, z] = keepInForest([40, -20, 40]);
  assert.ok(x < 6 && z < 14 && y > surfaceHeight(x, z));
});

test('narrow phones see wider, other windows keep the opening view', () => {
  assert.ok(Math.abs(fovFor(16 / 9) - HOME.fov) < 1e-9);
  assert.ok(fovFor(0.46) > 55);
});

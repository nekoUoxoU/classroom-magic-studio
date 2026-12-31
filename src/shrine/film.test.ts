import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleCamera } from '../studio/cameraAnimation';
import { readFocus } from './focus';
import { keepInForest, type Vec3 } from './layout';
import { climbRoute, descendRoute, readRoutes } from './routes';

test('the sample routes stay inside the forest and above the ground', () => {
  for (const route of [climbRoute(), descendRoute()]) {
    for (let t = 0; t <= route.duration; t += 0.1) {
      const { position } = sampleCamera(route, t)!;
      const free = keepInForest(position);
      position.forEach((v, i) => assert.ok(Math.abs(v - free[i]) < 1e-9, `${route.name} at ${t.toFixed(1)} s: ${position}`));
    }
  }
});

test('routes survive being stored, broken ones are dropped', () => {
  const route = climbRoute();
  assert.deepEqual(readRoutes(JSON.stringify([route, 5])), [route]);
  assert.deepEqual(readRoutes('{'), []);
  assert.deepEqual(readRoutes(null), []);
});

test('the lens finds the shrine, trunks in the way and the ground', () => {
  const eye: Vec3 = [0, 0.5, 12];
  const shrine = readFocus(eye, [0, 0.7, 0], [], false);
  assert.ok(shrine.paper && Math.abs(shrine.distance - 11.8) < 0.05);
  const trunk = { base: [0, -3, 8] as Vec3, through: [0, 2, 8] as Vec3, radius: 0.3 };
  assert.ok(Math.abs(readFocus(eye, [0, 0.4, 0], [trunk], true).distance - 3.7) < 0.15);
  assert.ok(readFocus(eye, [0, -10, 9], [], false).distance < 6);
});

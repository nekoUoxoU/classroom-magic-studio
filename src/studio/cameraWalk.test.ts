import test from 'node:test';
import assert from 'node:assert/strict';
import { walk, walkVelocity } from './cameraWalk';
import type { Vec3 } from './cameraAnimation';

const viewOf = (p: Vec3, t: Vec3) => {
  const d = [t[0] - p[0], t[1] - p[1], t[2] - p[2]];
  const l = Math.hypot(...d);
  return d.map((v) => v / l);
};

test('W goes where the camera looks, D to its right, a diagonal is not faster', () => {
  // Looking towards -z: the right-hand side is +x.
  const w = walkVelocity({ x: 0, z: 1, fast: false }, { x: 1, z: 0 });
  assert.ok(w.z < -1 && Math.abs(w.x) < 1e-9);
  const d = walkVelocity({ x: 1, z: 0, fast: false }, { x: 1, z: 0 });
  assert.ok(d.x > 1 && Math.abs(d.z) < 1e-9);
  // Looking towards +x: the right-hand side is +z.
  const east = walkVelocity({ x: 0, z: 1, fast: false }, { x: 0, z: 1 });
  assert.ok(east.x > 1 && Math.abs(east.z) < 1e-9);
  const both = walkVelocity({ x: 1, z: 1, fast: false }, { x: 1, z: 0 });
  assert.ok(Math.abs(Math.hypot(both.x, both.z) - Math.hypot(w.x, w.z)) < 1e-9);
  assert.ok(walkVelocity({ x: 0, z: 1, fast: true }, { x: 1, z: 0 }).z < 2 * w.z);
});

test('walking keeps height and view direction, stops at the walls and can turn back', () => {
  let position: Vec3 = [0, 1.6, 0];
  let target: Vec3 = [1.5, 1, 2];
  const view = viewOf(position, target);
  const go = (x: number, z: number, steps: number) => {
    for (let i = 0; i < steps; i++) ({ position, target } = walk(position, target, { x, z }));
    viewOf(position, target).forEach((v, k) => assert.ok(Math.abs(v - view[k]) < 1e-6));
    assert.equal(position[1], 1.6);
    assert.ok(Math.abs(target[0]) <= 4.5 + 1e-9 && Math.abs(target[2]) <= 6.2 + 1e-9);
  };
  go(0.05, 0.05, 40);
  assert.ok(Math.abs(position[0] - 2) < 1e-6 && Math.abs(position[2] - 2) < 1e-6);
  go(0.05, 0.05, 200);
  assert.ok(position[0] > 4 && position[0] <= 4.6 && position[2] > 5.5 && position[2] <= 6.05);
  const corner = [...position];
  go(-0.05, -0.05, 20);
  assert.ok(Math.abs(position[0] - (corner[0] - 1)) < 1e-6 && Math.abs(position[2] - (corner[2] - 1)) < 1e-6);
});

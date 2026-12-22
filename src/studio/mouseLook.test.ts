import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOOK_MIN_TARGET_DISTANCE,
  anglesFromDirection,
  applyLookDelta,
  directionFromAngles,
  lookTargetDistance,
  walkVelocity,
} from './mouseLook';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('direction <-> angles round trip', () => {
  const dir: [number, number, number] = [0.48, -0.6, -0.64];
  directionFromAngles(anglesFromDirection(dir)).forEach((v, i) => near(v, dir[i]));
});

test('mouse right looks right and mouse up looks up', () => {
  const [x, y, z] = directionFromAngles(
    applyLookDelta(anglesFromDirection([0, 0, -1]), 50, -50, 60, 0.1),
  );
  assert.ok(x > 0 && y > 0 && z < 0);
});

test('vertical look is limited and a single event cannot spin the view', () => {
  let a = anglesFromDirection([0, 0, -1]);
  for (let i = 0; i < 50; i++) a = applyLookDelta(a, 0, -200, 60, 0.4);
  near(a.polar, 0.4);
  for (let i = 0; i < 50; i++) a = applyLookDelta(a, 0, 200, 60, 0.4);
  assert.ok(a.polar < Math.PI);
  assert.ok(Math.abs(applyLookDelta(a, 5000, 0, 60, 0.4).yaw - a.yaw) < 0.6);
});

test('orbit target stays in bounds, or just in front of the camera when it cannot', () => {
  const bounds = { min: [-4, 0, -6], max: [4, 3, 6] } as const;
  const b = { min: [...bounds.min], max: [...bounds.max] } as Parameters<typeof lookTargetDistance>[3];
  near(lookTargetDistance([0, 1, 0], [1, 0, 0], 2, b), 2);
  near(lookTargetDistance([0, 1, 0], [1, 0, 0], 9, b), 4);
  near(lookTargetDistance([4.2, 1, 0], [1, 0, 0], 9, b), LOOK_MIN_TARGET_DISTANCE);
});

test('walking follows the heading; diagonals are not faster', () => {
  const yaw = Math.PI; // facing -z
  const [, , fz] = walkVelocity(yaw, new Set(['forward']));
  assert.ok(fz < 0);
  const [rx] = walkVelocity(yaw, new Set(['right']));
  assert.ok(rx > 0);
  near(Math.hypot(...walkVelocity(yaw, new Set(['forward', 'right']))), Math.abs(fz));
  assert.deepEqual(walkVelocity(yaw, new Set(['forward', 'back'])), [0, 0, 0]);
});

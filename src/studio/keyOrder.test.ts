import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createAnimation,
  createKey,
  mergeWithNext,
  moveKeyInOrder,
  normalizeAnimation,
  samplePath,
  turnBetween,
  type CameraAnimation,
  type CameraKey,
  type Vec3,
} from './cameraAnimation';

const around = (deg: number): Vec3 => [
  2 * Math.sin((deg * Math.PI) / 180),
  1.5,
  2 * Math.cos((deg * Math.PI) / 180),
];
const route = (points: Array<[time: number, deg: number, patch?: Partial<CameraKey>]>): CameraAnimation =>
  normalizeAnimation({
    ...createAnimation('t'),
    duration: 20,
    keys: points.map(([time, deg, patch], i) => ({
      ...createKey({ position: around(deg), target: [0, 1, 0], fov: 40 }, time),
      id: `k${i}`,
      path: 'orbit',
      orbitDirection: 'right',
      ...patch,
    })),
  });
const ids = (a: CameraAnimation) => a.keys.map((k) => k.id).join();
const near = (a: Vec3, b: Vec3) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);

test('framings swap, the times stay in place', () => {
  const a = route([[0, 0], [3, -60], [5, -120], [9, -170]]);
  const b = moveKeyInOrder(a, 'k1', 'later');
  assert.equal(ids(b), 'k0,k2,k1,k3');
  assert.deepEqual(b.keys.map((k) => k.time), [0, 3, 5, 9]);
  assert.deepEqual(b.keys[1].position, a.keys[2].position);
  assert.equal(b.duration, a.duration);
});

test('between the swapped keys the camera goes the same way backwards', () => {
  const a = route([[0, 0], [3, -60, { easing: 'easeIn' }], [5, -120], [9, -170]]);
  const b = moveKeyInOrder(a, 'k2', 'earlier');
  assert.equal(ids(b), 'k0,k2,k1,k3');
  assert.equal(b.keys[1].orbitDirection, 'left');
  assert.equal(b.keys[1].easing, 'easeOut');
  for (const t of [0.4, 1, 1.7]) {
    assert.ok(near(samplePath(a, 3 + t)!.position, samplePath(b, 5 - t)!.position));
  }
});

test('a long way round is kept when a key in between moves away', () => {
  // 0 -> -100 -> -200 -> -260 to the right; the short way from 0 to -200 would be to the left.
  const b = moveKeyInOrder(route([[0, 0], [3, -100], [6, -200], [9, -260]]), 'k1', { placeOf: 'k3' });
  assert.equal(ids(b), 'k0,k2,k3,k1');
  const [k0, k2, k3, k1] = b.keys;
  assert.ok(Math.abs(turnBetween(k0, k2, k0.orbitDirection) * (180 / Math.PI) + 200) < 0.1);
  assert.ok(Math.abs(turnBetween(k3, k1, k3.orbitDirection) * (180 / Math.PI) - 160) < 0.1);
});

test('a picture held still moves as one stop and keeps its length', () => {
  const hold = { path: 'straight' as const };
  const b = moveKeyInOrder(route([[0, 0], [2, -40, hold], [5, -40], [7, -90], [8, -120]]), 'k3', 'earlier');
  assert.equal(ids(b), 'k0,k3,k1,k2,k4');
  assert.deepEqual(b.keys.map((k) => k.time), [0, 2, 4, 7, 8]);
  assert.ok(near(samplePath(b, 5)!.position, b.keys[2].position));
});

test('there and back again gives the same route; past the ends nothing changes', () => {
  const a = route([[0, 0], [3, -60], [5, -120]]);
  assert.equal(moveKeyInOrder(a, 'k0', 'earlier'), a);
  assert.equal(moveKeyInOrder(a, 'k2', 'later'), a);
  const back = moveKeyInOrder(moveKeyInOrder(a, 'k0', 'later'), 'k0', 'earlier');
  assert.deepEqual(back.keys.slice(0, 2), a.keys.slice(0, 2));
  assert.equal(ids(back), ids(a));
});

test('a cut stays a cut', () => {
  const b = moveKeyInOrder(route([[0, 0], [3, -60, { path: 'cut' }], [5, -120], [8, -150]]), 'k1', 'later');
  assert.equal(b.keys[1].path, 'cut');
  assert.equal(b.keys[0].path, 'cut');
});

test('two keys become one: at either framing or halfway along the path', () => {
  const a = route([[0, 0], [3, -60], [5, -120], [9, -170]]);
  const first = mergeWithNext(a, 'k1', 'first');
  const middle = mergeWithNext(a, 'k1', 'middle');
  const second = mergeWithNext(a, 'k1', 'second');
  for (const b of [first, middle, second]) {
    assert.equal(ids(b), 'k0,k1,k3');
    assert.equal(b.duration, a.duration);
    assert.ok(b.keys.every((k) => k.path === 'orbit' && k.orbitDirection === 'right'));
  }
  assert.deepEqual([first, middle, second].map((b) => b.keys[1].time), [3, 4, 5]);
  assert.deepEqual(first.keys[1].position, a.keys[1].position);
  assert.deepEqual(second.keys[1].position, a.keys[2].position);
  assert.ok(middle.keys[1].position.every((v, i) => Math.abs(v - samplePath(a, 4)!.position[i]) < 1e-3));
});

test('merging at the start or the stop keeps their time', () => {
  const a = route([[0, 0], [3, -60], [5, -120]]);
  for (const place of ['first', 'middle', 'second'] as const) {
    assert.deepEqual(mergeWithNext(a, 'k0', place).keys.map((k) => k.time), [0, 5]);
    assert.deepEqual(mergeWithNext(a, 'k1', place).keys.map((k) => k.time), [0, 5]);
  }
  assert.equal(mergeWithNext(a, 'k2', 'first'), a);
  assert.equal(mergeWithNext(route([[0, 0], [3, -60]]), 'k0', 'middle').keys.length, 1);
});

test('a long way round stays when a merged key drops out', () => {
  const a = route([[0, 0], [3, -100], [6, -200], [9, -260]]);
  const { keys } = mergeWithNext(a, 'k1', 'second');
  assert.ok(Math.abs(turnBetween(keys[0], keys[1], keys[0].orbitDirection) * (180 / Math.PI) + 200) < 0.1);
});

test('merging across a cut takes the move that leaves the second key', () => {
  const b = mergeWithNext(route([[0, 0], [3, -60, { path: 'cut' }], [5, -120, { path: 'straight' }], [8, -150]]), 'k1', 'first');
  assert.equal(b.keys[1].path, 'straight');
});

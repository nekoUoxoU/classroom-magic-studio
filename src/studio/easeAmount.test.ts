import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createAnimation,
  createKey,
  easeAmountMatters,
  normalizeAnimation,
  routesFromText,
  routesToText,
  samplePath,
  sampleZoom,
  type CameraEasing,
  type CameraKey,
  type CameraPathKind,
} from './cameraAnimation';

const PATHS: CameraPathKind[] = ['smooth', 'straight', 'orbit'];
const EASINGS: CameraEasing[] = [
  'auto', 'easeInOut', 'easeIn', 'easeOut', 'strongInOut', 'strongIn', 'strongOut',
];
const keysOf = (path: CameraPathKind, easing: CameraEasing, easeAmount?: number, count = 2): CameraKey[] =>
  Array.from({ length: count }, (_, i) => ({
    ...createKey(
      { position: [2 * Math.sin(i * 0.6), 1.5, 2 * Math.cos(i * 0.6)], target: [0, 1, 0], fov: 40 },
      i * 2,
    ),
    id: `k${i}`,
    path,
    easing,
    easeAmount,
  }));
const xAt = (keys: CameraKey[], t: number) => samplePath({ keys }, t)!.position;
const moved = (keys: CameraKey[], t0: number, t1: number) => {
  const [a, b] = [xAt(keys, t0), xAt(keys, t1)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};

test('100% is exactly the usual easing', () => {
  for (const path of PATHS) {
    for (const easing of EASINGS) {
      for (const t of [0.3, 1, 1.6, 2.5]) {
        assert.deepEqual(xAt(keysOf(path, easing, 1, 3), t), xAt(keysOf(path, easing, undefined, 3), t));
      }
    }
  }
});

test('0% is a steady speed, and more % starts and stops more slowly', () => {
  for (const path of PATHS) {
    for (const easing of EASINGS) {
      const steps = Array.from({ length: 10 }, (_, i) => moved(keysOf(path, easing, 0), i / 5, (i + 1) / 5));
      assert.ok(Math.max(...steps) / Math.min(...steps) < 1.02, `${path} ${easing}`);
      const atRest = easing.endsWith('Out') && !easing.endsWith('InOut') ? [1.8, 2] : [0, 0.2];
      const near = [0, 0.5, 1, 1.5, 2].map((a) => moved(keysOf(path, easing, a), atRest[0], atRest[1]));
      near.slice(1).forEach((d, i) => assert.ok(d < near[i], `${path} ${easing} ${near}`));
    }
  }
});

test('the camera never runs backwards or jumps, whatever the amount', () => {
  for (const path of PATHS) {
    for (const easing of EASINGS) {
      for (const amount of [0, 0.4, 1.3, 2]) {
        const keys = keysOf(path, easing, amount, 4);
        let before = -1;
        for (let t = 0; t <= 6; t += 0.02) {
          const [x, , z] = xAt(keys, t);
          const heading = Math.atan2(x, z);
          assert.ok(heading >= before - 1e-6 && (t === 0 || heading - before < 0.12), `${path} ${easing} ${amount} ${t}`);
          before = heading;
        }
      }
    }
  }
});

test('automatic easing keeps its speed through a key, also with a strong start', () => {
  for (const path of ['smooth', 'orbit'] as const) {
    const keys = keysOf(path, 'auto', 2, 3);
    const [into, out] = [moved(keys, 1.99, 2), moved(keys, 2, 2.01)];
    assert.ok(Math.abs(into / out - 1) < 0.05, `${path} ${into} ${out}`);
  }
});

test('the amount only shows where it does something', () => {
  const keys = keysOf('orbit', 'auto', undefined, 4);
  assert.deepEqual([0, 1, 2, 3].map((i) => easeAmountMatters(keys, i)), [true, false, true, false]);
  assert.equal(easeAmountMatters(keysOf('orbit', 'linear'), 0), false);
  assert.equal(easeAmountMatters(keysOf('orbit', 'easeIn', undefined, 4), 1), true);
});

test('zooms have it too, and it is kept in the copied text', () => {
  const zoom = { id: 'z', time: 0, duration: 2, zoom: 2, easing: 'auto' as const };
  assert.ok(Math.abs(Math.log2(sampleZoom([{ ...zoom, easeAmount: 0 }], 0.5)) - 0.25) < 1e-9);
  assert.ok(sampleZoom([{ ...zoom, easeAmount: 2 }], 0.5) < sampleZoom([zoom], 0.5));
  const route = normalizeAnimation({
    ...createAnimation('t'),
    keys: keysOf('orbit', 'easeIn', 1.5),
    zooms: [{ ...zoom, easeAmount: 0.4 }],
  });
  const back = routesFromText(routesToText([route]))[0];
  assert.equal(back.keys[0].easeAmount, 1.5);
  assert.equal(back.zooms[0].easeAmount, 0.4);
  assert.ok(!('easeAmount' in routesFromText(routesToText([{ ...route, keys: keysOf('orbit', 'auto') }]))[0].keys[0]));
});

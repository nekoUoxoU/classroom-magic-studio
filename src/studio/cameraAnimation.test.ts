import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationDirector, type AnimationHost } from './animationDirector';
import {
  createAnimation,
  createKey,
  createSampleAnimation,
  expandCues,
  normalizeAnimation,
  orbitTurn,
  resolveStart,
  routesFromText,
  routesToText,
  keyDistance,
  moveKeyToDistance,
  reframeKey,
  sampleCamera,
  samplePath,
  sampleZoom,
  sanitizeAnimation,
  timeForNewKey,
  type CameraAnimation,
  type CameraKey,
  type CueAction,
  type Vec3,
} from './cameraAnimation';
import { routeHistory, startHistory, type RouteHistory } from './animationHistory';
import { DEFAULT_CANDLE_SEQUENCE_SETTINGS } from './candleSequence';
import { computeCameraPoseForMode } from './presets';
import { shortcutFor } from './shortcuts';

const S = DEFAULT_CANDLE_SEQUENCE_SETTINGS;
const key = (time: number, position: Vec3, patch: Partial<CameraKey> = {}): CameraKey => ({
  ...createKey({ position, target: [0, 1, 0], fov: 40 }, time),
  ...patch,
});
const anim = (patch: Partial<CameraAnimation>): CameraAnimation =>
  normalizeAnimation({ ...createAnimation('t'), ...patch });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const close = (a: Vec3, b: Vec3, eps = 1e-6) => assert.ok(dist(a, b) < eps, `${a} vs ${b}`);

test('the camera is exactly at each key at its time, for every kind of path', () => {
  for (const path of ['smooth', 'straight', 'orbit', 'cut'] as const) {
    for (const easing of ['auto', 'linear', 'easeInOut', 'easeIn', 'easeOut'] as const) {
      const keys = [key(0, [2, 2, 2]), key(3, [-2, 1.5, 2]), key(4, [0, 2.4, 0.03]), key(9, [1, 1, -3])];
      const a = anim({ duration: 10, keys: keys.map((k) => ({ ...k, path, easing })) });
      for (const k of a.keys) close(sampleCamera(a, k.time)!.position, k.position);
      close(sampleCamera(a, 9.9)!.position, keys[3].position);
    }
  }
});

test('smooth path: no jumps in speed at the keys, starts and stops at rest', () => {
  const a = anim({
    duration: 9,
    keys: [key(0, [3, 2, 3]), key(2, [0, 2, 3]), key(6, [-3, 1, 0]), key(9, [-1, 1.4, -2])],
  });
  const at = (t: number) => sampleCamera(a, t)!.position;
  const speed = (t: number, h = 1e-4) => dist(at(t + h), at(t)) / h;
  for (const t of [2, 6]) {
    const before = speed(t - 2e-4);
    const after = speed(t + 1e-4);
    assert.ok(Math.abs(before - after) < 0.01 && before > 0.1, `${before} ${after}`);
  }
  assert.ok(speed(0) < 0.01);
  assert.ok(speed(8.999) < 0.01);
});

test('the picture never rolls or flips suddenly on the way to straight above', () => {
  const a = createSampleAnimation({ x: 0, z: 0 });
  let prev = sampleCamera(a, 0)!;
  for (let t = 1 / 60; t <= a.duration; t += 1 / 60) {
    const s = sampleCamera(a, t)!;
    assert.ok(Math.abs(Math.hypot(...s.up) - 1) < 1e-6);
    const dot = s.up[0] * prev.up[0] + s.up[1] * prev.up[1] + s.up[2] * prev.up[2];
    assert.ok(dot > 0.995, `up jumps at ${t}`);
    assert.ok(dist(s.position, prev.position) < 0.06, `position jumps at ${t}`);
    prev = s;
  }
});

test('orbit keeps the distance and can go all the way round either way', () => {
  const a = anim({
    duration: 4,
    keys: [key(0, [0, 1, 2], { path: 'orbit', orbitDirection: 'right', easing: 'linear' }), key(4, [0, 1, 2])],
  });
  for (let t = 0; t <= 4; t += 0.25) {
    assert.ok(Math.abs(dist(samplePath(a, t)!.position, [0, 1, 0]) - 2) < 1e-6);
  }
  close(samplePath(a, 2)!.position, [0, 1, -2]);
  assert.ok(samplePath(a, 1)!.position[0] < -1.9); // clockwise from above: from the back wall towards the windows
  assert.ok(orbitTurn(0, 1, 'left') > 0 && orbitTurn(0, 1, 'right') < 0);
  assert.equal(orbitTurn(0, 3 * Math.PI / 2, 'short').toFixed(4), (-Math.PI / 2).toFixed(4));
});

test('zoom moves start from the current zoom and reach theirs', () => {
  const zooms = [
    { id: 'a', time: 1, duration: 2, zoom: 2, easing: 'auto' as const },
    { id: 'b', time: 2, duration: 2, zoom: 0.5, easing: 'auto' as const },
  ];
  assert.equal(sampleZoom(zooms, 0.5), 1);
  assert.ok(Math.abs(sampleZoom(zooms, 2 - 1e-6) - sampleZoom(zooms, 2)) < 1e-4);
  assert.ok(Math.abs(sampleZoom(zooms, 4) - 0.5) < 1e-9);
});

test('a new framing goes to the playhead, or after the last key when a key is there', () => {
  const a = anim({ keys: [key(0, [1, 1, 1]), key(3, [2, 1, 1])] });
  assert.equal(timeForNewKey(anim({}), 7), 0);
  assert.equal(timeForNewKey(a, 3), 6);
  assert.equal(timeForNewKey(a, 1.5), 1.5);
});

test('the length grows with the last key, and tracks stay sorted', () => {
  const a = anim({ duration: 5, keys: [key(12, [1, 1, 1]), key(2, [2, 1, 1])] });
  assert.equal(a.duration, 12);
  assert.deepEqual(a.keys.map((k) => k.time), [2, 12]);
});

test('automatic start state follows the first cue', () => {
  const a = createSampleAnimation({ x: 0, z: 0 });
  assert.deepEqual(resolveStart(a), { candlesLit: false, circleShown: false, circleChosen: false, ceilingOn: null });
  const chosen = resolveStart({ ...a, start: { ...a.start, circle: 'on' } });
  assert.deepEqual([chosen.circleShown, chosen.circleChosen], [true, true]);
  assert.equal(resolveStart({ ...a, start: { ...a.start, candles: 'on' } }).candlesLit, true);
});

test('candle cues use the order and interval of the sequence settings', () => {
  const settings = { ...S, order: [2, 0, 1, 3] as [number, number, number, number], igniteIntervalSec: 0.5 };
  const actions = expandCues([{ id: 'c', time: 2, kind: 'candlesIgnite' }], settings);
  assert.deepEqual(actions.map((x) => x.time), [2, 2.5, 3, 3.5]);
  assert.deepEqual(actions.map((x) => (x.action as { index: number }).index), [2, 0, 1, 3]);
});

test('saved data survives a round trip, broken data is dropped', () => {
  const a = createSampleAnimation({ x: 0, z: 0 });
  assert.deepEqual(sanitizeAnimation(JSON.parse(JSON.stringify(a))), a);
  assert.equal(sanitizeAnimation('x'), null);
  const b = sanitizeAnimation({ keys: [{ time: 1 }, null], cues: [{ time: 1, kind: '?' }] })!;
  assert.equal(b.keys.length + b.cues.length, 0);
});

/** Records when each action fires on the simulated clock. */
function fakeHost() {
  let clock = 0;
  const log: Array<{ t: number; action: CueAction }> = [];
  let resets = 0;
  const host: AnimationHost = {
    resetScene: () => {
      clock = 0;
      log.length = 0;
      resets++;
    },
    applyAction: (action) => log.push({ t: clock, action }),
    stepScene: (dt) => {
      assert.ok(dt > 0 && dt <= 0.1 + 1e-9);
      clock += dt;
    },
    applyCamera: () => {},
  };
  return { host, log, clock: () => clock, resets: () => resets };
}

test('director: cues fire at their exact time, whatever the frame rate or the way there', () => {
  const a = createSampleAnimation({ x: 0, z: 0 });
  const expected = expandCues(a.cues, S);
  const check = (f: ReturnType<typeof fakeHost>) => {
    assert.equal(f.log.length, expected.length);
    f.log.forEach((l, i) => assert.ok(Math.abs(l.t - expected[i].time) < 1e-6, `${l.t} ${expected[i].time}`));
  };
  for (const fps of [24, 60]) {
    const f = fakeHost();
    const d = new AnimationDirector(f.host, a, S);
    for (let i = 0; i < a.duration * fps; i++) d.advanceTo(i / fps);
    check(f);
  }
  const f = fakeHost();
  const d = new AnimationDirector(f.host, a, S);
  d.seek(15);
  check(f);
  d.seek(3); // back: replayed from the start
  assert.equal(f.resets(), 2);
  assert.ok(Math.abs(f.clock() - 3) < 1e-6);
  d.seek(15.5);
  assert.equal(f.resets(), 2);
  check(f);
});

test('director: editing while paused keeps the time; playing past the end stops or loops', () => {
  const a = createSampleAnimation({ x: 0, z: 0 });
  const f = fakeHost();
  const d = new AnimationDirector(f.host, a, S);
  d.seek(5);
  d.setAnimation({ ...a, cues: [] }, S);
  assert.equal(d.currentTime, 5);
  assert.equal(f.log.length, 0);
  d.play();
  while (d.advance(0.3));
  assert.equal(d.currentTime, a.duration);
  assert.equal(d.isPlaying, false);
  d.play();
  assert.equal(d.currentTime, 0);
  d.setLoop(true);
  for (let i = 0; i < 100; i++) assert.ok(d.advance(0.3));
});

test('director: a cue tapped in during playback still fires, only once', () => {
  const a = { ...createSampleAnimation({ x: 0, z: 0 }), cues: [] };
  const f = fakeHost();
  const d = new AnimationDirector(f.host, a, S);
  d.play();
  d.advance(1);
  const t = d.currentTime;
  d.advance(0.05);
  d.setAnimation({ ...a, cues: [{ id: 'x', time: t, kind: 'thunder' }] }, S);
  d.advance(0.05);
  d.advance(0.5);
  assert.equal(f.log.length, 1);
});

test('shortcuts leave typing, browser keys and focused buttons alone', () => {
  assert.equal(shortcutFor({ code: 'Space' }, 'none'), 'sparks');
  assert.equal(shortcutFor({ code: 'Space' }, 'control'), null);
  assert.equal(shortcutFor({ code: 'KeyK' }, 'typing'), null);
  assert.equal(shortcutFor({ code: 'KeyL', ctrlKey: true }, 'none'), null);
  assert.equal(shortcutFor({ code: 'KeyZ', ctrlKey: true }, 'slider'), 'undo');
  assert.equal(shortcutFor({ code: 'KeyZ', ctrlKey: true }, 'choice'), 'undo');
  assert.equal(shortcutFor({ code: 'KeyZ', ctrlKey: true }, 'typing'), null);
  assert.equal(shortcutFor({ code: 'KeyZ', ctrlKey: true, shiftKey: true }, 'none'), 'redo');
  assert.equal(shortcutFor({ code: 'KeyY', metaKey: true }, 'none'), 'redo');
  assert.equal(shortcutFor({ code: 'KeyZ' }, 'none'), null);
  assert.equal(shortcutFor({ code: 'KeyK' }, 'choice'), null);
  assert.equal(shortcutFor({ code: 'ArrowUp' }, 'slider'), 'zoomIn');
  assert.equal(shortcutFor({ code: 'ArrowLeft' }, 'slider'), null);
  assert.equal(shortcutFor({ code: 'KeyW', shiftKey: true }, 'slider'), 'walk');
  assert.equal(shortcutFor({ code: 'KeyS', ctrlKey: true }, 'none'), null);
  assert.equal(shortcutFor({ code: 'KeyA' }, 'typing'), null);
});

test('overhead framing keeps the desk upright (top of the picture towards the chalkboard)', () => {
  const p = computeCameraPoseForMode('overhead', 40);
  const s = samplePath(anim({ keys: [createKey(p, 0)] }), 0)!;
  assert.ok(s.up[2] < -0.99);
});

test('a key gets a new framing inside the room; a held picture moves as one', () => {
  const a = anim({
    duration: 10,
    keys: [key(0, [2, 2, 2]), key(3, [1, 1.5, 2], { path: 'straight' }), key(5, [1, 1.5, 2]), key(8, [0, 2, 1])],
  });
  const b = reframeKey(a, a.keys[2].id, { position: [9, 9, -9] });
  assert.deepEqual(b.keys[1].position, [4.6, 3, -6]);
  assert.deepEqual(b.keys[2].position, [4.6, 3, -6]);
  assert.deepEqual([b.keys[0], b.keys[3]], [a.keys[0], a.keys[3]]);
  assert.deepEqual(b.keys.map((k) => k.time), a.keys.map((k) => k.time));
  // The camera cannot sit on the very spot it looks at.
  assert.equal(reframeKey(a, a.keys[0].id, { position: [0, 1, 0] }), a);
  // Two equal framings that are not a hold can be pulled apart.
  const twins = anim({ duration: 5, keys: [key(0, [2, 2, 2]), key(3, [2, 2, 2])] });
  assert.deepEqual(reframeKey(twins, twins.keys[1].id, { fov: 30 }).keys.map((k) => k.fov), [40, 30]);
});

test('changing the distance keeps the angle and stops at the walls', () => {
  const k = key(0, [2, 2, 1]);
  const angle = (p: Vec3) => [p[0], p[1] - 1, p[2]].map((v) => v / Math.hypot(p[0], p[1] - 1, p[2]));
  for (const distance of [0.01, 0.5, 2, 50]) {
    const p = moveKeyToDistance(k, distance);
    angle(p).forEach((v, i) => assert.ok(Math.abs(v - angle(k.position)[i]) < 1e-9));
    assert.ok(Math.abs(p[0]) <= 4.6 + 1e-9 && p[1] <= 3 + 1e-9);
  }
  assert.ok(Math.abs(keyDistance({ ...k, position: moveKeyToDistance(k, 2) }) - 2) < 1e-9);
});

test('undo and redo go one step at a time; one drag is one step', () => {
  const rename = (name: string, gesture: string | null) => ({
    type: 'change' as const,
    label: name,
    gesture,
    change: (s: { animations: CameraAnimation[]; currentId: string }) => ({
      ...s,
      animations: s.animations.map((a) => ({ ...a, name })),
    }),
  });
  let s: RouteHistory = startHistory([createAnimation('0')]);
  const name = () => s.animations[0].name;
  for (const a of [rename('a1', 'g1'), rename('a2', 'g1'), rename('b', 'g2'), rename('b', 'g3'), rename('c', null), rename('d', null)]) {
    s = routeHistory(s, a);
  }
  const seen = [name()];
  while (s.past.length > 0) {
    s = routeHistory(s, { type: 'undo' });
    seen.push(name());
  }
  assert.deepEqual(seen, ['d', 'c', 'b', 'a2', '0']);
  assert.equal(routeHistory(s, { type: 'undo' }), s);
  s = routeHistory(routeHistory(s, { type: 'redo' }), { type: 'redo' });
  assert.equal(name(), 'b');
  s = routeHistory(s, rename('new', 'g2'));
  assert.equal(s.future.length, 0);
  s = routeHistory(s, { type: 'undo' });
  assert.equal(name(), 'b');
});

test('copied routes come back the same, with new ids, also from inside other text', () => {
  const sample = createSampleAnimation({ x: -1.2, z: 0.05 });
  const text = routesToText([sample, sample]);
  const [a, b, ...more] = routesFromText('この軌道です:\n```\n' + text + '\n```\nどう？');
  assert.equal(more.length, 0);
  assert.deepEqual(JSON.parse(routesToText([a, b])), JSON.parse(text));
  assert.equal(new Set([sample, a, b].flatMap((r) => [r.id, ...r.keys.map((k) => k.id)])).size, 3 * (1 + sample.keys.length));
  assert.deepEqual(routesFromText(text.slice(0, -20)), []);
  assert.deepEqual(routesFromText('こんにちは'), []);
  assert.deepEqual(routesFromText('{"routes":[]}'), []);
});

test('several moves in a row pass their keys without a jolt', () => {
  // Low round the room, up, and in to the desk: uneven on purpose.
  const target: Vec3 = [-0.95, 0.75, 0.45];
  const points: Array<[number, Vec3]> = [
    [0, [0.04, 0.3, -4.2]],
    [3, [3.2, 0.3, 1.18]],
    [4.05, [2.11, 0.98, 3.51]],
    [5.25, [-0.95, 1.57, 4.14]],
    [7.25, [-3.1, 1.77, 1.23]],
    [9.1, [-1.88, 1.1, -0.22]],
  ];
  const paths = [
    ['orbit', 'orbit', 'orbit', 'orbit', 'orbit'],
    ['smooth', 'smooth', 'smooth', 'smooth', 'smooth'],
    ['orbit', 'orbit', 'smooth', 'smooth', 'orbit'],
  ] as const;
  for (const path of paths) {
    for (const easing of ['auto', 'linear'] as const) {
      const a = anim({
        duration: 10,
        keys: points.map(([time, position], i) =>
          key(time, position, { target, path: path[i] ?? 'orbit', easing, orbitDirection: 'right' }),
        ),
      });
      const h = 1e-4;
      const velocity = (t: number): Vec3 => {
        const p = sampleCamera(a, t)!.position;
        const q = sampleCamera(a, t + h)!.position;
        return [(q[0] - p[0]) / h, (q[1] - p[1]) / h, (q[2] - p[2]) / h];
      };
      for (const [t] of points.slice(1, -1)) {
        const jump = dist(velocity(t - 2 * h), velocity(t + h));
        assert.ok(jump < 0.03, `${path} ${easing} at ${t}s: ${jump} m/s`);
      }
      const start = Math.hypot(...velocity(0));
      assert.ok(easing === 'auto' ? start < 0.01 : start > 0.5, `${path} ${easing} starts at ${start}`);
    }
  }
});

test('straight moves in a row change speed smoothly at the key between them', () => {
  const a = anim({
    duration: 6,
    keys: [key(0, [0, 1, 4]), key(3, [0, 1, 3]), key(5, [0, 1, 1])].map((k) => ({
      ...k,
      path: 'straight' as const,
      target: [0, 1, 0] as Vec3,
    })),
  });
  const speed = (t: number) =>
    dist(sampleCamera(a, t + 1e-4)!.position, sampleCamera(a, t)!.position) / 1e-4;
  assert.ok(Math.abs(speed(3 - 2e-4) - speed(3 + 1e-4)) < 0.01 && speed(3) > 0.3);
});

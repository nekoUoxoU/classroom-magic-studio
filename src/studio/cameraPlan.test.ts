import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAnimation,
  createKey,
  createSampleAnimation,
  normalizeAnimation,
  sampleCamera,
  sampleZoom,
  sanitizeAnimation,
  type CameraAnimation,
  type CameraEasing,
} from './cameraAnimation';
import { CAMERA_REPLY_SCHEMA, applyPlan, describeForPlan, framingPose, parseReply } from './cameraPlan';
import { quotaMessage } from './cameraAiClient';
import { autoTimeAnimation, comfortableSeconds } from './cameraTiming';
import type { CameraPose } from './types';

const O = { x: 0, z: 0 };
const cam = (patch = {}) => ({
  subject: 'circle', point: null, azimuthDeg: 40, elevationDeg: 30, distanceM: 1.5, fovDeg: 40, ...patch,
});
const shot = (patch = {}) => ({
  ref: null, camera: cam(), holdSec: 0, path: 'smooth', easing: 'auto', orbitDirection: 'short', travelSec: null, ...patch,
});
const reply = (plan: object) =>
  parseReply(
    JSON.stringify({
      message: 'ok',
      plan: {
        destination: 'current', name: 'x', pace: 'normal', zooms: [], cues: [],
        start: { candles: 'auto', circle: 'auto', ceiling: 'auto' }, ...plan,
      },
    }),
  )!.plan!;
const VIEW: CameraPose = { position: [1, 1.7, 2], target: [-0.95, 0.75, 0.45], fov: 40 };

test('a plan with a slow turn and a zoom becomes editable keys inside the room', () => {
  const plan = reply({
    pace: 'slow',
    shots: [
      shot({ path: 'orbit', orbitDirection: 'left' }),
      shot({ camera: cam({ azimuthDeg: 220, distanceM: 1.0 }), holdSec: 1.5 }),
    ],
    zooms: [{ shot: 0, offsetSec: 0, durationSec: 5, zoom: 1.8, easing: 'strongOut' }],
    cues: [{ shot: 1, offsetSec: -1, kind: 'magicFlash' }],
  });
  const a = applyPlan(plan, createAnimation('x'), new Map(), O)!;
  assert.equal(a.keys.length, 2);
  assert.ok(a.keys[1].time > 6 && a.keys[1].time < 20, `${a.keys[1].time}`);
  assert.ok(Math.abs(a.duration - a.keys[1].time - 1.5) < 0.02);
  assert.ok(Math.abs(a.cues[0].time - (a.keys[1].time - 1)) < 0.02);
  assert.deepEqual(sanitizeAnimation(JSON.parse(JSON.stringify(a))), a);
});

test('describing a route and applying it unchanged gives the same route', () => {
  const s = createSampleAnimation(O);
  const cut = s.keys[2];
  const base = normalizeAnimation({
    ...s,
    duration: 20,
    keys: [
      ...s.keys.slice(0, 2),
      { ...cut, path: 'straight' },
      { ...cut, id: 'held', time: cut.time + 1.5, path: 'cut' },
      { ...s.keys[3], time: 16 },
    ],
  });
  const context = describeForPlan(base, VIEW, O);
  const { route } = JSON.parse(context.description);
  const plan = reply({
    ...route,
    shots: route.shots.map((x: object) => ({ ...x, camera: null })),
  });
  const again = applyPlan(plan, base, context.poses, O)!;
  assert.equal(again.duration, base.duration);
  const bare = (a: CameraAnimation) => ({
    zooms: a.zooms.map((z) => ({ ...z, id: '' })),
    cues: a.cues.map((c) => ({ ...c, id: '' })),
  });
  assert.deepEqual(bare(again), bare(base));
  for (let t = 0; t <= 20; t += 0.25) {
    const p = sampleCamera(base, t)!;
    const q = sampleCamera(again, t)!;
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(p.position[i] - q.position[i]) < 0.02, `t=${t}`);
  }
});

test('points placed by the user keep their framing and identity', () => {
  const key = createKey(VIEW, 0);
  const base = normalizeAnimation({ ...createAnimation('x'), keys: [key] });
  const { poses } = describeForPlan(base, VIEW, O);
  const plan = reply({ shots: [shot({ ref: 'P1', camera: null }), shot(), shot({ ref: 'P1', camera: null })] });
  const a = applyPlan(plan, base, poses, O)!;
  assert.equal(a.id, base.id);
  assert.equal(a.keys[0].id, key.id);
  assert.notEqual(a.keys[2].id, key.id);
  assert.deepEqual(a.keys[2].position, key.position);
  // A point moved while the AI was thinking keeps the newer framing.
  const moved = { ...base, keys: [{ ...key, position: [2, 1.5, 2] as [number, number, number] }] };
  assert.deepEqual(applyPlan(plan, moved, poses, O)!.keys[0].position, [2, 1.5, 2]);
  assert.notEqual(applyPlan({ ...plan, destination: 'new' }, base, poses, O)!.id, base.id);
  assert.equal(applyPlan(reply({ shots: [shot({ ref: 'P9', camera: null })] }), base, poses, O), null);
});

test('framings too far away come closer at the same angle instead of leaving the room', () => {
  const p = framingPose({ subject: 'circle', point: null, azimuthDeg: 270, elevationDeg: 20, distanceM: 9, fovDeg: 40 }, O);
  assert.ok(p.position[0] >= -4.6 && p.position[1] <= 3);
  const dx = p.position[0] - p.target[0];
  assert.ok(Math.abs((Math.atan2(p.position[1] - p.target[1], -dx) * 180) / Math.PI - 20) < 0.01);
  for (const subject of ['chalkboard', 'windows', 'corridorWall', 'room'] as const) {
    for (let azimuthDeg = 0; azimuthDeg < 360; azimuthDeg += 30) {
      const { position } = framingPose({ subject, point: null, azimuthDeg, elevationDeg: 10, distanceM: 4, fovDeg: 40 }, O);
      assert.ok(Math.abs(position[0]) <= 4.6 && Math.abs(position[2]) <= 6 && position[1] <= 3);
    }
  }
});

test('unusable replies are refused, wrong values are kept in range', () => {
  assert.equal(parseReply('{"message":"a'), null);
  assert.equal(parseReply('{"message":"a","plan":{"shots":[]}}'), null);
  assert.deepEqual(parseReply('{"message":"a","plan":null}'), { message: 'a', plan: null });
  const plan = reply({
    shots: [shot({ easing: 'bounce', travelSec: -4 })],
    zooms: [{ shot: 7, offsetSec: 0, durationSec: 1, zoom: 99, easing: 'auto' }],
    cues: [{ shot: 0, offsetSec: 0, kind: 'explode' }],
  });
  assert.equal(plan.shots[0].easing, 'auto');
  assert.equal(plan.zooms[0].shot, 0);
  assert.equal(plan.zooms[0].zoom, 6);
  assert.equal(plan.cues.length, 0);
});

test('every object of the schema lists all its fields, as strict output requires', () => {
  const walk = (s: any): void => {
    if ([s.type].flat().includes('object')) {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual(s.required, Object.keys(s.properties));
      Object.values(s.properties).forEach(walk);
    }
    if (s.items) walk(s.items);
  };
  walk(CAMERA_REPLY_SCHEMA);
});

test('automatic timing: longer moves take longer, holds stay, cues move along', () => {
  const s = createSampleAnimation(O);
  const [slow, normal, fast] = (['slow', 'normal', 'fast'] as const).map((p) => autoTimeAnimation(s, p));
  assert.ok(slow.duration > normal.duration && normal.duration > fast.duration);
  assert.deepEqual(autoTimeAnimation(normal, 'normal').keys.map((k) => Math.round(k.time * 5)), normal.keys.map((k) => Math.round(k.time * 5)));
  const share = (a: CameraAnimation) => (a.cues[1].time - a.keys[1].time) / (a.keys[2].time - a.keys[1].time);
  assert.ok(Math.abs(share(s) - share(slow)) < 0.01);
  const turn = (azimuthDeg: number) =>
    comfortableSeconds(
      { ...createKey(framingPose({ ...cam(), azimuthDeg: 0 } as never, O), 0), path: 'orbit', orbitDirection: 'left' },
      createKey(framingPose({ ...cam(), azimuthDeg } as never, O), 1),
      'normal',
    );
  assert.ok(turn(90) < turn(180) && turn(180) < turn(360), `${turn(90)} ${turn(180)} ${turn(360)}`);
  const hold = normalizeAnimation({
    ...createAnimation('h'),
    keys: [createKey(VIEW, 0), createKey(VIEW, 2), createKey({ ...VIEW, position: [-1, 2, 3] }, 3)],
  });
  assert.equal(autoTimeAnimation(hold, 'slow').keys[1].time, 2);
});

test('all easings start and arrive exactly, never run backwards, and differ in the middle', () => {
  const middle = new Set<number>();
  for (const easing of ['auto', 'linear', 'easeInOut', 'easeIn', 'easeOut', 'strongIn', 'strongOut', 'strongInOut'] as CameraEasing[]) {
    const z = [{ id: 'z', time: 1, duration: 2, zoom: 2, easing }];
    assert.equal(sampleZoom(z, 1), 1);
    assert.ok(Math.abs(sampleZoom(z, 3) - 2) < 1e-9);
    let before = 1;
    for (let t = 1; t <= 3.01; t += 0.05) {
      const v = sampleZoom(z, t);
      assert.ok(v >= before - 1e-9, easing);
      before = v;
    }
    middle.add(Math.round(sampleZoom(z, 1.6) * 1000));
  }
  assert.ok(middle.size >= 6);
});

test('the camera comes to rest before a hold', () => {
  const a = normalizeAnimation({
    ...createAnimation('h'),
    keys: [
      { ...createKey(VIEW, 0), path: 'straight' },
      { ...createKey({ ...VIEW, position: [-1, 2, 3] }, 3), path: 'straight' },
      createKey({ ...VIEW, position: [-1, 2, 3] }, 5),
    ],
  });
  const p = sampleCamera(a, 2.95)!.position;
  assert.ok(Math.hypot(p[0] + 1, p[1] - 2, p[2] - 3) < 0.01);
});

test('a given total length is met exactly, sharing the time between the moves', () => {
  const s = createSampleAnimation(O);
  const held = normalizeAnimation({
    ...s,
    keys: [...s.keys, { ...s.keys[3], id: 'held', time: 15 }],
  });
  for (const base of [s, held]) {
    const natural = autoTimeAnimation(base, 'normal');
    for (const totalSec of [3, 8, 15, 30, 120, 300]) {
      const a = autoTimeAnimation(base, { totalSec });
      assert.equal(a.duration, totalSec);
      assert.ok(a.keys.at(-1)!.time <= totalSec);
      assert.ok(a.cues.every((c) => c.time <= totalSec));
      const share = (x: CameraAnimation) =>
        (x.keys[1].time - x.keys[0].time) / (x.keys[3].time - x.keys[0].time);
      assert.ok(Math.abs(share(a) - share(natural)) < 0.02);
    }
  }
  const long = autoTimeAnimation(held, { totalSec: 40 });
  assert.ok(Math.abs(long.keys[4].time - long.keys[3].time - 1) < 0.02);
  // A long standstill left over at the end is not carried along.
  const idle = autoTimeAnimation({ ...s, cues: [], duration: 60 }, { totalSec: 20 });
  assert.ok(Math.abs(20 - idle.keys.at(-1)!.time - 2) < 0.02);
});

test('used-up requests: says how long to wait, or that the day is used up', () => {
  const minute = '{"error":{"message":"Please retry in 23.4s.","details":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"},{"retryDelay":"23s"}]}}';
  const day = '{"error":{"message":"Quota exceeded. Please retry in 40s.","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}';
  assert.match(quotaMessage([day, minute]), /約24秒/);
  assert.match(quotaMessage(['{"retryDelay":"7s"}']), /約7秒/);
  assert.match(quotaMessage([day, day]), /今日の無料枠を使い切りました（429）。(今日|明日)の\d+時/);
  assert.match(quotaMessage(['quota']), /1〜2分/);
});

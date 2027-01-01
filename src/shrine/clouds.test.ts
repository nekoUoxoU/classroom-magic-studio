import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnimation, normalizeAnimation } from '../studio/cameraAnimation';
import { setSecondsToNext } from '../studio/timelineEdit';
import { addCloud, cloudsOf, newCloud, skyAt, type CloudCue } from './clouds';
import { climbRoute, readRoutes } from './routes';

const cloud = (kind: CloudCue['kind'], time: number, duration = 2): CloudCue => ({ ...newCloud(kind, time), duration });

test('without cloud changes the clouds pass by themselves', () => {
  assert.equal(skyAt(cloudsOf(climbRoute()), 3), null);
});

test('the light changes at the set moments', () => {
  const clouds = [cloud('cloudDark', 3), cloud('cloudBright', 8, 4)];
  assert.deepEqual(skyAt(clouds, 0), { from: 1, to: 1, progress: 1 });
  assert.deepEqual(skyAt(clouds, 4), { from: 1, to: 0, progress: 0.5 });
  assert.deepEqual(skyAt(clouds, 7), { from: 1, to: 0, progress: 1 });
  assert.deepEqual(skyAt(clouds, 10), { from: 0, to: 1, progress: 0.5 });
  assert.equal(skyAt([cloud('cloudBright', 2)], 1)!.to, 0);
});

test('a change is cut short by the next, and may take no time', () => {
  const clouds = [cloud('cloudDark', 1, 10), cloud('cloudBright', 3, 0)];
  assert.equal(skyAt(clouds, 2)!.progress, 0.5);
  assert.deepEqual(skyAt(clouds, 3), { from: 0, to: 1, progress: 1 });
});

test('cloud changes are stored with the route and move with its keys', () => {
  const route = normalizeAnimation(addCloud(addCloud(climbRoute(), cloud('cloudBright', 9)), cloud('cloudDark', 3, 1.5)));
  const [back] = readRoutes(JSON.stringify([route]));
  assert.deepEqual(back, route);
  assert.deepEqual(cloudsOf(back).map((c) => [c.kind, c.time, c.duration]), [['cloudDark', 3, 1.5], ['cloudBright', 9, 2]]);
  const longer = normalizeAnimation(setSecondsToNext(back, back.keys[0].id, 8, true));
  assert.equal(cloudsOf(longer)[1].time, 11);
});

test('broken cloud changes are left out', () => {
  const raw = { ...createAnimation('x'), cues: [null, { kind: 'cloudDark' }, { kind: 'other', time: 1 }, { kind: 'cloudDark', time: 99, duration: 'a' }] };
  const [c, ...rest] = cloudsOf(readRoutes(JSON.stringify([raw]))[0]);
  assert.equal(rest.length, 0);
  assert.deepEqual([c.time, c.duration], [10, 2]);
});

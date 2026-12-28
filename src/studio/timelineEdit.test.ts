import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnimation, createKey, normalizeAnimation } from './cameraAnimation';
import { setSecondsToNext, shiftItems, type TrackItem } from './timelineEdit';

const route = normalizeAnimation({
  ...createAnimation('t'),
  duration: 12,
  keys: [0, 4, 6, 10].map((t, i) => ({
    ...createKey({ position: [i, 1.5, 2], target: [0, 1, 0], fov: 40 }, t),
    id: `k${i}`,
  })),
  zooms: [{ id: 'z', time: 5, duration: 2, zoom: 1.5, easing: 'auto' }],
  cues: [
    { id: 'c0', time: 1, kind: 'thunder' },
    { id: 'c1', time: 5, kind: 'thunder' },
    { id: 'c2', time: 11, kind: 'thunder' },
  ],
});
const times = (xs: Array<{ time: number }>) => xs.map((x) => x.time);
const pick = (...ids: string[]): TrackItem[] =>
  ids.map((id) => ({ id, track: id[0] === 'k' ? 'key' : id[0] === 'z' ? 'zoom' : 'cue' }));

test('changing the seconds between two keys moves all that follows', () => {
  const a = setSecondsToNext(route, 'k1', 4, true);
  assert.deepEqual(times(a.keys), [0, 4, 8, 12]);
  assert.equal(a.duration, 14);
  assert.deepEqual(times(a.cues), [1, 6, 13]);
  assert.deepEqual([a.zooms[0].time, a.zooms[0].duration], [6, 3]); // 5..7 -> 6..9
  assert.deepEqual(setSecondsToNext(a, 'k1', 2, true), route);
});

test('effects can stay at their time', () => {
  const a = setSecondsToNext(route, 'k1', 4, false);
  assert.deepEqual(times(a.keys), [0, 4, 8, 12]);
  assert.deepEqual(times(a.cues), times(route.cues));
  assert.deepEqual(a.zooms, route.zooms);
});

test('the seconds stay within what a route can hold', () => {
  assert.deepEqual(times(setSecondsToNext(route, 'k1', 0, true).keys), [0, 4, 4.1, 8.1]);
  const long = setSecondsToNext(route, 'k1', 9999, true);
  assert.equal(long.duration, 300);
  assert.deepEqual(times(long.keys), [0, 4, 294, 298]);
  assert.equal(setSecondsToNext(route, 'k3', 5, true), route);
});

test('several things move together and keep their spacing', () => {
  const a = shiftItems(route, pick('k1', 'k2', 'z', 'c1'), 1.5);
  assert.deepEqual(times(a.keys), [0, 5.5, 7.5, 10]);
  assert.deepEqual(times(a.zooms), [6.5]);
  assert.deepEqual(times(a.cues), [1, 6.5, 11]);
});

test('moved keys stop before the ones that stay, and nothing goes below zero', () => {
  assert.deepEqual(times(shiftItems(route, pick('k1', 'k2'), 99).keys), [0, 7.9, 9.9, 10]);
  assert.deepEqual(times(shiftItems(route, pick('k1', 'c1'), -99).keys), [0, 0.1, 6, 10]);
  assert.deepEqual(times(shiftItems(route, pick('c0', 'c1'), -99).cues), [0, 4, 11]);
  assert.deepEqual(shiftItems(route, pick('k0', 'k1'), -3), route);
});

test('moving past the end makes the route longer', () => {
  const a = shiftItems(route, pick('k3', 'c2'), 4);
  assert.equal(a.duration, 15);
  assert.deepEqual([times(a.keys)[3], times(a.cues)[2]], [14, 15]);
});

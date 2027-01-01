import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeAnimation } from '../studio/cameraAnimation';
import { EFFECTS_START } from './effects';
import { CINEMA_START } from './cinema';
import { lookFrom, lookOf, sameLook, withLook, type Look } from './look';
import { climbRoute, readRoutes } from './routes';

const look: Look = {
  time: 'evening',
  effects: { ...EFFECTS_START, rain: true, drops: false, mistiness: 0.8, blue: false },
  cinema: { ...CINEMA_START, blur: 0.9, focus: 'center' },
};

test('a route keeps its look when edited and stored', () => {
  const route = normalizeAnimation(withLook(climbRoute(), look));
  const [back] = readRoutes(JSON.stringify([route]));
  assert.deepEqual(lookOf(back), look);
  assert.equal(lookOf(withLook(back, null)), null);
  assert.equal(lookOf(readRoutes(JSON.stringify([climbRoute()]))[0]), null);
});

test('the kept look does not follow later changes of the screen', () => {
  const live = structuredClone(look);
  const route = withLook(climbRoute(), live);
  live.effects.rain = false;
  live.cinema.blur = 0;
  assert.deepEqual(lookOf(route), look);
  assert.equal(sameLook(look, live), false);
  assert.equal(sameLook(look, structuredClone(look)), true);
});

test('a broken look is repaired or left out', () => {
  assert.equal(lookFrom('x'), null);
  assert.deepEqual(lookFrom({ time: 'noon', effects: { mistiness: 9 }, cinema: null }), {
    time: 'day',
    effects: { ...EFFECTS_START, mistiness: 1 },
    cinema: CINEMA_START,
  });
});

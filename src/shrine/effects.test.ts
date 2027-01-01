import test from 'node:test';
import assert from 'node:assert/strict';
import { LANTERNS, effectsFrom } from './effects';
import { STEPS } from './layout';
import { TIMES } from './times';

test('switches remember what was chosen, anything odd falls back', () => {
  const start = { lanterns: true, mist: true, mistiness: 0.5, clouds: true, rain: false, drops: true, blue: true, blueness: 0.7 };
  assert.deepEqual(effectsFrom(null, start), start);
  assert.deepEqual(effectsFrom({ lanterns: false, rain: true, mist: 'no' }, start), { ...start, lanterns: false, rain: true });
  assert.equal(effectsFrom({ rain: true, drops: false }, start).drops, false);
  assert.equal(effectsFrom({ blueness: 7 }, start).blueness, 1);
  assert.equal(effectsFrom({ blueness: NaN }, start).blueness, 0.7);
  assert.equal(effectsFrom({ mistiness: 0.9 }, start).mistiness, 0.9);
});

test('lanterns stand in pairs beside the steps, never on them', () => {
  assert.equal(LANTERNS.length, 6);
  for (const [x, z] of LANTERNS) {
    const step = STEPS.find((s) => z <= s.front) ?? STEPS[STEPS.length - 1];
    assert.ok(Math.abs(x) > step.half + 0.2, `${x}, ${z}`);
    assert.ok(LANTERNS.some(([ox, oz]) => ox === -x && oz === z));
  }
});

test('lanterns burn at every time of day, brightest after sunset', () => {
  for (const mood of Object.values(TIMES)) assert.ok(mood.lamps > 0 && mood.lamps <= 1);
  assert.ok(TIMES.night.lamps > TIMES.morning.lamps && TIMES.evening.lamps > TIMES.day.lamps);
});

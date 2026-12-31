import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMES, TIME_ORDER, timeFrom } from './times';

test('every time of day has its button, and its light comes from above and behind the shrine', () => {
  assert.deepEqual([...TIME_ORDER].sort(), Object.keys(TIMES).sort());
  for (const id of TIME_ORDER) {
    const [, y, z] = TIMES[id].sun;
    assert.ok(y > 0.3 && z < 0, id);
  }
});

test('unknown times in the address or the browser are ignored', () => {
  assert.equal(timeFrom('night'), 'night');
  assert.equal(timeFrom('noon'), null);
  assert.equal(timeFrom(null), null);
});

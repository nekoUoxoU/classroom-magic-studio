import assert from 'node:assert/strict';
import test from 'node:test';
import { candleSmokeFrame, candleSmokeLook } from './candleSmokeLook';

test('smoke is warm in the dark, whitish in daylight or under the lamps', () => {
  const night = candleSmokeLook('night', false);
  const day = candleSmokeLook('day', false);
  assert.ok(night.light[0] > night.light[2] * 2);
  assert.ok(candleSmokeLook('midnight', false).light[0] < night.light[0]);
  assert.deepEqual([...day.light], [0.6, 0.6, 0.62]);
  assert.ok(candleSmokeLook('night', true).light[2] > night.light[2]);
});

test('every candle plays the whole smoke, each at its own pace', () => {
  for (let i = 0; i < 4; i++) {
    assert.equal(candleSmokeFrame(0, i), 0);
    assert.equal(candleSmokeFrame(1, i), null);
  }
  assert.equal(new Set([0, 1, 2, 3].map((i) => candleSmokeFrame(0.5, i))).size, 4);
});

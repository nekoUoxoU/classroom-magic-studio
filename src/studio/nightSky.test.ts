import assert from 'node:assert/strict';
import test from 'node:test';
import { MOON_BANK_LENGTH, MOON_BANK_SPEED, moonCloudCover, moonElevationDeg, moonlightLevel } from './nightSky';

test('the moon starts clear, is hidden once per bank and shows most of the time', () => {
  const period = MOON_BANK_LENGTH / MOON_BANK_SPEED;
  assert.equal(moonCloudCover(0), 0);
  assert.equal(moonCloudCover(period / 2), 1);
  assert.ok(moonCloudCover(period) < 1e-9);
  const samples = Array.from({ length: 600 }, (_, i) => moonCloudCover((i / 600) * period));
  assert.ok(samples.filter((c) => c < 0.1).length / samples.length > 0.5);
  assert.ok(moonlightLevel(period / 2) > 0);
  assert.equal(moonlightLevel(0), 1);
});

test('the standard moon stands low enough for the windows', () => {
  const height = moonElevationDeg(19);
  assert.ok(height > 8 && height < 10);
});

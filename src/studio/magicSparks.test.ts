import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FLASH_END_SEC,
  FLASH_RISE_SEC,
  FLASH_STRENGTH_MAX,
  IDLE_FLASH,
  SPARK_CAPACITY,
  SPARK_LIFE_MAX_SEC,
  SPARK_LIFE_MIN_SEC,
  computeSparkBurstCount,
  computeSparkColor,
  countLiveSparks,
  createSparkPool,
  emitSparkBurst,
  evaluateFlash,
  stepFlash,
  stepSparks,
  triggerFlash,
} from './magicSparks';

/** Deterministic random for the tests. */
function lcg(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('flash: rises quickly to the strength, fades out and ends', () => {
  let f = triggerFlash(IDLE_FLASH, 1.5);
  assert.equal(evaluateFlash(f), 0);
  f = stepFlash(f, FLASH_RISE_SEC);
  assert.ok(Math.abs(evaluateFlash(f) - 1.5) < 1e-9);
  const a = evaluateFlash(stepFlash(f, 0.1));
  const b = evaluateFlash(stepFlash(f, 0.4));
  assert.ok(a < 1.5 && b < a);
  assert.equal(evaluateFlash(stepFlash(f, FLASH_END_SEC)), 0);
  assert.deepEqual(stepFlash(f, FLASH_END_SEC), IDLE_FLASH);
  assert.equal(evaluateFlash(IDLE_FLASH), 0);
});

test('flash: mashing the button never adds up or dips', () => {
  let f = IDLE_FLASH;
  let max = 0;
  for (let i = 0; i < 100; i++) {
    const before = evaluateFlash(f);
    f = triggerFlash(f, FLASH_STRENGTH_MAX);
    assert.ok(Math.abs(evaluateFlash(f) - before) < 1e-9, 'a re-trigger starts from the current value');
    for (let k = 0; k < 3; k++) {
      f = stepFlash(f, 0.016);
      max = Math.max(max, evaluateFlash(f));
    }
  }
  assert.ok(max <= FLASH_STRENGTH_MAX + 1e-9);
  // a weaker press while a strong flash is bright keeps the brighter one
  let g = stepFlash(triggerFlash(IDLE_FLASH, 3), FLASH_RISE_SEC);
  g = triggerFlash(g, 0.5);
  assert.equal(g.peak, 3);
});

test('burst size follows the amount; capped', () => {
  assert.equal(computeSparkBurstCount(1), 72);
  assert.equal(computeSparkBurstCount(0), 0);
  assert.equal(computeSparkBurstCount(2), 144);
  assert.equal(computeSparkBurstCount(99), 144);
  assert.equal(computeSparkBurstCount(undefined), 72);
});

test('sparks: emitted at the centre, fly out and up, fall back to the paper, die by their life', () => {
  const pool = createSparkPool();
  const origin = { x: 0.1, y: 0.75, z: -0.05 };
  emitSparkBurst(pool, 72, origin, lcg(7));
  assert.equal(countLiveSparks(pool), 72);
  for (let i = 0; i < 72; i++) {
    assert.ok(Math.hypot(pool.pos[i * 3] - origin.x, pool.pos[i * 3 + 2] - origin.z) <= 0.0100001);
    assert.ok(pool.vel[i * 3 + 1] > 0, 'starts upwards');
    assert.ok(pool.life[i] >= SPARK_LIFE_MIN_SEC && pool.life[i] <= SPARK_LIFE_MAX_SEC);
  }
  const floor = origin.y;
  let peak = 0;
  let spread = 0;
  for (let t = 0; t < 0.5; t += 1 / 60) {
    stepSparks(pool, 1 / 60, floor);
    for (let i = 0; i < 72; i++) {
      if (pool.life[i] === 0) continue;
      assert.ok(pool.pos[i * 3 + 1] >= floor, 'never below the paper');
      peak = Math.max(peak, pool.pos[i * 3 + 1] - floor);
      spread = Math.max(spread, Math.hypot(pool.pos[i * 3] - origin.x, pool.pos[i * 3 + 2] - origin.z));
    }
  }
  assert.ok(peak > 0.03 && peak < 0.3, `rise ${peak}`);
  assert.ok(spread > 0.05 && spread < 0.4, `spread ${spread}`);
  // gravity: a spark's vertical speed decreases while it flies
  const p2 = createSparkPool(1);
  emitSparkBurst(p2, 1, origin, lcg(3));
  const v0 = p2.vel[1];
  stepSparks(p2, 0.05, 0);
  assert.ok(p2.vel[1] < v0);
  // all gone after the longest life
  for (let t = 0; t < SPARK_LIFE_MAX_SEC + 0.1; t += 1 / 30) stepSparks(pool, 1 / 30, floor);
  assert.equal(countLiveSparks(pool), 0);
});

test('mashing: live sparks never exceed the capacity', () => {
  const pool = createSparkPool();
  const rnd = lcg(11);
  for (let i = 0; i < 100; i++) {
    emitSparkBurst(pool, 144, { x: 0, y: 0, z: 0 }, rnd);
    stepSparks(pool, 0.016, -1);
    assert.ok(countLiveSparks(pool) <= SPARK_CAPACITY);
  }
  assert.equal(pool.pos.length, SPARK_CAPACITY * 3, 'no buffer growth');
  emitSparkBurst(pool, 10_000, { x: 0, y: 0, z: 0 }, rnd);
  assert.equal(countLiveSparks(pool), SPARK_CAPACITY);
});

test('spark colour: white-hot -> glow colour -> dark, fading to nothing', () => {
  const glow = { r: 1, g: 0.55, b: 0.1 };
  const out = { r: 0, g: 0, b: 0 };
  computeSparkColor(0, 0, glow, out);
  assert.ok(out.b > 0.3, 'starts near white');
  computeSparkColor(0.15, 0, glow, out);
  assert.ok(out.b / out.r < 0.2, 'then the glow colour');
  computeSparkColor(1, 0, glow, out);
  assert.equal(out.r + out.g + out.b, 0);
});

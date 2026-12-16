import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FLASH_END_SEC,
  FLASH_RISE_SEC,
  FLASH_STRENGTH_MAX,
  IDLE_FLASH,
  SPARK_CAPACITY,
  EMBER_LIFE_MAX_SEC,
  EMBER_LIFE_MIN_SEC,
  EMBER_PALETTE,
  computeEmberBrightness,
  computeEmberGlowSum,
  computeEmberLengthFactor,
  computeSparkBurstCount,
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

test('embers: thrown out from the centre, slowed by the air, then drift up without falling', () => {
  const pool = createSparkPool();
  const origin = { x: 0.1, y: 0.75, z: -0.05 };
  emitSparkBurst(pool, 72, origin, lcg(7));
  assert.equal(countLiveSparks(pool), 72);
  let outward = 0;
  for (let i = 0; i < 72; i++) {
    assert.ok(Math.hypot(pool.pos[i * 3] - origin.x, pool.pos[i * 3 + 2] - origin.z) <= 0.0120001);
    assert.ok(pool.vel[i * 3 + 1] > 0, 'starts upwards');
    assert.ok(pool.life[i] >= EMBER_LIFE_MIN_SEC && pool.life[i] <= EMBER_LIFE_MAX_SEC);
    const rx = pool.pos[i * 3] - origin.x;
    const rz = pool.pos[i * 3 + 2] - origin.z;
    if (rx * pool.vel[i * 3] + rz * pool.vel[i * 3 + 2] > 0) outward++;
  }
  assert.ok(outward > 72 * 0.8, `mostly outwards (${outward})`);
  const meanSpeed = () => {
    let sum = 0;
    for (let i = 0; i < 72; i++) sum += Math.hypot(pool.vel[i * 3], pool.vel[i * 3 + 2]);
    return sum / 72;
  };
  const speed0 = meanSpeed();
  const floor = origin.y;
  const prev = new Float32Array(pool.pos);
  let maxStep = 0;
  for (let t = 0; t < 1.0; t += 1 / 60) {
    stepSparks(pool, 1 / 60, floor);
    for (let i = 0; i < 72; i++) {
      if (pool.life[i] === 0) continue;
      assert.ok(pool.pos[i * 3 + 1] >= floor, 'never below the paper');
      const step = Math.hypot(
        pool.pos[i * 3] - prev[i * 3],
        pool.pos[i * 3 + 1] - prev[i * 3 + 1],
        pool.pos[i * 3 + 2] - prev[i * 3 + 2],
      );
      maxStep = Math.max(maxStep, step);
    }
    prev.set(pool.pos);
  }
  assert.ok(maxStep < 0.02, `no jumps (max ${maxStep} m per frame)`);
  // the throw has died down after a second, the ember is drifting slowly
  assert.ok(meanSpeed() < speed0 * 0.3, `slowed: ${meanSpeed()} vs ${speed0}`);
  // no gravity: embers keep rising (buoyancy) instead of falling back
  let rising = 0;
  for (let i = 0; i < 72; i++) if (pool.life[i] > 0 && pool.vel[i * 3 + 1] > 0) rising++;
  assert.ok(rising > 0.8 * countLiveSparks(pool), `drifting up (${rising})`);
  // all gone after the longest life
  for (let t = 0; t < EMBER_LIFE_MAX_SEC + 0.1; t += 1 / 30) stepSparks(pool, 1 / 30, floor);
  assert.equal(countLiveSparks(pool), 0);
});

test('embers: varied shape, life and brightness; fixed warm colours (no white / yellow)', () => {
  const pool = createSparkPool();
  emitSparkBurst(pool, 200, { x: 0, y: 0, z: 0 }, lcg(5));
  const lens: number[] = [];
  const lives: number[] = [];
  for (let i = 0; i < 200; i++) {
    lens.push(pool.shape[i * 4]);
    lives.push(pool.life[i]);
    const [r, g, b] = [pool.color[i * 3], pool.color[i * 3 + 1], pool.color[i * 3 + 2]];
    assert.ok(r >= 0.45 && g <= r * 0.45 && b <= r * 0.12, `warm red-orange (${r}, ${g}, ${b})`);
    assert.ok(pool.shape[i * 4] > pool.shape[i * 4 + 1] * 1.5, 'elongated (length > width)');
  }
  assert.ok(Math.max(...lens) > 2.5 * Math.min(...lens), 'big and small mixed');
  assert.ok(Math.max(...lives) - Math.min(...lives) > 1.5, 'they do not all vanish together');
  for (const [r, g, b] of EMBER_PALETTE) assert.ok(g < 0.5 * r && b < 0.15 * r);
  // brightness: bright early, fades smoothly to nothing; shape shrinks but stays a streak
  assert.equal(computeEmberBrightness(0, 0.3, 0), 0);
  assert.ok(computeEmberBrightness(0.1, 0.3, 0.3) > computeEmberBrightness(0.6, 0.3, 1.8));
  assert.ok(computeEmberBrightness(0.6, 0.3, 1.8) > computeEmberBrightness(0.95, 0.3, 2.9));
  assert.ok(computeEmberBrightness(1, 0.3, 3) === 0);
  assert.equal(computeEmberLengthFactor(0), 1);
  assert.ok(computeEmberLengthFactor(1) >= 0.5);
  // the lingering glow follows the live embers and ends with them
  assert.ok(computeEmberGlowSum(pool) >= 0);
  stepSparks(pool, 0.3, -1);
  const lit = computeEmberGlowSum(pool);
  assert.ok(lit > 10);
  for (let t = 0; t < EMBER_LIFE_MAX_SEC + 0.1; t += 1 / 30) stepSparks(pool, 1 / 30, -1);
  assert.equal(computeEmberGlowSum(pool), 0);
});

test('mashing: live embers never exceed the capacity; the most faded are reused first', () => {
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
  // reuse: an old ember is replaced before a young one
  const small = createSparkPool(2);
  emitSparkBurst(small, 1, { x: 0, y: 0, z: 0 }, lcg(1));
  stepSparks(small, 1.0, -1);
  emitSparkBurst(small, 1, { x: 0, y: 0, z: 0 }, lcg(2));
  const youngLife = small.life[1];
  emitSparkBurst(small, 1, { x: 0, y: 0, z: 0 }, lcg(3));
  assert.ok(small.age[0] === 0, 'the older slot was reused');
  assert.equal(small.life[1], youngLife);
});

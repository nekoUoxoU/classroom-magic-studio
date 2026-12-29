import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FLASH_END_SEC,
  FLASH_RISE_SEC,
  FLASH_STRENGTH_MAX,
  IDLE_FLASH,
  SPARK_CAPACITY,
  EMBER_HOVER_HEIGHT_M,
  EMBER_LIFE_MAX_SEC,
  EMBER_LIFE_MIN_SEC,
  EMBER_RANGE_RADII,
  computeEmberBrightness,
  computeEmberColor,
  EMBER_CORE_ASPECT_MAX,
  computeEmberHeat,
  computeEmberGlowSum,
  computeEmberSizeFactor,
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
  assert.equal(computeSparkBurstCount(5), 360);
  assert.equal(computeSparkBurstCount(99), 360);
  assert.equal(computeSparkBurstCount(undefined), 72);
});

const origin = { x: 0.1, y: 0.75, z: -0.05 };
const field = { x: origin.x, z: origin.z, radius: 0.07, floorY: origin.y };

test('embers: well up from the centre, then dance around the circle (no flying off, no falling)', () => {
  const pool = createSparkPool();
  emitSparkBurst(pool, 72, origin, lcg(7));
  assert.equal(countLiveSparks(pool), 72);
  for (let i = 0; i < 72; i++) {
    assert.ok(Math.hypot(pool.pos[i * 3] - origin.x, pool.pos[i * 3 + 2] - origin.z) <= 0.0150001);
    assert.ok(pool.vel[i * 3 + 1] > 0, 'starts upwards');
    assert.ok(pool.life[i] >= EMBER_LIFE_MIN_SEC && pool.life[i] <= EMBER_LIFE_MAX_SEC);
  }
  const prev = new Float32Array(pool.pos);
  let maxStep = 0;
  let maxR = 0;
  let maxH = 0;
  let travelled = 0;
  for (let t = 0; t < 3; t += 1 / 60) {
    stepSparks(pool, 1 / 60, field);
    for (let i = 0; i < 72; i++) {
      if (pool.life[i] === 0) continue;
      assert.ok(pool.pos[i * 3 + 1] >= field.floorY, 'never below the paper');
      const step = Math.hypot(
        pool.pos[i * 3] - prev[i * 3],
        pool.pos[i * 3 + 1] - prev[i * 3 + 1],
        pool.pos[i * 3 + 2] - prev[i * 3 + 2],
      );
      maxStep = Math.max(maxStep, step);
      if (i === 0) travelled += step;
      maxR = Math.max(maxR, Math.hypot(pool.pos[i * 3] - origin.x, pool.pos[i * 3 + 2] - origin.z));
      maxH = Math.max(maxH, pool.pos[i * 3 + 1] - field.floorY);
    }
    prev.set(pool.pos);
  }
  assert.ok(maxStep < 0.01, `no jumps (max ${maxStep} m per frame)`);
  assert.ok(maxR < field.radius * EMBER_RANGE_RADII * 1.6, `stays around the circle (${maxR})`);
  assert.ok(maxR > field.radius * 0.6, `spreads over the circle (${maxR})`);
  assert.ok(maxH < EMBER_HOVER_HEIGHT_M * 1.5, `hovers, does not fly off (${maxH})`);
  assert.ok(travelled > 0.1, `keeps moving (${travelled})`);
  for (let t = 0; t < EMBER_LIFE_MAX_SEC + 0.1; t += 1 / 30) stepSparks(pool, 1 / 30, field);
  assert.equal(countLiveSparks(pool), 0);
});

test('embers: varied size, life and brightness; gold-orange -> vermilion -> deep red, never white', () => {
  const pool = createSparkPool();
  emitSparkBurst(pool, 200, origin, lcg(5));
  const sizes: number[] = [];
  const lives: number[] = [];
  for (let i = 0; i < 200; i++) {
    sizes.push(pool.shape[i * 4]);
    lives.push(pool.life[i]);
  }
  assert.ok(Math.max(...sizes) > 2.5 * Math.min(...sizes), 'big and small mixed');
  assert.ok(Math.max(...lives) - Math.min(...lives) > 1.5, 'they do not all vanish together');
  const c = new Float32Array(3);
  for (const t of [0, 0.2, 0.5, 0.9, 1]) {
    for (const shade of [-1, 0, 1]) {
      for (const heat of [-1, 0, 0.3, 0.6, 1]) {
        computeEmberColor(t, shade, heat, c);
        assert.ok(c[0] >= 0.4 && c[1] <= c[0] * 0.7 && c[2] <= c[0] * 0.15, `warm, not white (${Array.from(c)})`);
      }
    }
  }
  // Heat: near the centre, bright and young -> yellow; far, dim or older -> red-orange.
  assert.ok(computeEmberHeat(0, 0, 1.35, 0.5) > 0.9);
  assert.ok(computeEmberHeat(0.9, 0, 1.35, 0.5) < 0.1);
  assert.ok(computeEmberHeat(1.15, 0, 1.35, 1) < -0.8, 'outermost: deep red');
  computeEmberColor(0.2, 0, -1, c);
  assert.ok(c[1] < 0.07 * c[0] && c[0] < 0.85, 'deep red at the edge');
  assert.ok(computeEmberHeat(0, 0, 0.6, 0.5) < computeEmberHeat(0, 0, 1.3, 0.5));
  assert.ok(computeEmberHeat(0, 0.6, 1.35, 0.5) < 0.1);
  computeEmberColor(0, 0, 1, c);
  assert.ok(c[1] > 0.45 * c[0], 'hot: amber yellow');
  computeEmberColor(0, 0, 0, c);
  assert.ok(c[1] < 0.2 * c[0], 'cool: red-orange');
  let ellipses = 0;
  for (let i = 0; i < 200; i++) {
    const aspect = pool.axis[i * 3 + 2];
    assert.ok(aspect >= 1 && aspect <= EMBER_CORE_ASPECT_MAX + 1e-9);
    if (aspect > 1.2) ellipses++;
  }
  // Once they spread out, most embers are red-orange, only a few near the centre yellow.
  for (let k = 0; k < 24; k++) stepSparks(pool, 1 / 30, field);
  let yellowish = 0;
  let redOrange = 0;
  let live = 0;
  for (let i = 0; i < 200; i++) {
    if (pool.life[i] === 0) continue;
    live++;
    const g = pool.color[i * 3 + 1] / pool.color[i * 3];
    if (g > 0.4) yellowish++;
    if (g < 0.3) redOrange++;
  }
  assert.ok(yellowish < live * 0.25 && redOrange > live * 0.5, `yellow ${yellowish}, red-orange ${redOrange} of ${live}`);
  assert.ok(ellipses > 60 && ellipses < 180, `round and elliptic cores mixed (${ellipses})`);
  computeEmberColor(0, 0, 0.1, c);
  const g0 = c[1];
  computeEmberColor(1, 0, 0.1, c);
  assert.ok(c[1] < g0 && c[0] < 0.5, 'cools to deep red');
  assert.equal(computeEmberBrightness(0, 0.3, 0), 0);
  assert.ok(computeEmberBrightness(0.15, 0.3, 0.6) > computeEmberBrightness(0.9, 0.3, 4));
  assert.equal(computeEmberBrightness(1, 0.3, 5), 0);
  assert.equal(computeEmberSizeFactor(0), 1);
  assert.ok(computeEmberSizeFactor(1) >= 0.55);
  stepSparks(pool, 0.3, field);
  assert.ok(computeEmberGlowSum(pool) > 10);
  for (let t = 0; t < EMBER_LIFE_MAX_SEC + 0.1; t += 1 / 30) stepSparks(pool, 1 / 30, field);
  assert.equal(computeEmberGlowSum(pool), 0);
});

test('mashing: live embers never exceed the capacity; the most faded are reused first', () => {
  const pool = createSparkPool();
  const rnd = lcg(11);
  for (let i = 0; i < 100; i++) {
    emitSparkBurst(pool, 144, origin, rnd);
    stepSparks(pool, 0.016, field);
    assert.ok(countLiveSparks(pool) <= SPARK_CAPACITY);
  }
  assert.equal(pool.pos.length, SPARK_CAPACITY * 3, 'no buffer growth');
  emitSparkBurst(pool, 10_000, origin, rnd);
  assert.equal(countLiveSparks(pool), SPARK_CAPACITY);
  const small = createSparkPool(2);
  emitSparkBurst(small, 1, origin, lcg(1));
  stepSparks(small, 1.0, field);
  emitSparkBurst(small, 1, origin, lcg(2));
  const youngLife = small.life[1];
  emitSparkBurst(small, 1, origin, lcg(3));
  assert.ok(small.age[0] === 0, 'the older slot was reused');
  assert.equal(small.life[1], youngLife);
});

test('hot (bloom) share of the tiniest embers: more when there are few embers, a little more when there are many', async () => {
  const { computeHotEmberShare } = await import('./magicSparks');
  assert.ok(Math.abs(computeHotEmberShare(1) - 0.2) < 1e-12);
  assert.ok(Math.abs(computeHotEmberShare(2) - 0.22) < 1e-12);
  assert.ok(Math.abs(computeHotEmberShare(5) - 0.28) < 1e-12);
  assert.ok(Math.abs(computeHotEmberShare(9) - 0.28) < 1e-12);
  assert.ok(Math.abs(computeHotEmberShare(0.5) - 0.3) < 1e-12);
  assert.equal(computeHotEmberShare(0), 0.4);
  assert.ok(Math.abs(computeHotEmberShare(undefined) - 0.2) < 1e-12);
});

test('pressing again keeps the earlier embers (default and maximum amount)', async () => {
  const { computeSparkBurstCount, SPARK_AMOUNT_MAX, EMBER_LIFE_MIN_SEC } = await import('./magicSparks');
  for (const amount of [1, SPARK_AMOUNT_MAX]) {
    const pool = createSparkPool();
    const rnd = lcg(21);
    const n = computeSparkBurstCount(amount);
    emitSparkBurst(pool, n, origin, rnd);
    const first: number[] = [];
    for (let i = 0; i < pool.capacity; i++) if (pool.life[i] > 0) first.push(i);
    const firstLife = first.map((i) => pool.life[i]);
    // Press every 0.3 s while the first embers are still alive.
    const presses = amount === 1 ? 6 : 5;
    for (let p = 0; p < presses; p++) {
      for (let k = 0; k < 18; k++) stepSparks(pool, 1 / 60, field);
      emitSparkBurst(pool, n, origin, rnd);
    }
    assert.ok(presses * 0.3 < EMBER_LIFE_MIN_SEC);
    first.forEach((i, k) => {
      assert.ok(pool.life[i] === firstLife[k] && pool.age[i] > 1.45, `amount ${amount}: ember ${i} kept`);
    });
  }
});

test('embers pop brightly just after birth, then settle', async () => {
  const { computeEmberPop } = await import('./magicSparks');
  assert.equal(computeEmberPop(0), 0);
  assert.ok(computeEmberPop(0.03) > 1.2);
  assert.ok(computeEmberPop(0.5) < 0.05);
  assert.equal(computeEmberPop(NaN), 0);
});

test('bloom ember brightness and share settings', async () => {
  const m = await import('./magicSparks');
  assert.equal(m.sanitizeBloomEmberBrightness(undefined), 7);
  assert.equal(m.sanitizeBloomEmberBrightness(99), 15);
  assert.equal(m.sanitizeBloomEmberBrightness(0), 1);
  assert.ok(Math.abs(m.computeBloomEmberGlowBoost(7) - 1.8) < 1e-12);
  assert.equal(m.computeBloomEmberGlowBoost(1), 1);
  assert.ok(Math.abs(m.computeHotEmberShare(1, 2) - 0.4) < 1e-12);
  assert.equal(m.computeHotEmberShare(1, 0), 0);
  assert.equal(m.computeHotEmberShare(0, 3), 1);
  assert.ok(Math.abs(m.computeHotEmberShare(1, undefined) - 0.2) < 1e-12);
});

test('candle glow level from the ember swarm', async () => {
  const { computeEmberCandleGlowLevel } = await import('./magicSparks');
  assert.equal(computeEmberCandleGlowLevel(0), 0);
  assert.ok(computeEmberCandleGlowLevel(40) > 0.6 && computeEmberCandleGlowLevel(40) < 0.65);
  assert.ok(computeEmberCandleGlowLevel(1e6) <= 1);
});

test('staggered, spread-out births: embers wait unseen, then fade in', async () => {
  const m = await import('./magicSparks');
  const pool = createSparkPool();
  m.emitSparkBurst(pool, 200, { x: 0, y: 0, z: 0 }, lcg(9), 0.05, 0.35);
  let waiting = 0;
  let far = 0;
  for (let i = 0; i < 200; i++) {
    if (pool.age[i] < 0) waiting++;
    if (Math.hypot(pool.pos[i * 3], pool.pos[i * 3 + 2]) > 0.025) far++;
  }
  assert.ok(waiting > 190);
  assert.ok(far > 50);
  const x0 = pool.pos[0];
  if (pool.age[0] < -0.05) {
    m.stepSparks(pool, 0.01, { x: 0, z: 0, radius: 0.1, floorY: 0 });
    assert.equal(pool.pos[0], x0);
  }
  assert.equal(m.computeEmberBrightness(0, 0.5, 0), 0);
  assert.ok(m.computeEmberBrightness(0.01, 0.5, 0.05) < 0.15);
});

test('bloom ember share can reach 100% at any spark amount', async () => {
  const m = await import('./magicSparks');
  for (const amount of [0, 1, 2.2, 5]) {
    assert.equal(m.computeHotEmberShare(amount, m.BLOOM_EMBER_SHARE_SCALE_MAX), 1);
  }
  assert.equal(m.sanitizeBloomEmberShareScale(9), 5);
});

test('streak sparks fly faster and burn out sooner', async () => {
  const m = await import('./magicSparks');
  const a = createSparkPool();
  const b = createSparkPool();
  m.emitSparkBurst(a, 50, { x: 0, y: 0, z: 0 }, lcg(3));
  m.emitSparkBurst(b, 50, { x: 0, y: 0, z: 0 }, lcg(3), 0.015, 0, m.STREAK_SPARK_MOTION);
  for (let i = 0; i < 50; i++) {
    assert.ok(Math.abs(b.life[i] - a.life[i] * 0.45) < 1e-6);
    assert.ok(Math.abs(b.vel[i * 3] - a.vel[i * 3] * 1.7) < 1e-6);
  }
});

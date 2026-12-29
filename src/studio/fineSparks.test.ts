import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeFineSparkCount,
  countLiveFineSparks,
  createFineSparkPool,
  emitFineSparks,
  FINE_SPARKS_PER_BURST,
  fineSparkArrays,
  fineSparkBrightness,
  fineSparkReach,
  fineSparkTemperature,
  fineSparkTrailSec,
  isFineSparkAlive,
  sanitizeFineSparkFloat,
  stepFineSparks,
  type FineSparkPool,
} from './fineSparks';
import {
  computeEmberRangeM,
  computeEmberTightness,
  createSparkPool,
  EMBER_RANGE_RADII,
  emitSparkBurst,
  stepSparks,
  STREAK_SPARK_MOTION,
  type SparkPool,
} from './magicSparks';
import { clampMagicSettings } from './magic';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSettings } from './types';

const field = { x: 0, z: 0, radius: 0.13, floorY: 0.744 };
const desk = { halfWidth: 0.34, halfDepth: 0.24 };
const origin = { x: 0, y: 0.745, z: 0 };

function seeded(seed = 7): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function thrown(count = 150, stagger = 0.35, capacity?: number) {
  const p = createFineSparkPool(capacity);
  emitFineSparks(p, count, origin, seeded(), 0.05, stagger);
  return p;
}

test('count follows the amount setting', () => {
  assert.equal(computeFineSparkCount(undefined), FINE_SPARKS_PER_BURST);
  assert.equal(computeFineSparkCount(0), 0);
  assert.equal(computeFineSparkCount(2), FINE_SPARKS_PER_BURST * 2);
});

test('sparks burst into more in flight, then all burn out', () => {
  const p = thrown();
  let peak = 0;
  for (let i = 0; i < 60 * 5; i++) {
    stepFineSparks(p, 1 / 60, field, desk);
    peak = Math.max(peak, countLiveFineSparks(p));
  }
  assert.ok(peak > 150, `peak ${peak}`);
  assert.equal(countLiveFineSparks(p), 0);
});

test('stays finite, near the desk, and never sinks into its top', () => {
  const p = thrown();
  for (let k = 0; k < 120; k++) {
    stepFineSparks(p, 1 / 60, field, desk);
    for (let i = 0; i < p.capacity; i++) {
      if (!isFineSparkAlive(p, i)) continue;
      const [x, y, z] = p.pos.subarray(i * 3, i * 3 + 3);
      assert.ok(Number.isFinite(x + y + z));
      assert.ok(Math.hypot(x, z) < 0.7 && y < field.floorY + 0.5, `${x} ${y} ${z}`);
      // Well inside the edge, so none of these can be one that fell past it.
      if (Math.abs(x) < 0.2 && Math.abs(z) < 0.15) assert.ok(y >= field.floorY - 1e-5);
    }
  }
});

test('a full pool drops the rest and keeps the sparks already flying', () => {
  const p = thrown(40, 0, 50);
  const before = p.seed.slice(0, 40);
  emitFineSparks(p, 100, origin, seeded(3), 0.05, 0);
  assert.equal(countLiveFineSparks(p), 50);
  assert.deepEqual(p.seed.slice(0, 40), before);
  stepFineSparks(p, 1, field, desk);
  assert.ok(countLiveFineSparks(p) <= 50);
});

test('the same start gives the same sparks (animation playback)', () => {
  const a = thrown();
  const b = createFineSparkPool();
  fineSparkArrays(b).forEach((arr, i) => arr.set(fineSparkArrays(a)[i]));
  for (let i = 0; i < 40; i++) {
    stepFineSparks(a, 1 / 60, field, desk);
    stepFineSparks(b, 1 / 60, field, desk);
  }
  assert.deepEqual(a.pos, b.pos);
});

test('unborn sparks are dark; temperature only falls', () => {
  const p = thrown(1, 0);
  p.shape[3] = 0; // no burst
  p.age[0] = -0.1;
  assert.equal(fineSparkBrightness(p, 0), 0);
  let last = Infinity;
  for (p.age[0] = 0; p.age[0] < p.life[0]; p.age[0] += 0.02) {
    const t = fineSparkTemperature(p, 0);
    assert.ok(t <= last && t >= 0 && t <= 1);
    last = t;
  }
});

test('off by default, also for settings saved before it', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberFineEnabled, false);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.emberFineEnabled;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).emberFineEnabled, false);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberFineEnabled: true }).emberFineEnabled, true);
});

test('floating sparks drift round the circle for seconds, low over the desk, and still burst', () => {
  const p = createFineSparkPool();
  emitFineSparks(p, 100, origin, seeded(), 0.05, 0.35, 1);
  let peak = 0;
  for (let k = 0; k < 90; k++) {
    stepFineSparks(p, 1 / 60, field, desk);
    peak = Math.max(peak, countLiveFineSparks(p));
    for (let i = 0; i < p.capacity; i++) {
      if (!isFineSparkAlive(p, i)) continue;
      const [x, y, z] = p.pos.subarray(i * 3, i * 3 + 3);
      assert.ok(Math.hypot(x, z) < field.radius * 2.2, `r ${Math.hypot(x, z)}`);
      assert.ok(y >= field.floorY - 1e-5 && y < field.floorY + 0.25, `y ${y - field.floorY}`);
      assert.ok(fineSparkTrailSec(p, i, 1) <= p.age[i] + 1e-9 || p.age[i] < 0);
    }
  }
  assert.ok(peak > 100);
  assert.ok(countLiveFineSparks(p) > 40, 'most still dance after 1.5 s');
  for (let k = 0; k < 60 * 5; k++) stepFineSparks(p, 1 / 60, field, desk);
  assert.equal(countLiveFineSparks(p), 0);
});

test('the share sets how many float; 0 leaves the thrown sparks as they were', () => {
  const plain = thrown(100);
  const zero = createFineSparkPool();
  emitFineSparks(zero, 100, origin, seeded(), 0.05, 0.35, 0);
  assert.deepEqual(plain.vel, zero.vel);
  const mixed = createFineSparkPool();
  emitFineSparks(mixed, 100, origin, seeded(), 0.05, 0.35, 0.3);
  assert.equal(Array.from({ length: 100 }, (_, i) => mixed.kind[i * 4 + 1]).filter((m) => m === 2).length, 30);
  assert.equal(sanitizeFineSparkFloat(undefined), 0);
  assert.equal(sanitizeFineSparkFloat(3), 1);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberFineFloat: 0.4 }).emberFineFloat, 0.4);
});

test('the range setting widens and narrows both thrown and floating sparks', () => {
  const typicalReach = (rangeCm: number, share: number) => {
    const f = { ...field, radius: computeEmberRangeM(rangeCm, 0.1296) / EMBER_RANGE_RADII, limit: rangeCm / 100 };
    const p = createFineSparkPool();
    emitFineSparks(p, 150, origin, seeded(), f.radius * 0.45, 0, share, fineSparkReach(f));
    for (let k = 0; k < 30; k++) stepFineSparks(p, 1 / 60, f, desk);
    const r: number[] = [];
    for (let i = 0; i < p.capacity; i++) {
      if (isFineSparkAlive(p, i)) r.push(Math.hypot(p.pos[i * 3], p.pos[i * 3 + 2]));
    }
    return r.sort((a, b) => a - b)[Math.floor(r.length * 0.8)];
  };
  assert.ok(Math.abs(fineSparkReach({ radius: computeEmberRangeM(0, 0.1296) / EMBER_RANGE_RADII }) - 1) < 1e-6);
  for (const share of [0, 1]) {
    const [small, auto, wide] = [5, 0, 35].map((cm) => typicalReach(cm, share));
    assert.ok(small < 0.09 && small < auto * 0.7 && wide > auto * 1.3, `${share}: ${small} ${auto} ${wide}`);
  }
});

test('every spark style keeps to a narrow range', () => {
  const widths = (rangeCm: number, style: 'round' | 'streak' | 'thrown' | 'float') => {
    const f = { ...field, radius: computeEmberRangeM(rangeCm, 0.1296) / EMBER_RANGE_RADII, limit: rangeCm / 100 };
    const fine = style === 'thrown' || style === 'float';
    const p = fine ? createFineSparkPool() : createSparkPool();
    const spread = f.radius * 0.45;
    if (fine) {
      emitFineSparks(p as FineSparkPool, 150, origin, seeded(), spread, 0.35, style === 'float' ? 1 : 0, fineSparkReach(f));
    } else {
      const motion = style === 'streak' ? STREAK_SPARK_MOTION : undefined;
      emitSparkBurst(p as SparkPool, 150, origin, seeded(), spread, 0.35, motion, computeEmberTightness(f.radius));
    }
    const r: number[] = [];
    for (let k = 0; k < 150; k++) {
      if (fine) stepFineSparks(p as FineSparkPool, 1 / 60, f, desk);
      else stepSparks(p as SparkPool, 1 / 60, f);
      for (let i = 0; i < p.capacity; i++) {
        if (p.age[i] >= 0 && p.age[i] < p.life[i]) r.push(Math.hypot(p.pos[i * 3], p.pos[i * 3 + 2]) * 100);
      }
    }
    r.sort((a, b) => a - b);
    return [0.9, 0.995].map((q) => r[Math.floor(r.length * q)]);
  };
  for (const style of ['round', 'streak', 'thrown', 'float'] as const) {
    for (const cm of [0.2, 0.5, 1, 3, 10]) {
      const [most, all] = widths(cm, style);
      assert.ok(most <= cm * 1.15 && all < cm * 1.5, `${style} at ${cm} cm: 90% within ${most}, 99.5% within ${all}`);
    }
  }
});

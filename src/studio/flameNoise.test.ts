import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLAME_NOISE,
  fbm2,
  flameBreath,
  flameFlutter,
  flameSpineOffset,
  gradientNoise2,
  hashU32,
} from './flameNoise';

function corr(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let s = 0;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < a.length; i++) {
    s += (a[i] - ma) * (b[i] - mb);
    sa += (a[i] - ma) ** 2;
    sb += (b[i] - mb) ** 2;
  }
  return s / Math.sqrt(sa * sb);
}

test('hashU32 is a deterministic 32-bit integer hash', () => {
  assert.equal(hashU32(0), hashU32(0));
  assert.notEqual(hashU32(1), hashU32(2));
  for (const x of [0, 1, 12345, 0xffffffff, -1, -77]) {
    const h = hashU32(x);
    assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff);
  }
  // negative lattice coordinates use the two's complement bit pattern (as uint(int) in GLSL)
  assert.equal(hashU32(-1), hashU32(0xffffffff));
});

test('gradient noise is deterministic, bounded and continuous', () => {
  let maxStep = 0;
  for (let i = 0; i < 4000; i++) {
    const x = -20 + i * 0.01;
    const y = 3.3 + Math.sin(i * 0.37) * 4;
    const n = gradientNoise2(x, y, 7);
    assert.equal(n, gradientNoise2(x, y, 7));
    assert.ok(n >= -1.01 && n <= 1.01, `out of range: ${n}`);
    maxStep = Math.max(maxStep, Math.abs(gradientNoise2(x + 1e-4, y, 7) - n));
  }
  assert.ok(maxStep < 1e-3, `discontinuity ${maxStep}`);
  // zero at lattice points (gradient noise property)
  assert.ok(Math.abs(gradientNoise2(3, -2, 1)) < 1e-12);
});

test('fbm2 stays within [-1, 1] and differs by seed', () => {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < 3000; i++) {
    const v = fbm2(i * 0.031, 1.7, 3, 3);
    assert.ok(Math.abs(v) <= 1.0);
    a.push(v);
    b.push(fbm2(i * 0.031, 1.7, 4, 3));
  }
  assert.ok(Math.abs(corr(a, b)) < 0.35);
});

test('spine is anchored at the root and bounded by its amplitude', () => {
  for (let t = 0; t < 120; t += 0.37) {
    const root = flameSpineOffset(0, t, 2);
    assert.equal(Math.abs(root.x), 0);
    assert.equal(Math.abs(root.z), 0);
    const tip = flameSpineOffset(1, t, 2);
    const bound = FLAME_NOISE.SPINE_AMP + FLAME_NOISE.DRAFT_AMP;
    assert.ok(Math.abs(tip.x) <= bound && Math.abs(tip.z) <= bound);
  }
});

test('spine disturbances travel upward (bottom leads, top follows)', () => {
  // x(h_low, t) should best match x(h_high, t + lag) with a positive lag
  const fs = 60;
  const low: number[] = [];
  const high: number[] = [];
  for (let i = 0; i < fs * 40; i++) {
    const t = i / fs;
    low.push(flameSpineOffset(0.35, t, 1).x / Math.pow(0.35, FLAME_NOISE.SPINE_POW));
    high.push(flameSpineOffset(0.85, t, 1).x / Math.pow(0.85, FLAME_NOISE.SPINE_POW));
  }
  let best = { r: -2, lag: 0 };
  for (let lag = -90; lag <= 90; lag++) {
    const a: number[] = [];
    const b: number[] = [];
    for (let i = 0; i < low.length; i++) {
      const j = i + lag;
      if (j >= 0 && j < high.length) {
        a.push(low[i]);
        b.push(high[j]);
      }
    }
    const r = corr(a, b);
    if (r > best.r) best = { r, lag };
  }
  const expectedLag = ((0.85 - 0.35) * FLAME_NOISE.SPINE_FREQ) / FLAME_NOISE.SPINE_RISE;
  assert.ok(best.lag > 0, `lag ${best.lag}`);
  assert.ok(Math.abs(best.lag / fs - expectedLag) < 0.12, `lag ${best.lag / fs}s vs ${expectedLag}s`);
});

test('breath and flutter are non-periodic and decorrelated between candles', () => {
  const fs = 30;
  const sig = [0, 1, 2, 3].map((seed) => {
    const s: number[] = [];
    for (let i = 0; i < fs * 60; i++) s.push(flameBreath(i / fs, seed) + 0.4 * flameFlutter(i / fs, seed));
    return s;
  });
  // no strong self-repeat between 1 s and 25 s lag
  for (const s of sig) {
    let maxR = -1;
    for (let lag = fs; lag < fs * 25; lag += 3) maxR = Math.max(maxR, corr(s.slice(0, s.length - lag), s.slice(lag)));
    assert.ok(maxR < 0.6, `periodic-looking signal: ${maxR}`);
  }
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.abs(corr(sig[i], sig[j])) < 0.4);
});

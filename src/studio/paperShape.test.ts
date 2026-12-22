import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAPER_OUTLINE_H_MM,
  PAPER_OUTLINE_W_MM,
  createPaperOutline,
  extractMaskContourSegments,
  fbm2,
  valueNoise2,
} from './paperShape';
import type { PaperEdgeStyle } from './types';

const STYLES: PaperEdgeStyle[] = ['normal', 'deckle', 'torn', 'charred'];

test('noise is deterministic and stays in [0, 1]', () => {
  for (let i = 0; i < 500; i++) {
    const x = i * 0.731 - 40;
    const y = i * 1.137 + 3;
    const v = valueNoise2(x, y, 7);
    const f = fbm2(x, y, 7, 4);
    assert.ok(v >= 0 && v <= 1);
    assert.ok(f >= 0 && f <= 1);
    assert.equal(v, valueNoise2(x, y, 7));
  }
});

test('outline: no straight edges, small insets, the sheet keeps almost all of its area', () => {
  for (const style of STYLES) {
    const o = createPaperOutline(style);
    for (const side of [0, 1, 2, 3] as const) {
      const len = side === 0 || side === 2 ? PAPER_OUTLINE_W_MM : PAPER_OUTLINE_H_MM;
      let min = Infinity;
      let max = -Infinity;
      for (let t = 0; t <= len; t += 0.5) {
        const v = o.insetMm(side, t);
        assert.ok(v >= 0, `${style} inset must not grow the sheet`);
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      assert.ok(max - min > 0.5, `${style} side ${side} should not be a straight line`);
      assert.ok(max < 12, `${style} side ${side} bites stay small (max ${max.toFixed(1)}mm)`);
    }
    // area kept (coarse raster)
    let inside = 0;
    let total = 0;
    for (let y = 0.5; y < PAPER_OUTLINE_H_MM; y += 2) {
      for (let x = 0.5; x < PAPER_OUTLINE_W_MM; x += 2) {
        total++;
        if (o.signedDistanceMm(x, y) > 0) inside++;
      }
    }
    assert.ok(inside / total > 0.94, `${style} keeps ${((inside / total) * 100).toFixed(1)}% of the sheet`);
  }
});

test('outline: centre is deep inside and the sheet corners are cut / rounded', () => {
  for (const style of STYLES) {
    const o = createPaperOutline(style);
    assert.ok(o.signedDistanceMm(PAPER_OUTLINE_W_MM / 2, PAPER_OUTLINE_H_MM / 2) > 140);
    assert.ok(o.signedDistanceMm(0.2, 0.2) < 0);
    assert.ok(o.signedDistanceMm(PAPER_OUTLINE_W_MM - 0.2, PAPER_OUTLINE_H_MM - 0.2) < 0);
  }
});

test('contour segments trace a closed outline of a filled rectangle', () => {
  const w = 20;
  const h = 12;
  const mask = new Float32Array(w * h);
  for (let y = 3; y < 9; y++) for (let x = 5; x < 15; x++) mask[y * w + x] = 1;
  const segs = extractMaskContourSegments(mask, w, h, 0.5);
  assert.ok(segs.length > 0 && segs.length % 4 === 0);
  let length = 0;
  const ends = new Map<string, number>();
  const key = (x: number, y: number) => `${x.toFixed(4)},${y.toFixed(4)}`;
  for (let i = 0; i < segs.length; i += 4) {
    length += Math.hypot(segs[i + 2] - segs[i], segs[i + 3] - segs[i + 1]);
    for (const k of [key(segs[i], segs[i + 1]), key(segs[i + 2], segs[i + 3])]) {
      ends.set(k, (ends.get(k) ?? 0) + 1);
    }
  }
  // 10 x 6 block: perimeter 32 with the four corners cut diagonally
  assert.ok(length > 29 && length < 33, `perimeter ${length}`);
  for (const count of ends.values()) assert.equal(count, 2, 'every segment end is shared (closed loop)');
});

test('contour of an empty or full mask closes at the mask border', () => {
  assert.equal(extractMaskContourSegments(new Float32Array(16), 4, 4).length, 0);
  const full = new Float32Array(16).fill(1);
  assert.ok(extractMaskContourSegments(full, 4, 4).length > 0);
});

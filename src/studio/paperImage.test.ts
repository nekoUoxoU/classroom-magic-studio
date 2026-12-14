import test from 'node:test';
import assert from 'node:assert/strict';
import { applyWhiteBackgroundKey, computePaperImagePlacement } from './paperImage';

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

test('placement: cover fills the 14:9 sheet (previous behaviour), contain shows the whole image', () => {
  const cover = computePaperImagePlacement(1000, 1000, 1120, 720, {
    fit: 'cover', scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0,
  });
  assert.ok(near(cover.width, 1120) && near(cover.height, 1120));
  assert.ok(near(cover.x, 0) && near(cover.y, -200));

  const contain = computePaperImagePlacement(1000, 1000, 1120, 720, {
    fit: 'contain', scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0,
  });
  assert.ok(near(contain.width, 720) && near(contain.height, 720));
  assert.ok(near(contain.x, 200) && near(contain.y, 0));
});

test('placement: equal scale keeps the aspect ratio, unequal stretches, offsets move the centre', () => {
  const r = computePaperImagePlacement(800, 400, 1120, 720, {
    fit: 'contain', scaleX: 0.5, scaleY: 0.5, offsetX: 0.25, offsetY: -0.1,
  });
  assert.ok(near(r.width / r.height, 2));
  assert.ok(near(r.x + r.width / 2, 560 + 280));
  assert.ok(near(r.y + r.height / 2, 360 - 72));

  const s = computePaperImagePlacement(800, 400, 1120, 720, {
    fit: 'contain', scaleX: 1.5, scaleY: 0.5, offsetX: 0, offsetY: 0,
  });
  assert.ok(near(s.width / s.height, 6));
});

function makeImage(w: number, h: number, fill: [number, number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4);
  return data;
}
function setPx(data: Uint8ClampedArray, w: number, x: number, y: number, c: [number, number, number, number]) {
  data.set(c, (y * w + x) * 4);
}
function alphaAt(data: Uint8ClampedArray, w: number, x: number, y: number) {
  return data[(y * w + x) * 4 + 3];
}

/** White background, brown 10x10 block at (5..14), white 2x2 "text" inside it at (9..10). */
function sampleScene() {
  const w = 20;
  const h = 20;
  const data = makeImage(w, h, [255, 255, 255, 255]);
  for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) setPx(data, w, x, y, [150, 100, 50, 255]);
  for (let y = 9; y < 11; y++) for (let x = 9; x < 11; x++) setPx(data, w, x, y, [255, 255, 255, 255]);
  return { w, h, data };
}

test('white key (edge-connected): removes the white background but keeps enclosed white shapes', () => {
  const { w, h, data } = sampleScene();
  applyWhiteBackgroundKey(data, w, h, { threshold: 0.12, softness: 0.08, edgeOnly: true });
  assert.equal(alphaAt(data, w, 0, 0), 0, 'border background removed');
  assert.equal(alphaAt(data, w, 2, 17), 0);
  assert.equal(alphaAt(data, w, 6, 6), 255, 'brown paper kept');
  assert.equal(alphaAt(data, w, 9, 9), 255, 'white text inside the paper kept');
});

test('white key (global): removes every near-white pixel, including enclosed ones', () => {
  const { w, h, data } = sampleScene();
  applyWhiteBackgroundKey(data, w, h, { threshold: 0.12, softness: 0.08, edgeOnly: false });
  assert.equal(alphaAt(data, w, 0, 0), 0);
  assert.equal(alphaAt(data, w, 9, 9), 0);
  assert.equal(alphaAt(data, w, 6, 6), 255);
});

test('white key: threshold decides what counts as white; soft ramp gives partial alpha without a white fringe', () => {
  const w = 3;
  const h = 1;
  const data = new Uint8ClampedArray([
    250, 250, 250, 255, // very near white -> removed
    232, 228, 225, 255, // inside the soft ramp -> partial
    200, 180, 150, 255, // parchment -> kept
  ]);
  applyWhiteBackgroundKey(data, w, h, { threshold: 0.05, softness: 0.1, edgeOnly: false });
  assert.equal(data[3], 0);
  assert.ok(data[7] > 0 && data[7] < 255, `partial alpha, got ${data[7]}`);
  assert.ok(data[4] < 232, 'white spill removed from the partly transparent edge colour');
  assert.equal(data[11], 255);
  assert.deepEqual([data[8], data[9], data[10]], [200, 180, 150]);
});

test('white key keeps existing transparency and only ever lowers alpha', () => {
  const w = 4;
  const h = 1;
  const data = new Uint8ClampedArray([
    255, 255, 255, 0,
    255, 255, 255, 128,
    90, 60, 30, 200,
    255, 255, 255, 255,
  ]);
  const before = Array.from(data);
  applyWhiteBackgroundKey(data, w, h, { threshold: 0.1, softness: 0.05, edgeOnly: true });
  for (let i = 3; i < data.length; i += 4) assert.ok(data[i] <= before[i]);
  assert.equal(data[11], 200, 'dark ink untouched');
});

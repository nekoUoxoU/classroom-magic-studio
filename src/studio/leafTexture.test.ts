import assert from 'node:assert/strict';
import test from 'node:test';
import { cutLeafBackground, neutralizeLeafColor } from './leafTexture';

const W = 64;
/** A noisy leaf disc on a filled background (white on the left, a stretched colour on the right). */
function leafTexture(radius: number): Uint8Array {
  const px = new Uint8Array(W * W * 4);
  let seed = 7;
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = (seed >> 16) % 40;
      const inside = Math.hypot(x - 32, y - 32) < radius;
      const c = inside ? [40 + n, 80 + n, 20 + n] : x < 32 ? [255, 255, 255] : [130, 170, 60];
      px.set([...c, 255], (y * W + x) * 4);
    }
  }
  return px;
}
const alphaAt = (px: Uint8Array, x: number, y: number) => px[(y * W + x) * 4 + 3];

test('leaf texture without transparency: the filled background is cut away', () => {
  const out = cutLeafBackground(leafTexture(18), W, W);
  assert.ok(out);
  assert.equal(alphaAt(out, 32, 32), 255);
  assert.equal(alphaAt(out, 2, 2), 0);
  assert.equal(alphaAt(out, 61, 40), 0);
  assert.ok(out[0] < 90 && out[1] < 130, 'the cut part is leaf-coloured, not white');
});

test('leaf textures that need no cutting are left alone', () => {
  assert.equal(cutLeafBackground(leafTexture(100), W, W), null, 'covered with leaf');
  assert.equal(cutLeafBackground(leafTexture(0), W, W), null, 'plain colours');
  const own = leafTexture(18);
  own[3] = 0;
  assert.equal(cutLeafBackground(own, W, W), null, 'has its own transparency');
});

test('neutral leaves are grey, keep their transparency and average 80%', () => {
  const out = neutralizeLeafColor(Uint8Array.from([40, 90, 20, 255, 60, 110, 40, 255, 255, 255, 255, 0]));
  assert.ok(out[0] === out[1] && out[1] === out[2] && out[4] > out[0]);
  assert.ok(Math.abs((out[0] + out[4]) / 2 - 204) <= 2);
  assert.equal(out[11], 0);
});

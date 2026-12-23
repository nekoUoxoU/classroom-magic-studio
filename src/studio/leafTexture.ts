/** Pixel work on the leaf textures of imported trees (RGBA bytes, no three.js, no canvas). */

/** Share of a (2r+1)² neighbourhood that is set, per pixel (edges repeated). */
function boxShare(mask: Uint8Array, w: number, h: number, r: number): Float32Array {
  const size = 2 * r + 1;
  const rows = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let d = -r; d <= r; d++) n += mask[y * w + Math.min(w - 1, Math.max(0, x + d))];
      rows[y * w + x] = n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let d = -r; d <= r; d++) n += rows[Math.min(h - 1, Math.max(0, y + d)) * w + x];
      out[y * w + x] = n / (size * size);
    }
  }
  return out;
}

/**
 * Cuts the leaves out of a texture that lost its transparency, or returns null when there is
 * nothing to cut. Converters (Sketchfab for one) fill the transparent part by stretching the edge
 * colours outwards or with plain white, so every leaf shows up as a pale square card. That filling
 * is flat along a row or a column, which photographed or painted leaves never are.
 */
export function cutLeafBackground(rgba: ArrayLike<number>, w: number, h: number): Uint8Array | null {
  if (w < 16 || h < 16) return null;
  for (let i = 3; i < w * h * 4; i += 4) if (rgba[i] < 250) return null; // has its own transparency

  const same = (a: number, b: number) =>
    Math.abs(rgba[a] - rgba[b]) <= 1 &&
    Math.abs(rgba[a + 1] - rgba[b + 1]) <= 1 &&
    Math.abs(rgba[a + 2] - rgba[b + 2]) <= 1;
  const detail = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const left = (y * w + Math.max(0, x - 1)) * 4;
      const right = (y * w + Math.min(w - 1, x + 1)) * 4;
      const up = (Math.max(0, y - 1) * w + x) * 4;
      const down = (Math.min(h - 1, y + 1) * w + x) * 4;
      const flat = (same(i, left) && same(i, right)) || (same(i, up) && same(i, down));
      detail[y * w + x] = flat ? 0 : 1;
    }
  }
  const dense = Uint8Array.from(boxShare(detail, w, h, 2), (v) => (v > 0.6 ? 1 : 0));
  const leaf = Uint8Array.from(boxShare(dense, w, h, 2), (v) => (v > 0.5 ? 1 : 0));

  let kept = 0;
  const mean = [0, 0, 0];
  for (let p = 0; p < w * h; p++) {
    if (!leaf[p]) continue;
    kept += 1;
    for (let k = 0; k < 3; k++) mean[k] += rgba[p * 4 + k];
  }
  // Nearly all leaf: nothing was filled. Nearly no leaf: plain colours, or not such a texture.
  const share = kept / (w * h);
  if (share < 0.1 || share > 0.85) return null;

  const out = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    // The cut part takes the average leaf colour, so no pale rim shows at a distance.
    for (let k = 0; k < 3; k++) out[p * 4 + k] = leaf[p] ? rgba[p * 4 + k] : mean[k] / kept;
    out[p * 4 + 3] = leaf[p] ? 255 : 0;
  }
  return out;
}

/** Same leaves without their own colour (average brightness 80%), so that a chosen tint shows as picked. */
export function neutralizeLeafColor(rgba: ArrayLike<number>): Uint8Array {
  const count = Math.floor(rgba.length / 4);
  const luma = (i: number) => rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114;
  let sum = 0;
  let weight = 0;
  for (let p = 0; p < count; p++) {
    sum += luma(p * 4) * rgba[p * 4 + 3];
    weight += rgba[p * 4 + 3];
  }
  const gain = 204 / Math.max(1, sum / Math.max(1, weight));
  const out = new Uint8Array(count * 4);
  for (let p = 0; p < count; p++) {
    const v = Math.min(255, luma(p * 4) * gain);
    out[p * 4] = out[p * 4 + 1] = out[p * 4 + 2] = v;
    out[p * 4 + 3] = rgba[p * 4 + 3];
  }
  return out;
}

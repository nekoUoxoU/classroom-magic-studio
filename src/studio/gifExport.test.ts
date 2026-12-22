import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAGIC_GIF_OPTIONS,
  MAGIC_GIF_TRANSPARENT_INDEX,
  buildGifPalette,
  clampMagicGifOptions,
  computeGifFrameDelaysCs,
  computeGifScaledSize,
  createGifFrameWriter,
  findOpaqueBounds,
  generateGifFileName,
  gifKeepsPixel,
  indexGifFrame,
  parseHexColor,
  processGifFrame,
  resolveGifCrop,
  selectGifFrames,
  unionRects,
} from './gifExport';
import { getMagicExportPhaseLabel } from './magicExportSection';

// ---------- minimal GIF reader used to verify encoder output ----------

interface ParsedGifFrame {
  delayCs: number;
  dispose: number;
  transparent: boolean;
  transparentIndex: number;
  width: number;
  height: number;
  indices: Uint8Array;
}

function lzwDecode(data: Uint8Array, minCodeSize: number, pixelCount: number): Uint8Array {
  const out = new Uint8Array(pixelCount);
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let codeSize = minCodeSize + 1;
  let dict: number[][] = [];
  const reset = () => {
    dict = [];
    for (let i = 0; i < clear; i++) dict[i] = [i];
    dict[clear] = [];
    dict[eoi] = [];
    codeSize = minCodeSize + 1;
  };
  reset();
  let bitPos = 0;
  let outPos = 0;
  let prev: number[] | null = null;
  while (outPos < pixelCount) {
    let code = 0;
    for (let b = 0; b < codeSize; b++) {
      const byte = data[(bitPos + b) >> 3];
      if (byte === undefined) return out;
      code |= ((byte >> ((bitPos + b) & 7)) & 1) << b;
    }
    bitPos += codeSize;
    if (code === clear) {
      reset();
      prev = null;
      continue;
    }
    if (code === eoi) break;
    let entry: number[];
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (prev) entry = [...prev, prev[0]];
    else throw new Error('bad LZW stream');
    for (const v of entry) if (outPos < pixelCount) out[outPos++] = v;
    if (prev) {
      dict.push([...prev, entry[0]]);
      if (dict.length === 1 << codeSize && codeSize < 12) codeSize++;
    }
    prev = entry;
  }
  return out;
}

function parseGif(bytes: Uint8Array) {
  const td = new TextDecoder();
  assert.equal(td.decode(bytes.subarray(0, 6)), 'GIF89a');
  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  const packed = bytes[10];
  let p = 13;
  const globalColors = packed & 0x80 ? 1 << ((packed & 7) + 1) : 0;
  p += globalColors * 3;
  let loopCount: number | null = null;
  const frames: ParsedGifFrame[] = [];
  let gce = { delayCs: 0, dispose: 0, transparent: false, transparentIndex: 0 };
  const readSubBlocks = () => {
    const chunks: number[] = [];
    while (bytes[p] !== 0) {
      const len = bytes[p++];
      for (let i = 0; i < len; i++) chunks.push(bytes[p + i]);
      p += len;
    }
    p++;
    return Uint8Array.from(chunks);
  };
  while (p < bytes.length) {
    const block = bytes[p++];
    if (block === 0x3b) break;
    if (block === 0x21) {
      const label = bytes[p++];
      if (label === 0xf9) {
        const f = bytes[p + 1];
        gce = {
          dispose: (f >> 2) & 7,
          transparent: (f & 1) === 1,
          delayCs: bytes[p + 2] | (bytes[p + 3] << 8),
          transparentIndex: bytes[p + 4],
        };
        p += 1 + bytes[p];
        p++; // block terminator
      } else if (label === 0xff) {
        const appLen = bytes[p];
        const app = td.decode(bytes.subarray(p + 1, p + 1 + appLen));
        p += 1 + appLen;
        const data = readSubBlocks();
        if (app === 'NETSCAPE2.0' && data[0] === 1) loopCount = data[1] | (data[2] << 8);
      } else {
        readSubBlocks();
      }
    } else if (block === 0x2c) {
      const w = bytes[p + 4] | (bytes[p + 5] << 8);
      const h = bytes[p + 6] | (bytes[p + 7] << 8);
      const ipacked = bytes[p + 8];
      p += 9;
      if (ipacked & 0x80) p += (1 << ((ipacked & 7) + 1)) * 3;
      const minCode = bytes[p++];
      const data = readSubBlocks();
      frames.push({ ...gce, width: w, height: h, indices: lzwDecode(data, minCode, w * h) });
    } else {
      throw new Error(`unexpected GIF block 0x${block.toString(16)} at ${p - 1}`);
    }
  }
  return { width, height, globalColors, loopCount, frames };
}

// ---------- helpers ----------

/** Straight-alpha RGBA frame: a solid orange core (alpha 255) inside a faint glow ring (alpha 40). */
function glowFrame(w: number, h: number, coreX: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dx = Math.abs(x - coreX);
      const dy = Math.abs(y - h / 2);
      if (dx <= 1 && dy <= 1) {
        px.set([255, 150, 40, 255], i);
      } else if (dx <= 3 && dy <= 3) {
        px.set([255, 120, 0, 40], i); // straight colour of a faint glow is saturated
      }
    }
  }
  return px;
}

// ---------- tests ----------

test('gif: default (no matte) keeps transparent pixels transparent and core colour untouched', () => {
  const src = glowFrame(16, 8, 8);
  const { rgba } = processGifFrame(src, 16, 8, { alphaThreshold: 128, dither: 'off' }, null);
  assert.deepEqual([...rgba.subarray(0, 4)], [0, 0, 0, 0]); // corner: alpha 0
  const core = (4 * 16 + 8) * 4;
  assert.deepEqual([...rgba.subarray(core, core + 4)], [255, 150, 40, 255]);
  // glow (alpha 40) is below threshold 128 -> transparent
  const glow = (4 * 16 + 11) * 4;
  assert.equal(rgba[glow + 3], 0);
});

test('gif: default (no matte) bakes no background colour into kept glow', () => {
  const src = glowFrame(16, 8, 8);
  const glow = (4 * 16 + 11) * 4;
  const { rgba } = processGifFrame(src, 16, 8, { alphaThreshold: 20, dither: 'off' }, null);
  // The glow keeps its own colour: not darkened towards black, not lightened towards white.
  assert.deepEqual([...rgba.subarray(glow, glow + 4)], [255, 120, 0, 255]);
});

test('gif: alpha below the threshold is always transparent in every dither mode', () => {
  for (const mode of ['off', 'edge', 'full'] as const) {
    for (let x = 0; x < 4; x++) {
      for (let y = 0; y < 4; y++) {
        assert.equal(gifKeepsPixel(23, x, y, 24, mode), false);
        assert.equal(gifKeepsPixel(0, x, y, 1, mode), false);
        assert.equal(gifKeepsPixel(255, x, y, 24, mode), true);
      }
    }
  }
  assert.equal(gifKeepsPixel(24, 3, 3, 24, 'off'), true); // off: at/above threshold is opaque
});

const keptAt = (alpha: number, threshold: number, dither: 'off' | 'edge' | 'full') => {
  const flat = new Uint8ClampedArray(8 * 8 * 4).fill(200);
  for (let i = 3; i < flat.length; i += 4) flat[i] = alpha;
  return processGifFrame(flat, 8, 8, { alphaThreshold: threshold, dither }, null).opaqueCount;
};

test('gif: "full" dither keeps a share of pixels equal to alpha (coverage = opacity)', () => {
  // 4×4 Bayer gives exact sixteenths over an 8×8 block (64 px).
  assert.equal(keptAt(255, 1, 'full'), 64);
  assert.equal(keptAt(128, 1, 'full'), 32);
  assert.equal(keptAt(64, 1, 'full'), 16);
  assert.equal(keptAt(24, 25, 'full'), 0); // below the threshold: nothing survives
  for (let a = 16; a <= 255; a += 7) {
    assert.ok(Math.abs(keptAt(a, 1, 'full') / 64 - a / 255) <= 1 / 16 + 1e-9, `alpha ${a}`);
  }
});

test('gif: "edge" dither ramps only over threshold..2×threshold and keeps denser pixels solid', () => {
  const t = 24;
  assert.equal(keptAt(t - 1, t, 'edge'), 0);
  const ramp = [t, 30, 36, 42, 47].map((a) => keptAt(a, t, 'edge'));
  for (let i = 1; i < ramp.length; i++) assert.ok(ramp[i] >= ramp[i - 1], `monotonic ${ramp}`);
  assert.ok(ramp[0] <= 4, `sparse at the threshold: ${ramp[0]}`);
  assert.ok(Math.abs(keptAt(36, t, 'edge') - 32) <= 8, 'about half at 1.5× the threshold');
  // Semi-transparent line art (e.g. alpha 100) stays solid, unlike "full".
  assert.equal(keptAt(2 * t, t, 'edge'), 64);
  assert.equal(keptAt(100, t, 'edge'), 64);
  assert.ok(keptAt(100, t, 'full') < 64);
});

test('gif: dither "full" with a matte falls back to "edge"', () => {
  assert.equal(clampMagicGifOptions({ dither: 'full', matteEnabled: true }).dither, 'edge');
  assert.equal(clampMagicGifOptions({ dither: 'full' }).dither, 'full');
  assert.equal(clampMagicGifOptions({ dither: 'bogus' as never }).dither, 'edge');
  assert.equal(clampMagicGifOptions({}).matteEnabled, false);
});

test('gif: optional matte composites glow over the chosen colour from colour × alpha', () => {
  const src = glowFrame(16, 8, 8);
  const glow = (4 * 16 + 11) * 4;
  const overBlack = processGifFrame(src, 16, 8, { alphaThreshold: 20, dither: 'off' }, [0, 0, 0]).rgba;
  assert.equal(overBlack[glow + 3], 255);
  // 255 * 40/255 = 40, 120 * 40/255 ≈ 19
  assert.deepEqual([...overBlack.subarray(glow, glow + 3)], [40, 19, 0]);
  const overWhite = processGifFrame(src, 16, 8, { alphaThreshold: 20, dither: 'off' }, [255, 255, 255]).rgba;
  assert.deepEqual([...overWhite.subarray(glow, glow + 3)], [255, 234, 215]);
});

test('gif: frame delays add up to the clip duration without drift', () => {
  for (const [frames, fps] of [[72, 30], [58, 24], [12, 30], [300, 30]] as const) {
    const delays = computeGifFrameDelaysCs(frames, fps);
    assert.equal(delays.length, frames);
    assert.equal(delays.reduce((s, d) => s + d, 0), Math.round((frames * 100) / fps));
    assert.ok(delays.every((d) => d >= 2), 'browsers clamp delays under 2 cs');
  }
  assert.deepEqual(computeGifFrameDelaysCs(6, 30), [3, 4, 3, 3, 4, 3]);
});

test('gif: 60 fps is thinned to 30 fps with the same duration; 24/30 fps keep every frame', () => {
  const sixty = selectGifFrames(144, 60);
  assert.equal(sixty.fps, 30);
  assert.equal(sixty.indices.length, 72);
  assert.deepEqual(sixty.indices.slice(0, 3), [0, 2, 4]);
  const total = computeGifFrameDelaysCs(sixty.indices.length, sixty.fps).reduce((s, d) => s + d, 0);
  assert.equal(total, 240); // 144 frames at 60 fps = 2.4 s
  assert.equal(selectGifFrames(72, 30).indices.length, 72);
  assert.equal(selectGifFrames(58, 24).fps, 24);
});

test('gif: content crop covers every frame with padding and falls back to the full frame', () => {
  const a = findOpaqueBounds(processGifFrame(glowFrame(40, 10, 8), 40, 10, { alphaThreshold: 128, dither: 'off' }, null).rgba, 40, 10);
  const b = findOpaqueBounds(processGifFrame(glowFrame(40, 10, 30), 40, 10, { alphaThreshold: 128, dither: 'off' }, null).rgba, 40, 10);
  const u = unionRects(a, b)!;
  assert.deepEqual(u, { x: 7, y: 4, width: 25, height: 3 });
  assert.deepEqual(resolveGifCrop(u, 40, 10, true), { x: 5, y: 2, width: 29, height: 7 });
  assert.deepEqual(resolveGifCrop(u, 40, 10, false), { x: 0, y: 0, width: 40, height: 10 });
  assert.deepEqual(resolveGifCrop(null, 40, 10, true), { x: 0, y: 0, width: 40, height: 10 });
  assert.equal(findOpaqueBounds(new Uint8ClampedArray(16), 2, 2), null);
  assert.deepEqual(computeGifScaledSize(1920, 1080, 50), { width: 960, height: 540 });
  assert.deepEqual(computeGifScaledSize(1920, 1080, 33), { width: 634, height: 356 });
});

test('gif: palette reserves index 0 for transparency and opaque pixels never use it', () => {
  const { rgba } = processGifFrame(glowFrame(16, 8, 8), 16, 8, { alphaThreshold: 20, dither: 'off' }, null);
  const palette = buildGifPalette(rgba, 64);
  assert.ok(palette.length <= 64);
  const index = indexGifFrame(rgba, palette);
  for (let p = 0; p < index.length; p++) {
    if (rgba[p * 4 + 3] === 0) assert.equal(index[p], MAGIC_GIF_TRANSPARENT_INDEX);
    else assert.notEqual(index[p], MAGIC_GIF_TRANSPARENT_INDEX);
  }
});

test('gif: encoded file loops forever, keeps frame count/timing and per-frame transparency', () => {
  const w = 24;
  const h = 10;
  const opts = { alphaThreshold: 64, dither: 'off' as const };
  const frames = [4, 9, 14, 19].map((x) => processGifFrame(glowFrame(w, h, x), w, h, opts, null).rgba);
  const samples = new Uint8ClampedArray(frames.reduce((n, f) => n + f.length, 0));
  frames.reduce((off, f) => (samples.set(f, off), off + f.length), 0);
  const palette = buildGifPalette(samples, 256);
  const delays = computeGifFrameDelaysCs(frames.length, 30);
  const writer = createGifFrameWriter(w, h, palette);
  frames.forEach((f, i) => writer.write(indexGifFrame(f, palette), delays[i]));
  const gif = parseGif(writer.finish());

  assert.equal(gif.width, w);
  assert.equal(gif.height, h);
  assert.equal(gif.loopCount, 0, 'NETSCAPE loop count 0 = infinite');
  assert.equal(gif.frames.length, 4);
  assert.deepEqual(gif.frames.map((f) => f.delayCs), delays);
  for (const [i, f] of gif.frames.entries()) {
    assert.equal(f.transparent, true);
    assert.equal(f.transparentIndex, MAGIC_GIF_TRANSPARENT_INDEX);
    assert.equal(f.dispose, 2, 'restore to background so frames do not pile up');
    for (let p = 0; p < w * h; p++) {
      const transparent = frames[i][p * 4 + 3] === 0;
      assert.equal(f.indices[p] === MAGIC_GIF_TRANSPARENT_INDEX, transparent, `frame ${i} pixel ${p}`);
    }
  }
});

test('gif: options are clamped and file names describe the output', () => {
  assert.deepEqual(clampMagicGifOptions({}), DEFAULT_MAGIC_GIF_OPTIONS);
  const c = clampMagicGifOptions({
    alphaThreshold: 999,
    matteColor: 'red',
    scalePercent: 42 as never,
    maxColors: 3 as never,
  });
  assert.equal(c.alphaThreshold, 254);
  assert.equal(c.matteColor, DEFAULT_MAGIC_GIF_OPTIONS.matteColor);
  assert.equal(c.scalePercent, DEFAULT_MAGIC_GIF_OPTIONS.scalePercent);
  assert.equal(c.maxColors, DEFAULT_MAGIC_GIF_OPTIONS.maxColors);
  assert.equal(clampMagicGifOptions({ alphaThreshold: 0 }).alphaThreshold, 1);
  assert.equal(clampMagicGifOptions({ matteColor: '#FFAA00' }).matteColor, '#ffaa00');
  assert.deepEqual(parseHexColor('#0b1020'), [11, 16, 32]);
  assert.equal(
    generateGifFileName('disappear', 640, 360, 30, new Date(2026, 11, 13, 9, 5)),
    'magic_circle_disappear_640x360_30fps_20261213_0905.gif',
  );
  assert.equal(getMagicExportPhaseLabel('encoding', 'gif'), 'GIF変換中');
  assert.equal(getMagicExportPhaseLabel('encoding', 'webm'), 'WebMエンコード中');
  assert.equal(getMagicExportPhaseLabel('completed', 'gif'), '書き出し完了');
});

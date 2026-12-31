import * as THREE from 'three';
import { seeded, type Rnd } from './layout';

/** Pictures drawn at start-up: leaves, out-of-focus leaves and the far forest. */

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2D canvas is not available');
  return [c, g];
}

type Rgb = [number, number, number];
const css = ([r, g, b]: Rgb, k = 1) => `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;

/** One leaf from its stalk at (x, y): two halves in different light, midrib and side veins. */
function drawLeaf(g: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, wide: number, colour: Rgb, veins: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  const half = (side: number) => {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(len * 0.18, side * wide * 1.05, len * 0.66, side * wide * 1.02, len, 0);
    g.closePath();
  };
  for (const side of [-1, 1]) {
    const grad = g.createLinearGradient(0, 0, 0, side * wide * 0.8);
    const light = side < 0 ? 1.1 : 0.78;
    grad.addColorStop(0, css(colour, light * 0.86));
    grad.addColorStop(0.45, css(colour, light * 1.08));
    grad.addColorStop(1, css(colour, light * 0.82));
    half(side);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = css([colour[0] * 1.2 + 14, colour[1] * 1.15 + 14, colour[2] * 1.1 + 8], light);
    g.lineWidth = Math.max(0.6, len * 0.007);
    g.globalAlpha = 0.5;
    for (let i = 1; i <= veins; i++) {
      const t = i / (veins + 1.5);
      const w = wide * 0.68 * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.08));
      g.beginPath();
      g.moveTo(len * t, 0);
      g.quadraticCurveTo(len * (t + 0.05), side * w * 0.6, len * Math.min(0.97, t + 0.14), side * w);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  g.strokeStyle = css([colour[0] * 1.25 + 26, colour[1] * 1.15 + 24, colour[2] * 1.2 + 14]);
  g.lineWidth = Math.max(1, len * 0.017);
  g.beginPath();
  g.moveTo(-len * 0.08, 0);
  g.lineTo(len * 0.95, 0);
  g.stroke();
  g.restore();
}

/** What each quarter of the leaf texture shows. Every plant grows up from the bottom middle. */
export const LEAF = { broad: 0, shrub: 1, fern: 2, canopy: 3 } as const;

export function leafAtlas(tile: number): THREE.DataTexture {
  const size = tile * 2;
  const [, g] = canvasOf(size, size);
  const rnd = seeded(7);
  const k = tile / 1024;
  const green = (spread: number): Rgb => {
    const v = 1 + (rnd() - 0.5) * spread;
    // Now and then a young yellowish leaf, or one that has begun to turn.
    if (rnd() < 0.05) return [150 * v, 146 * v, 52 * v];
    return [92 * v + rnd() * 22, 128 * v, 50 * v + rnd() * 12];
  };
  const inTile = (index: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect((index % 2) * tile, Math.floor(index / 2) * tile, tile, tile);
    g.clip();
    g.translate(((index % 2) + 0.5) * tile, (Math.floor(index / 2) + 1) * tile);
    g.scale(k, k);
    g.lineCap = 'round';
    draw();
    g.restore();
  };
  interface Style { len: number; wide: number; gap: number; spread: number; veins: number; twig: string }
  /** A twig with leaves on both sides and one at its end; leaves near the tip lie on top. */
  const twig = (x: number, y: number, angle: number, length: number, s: Style) => {
    const bend = (rnd() - 0.5) * 0.5;
    const at = (t: number): [number, number, number] => {
      const a = angle + bend * t;
      return [x + Math.cos(angle + bend * t * 0.5) * length * t, y + Math.sin(angle + bend * t * 0.5) * length * t, a];
    };
    g.strokeStyle = s.twig;
    g.lineWidth = Math.max(2.5, s.len * 0.045);
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 1; i <= 10; i++) g.lineTo(at(i / 10)[0], at(i / 10)[1]);
    g.stroke();
    const n = Math.max(2, Math.round(length / s.gap));
    for (let i = 0; i <= n; i++) {
      const t = 0.15 + (0.85 * i) / n;
      const [px, py, a] = at(t);
      const last = i === n;
      const side = i % 2 ? 1 : -1;
      const l = s.len * (0.72 + rnd() * 0.45) * (last ? 1 : 0.95);
      drawLeaf(g, px, py, last ? a : a + side * (0.65 + rnd() * 0.65), l, s.wide * (0.6 + rnd() * 0.5), green(s.spread), s.veins);
    }
  };
  inTile(LEAF.broad, () => {
    const s: Style = { len: 215, wide: 62, gap: 74, spread: 0.4, veins: 7, twig: '#4b4a2c' };
    for (const [a, l] of [[-2.65, 430], [-0.5, 430], [-2.2, 560], [-0.95, 560], [-1.8, 690], [-1.32, 700], [-1.57, 560]]) twig(0, -30, a, l, s);
  });
  inTile(LEAF.shrub, () => {
    const s: Style = { len: 98, wide: 30, gap: 27, spread: 0.55, veins: 4, twig: '#51442f' };
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.27 + (rnd() - 0.5) * 0.12;
      const l = 760 - Math.abs(i - 4) * 62;
      for (const [t, off] of [[0.35, 0.6], [0.5, -0.6], [0.68, 0.5]]) {
        twig(Math.cos(a) * l * t, -20 + Math.sin(a) * l * t, a + off, l * 0.34, s);
      }
      twig(0, -20, a, l, s);
    }
  });
  inTile(LEAF.fern, () => {
    // One frond; several of them make a plant.
    const stem = (t: number): [number, number] => [70 * Math.sin(t * 2.2), -10 - 960 * t];
    g.strokeStyle = '#5c6a30';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(0, -10);
    for (let i = 1; i <= 20; i++) g.lineTo(...stem(i / 20));
    g.stroke();
    const pairs = 21;
    for (let i = 0; i < pairs; i++) {
      const t = 0.14 + (0.85 * i) / pairs;
      const [x, y] = stem(t);
      const len = 400 * Math.sin(Math.PI * (0.24 + t * 0.76)) + 14;
      for (const side of [-1, 1]) {
        const c = green(0.25);
        const a = -Math.PI / 2 + side * (1.22 - t * 0.25);
        // Each pinna is a narrow blade with a row of small lobes on both sides.
        drawLeaf(g, x, y, a, len * 0.97, 9 * (1 - t * 0.45), c, 0);
        const lobes = Math.max(4, Math.round(len / 17));
        for (let j = 0; j < lobes; j++) {
          const d = (len * j) / lobes;
          const lobe = 25 * (1 - (0.8 * j) / lobes) * (1 - t * 0.45) + 4;
          for (const s2 of [-1, 1]) drawLeaf(g, x + Math.cos(a) * d, y + Math.sin(a) * d, a + s2 * 1.05, lobe * 1.15, lobe * 0.38, c, 0);
        }
      }
    }
  });
  inTile(LEAF.canopy, () => {
    const s: Style = { len: 122, wide: 42, gap: 56, spread: 0.35, veins: 5, twig: '#3f3a2a' };
    g.strokeStyle = s.twig;
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(30, -500, 0, -860);
    g.stroke();
    for (let i = 0; i < 15; i++) {
      const y = -110 - i * 50;
      twig(18, y, i % 2 ? -0.5 - rnd() * 0.3 : -Math.PI + 0.5 + rnd() * 0.3, 390 - i * 15, s);
    }
    twig(0, -800, -1.57, 170, s);
  });
  // Clear texels keep a leaf colour, otherwise small mip levels get dark outlines.
  const data = g.getImageData(0, 0, size, size).data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) {
      data[i] = 84;
      data[i + 1] = 112;
      data[i + 2] = 46;
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Blurs in place; Safari has no canvas blur filter. */
function blur(values: Float32Array, w: number, h: number, radius: number, passes: number): Float32Array {
  let a = values;
  for (let pass = 0; pass < passes * 2; pass++) {
    const out = new Float32Array(a.length);
    const down = pass % 2 === 1;
    const lines = down ? w : h;
    const n = down ? h : w;
    const step = down ? w : 1;
    for (let line = 0; line < lines; line++) {
      const start = down ? line : line * w;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += a[start + Math.min(n - 1, Math.max(0, k)) * step];
      for (let i = 0; i < n; i++) {
        out[start + i * step] = sum / (radius * 2 + 1);
        sum += a[start + Math.min(n - 1, i + radius + 1) * step] - a[start + Math.max(0, i - radius) * step];
      }
    }
    a = out;
  }
  return a;
}

/** A sprig so close to the eye that it is out of focus: white with a soft alpha. */
export function blurredLeaves(): THREE.CanvasTexture {
  const size = 160;
  const [c, g] = canvasOf(size, size);
  const rnd: Rnd = seeded(21);
  g.translate(size / 2, size / 2);
  for (let i = 0; i < 7; i++) {
    const a = 0.4 + (i % 2 ? 0.8 : -0.7) + rnd() * 0.5;
    drawLeaf(g, -42 + i * 11, -14 + i * 5, a, 40 + rnd() * 16, 13, [255, 255, 255], 0);
  }
  const img = g.getImageData(0, 0, size, size);
  const alpha = new Float32Array(size * size);
  for (let i = 0; i < alpha.length; i++) alpha[i] = img.data[i * 4 + 3];
  const soft = blur(alpha, size, size, 6, 3);
  for (let i = 0; i < soft.length; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = soft[i];
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

/**
 * The far forest all around as an out-of-focus photograph (equirectangular, linear light).
 * Its middle is the direction of the shrine, where the trees open to a bright sky.
 */
export function farForest(): THREE.DataTexture {
  const W = 1536;
  const H = 768;
  const [, g] = canvasOf(W, H);
  const rnd = seeded(99);
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#a9c58c');
  base.addColorStop(0.3, '#84a878');
  base.addColorStop(0.44, '#628a72');
  base.addColorStop(0.505, '#48695c');
  base.addColorStop(0.56, '#22332a');
  base.addColorStop(1, '#0d130e');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  const openX = W / 2 + 3;
  const openY = H * 0.47;
  const openness = (x: number, y: number) => Math.hypot((x - openX) / 24, (y - openY) / 44);
  const clump = (x: number, y: number, r: number, colour: string, alpha: number) => {
    g.fillStyle = colour;
    g.globalAlpha = alpha;
    for (let i = 0; i < 30; i++) {
      const a = rnd() * 6.283;
      const d = r * Math.sqrt(rnd());
      const s = r * (0.06 + rnd() * 0.12);
      g.beginPath();
      g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, s * 1.4, s * 0.8, rnd() * 3, 0, 6.283);
      g.fill();
    }
  };
  const sets = [
    ['#d4e3a8', '#b6cf8c', '#9dbd84', '#c3d9ac'],
    ['#7da06a', '#6a9268', '#5b8468', '#8aab70'],
    ['#3f6250', '#375848', '#4a6b4e', '#33504a'],
  ];
  for (let i = 0; i < 1900; i++) {
    const x = rnd() * W;
    const y = H * (0.05 + 0.48 * Math.pow(rnd(), 0.7));
    if (openness(x, y) < 1.2) continue;
    const high = 1 - y / (H * 0.54);
    const set = sets[rnd() < high + 0.1 ? 0 : rnd() < 0.55 ? 1 : 2];
    clump(x, y, 8 + rnd() * 18, set[Math.floor(rnd() * 4)], 0.25 + rnd() * 0.4);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 210; i++) {
    const x = rnd() * W;
    if (Math.abs(x - openX) < 22) continue;
    g.globalAlpha = 0.2 + rnd() * 0.4;
    g.strokeStyle = rnd() < 0.5 ? '#36463d' : '#4a5a4c';
    g.lineWidth = 1 + rnd() * 3.5;
    const lean = (rnd() - 0.5) * 22;
    g.beginPath();
    g.moveTo(x, H * 0.56);
    g.lineTo(x + lean, H * (0.1 + rnd() * 0.2));
    g.stroke();
  }
  const image = g.getImageData(0, 0, W, H).data;
  const out = new Float32Array(W * H * 4).fill(1);
  for (let c = 0; c < 3; c++) {
    const channel = new Float32Array(W * H);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.pow(image[i * 4 + c] / 255, 2.2);
    const soft = blur(channel, W, H, 1, 2);
    for (let i = 0; i < soft.length; i++) out[i * 4 + c] = soft[i];
  }
  // The sky in the opening is far brighter than any leaf, and spills over them.
  const sky = [0.52, 0.76, 1.05];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const near = Math.exp(-(openness(x, y) ** 2) * 0.55) * 1.35 + Math.exp(-openness(x, y) * 0.62) * 0.4;
      const above = Math.max(0, 1 - y / (H * 0.45)) * 0.35;
      for (let c = 0; c < 3; c++) out[(y * W + x) * 4 + c] += sky[c] * (near + above * 0.6);
    }
  }
  const half = new Uint16Array(out.length);
  for (let y = 0; y < H; y++) {
    for (let i = 0; i < W * 4; i++) half[(H - 1 - y) * W * 4 + i] = THREE.DataUtils.toHalfFloat(out[y * W * 4 + i]);
  }
  const tex = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

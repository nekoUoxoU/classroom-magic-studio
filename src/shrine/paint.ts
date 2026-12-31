import * as THREE from 'three';
import { FROND_WIDTH, seeded, type Rnd } from './layout';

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
export const LEAF = { blades: 0, shrub: 1, fern: 2, canopy: 3 } as const;
/** The first quarter holds four single leaves, for the plants modelled leaf by leaf. */
export const BLADE = { oval: 0, toothed: 1, long: 2, small: 3 } as const;

/**
 * One leaf seen close, from (0, 0) up to (0, -h) and as wide as its place allows (the shapes
 * in plants.ts give it its real width): veins, blotches, a worn rim.
 */
function drawBlade(g: CanvasRenderingContext2D, h: number, colour: Rgb, kind: number, rnd: Rnd): void {
  const wide = h * 0.46;
  const parallel = kind === BLADE.long;
  const outline = (t: number) => {
    const body =
      kind === BLADE.small ? Math.sin(Math.PI * t ** 1.05) ** 0.62
      : parallel ? Math.min(1, Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.08)) + (t > 0.27 ? 9 : 0)) * (1 - t ** 3.2) ** 0.8
      : Math.sin(Math.PI * t ** 0.82) ** 0.85;
    const teeth = kind === BLADE.toothed && t > 0.22 ? 0.075 * (1 - ((t * 15) % 1)) : 0;
    return wide * (body * (1 - teeth) + (kind === BLADE.toothed ? 0.02 : 0));
  };
  const n = 90;
  const side = (s: number) => {
    g.beginPath();
    g.moveTo(0, 0);
    for (let i = 0; i <= n; i++) g.lineTo(s * outline(i / n), (-h * i) / n);
    g.lineTo(0, -h);
    g.closePath();
  };
  for (const s of [-1, 1]) {
    g.save();
    side(s);
    g.clip();
    const light = s < 0 ? 1.06 : 0.9;
    const base = g.createLinearGradient(0, 0, s * wide, 0);
    base.addColorStop(0, css(colour, light * 1.05));
    base.addColorStop(0.5, css(colour, light));
    base.addColorStop(1, css(colour, light * 0.8));
    g.fillStyle = base;
    g.fillRect(-wide, -h, wide * 2, h);
    // Uneven green, and the bulge between two veins.
    for (let i = 0; i < 90; i++) {
      g.globalAlpha = 0.1;
      g.fillStyle = rnd() < 0.5 ? css(colour, 1.35) : css(colour, 0.55);
      g.beginPath();
      g.ellipse(s * rnd() * wide, -rnd() * h, h * (0.01 + rnd() * 0.05), h * (0.01 + rnd() * 0.03), rnd() * 3, 0, 6.3);
      g.fill();
    }
    const veins = parallel ? 9 : kind === BLADE.small ? 6 : 10;
    for (let i = 0; i < veins; i++) {
      const line = (shift: number) => {
        g.beginPath();
        if (parallel) {
          const x = (s * wide * (i + 0.5)) / veins;
          g.moveTo(x * 0.5 + shift, 0);
          g.quadraticCurveTo(x * 1.25 + shift, -h * 0.45, x * 0.2 + shift, -h);
        } else {
          const y = -h * (0.05 + (0.82 * i) / veins);
          g.moveTo(0, y + shift);
          g.quadraticCurveTo(s * wide * 0.55, y - h * 0.05 + shift, s * wide, y - h * 0.2 + shift);
        }
        g.stroke();
      };
      g.lineWidth = h * (parallel ? 0.012 : 0.03);
      g.globalAlpha = 0.28;
      g.strokeStyle = css(colour, 0.6);
      line(h * 0.016);
      g.lineWidth = h * (parallel ? 0.004 : 0.007);
      g.globalAlpha = 0.6;
      g.strokeStyle = css([colour[0] * 1.3 + 24, colour[1] * 1.2 + 22, colour[2] * 1.2 + 12]);
      line(0);
    }
    g.globalAlpha = 1;
    g.restore();
    side(s);
    g.strokeStyle = css([colour[0] * 1.15 + 12, colour[1] * 0.98, colour[2] * 0.8]);
    g.lineWidth = h * 0.007;
    g.globalAlpha = 0.7;
    g.stroke();
    g.globalAlpha = 1;
  }
  g.strokeStyle = css([colour[0] * 1.35 + 36, colour[1] * 1.2 + 32, colour[2] * 1.3 + 18]);
  for (const [w, to] of [[0.024, 0.45], [0.013, 0.93]]) {
    g.lineWidth = h * w * (parallel ? 1.6 : 1);
    g.beginPath();
    g.moveTo(0, h * 0.01);
    g.lineTo(0, -h * to);
    g.stroke();
  }
}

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
  const blades: Array<[number, Rgb]> = [
    [BLADE.oval, [66, 98, 44]],
    [BLADE.toothed, [92, 128, 52]],
    [BLADE.long, [104, 132, 58]],
    [BLADE.small, [98, 124, 54]],
  ];
  inTile(LEAF.blades, () => {
    for (const [kind, colour] of blades) {
      g.save();
      g.translate((kind % 2) * 512 - 256, -Math.floor(kind / 2) * 512 - 12);
      drawBlade(g, 488, colour, kind, rnd);
      g.restore();
    }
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
    // One frond in its real proportions, stretched to use the whole width of its place. Feathery:
    // each side blade is itself cut into rounded lobes that join at its midrib.
    g.scale(1 / FROND_WIDTH, 1);
    const half = 512 * FROND_WIDTH * 0.95;
    const pairs = 25;
    const pinna = (x: number, y: number, a: number, len: number, room: number) => {
      const v = 0.86 + rnd() * 0.28;
      const colour: Rgb = [94 * v + rnd() * 12, 132 * v, 48 * v];
      g.save();
      g.translate(x, y);
      g.rotate(a);
      const lobes = Math.max(4, Math.round(len / 11));
      for (let j = 0; j <= lobes; j++) {
        const t = j / (lobes + 0.4);
        const w = room * 0.6 * (1 - t ** 1.7) ** 0.8 + 1.5;
        const px = len * t;
        for (const s of [-1, 1]) {
          // Each lobe leans towards the tip; its far edge is in shade.
          const shape = () => {
            g.beginPath();
            g.moveTo(px - 5.6, 0);
            g.quadraticCurveTo(px - 4.6, s * w * 1.05, px + 3.4, s * w);
            g.quadraticCurveTo(px + 8.4, s * w * 0.72, px + 5.8, 0);
            g.closePath();
          };
          const grad = g.createLinearGradient(0, 0, 0, s * w);
          grad.addColorStop(0, css(colour, 0.74));
          grad.addColorStop(0.5, css(colour, s < 0 ? 1.14 : 0.98));
          grad.addColorStop(1, css(colour, 0.9));
          shape();
          g.fillStyle = grad;
          g.fill();
          g.strokeStyle = css(colour, 0.6);
          g.globalAlpha = 0.6;
          g.lineWidth = 0.8;
          g.stroke();
          g.globalAlpha = 1;
        }
      }
      g.strokeStyle = css([134, 150, 74]);
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(len * 0.96, 0);
      g.stroke();
      g.restore();
    };
    for (let i = 0; i < pairs; i++) {
      const t = 0.13 + (0.86 * i) / pairs;
      const y = -1000 * t;
      // Widest a third of the way up, then a long even taper.
      const len = half * Math.min(1, 0.5 + (t - 0.13) * 2.6) * (1 - t ** 2.1) ** 0.75;
      for (const side of [-1, 1]) {
        pinna(0, y - side * 5, -Math.PI / 2 + side * (1.32 - t * 0.35), Math.max(9, len / Math.sin(1.32 - t * 0.35)) * (0.94 + rnd() * 0.08), 37 * (1 - t * 0.35));
      }
    }
    g.strokeStyle = '#7c6f3a';
    g.lineWidth = 7;
    for (const [from, to, w] of [[0, 0.35, 7], [0.3, 0.7, 4.5], [0.65, 0.97, 2.6]]) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(0, -1000 * from);
      g.lineTo(0, -1000 * to);
      g.stroke();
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

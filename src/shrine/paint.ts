import * as THREE from 'three';
import { seeded } from './layout';

/** Pictures drawn at start-up: leaf shapes, blurred leaves and the far forest. */

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas is not available');
  return [c, g];
}

const TILE = 512;

/**
 * Four leaf shapes in one texture. Red holds the shade of each leaf, alpha its outline.
 * 0, 1: rounded cut-paper foliage / 2: a rosette of angular leaves / 3: a twig with loose leaves
 */
export function leafAtlas(): THREE.CanvasTexture {
  const [c, g] = canvasOf(TILE * 2, TILE * 2);
  const rnd = seeded(7);
  const shade = (v: number) => `rgb(${Math.round(v * 255)},0,0)`;
  const at = (tile: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect((tile % 2) * TILE, Math.floor(tile / 2) * TILE, TILE, TILE);
    g.clip();
    g.translate(((tile % 2) + 0.5) * TILE, (Math.floor(tile / 2) + 0.5) * TILE);
    draw();
    g.restore();
  };
  const leaf = (x: number, y: number, angle: number, len: number, wide: number, v: number, angular: boolean) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = shade(v);
    g.beginPath();
    g.moveTo(0, 0);
    if (angular) {
      g.lineTo(len * 0.42, -wide);
      g.lineTo(len, -wide * 0.25);
      g.lineTo(len * 0.62, wide * 0.8);
    } else {
      g.quadraticCurveTo(len * 0.35, -wide, len, 0);
      g.quadraticCurveTo(len * 0.35, wide, 0, 0);
    }
    g.fill();
    g.restore();
  };
  for (const tile of [0, 1]) {
    at(tile, () => {
      // Drawn from the rim inwards and from dark to light, so clumps stay readable.
      for (let i = 0; i < 520; i++) {
        const k = i / 520;
        const a = rnd() * Math.PI * 2;
        const r = 205 * Math.sqrt(rnd()) * (1 - k * 0.35) * (0.86 + 0.14 * Math.sin(a * 5 + tile * 2));
        leaf(Math.cos(a) * r, Math.sin(a) * r * 0.86, a + (rnd() - 0.5) * 2, 26 + rnd() * 22, 11 + rnd() * 8, 0.12 + k * 0.62 + rnd() * 0.26, false);
      }
    });
  }
  at(2, () => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rnd() * 0.35;
      const x = Math.cos(a) * 28;
      const y = Math.sin(a) * 28;
      leaf(x, y, a - 0.24, 118 + rnd() * 74, 50, 0.72 + rnd() * 0.28, true);
      leaf(x * 1.8, y * 1.8, a + 0.32, 96 + rnd() * 50, 36, 0.5 + rnd() * 0.3, true);
    }
  });
  at(3, () => {
    g.strokeStyle = shade(0.05);
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(-225, 30);
    g.quadraticCurveTo(0, -40, 215, 10);
    g.stroke();
    for (let i = 0; i < 46; i++) {
      const t = i / 45;
      const x = -205 + t * 420;
      const y = 20 - Math.sin(t * Math.PI) * 40;
      const side = i % 2 ? 1 : -1;
      leaf(x, y, side * (0.5 + rnd() * 1.1), 58 + rnd() * 50, 21 + rnd() * 8, 0.3 + rnd() * 0.7, false);
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.anisotropy = 4;
  return tex;
}

/** Leaves so close to the eye that they are out of focus: white with a soft alpha. */
export function blurredLeaves(): THREE.CanvasTexture {
  const size = 128;
  const [c, g] = canvasOf(size, size);
  const rnd = seeded(21);
  g.fillStyle = '#fff';
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 28 * Math.sqrt(rnd());
    g.beginPath();
    g.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 13 + rnd() * 6, 7 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Safari has no canvas blur filter, so blur the alpha by hand.
  const img = g.getImageData(0, 0, size, size);
  let a = new Float32Array(size * size);
  for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3];
  const radius = 3;
  for (let pass = 0; pass < 6; pass++) {
    const step = pass % 2 ? size : 1;
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += a[i + k * step] ?? 0;
      out[i] = sum / (radius * 2 + 1);
    }
    a = out;
  }
  for (let i = 0; i < a.length; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = a[i];
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

/**
 * The far forest all around, as an equirectangular painting. The middle of the picture is the
 * direction of the shrine, where the trees open to a pale blue sky.
 */
export function farForest(): THREE.CanvasTexture {
  const W = 3072;
  const H = 1536;
  const [c, g] = canvasOf(W, H);
  const rnd = seeded(99);
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#a6dcae');
  base.addColorStop(0.3, '#7cc3a4');
  base.addColorStop(0.44, '#5aa3a5');
  base.addColorStop(0.52, '#3f7f9b');
  base.addColorStop(0.58, '#234a6b');
  base.addColorStop(1, '#13263f');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  const openX = W / 2 + 6;
  const openY = H * 0.478;
  const openness = (x: number, y: number) => Math.hypot((x - openX) / 40, (y - openY) / 78);
  const clump = (x: number, y: number, r: number, colour: string, alpha: number) => {
    g.fillStyle = colour;
    g.globalAlpha = alpha;
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const d = r * Math.sqrt(rnd());
      const s = r * (0.1 + rnd() * 0.16);
      g.beginPath();
      g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.62, s * 1.3, s * 0.8, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  };
  const glow = (x: number, y: number, r: number, stops: Array<[number, string]>) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, colour] of stops) grad.addColorStop(at, colour);
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  glow(openX, openY, 330, [[0, '#a9c6ff'], [0.3, '#8fbdf0d0'], [1, '#6fb3c400']]);
  const pale = ['#a9e2b4', '#8fd3ae', '#79c4b0', '#6cb7b8'];
  const mid = ['#5fae9f', '#4f9ba4', '#4688a3', '#66b592'];
  const deep = ['#2f6f86', '#2a5d7f', '#357f86', '#264f74'];
  for (let i = 0; i < 1500; i++) {
    const x = rnd() * W;
    const k = i / 1500;
    const y = H * (0.08 + 0.44 * Math.pow(rnd(), 0.7));
    if (openness(x, y) < 1.25) continue;
    const high = 1 - y / (H * 0.52);
    const set = rnd() < high + 0.15 ? pale : rnd() < 0.62 ? mid : deep;
    clump(x, y, 16 + rnd() * 34 * (1 - k * 0.4), set[Math.floor(rnd() * 4)], 0.3 + rnd() * 0.35);
  }
  // Thin far trunks and branches.
  g.lineCap = 'round';
  for (let i = 0; i < 170; i++) {
    const x = rnd() * W;
    if (Math.abs(x - openX) < 46) continue;
    g.globalAlpha = 0.16 + rnd() * 0.3;
    g.strokeStyle = rnd() < 0.5 ? '#2c6480' : '#3a7a8a';
    g.lineWidth = 2 + rnd() * 6;
    g.beginPath();
    g.moveTo(x, H * 0.56);
    const top = H * (0.14 + rnd() * 0.18);
    const lean = (rnd() - 0.5) * 60;
    g.quadraticCurveTo(x + lean * 0.2, H * 0.42, x + lean, top);
    g.stroke();
    g.lineWidth *= 0.45;
    for (let b = 0; b < 3; b++) {
      const t = 0.3 + rnd() * 0.6;
      const by = H * 0.56 + (top - H * 0.56) * t;
      const dir = rnd() < 0.5 ? -1 : 1;
      g.beginPath();
      g.moveTo(x + lean * t * t, by);
      g.quadraticCurveTo(x + dir * 24, by - 14, x + dir * (40 + rnd() * 40), by - 26 - rnd() * 26);
      g.stroke();
    }
  }
  // Undergrowth where the far trunks meet the ground.
  for (let i = 0; i < 700; i++) {
    const x = rnd() * W;
    const y = H * (0.505 + rnd() * 0.06);
    clump(x, y, 14 + rnd() * 26, deep[Math.floor(rnd() * 4)], 0.35 + rnd() * 0.3);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

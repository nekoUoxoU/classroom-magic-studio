import * as THREE from 'three';
import { boulder, LeafCards, merge, tint, type Rnd } from './build';
import { buildHokora } from './hokora';
import { FOOT, STEPS, fromPicture, groundHeight, onSurface, seeded, surfaceHeight } from './layout';
import { leafMaterial, solidMaterial } from './materials';

const STONES = ['#47505f', '#4d5a63', '#434a60', '#50505f', '#465a60', '#3f4a58'];
const BUSHES = ['#1d6f7e', '#1f7f7b', '#1b6186', '#2a8a7c', '#22707a', '#195a80'];

const pick = <T,>(list: T[], rnd: Rnd): T => list[Math.floor(rnd() * list.length)];

function buildSteps(rnd: Rnd): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  STEPS.forEach((s, i) => {
    // The platform and the first steps are one or two slabs, the lower ones several boulders.
    const count = i === 0 ? 1 : i < 3 ? 2 : i < 7 ? 2 + (i % 2) : 3;
    const cuts = [0];
    for (let k = 1; k < count; k++) cuts.push((k + (rnd() - 0.5) * 0.45) / count);
    cuts.push(1);
    const depth = i === 0 ? 2.3 : 1.05;
    for (let k = 0; k < count; k++) {
      const from = -s.half + cuts[k] * 2 * s.half;
      const to = -s.half + cuts[k + 1] * 2 * s.half;
      const h = s.rise * 1.9;
      const sink = k % 2 ? rnd() * 0.035 : 0;
      const g = boulder(to - from + 0.05, h, depth, rnd, pick(STONES, rnd));
      g.translate((from + to) / 2, s.y - h / 2 - sink, s.front - depth / 2 + (rnd() - 0.5) * 0.14);
      parts.push(g);
    }
    // Rocks that hold the ends of each step.
    for (const side of [-1, 1]) {
      const size = 0.42 + i * 0.05 + rnd() * 0.2;
      const x = side * (s.half + size * 0.3);
      const g = boulder(size * 1.35, size, size * 1.1, rnd, pick(STONES, rnd));
      g.rotateY((rnd() - 0.5) * 0.7);
      g.translate(x, s.y - size * 0.42 + rnd() * 0.12, s.front - 0.3);
      parts.push(g);
    }
  });
  // The foot: broad flat stones leading in.
  for (let i = 0; i < 26; i++) {
    const z = FOOT.front + 0.35 + Math.floor(i / 4) * 0.85 + rnd() * 0.3;
    const x = ((i % 4) - 1.5) * 1.05 + (rnd() - 0.5) * 0.4;
    const w = 0.95 + rnd() * 0.5;
    const g = boulder(w, 0.5, 0.95 + rnd() * 0.3, rnd, pick(STONES, rnd));
    g.translate(x, surfaceHeight(0, z) - 0.2 + rnd() * 0.1, z);
    parts.push(g);
  }
  return merge(parts);
}

function buildGround(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(64, 64, 160, 160).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)) - 0.12);
  g.computeVertexNormals();
  return tint(g, '#1c3646');
}

interface Trunk {
  base: THREE.Vector3;
  /** Where the trunk is `at` metres above its foot. */
  through: THREE.Vector3;
  radius: number;
  colour: string;
  branches: number;
}

function trunkGeometry(t: Trunk, rnd: Rnd): THREE.BufferGeometry[] {
  const height = 15;
  const lean = t.through.clone().sub(t.base).divideScalar(Math.max(0.5, t.through.y - t.base.y));
  const bend = new THREE.Vector3((rnd() - 0.5) * 0.35, 0, (rnd() - 0.5) * 0.35);
  const at = (y: number) =>
    t.base.clone().addScaledVector(lean, y).addScaledVector(bend, Math.sin((y / height) * Math.PI * 2) * 0.5);
  const g = new THREE.CylinderGeometry(1, 1, height, 12, 24, true).translate(0, height / 2, 0);
  const p = g.attributes.position;
  const phase = rnd() * 6;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const flare = 1 + 0.75 * Math.exp(-y * 2.4) * (1 + 0.35 * Math.sin(a * 5 + phase));
    const r = t.radius * (1 - (0.5 * y) / height) * flare;
    const c = at(y);
    p.setXYZ(i, c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
  }
  g.computeVertexNormals();
  const parts = [tint(g, t.colour)];
  for (let b = 0; b < t.branches; b++) {
    const y = 2.6 + rnd() * 6;
    const dir = rnd() * Math.PI * 2;
    const from = at(y);
    const len = 1.2 + rnd() * 1.8;
    const curve = new THREE.QuadraticBezierCurve3(
      from,
      from.clone().add(new THREE.Vector3(Math.cos(dir) * len * 0.5, len * 0.12, Math.sin(dir) * len * 0.5)),
      from.clone().add(new THREE.Vector3(Math.cos(dir) * len, len * (0.35 + rnd() * 0.5), Math.sin(dir) * len)),
    );
    parts.push(tint(new THREE.TubeGeometry(curve, 8, t.radius * (0.14 + rnd() * 0.14), 6), t.colour));
  }
  return parts;
}

/** Trunks read off the picture: x at the foot, x at the top edge, width (px of 2000), distance. */
const PICTURE_TRUNKS: Array<[number, number, number, number, number, string]> = [
  [225, 375, 128, 9.5, 0, '#3a3d4c'],
  [70, 175, 120, 8.2, 0, '#474552'],
  [478, 482, 58, 16, 5, '#4c5f62'],
  [562, 588, 48, 14, 0, '#37505f'],
  [604, 611, 22, 15, 0, '#3c4a58'],
  [645, 624, 24, 15, 1, '#3a4656'],
  [790, 757, 34, 14.6, 0, '#38495a'],
  [798, 811, 17, 16, 0, '#3e5462'],
  [872, 822, 20, 15.5, 1, '#3c4f5e'],
  [950, 838, 40, 19, 6, '#567078'],
  [1010, 945, 122, 10.4, 0, '#3d4656'],
  [1082, 1078, 40, 13.5, 0, '#4a6268'],
  [1185, 1142, 88, 11.4, 0, '#434f5e'],
  [1300, 1165, 42, 14, 4, '#59696e'],
  [1400, 1285, 190, 8, 0, '#4a4555'],
];

const inPicture = (px: number) => (px - 707) / 2000;

function pictureTrunks(): Trunk[] {
  return PICTURE_TRUNKS.map(([foot, top, width, distance, branches, colour]) => {
    // Lift the foot's place to the hillside, keeping the line it draws in the picture.
    const low = new THREE.Vector3(...fromPicture(inPicture(foot), 0.33, distance));
    const high = new THREE.Vector3(...fromPicture(inPicture(top), 0, distance));
    const perMetre = high.clone().sub(low).divideScalar(high.y - low.y);
    perMetre.z = 0;
    const y = groundHeight(low.x, low.z) - 0.25;
    const base = low.clone().addScaledVector(perMetre, y - low.y);
    const radius = (width / 2000) * distance * 2 * Math.tan((25 * Math.PI) / 180) * 0.54;
    return { base, through: base.clone().addScaledVector(perMetre, 5), radius, colour, branches };
  });
}

/** The rest of the forest, for wide windows and for looking around. */
function wildTrunks(placed: Trunk[], rnd: Rnd): Trunk[] {
  const trunks: Trunk[] = [];
  for (let tries = 0; tries < 900 && trunks.length < 95; tries++) {
    const x = (rnd() - 0.5) * 44;
    const z = 25 - rnd() * 46;
    const inView = Math.abs(x) < (12 - z) * 0.36 + 0.5 && z < 12;
    const nearWay = Math.abs(x) < 3.3;
    // Behind the shrine the picture stays open; the camera needs room as well.
    if (inView || nearWay || (Math.abs(x) < 6 && z > 9 && z < 15)) continue;
    const radius = 0.09 + rnd() ** 2 * 0.3;
    if ([...placed, ...trunks].some((t) => Math.hypot(t.base.x - x, t.base.z - z) < 1.1 + (t.radius + radius) * 2)) continue;
    const base = new THREE.Vector3(x, groundHeight(x, z) - 0.25, z);
    const through = base.clone().add(new THREE.Vector3(-Math.sign(x) * rnd() * 0.5, 5, (rnd() - 0.5) * 0.4));
    trunks.push({ base, through, radius, colour: pick(['#3d4656', '#434f5e', '#4a4555', '#3a4a58', '#4c5f62'], rnd), branches: radius < 0.2 ? 4 : 2 });
  }
  return trunks;
}

/** Bright leaves catching the sun, read off the picture: x, y, radius (px of 2000), colour,
 *  light, and the distance for those that do not grow on the ground. */
const SUNLIT: Array<[number, number, number, string, number, number?]> = [
  [385, 555, 62, '#94c96a', 1, 11],
  [455, 580, 34, '#a6d077', 1, 11],
  [575, 508, 62, '#5f9a86', 0.85, 11.6],
  [415, 440, 70, '#3f5876', 0.8, 11],
  [470, 768, 52, '#a5c98a', 0.95],
  [605, 838, 34, '#d9d48c', 1],
  [525, 925, 62, '#b7d15c', 1],
  [400, 1000, 60, '#5d8a78', 0.8],
  [430, 1168, 74, '#d3d38a', 0.95],
  [250, 1235, 72, '#5c7a78', 0.75],
  [440, 1420, 88, '#4c5a55', 0.8],
  [800, 1240, 84, '#46574c', 0.85],
  [840, 712, 62, '#b3cf86', 1],
  [900, 695, 42, '#c3d893', 1],
  [1000, 745, 48, '#bdd78c', 1],
  [957, 810, 26, '#c9dc98', 1],
  [1045, 442, 56, '#e6ebb8', 1, 10],
  [1115, 482, 48, '#f0eec6', 1, 10],
  [1090, 585, 32, '#f0eec6', 1, 10],
  [1225, 525, 24, '#eef0c4', 1, 10],
  [1150, 695, 32, '#d5dfa4', 1, 10],
  [1205, 655, 30, '#d5dfa4', 1, 10],
  [1010, 885, 66, '#6f9a7c', 0.85],
  [960, 960, 44, '#7fa588', 0.85],
  [1240, 1240, 118, '#a9c98a', 0.95],
  [560, 1610, 112, '#4a5b46', 0.9],
  [1080, 1640, 88, '#4b5747', 0.9],
  [780, 1765, 92, '#7e8f63', 0.9],
  [905, 1935, 54, '#b9b98c', 0.95],
  [1040, 1480, 66, '#4c6060', 0.85],
];

function plantSunlit(cards: LeafCards, rnd: Rnd): void {
  const up = new THREE.Vector3(0, 1, 0);
  for (const [px, py, r, hex, light, distance] of SUNLIT) {
    const u = inPicture(px);
    const spot = distance ? fromPicture(u, py / 2000, distance) : onSurface(u, py / 2000, 0.16);
    if (!spot) continue;
    const centre = new THREE.Vector3(...spot);
    const metre = 2000 / (0.9326 * Math.max(3, 12 - centre.z));
    const radius = r / metre;
    const leaf = Math.min(0.24, 46 / metre + 0.02);
    const count = Math.round(5 + (r * r) / 420);
    const colour = new THREE.Color();
    // Two or three sprays rather than one round ball.
    const sprays = Array.from({ length: 3 }, () => [(rnd() - 0.5) * 1.3, (rnd() - 0.5) * 0.7]);
    for (let i = 0; i < count; i++) {
      const spray = sprays[i % 3];
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * 0.55;
      const p = centre.clone();
      p.x += (spray[0] + Math.cos(a) * d) * radius;
      p.y += (spray[1] + Math.sin(a) * d) * radius;
      p.z += (rnd() - 0.2) * radius * 0.8;
      colour.set(hex).multiplyScalar(0.84 + rnd() * 0.26);
      cards.add(p, leaf * (0.75 + rnd() * 0.5), rnd() * 6.3, 2, light, up, colour);
    }
  }
}

function plantBushes(cards: LeafCards, rnd: Rnd): void {
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const colour = new THREE.Color();
  const bush = (x: number, z: number, r: number, lift: number) => {
    at.set(x, groundHeight(x, z) + r * 0.35 + lift, z);
    size.set(r * 1.15, r * 0.85, r);
    colour.set(pick(BUSHES, rnd));
    cards.clump(at, size, Math.round(26 + r * 46), 0.34 + r * 0.32, colour, rnd);
  };
  // Dense banks right beside the steps.
  for (const side of [-1, 1]) {
    for (let z = -0.6; z < 8.6; z += 0.34) {
      const s = STEPS.find((step) => z <= step.front) ?? FOOT;
      for (let row = 0; row < 4; row++) {
        const r = 0.36 + row * 0.13 + rnd() * 0.22;
        const x = side * (s.half + 0.42 + r * 0.55 + row * 0.72 + rnd() * 0.25);
        bush(x, z + rnd() * 0.3, r, row * 0.08);
      }
    }
  }
  // Loose undergrowth farther out.
  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * 34;
    const z = 20 - rnd() * 36;
    if (Math.abs(x) < 3.6 && z > -2.5) continue;
    bush(x, z, 0.5 + rnd() * 0.7, 0);
  }
}

function plantCanopy(cards: LeafCards, rnd: Rnd): void {
  const colours = ['#7fc7a0', '#69b39b', '#8fd2a4', '#5aa39a', '#4f949b'];
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const colour = new THREE.Color();
  for (let i = 0; i < 210; i++) {
    const x = (rnd() - 0.5) * 40;
    const z = 20 - rnd() * 42;
    const y = 6.5 + rnd() * 6;
    // Keep the light above the shrine free.
    if (Math.abs(x) < 2.2 && z < 0 && y < 9) continue;
    const r = 0.9 + rnd() * 1.3;
    at.set(x, y, z);
    size.set(r * 1.5, r * 0.55, r * 1.3);
    colour.set(pick(colours, rnd));
    cards.clump(at, size, 26, 1.15, colour, rnd);
  }
  // Young trees behind the shrine, seen between the trunks.
  for (let i = 0; i < 130; i++) {
    const x = (rnd() - 0.5) * 26;
    const z = -5 - rnd() * 9;
    const y = 0.4 + rnd() * 6;
    if (Math.abs(x - 0.15) < 1.5 && y < 5.5) continue;
    const r = 0.5 + rnd() * 0.8;
    at.set(x, y, z);
    size.set(r * 1.3, r * 0.7, r);
    colour.set(pick(y > 3 ? colours : BUSHES, rnd));
    cards.clump(at, size, 20, 0.75, colour, rnd);
  }
}

export function buildForest(atlas: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  const rnd = seeded(20261231);
  group.add(new THREE.Mesh(buildSteps(rnd), solidMaterial('stone')));
  group.add(new THREE.Mesh(buildGround(), solidMaterial('ground')));
  group.add(buildHokora(solidMaterial('wood')));
  const framed = pictureTrunks();
  const trunks = [...framed, ...wildTrunks(framed, rnd)];
  group.add(new THREE.Mesh(merge(trunks.flatMap((t) => trunkGeometry(t, rnd))), solidMaterial('trunk')));
  const cards = new LeafCards();
  plantBushes(cards, rnd);
  plantCanopy(cards, rnd);
  plantSunlit(cards, rnd);
  group.add(cards.build(leafMaterial(atlas)));
  return group;
}

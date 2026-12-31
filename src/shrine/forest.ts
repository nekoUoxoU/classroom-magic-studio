import * as THREE from 'three';
import { boulder, HeightGrid, LeafCards, merge, tint } from './build';
import { buildHokora } from './hokora';
import { FOOT, HOME, STEPS, fromPicture, groundHeight, onSurface, seeded, surfaceHeight, type Rnd } from './layout';
import { earthMaterial, fallenMaterial, fallingMaterial, foliageMaterial, ironMaterial, timberMaterial } from './materials';
import { buildDrips } from './drips';
import { nearLantern } from './effects';
import { buildLanterns } from './lanterns';
import { LEAF } from './paint';
import type { Pillar } from './focus';
import { SHRUBS, frond, type Shrub } from './plants';
import type { SurfaceBaker } from './surfaces';

const pick = <T,>(list: readonly T[], rnd: Rnd): T => list[Math.floor(rnd() * list.length)];

function buildStones(rnd: Rnd): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  STEPS.forEach((s, i) => {
    // The platform and the first steps are one or two slabs, the lower ones several boulders.
    const count = i === 0 ? 1 : i < 3 ? 2 : i < 7 ? 2 + (i % 2) : 3;
    const cuts = [0];
    for (let k = 1; k < count; k++) cuts.push((k + (rnd() - 0.5) * 0.55) / count);
    cuts.push(1);
    const depth = i === 0 ? 2.3 : 1.1;
    for (let k = 0; k < count; k++) {
      const from = -s.half + cuts[k] * 2 * s.half;
      const to = -s.half + cuts[k + 1] * 2 * s.half;
      const h = s.rise * 1.9;
      const sink = i === 0 ? 0 : rnd() * 0.05;
      const g = boulder(to - from + 0.03, h, depth, rnd);
      if (i > 0) g.rotateY((rnd() - 0.5) * 0.09);
      parts.push(g.translate((from + to) / 2, s.y - h / 2 - sink, s.front - depth / 2 + (i > 0 ? (rnd() - 0.5) * 0.2 : 0)));
    }
    // Rocks that hold the ends of each step, and small ones wedged between.
    for (const side of [-1, 1]) {
      const size = 0.42 + i * 0.05 + rnd() * 0.24;
      const g = boulder(size * 1.35, size, size * 1.1, rnd).rotateZ((rnd() - 0.5) * 0.3).rotateY((rnd() - 0.5) * 1.2);
      parts.push(g.translate(side * (s.half + size * 0.32), s.y - size * 0.42 + rnd() * 0.14, s.front - 0.3));
      if (rnd() < 0.6) {
        const w = 0.09 + rnd() * 0.12;
        const x = side * (0.15 + rnd() * 0.85) * s.half;
        const small = boulder(w * 1.8, w * 0.8, w * 1.2, rnd).rotateZ((rnd() - 0.5) * 0.8).rotateY(rnd() * 3);
        parts.push(small.translate(x, s.y - s.rise + w * 0.1, s.front + 0.05 + rnd() * 0.06));
      }
    }
  });
  // The foot: broad flat stones leading in.
  for (let i = 0; i < 26; i++) {
    const z = FOOT.front + 0.35 + Math.floor(i / 4) * 0.85 + rnd() * 0.3;
    const x = ((i % 4) - 1.5) * 1.05 + (rnd() - 0.5) * 0.4;
    const g = boulder(0.85 + rnd() * 0.5, 0.5, 0.85 + rnd() * 0.3, rnd).rotateY((rnd() - 0.5) * 0.6);
    parts.push(g.translate(x, surfaceHeight(0, z) - 0.22 + rnd() * 0.1, z));
  }
  return parts;
}

function buildFloor(size: number, cells: number, centreZ: number, drop: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(size, size, cells, cells).rotateX(-Math.PI / 2).translate(0, 0, centreZ);
  g.deleteAttribute('uv');
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)) - drop);
  g.computeVertexNormals();
  return g;
}

interface Trunk {
  base: THREE.Vector3;
  /** Where the trunk is `at` metres above its foot. */
  through: THREE.Vector3;
  radius: number;
  colour: string;
  branches: number;
  /** An old tree: wide roots and heavy boughs. */
  old?: boolean;
}

/** A bough in the crown: leaves grow along it. */
type Bough = THREE.QuadraticBezierCurve3;

/** Crowns begin above the opening view, so that the shrine and the light behind it stay free. */
const CROWN = { from: 5, to: 16.5 };

function trunkGeometry(t: Trunk, rnd: Rnd, boughs: Bough[]): { trunk: THREE.BufferGeometry[]; limbs: THREE.BufferGeometry[] } {
  const height = 19;
  const lean = t.through.clone().sub(t.base).divideScalar(Math.max(0.5, t.through.y - t.base.y));
  const bend = new THREE.Vector3((rnd() - 0.5) * 0.35, 0, (rnd() - 0.5) * 0.35);
  const at = (y: number) =>
    t.base.clone().addScaledVector(lean, y).addScaledVector(bend, Math.sin((y / height) * Math.PI * 2) * 0.5);
  const g = new THREE.CylinderGeometry(1, 1, height, t.old ? 48 : 20, 44, true).translate(0, height / 2, 0);
  // On the steep hillside the roots reach farther down on one side.
  const spread = t.radius * 2;
  const sink = Math.max(0, t.base.y - Math.min(...[0, 1, 2, 3].map((q) => groundHeight(t.base.x + spread * [1, -1, 0, 0][q], t.base.z + spread * [0, 0, 1, -1][q]))) + 0.15);
  const p = g.attributes.position;
  const phase = rnd() * 6;
  for (let i = 0; i < p.count; i++) {
    const up = p.getY(i);
    // The lowest ring goes all the way down.
    const y = up < 1e-3 ? 0 : up;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const flare = t.old
      ? 1 + 0.7 * Math.exp(-y * 1.5) * (0.55 + 0.45 * Math.sin(a * 6 + phase + Math.sin(a * 2 + phase))) + 0.05 * Math.exp(-y * 0.25) * Math.sin(a * 9 + phase)
      : 1 + 0.75 * Math.exp(-y * 2.4) * (1 + 0.45 * Math.sin(a * 5 + phase));
    const uneven = 1 + 0.035 * Math.sin(a * 3 + phase + y * 0.8) + 0.025 * Math.sin(a * 7 - y * 1.7 + phase);
    const r = t.radius * (1 - 0.35 * (y / height) - 0.63 * (y / height) ** 5) * flare * uneven;
    const c = at(y === 0 ? -sink : y);
    p.setXYZ(i, c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
  }
  g.computeVertexNormals();
  // Bark strips keep their size: more of them go around a thick trunk.
  const barkUv = (shape: THREE.BufferGeometry, radius: number, length: number) => {
    const uv = shape.attributes.uv;
    const turns = Math.max(1, Math.round(radius * 6));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * turns + phase, uv.getY(i) * length * 0.55 + phase);
    return shape;
  };
  const trunk = [tint(barkUv(g, t.radius, height), t.colour)];
  const limbs: THREE.BufferGeometry[] = [];
  const limb = (from: THREE.Vector3, dir: number, len: number, rise: number, thick: number) => {
    const curve = new THREE.QuadraticBezierCurve3(
      from,
      from.clone().add(new THREE.Vector3(Math.cos(dir) * len * 0.5, len * rise * 0.75, Math.sin(dir) * len * 0.5)),
      from.clone().add(new THREE.Vector3(Math.cos(dir) * len, len * rise, Math.sin(dir) * len)),
    );
    const tube = new THREE.TubeGeometry(curve, 6, thick, 5);
    // Thinner towards the tip. A tube's uv runs along first and around second: turn it.
    const p = tube.attributes.position;
    const uv = tube.attributes.uv;
    const middle = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const along = uv.getX(i);
      curve.getPointAt(along, middle);
      v.fromBufferAttribute(p, i).sub(middle).multiplyScalar(1 - 0.82 * along).add(middle);
      p.setXYZ(i, v.x, v.y, v.z);
      uv.setXY(i, uv.getY(i), along);
    }
    limbs.push(tint(barkUv(tube, 0.1, len), t.colour));
    return curve;
  };
  // A few bare limbs low on the trunk.
  for (let b = 0; b < t.branches; b++) {
    limb(at(2.6 + rnd() * 4), rnd() * Math.PI * 2, 1 + rnd() * 1.4, 0.2 + rnd() * 0.4, t.radius * (0.12 + rnd() * 0.1));
  }
  // The crown: boughs all around, each a golden-angle turn from the last, shorter towards the top.
  const count = Math.round(8 + t.radius * 14);
  const turn = rnd() * 6.3;
  for (let b = 0; b < count; b++) {
    const k = (b + rnd() * 0.6) / count;
    const from = at(CROWN.from + k * (CROWN.to - CROWN.from) - t.base.y - 1);
    const dir = turn + b * 2.4;
    const len = (1.5 + rnd() * 1.3 + t.radius * 3.4) * (1 - k * 0.45);
    const main = limb(from, dir, len, 0.12 + rnd() * 0.3, Math.min(t.old ? 0.15 : 0.07, t.radius * 0.2) * (1 - 0.4 * k));
    boughs.push(main);
    for (const side of [-1, 1]) {
      const start = main.getPoint(0.35 + rnd() * 0.3);
      boughs.push(limb(start, dir + side * (0.55 + rnd() * 0.4), len * (0.4 + rnd() * 0.25), 0.15 + rnd() * 0.2, 0.017));
    }
  }
  return { trunk, limbs };
}

/** Dark at the foot, where roots meet undergrowth. */
function shadeTrunks(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position;
  const ao = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    ao[i] = 0.25 + 0.75 * THREE.MathUtils.smoothstep(p.getY(i) - groundHeight(p.getX(i), p.getZ(i)), 0, 1.6);
  }
  g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1));
  return g;
}

/** Trunks read off the picture: x at the foot, x at the top edge, width (px of 2000), distance. */
const PICTURE_TRUNKS: Array<[number, number, number, number, number, string]> = [
  [225, 375, 165, 9.5, 0, '#8d8580'],
  [70, 175, 190, 8.2, 0, '#a39a94'],
  [478, 482, 58, 16, 5, '#c4c8b8'],
  [562, 588, 48, 14, 0, '#7e7f7c'],
  [604, 611, 22, 15, 0, '#8a8882'],
  [645, 624, 24, 15, 1, '#878480'],
  [790, 757, 34, 14.6, 0, '#83827e'],
  [798, 811, 17, 16, 0, '#94958c'],
  [872, 822, 20, 15.5, 1, '#8f908a'],
  [950, 838, 40, 19, 6, '#d4d6c6'],
  [1010, 945, 122, 10.4, 0, '#8f857f'],
  [1082, 1078, 40, 13.5, 0, '#a2a396'],
  [1185, 1142, 88, 11.4, 0, '#948c86'],
  [1300, 1165, 42, 14, 4, '#bcc0b0'],
  [1400, 1285, 262, 8, 0, '#9a8f8a'],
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

/** Old cedars that have stood here longer than the steps: x, z, radius at the foot, lean. */
const OLD_TREES: Array<[number, number, number, number]> = [
  [-3.5, 3.4, 0.62, 0.12],
  [4.3, 1.5, 0.75, -0.1],
  [-4.4, -1.2, 0.8, 0.1],
  [4.9, 6.6, 0.85, -0.15],
  [-5.4, 7.6, 0.9, 0.1],
  [3.1, -3.4, 0.66, 0],
  [-7.6, 2.6, 0.75, 0.2],
  [7.6, -0.6, 0.95, -0.2],
];

function oldTrees(): Trunk[] {
  return OLD_TREES.map(([x, z, radius, lean], i) => {
    const base = new THREE.Vector3(x, groundHeight(x, z) - 0.35, z);
    const colour = ['#968c84', '#8b827c', '#a09a8c'][i % 3];
    return { base, through: base.clone().add(new THREE.Vector3(lean, 5, 0)), radius, colour, branches: 2, old: true };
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
    const old = rnd() < 0.22;
    const radius = old ? 0.42 + rnd() * 0.4 : 0.09 + rnd() ** 2 * 0.3;
    if ([...placed, ...trunks].some((t) => Math.hypot(t.base.x - x, t.base.z - z) < 1.1 + (t.radius + radius) * 2)) continue;
    const base = new THREE.Vector3(x, groundHeight(x, z) - 0.25, z);
    const through = base.clone().add(new THREE.Vector3(-Math.sign(x) * rnd() * 0.5, 5, (rnd() - 0.5) * 0.4));
    trunks.push({ base, through, radius, colour: pick(['#8f857f', '#a2a396', '#948c86', '#bcc0b0'], rnd), branches: radius < 0.2 ? 4 : 2, old });
  }
  return trunks;
}

/** Highest a thing behind the shrine may be without showing in the opening view, between the trees. */
const hiddenBehind = (z: number) => HOME.position[1] + ((HOME.position[2] - z) * -HOME.position[1]) / (HOME.position[2] - STEPS[0].front);

/** Trees behind the shrine, left and right of the bright opening. */
function backTrees(placed: Trunk[]): Trunk[] {
  const rnd = seeded(915);
  const trunks: Trunk[] = [];
  for (let tries = 0; tries < 600 && trunks.length < 34; tries++) {
    const x = (rnd() - 0.5) * 22;
    const z = -2.6 - rnd() * 16;
    if (Math.abs(x) < 0.1 * (HOME.position[2] - z)) continue;
    const old = rnd() < 0.3;
    const radius = old ? 0.36 + rnd() * 0.3 : 0.1 + rnd() * 0.16;
    if ([...placed, ...trunks].some((t) => Math.hypot(t.base.x - x, t.base.z - z) < 0.9 + (t.radius + radius) * 1.6)) continue;
    const base = new THREE.Vector3(x, groundHeight(x, z) - 0.25, z);
    const through = base.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.5, 5, (rnd() - 0.5) * 0.4));
    trunks.push({ base, through, radius, colour: pick(['#8f857f', '#a2a396', '#948c86'], rnd), branches: 2, old });
  }
  return trunks;
}

/** Undergrowth behind the shrine: seen from the air or from beside it, not from the steps. */
function plantBehind({ shrubs, ferns, far, dense }: Undergrowth, trunks: Trunk[]): void {
  const rnd = seeded(2718);
  const colour = new THREE.Color();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const tone = () => colour.setRGB(0.62 + rnd() * 0.3, 0.8 + rnd() * 0.2, 0.62 + rnd() * 0.16);
  const kinds = ['evergreen', 'fine', 'wheel', 'sasa'] as const;
  const free = (x: number, z: number) => trunks.every((t) => Math.hypot(t.base.x - x, t.base.z - z) > t.radius + 0.12);
  for (let z = -1.75; z > -6.6; z -= 0.74) {
    for (let x = -4.8; x < 4.9; x += 0.86) {
      const [px, pz] = [x + (rnd() - 0.5) * 0.5, z + (rnd() - 0.5) * 0.4];
      const r = Math.min(0.5 + rnd() * 0.3, (hiddenBehind(pz) - groundHeight(px, pz)) * 0.62);
      if (r < 0.2 || !free(px, pz)) continue;
      const patch = Math.sin(px * 1.1 + 2) + Math.sin(pz * 1.4 - px * 0.5) + rnd() * 0.8;
      const kind = kinds[Math.min(3, Math.max(0, Math.floor(patch + 1.6)))];
      shrub(shrubs[kind], px, pz, r, 0, 0.52, Math.round((9 + r * 24) * dense), tone(), rnd);
      if (rnd() < 0.3) fern(ferns, px + 0.4, groundHeight(px + 0.4, pz), pz, 0.5 + rnd() * 0.25, 10, tone(), rnd);
    }
  }
  for (let i = 0; i < 230; i++) {
    const x = (rnd() - 0.5) * 26;
    const z = -6.4 - rnd() * 13;
    const ground = groundHeight(x, z);
    // Young trees stand higher the farther back they are.
    const room = hiddenBehind(z) - ground;
    const r = 0.6 + rnd() * 0.6;
    at.set(x, ground + r * 0.3 + rnd() ** 1.6 * Math.max(0, room - r * 1.4), z);
    size.set(r * 1.25, r * 0.85, r);
    far.clump(at, size, Math.round((16 + r * 20) * (dense < 1 ? 0.75 : 1)), 0.72, rnd() < 0.5 ? LEAF.shrub : LEAF.canopy, tone().multiplyScalar(0.78), rnd);
  }
}

/** Young leaves, most of them catching the sun, read off the picture: x, y, radius (px of 2000),
 *  how much sun, and the distance for those that do not grow on the ground. */
const SUNLIT: Array<[number, number, number, number, number?]> = [
  [385, 555, 62, 0.9, 11],
  [455, 580, 34, 1, 11],
  [575, 508, 62, 0.35, 11.6],
  [415, 440, 70, 0.0, 11],
  [470, 768, 52, 0.8],
  [605, 838, 34, 1],
  [525, 925, 62, 1],
  [400, 1000, 60, 0.2],
  [430, 1168, 74, 1],
  [250, 1235, 72, 0.1],
  [440, 1420, 88, 0],
  [800, 1240, 84, 0.05],
  [840, 712, 62, 0.95],
  [900, 695, 42, 1],
  [1000, 745, 48, 1],
  [957, 810, 26, 1],
  [1045, 442, 56, 1, 10],
  [1115, 482, 48, 1, 10],
  [1090, 585, 32, 1, 10],
  [1225, 525, 24, 1, 10],
  [1150, 695, 32, 0.95, 10],
  [1205, 655, 30, 0.95, 10],
  [1010, 885, 66, 0.35],
  [960, 960, 44, 0.4],
  [1240, 1240, 118, 0.8],
  [560, 1610, 112, 0],
  [1080, 1640, 88, 0],
  [780, 1765, 92, 0.4],
  [905, 1935, 54, 0.7],
  [1040, 1480, 66, 0.05],
];

/** Plants by the way, each kind collected on its own. `dense` below 1 thins them out for phones. */
interface Undergrowth {
  shrubs: Record<Shrub, LeafCards>;
  ferns: LeafCards;
  far: LeafCards;
  dense: number;
}

function plantSunlit({ shrubs, dense }: Undergrowth, rnd: Rnd): void {
  const normal = new THREE.Vector3(0, 0.8, 0.6);
  const colour = new THREE.Color();
  for (const [px, py, r, sun, distance] of SUNLIT) {
    const u = inPicture(px);
    const spot = distance ? fromPicture(u, py / 2000, distance) : onSurface(u, py / 2000, 0.05);
    if (!spot) continue;
    const centre = new THREE.Vector3(...spot);
    const radius = (r / 2000) * 0.9326 * Math.max(3, 12 - centre.z);
    const count = Math.round((9 + radius * 48) * dense);
    const plant = pick<Shrub>(distance ? ['evergreen', 'fine'] : ['wheel', 'fine', 'sasa'], rnd);
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd());
      const p = centre.clone().add(new THREE.Vector3(Math.cos(a) * d * radius, (rnd() - 0.5) * radius * (distance ? 1.2 : 0.3), Math.sin(a) * d * radius * 0.7));
      // Those on the way root in the joints; those in the air hang from the bushes behind them.
      if (!distance) p.y = surfaceHeight(p.x, p.z) - 0.02;
      colour.setRGB(0.92, 1.0, 0.8).multiplyScalar(0.8 + rnd() * 0.4);
      const grow = new THREE.Vector3((rnd() - 0.5) * 1.6, 0.9, rnd() * 1.1 - 0.1);
      const size = distance ? 0.24 + rnd() * 0.16 : 0.15 + rnd() * 0.16;
      shrubs[plant].add(p, grow, size, LEAF.blades, sun * (0.45 + rnd() * 0.55), normal, colour, rnd);
    }
  }
}

/** A shrub: shoots rise from one root and spread, the outer ones lower and in more light. */
function shrub(cards: LeafCards, x: number, z: number, r: number, lift: number, shoot: number, count: number, colour: THREE.Color, rnd: Rnd): void {
  const at = new THREE.Vector3();
  const grow = new THREE.Vector3();
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  const ground = groundHeight(x, z) + lift;
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + rnd();
    const d = Math.sqrt((i + rnd()) / count);
    // Tips lie on a dome; some shoots stay inside it and fill the shade.
    const deep = rnd() < 0.3 ? 0.55 + rnd() * 0.3 : 1;
    const top = r * (0.35 + 0.95 * Math.sqrt(Math.max(0, 1 - d * d * 0.92))) * deep;
    at.set(x + Math.cos(a) * d * r, ground + top - shoot * 0.55, z + Math.sin(a) * d * r);
    if (nearLantern(at.x, at.z, 0.42)) continue;
    grow.set(Math.cos(a) * d * 0.95 + (rnd() - 0.5) * 0.4, 1.05 - d * 0.45, Math.sin(a) * d * 0.95 + (rnd() - 0.5) * 0.4);
    n.set(Math.cos(a) * d, 0.75, Math.sin(a) * d).normalize();
    c.copy(colour).multiplyScalar((deep < 1 ? 0.42 : 0.72 + 0.28 * (1 - d)) * (0.8 + rnd() * 0.4));
    cards.add(at, grow, shoot * (0.8 + rnd() * 0.4), LEAF.blades, 0, n, c, rnd);
  }
}

/** Nothing grows where an old tree stands. */
const inOldTree = (x: number, z: number) => OLD_TREES.some(([tx, tz, r]) => Math.hypot(x - tx, z - tz) < r + 0.15);

/** A fern: a ring of fronds from one crown, the young ones upright in its middle. */
function fern(cards: LeafCards, x: number, y: number, z: number, size: number, fronds: number, colour: THREE.Color, rnd: Rnd): void {
  if (nearLantern(x, z, 0.4)) return;
  const at = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < fronds; i++) {
    const young = i / fronds;
    const a = i * 2.4 + rnd() * 0.5;
    at.set(x + Math.sin(a) * 0.02, y - 0.02, z + Math.cos(a) * 0.02);
    c.copy(colour).multiplyScalar(0.72 + young * 0.45 + rnd() * 0.15);
    // Now and then last year's frond, brown and lying low.
    const old = i < 2 && rnd() < 0.4;
    if (old) c.setRGB(1.15, 0.62, 0.42).multiplyScalar(0.6 + rnd() * 0.3);
    cards.frond(at, a, old ? 0.75 : 0.5 - young * 0.75 + rnd() * 0.15, size * (0.75 + rnd() * 0.35) * (1 - young * 0.25), LEAF.fern, c);
  }
}

function plantBushes({ shrubs, ferns, far, dense }: Undergrowth, rnd: Rnd): void {
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const colour = new THREE.Color();
  // Tints over the leaf texture, which is already green.
  const greens: Array<[number, number, number]> = [[0.72, 0.88, 0.76], [0.62, 0.84, 0.8], [0.84, 0.94, 0.66], [0.58, 0.76, 0.66], [0.92, 1, 0.68]];
  const shoots: Record<Shrub, number> = { evergreen: 0.34, wheel: 0.4, sasa: 0.46, fine: 0.32 };
  // Dense banks right beside the steps: neighbours are mostly of one kind, as plants grow.
  for (const side of [-1, 1]) {
    for (let z = -0.6; z < 8.6; z += 0.46) {
      const s = STEPS.find((step) => z <= step.front) ?? FOOT;
      for (let row = 0; row < 4; row++) {
        const r = 0.3 + row * 0.13 + rnd() * 0.2;
        const x = side * (s.half + 0.55 + r * 0.5 + row * 0.75 + rnd() * 0.25);
        const here = z + rnd() * 0.36;
        const patch = Math.sin(x * 1.3 + here * 0.9 + side) + Math.sin(here * 1.7 - x * 0.6) + (rnd() - 0.5) * 0.9;
        const kind: Shrub = patch > 0.8 ? 'wheel' : patch > 0 ? 'fine' : patch > -0.8 ? 'evergreen' : 'sasa';
        colour.setRGB(...pick(greens, rnd));
        const count = Math.round((20 + r * 72) * dense * (kind === 'sasa' ? 0.75 : 1) * (row < 2 ? 1 : 0.66));
        if (inOldTree(x, here)) continue;
        shrub(shrubs[kind], x, here, r, row * 0.08, shoots[kind] * (dense < 1 ? 1.2 : 1), count, colour, rnd);
        if (row < 3 && rnd() < 0.5) {
          const fx = x - side * (r + 0.1);
          colour.setRGB(0.86, 1, 0.72);
          fern(ferns, fx, Math.max(groundHeight(fx, here), surfaceHeight(fx, here)), here, 0.5 + rnd() * 0.3, 12, colour, rnd);
        }
      }
    }
  }
  // Loose undergrowth farther out.
  for (let i = 0; i < 230; i++) {
    const x = (rnd() - 0.5) * 34;
    const z = 20 - rnd() * 36;
    if (Math.abs(x) < 3.9 && z > -2.5) continue;
    const r = 0.5 + rnd() * 0.7;
    at.set(x, groundHeight(x, z) + r * 0.3, z);
    size.set(r * 1.15, r * 0.9, r);
    colour.setRGB(...pick(greens, rnd)).multiplyScalar(0.88);
    far.clump(at, size, Math.round(14 + r * 26), 0.62, LEAF.shrub, colour, rnd);
  }
  // Ferns around the foot of the steps and between the old trees' roots.
  const wild = (x: number, z: number) => {
    colour.setRGB(0.88, 1, 0.72).multiplyScalar(0.8 + rnd() * 0.3);
    fern(ferns, x, groundHeight(x, z), z, 0.42 + rnd() * 0.3, 12, colour, rnd);
  };
  for (let i = 0; i < 64 * dense; i++) wild((i % 2 ? 1 : -1) * (FOOT.half + 0.08 + rnd() ** 1.4 * 1.9), FOOT.front - 0.2 + rnd() * 3.6);
  for (const [x, z, r] of OLD_TREES) {
    for (let i = 0; i < 8; i++) {
      const a = i * 0.785 + rnd() * 0.5;
      wild(x + Math.cos(a) * (r * 1.5 + 0.1), z + Math.sin(a) * (r * 1.5 + 0.1));
    }
  }
  // Ferns along both edges of the way, and small ones in its joints.
  for (let i = 0; i < 120; i++) {
    const s = pick(STEPS, rnd);
    const side = rnd() < 0.5 ? -1 : 1;
    const joint = rnd() < 0.3;
    const x = side * (s.half + (joint ? -rnd() * 0.5 : 0.02 + rnd() * 0.35));
    const z = s.front - (joint ? 0.42 : rnd() * 0.35);
    const y = Math.max(surfaceHeight(x, z), groundHeight(x, z));
    colour.setRGB(0.92, 1.05, 0.72).multiplyScalar(0.75 + rnd() * 0.35);
    fern(ferns, x, y, z, joint ? 0.17 + rnd() * 0.12 : 0.36 + rnd() * 0.3, joint ? 7 : 12, colour, rnd);
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** `dense`: phones get fewer, larger twigs that cover the same sky. */
function plantCanopy(cards: LeafCards, boughs: Bough[], dense: { count: number; size: number }, rnd: Rnd): void {
  const greens: Array<[number, number, number]> = [[0.8, 1.05, 0.8], [0.66, 0.95, 0.8], [0.95, 1.1, 0.72], [0.55, 0.82, 0.72]];
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const colour = new THREE.Color();
  const grow = new THREE.Vector3();
  // Twigs along every bough, left and right in turn.
  for (const bough of boughs) {
    const length = bough.getLength();
    const twigs = Math.max(3, Math.round(length * 3.1));
    const tone = pick(greens, rnd);
    for (let i = 0; i <= twigs; i++) {
      const t = 0.22 + (0.78 * i) / twigs;
      bough.getPoint(t, at);
      bough.getTangent(t, grow);
      if (i < twigs) grow.applyAxisAngle(UP, (i % 2 ? 1 : -1) * (0.6 + rnd() * 0.6));
      grow.y += (rnd() - 0.6) * 0.45;
      colour.setRGB(...tone).multiplyScalar(0.42 + rnd() * 0.6);
      cards.spray(at, grow, (0.6 + rnd() * 0.42) * dense.size, LEAF.canopy, colour, rnd);
    }
  }
  // The roof of the forest above them: crowns of trees that stand farther up the slope.
  for (let i = 0; i < 5200 * dense.count; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 21 * Math.sqrt(rnd());
    at.set(Math.cos(a) * d, 11.5 + rnd() * 6 - d * 0.12, 3 + Math.sin(a) * d);
    // Thin places, where the sky and the sun come through.
    const gap = Math.sin(at.x * 0.9 + 1) * Math.sin(at.z * 0.8 + 2) + 0.5 * Math.sin(at.x * 2.1 - at.z * 1.7);
    if (gap > 0.22) continue;
    if (Math.abs(at.x) < 2.4 && at.z < -1 && at.y < 15) continue;
    const dir = rnd() * Math.PI * 2;
    grow.set(Math.cos(dir), (rnd() - 0.6) * 0.5, Math.sin(dir));
    colour.setRGB(...pick(greens, rnd)).multiplyScalar(0.4 + rnd() * 0.65);
    cards.spray(at, grow, (0.95 + rnd() * 0.55) * dense.size, LEAF.canopy, colour, rnd);
  }
  // Young trees behind the shrine, seen between the trunks.
  for (let i = 0; i < 150; i++) {
    const x = (rnd() - 0.5) * 26;
    const z = -4 - rnd() * 10;
    const y = 0.2 + rnd() * 6;
    if (Math.abs(x - 0.15) < 1.7) continue;
    const r = 0.5 + rnd() * 0.8;
    at.set(x, y, z);
    size.set(r * 1.4, r * 0.55, r);
    colour.setRGB(...pick(greens, rnd));
    cards.clump(at, size, 18, 0.8, LEAF.canopy, colour, rnd);
  }
}

/** One small leaf, 1 long, slightly curled. */
function leafShape(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.bezierCurveTo(0.32, -0.2, 0.26, 0.24, 0, 0.5);
  shape.bezierCurveTo(-0.26, 0.24, -0.32, -0.2, 0, -0.5);
  const g = new THREE.ShapeGeometry(shape, 5).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(p.getX(i)) * 0.45 + p.getZ(i) ** 2 * 0.3);
  g.computeVertexNormals();
  return g;
}

/** Single fallen leaves on the steps. */
function buildFallen(rnd: Rnd, grid: HeightGrid, material: THREE.Material): THREE.InstancedMesh {
  const g = leafShape();
  const count = 900;
  const mesh = new THREE.InstancedMesh(g, material, count);
  const m = new THREE.Matrix4();
  const colour = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const s = pick(STEPS, rnd);
    // They gather in the corner under the next riser and at the sides.
    const z = s.front - 0.5 + rnd() ** 1.6 * 0.5 + (s === FOOT ? rnd() * 2 : 0);
    const x = (rnd() < 0.5 ? rnd() * 2 - 1 : (rnd() < 0.5 ? -1 : 1) * (1 - rnd() ** 2 * 0.4)) * s.half * 1.1;
    const size = 0.035 + rnd() * 0.05;
    m.makeRotationFromEuler(new THREE.Euler((rnd() - 0.5) * 0.7, rnd() * 6.3, (rnd() - 0.5) * 0.7));
    m.scale(new THREE.Vector3(size, size, size * 1.35)).setPosition(x, grid.height(x, z) + 0.012, z);
    mesh.setMatrixAt(i, m);
    colour.setHSL(0.06 + rnd() * 0.07, 0.35 + rnd() * 0.3, 0.1 + rnd() * 0.17);
    mesh.setColorAt(i, colour);
  }
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Leaves that let go in the wind and flutter down. Where each one is depends on the time alone
 * (see fallingMaterial), so a recorded film shows the same leaves every time.
 */
function buildFalling(rnd: Rnd, grid: HeightGrid, count: number): THREE.InstancedMesh {
  const g = leafShape();
  const mesh = new THREE.InstancedMesh(g, fallingMaterial(), count);
  const landing = new Float32Array(count * 4);
  const nature = new Float32Array(count * 4);
  const colour = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // Most come down over the way, where one looks.
    const wide = rnd() < 0.7;
    const x = (rnd() - 0.5) * (wide ? 4.4 : 11);
    const z = wide ? 0.6 + rnd() * 10 : -3 + rnd() * 15;
    const onGrid = Math.abs(x) < 4.9 && z > -2.9 && z < 13.9;
    const floor = Math.max(onGrid ? grid.height(x, z) : -99, surfaceHeight(x, z)) + 0.015;
    // Half of them let go together, when a gust goes through the trees.
    landing.set([x, floor, z, rnd() < 0.5 ? 0.02 + rnd() * 0.16 : rnd()], i * 4);
    nature.set([0.075 + rnd() * 0.055, 5 + rnd() * 3.5, rnd() * 6.283, rnd()], i * 4);
    const kind = rnd();
    if (kind < 0.45) colour.setHSL(0.21 + rnd() * 0.05, 0.55, 0.3 + rnd() * 0.1);
    else if (kind < 0.85) colour.setHSL(0.11 + rnd() * 0.04, 0.8, 0.4 + rnd() * 0.12);
    else colour.setHSL(0.03 + rnd() * 0.03, 0.75, 0.3 + rnd() * 0.1);
    mesh.setColorAt(i, colour);
    mesh.setMatrixAt(i, new THREE.Matrix4());
  }
  g.setAttribute('aLanding', new THREE.InstancedBufferAttribute(landing, 4));
  g.setAttribute('aNature', new THREE.InstancedBufferAttribute(nature, 4));
  mesh.frustumCulled = false;
  return mesh;
}

export function buildForest(baker: SurfaceBaker, atlas: THREE.Texture, phone: boolean): { object: THREE.Group; pillars: Pillar[]; lanterns: THREE.Object3D; drips: THREE.Object3D } {
  const group = new THREE.Group();
  const rnd = seeded(20261231);
  const add = (mesh: THREE.Object3D, casts = true) => {
    mesh.traverse((o) => {
      o.castShadow = casts;
      o.receiveShadow = true;
    });
    group.add(mesh);
  };

  const stones = buildStones(rnd);
  const grid = new HeightGrid(-5, -3, 5, 14, (x, z) => groundHeight(x, z) - 0.1);
  for (const s of stones) grid.add(s);
  const white = (g: THREE.BufferGeometry) => tint(g, '#ffffff');
  const rock = earthMaterial(baker.rock(), 'stone');
  add(new THREE.Mesh(merge(stones.map((g) => white(grid.bake(g)))), rock));
  const floor = earthMaterial(baker.litter(), 'floor');
  add(new THREE.Mesh(white(grid.bake(buildFloor(64, 130, 0, 0.13))), floor));

  add(buildHokora({ wood: timberMaterial(baker.wood(), 'wood'), copper: timberMaterial(baker.rock(), 'copper'), iron: ironMaterial() }));

  const old = oldTrees();
  // A slender tree gives way where an old one stands.
  const slender = pictureTrunks().filter((t) => old.every((o) => Math.hypot(t.base.x - o.base.x, t.base.z - o.base.z) > o.radius + t.radius + 0.25));
  const framed = [...slender, ...old];
  const around = [...framed, ...wildTrunks(framed, rnd)];
  const trunks = [...around, ...backTrees(around)];
  const boughs: Bough[] = [];
  const shapes = trunks.map((t) => trunkGeometry(t, rnd, boughs));
  const bark = timberMaterial(baker.bark(), 'bark');
  add(new THREE.Mesh(shadeTrunks(merge(shapes.flatMap((s) => s.trunk))), bark));
  // Thin and high: their shade is lost in that of the leaves.
  add(new THREE.Mesh(shadeTrunks(merge(shapes.flatMap((s) => s.limbs))), bark), false);

  const look = foliageMaterial(atlas);
  const near = foliageMaterial(atlas, true);
  const low: Undergrowth = {
    shrubs: { evergreen: new LeafCards(), wheel: new LeafCards(), sasa: new LeafCards(), fine: new LeafCards() },
    ferns: new LeafCards(),
    far: new LeafCards(),
    dense: phone ? 0.5 : 1,
  };
  plantBushes(low, rnd);
  plantSunlit(low, rnd);
  plantBehind(low, trunks);
  for (const kind of Object.keys(SHRUBS) as Shrub[]) add(low.shrubs[kind].build(near, SHRUBS[kind]()));
  add(low.ferns.build(near, frond()));
  add(low.far.build(look));
  // The canopy's shade is already in the sun flecks.
  const high = new LeafCards();
  plantCanopy(high, boughs, phone ? { count: 0.6, size: 1.25 } : { count: 1, size: 1 }, rnd);
  add(high.build(look), false);
  add(buildFallen(rnd, grid, fallenMaterial()), false);
  add(buildFalling(rnd, grid, phone ? 100 : 190), false);
  const pillars = trunks.map((t) => ({ base: t.base.toArray(), through: t.through.toArray(), radius: t.radius }));
  const height = (x: number, z: number) => grid.height(x, z);
  const lanterns = buildLanterns(rock, height);
  const drips = buildDrips(height);
  group.add(lanterns, drips);
  return { object: group, pillars, lanterns, drips };
}

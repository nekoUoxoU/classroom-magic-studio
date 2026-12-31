import * as THREE from 'three';
import { board, grainUv, merge, tint } from './build';

/** The small wooden shrine. It faces +z, stands on y = 0 and is about 1.55 m tall. */

// Tints over the timber texture: 1 is the bare board.
const POST = '#f2dccb';
const PLANK = ['#cfc3b8', '#b9afa8', '#dcd0c2'];
const DARK = '#4a4644';
const BEAM = '#8e8078';
const BARGE = '#c9a78f';

const EAVE = 0.86;
const PEAK_Y = 1.3;

/** Height of the roof's surface over its half width: round at the ridge, turned up at the eaves. */
export function roofHeight(x: number): number {
  const t = Math.min(1, Math.abs(x) / EAVE);
  const fall = 0.5 * t + 0.5 * t * t * (3 - 2 * t);
  return PEAK_Y - 0.34 * fall + 0.96 * Math.max(0, t - 0.75) ** 2;
}

/** A band that follows the roof line between x0 and x1, `from`..`to` below it. */
function roofBand(from: number, to: number, x0: number, x1: number, z0: number, z1: number, colour: string, tip = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = Math.max(2, Math.ceil((x1 - x0) / 0.05));
  // `tip` lifts the lower edge of a sheet, so that it overlaps the next one.
  const y = (x: number) => roofHeight(x) + (tip * (Math.abs(x) - Math.min(Math.abs(x0), Math.abs(x1)))) / Math.abs(x1 - x0);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    if (i === 0) s.moveTo(x, y(x) - from);
    else s.lineTo(x, y(x) - from);
  }
  for (let i = n; i >= 0; i--) {
    const x = x0 + ((x1 - x0) * i) / n;
    s.lineTo(x, y(x) - to);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0);
  return tint(grainUv(g, 0), colour);
}

function disc(radius: number, depth: number, x: number, y: number, z: number, colour: string) {
  return tint(grainUv(new THREE.CylinderGeometry(radius, radius, depth, 24).rotateX(Math.PI / 2).translate(x, y, z), 1), colour);
}

/** Less sky reaches what lies deep under the eaves. */
function shadeUnderEaves(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position;
  const c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const deep = THREE.MathUtils.smoothstep(p.getY(i), 0.35, 1.0) * THREE.MathUtils.smoothstep(0.52 - p.getZ(i), 0, 0.25);
    const foot = 0.6 + 0.4 * THREE.MathUtils.smoothstep(p.getY(i), 0.02, 0.25);
    const k = (1 - 0.62 * deep) * foot;
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

export function buildHokora(materials: { wood: THREE.Material; copper: THREE.Material; iron: THREE.Material }): THREE.Group {
  const wood: THREE.BufferGeometry[] = [];
  const copper: THREE.BufferGeometry[] = [];
  const iron: THREE.BufferGeometry[] = [];
  const front = 0.3;
  const back = -0.62;

  // Floor and walls.
  wood.push(board(1.18, 0.07, 1.16, 0, 0.035, -0.1, BEAM));
  wood.push(board(0.92, 0.95, 0.03, 0, 0.5, back, DARK));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) wood.push(board(0.03, 0.95, 0.172, s * 0.445, 0.5, back + 0.13 + i * 0.176, PLANK[i % 3]));
    wood.push(board(0.1, 0.92, 0.1, s * 0.46, 0.52, front, POST));
    wood.push(board(0.09, 0.92, 0.09, s * 0.46, 0.52, back, BEAM));
    // Boards that close the deep eaves at the sides, and the arms that carry them.
    wood.push(board(0.03, 0.2, 1.16, s * 0.69, 0.87, -0.12, DARK));
    wood.push(board(0.34, 0.06, 0.08, s * 0.6, 0.92, front - 0.02, BEAM));
    wood.push(board(0.34, 0.06, 0.08, s * 0.6, 0.92, back, BEAM));
  }
  // Doors: planks with a gap in the middle, held by two battens.
  wood.push(board(0.84, 0.82, 0.03, 0, 0.47, front - 0.05, '#2c2826'));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      wood.push(board(0.12, 0.72, 0.03, s * (0.068 + i * 0.124), 0.45, front - 0.025, PLANK[(i + (s > 0 ? 1 : 0)) % 3]));
    }
    wood.push(board(0.372, 0.045, 0.022, s * 0.192, 0.25, front - 0.002, BEAM));
    wood.push(board(0.372, 0.04, 0.022, s * 0.192, 0.72, front - 0.002, BEAM));
    iron.push(disc(0.03, 0.014, s * 0.056, 0.425, front - 0.004, '#3b3430'));
    iron.push(tint(grainUv(new THREE.TorusGeometry(0.04, 0.0075, 10, 32).rotateX(-0.12).translate(s * 0.056, 0.388, front + 0.008), 1), '#4a423c'));
    for (const y of [0.25, 0.72]) for (const x of [0.07, 0.19, 0.31]) iron.push(disc(0.0085, 0.008, s * x, y, front + 0.012, '#3b3430'));
  }
  wood.push(board(0.82, 0.05, 0.1, 0, 0.09, front, POST));
  // Beams over the doors, and the dark gable behind the edge boards.
  wood.push(board(1.12, 0.08, 0.12, 0, 0.855, front, POST));
  wood.push(board(1.26, 0.065, 0.14, 0, 0.965, front + 0.01, BEAM));
  wood.push(shadeGable(roofBand(0.09, 0.42, -0.6, 0.6, front - 0.06, front - 0.02, DARK)));
  wood.push(board(0.075, 0.24, 0.05, 0, 1.09, front, BEAM));
  wood.push(board(1.0, 0.07, 0.1, 0, 0.95, back, BEAM));
  wood.push(shadeGable(roofBand(0.07, 0.36, -0.6, 0.6, back - 0.01, back + 0.03, PLANK[0])));

  // Roof boards and the boards along the front edge, following the curve.
  wood.push(roofBand(0.03, 0.075, -EAVE + 0.03, EAVE - 0.03, back - 0.2, front + 0.22, BEAM));
  wood.push(roofBand(0.05, 0.14, -EAVE + 0.05, EAVE - 0.05, front + 0.2, front + 0.235, BARGE));
  // Rafters under the eaves.
  for (let i = 0; i < 9; i++) {
    for (const s of [-1, 1]) {
      const z = back - 0.1 + i * 0.13;
      wood.push(s < 0 ? roofBand(0.075, 0.115, -EAVE + 0.07, -0.45, z, z + 0.04, BEAM) : roofBand(0.075, 0.115, 0.45, EAVE - 0.07, z, z + 0.04, BEAM));
    }
  }
  // Copper sheets in overlapping rows, joints staggered.
  const rows = 9;
  const z0 = back - 0.23;
  const z1 = front + 0.27;
  for (let r = 0; r < rows; r++) {
    const a = (EAVE * r) / rows;
    const b = (EAVE * (r + 1)) / rows + 0.012;
    const joints = [z0];
    for (let z = z0 + (r % 2 ? 0.14 : 0.28); z < z1 - 0.05; z += 0.28) joints.push(z);
    joints.push(z1);
    for (let j = 0; j + 1 < joints.length; j++) {
      for (const s of [-1, 1]) {
        const x0 = s < 0 ? -b : a;
        const x1 = s < 0 ? -a : b;
        copper.push(roofBand(-0.004, 0.03, x0, x1, joints[j], joints[j + 1] - 0.0025, '#ffffff', 0.011));
      }
    }
  }
  // The carved pendant under the peak.
  const pendant = new THREE.Shape();
  pendant.moveTo(-0.15, 0.03);
  pendant.quadraticCurveTo(-0.18, -0.05, -0.1, -0.07);
  pendant.quadraticCurveTo(-0.04, -0.075, 0, -0.13);
  pendant.quadraticCurveTo(0.04, -0.075, 0.1, -0.07);
  pendant.quadraticCurveTo(0.18, -0.05, 0.15, 0.03);
  pendant.quadraticCurveTo(0, 0.075, -0.15, 0.03);
  // Three oval openings, the outer two leaning towards the middle.
  const ovals: Array<[number, number, number, number, number]> = [[-0.083, -0.008, 0.025, 0.041, -0.75], [0, -0.01, 0.023, 0.031, 0], [0.083, -0.008, 0.025, 0.041, 0.75]];
  for (const [x, y, w, h, turn] of ovals) {
    pendant.holes.push(new THREE.Path().absellipse(x, y, w, h, 0, Math.PI * 2, true, turn));
    // It is dark inside.
    const inside = new THREE.ShapeGeometry(new THREE.Shape().absellipse(x, y, w + 0.004, h + 0.004, 0, Math.PI * 2, false, turn), 24).toNonIndexed();
    wood.push(tint(grainUv(inside.translate(0, 1.16, front + 0.238), 0), '#1c1917'));
  }
  const carved = new THREE.ExtrudeGeometry(pendant, { depth: 0.022, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 16 });
  wood.push(tint(grainUv(carved.translate(0, 1.16, front + 0.235), 0), BARGE));
  // Ridge and its scalloped end tile.
  copper.push(board(0.13, 0.075, front - back + 0.44, 0, PEAK_Y + 0.03, (front + back) / 2, '#dddddd'));
  copper.push(board(0.17, 0.02, front - back + 0.47, 0, PEAK_Y + 0.075, (front + back) / 2, '#ffffff'));
  const crest = new THREE.Shape();
  const bumps: Array<[number, number, number]> = [[0.165, 1.33, 0.038], [0.128, 1.38, 0.038], [0.088, 1.425, 0.038], [0.045, 1.46, 0.036], [0, 1.5, 0.042]];
  crest.moveTo(0.2, 1.29);
  for (const [x, y, r] of bumps) crest.absarc(x, y, r, x === 0 ? -0.2 : -0.6, x === 0 ? Math.PI + 0.2 : 1.9, false);
  for (const [x, y, r] of bumps.slice(0, -1).reverse()) crest.absarc(-x, y, r, Math.PI - 1.9, Math.PI + 0.6, false);
  crest.lineTo(-0.2, 1.29);
  crest.quadraticCurveTo(0, 1.35, 0.2, 1.29);
  const tile = new THREE.ExtrudeGeometry(crest, { depth: 0.05, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 10 });
  const ornament = [
    tint(grainUv(tile.translate(0, 0, front + 0.2), 1), '#b0a89c'),
    disc(0.045, 0.03, 0, 1.395, front + 0.26, '#d8d0c0'),
    tint(grainUv(new THREE.TorusGeometry(0.052, 0.007, 8, 28).translate(0, 1.395, front + 0.275), 1), '#d8d0c0'),
  ];
  for (const g of ornament) copper.push(g.translate(0, -1.3, 0).scale(0.8, 0.8, 1).translate(0, 1.315, 0));

  const group = new THREE.Group();
  group.add(new THREE.Mesh(shadeUnderEaves(merge(wood)), materials.wood));
  group.add(new THREE.Mesh(merge(copper), materials.copper));
  group.add(new THREE.Mesh(merge(iron), materials.iron));
  group.position.set(0, 0, -0.1);
  return group;
}

function shadeGable(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = g.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 0.5, c.getY(i) * 0.5, c.getZ(i) * 0.5);
  return g;
}

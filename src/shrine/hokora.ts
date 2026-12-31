import * as THREE from 'three';
import { box, merge, tint } from './build';

/** The small wooden shrine. It faces +z, stands on y = 0 and is about 1.55 m tall. */

const POST = '#7d6a62';
const PLANK = ['#6a6160', '#625a5c', '#706662'];
const DARK = '#2c3343';
const BEAM = '#4a4449';
const BARGE = '#7a5f55';
const ROOF = '#4a6069';
const METAL = '#2b2a33';

const EAVE = 0.86;
const PEAK_Y = 1.3;

/** Height of the roof's surface over its half width: round at the ridge, turned up at the eaves. */
export function roofHeight(x: number): number {
  const t = Math.min(1, Math.abs(x) / EAVE);
  const fall = 0.5 * t + 0.5 * t * t * (3 - 2 * t);
  return PEAK_Y - 0.34 * fall + 0.06 * Math.max(0, t - 0.75) ** 2 * 16;
}

/** A band that follows the roof line from eave to eave, `from`..`to` below it. */
function roofBand(from: number, to: number, reach: number, z0: number, z1: number, colour: string): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const x = -reach + (2 * reach * i) / n;
    if (i === 0) s.moveTo(x, roofHeight(x) - from);
    else s.lineTo(x, roofHeight(x) - from);
  }
  for (let i = n; i >= 0; i--) {
    const x = -reach + (2 * reach * i) / n;
    s.lineTo(x, roofHeight(x) - to);
  }
  return tint(new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0), colour);
}

function disc(radius: number, depth: number, x: number, y: number, z: number, colour: string) {
  return tint(new THREE.CylinderGeometry(radius, radius, depth, 20).rotateX(Math.PI / 2).translate(x, y, z), colour);
}

export function buildHokora(material: THREE.Material): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const add = (...g: THREE.BufferGeometry[]) => parts.push(...g);
  const front = 0.3;
  const back = -0.62;

  // Floor and walls.
  add(box(1.16, 0.07, 1.12, 0, 0.035, -0.12, BEAM));
  add(box(0.92, 0.95, 0.03, 0, 0.5, back, DARK));
  for (const s of [-1, 1]) {
    add(box(0.03, 0.95, front - back, s * 0.455, 0.5, (front + back) / 2, '#3b414e'));
    add(box(0.1, 0.92, 0.1, s * 0.46, 0.52, front, POST));
    add(box(0.09, 0.92, 0.09, s * 0.46, 0.52, back, BEAM));
    // The sides' deep eaves, seen as dark boards hanging under the roof.
    add(box(0.05, 0.24, 1.2, s * 0.67, 0.84, -0.1, '#26364a'));
    add(box(0.3, 0.05, 0.07, s * 0.58, 0.93, front - 0.02, BEAM));
  }
  // Doors: planks with a gap in the middle.
  add(box(0.84, 0.82, 0.03, 0, 0.47, front - 0.05, '#211f2a'));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      add(box(0.119, 0.7, 0.03, s * (0.068 + i * 0.124), 0.44, front - 0.025, PLANK[(i + (s > 0 ? 1 : 0)) % 3]));
    }
    add(box(0.37, 0.035, 0.02, s * 0.192, 0.3, front - 0.004, '#4d454b'));
    add(box(0.37, 0.028, 0.02, s * 0.192, 0.74, front - 0.004, '#4d454b'));
    add(disc(0.03, 0.02, s * 0.052, 0.33, front + 0.004, METAL));
    add(tint(new THREE.TorusGeometry(0.043, 0.011, 8, 24).translate(s * 0.052, 0.31, front + 0.016), METAL));
  }
  // Beams over the doors, and the dark gable behind the boards.
  add(box(1.1, 0.075, 0.12, 0, 0.865, front, BEAM));
  add(box(1.22, 0.06, 0.13, 0, 0.965, front + 0.01, '#5a4d4e'));
  add(roofBand(0.09, 0.42, 0.6, front - 0.05, front - 0.02, '#1f2536'));
  add(box(0.07, 0.24, 0.05, 0, 1.08, front + 0.0, BEAM));

  // Roof: a thick skin, a second layer under it, and the boards along the front edge.
  add(roofBand(0, 0.055, EAVE, back - 0.22, front + 0.26, ROOF));
  add(roofBand(0.055, 0.095, EAVE - 0.04, back - 0.18, front + 0.2, '#2f4150'));
  add(roofBand(0.075, 0.155, EAVE - 0.05, front + 0.2, front + 0.235, BARGE));
  // The carved pendant under the peak.
  const pendant = new THREE.Shape();
  pendant.moveTo(-0.15, 0.03);
  pendant.quadraticCurveTo(-0.17, -0.06, -0.09, -0.075);
  pendant.quadraticCurveTo(0, -0.14, 0.09, -0.075);
  pendant.quadraticCurveTo(0.17, -0.06, 0.15, 0.03);
  pendant.quadraticCurveTo(0, 0.075, -0.15, 0.03);
  add(tint(new THREE.ExtrudeGeometry(pendant, { depth: 0.025, bevelEnabled: false }).translate(0, 1.15, front + 0.23), '#54464a'));
  for (const [x, y] of [[-0.09, 1.135], [-0.045, 1.155], [0, 1.16], [0.045, 1.155], [0.09, 1.135]]) {
    add(disc(0.016, 0.012, x, y, front + 0.257, '#171825'));
  }
  // Ridge and its scalloped end tile.
  add(box(0.12, 0.09, front - back + 0.42, 0, PEAK_Y + 0.03, (front + back) / 2, '#3c505c'));
  const crest: Array<[number, number, number]> = [[0, 1.47, 0.045], [0, 1.52, 0.032]];
  for (const s of [-1, 1]) {
    crest.push([s * 0.045, 1.455, 0.04], [s * 0.085, 1.42, 0.042], [s * 0.125, 1.375, 0.042], [s * 0.165, 1.33, 0.038]);
  }
  for (const [x, y, r] of crest) add(disc(r, 0.09, x, y, front + 0.22, '#46535e'));
  add(tint(new THREE.CylinderGeometry(0.15, 0.17, 0.085, 3, 1).rotateX(Math.PI / 2).translate(0, 1.37, front + 0.22), '#3d4a56'));
  add(disc(0.045, 0.02, 0, 1.38, front + 0.27, '#56656e'));

  const mesh = new THREE.Mesh(merge(parts), material);
  mesh.position.set(0, 0, -0.1);
  return mesh;
}

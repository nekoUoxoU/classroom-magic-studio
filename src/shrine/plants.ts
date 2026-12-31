import * as THREE from 'three';
import { FROND_WIDTH, seeded, type Rnd } from './layout';
import { BLADE } from './paint';

/**
 * Plants near the way are modelled leaf by leaf: every blade is a small folded, drooping sheet of
 * its own, so that light and shade fall between them. (Farther ones are flat cards, see build.ts.)
 */

/** Vertices of leaves of one plant. Its uv lies inside one quarter of the leaf texture. */
class Sheets {
  private readonly p: number[] = [];
  private readonly uv: number[] = [];
  private readonly ix: number[] = [];

  /** A strip through `middle` points, `across` its half width as a vector at each of them. */
  strip(middle: THREE.Vector3[], across: THREE.Vector3[], fold: THREE.Vector3[], uv: (u: number, v: number) => [number, number]): void {
    const first = this.p.length / 3;
    const rows = middle.length;
    const v = new THREE.Vector3();
    for (let r = 0; r < rows; r++) {
      for (const side of [-1, 0, 1]) {
        v.copy(middle[r]).addScaledVector(across[r], side).addScaledVector(fold[r], Math.abs(side));
        this.p.push(v.x, v.y, v.z);
        this.uv.push(...uv(0.5 + side * 0.5, r / (rows - 1)));
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (const c of [0, 1]) {
        const a = first + r * 3 + c;
        this.ix.push(a, a + 1, a + 4, a, a + 4, a + 3);
      }
    }
  }

  /** One leaf from `from`: `lift` is its slope at the stalk, `droop` how far it bends down. */
  blade(from: THREE.Vector3, heading: number, lift: number, len: number, width: number, droop: number, roll: number, kind: number, rows = 4): void {
    const out = new THREE.Vector3(Math.cos(heading), 0, Math.sin(heading));
    const side = new THREE.Vector3(-Math.sin(heading), 0, Math.cos(heading));
    const up = new THREE.Vector3(0, 1, 0);
    const middle: THREE.Vector3[] = [];
    const across: THREE.Vector3[] = [];
    const fold: THREE.Vector3[] = [];
    const at = from.clone();
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const e = lift - droop * t;
      const along = out.clone().multiplyScalar(Math.cos(e)).addScaledVector(up, Math.sin(e));
      const n = out.clone().multiplyScalar(-Math.sin(e)).addScaledVector(up, Math.cos(e));
      if (r > 0) at.addScaledVector(along, len / (rows - 1));
      middle.push(at.clone());
      const s = side.clone().applyAxisAngle(along, roll);
      n.applyAxisAngle(along, roll);
      across.push(s.multiplyScalar(width / 2));
      fold.push(n.multiplyScalar(width * 0.14));
    }
    this.strip(middle, across, fold, (u, v) => [((kind % 2) + u) / 2, (Math.floor(kind / 2) + v) / 2]);
  }

  /** The stalk, coloured by the midrib of a leaf. */
  stalk(points: THREE.Vector3[], thick: number, kind: number): void {
    const uv = (): [number, number] => [((kind % 2) + 0.5) / 2, (Math.floor(kind / 2) + 0.3) / 2];
    const none = points.map(() => new THREE.Vector3());
    // Thin enough for one ribbon across the usual directions of view.
    const dir = new THREE.Vector3(0.8, 0, 0.6);
    this.strip(points, points.map((_, i) => dir.clone().multiplyScalar(thick * (1 - (0.6 * i) / points.length))), none, uv);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.ix);
    g.computeVertexNormals();
    return g;
  }
}

const TURN = 2.4; // golden angle: no leaf hides the one below it

function stem(rnd: Rnd, height: number): (t: number) => THREE.Vector3 {
  const bx = (rnd() - 0.5) * 0.3;
  const bz = (rnd() - 0.5) * 0.3;
  return (t) => new THREE.Vector3(bx * t * t, height * t, bz * t * t);
}
const pointsOf = (s: (t: number) => THREE.Vector3) => [0, 0.5, 1].map(s);

/** Glossy leaves all the way up a woody twig (camellia, sakaki). */
function evergreen(rnd: Rnd): THREE.BufferGeometry {
  const g = new Sheets();
  const s = stem(rnd, 0.85);
  g.stalk(pointsOf(s), 0.011, BLADE.oval);
  for (let i = 0; i < 11; i++) {
    const t = 0.2 + (0.8 * i) / 10;
    const len = 0.3 + rnd() * 0.12 - t * 0.05;
    g.blade(s(t), i * TURN + rnd() * 0.5, 0.35 + t * 0.6 + rnd() * 0.3, len, len * 0.46, 0.5 + rnd() * 0.6, (rnd() - 0.5) * 0.7, BLADE.oval, 3);
  }
  return g.build();
}

/** A bare stalk with a wheel of long toothed leaves at its top (aoki, hydrangea). */
function wheel(rnd: Rnd): THREE.BufferGeometry {
  const g = new Sheets();
  const s = stem(rnd, 0.62);
  g.stalk(pointsOf(s), 0.014, BLADE.toothed);
  for (let i = 0; i < 9; i++) {
    const t = i < 3 ? 0.5 + i * 0.1 : 0.8 + (i - 3) * 0.04;
    const len = (i < 3 ? 0.5 : 0.52 - (i - 3) * 0.05) * (0.85 + rnd() * 0.3);
    g.blade(s(t), i * TURN + rnd() * 0.4, (i < 3 ? 0.25 : 0.4 + (i - 3) * 0.13) + rnd() * 0.15, len, len * 0.42, 0.75 + rnd() * 0.6, (rnd() - 0.5) * 0.5, BLADE.toothed);
  }
  return g.build();
}

/** Bamboo grass: long blades fanning from thin culms. */
function sasa(rnd: Rnd): THREE.BufferGeometry {
  const g = new Sheets();
  const s = stem(rnd, 0.6);
  g.stalk(pointsOf(s), 0.008, BLADE.long);
  for (let i = 0; i < 8; i++) {
    const t = 0.45 + (0.55 * i) / 7;
    const len = 0.5 + rnd() * 0.22;
    g.blade(s(t), i * TURN + rnd(), 0.5 + rnd() * 0.5, len, len * 0.19, 0.9 + rnd() * 0.8, (rnd() - 0.5) * 0.9, BLADE.long, 4);
  }
  return g.build();
}

/** Fine twigs with many small round leaves (azalea). */
function fine(rnd: Rnd): THREE.BufferGeometry {
  const g = new Sheets();
  const s = stem(rnd, 0.9);
  g.stalk(pointsOf(s), 0.008, BLADE.small);
  for (let i = 0; i < 15; i++) {
    const t = 0.18 + (0.82 * i) / 14;
    const at = s(t);
    const a = i * TURN;
    const off = i % 3 === 0 ? 0.03 : 0.1 * (1.2 - t);
    at.x += Math.cos(a) * off;
    at.z += Math.sin(a) * off;
    const len = 0.19 + rnd() * 0.08;
    g.blade(at, a + rnd() * 0.8, 0.3 + rnd() * 0.7, len, len * 0.56, 0.5 + rnd() * 0.4, (rnd() - 0.5) * 0.8, BLADE.small, 3);
  }
  return g.build();
}

export type Shrub = 'evergreen' | 'wheel' | 'sasa' | 'fine';
export const SHRUBS: Record<Shrub, () => THREE.BufferGeometry> = {
  evergreen: () => evergreen(seeded(3)),
  wheel: () => wheel(seeded(5)),
  sasa: () => sasa(seeded(8)),
  fine: () => fine(seeded(13)),
};

/** A frond that rises, arches over and hangs its tip, towards local +z. */
export function frond(): THREE.BufferGeometry {
  const g = new Sheets();
  const rows = 10;
  const at = new THREE.Vector3();
  const middle: THREE.Vector3[] = [];
  const across: THREE.Vector3[] = [];
  const fold: THREE.Vector3[] = [];
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const e = 1.2 - 1.75 * t ** 1.25;
    if (r > 0) at.add(new THREE.Vector3(0, Math.sin(e), Math.cos(e)).divideScalar(rows - 1));
    middle.push(at.clone());
    across.push(new THREE.Vector3(FROND_WIDTH / 2, 0, 0));
    // The two sides hang a little from the midrib.
    fold.push(new THREE.Vector3(0, -Math.cos(e), Math.sin(e)).multiplyScalar(FROND_WIDTH * (0.07 + 0.08 * t)));
  }
  g.strip(middle, across, fold, (u, v) => [u, v]);
  return g.build();
}

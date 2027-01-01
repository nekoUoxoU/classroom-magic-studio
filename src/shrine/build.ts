import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rnd } from './layout';

/** Gives every vertex one colour and drops the index, so that different shapes can be merged. */
export function tint(geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.clearGroups();
  const c = new THREE.Color(colour);
  const n = g.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return g;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('shrine: parts with different attributes');
  for (const p of parts) p.dispose();
  return g;
}

let boards = 0;

/** Lays the timber texture (1 = 0.5 m across, 1 m along) with the grain along the longest side. */
export function grainUv(g: THREE.BufferGeometry, along: 0 | 1 | 2): THREE.BufferGeometry {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  // Every board is cut from another place of the texture.
  const shift = (++boards * 0.6180339) % 1;
  const uv = new Float32Array(p.count * 2);
  const others = ([0, 1, 2] as const).filter((a) => a !== along);
  for (let i = 0; i < p.count; i++) {
    const [a, b] = others;
    const across = Math.abs(n.getComponent(i, a)) > Math.abs(n.getComponent(i, b)) ? b : a;
    uv[i * 2] = p.getComponent(i, across) * 1.6 + shift;
    uv[i * 2 + 1] = p.getComponent(i, along) * 0.9 + shift * 3;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** A board or post with worn edges. */
export function board(w: number, h: number, d: number, x: number, y: number, z: number, colour: THREE.ColorRepresentation) {
  const along = h >= w && h >= d ? 1 : w >= d ? 0 : 2;
  const raw = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.16);
  return tint(grainUv(raw.translate(x, y, z), along), colour);
}

/** A split and weathered boulder: a block with chipped corners, uneven faces and a walkable top. */
export function boulder(w: number, h: number, d: number, rnd: Rnd): THREE.BufferGeometry {
  const raw = new THREE.BoxGeometry(2, 2, 2, 22, 9, 16);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const g = mergeVertices(raw, 1e-4);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const size = new THREE.Vector3(w / 2, h / 2, d / 2);
  // Flat chips off the edges, each at its own angle.
  const chips = Array.from({ length: 13 }, () => {
    const n = new THREE.Vector3(rnd() * 2 - 1, (rnd() * 2 - 1) * 0.7, rnd() * 2 - 1).normalize();
    const reach = Math.abs(n.x) * size.x + Math.abs(n.y) * size.y + Math.abs(n.z) * size.z;
    return { n, d: reach * (0.74 + rnd() * 0.18) };
  });
  const s = Array.from({ length: 8 }, () => rnd() * 20);
  const wave = (x: number, y: number, z: number, f: number, k: number) =>
    Math.sin(x * f + s[k]) * Math.sin(y * f * 1.3 + s[k + 1]) + Math.sin(z * f * 1.1 + s[k + 2] + x * f * 0.6);
  const tilt = (rnd() - 0.5) * 0.07;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = Math.pow(Math.abs(v.x) ** 7 + Math.abs(v.y) ** 7 + Math.abs(v.z) ** 7, -1 / 7);
    v.multiplyScalar(k).multiply(size);
    for (const c of chips) {
      const over = v.dot(c.n) - c.d;
      if (over > 0) v.addScaledVector(c.n, -over * 0.92);
    }
    const lump = wave(v.x, v.y, v.z, 3.1, 0) * 0.02 + wave(v.x, v.y, v.z, 8.3, 3) * 0.009 + wave(v.z, v.x, v.y, 19, 5) * 0.003;
    const len = Math.max(0.001, v.length());
    v.addScaledVector(v, (lump * 1.2) / len);
    v.y += v.x * tilt;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Heights seen from above, to work out how much sky each point of the ground sees. */
export class HeightGrid {
  private readonly cell = 0.05;
  private readonly nx: number;
  private readonly nz: number;
  private readonly h: Float32Array;

  constructor(private readonly x0: number, private readonly z0: number, x1: number, z1: number, floor: (x: number, z: number) => number) {
    this.nx = Math.ceil((x1 - x0) / this.cell);
    this.nz = Math.ceil((z1 - z0) / this.cell);
    this.h = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) this.h[j * this.nx + i] = floor(x0 + (i + 0.5) * this.cell, z0 + (j + 0.5) * this.cell);
    }
  }

  private index(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.cell);
    const j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }

  /** Raises the grid to an indexed shape's surface. */
  add(g: THREE.BufferGeometry): void {
    const p = g.attributes.position;
    const ix = g.index!;
    const [a, b, c, q] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (let t = 0; t < ix.count; t += 3) {
      a.fromBufferAttribute(p, ix.getX(t));
      b.fromBufferAttribute(p, ix.getX(t + 1));
      c.fromBufferAttribute(p, ix.getX(t + 2));
      const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (this.cell * 0.7));
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n - i; j++) {
          q.copy(a).multiplyScalar((n - i - j) / n).addScaledVector(b, i / n).addScaledVector(c, j / n);
          const at = this.index(q.x, q.z);
          if (at >= 0 && this.h[at] < q.y) this.h[at] = q.y;
        }
      }
    }
  }

  height(x: number, z: number): number {
    const at = this.index(x, z);
    return at < 0 ? 0 : this.h[at];
  }

  /** 0 (closed in) .. 1 (open sky) for a point with this normal. */
  openness(p: THREE.Vector3, n: THREE.Vector3): number {
    let open = 0;
    let all = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const facing = Math.max(0, n.x * dx + n.z * dz) * 0.8 + Math.max(0, n.y) + 0.05;
      let rise = 0;
      for (let r = 0.06; r < 1; r *= 1.45) {
        const at = this.index(p.x + n.x * 0.04 + dx * r, p.z + n.z * 0.04 + dz * r);
        if (at >= 0) rise = Math.max(rise, (this.h[at] - p.y - n.y * 0.03) / r);
      }
      const sine = rise / Math.sqrt(1 + rise * rise);
      open += facing * (1 - sine);
      all += facing;
    }
    return open / all;
  }

  bake(g: THREE.BufferGeometry): THREE.BufferGeometry {
    const p = g.attributes.position;
    const ao = new Float32Array(p.count);
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      ao[i] = this.openness(v.fromBufferAttribute(p, i), n.fromBufferAttribute(g.attributes.normal, i)) ** 1.25;
    }
    g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1));
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** A card, slightly arched, so that none is ever a plain flat sheet. */
function arched(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 2, 3).translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.16 * p.getY(i) ** 2 - 0.35 * p.getX(i) ** 2);
  g.computeVertexNormals();
  return g;
}

/** Cards of foliage, collected first and drawn in one call. */
export class LeafCards {
  private readonly matrices: THREE.Matrix4[] = [];
  private readonly colours: THREE.Color[] = [];
  private readonly leaf: number[] = [];

  /** A sprig that grows from `at` towards `grow`; `own` (0..1) is sunlight that is always on it. */
  add(at: THREE.Vector3, grow: THREE.Vector3, size: number, plant: number, own: number, normal: THREE.Vector3, colour: THREE.Color, rnd: Rnd): void {
    const y = grow.clone().normalize();
    const x = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.5, rnd() - 0.5).cross(y).normalize();
    const z = x.clone().cross(y);
    const m = new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(size, size, size)).setPosition(at);
    this.matrices.push(m);
    this.colours.push(colour.clone());
    this.leaf.push(plant, own, normal.x, normal.z);
  }

  /** A fern frond that arches over towards `heading` (radians, 0 = +z); `lean` tips it outwards. */
  frond(at: THREE.Vector3, heading: number, lean: number, size: number, plant: number, colour: THREE.Color): void {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, heading, 0, 'YXZ'));
    this.matrices.push(new THREE.Matrix4().compose(at, q, new THREE.Vector3(size, size, size)));
    this.colours.push(colour.clone());
    this.leaf.push(plant, 0, Math.sin(heading) * 0.3, Math.cos(heading) * 0.3);
  }

  /** A leafy twig that spreads flat towards the light, as leaves on a branch do. */
  spray(at: THREE.Vector3, grow: THREE.Vector3, size: number, plant: number, colour: THREE.Color, rnd: Rnd): void {
    const y = grow.clone().normalize();
    const face = new THREE.Vector3((rnd() - 0.5) * 0.9, 1, (rnd() - 0.5) * 0.9);
    const x = y.clone().cross(face).normalize();
    const z = x.clone().cross(y);
    this.matrices.push(new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(size, size, size)).setPosition(at));
    this.colours.push(colour.clone());
    this.leaf.push(plant, 0, face.normalize().x, face.z);
  }

  /** A round clump: sprigs grow outwards from inside it, darker the deeper they sit. */
  clump(at: THREE.Vector3, radius: THREE.Vector3, count: number, size: number, plant: number, colour: THREE.Color, rnd: Rnd): void {
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      n.set(rnd() * 2 - 1, rnd() * 1.75 - 0.6, rnd() * 2 - 1);
      if (n.lengthSq() < 0.02) continue;
      n.normalize();
      const depth = rnd();
      const p = n.clone().multiply(radius).multiplyScalar(0.35 + depth * 0.55).add(at);
      const grow = n.clone().addScaledVector(UP, 0.25 + rnd() * 0.5);
      grow.x += (rnd() - 0.5) * 0.7;
      grow.z += (rnd() - 0.5) * 0.7;
      const open = (0.35 + 0.65 * depth) * (0.62 + 0.38 * Math.max(0, n.y + 0.35));
      c.copy(colour).multiplyScalar(open * (0.82 + rnd() * 0.36));
      n.y = Math.max(0, n.y) + 0.25;
      this.add(p, grow, size * (0.75 + rnd() * 0.5), plant, 0, n.normalize(), c, rnd);
    }
  }

  build(look: { material: THREE.Material; depth: THREE.Material }, g: THREE.BufferGeometry = arched()): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(g, look.material, this.matrices.length);
    this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    this.colours.forEach((c, i) => mesh.setColorAt(i, c));
    g.setAttribute('aLeaf', new THREE.InstancedBufferAttribute(new Float32Array(this.leaf), 4));
    mesh.customDepthMaterial = look.depth;
    mesh.frustumCulled = false;
    return mesh;
  }
}

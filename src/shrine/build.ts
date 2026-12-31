import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Rnd = () => number;

/** Gives every vertex one colour, and drops what differs between three's shapes, for merging. */
export function tint(geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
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

export function box(w: number, h: number, d: number, x: number, y: number, z: number, colour: THREE.ColorRepresentation) {
  return tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);
}

/** A worn boulder: a rounded block with an uneven, mostly flat top. */
export function boulder(w: number, h: number, d: number, rnd: Rnd, colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const raw = new THREE.BoxGeometry(2, 2, 2, 12, 7, 9);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const g = mergeVertices(raw, 1e-4);
  const p = g.attributes.position;
  const s = [rnd() * 9, rnd() * 9, rnd() * 9, rnd() * 9];
  const round = 4.2 + rnd() * 2;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const k = Math.pow(Math.abs(x) ** round + Math.abs(y) ** round + Math.abs(z) ** round, -1 / round);
    x *= k;
    y *= k;
    z *= k;
    const lump =
      Math.sin(x * 2.3 + s[0]) * Math.cos(z * 2.1 + s[1]) * 0.07 + Math.sin(x * 5.1 + y * 3 + s[2]) * 0.025;
    x *= 1 + lump + Math.sin(y * 2 + s[3]) * 0.04;
    z *= 1 + Math.sin(x * 2.7 + s[1]) * 0.1 + Math.sin(x * 6 + s[0]) * 0.03;
    y += Math.sin(x * 2.2 + s[2]) * 0.05 + Math.sin(x * 4.6 + s[3]) * 0.03;
    p.setXYZ(i, (x * w) / 2, (y * h) / 2, (z * d) / 2);
  }
  g.computeVertexNormals();
  return tint(g, colour);
}

/** Cards of foliage, collected first and drawn in one call. */
export class LeafCards {
  private readonly rows: number[][] = [];

  add(center: THREE.Vector3, size: number, roll: number, tile: number, own: number, normal: THREE.Vector3, colour: THREE.Color): void {
    this.rows.push([...center.toArray(), size, roll, tile, own, ...normal.toArray(), colour.r, colour.g, colour.b]);
  }

  /** A round clump of leaves. */
  clump(at: THREE.Vector3, radius: THREE.Vector3, count: number, size: number, colour: THREE.Color, rnd: Rnd): void {
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      n.set(rnd() * 2 - 1, rnd() * 1.7 - 0.7, rnd() * 2 - 1);
      if (n.lengthSq() < 0.01) continue;
      n.normalize();
      const p = n.clone().multiply(radius).multiplyScalar(0.72 + rnd() * 0.3).add(at);
      c.copy(colour).multiplyScalar(0.88 + rnd() * 0.24);
      this.add(p, size * (0.75 + rnd() * 0.5), (rnd() - 0.5) * 1.6, rnd() < 0.5 ? 0 : 1, 0, n, c);
    }
  }

  build(material: THREE.Material): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('uv', plane.attributes.uv);
    const pick = (from: number, size: number) =>
      new THREE.InstancedBufferAttribute(new Float32Array(this.rows.flatMap((r) => r.slice(from, from + size))), size);
    g.setAttribute('aCenter', pick(0, 3));
    g.setAttribute('aShape', pick(3, 4));
    g.setAttribute('aNormal', pick(7, 3));
    g.setAttribute('aColour', pick(10, 3));
    g.instanceCount = this.rows.length;
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    return mesh;
  }
}

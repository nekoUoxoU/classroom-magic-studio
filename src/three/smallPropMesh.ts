import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

/**
 * Lighter copies of small imported props, and the nodding of flowers that stand in a vase.
 * Imported props often come as dozens of parts with far more triangles than show at their size:
 * parts that share a material become one mesh, and triangles that change the outline by less than
 * SHAPE_TOLERANCE of the prop's size are dropped.
 */

/** Share of the prop's largest side (0.1 mm on a 27 cm vase). */
const SHAPE_TOLERANCE = 0.0004;
/** Share of the plant's height over which the stem bends; the blossom above keeps its shape. */
export const STEM_SHARE = 0.66;

let simplifierReady = false;
if (MeshoptSimplifier.supported) {
  void MeshoptSimplifier.ready.then(() => {
    simplifierReady = true;
  });
}

/** Where a plant leaves its vase, in the prop's own space. */
export interface VaseRim {
  x: number;
  y: number;
  z: number;
  /** Height from the rim to the top of the plant. */
  plantHeight: number;
}

export interface LightProp {
  parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }>;
}

/** The rim of the part named as a vase or pot, when something stands out of it. */
export function findVaseRim(root: THREE.Object3D): VaseRim | null {
  root.updateMatrixWorld(true);
  const vase = new THREE.Box3();
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && /vase|pot(?![a-z])|花瓶|花びん|植木鉢/i.test(obj.name)) vase.expandByObject(obj);
  });
  if (vase.isEmpty()) return null;
  const toLocal = root.matrixWorld.clone().invert();
  const whole = new THREE.Box3().setFromObject(root).applyMatrix4(toLocal);
  vase.applyMatrix4(toLocal);
  const plantHeight = whole.max.y - vase.max.y;
  if (plantHeight < (whole.max.y - whole.min.y) * 0.15) return null;
  const c = vase.getCenter(new THREE.Vector3());
  return { x: c.x, y: vase.max.y, z: c.z, plantHeight };
}

function simplify(geometry: THREE.BufferGeometry, tolerance: number): THREE.BufferGeometry {
  if (!simplifierReady || !geometry.index) return geometry;
  const position = geometry.attributes.position.array as Float32Array;
  const normal = geometry.attributes.normal.array as Float32Array;
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(geometry.index.array),
    position,
    3,
    normal,
    3,
    [tolerance * 4, tolerance * 4, tolerance * 4], // keep the shading: normals count too
    null,
    0,
    tolerance,
    ['ErrorAbsolute'],
  );
  const [remap, count] = MeshoptSimplifier.compactMesh(indices);
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const size = attr.itemSize;
    const src = attr.array;
    const dst = new Float32Array(count * size);
    for (let v = 0; v < remap.length; v++) {
      if (remap[v] === 0xffffffff) continue;
      for (let k = 0; k < size; k++) dst[remap[v] * size + k] = src[v * size + k];
    }
    out.setAttribute(name, new THREE.BufferAttribute(dst, size));
  }
  out.setIndex(new THREE.BufferAttribute(count > 65535 ? indices : new Uint16Array(indices), 1));
  return out;
}

/** Null when the prop has parts that cannot be joined (animated, several materials on one mesh). */
export function buildLightProp(root: THREE.Object3D): LightProp | null {
  root.updateMatrixWorld(true);
  const toLocal = root.matrixWorld.clone().invert();
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  let ok = true;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !ok) return;
    const src = mesh.geometry;
    const plain =
      !(mesh as THREE.SkinnedMesh).isSkinnedMesh &&
      !(mesh as THREE.InstancedMesh).isInstancedMesh &&
      !Array.isArray(mesh.material) &&
      mesh.visible &&
      src.attributes.position &&
      Object.keys(src.morphAttributes).length === 0 &&
      Object.keys(src.attributes).every((n) => ['position', 'normal', 'uv'].includes(n));
    if (!plain) {
      ok = false;
      return;
    }
    // Plain float copies: glTF may store attributes interleaved or as small integers.
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(src.attributes)) {
      const data = new Float32Array(attr.count * attr.itemSize);
      for (let i = 0; i < attr.count; i++) {
        for (let k = 0; k < attr.itemSize; k++) data[i * attr.itemSize + k] = attr.getComponent(i, k);
      }
      g.setAttribute(name, new THREE.BufferAttribute(data, attr.itemSize));
    }
    if (src.index) g.setIndex(Array.from(src.index.array));
    else g.setIndex(Array.from({ length: src.attributes.position.count }, (_, i) => i));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    const matrix = toLocal.clone().multiply(mesh.matrixWorld);
    if (matrix.determinant() < 0) {
      ok = false;
      return;
    }
    g.applyMatrix4(matrix);
    const material = mesh.material as THREE.Material;
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), g]);
  });
  if (!ok || byMaterial.size === 0) return null;

  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  const tolerance = Math.max(size.x, size.y, size.z) * SHAPE_TOLERANCE;
  const parts: LightProp['parts'] = [];
  for (const [material, geometries] of byMaterial) {
    const merged = mergeGeometries(geometries);
    if (!merged) return null;
    parts.push({ material, geometry: simplify(mergeVertices(merged, tolerance * 0.01), tolerance) });
  }
  return { parts };
}

/**
 * Bends everything above the vase rim towards +X (the room side of the shelf). The bend starts
 * upright at the rim and gets tighter towards the blossom, like a stem giving way to its weight.
 */
export function droopGeometry(source: THREE.BufferGeometry, rim: VaseRim, droopDeg: number): THREE.BufferGeometry {
  const maxAngle = THREE.MathUtils.degToRad(droopDeg);
  const length = rim.plantHeight * STEM_SHARE;
  const angleAt = (t: number) => maxAngle * t * t;
  // Centre line of the bent stem, sampled from the rim upwards.
  const STEPS = 48;
  const lineX = [0];
  const lineY = [0];
  for (let i = 0; i < STEPS; i++) {
    const a = angleAt((i + 0.5) / STEPS);
    lineX.push(lineX[i] + (Math.sin(a) * length) / STEPS);
    lineY.push(lineY[i] + (Math.cos(a) * length) / STEPS);
  }

  const out = source.clone();
  const position = out.attributes.position;
  const normal = out.attributes.normal;
  for (let i = 0; i < position.count; i++) {
    const up = position.getY(i) - rim.y;
    if (up <= 0) continue;
    const t = Math.min(1, up / length);
    const a = angleAt(t);
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    const at = Math.min(STEPS - 1, Math.floor(t * STEPS));
    const f = t * STEPS - at;
    const beyond = Math.max(0, up - length);
    const side = position.getX(i) - rim.x;
    position.setX(i, rim.x + lineX[at] + (lineX[at + 1] - lineX[at]) * f + side * cos + beyond * sin);
    position.setY(i, rim.y + lineY[at] + (lineY[at + 1] - lineY[at]) * f - side * sin + beyond * cos);
    const [nx, ny] = [normal.getX(i), normal.getY(i)];
    normal.setX(i, nx * cos + ny * sin);
    normal.setY(i, ny * cos - nx * sin);
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BUILTIN_TREE_SPECIES,
  getExteriorMood,
  type TreeInstancePlacement,
  generateTreePlacements,
  resolveExteriorMountains,
  ridgeLayerPlacement,
} from '../studio/exterior';
import {
  MOON_BANK_EDGE,
  MOON_BANK_LENGTH,
  MOON_CLOUDS,
  MOON_RADIUS,
  STARRY_SKY,
  moonBankShift,
  moonlightLevel,
  type MoonlitSky,
} from '../studio/nightSky';
import { makaiMoonDirection, resolveMakaiSky, type MakaiSkySettings } from '../studio/makaiSky';
import { cutLeafBackground, neutralizeLeafColor } from '../studio/leafTexture';
import type { LightEnvironment } from '../studio/cinematic';
import { getEnvironmentPreset } from '../studio/presets';
import type {
  ExteriorSettings,
} from '../studio/types';

interface WindUniformSet {
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uLeafDensity: { value: number };
  uTreeModelHeight: { value: number };
}

interface ProceduralSpeciesTemplate {
  id: 'zelkova' | 'cedar' | 'sakura';
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  sprigsGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  foliageMat: THREE.MeshStandardMaterial;
  sprigsMat: THREE.MeshStandardMaterial;
  foliageDepthMat: THREE.MeshDepthMaterial;
  sprigsDepthMat: THREE.MeshDepthMaterial;
  trunkWindUniforms: WindUniformSet;
  foliageWindUniforms: WindUniformSet;
  modelHeight: number;
}

/** Trees of an imported model drawn together, and how far the wind can move a leaf off its place. */
const TREE_GROUP_SIZE = 4;
// Covers the strongest wind (4.0); was 1.2 m when the limit was 2.0.
const TREE_SWAY_MARGIN_M = 2.4;

interface CustomTreeMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  depthMaterial: THREE.MeshDepthMaterial;
  /** Cut-out leaves only: draws their depth first, so that `material` shades each pixel once. */
  prepassMaterial: THREE.MeshDepthMaterial | null;
  isFoliage: boolean;
  windUniforms: WindUniformSet;
  /** The imported model's own material, which the user can edit. */
  source: THREE.MeshStandardMaterial | undefined;
  /** Leaf textures made for this tree: `neutral` is used while a leaf colour is chosen. */
  leafMaps: LeafMaps | null;
}

interface LeafMaps {
  natural: THREE.Texture;
  neutral: THREE.Texture;
  /** The transparency was lost in the file and has been cut out again. */
  cut: boolean;
}

/** Imported trees are brought to this height (m) before the user's height / size settings. */
const TREE_MODEL_HEIGHT = 5.4;

const _dummyObj = new THREE.Object3D();
/** Places a ridge layer for the given mountain height (see ridgeLayerPlacement). */
function placeRidgeLayerMesh(mesh: THREE.Mesh, maxHeight: number, heightScale: number): void {
  const { centerY, scaleY } = ridgeLayerPlacement(maxHeight, heightScale);
  mesh.position.y = centerY;
  mesh.scale.y = scaleY;
}

const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _tmpColorC = new THREE.Color();
const _tmpMatrix = new THREE.Matrix4();

function createCourtyardGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base schoolyard clay-earth & lawn blend
  ctx.fillStyle = '#5f684e';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic earth/grass patches
  for (let i = 0; i < 420; i++) {
    const x = ((i * 73) % 512);
    const y = ((i * 137) % 512);
    const r = 10 + (i % 24);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(84, 98, 62, 0.24)'
        : i % 3 === 1
          ? 'rgba(116, 102, 78, 0.16)'
          : 'rgba(66, 79, 51, 0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine granular soil/blade speckle
  for (let i = 0; i < 1600; i++) {
    const x = ((i * 199 + 17) % 512);
    const y = ((i * 313 + 41) % 512);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

function createBarkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#514135';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 180; i++) {
    const x = (i * 29) % 256;
    const y = (i * 53) % 256;
    const w = 2 + (i % 4);
    const h = 18 + (i % 40);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(28, 20, 15, 0.34)' : 'rgba(98, 82, 68, 0.26)';
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

function createFoliageLeafTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#aebfa3';
  ctx.fillRect(0, 0, 256, 256);

  // Soft depth occlusion mottling + distinct leaf micro-clusters
  for (let i = 0; i < 640; i++) {
    const x = (i * 67 + 13) % 256;
    const y = (i * 113 + 7) % 256;
    const rx = 4 + (i % 6);
    const ry = 2.5 + (i % 4);
    const rot = ((i * 37) % 314) / 100;
    const lum = 138 + ((i * 23) % 108);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${Math.round(lum * 0.87)}, ${lum}, ${Math.round(lum * 0.84)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

/**
 * Alpha-cutout botanical leaf-sprig cluster texture used on perimeter crossed planes
 * to give trees delicate serrated silhouettes instead of solid polygonal balls.
 */
function createLeafSprigCutoutTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Draw 42 clustered oval leaves radiating from center
  for (let i = 0; i < 42; i++) {
    const t = i / 42;
    const ang = i * 2.39996; // Golden angle distribution
    const r = Math.sqrt(t) * 86;
    const cx = 128 + Math.cos(ang) * r;
    const cy = 128 + Math.sin(ang) * r;
    const rx = 20 + (i % 9);
    const ry = 11 + (i % 6);
    const lum = 185 + ((i * 17) % 68);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang + ((i % 3) - 1) * 0.35);
    ctx.fillStyle = `rgba(${Math.round(lum * 0.9)}, ${lum}, ${Math.round(lum * 0.88)}, 1.0)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

function buildSprigClusterCards(
  center: [number, number, number],
  radius: number,
  cluster: number,
  seed: number,
): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
  for (let i = 0; i < angles.length; i++) {
    const p = new THREE.PlaneGeometry(radius * 2.15, radius * 1.9);
    p.rotateY(angles[i] + seed * 0.37);
    p.rotateX((((i + seed) % 3) - 1) * 0.28);
    p.translate(center[0], center[1], center[2]);
    planes.push(preparePartGeometry(p, cluster, center, 1.0));
  }
  const merged = mergeGeometries(planes, false);
  planes.forEach((p) => p.dispose());
  return merged;
}

/**
 * Prepares a BufferGeometry for merging by stripping mismatched attributes
 * and guaranteeing position, normal, uv, plus custom wind/density attributes.
 */
function preparePartGeometry(
  rawGeom: THREE.BufferGeometry,
  clusterRand: number,
  pivot: [number, number, number],
  branchWeight: number,
): THREE.BufferGeometry {
  const g = rawGeom.index ? rawGeom.toNonIndexed() : rawGeom.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only position, normal, uv for clean merging
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }

  const clusterArr = new Float32Array(count);
  const pivotArr = new Float32Array(count * 3);
  const branchArr = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    clusterArr[i] = clusterRand;
    pivotArr[i * 3] = pivot[0];
    pivotArr[i * 3 + 1] = pivot[1];
    pivotArr[i * 3 + 2] = pivot[2];
    branchArr[i] = branchWeight;
  }
  g.setAttribute('aLeafCluster', new THREE.BufferAttribute(clusterArr, 1));
  g.setAttribute('aLeafPivot', new THREE.BufferAttribute(pivotArr, 3));
  g.setAttribute('aBranchWeight', new THREE.BufferAttribute(branchArr, 1));
  return g;
}

function sculptCanopyLobe(
  radius: number,
  detail: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  seed: number,
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1.0 +
      0.16 * Math.sin(x * 3.9 + seed) * Math.cos(z * 3.7 - seed * 0.7) +
      0.09 * Math.sin(y * 5.2 + seed * 1.3);
    pos.setXYZ(i, x * scaleX * n, y * scaleY * n, z * scaleZ * n);
  }
  g.computeVertexNormals();
  return g;
}

function buildBranchSegment(
  start: THREE.Vector3,
  end: THREE.Vector3,
  rBottom: number,
  rTop: number,
  radialSegs = 7,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const geom = new THREE.CylinderGeometry(rTop, rBottom, len, radialSegs, 1);
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geom.applyMatrix4(mat);
  return geom;
}

function buildZelkovaGeometry(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  sprigsGeo: THREE.BufferGeometry;
  height: number;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  // Main slightly curved multi-segment trunk (y = 0 .. 2.75)
  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(0.05, 1.35, -0.04);
  const p2 = new THREE.Vector3(-0.02, 2.7, 0.03);
  trunkParts.push(preparePartGeometry(buildBranchSegment(p0, p1, 0.23, 0.16, 10), 0, [0, 0, 0], 0));
  trunkParts.push(preparePartGeometry(buildBranchSegment(p1, p2, 0.16, 0.11, 9), 0, [0, 0, 0], 0.25));

  // Radiating primary & secondary branches
  const branchTips: Array<[number, number, number]> = [
    [1.05, 3.85, 0.45],
    [-1.12, 3.95, 0.35],
    [0.42, 4.15, -1.02],
    [-0.52, 3.72, -0.92],
    [0.12, 4.55, 0.85],
    [0.02, 4.82, -0.06],
  ];
  for (const [bx, by, bz] of branchTips) {
    const end = new THREE.Vector3(bx, by, bz);
    trunkParts.push(
      preparePartGeometry(buildBranchSegment(p2, end, 0.085, 0.036, 7), 0, [0, 0, 0], 0.55),
    );
  }

  const foliageParts: THREE.BufferGeometry[] = [];
  const lobeSpecs: Array<{
    pos: [number, number, number];
    rad: number;
    sx: number;
    sy: number;
    sz: number;
    cluster: number;
  }> = [
    { pos: [0.0, 4.95, 0.0], rad: 1.05, sx: 1.12, sy: 0.78, sz: 1.12, cluster: 0.15 },
    { pos: [1.05, 4.1, 0.48], rad: 0.92, sx: 1.08, sy: 0.74, sz: 1.05, cluster: 0.25 },
    { pos: [-1.1, 4.15, 0.38], rad: 0.95, sx: 1.1, sy: 0.72, sz: 1.02, cluster: 0.32 },
    { pos: [0.42, 4.35, -1.05], rad: 0.88, sx: 1.05, sy: 0.72, sz: 1.08, cluster: 0.45 },
    { pos: [-0.55, 3.9, -0.94], rad: 0.84, sx: 1.02, sy: 0.7, sz: 1.0, cluster: 0.54 },
    { pos: [0.15, 4.65, 0.92], rad: 0.86, sx: 1.04, sy: 0.72, sz: 1.06, cluster: 0.65 },
    { pos: [1.52, 3.72, -0.25], rad: 0.72, sx: 1.0, sy: 0.68, sz: 1.0, cluster: 0.76 },
    { pos: [-1.45, 3.68, -0.32], rad: 0.7, sx: 1.0, sy: 0.68, sz: 1.0, cluster: 0.84 },
    { pos: [0.65, 5.18, 0.35], rad: 0.68, sx: 1.05, sy: 0.7, sz: 1.0, cluster: 0.92 },
    { pos: [-0.62, 5.12, -0.28], rad: 0.66, sx: 1.0, sy: 0.7, sz: 1.02, cluster: 0.98 },
    { pos: [0.05, 3.62, 1.32], rad: 0.68, sx: 1.05, sy: 0.66, sz: 0.96, cluster: 1.08 },
    { pos: [-0.95, 4.58, 0.82], rad: 0.64, sx: 1.0, sy: 0.68, sz: 1.0, cluster: 1.18 },
    { pos: [0.95, 4.62, -0.62], rad: 0.62, sx: 1.0, sy: 0.68, sz: 1.0, cluster: 1.28 },
  ];

  const sprigParts: THREE.BufferGeometry[] = [];
  lobeSpecs.forEach((spec, idx) => {
    const lobe = sculptCanopyLobe(spec.rad * 0.84, 2, spec.sx, spec.sy, spec.sz, idx * 1.73);
    lobe.translate(spec.pos[0], spec.pos[1], spec.pos[2]);
    foliageParts.push(preparePartGeometry(lobe, spec.cluster, spec.pos, 1.0));
    sprigParts.push(
      buildSprigClusterCards(spec.pos, spec.rad * 0.72, spec.cluster, idx + 1),
    );
  });

  const trunkGeo = mergeGeometries(trunkParts, false);
  const foliageGeo = mergeGeometries(foliageParts, false);
  const sprigsGeo = mergeGeometries(sprigParts, false);
  trunkParts.forEach((p) => p.dispose());
  foliageParts.forEach((p) => p.dispose());
  sprigParts.forEach((p) => p.dispose());

  return { trunkGeo, foliageGeo, sprigsGeo, height: 5.7 };
}

function buildCedarGeometry(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  sprigsGeo: THREE.BufferGeometry;
  height: number;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(0.02, 3.2, 0.01);
  const p2 = new THREE.Vector3(0, 6.2, 0);
  trunkParts.push(preparePartGeometry(buildBranchSegment(p0, p1, 0.21, 0.13, 9), 0, [0, 0, 0], 0));
  trunkParts.push(preparePartGeometry(buildBranchSegment(p1, p2, 0.13, 0.04, 8), 0, [0, 0, 0], 0.35));

  // Lower branch stubs
  for (let i = 0; i < 4; i++) {
    const ang = i * 1.6 + 0.4;
    const by = 1.65 + i * 0.35;
    const start = new THREE.Vector3(0, by, 0);
    const end = new THREE.Vector3(Math.cos(ang) * 0.55, by + 0.12, Math.sin(ang) * 0.55);
    trunkParts.push(
      preparePartGeometry(buildBranchSegment(start, end, 0.045, 0.018, 6), 0, [0, 0, 0], 0.25),
    );
  }

  const foliageParts: THREE.BufferGeometry[] = [];
  // 5 layered jagged conifer needle tiers + tip crown
  const tiers = [
    { y: 2.65, rad: 1.48, h: 1.45, cluster: 0.2 },
    { y: 3.55, rad: 1.32, h: 1.42, cluster: 0.35 },
    { y: 4.45, rad: 1.12, h: 1.38, cluster: 0.52 },
    { y: 5.3, rad: 0.88, h: 1.32, cluster: 0.72 },
    { y: 6.08, rad: 0.62, h: 1.25, cluster: 0.92 },
  ];

  const sprigParts: THREE.BufferGeometry[] = [];
  tiers.forEach((tier, tIdx) => {
    const cone = new THREE.ConeGeometry(tier.rad * 0.92, tier.h, 14, 3);
    const pos = cone.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const jag = 1.0 + 0.18 * Math.sin(ang * 6 + tIdx * 1.7);
      const droop = y < 0 ? -0.14 * Math.abs(Math.sin(ang * 3 + tIdx)) : 0;
      pos.setXYZ(i, x * jag, y + droop, z * jag);
    }
    cone.computeVertexNormals();
    cone.translate(0, tier.y, 0);
    foliageParts.push(preparePartGeometry(cone, tier.cluster, [0, tier.y, 0], 0.85));

    // Add 4 outer needle bough puffs + sprig cards per tier for natural feathered silhouette
    for (let b = 0; b < 4; b++) {
      const ang = (b / 4) * Math.PI * 2 + tIdx * 1.1;
      const dist = tier.rad * 0.54;
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist;
      const py = tier.y - tier.h * 0.15;
      const bough = sculptCanopyLobe(tier.rad * 0.32, 2, 1.12, 0.56, 1.12, tIdx * 3 + b);
      bough.translate(px, py, pz);
      const cluster = Math.min(1.32, tier.cluster + 0.16 + b * 0.09);
      foliageParts.push(preparePartGeometry(bough, cluster, [px, py, pz], 1.0));
      sprigParts.push(
        buildSprigClusterCards([px, py, pz], tier.rad * 0.34, cluster, tIdx * 5 + b),
      );
    }
  });

  const trunkGeo = mergeGeometries(trunkParts, false);
  const foliageGeo = mergeGeometries(foliageParts, false);
  const sprigsGeo = mergeGeometries(sprigParts, false);
  trunkParts.forEach((p) => p.dispose());
  foliageParts.forEach((p) => p.dispose());
  sprigParts.forEach((p) => p.dispose());

  return { trunkGeo, foliageGeo, sprigsGeo, height: 6.7 };
}

function buildSakuraGeometry(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  sprigsGeo: THREE.BufferGeometry;
  height: number;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(-0.08, 1.1, 0.05);
  const p2 = new THREE.Vector3(0.06, 2.05, -0.04);
  trunkParts.push(preparePartGeometry(buildBranchSegment(p0, p1, 0.24, 0.17, 10), 0, [0, 0, 0], 0));
  trunkParts.push(preparePartGeometry(buildBranchSegment(p1, p2, 0.17, 0.12, 9), 0, [0, 0, 0], 0.2));

  // Wide sweeping cherry-tree limbs
  const limbs: Array<[number, number, number]> = [
    [1.38, 3.05, 0.55],
    [-1.42, 3.12, 0.42],
    [0.52, 3.35, -1.25],
    [-0.68, 2.95, -1.08],
    [0.18, 3.85, 0.98],
    [-0.12, 4.05, -0.15],
  ];
  for (const [bx, by, bz] of limbs) {
    const end = new THREE.Vector3(bx, by, bz);
    trunkParts.push(
      preparePartGeometry(buildBranchSegment(p2, end, 0.09, 0.032, 7), 0, [0, 0, 0], 0.55),
    );
  }

  const foliageParts: THREE.BufferGeometry[] = [];
  const blossomClusters: Array<{
    pos: [number, number, number];
    rad: number;
    sx: number;
    sy: number;
    sz: number;
    cluster: number;
  }> = [
    { pos: [0.0, 4.22, 0.0], rad: 1.02, sx: 1.28, sy: 0.62, sz: 1.22, cluster: 0.15 },
    { pos: [1.4, 3.25, 0.55], rad: 0.88, sx: 1.24, sy: 0.58, sz: 1.18, cluster: 0.28 },
    { pos: [-1.42, 3.32, 0.42], rad: 0.9, sx: 1.25, sy: 0.56, sz: 1.15, cluster: 0.38 },
    { pos: [0.55, 3.55, -1.28], rad: 0.82, sx: 1.2, sy: 0.56, sz: 1.15, cluster: 0.48 },
    { pos: [-0.72, 3.12, -1.08], rad: 0.78, sx: 1.18, sy: 0.55, sz: 1.12, cluster: 0.62 },
    { pos: [0.22, 3.92, 1.05], rad: 0.82, sx: 1.18, sy: 0.58, sz: 1.18, cluster: 0.72 },
    { pos: [1.92, 2.95, -0.12], rad: 0.66, sx: 1.15, sy: 0.54, sz: 1.1, cluster: 0.84 },
    { pos: [-1.88, 2.92, -0.25], rad: 0.65, sx: 1.15, sy: 0.54, sz: 1.1, cluster: 0.92 },
    { pos: [-0.85, 3.95, 0.75], rad: 0.64, sx: 1.12, sy: 0.56, sz: 1.12, cluster: 1.02 },
    { pos: [0.88, 4.02, -0.58], rad: 0.62, sx: 1.12, sy: 0.56, sz: 1.12, cluster: 1.14 },
    { pos: [0.05, 3.18, 1.48], rad: 0.62, sx: 1.18, sy: 0.52, sz: 1.05, cluster: 1.26 },
  ];

  const sprigParts: THREE.BufferGeometry[] = [];
  blossomClusters.forEach((spec, idx) => {
    const lobe = sculptCanopyLobe(spec.rad * 0.82, 2, spec.sx, spec.sy, spec.sz, idx * 2.11 + 5);
    lobe.translate(spec.pos[0], spec.pos[1], spec.pos[2]);
    foliageParts.push(preparePartGeometry(lobe, spec.cluster, spec.pos, 1.0));
    sprigParts.push(
      buildSprigClusterCards(spec.pos, spec.rad * 0.72, spec.cluster, idx + 11),
    );
  });

  const trunkGeo = mergeGeometries(trunkParts, false);
  const foliageGeo = mergeGeometries(foliageParts, false);
  const sprigsGeo = mergeGeometries(sprigParts, false);
  trunkParts.forEach((p) => p.dispose());
  foliageParts.forEach((p) => p.dispose());
  sprigParts.forEach((p) => p.dispose());

  return { trunkGeo, foliageGeo, sprigsGeo, height: 4.9 };
}

/**
 * three.js' lighting, minus the work for point lights that do not reach the pixel. The candles and
 * the magic circle never reach the trees, yet each of them cost as much there as the sun does.
 */
const LIGHTS_SKIPPING_UNREACHED = THREE.ShaderChunk.lights_fragment_begin.replace(
  /(getPointLightInfo\([^;]*;[\s\S]*?)(RE_Direct\()/,
  '$1if ( directLight.visible ) $2',
);

function attachWindAndDensityShader(
  material: THREE.Material,
  uniforms: WindUniformSet,
  options: { isFoliage: boolean; isDepth?: boolean },
): void {
  const key = `${options.isFoliage ? 'foliage' : 'trunk'}-${options.isDepth ? 'depth' : 'std'}`;
  material.customProgramCacheKey = () => `exterior-wind-${key}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uLeafDensity = uniforms.uLeafDensity;
    shader.uniforms.uTreeModelHeight = uniforms.uTreeModelHeight;

    const header = `
      uniform float uWindTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform float uLeafDensity;
      uniform float uTreeModelHeight;
      attribute float aLeafCluster;
      attribute vec3 aLeafPivot;
      attribute float aBranchWeight;
    `;

    if (!options.isDepth) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        LIGHTS_SKIPPING_UNREACHED,
      );
    }

    // `invariant`: the depth pre-pass and the shaded pass must agree on every depth to the last bit.
    shader.vertexShader = `invariant gl_Position;\n${header}${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      options.isFoliage
        ? `
        #include <begin_vertex>
        vec3 instOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif

        // Leaf density scales outer canopy sub-clusters smoothly around their branch pivot
        float clusterKeep = 1.0 - smoothstep(uLeafDensity - 0.18, uLeafDensity + 0.04, aLeafCluster);
        float densityPuff = 1.0 + max(0.0, uLeafDensity - 1.0) * 0.28;
        float clusterScale = clusterKeep * densityPuff;
        transformed = aLeafPivot + (transformed - aLeafPivot) * clusterScale;

        // Height-anchored natural sway + twig/leaf flutter (root y=0 remains static)
        float hNorm = clamp(transformed.y / max(0.5, uTreeModelHeight), 0.0, 1.0);
        float gustPhase = dot(instOrigin.xz, uWindDir) * 0.22 - uWindTime * 1.45;
        float gust = 0.65 + 0.35 * sin(gustPhase) + 0.2 * sin(gustPhase * 2.1 + 1.3);

        // Subtle branch bend
        float trunkSway = pow(hNorm, 1.85) * 0.11 * uWindStrength * gust;
        transformed.x += uWindDir.x * trunkSway;
        transformed.z += uWindDir.y * trunkSway;

        // Leaf/twig flutter around branch tips
        float flutterAmp = (0.045 + 0.085 * hNorm) * uWindStrength * (0.4 + 0.6 * aBranchWeight);
        float leafPhase = uWindTime * 3.2 + instOrigin.x * 0.85 + instOrigin.z * 0.65 + aLeafPivot.x * 2.7 + aLeafPivot.y * 2.1;
        transformed.x += sin(leafPhase) * flutterAmp * (0.55 + 0.45 * uWindDir.x);
        transformed.y += cos(leafPhase * 1.35 + aLeafPivot.z) * flutterAmp * 0.55;
        transformed.z += sin(leafPhase * 0.92 + 1.7) * flutterAmp * (0.55 + 0.45 * uWindDir.y);
      `
        : `
        #include <begin_vertex>
        vec3 instOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif

        float hNorm = clamp(transformed.y / max(0.5, uTreeModelHeight), 0.0, 1.0);
        float gustPhase = dot(instOrigin.xz, uWindDir) * 0.22 - uWindTime * 1.45;
        float gust = 0.65 + 0.35 * sin(gustPhase);
        float sway = pow(hNorm, 2.2) * 0.055 * uWindStrength * gust;
        transformed.x += uWindDir.x * sway;
        transformed.z += uWindDir.y * sway;
      `,
    );
  };
}

/**
 * Ensures any imported GLB geometry also carries aLeafCluster/aLeafPivot/aBranchWeight
 * so the shared wind & leaf-density vertex shader runs cleanly without missing-attribute warnings.
 */
function ensureWindAttributesOnImportedGeometry(
  geom: THREE.BufferGeometry,
  modelHeight: number,
  isFoliage: boolean,
): THREE.BufferGeometry {
  const g = geom.clone();
  const pos = g.attributes.position;
  if (!pos) return g;
  const count = pos.count;
  const clusterArr = new Float32Array(count);
  const pivotArr = new Float32Array(count * 3);
  const branchArr = new Float32Array(count);

  const safeH = Math.max(0.5, modelHeight);
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hRatio = THREE.MathUtils.clamp(y / safeH, 0, 1);
    const radial = Math.hypot(x, z);
    // Distribute leaf cluster threshold smoothly across canopy height & outer edge
    const pseudoCluster = isFoliage
      ? THREE.MathUtils.clamp(0.25 + 0.55 * hRatio + 0.35 * Math.min(1, radial / 1.8), 0.1, 1.3)
      : 0.0;
    clusterArr[i] = pseudoCluster;
    pivotArr[i * 3] = x * 0.78;
    pivotArr[i * 3 + 1] = y * 0.92;
    pivotArr[i * 3 + 2] = z * 0.78;
    branchArr[i] = isFoliage ? THREE.MathUtils.clamp(0.35 + hRatio * 0.65, 0.2, 1.0) : hRatio * 0.35;
  }
  g.setAttribute('aLeafCluster', new THREE.BufferAttribute(clusterArr, 1));
  g.setAttribute('aLeafPivot', new THREE.BufferAttribute(pivotArr, 3));
  g.setAttribute('aBranchWeight', new THREE.BufferAttribute(branchArr, 1));
  return g;
}

/** Copies what the trees draw with into plain float attributes, so that any two pieces can be merged. */
function plainTreeGeometry(source: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source;
  if (!flat.attributes.normal) flat.computeVertexNormals();
  const count = flat.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const src = flat.attributes[name];
    const arr = new Float32Array(count * size);
    for (let i = 0; src && i < count; i++) {
      for (let k = 0; k < size; k++) arr[i * size + k] = src.getComponent(i, k);
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.applyMatrix4(matrix);
  if (flat !== source) flat.dispose();
  return out;
}

/** Leaf textures of an imported tree (see leafTexture.ts), or null if the picture can't be read. */
function buildLeafMaps(source: THREE.Texture, hasAlpha: boolean): LeafMaps | null {
  const image = source.image as (CanvasImageSource & { width: number; height: number }) | null;
  if (!image?.width || !image.height) return null;
  const shrink = Math.min(1, 2048 / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * shrink));
  const height = Math.max(1, Math.round(image.height * shrink));
  let pixels: ArrayLike<number>;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0, width, height);
    pixels = ctx.getImageData(0, 0, width, height).data;
  } catch {
    return null;
  }
  const cutPixels = hasAlpha ? null : cutLeafBackground(pixels, width, height);
  const toTexture = (data: Uint8Array<ArrayBuffer>) => {
    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = source.flipY;
    tex.wrapS = source.wrapS;
    tex.wrapT = source.wrapT;
    tex.channel = source.channel;
    tex.offset.copy(source.offset);
    tex.repeat.copy(source.repeat);
    tex.center.copy(source.center);
    tex.rotation = source.rotation;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    // Small cards seen from afar: more samples cost a lot across the many layers and show no difference.
    tex.anisotropy = 1;
    tex.needsUpdate = true;
    return tex;
  };
  const natural = cutPixels ?? pixels;
  return {
    natural: toTexture(Uint8Array.from(natural)),
    neutral: toTexture(Uint8Array.from(neutralizeLeafColor(natural))),
    cut: cutPixels !== null,
  };
}

function copyTreeMaterialLook(
  source: THREE.MeshStandardMaterial | undefined,
  target: THREE.MeshStandardMaterial,
  isFoliage: boolean,
): void {
  if (!source?.color) return;
  target.color.copy(source.color);
  // Leaves stay matte: seen from the classroom, glossy ones turn into flickering white dots.
  target.roughness = isFoliage ? Math.max(0.85, source.roughness ?? 1) : (source.roughness ?? target.roughness);
  target.metalness = isFoliage ? 0 : (source.metalness ?? target.metalness);
  if (source.normalScale) target.normalScale.copy(source.normalScale);
}

/** Lightning as seen in the sky: level already includes strength × 空への影響. */
export interface ExteriorFlashState {
  level: number;
  colorHex: string;
  dir: [number, number, number];
}

export class ExteriorSystem {
  public readonly root: THREE.Group;

  private readonly maxAnisotropy: number;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  // Sky & clouds dome
  private readonly skyDome: THREE.Mesh;
  private readonly skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uBottomColor: { value: THREE.Color };
    uSkyOverrideColor: { value: THREE.Color };
    uSkyOverrideMix: { value: number };
    /** Brightness of the sky as seen through the windows (1 = as drawn). */
    uSkyGain: { value: THREE.Vector3 };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunIntensity: { value: number };
    uSunDiscSize: { value: number };
    uCloudsEnabled: { value: number };
    uCloudAmount: { value: number };
    uCloudBaseColor: { value: THREE.Color };
    uCloudLitColor: { value: THREE.Color };
    uStarAmount: { value: number };
    uWindOffset: { value: THREE.Vector2 };
    uTime: { value: number };
    // 魔界 (all neutral outside 魔界, so the other times draw exactly as before)
    uCloudTime: { value: number };
    uMakai: { value: number };
    uVeil: { value: number };
    uMoonDir: { value: THREE.Vector3 };
    uMoonRadius: { value: number };
    uMoonBody: { value: THREE.Color };
    uMoonRim: { value: THREE.Color };
    uMoonRimIntensity: { value: number };
    uMoonRimWidth: { value: number };
    uMoonGlow: { value: number };
    uMoonFront: { value: number };
    uCloudStretch: { value: number };
    uCloudBand: { value: THREE.Vector2 };
    uCloudOpacity: { value: number };
    uCloudCover: { value: number };
    uGradEnd: { value: number };
    uCloudHorizonBlend: { value: number };
    // Lightning flash (0 = none)
    uFlash: { value: number };
    uFlashColor: { value: THREE.Color };
    uFlashDir: { value: THREE.Vector3 };
    uNightMoon: { value: number };
    // 夜の雰囲気 (uMoonlit 0 = the plain night, drawn as before)
    uMoonlit: { value: number };
    uMoonlitDir: { value: THREE.Vector3 };
    uMoonlitRadius: { value: number };
    uMilkyWay: { value: number };
    uMoonBank: { value: number };
    uMoonBankShift: { value: number };
  };

  // Campus ground, opposite wing & mountain ridges
  private readonly groundMat: THREE.MeshStandardMaterial;
  private readonly exteriorBuildingWindowMat: THREE.MeshStandardMaterial;
  /** The built-in opposite school wing seen through the windows. */
  private campusWing!: THREE.Group;
  /** Holds an imported model that replaces the wing (same base pose as the wing). */
  private campusWingCustom!: THREE.Group;
  private campusWingModel: THREE.Object3D | null = null;
  private readonly ridgeMatNear: THREE.MeshStandardMaterial;
  private readonly ridgeMatFar: THREE.MeshStandardMaterial;
  /** Both ridge layers with their original plane height (for the mountain height setting). */
  private readonly ridgeLayers: { mesh: THREE.Mesh; maxHeight: number }[] = [];
  private appliedMountainScale = 1;

  // Trees & Foreground Scenery
  private readonly foregroundGroup: THREE.Group;
  private readonly treesGroup: THREE.Group;
  private readonly proceduralSpecies: Record<'zelkova' | 'cedar' | 'sakura', ProceduralSpeciesTemplate>;
  /** Imported model used for every tree (null = the built-in species). */
  private treeModel: CustomTreeMeshPart[] | null = null;
  private activeTreeMeshes: THREE.InstancedMesh[] = [];
  private currentInstancedConfigKey = '';

  // Animation state
  private windClockSec = 0;
  private skyClockSec = 0;
  private cloudClockSec = 0;
  private cloudOffset = new THREE.Vector2(0, 0);

  constructor(maxAnisotropy: number, _isSoftwareGl: boolean) {
    this.maxAnisotropy = maxAnisotropy;
    this.root = new THREE.Group();
    this.root.name = 'ExteriorSystemRoot';
    this.foregroundGroup = new THREE.Group();
    this.foregroundGroup.name = 'ExteriorForegroundGroup';
    this.root.add(this.foregroundGroup);

    // =======================================================================
    // 1. ATMOSPHERIC SKY DOME + FBM CLOUDS + STARS + SUN/MOON
    // =======================================================================
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#2d3561') },
      uHorizonColor: { value: new THREE.Color('#e87846') },
      uBottomColor: { value: new THREE.Color('#633748') },
      uSkyOverrideColor: { value: new THREE.Color('#ffffff') },
      uSkyOverrideMix: { value: 0.0 },
      uSkyGain: { value: new THREE.Vector3(1, 1, 1) },
      uSunDir: { value: new THREE.Vector3(-0.85, 0.25, 0.1).normalize() },
      uSunColor: { value: new THREE.Color('#ff8a47') },
      uSunIntensity: { value: 1.0 },
      uSunDiscSize: { value: 1.0 },
      uCloudsEnabled: { value: 1.0 },
      uCloudAmount: { value: 0.48 },
      uCloudBaseColor: { value: new THREE.Color('#694a63') },
      uCloudLitColor: { value: new THREE.Color('#ffad69') },
      uStarAmount: { value: 0.14 },
      uWindOffset: { value: new THREE.Vector2(0, 0) },
      uTime: { value: 0.0 },
      uCloudTime: { value: 0.0 },
      uMakai: { value: 0.0 },
      uVeil: { value: 0.0 },
      uMoonDir: { value: new THREE.Vector3(-1, 0.3, 0).normalize() },
      uMoonRadius: { value: 0.1 },
      uMoonBody: { value: new THREE.Color('#2b2426') },
      uMoonRim: { value: new THREE.Color('#ff3a1a') },
      uMoonRimIntensity: { value: 1.0 },
      uMoonRimWidth: { value: 0.06 },
      uMoonGlow: { value: 0.6 },
      uMoonFront: { value: 1.0 },
      uCloudStretch: { value: 1.0 },
      uCloudBand: { value: new THREE.Vector2(-1.0, 2.0) },
      uCloudOpacity: { value: 1.0 },
      uCloudCover: { value: 0.0 },
      uGradEnd: { value: 0.52 },
      uCloudHorizonBlend: { value: 1.0 },
      uFlash: { value: 0.0 },
      uFlashColor: { value: new THREE.Color('#dfe6ff') },
      uFlashDir: { value: new THREE.Vector3(-1, 0.3, 0).normalize() },
      uNightMoon: { value: 0.0 },
      uMoonlit: { value: 0.0 },
      uMoonlitDir: { value: new THREE.Vector3(-1, 0.16, -0.5).normalize() },
      uMoonlitRadius: { value: MOON_RADIUS.standard },
      uMilkyWay: { value: 0.0 },
      uMoonBank: { value: 0.0 },
      uMoonBankShift: { value: 0.0 },
    };

    const skyMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vWorldDir;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(worldPos.xyz);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vWorldDir;
          uniform vec3 uTopColor;
          uniform vec3 uSkyGain;
          uniform vec3 uHorizonColor;
          uniform vec3 uBottomColor;
          uniform vec3 uSkyOverrideColor;
          uniform float uSkyOverrideMix;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uSunIntensity;
          uniform float uSunDiscSize;
          uniform float uCloudsEnabled;
          uniform float uCloudAmount;
          uniform vec3 uCloudBaseColor;
          uniform vec3 uCloudLitColor;
          uniform float uStarAmount;
          uniform vec2 uWindOffset;
          uniform float uTime;
          uniform float uCloudTime;
          uniform float uMakai;
          uniform float uVeil;
          uniform vec3 uMoonDir;
          uniform float uMoonRadius;
          uniform vec3 uMoonBody;
          uniform vec3 uMoonRim;
          uniform float uMoonRimIntensity;
          uniform float uMoonRimWidth;
          uniform float uMoonGlow;
          uniform float uMoonFront;
          uniform float uCloudStretch;
          uniform vec2 uCloudBand;
          uniform float uCloudOpacity;
          uniform float uCloudCover;
          uniform float uGradEnd;
          uniform float uCloudHorizonBlend;
          uniform float uFlash;
          uniform vec3 uFlashColor;
          uniform vec3 uFlashDir;
          uniform float uNightMoon;
          uniform float uMoonlit;
          uniform vec3 uMoonlitDir;
          uniform float uMoonlitRadius;
          uniform float uMilkyWay;
          uniform float uMoonBank;
          uniform float uMoonBankShift;

          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          float noise2D(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
          }

          float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.52;
            mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
            for (int i = 0; i < 4; i++) {
              v += a * noise2D(p);
              p = rot * p * 2.04 + vec2(13.1, 7.4);
              a *= 0.5;
            }
            return v;
          }

          // ---- Night full moon (夜・深夜): the sun disc drawn as a detailed grey-white moon ----
          float hash31(vec3 p) {
            p = fract(p * vec3(0.1031, 0.1030, 0.0973));
            p += dot(p, p.yxz + 33.33);
            return fract((p.x + p.y) * p.z);
          }
          float noise3D(vec3 p) {
            vec3 i = floor(p);
            vec3 f = fract(p);
            vec3 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), u.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), u.x), u.y),
              mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), u.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), u.x), u.y),
              u.z);
          }
          float fbm3(vec3 p) {
            float v = 0.0;
            float a = 0.5;
            for (int i = 0; i < 4; i++) {
              v += a * noise3D(p);
              p = p * 2.03 + vec3(5.1, 1.7, 9.3);
              a *= 0.5;
            }
            return v;
          }
          // Craters on the sphere: returns (rim brightening, floor darkening) for one cell size.
          vec2 moonCraters(vec3 n, float scale, float density) {
            vec3 q = n * scale;
            vec3 cell = floor(q);
            vec2 acc = vec2(0.0);
            for (int dx = -1; dx <= 1; dx++)
            for (int dy = -1; dy <= 1; dy++)
            for (int dz = -1; dz <= 1; dz++) {
              vec3 c = cell + vec3(float(dx), float(dy), float(dz));
              float h = hash31(c);
              if (h > density) continue;
              vec3 centre = c + vec3(hash31(c + 11.0), hash31(c + 23.0), hash31(c + 37.0));
              float rad = 0.18 + 0.32 * hash31(c + 51.0);
              float d = length(q - centre) / rad;
              if (d > 1.35) continue;
              acc.x += smoothstep(0.75, 0.95, d) * (1.0 - smoothstep(0.95, 1.3, d));
              acc.y += 1.0 - smoothstep(0.55, 0.9, d);
            }
            return acc;
          }
          // Bright ray crater: small bright core plus thin rays fanning out across the face.
          float moonRays(vec2 p, vec2 centre, float len, float seed) {
            vec2 d = p - centre;
            float r = length(d);
            float a = atan(d.y, d.x);
            float rays = pow(noise2D(vec2(a * 9.0 + seed, seed)), 3.0) * 1.4 + pow(noise2D(vec2(a * 23.0, seed * 1.7)), 4.0);
            float fade = exp(-r / len);
            float core = exp(-pow(r / 0.035, 2.0));
            return rays * fade * smoothstep(0.02, 0.06, r) * 0.9 + core * 1.3 + exp(-r / (len * 0.25)) * 0.35;
          }
          float moonMare(vec2 p, vec2 c, vec2 r) {
            vec2 d = (p - c) / r;
            return exp(-dot(d, d) * 1.6);
          }
          // Albedo of the near side (1 = bright highland). p: disc coords, -1..1, +y up.
          float moonAlbedo(vec2 p, vec3 n) {
            vec2 w = p + (vec2(fbm3(n * 3.1), fbm3(n * 3.1 + 17.0)) - 0.5) * 0.22;
            float mare = 0.0;
            mare = max(mare, moonMare(w, vec2(-0.30, 0.42), vec2(0.45, 0.33)));  // Imbrium
            mare = max(mare, moonMare(w, vec2(-0.58, 0.05), vec2(0.33, 0.60)));  // Procellarum
            mare = max(mare, moonMare(w, vec2(0.12, 0.44), vec2(0.21, 0.21)));   // Serenitatis
            mare = max(mare, moonMare(w, vec2(0.28, 0.12), vec2(0.30, 0.22)));   // Tranquillitatis
            mare = max(mare, moonMare(w, vec2(0.66, 0.30), vec2(0.16, 0.14)));   // Crisium
            mare = max(mare, moonMare(w, vec2(0.52, -0.16), vec2(0.16, 0.24)));  // Fecunditatis
            mare = max(mare, moonMare(w, vec2(0.30, -0.24), vec2(0.16, 0.15)));  // Nectaris
            mare = max(mare, moonMare(w, vec2(-0.18, -0.26), vec2(0.25, 0.19))); // Nubium
            mare = max(mare, moonMare(w, vec2(-0.55, -0.45), vec2(0.18, 0.12))); // Humorum
            mare = max(mare, moonMare(w, vec2(0.04, 0.72), vec2(0.47, 0.09)));   // Frigoris
            float edgeN = fbm3(n * 7.0);
            float edgeN2 = fbm3(n * 19.0);
            float mareMask = smoothstep(0.36, 0.5, mare + (edgeN - 0.5) * 0.6 + (edgeN2 - 0.5) * 0.25);
            // Engraved-looking fine texture on the highlands, smoother inside the maria
            float fine = fbm3(n * 26.0) * 0.55 + noise3D(n * 90.0) * 0.45;
            // fine engraved hatching: streaky high-frequency detail
            float hatch = noise3D(vec3(n.x * 160.0, n.y * 55.0, n.z * 160.0));
            float high = 0.22 + 0.9 * pow(clamp(fine, 0.0, 1.0), 1.6) * (0.75 + 0.35 * hatch);
            float mareTone = 0.012 + 0.05 * fbm3(n * 11.0);
            float a = mix(high, mareTone, mareMask);
            // Craters: many small, fewer large; floors a little darker, rims bright
            vec2 c1 = moonCraters(n, 9.0, 0.55);
            vec2 c2 = moonCraters(n, 22.0, 0.6);
            vec2 c3 = moonCraters(n, 48.0, 0.65);
            float rim = c1.x * 0.16 + c2.x * 0.12 + c3.x * 0.08;
            float flo = c1.y * 0.08 + c2.y * 0.05 + c3.y * 0.03;
            a += rim * mix(1.0, 0.35, mareMask) - flo * (1.0 - mareMask * 0.8);
            // Ray craters (Tycho lower middle, Copernicus and Kepler upper left)
            float rays = moonRays(p, vec2(-0.12, -0.62), 0.55, 3.0) + moonRays(p, vec2(-0.27, 0.22), 0.28, 9.0) * 0.8 + moonRays(p, vec2(-0.52, 0.18), 0.16, 17.0) * 0.5;
            a += rays * 0.5 * (1.0 - 0.7 * mareMask);
            return clamp(a, 0.008, 1.35);
          }
          // Returns the moon's colour and coverage (a = 1 inside the disc).
          vec4 nightMoon(vec3 dir, vec3 md, float radius) {
            float ang = acos(clamp(dot(dir, md), -1.0, 1.0));
            float x = ang / max(radius, 1e-3);
            if (x > 1.02) return vec4(0.0);
            vec3 up = abs(md.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
            vec3 tx = normalize(cross(md, up));
            vec3 ty = cross(tx, md);
            vec2 p = vec2(dot(dir, tx), dot(dir, ty)) / max(sin(radius), 1e-3);
            float r2 = dot(p, p);
            vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r2)));
            float alb = moonAlbedo(p, n);
            // Full moon: almost flat, only a slight darkening at the very limb
            float limb = 0.78 + 0.22 * pow(n.z, 0.35);
            float edge = 1.0 - smoothstep(1.0 - 0.012 / max(radius * 10.0, 0.1), 1.0, x);
            return vec4(vec3(alb * limb), edge);
          }

          // 魔界 black moon: the glowing red outline sits BEHIND the dark grey-black body
          // (like an eclipse corona): only the part outside the disc shows.
          vec3 applyMoon(vec3 col, vec3 dir) {
            vec3 md = normalize(uMoonDir);
            float ang = acos(clamp(dot(dir, md), -1.0, 1.0));
            float x = ang / max(uMoonRadius, 1e-3); // 0 = centre, 1 = edge
            if (x > 6.0) return col;
            float edge = clamp(0.006 / max(uMoonRadius, 1e-3), 0.004, 0.05);
            float body = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, x);
            vec3 up = abs(md.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
            vec3 tx = normalize(cross(up, md));
            vec3 ty = cross(md, tx);
            vec2 local = vec2(dot(dir, tx), dot(dir, ty)) / max(uMoonRadius, 1e-3);
            // 1. Outline + glow behind the moon: a band just outside the edge, slightly ragged.
            float rimW = max(uMoonRimWidth, 0.005);
            float outsideD = max(x - 1.0, 0.0);
            // Inner edge stays crisp (the body cuts it) and brightest; only the outer edge fades softly.
            float core = exp(-pow(outsideD / (rimW * 0.5), 2.0));
            float ring = core * 1.3 + exp(-outsideD / (rimW * 1.5)) * 0.7;
            float around = atan(local.y, local.x);
            float corona = 0.7 + 0.6 * noise2D(vec2(around * 4.0, uTime * 0.25));
            float glow = exp(-outsideD * 2.6 / max(uMoonGlow, 0.02)) * uMoonGlow * 0.55;
            col += uMoonRim * uMoonRimIntensity * (ring * 1.8 + glow) * corona;
            // Hot inner band: a warm lift so the inner edge reads brighter instead of clipping to flat red.
            col += vec3(1.0, 0.5, 0.28) * core * uMoonRimIntensity * 0.55 * corona;
            // 2. The body on top hides everything behind it (faint mottling, limb darkening).
            float mott = noise2D(local * 3.2 + 7.0) * 0.6 + noise2D(local * 7.5) * 0.4;
            vec3 bodyCol = uMoonBody * (1.0 - 0.38 * x * x) * (0.85 + 0.3 * mott);
            col = mix(col, bodyCol, body);
            return col;
          }

          // ---- 夜の雰囲気 ----
          // Round stars of three sizes; most are faint, a few stand out
          vec3 moonlitStars(vec3 dir, float h) {
            vec3 sum = vec3(0.0);
            float px = max(fwidth(dir.x) + fwidth(dir.y) + fwidth(dir.z), 0.0004) * 0.55;
            for (int layer = 0; layer < 3; layer++) {
              float cells = layer == 0 ? 38.0 : (layer == 1 ? 75.0 : 140.0);
              float share = layer == 0 ? 0.045 : (layer == 1 ? 0.10 : 0.14);
              vec2 q = vec2(atan(dir.z, -dir.x), asin(h)) * cells;
              vec2 cell = floor(q);
              float rnd = hash21(cell + float(layer) * 17.0);
              if (rnd < 1.0 - share) continue;
              vec2 at = vec2(hash21(cell + 3.1), hash21(cell + 7.7)) * 0.6 + 0.2;
              float d = length((fract(q) - at) / cells);
              float mag = pow(hash21(cell + 11.0), 7.0);
              float size = px * (layer == 0 ? 0.95 : 0.6) * (1.0 + mag * 0.7);
              float twinkle = 0.75 + 0.25 * sin(uTime * 2.0 + rnd * 900.0);
              vec3 tint = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.85, 0.7), hash21(cell + 5.0));
              sum += tint * exp(-d * d / (size * size)) * (0.3 + 1.8 * mag) * twinkle * (layer == 0 ? 1.3 : 0.7);
            }
            return sum * smoothstep(0.0, 0.15, h);
          }

          // A band rising over the ridges beside the moon, with a dark lane through it
          vec3 milkyWay(vec3 dir, float h) {
            float across = dot(dir, normalize(vec3(0.1, 0.45, 0.88))) + 0.03;
            vec2 q = dir.zy * 4.0;
            float wide = fbm(q * 1.3 + 3.0);
            float fine = fbm(q * 4.0 + 9.0);
            float band = exp(-across * across * 70.0) * (0.35 + wide * 0.9) * smoothstep(0.25, 0.75, fine * 0.6 + 0.35);
            float lane = across + 0.03 * sin(q.x * 2.0) - 0.02;
            band *= 1.0 - 0.7 * exp(-lane * lane * 420.0) * smoothstep(0.35, 0.6, wide);
            return (vec3(0.35, 0.45, 0.75) * band + vec3(0.5, 0.35, 0.45) * band * band * 0.5) * smoothstep(-0.02, 0.12, h);
          }

          // Cloud banks passing the moon, 0 - 1 (the same wave as moonCloudCover in nightSky.ts)
          float moonBank(vec3 dir) {
            float along = atan(dir.z, -dir.x) - atan(uMoonlitDir.z, -uMoonlitDir.x);
            float wave = 0.5 - 0.5 * cos(6.2831853 * (along - uMoonBankShift) / ${MOON_BANK_LENGTH.toFixed(3)});
            return smoothstep(${MOON_BANK_EDGE[0].toFixed(3)}, ${MOON_BANK_EDGE[1].toFixed(3)}, wave);
          }

          void main() {
            vec3 dir = normalize(vWorldDir);
            vec3 sunDir = normalize(uMoonlit > 0.5 ? uMoonlitDir : uSunDir);
            float h = dir.y;

            // Optional user custom sky tint smoothly respects natural zenith-to-horizon lighting
            vec3 topCol = mix(uTopColor, uSkyOverrideColor * 0.72, uSkyOverrideMix);
            vec3 horCol = mix(uHorizonColor, mix(uSkyOverrideColor, uHorizonColor, 0.35), uSkyOverrideMix);
            vec3 botCol = mix(uBottomColor, uSkyOverrideColor * 0.35, uSkyOverrideMix * 0.7);

            vec3 col = mix(horCol, topCol, smoothstep(0.0, uGradEnd, max(h, 0.0)));
            col = mix(col, botCol, smoothstep(0.0, 0.32, max(-h, 0.0)));

            // 魔界: slow, uneasy churning bands of brighter / darker red
            if (uVeil > 0.001 && h > -0.02) {
              vec2 vUv = dir.xz / (h + 0.35) * 0.9 + vec2(uTime * 0.012, -uTime * 0.007);
              float v = fbm(vUv) * 0.65 + fbm(vUv * 2.7 + vec2(-uTime * 0.02, 3.1)) * 0.35;
              float swirl = mix(1.0, 0.55 + 0.95 * v, uVeil);
              col *= swirl;
            }
            float flashLocal = 0.0;
            if (uFlash > 0.0001) {
              flashLocal = pow(max(dot(dir, normalize(uFlashDir)), 0.0), 5.0);
            }
            if (uMakai > 0.5 && uMoonFront < 0.5) col = applyMoon(col, dir);

            // Atmospheric horizon scattering band toward sun azimuth
            float sunDot = max(dot(dir, sunDir), 0.0);
            float horizonBand = exp(-abs(h) * 6.5) * pow(sunDot, 2.2) * 0.35 * uSunIntensity;
            float halo = pow(sunDot, 11.0) * 0.42 * uSunIntensity;
            float moonHidden = uMoonBank > 0.5 && uCloudsEnabled > 0.5 ? moonBank(uMoonlitDir) : 0.0;
            float moonAngle = acos(clamp(sunDot, -1.0, 1.0));
            vec4 nightMoonCol = vec4(0.0);
            float cloudDensityHere = 0.0;
            float discThresh = mix(0.9968, 0.9942, clamp(uSunDiscSize - 0.6, 0.0, 1.0));
            float disc = smoothstep(discThresh, discThresh + 0.0024, sunDot) * 1.45 * uSunIntensity;
            if (uNightMoon > 0.5) {
              // Night: the disc is a detailed moon (grey-white, faintly tinted by the moonlight colour)
              col += uSunColor * (horizonBand + halo * 0.55);
              nightMoonCol = nightMoon(dir, sunDir, uMoonlit > 0.5 ? uMoonlitRadius : acos(discThresh + 0.0012));
              vec3 moonTint = mix(vec3(1.0), uSunColor / max(max(uSunColor.r, uSunColor.g), max(uSunColor.b, 1e-3)), 0.08);
              nightMoonCol.rgb *= moonTint * (0.35 + 1.0 * uSunIntensity);
              if (uMoonlit > 0.5) {
                nightMoonCol.rgb *= 2.6;
                nightMoonCol.a *= 1.0 - 0.9 * moonHidden;
                float off = max(0.0, moonAngle - uMoonlitRadius);
                col += uSunColor * (0.55 * exp(-off * 26.0) + 0.22 * exp(-off * 7.0) + 0.08 * exp(-off * 2.2)) * mix(0.32, 0.16, step(0.001, uMilkyWay)) * (1.0 - 0.7 * moonHidden);
                if (uMilkyWay > 0.001) col += milkyWay(dir, h) * uMilkyWay;
              }
              col = mix(col, nightMoonCol.rgb, nightMoonCol.a);
            } else {
              col += uSunColor * (horizonBand + halo + disc);
            }

            // Subtle twinkling night stars
            if (uMoonlit > 0.5) {
              if (h > 0.0) col += moonlitStars(dir, h) * (uMilkyWay > 0.001 ? 2.2 : 0.9);
            } else if (uStarAmount > 0.01 && h > 0.02) {
              vec2 starUv = floor(dir.xz / (h + 0.25) * 145.0);
              float rnd = hash21(starUv);
              if (rnd > 0.992) {
                float twinkle = 0.65 + 0.35 * sin(uTime * 2.6 + rnd * 120.0);
                float starFade = smoothstep(0.03, 0.22, h) * uStarAmount * twinkle;
                col += vec3(0.85, 0.91, 1.0) * starFade * 0.95;
              }
            }

            // Procedural multi-octave drifting clouds visible right above the horizon & ridges
            if (uCloudsEnabled > 0.5 && uCloudAmount > 0.01 && h > 0.004) {
              vec2 cloudPlane = dir.xz / (h + 0.16);
              // 魔界 stretches the clouds sideways (along the window wall); 1 = unchanged
              cloudPlane.y /= uCloudStretch;
              vec2 cloudUv = cloudPlane * 1.42 + uWindOffset * 0.18 + vec2(uCloudTime * 0.008, uCloudTime * 0.004);
              // The clouds of a bank travel with it (exact at the height of the moon)
              if (uMoonBank > 0.5) cloudUv -= normalize(vec2(uMoonlitDir.z, -uMoonlitDir.x)) * uMoonBankShift * 4.4;
              float n1 = fbm(cloudUv);
              float n2 = fbm(cloudUv * 2.2 - vec2(uCloudTime * 0.012, 0.0));
              float raw = n1 * 0.72 + n2 * 0.28;

              float coverThreshold = mix(0.73, 0.30, clamp(uCloudAmount + uCloudCover, 0.0, 1.0));
              if (uMoonBank > 0.5) coverThreshold = mix(coverThreshold, 0.31, moonBank(dir));
              float density = smoothstep(coverThreshold, coverThreshold + 0.24, raw);
              float horizonFade = smoothstep(0.005, 0.10, h);
              density *= horizonFade * (0.62 + 0.38 * uCloudAmount);
              // Height band (魔界 keeps its clouds low-to-mid sky; neutral band = whole sky)
              density *= smoothstep(uCloudBand.x - 0.05, uCloudBand.x, h) * (1.0 - smoothstep(uCloudBand.y, uCloudBand.y + 0.1, h));

              // Sunlit cloud rim & shadow underside
              float sunRim = smoothstep(0.18, 0.92, pow(sunDot, 2.8) * 0.75 + (1.0 - n2) * 0.45);
              vec3 cloudCol = mix(uCloudBaseColor, uCloudLitColor, sunRim);
              // Gentle horizon blend while preserving cloud silhouette
              // (魔界 lowers uCloudHorizonBlend so low clouds stay dark instead of taking the bright horizon colour)
              cloudCol = mix(horCol, cloudCol, mix(1.0, smoothstep(0.01, 0.15, h), uCloudHorizonBlend));
              // Moonlight glows through the clouds around the moon, most of all along their thin edges
              if (uMoonlit > 0.5) {
                float off = max(0.0, moonAngle - uMoonlitRadius * 0.6);
                float thin = density * (1.0 - density) * 4.0;
                cloudCol += uSunColor * mix(0.8, 0.42, moonHidden) * (exp(-off * 5.0) * (0.3 * (1.3 - n2 * 1.4) + 0.9 * thin) + exp(-off * 1.8) * 0.25 * (0.3 + thin));
              }
              // Lightning lights the clouds from inside
              if (uFlash > 0.0001) {
                cloudCol = mix(cloudCol, uFlashColor * 1.15, clamp(uFlash * (0.35 + 0.9 * flashLocal), 0.0, 0.85));
              }

              cloudDensityHere = clamp(density, 0.0, 0.94 * uCloudOpacity);
              col = mix(col, cloudCol, cloudDensityHere);
            }
            // The moon shines through thin cloud: only thick cloud hides it
            if (nightMoonCol.a > 0.0) {
              col = mix(col, nightMoonCol.rgb, nightMoonCol.a * (1.0 - smoothstep(0.35, 0.9, cloudDensityHere)) * 0.85);
            }

            // Lightning: the whole sky lifts a little, strongly around the strike
            if (uFlash > 0.0001) {
              col += uFlashColor * uFlash * (0.16 + 0.85 * flashLocal) * smoothstep(-0.05, 0.15, h);
            }
            if (uMakai > 0.5 && uMoonFront > 0.5) col = applyMoon(col, dir);

            gl_FragColor = vec4(col * uSkyGain, 1.0);
          }
        `,
      }),
    );

    this.skyDome = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(95, 48, 32)),
      skyMat,
    );
    this.skyDome.userData.excludeFromAO = true;
    this.root.add(this.skyDome);

    // =======================================================================
    // 2. CAMPUS COURTYARD GROUND, WALKWAY, FENCE & OPPOSITE SCHOOL WING
    // =======================================================================
    const groundTex = this.track(createCourtyardGroundTexture(this.maxAnisotropy));
    this.groundMat = this.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#504b3d'),
        map: groundTex,
        roughness: 0.94,
        metalness: 0.0,
      }),
    );

    const groundMesh = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(140, 140)),
      this.groundMat,
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.set(-42, -3.8, 0);
    groundMesh.receiveShadow = true;
    this.foregroundGroup.add(groundMesh);

    // Concrete schoolyard sidewalk & low perimeter curb outside classroom wall
    const curbMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x868a8e, roughness: 0.88 }),
    );
    const walkway = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(2.6, 0.14, 24)),
      curbMat,
    );
    walkway.position.set(-5.7, -3.73, 0);
    walkway.receiveShadow = true;
    this.foregroundGroup.add(walkway);

    // Perimeter low brick fence & posts along far schoolyard edge
    const fenceWallMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x7c7870, roughness: 0.9 }),
    );
    const fenceRailMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x454c54, roughness: 0.55, metalness: 0.55 }),
    );
    const perimeterCurb = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.28, 0.85, 58)),
      fenceWallMat,
    );
    perimeterCurb.position.set(-28.5, -3.38, 2);
    this.foregroundGroup.add(perimeterCurb);

    const fenceTopRail = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.08, 0.06, 58)),
      fenceRailMat,
    );
    fenceTopRail.position.set(-28.5, -2.52, 2);
    this.foregroundGroup.add(fenceTopRail);

    // Adjacent school campus wing angled to left-front so central vista opens to trees & ridges
    const wingWallMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xbab4a8, roughness: 0.86 }),
    );
    const roofMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.72 }),
    );
    this.exteriorBuildingWindowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x263244,
        emissive: new THREE.Color(0xffcc7a),
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.4,
      }),
    );

    const oppWing = new THREE.Group();
    oppWing.position.set(-38, -3.8, -21.5);
    oppWing.rotation.y = 0.08;

    const wingBody = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(6.2, 7.2, 18)),
      wingWallMat,
    );
    wingBody.position.y = 3.6;
    oppWing.add(wingBody);

    const wingRoof = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(6.7, 0.45, 18.6)),
      roofMat,
    );
    wingRoof.position.y = 7.4;
    oppWing.add(wingRoof);

    const extWinGeo = this.track(new THREE.PlaneGeometry(1.4, 1.05));
    for (let floor = 0; floor < 2; floor++) {
      for (let wz = -6.8; wz <= 6.8; wz += 2.7) {
        const ew = new THREE.Mesh(extWinGeo, this.exteriorBuildingWindowMat);
        ew.rotation.y = Math.PI / 2;
        ew.position.set(3.12, 2.2 + floor * 2.8, wz);
        oppWing.add(ew);
      }
    }
    this.foregroundGroup.add(oppWing);
    this.campusWing = oppWing;
    this.campusWingCustom = new THREE.Group();
    this.campusWingCustom.name = 'CampusWingReplacement';
    this.campusWingCustom.position.copy(oppWing.position);
    this.campusWingCustom.rotation.copy(oppWing.rotation);
    this.foregroundGroup.add(this.campusWingCustom);

    // =======================================================================
    // 3. LAYERED DISTANT MOUNTAIN RIDGES (AERIAL PERSPECTIVE)
    // =======================================================================
    this.ridgeMatNear = this.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#4b384c'),
        roughness: 0.96,
        metalness: 0.0,
      }),
    );
    this.ridgeMatFar = this.track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#5a465c'),
        roughness: 0.98,
        metalness: 0.0,
      }),
    );

    const buildRidgeLayer = (
      xPos: number,
      widthZ: number,
      maxHeight: number,
      seed: number,
      mat: THREE.MeshStandardMaterial,
    ) => {
      const segsX = 28;
      const geo = this.track(new THREE.PlaneGeometry(widthZ, maxHeight, segsX, 2));
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        if (y > 0) {
          const ridgeProfile =
            0.55 +
            0.25 * Math.sin(x * 0.09 + seed) +
            0.16 * Math.cos(x * 0.21 - seed * 0.7) +
            0.09 * Math.sin(x * 0.44 + seed * 1.9);
          pos.setY(i, y * ridgeProfile);
        }
        // Subtle Z depth undulation
        pos.setZ(i, Math.sin(x * 0.13 + seed) * 2.4);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.y = Math.PI / 2;
      mesh.position.set(xPos, 0, 0);
      mesh.userData.excludeFromAO = true;
      this.foregroundGroup.add(mesh);
      this.ridgeLayers.push({ mesh, maxHeight });
      placeRidgeLayerMesh(mesh, maxHeight, 1);
    };

    buildRidgeLayer(-56, 130, 10.5, 1.3, this.ridgeMatNear);
    buildRidgeLayer(-72, 155, 16.0, 4.1, this.ridgeMatFar);

    // =======================================================================
    // 4. COMPOSITE PROCEDURAL TREE SPECIES + WIND SHADER + INSTANCED MESH
    // =======================================================================
    this.treesGroup = new THREE.Group();
    this.treesGroup.name = 'ExteriorTreesGroup';
    this.foregroundGroup.add(this.treesGroup);

    const barkTex = this.track(createBarkTexture(this.maxAnisotropy));
    const leafTex = this.track(createFoliageLeafTexture(this.maxAnisotropy));
    const sprigTex = this.track(createLeafSprigCutoutTexture(this.maxAnisotropy));

    const makeSpeciesTemplate = (
      id: 'zelkova' | 'cedar' | 'sakura',
    ): ProceduralSpeciesTemplate => {
      const built =
        id === 'zelkova'
          ? buildZelkovaGeometry()
          : id === 'cedar'
            ? buildCedarGeometry()
            : buildSakuraGeometry();

      this.track(built.trunkGeo);
      this.track(built.foliageGeo);
      this.track(built.sprigsGeo);

      const trunkWindUniforms: WindUniformSet = {
        uWindTime: { value: 0 },
        uWindStrength: { value: 0.85 },
        uWindDir: { value: new THREE.Vector2(0.82, 0.57) },
        uLeafDensity: { value: 1.0 },
        uTreeModelHeight: { value: built.height },
      };

      const foliageWindUniforms: WindUniformSet = {
        uWindTime: { value: 0 },
        uWindStrength: { value: 0.85 },
        uWindDir: { value: new THREE.Vector2(0.82, 0.57) },
        uLeafDensity: { value: 1.0 },
        uTreeModelHeight: { value: built.height },
      };

      const trunkMat = this.track(
        new THREE.MeshStandardMaterial({
          color: id === 'sakura' ? 0x4c3631 : 0x564436,
          map: barkTex,
          roughness: 0.93,
          metalness: 0.0,
        }),
      );
      attachWindAndDensityShader(trunkMat, trunkWindUniforms, { isFoliage: false });

      const foliageMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff, // Tinted per-instance via setColorAt!
          map: leafTex,
          roughness: 0.86,
          metalness: 0.0,
        }),
      );
      attachWindAndDensityShader(foliageMat, foliageWindUniforms, { isFoliage: true });

      const sprigsMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: sprigTex,
          alphaTest: 0.38,
          side: THREE.DoubleSide,
          roughness: 0.82,
          metalness: 0.0,
        }),
      );
      attachWindAndDensityShader(sprigsMat, foliageWindUniforms, { isFoliage: true });

      const foliageDepthMat = this.track(
        new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
        }),
      );
      attachWindAndDensityShader(foliageDepthMat, foliageWindUniforms, {
        isFoliage: true,
        isDepth: true,
      });

      const sprigsDepthMat = this.track(
        new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
          alphaMap: sprigTex,
          alphaTest: 0.38,
        }),
      );
      attachWindAndDensityShader(sprigsDepthMat, foliageWindUniforms, {
        isFoliage: true,
        isDepth: true,
      });

      return {
        id,
        trunkGeo: built.trunkGeo,
        foliageGeo: built.foliageGeo,
        sprigsGeo: built.sprigsGeo,
        trunkMat,
        foliageMat,
        sprigsMat,
        foliageDepthMat,
        sprigsDepthMat,
        trunkWindUniforms,
        foliageWindUniforms,
        modelHeight: built.height,
      };
    };

    this.proceduralSpecies = {
      zelkova: makeSpeciesTemplate('zelkova'),
      cedar: makeSpeciesTemplate('cedar'),
      sakura: makeSpeciesTemplate('sakura'),
    };
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  /**
   * Plants an imported model as every tree outside the windows, or brings the built-in trees
   * back when `source` is null. The model is brought to tree height with its foot at the origin,
   * its meshes are merged per material (tree models often come in thousands of pieces, each of
   * which would be a draw call), and it gets the same wind as the built-in trees.
   * The source keeps its own geometry and textures.
   */
  public setTreeModel(source: THREE.Object3D | null): void {
    this.disposeTreeModel();
    if (source) this.treeModel = this.buildTreeModel(source);
    this.currentInstancedConfigKey = '';
  }

  /** Follows colour / roughness edits made to the imported model's own materials. */
  public refreshTreeModelMaterials(): void {
    for (const part of this.treeModel ?? []) copyTreeMaterialLook(part.source, part.material, part.isFoliage);
  }

  private disposeTreeModel(): void {
    for (const part of this.treeModel ?? []) {
      part.geometry.dispose();
      part.material.dispose();
      part.depthMaterial.dispose();
      part.prepassMaterial?.dispose();
      part.leafMaps?.natural.dispose();
      part.leafMaps?.neutral.dispose();
    }
    this.treeModel = null;
  }

  private buildTreeModel(source: THREE.Object3D): CustomTreeMeshPart[] {
    source.updateMatrixWorld(true);
    const meshes: Array<{ mesh: THREE.Mesh; box: THREE.Box3; material: THREE.Material | undefined }> = [];
    source.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry?.attributes.position) return;
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      meshes.push({ mesh, material, box: new THREE.Box3().setFromObject(mesh) });
    });
    const full = new THREE.Box3();
    for (const m of meshes) full.union(m.box);
    // Leave out a patch of lawn / soil shown under the tree: the courtyard has its own ground.
    const groundTop = full.min.y + (full.max.y - full.min.y) * 0.1;
    const tree = meshes.filter(
      (m) =>
        m.box.max.y > groundTop ||
        !/grass|ground|soil|terrain|mulch|lawn/i.test(`${m.mesh.name} ${m.material?.name ?? ''}`),
    );
    const used = tree.length > 0 ? tree : meshes;

    const box = new THREE.Box3();
    for (const m of used) box.union(m.box);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = TREE_MODEL_HEIGHT / Math.max(size.y, 1e-4);
    const normalize = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));

    const groups = new Map<string, { source: THREE.Material | undefined; isFoliage: boolean; geoms: THREE.BufferGeometry[] }>();
    for (const { mesh, material, box: worldBox } of used) {
      const label = `${mesh.name} ${material?.name ?? ''}`;
      const looksFoliage =
        /leaf|leaves|foliage|canopy|crown|blossom|petal|needle|twig|bush|frond|shrub|green/i.test(label);
      const looksTrunk = /trunk|bark|wood|stem|log|root/i.test(label);
      const isHigh = (worldBox.min.y - box.min.y) * scale > TREE_MODEL_HEIGHT * 0.28;
      const isFoliage = looksFoliage || (!looksTrunk && (isHigh || Boolean(material?.alphaTest)));

      const toTree = new THREE.Matrix4().multiplyMatrices(normalize, mesh.matrixWorld);
      const geom = plainTreeGeometry(mesh.geometry, toTree);
      const key = `${material?.uuid ?? 'none'}|${isFoliage}`;
      const group = groups.get(key) ?? { source: material, isFoliage, geoms: [] };
      group.geoms.push(ensureWindAttributesOnImportedGeometry(geom, TREE_MODEL_HEIGHT, isFoliage));
      groups.set(key, group);
      geom.dispose();
    }

    return [...groups.values()].map(({ source: src, isFoliage, geoms }) => {
      const merged = mergeGeometries(geoms, false);
      for (const g of geoms) g.dispose();
      // Shared corners are computed once instead of once per triangle.
      const geometry = mergeVertices(merged);
      merged.dispose();

      const std = src as THREE.MeshStandardMaterial | undefined;
      const leafMaps =
        isFoliage && std?.map
          ? buildLeafMaps(std.map, Boolean(std.alphaMap) || std.transparent || std.alphaTest > 0)
          : null;
      const material = new THREE.MeshStandardMaterial({
        color: isFoliage ? 0x4b703d : 0x5a4636,
        map: leafMaps?.natural ?? std?.map ?? null,
        normalMap: std?.normalMap ?? null,
        roughnessMap: isFoliage ? null : (std?.roughnessMap ?? null),
        metalnessMap: isFoliage ? null : (std?.metalnessMap ?? null),
        roughness: isFoliage ? 0.85 : 0.92,
        metalness: 0,
        alphaMap: std?.alphaMap ?? null,
        // A low threshold keeps the crown full at a distance, where leaves blend with the gaps.
        alphaTest: leafMaps?.cut ? 0.3 : (std?.alphaTest ?? 0),
        transparent: std?.transparent ?? false,
        side: isFoliage ? THREE.DoubleSide : (std?.side ?? THREE.FrontSide),
      });
      copyTreeMaterialLook(std, material, isFoliage);

      const windUniforms: WindUniformSet = {
        uWindTime: { value: this.windClockSec },
        uWindStrength: { value: 0.85 },
        uWindDir: { value: new THREE.Vector2(0.82, 0.57) },
        uLeafDensity: { value: 1.0 },
        uTreeModelHeight: { value: TREE_MODEL_HEIGHT },
      };
      attachWindAndDensityShader(material, windUniforms, { isFoliage });
      const depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      if (material.alphaTest > 0) {
        depthMaterial.map = material.map;
        depthMaterial.alphaMap = material.alphaMap;
        depthMaterial.alphaTest = material.alphaTest;
      }
      attachWindAndDensityShader(depthMaterial, windUniforms, { isFoliage, isDepth: true });

      let prepassMaterial: THREE.MeshDepthMaterial | null = null;
      if (material.alphaTest > 0 && !material.transparent) {
        prepassMaterial = new THREE.MeshDepthMaterial({
          map: material.map,
          alphaMap: material.alphaMap,
          alphaTest: material.alphaTest,
          side: material.side,
          colorWrite: false,
        });
        attachWindAndDensityShader(prepassMaterial, windUniforms, { isFoliage, isDepth: true });
        // The pre-pass has cut the leaves out already.
        material.alphaTest = 0;
        material.depthFunc = THREE.EqualDepth;
        material.depthWrite = false;
      }

      return { geometry, material, depthMaterial, prepassMaterial, isFoliage, windUniforms, source: std, leafMaps };
    });
  }

  /**
   * Replaces the built-in opposite wing with an imported model (already fitted and
   * centred bottom-centre), or restores the wing when `model` is null.
   */
  public setCampusBuildingModel(model: THREE.Object3D | null): void {
    if (this.campusWingModel) {
      this.campusWingCustom.remove(this.campusWingModel);
      this.campusWingModel = null;
    }
    if (model) {
      model.traverse((obj) => {
        obj.userData.excludeFromAO = true;
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          // Like the built-in wing: no shadow casting (keeps the sun shadow map small and
          // stops a big model from darkening the classroom).
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        }
      });
      this.campusWingCustom.add(model);
      this.campusWingModel = model;
    }
    this.campusWing.visible = !model;
  }

  /** Applies rotation / size / offset tweaks; keeps the model clear of the window wall. */
  public setCampusBuildingTransform(
    b: { rotationDeg: number; scale: number; offsetX: number; offsetZ: number; offsetY: number },
    maxNearX: number,
  ): void {
    const base = this.campusWing.position;
    const g = this.campusWingCustom;
    g.position.set(base.x + b.offsetX, base.y + b.offsetY, base.z + b.offsetZ);
    g.rotation.set(0, this.campusWing.rotation.y + THREE.MathUtils.degToRad(b.rotationDeg), 0);
    g.scale.setScalar(b.scale);
    if (!this.campusWingModel) return;
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    if (!box.isEmpty() && box.max.x > maxNearX) g.position.x -= box.max.x - maxNearX;
  }

  private clearActiveTreeMeshes(): void {
    for (const inst of this.activeTreeMeshes) {
      this.treesGroup.remove(inst);
      inst.dispose();
    }
    this.activeTreeMeshes = [];
  }

  private rebuildInstancedTrees(settings: ExteriorSettings): void {
    const { trees } = settings;
    const configKey = JSON.stringify({
      id: trees.selectedTreeId,
      count: trees.count,
      heightScale: trees.heightScale,
      sizeScale: trees.sizeScale,
      spacing: trees.spacing,
      distanceFromWindow: trees.distanceFromWindow,
      leafColor: trees.leafColor,
    });
    if (configKey === this.currentInstancedConfigKey) return;
    this.currentInstancedConfigKey = configKey;

    this.clearActiveTreeMeshes();
    const placements = generateTreePlacements(trees);
    if (placements.length === 0) return;

    if (this.treeModel) {
      this.spawnCustomInstancedBatch(this.treeModel, placements, trees.leafColor);
      return;
    }

    // Procedural fallback / built-in species (single species or mixed grove)
    if (trees.selectedTreeId === 'builtin:mixed') {
      const grouped: Record<'zelkova' | 'cedar' | 'sakura', TreeInstancePlacement[]> = {
        zelkova: [],
        cedar: [],
        sakura: [],
      };
      for (const p of placements) {
        grouped[p.speciesVariant].push(p);
      }
      this.spawnProceduralBatch('zelkova', grouped.zelkova, trees.leafColor, false);
      this.spawnProceduralBatch('cedar', grouped.cedar, trees.leafColor, true);
      this.spawnProceduralBatch('sakura', grouped.sakura, trees.leafColor, false);
    } else {
      const speciesKey: 'zelkova' | 'cedar' | 'sakura' =
        trees.selectedTreeId === 'builtin:cedar'
          ? 'cedar'
          : trees.selectedTreeId === 'builtin:sakura'
            ? 'sakura'
            : 'zelkova';
      this.spawnProceduralBatch(speciesKey, placements, trees.leafColor, false);
    }
  }

  private spawnProceduralBatch(
    speciesKey: 'zelkova' | 'cedar' | 'sakura',
    placements: TreeInstancePlacement[],
    leafColorHex: string,
    shiftDarkerCedar: boolean,
  ): void {
    if (placements.length === 0) return;
    const tpl = this.proceduralSpecies[speciesKey];

    const trunkInst = new THREE.InstancedMesh(tpl.trunkGeo, tpl.trunkMat, placements.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    trunkInst.frustumCulled = false;

    const foliageInst = new THREE.InstancedMesh(
      tpl.foliageGeo,
      tpl.foliageMat,
      placements.length,
    );
    foliageInst.customDepthMaterial = tpl.foliageDepthMat;
    foliageInst.castShadow = true;
    foliageInst.receiveShadow = true;
    foliageInst.frustumCulled = false;

    const sprigsInst = new THREE.InstancedMesh(
      tpl.sprigsGeo,
      tpl.sprigsMat,
      placements.length,
    );
    sprigsInst.customDepthMaterial = tpl.sprigsDepthMat;
    sprigsInst.castShadow = true;
    sprigsInst.receiveShadow = true;
    sprigsInst.frustumCulled = false;
    sprigsInst.userData.excludeFromAO = true;

    _tmpColorA.set(leafColorHex);
    if (shiftDarkerCedar) {
      // Darken needle evergreen tones naturally inside mixed groves
      _tmpColorA.multiplyScalar(0.68);
    } else if (speciesKey === 'sakura') {
      // Blend slightly toward blossom tint in mixed grove if leafColor is default green
      const isDefaultGreen = leafColorHex.toLowerCase() === '#486d3b';
      if (isDefaultGreen) {
        _tmpColorA.set('#7fa353');
      }
    }

    placements.forEach((p, idx) => {
      _dummyObj.position.set(p.x, p.y, p.z);
      _dummyObj.rotation.set(p.tiltX, p.yawRad, p.tiltZ);
      _dummyObj.scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
      _dummyObj.updateMatrix();
      _tmpMatrix.copy(_dummyObj.matrix);

      trunkInst.setMatrixAt(idx, _tmpMatrix);
      foliageInst.setMatrixAt(idx, _tmpMatrix);
      sprigsInst.setMatrixAt(idx, _tmpMatrix);

      _tmpColorB.copy(_tmpColorA);
      // Warm/cool per-tree organic tint shift
      _tmpColorC.setRGB(
        p.colorShade * (0.96 + (idx % 3) * 0.03),
        p.colorShade,
        p.colorShade * (0.94 + ((idx + 1) % 3) * 0.03),
      );
      _tmpColorB.multiply(_tmpColorC);
      foliageInst.setColorAt(idx, _tmpColorB);
      // Perimeter leaf sprigs catch slightly brighter rim light
      _tmpColorB.multiplyScalar(1.06);
      sprigsInst.setColorAt(idx, _tmpColorB);
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    foliageInst.instanceMatrix.needsUpdate = true;
    sprigsInst.instanceMatrix.needsUpdate = true;
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
    if (sprigsInst.instanceColor) sprigsInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    foliageInst.computeBoundingSphere();
    sprigsInst.computeBoundingSphere();

    this.treesGroup.add(trunkInst);
    this.treesGroup.add(foliageInst);
    this.treesGroup.add(sprigsInst);
    this.activeTreeMeshes.push(trunkInst, foliageInst, sprigsInst);
  }

  private spawnCustomInstancedBatch(
    parts: CustomTreeMeshPart[],
    placements: TreeInstancePlacement[],
    leafColorHex: string,
  ): void {
    // A species' own default colour means "not chosen": the model keeps its natural leaf colour.
    const natural = BUILTIN_TREE_SPECIES.some((sp) => sp.defaultLeafColor === leafColorHex.toLowerCase());

    // Neighbouring trees are drawn together, so that groups out of view (or out of the sun's
    // shadow area) are skipped.
    const order = placements.map((_, i) => i).sort((i, j) => placements[i].z - placements[j].z);
    const groups: number[][] = [];
    for (let i = 0; i < order.length; i += TREE_GROUP_SIZE) groups.push(order.slice(i, i + TREE_GROUP_SIZE));

    for (const part of parts) {
      if (part.leafMaps) part.material.map = natural ? part.leafMaps.natural : part.leafMaps.neutral;
      if (natural && part.material.map) _tmpColorA.set('#ffffff');
      else _tmpColorA.set(leafColorHex);

      for (const group of groups) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, group.length);
        inst.customDepthMaterial = part.depthMaterial;
        // The AO pass ignores cut-out leaves and would shade their whole cards.
        if (part.prepassMaterial || part.material.alphaTest > 0 || part.material.transparent) {
          inst.userData.excludeFromAO = true;
        }
        inst.castShadow = true;
        inst.receiveShadow = true;
        // After the room: the walls hide most of the trees, and hidden pixels are not shaded.
        inst.renderOrder = part.prepassMaterial ? 2 : 1;

        group.forEach((placementIdx, idx) => {
          const p = placements[placementIdx];
          _dummyObj.position.set(p.x, p.y, p.z);
          _dummyObj.rotation.set(p.tiltX, p.yawRad, p.tiltZ);
          _dummyObj.scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
          _dummyObj.updateMatrix();
          inst.setMatrixAt(idx, _dummyObj.matrix);

          if (part.isFoliage) {
            _tmpColorB.copy(_tmpColorA).multiplyScalar(p.colorShade);
            inst.setColorAt(idx, _tmpColorB);
          }
        });

        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.boundingSphere!.radius += TREE_SWAY_MARGIN_M;
        this.treesGroup.add(inst);
        this.activeTreeMeshes.push(inst);

        if (part.prepassMaterial) {
          const prepass = new THREE.InstancedMesh(part.geometry, part.prepassMaterial, group.length);
          prepass.instanceMatrix = inst.instanceMatrix;
          prepass.boundingSphere = inst.boundingSphere;
          prepass.renderOrder = 1;
          prepass.userData.excludeFromAO = true;
          this.treesGroup.add(prepass);
          this.activeTreeMeshes.push(prepass);
        }
      }
    }
  }

  public setExternalSkyboxActive(
    externalActive: boolean,
    keepProceduralForeground: boolean,
  ): void {
    this.skyDome.visible = !externalActive;
    this.foregroundGroup.visible = !externalActive || keepProceduralForeground;
  }

  /** Sky, cloud and wind time, so an animation can start from the same moment every time. */
  public getClocks() {
    return {
      sky: this.skyClockSec,
      cloud: this.cloudClockSec,
      wind: this.windClockSec,
      offsetX: this.cloudOffset.x,
      offsetY: this.cloudOffset.y,
    };
  }

  public setClocks(c: ReturnType<ExteriorSystem['getClocks']>): void {
    this.skyClockSec = c.sky;
    this.cloudClockSec = c.cloud;
    this.windClockSec = c.wind;
    this.cloudOffset.x = c.offsetX;
    this.cloudOffset.y = c.offsetY;
  }

  public update(
    dt: number,
    settings: ExteriorSettings,
    environment: LightEnvironment,
    sunDirVec: THREE.Vector3,
    sunColorHex: string,
    sunDiscIntensity: number,
    flash: ExteriorFlashState | null = null,
    skyGain: readonly [number, number, number] = [1, 1, 1],
    moonlit: MoonlitSky | null = null,
  ): void {
    const { timeOfDay } = environment;
    const preset = getEnvironmentPreset(environment);
    const mood = getExteriorMood(environment);
    const makai = timeOfDay === 'makai' ? resolveMakaiSky(settings.makai) : null;

    // 1. Ensure InstancedMesh trees match current count/species/spacing/color
    this.rebuildInstancedTrees(settings);

    // 2. Advance wind & sky clocks
    this.skyClockSec += dt;
    this.cloudClockSec += makai ? dt * makai.clouds.speed : dt;
    const windRad = THREE.MathUtils.degToRad(settings.wind.directionDeg);
    const windDirX = Math.cos(windRad);
    const windDirZ = Math.sin(windRad);

    if (settings.wind.enabled) {
      this.windClockSec += dt * (0.45 + settings.wind.speed * 1.15);
      this.cloudOffset.x += windDirX * dt * (0.04 + settings.wind.speed * 0.06);
      this.cloudOffset.y += windDirZ * dt * (0.04 + settings.wind.speed * 0.06);
    }

    const effectiveWindStrength = settings.wind.enabled ? settings.wind.strength : 0.0;
    const leafDensity = settings.trees.leafDensity;

    const updateUniformSet = (u: WindUniformSet) => {
      u.uWindTime.value = this.windClockSec;
      u.uWindStrength.value = effectiveWindStrength;
      u.uWindDir.value.set(windDirX, windDirZ);
      u.uLeafDensity.value = leafDensity;
    };

    for (const species of Object.values(this.proceduralSpecies)) {
      updateUniformSet(species.trunkWindUniforms);
      updateUniformSet(species.foliageWindUniforms);
    }
    for (const part of this.treeModel ?? []) updateUniformSet(part.windUniforms);

    // 3. Sky Dome, Clouds, Sun/Moon & Time-of-day Backdrop Mood
    this.skyUniforms.uTopColor.value.set(preset.skyTopColor);
    this.skyUniforms.uHorizonColor.value.set(preset.skyHorizonColor);
    this.skyUniforms.uBottomColor.value.set(preset.skyBottomColor);
    if (settings.sky.skyColorOverride) {
      this.skyUniforms.uSkyOverrideColor.value.set(settings.sky.skyColorOverride);
      this.skyUniforms.uSkyOverrideMix.value = 0.72;
    } else {
      this.skyUniforms.uSkyOverrideMix.value = 0.0;
    }

    this.skyUniforms.uSkyGain.value.set(...skyGain);
    this.skyUniforms.uSunDir.value.copy(sunDirVec);
    this.skyUniforms.uSunColor.value.set(sunColorHex);
    this.skyUniforms.uSunIntensity.value = sunDiscIntensity;
    this.skyUniforms.uSunDiscSize.value = mood.sunDiscSize;
    this.skyUniforms.uNightMoon.value = timeOfDay === 'night' || timeOfDay === 'midnight' ? 1 : 0;

    this.skyUniforms.uCloudsEnabled.value = settings.sky.cloudsEnabled ? 1.0 : 0.0;
    this.skyUniforms.uCloudAmount.value = settings.sky.cloudAmount;
    this.skyUniforms.uCloudBaseColor.value.set(mood.cloudBaseColor);
    this.skyUniforms.uCloudLitColor.value.set(mood.cloudLitColor);
    this.skyUniforms.uStarAmount.value = mood.starAmount;
    this.skyUniforms.uWindOffset.value.copy(this.cloudOffset);
    this.skyUniforms.uTime.value = this.skyClockSec;
    this.skyUniforms.uCloudTime.value = this.cloudClockSec;
    this.applyMoonlitSky(moonlit);
    this.applyMakaiSky(makai);
    if (!makai) this.skyUniforms.uCloudCover.value = mood.cloudCover ?? 0;
    this.applyFlash(flash);

    // 4. Courtyard ground, opposite wing lights & mountain ridges
    this.groundMat.color.set(mood.groundTint);
    this.ridgeMatNear.color.set(mood.ridgeColor);
    _tmpColorA.set(mood.ridgeColor).lerp(_tmpColorB.set(mood.hazeColor), 0.32);
    this.ridgeMatFar.color.copy(_tmpColorA);
    this.applyMountainHeight(resolveExteriorMountains(settings.mountains).heightScale);

    const oppGlow =
      timeOfDay === 'night'
        ? 0.65
        : timeOfDay === 'midnight'
          ? 0.35
          : timeOfDay === 'evening'
            ? 0.28
            : timeOfDay === 'makai'
              ? 0.15
              : 0.0;
    this.exteriorBuildingWindowMat.emissiveIntensity = oppGlow;
  }

  /** Stretch both ridge layers upward from the ground; 1 = exactly the original ridges. */
  private applyMountainHeight(scale: number): void {
    if (scale === this.appliedMountainScale) return;
    this.appliedMountainScale = scale;
    for (const layer of this.ridgeLayers) placeRidgeLayerMesh(layer.mesh, layer.maxHeight, scale);
  }

  /** 夜の雰囲気; null = the plain night and every other time of day, drawn as before. */
  private applyMoonlitSky(moonlit: MoonlitSky | null): void {
    const u = this.skyUniforms;
    u.uMoonlit.value = moonlit ? 1 : 0;
    u.uMoonBank.value = moonlit?.clouds ? 1 : 0;
    u.uMilkyWay.value = moonlit?.stars ? 0.45 : 0;
    if (!moonlit) return;
    u.uMoonlitDir.value.copy(moonlit.direction);
    u.uMoonlitRadius.value = moonlit.stars ? MOON_RADIUS.stars : MOON_RADIUS.standard;
    u.uMoonBankShift.value = moonBankShift(this.cloudClockSec);
    if (moonlit.clouds) {
      u.uCloudBaseColor.value.set(MOON_CLOUDS.baseColor);
      u.uCloudLitColor.value.set(MOON_CLOUDS.litColor);
    }
    if (moonlit.stars) {
      u.uTopColor.value.set(STARRY_SKY.topColor);
      u.uHorizonColor.value.set(STARRY_SKY.horizonColor);
    }
  }

  /** Direct moonlight left by the cloud in front of the moon (1 = all of it). */
  public getMoonlightLevel(settings: ExteriorSettings, moonlit: MoonlitSky | null): number {
    if (!moonlit?.clouds || !settings.sky.cloudsEnabled || !this.skyDome.visible) return 1;
    return moonlightLevel(this.cloudClockSec);
  }

  /** 魔界 sky parts; neutral values (exactly the old drawing) for every other time of day. */
  private applyMakaiSky(makai: MakaiSkySettings | null): void {
    const u = this.skyUniforms;
    if (!makai) {
      u.uMakai.value = 0;
      u.uVeil.value = 0;
      u.uCloudStretch.value = 1;
      u.uCloudBand.value.set(-1, 2);
      u.uCloudOpacity.value = 1;
      u.uCloudCover.value = 0;
      u.uGradEnd.value = 0.52;
      u.uCloudHorizonBlend.value = 1;
      return;
    }
    u.uMakai.value = 1;
    u.uTopColor.value.set(makai.topColor);
    u.uHorizonColor.value.set(makai.horizonColor);
    u.uVeil.value = makai.veil;
    const [mx, my, mz] = makaiMoonDirection(makai.moon);
    u.uMoonDir.value.set(mx, my, mz);
    u.uMoonRadius.value = THREE.MathUtils.degToRad(makai.moon.radiusDeg);
    u.uMoonBody.value.set(makai.moon.bodyColor);
    u.uMoonRim.value.set(makai.moon.rimColor);
    u.uMoonRimIntensity.value = makai.moon.rimIntensity;
    u.uMoonRimWidth.value = makai.moon.rimWidth;
    u.uMoonGlow.value = makai.moon.glow;
    u.uMoonFront.value = makai.moon.inFrontOfClouds ? 1 : 0;
    u.uCloudStretch.value = makai.clouds.stretch;
    u.uCloudBand.value.set(makai.clouds.bandLow, makai.clouds.bandHigh);
    u.uCloudOpacity.value = makai.clouds.opacity;
    u.uCloudCover.value = makai.clouds.cover;
    u.uGradEnd.value = makai.gradientHeight;
    u.uCloudHorizonBlend.value = makai.clouds.horizonBlend;
    u.uCloudBaseColor.value.set(makai.clouds.shadeColor);
    u.uCloudLitColor.value.set(makai.clouds.color);
  }

  /** Lightning in the sky (level 0 = none). */
  private applyFlash(flash: ExteriorFlashState | null): void {
    const u = this.skyUniforms;
    if (!flash || flash.level <= 0) {
      u.uFlash.value = 0;
      return;
    }
    u.uFlash.value = flash.level;
    u.uFlashColor.value.set(flash.colorHex);
    u.uFlashDir.value.set(flash.dir[0], flash.dir[1], flash.dir[2]);
  }

  public dispose(): void {
    this.clearActiveTreeMeshes();
    this.disposeTreeModel();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

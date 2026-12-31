import * as THREE from 'three';
import { STEM_SHARE, type VaseRim } from './smallPropMesh';

/**
 * The wind from the windows on a flower in a vase: the stem bends from the rim up, the blossom
 * moves as a whole, and the vase stands still. Follows the clock and strength of the curtains.
 * How far each vertex takes part sits in the geometry, because everything placed from one model
 * shares its materials.
 */
const ATTRIBUTE = 'flowerSway'; // (share of the bend, rim x, rim y, rim z)

export interface FlowerWindUniforms {
  uFlowerWindTime: { value: number };
  /** Strength of the wind that reaches the room; 0 = still. */
  uFlowerWindStrength: { value: number };
  /** Horizontal direction in the classroom (x, z), length 1. */
  uFlowerWindDir: { value: THREE.Vector2 };
}

export function createFlowerWindUniforms(): FlowerWindUniforms {
  return {
    uFlowerWindTime: { value: 0 },
    uFlowerWindStrength: { value: 0 },
    uFlowerWindDir: { value: new THREE.Vector2(1, 0) },
  };
}

/** Marks what stands above the rim. Changes the geometry, so it must not be a shared one. True if anything sways. */
export function setFlowerSway(geometry: THREE.BufferGeometry, upright: THREE.BufferGeometry, rim: VaseRim): boolean {
  const y = upright.attributes.position;
  const sway = new THREE.BufferAttribute(new Float32Array(y.count * 4), 4);
  const from = rim.y + rim.plantHeight * 0.01; // the lip of the vase is not part of the plant
  let any = false;
  for (let i = 0; i < y.count; i++) {
    const t = Math.min(1, Math.max(0, (y.getY(i) - from) / (rim.plantHeight * STEM_SHARE)));
    if (t > 0) any = true;
    sway.setXYZW(i, t * (2 - t), rim.x, rim.y, rim.z);
  }
  if (!any) return false;
  geometry.setAttribute(ATTRIBUTE, sway);
  // Room for the swing, so the flower is not culled at the edge of the picture.
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += rim.plantHeight * 0.4;
  return true;
}

const SWAY_VERTEX = /* glsl */ `
attribute vec4 ${ATTRIBUTE};
uniform float uFlowerWindTime;
uniform float uFlowerWindStrength;
uniform vec2 uFlowerWindDir;

// Turn of this vertex around the rim of the vase, as a rotation vector in the model's own space.
vec3 flowerTurn() {
  vec3 at = modelMatrix[3].xyz;
  // A gust reaches flowers further downwind a little later.
  float t = uFlowerWindTime - dot(at.xz, uFlowerWindDir) * 0.35;
  float gustA = sin(t * 1.05 + 1.99 + sin(t * 0.45 + 1.15) * 0.65);
  float gustB = sin(t * 1.72 - 1.62);
  float gust = max(0.10, 0.58 + 0.27 * gustA + 0.17 * gustB); // as on the curtains
  float amp = 0.6 * (1.0 - exp(-1.3 * uFlowerWindStrength)); // a stem gives way less and less
  float along = amp * (0.25 * gust + 0.12 * sin(t * 3.3 + 0.6 * gustA));
  float across = amp * (0.09 * sin(t * 2.3 + 1.3) + 0.035 * sin(t * 4.1));
  float twist = amp * 0.16 * sin(t * 1.9 + 0.4 + gustB);
  vec2 lean = uFlowerWindDir * along + vec2(-uFlowerWindDir.y, uFlowerWindDir.x) * across;
  vec3 turn = vec3(lean.y, twist, -lean.x);
  // To model space: the inverse of a rotation with an even scale.
  mat3 m = mat3(modelMatrix);
  return (turn * m) / max(1e-6, length(m[0])) * ${ATTRIBUTE}.x;
}

vec3 flowerRotate(vec3 v, vec3 turn) {
  float angle = length(turn);
  if (angle < 1e-5) return v;
  vec3 k = turn / angle;
  float c = cos(angle);
  return v * c + cross(k, v) * sin(angle) + k * dot(k, v) * (1.0 - c);
}
`;

const patched = new WeakSet<THREE.Material>();

/** Adds the sway to a material. Meshes without the vertex shares stand still. */
export function applyFlowerWind(material: THREE.Material, uniforms: FlowerWindUniforms): void {
  if (patched.has(material)) return;
  patched.add(material);
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${SWAY_VERTEX}\nvoid main() {`)
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nobjectNormal = flowerRotate(objectNormal, flowerTurn());',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\ntransformed = ${ATTRIBUTE}.yzw + flowerRotate(transformed - ${ATTRIBUTE}.yzw, flowerTurn());`,
      );
  };
  material.customProgramCacheKey = () => `${key}|flowerWind`;
  material.needsUpdate = true;
}
const depthMaterials = new WeakMap<THREE.Material, THREE.MeshDepthMaterial>();

/** Shadow of the swaying flower. One per visible material: three.js copies its cut-out settings over. */
export function flowerDepthMaterial(material: THREE.Material, uniforms: FlowerWindUniforms): THREE.MeshDepthMaterial {
  let depth = depthMaterials.get(material);
  if (!depth) {
    const made = new THREE.MeshDepthMaterial();
    applyFlowerWind(made, uniforms);
    material.addEventListener('dispose', () => made.dispose());
    depth = made;
    depthMaterials.set(material, depth);
  }
  return depth;
}

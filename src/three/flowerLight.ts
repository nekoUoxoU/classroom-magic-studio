import * as THREE from 'three';
import type { VaseRim } from './smallPropMesh';

/**
 * A soft light that only falls on a flower: not on its vase, the wall or the shelf. A lamp in the
 * scene would light all of them, so it is worked out in the flower's own material instead.
 * The strength sits in the vertices, because everything placed from one model shares its materials.
 */
const ATTRIBUTE = 'flowerLight';

/** Marks what stands above the rim of the vase. Changes the geometry, so it must not be a shared one. */
export function setFlowerLight(
  geometry: THREE.BufferGeometry,
  upright: THREE.BufferGeometry,
  rim: VaseRim,
  strength: number,
): void {
  const y = upright.attributes.position;
  const light = geometry.getAttribute(ATTRIBUTE) ?? new THREE.BufferAttribute(new Float32Array(y.count), 1);
  const from = rim.y + rim.plantHeight * 0.01; // the lip of the vase is not part of the plant
  for (let i = 0; i < y.count; i++) light.setX(i, y.getY(i) > from ? strength : 0);
  light.needsUpdate = true;
  geometry.setAttribute(ATTRIBUTE, light);
}

const patched = new WeakSet<THREE.Material>();

/** Without the vertex strengths (other uses of the material) the light is 0. */
export function receiveFlowerLight(material: THREE.Material): void {
  if (patched.has(material)) return;
  patched.add(material);
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    before.call(material, shader, renderer);
    shader.vertexShader = `attribute float ${ATTRIBUTE};\nvarying float vFlowerLight;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\nvFlowerLight = ${ATTRIBUTE};`,
    );
    // Warm, from the windows and the front. The wrap keeps the petals facing away from going black.
    shader.fragmentShader = `varying float vFlowerLight;\n${shader.fragmentShader}`.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      {
        vec3 toLight = normalize((viewMatrix * vec4(-0.55, 0.5, -0.7, 0.0)).xyz);
        float facing = max((dot(normal, toLight) + 0.25) / 1.25, 0.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.84, 0.68) * facing * vFlowerLight;
      }`,
    );
  };
  material.customProgramCacheKey = () => `${key}|flowerLight`;
  material.needsUpdate = true;
}

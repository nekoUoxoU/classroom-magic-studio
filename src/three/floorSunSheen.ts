import * as THREE from 'three';

/** Shared by the floor material; the engine sets them from the CinematicLook. */
export const floorSunUniforms = {
  /** Multiplier of the sunlight the boards scatter (their lit wood colour). */
  uFloorSunLit: { value: 1 },
  /** Multiplier of the sun's mirror-like glare on the varnish. */
  uFloorSunGlare: { value: new THREE.Vector3(1, 1, 1) },
};

const SUN_CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

/**
 * Lets the wood and the varnish of the floor answer the sun separately. Only the directional
 * light is touched: lamps, candles and the light of the magic circle stay as they are.
 */
export function applyFloorSunSheen(material: THREE.MeshStandardMaterial): void {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const at = chunk.indexOf(SUN_CALL, chunk.indexOf('directionalLights[ i ]'));
  if (at < 0) {
    console.warn('floorSunSheen: three.js light shader has changed, the floor keeps its plain sunlight');
    return;
  }
  const lights = `${chunk.slice(0, at)}
    vec3 litBefore = reflectedLight.directDiffuse;
    vec3 glareBefore = reflectedLight.directSpecular;
    ${SUN_CALL}
    reflectedLight.directDiffuse = mix( litBefore, reflectedLight.directDiffuse, uFloorSunLit );
    reflectedLight.directSpecular = mix( glareBefore, reflectedLight.directSpecular, uFloorSunGlare );
${chunk.slice(at + SUN_CALL.length)}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, floorSunUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFloorSunLit;\nuniform vec3 uFloorSunGlare;')
      .replace('#include <lights_fragment_begin>', lights);
  };
  material.customProgramCacheKey = () => 'floor-sun-sheen';
}

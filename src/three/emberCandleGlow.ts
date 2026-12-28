import * as THREE from 'three';

/**
 * Warm light from the drifting ember swarm on the candle wax only (diffuse + a glossy
 * highlight), so the candles catch the sparks without the embers lighting the room.
 * One shared set of uniforms; the ritual rig moves it to the swarm and sets its strength.
 */
export const emberCandleGlowUniforms = {
  uEmberGlowPos: { value: new THREE.Vector3() },
  /** Colour x strength; 0 = off. */
  uEmberGlowColor: { value: new THREE.Color(0, 0, 0) },
  /** Falloff distance (m). */
  uEmberGlowRange: { value: 0.09 },
};

export function applyEmberCandleGlow(material: THREE.MeshStandardMaterial): void {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    Object.assign(shader.uniforms, emberCandleGlowUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uEmberGlowPos;
uniform vec3 uEmberGlowColor;
uniform float uEmberGlowRange;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 lp = (viewMatrix * vec4(uEmberGlowPos, 1.0)).xyz + vViewPosition;
  float dist = length(lp);
  vec3 L = lp / max(dist, 1e-5);
  vec3 V = normalize(vViewPosition);
  vec3 N = normalize(normal);
  float att = 1.0 / (1.0 + (dist / uEmberGlowRange) * (dist / uEmberGlowRange));
  float wrap = max((dot(N, L) + 0.35) / 1.35, 0.0);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 48.0);
  outgoingLight += uEmberGlowColor * att * (diffuseColor.rgb * wrap * 0.6 + vec3(spec * 1.6));
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'ember-candle-glow';
  material.needsUpdate = true;
}

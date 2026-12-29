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
  /** The magic circle's own light (appear / flash) on the wax: position, colour x strength. */
  uCircleGlowPos: { value: new THREE.Vector3() },
  uCircleGlowColor: { value: new THREE.Color(0, 0, 0) },
  uCircleGlowRange: { value: 0.22 },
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
uniform float uEmberGlowRange;
uniform vec3 uCircleGlowPos;
uniform vec3 uCircleGlowColor;
uniform float uCircleGlowRange;
vec3 emberWaxLight(vec3 pos, vec3 color, float range, vec3 N, vec3 V, vec3 albedo, float shine) {
  vec3 lp = (viewMatrix * vec4(pos, 1.0)).xyz + vViewPosition;
  float dist = length(lp);
  vec3 L = lp / max(dist, 1e-5);
  float att = 1.0 / (1.0 + (dist / range) * (dist / range));
  float wrap = max((dot(N, L) + 0.35) / 1.35, 0.0);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 48.0);
  // Grazing sheen along the candle's edge facing the light (glossy wax).
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * max(dot(N, L), 0.0);
  return color * att * (albedo * wrap * 0.6 + vec3(spec * 1.6) + vec3(rim * shine));
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 V = normalize(vViewPosition);
  vec3 N = normalize(normal);
  outgoingLight += emberWaxLight(uEmberGlowPos, uEmberGlowColor, uEmberGlowRange, N, V, diffuseColor.rgb, 0.0);
  outgoingLight += emberWaxLight(uCircleGlowPos, uCircleGlowColor, uCircleGlowRange, N, V, diffuseColor.rgb, 2.2);
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'ember-candle-glow';
  material.needsUpdate = true;
}

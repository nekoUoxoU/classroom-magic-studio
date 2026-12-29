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
  /** 0..1: how glossy (sharp, bright highlight) the circle's reflection on the wax is. */
  uCircleGlowGloss: { value: 0.85 },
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
uniform float uCircleGlowGloss;
vec3 emberWaxLight(vec3 pos, vec3 color, float range, vec3 N, vec3 V, vec3 albedo, float shine, float gloss) {
  vec3 lp = (viewMatrix * vec4(pos, 1.0)).xyz + vViewPosition;
  float dist = length(lp);
  vec3 L = lp / max(dist, 1e-5);
  float att = 1.0 / (1.0 + (dist / range) * (dist / range));
  float wrap = max((dot(N, L) + 0.35) / 1.35, 0.0);
  // gloss 0..1: like turning the wax's roughness down, the highlight gets smaller and much
  // brighter (energy kept roughly constant), and the soft spread of the light shrinks.
  float specPow = mix(48.0, 900.0, gloss * gloss);
  float specGain = 1.6 * mix(1.0, (specPow + 8.0) / 56.0, gloss);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), specPow) * specGain;
  // Grazing sheen along the candle's edge facing the light (glossy wax).
  float rim = pow(1.0 - max(dot(N, V), 0.0), mix(3.0, 7.0, gloss)) * max(dot(N, L), 0.0);
  return color * att * (albedo * wrap * mix(0.6, 0.3, gloss) + vec3(spec) + vec3(rim * shine * mix(1.0, 1.6, gloss)));
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 V = normalize(vViewPosition);
  vec3 N = normalize(normal);
  outgoingLight += emberWaxLight(uEmberGlowPos, uEmberGlowColor, uEmberGlowRange, N, V, diffuseColor.rgb, 0.0, 0.0);
  outgoingLight += emberWaxLight(uCircleGlowPos, uCircleGlowColor, uCircleGlowRange, N, V, diffuseColor.rgb, 2.2, uCircleGlowGloss);
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'ember-candle-glow';
  material.needsUpdate = true;
}

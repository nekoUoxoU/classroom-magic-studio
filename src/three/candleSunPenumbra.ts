import * as THREE from 'three';

/** Half the apparent width of the sun, in radians: how fast shadow edges soften with distance. */
const SUN_ANGULAR_RADIUS = THREE.MathUtils.degToRad(0.265);
/** From the window frames to the ritual desk, along the sunlight (m). */
const WINDOW_DISTANCE = 4.5;

/** Half-width of the soft edge of a window frame's shadow at the candles (m). */
export const CANDLE_PENUMBRA = Math.tan(SUN_ANGULAR_RADIUS) * WINDOW_DISTANCE;

/** The same as a share of the height of the sun's shadow map; set by syncCandleSunPenumbra. */
export const candleSunPenumbraUniforms = { uSunPenumbra: { value: 0 } };

export function syncCandleSunPenumbra(sun: THREE.DirectionalLight): void {
  const { top, bottom } = sun.shadow.camera;
  candleSunPenumbraUniforms.uSunPenumbra.value = CANDLE_PENUMBRA / (top - bottom);
}

const SUN_SHADOW_CALL =
  'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )';

/**
 * Window bars are so far away that their shadow fades over about 4 cm, half the height of a
 * candle. The shadow map alone draws a sharp line across the wax, as if it were painted on.
 * Averages the shadow along the candle only: sideways, the round wax would shade itself.
 */
export function applyCandleSunPenumbra(material: THREE.MeshStandardMaterial): void {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(SUN_SHADOW_CALL)) {
    console.warn('candleSunPenumbra: three.js light shader has changed, candles keep sharp shadow edges');
    return;
  }
  const lights = chunk.replace(
    SUN_SHADOW_CALL,
    'candleSunShadow( directionalShadowMap[ i ], directionalLightShadow, vDirectionalShadowCoord[ i ] )',
  );
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, candleSunPenumbraUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <shadowmap_pars_fragment>',
        `#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform float uSunPenumbra;
// The shadow camera stands upright, so its v axis runs along the candle.
float candleSunShadow( sampler2DShadow map, DirectionalLightShadow s, vec4 coord ) {
  float sum = 0.0;
  float weight = 0.0;
  for ( int k = -3; k <= 3; k ++ ) {
    float at = float( k ) / 3.5;
    float w = sqrt( 1.0 - at * at ); // the sun is a disc
    vec4 c = coord;
    c.y += at * uSunPenumbra * coord.w;
    sum += w * getShadow( map, s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, c );
    weight += w;
  }
  return sum / weight;
}
#endif`,
      )
      .replace('#include <lights_fragment_begin>', lights);
  };
  material.customProgramCacheKey = () => `${key}|sun-penumbra`;
}

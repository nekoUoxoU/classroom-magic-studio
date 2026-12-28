import * as THREE from 'three';

/**
 * Side of the repeating cell of the curtains' shadow pattern, in shadow-map texels. The
 * filter below averages exactly one cell, so the pattern turns into an even half-shade.
 */
export const SHADOW_PATTERN_CELL = 4;

/**
 * Rank (0-15) of a shadow-map texel in the 4x4 pattern that makes cloth partly block the sun.
 */
export const SHADOW_PATTERN_GLSL = /* glsl */ `
  float shadowPatternRank(vec2 texel) {
    vec2 fine = mod(floor(texel), 2.0);
    vec2 coarse = mod(floor(texel * 0.5), 2.0);
    // 2x2 order: 0 2 / 3 1
    float a = 2.0 * abs(fine.x - fine.y) + fine.y;
    float b = 2.0 * abs(coarse.x - coarse.y) + coarse.y;
    return a + 4.0 * b;
  }
`;

/** An even 4x4-texel average with only 9 lookups: neighbours share a hardware-filtered one. */
const FILTER_FUNCTIONS = /* glsl */ `
  float shadowCellAverage( sampler2DShadow map, vec2 mapSize, vec3 coord ) {
    vec2 start = coord.xy * mapSize - 2.0;
    vec2 cell = floor( start );
    vec2 f = start - cell;
    vec3 wx = vec3( 2.0 - f.x, 2.0, f.x );
    vec3 wy = vec3( 2.0 - f.y, 2.0, f.y );
    vec3 px = ( cell.x + 0.5 + vec3( 1.0 / wx.x, 2.5, 4.0 ) ) / mapSize.x;
    vec3 py = ( cell.y + 0.5 + vec3( 1.0 / wy.x, 2.5, 4.0 ) ) / mapSize.y;
    float sum = 0.0;
    for ( int y = 0; y < 3; y ++ ) {
      for ( int x = 0; x < 3; x ++ ) {
        sum += wx[ x ] * wy[ y ] * texture( map, vec3( px[ x ], py[ y ], coord.z ) );
      }
    }
    return sum / 16.0;
  }

  float smoothShadow( sampler2DShadow map, vec2 mapSize, vec3 coord, float radius ) {
    if ( radius <= 2.05 ) {
      float even = shadowCellAverage( map, mapSize, coord );
      return radius >= 1.95 ? even : mix( texture( map, coord ), even, radius * 0.5 );
    }
    // Softer: four averages side by side
    vec2 o = ( radius - 2.0 ) * 0.66 / mapSize;
    return 0.25 * (
      shadowCellAverage( map, mapSize, coord + vec3( - o.x, - o.y, 0.0 ) ) +
      shadowCellAverage( map, mapSize, coord + vec3( o.x, - o.y, 0.0 ) ) +
      shadowCellAverage( map, mapSize, coord + vec3( - o.x, o.y, 0.0 ) ) +
      shadowCellAverage( map, mapSize, coord + vec3( o.x, o.y, 0.0 ) )
    );
  }

  float getShadow( sampler2DShadow`;

const CHUNK_START = 'vec2 texelSize = vec2( 1.0 ) / shadowMapSize;';
const CHUNK_END = ') * 0.2;';

/**
 * three.js rotates its 5 shadow lookups by a per-pixel noise, which shows as fine diagonal
 * hatching in soft shadows. Replaces them with a noise-free average, for every material.
 * Call before the first material is compiled.
 */
export function installSmoothShadowFilter(): void {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes('smoothShadow(')) return;
  const start = chunk.indexOf(CHUNK_START);
  const end = chunk.indexOf(CHUNK_END, start);
  if (start < 0 || end < 0) {
    console.warn('smoothShadowFilter: unknown three.js shadow code, keeping the original filter');
    return;
  }
  const patched =
    chunk.slice(0, start) +
    'shadow = smoothShadow( shadowMap, shadowMapSize, shadowCoord.xyz, shadowRadius );' +
    chunk.slice(end + CHUNK_END.length);
  (THREE.ShaderChunk as Record<string, string>).shadowmap_pars_fragment = patched.replace(
    'float getShadow( sampler2DShadow',
    FILTER_FUNCTIONS.trimStart(),
  );
}

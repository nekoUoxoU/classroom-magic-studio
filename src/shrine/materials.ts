import * as THREE from 'three';
import type { Surface } from './surfaces';
import { EFFECTS_GLSL, effectUniforms } from './effects';
import { OPENING } from './layout';
import type { Mood } from './times';

/** three's physical material with this forest's light: sun flecks, moist air, moss and lit leaves. */

/** Read by every material here. `setMood` fills in what depends on the time of day. */
export const shared = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uCookie: { value: null as THREE.Texture | null },
  uAir: { value: new THREE.Vector2() },
  uAirLow: { value: new THREE.Vector3() },
  uAirHigh: { value: new THREE.Vector3() },
  uAirGlow: { value: new THREE.Vector3() },
};

export function setMood(mood: Mood): void {
  shared.uSunDir.value.set(...mood.sun).normalize();
  shared.uAir.value.set(mood.air.from, mood.air.density);
  shared.uAirLow.value.set(...mood.air.low);
  shared.uAirHigh.value.set(...mood.air.high);
  shared.uAirGlow.value.set(...mood.air.glow);
}

const VERTEX_HEAD = /* glsl */ `
varying vec3 vWorldP;
varying vec3 vWorldN;
`;
const VERTEX_WORLD = /* glsl */ `
#include <project_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  vWorldP = (modelMatrix * wp).xyz;
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform sampler2D uCookie;
uniform vec2 uAir;
uniform vec3 uAirLow;
uniform vec3 uAirHigh;
uniform vec3 uAirGlow;
varying vec3 vWorldP;
varying vec3 vWorldN;
${EFFECTS_GLSL}
/** 0..1: sunlight that finds a hole between the leaves above, trembling as they move. */
float sunFleck(vec3 p) {
  vec2 q = (p - uSunDir * (p.y / uSunDir.y)).xz;
  vec2 sway = vec2(sin(uTime * 0.6 + q.y * 0.3), cos(uTime * 0.43 + q.x * 0.3));
  float a = texture2D(uCookie, q * 0.115 + 0.0035 * sway).r;
  float b = texture2D(uCookie, q.yx * 0.083 + 0.37 - 0.0045 * sway.yx).r;
  float light = min(1.0, a * 1.5 + b * 0.8);
  return light * light * (1.6 - 0.6 * light);
}

/** Moist air: farther things sink into the glow of the forest, most around the opening. */
vec3 moistAir(vec3 colour) {
  vec3 ray = vWorldP - cameraPosition;
  float d = length(ray);
  ray /= d;
  float amount = 1.0 - exp(-max(0.0, d - uAir.x) * uAir.y);
  float glow = pow(max(0.0, dot(ray, normalize(vec3(0.0, ${OPENING}, -1.0)))), 14.0);
  vec3 tint = mix(uAirLow, uAirHigh, smoothstep(-0.1, 0.5, ray.y));
  tint = blueShade(tint, vec3(0.34, 1.02, 2.3), 2.0) * (1.0 - 0.2 * uBlue);
  tint += blueShade(uAirGlow, vec3(0.5, 0.96, 2.4), 6.0) * glow * mix(0.55, 1.0, sunThrough(vec3(0.0, 0.0, -4.0)));
  return mix(colour, tint, amount);
}
`;

const SUN_LIGHT = THREE.ShaderChunk.lights_fragment_begin
  .replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );
    directLight.color *= sunThrough(vWorldP);
    float fleck = sunFleck(vWorldP);
    #ifdef LEAF
      // Looking up into the light one sees the undersides: lit through, not lit from above.
      float below = smoothstep(0.42, 0.9, dot(normalize(vWorldP - cameraPosition), uSunDir));
      // High leaves are the ones that catch the sun; what is left reaches the ground as flecks.
      float crown = texture2D(uCookie, vWorldP.zx * 0.19 + vWorldP.y * 0.23).b;
      fleck = max(fleck * 0.8, mix(0.02, 0.85, crown * crown) * smoothstep(4.5, 9.0, vWorldP.y));
      fleck = max(fleck, vOwn);
      vec3 through = directLight.color * fleck;
    #endif
    directLight.color *= fleck;
    #ifdef LEAF
      directLight.color *= 1.0 - 0.85 * below;
    #endif`,
  )
  .replace(
    /(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^\n]*\n)/,
    `$1
    #ifdef LEAF
      // Seen against the sun, a leaf lets warm green light through.
      through = mix(directLight.color, through, max(vOwn, below));
      float against = 0.35 + 0.65 * saturate(-dot(geometryNormal, directLight.direction) * 0.6 + 0.4) + 0.55 * below;
      reflectedLight.directDiffuse += through * against * diffuseColor.rgb * vec3(0.17, 0.19, 0.06);
    #endif
    `,
  );
const LAMP_LIGHT = /* glsl */ `
{
  vec3 lamp = lampLight(vWorldP, inverseTransformDirection(geometryNormal, viewMatrix));
  reflectedLight.directDiffuse += lamp * diffuseColor.rgb;
}
`;

if (!SUN_LIGHT.includes('sunFleck') || !SUN_LIGHT.includes('against')) {
  throw new Error('shrine: three.js changed its light shader');
}

type Patch = (shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void;

/** `wet`: how much of its colour and of its roughness each thing keeps after rain. */
function inForest(material: THREE.MeshStandardMaterial, key: string, patch?: Patch, wet: [string, string] = ['0.72', '0.55']): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, effectUniforms);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader
      .replace('#include <project_vertex>', VERTEX_WORLD)
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>\n vWorldN = inverseTransformDirection(transformedNormal, viewMatrix);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAGMENT_HEAD}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', `diffuseColor.rgb *= mix(1.0, ${wet[0]}, uWet);\nroughnessFactor *= mix(1.0, ${wet[1]}, uWet);\n#include <lights_physical_fragment>`)
      .replace('#include <lights_fragment_begin>', SUN_LIGHT + LAMP_LIGHT)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb *= mix(0.74, 1.0, min(1.0, sunThrough(vWorldP)));
        #ifdef LEAF
          // From teal to blue, patch by patch.
          float deep = 0.5 + 0.5 * sin(vWorldP.x * 1.7 + vWorldP.z * 1.1 + sin(vWorldP.y * 2.3));
          gl_FragColor.rgb = blueShade(gl_FragColor.rgb, mix(vec3(0.16, 1.17, 1.05), vec3(0.2, 1.03, 2.0), deep), 0.44);
          gl_FragColor.rgb *= 1.0 - 0.22 * uBlue;
        #else
          // The shrine keeps the brown of its wood.
          vec3 cool = blueShade(gl_FragColor.rgb, vec3(0.75, 0.99, 1.8), 1.0) * (1.0 - 0.3 * uBlue);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, cool, ${['wood', 'copper', 'iron'].includes(key) ? '0.3' : '1.0'});
        #endif
        gl_FragColor.rgb = moistAir(gl_FragColor.rgb);`);
    patch?.(shader);
  };
  material.customProgramCacheKey = () => `shrine-${key}`;
  return material;
}

/** Baked occlusion (attribute aAo) for the light that comes from all around. */
const withAo: Patch = (shader) => {
  shader.vertexShader = `attribute float aAo;\nvarying float vAo;\n${shader.vertexShader}`.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\n vAo = aAo;',
  );
  shader.fragmentShader = `varying float vAo;\n${shader.fragmentShader}`.replace(
    '#include <aomap_fragment>',
    `reflectedLight.indirectDiffuse *= vAo;
     reflectedLight.indirectSpecular *= vAo * vAo;
     reflectedLight.directDiffuse *= mix(1.0, vAo, 0.4);`,
  );
};

/** Stone and forest floor: textures projected from three sides, with moss growing on top. */
export function earthMaterial(surface: Surface, kind: 'stone' | 'floor'): THREE.MeshStandardMaterial {
  const stone = kind === 'stone';
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  return inForest(material, kind, (shader) => {
    withAo(shader);
    Object.assign(shader.uniforms, { uSurface: { value: surface.map }, uRelief: { value: surface.normalMap } });
    shader.fragmentShader = `uniform sampler2D uSurface;\nuniform sampler2D uRelief;\n${shader.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `
        vec3 gn = normalize(vWorldN);
        vec3 side = pow(abs(gn), vec3(5.0));
        side /= side.x + side.y + side.z;
        vec3 tp = vWorldP * ${stone ? '0.72' : '0.62'};
        vec4 s = texture2D(uSurface, tp.zy) * side.x + texture2D(uSurface, tp.xz + 0.31) * side.y + texture2D(uSurface, tp.xy + 0.67) * side.z;
        vec3 rx = texture2D(uRelief, tp.zy).xyz, ry = texture2D(uRelief, tp.xz + 0.31).xyz, rz = texture2D(uRelief, tp.xy + 0.67).xyz;
        float surfaceRough = rx.z * side.x + ry.z * side.y + rz.z * side.z;
        rx.xy = rx.xy * 2.0 - 1.0; ry.xy = ry.xy * 2.0 - 1.0; rz.xy = rz.xy * 2.0 - 1.0;
        vec3 relief = vec3(0.0, rx.y, rx.x) * side.x + vec3(ry.x, 0.0, ry.y) * side.y + vec3(rz.x, rz.y, 0.0) * side.z;
        diffuseColor.rgb = s.rgb;
        // Moss: on what faces up, in hollows and joints, ragged at its rim.
        vec3 mp = vWorldP * 0.37;
        float patchy = texture2D(uSurface, mp.xz + mp.y * 0.6).a * 0.65 + texture2D(uSurface, vWorldP.xz * 1.9 + vWorldP.y).a * 0.35;
        float moss = smoothstep(0.0, 0.13, patchy - ${stone ? '0.60' : '0.44'} + 0.12 * gn.y + 0.34 * (1.0 - vAo));
        float tuft = texture2D(uSurface, vWorldP.xz * 5.3 + vWorldP.y * 3.1).a * 0.6 + texture2D(uSurface, vWorldP.xz * 13.0 + vWorldP.y * 7.0).a * 0.4;
        vec3 mossColour = mix(vec3(0.012, 0.022, 0.006), vec3(0.105, 0.150, 0.026), smoothstep(0.25, 0.68, tuft));
        diffuseColor.rgb = mix(diffuseColor.rgb, mossColour, moss * 0.93);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        // Damp patches on bare stone shine with the sky.
        `float damp = smoothstep(0.42, 0.6, texture2D(uSurface, vWorldP.xz * 0.21 + 0.4).a) * (1.0 - moss);
         float roughnessFactor = mix(surfaceRough, ${stone ? '0.42' : '0.7'}, damp);
         roughnessFactor = mix(roughnessFactor, 1.0, moss);
         diffuseColor.rgb *= mix(1.0, 0.66, damp);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `normal = normalize(mat3(viewMatrix) * (gn + relief * mix(1.0, 0.55, moss) + moss * 0.5 * (tuft - 0.45) * vec3(0.7, 0.4, 0.7)));
         // Rain stands in the hollows of whatever lies flat.
         float pool = uWet * smoothstep(0.86, 0.97, gn.y) * smoothstep(0.41, 0.48, texture2D(uSurface, vWorldP.xz * 0.33 + 0.17).a) * (1.0 - 0.8 * moss);
         normal = normalize(mix(normal, mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), pool * 0.96));
         diffuseColor.rgb *= 1.0 - 0.5 * pool;
         roughnessFactor = mix(roughnessFactor, 0.08, pool);`,
      );
  }, ['0.42', 'mix(0.34, 0.8, moss)']);
}

/** Trunks and timber: textures follow the shape's own uv, in metres or turns. */
export function timberMaterial(surface: Surface, kind: 'bark' | 'wood' | 'copper'): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: surface.map,
    normalMap: surface.normalMap,
    normalScale: new THREE.Vector2(1, 1).multiplyScalar(kind === 'copper' ? 0.25 : 1.3),
    metalness: kind === 'copper' ? 0.35 : 0,
  });
  return inForest(material, kind, (shader) => {
    if (kind === 'bark') withAo(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `vec4 s = texture2D(map, vMapUv);
        ${
          kind === 'copper'
            ? // Old copper sheet: brown where it is worn, grey-green where rain runs.
              `float age = texture2D(map, vWorldP.xz * vec2(0.9, 0.35)).a + texture2D(map, vWorldP.zx * 0.31).a;
               diffuseColor.rgb = mix(vec3(0.085, 0.07, 0.055), vec3(0.115, 0.165, 0.14), smoothstep(0.55, 1.05, age)) * (0.75 + 0.6 * s.a);`
            : `diffuseColor.rgb = s.rgb * ${kind === 'bark' ? '2.1' : '1.75'};`
        }
        ${
          kind === 'bark'
            ? `float moss = smoothstep(0.35, 0.62, texture2D(map, vWorldP.xy * vec2(0.6, 0.21) + vWorldP.z * 0.3).a * 0.7 + 0.5 * exp(-max(0.0, vWorldP.y + 1.0) * 0.55) - 0.1);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.115, 0.03) * (0.4 + 1.5 * s.a), moss * 0.75);`
            : ''
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        // The map keeps roughness in blue, so the normal's z is worked out here.
        `vec3 mapN = vec3(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0, 0.0);
         mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));
         mapN.xy *= normalScale;
         normal = normalize(tbn * mapN);`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${kind === 'copper' ? '0.52' : kind === 'wood' ? '0.78' : '0.95'};`);
  });
}

export function ironMaterial(): THREE.MeshStandardMaterial {
  return inForest(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.5 }), 'iron');
}

export function fallenMaterial(): THREE.MeshStandardMaterial {
  return inForest(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }), 'fallen');
}

/** The wind: a light breeze, and a gust through the trees every 16 s. */
const WIND = /* glsl */ `
uniform float uTime;
const float GUST_EVERY = 16.0;
float gust(vec3 at) {
  // It comes from the left and takes a moment to reach the right.
  float t = mod(uTime - at.x * 0.12 - 1.0, GUST_EVERY);
  return smoothstep(0.0, 1.6, t) * (1.0 - smoothstep(2.4, 6.0, t));
}
`;

const FALLING = /* glsl */ `
attribute vec4 aLanding;  // where it lands, when in each round it lets go (0..1)
attribute vec4 aNature;   // size, seconds in the air, phase, character
mat3 turn(vec3 a, float r) {
  float c = cos(r), s = sin(r);
  return mat3(c + a.x * a.x * (1.0 - c), a.x * a.y * (1.0 - c) + a.z * s, a.x * a.z * (1.0 - c) - a.y * s,
    a.y * a.x * (1.0 - c) - a.z * s, c + a.y * a.y * (1.0 - c), a.y * a.z * (1.0 - c) + a.x * s,
    a.z * a.x * (1.0 - c) + a.y * s, a.z * a.y * (1.0 - c) - a.x * s, c + a.z * a.z * (1.0 - c));
}
/** Sets where the leaf is and how it is turned. */
void flutter(out vec3 at, out mat3 facing) {
  float t = mod(uTime / GUST_EVERY - aLanding.w, 1.0) * GUST_EVERY;
  float left = max(0.0, 1.0 - t / aNature.y);       // of the way down
  float air = smoothstep(0.0, 0.07, left);
  float fall = aNature.y - t;
  at = aLanding.xyz;
  at.y += left * aNature.y * (0.75 + 0.25 * aNature.w);
  // Carried along by the wind that shook it loose, less and less as it comes down.
  at.x -= (0.35 + 1.5 * left) * left * aNature.y * 0.33;
  at.z -= left * left * (aNature.w - 0.5) * 3.0;
  // Slides from side to side like a pendulum and rises a little at each turn.
  float pace = 2.2 + 1.5 * aNature.w;
  float swing = fall * pace + aNature.z;
  float reach = (0.16 + 0.16 * fract(aNature.w * 7.0)) * air;
  vec2 way = vec2(cos(aNature.z), sin(aNature.z));
  at.xz += way * sin(swing) * reach;
  at.y += (0.5 + 0.5 * cos(swing * 2.0)) * reach * 0.42;
  // It leans into each slide; some spin or tumble as they go.
  float heading = aNature.z + fall * (aNature.w > 0.6 ? 3.4 : 0.5) * step(0.001, left);
  facing = turn(vec3(-way.y, 0.0, way.x), cos(swing) * 0.95 * air) * turn(vec3(0.0, 1.0, 0.0), heading);
  if (aNature.w < 0.3) facing = facing * turn(vec3(1.0, 0.0, 0.0), fall * 4.2 * air);
  // Lies there for a while, then makes room for the next one.
  float size = aNature.x * (1.0 - smoothstep(GUST_EVERY - 1.2, GUST_EVERY - 0.1, t)) * smoothstep(0.0, 0.25, t);
  facing *= size;
}
`;

/** Leaves on their way down, lit through when they cross the light. */
export function fallingMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  material.defines = { STANDARD: '', LEAF: '' };
  return inForest(material, 'falling', (shader) => {
    shader.vertexShader = `${WIND}${FALLING}\nvarying float vOwn;\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', 'vec3 leafAt; mat3 leafFacing; flutter(leafAt, leafFacing); vOwn = 0.35; vec3 objectNormal = normalize(leafFacing * normal + vec3(0.0, 1e-5, 0.0));')
      .replace('#include <begin_vertex>', 'vec3 transformed = leafFacing * position + leafAt;');
    shader.fragmentShader = `varying float vOwn;\n${shader.fragmentShader}`;
  });
}

const LEAF_VERTEX_HEAD = /* glsl */ `
${WIND}
attribute vec4 aLeaf;   // which plant, own sunlight, clump normal x, z
varying float vOwn;
vec3 sway(vec3 at, float tip) {
  float breeze = sin(uTime * 0.9 + at.x * 0.7 + at.z * 0.5) * 0.6 + sin(uTime * 2.3 + at.x * 2.3 + at.y * 1.7) * 0.4;
  float strong = gust(at);
  float shake = strong * (0.7 + 0.5 * sin(uTime * 7.0 + at.x * 5.0 + at.z * 3.0));
  return (vec3(0.028, 0.012, 0.016) * breeze * (1.0 + strong) + vec3(0.05, -0.012, 0.012) * shake) * tip;
}
`;
const LEAF_UV = /* glsl */ `
vMapUv = (vec2(uv.x, 1.0 - uv.y) + vec2(mod(aLeaf.x, 2.0), floor(aLeaf.x / 2.0))) * 0.5;
vOwn = aLeaf.y;
`;
const LEAF_CUT = /* glsl */ `
vec4 sampledDiffuseColor = texture2D(map, vMapUv);
// Smaller mip levels lose thin leaves; give them back.
vec2 texel = vMapUv * vec2(textureSize(map, 0));
float level = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
sampledDiffuseColor.a *= 1.0 + level * 0.16;
`;

/**
 * Leaves (instanced). Flat cards are lit like the round clump they belong to; `modelled` ones
 * mostly by the way each leaf itself is turned.
 */
export function foliageMaterial(atlas: THREE.Texture, modelled = false): { material: THREE.Material; depth: THREE.Material } {
  const material = new THREE.MeshStandardMaterial({
    map: atlas,
    alphaTest: 0.5,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: modelled ? 0.62 : 0.58,
  });
  material.defines = { STANDARD: '', LEAF: '' };
  inForest(material, modelled ? 'blade' : 'leaf', (shader) => {
    shader.vertexShader = LEAF_VERTEX_HEAD + shader.vertexShader
      .replace('#include <uv_vertex>', LEAF_UV)
      .replace(
        '#include <defaultnormal_vertex>',
        `vec3 cardN = normalize(mat3(instanceMatrix) * objectNormal);
         vec3 clumpN = vec3(aLeaf.z, sqrt(max(0.0, 1.0 - dot(aLeaf.zw, aLeaf.zw))), aLeaf.w);
         cardN *= sign(dot(cardN, clumpN) + 0.0001);
         vec3 transformedNormal = normalize(mat3(viewMatrix) * mix(clumpN, cardN, ${modelled ? '0.8' : '0.45'}));`,
      )
      .replace(
        '#include <project_vertex>',
        // The wind moves the card after three has placed it; the shadows stay still.
        `#include <project_vertex>
         mvPosition.xyz += mat3(viewMatrix) * sway((instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, position.y);
         gl_Position = projectionMatrix * mvPosition;`,
      );
    shader.fragmentShader = `varying float vOwn;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `${LEAF_CUT}\ndiffuseColor *= sampledDiffuseColor;`)
      // The clump decides which way a leaf faces, not the side of the card one sees.
      .replace('#include <normal_fragment_begin>', `vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;
        if (uWet > 0.5) {
          // Drops left on the leaf, each with its own small light.
          vec2 cell = floor(vMapUv * 85.0);
          vec2 r = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3))) + floor(vWorldP.xz * 9.0).x) * 43758.5);
          float drop = step(0.8, r.x) * (1.0 - smoothstep(0.1, 0.3, length(fract(vMapUv * 85.0) - 0.3 - 0.4 * r)));
          totalEmissiveRadiance += drop * (uAirHigh * 1.6 + 0.05) * (1.0 - smoothstep(3.0, 8.0, distance(cameraPosition, vWorldP)));
        }`);
  }, ['0.8', '0.52']);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.vertexShader = LEAF_VERTEX_HEAD + shader.vertexShader.replace('#include <uv_vertex>', LEAF_UV);
  };
  return { material, depth };
}

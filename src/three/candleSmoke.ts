/**
 * Extinguish smoke: a silk ribbon that sways up and unravels into thin veils.
 * A precomputed 3D fluid simulation (public/assets/effects/silk-smoke.jpg, 8x8 frames) shown on
 * one camera-facing card. Red is density; green and blue are the motion to the next frame, used
 * to warp two neighbouring frames onto each other so 64 frames play smoothly.
 */
import * as THREE from 'three';

/** The part of the card's height that the smoke climbs. */
const CLIMB = 0.65;
/** The climb the simulation was thinned for; a taller smoke widens less than it grows. */
const NATURAL_RISE_M = 0.156;
const BASE_URL = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/?$/, '/');

const VERTEX_SHADER = /* glsl */ `
uniform float uH;
uniform float uSlim;
uniform float uFlip;
uniform vec3 uLightDir;
varying vec2 vD;
varying float vSide;
void main() {
  vec3 o = modelMatrix[3].xyz;
  float h = uH * length(modelMatrix[1].xyz);
  vec3 toCam = cameraPosition - o;
  vec3 c = vec3(toCam.x, 0.0, toCam.z);
  c = dot(c, c) < 1e-8 ? vec3(0.0, 0.0, 1.0) : normalize(c);
  vec3 r = vec3(c.z, 0.0, -c.x);
  // Upright, but leaning away under a steep camera: an upright card is a mere line from above.
  float elevation = asin(clamp(normalize(toCam).y, -1.0, 1.0));
  float lean = max(0.0, elevation - 1.05);
  vec3 up = vec3(0.0, cos(lean), 0.0) - c * sin(lean);
  vD = vec2(position.x * 0.64, position.y - 0.020);   // in card heights, mouth of the smoke at (0,0)
  vSide = dot(r, uLightDir) * uFlip;
  gl_Position = projectionMatrix * viewMatrix * vec4(o + (r * vD.x * uSlim + up * vD.y) * h, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uFrames;
uniform float uFrame, uDensity, uEmber, uFlip;
uniform vec3 uLight, uShade, uGlow;
varying vec2 vD;
varying float vSide;

vec3 cell(vec2 u, float n) {
  return texture2D(uFrames, (vec2(mod(n, 8.0), floor(n / 8.0)) + vec2(clamp(u.x, 0.004, 0.996), clamp(1.0 - u.y, 0.004, 0.996))) / 8.0).rgb;
}
float dens(vec2 u, float a, float f) {
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return 0.0;
  vec2 v = (cell(u, a).gb - 0.502) * 0.2;
  return pow(mix(cell(u - v * f, a).r, cell(u + v * (1.0 - f), min(a + 1.0, 63.0)).r, f), 1.6);
}
void main() {
  vec2 u = vec2(vD.x / 0.64 * uFlip + 0.5, vD.y + 0.020);
  float a = floor(uFrame), f = uFrame - a, r = dens(u, a, f);
  if (r < 0.002) discard;
  // Density read toward the light gives the smoke its own shadow
  vec2 e = vec2(0.022 * vSide, 0.007);
  float lit = exp(-1.5 * uDensity * (dens(u + e, a, f) + 0.8 * dens(u + e * 2.3, a, f)));
  float al = (1.0 - exp(-r * 2.3 * uDensity)) * 0.90;
  vec3 c = uLight * (0.12 + 0.88 * lit) + uShade + uGlow * uEmber * exp(-max(vD.y, 0.0) * 18.8);
  gl_FragColor = vec4(c * (0.75 + 0.25 * r), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * al, al);
}
`;

export function createCandleSmokeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  return geo;
}

export function createCandleSmokeMaterial(candleIndex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uFrames: { value: null },
      uFrame: { value: 0 },
      uH: { value: NATURAL_RISE_M / CLIMB },
      uSlim: { value: 1 },
      uDensity: { value: 1 },
      uEmber: { value: 0 },
      // The four stand in a square: mirrored so that neighbours never match
      uFlip: { value: candleIndex === 1 || candleIndex === 2 ? -1 : 1 },
      uLightDir: { value: new THREE.Vector3(1, 0, 0) },
      uLight: { value: new THREE.Vector3() },
      uShade: { value: new THREE.Vector3() },
      uGlow: { value: new THREE.Vector3() },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** Sets how high the smoke climbs, keeping the stem candle-thin. */
export function setCandleSmokeRise(material: THREE.ShaderMaterial, riseCm: number): void {
  const rise = riseCm / 100;
  material.uniforms.uH.value = rise / CLIMB;
  material.uniforms.uSlim.value = Math.min(1, Math.pow(NATURAL_RISE_M / rise, 0.35));
}

export function loadCandleSmokeTexture(onLoad: (texture: THREE.Texture) => void): void {
  new THREE.TextureLoader().load(
    `${BASE_URL}assets/effects/silk-smoke.jpg`,
    (t) => {
      // Numbers, not colours: no colour conversion, and no mipmaps that would mix the frames
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = false;
      t.generateMipmaps = false;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      onLoad(t);
    },
    undefined,
    () => console.warn('煙の絵を読み込めませんでした'),
  );
}

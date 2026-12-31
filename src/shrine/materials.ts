import * as THREE from 'three';

/**
 * Painted look: colours are display colours (no lighting units), shaded in a few flat tones,
 * mottled like watercolour, with sun flecks projected through an imagined canopy.
 */

/** Towards the sun: high and behind the shrine, so edges are lit and faces stay in the shade. */
export const SUN = new THREE.Vector3(0.22, 1, -0.5).normalize();

export const shared = {
  uTime: { value: 0 },
  uSun: { value: SUN },
};

const COMMON = /* glsl */ `
uniform float uTime;
uniform vec3 uSun;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
/** 0..1: sunlight that finds a hole between the leaves, slowly moving with them. */
float sunFleck(vec3 p, float hole) {
  vec2 q = (p - uSun * (p.y / uSun.y)).xz;
  q += 0.05 * vec2(sin(uTime * 0.5 + q.y), cos(uTime * 0.37 + q.x));
  float n = noise(vec3(q.x * 1.15, 3.0, q.y * 2.1)) * 0.68 + noise(vec3(q.x * 3.7, 9.0, q.y * 6.0)) * 0.32;
  return smoothstep(hole, hole + 0.035, n);
}
/** Moist air: farther things turn into the luminous green-blue of the far forest. */
vec3 air(vec3 colour, vec3 p, float distance) {
  float amount = 1.0 - exp(-max(0.0, distance - 9.0) * 0.062);
  float high = smoothstep(0.2, 6.5, p.y);
  vec3 tint = mix(vec3(0.235, 0.46, 0.585), vec3(0.45, 0.745, 0.64), high);
  colour = mix(colour, tint, clamp(amount, 0.0, 0.88));
  // Light pouring in from above.
  float pour = smoothstep(1.2, 7.0, p.y) * 0.3 * smoothstep(3.0, 10.0, distance);
  return mix(colour, vec3(0.62, 0.8, 0.74), pour);
}
`;

const SOLID_VERTEX = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec3 vC;
varying float vD;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vP = world.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vC = color;
  vec4 mv = viewMatrix * world;
  vD = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const SOLID_FRAGMENT = /* glsl */ `
${COMMON}
varying vec3 vP;
varying vec3 vN;
varying vec3 vC;
varying float vD;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float wash = noise(vP * vec3(2.3, 2.9, 2.3)) * 0.6 + noise(vP * 9.0) * 0.25 + noise(vP * 34.0) * 0.15;
  vec3 c = vC * (0.8 + 0.4 * wash);
#ifdef STONE
  // Flat shapes of shadow with one hatched border, as if inked.
  float shape = noise(vP * vec3(1.25, 1.5, 1.25) + 4.0) + n.x * 0.09;
  float shadow = smoothstep(0.5, 0.515, shape);
  float line = step(0.5, fract(vP.y * 34.0));
  float near = 1.0 - smoothstep(8.0, 12.0, vD);
  shadow = max(shadow, smoothstep(0.455, 0.46, shape) * line * smoothstep(0.42, 0.5, noise(vP * 0.9)) * near);
  c = mix(c, c * vec3(0.66, 0.7, 0.83), shadow * smoothstep(0.75, 0.4, n.y));
  float top = smoothstep(0.42, 0.62, n.y);
  c = mix(c, c * 1.18 + vec3(0.05, 0.085, 0.11), top);
  // Moss where water runs down.
  float moss = smoothstep(0.6, 0.68, noise(vP * 1.9 + 20.0) + 0.1 * noise(vP * 14.0));
  c = mix(c, vec3(0.17, 0.27, 0.25), moss * 0.5);
  float fleck = sunFleck(vP, 0.53) * smoothstep(0.5, 0.72, n.y);
  c = mix(c, vec3(0.985, 0.965, 0.86), fleck);
#else
  float lit = smoothstep(-0.1, 0.9, dot(n, uSun));
  c *= 0.74 + 0.42 * lit;
  // Shaded sides pick up the blue of the forest.
  c = mix(c, vec3(0.12, 0.22, 0.36), 0.16 * (1.0 - lit));
  #ifdef TRUNK
    float bark = noise(vec3(vP.x * 9.0, vP.y * 1.1, vP.z * 9.0));
    c *= 0.88 + 0.22 * smoothstep(0.42, 0.6, bark);
    // A pale edge on the side that faces the opening.
    vec3 view = normalize(cameraPosition - vP);
    float rim = smoothstep(0.62, 0.9, 1.0 - abs(dot(n, view))) * smoothstep(0.0, 0.5, -n.x * sign(vP.x));
    c = mix(c, vec3(0.42, 0.56, 0.6), rim * 0.45);
  #else
    c = mix(c, vec3(0.94, 0.97, 0.93), sunFleck(vP, 0.44) * smoothstep(0.72, 0.8, dot(n, uSun)) * float(FLECKS));
  #endif
#endif
  gl_FragColor = vec4(air(c, vP, vD), 1.0);
}`;

export function solidMaterial(kind: 'stone' | 'trunk' | 'ground' | 'wood'): THREE.ShaderMaterial {
  const defines: Record<string, number> = { FLECKS: kind === 'wood' ? 1 : 0 };
  if (kind === 'stone') defines.STONE = 1;
  if (kind === 'trunk') defines.TRUNK = 1;
  return new THREE.ShaderMaterial({
    defines,
    uniforms: shared,
    vertexColors: true,
    side: kind === 'wood' ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: SOLID_VERTEX,
    fragmentShader: SOLID_FRAGMENT,
  });
}

/** Leaf cards that always face the eye, shaded by the round clump they belong to. */
export function leafMaterial(atlas: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uAtlas: { value: atlas } },
    alphaToCoverage: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec3 aCenter;
      attribute vec4 aShape;   // size, roll, tile, own light (0 = shaded like foliage)
      attribute vec3 aNormal;
      attribute vec3 aColour;
      varying vec2 vUv;
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vC;
      varying float vD;
      varying float vOwn;
      void main() {
        vec3 p = aCenter;
        float gust = sin(uTime * 0.9 + p.x * 0.7 + p.z * 0.5) * 0.6 + sin(uTime * 2.1 + p.x * 2.3 + p.y) * 0.4;
        p.x += gust * 0.018 * (1.0 + aShape.x);
        p.y += gust * 0.008;
        float roll = aShape.y + gust * 0.05;
        vec2 q = position.xy * aShape.x;
        q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vD = length(mv.xyz);
        // A step towards the eye, so that a clump's cards do not all cut at one plane.
        mv.xy += q;
        mv.z += position.x * aShape.x * 0.35;
        vP = p + vec3(0.0, q.y, 0.0);
        vN = aNormal;
        vC = aColour;
        vOwn = aShape.w;
        vec2 tile = vec2(mod(aShape.z, 2.0), floor(aShape.z / 2.0));
        vUv = (uv + tile) * 0.5;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON}
      uniform sampler2D uAtlas;
      varying vec2 vUv;
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vC;
      varying float vD;
      varying float vOwn;
      void main() {
        vec4 t = texture2D(uAtlas, vUv);
        float a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.0001) + 0.5, 0.0, 1.0);
        if (a < 0.1) discard;
        float leaf = t.r / max(t.a, 0.01);
        vec3 c;
        if (vOwn > 0.0) {
          c = vC * (0.62 + 0.45 * leaf) * vOwn;
        } else {
          float up = dot(normalize(vN), normalize(vec3(-0.15, 1.0, 0.35))) * 0.5 + 0.5;
          float tone = up * 0.8 + leaf * 0.34 + (noise(vP * 1.6) - 0.5) * 0.3;
          vec3 dark = vC * 0.3 + vec3(0.012, 0.035, 0.10);
          vec3 mid = vC * 0.62 + vec3(0.0, 0.02, 0.045);
          c = mix(dark, mid, smoothstep(0.4, 0.5, tone));
          c = mix(c, vC, smoothstep(0.74, 0.82, tone));
          c = mix(c, vC * 1.25 + vec3(0.05, 0.1, 0.04), smoothstep(1.0, 1.05, tone));
          c = mix(c, vC * 1.35 + vec3(0.12, 0.17, 0.02), sunFleck(vP, 0.6) * smoothstep(0.7, 0.9, tone) * 0.6);
        }
        gl_FragColor = vec4(air(c, vP, vD), a);
      }`,
  });
}

import { FLAME_NOISE } from '../studio/flameNoise';

/** GLSL float literal from a TS number (always has a decimal point). */
export const glslFloat = (n: number): string => {
  const s = String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
};

/**
 * GLSL twin of src/studio/flameNoise.ts. Integer hashing keeps the lattice gradients
 * identical to the CPU side, so the flame spine drawn here and the PointLight tilt
 * computed in StudioEngine come from the same noise. Requires WebGL2 (GLSL ES 3.00).
 */
export const FLAME_NOISE_GLSL = /* glsl */ `
uint flameHashU32(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

float flameGrad(ivec2 c, uint seed, vec2 d) {
  uint hsh = flameHashU32(uint(c.x) ^ flameHashU32(uint(c.y) ^ flameHashU32(seed)));
  float a = float(hsh >> 8u) * (6.283185307179586 / 16777216.0);
  return cos(a) * d.x + sin(a) * d.y;
}

float flameNoise2(vec2 p, uint seed) {
  vec2 i = floor(p);
  vec2 fr = p - i;
  ivec2 c = ivec2(i);
  vec2 u = fr * fr * fr * (fr * (fr * 6.0 - 15.0) + 10.0);
  float n00 = flameGrad(c, seed, fr);
  float n10 = flameGrad(c + ivec2(1, 0), seed, fr - vec2(1.0, 0.0));
  float n01 = flameGrad(c + ivec2(0, 1), seed, fr - vec2(0.0, 1.0));
  float n11 = flameGrad(c + ivec2(1, 1), seed, fr - vec2(1.0, 1.0));
  return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y) * 1.4142135;
}

float flameFbm2(vec2 p, uint seed, int octaves) {
  float sum = 0.0;
  float amp = 1.0;
  float norm = 0.0;
  for (int o = 0; o < 4; o++) {
    if (o >= octaves) break;
    sum += flameNoise2(p, seed + uint(o) * 1013u) * amp;
    norm += amp;
    amp *= 0.5;
    p = p * 2.03 + vec2(17.31, -9.17);
  }
  return sum / norm;
}

// Lateral centre-line offset (metres, before flameScale); t = elapsed * flickerSpeed.
vec2 flameSpineOffset(float h, float t, float seed) {
  float hc = clamp(h, 0.0, 1.0);
  float u = hc * ${glslFloat(FLAME_NOISE.SPINE_FREQ)} - t * ${glslFloat(FLAME_NOISE.SPINE_RISE)};
  float v = t * ${glslFloat(FLAME_NOISE.SPINE_EVOLVE)};
  float amp = ${glslFloat(FLAME_NOISE.SPINE_AMP)} * pow(hc, ${glslFloat(FLAME_NOISE.SPINE_POW)});
  float draft = ${glslFloat(FLAME_NOISE.DRAFT_AMP)} * pow(hc, ${glslFloat(FLAME_NOISE.DRAFT_POW)});
  uint s = uint(seed) * 4u;
  float dt = t * ${glslFloat(FLAME_NOISE.DRAFT_SPEED)};
  float x = flameFbm2(vec2(u, v), s + 1u, ${FLAME_NOISE.SPINE_OCTAVES}) * amp + flameFbm2(vec2(dt, 0.5), s + 3u, 2) * draft;
  float z = flameFbm2(vec2(u + 31.7, v - 12.9), s + 2u, ${FLAME_NOISE.SPINE_OCTAVES}) * amp * 0.85
          + flameFbm2(vec2(dt, 7.5), s + 4u, 2) * draft * 0.8;
  return vec2(x, z);
}

float flameBreath(float t, float seed) {
  return flameFbm2(vec2(t * ${glslFloat(FLAME_NOISE.BREATH_SPEED)}, 3.7), uint(seed) * 4u + 5u, 3);
}

float flameFlutter(float t, float seed) {
  return flameFbm2(vec2(t * ${glslFloat(FLAME_NOISE.FLUTTER_SPEED)}, 11.3), uint(seed) * 4u + 6u, 2);
}
`;

/**
 * 3D simplex noise, about [-1, 1] (GPU only; used for domain-warped shape detail and,
 * later, interior density). Based on "webgl-noise" by Ian McEwan / Stefan Gustavson,
 * Ashima Arts, MIT License: https://github.com/stegu/webgl-noise
 */
export const FLAME_SIMPLEX3_GLSL = /* glsl */ `
vec3 flameMod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 flameMod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 flamePermute(vec4 x) { return flameMod289(((x * 34.0) + 10.0) * x); }
vec4 flameTaylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float flameSimplex3(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = flameMod289(i);
  vec4 p = flamePermute(flamePermute(flamePermute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = flameTaylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

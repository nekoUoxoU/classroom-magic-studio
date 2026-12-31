import * as THREE from 'three';
import {
  FLAME_HEIGHT,
  INNER_CORE_PROFILE,
  OUTER_FLAME_PROFILE,
  OUTER_RADIAL_NOISE,
  TURBULENCE_RIPPLE_MAX,
  resampleProfile,
} from '../studio/flameShape';
import { createCandleSmokeGeometry, createCandleSmokeMaterial } from './candleSmoke';
import { FLAME_NOISE_GLSL, FLAME_SIMPLEX3_GLSL, glslFloat } from './flameNoiseGlsl';

export interface CandleFlameMeshBundle {
  flameGroup: THREE.Group;
  /** Child of flameGroup placed at the flame root on the wick: flameScale is applied here so the flame grows and shrinks about its root. */
  flameScalePivot: THREE.Group;
  outerFlame: THREE.Mesh;
  innerFlame: THREE.Mesh;
  haloSprite: THREE.Sprite;
  outerMaterial: THREE.ShaderMaterial;
  innerMaterial: THREE.ShaderMaterial;
  wick: THREE.Mesh;
  wickMaterial: THREE.ShaderMaterial;
  smokePoints: THREE.Mesh;
  smokeMaterial: THREE.ShaderMaterial;
  wickTipPos: THREE.Vector3;
  baseY: number;
}

/** Rings per original profile span after Catmull-Rom resampling (smooth spine bending). */
const PROFILE_SAMPLES_PER_SPAN = 3;

function latheFromProfile(
  profile: ReadonlyArray<readonly [number, number]>,
  segments: number,
): THREE.BufferGeometry {
  const points = resampleProfile(profile, PROFILE_SAMPLES_PER_SPAN).map(
    ([r, y]) => new THREE.Vector2(r, y),
  );
  return new THREE.LatheGeometry(points, segments);
}

/**
 * Creates a tall, slender, graceful candle flame profile with a narrow base
 * around the wick, a subtle lower-mid swell, and a tapering tip. The vertex shader
 * bends it along a noise-driven spine and breaks up the outline with 3D noise.
 */
function createOrganicFlameProfileGeometry(): THREE.BufferGeometry {
  return latheFromProfile(OUTER_FLAME_PROFILE, 40);
}

/**
 * Creates a narrow incandescent cream-white inner core positioned above the blue reaction cup.
 */
function createInnerCoreProfileGeometry(): THREE.BufferGeometry {
  return latheFromProfile(INNER_CORE_PROFILE, 28);
}

/**
 * Shared deformation for the outer flame and the inner core, so both follow one spine
 * (src/studio/flameNoise.ts, also used for the PointLight) and the core never leaves
 * the sheath. h is normalized to the reference flame height for both layers.
 */
const FLAME_DEFORM_GLSL = /* glsl */ `
${FLAME_NOISE_GLSL}
${FLAME_SIMPLEX3_GLSL}

uniform float uTime;
uniform float uFlickerSpeed;
uniform float uPhase;
uniform float uSeed;
uniform float uScaleY;
uniform float uScaleXZ;
uniform float uFlickerBlend;
uniform float uWindBend;
uniform float uWindStretch;
uniform float uTurbulence;
uniform float uEventSeed;

float flameAnimTime() { return uTime * uFlickerSpeed; }
float flameAnimMask() { return (uFlickerSpeed > 0.01 ? 1.0 : 0.0) * uFlickerBlend; }

// Axisymmetric neck / bulge that travels up the flame (same for sheath and core).
float flamePulse(float h, float t) {
  return flameSimplex3(vec3(uSeed * 7.31, h * 2.4 - t * 0.9, uSeed * 3.17 + t * 0.15));
}

// pos: undeformed local position. radial: radius multiplier. contour: x/z squeeze.
vec3 flameDeform(vec3 pos, float h, float radial, vec2 contour) {
  float t = flameAnimTime();
  float animMask = flameAnimMask();
  float tipWeight = pow(h, 2.55);

  // Intrinsic per-candle asymmetry (unchanged)
  float staticBiasX = sin(uPhase * 2.1) * 0.0014 * sin(h * 3.14159) + cos(uPhase * 1.3) * 0.0022 * tipWeight;
  float staticBiasZ = cos(uPhase * 1.7) * 0.0011 * sin(h * 3.14159) - sin(uPhase * 2.5) * 0.0016 * tipWeight;

  // Centre line: root anchored, disturbances advected upward (root leads, tip follows)
  vec2 spine = flameSpineOffset(h, t, uSeed) * animMask;

  // Breathing height (same noise as the light brightness) and a flicking tip
  float stretch = 1.0 + flameBreath(t, uSeed) * 0.13 * animMask;
  float tipFlick = 1.0 + flameFbm2(vec2(t * 1.0, 21.7), uint(uSeed) * 4u + 7u, 2) * 0.07 * pow(h, 3.0) * animMask;

  // High-frequency erratic flutter during instant ignition burst & wind gust (unchanged)
  float turbTime = uTime * 31.0 + uEventSeed * 41.7 + uPhase * 3.1;
  // (root kept steadier than the body: weight grows with height)
  float turbX = (sin(turbTime) * 0.0055 + cos(turbTime * 1.63 + h * 5.5) * 0.0040) * uTurbulence * pow(h, 1.4);
  float turbZ = (cos(turbTime * 1.21 + 1.1) * 0.0040 + sin(turbTime * 1.87 + h * 4.8) * 0.0026) * uTurbulence * pow(h, 1.4);

  vec3 disp = pos;
  disp.x *= uScaleXZ * radial * contour.x;
  disp.z *= uScaleXZ * radial * contour.y;
  disp.y *= stretch * tipFlick * uScaleY * mix(1.0, uWindStretch, pow(h, 0.9));

  disp.x += (staticBiasX + spine.x + turbX) * uScaleXZ;
  disp.z += (staticBiasZ + spine.y + turbZ) * uScaleXZ;

  // Wind gust (blow-out, small jolt on ignition): the flame streams downwind as a shape,
  // not a tilted stick. The bend grows steeply with height so the root stays on the wick
  // while the upper body and tip whip over; a flapping wave runs up toward the tip, and
  // the bent part drops a little so the length is roughly kept.
  float windAmt = abs(uWindBend);
  float bendArc = pow(h, 2.1);
  float flapPhase = h * 9.0 - uTime * 38.0 + uEventSeed * 17.0;
  float flap = (sin(flapPhase) * 0.7 + sin(flapPhase * 1.7 + 2.3) * 0.3) * windAmt * 0.28 * pow(h, 1.5);
  disp.x += uWindBend * bendArc + flap * sign(uWindBend);
  disp.z += windAmt * 0.22 * sin(uEventSeed * 12.0) * pow(h, 2.0) + flap * 0.6 * cos(uEventSeed * 9.0);
  disp.y -= min(disp.y * 0.38, windAmt * 0.5 * pow(h, 2.3));
  return disp;
}

float flameContourRipple(float h) {
  float turbTime = uTime * 31.0 + uEventSeed * 41.7 + uPhase * 3.1;
  return 1.0 + sin(h * 11.0 - turbTime * 0.9) * ${glslFloat(TURBULENCE_RIPPLE_MAX)} * uTurbulence * sin(h * 3.14159);
}

// Normal of the deformed shell by finite differences: the caller deforms two neighbour
// points (a little around the lathe, a little along the profile) with the same function
// as the vertex itself. The geometry's own normals belong to the undeformed lathe.
bool flameNeighbours(vec3 pos, vec3 nrm, out vec3 pA, out vec3 pY) {
  float r = length(pos.xz);
  float nr = length(nrm.xz);
  pA = pos;
  pY = pos;
  if (r < 2e-5 || nr < 0.05) return false;
  vec2 dir = pos.xz / r;
  float slope = clamp(-nrm.y / nr, -4.0, 4.0);
  float dy = ${glslFloat(FLAME_HEIGHT)} * 0.02;
  // 3 degrees around the axis
  pA = vec3((dir.x * 0.99863 - dir.y * 0.05234) * r, pos.y, (dir.y * 0.99863 + dir.x * 0.05234) * r);
  pY = pos + vec3(dir.x * slope * dy, dy, dir.y * slope * dy);
  return true;
}

vec3 flameShellNormal(vec3 disp, vec3 sA, vec3 sY, vec3 nrm) {
  vec3 c = cross(sY - disp, sA - disp);
  if (dot(c, c) < 1e-22) return nrm;
  vec3 n = normalize(c);
  n = dot(n, nrm) < 0.0 ? -n : n;
  // Keep part of the smooth lathe normal so small noise bumps do not read as creases.
  return normalize(mix(nrm, n, 0.6));
}
`;

/**
 * Interior gas noise for the fragment shaders: vertically stretched, domain-warped
 * simplex noise in the flame's own (undeformed) space, rising with time. Sheath and
 * core sample the same field so their structure lines up.
 */
const FLAME_INTERIOR_GLSL = /* glsl */ `
${FLAME_SIMPLEX3_GLSL}

// obj: undeformed local position (m). Returns about [-1, 1] in .x (body) and .y (fine).
vec2 flameInteriorNoise(vec3 obj, float t, float seed) {
  vec3 p = vec3(obj.x * 330.0, obj.y * 105.0 - t * 1.5, obj.z * 330.0) + vec3(seed * 9.7, seed * 4.1, seed * 6.3);
  p.xz += 0.55 * vec2(flameSimplex3(p * 0.55 + vec3(3.1, -t * 0.25, 7.7)), flameSimplex3(p * 0.55 + vec3(-5.3, -t * 0.25, 1.9)));
  float body = flameSimplex3(p + vec3(0.0, 0.0, t * 0.14));
  float fine = flameSimplex3(p * vec3(2.3, 1.7, 2.3) + vec3(17.0, -t * 0.7, 5.0));
  return vec2(body, fine);
}
`;

const OUTER_FLAME_VERTEX_SHADER = /* glsl */ `
uniform float uFlameHeight;

${FLAME_DEFORM_GLSL}

varying vec2 vUv;
varying float vHeightNorm;
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vViewPosition;

// Outer sheath surface: outline break-up from domain-warped 3D noise around the
// circumference (advected upward) and travelling necks/bulges, then the shared spine.
vec3 outerSurface(vec3 p) {
  float h = clamp(p.y / uFlameHeight, 0.0, 1.0);
  float t = flameAnimTime();
  float rxz = length(p.xz);
  vec2 dir = rxz > 1e-7 ? p.xz / rxz : vec2(1.0, 0.0);
  vec3 q = vec3(dir * 0.62, h * 3.0 - t * 0.8) + vec3(uSeed * 5.3, 0.0, uSeed * 2.9);
  q += 0.45 * vec3(flameSimplex3(q * 0.9 + 11.1), flameSimplex3(q * 0.9 + 27.3), 0.0);
  float n1 = clamp(flameSimplex3(q) * 0.78 + flameSimplex3(q * 2.1 + 5.0) * 0.22, -1.0, 1.0);
  float amount = ${glslFloat(OUTER_RADIAL_NOISE.BASE)} + ${glslFloat(OUTER_RADIAL_NOISE.TOP)} * smoothstep(${glslFloat(OUTER_RADIAL_NOISE.TOP_START)}, 1.0, h);
  amount *= mix(0.45, 1.0, flameAnimMask());
  float pulse = clamp(flamePulse(h, t), -1.0, 1.0) * ${glslFloat(OUTER_RADIAL_NOISE.PULSE)} * sin(h * 3.14159);
  float radial = (1.0 + n1 * amount) * (1.0 + pulse);
  float ripple = flameContourRipple(h);
  return flameDeform(p, h, radial, vec2(ripple, 2.0 - ripple));
}

void main() {
  vUv = uv;
  vObj = position;
  vHeightNorm = clamp(position.y / uFlameHeight, 0.0, 1.0);

  vec3 disp = outerSurface(position);
  vec3 n = normal;
  vec3 pA;
  vec3 pY;
  if (flameNeighbours(position, normal, pA, pY)) {
    n = flameShellNormal(disp, outerSurface(pA), outerSurface(pY), normal);
  }

  vec4 mvPosition = modelViewMatrix * vec4(disp, 1.0);
  vViewPosition = -mvPosition.xyz;
  vNormal = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mvPosition;
}
`;

/** Share of the background hidden by the densest part of the flame. */
const FLAME_COVER = 0.55;

const OUTER_FLAME_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;
uniform float uGain;
uniform float uWarmth;
uniform float uTime;
uniform float uFlickerSpeed;
uniform float uSeed;
uniform float uFlameAlpha;
uniform float uBlueBoost;
uniform float uCoolShift;
uniform float uDissolve;
uniform float uEventSeed;

${FLAME_INTERIOR_GLSL}

varying vec2 vUv;
varying float vHeightNorm;
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vViewPosition;

void main() {
  if (uFlameAlpha <= 0.001) discard;

  float h = vHeightNorm;
  // View thickness from the deformed shell normal (chord through the gas ~ N.V);
  // rho is the matching distance from the spine as seen on screen (1 = silhouette).
  float thick = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
  float rho = sqrt(max(0.0, 1.0 - thick * thick));
  vec2 n = flameInteriorNoise(vObj, uTime * uFlickerSpeed, uSeed);

  // Temperature: hottest along the spine in the luminous zone, cooling outward and
  // upward, with rising pockets of brighter / dimmer gas.
  float zone = smoothstep(0.10, 0.28, h) * smoothstep(0.90, 0.42, h);
  float temp = zone * pow(thick, 0.85) * (0.86 + 0.20 * n.x + 0.06 * n.y);
  temp += 0.20 * smoothstep(0.04, 0.30, h) * thick * smoothstep(1.0, 0.6, h);
  temp = clamp(temp * (1.0 - uCoolShift * 0.6), 0.0, 1.05);

  // Colour ramp (blue cup, amber hollow, orange sheath, gold body, cream core).
  vec3 sheath = mix(vec3(0.93, 0.30, 0.03), vec3(0.98, 0.46, 0.07), uWarmth);
  vec3 gold = mix(vec3(1.0, 0.74, 0.20), vec3(1.0, 0.70, 0.13), uWarmth) * 1.12;
  // Warm-white core: luminance high enough to bloom, blue channel kept below clipping so
  // the hot core keeps a visible gradient instead of a flat white patch.
  vec3 cream = vec3(1.0, 0.93, 0.70) * 1.46;
  vec3 flameCol = mix(sheath, gold, smoothstep(0.18, 0.55, temp));
  flameCol = mix(flameCol, cream, smoothstep(0.62, 0.98, temp));

  // Dark warm-amber hollow just above the wick, seen through the middle
  vec3 amberHollow = vec3(0.55, 0.20, 0.05);
  float hollowMask = smoothstep(0.06, 0.15, h) * smoothstep(0.32, 0.17, h) * pow(thick, 1.2);
  flameCol = mix(flameCol, amberHollow, hollowMask * 0.30);

  // Amber tip
  vec3 tipAmber = vec3(0.92, 0.30, 0.04);
  flameCol = mix(flameCol, tipAmber, smoothstep(0.80, 1.0, h) * 0.85);

  // Translucent blue reaction cup at the root, a little stronger toward the rim
  vec3 blueBase = vec3(0.15, 0.42, 0.98) * clamp(uBlueBoost, 0.0, 1.65);
  float blueCup = smoothstep(0.26, 0.03, h) * clamp(uBlueBoost, 0.0, 1.35) * (0.9 + 0.1 * rho);
  flameCol = mix(flameCol, blueBase, clamp(blueCup * 0.90, 0.0, 0.95));

  // Cooling amber-crimson shift when the flame dies out
  vec3 dyingEmber = vec3(0.72, 0.16, 0.02);
  flameCol = mix(flameCol, dyingEmber, uCoolShift * 0.78);

  // Opacity: translucent root, dense glowing body, soft noisy rim (no hard glass edge),
  // and a tip that is eaten away by the rising noise instead of a fixed needle.
  float rootBaseAlpha = mix(0.12, 0.38, clamp(uBlueBoost, 0.0, 1.0));
  float alpha = mix(rootBaseAlpha, 0.94, smoothstep(0.02, 0.26, h)) * smoothstep(1.0, 0.9, h);
  alpha *= smoothstep(1.0, 0.86 + 0.08 * n.y, rho);
  alpha *= 0.82 + 0.18 * thick;
  alpha *= 0.94 + 0.08 * n.x;
  // One front shell stands for the whole gas column (the old double-sided shell drew two layers).
  alpha = 1.0 - pow(1.0 - clamp(alpha, 0.0, 1.0), 1.6);
  float tipErode = smoothstep(0.72, 1.0, h);
  alpha *= mix(1.0, smoothstep(-0.35, 0.35, n.y * 0.55 + n.x * 0.45 - (h - 0.80) * 2.2), tipErode);
  alpha *= uFlameAlpha;

  if (uDissolve > 0.001) {
    // Tears away from the tip first (blow-out) and from the thin rim, in ragged wisps
    float wispNoise = 0.5 + 0.5 * sin(h * 22.0 + uEventSeed * 31.4 + uTime * 28.0) * cos(vUv.x * 18.0 + uEventSeed * 13.0);
    float keep = thick * 0.45 + (1.0 - h) * 0.4 + wispNoise * 0.25 + n.x * 0.08;
    float dissolveMask = smoothstep(uDissolve * 0.85, uDissolve * 0.85 + 0.3, keep);
    alpha *= mix(1.0, dissolveMask, uDissolve);
  }

  alpha = clamp(alpha, 0.0, 1.0);
#ifdef FLAME_MASK
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(alpha, alpha * vViewPosition.z, 0.0, 1.0);
#else
  float boost = (0.82 + uIntensity * 0.26) * uGain * mix(1.0, 0.56, uCoolShift);
  // Premultiplied. A flame shines, it does not shade: part of what is behind it shows through,
  // so its thin edge and tip never look darker than a bright background.
  gl_FragColor = vec4(flameCol * boost * alpha, alpha * ${glslFloat(FLAME_COVER)});
#endif
}
`;

const INNER_CORE_VERTEX_SHADER = /* glsl */ `
uniform float uFlameHeight;
uniform float uRefFlameHeight;

${FLAME_DEFORM_GLSL}

varying vec2 vUv;
varying float vHeightNorm;
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vViewPosition;

// Same reference height, spine and neck/bulge pulse as the outer sheath, so the core
// bends with the flame and never pokes outside it.
vec3 innerSurface(vec3 p) {
  float h = clamp(p.y / uRefFlameHeight, 0.0, 1.0);
  float pulse = clamp(flamePulse(h, flameAnimTime()), -1.0, 1.0) * ${glslFloat(OUTER_RADIAL_NOISE.PULSE)} * sin(h * 3.14159);
  return flameDeform(p, h, 1.0 + pulse, vec2(1.0));
}

void main() {
  vUv = uv;
  vObj = position;
  vHeightNorm = clamp(position.y / uFlameHeight, 0.0, 1.0);

  vec3 disp = innerSurface(position);
  vec3 n = normal;
  vec3 pA;
  vec3 pY;
  if (flameNeighbours(position, normal, pA, pY)) {
    n = flameShellNormal(disp, innerSurface(pA), innerSurface(pY), normal);
  }

  vec4 mvPosition = modelViewMatrix * vec4(disp, 1.0);
  vViewPosition = -mvPosition.xyz;
  vNormal = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const INNER_CORE_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;
uniform float uGain;
uniform float uCoreAlpha;
uniform float uDissolve;
uniform float uTime;
uniform float uFlickerSpeed;
uniform float uSeed;

${FLAME_INTERIOR_GLSL}

varying vec2 vUv;
varying float vHeightNorm;
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vViewPosition;

void main() {
  if (uCoreAlpha <= 0.001) discard;
  float h = vHeightNorm;
  float thick = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
  vec2 n = flameInteriorNoise(vObj, uTime * uFlickerSpeed, uSeed);

  vec3 coreColor = vec3(1.0, 0.93, 0.72) * 1.30;
  vec3 goldEdge = vec3(1.0, 0.82, 0.30);
  vec3 col = mix(goldEdge, coreColor, smoothstep(0.18, 0.55, h) * smoothstep(0.95, 0.60, h) * thick);

  // Soft-edged glow: fades to nothing at its own silhouette so no outline line shows
  float alpha = smoothstep(0.12, 0.28, h) * smoothstep(0.98, 0.66, h) * 0.62;
  alpha *= pow(thick, 1.3) * (0.80 + 0.28 * n.x);
  alpha *= uCoreAlpha * (1.0 - uDissolve * 0.85);
  gl_FragColor = vec4(col * (0.85 + uIntensity * 0.22) * uGain, clamp(alpha, 0.0, 1.0));
}
`;

const WICK_VERTEX_SHADER = /* glsl */ `
varying float vHeightNorm;
void main() {
  vHeightNorm = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WICK_FRAGMENT_SHADER = /* glsl */ `
uniform float uEmberGlow;
varying float vHeightNorm;

void main() {
  float h = vHeightNorm;
  vec3 darkCharcoal = vec3(0.055, 0.048, 0.042);
  vec3 emberRed = vec3(0.95, 0.22, 0.03);
  float tipMask = smoothstep(0.66, 0.98, h);
  vec3 col = mix(darkCharcoal, emberRed, tipMask * clamp(uEmberGlow, 0.0, 1.0));
  if (uEmberGlow > 1.0) {
    col += vec3(1.0, 0.42, 0.08) * (uEmberGlow - 1.0) * smoothstep(0.75, 1.0, h);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Draws the same flame as `outer` (shared uniforms), but writes (coverage, coverage x
 * distance): flames write no depth, so passes that need to know where they are use this.
 */
export function createFlameMaskMaterial(outer: THREE.ShaderMaterial): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: { FLAME_MASK: 1 },
    uniforms: outer.uniforms,
    vertexShader: outer.vertexShader,
    fragmentShader: outer.fragmentShader,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
}

/**
 * Builds a realistic multi-layered candle flame bundle plus an independent wispy smoke plume.
 */
export function buildRealisticCandleFlame(
  track: <T extends { dispose: () => void }>(item: T) => T,
  flameHaloTexture: THREE.Texture,
  waxHeight: number,
  candleIndex: number,
): CandleFlameMeshBundle {
  const flameGroup = new THREE.Group();
  flameGroup.name = `RealisticCandleFlame_${candleIndex}`;

  // Flame root sits just above the wax; the (short) wick tip reaches into the dark zone
  // at the bottom of the flame.
  const flameBaseY = waxHeight + 0.0018;
  flameGroup.position.set(0, flameBaseY, 0);

  // Flame meshes hang under a pivot at the wick tip (set below), so scaling keeps the root on the wick.
  const flameScalePivot = new THREE.Group();
  flameScalePivot.name = `CandleFlameScalePivot_${candleIndex}`;
  const flameContent = new THREE.Group();
  flameScalePivot.add(flameContent);
  flameGroup.add(flameScalePivot);

  // 1. Organic curved charred wick with dynamic glowing ember tip (~50% thinner radius 0.00062)
  const dirSign = candleIndex % 2 === 0 ? 1 : -1;
  const wickTipPos = new THREE.Vector3(
    0.0014 * dirSign,
    waxHeight + 0.0074,
    0.0007,
  );
  const wickCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, waxHeight - 0.002, 0),
    new THREE.Vector3(0.0005 * dirSign, waxHeight + 0.003, 0.0003),
    wickTipPos.clone(),
  ]);
  const wickGeo = track(new THREE.TubeGeometry(wickCurve, 10, 0.00062, 7, false));
  const wickMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uEmberGlow: { value: 1.0 },
      },
      vertexShader: WICK_VERTEX_SHADER,
      fragmentShader: WICK_FRAGMENT_SHADER,
    }),
  );
  const wick = new THREE.Mesh(wickGeo, wickMaterial);
  wick.castShadow = true;

  // 2. Custom Shader Outer Flame (translucent blue cup, golden mid, orange sheath, curved needle tip)
  const outerFlameGeo = track(createOrganicFlameProfileGeometry());
  const outerMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFlickerSpeed: { value: 1.0 },
        uPhase: { value: candleIndex * 1.67 + 0.45 },
        uSeed: { value: candleIndex },
        uFlameHeight: { value: FLAME_HEIGHT },
        uIntensity: { value: 1.0 },
        uGain: { value: 1.0 },
        uWarmth: { value: 0.5 },
        uScaleY: { value: 1.0 },
        uScaleXZ: { value: 1.0 },
        uFlickerBlend: { value: 1.0 },
        uWindBend: { value: 0.0 },
        uWindStretch: { value: 1.0 },
        uTurbulence: { value: 0.0 },
        uEventSeed: { value: 0.25 },
        uFlameAlpha: { value: 1.0 },
        uBlueBoost: { value: 1.0 },
        uCoolShift: { value: 0.0 },
        uDissolve: { value: 0.0 },
      },
      vertexShader: OUTER_FLAME_VERTEX_SHADER,
      fragmentShader: OUTER_FLAME_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.FrontSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const outerFlame = new THREE.Mesh(outerFlameGeo, outerMat);
  outerFlame.renderOrder = 4;
  outerFlame.userData.excludeFromAO = true;
  flameContent.add(outerFlame);

  // 3. Narrow Inner Luminous Core (sits above the blue reaction cup)
  const innerFlameGeo = track(createInnerCoreProfileGeometry());
  const innerMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFlickerSpeed: { value: 1.0 },
        uPhase: { value: candleIndex * 1.67 + 0.45 },
        uSeed: { value: candleIndex },
        uFlameHeight: { value: INNER_CORE_PROFILE[INNER_CORE_PROFILE.length - 1][1] },
        uRefFlameHeight: { value: FLAME_HEIGHT },
        uIntensity: { value: 1.0 },
        uGain: { value: 1.0 },
        uScaleY: { value: 1.0 },
        uScaleXZ: { value: 1.0 },
        uFlickerBlend: { value: 1.0 },
        uWindBend: { value: 0.0 },
        uWindStretch: { value: 1.0 },
        uTurbulence: { value: 0.0 },
        uEventSeed: { value: 0.25 },
        uCoreAlpha: { value: 1.0 },
        uDissolve: { value: 0.0 },
      },
      vertexShader: INNER_CORE_VERTEX_SHADER,
      fragmentShader: INNER_CORE_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const innerFlame = new THREE.Mesh(innerFlameGeo, innerMat);
  innerFlame.renderOrder = 5;
  innerFlame.userData.excludeFromAO = true;
  flameContent.add(innerFlame);

  // 4. Delicate Warm Halo Ambient Glow Sprite (soft aura without washing out flame structure)
  const haloMat = track(
    new THREE.SpriteMaterial({
      map: flameHaloTexture,
      color: 0xff8c22,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(0, 0.018, 0);
  haloSprite.scale.set(0.062, 0.078, 1);
  haloSprite.userData.excludeFromAO = true;
  flameContent.add(haloSprite);

  // 5. Extinguish smoke (starts hidden, lives independently from flameScale at wick tip)
  const smokeGeo = track(createCandleSmokeGeometry());
  const smokeMaterial = track(createCandleSmokeMaterial(candleIndex));
  const smokePoints = new THREE.Mesh(smokeGeo, smokeMaterial);
  smokePoints.name = `CandleSmoke_${candleIndex}`;
  smokePoints.position.copy(wickTipPos);
  smokePoints.visible = false;
  smokePoints.frustumCulled = false;
  smokePoints.renderOrder = 6;
  smokePoints.userData.excludeFromAO = true;

  // Pivot at the flame root on the wick (flameGroup-local), so the root and the exposed wick
  // below it stay put at any flame size while the wick tip stays inside the flame's dark
  // zone; content is offset back so nothing moves at scale 1.
  flameScalePivot.position.set(wickTipPos.x, 0, wickTipPos.z);
  flameContent.position.copy(flameScalePivot.position).negate();

  return {
    flameGroup,
    flameScalePivot,
    outerFlame,
    innerFlame,
    haloSprite,
    outerMaterial: outerMat,
    innerMaterial: innerMat,
    wick,
    wickMaterial,
    smokePoints,
    smokeMaterial,
    wickTipPos,
    baseY: flameBaseY,
  };
}

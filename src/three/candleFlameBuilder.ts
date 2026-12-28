import * as THREE from 'three';
import {
  FLAME_HEIGHT,
  INNER_CORE_PROFILE,
  OUTER_FLAME_PROFILE,
  OUTER_RADIAL_NOISE,
  TURBULENCE_RIPPLE_MAX,
  resampleProfile,
} from '../studio/flameShape';
import { FLAME_NOISE_GLSL, FLAME_SIMPLEX3_GLSL, glslFloat } from './flameNoiseGlsl';

export interface CandleFlameMeshBundle {
  flameGroup: THREE.Group;
  /** Child of flameGroup placed at the flame root on the wick: flameScale is applied here so the flame grows and shrinks about its root. */
  flameScalePivot: THREE.Group;
  outerFlame: THREE.Mesh;
  innerFlame: THREE.Mesh;
  haloSprite: THREE.Sprite;
  shadeMaterial: THREE.ShaderMaterial;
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
 * Builds a subdivided vertical ribbon geometry for a silky, continuous curling candle smoke wisp.
 * Mesh remains hidden (visible = false) when inactive so GPU draws zero vertices.
 */
function createSmokeRibbonGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 56);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.12, 0), 0.3);
  return geo;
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

/** What is left of the light behind a flame, right at the flame. */
const FLAME_SHADE_COLOR = new THREE.Color(0.5, 0.36, 0.24);

/** Faces the camera, from just behind the candle, so the wax is never tinted. */
const FLAME_SHADE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  float size = length(modelMatrix[1].xyz);
  vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  center.xyz += normalize(center.xyz) * 0.035;
  center.xy += position.xy * size;
  gl_Position = projectionMatrix * center;
}
`;

const FLAME_SHADE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uAmount;
varying vec2 vUv;
void main() {
  float r = min(1.0, length(vUv - 0.5) * 2.0);
  float amount = pow(1.0 - r * r, 2.5) * uAmount;
  gl_FragColor = vec4(mix(vec3(1.0), uColor, amount), 1.0);
}
`;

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

const SMOKE_VERTEX_SHADER = /* glsl */ `
uniform float uSmokeAge;       // 0.0 .. 1.0 across smokeDurationSec
uniform float uPhase;
uniform float uWindSign;
uniform float uWindStrength;

varying vec2 vUv;
varying float vLocalAge;
varying float vSMin;
varying float vSMax;
varying float vActive;
varying vec2 vPlume;          // (across in metres, emission time of this parcel)
varying float vWidth;
varying float vFacing;        // how squarely the ribbon faces the camera (0 = edge-on)

// Each ribbon vertex is a parcel of smoke emitted at time (uSmokeAge - age); it rises
// straight up for the whole smoke life (no parcel ever stops at a fixed height), slowing a
// little as it rises. A slow, very small air current sways the column, growing with
// height; a finer meander keeps the edges alive.
vec3 smokeCenter(float age) {
  float a = max(0.0, age);
  float rise = 0.36 * pow(a, 0.8);
  float T = uSmokeAge;

  float swayAmp = (0.0015 + 0.045 * rise) * smoothstep(0.0, 0.04, rise);
  float sx = (sin(rise * 11.0 + T * 2.2 + uPhase) * 0.7 + sin(rise * 6.5 - T * 1.4 + uPhase * 1.7) * 0.3) * swayAmp;
  float sz = (cos(rise * 9.0 + T * 1.8 + uPhase * 0.6) * 0.7 + sin(rise * 5.0 + T * 1.1 + 2.1) * 0.3) * swayAmp * 0.8;

  float meanderEnv = smoothstep(0.02, 0.3, a) * (0.35 + 0.65 * min(a * 1.7, 1.0));
  float wavePhase = rise * 30.0 - T * 3.2 + uPhase;
  float mx = (sin(wavePhase) * 0.0026 + sin(wavePhase * 2.3 + 1.3) * 0.0010) * meanderEnv * uWindSign;
  float mz = (cos(wavePhase * 0.9 + 0.7) * 0.0021 + cos(wavePhase * 2.1) * 0.0008) * meanderEnv;

  float driftX = uWindSign * uWindStrength * 0.005 * pow(min(a * 1.7, 1.0), 1.35);
  return vec3(sx + mx + driftX, rise, sz + mz);
}

void main() {
  vUv = uv;

  // Parcels are emitted during the first emitWindow of the smoke life; the column keeps
  // rising afterwards while it thins and disperses as a whole.
  float emitWindow = 0.42;
  float sMax = clamp(uSmokeAge, 0.0, 1.0);
  float sMin = max(0.0, uSmokeAge - emitWindow);
  vSMin = sMin;
  vSMax = sMax;

  if (sMax - sMin <= 0.002 || uSmokeAge >= 0.999) {
    vLocalAge = 0.0;
    vActive = 0.0;
    vPlume = vec2(0.0);
    vWidth = 0.0;
    vFacing = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vActive = 1.0;
  float localAge = mix(sMin, sMax, uv.y);
  vLocalAge = localAge;

  vec3 p0 = smokeCenter(localAge);
  float eps = 0.004;
  vec3 pNext = smokeCenter(min(1.0, localAge + eps));
  vec3 pPrev = smokeCenter(max(0.0, localAge - eps));
  vec3 tangentObj = normalize(pNext - pPrev + vec3(0.0, 0.0001, 0.0));

  vec3 posView = (modelViewMatrix * vec4(p0, 1.0)).xyz;
  vec3 tanView = normalize((modelViewMatrix * vec4(tangentObj, 0.0)).xyz);
  vec3 viewDir = normalize(-posView);
  vec3 crossVec = cross(tanView, viewDir);
  float crossLen = length(crossVec);
  vec3 rightView = crossLen > 0.001 ? (crossVec / crossLen) : vec3(1.0, 0.0, 0.0);
  vFacing = crossLen;

  // ~5.8mm at the wick, widening as it rises, and spreading further as the whole plume
  // diffuses into the air toward the end.
  float widthMeters = 0.0058 + 0.06 * pow(localAge, 1.15);
  widthMeters *= 1.0 + 0.9 * smoothstep(0.4, 1.0, uSmokeAge) * smoothstep(0.05, 0.6, localAge);
  widthMeters *= 1.0 + 0.08 * sin(localAge * 24.0 + uPhase);
  vWidth = widthMeters;

  float across = (uv.x - 0.5) * widthMeters;
  vPlume = vec2(across, uSmokeAge - localAge);
  posView += rightView * across;
  gl_Position = projectionMatrix * vec4(posView, 1.0);
}
`;

const SMOKE_FRAGMENT_SHADER = /* glsl */ `
${FLAME_SIMPLEX3_GLSL}

uniform float uSmokeDensity;
uniform float uSmokeAge;
uniform float uPhase;

varying vec2 vUv;
varying float vLocalAge;
varying float vSMin;
varying float vSMax;
varying float vActive;
varying vec2 vPlume;
varying float vWidth;
varying float vFacing;

void main() {
  if (vActive < 0.5 || uSmokeDensity <= 0.005) discard;
  float a = vLocalAge;
  float T = uSmokeAge;

  // Noise attached to each parcel (follows it up) and evolving slowly
  vec3 np = vec3(vPlume.x * 42.0, vPlume.y * 16.0, T * 1.1 + uPhase);
  float n1 = flameSimplex3(np);
  float n2 = flameSimplex3(np * vec3(2.3, 2.1, 1.7) + vec3(5.2, 1.7, 3.1));
  float n = n1 * 0.65 + n2 * 0.35;

  // Cross-section: tight near the wick, soft and blurred as it widens; the edge wobbles
  float curlShift =
    sin(a * 32.0 - T * 4.0 + uPhase) * 0.035 * smoothstep(0.05, 0.65, a) + n * 0.12 * smoothstep(0.03, 0.4, a);
  float xDist = clamp(abs((vUv.x - 0.5 + curlShift) * 2.0), 0.0, 1.0);
  float edgeSoft = mix(2.15, 1.25, smoothstep(0.05, 0.7, a));
  float across = pow(1.0 - xDist * xDist, edgeSoft);

  // Internal filaments
  float filament = 0.80 + 0.20 * sin(a * 28.0 + (vUv.x - 0.5) * 7.5 + uPhase * 1.7) * cos(a * 13.0 - T * 5.0);
  filament *= 0.85 + 0.25 * n;

  // Emerges just above the wick; after emission stops the bottom lifts off softly
  float bottomFade =
    smoothstep(0.0, 0.03, a) *
    mix(1.0, smoothstep(vSMin, vSMin + 0.14, a), smoothstep(0.0, 0.06, vSMin));
  // Soft, puffy head (in age units, so it stays soft however long the column is)
  float headLen = max(0.02, min(0.16, vSMax * 0.35));
  float headFade = smoothstep(0.0, headLen, vSMax - a);

  // Dilution: thinner as it rises and spreads (continuous, no cut-off height)
  float dilution = 1.0 / (1.0 + pow(a / 0.42, 1.4));
  // The whole plume thins together toward the end
  float globalFade = 1.0 - smoothstep(0.42, 1.0, T);

  // Dispersal: the plume breaks into wisps that dissolve at different heights, more so
  // higher up and later in its life, instead of vanishing in order from the top.
  float disperse = smoothstep(0.12, 1.0, a) * 0.35 + smoothstep(0.45, 1.0, T) * 0.45;
  float n01 = (n1 * 0.85 + n2 * 0.15) * 0.5 + 0.5;
  float wisps = mix(1.0, smoothstep(disperse - 0.3, disperse + 0.25, n01), smoothstep(0.0, 0.3, disperse));

  // Where the column points at the camera (seen from above) the flat ribbon would twist
  // into thin streaks; let it thin out there instead.
  float facing = mix(0.35, 1.0, smoothstep(0.15, 0.55, vFacing));

  float fade = bottomFade * headFade * dilution * globalFade * wisps * facing;
  float alpha = across * filament * fade * clamp(uSmokeDensity, 0.0, 2.0) * 0.46;
  if (alpha <= 0.002) discard;

  // Translucent pale silver-gray wisp with faint warm ember tint right near wick tip
  vec3 coolSmoke = vec3(0.84, 0.87, 0.91);
  vec3 warmRoot = vec3(0.92, 0.86, 0.80);
  float earlyEmberCatch = (1.0 - smoothstep(0.0, 0.14, a)) * (1.0 - smoothstep(0.0, 0.34, T));
  vec3 col = mix(coolSmoke, warmRoot, earlyEmberCatch * 0.45);

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.62));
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

  // Behind the flame: tints and dims what the eye compares it with. A sunlit background as
  // bright as the flame made it look weak; a dark one hardly changes.
  const shadeMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: FLAME_SHADE_COLOR }, uAmount: { value: 0 } },
      vertexShader: FLAME_SHADE_VERTEX_SHADER,
      fragmentShader: FLAME_SHADE_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.CustomBlending, // background x shader colour
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const flameShade = new THREE.Mesh(track(new THREE.PlaneGeometry(0.13, 0.15)), shadeMaterial);
  flameShade.position.set(0, 0.022, 0);
  flameShade.renderOrder = 3;
  flameShade.userData.excludeFromAO = true;
  flameContent.add(flameShade);

  // 5. Extinguish Smoke Ribbon (starts hidden, lives independently from flameScale at wick tip)
  const smokeGeo = track(createSmokeRibbonGeometry());
  const smokeMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uSmokeAge: { value: 0.0 },
        uSmokeDensity: { value: 1.0 },
        uPhase: { value: candleIndex * 2.13 + 0.7 },
        uViewportHeight: { value: 900.0 },
        uWindSign: { value: dirSign },
        uWindStrength: { value: 1.0 },
      },
      vertexShader: SMOKE_VERTEX_SHADER,
      fragmentShader: SMOKE_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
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
    shadeMaterial,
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

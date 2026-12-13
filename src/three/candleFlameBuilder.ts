import * as THREE from 'three';

export interface CandleFlameMeshBundle {
  flameGroup: THREE.Group;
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

const FLAME_HEIGHT = 0.045;

/**
 * Creates a tall, slender, graceful candle flame profile with a narrow base
 * around the wick, a subtle lower-mid swell, and an elongated needle tip.
 */
function createOrganicFlameProfileGeometry(): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [
    new THREE.Vector2(0.0005, 0.0), // Narrow root hugging the wick
    new THREE.Vector2(0.0021, 0.0035),
    new THREE.Vector2(0.0035, 0.0085),
    new THREE.Vector2(0.0040, 0.0145), // Slender lower-mid belly (8mm max dia vs 45mm height)
    new THREE.Vector2(0.0037, 0.0215),
    new THREE.Vector2(0.0030, 0.0285), // Graceful taper
    new THREE.Vector2(0.0021, 0.0345),
    new THREE.Vector2(0.0012, 0.0395),
    new THREE.Vector2(0.0004, 0.0430),
    new THREE.Vector2(0.0, FLAME_HEIGHT), // Sharp needle tip
  ];

  return new THREE.LatheGeometry(points, 28);
}

/**
 * Creates a narrow incandescent cream-white inner core positioned above the blue reaction cup.
 */
function createInnerCoreProfileGeometry(): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [
    new THREE.Vector2(0.0003, 0.0075),
    new THREE.Vector2(0.0013, 0.0110),
    new THREE.Vector2(0.0018, 0.0155),
    new THREE.Vector2(0.0015, 0.0205),
    new THREE.Vector2(0.0009, 0.0245),
    new THREE.Vector2(0.0003, 0.0275),
    new THREE.Vector2(0.0, 0.0295),
  ];

  return new THREE.LatheGeometry(points, 20);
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

const OUTER_FLAME_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uFlickerSpeed;
uniform float uPhase;
uniform float uFlameHeight;
uniform float uScaleY;
uniform float uScaleXZ;
uniform float uFlickerBlend;
uniform float uWindBend;
uniform float uWindStretch;
uniform float uTurbulence;
uniform float uEventSeed;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPosition;
varying float vHeightNorm;

void main() {
  vUv = uv;
  float h = clamp(position.y / uFlameHeight, 0.0, 1.0);
  vHeightNorm = h;

  // Base is firmly anchored at the wick (0 displacement); convective bend grows smoothly with height
  float swayWeight = pow(h, 1.75);
  float tipWeight = pow(h, 2.55);

  float t = uTime * uFlickerSpeed + uPhase;
  float animMask = (uFlickerSpeed > 0.01 ? 1.0 : 0.0) * uFlickerBlend;

  // Intrinsic natural asymmetry & gentle S-curve tilt (never looks like a rigid symmetrical cone)
  float staticBiasX = sin(uPhase * 2.1) * 0.0014 * sin(h * 3.14159) + cos(uPhase * 1.3) * 0.0022 * tipWeight;
  float staticBiasZ = cos(uPhase * 1.7) * 0.0011 * sin(h * 3.14159) - sin(uPhase * 2.5) * 0.0016 * tipWeight;

  // Multi-harmonic continuous convective draft sway
  float swayX = (sin(t * 2.9) * 0.0024 + sin(t * 6.3 + 1.2) * 0.0012 + sin(t * 12.1 + 2.7) * 0.0005) * animMask;
  float swayZ = (cos(t * 2.4 + 0.6) * 0.0020 + cos(t * 7.6 + 1.9) * 0.0010) * animMask;

  // Upper tip curl / flick
  float tipCurlX = sin(t * 4.5 + 1.9) * 0.0032 * tipWeight * animMask;
  float tipCurlZ = cos(t * 4.9) * 0.0024 * tipWeight * animMask;

  // Subtle waist asymmetry around mid-body
  float waistWave = sin(h * 5.2 + t * 4.1) * 0.0006 * sin(h * 3.14159) * uFlickerBlend;

  // Soft continuous breathing stretch (zero jumping/hopping)
  float stretch = 1.0 + (sin(t * 3.4) * 0.035 + sin(t * 7.8) * 0.016) * animMask;

  // High-frequency erratic flutter during instant ignition burst & wind gust
  float turbTime = uTime * 31.0 + uEventSeed * 41.7 + uPhase * 3.1;
  float turbX = (sin(turbTime) * 0.0055 + cos(turbTime * 1.63 + h * 5.5) * 0.0040) * uTurbulence * pow(h, 1.08);
  float turbZ = (cos(turbTime * 1.21 + 1.1) * 0.0040 + sin(turbTime * 1.87 + h * 4.8) * 0.0026) * uTurbulence * pow(h, 1.08);
  float contourRipple = 1.0 + sin(h * 11.0 - turbTime * 0.9) * 0.16 * uTurbulence * sin(h * 3.14159);

  vec3 disp = position;
  disp.x *= uScaleXZ * contourRipple;
  disp.z *= uScaleXZ * (2.0 - contourRipple);
  disp.y *= stretch * uScaleY * mix(1.0, uWindStretch, pow(h, 0.9));

  disp.x += (staticBiasX + (swayX + tipCurlX) * swayWeight + waistWave + turbX) * uScaleXZ;
  disp.z += (staticBiasZ + (swayZ + tipCurlZ) * swayWeight + turbZ) * uScaleXZ;

  // Sudden lateral wind bend & curved downwind arc during blow-out
  float bendArc = pow(h, 1.28);
  disp.x += uWindBend * bendArc;
  disp.z += abs(uWindBend) * 0.22 * sin(uEventSeed * 12.0) * pow(h, 1.35);
  disp.y -= min(disp.y * 0.42, abs(uWindBend) * 0.52 * pow(h, 1.35));

  // Subtle cross-sectional ripple conserving silhouette volume
  float flutter = 1.0 + sin(t * 6.8 + position.y * 55.0) * 0.04 * sin(h * 3.14159) * animMask;
  disp.x *= flutter;
  disp.z *= (2.0 - flutter);

  vec4 mvPosition = modelViewMatrix * vec4(disp, 1.0);
  vViewPosition = -mvPosition.xyz;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const OUTER_FLAME_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;
uniform float uWarmth;
uniform float uTime;
uniform float uPhase;
uniform float uFlameAlpha;
uniform float uBlueBoost;
uniform float uCoolShift;
uniform float uDissolve;
uniform float uEventSeed;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPosition;
varying float vHeightNorm;

void main() {
  if (uFlameAlpha <= 0.001) discard;

  vec3 normal = normalize(vNormal);
  vec3 viewDir = normalize(vViewPosition);
  float NdotV = clamp(abs(dot(normal, viewDir)), 0.0, 1.0);

  float h = vHeightNorm;

  // 1. Translucent cerulean-blue reaction cup at root (h < 0.25) allowing dark wick to show through
  vec3 blueBase = vec3(0.15, 0.42, 0.98) * clamp(uBlueBoost, 0.0, 1.65);
  float blueCup = smoothstep(0.26, 0.03, h) * clamp(uBlueBoost, 0.0, 1.35);

  // 2. Dark warm-amber inner hollow just above the wick tip (matches real combustion zone)
  vec3 amberHollow = vec3(0.55, 0.20, 0.05);
  float hollowMask = smoothstep(0.08, 0.16, h) * smoothstep(0.32, 0.18, h) * pow(NdotV, 1.2);

  // 3. Focused creamy white-hot incandescent spine
  vec3 creamCore = vec3(1.0, 0.97, 0.84) * 1.48;
  float coreSpine = smoothstep(0.16, 0.34, h) * smoothstep(0.74, 0.44, h) * pow(NdotV, 1.55);

  // 4. Luminous golden-yellow body
  vec3 goldBody = vec3(1.0, 0.78, 0.16) * 1.18;

  // 5. Semi-transparent warm orange / amber thermal outer sheath & upper taper
  vec3 orangeSheath = mix(vec3(0.95, 0.34, 0.03), vec3(0.98, 0.48, 0.08), uWarmth);

  // 6. Delicate tapered amber-orange needle tip
  vec3 tipAmber = vec3(0.92, 0.30, 0.04);

  // Compose vertical & radial combustion gradient
  vec3 flameCol = mix(blueBase, goldBody, smoothstep(0.10, 0.30, h));
  flameCol = mix(flameCol, amberHollow, hollowMask * 0.42);
  flameCol = mix(flameCol, creamCore, coreSpine * 0.85 * (1.0 - uCoolShift * 0.85));

  // Outer perimeter & upper body transition to orange sheath
  float edgeSheath = (1.0 - pow(NdotV, 0.65)) * smoothstep(0.12, 0.35, h);
  float upperSheath = smoothstep(0.56, 0.86, h);
  flameCol = mix(flameCol, orangeSheath, clamp(edgeSheath * 0.85 + upperSheath * 0.75, 0.0, 0.95));
  flameCol = mix(flameCol, tipAmber, smoothstep(0.84, 1.0, h));

  // Re-apply translucent blue reaction rim at the lowest skirt (drops off naturally when uBlueBoost -> 0)
  flameCol = mix(flameCol, blueBase, clamp(blueCup * 0.90, 0.0, 0.95));

  // Cooling amber-crimson shift when flame dies out (extinguish step 4)
  vec3 dyingEmber = vec3(0.72, 0.16, 0.02);
  flameCol = mix(flameCol, dyingEmber, uCoolShift * 0.78);

  // Transparency profile:
  // - Root is quite translucent so charred curved wick reads inside
  // - Mid-body is solid incandescent luminance
  // - Edges and sharp tip feather delicately
  float rootBaseAlpha = mix(0.12, 0.38, clamp(uBlueBoost, 0.0, 1.0));
  float verticalAlpha = mix(rootBaseAlpha, 0.94, smoothstep(0.02, 0.26, h)) * smoothstep(1.0, 0.84, h);
  float edgeFeather = pow(NdotV, 0.55);
  float alpha = verticalAlpha * (0.28 + 0.72 * edgeFeather) * uFlameAlpha;

  if (uDissolve > 0.001) {
    float wispNoise = 0.5 + 0.5 * sin(h * 22.0 + uEventSeed * 31.4 + uTime * 28.0) * cos(vUv.x * 18.0 + uEventSeed * 13.0);
    float dissolveMask = smoothstep(uDissolve * 0.85, uDissolve * 0.85 + 0.36, NdotV * 0.72 + wispNoise * 0.38);
    alpha *= mix(1.0, dissolveMask, uDissolve);
  }

  float boost = (0.82 + uIntensity * 0.26) * mix(1.0, 0.56, uCoolShift);
  gl_FragColor = vec4(flameCol * boost, clamp(alpha, 0.0, 1.0));
}
`;

const INNER_CORE_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uFlickerSpeed;
uniform float uPhase;
uniform float uFlameHeight;
uniform float uRefFlameHeight;
uniform float uScaleY;
uniform float uScaleXZ;
uniform float uFlickerBlend;
uniform float uWindBend;
uniform float uWindStretch;
uniform float uTurbulence;
uniform float uEventSeed;

varying vec2 vUv;
varying float vHeightNorm;

void main() {
  vUv = uv;
  vHeightNorm = clamp(position.y / uFlameHeight, 0.0, 1.0);

  // Spatial deformation uses the exact same reference height (0.045m) and curves as OUTER_FLAME_VERTEX_SHADER
  // so the inner luminous core never separates or pokes outside the outer flame sheath during wind gusts.
  float h = clamp(position.y / uRefFlameHeight, 0.0, 1.0);
  float swayWeight = pow(h, 1.75);
  float tipWeight = pow(h, 2.55);

  float t = uTime * uFlickerSpeed + uPhase;
  float animMask = (uFlickerSpeed > 0.01 ? 1.0 : 0.0) * uFlickerBlend;

  float staticBiasX = sin(uPhase * 2.1) * 0.0014 * sin(h * 3.14159) + cos(uPhase * 1.3) * 0.0022 * tipWeight;
  float staticBiasZ = cos(uPhase * 1.7) * 0.0011 * sin(h * 3.14159) - sin(uPhase * 2.5) * 0.0016 * tipWeight;

  float swayX = (sin(t * 2.9) * 0.0024 + sin(t * 6.3 + 1.2) * 0.0012 + sin(t * 12.1 + 2.7) * 0.0005) * animMask;
  float swayZ = (cos(t * 2.4 + 0.6) * 0.0020 + cos(t * 7.6 + 1.9) * 0.0010) * animMask;

  float tipCurlX = sin(t * 4.5 + 1.9) * 0.0032 * tipWeight * animMask;
  float tipCurlZ = cos(t * 4.9) * 0.0024 * tipWeight * animMask;

  float waistWave = sin(h * 5.2 + t * 4.1) * 0.0006 * sin(h * 3.14159) * uFlickerBlend;

  float stretch = 1.0 + (sin(t * 3.4) * 0.035 + sin(t * 7.8) * 0.016) * animMask;

  float turbTime = uTime * 31.0 + uEventSeed * 41.7 + uPhase * 3.1;
  float turbX = (sin(turbTime) * 0.0055 + cos(turbTime * 1.63 + h * 5.5) * 0.0040) * uTurbulence * pow(h, 1.08);
  float turbZ = (cos(turbTime * 1.21 + 1.1) * 0.0040 + sin(turbTime * 1.87 + h * 4.8) * 0.0026) * uTurbulence * pow(h, 1.08);

  vec3 disp = position;
  disp.x *= uScaleXZ;
  disp.z *= uScaleXZ;
  disp.y *= stretch * uScaleY * mix(1.0, uWindStretch, pow(h, 0.9));

  disp.x += (staticBiasX + (swayX + tipCurlX) * swayWeight + waistWave + turbX) * uScaleXZ;
  disp.z += (staticBiasZ + (swayZ + tipCurlZ) * swayWeight + turbZ) * uScaleXZ;

  float bendArc = pow(h, 1.28);
  disp.x += uWindBend * bendArc;
  disp.z += abs(uWindBend) * 0.22 * sin(uEventSeed * 12.0) * pow(h, 1.35);
  disp.y -= min(disp.y * 0.42, abs(uWindBend) * 0.52 * pow(h, 1.35));

  gl_Position = projectionMatrix * modelViewMatrix * vec4(disp, 1.0);
}
`;

const INNER_CORE_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;
uniform float uCoreAlpha;
uniform float uDissolve;

varying vec2 vUv;
varying float vHeightNorm;

void main() {
  if (uCoreAlpha <= 0.001) discard;
  float h = vHeightNorm;
  vec3 coreColor = vec3(1.0, 0.98, 0.90) * 1.25;
  vec3 goldEdge = vec3(1.0, 0.85, 0.30) * 1.05;
  vec3 col = mix(goldEdge, coreColor, smoothstep(0.18, 0.55, h) * smoothstep(0.95, 0.60, h));

  float alpha = smoothstep(0.15, 0.30, h) * smoothstep(0.98, 0.70, h) * 0.52 * uCoreAlpha * (1.0 - uDissolve * 0.85);
  gl_FragColor = vec4(col * (0.85 + uIntensity * 0.22), clamp(alpha, 0.0, 1.0));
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
varying float vNormH;
varying float vSMin;
varying float vActive;

vec3 smokeCenter(float localAge) {
  float rise = 0.24 * pow(max(0.0, localAge), 0.80);
  float meanderEnv = smoothstep(0.02, 0.22, localAge);
  float wavePhase = rise * 48.0 - uSmokeAge * 8.5 + uPhase;
  float mx =
    (sin(wavePhase) * 0.0115 + sin(wavePhase * 1.9 + 1.3) * 0.0042) *
    meanderEnv *
    uWindSign;
  float mz =
    (cos(wavePhase * 0.9 + 0.7) * 0.0085 + cos(wavePhase * 2.1) * 0.0030) *
    meanderEnv;
  float driftX = uWindSign * uWindStrength * 0.026 * pow(max(0.0, localAge), 1.35);
  return vec3(mx + driftX, rise, mz);
}

void main() {
  vUv = uv;
  vNormH = uv.y;

  float emitWindow = 0.42;
  float lifeWindow = 0.58;
  float sMin = clamp((uSmokeAge - emitWindow) / lifeWindow, 0.0, 1.0);
  float sMax = clamp(uSmokeAge / lifeWindow, 0.0, 1.0);
  vSMin = sMin;

  if (sMax - sMin <= 0.002 || uSmokeAge >= 0.999) {
    vLocalAge = 0.0;
    vActive = 0.0;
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

  // Delicate ~5.8mm total ribbon width at base (~3mm visible core), flaring softly to ~32mm upper wisp
  float widthMeters = mix(0.0058, 0.0320, pow(localAge, 1.45));
  widthMeters *= 1.0 + 0.14 * sin(localAge * 24.0 + uPhase);

  posView += rightView * ((uv.x - 0.5) * widthMeters);
  gl_Position = projectionMatrix * vec4(posView, 1.0);
}
`;

const SMOKE_FRAGMENT_SHADER = /* glsl */ `
uniform float uSmokeDensity;
uniform float uSmokeAge;
uniform float uPhase;

varying vec2 vUv;
varying float vLocalAge;
varying float vNormH;
varying float vSMin;
varying float vActive;

void main() {
  if (vActive < 0.5 || uSmokeDensity <= 0.005) discard;

  // Silky curled cross-sectional ribbon density (never crisp flat edges)
  float curlShift =
    sin(vLocalAge * 32.0 - uSmokeAge * 7.0 + uPhase) *
    0.09 *
    smoothstep(0.05, 0.65, vLocalAge);
  float xDist = clamp(abs((vUv.x - 0.5 + curlShift) * 2.0), 0.0, 1.0);
  float across = pow(1.0 - xDist * xDist, 2.15);

  // Subtle internal filamentous wisp variation
  float filament =
    0.80 +
    0.20 *
      sin(vLocalAge * 28.0 + (vUv.x - 0.5) * 7.5 + uPhase * 1.7) *
      cos(vLocalAge * 13.0 - uSmokeAge * 5.0);

  // Smooth fade-in right above wick (or tail lift-off after emission stops)
  float bottomFade =
    smoothstep(0.0, 0.04, vLocalAge) *
    mix(1.0, smoothstep(0.0, 0.22, vNormH), smoothstep(0.0, 0.08, vSMin));

  // Leading tip fade + progressive dispersion thinning as smoke rises & widens
  float topFade = smoothstep(1.0, 0.65, vNormH);
  float ageThin = pow(1.0 - smoothstep(0.16, 1.0, vLocalAge), 1.45);
  float globalTail = 1.0 - smoothstep(0.74, 1.0, uSmokeAge);

  float fade = bottomFade * topFade * ageThin * globalTail;
  float alpha = across * filament * fade * clamp(uSmokeDensity, 0.0, 2.0) * 0.42;
  if (alpha <= 0.002) discard;

  // Translucent pale silver-gray wisp with faint warm ember tint right near wick tip
  vec3 coolSmoke = vec3(0.84, 0.87, 0.91);
  vec3 warmRoot = vec3(0.92, 0.86, 0.80);
  float earlyEmberCatch =
    (1.0 - smoothstep(0.0, 0.24, vLocalAge)) *
    (1.0 - smoothstep(0.0, 0.34, uSmokeAge));
  vec3 col = mix(coolSmoke, warmRoot, earlyEmberCatch * 0.45);

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.62));
}
`;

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

  const flameBaseY = waxHeight + 0.004;
  flameGroup.position.set(0, flameBaseY, 0);

  // 1. Organic curved charred wick with dynamic glowing ember tip (~50% thinner radius 0.00062)
  const dirSign = candleIndex % 2 === 0 ? 1 : -1;
  const wickTipPos = new THREE.Vector3(
    0.0014 * dirSign,
    waxHeight + 0.0110,
    0.0007,
  );
  const wickCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, waxHeight - 0.002, 0),
    new THREE.Vector3(0.0005 * dirSign, waxHeight + 0.0045, 0.0003),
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
        uFlameHeight: { value: FLAME_HEIGHT },
        uIntensity: { value: 1.0 },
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
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const outerFlame = new THREE.Mesh(outerFlameGeo, outerMat);
  outerFlame.renderOrder = 4;
  outerFlame.userData.excludeFromAO = true;
  flameGroup.add(outerFlame);

  // 3. Narrow Inner Luminous Core (sits above the blue reaction cup)
  const innerFlameGeo = track(createInnerCoreProfileGeometry());
  const innerMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFlickerSpeed: { value: 1.0 },
        uPhase: { value: candleIndex * 1.67 + 0.45 },
        uFlameHeight: { value: 0.030 },
        uRefFlameHeight: { value: FLAME_HEIGHT },
        uIntensity: { value: 1.0 },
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
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const innerFlame = new THREE.Mesh(innerFlameGeo, innerMat);
  innerFlame.renderOrder = 5;
  innerFlame.userData.excludeFromAO = true;
  flameGroup.add(innerFlame);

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
  haloSprite.position.set(0, 0.020, 0);
  haloSprite.scale.set(0.062, 0.078, 1);
  haloSprite.userData.excludeFromAO = true;
  flameGroup.add(haloSprite);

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

  return {
    flameGroup,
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

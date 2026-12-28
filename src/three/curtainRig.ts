import * as THREE from 'three';
import { SHADOW_PATTERN_GLSL } from './smoothShadowFilter';
import {
  DEFAULT_CURTAIN_SPEC,
  buildVolumetricCurtainGeometryData,
  type CurtainGeometryBuffers,
} from '../studio/curtain';
import { CURTAIN_COUNT_MAX, computeCurtainMeshDetail } from '../studio/curtainLayout';
import { registerCurtainAoNormalMaterial } from './curtainAoNormalPass';
import type { TextureBundle } from './textures';

export interface CurtainSunUniforms {
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSunIntensity: { value: number };
}

/** Blackout / colour controls of the cloth (studio/curtainLight). Defaults = the former curtain. */
export interface CurtainClothUniforms {
  /** 遮光率 0..1 (0.45 = former). Drives the shadow-map coverage in the depth shader. */
  uCurtainBlackout: { value: number };
  /** 0 = former per-fold alpha, 1 = fully opaque. */
  uCurtainOpaqueMix: { value: number };
  /** Multiplier on the backlit glow through the cloth. */
  uCurtainTransmission: { value: number };
  /** Colour glowing through the cloth (used with uCurtainTransmitMix, e.g. for black cloth). */
  uCurtainTransmitColor: { value: THREE.Color };
  uCurtainTransmitMix: { value: number };
  /** Glow on the cloth edges facing a gap while the room is dark (0 = off). */
  uCurtainEdgeGlow: { value: number };
}

export interface CurtainWindUniforms {
  uWindActive: { value: number };
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uWindSpeed: { value: number };
  uWindDirRad: { value: number };
  uCurtainWidthScale: { value: number };
  uPanelWindWeights: { value: number[] };
}

export interface CurtainSystemHandle {
  panels: THREE.Mesh[];
  sunUniforms: CurtainSunUniforms;
  windUniforms: CurtainWindUniforms;
  material: THREE.MeshPhysicalMaterial;
  depthMaterial: THREE.MeshDepthMaterial;
  dispose: () => void;
}

const PANEL_SEEDS = [1.15, 2.42, 3.78, 5.14, 6.47, 7.83];

/** Per-panel gust seed: the original six seeds, then further deterministic seeds for extra panels. */
export function getCurtainPanelSeed(slotIndex: number): number {
  if (slotIndex >= 0 && slotIndex < PANEL_SEEDS.length) return PANEL_SEEDS[slotIndex];
  return 1.15 + ((Math.max(0, slotIndex) * 1.3367) % 7.0);
}

/** Size of the per-panel wind weight array in the curtain shaders. */
export const CURTAIN_MAX_PANELS = CURTAIN_COUNT_MAX;

const CURTAIN_WIND_VERTEX_COMMON = `
invariant gl_Position; // the passes that draw the cloth must agree on its depth
attribute float aCurtainPin;
attribute vec3 aCurtainPanelMeta;
uniform float uWindActive;
uniform float uWindTime;
uniform float uWindStrength;
uniform float uWindDirRad;
uniform float uCurtainWidthScale;
uniform float uPanelWindWeights[${CURTAIN_COUNT_MAX}];

float getCurtainPanelCoupling(float idx) {
  return uPanelWindWeights[int(clamp(floor(idx + 0.5), 0.0, ${CURTAIN_COUNT_MAX - 1}.0))];
}

// meta = (panel index, gust seed, panel width in metres)
vec3 evalCurtainWindOffset(vec3 p, float pin, vec3 meta, float panelCoupling) {
  float pinCurve = pow(clamp(pin, 0.0, 1.0), 1.25);
  if (pinCurve < 0.001) return vec3(0.0);

  float seed = meta.y;
  float t = uWindTime;
  float vDown = clamp(0.5 - p.y / 1.85, 0.0, 1.0);
  float uSpan = clamp(p.x / max(0.2, meta.z) + 0.5, 0.0, 1.0);

  // Non-repeating gust envelope per curtain panel
  float gustA = sin(t * 1.05 + seed * 1.73 + sin(t * 0.45 + seed) * 0.65);
  float gustB = sin(t * 1.72 - seed * 2.19 + 0.9);
  float gust = max(0.10, 0.58 + 0.27 * gustA + 0.17 * gustB);

  float amp = uWindStrength * panelCoupling;

  // Center belly swell + sweeping hem flutter
  float belly = sin(vDown * 2.55) * 0.56 + pow(pinCurve, 1.30) * 0.72;

  // Traveling multi-frequency pleat ripples
  float ripple =
    sin(uSpan * 5.2 - vDown * 3.6 - t * 2.45 + seed * 1.9) * 0.38 +
    sin(uSpan * 9.8 + vDown * 2.4 - t * 3.55 + seed * 3.1) * 0.16;

  // Inward billow (+Z into classroom); keep clear of window frame (-0.019 min Z)
  float rawDz = amp * (gust * belly * 0.27 + belly * ripple * 0.085);
  float minAllowedDz = -0.019 - p.z;
  float dz = max(minAllowedDz, rawDz);

  // Directional lateral sway (+X/-X local -> +/-Z classroom wall), strongest near hem
  float dirSign = sin(uWindDirRad);
  float hemWeight = pow(pinCurve, 1.48);
  float flutterX =
    sin(vDown * 3.4 - t * 2.25 + uSpan * 3.8 + seed * 2.4) * 0.45 +
    cos(t * 1.38 + seed * 1.5 - vDown * 1.8) * 0.30;
  float widthComp = 1.0 / max(0.32, uCurtainWidthScale);
  float dx = amp * hemWeight * (gust * dirSign * 0.21 + flutterX * 0.095) * widthComp;

  // Subtle upward arc lift from cloth inextensibility during billowing
  float swingDist = length(vec2(dx * uCurtainWidthScale, max(0.0, dz)));
  float dy = min(0.085, swingDist * swingDist * 0.62) * pinCurve;

  // Strong winds (above the old 2.0 limit): the cloth cannot stretch, so a point never swings
  // further than the cloth hanging above it, and a big swing lifts it like a pendulum (the hem
  // rises and streams into the room). Fades in from 1.5, so the usual strengths look unchanged.
  float strongW = smoothstep(1.5, 2.5, uWindStrength);
  if (strongW > 0.0) {
    float hangLen = max(0.06, vDown * 1.85);
    float maxSwing = mix(hangLen * 4.0, hangLen * 0.94, strongW);
    if (swingDist > maxSwing) {
      float k = maxSwing / swingDist;
      dx *= k;
      if (dz > 0.0) dz *= k;
      swingDist = maxSwing;
    }
    float pendRise = hangLen - sqrt(max(0.0, hangLen * hangLen - swingDist * swingDist));
    dy = mix(dy, max(dy, pendRise), strongW);
  }

  return vec3(dx, dy, dz);
}
`;

/**
 * Wind sway applied to the cloth normal (after <beginnormal_vertex>): evaluates the displacement
 * once for the vertex and twice more for the bent normal. Shared by the visible cloth and the
 * AO normal pass so both see exactly the same deformed surface.
 */
const CURTAIN_WIND_NORMAL_VERTEX = `  float curtainCoupling = 0.0;
  vec3 curtainWindDelta = vec3(0.0);
  if (uWindActive > 0.5) {
    curtainCoupling = getCurtainPanelCoupling(aCurtainPanelMeta.x);
    curtainWindDelta = evalCurtainWindOffset(position, aCurtainPin, aCurtainPanelMeta, curtainCoupling);
    vec3 dU = evalCurtainWindOffset(position + vec3(0.03, 0.0, 0.0), aCurtainPin, aCurtainPanelMeta, curtainCoupling);
    float pinV = clamp(aCurtainPin + 0.022, 0.0, 1.0);
    vec3 dV = evalCurtainWindOffset(position + vec3(0.0, -0.04, 0.0), pinV, aCurtainPanelMeta, curtainCoupling);
    float sx = (dU.z - curtainWindDelta.z) / 0.03;
    float sy = (curtainWindDelta.z - dV.z) / 0.04;
    float faceSign = objectNormal.z >= 0.0 ? 1.0 : -1.0;
    objectNormal = normalize(objectNormal + vec3(-sx, -sy, 0.0) * faceSign * 0.78);
  }`;

/** Applies the displacement computed in CURTAIN_WIND_NORMAL_VERTEX (after <begin_vertex>). */
const CURTAIN_WIND_TRANSFORM_VERTEX = `  if (uWindActive > 0.5) {
    transformed += curtainWindDelta;
  }`;

/** Binds the shared wind uniform objects to a compiled curtain shader. */
function bindCurtainWindUniforms(
  uniforms: Record<string, THREE.IUniform>,
  windUniforms: CurtainWindUniforms,
): void {
  uniforms.uWindActive = windUniforms.uWindActive;
  uniforms.uWindTime = windUniforms.uWindTime;
  uniforms.uWindStrength = windUniforms.uWindStrength;
  uniforms.uWindDirRad = windUniforms.uWindDirRad;
  uniforms.uCurtainWidthScale = windUniforms.uCurtainWidthScale;
  uniforms.uPanelWindWeights = windUniforms.uPanelWindWeights;
}

/**
 * Normal material for the GTAO G-buffer pass: Three's MeshNormalMaterial plus the same wind
 * displacement and bent normal as the visible cloth, reading the same uniform objects. Without it
 * the AO pass sees the curtains hanging straight and darkens that rest silhouette while the cloth
 * itself billows elsewhere.
 */
function createCurtainAoNormalMaterial(windUniforms: CurtainWindUniforms): THREE.MeshNormalMaterial {
  const aoNormalMaterial = new THREE.MeshNormalMaterial();
  aoNormalMaterial.blending = THREE.NoBlending;
  aoNormalMaterial.customProgramCacheKey = () => 'classroom-curtain-ao-normal-v2-wind';
  aoNormalMaterial.onBeforeCompile = (shader) => {
    bindCurtainWindUniforms(shader.uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${CURTAIN_WIND_VERTEX_COMMON}

void main() {`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
${CURTAIN_WIND_NORMAL_VERTEX}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${CURTAIN_WIND_TRANSFORM_VERTEX}`,
      );
  };
  return aoNormalMaterial;
}

/**
 * Invisible first pass of the cloth: writes only its depth. The sheer cloth is one mesh whose
 * triangles are drawn row by row, so seen from the side a fold blended with the folds behind it
 * in some rows and hid them in others (a saw-tooth pattern that looked like wrong shadows).
 * With the nearest surface known first, every fold blends once, with what is behind the cloth.
 */
function createCurtainDepthFirstMaterial(windUniforms: CurtainWindUniforms): THREE.MeshNormalMaterial {
  const depthFirstMaterial = createCurtainAoNormalMaterial(windUniforms); // same shape, cheap to draw
  depthFirstMaterial.colorWrite = false;
  depthFirstMaterial.transparent = true; // sorted together with the cloth
  return depthFirstMaterial;
}

function createBufferGeometryFromCurtainData(
  data: CurtainGeometryBuffers,
  slotIndex: number,
  seed: number,
  width: number,
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
  geom.setAttribute(
    'aCurtainThinness',
    new THREE.BufferAttribute(data.thinness, 1),
  );
  geom.setAttribute('aCurtainPin', new THREE.BufferAttribute(data.pinWeights, 1));
  geom.setAttribute('aCurtainCavity', new THREE.BufferAttribute(data.cavity, 1));

  const vertCount = data.pinWeights.length;
  const panelMeta = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    panelMeta[i * 3] = slotIndex;
    panelMeta[i * 3 + 1] = seed;
    panelMeta[i * 3 + 2] = width;
  }
  geom.setAttribute('aCurtainPanelMeta', new THREE.BufferAttribute(panelMeta, 3));

  geom.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geom.userData.restPositions = data.restPositions;
  geom.userData.hookNormalizedXs = data.hookNormalizedXs;
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

export function createCurtainMaterials(
  textures: TextureBundle,
): {
  material: THREE.MeshPhysicalMaterial;
  depthMaterial: THREE.MeshDepthMaterial;
  aoNormalMaterial: THREE.MeshNormalMaterial;
  depthFirstMaterial: THREE.MeshNormalMaterial;
  sunUniforms: CurtainSunUniforms;
  windUniforms: CurtainWindUniforms;
  clothUniforms: CurtainClothUniforms;
} {
  const clothUniforms: CurtainClothUniforms = {
    uCurtainBlackout: { value: 0.45 },
    uCurtainOpaqueMix: { value: 0 },
    uCurtainTransmission: { value: 1 },
    uCurtainTransmitColor: { value: new THREE.Color(0, 0, 0) },
    uCurtainTransmitMix: { value: 0 },
    uCurtainEdgeGlow: { value: 0 },
  };
  const sunUniforms: CurtainSunUniforms = {
    uSunDir: { value: new THREE.Vector3(-0.85, 0.38, 0.32).normalize() },
    uSunColor: { value: new THREE.Color('#fff2dc') },
    uSunIntensity: { value: 1.5 },
  };

  const windUniforms: CurtainWindUniforms = {
    uWindActive: { value: 0 },
    uWindTime: { value: 0 },
    uWindStrength: { value: 0 },
    uWindSpeed: { value: 1.0 },
    uWindDirRad: { value: 0.31 },
    uCurtainWidthScale: { value: 0.51 },
    uPanelWindWeights: { value: new Array<number>(CURTAIN_COUNT_MAX).fill(1) },
  };

  // Sheer-to-light-linen ivory cloth material (matte, zero plastic glare)
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f7f2e7'),
    map: textures.curtainMap,
    normalMap: textures.curtainNormalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: textures.curtainRoughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.26,
    sheenRoughness: 0.88,
    sheenColor: new THREE.Color('#fcf8ef'),
    specularIntensity: 0.1,
    envMapIntensity: 0.42,
    transparent: true,
    opacity: 0.87,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  material.customProgramCacheKey = () => 'classroom-curtain-sheer-v5-depth-first';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = sunUniforms.uSunDir;
    shader.uniforms.uSunColor = sunUniforms.uSunColor;
    shader.uniforms.uSunIntensity = sunUniforms.uSunIntensity;
    Object.assign(shader.uniforms, clothUniforms);
    bindCurtainWindUniforms(shader.uniforms, windUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        'void main() {',
        `attribute float aCurtainThinness;
attribute float aCurtainCavity;
uniform vec3 uSunDir;
varying float vCurtainThinness;
varying float vCurtainCavity;
varying vec3 vCurtainSunViewDir;
varying float vCurtainU;
${CURTAIN_WIND_VERTEX_COMMON}

void main() {`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
${CURTAIN_WIND_NORMAL_VERTEX}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${CURTAIN_WIND_TRANSFORM_VERTEX}`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
  vCurtainThinness = aCurtainThinness;
  vCurtainCavity = aCurtainCavity;
  vCurtainU = uv.x;
  vCurtainSunViewDir = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform vec3 uSunColor;
uniform float uSunIntensity;
varying float vCurtainThinness;
varying float vCurtainCavity;
varying vec3 vCurtainSunViewDir;
varying float vCurtainU;
uniform float uCurtainOpaqueMix;
uniform float uCurtainTransmission;
uniform vec3 uCurtainTransmitColor;
uniform float uCurtainTransmitMix;
uniform float uCurtainEdgeGlow;

void main() {`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
  // View-dependent thickness, smooth fold cavity self-shading, and backlit translucency
  vec3 curtainViewDirV = normalize(vViewPosition);
  vec3 curtainRayV = -curtainViewDirV;
  vec3 curtainSunV = normalize(vCurtainSunViewDir);
  float curtainNdotV = abs(dot(normal, curtainViewDirV));

  // Bunched pleats and grazing edges appear denser; open sheer spans transmit soft exterior light
  diffuseColor.a *= clamp(
    mix(1.09, 0.88, vCurtainThinness) + (1.0 - curtainNdotV) * 0.13,
    0.78,
    0.98
  );
  // Blackout: heavier cloth turns fully opaque
  diffuseColor.a = mix(diffuseColor.a, 1.0, uCurtainOpaqueMix);

  // Smooth analytic fold self-occlusion (noiseless alternative to self-shadowing across 4mm cloth)
  outgoingLight *= mix(0.74, 1.03, vCurtainCavity);

  float forwardScatter = pow(clamp(dot(curtainRayV, curtainSunV), 0.0, 1.0), 2.1);
  float wrapScatter = 0.22 + 0.56 * abs(dot(normal, curtainSunV));
  float clothTransmission = vCurtainThinness * vCurtainCavity * (wrapScatter + forwardScatter * 0.95);

  float rawSun = clamp(uSunIntensity, 0.0, 2.2);
  float compressedSun = rawSun / (1.0 + rawSun * 0.85);
  vec3 curtainTransmitBase = mix(diffuseColor.rgb, uCurtainTransmitColor, uCurtainTransmitMix);
  vec3 backlitGlow = curtainTransmitBase * uSunColor * compressedSun * clothTransmission * 0.54 * uCurtainTransmission;
  outgoingLight += backlitGlow;
  // Light wrapping round the cloth edges at the gaps (only while blackout curtains darken the room)
  if (uCurtainEdgeGlow > 0.0) {
    float curtainEdge = 1.0 - smoothstep(0.0, 0.03, min(vCurtainU, 1.0 - vCurtainU));
    outgoingLight += uSunColor * compressedSun * curtainEdge * uCurtainEdgeGlow * (0.35 + 0.65 * vCurtainThinness);
  }

  #include <opaque_fragment>`,
      );
  };

  // Translucent shadow depth shader so sunlight filters softly through sheer cloth onto classroom floor/desks
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.FrontSide,
  });

  depthMaterial.customProgramCacheKey = () => 'classroom-curtain-depth-v6-even';
  depthMaterial.onBeforeCompile = (shader) => {
    bindCurtainWindUniforms(shader.uniforms, windUniforms);
    shader.uniforms.uCurtainBlackout = clothUniforms.uCurtainBlackout;

    shader.vertexShader = shader.vertexShader
      .replace(
        'void main() {',
        `attribute float aCurtainThinness;
varying float vCurtainThinness;
${CURTAIN_WIND_VERTEX_COMMON}

void main() {`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vCurtainThinness = aCurtainThinness;
  if (uWindActive > 0.5) {
    float cCoupling = getCurtainPanelCoupling(aCurtainPanelMeta.x);
    transformed += evalCurtainWindOffset(position, aCurtainPin, aCurtainPanelMeta, cCoupling);
  }`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `varying float vCurtainThinness;
uniform float uCurtainBlackout;
${SHADOW_PATTERN_GLSL}

void main() {`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
  // Share of the cloth that blocks the sun (studio/curtainLight computeCurtainShadowBlock):
  // the former mix(0.64, 0.30, thinness) at 45 %, sheerer below, solid at 100 %.
  float curtainFormer = mix(0.64, 0.30, vCurtainThinness);
  float curtainSheer = mix(0.30, 0.10, vCurtainThinness);
  float curtainB = clamp(uCurtainBlackout, 0.0, 1.0);
  float shadowDensity = curtainB <= 0.45
    ? mix(curtainSheer, curtainFormer, curtainB / 0.45)
    : mix(curtainFormer, 1.0, (curtainB - 0.45) / 0.55);
  // Even once the shadow filter has averaged it (three/smoothShadowFilter)
  if ((shadowPatternRank(gl_FragCoord.xy) + 0.5) / 16.0 > shadowDensity) discard;`,
      );
  };

  const aoNormalMaterial = createCurtainAoNormalMaterial(windUniforms);

  const depthFirstMaterial = createCurtainDepthFirstMaterial(windUniforms);

  return { material, depthMaterial, aoNormalMaterial, depthFirstMaterial, sunUniforms, windUniforms, clothUniforms };
}

export function buildCurtainPanelMesh(
  slotIndex: number,
  textures: TextureBundle,
  isSoftwareGl: boolean,
  shared?: {
    material: THREE.MeshPhysicalMaterial;
    depthMaterial: THREE.MeshDepthMaterial;
    aoNormalMaterial?: THREE.MeshNormalMaterial;
    depthFirstMaterial?: THREE.MeshNormalMaterial;
  },
  /** Panel width in metres (height stays 1.85m). Folds and columns scale with it. */
  width: number = DEFAULT_CURTAIN_SPEC.width,
): {
  panelMesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  hookXs: number[];
} {
  const seed = getCurtainPanelSeed(slotIndex);
  const detail = computeCurtainMeshDetail(
    width,
    isSoftwareGl ? 56 : DEFAULT_CURTAIN_SPEC.segX,
  );
  const spec = {
    ...DEFAULT_CURTAIN_SPEC,
    width,
    pleats: detail.pleats,
    segX: detail.segX,
    segY: isSoftwareGl ? 26 : DEFAULT_CURTAIN_SPEC.segY,
    seed,
  };
  const data = buildVolumetricCurtainGeometryData(spec);
  const geometry = createBufferGeometryFromCurtainData(data, slotIndex, seed, width);

  const mats = shared ?? createCurtainMaterials(textures);
  // Created before the panel: at the same distance three.js draws the older object first
  const depthFirst = mats.depthFirstMaterial ? new THREE.Mesh(geometry, mats.depthFirstMaterial) : null;
  const panelMesh = new THREE.Mesh(geometry, mats.material);
  panelMesh.customDepthMaterial = mats.depthMaterial;
  if (mats.aoNormalMaterial) {
    // The GTAO G-buffer pass draws this panel with its wind-deformed shape
    registerCurtainAoNormalMaterial(panelMesh, mats.aoNormalMaterial);
  }
  panelMesh.castShadow = true;
  // Disable shadow-map receiving on the 4mm cloth to prevent dithered self-shadow acne;
  // fold self-shadowing is handled smoothly via normals + aCurtainCavity.
  panelMesh.receiveShadow = false;
  panelMesh.frustumCulled = false; // Keep animated wind vertex displacements visible even at grazing angles
  // Drawn before every glow in front of it (candle flames 4-5, magic flash 3-4, sparks 5,
  // smoke 6). The cloth writes depth, so drawing it after them painted over their light, and
  // with a high blackout the curtain hid them completely.
  panelMesh.renderOrder = 2;
  panelMesh.name = `ClassroomCurtainPanel_${slotIndex}`;
  if (depthFirst) {
    depthFirst.name = `ClassroomCurtainDepth_${slotIndex}`;
    depthFirst.renderOrder = panelMesh.renderOrder;
    depthFirst.frustumCulled = false;
    depthFirst.userData.excludeFromAO = true;
    depthFirst.raycast = () => {};
    panelMesh.add(depthFirst);
  }

  return {
    panelMesh,
    geometry,
    hookXs: data.hookNormalizedXs,
  };
}

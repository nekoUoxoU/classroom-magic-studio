import * as THREE from 'three';
import {
  fineSparkBrightness,
  fineSparkTemperature,
  isFineSparkAlive,
  type FineSparkPool,
} from '../studio/fineSparks';

/** Pieces a trail is made of (it bends along the spark's real path). */
const SEGMENTS = 8;
/** Exposure of the drawn trail (s): how far back along its path a spark smears. */
const TRAIL_SEC = 0.022;
/** Longest trail (m), so the fastest sparks stay short too. */
const TRAIL_MAX_M = 0.02;

const VERTEX = /* glsl */ `
uniform float uViewportH;
uniform float uTrail;
uniform float uSizeScale;
// Candles (props frame): x, base y, z, radius; and height (wax + flame), on.
uniform vec4 uEmCandleA[4];
uniform vec2 uEmCandleB[4];
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec3 iAcc;
attribute vec4 iLook; // core width (m), temperature, brightness, trail time available (s)
varying float vAlong;   // m from the head, negative = in front of it
varying float vAcross;  // m
varying float vLen;     // m
varying float vCore;    // core half width (m)
varying float vHalo;    // halo radius (m)
varying float vTemp;
varying float vBright;
varying float vOverWax;

float overWax(vec4 mv) {
  vec4 pe = projectionMatrix * mv;
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  vec2 e = pe.xy / pe.w * vec2(aspect, 1.0);
  float o = 0.0;
  for (int k = 0; k < 4; k++) {
    vec4 ca = uEmCandleA[k];
    if (uEmCandleB[k].y < 0.5) continue;
    vec4 b0 = modelViewMatrix * vec4(ca.xyz, 1.0);
    vec4 b1 = modelViewMatrix * vec4(ca.x, ca.y + uEmCandleB[k].x, ca.z, 1.0);
    float zc = max(-b0.z, 1e-3);
    if (-mv.z > zc - ca.w * 0.5) continue;
    vec4 p0 = projectionMatrix * b0;
    vec4 p1 = projectionMatrix * b1;
    vec2 s0 = p0.xy / p0.w * vec2(aspect, 1.0);
    vec2 ax = p1.xy / p1.w * vec2(aspect, 1.0) - s0;
    float h = clamp(dot(e - s0, ax) / max(dot(ax, ax), 1e-8), 0.0, 1.0);
    float rad = ca.w * projectionMatrix[1][1] / zc;
    o = max(o, 1.0 - smoothstep(rad * 0.85, rad * 1.25, length(e - s0 - ax * h)));
  }
  return o;
}

void main() {
  vTemp = iLook.y;
  vBright = iLook.z;
  vOverWax = 0.0;
  if (vBright <= 0.002) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vec4 head = modelViewMatrix * vec4(iPos, 1.0);
  vOverWax = overWax(head);
  float px = 2.0 * max(-head.z, 1e-3) / (uViewportH * projectionMatrix[1][1]);

  float speed = length(iVel);
  float back = min(min(${TRAIL_SEC.toFixed(4)}, ${TRAIL_MAX_M.toFixed(4)} / max(speed, 1e-4)) * uTrail, iLook.w);
  // Never thinner than ~1.3 px (it would shimmer); a thinner one is drawn dimmer instead.
  float w = iLook.x * uSizeScale;
  float minW = px * 1.3;
  if (w < minW) {
    vBright *= mix(1.0, w / minW, 0.6);
    w = minW;
  }
  vCore = w * 0.5;
  vHalo = max(w * 6.0, px * 9.0);

  // Where the spark was t seconds ago (its curved path), t = 0 at the head.
  float s = position.x;
  float t = back * clamp(s, 0.0, 1.0);
  vec3 vv = mat3(modelViewMatrix) * iVel;
  vec3 va = mat3(modelViewMatrix) * iAcc;
  vec3 at = head.xyz - vv * t + 0.5 * va * t * t;
  vec2 tangent = (vv - va * t).xy;
  vec2 whole = (vv * back - 0.5 * va * back * back).xy;
  vLen = length(whole);
  tangent = length(tangent) > 1e-4 ? normalize(tangent) : vec2(1.0, 0.0);
  float cap = s < 0.0 ? 1.0 : (s > 1.0 ? -1.0 : 0.0);
  at.xy += tangent * cap * vHalo + vec2(-tangent.y, tangent.x) * position.y * vHalo;
  vAlong = vLen * clamp(s, 0.0, 1.0) - cap * vHalo;
  vAcross = position.y * vHalo;
  gl_Position = projectionMatrix * vec4(at, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uGain;
uniform float uHot;
varying float vAlong;
varying float vAcross;
varying float vLen;
varying float vCore;
varying float vHalo;
varying float vTemp;
varying float vBright;
varying float vOverWax;

// Glow of cooling metal, kept off white: deep red -> red-orange -> orange -> gold.
vec3 heatColor(float t) {
  vec3 c = mix(vec3(0.50, 0.018, 0.004), vec3(1.0, 0.105, 0.012), smoothstep(0.0, 0.35, t));
  c = mix(c, vec3(1.0, 0.27, 0.030), smoothstep(0.3, 0.65, t));
  return mix(c, vec3(1.0, 0.52, 0.10), smoothstep(0.62, 1.0, t));
}

void main() {
  float a = clamp(vAlong, 0.0, vLen);
  float d = length(vec2(vAlong - a, vAcross));
  if (d >= vHalo) discard;
  float s = vLen > 1e-6 ? a / vLen : 0.0;
  // The trail thins to a hair and cools towards its end; the light sits in the head.
  float core = vCore * mix(1.0, 0.3, s);
  float fade = (1.0 - s) * (1.0 - 0.55 * s);
  float aa = max(fwidth(d), 1e-6);
  float line = (1.0 - smoothstep(core - aa * 0.6, core + aa * 0.6, d)) * mix(1.0, core / vCore, 0.5);
  float e = 1.0 - d / vHalo;
  // Halo: a tight inner glow and a wide faint one, falling to nothing at the edge.
  float q = d / max(vCore, 1e-6);
  float glow = (0.42 / (1.0 + q * q * 0.4) + 0.10 * e) * e * e;
  float temp = vTemp * (1.0 - 0.45 * s);
  float boost = 1.0 + 1.6 * vOverWax;
  vec3 col = heatColor(temp) * line * (1.0 + uHot * vTemp * vTemp) + heatColor(temp * 0.55) * glow * (1.0 + 0.25 * uHot);
  float cover = line * 0.85 + glow * 0.35 * (1.0 - vOverWax);
  gl_FragColor = vec4(col * (vBright * fade * uGain * boost), min(cover, 1.0) * min(1.0, vBright * 1.5) * fade);
}
`;

/** Draws a fine-spark pool in one instanced call: per spark a thin strip bent along its path. */
export class FineSparkMesh {
  public readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly look: Float32Array;
  private readonly viewport = new THREE.Vector4();

  constructor(
    private readonly pool: FineSparkPool,
    candles: { a: THREE.IUniform; b: THREE.IUniform },
  ) {
    this.look = new Float32Array(pool.capacity * 4);
    // Columns along the trail: -1 (cap in front of the head), 0 .. 1, 2 (cap behind the tail).
    const cols = [-1, ...Array.from({ length: SEGMENTS + 1 }, (_, i) => i / SEGMENTS), 2];
    const index: number[] = [];
    for (let c = 0; c < cols.length - 1; c++) {
      const v = c * 2;
      index.push(v, v + 1, v + 3, v, v + 3, v + 2);
    }
    const g = this.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(cols.flatMap((x) => [x, -1, 0, x, 1, 0]), 3));
    g.setIndex(index);
    const add = (name: string, array: Float32Array, size: number) =>
      g.setAttribute(name, new THREE.InstancedBufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
    add('iPos', pool.pos, 3);
    add('iVel', pool.vel, 3);
    add('iAcc', pool.acc, 3);
    add('iLook', this.look, 4);
    g.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uViewportH: { value: 1080 },
        uTrail: { value: 1 },
        uSizeScale: { value: 1 },
        uGain: { value: 1.5 },
        uHot: { value: 2.4 },
        uEmCandleA: candles.a,
        uEmCandleB: candles.b,
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      // Premultiplied "over", as for the embers: stays coloured over bright paper.
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'MagicFineSparks';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    this.mesh.userData.excludeFromAO = true;
    this.mesh.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(this.viewport);
      this.material.uniforms.uViewportH.value = Math.max(1, this.viewport.w);
    };
  }

  /**
   * Uploads the pool for this frame. `size` and `trail` are the ember sliders (1 = default);
   * `bloom` is the bloom brightness (7 = default).
   */
  public update(visible: boolean, size: number, trail: number, bloom: number): void {
    const p = this.pool;
    const look = this.look;
    let count = 0;
    for (let i = 0; i < p.capacity; i++) {
      if (!isFineSparkAlive(p, i)) {
        look[i * 4 + 2] = 0;
        continue;
      }
      look[i * 4] = p.shape[i * 4];
      look[i * 4 + 1] = fineSparkTemperature(p, i);
      look[i * 4 + 2] = fineSparkBrightness(p, i);
      // A trail never reaches back past the spark's birth or its last skip off the desk.
      look[i * 4 + 3] = Math.max(0, p.age[i] - p.kind[i * 4 + 2]);
      count = i + 1;
    }
    this.geometry.instanceCount = count;
    this.mesh.visible = visible && count > 0;
    if (!this.mesh.visible) return;
    this.material.uniforms.uSizeScale.value = size;
    this.material.uniforms.uTrail.value = trail;
    this.material.uniforms.uHot.value = 2.4 * (bloom / 7);
    for (const name of ['iPos', 'iVel', 'iAcc', 'iLook']) this.geometry.getAttribute(name).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

import * as THREE from 'three';
import {
  EMBER_BIRTH_SPREAD_RADII,
  EMBER_BIRTH_STAGGER_SEC,
  EMBER_FADE_IN_SEC,
  EMBER_RANGE_RADII,
  BLOOM_EMBER_BRIGHTNESS_DEFAULT,
  STREAK_SPARK_MOTION,
  computeBloomEmberGlowBoost,
  computeEmberBrightness,
  computeEmberPop,
  computeEmberRangeM,
  computeEmberSizeFactor,
  computeEmberTightness,
  computeHotEmberShare,
  computeSparkBurstCount,
  countLiveSparks,
  createSparkPool,
  emitSparkBurst,
  isSparkAlive,
  sanitizeBloomEmberBrightness,
  sanitizeEmberRangeCm,
  sanitizeEmberSize,
  sanitizeEmberTrail,
  sanitizeSparkLife,
  sanitizeSparkSpeed,
  sparkAgeNorm,
  sparkOnsetScale,
  stepSparks,
} from '../studio/magicSparks';
import {
  computeFineSparkCount,
  countLiveFineSparks,
  createFineSparkPool,
  emitFineSparks,
  fineSparkArrays,
  fineSparkReach,
  stepFineSparks,
  type SparkDesk,
} from '../studio/fineSparks';
import type { SparkSettings } from '../studio/sparkSettings';
import { FineSparkMesh } from './fineSparkMesh';

/** HDR gain of the embers (keeps the hot core above the bloom threshold only a little). */
const EMBER_INTENSITY = 1.15;

/** Candles (props frame): x, base y, z, radius; and height (wax + flame), on. */
export interface SparkCandleUniforms {
  a: { value: THREE.Vector4[] };
  b: { value: THREE.Vector2[] };
}

/** Where the sparks live (props frame, m). */
export interface SparkPlace {
  x: number;
  z: number;
  circleRadius: number;
  floorY: number;
}

/**
 * Sparks that share one set of settings: their simulation and their two draws (round embers or
 * streaks, and fine sparks). Settings such as size, trail or bloom count for everything a layer
 * draws, so bursts with different ones that are in the air together each need a layer.
 */
export class SparkLayer {
  /** Settings of its own; null = the magic tab's. */
  public own: SparkSettings | null = null;
  /** Ember brightness this frame, and the positions summed by it (props frame). */
  public readonly glow = { sum: 0, x: 0, y: 0, z: 0 };

  /** All embers in one instanced draw (a 4-vertex quad per ember, streak shader). */
  private readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  /** Per ember this frame: length (m), width (m), brightness, seed. */
  private readonly shape: Float32Array;
  /** Per ember this frame: core ellipse aspect, core angle (rad). */
  private readonly form: Float32Array;
  private readonly pool = createSparkPool();
  /** The alternative to the embers (emberFineEnabled). */
  private readonly finePool = createFineSparkPool();
  private readonly fineSparks: FineSparkMesh;
  private readonly field = { x: 0, z: 0, radius: 0.1, floorY: 0, limit: 0 };
  private readonly viewport = new THREE.Vector4();

  constructor(candles: SparkCandleUniforms) {
    // One instanced quad per ember; the pool's typed arrays are the instance buffers
    // (no per-frame allocation, no per-ember object).
    const pool = this.pool;
    this.shape = new Float32Array(pool.capacity * 4);
    this.form = new Float32Array(pool.capacity * 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const add = (name: string, array: Float32Array, size: number) =>
      g.setAttribute(name, new THREE.InstancedBufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
    add('iPos', pool.pos, 3);
    add('iVel', pool.vel, 3);
    add('iColor', pool.color, 3);
    add('iShape', this.shape, 4);
    add('iForm', this.form, 2);
    g.instanceCount = 0;
    this.geometry = g;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uViewportH: { value: 1080 },
        uIntensity: { value: EMBER_INTENSITY },
        uHotShare: { value: computeHotEmberShare(undefined) },
        uHotCore: { value: BLOOM_EMBER_BRIGHTNESS_DEFAULT },
        uHotGlow: { value: computeBloomEmberGlowBoost(undefined) },
        uTrail: { value: 1 },
        uStreak: { value: 0 },
        uTopBoost: { value: EMBER_TOP_VIEW_BOOST },
        uSizeScale: { value: 1 },
        uSeparation: { value: EMBER_SEPARATION },
        uRim: { value: 1 },
        uOverWaxBoost: { value: EMBER_OVER_WAX_BOOST },
        uEmCandleA: candles.a,
        uEmCandleB: candles.b,
        uDepth: { value: 1 },
        uCentre: { value: new THREE.Vector3() },
      },
      vertexShader: EMBER_VERTEX_SHADER,
      fragmentShader: EMBER_FRAGMENT_SHADER,
      transparent: true,
      // Premultiplied "over": the ember partly covers what is behind it and adds its own
      // light, so it stays red-orange even over bright, candle-lit paper (pure additive
      // would only push that paper towards white).
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthWrite: false,
      depthTest: true,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'MagicEmbers';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.excludeFromAO = true;
    this.mesh.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(this.viewport);
      this.material.uniforms.uViewportH.value = Math.max(1, this.viewport.w);
    };
    this.fineSparks = new FineSparkMesh(this.finePool, candles);
  }

  public attachTo(parent: THREE.Object3D): void {
    parent.add(this.mesh);
    parent.add(this.fineSparks.mesh);
  }

  public countLive(): number {
    return countLiveSparks(this.pool) + countLiveFineSparks(this.finePool);
  }

  public clear(): void {
    this.pool.life.fill(0);
    this.finePool.life.fill(0);
  }

  private arrays(): Float32Array[] {
    const p = this.pool;
    return [p.pos, p.vel, p.age, p.life, p.seed, p.shape, p.color, p.axis, ...fineSparkArrays(this.finePool)];
  }

  public capture(): Float32Array[] {
    return this.arrays().map((a) => a.slice());
  }

  public restore(saved: Float32Array[]): void {
    this.arrays().forEach((a, i) => a.set(saved[i]));
  }

  private placeField(sparks: SparkSettings, place: SparkPlace): void {
    this.field.x = place.x;
    this.field.z = place.z;
    // The swarm's range: follows the circle (auto) or a set radius in cm.
    this.field.radius = computeEmberRangeM(sparks.emberRangeCm, place.circleRadius) / EMBER_RANGE_RADII;
    this.field.limit = sanitizeEmberRangeCm(sparks.emberRangeCm) / 100;
    this.field.floorY = place.floorY;
  }

  /** One burst from `origin`. */
  public emit(
    sparks: SparkSettings,
    place: SparkPlace,
    origin: { x: number; y: number; z: number },
    random: () => number,
  ): void {
    this.placeField(sparks, place);
    // Born across part of the range, or (off) in one spot; never wider than a narrow range.
    const wide = this.field.radius * EMBER_BIRTH_SPREAD_RADII;
    const spread = sparks.emberSpreadEnabled === false ? Math.min(0.015, wide) : wide;
    const life = sanitizeSparkLife(sparks.sparkLife);
    const stagger = sparks.emberStaggerEnabled === false ? 0 : EMBER_BIRTH_STAGGER_SEC * sparkOnsetScale(life);
    if (sparks.emberFineEnabled === true) {
      emitFineSparks(
        this.finePool,
        computeFineSparkCount(sparks.sparkAmount),
        origin,
        random,
        spread,
        stagger,
        sparks.emberFineFloat,
        fineSparkReach(this.field),
        life,
      );
      return;
    }
    const motion = sparks.emberStreakEnabled === true ? STREAK_SPARK_MOTION : { speedScale: 1, lifeScale: 1 };
    emitSparkBurst(
      this.pool,
      computeSparkBurstCount(sparks.sparkAmount),
      origin,
      random,
      spread,
      stagger,
      { speedScale: motion.speedScale, lifeScale: motion.lifeScale * life },
      computeEmberTightness(this.field.radius),
    );
  }

  /** Moves the sparks on by dt and hands this frame to the two meshes. */
  public update(dt: number, sparks: SparkSettings, place: SparkPlace, desk: SparkDesk, visible: boolean): void {
    this.placeField(sparks, place);
    const { pool, shape, form, glow } = this;
    // Faster sparks take more steps, not longer ones: they fly the same way.
    const speed = sanitizeSparkSpeed(sparks.sparkSpeed);
    const steps = Math.ceil(speed);
    for (let k = 0; k < steps; k++) {
      stepSparks(pool, (dt * speed) / steps, this.field);
      stepFineSparks(this.finePool, (dt * speed) / steps, this.field, desk, sanitizeSparkLife(sparks.sparkLife));
    }
    this.fineSparks.update(
      visible,
      sanitizeEmberSize(sparks.emberSize),
      sanitizeEmberTrail(sparks.emberTrail),
      sanitizeBloomEmberBrightness(sparks.bloomEmberBrightness),
    );
    const u = this.material.uniforms;
    u.uHotShare.value = computeHotEmberShare(sparks.sparkAmount, sparks.bloomEmberShare);
    u.uRim.value = sparks.emberRimEnabled === false ? 0 : 1;
    u.uSizeScale.value = sanitizeEmberSize(sparks.emberSize);
    u.uTrail.value = sanitizeEmberTrail(sparks.emberTrail);
    const streak = sparks.emberStreakEnabled === true;
    u.uStreak.value = streak ? 1 : 0;
    // Streak sparks are drawn crisp: no bokeh discs.
    u.uDepth.value = sparks.emberDepthEnabled === false || streak ? 0 : 1;
    (u.uCentre.value as THREE.Vector3).set(place.x, place.floorY + 0.02, place.z);
    u.uHotCore.value = sanitizeBloomEmberBrightness(sparks.bloomEmberBrightness);
    u.uHotGlow.value = computeBloomEmberGlowBoost(sparks.bloomEmberBrightness);
    const fadeInSec = EMBER_FADE_IN_SEC * sparkOnsetScale(sparks.sparkLife);
    const popOn = sparks.emberPopEnabled === true;
    glow.sum = glow.x = glow.y = glow.z = 0;
    let count = 0;
    for (let i = 0; i < pool.capacity; i++) {
      if (!isSparkAlive(pool, i)) {
        shape[i * 4 + 2] = 0;
        continue;
      }
      const t = sparkAgeNorm(pool, i);
      const base = computeEmberBrightness(t, pool.seed[i], pool.age[i], fadeInSec) * pool.shape[i * 4 + 2];
      const b = base + (popOn ? computeEmberPop(pool.age[i]) * pool.shape[i * 4 + 2] : 0);
      glow.sum += base;
      glow.x += pool.pos[i * 3] * base;
      glow.y += pool.pos[i * 3 + 1] * base;
      glow.z += pool.pos[i * 3 + 2] * base;
      shape[i * 4] = pool.shape[i * 4] * computeEmberSizeFactor(t);
      // Flame-like waver of the glow around the core (slow, per ember).
      const s = pool.seed[i] * 40;
      const ag = pool.age[i];
      shape[i * 4 + 1] = 1 + 0.16 * Math.sin(ag * (3.1 + pool.seed[i] * 2.3) + s) + 0.08 * Math.sin(ag * 7.3 + s * 0.7);
      shape[i * 4 + 2] = b;
      shape[i * 4 + 3] = pool.seed[i];
      // Core ellipse: its own aspect, turning slowly as the ember drifts.
      form[i * 2] = pool.axis[i * 3 + 2];
      form[i * 2 + 1] = pool.seed[i] * 6.2832 + ag * 0.35 * pool.shape[i * 4 + 3];
      count = i + 1;
    }
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0 && visible;
    if (count > 0) {
      for (const name of ['iPos', 'iVel', 'iShape', 'iColor', 'iForm']) this.geometry.getAttribute(name).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.fineSparks.dispose();
  }
}

/**
 * Embers: each instance is a small bright core inside a soft glow, stretched a little along
 * its motion while it moves fast. Kept at least ~2.5 px across (smaller ones get dimmer
 * instead of flickering); large on screen (close to the camera) the glow gets softer.
 */
/** How much the soft ring round each ember darkens a bright background behind it. */
const EMBER_SEPARATION = 0.5;
/** Extra core brightness of an ember in front of a lit candle (x (1 + this)). */
const EMBER_OVER_WAX_BOOST = 1.8;
/** How strongly the soft dark ring sets embers off from the bright paper in the top view. */
const EMBER_TOP_VIEW_BOOST = 1.0;

const EMBER_VERTEX_SHADER = /* glsl */ `
uniform float uViewportH;
uniform float uHotShare;
uniform float uTrail;
uniform float uStreak;
uniform float uSizeScale;
uniform float uDepth;
uniform vec3 uCentre;
// Candles (props frame): x, base y, z, radius; and height (wax + flame), on.
uniform vec4 uEmCandleA[4];
uniform vec2 uEmCandleB[4];
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec4 iShape;
attribute vec3 iColor;
attribute vec2 iForm;
varying vec2 vUv;
varying vec3 vColor;
varying float vBright;
varying float vSoft;
varying float vWaver;
varying vec3 vForm;
varying float vGrow;
varying float vTop;
varying float vHot;
varying float vLen;
varying float vBokeh;
varying float vOverWax;
void main() {
  vBright = iShape.z;
  vOverWax = 0.0;
  // How much the camera looks straight down (1 = top view): embers get a little brighter
  // there (same size), where they sit over the bright paper.
  vec3 upView = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vTop = smoothstep(0.55, 0.92, upView.z);
  vBright *= 1.0 + 0.2 * vTop;
  // A few of the tiniest embers (uHotShare of them; more when there are few embers) burn
  // hot enough for a touch of bloom.
  vHot = (iShape.x < 0.0034 && fract(iShape.w * 7.31) < uHotShare) ? 1.0 : 0.0;
  vForm = vec3(iForm.x, cos(iForm.y), sin(iForm.y));
  vWaver = iShape.y;
  vColor = iColor;
  vUv = position.xy;
  if (vBright <= 0.0001) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  // Is this ember in front of a candle on screen? (Bright wax behind it would swallow it.)
  {
    vec4 pe = projectionMatrix * mv;
    vec2 e2 = pe.xy / pe.w;
    float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
    e2.x *= aspect;
    for (int k = 0; k < 4; k++) {
      vec4 ca = uEmCandleA[k];
      vec2 cb = uEmCandleB[k];
      if (cb.y < 0.5) continue;
      vec4 b0 = modelViewMatrix * vec4(ca.x, ca.y, ca.z, 1.0);
      vec4 b1 = modelViewMatrix * vec4(ca.x, ca.y + cb.x, ca.z, 1.0);
      float zc = max(-b0.z, 1e-3);
      if (-mv.z > zc - ca.w * 0.5) continue; // behind (or inside) the candle
      vec4 p0 = projectionMatrix * b0;
      vec4 p1 = projectionMatrix * b1;
      vec2 s0 = p0.xy / p0.w;
      vec2 s1 = p1.xy / p1.w;
      s0.x *= aspect;
      s1.x *= aspect;
      vec2 ax = s1 - s0;
      float h = clamp(dot(e2 - s0, ax) / max(dot(ax, ax), 1e-8), 0.0, 1.0);
      float dist = length(e2 - (s0 + ax * h));
      float rad = ca.w * projectionMatrix[1][1] / zc;
      vOverWax = max(vOverWax, 1.0 - smoothstep(rad * 0.85, rad * 1.25, dist));
    }
  }
  vec3 vv = mat3(modelViewMatrix) * iVel;
  float sp = length(vv.xy);
  vec2 dir = sp > 1e-4 ? vv.xy / sp : vec2(1.0, 0.0);
  float px = 2.0 * max(-mv.z, 1e-3) / (uViewportH * projectionMatrix[1][1]);
  float size = iShape.x * uSizeScale;
  // Depth: embers well in front of the circle (close to the camera) open up into large, soft
  // bokeh discs; ones behind it stay small and crisp. Relative to the circle's own distance,
  // so it works from any angle. Brightness per area drops as a disc grows.
  float focus = max(-(modelViewMatrix * vec4(uCentre, 1.0)).z, 0.02);
  float rel = -mv.z / focus;
  vBokeh = uDepth * (1.0 - smoothstep(0.35, 0.8, rel));
  float far = uDepth * smoothstep(1.15, 1.8, rel);
  size *= 1.0 + 1.6 * vBokeh - 0.2 * far;
  vBright *= mix(1.0, 0.55, vBokeh);
  float minS = px * 2.5;
  if (size < minS) {
    vBright *= (size * size) / (minS * minS);
    size = minS;
  }
  vSoft = clamp((size / px - 10.0) / 30.0, 0.0, 1.0);
  // Big embers (and ones close to the camera) get a tighter (but still soft-edged) glow;
  // small ones keep theirs. The core keeps its size either way.
  float big = max(smoothstep(0.0045, 0.011, iShape.x), vSoft);
  vGrow = 1.0 + 0.62 * big;
  // The quad holds the glow (1.7 x the ember size, down to 1.05 x for big ones); the core
  // is its inner part.
  float qHalf = size * 1.7 / vGrow;
  // Motion trail: fast embers draw a short tail behind them (the head stays on the ember and
  // keeps its shape); slow, drifting ones have none. Screen speed in view-space m/s.
  float trail = uTrail * (1.0 - vBokeh) * smoothstep(0.03, 0.2, sp);
  vLen = 1.0 + 3.5 * trail;
  // Streak sparks: always a short line along the motion, longer the faster it moves.
  if (uStreak > 0.5) vLen = 1.0 + (0.15 + 0.4 * smoothstep(0.02, 0.3, sp)) * max(uTrail, 0.15);
  vec2 c = -dir * (vLen - 1.0) * qHalf;
  mv.xy += c + dir * (position.x * qHalf * vLen) + vec2(-dir.y, dir.x) * (position.y * qHalf);
  gl_Position = projectionMatrix * mv;
}
`;

/**
 * Small crisp core (round or an ellipse, per ember) in the ember's own colour (yellow, orange
 * or red) + soft, wavering glow, like a tiny flame. Dim enough that tone mapping never turns
 * them white.
 */
const EMBER_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;
varying vec2 vUv;
varying vec3 vColor;
varying float vBright;
varying float vSoft;
varying float vWaver;
varying vec3 vForm;
varying float vGrow;
varying float vTop;
uniform float uHotCore;
uniform float uHotGlow;
uniform float uSeparation;
uniform float uStreak;
uniform float uTopBoost;
uniform float uRim;
uniform float uOverWaxBoost;
varying float vOverWax;
varying float vHot;
varying float vLen;
varying float vBokeh;
void main() {
  // Quad coords -> ember coords: x along the motion (head at 0, tail towards -), y across.
  vec2 uv = vec2(vUv.x * vLen - (vLen - 1.0), vUv.y);
  if (uStreak > 0.5) {
    // Streak spark: a thin, hot yellow-orange line (a motion-blurred spark) inside a red glow,
    // mostly adding light; rounded ends, a little thinner and dimmer towards the tail.
    float segL = 2.0 * vLen - 2.0;
    float sx = clamp(uv.x, -segL, 0.0);
    float ds = length(vec2(uv.x - sx, uv.y));
    if (ds >= 1.0) discard;
    float along = segL > 0.0 ? -sx / segL : 0.0;
    float taper = mix(1.0, 0.6, along);
    float w = 0.17 * taper;
    float sCore = 1.0 - smoothstep(w * 0.55, w, ds);
    float se = 1.0 - ds * ds;
    float sGlow = exp(-ds * ds * 6.0) * se * se * taper;
    vec3 boost = (1.0 + uOverWaxBoost * vOverWax) * mix(vec3(1.0), vec3(1.0, 0.66, 0.48), vOverWax);
    vec3 line = mix(vColor, vec3(1.0, 0.62, 0.26), 0.25) * 0.9 * mix(1.0, 0.6 * uHotCore, vHot) * boost;
    vec3 halo = vColor * vec3(1.0, 0.3, 0.22) * 0.85 * mix(1.0, uHotGlow, vHot) * (1.0 + 0.8 * uOverWaxBoost * vOverWax);
    vec3 sCol = halo * sGlow + line * sCore;
    float ring = smoothstep(w, w * 1.6, ds) * (1.0 - smoothstep(w * 1.6, w * 4.0, ds));
    float sCover = sCore * 0.35 + ring * uSeparation * max(vOverWax, vTop * uTopBoost);
    gl_FragColor = vec4(sCol * (vBright * uIntensity), min(sCover, 1.0) * min(1.0, vBright * 1.4));
    return;
  }
  float d2 = dot(uv, uv);
  float tailLen = 2.0 * vLen - 2.0;
  // Tail: a thin streak behind the head, fading out towards its end.
  float tail = 0.0;
  if (tailLen > 0.01 && uv.x < 0.0) {
    float a = clamp(-uv.x / tailLen, 0.0, 1.0);
    float w = mix(0.42, 0.12, a);
    tail = exp(-(uv.y * uv.y) / (w * w)) * (1.0 - a) * (1.0 - a);
  }
  if (d2 >= 1.0 && tail <= 0.002) discard;
  d2 = min(d2, 1.0);
  // Soft glow fading smoothly to nothing at the quad's edge.
  float soft = (vGrow - 1.0) / 0.62;
  float gk = mix(3.0, 2.6, soft) / max(vWaver, 0.5);
  float e = 1.0 - d2;
  float glow = exp(-d2 * gk) * e * e;
  // Core: a small disc or ellipse (same area) with a short, crisp edge.
  float cr = mix(0.18, 0.15, vSoft) * vGrow;
  vec2 q = vec2(vForm.y * uv.x + vForm.z * uv.y, -vForm.z * uv.x + vForm.y * uv.y);
  float ra = sqrt(max(vForm.x, 1.0));
  float d = length(vec2(q.x / ra, q.y * ra));
  float core = 1.0 - smoothstep(cr * 0.75, cr, d);
  // Bokeh: the core melts into a flat, soft-edged disc with a faint brighter rim.
  float disc = (1.0 - smoothstep(0.62, 0.95, sqrt(d2))) * (0.75 + 0.25 * smoothstep(0.3, 0.85, sqrt(d2)));
  core = mix(core, 0.0, vBokeh);
  glow = mix(glow, disc * 1.25, vBokeh);
  // Hot ones: much brighter core (well over the bloom threshold, a bright red-orange halo)
  // and a stronger glow; green kept a little lower so tone mapping does not turn them white.
  vec3 coreCol = vColor * mix(vec3(1.0, 1.08, 1.0), vec3(1.0, 0.92, 0.85), vHot) * mix(1.0, uHotCore, vHot) * (1.0 + uOverWaxBoost * vOverWax * (1.0 - vHot))
    // Keep the boosted core red-orange (tone mapping would push it towards yellow-white).
    * mix(vec3(1.0), vec3(1.0, 0.66, 0.48), vOverWax);
  vec3 col = vColor * 0.42 * glow * mix(1.0, uHotGlow, vHot) * (1.0 + 0.8 * uOverWaxBoost * vOverWax) + coreCol * core + vColor * 0.55 * tail;
  // The core fully hides the paper behind it, and a faint dark rim just outside it sets it
  // off from bright paper (a little stronger in the top view).
  float rim = smoothstep(cr * 0.8, cr, d) * (1.0 - smoothstep(cr, cr * 1.7, d));
  rim *= (1.0 - vBokeh) * uRim;
  // In front of a lit candle (vOverWax): a soft, slightly darker ring round the core sets the
  // ember off from the bright wax, and the glow only adds light on top. Elsewhere unchanged.
  float halo = smoothstep(cr * 0.7, cr, d) * (1.0 - smoothstep(cr, cr * 3.2, d)) * (1.0 - vBokeh);
  // Seen from above the embers sit over bright, candle-lit paper: the same soft dark ring
  // (but no brighter core, which would turn them pale yellow) sets them off from it.
  float sep = max(vOverWax, vTop * uTopBoost);
  float cover = core + glow * mix(0.18, 0.0, sep) + rim * (0.22 + 0.16 * vTop) + halo * uSeparation * sep + tail * 0.12;
  gl_FragColor = vec4(col * (vBright * uIntensity), min(cover, 1.0) * min(1.0, vBright * 1.4));
}
`;

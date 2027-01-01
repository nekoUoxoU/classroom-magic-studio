import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { EFFECTS_GLSL, effectUniforms } from './effects';
import { FOOT, STEPS, groundHeight, seeded } from './layout';
import { shared } from './materials';
import type { Mood } from './times';

/** Soft noise that repeats without a seam. */
function softNoise(): THREE.DataTexture {
  const n = 128;
  const rnd = seeded(5);
  const sum = new Float32Array(n * n);
  for (const [cells, weight] of [[8, 0.55], [16, 0.3], [32, 0.15]]) {
    const grid = Float32Array.from({ length: cells * cells }, rnd);
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [x, y] = [(i * cells) / n, (j * cells) / n];
        const [ix, iy] = [Math.floor(x), Math.floor(y)];
        const [fx, fy] = [x - ix, y - iy].map((f) => f * f * (3 - 2 * f));
        const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
        const low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
        sum[j * n + i] += weight * (top * (1 - fy) + low * fy);
      }
    }
  }
  const texture = new THREE.DataTexture(Uint8Array.from(sum, (v) => v * 255), n, n, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

const n = (v: number) => v.toFixed(4);
const TOP = groundHeight(0, 0.6);
const LOW = groundHeight(0, FOOT.front);

/** Mist that lies on the ground and creeps down the steps. Worked out in half the picture's size. */
export class MistPass extends Pass {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly uniforms = {
    ...shared,
    ...effectUniforms,
    uThick: { value: 1 },
    uDepth: { value: null as THREE.Texture | null },
    uNoise: { value: softNoise() },
    uToWorld: { value: new THREE.Matrix4() },
    uEye: { value: new THREE.Vector3() },
    uColour: { value: new THREE.Vector3() },
    uSunny: { value: new THREE.Vector3() },
  };
  private readonly quad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uSunDir;
        uniform sampler2D uDepth; uniform sampler2D uNoise;
        uniform mat4 uToWorld; uniform vec3 uEye; uniform vec3 uColour; uniform vec3 uSunny; uniform float uThick;
        varying vec2 vUv;
        ${EFFECTS_GLSL}
        // The hillside as in layout.ts, without its bumps.
        float ground(vec3 p) {
          float k = clamp((p.z - 0.6) / ${n(FOOT.front - 0.6)}, 0.0, 1.0);
          float y = mix(${n(TOP)}, ${n(LOW)}, k) - 0.05 * max(0.0, p.z - ${n(FOOT.front)}) - 0.9 * smoothstep(-2.0, -9.0, p.z);
          float half_ = mix(${n(STEPS[0].half)}, ${n(FOOT.half)}, k);
          return y + 1.5 * (1.0 - exp(-max(0.0, abs(p.x) - half_) * 0.55));
        }
        float density(vec3 p) {
          float h = p.y - ground(p);
          if (h > 2.2) return 0.0;
          vec2 q = vec2(p.x + 0.05 * uTime, p.z - 0.3 * uTime);
          float a = texture2D(uNoise, q * 0.05 + p.y * 0.05).r * 0.6 + texture2D(uNoise, q * 0.13 + vec2(0.3, uTime * 0.006) - p.y * 0.09).r * 0.4;
          // Wisps: thick in one place, nearly nothing next to it.
          float top = 0.18 + 0.85 * smoothstep(0.36, 0.68, a);
          return exp(-max(0.0, h) / (top * 0.55)) * smoothstep(0.3, 0.62, a) * (1.0 + 0.7 * smoothstep(3.0, 7.0, p.z));
        }
        void main() {
          vec4 w = uToWorld * vec4(vec3(vUv, texture2D(uDepth, vUv).r) * 2.0 - 1.0, 1.0);
          vec3 ray = w.xyz / w.w - uEye;
          float solid = length(ray);
          ray /= solid;
          float far = min(solid, 20.0);
          float shake = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float clear = 1.0;
          vec3 light = vec3(0.0);
          float before = 0.0;
          float towards = pow(max(0.0, dot(ray, uSunDir)), 4.0);
          for (int i = 0; i < 18; i++) {
            float k = (float(i) + shake) / 18.0;
            float t = 0.25 + (far - 0.25) * k * (0.45 + 0.55 * k);
            float step_ = t - before;
            before = t;
            vec3 p = uEye + ray * t;
            float d = density(p) * smoothstep(0.3, 2.2, t);
            if (d < 0.002) continue;
            float a = 1.0 - exp(-d * step_ * 0.42 * uThick);
            vec3 c = blueShade(uColour, vec3(0.5, 1.0, 1.9), 2.0) + uSunny * sunThrough(p) * (0.5 + 1.5 * towards) + lampLight(p, vec3(0.0)) * 0.2;
            light += clear * a * c;
            clear *= 1.0 - a;
          }
          gl_FragColor = vec4(light, 1.0 - clear);
        }`,
    }),
  );
  private readonly over = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { uMist: { value: this.target.texture }, uTexel: { value: new THREE.Vector2() } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uMist; uniform vec2 uTexel; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uMist, vUv) * 0.12;
          // Two rings smooth out the grain that the few steps leave, most seen in thick mist.
          for (int i = 0; i < 12; i++) {
            bool wide = i >= 4;
            float a = wide ? float(i) * 0.7854 + 0.2 : float(i) * 1.5708 + 0.5;
            c += texture2D(uMist, vUv + vec2(cos(a), sin(a)) * uTexel * (wide ? 3.1 : 1.5)) * (wide ? 0.06 : 0.1);
          }
          gl_FragColor = c;
        }`,
    }),
  );

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    this.needsSwap = false;
  }

  /** 0..1: none, the usual at a half, and so thick at 1 that the steps sink in it. */
  setThickness(share: number): void {
    this.uniforms.uThick.value = (share * 2) ** 1.8;
  }

  setMood(mood: Mood): void {
    this.uniforms.uColour.value.set(...mood.mist.shade);
    this.uniforms.uSunny.value.set(...mood.mist.sunny);
  }

  override setSize(width: number, height: number): void {
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.target.setSize(w, h);
    (this.over.material as THREE.ShaderMaterial).uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms.uDepth.value = readBuffer.depthTexture;
    this.uniforms.uEye.value.setFromMatrixPosition(this.camera.matrixWorld);
    this.uniforms.uToWorld.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(readBuffer);
    this.over.render(renderer);
    renderer.autoClear = clear;
  }
}

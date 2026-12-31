import * as THREE from 'three';
import { CopyShader } from 'three/examples/jsm/shaders/CopyShader.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { CinemaCamera } from '../studio/cinematic';
import { DepthOfFieldPass } from '../three/DepthOfFieldPass';
import type { FlameMask } from '../three/FlameMask';
import type { Mood } from './times';

/** The cinema camera: lens blur, a glow around bright light, film colours and grain. */

export const CINEMA_START: CinemaCamera = { enabled: true, blur: 0.5, glow: 0.25, grain: 0.3, focus: 'auto' };

/** Reads what the browser remembered; anything odd falls back to the start values. */
export function cinemaFrom(raw: unknown, start: CinemaCamera): CinemaCamera {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const share = (key: 'blur' | 'glow' | 'grain') => {
    const v = r[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : start[key];
  };
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : start.enabled,
    blur: share('blur'),
    glow: share('glow'),
    grain: share('grain'),
    focus: r.focus === 'center' ? 'center' : 'auto',
  };
}

/** The classroom's lens. It works on a picture of its own, as the depth belongs to the buffers. */
export class LensPass extends Pass {
  private readonly dof: DepthOfFieldPass;
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly copy = new FullScreenQuad(
    new THREE.ShaderMaterial({ ...CopyShader, uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), depthTest: false, depthWrite: false }),
  );

  constructor(camera: THREE.PerspectiveCamera, depth: () => THREE.DepthTexture) {
    super();
    // No candle flames here: the lens gets an empty mask.
    const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    none.needsUpdate = true;
    this.dof = new DepthOfFieldPass(camera, depth, { texture: none } as unknown as FlameMask);
    this.needsSwap = false;
  }

  set(blur: number, distance: number): void {
    this.dof.maxRadius = blur * 0.045;
    this.dof.setFocus(distance);
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(width, height);
    this.dof.setSize(width, height);
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.dof.render(renderer, this.target, readBuffer);
    (this.copy.material as THREE.ShaderMaterial).uniforms.tDiffuse.value = this.target.texture;
    renderer.setRenderTarget(readBuffer);
    this.copy.render(renderer);
  }
}

/** Film colours, darker corners and grain on the finished picture. */
export class GradePass extends ShaderPass {
  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        uShade: { value: new THREE.Vector3(1, 1, 1) },
        uLight: { value: new THREE.Vector3(1, 1, 1) },
        uGrain: { value: 0 },
        uFrame: { value: 0 },
        uGrainSize: { value: 1 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform vec3 uShade;
        uniform vec3 uLight;
        uniform float uGrain;
        uniform float uFrame;
        uniform float uGrainSize;
        float noise(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          // A gentle S: deeper shade, light that still rolls off softly.
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
          float tone = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c *= mix(uShade, uLight, smoothstep(0.05, 0.75, tone));
          vec2 p = (vUv - 0.5) * 2.0;
          c *= 1.0 - 0.34 * smoothstep(0.35, 2.0, dot(p, p));
          float n = noise(floor(gl_FragCoord.xy / uGrainSize) + uFrame * vec2(17.0, 31.0)) - 0.5;
          c += n * uGrain * (1.0 - tone * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }

  setMood(mood: Mood): void {
    this.uniforms.uShade.value.set(...mood.film.shade);
    this.uniforms.uLight.value.set(...mood.film.light);
  }

  set(grain: number, time: number, height: number): void {
    this.uniforms.uGrain.value = grain * 0.11;
    this.uniforms.uFrame.value = Math.floor(time * 24) % 240;
    this.uniforms.uGrainSize.value = Math.max(1, height / 1080);
  }
}

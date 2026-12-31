import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { EFFECTS_GLSL, effectUniforms } from './effects';
import { seeded } from './layout';
import { shared } from './materials';
import type { Mood } from './times';

/** Where groups of shafts come down (x, z at the height of the shrine's floor). */
const GAPS: Array<[number, number]> = [[-1.5, 0.6], [1.5, -1.4], [-2.3, 4.2], [2.6, 2.4], [0.5, 4.6], [-4.6, 1.2], [4.9, 5.4], [-1.2, -4.5], [-5.2, 6.5]];
const PER_GAP = 3;

/**
 * Shafts of sunlight in the moist air, all along the sun's direction. For every line of sight
 * the closest point of each shaft is worked out, so they stand in the wood as solid things do:
 * they are crossed when walking and hide behind trunks.
 */
export class ShaftPass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly uniforms;
  /** Depth of the scene that was just drawn; later passes need it too. */
  depth: THREE.DepthTexture | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    const rnd = seeded(8);
    const shafts = GAPS.flatMap(([x, z]) =>
      Array.from({ length: PER_GAP }, (_, i) => {
        const radius = i === 0 ? 0.24 + rnd() * 0.14 : 0.07 + rnd() * 0.12;
        return new THREE.Vector4(x + (rnd() - 0.5) * 1.3 * i, z + (rnd() - 0.5) * 1.1 * i, radius, rnd() * 6.3);
      }),
    );
    this.uniforms = {
      ...shared,
      ...effectUniforms,
      uScene: { value: null as THREE.Texture | null },
      uDepth: { value: null as THREE.Texture | null },
      uToWorld: { value: new THREE.Matrix4() },
      uEye: { value: new THREE.Vector3() },
      uShafts: { value: shafts },
      uColour: { value: new THREE.Vector3() },
    };
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        defines: { SHAFTS: shafts.length },
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uEye;
          uniform mat4 uToWorld;
          uniform sampler2D uScene;
          uniform sampler2D uDepth;
          uniform vec4 uShafts[SHAFTS];
          uniform vec3 uColour;
          varying vec2 vUv;
          ${EFFECTS_GLSL}
          void main() {
            vec4 w = uToWorld * vec4(vec3(vUv, texture2D(uDepth, vUv).r) * 2.0 - 1.0, 1.0);
            vec3 ray = w.xyz / w.w - uEye;
            float solid = length(ray);
            ray /= solid;
            float b = dot(ray, uSunDir);
            float apart = max(0.002, 1.0 - b * b);
            // Looking almost along them, they would add up without end.
            float deep = sqrt(max(0.12, apart));
            float sum = 0.0;
            for (int i = 0; i < SHAFTS; i++) {
              vec4 s = uShafts[i];
              vec3 from = uEye - vec3(s.x, 0.0, s.y);
              float d = dot(ray, from), e = dot(uSunDir, from);
              float t = (b * e - d) / apart;
              float up = (e - b * d) / apart;
              vec3 gap = from + ray * t - uSunDir * up;
              // Sharp where the light enters between the leaves, wider and softer below.
              float radius = s.z * max(0.4, 1.25 - 0.045 * up);
              float core = exp(-dot(gap, gap) / (radius * radius));
              // Coming towards the eye, a shaft fades slowly as it leaves the bank or a trunk.
              float thick = radius / deep;
              float y = up * uSunDir.y;
              float seen = smoothstep(0.6, 3.0, t) * smoothstep(-0.6 * thick, 2.0 * thick, solid - t) * (1.0 - smoothstep(5.5, 11.0, y)) * (1.0 - smoothstep(12.0, 26.0, up));
              float breath = 0.72 + 0.28 * sin(uTime * (0.21 + 0.03 * s.w) + s.w * 3.0);
              sum += core * seen * breath * sunThrough(vec3(s.x, 0.0, s.y)) * (0.45 + s.z) / deep;
            }
            // Seen against the sun the air shines most.
            vec3 light = blueShade(uColour, vec3(0.62, 1.0, 1.75), 6.0) * (1.0 - 0.35 * uBlue) * sum * (0.73 + max(0.0, b));
            gl_FragColor = vec4(texture2D(uScene, vUv).rgb + light, 1.0);
          }`,
      }),
    );
  }

  setMood(mood: Mood): void {
    this.uniforms.uColour.value.set(...mood.shafts);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms.uScene.value = readBuffer.texture;
    this.depth = readBuffer.depthTexture;
    this.uniforms.uDepth.value = this.depth;
    this.uniforms.uEye.value.setFromMatrixPosition(this.camera.matrixWorld);
    this.uniforms.uToWorld.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

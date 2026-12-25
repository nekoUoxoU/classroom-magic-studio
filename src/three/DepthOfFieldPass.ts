import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

export const MAX_FOCUS_FLAMES = 4;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Lens blur amount at a pixel, shared by both shaders: 0 in focus, 1 = the largest blur. */
const COC_GLSL = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform highp sampler2D tDepth;
  uniform float uNear;
  uniform float uFar;
  uniform float uFocus;
  uniform float uAspect;
  // Candle flames write no depth: (uv.xy, radius in frame heights, distance), w = 0 unused.
  uniform vec4 uFlames[${MAX_FOCUS_FLAMES}];

  float sceneDistance(vec2 uv) {
    float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
    float d = 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
    for (int i = 0; i < ${MAX_FOCUS_FLAMES}; i++) {
      vec4 f = uFlames[i];
      if (f.w <= 0.0 || f.w > d) continue;
      vec2 q = (uv - f.xy) * vec2(uAspect * 2.8, 1.0); // tall and narrow, like a flame
      float r = length(q) / f.z;
      if (r >= 1.0) continue;
      // Only the bright flame itself: the background showing around it stays blurred.
      vec3 c = texture2D(tDiffuse, uv).rgb;
      float flame = smoothstep(0.75, 1.1, max(c.r, c.g)) * (1.0 - smoothstep(0.7, 1.0, r));
      d = mix(d, f.w, flame);
    }
    return d;
  }
  float circleOfConfusion(float d) {
    // The small dead zone keeps the whole subject sharp, not just one plane.
    // Like a real lens, focusing further away deepens the sharp range.
    float blur = max(0.0, abs(1.0 - uFocus / d) * 1.12 - 0.12);
    return clamp(blur * min(1.0, 1.5 / uFocus), 0.0, 1.0);
  }
`;

/**
 * Depth of field on the HDR image. The blur is gathered at half resolution (it is soft
 * anyway) and mixed into the untouched full-resolution image, so what is in focus loses
 * no detail.
 */
export class DepthOfFieldPass extends Pass {
  /** Largest blur radius, as a fraction of the frame height. */
  public maxRadius = 0;
  private readonly halfRT = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  private readonly shared: Record<string, THREE.IUniform>;
  private readonly blurMaterial: THREE.ShaderMaterial;
  private readonly mixMaterial: THREE.ShaderMaterial;
  private readonly blurQuad: FullScreenQuad;
  private readonly mixQuad: FullScreenQuad;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly getDepth: () => THREE.DepthTexture,
  ) {
    super();
    this.shared = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uNear: { value: 0.05 },
      uFar: { value: 100 },
      uFocus: { value: 2 },
      uAspect: { value: 1 },
      uRadius: { value: 0 },
      uFlames: { value: Array.from({ length: MAX_FOCUS_FLAMES }, () => new THREE.Vector4()) },
    };
    this.blurMaterial = new THREE.ShaderMaterial({
      uniforms: this.shared,
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uRadius;
        ${COC_GLSL}
        void main() {
          float d0 = sceneDistance(vUv);
          float c0 = circleOfConfusion(d0);
          vec3 sum = texture2D(tDiffuse, vUv).rgb;
          float weight = 1.0;
          float spread = c0;
          for (int i = 0; i < 48; i++) {
            float r = sqrt((float(i) + 0.5) / 48.0);
            float a = float(i) * 2.39996323;
            vec2 uv = vUv + vec2(cos(a) / uAspect, sin(a)) * r * uRadius;
            float d = sceneDistance(uv);
            float c = circleOfConfusion(d);
            // Things behind the pixel must not bleed over it; things in front may.
            if (d > d0) c = min(c, c0);
            float w = smoothstep(r - 0.12, r + 0.12, c);
            vec3 s = texture2D(tDiffuse, uv).rgb;
            sum += min(s, vec3(6.0)) * w;
            weight += w;
            if (d < d0) spread = max(spread, w * c);
          }
          gl_FragColor = vec4(sum / weight, spread);
        }
      `,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.mixMaterial = new THREE.ShaderMaterial({
      uniforms: { ...this.shared, tBlur: { value: this.halfRT.texture }, uHalfPixels: { value: 1 } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tBlur;
        uniform float uHalfPixels;
        ${COC_GLSL}
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          vec4 blurred = texture2D(tBlur, vUv);
          float own = circleOfConfusion(sceneDistance(vUv));
          float c = max(own, blurred.a * 0.9) * uHalfPixels;
          gl_FragColor = vec4(mix(base.rgb, blurred.rgb, smoothstep(0.4, 1.6, c)), base.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.blurQuad = new FullScreenQuad(this.blurMaterial);
    this.mixQuad = new FullScreenQuad(this.mixMaterial);
  }

  public setFocus(distance: number, flames: readonly THREE.Vector4[]): void {
    this.shared.uFocus.value = Math.max(0.1, distance);
    const target = this.shared.uFlames.value as THREE.Vector4[];
    target.forEach((v, i) => (flames[i] ? v.copy(flames[i]) : v.set(0, 0, 0, 0)));
  }

  public override setSize(width: number, height: number): void {
    this.halfRT.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const u = this.shared;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = this.getDepth();
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;
    u.uAspect.value = this.camera.aspect;
    u.uRadius.value = this.maxRadius;
    this.mixMaterial.uniforms.uHalfPixels.value = this.maxRadius * this.halfRT.height;
    renderer.setRenderTarget(this.halfRT);
    this.blurQuad.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.mixQuad.render(renderer);
  }

  public override dispose(): void {
    this.halfRT.dispose();
    this.blurMaterial.dispose();
    this.mixMaterial.dispose();
    this.blurQuad.dispose();
    this.mixQuad.dispose();
  }
}

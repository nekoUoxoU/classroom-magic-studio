import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { createFlameMaskMaterial } from './candleFlameBuilder';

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
  // Candle flames write no depth, so they come separately: (coverage, coverage x distance).
  uniform sampler2D tFlames;

  float sceneDistance(vec2 uv) {
    float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
    float d = 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
    vec2 flame = texture2D(tFlames, uv).rg;
    if (flame.r > 0.05) {
      // Its thin edge and tip belong to the flame too, or they would blur into the background
      float flameDistance = flame.g / flame.r;
      if (flameDistance < d) d = mix(d, flameDistance, smoothstep(0.05, 0.25, flame.r));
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
  private readonly flameRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private readonly flameScene = new THREE.Scene();
  private flames: { source: THREE.Mesh; mask: THREE.Mesh }[] = [];
  /** Draws on the finished image what the lens must not blur. */
  public afterBlur:
    | ((renderer: THREE.WebGLRenderer, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null) => void)
    | null = null;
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
      tFlames: { value: this.flameRT.texture },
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

  public setFocus(distance: number): void {
    this.shared.uFocus.value = Math.max(0.1, distance);
  }

  /** The candle flames (outer flame meshes), blurred by their own distance. */
  public setFlames(flames: readonly THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]): void {
    this.clearFlames();
    this.flameScene.matrixWorldAutoUpdate = false;
    this.flames = flames.map((source) => {
      const mask = new THREE.Mesh(source.geometry, createFlameMaskMaterial(source.material));
      mask.frustumCulled = false; // the shader bends it
      this.flameScene.add(mask);
      return { source, mask };
    });
  }

  private clearFlames(): void {
    for (const { mask } of this.flames) (mask.material as THREE.Material).dispose();
    this.flameScene.clear();
    this.flames = [];
  }

  private renderFlames(renderer: THREE.WebGLRenderer): void {
    for (const { source, mask } of this.flames) {
      mask.matrixWorld.copy(source.matrixWorld);
      mask.visible = true;
      for (let o: THREE.Object3D | null = source; o; o = o.parent) mask.visible &&= o.visible;
    }
    const clearColor = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.flameRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.flameScene, this.camera);
    renderer.setClearColor(clearColor, clearAlpha);
  }

  public override setSize(width: number, height: number): void {
    this.halfRT.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
    this.flameRT.setSize(width, height);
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
    this.renderFlames(renderer);
    renderer.setRenderTarget(this.halfRT);
    this.blurQuad.render(renderer);
    const target = this.renderToScreen ? null : writeBuffer;
    renderer.setRenderTarget(target);
    this.mixQuad.render(renderer);
    this.afterBlur?.(renderer, this.camera, target);
  }

  public override dispose(): void {
    this.clearFlames();
    this.flameRT.dispose();
    this.halfRT.dispose();
    this.blurMaterial.dispose();
    this.mixMaterial.dispose();
    this.blurQuad.dispose();
    this.mixQuad.dispose();
  }
}

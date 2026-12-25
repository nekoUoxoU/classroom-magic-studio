import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { installCurtainAoDeformation } from './curtainAoNormalPass';
import { withSmallPropReach } from './smallPropAo';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { QUALITY_CONFIGS } from '../studio/lighting';
import type { LightingSettings } from '../studio/types';

/**
 * Renders the 3D scene into a dedicated beauty target with its own DepthTexture,
 * then copies the color buffer into the composer pipeline. Keeping sceneDepthTexture
 * isolated from composer.renderTarget1/2 prevents WebGL2 framebuffer feedback loops.
 */
class SceneBeautyPass extends Pass {
  public readonly beautyRT: THREE.WebGLRenderTarget;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly copyMaterial: THREE.ShaderMaterial;
  private readonly copyQuad: FullScreenQuad;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = false;

    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    this.beautyRT = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture,
    });

    this.copyMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms),
      vertexShader: CopyShader.vertexShader,
      fragmentShader: CopyShader.fragmentShader,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.copyQuad = new FullScreenQuad(this.copyMaterial);
  }

  public get depthTexture(): THREE.DepthTexture {
    return this.beautyRT.depthTexture as THREE.DepthTexture;
  }

  public override setSize(width: number, height: number): void {
    this.beautyRT.setSize(width, height);
  }

  /**
   * Prepares the shaders of everything in the scene, hidden objects included. Shaders differ
   * by render target (tone mapping, colour space), so this must use the one frames draw into.
   */
  public compile(renderer: THREE.WebGLRenderer): void {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.beautyRT);
    renderer.compile(this.scene, this.camera);
    renderer.setRenderTarget(previous);
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.beautyRT);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = oldAutoClear;

    this.copyMaterial.uniforms.tDiffuse.value = this.beautyRT.texture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this.copyQuad.render(renderer);
    } else {
      renderer.setRenderTarget(readBuffer);
      this.copyQuad.render(renderer);
    }
  }

  public override dispose(): void {
    this.beautyRT.depthTexture?.dispose();
    this.beautyRT.dispose();
    this.copyMaterial.dispose();
    this.copyQuad.dispose();
  }
}

/**
 * Subclasses Three.js GTAOPass so sky dome, window glass, contact shadow discs,
 * and additive candle flames do not pollute the depth/normal buffer.
 */
class SafeGTAOPass extends GTAOPass {
  /** AO is computed at this fraction of the frame size (0.5 = half resolution). */
  private resolutionScale = 1;
  private fullWidth = 1;
  private fullHeight = 1;

  public override setSize(width: number, height: number): void {
    this.fullWidth = width;
    this.fullHeight = height;
    super.setSize(
      Math.max(1, Math.round(width * this.resolutionScale)),
      Math.max(1, Math.round(height * this.resolutionScale)),
    );
  }

  /**
   * Half / full resolution AO. The denoise radius is in AO pixels, so it is halved too, to
   * keep the same blur on screen (no extra softening).
   */
  public setResolutionScale(scale: number): void {
    if (scale === this.resolutionScale) return;
    this.resolutionScale = scale;
    this.pdMaterial.uniforms.radius.value = 8 * scale;
    this.setSize(this.fullWidth, this.fullHeight);
  }

  public _overrideVisibility(): void {
    const cache = (this as unknown as { _visibilityCache: THREE.Object3D[] })
      ._visibilityCache;
    this.scene.traverse((obj: THREE.Object3D) => {
      if (!obj.visible) return;
      const asAny = obj as THREE.Object3D & {
        isPoints?: boolean;
        isLine?: boolean;
        isLine2?: boolean;
        isSprite?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      let shouldHide =
        Boolean(asAny.isPoints || asAny.isLine || asAny.isLine2 || asAny.isSprite) ||
        obj.userData.excludeFromAO === true;

      if (!shouldHide && asAny.material) {
        const mats = Array.isArray(asAny.material) ? asAny.material : [asAny.material];
        shouldHide = mats.some((m) => m && m.transparent && m.depthWrite === false);
      }

      if (shouldHide) {
        obj.visible = false;
        cache.push(obj);
      }
    });
  }
}

class VolumetricScatteringPass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly fsQuad: FullScreenQuad;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly beautyPass: SceneBeautyPass;
  private readonly sunLight: THREE.DirectionalLight;
  private useShadowDefine = false;

  public volumetricIntensity = 0.9;
  public volumetricDensity = 1.0;
  public volumetricColor = new THREE.Color('#ff9c54');
  public steps = 20;
  public elapsedSec = 0;
  public sunDir = new THREE.Vector3(-1, 0.25, 0).normalize();
  public shadowsActive = true;
  /** Light shafts are computed at this fraction of the frame size, then added on top. */
  private resolutionScale = 1;
  private fullWidth = 1;
  private fullHeight = 1;
  private readonly scatterRT: THREE.WebGLRenderTarget;
  private readonly compositeMaterial: THREE.ShaderMaterial;
  private readonly compositeQuad: FullScreenQuad;

  constructor(
    camera: THREE.PerspectiveCamera,
    beautyPass: SceneBeautyPass,
    sunLight: THREE.DirectionalLight,
  ) {
    super();
    this.camera = camera;
    this.beautyPass = beautyPass;
    this.sunLight = sunLight;
    this.needsSwap = true;

    this.material = new THREE.ShaderMaterial({
      defines: {},
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tSunShadowDepth: { value: null },
        uSunShadowMatrix: { value: new THREE.Matrix4() },
        uCameraProjInv: { value: new THREE.Matrix4() },
        uCameraMatrixWorld: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(-1, 0.25, 0).normalize() },
        uVolColor: { value: new THREE.Color('#ff9c54') },
        uVolIntensity: { value: 0.9 },
        uVolDensity: { value: 1.0 },
        uSteps: { value: 20.0 },
        uTime: { value: 0.0 },
        uScatterOnly: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform highp sampler2D tDepth;
        #ifdef USE_SHADOW_MASK
          uniform sampler2DShadow tSunShadowDepth;
        #endif
        uniform mat4 uSunShadowMatrix;
        uniform mat4 uCameraProjInv;
        uniform mat4 uCameraMatrixWorld;
        uniform vec3 uCameraPos;
        uniform vec3 uSunDir;
        uniform vec3 uVolColor;
        uniform float uVolIntensity;
        uniform float uVolDensity;
        uniform float uSteps;
        uniform float uTime;
        // 1: write only the shafts (low-resolution target); 0: base + shafts in one go.
        uniform float uScatterOnly;

        float interleavedGradientNoise(vec2 pos) {
          return fract(52.9829189 * fract(dot(pos, vec2(0.06711056, 0.00583715))));
        }

        vec2 intersectBox(vec3 ro, vec3 rd, vec3 boxMin, vec3 boxMax) {
          vec3 invRd = 1.0 / (rd + sign(rd) * 1e-6 + vec3(1e-7));
          vec3 t0 = (boxMin - ro) * invRd;
          vec3 t1 = (boxMax - ro) * invRd;
          vec3 tMin = min(t0, t1);
          vec3 tMax = max(t0, t1);
          float nearT = max(max(tMin.x, tMin.y), tMin.z);
          float farT = min(min(tMax.x, tMax.y), tMax.z);
          return vec2(nearT, farT);
        }

        float henyeyGreenstein(float cosTheta, float g) {
          float g2 = g * g;
          float denom = max(0.05, 1.0 + g2 - 2.0 * g * cosTheta);
          return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
        }

        void main() {
          vec4 base = uScatterOnly > 0.5 ? vec4(0.0) : texture2D(tDiffuse, vUv);
          if (uVolIntensity <= 0.001) {
            gl_FragColor = base;
            return;
          }

          float rawDepth = texture2D(tDepth, vUv).x;
          vec4 clipFar = vec4(
            vUv * 2.0 - 1.0,
            rawDepth >= 0.9999 ? 1.0 : (rawDepth * 2.0 - 1.0),
            1.0
          );

          vec4 viewPos = uCameraProjInv * clipFar;
          viewPos /= viewPos.w;
          vec3 worldEnd = (uCameraMatrixWorld * vec4(viewPos.xyz, 1.0)).xyz;

          vec3 rayVec = worldEnd - uCameraPos;
          float sceneDist = rawDepth >= 0.9999 ? 13.5 : min(13.5, length(rayVec));
          vec3 rayDir = normalize(rayVec);

          vec2 boxHit = intersectBox(
            uCameraPos,
            rayDir,
            vec3(-4.98, 0.02, -6.45),
            vec3(4.92, 3.22, 6.45)
          );

          float tStart = max(0.05, boxHit.x);
          float tStop = min(sceneDist, boxHit.y);
          if (tStop <= tStart) {
            gl_FragColor = base;
            return;
          }


          float cosTheta = dot(rayDir, normalize(uSunDir));
          float phase = 0.11 + henyeyGreenstein(cosTheta, 0.62) * 1.85;
          float jitter = interleavedGradientNoise(gl_FragCoord.xy);

          float accum = 0.0;
          int maxSteps = int(uSteps);
          for (int i = 0; i < 32; i++) {
            if (i >= maxSteps) break;
            float frac = (float(i) + jitter) / uSteps;
            float d = mix(tStart, tStop, frac);
            vec3 p = uCameraPos + rayDir * d;

            float lit = 0.0;
            #ifdef USE_SHADOW_MASK
              vec4 sc = uSunShadowMatrix * vec4(p, 1.0);
              sc.xyz /= sc.w;
              if (sc.x >= 0.0 && sc.x <= 1.0 && sc.y >= 0.0 && sc.y <= 1.0 && sc.z >= 0.0 && sc.z <= 1.0) {
                lit = texture(tSunShadowDepth, vec3(sc.xy, sc.z - 0.0016));
              }
            #else
              float inWinY = smoothstep(0.92, 1.05, p.y) * (1.0 - smoothstep(2.55, 2.7, p.y));
              float bayMod = max(0.0, cos((p.z / 2.30) * 3.14159));
              lit = inWinY * bayMod * 0.55;
            #endif

            float distFromWindow = max(0.0, p.x + 4.9);
            float atten = exp(-distFromWindow * 0.18 * (0.55 + 0.45 * uVolDensity));
            float haze = 0.88 + 0.12 * sin(p.z * 1.45 + uTime * 0.22) * cos(p.y * 1.75 - uTime * 0.16);
            accum += lit * atten * haze;
          }

          float pathWeight = clamp((tStop - tStart) * 0.15, 0.0, 0.92);
          float scatter = (accum / uSteps) * pathWeight * phase * uVolIntensity * (0.5 + 0.45 * uVolDensity);
          scatter = scatter / (1.0 + scatter * 0.85);

          gl_FragColor = vec4(base.rgb + uVolColor * scatter, uScatterOnly > 0.5 ? 1.0 : base.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.material);

    this.scatterRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
    });
    // Adds the (bilinearly upscaled) shafts to the full-resolution image.
    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tScatter: { value: null } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform sampler2D tScatter;
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          gl_FragColor = vec4(base.rgb + texture2D(tScatter, vUv).rgb, base.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.compositeQuad = new FullScreenQuad(this.compositeMaterial);
  }

  public override setSize(width: number, height: number): void {
    this.fullWidth = width;
    this.fullHeight = height;
    this.scatterRT.setSize(
      Math.max(1, Math.round(width * this.resolutionScale)),
      Math.max(1, Math.round(height * this.resolutionScale)),
    );
  }

  public setResolutionScale(scale: number): void {
    if (scale === this.resolutionScale) return;
    this.resolutionScale = scale;
    this.setSize(this.fullWidth, this.fullHeight);
  }

  public override dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
    this.scatterRT.dispose();
    this.compositeMaterial.dispose();
    this.compositeQuad.dispose();
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = this.beautyPass.depthTexture;

    const shadowDepth = this.shadowsActive
      ? (this.sunLight.shadow.map?.depthTexture as THREE.DepthTexture | null)
      : null;

    const wantsShadowDefine = Boolean(shadowDepth);
    if (wantsShadowDefine !== this.useShadowDefine) {
      this.useShadowDefine = wantsShadowDefine;
      if (wantsShadowDefine) {
        this.material.defines.USE_SHADOW_MASK = 1;
      } else {
        delete this.material.defines.USE_SHADOW_MASK;
      }
      this.material.needsUpdate = true;
    }

    if (shadowDepth) {
      u.tSunShadowDepth.value = shadowDepth;
      u.uSunShadowMatrix.value.copy(this.sunLight.shadow.matrix);
    } else {
      u.tSunShadowDepth.value = null;
    }

    u.uCameraProjInv.value.copy(this.camera.projectionMatrixInverse);
    u.uCameraMatrixWorld.value.copy(this.camera.matrixWorld);
    u.uCameraPos.value.copy(this.camera.position);
    u.uSunDir.value.copy(this.sunDir);
    u.uVolColor.value.copy(this.volumetricColor);
    u.uVolIntensity.value = this.volumetricIntensity;
    u.uVolDensity.value = this.volumetricDensity;
    u.uSteps.value = this.steps;
    u.uTime.value = this.elapsedSec;

    if (this.resolutionScale < 1) {
      // Shafts alone at low resolution, then added to the full-resolution image.
      u.uScatterOnly.value = 1;
      renderer.setRenderTarget(this.scatterRT);
      this.fsQuad.render(renderer);
      u.uScatterOnly.value = 0;
      this.compositeMaterial.uniforms.tDiffuse.value = readBuffer.texture;
      this.compositeMaterial.uniforms.tScatter.value = this.scatterRT.texture;
      if (this.renderToScreen) {
        renderer.setRenderTarget(null);
      } else {
        renderer.setRenderTarget(writeBuffer);
        if (this.clear) renderer.clear();
      }
      this.compositeQuad.render(renderer);
      return;
    }

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this.fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
      this.fsQuad.render(renderer);
    }
  }
}

const ColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.06 },
    uColorTone: { value: 0.08 },
    uVignette: { value: 0.09 },
    uRedTint: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uColorTone;
    uniform float uVignette;
    uniform float uRedTint;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

      vec3 toneShift = uColorTone >= 0.0
        ? vec3(0.11, 0.02, -0.10) * uColorTone
        : vec3(-0.09, -0.01, 0.11) * (-uColorTone);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float midWeight = 0.35 + 0.65 * (1.0 - abs(lum * 2.0 - 1.0));
      col = clamp(col + toneShift * midWeight, 0.0, 1.0);

      // 魔界: pull the whole frame towards a dark, blood-red monochrome (0 = off, exactly as before)
      if (uRedTint > 0.0) {
        float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
        // Deep, dark blood red (little green/blue) ...
        vec3 red = clamp(vec3(l2 * 1.3 + col.r * 0.15, l2 * 0.24, l2 * 0.19), 0.0, 1.0);
        // ... but bright highlights (sparks, flame, flashes, moon rim) keep their own colour.
        float keep = smoothstep(0.55, 0.95, max(max(col.r, col.g), col.b));
        col = mix(col, red, clamp(uRedTint, 0.0, 1.0) * (1.0 - keep));
      }

      float d = distance(vUv, vec2(0.5));
      float vig = 1.0 - smoothstep(0.42, 0.92, d) * uVignette;
      col *= vig;

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

/**
 * Camera filter ①: multiply with black towards the edges, applied to the HDR image before
 * bloom. Bright light (candle flames and what they light strongly) is protected by
 * `uFilterPierce`, and bloom then spreads it over the darkened edge, so candle light seems
 * to shine through the filter.
 */
const CameraFilterShader = {
  uniforms: {
    tDiffuse: { value: null },
    uFilterOpacity: { value: 0.0 },
    uFilterRadius: { value: 0.45 },
    uFilterSoft: { value: 0.7 },
    uFilterRound: { value: 0.0 },
    uFilterPierce: { value: 0.8 },
    uViewAspect: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uFilterOpacity;
    uniform float uFilterRadius;
    uniform float uFilterSoft;
    uniform float uFilterRound;
    uniform float uFilterPierce;
    uniform float uViewAspect;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;
      vec2 fp = (vUv - 0.5) * 2.0;
      fp.x *= mix(1.0, uViewAspect, uFilterRound);
      float fm = smoothstep(uFilterRadius, uFilterRadius + uFilterSoft, length(fp));
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float keep = uFilterPierce * smoothstep(0.7, 2.6, lum);
      col *= 1.0 - uFilterOpacity * fm * (1.0 - keep);
      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

export class PostProcessPipeline {
  private readonly composer: EffectComposer;
  private readonly beautyPass: SceneBeautyPass;
  private readonly gtaoPass: SafeGTAOPass;
  private readonly volumetricPass: VolumetricScatteringPass;
  private readonly filterPass: ShaderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;
  private readonly gradingPass: ShaderPass;

  private readonly viewCamera: THREE.PerspectiveCamera;
  private cameraFilter = { opacity: 0, radius: 0.45, softness: 0.7, circle: false, pierce: 0.8 };
  /** Multiplier on the light-shaft strength (curtain gap light); 1 = as set. */
  public volumetricBoost = 1;
  private lastAoRadius = -1;
  private lastAoSamples = -1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sunLight: THREE.DirectionalLight,
    width: number,
    height: number,
  ) {
    const pixelRatio = renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(width * pixelRatio));
    const rtH = Math.max(1, Math.floor(height * pixelRatio));

    this.viewCamera = camera;
    const composerRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
    });
    this.composer = new EffectComposer(renderer, composerRT);

    this.beautyPass = new SceneBeautyPass(scene, camera, rtW, rtH);
    this.composer.addPass(this.beautyPass);

    this.gtaoPass = new SafeGTAOPass(scene, camera, rtW, rtH);
    // Wind-swayed curtains enter the AO depth/normal buffer with their deformed shape
    installCurtainAoDeformation(this.gtaoPass);
    this.gtaoPass.gtaoMaterial.fragmentShader = withSmallPropReach(this.gtaoPass.gtaoMaterial.fragmentShader);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.95;
    this.composer.addPass(this.gtaoPass);

    this.volumetricPass = new VolumetricScatteringPass(
      camera,
      this.beautyPass,
      sunLight,
    );
    this.composer.addPass(this.volumetricPass);

    this.filterPass = new ShaderPass(CameraFilterShader);
    this.filterPass.enabled = false;
    this.composer.addPass(this.filterPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(rtW, rtH),
      0.22,
      0.38,
      1.24,
    );
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.gradingPass = new ShaderPass(ColorGradingShader);
    this.composer.addPass(this.gradingPass);
  }

  /**
   * Light-weight mode: AO and light shafts at half resolution (both are soft, low-frequency
   * effects; bloom and everything else stay at full resolution).
   */
  public setHalfResolutionEffects(on: boolean): void {
    const scale = on ? 0.5 : 1;
    this.gtaoPass.setResolutionScale(scale);
    this.volumetricPass.setResolutionScale(scale);
  }

  /** Camera filter ① (edge vignette); applied with the next syncSettings. */
  /** 魔界 room tint (0 = none). Applied in the final grading pass, i.e. the live view and snapshots. */
  public setRedTint(amount: number): void {
    this.gradingPass.uniforms.uRedTint.value = Math.max(0, Math.min(1, amount));
  }

  public setCameraFilter(filter: {
    opacity: number;
    radius: number;
    softness: number;
    circle: boolean;
    pierce: number;
  }): void {
    this.cameraFilter = filter;
  }

  public syncSettings(
    lighting: LightingSettings,
    sunDir: THREE.Vector3,
    elapsedSec: number,
    shadowsActive: boolean,
  ): void {
    const qCfg = QUALITY_CONFIGS[lighting.qualityPreset] ?? QUALITY_CONFIGS.HIGH;

    this.gtaoPass.enabled = lighting.aoEnabled;
    this.gtaoPass.blendIntensity = lighting.aoIntensity;
    if (
      Math.abs(this.lastAoRadius - lighting.aoRadius) > 0.005 ||
      this.lastAoSamples !== qCfg.aoSamples
    ) {
      this.lastAoRadius = lighting.aoRadius;
      this.lastAoSamples = qCfg.aoSamples;
      this.gtaoPass.updateGtaoMaterial({
        radius: lighting.aoRadius,
        samples: qCfg.aoSamples,
        scale: 1.05,
        thickness: 1.0,
        distanceExponent: 1.15,
        distanceFallOff: 0.9,
      });
    }

    this.volumetricPass.enabled =
      lighting.volumetricEnabled && lighting.volumetricIntensity > 0.005;
    // Gap light: closed blackout curtains strengthen the shafts a little (capped, never blown out)
    this.volumetricPass.volumetricIntensity = Math.min(2.4, lighting.volumetricIntensity * this.volumetricBoost);
    this.volumetricPass.volumetricDensity = lighting.volumetricDensity;
    this.volumetricPass.volumetricColor.set(lighting.volumetricColor);
    this.volumetricPass.steps = qCfg.volumetricSteps;
    this.volumetricPass.sunDir.copy(sunDir);
    this.volumetricPass.elapsedSec = elapsedSec;
    this.volumetricPass.shadowsActive = shadowsActive;

    // 3. Selective HDR Bloom
    this.bloomPass.enabled =
      lighting.bloomEnabled && lighting.bloomStrength > 0.005;
    this.bloomPass.strength = lighting.bloomStrength;
    this.bloomPass.radius = 0.38;
    this.bloomPass.threshold = 1.24;

    this.outputPass.enabled = true;
    this.gradingPass.enabled = true;
    this.gradingPass.uniforms.uContrast.value = lighting.contrast;
    this.gradingPass.uniforms.uColorTone.value = lighting.colorTone;
    const filter = this.cameraFilter;
    const fu = this.filterPass.uniforms;
    this.filterPass.enabled = filter.opacity > 0;
    fu.uFilterOpacity.value = filter.opacity;
    fu.uFilterRadius.value = filter.radius;
    fu.uFilterSoft.value = filter.softness;
    fu.uFilterRound.value = filter.circle ? 1 : 0;
    fu.uFilterPierce.value = filter.pierce;
    fu.uViewAspect.value = this.viewCamera.aspect;
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  /**
   * Bloom spreads by a fixed number of its own pixels, so a recording that is much larger than
   * the screen would glow less. Computing it at screen size keeps the glow as in the preview.
   */
  public setBloomSize(width: number, height: number): void {
    this.bloomPass.setSize(width, height);
  }

  /** Prepares all scene shaders ahead of the first frame. */
  public compileScene(): void {
    this.beautyPass.compile(this.composer.renderer);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.beautyPass.dispose();
    this.gtaoPass.dispose();
    this.volumetricPass.dispose();
    this.filterPass.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.gradingPass.dispose();
    this.composer.dispose();
  }
}

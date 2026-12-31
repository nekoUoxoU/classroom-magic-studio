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
import { NEUTRAL_LOOK, type CinemaCamera, type CinematicLook } from '../studio/cinematic';
import type { LightingSettings } from '../studio/types';
import { DepthOfFieldPass } from './DepthOfFieldPass';
import { FlameMask } from './FlameMask';
import type { VolumetricRig } from './VolumetricRig';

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
  /** Left out of the scene image, because it is drawn later. */
  public skipped: THREE.Object3D | null = null;
  public readonly flameMask = new FlameMask();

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
    this.flameMask.setSize(width, height);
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
    const skipped = this.skipped?.visible ? this.skipped : null;
    if (skipped) skipped.visible = false;
    renderer.render(this.scene, this.camera);
    if (skipped) skipped.visible = true;
    this.flameMask.render(renderer, this.camera);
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
    this.flameMask.dispose();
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

  /**
   * AO is multiplied onto the finished image, where a flame already stands in front of the
   * corner that is shaded: without this the flame turned dim and greenish there.
   */
  public keepOffFlames(flames: THREE.Texture, depth: THREE.DepthTexture, camera: THREE.PerspectiveCamera): void {
    Object.assign(this.blendMaterial.uniforms, {
      tFlames: { value: flames },
      tSceneDepth: { value: depth },
      uDepthRange: { value: new THREE.Vector2(camera.near, camera.far) },
    });
    this.blendMaterial.fragmentShader = /* glsl */ `
      uniform float intensity;
      uniform sampler2D tDiffuse;
      uniform sampler2D tFlames;
      uniform highp sampler2D tSceneDepth;
      uniform vec2 uDepthRange;
      varying vec2 vUv;
      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        float shade = intensity;
        vec2 flame = texture2D(tFlames, vUv).rg; // coverage, coverage x distance
        if (flame.r > 0.0) {
          float z = texture2D(tSceneDepth, vUv).x * 2.0 - 1.0;
          float behind = 2.0 * uDepthRange.x * uDepthRange.y
            / (uDepthRange.y + uDepthRange.x - z * (uDepthRange.y - uDepthRange.x));
          if (flame.g < behind * flame.r) shade *= 1.0 - smoothstep(0.0, 0.5, flame.r);
        }
        gl_FragColor = vec4(mix(vec3(1.0), texel.rgb, shade), texel.a);
      }
    `;
  }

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

/** Rolls off reflections above the knee (glossy desks facing a low sun) before bloom. */
const HIGHLIGHT_KNEE_GLSL = /* glsl */ `
  vec4 rollOffHighlights(vec4 tex, float knee) {
    float peak = max(max(tex.r, tex.g), tex.b);
    if (knee <= 0.0 || peak <= knee) return tex;
    float over = peak - knee;
    return vec4(tex.rgb * ((knee + over / (1.0 + over * 1.1)) / peak), tex.a);
  }
`;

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
  public look: CinematicLook = NEUTRAL_LOOK;
  /** Leaves in front of the sun (LeafShadowCanopy.mask); null = none. */
  public leafMask: THREE.Texture | null = null;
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
        uPhase: { value: new THREE.Vector3(0.11, 1.85, 0.62) },
        uShaftGain: { value: 1.0 },
        uShaftFalloff: { value: 1.0 },
        uShaftRays: { value: 0.0 },
        uShaftAway: { value: 1.0 },
        uKnee: { value: 0.0 },
        tLeafMask: { value: null },
        uLeafMask: { value: 0.0 },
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
          uniform sampler2D tLeafMask;
          uniform float uLeafMask;

          // Even average of one cell of the curtains' 4x4-texel shadow pattern. Snapped to a
          // texel corner, each filtered lookup is the exact mean of 2x2 texels.
          float sunCellAverage(vec3 coord) {
            vec2 texel = 1.0 / vec2(textureSize(tSunShadowDepth, 0));
            vec2 corner = floor(coord.xy / texel + 0.5) * texel;
            return 0.25 * (
              texture(tSunShadowDepth, vec3(corner + texel * vec2(-1.0, -1.0), coord.z)) +
              texture(tSunShadowDepth, vec3(corner + texel * vec2(1.0, -1.0), coord.z)) +
              texture(tSunShadowDepth, vec3(corner + texel * vec2(-1.0, 1.0), coord.z)) +
              texture(tSunShadowDepth, vec3(corner + texel * vec2(1.0, 1.0), coord.z))
            );
          }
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
        // 1: write only the shafts (low-resolution target); 0: base + shafts in one go;
        // 2: write the unfinished beam level, strength and distance, for the
        // smoothing composite.
        uniform float uScatterOnly;
        // Phase function of the haze: floor, forward peak, anisotropy.
        uniform vec3 uPhase;
        uniform float uShaftGain;
        uniform float uShaftFalloff;
        uniform float uShaftRays;
        uniform float uShaftAway;
        uniform float uKnee;

        ${HIGHLIGHT_KNEE_GLSL}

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

        // Uneven light across the sun's direction, constant along it: soft parallel rays that
        // drift very slowly. Averages about 1, so the overall strength stays the same.
        float sunRays(vec3 p, vec3 across, vec3 up) {
          float a = dot(p, across);
          float b = dot(p, up);
          float w = sin(a * 9.0 + 1.7 * sin(b * 2.3 + uTime * 0.05) + uTime * 0.04)
            + 0.7 * sin(a * 16.7 - b * 3.1 + 2.0 - uTime * 0.03);
          float ray = smoothstep(-0.5, 1.3, w);
          return mix(1.0, ray * 2.4, uShaftRays);
        }

        void main() {
          vec4 base = uScatterOnly > 0.5 ? vec4(0.0) : rollOffHighlights(texture2D(tDiffuse, vUv), uKnee);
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
          float phase = (uPhase.x + henyeyGreenstein(cosTheta, uPhase.z) * uPhase.y) * uShaftGain;
          // Full towards the sun and sideways, thinning out once it is behind the viewer
          if (uShaftAway < 1.0) phase *= mix(uShaftAway, 1.0, smoothstep(-0.4, 0.15, cosTheta));
          float jitter = interleavedGradientNoise(gl_FragCoord.xy);

          vec3 sunAcross = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)) + vec3(0.0, 0.0, 1e-5));
          vec3 sunUp = cross(sunAcross, normalize(uSunDir));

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
                lit = sunCellAverage(vec3(sc.xy, sc.z - 0.0016));
                // Everything in the room is behind the leaves, so no depth is needed
                if (uLeafMask > 0.5) lit *= texture2D(tLeafMask, sc.xy).r;
              }
            #else
              float inWinY = smoothstep(0.92, 1.05, p.y) * (1.0 - smoothstep(2.55, 2.7, p.y));
              float bayMod = max(0.0, cos((p.z / 2.30) * 3.14159));
              lit = inWinY * bayMod * 0.55;
            #endif

            float distFromWindow = max(0.0, p.x + 4.9);
            float atten = exp(-distFromWindow * 0.18 * uShaftFalloff * (0.55 + 0.45 * uVolDensity));
            float haze = 0.88 + 0.12 * sin(p.z * 1.45 + uTime * 0.22) * cos(p.y * 1.75 - uTime * 0.16);
            if (uShaftRays > 0.0) lit *= sunRays(p, sunAcross, sunUp);
            accum += lit * atten * haze;
          }

          float pathWeight = clamp((tStop - tStart) * 0.15, 0.0, 0.92);
          float beam = accum / uSteps;
          float strength = pathWeight * phase * uVolIntensity * (0.5 + 0.45 * uVolDensity);
          if (uScatterOnly > 1.5) {
            // Still dithered: the composite averages it before adding contrast
            gl_FragColor = vec4(beam, strength, -viewPos.z, 1.0);
            return;
          }
          float scatter = beam * strength;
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
      uniforms: {
        tDiffuse: { value: null },
        tScatter: { value: null },
        tDepth: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uSmooth: { value: 0 },
        uShaftContrast: { value: 1 },
        uVolColor: { value: new THREE.Color() },
        uKnee: { value: 0 },
        uFloorKnee: { value: 0 },
        uViewToWorldY: { value: new THREE.Vector4() },
        uProjInv: { value: new THREE.Matrix4() },
        uShaftBlend: { value: 0 },
        uShaftOutdoors: { value: 1 },
        uDepthRange: { value: new THREE.Vector2() },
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
        uniform sampler2D tScatter;
        uniform highp sampler2D tDepth;
        uniform vec2 uTexel;
        uniform float uSmooth;
        uniform float uShaftContrast;
        uniform vec3 uVolColor;
        uniform float uKnee;
        uniform float uFloorKnee;
        uniform mat4 uProjInv;
        // Row of the camera matrix that gives the height above the floor
        uniform vec4 uViewToWorldY;
        uniform vec2 uDepthRange;
        uniform float uShaftBlend;
        uniform float uShaftOutdoors;

        ${HIGHLIGHT_KNEE_GLSL}

        float viewDistance(vec2 uv) {
          float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
          return 2.0 * uDepthRange.x * uDepthRange.y
            / (uDepthRange.y + uDepthRange.x - z * (uDepthRange.y - uDepthRange.x));
        }

        // Averages the ray-march dither away without smearing shafts across object edges.
        vec3 smoothScatter() {
          float d0 = viewDistance(vUv);
          vec2 sum = vec2(0.0);
          float weight = 0.0;
          for (int y = -2; y <= 2; y++) {
            for (int x = -2; x <= 2; x++) {
              vec2 uv = vUv + vec2(float(x), float(y)) * uTexel;
              vec3 s = texture2D(tScatter, uv).rgb;
              float w = (exp(-abs(s.z - d0) / (0.05 * d0)) + 0.002) * float((3 - abs(x)) * (3 - abs(y)));
              sum += s.xy * w;
              weight += w;
            }
          }
          vec2 beam = sum / weight;
          // Beams stand out against the haze between them; the mid level keeps its strength
          float scatter = 0.25 * pow(max(beam.x, 0.0) / 0.25, uShaftContrast) * beam.y;
          return uVolColor * (scatter / (1.0 + scatter * 0.85));
        }

        // Added as they are, shafts wash sunlit furniture out to white. Over what is already
        // bright they add less and take on its colour, and what is near stays clear of haze.
        vec3 settleOnSurface(vec3 shaft, vec3 surface, float distance) {
          float level = dot(surface, vec3(0.2126, 0.7152, 0.0722));
          float peak = max(max(surface.r, surface.g), max(surface.b, 1e-4));
          float seen = level / (level + 0.06); // dark surfaces show the haze in its own colour
          shaft *= mix(vec3(1.0), pow(surface / peak, vec3(0.8)), seen) / (1.0 + level * 2.5);
          shaft /= 1.0 + dot(shaft, vec3(0.333)) * 0.5 * seen;
          return shaft * mix(0.3, 1.0, smoothstep(1.0, 8.0, distance));
        }

        // The floor has a knee of its own (furniture feet are too small to matter)
        float kneeHere() {
          if (uFloorKnee == uKnee) return uKnee;
          vec4 view = uProjInv * vec4(vec3(vUv, texture2D(tDepth, vUv).x) * 2.0 - 1.0, 1.0);
          float height = dot(uViewToWorldY, vec4(view.xyz / view.w, 1.0));
          return abs(height) < 0.012 ? uFloorKnee : uKnee;
        }

        void main() {
          vec4 base = rollOffHighlights(texture2D(tDiffuse, vUv), kneeHere());
          vec3 scatter = uSmooth > 0.5 ? smoothScatter() : texture2D(tScatter, vUv).rgb;
          if (uShaftBlend > 0.0) {
            float distance = viewDistance(vUv);
            // The view through the windows keeps its full glare
            float indoors = 1.0 - smoothstep(10.0, 14.0, distance);
            scatter = mix(scatter, settleOnSurface(scatter, base.rgb, distance), uShaftBlend * indoors);
            scatter *= mix(uShaftOutdoors, 1.0, indoors);
          }
          gl_FragColor = vec4(base.rgb + scatter, base.a);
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
    u.uPhase.value.set(...this.look.shaftPhase);
    u.uShaftGain.value = this.look.shaftGain;
    u.uShaftFalloff.value = this.look.shaftFalloff;
    u.uShaftRays.value = this.look.shaftRays;
    u.uShaftAway.value = this.look.shaftAway;
    u.uKnee.value = this.look.highlightKnee;
    u.tLeafMask.value = this.leafMask;
    u.uLeafMask.value = this.leafMask ? 1 : 0;

    if (this.resolutionScale < 1 || this.look.shaftSmooth) {
      // Shafts alone at low resolution, then added to the full-resolution image.
      u.uScatterOnly.value = this.look.shaftSmooth ? 2 : 1;
      renderer.setRenderTarget(this.scatterRT);
      this.fsQuad.render(renderer);
      u.uScatterOnly.value = 0;
      this.compositeMaterial.uniforms.tDiffuse.value = readBuffer.texture;
      const cu = this.compositeMaterial.uniforms;
      cu.tScatter.value = this.scatterRT.texture;
      cu.tDepth.value = this.beautyPass.depthTexture;
      cu.uTexel.value.set(1 / this.scatterRT.width, 1 / this.scatterRT.height);
      cu.uSmooth.value = this.look.shaftSmooth ? 1 : 0;
      cu.uShaftContrast.value = this.look.shaftContrast;
      cu.uShaftBlend.value = this.look.shaftBlend;
      cu.uShaftOutdoors.value = this.look.shaftOutdoors;
      cu.uVolColor.value.copy(this.volumetricColor);
      cu.uKnee.value = this.look.highlightKnee;
      cu.uFloorKnee.value = this.look.floorKnee;
      cu.uProjInv.value.copy(this.camera.projectionMatrixInverse);
      const m = this.camera.matrixWorld.elements;
      cu.uViewToWorldY.value.set(m[1], m[5], m[9], m[13]);
      cu.uDepthRange.value.set(this.camera.near, this.camera.far);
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
    uShadowTint: { value: new THREE.Vector3(1, 1, 1) },
    uHighlightTint: { value: new THREE.Vector3(1, 1, 1) },
    uLookVignette: { value: 0.0 },
    uDesaturate: { value: 0.0 },
    uGrain: { value: 0.0 },
    uGrainTime: { value: 0.0 },
    uGrainSize: { value: 1.0 },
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
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uLookVignette;
    uniform float uDesaturate;
    uniform float uGrain;
    uniform float uGrainTime;
    uniform float uGrainSize;

    float grainNoise(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }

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

      float tone = dot(col, vec3(0.2126, 0.7152, 0.0722));
      if (uDesaturate > 0.0) {
        // Moonlit wood is a yellowish brown; what the candles light is much redder. Flames are as
        // yellow, but brighter. Blue, purple and green only come from magic, and already show weakly
        // where its light mixes with the orange of the candles.
        float peak = max(max(col.r, col.g), max(col.b, 0.001));
        float sat = (peak - min(min(col.r, col.g), col.b)) / peak;
        float candle = smoothstep(0.36, 0.52, (col.r - col.g) / peak);
        float flame = smoothstep(0.4, 0.6, sat) * smoothstep(0.75, 0.95, peak);
        float magic = max(
          smoothstep(0.04, 0.16, (col.b - col.g) / peak),
          smoothstep(0.08, 0.22, (col.g - max(col.r, col.b)) / peak)
        );
        float keep = max(max(candle, flame), magic) * smoothstep(0.06, 0.2, peak);
        col = mix(col, vec3(tone), uDesaturate * (1.0 - keep));
      }
      col *= mix(uShadowTint, uHighlightTint, smoothstep(0.12, 0.7, tone));
      if (uGrain > 0.0) {
        float n = grainNoise(floor(gl_FragCoord.xy / uGrainSize) + uGrainTime * vec2(17.0, 31.0)) - 0.5;
        col += n * uGrain * (1.0 - tone * 0.6);
      }

      float d = distance(vUv, vec2(0.5));
      col *= 1.0 - uLookVignette * smoothstep(0.3, 0.8, d);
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
  private readonly dofPass: DepthOfFieldPass;
  private dust: VolumetricRig | null = null;
  private readonly filterPass: ShaderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;
  private readonly gradingPass: ShaderPass;

  private readonly viewCamera: THREE.PerspectiveCamera;
  private cameraFilter = { opacity: 0, radius: 0.45, softness: 0.7, circle: false, pierce: 0.8 };
  /** Multiplier on the light-shaft strength (curtain gap light); 1 = as set. */
  public volumetricBoost = 1;
  public set leafMask(mask: THREE.Texture | null) {
    this.volumetricPass.leafMask = mask;
  }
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
    this.gtaoPass.keepOffFlames(this.beautyPass.flameMask.texture, this.beautyPass.depthTexture, camera);
    this.composer.addPass(this.gtaoPass);

    this.volumetricPass = new VolumetricScatteringPass(
      camera,
      this.beautyPass,
      sunLight,
    );
    this.composer.addPass(this.volumetricPass);

    this.dofPass = new DepthOfFieldPass(camera, () => this.beautyPass.depthTexture, this.beautyPass.flameMask);
    this.dofPass.enabled = false;
    this.composer.addPass(this.dofPass);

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

  /** What the cinema camera keeps sharp (see DepthOfFieldPass.setFocus). */
  public setFocus(distance: number): void {
    this.dofPass.setFocus(distance);
  }

  /** The dust in the light: kept out of the lens blur, which would swell it to large discs. */
  public setDust(dust: VolumetricRig): void {
    this.dust = dust;
    this.dofPass.afterBlur = (renderer, camera, target) =>
      dust.drawAfterScene(renderer, camera, target, this.beautyPass.depthTexture);
  }

  /** The candle flames, which write no depth (see FlameMask). */
  public setFlames(flames: Parameters<FlameMask['setFlames']>[0]): void {
    this.beautyPass.flameMask.setFlames(flames);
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
    look: CinematicLook,
    cinema: CinemaCamera,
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

    // The pass also rolls off highlights, so a look that needs that keeps it on without shafts
    const shaftsOn = lighting.volumetricEnabled && lighting.volumetricIntensity > 0.005;
    this.volumetricPass.enabled = shaftsOn || look.highlightKnee > 0;
    // Gap light: closed blackout curtains strengthen the shafts a little (capped, never blown out)
    this.volumetricPass.volumetricIntensity = shaftsOn
      ? Math.min(2.4, lighting.volumetricIntensity * this.volumetricBoost)
      : 0;
    this.volumetricPass.volumetricDensity = lighting.volumetricDensity;
    this.volumetricPass.volumetricColor.set(lighting.volumetricColor);
    this.volumetricPass.steps = qCfg.volumetricSteps;
    this.volumetricPass.sunDir.copy(sunDir);
    this.volumetricPass.elapsedSec = elapsedSec;
    this.volumetricPass.shadowsActive = shadowsActive;
    this.volumetricPass.look = look;

    // 2.5 Cinema camera: lens blur
    this.dofPass.enabled = cinema.enabled && cinema.blur > 0.005;
    this.beautyPass.skipped = this.dofPass.enabled ? (this.dust?.points ?? null) : null;
    this.dofPass.maxRadius = cinema.blur * 0.036;

    // 3. Selective HDR Bloom
    const glow = cinema.enabled ? cinema.glow : 0;
    this.bloomPass.strength =
      (lighting.bloomEnabled ? lighting.bloomStrength * look.bloomGain : 0) + glow * 0.5;
    this.bloomPass.enabled = this.bloomPass.strength > 0.005;
    this.bloomPass.radius = 0.38 + glow * 0.4;
    this.bloomPass.threshold = 1.24 - glow * 0.4;
    // Film halation: the wider the glow, the warmer
    this.bloomPass.bloomTintColors.forEach((tint, i) => {
      const warm = Math.min(1, glow * 2) * (i / 4);
      tint.set(1, 1 - 0.3 * warm, 1 - 0.55 * warm);
    });

    this.outputPass.enabled = true;
    this.gradingPass.enabled = true;
    this.gradingPass.uniforms.uContrast.value = lighting.contrast;
    this.gradingPass.uniforms.uColorTone.value = lighting.colorTone;
    const gu = this.gradingPass.uniforms;
    gu.uShadowTint.value.set(...look.shadowTint);
    gu.uHighlightTint.value.set(...look.highlightTint);
    gu.uDesaturate.value = look.desaturate;
    gu.uLookVignette.value = Math.min(0.6, look.vignette + (cinema.enabled ? 0.18 : 0));
    gu.uGrain.value = cinema.enabled ? cinema.grain * 0.11 : 0;
    gu.uGrainTime.value = Math.floor(elapsedSec * 24) % 240;
    gu.uGrainSize.value = Math.max(1, this.composer.readBuffer.height / 1080);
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
    this.dofPass.dispose();
    this.filterPass.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.gradingPass.dispose();
    this.composer.dispose();
  }
}

import * as THREE from 'three';

const MAX_DUST_COUNT = 680;

function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class VolumetricRig {
  public readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private useShadowDefine = false;

  constructor(dustSpriteMap: THREE.Texture) {
    const rand = seededRand(884422);
    const positions = new Float32Array(MAX_DUST_COUNT * 3);
    const seeds = new Float32Array(MAX_DUST_COUNT * 3); // phase, size, speed

    for (let i = 0; i < MAX_DUST_COUNT; i++) {
      // Bias slightly toward window-side half (x in [-4.05..3.8]) where sunlight pours in
      const bias = Math.pow(rand(), 1.35);
      positions[i * 3] = -4.05 + bias * 7.85;
      positions[i * 3 + 1] = 0.18 + rand() * 2.65;
      positions[i * 3 + 2] = -4.65 + rand() * 9.3;

      seeds[i * 3] = rand() * Math.PI * 2;
      seeds[i * 3 + 1] = 0.55 + rand() * 0.95;
      seeds[i * 3 + 2] = 0.4 + rand() * 0.85;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    this.geometry.setDrawRange(0, MAX_DUST_COUNT);

    this.material = new THREE.ShaderMaterial({
      defines: {},
      uniforms: {
        uTime: { value: 0 },
        uSprite: { value: dustSpriteMap },
        uColor: { value: new THREE.Color('#ff9c54') },
        uOpacity: { value: 0.55 },
        uPixelRatio: { value: 1 },
        uSunShadowMatrix: { value: new THREE.Matrix4() },
        uSunShadowDepth: { value: null },
        tSceneDepth: { value: null },
        uAfterScene: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform mat4 uSunShadowMatrix;

        varying float vAlpha;
        varying vec3 vWorldPos;
        varying vec4 vShadowCoord;

        void main() {
          vec3 p = position;
          float t = uTime * aSeed.z;
          p.x += sin(t * 0.45 + aSeed.x) * 0.11;
          p.y += mod(t * 0.025 + aSeed.x * 0.3, 0.35) - 0.175 + cos(t * 0.52 + aSeed.x) * 0.05;
          p.z += cos(t * 0.38 + aSeed.x * 1.3) * 0.11;

          vec4 worldPosition = modelMatrix * vec4(p, 1.0);
          vWorldPos = worldPosition.xyz;
          vShadowCoord = uSunShadowMatrix * worldPosition;

          vec4 mvPosition = viewMatrix * worldPosition;
          gl_Position = projectionMatrix * mvPosition;

          float dist = max(0.35, -mvPosition.z);
          // Limits in screen pixels, so a mote looks the same size at any render resolution
          gl_PointSize = clamp((19.0 * aSeed.y) / dist, 0.75, 5.5) * uPixelRatio;

          float twinkle = 0.58 + 0.42 * sin(uTime * 1.15 * aSeed.z + aSeed.x * 3.0);
          float nearFade = smoothstep(0.28, 0.85, dist);
          float xAtten = smoothstep(4.2, -3.6, vWorldPos.x);
          vAlpha = twinkle * nearFade * (0.28 + 0.72 * xAtten);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSprite;
        uniform vec3 uColor;
        uniform float uOpacity;
        // 1: drawn on the finished image (drawAfterScene), so hidden motes are found here
        uniform float uAfterScene;
        uniform highp sampler2D tSceneDepth;
        #ifdef USE_SHADOW_MASK
          uniform sampler2DShadow uSunShadowDepth;
        #endif

        varying float vAlpha;
        varying vec3 vWorldPos;
        varying vec4 vShadowCoord;

        void main() {
          if (uAfterScene > 0.5 && gl_FragCoord.z > texelFetch(tSceneDepth, ivec2(gl_FragCoord.xy), 0).x) discard;
          vec4 tex = texture2D(uSprite, gl_PointCoord);
          if (tex.a < 0.02) discard;

          float lit = 1.0;
          #ifdef USE_SHADOW_MASK
            vec3 sc = vShadowCoord.xyz / max(vShadowCoord.w, 0.0001);
            if (sc.x >= 0.0 && sc.x <= 1.0 && sc.y >= 0.0 && sc.y <= 1.0 && sc.z >= 0.0 && sc.z <= 1.0) {
              lit = texture(uSunShadowDepth, vec3(sc.xy, sc.z - 0.0018));
            } else {
              lit = 0.0;
            }
          #else
            lit = smoothstep(2.5, -4.1, vWorldPos.x) * 0.65;
          #endif

          float finalAlpha = tex.a * vAlpha * uOpacity * (0.06 + 0.94 * lit);
          if (finalAlpha < 0.005) discard;
          gl_FragColor = vec4(uColor * (0.85 + 0.9 * lit), finalAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'SunlitDustMotes';
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.userData.excludeFromAO = true;
  }

  public update(params: {
    elapsedSec: number;
    enabled: boolean;
    dustAmount: number;
    maxCountForTier: number;
    color: string;
    intensity: number;
    pixelRatio: number;
    sunLight: THREE.DirectionalLight;
    shadowsActive: boolean;
  }): void {
    const shadowTex = params.shadowsActive
      ? (params.sunLight.shadow.map?.depthTexture as THREE.DepthTexture | null)
      : null;

    // Wait one initial frame if shadows are enabled until shadowMap is created
    const active =
      params.enabled &&
      params.dustAmount > 0.01 &&
      params.intensity > 0.01 &&
      (!params.shadowsActive || Boolean(shadowTex));

    this.points.visible = active;
    if (!active) return;

    const countRatio = Math.min(1.0, Math.max(0.0, params.dustAmount / 1.5));
    const drawCount = Math.min(
      MAX_DUST_COUNT,
      Math.max(0, Math.round(params.maxCountForTier * (0.25 + 0.75 * countRatio))),
    );
    this.geometry.setDrawRange(0, drawCount);

    const u = this.material.uniforms;
    u.uTime.value = params.elapsedSec;
    u.uColor.value.set(params.color);
    u.uOpacity.value =
      Math.min(0.95, 0.22 + params.dustAmount * 0.36) *
      Math.min(1.3, 0.45 + params.intensity * 0.65);
    u.uPixelRatio.value = params.pixelRatio;

    const wantsShadowDefine = Boolean(shadowTex);
    if (wantsShadowDefine !== this.useShadowDefine) {
      this.useShadowDefine = wantsShadowDefine;
      if (wantsShadowDefine) {
        this.material.defines.USE_SHADOW_MASK = 1;
      } else {
        delete this.material.defines.USE_SHADOW_MASK;
      }
      this.material.needsUpdate = true;
    }

    if (shadowTex) {
      u.uSunShadowMatrix.value.copy(params.sunLight.shadow.matrix);
      u.uSunShadowDepth.value = shadowTex;
    } else {
      u.uSunShadowDepth.value = null;
    }
  }

  /**
   * Draws the motes on top of an image whose lens blur is already done: blurred, these tiny
   * lights would swell to large discs. `target` must have the size of `sceneDepth`.
   */
  public drawAfterScene(
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    target: THREE.WebGLRenderTarget | null,
    sceneDepth: THREE.DepthTexture,
  ): void {
    if (!this.points.visible) return;
    const u = this.material.uniforms;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    u.tSceneDepth.value = sceneDepth;
    u.uAfterScene.value = 1;
    this.material.depthTest = false;
    renderer.setRenderTarget(target);
    renderer.render(this.points, camera);
    this.material.depthTest = true;
    u.uAfterScene.value = 0;
    u.tSceneDepth.value = null; // the scene pass writes that texture
    renderer.autoClear = autoClear;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

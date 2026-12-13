import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import {
  SKYBOX_RESOLUTION_MAX_WIDTH,
  classifySkyboxKind,
  computeTargetDimensions,
  detectSkyboxFormat,
  downsampleRgbaBuffer,
  halfFloatToFloat,
  sanitizeSkyboxName,
  validateSkyboxUrl,
} from '../studio/skybox';
import type {
  SkyboxAssetMeta,
  SkyboxFormat,
  SkyboxResolutionTier,
  SkyboxSettings,
} from '../studio/types';

interface LoadedSkyboxEntry {
  meta: SkyboxAssetMeta;
  rawBuffer: ArrayBuffer;
  texturesByTier: Map<SkyboxResolutionTier, THREE.Texture>;
  pmremByKey: Map<string, THREE.WebGLRenderTarget>;
}

const PREVIEW_WIDTH = 320;
const PREVIEW_HEIGHT = 160;

function acesFilmicChannel(x: number): number {
  const a = 2.51;
  const b = 0.03;
  const c = 2.43;
  const d = 0.59;
  const e = 0.14;
  return Math.min(1, Math.max(0, (x * (a * x + b)) / (x * (c * x + d) + e)));
}

function linearToSrgbByte(lin: number): number {
  const clamped = Math.min(1, Math.max(0, lin));
  const srgb =
    clamped <= 0.0031308
      ? clamped * 12.92
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(srgb * 255)));
}

function createHdrPreviewDataUrl(
  data: Float32Array | Uint16Array | Uint8Array,
  width: number,
  height: number,
  isHalfFloat: boolean,
  flipY: boolean,
  stride = 4,
): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = PREVIEW_WIDTH;
    canvas.height = PREVIEW_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const imgData = ctx.createImageData(PREVIEW_WIDTH, PREVIEW_HEIGHT);
    const dst = imgData.data;

    const readChannel = (idx: number): number => {
      const raw = data[idx] ?? 0;
      if (data instanceof Uint8Array) return raw / 255;
      return isHalfFloat ? halfFloatToFloat(raw) : raw;
    };

    for (let y = 0; y < PREVIEW_HEIGHT; y++) {
      const srcYNorm = (y + 0.5) / PREVIEW_HEIGHT;
      const srcRow = flipY
        ? Math.min(height - 1, Math.floor(srcYNorm * height))
        : Math.min(height - 1, Math.floor((1 - srcYNorm) * height));

      for (let x = 0; x < PREVIEW_WIDTH; x++) {
        const srcCol = Math.min(
          width - 1,
          Math.floor(((x + 0.5) / PREVIEW_WIDTH) * width),
        );
        const sIdx = (srcRow * width + srcCol) * stride;
        const r = readChannel(sIdx);
        const g = stride >= 2 ? readChannel(sIdx + 1) : r;
        const b = stride >= 3 ? readChannel(sIdx + 2) : r;

        const dIdx = (y * PREVIEW_WIDTH + x) * 4;
        dst[dIdx] = linearToSrgbByte(acesFilmicChannel(r));
        dst[dIdx + 1] = linearToSrgbByte(acesFilmicChannel(g));
        dst[dIdx + 2] = linearToSrgbByte(acesFilmicChannel(b));
        dst[dIdx + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return null;
  }
}

function expandToRgba(
  data: Float32Array | Uint16Array | Uint8Array,
  pixelCount: number,
  channels: number,
  isHalfFloat: boolean,
): Float32Array | Uint16Array | Uint8Array {
  if (channels === 4) return data;
  const out =
    data instanceof Float32Array
      ? new Float32Array(pixelCount * 4)
      : isHalfFloat
        ? new Uint16Array(pixelCount * 4)
        : new Uint8Array(pixelCount * 4);
  const one = data instanceof Uint8Array ? 255 : isHalfFloat ? 0x3c00 : 1.0;

  for (let i = 0; i < pixelCount; i++) {
    const s = i * channels;
    const d = i * 4;
    const c0 = data[s] ?? 0;
    const c1 = channels >= 2 ? (data[s + 1] ?? c0) : c0;
    const c2 = channels >= 3 ? (data[s + 2] ?? c0) : 0;
    out[d] = c0;
    out[d + 1] = c1;
    out[d + 2] = channels === 2 ? 0 : c2;
    out[d + 3] = one;
  }
  return out;
}

export class SkyboxSystem {
  public readonly skyboxMesh: THREE.Mesh;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly maxAnisotropy: number;
  private readonly hdrLoader = new HDRLoader();
  private readonly exrLoader = new EXRLoader();
  private readonly pmremGenerator: THREE.PMREMGenerator;

  private readonly entries = new Map<string, LoadedSkyboxEntry>();
  private readonly fallbackBlackTex: THREE.DataTexture;

  private readonly uniforms: {
    tSkybox: { value: THREE.Texture };
    uHasTexture: { value: number };
    uIsHdr: { value: number };
    uBrightness: { value: number };
    uRotationRad: { value: number };
    uScale: { value: number };
    uBlur: { value: number };
    uExposure: { value: number };
    uTone: { value: number };
    uTexelSize: { value: THREE.Vector2 };
  };

  private tintQuadScene: THREE.Scene | null = null;
  private tintQuadCamera: THREE.OrthographicCamera | null = null;
  private tintQuadMat: THREE.ShaderMaterial | null = null;
  private tintQuadMesh: THREE.Mesh | null = null;
  private tintRT: THREE.WebGLRenderTarget | null = null;

  constructor(renderer: THREE.WebGLRenderer, maxAnisotropy: number) {
    this.renderer = renderer;
    this.maxAnisotropy = maxAnisotropy;

    this.hdrLoader.setDataType(THREE.HalfFloatType);
    this.exrLoader.setDataType(THREE.HalfFloatType);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.fallbackBlackTex = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 255]),
      1,
      1,
      THREE.RGBAFormat,
    );
    this.fallbackBlackTex.needsUpdate = true;

    this.uniforms = {
      tSkybox: { value: this.fallbackBlackTex },
      uHasTexture: { value: 0.0 },
      uIsHdr: { value: 0.0 },
      uBrightness: { value: 1.0 },
      uRotationRad: { value: 0.0 },
      uScale: { value: 1.0 },
      uBlur: { value: 0.0 },
      uExposure: { value: 1.0 },
      uTone: { value: 0.0 },
      uTexelSize: { value: new THREE.Vector2(1 / 1024, 1 / 512) },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vLocalDir;
        uniform sampler2D tSkybox;
        uniform float uHasTexture;
        uniform float uIsHdr;
        uniform float uBrightness;
        uniform float uRotationRad;
        uniform float uScale;
        uniform float uBlur;
        uniform float uExposure;
        uniform float uTone;
        uniform vec2 uTexelSize;

        const float PI = 3.14159265359;
        const float TWO_PI = 6.28318530718;

        vec2 dirToEquirectUv(vec3 dir) {
          float phi = atan(dir.z, dir.x);
          float theta = asin(clamp(dir.y, -0.9999, 0.9999));
          float u = fract(phi / TWO_PI + 0.5);
          // Scale vertically around the horizon smoothly without breaking 360 horizontal continuity
          float scaledTheta = clamp(theta / max(0.35, uScale), -1.5707, 1.5707);
          float v = clamp(scaledTheta / PI + 0.5, 0.001, 0.999);
          return vec2(u, v);
        }

        vec3 sampleEquirect(vec2 uv) {
          return texture2D(tSkybox, uv).rgb;
        }

        vec3 sampleBlurredEquirect(vec2 uv, float blurAmount) {
          if (blurAmount <= 0.002) {
            return sampleEquirect(uv);
          }
          float radius = blurAmount * 0.022;
          float cosLat = max(0.25, cos((uv.y - 0.5) * PI));
          vec2 stepUv = vec2(radius / cosLat, radius);

          vec3 sum = sampleEquirect(uv) * 0.20;
          sum += sampleEquirect(vec2(fract(uv.x + stepUv.x), clamp(uv.y, 0.001, 0.999))) * 0.12;
          sum += sampleEquirect(vec2(fract(uv.x - stepUv.x), clamp(uv.y, 0.001, 0.999))) * 0.12;
          sum += sampleEquirect(vec2(uv.x, clamp(uv.y + stepUv.y, 0.001, 0.999))) * 0.12;
          sum += sampleEquirect(vec2(uv.x, clamp(uv.y - stepUv.y, 0.001, 0.999))) * 0.12;

          vec2 diag = stepUv * 0.7071;
          sum += sampleEquirect(vec2(fract(uv.x + diag.x), clamp(uv.y + diag.y, 0.001, 0.999))) * 0.08;
          sum += sampleEquirect(vec2(fract(uv.x - diag.x), clamp(uv.y + diag.y, 0.001, 0.999))) * 0.08;
          sum += sampleEquirect(vec2(fract(uv.x + diag.x), clamp(uv.y - diag.y, 0.001, 0.999))) * 0.08;
          sum += sampleEquirect(vec2(fract(uv.x - diag.x), clamp(uv.y - diag.y, 0.001, 0.999))) * 0.08;
          return sum;
        }

        void main() {
          if (uHasTexture < 0.5) {
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
          }

          vec3 d = normalize(vLocalDir);
          float c = cos(uRotationRad);
          float s = sin(uRotationRad);
          vec3 rotDir = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);

          vec2 uv = dirToEquirectUv(rotDir);
          vec3 col = sampleBlurredEquirect(uv, uBlur);

          // Apply exposure & brightness independently of classroom lights
          col *= max(0.0, uBrightness * uExposure);

          // Apply cool <-> warm color balance
          vec3 toneMult = uTone >= 0.0
            ? mix(vec3(1.0), vec3(1.22, 1.03, 0.78), uTone)
            : mix(vec3(1.0), vec3(0.78, 0.96, 1.24), -uTone);
          col *= toneMult;

          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
    });

    this.skyboxMesh = new THREE.Mesh(
      new THREE.SphereGeometry(120, 64, 40),
      skyMat,
    );
    this.skyboxMesh.name = 'ExternalSkyboxSphere';
    this.skyboxMesh.renderOrder = -1000;
    this.skyboxMesh.frustumCulled = false;
    this.skyboxMesh.visible = false;
    this.skyboxMesh.userData.excludeFromAO = true;
  }

  public async loadFromFile(
    file: File,
    resolutionTier: SkyboxResolutionTier,
  ): Promise<SkyboxAssetMeta> {
    const format = detectSkyboxFormat(file.name, file.type);
    if (!format) {
      throw new Error(
        '対応していないファイル形式です。.hdr / .exr / .jpg / .png / .webp を選択してください。',
      );
    }
    const buffer = await file.arrayBuffer();
    const id = `sky-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    return this.registerFromBuffer(
      {
        id,
        name: sanitizeSkyboxName(file.name),
        format,
        sourceType: 'file',
        fileSizeBytes: file.size,
      },
      buffer,
      resolutionTier,
    );
  }

  public async loadFromUrl(
    rawUrl: string,
    resolutionTier: SkyboxResolutionTier,
  ): Promise<{ meta: SkyboxAssetMeta; buffer: ArrayBuffer }> {
    const validation = validateSkyboxUrl(rawUrl);
    if (!validation.ok) {
      throw new Error(validation.error);
    }

    let response: Response;
    try {
      response = await fetch(validation.url, { mode: 'cors' });
    } catch {
      throw new Error(
        'CORS制限またはネットワークエラーによりURLから読み込めませんでした。CORSが許可された画像・HDRI URLを指定してください。',
      );
    }

    if (!response.ok) {
      throw new Error(
        `URLの読み込みに失敗しました（HTTP ${response.status}）。既存の背景は維持されています。`,
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    const format =
      validation.format ?? detectSkyboxFormat(validation.url, contentType);
    if (!format) {
      throw new Error(
        'URLのファイル形式を判別できませんでした。.hdr / .exr / .jpg / .png / .webp のURLを指定してください。',
      );
    }

    const buffer = await response.arrayBuffer();
    const id = `sky-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const meta = await this.registerFromBuffer(
      {
        id,
        name: sanitizeSkyboxName(validation.url),
        format,
        sourceType: 'url',
        sourceUrl: validation.url,
        fileSizeBytes: buffer.byteLength,
      },
      buffer,
      resolutionTier,
    );
    return { meta, buffer };
  }

  public async restoreStoredRecord(
    meta: SkyboxAssetMeta,
    rawBuffer: ArrayBuffer,
    resolutionTier: SkyboxResolutionTier,
  ): Promise<SkyboxAssetMeta> {
    return this.registerFromBuffer(
      {
        id: meta.id,
        name: meta.name,
        format: meta.format,
        sourceType: meta.sourceType,
        sourceUrl: meta.sourceUrl,
        fileSizeBytes: meta.fileSizeBytes,
        createdAt: meta.createdAt,
      },
      rawBuffer,
      resolutionTier,
    );
  }

  private async registerFromBuffer(
    info: {
      id: string;
      name: string;
      format: SkyboxFormat;
      sourceType: 'file' | 'url';
      sourceUrl?: string;
      fileSizeBytes: number;
      createdAt?: number;
    },
    rawBuffer: ArrayBuffer,
    resolutionTier: SkyboxResolutionTier,
  ): Promise<SkyboxAssetMeta> {
    const kind = classifySkyboxKind(info.format);
    const decoded = await this.decodeBufferToTexture(
      rawBuffer,
      info.format,
      resolutionTier,
    );

    const meta: SkyboxAssetMeta = {
      id: info.id,
      name: info.name,
      format: info.format,
      kind,
      sourceType: info.sourceType,
      sourceUrl: info.sourceUrl,
      fileSizeBytes: info.fileSizeBytes,
      width: decoded.sourceWidth,
      height: decoded.sourceHeight,
      previewDataUrl: decoded.previewDataUrl,
      createdAt: info.createdAt ?? Date.now(),
    };

    const existing = this.entries.get(info.id);
    if (existing) {
      this.disposeEntryResources(existing);
    }

    const texturesByTier = new Map<SkyboxResolutionTier, THREE.Texture>();
    texturesByTier.set(resolutionTier, decoded.texture);

    this.entries.set(info.id, {
      meta,
      rawBuffer,
      texturesByTier,
      pmremByKey: new Map(),
    });

    return meta;
  }

  private async decodeBufferToTexture(
    rawBuffer: ArrayBuffer,
    format: SkyboxFormat,
    tier: SkyboxResolutionTier,
  ): Promise<{
    texture: THREE.Texture;
    sourceWidth: number;
    sourceHeight: number;
    previewDataUrl: string | null;
  }> {
    const maxWidth = SKYBOX_RESOLUTION_MAX_WIDTH[tier];

    if (format === 'hdr' || format === 'exr') {
      const parsed =
        format === 'hdr'
          ? this.hdrLoader.parse(rawBuffer)
          : this.exrLoader.parse(rawBuffer);

      const srcW = parsed.width;
      const srcH = parsed.height;
      if (!srcW || !srcH || !parsed.data) {
        throw new Error('HDRIデータの解析に失敗しました。ファイルが破損している可能性があります。');
      }

      const rawData = parsed.data as Float32Array | Uint16Array | Uint8Array;
      const isHalfFloat = parsed.type === THREE.HalfFloatType;
      const channels =
        rawData.length === srcW * srcH
          ? 1
          : rawData.length === srcW * srcH * 2
            ? 2
            : rawData.length === srcW * srcH * 3
              ? 3
              : 4;

      const rgbaData = expandToRgba(rawData, srcW * srcH, channels, isHalfFloat);
      const previewDataUrl = createHdrPreviewDataUrl(
        rgbaData,
        srcW,
        srcH,
        isHalfFloat,
        Boolean(parsed.flipY),
        4,
      );

      const targetDims = computeTargetDimensions(srcW, srcH, maxWidth);
      const finalData =
        targetDims.width !== srcW || targetDims.height !== srcH
          ? downsampleRgbaBuffer(
              rgbaData,
              srcW,
              srcH,
              targetDims.width,
              targetDims.height,
              isHalfFloat,
            )
          : rgbaData;

      const tex = new THREE.DataTexture(
        finalData,
        targetDims.width,
        targetDims.height,
        THREE.RGBAFormat,
        parsed.type,
      );
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.LinearSRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.flipY = Boolean(parsed.flipY);
      tex.needsUpdate = true;

      return {
        texture: tex,
        sourceWidth: srcW,
        sourceHeight: srcH,
        previewDataUrl,
      };
    }

    // Standard LDR Equirectangular Panorama (.jpg, .png, .webp)
    const mimeMap: Record<string, string> = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
    };
    const blob = new Blob([rawBuffer], { type: mimeMap[format] ?? 'image/jpeg' });
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = () =>
          reject(new Error('パノラマ画像のデコードに失敗しました。'));
        image.src = objectUrl;
      });

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const targetDims = computeTargetDimensions(srcW, srcH, maxWidth);

      const texCanvas = document.createElement('canvas');
      texCanvas.width = targetDims.width;
      texCanvas.height = targetDims.height;
      const tCtx = texCanvas.getContext('2d');
      if (!tCtx) {
        throw new Error('2Dキャンバスの初期化に失敗しました。');
      }
      tCtx.drawImage(img, 0, 0, targetDims.width, targetDims.height);

      const previewCanvas = document.createElement('canvas');
      previewCanvas.width = PREVIEW_WIDTH;
      previewCanvas.height = PREVIEW_HEIGHT;
      const pCtx = previewCanvas.getContext('2d');
      let previewDataUrl: string | null = null;
      if (pCtx) {
        pCtx.drawImage(img, 0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
        previewDataUrl = previewCanvas.toDataURL('image/jpeg', 0.85);
      }

      const tex = new THREE.CanvasTexture(texCanvas);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = Math.min(8, Math.max(1, this.maxAnisotropy));
      tex.needsUpdate = true;

      return {
        texture: tex,
        sourceWidth: srcW,
        sourceHeight: srcH,
        previewDataUrl,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  public async ensureTierLoaded(
    assetId: string,
    tier: SkyboxResolutionTier,
  ): Promise<void> {
    const entry = this.entries.get(assetId);
    if (!entry || entry.texturesByTier.has(tier)) return;
    const decoded = await this.decodeBufferToTexture(
      entry.rawBuffer,
      entry.meta.format,
      tier,
    );
    entry.texturesByTier.set(tier, decoded.texture);
  }

  private getOrCreatePmrem(
    entry: LoadedSkyboxEntry,
    tier: SkyboxResolutionTier,
    envColorTint: string,
  ): THREE.Texture | null {
    const srcTex =
      entry.texturesByTier.get(tier) ??
      entry.texturesByTier.values().next().value;
    if (!srcTex) return null;

    const normTint = envColorTint.toLowerCase();
    const cacheKey = `${tier}_${normTint}`;
    const existing = entry.pmremByKey.get(cacheKey);
    if (existing) {
      return existing.texture;
    }

    // Keep cache lean: dispose stale PMREM targets for this entry before building a new tint/tier
    for (const oldRt of entry.pmremByKey.values()) {
      oldRt.dispose();
    }
    entry.pmremByKey.clear();

    let sourceForPmrem: THREE.Texture = srcTex;
    if (normTint !== '#ffffff') {
      sourceForPmrem = this.renderTintedEquirect(srcTex, normTint);
    }

    const pmremRt = this.pmremGenerator.fromEquirectangular(sourceForPmrem);
    entry.pmremByKey.set(cacheKey, pmremRt);
    return pmremRt.texture;
  }

  private renderTintedEquirect(
    srcTex: THREE.Texture,
    tintHex: string,
  ): THREE.Texture {
    if (!this.tintRT) {
      this.tintRT = new THREE.WebGLRenderTarget(512, 256, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
      });
      this.tintRT.texture.mapping = THREE.EquirectangularReflectionMapping;
      this.tintRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
      this.tintQuadScene = new THREE.Scene();
      this.tintQuadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.tintQuadMat = new THREE.ShaderMaterial({
        uniforms: {
          tSrc: { value: null },
          uTint: { value: new THREE.Color('#ffffff') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform sampler2D tSrc;
          uniform vec3 uTint;
          void main() {
            vec4 tex = texture2D(tSrc, vUv);
            gl_FragColor = vec4(tex.rgb * uTint, 1.0);
          }
        `,
        depthTest: false,
        depthWrite: false,
      });
      this.tintQuadMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        this.tintQuadMat,
      );
      this.tintQuadScene.add(this.tintQuadMesh);
    }

    this.tintQuadMat!.uniforms.tSrc.value = srcTex;
    this.tintQuadMat!.uniforms.uTint.value.set(tintHex);

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;
    this.renderer.setRenderTarget(this.tintRT);
    this.renderer.clear();
    this.renderer.render(this.tintQuadScene!, this.tintQuadCamera!);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.autoClear = prevAutoClear;

    return this.tintRT.texture;
  }

  public sync(
    activeAssetId: string | null,
    skyboxSettings: SkyboxSettings,
    cameraPosition: THREE.Vector3,
  ): {
    skyboxVisible: boolean;
    activeKind: 'hdri' | 'ldr' | null;
    hdriEnvTexture: THREE.Texture | null;
  } {
    this.skyboxMesh.position.copy(cameraPosition);

    if (!activeAssetId) {
      this.skyboxMesh.visible = false;
      this.uniforms.uHasTexture.value = 0.0;
      this.uniforms.tSkybox.value = this.fallbackBlackTex;
      return { skyboxVisible: false, activeKind: null, hdriEnvTexture: null };
    }

    const entry = this.entries.get(activeAssetId);
    if (!entry) {
      this.skyboxMesh.visible = false;
      this.uniforms.uHasTexture.value = 0.0;
      this.uniforms.tSkybox.value = this.fallbackBlackTex;
      return { skyboxVisible: false, activeKind: null, hdriEnvTexture: null };
    }

    const tier = skyboxSettings.resolutionTier;
    const bgTex =
      entry.texturesByTier.get(tier) ??
      entry.texturesByTier.values().next().value;
    if (!bgTex) {
      this.skyboxMesh.visible = false;
      this.uniforms.uHasTexture.value = 0.0;
      return { skyboxVisible: false, activeKind: null, hdriEnvTexture: null };
    }

    this.skyboxMesh.visible = true;
    this.uniforms.tSkybox.value = bgTex;
    this.uniforms.uHasTexture.value = 1.0;
    this.uniforms.uIsHdr.value = entry.meta.kind === 'hdri' ? 1.0 : 0.0;
    this.uniforms.uBrightness.value = skyboxSettings.backgroundBrightness;
    this.uniforms.uRotationRad.value = THREE.MathUtils.degToRad(
      skyboxSettings.backgroundRotationDeg,
    );
    this.uniforms.uScale.value = skyboxSettings.backgroundScale;
    this.uniforms.uBlur.value = skyboxSettings.backgroundBlurriness;
    this.uniforms.uExposure.value = skyboxSettings.backgroundExposure;
    this.uniforms.uTone.value = skyboxSettings.backgroundTone;

    let hdriEnvTexture: THREE.Texture | null = null;
    if (entry.meta.kind === 'hdri' && skyboxSettings.envLightingEnabled) {
      hdriEnvTexture = this.getOrCreatePmrem(
        entry,
        tier,
        skyboxSettings.envColorTint,
      );
    }

    return {
      skyboxVisible: true,
      activeKind: entry.meta.kind,
      hdriEnvTexture,
    };
  }

  public getAssetBuffer(assetId: string): ArrayBuffer | null {
    return this.entries.get(assetId)?.rawBuffer ?? null;
  }

  public removeAsset(assetId: string): void {
    const entry = this.entries.get(assetId);
    if (!entry) return;
    this.disposeEntryResources(entry);
    this.entries.delete(assetId);
  }

  private disposeEntryResources(entry: LoadedSkyboxEntry): void {
    for (const tex of entry.texturesByTier.values()) {
      tex.dispose();
    }
    entry.texturesByTier.clear();
    for (const rt of entry.pmremByKey.values()) {
      rt.dispose();
    }
    entry.pmremByKey.clear();
  }

  public dispose(): void {
    for (const entry of this.entries.values()) {
      this.disposeEntryResources(entry);
    }
    this.entries.clear();
    this.fallbackBlackTex.dispose();
    this.skyboxMesh.geometry.dispose();
    (this.skyboxMesh.material as THREE.Material).dispose();
    this.pmremGenerator.dispose();
    this.tintRT?.dispose();
    this.tintQuadMesh?.geometry.dispose();
    this.tintQuadMat?.dispose();
  }
}

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {
  DEFAULT_MATERIAL_OVERRIDE,
  detectModelFormat,
  sanitizeAssetName,
} from '../studio/assets';
import type {
  AssetMaterialOverride,
  AssetStats,
  ImportedAssetMeta,
} from '../studio/types';

interface OriginalMaterialBaseline {
  color: THREE.Color;
  roughness: number;
  metalness: number;
  normalScale: THREE.Vector2;
  emissive: THREE.Color;
  emissiveIntensity: number;
}

export interface LoadedAssetRecord {
  meta: ImportedAssetMeta;
  templateScene: THREE.Group;
  materials: THREE.Material[];
}

export class AssetLibrary {
  private assets = new Map<string, LoadedAssetRecord>();
  private previewTarget: THREE.WebGLRenderTarget | null = null;
  private previewScene: THREE.Scene;
  private previewCamera: THREE.PerspectiveCamera;
  private previewRenderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, envTexture: THREE.Texture | null) {
    this.previewRenderer = renderer;
    this.previewScene = new THREE.Scene();
    this.previewScene.background = new THREE.Color('#171b24');
    if (envTexture) {
      this.previewScene.environment = envTexture;
      this.previewScene.environmentIntensity = 0.85;
    }

    const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x3a3228, 0.9);
    this.previewScene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
    key.position.set(3, 5, 4);
    this.previewScene.add(key);

    const rim = new THREE.DirectionalLight(0x7aa8ff, 0.9);
    rim.position.set(-4, 2, -3);
    this.previewScene.add(rim);

    this.previewCamera = new THREE.PerspectiveCamera(36, 4 / 3, 0.02, 100);
  }

  public async importFiles(fileList: FileList | File[]): Promise<ImportedAssetMeta> {
    const files = Array.from(fileList);
    if (files.length === 0) {
      throw new Error('ファイルが選択されていません。');
    }

    // Prioritize GLB first, then glTF
    const primaryFile =
      files.find((f) => detectModelFormat(f.name) === 'glb') ??
      files.find((f) => detectModelFormat(f.name) === 'gltf');

    if (!primaryFile) {
      throw new Error('対応形式は .glb または .gltf ファイルです。');
    }

    const format = detectModelFormat(primaryFile.name)!;
    const blobUrls = new Map<string, string>();
    const createdUrls: string[] = [];

    for (const f of files) {
      const url = URL.createObjectURL(f);
      createdUrls.push(url);
      blobUrls.set(f.name.toLowerCase(), url);
      // Also map relative path if webkitRelativePath exists
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
      if (rel) {
        blobUrls.set(rel.toLowerCase(), url);
      }
    }

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((requestedUrl: string) => {
      if (requestedUrl.startsWith('data:') || requestedUrl.startsWith('blob:')) {
        return requestedUrl;
      }
      const cleanName = decodeURIComponent(requestedUrl.split('?')[0])
        .replace(/^\.\//, '')
        .toLowerCase();
      const baseName = cleanName.split('/').pop() ?? cleanName;
      return blobUrls.get(cleanName) ?? blobUrls.get(baseName) ?? requestedUrl;
    });

    const loader = new GLTFLoader(manager);
    const maxAniso = this.previewRenderer.capabilities.getMaxAnisotropy();

    try {
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        if (format === 'glb') {
          primaryFile
            .arrayBuffer()
            .then((buffer) => {
              loader.parse(buffer, '', resolve, reject);
            })
            .catch(reject);
        } else {
          const primaryUrl = blobUrls.get(primaryFile.name.toLowerCase())!;
          loader.load(primaryUrl, resolve, undefined, reject);
        }
      });

      const record = this.buildAssetRecord(
        primaryFile,
        format,
        gltf,
        maxAniso,
      );
      this.assets.set(record.meta.id, record);
      return record.meta;
    } finally {
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    }
  }

  private buildAssetRecord(
    file: File,
    format: 'glb' | 'gltf',
    gltf: GLTF,
    maxAnisotropy: number,
  ): LoadedAssetRecord {
    const rawRoot = gltf.scene;
    rawRoot.updateMatrixWorld(true);

    // Measure bounding box and center bottom-center at (0, 0, 0)
    const box = new THREE.Box3().setFromObject(rawRoot);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    if (!box.isEmpty()) {
      box.getSize(size);
      box.getCenter(center);
    } else {
      size.set(1, 1, 1);
      center.set(0, 0.5, 0);
    }

    const templateScene = new THREE.Group();
    templateScene.name = `AssetTemplate_${file.name}`;
    rawRoot.position.set(-center.x, -box.min.y, -center.z);
    templateScene.add(rawRoot);
    templateScene.updateMatrixWorld(true);

    // Collect geometry/material/PBR stats and preserve original PBR baselines
    let triangles = 0;
    let meshCount = 0;
    let maxTextureSize = 0;
    const textureSet = new Set<THREE.Texture>();
    const materialSet = new Set<THREE.Material>();
    const pbrChannels = {
      baseColor: false,
      roughness: false,
      metalness: false,
      normalMap: false,
      emissiveMap: false,
    };

    const inspectTexture = (tex: THREE.Texture | null | undefined, isColor: boolean) => {
      if (!tex) return;
      textureSet.add(tex);
      if (isColor) {
        tex.colorSpace = THREE.SRGBColorSpace;
      }
      tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
      tex.needsUpdate = true;
      const img = tex.image as { width?: number; height?: number } | undefined;
      if (img && typeof img.width === 'number' && typeof img.height === 'number') {
        maxTextureSize = Math.max(maxTextureSize, img.width, img.height);
      }
    };

    templateScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshCount += 1;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const geom = mesh.geometry;
      if (geom) {
        if (geom.index) {
          triangles += Math.round(geom.index.count / 3);
        } else if (geom.attributes.position) {
          triangles += Math.round(geom.attributes.position.count / 3);
        }
      }

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        materialSet.add(m);
        const std = m as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial || (std as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
          if (std.map) {
            pbrChannels.baseColor = true;
            inspectTexture(std.map, true);
          }
          if (std.roughnessMap) {
            pbrChannels.roughness = true;
            inspectTexture(std.roughnessMap, false);
          }
          if (std.metalnessMap) {
            pbrChannels.metalness = true;
            inspectTexture(std.metalnessMap, false);
          }
          if (std.normalMap) {
            pbrChannels.normalMap = true;
            inspectTexture(std.normalMap, false);
          }
          if (std.emissiveMap) {
            pbrChannels.emissiveMap = true;
            inspectTexture(std.emissiveMap, true);
          }
          if (std.aoMap) {
            inspectTexture(std.aoMap, false);
          }

          if (!std.userData.__origBaseline) {
            const baseline: OriginalMaterialBaseline = {
              color: std.color.clone(),
              roughness: std.roughness,
              metalness: std.metalness,
              normalScale: std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1, 1),
              emissive: std.emissive.clone(),
              emissiveIntensity: std.emissiveIntensity ?? 1,
            };
            std.userData.__origBaseline = baseline;
          }
        }
      }
    });

    const stats: AssetStats = {
      triangles,
      meshCount,
      textureCount: textureSet.size,
      maxTextureSize,
      dimensions: [
        Number(Math.max(size.x, 0.001).toFixed(3)),
        Number(Math.max(size.y, 0.001).toFixed(3)),
        Number(Math.max(size.z, 0.001).toFixed(3)),
      ],
      pbrChannels,
    };

    // Extract author & license metadata from glTF asset header if embedded
    const assetJson = (gltf.asset ?? {}) as {
      copyright?: string;
      generator?: string;
      extras?: Record<string, unknown>;
    };
    const extras = (assetJson.extras ?? {}) as Record<string, unknown>;
    const embeddedAuthor =
      typeof extras.author === 'string'
        ? extras.author
        : typeof gltf.userData?.author === 'string'
          ? String(gltf.userData.author)
          : '';
    const embeddedLicense =
      typeof assetJson.copyright === 'string'
        ? assetJson.copyright
        : typeof extras.license === 'string'
          ? extras.license
          : '';

    const id = `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const previewUrl = this.renderPreview(templateScene, stats.dimensions);

    const meta: ImportedAssetMeta = {
      id,
      name: sanitizeAssetName(file.name),
      format,
      fileSizeBytes: file.size,
      previewUrl,
      author: embeddedAuthor,
      license: embeddedLicense,
      notes: assetJson.generator ? `Generator: ${assetJson.generator}` : '',
      stats,
      materialOverride: { ...DEFAULT_MATERIAL_OVERRIDE },
      createdAt: Date.now(),
    };

    return {
      meta,
      templateScene,
      materials: Array.from(materialSet),
    };
  }

  private renderPreview(
    templateScene: THREE.Group,
    dims: [number, number, number],
  ): string | null {
    try {
      const w = 240;
      const h = 180;
      if (!this.previewTarget) {
        this.previewTarget = new THREE.WebGLRenderTarget(w, h, {
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat,
        });
      }

      const clone = templateScene.clone(true);
      this.previewScene.add(clone);

      const maxDim = Math.max(dims[0], dims[1], dims[2], 0.1);
      const centerY = dims[1] * 0.48;
      const dist = maxDim * 1.85;
      this.previewCamera.position.set(dist * 0.78, centerY + dist * 0.48, dist * 0.92);
      this.previewCamera.lookAt(0, centerY, 0);
      this.previewCamera.near = Math.max(0.005, dist * 0.02);
      this.previewCamera.far = Math.max(50, dist * 12);
      this.previewCamera.updateProjectionMatrix();

      const prevTarget = this.previewRenderer.getRenderTarget();
      this.previewRenderer.setRenderTarget(this.previewTarget);
      this.previewRenderer.clear();
      this.previewRenderer.render(this.previewScene, this.previewCamera);

      const pixels = new Uint8Array(w * h * 4);
      this.previewRenderer.readRenderTargetPixels(
        this.previewTarget,
        0,
        0,
        w,
        h,
        pixels,
      );
      this.previewRenderer.setRenderTarget(prevTarget);
      this.previewScene.remove(clone);

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const imgData = ctx.createImageData(w, h);
      // Flip vertically from WebGL bottom-up coordinates to Canvas top-down
      for (let row = 0; row < h; row++) {
        const srcStart = (h - 1 - row) * w * 4;
        const dstStart = row * w * 4;
        imgData.data.set(pixels.subarray(srcStart, srcStart + w * 4), dstStart);
      }
      ctx.putImageData(imgData, 0, 0);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  public getRecord(assetId: string): LoadedAssetRecord | undefined {
    return this.assets.get(assetId);
  }

  public cloneTemplate(assetId: string): THREE.Group | null {
    const rec = this.assets.get(assetId);
    if (!rec) return null;
    // Object3D.clone(true) shares BufferGeometry & Material instances across all clones!
    return rec.templateScene.clone(true);
  }

  public applyMaterialOverride(
    assetId: string,
    override: AssetMaterialOverride,
  ): void {
    const rec = this.assets.get(assetId);
    if (!rec) return;
    rec.meta.materialOverride = override;

    const tint = new THREE.Color(override.colorTint);
    for (const mat of rec.materials) {
      const std = mat as THREE.MeshStandardMaterial;
      const base = std.userData.__origBaseline as OriginalMaterialBaseline | undefined;
      if (!base) continue;

      std.color.copy(base.color).multiply(tint);
      std.roughness = THREE.MathUtils.clamp(
        base.roughness * override.roughnessFactor,
        0.02,
        1.0,
      );
      std.metalness = THREE.MathUtils.clamp(
        base.metalness * override.metalnessFactor,
        0.0,
        1.0,
      );
      if (std.normalScale) {
        std.normalScale.set(
          base.normalScale.x * override.normalScale,
          base.normalScale.y * override.normalScale,
        );
      }
      std.emissive.copy(base.emissive);
      std.emissiveIntensity = base.emissiveIntensity * override.emissiveFactor;
      std.needsUpdate = true;
    }
  }

  public removeAsset(assetId: string): void {
    const rec = this.assets.get(assetId);
    if (!rec) return;

    const texturesToDispose = new Set<THREE.Texture>();
    rec.templateScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
    });

    for (const mat of rec.materials) {
      const std = mat as THREE.MeshStandardMaterial;
      const texKeys: Array<keyof THREE.MeshStandardMaterial> = [
        'map',
        'roughnessMap',
        'metalnessMap',
        'normalMap',
        'emissiveMap',
        'aoMap',
        'alphaMap',
      ];
      for (const k of texKeys) {
        const t = std[k] as THREE.Texture | null | undefined;
        if (t && t.isTexture) texturesToDispose.add(t);
      }
      mat.dispose();
    }

    for (const t of texturesToDispose) {
      t.dispose();
    }
    this.assets.delete(assetId);
  }

  public dispose(): void {
    for (const id of Array.from(this.assets.keys())) {
      this.removeAsset(id);
    }
    this.previewTarget?.dispose();
    this.previewTarget = null;
  }
}

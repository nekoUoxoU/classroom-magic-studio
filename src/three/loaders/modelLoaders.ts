import * as THREE from 'three';
import JSZip from 'jszip';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  ModelFileLookup,
  isPassthroughUrl,
  isTextureName,
  isZipName,
  pickPrimaryModelName,
  resolveUnitScale,
  type ModelFormat,
  type ModelUnitMode,
} from '../../studio/modelFiles';
import type { ImportedAssetMeta } from '../../studio/types';
import { convertLegacyMaterials } from './fbxMaterials';

export type ModelLoadStage = 'unzip' | 'parse' | 'textures' | 'finish';

export interface ModelLoadProgress {
  stage: ModelLoadStage;
  /** 0-1, or null when the total is unknown. */
  ratio: number | null;
}

export interface LoadModelOptions {
  unitMode?: ModelUnitMode;
  onProgress?: (p: ModelLoadProgress) => void;
  /** Details of a model saved in the browser: it gets its former id, name, credits and material back. */
  restore?: ImportedAssetMeta;
}

export interface LoadedModel {
  /** Root with the unit scale already applied (scale on this group only). */
  root: THREE.Group;
  format: ModelFormat;
  primaryName: string;
  primarySize: number;
  missingTextures: string[];
  unitScale: number;
  gltfAsset: GLTF['asset'] | null;
  gltfUserData: Record<string, unknown> | null;
}

/** 1×1 white PNG, used in place of a texture the user did not supply. */
const MISSING_TEXTURE_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

interface ModelSourceFile {
  path: string;
  blob: Blob;
}

let sharedDraco: DRACOLoader | null = null;
function getDracoLoader(): DRACOLoader {
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader();
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    sharedDraco.setDecoderPath(`${base.replace(/\/?$/, '/')}draco/`);
  }
  return sharedDraco;
}

async function expandZip(
  file: File,
  onProgress?: (ratio: number | null) => void,
): Promise<ModelSourceFile[]> {
  let zip: InstanceType<typeof JSZip>;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error(`ZIP「${file.name}」を展開できませんでした（壊れているか、ZIP形式ではありません）。`);
  }
  const entries = Object.values(zip.files).filter(
    (e) => !e.dir && !/(^|\/)__MACOSX\//.test(e.name) && !/(^|\/)\._/.test(e.name),
  );
  const out: ModelSourceFile[] = [];
  let done = 0;
  for (const entry of entries) {
    const blob = await entry.async('blob');
    out.push({ path: entry.name, blob });
    done += 1;
    onProgress?.(done / Math.max(1, entries.length));
  }
  return out;
}

async function collectSourceFiles(
  files: File[],
  onProgress?: (p: ModelLoadProgress) => void,
): Promise<ModelSourceFile[]> {
  const out: ModelSourceFile[] = [];
  for (const f of files) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
    if (isZipName(f.name)) {
      onProgress?.({ stage: 'unzip', ratio: 0 });
      const inner = await expandZip(f, (ratio) => onProgress?.({ stage: 'unzip', ratio }));
      out.push(...inner);
    } else {
      out.push({ path: rel || f.name, blob: f });
    }
  }
  return out;
}

function friendlyLoadError(err: unknown, format: ModelFormat, primaryName: string): Error {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (/draco/i.test(raw)) {
    return new Error(`Draco圧縮の展開に失敗しました（${primaryName}）。ファイルが壊れている可能性があります。`);
  }
  if (format === 'fbx') {
    if (/version|FBX.*not supported|Unknown format/i.test(raw)) {
      return new Error(
        `この FBX は読み込めない形式です（${primaryName}）。FBX 7.x（2011以降）のバイナリまたはASCIIで書き出し直してください。`,
      );
    }
    return new Error(`FBX「${primaryName}」を解析できませんでした: ${raw || '不明なエラー'}`);
  }
  if (/\.bin\b|buffer/i.test(raw)) {
    return new Error(
      `glTF に必要な .bin ファイルが見つからないか壊れています（${primaryName}）。.gltf と一緒に .bin とテクスチャも選んでください。`,
    );
  }
  if (/JSON|Unexpected token/i.test(raw)) {
    return new Error(`glTF「${primaryName}」の内容が正しくありません（JSONを読めません）。`);
  }
  return new Error(`「${primaryName}」を読み込めませんでした: ${raw || '不明なエラー'}`);
}

/**
 * Loads GLB / glTF (incl. Draco and meshopt) or FBX (incl. TGA textures) from the
 * files the user picked or dropped. Loose textures, a whole folder or a ZIP are all
 * accepted; texture references are matched by relative path, then base name, case
 * and slash direction ignored. Missing textures are listed instead of failing.
 */
export async function loadModelFromFiles(
  fileList: FileList | File[],
  options: LoadModelOptions = {},
): Promise<LoadedModel> {
  const files = Array.from(fileList);
  if (files.length === 0) throw new Error('ファイルが選択されていません。');
  const { onProgress, unitMode = 'auto' } = options;

  const sources = await collectSourceFiles(files, onProgress);
  const primaryPath = pickPrimaryModelName(sources.map((s) => s.path));
  if (!primaryPath) {
    throw new Error(
      '対応形式のモデルが見つかりません。.glb / .gltf / .fbx（またはそれを含む .zip）を選んでください。',
    );
  }
  const primary = sources.find((s) => s.path === primaryPath)!;
  const primaryName = primaryPath.replace(/\\/g, '/').split('/').pop() || primaryPath;
  const lower = primaryName.toLowerCase();
  const format: ModelFormat = lower.endsWith('.glb') ? 'glb' : lower.endsWith('.gltf') ? 'gltf' : 'fbx';

  const lookup = new ModelFileLookup<string>();
  const createdUrls: string[] = [];
  const pathOfUrl = new Map<string, string>();
  for (const s of sources) {
    const url = URL.createObjectURL(s.blob);
    createdUrls.push(url);
    pathOfUrl.set(url, s.path);
    lookup.add(s.path, url);
  }

  const missing = new Set<string>();
  const missingRequired = new Set<string>();
  const displayName = (raw: string) => {
    let n = raw.split('?')[0].replace(/\\/g, '/');
    try {
      n = decodeURIComponent(n);
    } catch {
      // keep as is
    }
    return n.split('/').pop() || n;
  };
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((requested: string) => {
    if (isPassthroughUrl(requested)) return requested;
    const hit = lookup.resolve(requested);
    if (hit) return hit;
    if (isTextureName(requested)) {
      missing.add(displayName(requested));
      return MISSING_TEXTURE_URL;
    }
    // A buffer or other file the model needs but the user did not supply. Never let
    // it fall through to the dev server (which would answer with index.html).
    missingRequired.add(displayName(requested));
    return 'data:application/octet-stream;base64,';
  });
  manager.onProgress = (_url, loaded, total) => {
    onProgress?.({ stage: 'textures', ratio: total > 0 ? loaded / total : null });
  };
  manager.addHandler(/\.tga$/i, new TGALoader(manager));

  // Count queued items ourselves (LoadingManager keeps its counters private).
  let pending = 0;
  let idleResolvers: Array<() => void> = [];
  const origStart = manager.itemStart.bind(manager);
  const origEnd = manager.itemEnd.bind(manager);
  const origError = manager.itemError.bind(manager);
  manager.itemStart = (url: string) => {
    pending += 1;
    origStart(url);
  };
  manager.itemEnd = (url: string) => {
    origEnd(url);
    pending = Math.max(0, pending - 1);
    if (pending === 0) {
      const r = idleResolvers;
      idleResolvers = [];
      r.forEach((fn) => fn());
    }
  };
  manager.itemError = (url: string) => {
    if (!url.startsWith('data:')) missing.add(displayName(pathOfUrl.get(url) ?? url));
    origError(url);
  };
  // Resolves once every texture the loader queued has finished (or failed).
  const waitForManager = () =>
    new Promise<void>((resolve) => {
      if (pending === 0) {
        resolve();
        return;
      }
      idleResolvers.push(resolve);
      setTimeout(resolve, 20000);
    });

  onProgress?.({ stage: 'parse', ratio: null });
  let root: THREE.Object3D;
  let gltfAsset: GLTF['asset'] | null = null;
  let gltfUserData: Record<string, unknown> | null = null;

  try {
    if (format === 'fbx') {
      const buffer = await primary.blob.arrayBuffer();
      const loader = new FBXLoader(manager);
      root = loader.parse(buffer, '');
      convertLegacyMaterials(root);
    } else {
      const loader = new GLTFLoader(manager);
      loader.setDRACOLoader(getDracoLoader());
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        // Parse with an empty base path so relative .bin / texture URIs reach the
        // URL modifier as plain names (a blob: base would hide them).
        const source: Promise<ArrayBuffer | string> =
          format === 'glb' ? primary.blob.arrayBuffer() : primary.blob.text();
        source.then((data) => loader.parse(data, '', resolve, reject)).catch(reject);
      });
      root = gltf.scene ?? gltf.scenes?.[0];
      if (!root) throw new Error('シーンが含まれていません');
      gltfAsset = gltf.asset ?? null;
      gltfUserData = (gltf.userData as Record<string, unknown>) ?? null;
    }
    await waitForManager();
  } catch (err) {
    for (const u of createdUrls) URL.revokeObjectURL(u);
    if (missingRequired.size > 0) {
      throw new Error(
        `必要なファイルが見つかりません: ${Array.from(missingRequired).join(', ')}。モデルと同じフォルダのファイルも一緒に選ぶか、フォルダごと・ZIPで読み込んでください。`,
      );
    }
    throw friendlyLoadError(err, format, primaryName);
  }

  let meshCount = 0;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshCount += 1;
  });
  if (meshCount === 0) {
    for (const u of createdUrls) URL.revokeObjectURL(u);
    throw new Error(`「${primaryName}」には表示できるメッシュがありません。`);
  }

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.isEmpty() ? new THREE.Vector3(1, 1, 1) : box.getSize(new THREE.Vector3());
  const unitScale = resolveUnitScale(unitMode, Math.max(size.x, size.y, size.z), format);

  const wrapper = new THREE.Group();
  wrapper.name = `Imported_${primaryName}`;
  wrapper.scale.setScalar(unitScale);
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  // Images are decoded into textures by now; the blob URLs are no longer needed.
  for (const u of createdUrls) URL.revokeObjectURL(u);
  onProgress?.({ stage: 'finish', ratio: 1 });

  return {
    root: wrapper,
    format,
    primaryName,
    primarySize: primary.blob.size,
    missingTextures: Array.from(missing).sort(),
    unitScale,
    gltfAsset,
    gltfUserData,
  };
}

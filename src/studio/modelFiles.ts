/**
 * Pure helpers for importing 3D model files (GLB / glTF / FBX + loose textures or a ZIP).
 * Kept free of three.js so they can be unit-tested in Node.
 */

export type ModelFormat = 'glb' | 'gltf' | 'fbx';
export type ModelUnitMode = 'auto' | 'm' | 'cm';
export type AssetZone = 'interior' | 'exterior';

export const MODEL_FILE_ACCEPT =
  '.glb,.gltf,.fbx,.zip,.bin,.png,.jpg,.jpeg,.webp,.tga,.bmp,.gif,.ktx2';

const TEXTURE_EXT_RE = /\.(png|jpe?g|webp|tga|bmp|gif|ktx2|dds|tif|tiff|psd)$/i;

/** Primary file priority: GLB, then glTF, then FBX. */
export function pickPrimaryModelName(names: readonly string[]): string | null {
  const byExt = (ext: string) => names.find((n) => n.trim().toLowerCase().endsWith(ext));
  return byExt('.glb') ?? byExt('.gltf') ?? byExt('.fbx') ?? null;
}

/**
 * Splits a selection holding several models into one file list per model: each GLB / ZIP stands
 * alone, each glTF / FBX takes the loose textures and buffers along. The same model in several
 * formats (same folder and name) counts once, in the priority order above.
 */
export function splitModelSelection<T>(files: readonly T[], nameOf: (file: T) => string): T[][] {
  const rank = (n: string) => ['.glb', '.gltf', '.fbx'].findIndex((ext) => n.trim().toLowerCase().endsWith(ext));
  const loose = files.filter((f) => rank(nameOf(f)) < 0 && !isZipName(nameOf(f)));
  const best = new Map<string, T>();
  for (const f of files) {
    const name = nameOf(f);
    if (loose.includes(f)) continue;
    const key = isZipName(name) ? name : normalizeModelPath(name).replace(/\.[^.]+$/, '');
    const prev = best.get(key);
    if (prev === undefined || rank(name) < rank(nameOf(prev))) best.set(key, f);
  }
  const models = [...best.values()];
  if (models.length === 0) return [[...files]];
  if (models.length === 1) return [[models[0], ...loose]];
  return models.map((m) => (/\.(glb|zip)$/i.test(nameOf(m).trim()) ? [m] : [m, ...loose]));
}

export function isZipName(name: string): boolean {
  return /\.zip$/i.test(name.trim());
}

export function isTextureName(name: string): boolean {
  return TEXTURE_EXT_RE.test(name.trim());
}

/**
 * Normalizes a path or URL that a model file refers to: decodes %xx, unifies
 * backslashes (Windows-authored FBX files often store `C:\\Users\\...\\tex.png`),
 * drops query strings, `./` and drive letters, and lowercases.
 */
export function normalizeModelPath(raw: string): string {
  let s = raw.split('?')[0].split('#')[0];
  try {
    s = decodeURIComponent(s);
  } catch {
    // keep the raw string when it is not valid percent-encoding
  }
  s = s.replace(/\\/g, '/').replace(/^[a-z]:\//i, '/');
  s = s.replace(/^(\.\/)+/, '').replace(/\/{2,}/g, '/');
  return s.trim().toLowerCase();
}

export function baseNameOf(path: string): string {
  const n = normalizeModelPath(path);
  return n.split('/').pop() ?? n;
}

export function stemOf(name: string): string {
  const b = baseNameOf(name);
  const dot = b.lastIndexOf('.');
  return dot > 0 ? b.slice(0, dot) : b;
}

/**
 * Lookup from normalized relative paths and base names to a value (a blob URL).
 * Resolution tries the full path, then progressively shorter path suffixes, then
 * the base name, then the base name with any image extension (FBX files often
 * reference `wood.psd` while the folder contains `wood.png`).
 */
export class ModelFileLookup<T> {
  private byPath = new Map<string, T>();
  private byBase = new Map<string, T>();
  private byStem = new Map<string, T>();

  add(path: string, value: T): void {
    const norm = normalizeModelPath(path);
    if (!this.byPath.has(norm)) this.byPath.set(norm, value);
    const base = norm.split('/').pop() ?? norm;
    if (!this.byBase.has(base)) this.byBase.set(base, value);
    if (isTextureName(base)) {
      const stem = stemOf(base);
      if (!this.byStem.has(stem)) this.byStem.set(stem, value);
    }
  }

  resolve(requested: string): T | undefined {
    const norm = normalizeModelPath(requested);
    const direct = this.byPath.get(norm);
    if (direct !== undefined) return direct;
    const parts = norm.split('/').filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      const hit = this.byPath.get(parts.slice(i).join('/'));
      if (hit !== undefined) return hit;
    }
    const base = parts[parts.length - 1] ?? norm;
    const byBase = this.byBase.get(base);
    if (byBase !== undefined) return byBase;
    if (isTextureName(base)) return this.byStem.get(stemOf(base));
    return undefined;
  }

  get size(): number {
    return this.byPath.size;
  }
}

/** Requests that are never mapped to user files (inline data, our own decoders). */
export function isPassthroughUrl(url: string): boolean {
  return /^(data:|blob:)/i.test(url) || /\/draco\//i.test(url);
}

/**
 * Chooses the scale that converts the file's units to metres.
 * FBX from Maya/3ds Max/Blender is often authored in centimetres; `auto` treats a
 * model whose largest side is over 60 units as centimetres (a 60 m classroom prop or
 * a 600 m building is far less likely than a cm-authored file).
 */
export function resolveUnitScale(
  mode: ModelUnitMode,
  maxDimension: number,
  format: ModelFormat,
): number {
  if (mode === 'm') return 1;
  if (mode === 'cm') return 0.01;
  if (format !== 'fbx') return 1;
  return maxDimension > 60 ? 0.01 : 1;
}

/** Phong shininess (0-1000) → PBR roughness. Matches the usual Blinn-Phong ↔ GGX mapping. */
export function shininessToRoughness(shininess: number | undefined): number {
  const s = Number.isFinite(shininess) ? Math.max(0, shininess as number) : 30;
  const r = Math.sqrt(2 / (s + 2));
  return Math.min(1, Math.max(0.04, r));
}

export function formatImportProgress(loaded: number, total: number): number | null {
  if (!(total > 0) || !Number.isFinite(loaded)) return null;
  return Math.max(0, Math.min(1, loaded / total));
}

// ---------------------------------------------------------------------------
// Exterior building placement
// ---------------------------------------------------------------------------

/** The window wall's outer face plus the eaves/walkway margin; buildings stay beyond it. */
export const EXTERIOR_WALL_X = -5.1;
export const EXTERIOR_CLEARANCE = 0.3;
export const EXTERIOR_MAX_NEAR_X = EXTERIOR_WALL_X - EXTERIOR_CLEARANCE;
export const EXTERIOR_GROUND_Y = -3.8;
export const EXTERIOR_DEFAULT_X = -20;

export const EXTERIOR_POSITION_RANGE = {
  x: [-120, EXTERIOR_MAX_NEAR_X] as const,
  y: [-12, 30] as const,
  z: [-120, 120] as const,
};
export const EXTERIOR_SCALE_RANGE = [0.02, 50] as const;

/**
 * How far to move a building along -X so that its nearest point (world AABB max.x)
 * stays at least EXTERIOR_CLEARANCE outside the window wall. 0 when already clear.
 */
export function computeExteriorPushX(worldMaxX: number): number {
  if (!Number.isFinite(worldMaxX)) return 0;
  return worldMaxX > EXTERIOR_MAX_NEAR_X ? EXTERIOR_MAX_NEAR_X - worldMaxX : 0;
}

/**
 * Initial scale for a building. Models already in plausible metres (3-200 m) keep
 * 1:1; tiny or huge ones are fitted to a 12 m tall building.
 */
export function computeExteriorFitScale(dims: readonly [number, number, number]): number {
  const maxDim = Math.max(dims[0], dims[1], dims[2], 0.001);
  if (maxDim >= 3 && maxDim <= 200) return 1;
  const s = 12 / Math.max(dims[1], 0.001);
  return Number(Math.min(EXTERIOR_SCALE_RANGE[1], Math.max(EXTERIOR_SCALE_RANGE[0], s)).toFixed(4));
}

/**
 * Initial position: centred on the classroom's Z, on the ground, and pushed out so
 * the near face is ~4 m beyond the wall even for wide buildings.
 */
export function computeExteriorDefaultPosition(
  dims: readonly [number, number, number],
  scale: number,
  existingCount: number,
): [number, number, number] {
  const halfX = (dims[0] * scale) / 2;
  const x = Math.min(EXTERIOR_DEFAULT_X, EXTERIOR_MAX_NEAR_X - 4 - halfX);
  // 0, +6, -6, +12, -12 m along the window wall, then repeat.
  const slot = existingCount % 5;
  const z = slot === 0 ? 0 : (slot % 2 === 1 ? 1 : -1) * Math.ceil(slot / 2) * 6;
  return [Number(x.toFixed(3)), EXTERIOR_GROUND_Y, z];
}

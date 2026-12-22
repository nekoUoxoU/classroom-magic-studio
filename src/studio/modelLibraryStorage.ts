/**
 * Imported 3D models, kept in this browser only (IndexedDB) so they survive a reload. The files are
 * never uploaded anywhere, so models that may not be redistributed can be used on the public site.
 * Details and files live in separate stores: the list opens without reading the (large) files.
 * Every function fails soft: without IndexedDB a model just isn't kept after a reload.
 */
import type { ModelUnitMode } from './modelFiles';
import type { ImportedAssetMeta } from './types';

const DB_NAME = 'classroom-studio-models';
const DB_VERSION = 1;
const META = 'meta';
const FILES = 'files';

export interface StoredModelFiles {
  id: string;
  unitMode: ModelUnitMode;
  files: Array<{ path: string; blob: Blob }>;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const store of [META, FILES]) {
          if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Runs `fn` in one transaction; resolves to its request's result, or `fallback` on any failure. */
async function transact<T>(
  mode: IDBTransactionMode,
  fallback: T,
  fn: (tx: IDBTransaction) => IDBRequest | void,
): Promise<T> {
  const db = await openDb();
  if (!db) return fallback;
  try {
    return await new Promise<T>((resolve) => {
      const tx = db.transaction([META, FILES], mode);
      const req = fn(tx);
      tx.oncomplete = () => resolve((req ? req.result : true) as T);
      tx.onerror = () => resolve(fallback);
      tx.onabort = () => resolve(fallback);
    });
  } catch {
    return fallback;
  } finally {
    db.close();
  }
}

export function filePathOf(file: File): string {
  return (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
}

/** Saves a model with its files. False when the browser could not keep it (storage full or blocked). */
export async function saveModel(
  meta: ImportedAssetMeta,
  files: readonly File[],
  unitMode: ModelUnitMode,
): Promise<boolean> {
  const record: StoredModelFiles = {
    id: meta.id,
    unitMode,
    files: files.map((f) => ({ path: filePathOf(f), blob: f })),
  };
  const ok = await transact<boolean>('readwrite', false, (tx) => {
    tx.objectStore(META).put(meta);
    tx.objectStore(FILES).put(record);
  });
  // Ask the browser not to clear the models when disk space runs low.
  if (ok) void navigator.storage?.persist?.().catch(() => false);
  return ok;
}

export async function updateModelMeta(meta: ImportedAssetMeta): Promise<void> {
  await transact('readwrite', false, (tx) => void tx.objectStore(META).put(meta));
}

/** Newest first, like the list in the panel. */
export async function loadModelMetas(): Promise<ImportedAssetMeta[]> {
  const metas = await transact<ImportedAssetMeta[]>('readonly', [], (tx) => tx.objectStore(META).getAll());
  return metas.sort((a, b) => b.createdAt - a.createdAt);
}

export async function loadModelFiles(id: string): Promise<{ files: File[]; unitMode: ModelUnitMode } | null> {
  const rec = await transact<StoredModelFiles | undefined>('readonly', undefined, (tx) =>
    tx.objectStore(FILES).get(id),
  );
  if (!rec) return null;
  const files = rec.files.map(({ path, blob }) => {
    const file = new File([blob], path.split('/').pop() || path, { type: blob.type });
    // Textures are matched by their path inside the folder the user picked.
    Object.defineProperty(file, 'webkitRelativePath', { value: path });
    return file;
  });
  return { files, unitMode: rec.unitMode };
}

export async function deleteModel(id: string): Promise<void> {
  await transact('readwrite', false, (tx) => {
    tx.objectStore(META).delete(id);
    tx.objectStore(FILES).delete(id);
  });
}

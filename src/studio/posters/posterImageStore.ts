/**
 * Uploaded poster pictures (e.g. a replacement 小船町 map), kept in IndexedDB so they survive a
 * reload. localStorage only holds the poster layout and a reference (id) to the picture.
 * Every function fails soft: without IndexedDB the picture just isn't kept after a reload.
 */

const DB_NAME = 'classroom-studio-poster-images';
const DB_VERSION = 1;
const STORE = 'images';

export interface StoredPosterImage {
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
  blob: Blob;
  createdAt: number;
}

/** Accepted upload formats (SVG is refused: fonts and scripts make it unsafe and unpredictable). */
export const POSTER_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const POSTER_IMAGE_MAX_BYTES = 20 * 1024 * 1024;

export function checkPosterImageFile(file: { type: string; size: number; name: string }): string | null {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const typeOk =
    (POSTER_IMAGE_TYPES as readonly string[]).includes(file.type) ||
    (!file.type && ['png', 'jpg', 'jpeg', 'webp'].includes(ext));
  if (!typeOk) return 'PNG・JPEG・WebP の画像を選んでください。';
  if (file.size <= 0) return '画像ファイルが空です。';
  if (file.size > POSTER_IMAGE_MAX_BYTES) return '画像が大きすぎます（20MBまで）。';
  return null;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null);
        try {
          const req = fn(db.transaction(STORE, mode).objectStore(STORE));
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

export async function savePosterImage(rec: StoredPosterImage): Promise<boolean> {
  const r = await run('readwrite', (s) => s.put(rec));
  return r !== null;
}

export function loadPosterImage(id: string): Promise<StoredPosterImage | null> {
  return run<StoredPosterImage>('readonly', (s) => s.get(id) as IDBRequest<StoredPosterImage>);
}

export async function deletePosterImage(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id));
}

/** Remove stored pictures no poster refers to any more. */
export async function prunePosterImages(keepIds: ReadonlySet<string>): Promise<void> {
  const keys = await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
  if (!keys) return;
  for (const k of keys) if (typeof k === 'string' && !keepIds.has(k)) await deletePosterImage(k);
}

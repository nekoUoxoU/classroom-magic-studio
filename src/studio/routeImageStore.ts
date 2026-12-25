import { imageRef } from './routeScene';

/**
 * The user's own paper and magic circle pictures that belong to camera routes, kept in IndexedDB
 * under the name the route refers to them by. Every function fails soft.
 */

const DB_NAME = 'classroom-studio-route-images';
const STORE = 'images';

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          // Only a finished transaction is really on disk.
          tx.oncomplete = () => resolve(req.result ?? null);
          tx.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
        db.close(); // once the transaction is done
      };
    } catch {
      resolve(null);
    }
  });
}

/** Stores the pictures; false when the browser refused one of them. */
export async function saveRouteImages(dataUrls: string[]): Promise<boolean> {
  const done = await Promise.all(dataUrls.map((url) => run('readwrite', (s) => s.put(url, imageRef(url)))));
  return done.every((key) => key !== null);
}

/** The pictures by name; what is not in this browser is left out. */
export async function loadRouteImages(names: string[]): Promise<Map<string, string>> {
  const found = await Promise.all(
    names.map(async (name) => [name, await run<unknown>('readonly', (s) => s.get(name))] as const),
  );
  return new Map(found.filter((e): e is [string, string] => typeof e[1] === 'string'));
}

/** Removes pictures that no route refers to any more. */
export async function pruneRouteImages(names: ReadonlySet<string>): Promise<void> {
  const keys = (await run('readonly', (s) => s.getAllKeys())) ?? [];
  for (const key of keys) if (!names.has(String(key))) await run('readwrite', (s) => s.delete(key));
}

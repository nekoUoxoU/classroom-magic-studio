import { DEFAULT_SKYBOX_SETTINGS, clampSkyboxSettings } from './skybox';
import type { SkyboxAssetMeta, SkyboxSettings } from './types';

const DB_NAME = 'classroom-studio-skybox-db';
const DB_VERSION = 1;
const STORE_NAME = 'skybox_assets';
const SETTINGS_STORAGE_KEY = 'classroom-studio-skybox-settings-v1';

export interface StoredSkyboxRecord {
  id: string;
  meta: SkyboxAssetMeta;
  buffer: ArrayBuffer;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSkyboxRecordToDb(
  meta: SkyboxAssetMeta,
  buffer: ArrayBuffer,
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredSkyboxRecord = { id: meta.id, meta, buffer };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore quota or private-mode IDB errors gracefully
  } finally {
    db.close();
  }
}

export async function loadAllSkyboxRecordsFromDb(): Promise<StoredSkyboxRecord[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    return await new Promise<StoredSkyboxRecord[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result)
          ? (req.result as StoredSkyboxRecord[])
          : [];
        rows.sort((a, b) => (b.meta?.createdAt ?? 0) - (a.meta?.createdAt ?? 0));
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  } finally {
    db.close();
  }
}

export async function deleteSkyboxRecordFromDb(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore errors
  } finally {
    db.close();
  }
}

export function loadSavedSkyboxSettings(): SkyboxSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SKYBOX_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SkyboxSettings>;
    return clampSkyboxSettings(DEFAULT_SKYBOX_SETTINGS, parsed);
  } catch {
    return DEFAULT_SKYBOX_SETTINGS;
  }
}

export function saveSkyboxSettings(settings: SkyboxSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

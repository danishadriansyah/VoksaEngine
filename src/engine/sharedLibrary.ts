import type { AssetRecord } from '../types/project';

const LIB_DB_NAME = 'voksa_shared_asset_library_v1';
const LIB_STORE = 'assets';

export interface SharedLibraryItem {
  id: string;
  savedAt: number;
  asset: AssetRecord;
}

// In-memory fallback for headless / Vitest environments without IndexedDB
const memoryFallback = new Map<string, SharedLibraryItem>();

function openLibraryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(LIB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(LIB_STORE)) {
          db.createObjectStore(LIB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listSharedLibraryAssets(): Promise<SharedLibraryItem[]> {
  const db = await openLibraryDb();
  if (!db) {
    return Array.from(memoryFallback.values()).sort(
      (a, b) => b.savedAt - a.savedAt
    );
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LIB_STORE, 'readonly');
      const req = tx.objectStore(LIB_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as SharedLibraryItem[]) ?? [];
        db.close();
        resolve(items.sort((a, b) => b.savedAt - a.savedAt));
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function saveAssetToSharedLibrary(
  asset: AssetRecord
): Promise<SharedLibraryItem> {
  const cloned = JSON.parse(JSON.stringify(asset)) as AssetRecord;
  const item: SharedLibraryItem = {
    id: cloned.id,
    savedAt: Date.now(),
    asset: cloned,
  };

  const db = await openLibraryDb();
  if (!db) {
    memoryFallback.set(item.id, item);
    return item;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LIB_STORE, 'readwrite');
      tx.objectStore(LIB_STORE).put(item);
      tx.oncomplete = () => {
        db.close();
        resolve(item);
      };
      tx.onerror = () => {
        db.close();
        resolve(item);
      };
    } catch {
      db.close();
      resolve(item);
    }
  });
}

export async function deleteAssetFromSharedLibrary(id: string): Promise<void> {
  const db = await openLibraryDb();
  if (!db) {
    memoryFallback.delete(id);
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LIB_STORE, 'readwrite');
      tx.objectStore(LIB_STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

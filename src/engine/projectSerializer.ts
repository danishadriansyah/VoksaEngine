import type { VoksaProject } from '../types/project';

const DB_NAME = 'voksa_engine_storage';
const STORE_NAME = 'projects';
const AUTOSAVE_KEY = 'autosave_v5';

export function serializeProject(project: VoksaProject): string {
  return JSON.stringify(project, null, 2);
}

export function deserializeProject(jsonText: string): VoksaProject {
  const parsed = JSON.parse(jsonText) as Partial<VoksaProject>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid .voksa.json: expected a JSON object.');
  }
  if (parsed.version !== 1) {
    throw new Error(`Unsupported Voksa project version: ${String(parsed.version)}`);
  }
  if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    throw new Error('Invalid .voksa.json: project has no scenes.');
  }
  if (!parsed.assets || typeof parsed.assets !== 'object') {
    throw new Error('Invalid .voksa.json: missing assets registry.');
  }
  if (!parsed.settings || typeof parsed.settings !== 'object') {
    throw new Error('Invalid .voksa.json: missing project settings.');
  }
  return parsed as VoksaProject;
}

export function downloadProjectFile(project: VoksaProject): string {
  const safeName =
    project.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'voksa_project';
  const filename = `${safeName}.voksa.json`;
  const blob = new Blob([serializeProject(project)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveProjectToIndexedDb(
  project: VoksaProject
): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(project, AUTOSAVE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadProjectFromIndexedDb(): Promise<VoksaProject | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(AUTOSAVE_KEY);
      req.onsuccess = () => {
        const val = req.result as VoksaProject | undefined;
        db.close();
        if (val && val.version === 1 && Array.isArray(val.scenes) && val.scenes.length > 0) {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

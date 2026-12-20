import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VIRTUAL_ID = 'virtual:voksa-offline-three';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const VENDOR_MAP = {
  'vendor/three.module.js': 'node_modules/three/build/three.module.js',
  'vendor/three.core.js': 'node_modules/three/build/three.core.js',
  'vendor/addons/loaders/GLTFLoader.js':
    'node_modules/three/examples/jsm/loaders/GLTFLoader.js',
  'vendor/addons/utils/BufferGeometryUtils.js':
    'node_modules/three/examples/jsm/utils/BufferGeometryUtils.js',
};

export function voksaOfflineThreePlugin() {
  return {
    name: 'voksa-offline-three-vendor',
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      return null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const files = {};
      for (const [zipPath, relPath] of Object.entries(VENDOR_MAP)) {
        const abs = path.resolve(__dirname, relPath);
        files[zipPath] = fs.readFileSync(abs, 'utf-8');
      }
      return `export const OFFLINE_THREE_VENDOR_FILES = ${JSON.stringify(files)};\n`;
    },
  };
}

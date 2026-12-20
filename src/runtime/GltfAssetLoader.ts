import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface CachedModel {
  signature: string;
  template: THREE.Group;
}

export class GltfAssetLoader {
  private loader = new GLTFLoader();
  private cache = new Map<string, CachedModel>();
  private inFlight = new Map<string, Promise<THREE.Group>>();

  async loadClone(
    assetId: string,
    dataUrl: string,
    castShadow: boolean,
    receiveShadow: boolean,
    entityId: string
  ): Promise<THREE.Group> {
    const signature = `${assetId}:${dataUrl.length}`;
    let template = this.cache.get(assetId);

    if (!template || template.signature !== signature) {
      let pending = this.inFlight.get(signature);
      if (!pending) {
        pending = new Promise<THREE.Group>((resolve, reject) => {
          this.loader.load(
            dataUrl,
            (gltf) => {
              const root = gltf.scene || new THREE.Group();
              this.cache.set(assetId, { signature, template: root });
              this.inFlight.delete(signature);
              resolve(root);
            },
            undefined,
            (err) => {
              this.inFlight.delete(signature);
              reject(err instanceof Error ? err : new Error('Failed to load GLB/GLTF'));
            }
          );
        });
        this.inFlight.set(signature, pending);
      }
      const loaded = await pending;
      template = { signature, template: loaded };
    }

    const clone = template.template.clone(true);
    clone.traverse((child) => {
      child.userData.entityId = entityId;
      if (child instanceof THREE.Mesh) {
        child.castShadow = castShadow;
        child.receiveShadow = receiveShadow;
      }
    });
    return clone;
  }

  dispose(): void {
    this.cache.clear();
    this.inFlight.clear();
  }
}

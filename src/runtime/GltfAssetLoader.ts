import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

interface CachedModel {
  signature: string;
  template: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface LoadedGltfClone {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  clipNames: string[];
}

export class GltfAssetLoader {
  private loader = new GLTFLoader();
  private cache = new Map<string, CachedModel>();
  private inFlight = new Map<string, Promise<CachedModel>>();

  getCachedClipNames(assetId: string): string[] {
    const cached = this.cache.get(assetId);
    if (!cached) return [];
    return cached.animations.map((a) => a.name).filter(Boolean);
  }

  async loadCloneWithAnimations(
    assetId: string,
    dataUrl: string,
    castShadow: boolean,
    receiveShadow: boolean,
    entityId: string
  ): Promise<LoadedGltfClone> {
    const signature = `${assetId}:${dataUrl.length}`;
    let cached = this.cache.get(assetId);

    if (!cached || cached.signature !== signature) {
      let pending = this.inFlight.get(signature);
      if (!pending) {
        pending = new Promise<CachedModel>((resolve, reject) => {
          this.loader.load(
            dataUrl,
            (gltf) => {
              const root = gltf.scene || new THREE.Group();
              const entry: CachedModel = {
                signature,
                template: root,
                animations: gltf.animations ?? [],
              };
              this.cache.set(assetId, entry);
              this.inFlight.delete(signature);
              resolve(entry);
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
      cached = await pending;
    }

    // Use SkeletonUtils.clone so SkinnedMesh skeletons get independent bone hierarchies!
    const clone = cloneSkinned(cached.template) as THREE.Group;
    clone.traverse((child) => {
      child.userData.entityId = entityId;
      if (child instanceof THREE.Mesh) {
        child.castShadow = castShadow;
        child.receiveShadow = receiveShadow;
      }
    });
    return {
      group: clone,
      animations: cached.animations,
      clipNames: cached.animations.map((a) => a.name).filter(Boolean),
    };
  }

  async loadClone(
    assetId: string,
    dataUrl: string,
    castShadow: boolean,
    receiveShadow: boolean,
    entityId: string
  ): Promise<THREE.Group> {
    const res = await this.loadCloneWithAnimations(
      assetId,
      dataUrl,
      castShadow,
      receiveShadow,
      entityId
    );
    return res.group;
  }

  dispose(): void {
    this.cache.clear();
    this.inFlight.clear();
  }
}

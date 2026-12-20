import * as THREE from 'three';

interface CachedBaseTexture {
  texture: THREE.Texture;
  dataUrl: string;
}

/**
 * Caches decoded HTMLImageElement textures and creates crisp NearestFilter clones
 * per SpriteRenderer instance so each entity can slice its own UV frame independently.
 */
export class TextureCache {
  private baseTextures = new Map<string, CachedBaseTexture>();
  private loadingPromises = new Map<string, Promise<THREE.Texture>>();

  async getSpriteTextureInstance(
    assetId: string,
    dataUrl: string
  ): Promise<THREE.Texture> {
    const base = await this.getOrLoadBase(assetId, dataUrl);
    const cloned = base.clone();
    cloned.image = base.image;
    this.applyPixelArtSampling(cloned);
    cloned.needsUpdate = true;
    return cloned;
  }

  private async getOrLoadBase(
    assetId: string,
    dataUrl: string
  ): Promise<THREE.Texture> {
    const existing = this.baseTextures.get(assetId);
    if (existing && existing.dataUrl === dataUrl) {
      return existing.texture;
    }

    const pendingKey = `${assetId}:${dataUrl.length}:${dataUrl.slice(-24)}`;
    const pending = this.loadingPromises.get(pendingKey);
    if (pending) return pending;

    const promise = new Promise<THREE.Texture>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const tex = new THREE.Texture(img);
        this.applyPixelArtSampling(tex);
        tex.needsUpdate = true;
        if (existing) {
          existing.texture.dispose();
        }
        this.baseTextures.set(assetId, { texture: tex, dataUrl });
        this.loadingPromises.delete(pendingKey);
        resolve(tex);
      };
      img.onerror = () => {
        this.loadingPromises.delete(pendingKey);
        reject(new Error(`Failed to decode texture for asset '${assetId}'.`));
      };
      img.src = dataUrl;
    });

    this.loadingPromises.set(pendingKey, promise);
    return promise;
  }

  private applyPixelArtSampling(tex: THREE.Texture): void {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }

  dispose(): void {
    for (const entry of this.baseTextures.values()) {
      entry.texture.dispose();
    }
    this.baseTextures.clear();
    this.loadingPromises.clear();
  }
}

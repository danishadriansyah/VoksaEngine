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
    const base = await this.getOrLoadBase(assetId, dataUrl, THREE.SRGBColorSpace);
    const cloned = base.clone();
    cloned.image = base.image;
    this.applyPixelArtSampling(cloned, THREE.SRGBColorSpace);
    cloned.needsUpdate = true;
    return cloned;
  }

  async getNormalMapTextureInstance(
    assetId: string,
    dataUrl: string
  ): Promise<THREE.Texture> {
    const base = await this.getOrLoadBase(
      `${assetId}::normal`,
      dataUrl,
      THREE.NoColorSpace
    );
    const cloned = base.clone();
    cloned.image = base.image;
    this.applyPixelArtSampling(cloned, THREE.NoColorSpace);
    cloned.needsUpdate = true;
    return cloned;
  }

  private async getOrLoadBase(
    cacheKey: string,
    dataUrl: string,
    colorSpace: THREE.ColorSpace
  ): Promise<THREE.Texture> {
    const existing = this.baseTextures.get(cacheKey);
    if (existing && existing.dataUrl === dataUrl) {
      return existing.texture;
    }

    const pendingKey = `${cacheKey}:${dataUrl.length}:${dataUrl.slice(-24)}`;
    const pending = this.loadingPromises.get(pendingKey);
    if (pending) return pending;

    const promise = new Promise<THREE.Texture>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const tex = new THREE.Texture(img);
        this.applyPixelArtSampling(tex, colorSpace);
        tex.needsUpdate = true;
        if (existing) {
          existing.texture.dispose();
        }
        this.baseTextures.set(cacheKey, { texture: tex, dataUrl });
        this.loadingPromises.delete(pendingKey);
        resolve(tex);
      };
      img.onerror = () => {
        this.loadingPromises.delete(pendingKey);
        reject(new Error(`Failed to decode texture for asset '${cacheKey}'.`));
      };
      img.src = dataUrl;
    });

    this.loadingPromises.set(pendingKey, promise);
    return promise;
  }

  private applyPixelArtSampling(
    tex: THREE.Texture,
    colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace
  ): void {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = colorSpace;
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

import * as THREE from 'three';
import { getOrGenerateNormalMapDataUrl } from '../engine/normalMapGenerator';
import {
  computeFrameUv,
  resolveTagFrameRange,
} from '../engine/voksaPixelImporter';
import type {
  ShaderEffectComponent,
  SpriteRendererComponent,
} from '../types/components';
import type {
  AssetRecord,
  SpritesheetAsset,
  TextureAsset,
} from '../types/project';
import {
  createSpriteFxShaderMaterial,
  updateSpriteFxMaterialUniforms,
} from './ShaderEffectHelper';
import type { TextureCache } from './TextureCache';

export class Sprite25DInstance {
  readonly mesh: THREE.Mesh;
  private texture: THREE.Texture | null = null;
  private normalTexture: THREE.Texture | null = null;
  private depthMaterial: THREE.MeshDepthMaterial | null = null;
  private asset: SpritesheetAsset | TextureAsset | null = null;
  private component: SpriteRendererComponent;
  private frameIndex = 0;
  private elapsedMs = 0;
  private textureVersion = 0;
  private normalVersion = 0;
  private lastAssetSignature = '';
  private lastNormalSignature = '';
  private lastActiveTag = '';
  private lastGeomSignature = '';
  private lastLit = true;
  private shaderFx: ShaderEffectComponent | null = null;
  private hasActiveShaderFx = false;
  private fxClock = 0;

  constructor(component: SpriteRendererComponent, entityId: string) {
    this.component = component;
    this.lastActiveTag = component.activeTag;
    this.lastLit = component.lit;
    const geom = new THREE.PlaneGeometry(1, 1);
    const mat = this.createMaterial(component, null);
    this.mesh = new THREE.Mesh(geom, mat);
    this.mesh.userData.entityId = entityId;
    this.mesh.castShadow = component.castShadow;
    this.mesh.receiveShadow = component.receiveShadow;
    this.frameIndex = Math.max(0, component.currentFrame);
    this.applyPivotAndGeometry(1, 1, component.pivotY);
  }

  updateConfig(
    component: SpriteRendererComponent,
    asset: AssetRecord | undefined,
    textureCache: TextureCache,
    shaderFx?: ShaderEffectComponent
  ): void {
    this.component = component;
    const nextFx =
      shaderFx && shaderFx.enabled && shaderFx.preset !== 'none'
        ? shaderFx
        : null;
    const fxChanged = Boolean(nextFx) !== this.hasActiveShaderFx;
    this.shaderFx = nextFx;
    this.hasActiveShaderFx = Boolean(nextFx);

    const validAsset =
      asset && (asset.kind === 'spritesheet' || asset.kind === 'texture')
        ? asset
        : null;
    this.asset = validAsset;

    if (this.lastActiveTag !== component.activeTag) {
      this.lastActiveTag = component.activeTag;
      if (validAsset?.kind === 'spritesheet') {
        const range = resolveTagFrameRange(validAsset.metadata, component.activeTag);
        this.frameIndex = range.from;
        this.elapsedMs = 0;
      }
    } else if (!component.playing) {
      this.frameIndex = Math.max(0, component.currentFrame);
    }

    const assetSig = validAsset
      ? `${validAsset.id}:${validAsset.importedAt}:${validAsset.imageDataUrl.length}`
      : 'none';

    const wantsNormal = Boolean(
      validAsset && component.lit && component.useNormalMap !== false
    );
    const normalSig = wantsNormal && validAsset
      ? `${validAsset.id}:${validAsset.importedAt}:${
          validAsset.normalMapDataUrl
            ? `baked:${validAsset.normalMapDataUrl.length}:${validAsset.normalMapDataUrl.slice(-16)}`
            : `auto:${validAsset.imageDataUrl.length}`
        }`
      : 'off';

    if (assetSig !== this.lastAssetSignature) {
      this.lastAssetSignature = assetSig;
      this.lastLit = component.lit;
      this.loadAssetTexture(validAsset, textureCache);
    } else if (this.lastLit !== component.lit || fxChanged) {
      this.lastLit = component.lit;
      this.rebuildMaterial();
    } else {
      this.syncMaterialProps();
    }

    if (normalSig !== this.lastNormalSignature) {
      this.lastNormalSignature = normalSig;
      this.loadNormalMapTexture(wantsNormal ? validAsset : null, textureCache);
    }

    this.updateDimensions();
    this.applyCurrentFrameUv();

    this.mesh.castShadow = component.castShadow;
    this.mesh.receiveShadow = component.receiveShadow;
  }

  private loadNormalMapTexture(
    asset: SpritesheetAsset | TextureAsset | null,
    textureCache: TextureCache
  ): void {
    const version = ++this.normalVersion;
    if (!asset) {
      this.disposeNormalTexture();
      this.syncMaterialProps();
      return;
    }

    const resolveDataUrl = asset.normalMapDataUrl
      ? Promise.resolve({
          cacheKey: asset.id,
          dataUrl: asset.normalMapDataUrl,
        })
      : getOrGenerateNormalMapDataUrl(asset.imageDataUrl).then((dataUrl) => ({
          cacheKey: `${asset.id}:auto`,
          dataUrl,
        }));

    resolveDataUrl
      .then(({ cacheKey, dataUrl }) =>
        textureCache.getNormalMapTextureInstance(cacheKey, dataUrl)
      )
      .then((normTex) => {
        if (version !== this.normalVersion) {
          normTex.dispose();
          return;
        }
        this.disposeNormalTexture();
        this.normalTexture = normTex;
        this.applyCurrentFrameUv();
        this.syncMaterialProps();
      })
      .catch(() => {
        // Ignore broken normal generation; diffuse lighting remains intact
      });
  }

  private loadAssetTexture(
    asset: SpritesheetAsset | TextureAsset | null,
    textureCache: TextureCache
  ): void {
    const version = ++this.textureVersion;
    if (!asset) {
      this.disposeTexture();
      this.rebuildMaterial();
      return;
    }

    textureCache
      .getSpriteTextureInstance(asset.id, asset.imageDataUrl)
      .then((tex) => {
        if (version !== this.textureVersion) {
          tex.dispose();
          return;
        }
        this.disposeTexture();
        this.texture = tex;
        if (asset.kind === 'spritesheet') {
          const range = resolveTagFrameRange(
            asset.metadata,
            this.component.activeTag
          );
          if (this.frameIndex < range.from || this.frameIndex > range.to) {
            this.frameIndex = range.from;
          }
        }
        this.rebuildMaterial();
        this.updateDimensions();
        this.applyCurrentFrameUv();
      })
      .catch(() => {
        // Ignore broken texture load; keep fallback plane
      });
  }

  private createMaterial(
    comp: SpriteRendererComponent,
    map: THREE.Texture | null
  ): THREE.Material {
    const color = new THREE.Color(comp.tint || '#ffffff');
    const transparent = comp.opacity < 0.999;

    if (comp.lit) {
      const useNormal = comp.useNormalMap !== false && Boolean(this.normalTexture);
      const scale = Math.max(0.05, comp.normalScale ?? 1.2);
      return new THREE.MeshStandardMaterial({
        map,
        normalMap: useNormal ? this.normalTexture : null,
        normalScale: new THREE.Vector2(
          comp.flipX ? -scale : scale,
          comp.flipY ? -scale : scale
        ),
        color,
        roughness: useNormal ? 0.78 : 0.92,
        metalness: 0.0,
        alphaTest: map ? 0.5 : 0,
        transparent,
        opacity: comp.opacity,
        side: THREE.DoubleSide,
      });
    }

    return new THREE.MeshBasicMaterial({
      map,
      color,
      alphaTest: map ? 0.5 : 0,
      transparent,
      opacity: comp.opacity,
      side: THREE.DoubleSide,
    });
  }

  private rebuildMaterial(): void {
    const oldMat = this.mesh.material;
    if (Array.isArray(oldMat)) oldMat.forEach((m) => m.dispose());
    else oldMat.dispose();

    this.mesh.material =
      this.shaderFx && this.texture
        ? createSpriteFxShaderMaterial(
            this.texture,
            this.shaderFx,
            this.component.tint,
            this.component.opacity
          )
        : this.createMaterial(this.component, this.texture);

    if (this.depthMaterial) {
      this.depthMaterial.dispose();
      this.depthMaterial = null;
    }

    if (this.texture) {
      this.depthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: this.texture,
        alphaTest: 0.5,
      });
      this.mesh.customDepthMaterial = this.depthMaterial;
    } else {
      this.mesh.customDepthMaterial = undefined;
    }
  }

  private syncMaterialProps(): void {
    if (this.mesh.material instanceof THREE.ShaderMaterial && this.shaderFx && this.texture) {
      updateSpriteFxMaterialUniforms(
        this.mesh.material,
        this.texture,
        this.shaderFx,
        this.component.tint,
        this.component.opacity,
        this.fxClock
      );
      return;
    }
    const mat = this.mesh.material as
      | THREE.MeshStandardMaterial
      | THREE.MeshBasicMaterial;
    mat.color.set(this.component.tint || '#ffffff');
    mat.opacity = this.component.opacity;
    mat.transparent = this.component.opacity < 0.999;
    mat.alphaTest = this.texture ? 0.5 : 0;
    if (mat instanceof THREE.MeshStandardMaterial) {
      const useNormal =
        this.component.useNormalMap !== false && Boolean(this.normalTexture);
      const nextNormal = useNormal ? this.normalTexture : null;
      if (mat.normalMap !== nextNormal) {
        mat.normalMap = nextNormal;
      }
      const scale = Math.max(0.05, this.component.normalScale ?? 1.2);
      mat.normalScale.set(
        this.component.flipX ? -scale : scale,
        this.component.flipY ? -scale : scale
      );
      mat.roughness = useNormal ? 0.78 : 0.92;
    }
    mat.needsUpdate = true;
  }

  private updateDimensions(): void {
    const ppu = Math.max(1, this.component.pixelsPerUnit || 32);
    let worldW = 1;
    let worldH = 1;

    if (this.asset?.kind === 'spritesheet') {
      worldW = this.asset.metadata.meta.tileWidth / ppu;
      worldH = this.asset.metadata.meta.tileHeight / ppu;
    } else if (this.asset?.kind === 'texture') {
      worldW = this.asset.width / ppu;
      worldH = this.asset.height / ppu;
    }

    this.applyPivotAndGeometry(worldW, worldH, this.component.pivotY);
  }

  private applyPivotAndGeometry(
    w: number,
    h: number,
    pivotY: 'bottom' | 'center'
  ): void {
    const geomSig = `${w.toFixed(4)}:${h.toFixed(4)}:${pivotY}`;
    if (geomSig === this.lastGeomSignature) return;
    this.lastGeomSignature = geomSig;

    this.mesh.geometry.dispose();
    const geom = new THREE.PlaneGeometry(w, h);
    if (pivotY === 'bottom') {
      geom.translate(0, h / 2, 0);
    }
    this.mesh.geometry = geom;
  }

  private applyCurrentFrameUv(): void {
    if (!this.texture || !this.asset) return;

    if (this.asset.kind === 'spritesheet') {
      const frames = this.asset.metadata.frames;
      if (frames.length === 0) return;
      const clampedIdx = Math.max(
        0,
        Math.min(frames.length - 1, Math.trunc(this.frameIndex))
      );
      const frame = frames[clampedIdx];
      const uv = computeFrameUv(
        frame,
        this.asset.sheetWidth,
        this.asset.sheetHeight,
        this.component.flipX,
        this.component.flipY
      );
      this.texture.repeat.set(uv.repeatX, uv.repeatY);
      this.texture.offset.set(uv.offsetX, uv.offsetY);
      if (this.normalTexture) {
        this.normalTexture.repeat.set(uv.repeatX, uv.repeatY);
        this.normalTexture.offset.set(uv.offsetX, uv.offsetY);
      }
    } else {
      const rx = this.component.flipX ? -1 : 1;
      const ry = this.component.flipY ? -1 : 1;
      const ox = this.component.flipX ? 1 : 0;
      const oy = this.component.flipY ? 1 : 0;
      this.texture.repeat.set(rx, ry);
      this.texture.offset.set(ox, oy);
      if (this.normalTexture) {
        this.normalTexture.repeat.set(rx, ry);
        this.normalTexture.offset.set(ox, oy);
      }
    }
  }

  tick(dtSeconds: number, allowPlayback: boolean): number | null {
    if (this.mesh.material instanceof THREE.ShaderMaterial && this.shaderFx && this.texture) {
      this.fxClock += dtSeconds;
      updateSpriteFxMaterialUniforms(
        this.mesh.material,
        this.texture,
        this.shaderFx,
        this.component.tint,
        this.component.opacity,
        this.fxClock
      );
    }

    if (
      !allowPlayback ||
      !this.component.playing ||
      this.asset?.kind !== 'spritesheet'
    ) {
      return null;
    }

    const { metadata } = this.asset;
    const range = resolveTagFrameRange(metadata, this.component.activeTag);
    if (range.to <= range.from) {
      if (this.frameIndex !== range.from) {
        this.frameIndex = range.from;
        this.applyCurrentFrameUv();
        return this.frameIndex;
      }
      return null;
    }

    const speed = Math.max(0.05, this.component.playbackSpeed || 1);
    this.elapsedMs += dtSeconds * 1000 * speed;

    const current = metadata.frames[this.frameIndex] ?? metadata.frames[range.from];
    const duration = Math.max(16, current?.durationMs ?? 125);

    if (this.elapsedMs >= duration) {
      this.elapsedMs %= duration;
      let nextFrame = this.frameIndex + 1;
      if (nextFrame > range.to) {
        nextFrame = this.component.loop ? range.from : range.to;
      }
      if (nextFrame !== this.frameIndex) {
        this.frameIndex = nextFrame;
        this.applyCurrentFrameUv();
        return this.frameIndex;
      }
    }
    return null;
  }

  getEventsForFrame(frameIndex: number) {
    return (this.component.animationEvents ?? []).filter(
      (ev) => ev.frameIndex === frameIndex
    );
  }

  updateBillboard(camera: THREE.Camera): void {
    if (this.component.billboard === 'none') {
      this.mesh.rotation.set(0, 0, 0);
      return;
    }

    if (this.component.billboard === 'full') {
      const parentQuat = new THREE.Quaternion();
      if (this.mesh.parent) {
        this.mesh.parent.getWorldQuaternion(parentQuat);
        parentQuat.invert();
      }
      this.mesh.quaternion.copy(parentQuat).multiply(camera.quaternion);
      return;
    }

    // y-axis cylindrical billboard (ideal for HD-2D / Octopath-style sprites)
    const camWorldPos = new THREE.Vector3();
    const spriteWorldPos = new THREE.Vector3();
    camera.getWorldPosition(camWorldPos);
    this.mesh.getWorldPosition(spriteWorldPos);
    const dx = camWorldPos.x - spriteWorldPos.x;
    const dz = camWorldPos.z - spriteWorldPos.z;
    const targetYaw = Math.atan2(dx, dz);

    let parentYaw = 0;
    if (this.mesh.parent) {
      const parentEuler = new THREE.Euler().setFromQuaternion(
        this.mesh.parent.getWorldQuaternion(new THREE.Quaternion()),
        'YXZ'
      );
      parentYaw = parentEuler.y;
    }
    this.mesh.rotation.set(0, targetYaw - parentYaw, 0);
  }

  private disposeTexture(): void {
    if (this.texture) {
      this.texture.dispose();
      this.texture = null;
    }
  }

  private disposeNormalTexture(): void {
    if (this.normalTexture) {
      this.normalTexture.dispose();
      this.normalTexture = null;
    }
  }

  dispose(): void {
    this.disposeTexture();
    this.disposeNormalTexture();
    if (this.depthMaterial) {
      this.depthMaterial.dispose();
      this.depthMaterial = null;
    }
    this.mesh.geometry.dispose();
    const mat = this.mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat.dispose();
  }
}

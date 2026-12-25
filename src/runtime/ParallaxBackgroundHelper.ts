import * as THREE from 'three';
import type { ParallaxLayerComponent, ParallaxPreset } from '../types/components';
import type { AssetRecord } from '../types/project';
import type { TextureCache } from './TextureCache';

const proceduralParallaxCache = new Map<ParallaxPreset, THREE.CanvasTexture>();

function createProceduralParallaxTexture(
  preset: ParallaxPreset
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = proceduralParallaxCache.get(preset);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (preset === 'sanctum_pillars') {
    // Deep gothic forge pillars + distant glowing ember arches
    const grad = ctx.createLinearGradient(0, 0, 0, 96);
    grad.addColorStop(0, '#0d0f18');
    grad.addColorStop(0.6, '#151927');
    grad.addColorStop(1, '#23191d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 160, 96);

    // Distant embers / torches
    for (let i = 0; i < 4; i++) {
      const gx = i * 40 + 20;
      ctx.fillStyle = 'rgba(224, 122, 66, 0.22)';
      ctx.fillRect(gx - 8, 44, 16, 22);
      ctx.fillStyle = '#e07a42';
      ctx.fillRect(gx - 2, 50, 4, 6);
      ctx.fillStyle = '#ffb692';
      ctx.fillRect(gx - 1, 51, 2, 3);
    }

    // Repeating stone pillars & arches
    for (let x = 0; x < 160; x += 40) {
      ctx.fillStyle = '#1b2030';
      ctx.fillRect(x, 6, 12, 90);
      ctx.fillStyle = '#252c40';
      ctx.fillRect(x + 2, 6, 3, 90);
      ctx.fillStyle = '#121520';
      ctx.fillRect(x + 10, 6, 2, 90);
      // Arch lintel
      ctx.fillStyle = '#1b2030';
      ctx.fillRect(x, 0, 40, 10);
      ctx.fillRect(x + 12, 10, 6, 4);
      ctx.fillRect(x + 34, 10, 6, 4);
    }
  } else if (preset === 'distant_mountains') {
    const grad = ctx.createLinearGradient(0, 0, 0, 96);
    grad.addColorStop(0, '#0c1020');
    grad.addColorStop(0.65, '#1b243b');
    grad.addColorStop(1, '#2c293d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 160, 96);

    // Distant ridge
    ctx.fillStyle = '#1d2640';
    for (let x = 0; x < 160; x++) {
      const h = Math.floor(38 + Math.sin((x / 160) * Math.PI * 4) * 14 + Math.cos((x / 160) * Math.PI * 8) * 6);
      ctx.fillRect(x, h, 1, 96 - h);
    }
    // Foreground mountain silhouette
    ctx.fillStyle = '#131829';
    for (let x = 0; x < 160; x++) {
      const h = Math.floor(54 + Math.sin(((x + 30) / 160) * Math.PI * 4) * 16 + Math.sin((x / 160) * Math.PI * 12) * 4);
      ctx.fillRect(x, h, 1, 96 - h);
    }
  } else if (preset === 'starfield') {
    ctx.fillStyle = '#090b13';
    ctx.fillRect(0, 0, 160, 96);
    const stars = [
      [12, 14], [34, 22], [58, 9], [82, 31], [104, 16], [128, 25], [148, 12],
      [20, 48], [46, 62], [72, 44], [96, 58], [118, 42], [142, 66],
      [26, 78], [64, 82], [110, 74], [136, 86],
    ];
    stars.forEach(([sx, sy], i) => {
      ctx.fillStyle = i % 3 === 0 ? '#5cd6ed' : i % 4 === 0 ? '#ffb692' : '#e3e2e8';
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
    });
  } else {
    // dungeon_bricks
    ctx.fillStyle = '#151722';
    ctx.fillRect(0, 0, 160, 96);
    ctx.fillStyle = '#1f2333';
    for (let row = 0; row < 12; row++) {
      const y = row * 8;
      const off = (row % 2) * 8;
      for (let col = -1; col < 11; col++) {
        ctx.fillRect(col * 16 + off + 1, y + 1, 14, 6);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  proceduralParallaxCache.set(preset, tex);
  return tex;
}

/**
 * Pure Three.js Parallax2D / HD-2D Backdrop Plane (zero React).
 * Scrolls texture UV smoothly with camera movement + optional autoScrollX.
 */
export class ParallaxLayerInstance {
  readonly mesh: THREE.Mesh;
  private comp: ParallaxLayerComponent;
  private texture: THREE.Texture | null = null;
  private ownsTexture = false;
  private lastSig = '';
  private autoOffset = 0;
  private loadVersion = 0;
  private camWorldPos = new THREE.Vector3();

  constructor(comp: ParallaxLayerComponent, entityId: string) {
    this.comp = comp;
    const geom = new THREE.PlaneGeometry(
      Math.max(1, comp.width || 34),
      Math.max(1, comp.height || 12)
    );
    const mat = new THREE.MeshBasicMaterial({
      color: comp.tint || '#ffffff',
      transparent: true,
      opacity: comp.opacity ?? 0.9,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geom, mat);
    this.mesh.userData.entityId = entityId;
    this.mesh.position.z = comp.depthZ ?? -5.5;
    this.mesh.renderOrder = -10;
  }

  update(
    comp: ParallaxLayerComponent,
    asset: AssetRecord | undefined,
    textureCache: TextureCache
  ): void {
    this.comp = comp;
    this.mesh.visible = comp.enabled;
    this.mesh.position.z = comp.depthZ ?? -5.5;

    const validAsset =
      asset && (asset.kind === 'texture' || asset.kind === 'spritesheet')
        ? asset
        : null;

    const sig = `${comp.preset}:${validAsset?.id ?? ''}:${validAsset?.importedAt ?? 0}:${comp.width}:${comp.height}:${comp.repeatX}:${comp.tint}:${comp.opacity}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    // Resize plane geometry cleanly
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.PlaneGeometry(
      Math.max(1, comp.width || 34),
      Math.max(1, comp.height || 12)
    );

    const mat = this.mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(comp.tint || '#ffffff');
    mat.opacity = Math.max(0, Math.min(1, comp.opacity ?? 0.9));

    const version = ++this.loadVersion;
    if (comp.preset === 'custom_texture' && validAsset) {
      textureCache
        .getSpriteTextureInstance(validAsset.id, validAsset.imageDataUrl)
        .then((tex) => {
          if (version !== this.loadVersion) {
            tex.dispose();
            return;
          }
          this.releaseTexture();
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.repeat.set(Math.max(1, comp.repeatX || 4), 1);
          this.texture = tex;
          this.ownsTexture = true;
          mat.map = tex;
          mat.needsUpdate = true;
        })
        .catch(() => {});
      return;
    }

    const base = createProceduralParallaxTexture(comp.preset);
    if (base) {
      this.releaseTexture();
      const cloned = base.clone();
      cloned.image = base.image;
      cloned.magFilter = THREE.NearestFilter;
      cloned.minFilter = THREE.NearestFilter;
      cloned.generateMipmaps = false;
      cloned.colorSpace = THREE.SRGBColorSpace;
      cloned.wrapS = THREE.RepeatWrapping;
      cloned.wrapT = THREE.ClampToEdgeWrapping;
      cloned.repeat.set(Math.max(1, comp.repeatX || 4), 1);
      cloned.needsUpdate = true;
      this.texture = cloned;
      this.ownsTexture = true;
      mat.map = cloned;
      mat.needsUpdate = true;
    }
  }

  syncCamera(camera: THREE.Camera, dt: number): void {
    if (!this.mesh.visible || !this.texture) return;
    camera.getWorldPosition(this.camWorldPos);
    this.autoOffset += (this.comp.autoScrollX || 0) * dt;
    const width = Math.max(1, this.comp.width || 34);
    const repeatX = Math.max(1, this.comp.repeatX || 4);
    const scrollX =
      (this.camWorldPos.x * (this.comp.scrollFactorX ?? 0.28) * repeatX) / width;
    this.texture.offset.x = (scrollX + this.autoOffset) % 1;
    // Follow camera gently on X/Y so the vista never runs out of bounds
    this.mesh.position.x = this.camWorldPos.x * (1 - (this.comp.scrollFactorX ?? 0.28));
    this.mesh.position.y = this.camWorldPos.y * (1 - (this.comp.scrollFactorY ?? 0.08)) * 0.35;
  }

  private releaseTexture(): void {
    if (this.texture && this.ownsTexture) {
      this.texture.dispose();
    }
    this.texture = null;
    this.ownsTexture = false;
  }

  dispose(): void {
    this.loadVersion += 1;
    this.releaseTexture();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

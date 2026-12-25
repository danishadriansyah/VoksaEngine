import * as THREE from 'three';
import {
  computeTileAutoMask,
  getBuiltinTileDef,
  getEffectiveTilemapLayers,
  parseTileKey,
} from '../engine/tilePalette';
import { computeFrameUv } from '../engine/voksaPixelImporter';
import type { TilemapComponent } from '../types/components';
import type { AssetRecord } from '../types/project';
import type { TextureCache } from './TextureCache';

const proceduralMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
const animatedTileTextures: Array<{ tex: THREE.Texture; speedX: number; speedY: number }> = [];

/**
 * Smoothly scrolls animated procedural tiles (Molten Lava, Crystal Water) at 60 FPS.
 */
export function tickAnimatedTileTextures(dt: number): void {
  for (const item of animatedTileTextures) {
    item.tex.offset.x = (item.tex.offset.x + item.speedX * dt) % 1;
    item.tex.offset.y = (item.tex.offset.y + item.speedY * dt) % 1;
  }
}

/**
 * Generates a crisp 16x16 pixel-art tile texture with optional 4-bit cardinal autotiling.
 * autoMask bits: N=1 (above), E=2 (right), S=4 (below), W=8 (left).
 * Exposed sides (bit=0) get highlights, moss tops, or crisp outer trim!
 */
function createProceduralTileTexture(
  tileId: number,
  autoMask: number | null
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const def = getBuiltinTileDef(tileId);
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const hasN = autoMask !== null && (autoMask & 1) !== 0;
  const hasE = autoMask !== null && (autoMask & 2) !== 0;
  const hasS = autoMask !== null && (autoMask & 4) !== 0;
  const hasW = autoMask !== null && (autoMask & 8) !== 0;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = def.baseColor;
  ctx.fillRect(0, 0, 16, 16);

  if (def.pattern === 'stone') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(2, 3, 5, 4);
    ctx.fillRect(9, 9, 5, 4);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(1, 7, 14, 1);
    ctx.fillRect(8, 2, 1, 5);
    ctx.fillRect(4, 8, 1, 6);
  } else if (def.pattern === 'brick') {
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(0, 5, 16, 1);
    ctx.fillRect(0, 11, 16, 1);
    ctx.fillRect(7, 0, 1, 5);
    ctx.fillRect(3, 6, 1, 5);
    ctx.fillRect(12, 6, 1, 5);
    ctx.fillRect(8, 12, 1, 4);
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(1, 1, 5, 1);
    ctx.fillRect(4, 7, 6, 1);
  } else if (def.pattern === 'copper') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = def.baseColor;
    ctx.fillRect(4, 4, 8, 8);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(2, 2, 2, 2);
    ctx.fillRect(12, 2, 2, 2);
    ctx.fillRect(2, 12, 2, 2);
    ctx.fillRect(12, 12, 2, 2);
  } else if (def.pattern === 'moss') {
    // Only grow lush top moss when exposed to open air above (!hasN)
    if (!hasN) {
      ctx.fillStyle = def.accentColor;
      ctx.fillRect(0, 0, 16, 5);
      ctx.fillRect(2, 5, 4, 2);
      ctx.fillRect(10, 5, 4, 3);
      ctx.fillStyle = def.trimColor;
      ctx.fillRect(1, 1, 14, 2);
    } else {
      // Underground earthy stone beneath moss
      ctx.fillStyle = def.trimColor;
      ctx.fillRect(2, 4, 4, 3);
      ctx.fillRect(10, 10, 4, 3);
    }
  } else if (def.pattern === 'crate') {
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = def.baseColor;
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = def.accentColor;
    for (let i = 3; i < 12; i++) {
      ctx.fillRect(i, i, 2, 2);
    }
  } else if (def.pattern === 'crystal') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(5, 5, 6, 6);
    ctx.fillRect(7, 2, 2, 12);
    ctx.fillRect(2, 7, 12, 2);
  } else if (def.pattern === 'pillar') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(3, 1, 3, 14);
    ctx.fillRect(10, 1, 3, 14);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(7, 1, 2, 14);
  } else if (def.pattern === 'hazard') {
    ctx.fillStyle = def.trimColor;
    for (let i = 0; i < 16; i += 4) {
      ctx.fillRect(i, 1, 2, 14);
    }
    ctx.fillStyle = '#14151d';
    ctx.fillRect(0, 12, 16, 4);
  } else if (def.pattern === 'lava') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(0, 2, 16, 4);
    ctx.fillRect(2, 9, 12, 4);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(3, 3, 5, 2);
    ctx.fillRect(9, 10, 4, 2);
  } else if (def.pattern === 'water') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(0, 2, 16, 3);
    ctx.fillRect(0, 9, 16, 3);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(2, 2, 5, 1);
    ctx.fillRect(10, 6, 4, 1);
    ctx.fillRect(4, 10, 6, 1);
  } else if (def.pattern === 'ladder') {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(2, 0, 2, 16);
    ctx.fillRect(12, 0, 2, 16);
    ctx.fillStyle = def.trimColor;
    for (let y = 2; y < 16; y += 4) {
      ctx.fillRect(3, y, 10, 2);
    }
  } else if (def.pattern === 'bounce') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(1, 1, 14, 5);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(3, 2, 10, 2);
    ctx.fillRect(6, 7, 4, 7);
  } else if (def.pattern === 'ice') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = def.trimColor;
    for (let i = 2; i < 12; i += 3) {
      ctx.fillRect(i, 12 - i, 3, 1);
    }
  }

  // Autotile exposed-edge highlights & shadows (skip for transparent ladder/fluid patterns)
  if (def.pattern !== 'ladder' && def.pattern !== 'water' && def.pattern !== 'lava') {
    if (!hasN) {
      ctx.fillStyle = def.pattern === 'moss' ? def.trimColor : def.accentColor;
      ctx.fillRect(0, 0, 16, 2);
    }
    if (!hasW) {
      ctx.fillStyle = def.accentColor;
      ctx.fillRect(0, 0, 1, 16);
    }
    if (!hasS) {
      ctx.fillStyle = def.trimColor;
      ctx.fillRect(0, 14, 16, 2);
    }
    if (!hasE) {
      ctx.fillStyle = def.trimColor;
      ctx.fillRect(15, 0, 1, 16);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (def.animated) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    animatedTileTextures.push({
      tex,
      speedX: def.pattern === 'water' ? 0.35 : 0.22,
      speedY: def.pattern === 'lava' ? 0.08 : 0,
    });
  }
  tex.needsUpdate = true;
  return tex;
}

function getBuiltinTileMaterial(
  tileId: number,
  autoMask: number | null,
  opacity: number
): THREE.MeshStandardMaterial {
  const opKey = Math.round(Math.max(0.1, Math.min(1, opacity)) * 20);
  const key = `${tileId}:${autoMask ?? 'raw'}:${opKey}`;
  let mat = proceduralMaterialCache.get(key);
  if (!mat) {
    const def = getBuiltinTileDef(tileId);
    const map = createProceduralTileTexture(tileId, autoMask);
    const isFluid = def.pattern === 'water' || def.pattern === 'lava';
    const isCutout = def.pattern === 'ladder';
    const transparent = opKey < 20 || def.pattern === 'water' || isCutout;
    const baseOp = def.pattern === 'water' ? 0.72 : 1;
    mat = new THREE.MeshStandardMaterial({
      map: map ?? undefined,
      color: map ? '#ffffff' : def.baseColor,
      roughness:
        def.pattern === 'ice'
          ? 0.18
          : def.pattern === 'copper' || isFluid
            ? 0.42
            : 0.86,
      metalness: def.pattern === 'copper' ? 0.35 : def.pattern === 'ice' ? 0.15 : 0.08,
      emissive:
        def.pattern === 'lava'
          ? new THREE.Color('#c2410c')
          : def.pattern === 'crystal'
            ? new THREE.Color('#134654')
            : def.pattern === 'bounce'
              ? new THREE.Color('#14532d')
              : new THREE.Color('#000000'),
      emissiveIntensity: def.pattern === 'lava' ? 0.85 : 1,
      alphaTest: isCutout ? 0.4 : 0,
      transparent,
      opacity: (opKey / 20) * baseOp,
    });
    proceduralMaterialCache.set(key, mat);
  }
  return mat;
}

export class TilemapInstance {
  readonly group: THREE.Group;
  private entityId: string;
  private lastSignature = '';
  private ownedMaterials: THREE.Material[] = [];
  private ownedTextures: THREE.Texture[] = [];
  private sharedGeom: THREE.BufferGeometry | null = null;
  private buildVersion = 0;

  constructor(entityId: string) {
    this.entityId = entityId;
    this.group = new THREE.Group();
    this.group.userData.entityId = entityId;
  }

  update(
    comp: TilemapComponent,
    asset: AssetRecord | undefined,
    textureCache: TextureCache
  ): void {
    this.group.visible = comp.enabled;
    const layers = getEffectiveTilemapLayers(comp);
    const useAutoTile = comp.autoTile !== false;

    const layerSig = layers
      .map((l) => {
        const entries = Object.entries(l.tiles)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${k}=${v}`)
          .join(',');
        return `${l.id}:${l.visible ? 1 : 0}:${l.zOffset}:${l.opacity}:${entries}`;
      })
      .join('||');

    const sig = `${comp.mode}:${comp.cellSize}:${comp.assetId ?? ''}:${useAutoTile ? 1 : 0}:${layerSig}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const version = ++this.buildVersion;
    this.clearMeshes();

    const cell = Math.max(0.1, comp.cellSize || 1);
    const depth = comp.mode === '3d' ? cell : Math.min(0.45, cell * 0.45);
    this.sharedGeom = new THREE.BoxGeometry(cell, cell, depth);

    const customSheet = asset && asset.kind === 'spritesheet' ? asset : null;

    if (customSheet) {
      this.buildWithCustomSheet(version, layers, cell, customSheet, textureCache);
      return;
    }

    for (const layer of layers) {
      if (!layer.visible) continue;
      for (const [key, tileId] of Object.entries(layer.tiles)) {
        if (!tileId || tileId <= 0) continue;
        const coords = parseTileKey(key);
        if (!coords) continue;
        const [gx, gy, gz] = coords;
        const mask = useAutoTile
          ? computeTileAutoMask(layer.tiles, gx, gy, gz)
          : null;
        const mesh = new THREE.Mesh(
          this.sharedGeom,
          getBuiltinTileMaterial(tileId, mask, layer.opacity ?? 1)
        );
        mesh.position.set(gx * cell, gy * cell, gz * cell + (layer.zOffset || 0));
        mesh.castShadow = layer.collidable !== false;
        mesh.receiveShadow = true;
        mesh.userData.entityId = this.entityId;
        this.group.add(mesh);
      }
    }
  }

  private buildWithCustomSheet(
    version: number,
    layers: ReturnType<typeof getEffectiveTilemapLayers>,
    cell: number,
    sheet: Extract<AssetRecord, { kind: 'spritesheet' }>,
    textureCache: TextureCache
  ): void {
    const uniqueTileIds = Array.from(
      new Set(
        layers
          .filter((l) => l.visible)
          .flatMap((l) => Object.values(l.tiles))
          .filter((id) => id > 0)
      )
    );

    Promise.all(
      uniqueTileIds.map(async (tileId) => {
        const tex = await textureCache.getSpriteTextureInstance(
          sheet.id,
          sheet.imageDataUrl
        );
        const frameIdx = Math.max(
          0,
          Math.min(sheet.metadata.frames.length - 1, tileId - 1)
        );
        const frame = sheet.metadata.frames[frameIdx];
        if (frame) {
          const uv = computeFrameUv(frame, sheet.sheetWidth, sheet.sheetHeight);
          tex.repeat.set(uv.repeatX, uv.repeatY);
          tex.offset.set(uv.offsetX, uv.offsetY);
        }
        return [tileId, tex] as const;
      })
    )
      .then((loaded) => {
        if (version !== this.buildVersion || !this.sharedGeom) {
          loaded.forEach(([, t]) => t.dispose());
          return;
        }
        const texMap = new Map<number, THREE.Texture>();
        for (const [tileId, tex] of loaded) {
          this.ownedTextures.push(tex);
          texMap.set(tileId, tex);
        }

        for (const layer of layers) {
          if (!layer.visible) continue;
          const layerMats = new Map<number, THREE.MeshStandardMaterial>();
          for (const [key, tileId] of Object.entries(layer.tiles)) {
            const tex = texMap.get(tileId);
            if (!tex) continue;
            let mat = layerMats.get(tileId);
            if (!mat) {
              mat = new THREE.MeshStandardMaterial({
                map: tex,
                roughness: 0.85,
                metalness: 0.05,
                alphaTest: 0.5,
                transparent: (layer.opacity ?? 1) < 0.99,
                opacity: layer.opacity ?? 1,
              });
              this.ownedMaterials.push(mat);
              layerMats.set(tileId, mat);
            }
            const coords = parseTileKey(key);
            if (!coords) continue;
            const [gx, gy, gz] = coords;
            const mesh = new THREE.Mesh(this.sharedGeom, mat);
            mesh.position.set(
              gx * cell,
              gy * cell,
              gz * cell + (layer.zOffset || 0)
            );
            mesh.castShadow = layer.collidable !== false;
            mesh.receiveShadow = true;
            mesh.userData.entityId = this.entityId;
            this.group.add(mesh);
          }
        }
      })
      .catch(() => {
        // Fallback silently on broken sheet
      });
  }

  private clearMeshes(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    if (this.sharedGeom) {
      this.sharedGeom.dispose();
      this.sharedGeom = null;
    }
    for (const mat of this.ownedMaterials) mat.dispose();
    this.ownedMaterials = [];
    for (const tex of this.ownedTextures) tex.dispose();
    this.ownedTextures = [];
  }

  dispose(): void {
    this.buildVersion += 1;
    this.clearMeshes();
  }
}

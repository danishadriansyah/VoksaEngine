import * as THREE from 'three';
import { getBuiltinTileDef, parseTileKey } from '../engine/tilePalette';
import { computeFrameUv } from '../engine/voksaPixelImporter';
import type { TilemapComponent } from '../types/components';
import type { AssetRecord } from '../types/project';
import type { TextureCache } from './TextureCache';

const proceduralMaterialCache = new Map<number, THREE.MeshStandardMaterial>();

function createProceduralTileTexture(tileId: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const def = getBuiltinTileDef(tileId);
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = def.baseColor;
  ctx.fillRect(0, 0, 16, 16);

  // Subtle pixel bevel border
  ctx.fillStyle = def.trimColor;
  ctx.fillRect(0, 15, 16, 1);
  ctx.fillRect(15, 0, 1, 16);
  ctx.fillStyle = def.accentColor;
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillRect(0, 0, 1, 16);

  if (def.pattern === 'stone') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(2, 2, 5, 4);
    ctx.fillRect(9, 8, 5, 5);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(1, 7, 14, 1);
    ctx.fillRect(8, 1, 1, 6);
    ctx.fillRect(4, 8, 1, 7);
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
    // Corner rivets
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(2, 2, 2, 2);
    ctx.fillRect(12, 2, 2, 2);
    ctx.fillRect(2, 12, 2, 2);
    ctx.fillRect(12, 12, 2, 2);
  } else if (def.pattern === 'moss') {
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(0, 0, 16, 5);
    ctx.fillRect(2, 5, 4, 2);
    ctx.fillRect(10, 5, 4, 3);
    ctx.fillStyle = def.trimColor;
    ctx.fillRect(1, 1, 14, 2);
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
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getBuiltinTileMaterial(tileId: number): THREE.MeshStandardMaterial {
  let mat = proceduralMaterialCache.get(tileId);
  if (!mat) {
    const def = getBuiltinTileDef(tileId);
    const map = createProceduralTileTexture(tileId);
    mat = new THREE.MeshStandardMaterial({
      map: map ?? undefined,
      color: map ? '#ffffff' : def.baseColor,
      roughness: def.pattern === 'copper' ? 0.55 : 0.86,
      metalness: def.pattern === 'copper' ? 0.35 : 0.08,
      emissive: def.pattern === 'crystal' ? new THREE.Color('#134654') : new THREE.Color('#000000'),
    });
    proceduralMaterialCache.set(tileId, mat);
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
    const tileEntries = Object.entries(comp.tiles).sort(([a], [b]) =>
      a.localeCompare(b)
    );
    const sig = `${comp.mode}:${comp.cellSize}:${comp.assetId ?? ''}:${tileEntries.map(([k, v]) => `${k}=${v}`).join('|')}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const version = ++this.buildVersion;
    this.clearMeshes();

    const cell = Math.max(0.1, comp.cellSize || 1);
    const depth = comp.mode === '3d' ? cell : Math.min(0.45, cell * 0.45);
    this.sharedGeom = new THREE.BoxGeometry(cell, cell, depth);

    const customSheet =
      asset && asset.kind === 'spritesheet' ? asset : null;

    if (customSheet) {
      this.buildWithCustomSheet(version, tileEntries, cell, customSheet, textureCache);
      return;
    }

    for (const [key, tileId] of tileEntries) {
      if (!tileId || tileId <= 0) continue;
      const coords = parseTileKey(key);
      if (!coords) continue;
      const [gx, gy, gz] = coords;
      const mesh = new THREE.Mesh(
        this.sharedGeom,
        getBuiltinTileMaterial(tileId)
      );
      mesh.position.set(gx * cell, gy * cell, gz * cell);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.entityId = this.entityId;
      this.group.add(mesh);
    }
  }

  private buildWithCustomSheet(
    version: number,
    tileEntries: Array<[string, number]>,
    cell: number,
    sheet: Extract<AssetRecord, { kind: 'spritesheet' }>,
    textureCache: TextureCache
  ): void {
    const uniqueTileIds = Array.from(
      new Set(tileEntries.map(([, id]) => id).filter((id) => id > 0))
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
        const matMap = new Map<number, THREE.MeshStandardMaterial>();
        for (const [tileId, tex] of loaded) {
          this.ownedTextures.push(tex);
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.85,
            metalness: 0.05,
            alphaTest: 0.5,
          });
          this.ownedMaterials.push(mat);
          matMap.set(tileId, mat);
        }

        for (const [key, tileId] of tileEntries) {
          const mat = matMap.get(tileId);
          if (!mat) continue;
          const coords = parseTileKey(key);
          if (!coords) continue;
          const [gx, gy, gz] = coords;
          const mesh = new THREE.Mesh(this.sharedGeom, mat);
          mesh.position.set(gx * cell, gy * cell, gz * cell);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.entityId = this.entityId;
          this.group.add(mesh);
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

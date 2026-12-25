import type { TilemapComponent, TilemapLayer } from '../types/components';

export type TileBehavior =
  | 'solid'
  | 'hazard'
  | 'water'
  | 'ladder'
  | 'bounce'
  | 'ice';

export interface BuiltinTileDef {
  id: number;
  name: string;
  baseColor: string;
  accentColor: string;
  trimColor: string;
  pattern:
    | 'stone'
    | 'brick'
    | 'copper'
    | 'moss'
    | 'crate'
    | 'crystal'
    | 'pillar'
    | 'hazard'
    | 'lava'
    | 'water'
    | 'ladder'
    | 'bounce'
    | 'ice';
  solid: boolean;
  behavior?: TileBehavior;
  animated?: boolean;
  damagePerTouch?: number;
  bounceVelocity?: number;
}

export const BUILTIN_TILE_PALETTE: BuiltinTileDef[] = [
  {
    id: 1,
    name: 'Stone Floor',
    baseColor: '#363b4b',
    accentColor: '#4c5368',
    trimColor: '#222633',
    pattern: 'stone',
    solid: true,
  },
  {
    id: 2,
    name: 'Obsidian Brick',
    baseColor: '#222530',
    accentColor: '#323747',
    trimColor: '#13151d',
    pattern: 'brick',
    solid: true,
  },
  {
    id: 3,
    name: 'Forge Copper',
    baseColor: '#b95a29',
    accentColor: '#e07a42',
    trimColor: '#ffb692',
    pattern: 'copper',
    solid: true,
  },
  {
    id: 4,
    name: 'Mossy Stone',
    baseColor: '#3a4252',
    accentColor: '#3c7a57',
    trimColor: '#4ade80',
    pattern: 'moss',
    solid: true,
  },
  {
    id: 5,
    name: 'Timber Crate',
    baseColor: '#7a5030',
    accentColor: '#a36e43',
    trimColor: '#4a2e19',
    pattern: 'crate',
    solid: true,
  },
  {
    id: 6,
    name: 'Arcane Block',
    baseColor: '#164654',
    accentColor: '#277a8f',
    trimColor: '#5cd6ed',
    pattern: 'crystal',
    solid: true,
  },
  {
    id: 7,
    name: 'Steel Pillar',
    baseColor: '#485066',
    accentColor: '#67718c',
    trimColor: '#282d3b',
    pattern: 'pillar',
    solid: true,
  },
  {
    id: 8,
    name: 'Forge Hazard',
    baseColor: '#5e1e26',
    accentColor: '#9e2e3b',
    trimColor: '#f87171',
    pattern: 'hazard',
    solid: true,
    behavior: 'hazard',
    damagePerTouch: 15,
  },
  {
    id: 9,
    name: 'Molten Lava',
    baseColor: '#b91c1c',
    accentColor: '#f97316',
    trimColor: '#fde047',
    pattern: 'lava',
    solid: false,
    behavior: 'hazard',
    animated: true,
    damagePerTouch: 18,
  },
  {
    id: 10,
    name: 'Crystal Water',
    baseColor: '#0e4c6b',
    accentColor: '#0284c7',
    trimColor: '#7dd3fc',
    pattern: 'water',
    solid: false,
    behavior: 'water',
    animated: true,
  },
  {
    id: 11,
    name: 'Iron Ladder',
    baseColor: '#3f2e21',
    accentColor: '#8c6239',
    trimColor: '#d4a373',
    pattern: 'ladder',
    solid: false,
    behavior: 'ladder',
  },
  {
    id: 12,
    name: 'Bounce Pad',
    baseColor: '#14532d',
    accentColor: '#22c55e',
    trimColor: '#86efac',
    pattern: 'bounce',
    solid: true,
    behavior: 'bounce',
    bounceVelocity: 13.5,
  },
  {
    id: 13,
    name: 'Glacier Ice',
    baseColor: '#1e3a5f',
    accentColor: '#38bdf8',
    trimColor: '#e0f2fe',
    pattern: 'ice',
    solid: true,
    behavior: 'ice',
  },
];

export function getBuiltinTileDef(tileId: number): BuiltinTileDef {
  return (
    BUILTIN_TILE_PALETTE.find((t) => t.id === tileId) ?? BUILTIN_TILE_PALETTE[0]
  );
}

export function makeTileKey(x: number, y: number, z = 0): string {
  return `${Math.trunc(x)},${Math.trunc(y)},${Math.trunc(z)}`;
}

export function parseTileKey(key: string): [number, number, number] | null {
  const parts = key.split(',');
  if (parts.length < 2) return null;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  const z = parts.length >= 3 ? Number(parts[2]) : 0;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return null;
  }
  return [Math.trunc(x), Math.trunc(y), Math.trunc(z)];
}

/**
 * Computes a 4-bit cardinal neighbor mask (N=1, E=2, S=4, W=8) for 2D/2.5D autotiling.
 * Exposed edges (bit=0) render crisp highlights, moss/grass tops, or outer bevels.
 */
export function computeTileAutoMask(
  tiles: Record<string, number>,
  gx: number,
  gy: number,
  gz: number
): number {
  let mask = 0;
  if ((tiles[makeTileKey(gx, gy + 1, gz)] ?? 0) > 0) mask |= 1; // North (above)
  if ((tiles[makeTileKey(gx + 1, gy, gz)] ?? 0) > 0) mask |= 2; // East (right)
  if ((tiles[makeTileKey(gx, gy - 1, gz)] ?? 0) > 0) mask |= 4; // South (below)
  if ((tiles[makeTileKey(gx - 1, gy, gz)] ?? 0) > 0) mask |= 8; // West (left)
  return mask;
}

/**
 * Normalizes a TilemapComponent into a unified layer list while preserving
 * 100% backward compatibility with single-layer `comp.tiles` projects.
 */
export function getEffectiveTilemapLayers(
  comp: TilemapComponent
): TilemapLayer[] {
  if (Array.isArray(comp.layers) && comp.layers.length > 0) {
    return comp.layers;
  }
  return [
    {
      id: 'layer_terrain',
      name: 'Terrain',
      visible: true,
      collidable: comp.autoColliders !== false,
      zOffset: 0,
      opacity: 1,
      tiles: comp.tiles ?? {},
    },
  ];
}

export function getActiveTilemapLayer(comp: TilemapComponent): TilemapLayer {
  const layers = getEffectiveTilemapLayers(comp);
  if (comp.activeLayerId) {
    const found = layers.find((l) => l.id === comp.activeLayerId);
    if (found) return found;
  }
  return layers[0];
}

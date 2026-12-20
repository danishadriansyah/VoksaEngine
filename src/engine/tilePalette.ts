export interface BuiltinTileDef {
  id: number;
  name: string;
  baseColor: string;
  accentColor: string;
  trimColor: string;
  pattern: 'stone' | 'brick' | 'copper' | 'moss' | 'crate' | 'crystal' | 'pillar' | 'hazard';
  solid: boolean;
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

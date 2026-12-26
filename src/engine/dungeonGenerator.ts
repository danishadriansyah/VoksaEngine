import type { TilePaintCell } from '../types/commands';
import type { Vec3 } from '../types/project';

export type DungeonGenMode = 'topdown' | 'platformer';

export interface DungeonGenOptions {
  mode?: DungeonGenMode;
  width?: number;
  height?: number;
  roomCount?: number;
  seed?: number;
  wallTileId?: number;
  floorTileId?: number;
  platformTileId?: number;
  ladderTileId?: number;
  bounceTileId?: number;
  hazardTileId?: number;
}

export interface DungeonRoom {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export interface GeneratedDungeon {
  seed: number;
  mode: DungeonGenMode;
  width: number;
  height: number;
  cells: TilePaintCell[];
  rooms: DungeonRoom[];
  playerSpawn: Vec3;
  portalSpawn: Vec3;
  enemySpawns: Vec3[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Deterministic seeded Procedural Dungeon / Room Generator (BSP Room-Corridor & Platformer Chambers).
 * Returns Undo-safe `TilePaintCell[]` ready for `PAINT_TILES`, plus spawn coordinates.
 */
export function generateProceduralDungeon(
  options: DungeonGenOptions = {}
): GeneratedDungeon {
  const mode: DungeonGenMode = options.mode ?? 'topdown';
  const seed = Math.trunc(options.seed ?? 1337);
  const rng = mulberry32(seed);
  const width = Math.max(12, Math.min(48, Math.trunc(options.width ?? 22)));
  const height = Math.max(8, Math.min(32, Math.trunc(options.height ?? 14)));
  const targetRooms = Math.max(3, Math.min(10, Math.trunc(options.roomCount ?? 5)));
  const wallTileId = options.wallTileId ?? 2; // Obsidian Brick
  const floorTileId = options.floorTileId ?? 1; // Stone Floor
  const platformTileId = options.platformTileId ?? 3; // Forge Copper
  const ladderTileId = options.ladderTileId ?? 11; // Iron Ladder
  const bounceTileId = options.bounceTileId ?? 12; // Bounce Pad
  const hazardTileId = options.hazardTileId ?? 9; // Molten Lava

  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const toWorldX = (gx: number) => gx - halfW;
  const toWorldY = (gy: number) => gy - halfH;

  const grid = new Map<string, number | null>();
  const setCell = (gx: number, gy: number, tileId: number | null) => {
    grid.set(`${gx},${gy}`, tileId);
  };

  const rooms: DungeonRoom[] = [];
  const enemySpawns: Vec3[] = [];

  if (mode === 'topdown') {
    // 1. Fill perimeter & interior with walls
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        setCell(x, y, wallTileId);
      }
    }

    // 2. Carve non-overlapping rectangular BSP-style rooms
    let attempts = 0;
    while (rooms.length < targetRooms && attempts < 80) {
      attempts += 1;
      const rw = randInt(rng, 3, Math.min(6, Math.floor(width / 3)));
      const rh = randInt(rng, 3, Math.min(5, Math.floor(height / 3)));
      const rx = randInt(rng, 1, Math.max(1, width - rw - 2));
      const ry = randInt(rng, 1, Math.max(1, height - rh - 2));
      const overlaps = rooms.some(
        (r) =>
          rx <= r.x + r.w &&
          rx + rw >= r.x &&
          ry <= r.y + r.h &&
          ry + rh >= r.y
      );
      if (overlaps && rooms.length > 0) continue;

      const room: DungeonRoom = {
        x: rx,
        y: ry,
        w: rw,
        h: rh,
        cx: rx + Math.floor(rw / 2),
        cy: ry + Math.floor(rh / 2),
      };
      rooms.push(room);

      for (let y = ry; y < ry + rh; y++) {
        for (let x = rx; x < rx + rw; x++) {
          setCell(x, y, null); // Open walkable space
        }
      }
    }

    // Ensure at least 2 rooms exist on tight grids
    if (rooms.length < 2) {
      rooms.length = 0;
      const r1: DungeonRoom = { x: 2, y: 2, w: 4, h: 4, cx: 4, cy: 4 };
      const r2: DungeonRoom = {
        x: Math.max(6, width - 6),
        y: Math.max(2, height - 6),
        w: 4,
        h: 4,
        cx: Math.max(8, width - 4),
        cy: Math.max(4, height - 4),
      };
      rooms.push(r1, r2);
      for (const r of rooms) {
        for (let y = r.y; y < r.y + r.h; y++) {
          for (let x = r.x; x < r.x + r.w; x++) setCell(x, y, null);
        }
      }
    }

    // 3. Connect sequential rooms with L-shaped corridors
    for (let i = 1; i < rooms.length; i++) {
      const a = rooms[i - 1];
      const b = rooms[i];
      const xStep = a.cx <= b.cx ? 1 : -1;
      for (let x = a.cx; x !== b.cx + xStep; x += xStep) {
        setCell(x, a.cy, null);
      }
      const yStep = a.cy <= b.cy ? 1 : -1;
      for (let y = a.cy; y !== b.cy + yStep; y += yStep) {
        setCell(b.cx, y, null);
      }
    }

    // Add spawns inside rooms
    for (let i = 1; i < rooms.length - 1; i++) {
      enemySpawns.push([toWorldX(rooms[i].cx), toWorldY(rooms[i].cy), 0]);
    }
    const first = rooms[0];
    const last = rooms[rooms.length - 1];

    const cells: TilePaintCell[] = [];
    for (const [k, tileId] of grid.entries()) {
      const [gx, gy] = k.split(',').map(Number);
      cells.push({ x: toWorldX(gx), y: toWorldY(gy), z: 0, tileId });
    }

    return {
      seed,
      mode,
      width,
      height,
      cells,
      rooms,
      playerSpawn: [toWorldX(first.cx), toWorldY(first.cy), 0],
      portalSpawn: [toWorldX(last.cx), toWorldY(last.cy), 0],
      enemySpawns,
    };
  }

  // Platformer / Metroidvania Chambers mode
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const isBorder = x === 0 || x === width - 1 || y === 0 || y === height - 1;
      setCell(x, y, isBorder ? (y === 0 ? floorTileId : wallTileId) : null);
    }
  }

  // Carve 1-2 lava pits on the ground floor + elevated copper platforms + ladder & bounce pad
  const pitX = randInt(rng, 5, Math.max(6, Math.floor(width / 2)));
  setCell(pitX, 0, hazardTileId);
  setCell(pitX + 1, 0, hazardTileId);

  const tierCount = Math.min(3, Math.max(2, Math.floor(height / 4)));
  for (let t = 1; t <= tierCount; t++) {
    const py = Math.min(height - 3, t * 3);
    const segCount = randInt(rng, 2, 3);
    for (let s = 0; s < segCount; s++) {
      const segW = randInt(rng, 3, 5);
      const px = randInt(rng, 2, Math.max(2, width - segW - 2));
      for (let x = px; x < px + segW; x++) {
        setCell(x, py, platformTileId);
      }
      rooms.push({ x: px, y: py, w: segW, h: 1, cx: px + Math.floor(segW / 2), cy: py + 1 });
      if (s === 0 && t === 1) {
        // Place Iron Ladder up to tier 1
        for (let ly = 1; ly <= py; ly++) setCell(px, ly, ladderTileId);
      } else if (s === segCount - 1 && t === 1) {
        // Place Bounce Pad below platform
        setCell(px + Math.floor(segW / 2), 1, bounceTileId);
      } else {
        enemySpawns.push([toWorldX(px + Math.floor(segW / 2)), toWorldY(py + 1), 0]);
      }
    }
  }

  const cells: TilePaintCell[] = [];
  for (const [k, tileId] of grid.entries()) {
    const [gx, gy] = k.split(',').map(Number);
    cells.push({ x: toWorldX(gx), y: toWorldY(gy), z: 0, tileId });
  }

  return {
    seed,
    mode,
    width,
    height,
    cells,
    rooms,
    playerSpawn: [toWorldX(2), toWorldY(1), 0],
    portalSpawn: [toWorldX(width - 3), toWorldY(Math.min(height - 2, tierCount * 3 + 1)), 0],
    enemySpawns,
  };
}

import type { Scene, Vec3 } from '../types/project';
import { collectSceneColliders, type WorldAabb } from './PhysicsSystem';

export interface GridPathOptions {
  /** 'xy' for 2D/2.5D vertical plane, 'xz' for top-down / 3D ground plane */
  plane?: 'xy' | 'xz';
  cellSize?: number;
  maxNodes?: number;
  allowDiagonal?: boolean;
  excludeEntityIds?: string[];
}

interface AStarNode {
  key: string;
  gx: number;
  gy: number;
  g: number;
  f: number;
  parent: string | null;
}

function cellKey(gx: number, gy: number): string {
  return `${gx},${gy}`;
}

function isCellBlocked(
  gx: number,
  gy: number,
  cellSize: number,
  plane: 'xy' | 'xz',
  fixedCoord: number,
  solids: WorldAabb[]
): boolean {
  const half = cellSize * 0.36;
  const cx = gx * cellSize;
  const c2 = gy * cellSize;

  const minX = cx - half;
  const maxX = cx + half;
  const minY = plane === 'xy' ? c2 - half : fixedCoord - half;
  const maxY = plane === 'xy' ? c2 + half : fixedCoord + half;
  const minZ = plane === 'xz' ? c2 - half : fixedCoord - half;
  const maxZ = plane === 'xz' ? c2 + half : fixedCoord + half;

  for (const s of solids) {
    if (s.oneWay) continue;
    if (
      minX < s.maxX &&
      maxX > s.minX &&
      minY < s.maxY &&
      maxY > s.minY &&
      minZ < s.maxZ &&
      maxZ > s.minZ
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Pure zero-React Grid A* Pathfinding solver (Godot AStarGrid2D / Unity NavMesh equivalent).
 * Automatically builds obstacle grid from visible collidable Tilemap layers & solid Colliders.
 */
export function findGridPath(
  scene: Scene,
  start: Vec3,
  goal: Vec3,
  options: GridPathOptions = {}
): Vec3[] {
  const plane = options.plane ?? 'xy';
  const cellSize = Math.max(0.25, options.cellSize ?? 1);
  const maxNodes = Math.max(32, options.maxNodes ?? 420);
  const allowDiagonal = options.allowDiagonal !== false;
  const excluded = new Set(options.excludeEntityIds ?? []);

  const { solids: rawSolids } = collectSceneColliders(scene);
  const solids = rawSolids.filter((s) => !excluded.has(s.entityId));

  const startGx = Math.round(start[0] / cellSize);
  const startGy = Math.round((plane === 'xy' ? start[1] : start[2]) / cellSize);
  const goalGx = Math.round(goal[0] / cellSize);
  const goalGy = Math.round((plane === 'xy' ? goal[1] : goal[2]) / cellSize);
  const fixedCoord = plane === 'xy' ? start[2] : start[1];

  if (startGx === goalGx && startGy === goalGy) {
    return [[...goal]];
  }

  const startKey = cellKey(startGx, startGy);
  const goalKey = cellKey(goalGx, goalGy);

  const heuristic = (ax: number, ay: number) =>
    Math.hypot(goalGx - ax, goalGy - ay);

  const openMap = new Map<string, AStarNode>();
  const closed = new Set<string>();
  const allNodes = new Map<string, AStarNode>();
  const blockedCache = new Map<string, boolean>();

  const checkBlocked = (gx: number, gy: number): boolean => {
    const k = cellKey(gx, gy);
    if (k === startKey || k === goalKey) return false;
    const cached = blockedCache.get(k);
    if (cached !== undefined) return cached;
    const val = isCellBlocked(gx, gy, cellSize, plane, fixedCoord, solids);
    blockedCache.set(k, val);
    return val;
  };

  const root: AStarNode = {
    key: startKey,
    gx: startGx,
    gy: startGy,
    g: 0,
    f: heuristic(startGx, startGy),
    parent: null,
  };
  openMap.set(startKey, root);
  allNodes.set(startKey, root);

  const dirs: Array<[number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    ...(allowDiagonal
      ? ([
          [1, 1, 1.414],
          [-1, 1, 1.414],
          [1, -1, 1.414],
          [-1, -1, 1.414],
        ] as Array<[number, number, number]>)
      : []),
  ];

  let expanded = 0;
  let foundKey: string | null = null;

  while (openMap.size > 0 && expanded < maxNodes) {
    let best: AStarNode | null = null;
    for (const node of openMap.values()) {
      if (!best || node.f < best.f) best = node;
    }
    if (!best) break;

    if (best.key === goalKey) {
      foundKey = best.key;
      break;
    }

    openMap.delete(best.key);
    closed.add(best.key);
    expanded += 1;

    for (const [dx, dy, cost] of dirs) {
      const nx = best.gx + dx;
      const ny = best.gy + dy;
      const nKey = cellKey(nx, ny);
      if (closed.has(nKey)) continue;
      if (checkBlocked(nx, ny)) continue;

      // Prevent diagonal corner cutting through blocked cardinal neighbors
      if (dx !== 0 && dy !== 0) {
        if (checkBlocked(best.gx + dx, best.gy) || checkBlocked(best.gx, best.gy + dy)) {
          continue;
        }
      }

      const tentativeG = best.g + cost;
      const existing = openMap.get(nKey);
      if (!existing || tentativeG < existing.g) {
        const nextNode: AStarNode = {
          key: nKey,
          gx: nx,
          gy: ny,
          g: tentativeG,
          f: tentativeG + heuristic(nx, ny),
          parent: best.key,
        };
        openMap.set(nKey, nextNode);
        allNodes.set(nKey, nextNode);
      }
    }
  }

  if (!foundKey) return [];

  const waypoints: Vec3[] = [];
  let cursor: string | null = foundKey;
  let guard = 0;
  while (cursor && guard < maxNodes + 5) {
    const node = allNodes.get(cursor);
    if (!node) break;
    if (cursor !== startKey) {
      const wp: Vec3 =
        plane === 'xy'
          ? [node.gx * cellSize, node.gy * cellSize, fixedCoord]
          : [node.gx * cellSize, fixedCoord, node.gy * cellSize];
      waypoints.push(wp);
    }
    cursor = node.parent;
    guard += 1;
  }

  waypoints.reverse();
  return waypoints;
}

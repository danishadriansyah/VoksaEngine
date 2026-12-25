import {
  getBuiltinTileDef,
  getEffectiveTilemapLayers,
  parseTileKey,
  type TileBehavior,
} from '../engine/tilePalette';
import type {
  ColliderComponent,
  ColliderSlope,
  TilemapComponent,
} from '../types/components';
import type { EntityNode, Scene, Vec3 } from '../types/project';

export interface WorldAabb {
  entityId: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isTrigger: boolean;
  oneWay?: boolean;
  slope?: ColliderSlope;
  source: 'collider' | 'tilemap';
  /** Phase 18: Interactive tile behavior metadata */
  tileBehavior?: TileBehavior;
  tileDamage?: number;
  tileBounceVelocity?: number;
}

export interface MoveAndSlideOptions {
  dropThroughOneWay?: boolean;
}

export interface MoveAndSlideResult {
  position: Vec3;
  grounded: boolean;
  groundEntityId: string | null;
  groundTileBehavior?: TileBehavior;
  groundTileBounce?: number;
  groundTileDamage?: number;
  hitCeiling: boolean;
  hitWallX: boolean;
  hitWallZ: boolean;
  collidedEntityIds: string[];
}

export interface RaycastHit {
  entityId: string;
  point: Vec3;
  normal: Vec3;
  distance: number;
  source: 'collider' | 'tilemap';
}

export interface RaycastOptions {
  excludeEntityId?: string;
  excludeEntityIds?: string[];
  includeTriggers?: boolean;
}

const EPS = 0.0005;

export function aabbIntersects(a: WorldAabb, b: WorldAabb): boolean {
  return (
    a.minX < b.maxX - EPS &&
    a.maxX > b.minX + EPS &&
    a.minY < b.maxY - EPS &&
    a.maxY > b.minY + EPS &&
    a.minZ < b.maxZ - EPS &&
    a.maxZ > b.minZ + EPS
  );
}

/**
 * Computes the walkable Y surface height of a ramp/slope collider at a given world X.
 */
export function computeSlopeSurfaceY(solid: WorldAabb, worldX: number): number {
  const width = Math.max(0.001, solid.maxX - solid.minX);
  const t = Math.max(0, Math.min(1, (worldX - solid.minX) / width));
  if (solid.slope === 'left_up') {
    return solid.maxY - t * (solid.maxY - solid.minY);
  }
  return solid.minY + t * (solid.maxY - solid.minY);
}

/**
 * Computes world-space position of an entity by summing ancestor transforms (simple hierarchy support).
 */
export function getEntityWorldPosition(scene: Scene, entityId: string): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  let cursor: string | null = entityId;
  let guard = 0;
  while (cursor && guard < 64) {
    const node: EntityNode | undefined = scene.entities[cursor];
    if (!node) break;
    x += node.transform.position[0];
    y += node.transform.position[1];
    z += node.transform.position[2];
    cursor = node.parentId;
    guard += 1;
  }
  return [x, y, z];
}

export function getEntityColliderAabb(
  scene: Scene,
  entity: EntityNode,
  overridePos?: Vec3
): WorldAabb | null {
  const col = entity.components.find(
    (c): c is ColliderComponent => c.type === 'Collider' && c.enabled
  );
  const pos = overridePos ?? getEntityWorldPosition(scene, entity.id);
  const sx = Math.abs(entity.transform.scale[0] || 1);
  const sy = Math.abs(entity.transform.scale[1] || 1);
  const sz = Math.abs(entity.transform.scale[2] || 1);

  if (col) {
    const halfX = (Math.max(0.05, col.size[0]) * sx) / 2;
    const halfY = (Math.max(0.05, col.size[1]) * sy) / 2;
    const halfZ = (Math.max(0.05, col.size[2]) * sz) / 2;
    const cx = pos[0] + col.offset[0] * sx;
    const cy = pos[1] + col.offset[1] * sy;
    const cz = pos[2] + col.offset[2] * sz;
    return {
      entityId: entity.id,
      minX: cx - halfX,
      maxX: cx + halfX,
      minY: cy - halfY,
      maxY: cy + halfY,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
      isTrigger: col.isTrigger,
      oneWay: Boolean(col.oneWay),
      slope: col.slope ?? 'none',
      source: 'collider',
    };
  }

  return null;
}

/**
 * Fallback collider for a CharacterController entity when no explicit Collider component was added.
 */
export function getCharacterAabb(
  scene: Scene,
  entity: EntityNode,
  overridePos?: Vec3
): WorldAabb {
  const explicit = getEntityColliderAabb(scene, entity, overridePos);
  if (explicit && !explicit.isTrigger) {
    return explicit;
  }
  const pos = overridePos ?? getEntityWorldPosition(scene, entity.id);
  const halfW = 0.35;
  const h = 1.1;
  return {
    entityId: entity.id,
    minX: pos[0] - halfW,
    maxX: pos[0] + halfW,
    minY: pos[1],
    maxY: pos[1] + h,
    minZ: pos[2] - halfW,
    maxZ: pos[2] + halfW,
    isTrigger: false,
    source: 'collider',
  };
}

export function collectSceneColliders(
  scene: Scene,
  excludeEntityId?: string
): { solids: WorldAabb[]; triggers: WorldAabb[] } {
  const solids: WorldAabb[] = [];
  const triggers: WorldAabb[] = [];

  for (const entity of Object.values(scene.entities)) {
    if (!entity.visible || entity.id === excludeEntityId) continue;

    // 1. Explicit Collider components
    const colBox = getEntityColliderAabb(scene, entity);
    if (colBox) {
      if (colBox.isTrigger) triggers.push(colBox);
      else solids.push(colBox);
    }

    // 2. Multi-Layer Tilemap auto-colliders (only visible & collidable layers)
    const tilemap = entity.components.find(
      (c): c is TilemapComponent =>
        c.type === 'Tilemap' && c.enabled && c.autoColliders !== false
    );
    if (tilemap) {
      const origin = getEntityWorldPosition(scene, entity.id);
      const cell = Math.max(0.1, tilemap.cellSize || 1);
      const half = cell / 2;
      const halfZ = tilemap.mode === '2d' ? Math.max(0.5, half) : half;
      const layers = getEffectiveTilemapLayers(tilemap);

      for (const layer of layers) {
        if (!layer.visible || !layer.collidable) continue;
        for (const [key, tileId] of Object.entries(layer.tiles)) {
          if (!tileId || tileId <= 0) continue;
          const parsed = parseTileKey(key);
          if (!parsed) continue;
          const [gx, gy, gz] = parsed;
          const cx = origin[0] + gx * cell;
          const cy = origin[1] + gy * cell;
          const cz = origin[2] + gz * cell + (layer.zOffset || 0);
          const def = getBuiltinTileDef(tileId);
          const tileBox: WorldAabb = {
            entityId: entity.id,
            minX: cx - half,
            maxX: cx + half,
            minY: cy - half,
            maxY: cy + half,
            minZ: cz - halfZ,
            maxZ: cz + halfZ,
            isTrigger: !def.solid,
            oneWay: false,
            slope: 'none',
            source: 'tilemap',
            tileBehavior: def.behavior ?? 'solid',
            tileDamage: def.damagePerTouch,
            tileBounceVelocity: def.bounceVelocity,
          };

          if (def.solid) {
            solids.push(tileBox);
          } else {
            triggers.push(tileBox);
          }
        }
      }
    }
  }

  return { solids, triggers };
}

/**
 * Axis-separated AABB move-and-slide solver with One-Way platforms,
 * walkable Slopes (left_up / right_up), and groundEntityId tracking.
 */
export function moveAndSlide(
  scene: Scene,
  entity: EntityNode,
  delta: Vec3,
  solids: WorldAabb[],
  options: MoveAndSlideOptions = {}
): MoveAndSlideResult {
  const pos: Vec3 = [...entity.transform.position];
  const baseBox = getCharacterAabb(scene, entity, pos);
  const prevMinY = baseBox.minY;
  const offMinX = baseBox.minX - pos[0];
  const offMaxX = baseBox.maxX - pos[0];
  const offMinY = baseBox.minY - pos[1];
  const offMaxY = baseBox.maxY - pos[1];
  const offMinZ = baseBox.minZ - pos[2];
  const offMaxZ = baseBox.maxZ - pos[2];

  const makeBox = (p: Vec3): WorldAabb => ({
    entityId: entity.id,
    minX: p[0] + offMinX,
    maxX: p[0] + offMaxX,
    minY: p[1] + offMinY,
    maxY: p[1] + offMaxY,
    minZ: p[2] + offMinZ,
    maxZ: p[2] + offMaxZ,
    isTrigger: false,
    source: 'collider',
  });

  const isSlope = (s: WorldAabb) => Boolean(s.slope && s.slope !== 'none');

  let grounded = false;
  let groundEntityId: string | null = null;
  let groundTileBehavior: TileBehavior | undefined;
  let groundTileBounce: number | undefined;
  let groundTileDamage: number | undefined;
  let hitCeiling = false;
  let hitWallX = false;
  let hitWallZ = false;
  const hitSet = new Set<string>();

  // Move X (ignore one-way platforms & slopes so actor walks smoothly onto ramps)
  if (delta[0] !== 0) {
    pos[0] += delta[0];
    let box = makeBox(pos);
    for (const solid of solids) {
      if (solid.oneWay || isSlope(solid)) continue;
      if (aabbIntersects(box, solid)) {
        if (delta[0] > 0) {
          pos[0] = solid.minX - offMaxX;
        } else {
          pos[0] = solid.maxX - offMinX;
        }
        hitWallX = true;
        hitSet.add(solid.entityId);
        box = makeBox(pos);
      }
    }
  }

  // Move Z (ignore one-way platforms & slopes)
  if (delta[2] !== 0) {
    pos[2] += delta[2];
    let box = makeBox(pos);
    for (const solid of solids) {
      if (solid.oneWay || isSlope(solid)) continue;
      if (aabbIntersects(box, solid)) {
        if (delta[2] > 0) {
          pos[2] = solid.minZ - offMaxZ;
        } else {
          pos[2] = solid.maxZ - offMinZ;
        }
        hitWallZ = true;
        hitSet.add(solid.entityId);
        box = makeBox(pos);
      }
    }
  }

  // Move Y (handles regular solids + one-way landing)
  if (delta[1] !== 0) {
    pos[1] += delta[1];
    let box = makeBox(pos);
    for (const solid of solids) {
      if (isSlope(solid)) continue;
      if (solid.oneWay) {
        if (options.dropThroughOneWay || delta[1] > 0 || prevMinY < solid.maxY - 0.14) {
          continue;
        }
      }
      if (aabbIntersects(box, solid)) {
        if (delta[1] < 0) {
          pos[1] = solid.maxY - offMinY;
          grounded = true;
          groundEntityId = solid.entityId;
          if (solid.tileBehavior) groundTileBehavior = solid.tileBehavior;
          if (solid.tileBounceVelocity) groundTileBounce = solid.tileBounceVelocity;
          if (solid.tileDamage) groundTileDamage = solid.tileDamage;
        } else {
          pos[1] = solid.minY - offMaxY;
          hitCeiling = true;
        }
        hitSet.add(solid.entityId);
        box = makeBox(pos);
      }
    }
  } else {
    // Ground probe when vertical delta is 0
    const probe = makeBox([pos[0], pos[1] - 0.04, pos[2]]);
    for (const solid of solids) {
      if (isSlope(solid)) continue;
      if (solid.oneWay && (options.dropThroughOneWay || prevMinY < solid.maxY - 0.14)) {
        continue;
      }
      if (aabbIntersects(probe, solid)) {
        grounded = true;
        groundEntityId = solid.entityId;
        if (solid.tileBehavior) groundTileBehavior = solid.tileBehavior;
        if (solid.tileBounceVelocity) groundTileBounce = solid.tileBounceVelocity;
        if (solid.tileDamage) groundTileDamage = solid.tileDamage;
        break;
      }
    }
  }

  // Resolve Slope / Ramp surfaces smoothly
  if (delta[1] <= 0.05) {
    let box = makeBox(pos);
    for (const solid of solids) {
      if (!isSlope(solid)) continue;
      const overlapsXZ =
        box.maxX > solid.minX + EPS &&
        box.minX < solid.maxX - EPS &&
        box.maxZ > solid.minZ + EPS &&
        box.minZ < solid.maxZ - EPS;
      if (!overlapsXZ) continue;

      const centerX = (box.minX + box.maxX) * 0.5;
      const surfaceY = computeSlopeSurfaceY(solid, centerX);
      if (
        box.minY <= surfaceY + 0.14 &&
        box.maxY > solid.minY + EPS &&
        prevMinY >= solid.minY - 0.35
      ) {
        pos[1] = surfaceY - offMinY;
        grounded = true;
        groundEntityId = solid.entityId;
        hitSet.add(solid.entityId);
        box = makeBox(pos);
      }
    }
  }

  return {
    position: [
      Math.round(pos[0] * 10000) / 10000,
      Math.round(pos[1] * 10000) / 10000,
      Math.round(pos[2] * 10000) / 10000,
    ],
    grounded,
    groundEntityId,
    groundTileBehavior,
    groundTileBounce,
    groundTileDamage,
    hitCeiling,
    hitWallX,
    hitWallZ,
    collidedEntityIds: Array.from(hitSet),
  };
}

/**
 * Slab-method 2D/3D Raycast against all visible Colliders & collidable Tilemap cells.
 * Equivalent to Unity `Physics.Raycast` / Godot `RayCast2D/3D`.
 */
export function raycastScene(
  scene: Scene,
  origin: Vec3,
  direction: Vec3,
  maxDistance = 30,
  options: RaycastOptions = {}
): RaycastHit | null {
  const len = Math.hypot(direction[0], direction[1], direction[2]);
  if (len <= 1e-6 || maxDistance <= 0) return null;
  const dx = direction[0] / len;
  const dy = direction[1] / len;
  const dz = direction[2] / len;

  const excluded = new Set<string>(options.excludeEntityIds ?? []);
  if (options.excludeEntityId) excluded.add(options.excludeEntityId);

  const { solids, triggers } = collectSceneColliders(scene);
  const candidates = options.includeTriggers ? [...solids, ...triggers] : solids;

  let bestHit: RaycastHit | null = null;
  let bestDist = maxDistance;

  for (const box of candidates) {
    if (excluded.has(box.entityId)) continue;

    let tMin = 0;
    let tMax = bestDist;
    let hitNormal: Vec3 = [0, 0, 0];

    const axes: Array<[number, number, number, number, Vec3, Vec3]> = [
      [origin[0], dx, box.minX, box.maxX, [-1, 0, 0], [1, 0, 0]],
      [origin[1], dy, box.minY, box.maxY, [0, -1, 0], [0, 1, 0]],
      [origin[2], dz, box.minZ, box.maxZ, [0, 0, -1], [0, 0, 1]],
    ];

    let miss = false;
    for (const [o, d, minB, maxB, nNeg, nPos] of axes) {
      if (Math.abs(d) < 1e-7) {
        if (o < minB || o > maxB) {
          miss = true;
          break;
        }
      } else {
        let t1 = (minB - o) / d;
        let t2 = (maxB - o) / d;
        let nearNormal = nNeg;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          nearNormal = nPos;
        }
        if (t1 > tMin) {
          tMin = t1;
          hitNormal = nearNormal;
        }
        if (t2 < tMax) {
          tMax = t2;
        }
        if (tMin > tMax) {
          miss = true;
          break;
        }
      }
    }

    if (!miss && tMin >= 0 && tMin <= bestDist) {
      bestDist = tMin;
      bestHit = {
        entityId: box.entityId,
        point: [
          Math.round((origin[0] + dx * tMin) * 10000) / 10000,
          Math.round((origin[1] + dy * tMin) * 10000) / 10000,
          Math.round((origin[2] + dz * tMin) * 10000) / 10000,
        ],
        normal: hitNormal,
        distance: Math.round(tMin * 10000) / 10000,
        source: box.source,
      };
    }
  }

  return bestHit;
}

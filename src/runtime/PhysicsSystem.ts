import { parseTileKey } from '../engine/tilePalette';
import type { ColliderComponent, TilemapComponent } from '../types/components';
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
  source: 'collider' | 'tilemap';
}

export interface MoveAndSlideResult {
  position: Vec3;
  grounded: boolean;
  hitCeiling: boolean;
  hitWallX: boolean;
  hitWallZ: boolean;
  collidedEntityIds: string[];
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

    // 2. Tilemap auto-colliders
    const tilemap = entity.components.find(
      (c): c is TilemapComponent =>
        c.type === 'Tilemap' && c.enabled && c.autoColliders !== false
    );
    if (tilemap) {
      const origin = getEntityWorldPosition(scene, entity.id);
      const cell = Math.max(0.1, tilemap.cellSize || 1);
      const half = cell / 2;
      const halfZ = tilemap.mode === '2d' ? Math.max(0.5, half) : half;

      for (const [key, tileId] of Object.entries(tilemap.tiles)) {
        if (!tileId || tileId <= 0) continue;
        const parsed = parseTileKey(key);
        if (!parsed) continue;
        const [gx, gy, gz] = parsed;
        const cx = origin[0] + gx * cell;
        const cy = origin[1] + gy * cell;
        const cz = origin[2] + gz * cell;

        solids.push({
          entityId: entity.id,
          minX: cx - half,
          maxX: cx + half,
          minY: cy - half,
          maxY: cy + half,
          minZ: cz - halfZ,
          maxZ: cz + halfZ,
          isTrigger: false,
          source: 'tilemap',
        });
      }
    }
  }

  return { solids, triggers };
}

/**
 * Axis-separated AABB move-and-slide solver for snappy arcade 2D/2.5D/3D movement.
 */
export function moveAndSlide(
  scene: Scene,
  entity: EntityNode,
  delta: Vec3,
  solids: WorldAabb[]
): MoveAndSlideResult {
  const pos: Vec3 = [...entity.transform.position];
  const baseBox = getCharacterAabb(scene, entity, pos);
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

  let grounded = false;
  let hitCeiling = false;
  let hitWallX = false;
  let hitWallZ = false;
  const hitSet = new Set<string>();

  // Move X
  if (delta[0] !== 0) {
    pos[0] += delta[0];
    let box = makeBox(pos);
    for (const solid of solids) {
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

  // Move Z
  if (delta[2] !== 0) {
    pos[2] += delta[2];
    let box = makeBox(pos);
    for (const solid of solids) {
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

  // Move Y
  if (delta[1] !== 0) {
    pos[1] += delta[1];
    let box = makeBox(pos);
    for (const solid of solids) {
      if (aabbIntersects(box, solid)) {
        if (delta[1] < 0) {
          pos[1] = solid.maxY - offMinY;
          grounded = true;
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
    const probe = makeBox([pos[0], pos[1] - 0.03, pos[2]]);
    for (const solid of solids) {
      if (aabbIntersects(probe, solid)) {
        grounded = true;
        break;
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
    hitCeiling,
    hitWallX,
    hitWallZ,
    collidedEntityIds: Array.from(hitSet),
  };
}

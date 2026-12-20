import { getActiveScene } from './commandDispatcher';
import type { SceneStateSnapshot } from '../types/ai';
import type { VoksaProject } from '../types/project';

/**
 * Produces a compact, deterministic JSON snapshot of the active Voksa Engine scene
 * for In-App Gemini API context and Cloud MCP `get_scene_state` tool calls.
 */
export function buildSceneStateSnapshot(
  project: VoksaProject
): SceneStateSnapshot {
  const scene = getActiveScene(project);

  return {
    projectName: project.name,
    activeSceneId: scene.id,
    scenes: project.scenes.map((s) => ({
      id: s.id,
      name: s.name,
      cameraMode: s.cameraMode,
    })),
    activeScene: {
      id: scene.id,
      name: scene.name,
      cameraMode: scene.cameraMode,
      backgroundColor: scene.backgroundColor,
      ambientLightColor: scene.ambientLightColor,
      ambientLightIntensity: scene.ambientLightIntensity,
      fogEnabled: Boolean(scene.fogEnabled),
      entityCount: Object.keys(scene.entities).length,
      entities: Object.values(scene.entities).map((ent) => ({
        id: ent.id,
        name: ent.name,
        parentId: ent.parentId,
        visible: ent.visible,
        transform: ent.transform,
        components: ent.components.map((c) => {
          if (c.type === 'Tilemap') {
            return {
              id: c.id,
              type: c.type,
              mode: c.mode,
              cellSize: c.cellSize,
              autoColliders: c.autoColliders,
              paintedCellCount: Object.keys(c.tiles).length,
            };
          }
          if (c.type === 'Script') {
            return {
              id: c.id,
              type: c.type,
              scriptName: c.scriptName,
              enabled: c.enabled,
            };
          }
          return c as unknown as Record<string, unknown>;
        }),
      })),
    },
    assets: Object.values(project.assets).map((asset) => {
      if (asset.kind === 'spritesheet') {
        return {
          id: asset.id,
          name: asset.name,
          kind: asset.kind,
          tags: asset.metadata.tags.map((t) => t.name),
        };
      }
      if (asset.kind === 'dialogue') {
        return {
          id: asset.id,
          name: asset.name,
          kind: asset.kind,
          nodeCount: asset.nodes.length,
        };
      }
      return {
        id: asset.id,
        name: asset.name,
        kind: asset.kind,
      };
    }),
    hud: project.hud,
  };
}

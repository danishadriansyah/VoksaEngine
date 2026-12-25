import { describe, expect, it } from 'vitest';
import { getActiveScene } from '../commandDispatcher';
import { parseGeminiSceneResponse } from '../geminiSceneClient';
import { createStarterProject } from '../projectFactory';
import {
  createProjectFromTemplate,
  PROJECT_TEMPLATES,
} from '../projectTemplates';
import { buildSceneStateSnapshot } from '../sceneSnapshot';

describe('Phase 12 AI Copilot Phase 11 Upgrade & Multi-Genre Game Templates', () => {
  it('includes postProcessing, prefabId, and multi-layer Tilemap metadata in SceneStateSnapshot', () => {
    const project = createStarterProject();
    const snap = buildSceneStateSnapshot(project);

    expect(snap.activeScene.postProcessing?.enabled).toBe(true);
    const tilemapEnt = snap.activeScene.entities.find(
      (e) => e.id === 'ent_level_tilemap'
    )!;
    const tmComp = tilemapEnt.components.find((c) => c.type === 'Tilemap')!;
    expect(tmComp.autoTile).toBe(true);
    expect(Array.isArray(tmComp.layers)).toBe(true);
    expect((tmComp.layers as unknown[]).length).toBeGreaterThanOrEqual(3);

    const slimeEnt = snap.activeScene.entities.find(
      (e) => e.id === 'ent_slime_guard'
    )!;
    expect(slimeEnt.prefabId).toBe('prefab_shadow_slime');
  });

  it('parses Phase 8-11 AI commands including SYNC_PREFAB_INSTANCES and multi-layer PAINT_TILES', () => {
    const parsed = parseGeminiSceneResponse(
      JSON.stringify({
        summary: 'Added parallax vista, painted bg layer, and synced slime prefab',
        commands: [
          { type: 'CREATE_ENTITY', name: 'Mountains', preset: 'parallax' },
          {
            type: 'PAINT_TILES',
            entityId: 'ent_level_tilemap',
            layerId: 'layer_bg',
            cells: [{ x: 1, y: 1, tileId: 7 }],
          },
          {
            type: 'SYNC_PREFAB_INSTANCES',
            prefabId: 'prefab_shadow_slime',
            sourceEntityId: 'ent_slime_guard',
          },
        ],
      })
    );

    expect(parsed.commands).toHaveLength(3);
    expect(parsed.commands[2].type).toBe('SYNC_PREFAB_INSTANCES');
  });

  it('builds all 4 playable genre templates cleanly with expected camera modes and controllers', () => {
    expect(PROJECT_TEMPLATES).toHaveLength(4);

    const rpg = createProjectFromTemplate('topdown_rpg', 'My Zelda Clone');
    expect(rpg.name).toBe('My Zelda Clone');
    const rpgScene = getActiveScene(rpg);
    expect(rpgScene.cameraMode).toBe('2D');
    expect(
      rpgScene.entities['ent_td_slime'].components.some(
        (c) => c.type === 'EnemyAI' && c.usePathfinding === true
      )
    ).toBe(true);

    const arena = createProjectFromTemplate('arena_3d');
    expect(getActiveScene(arena).cameraMode).toBe('3D');
    expect(
      getActiveScene(arena).entities['ent_3d_hero'].components.some(
        (c) => c.type === 'CharacterController' && c.mode === 'thirdperson3d'
      )
    ).toBe(true);

    const blank = createProjectFromTemplate('blank', 'Fresh Game');
    expect(blank.name).toBe('Fresh Game');
    expect(Object.keys(getActiveScene(blank).entities)).toHaveLength(3);
  });
});

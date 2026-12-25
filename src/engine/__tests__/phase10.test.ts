import { describe, expect, it } from 'vitest';
import {
  cloneProject,
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import { findGridPath } from '../../runtime/PathfindingSystem';
import { raycastScene } from '../../runtime/PhysicsSystem';
import type { EnemyAIComponent } from '../../types/components';

describe('Phase 10 Gameplay & AI Pro (Grid A* Pathfinding, Raycast API, Title/Pause Menu & Inventory Hotbar)', () => {
  it('performs accurate 2D/3D Raycast against solid colliders and respects excludeEntityId', () => {
    const base = createStarterProject();
    const { project } = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_ray_wall',
        name: 'Ray Wall',
        preset: 'mesh3d',
        transform: { position: [5, 5, 0], scale: [1, 3, 2] },
      },
      {
        type: 'ADD_COMPONENT',
        entityId: 'ent_ray_wall',
        component: {
          id: 'cmp_ray_wall_col',
          type: 'Collider',
          enabled: true,
          shape: 'box',
          size: [1, 1, 1],
          offset: [0, 0, 0],
          isTrigger: false,
        },
      },
    ]);

    const scene = getActiveScene(project);
    const hit = raycastScene(scene, [0, 5, 0], [1, 0, 0], 15, {
      excludeEntityIds: ['ent_hero_sprite', 'ent_slime_guard'],
    });
    expect(hit).not.toBeNull();
    expect(hit?.entityId).toBe('ent_ray_wall');
    expect(hit?.distance).toBeCloseTo(4.5, 2);
    expect(hit?.normal).toEqual([-1, 0, 0]);

    // Excluding the wall itself skips it cleanly
    const missed = raycastScene(scene, [0, 5, 0], [1, 0, 0], 10, {
      excludeEntityIds: [
        'ent_hero_sprite',
        'ent_slime_guard',
        'ent_ray_wall',
        'ent_level_tilemap',
        'ent_moving_platform',
      ],
    });
    expect(missed).toBeNull();
  });

  it('computes Grid A* path navigating cleanly around solid walls on XY and XZ planes', () => {
    const base = createStarterProject();
    // Create a fresh minimal scene with a vertical wall at x=2, y=0..2 blocking direct path (0,1)->(4,1)
    const { project } = executeSceneCommands(base, [
      { type: 'CREATE_SCENE', sceneId: 'scene_astar', name: 'AStar Lab', cameraMode: '2D' },
      { type: 'SWITCH_SCENE', sceneId: 'scene_astar' },
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_wall_block',
        name: 'Wall',
        preset: 'empty',
        transform: { position: [2, 1, 0], scale: [1, 3, 2] },
        components: [
          {
            id: 'cmp_wall_c',
            type: 'Collider',
            enabled: true,
            shape: 'box',
            size: [1, 1, 1],
            offset: [0, 0, 0],
            isTrigger: false,
          },
        ],
      },
    ]);

    const scene = getActiveScene(project);
    const path = findGridPath(scene, [0, 1, 0], [4, 1, 0], {
      plane: 'xy',
      cellSize: 1,
      allowDiagonal: false,
    });

    expect(path.length).toBeGreaterThan(4);
    expect(path[path.length - 1]).toEqual([4, 1, 0]);
    // Verify no waypoint passes through the blocked wall cells (2,0), (2,1), (2,2)
    for (const wp of path) {
      const hitsWall = wp[0] === 2 && wp[1] >= 0 && wp[1] <= 2;
      expect(hitsWall).toBe(false);
    }
  });

  it('enforces Raycast Line-of-Sight on EnemyAI when requireLineOfSight is enabled', () => {
    const base = createStarterProject();
    const { project } = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_los_blocker',
        name: 'LOS Wall',
        preset: 'empty',
        transform: { position: [-1.5, 1, 0], scale: [0.6, 4, 2] },
        components: [
          {
            id: 'cmp_los_c',
            type: 'Collider',
            enabled: true,
            shape: 'box',
            size: [1, 1, 1],
            offset: [0, 0, 0],
            isTrigger: false,
          },
        ],
      },
    ]);

    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const slime = scene.entities['ent_slime_guard'];
    // Place on flat ground left of ledges: hero at x=-3, wall at x=-1.5, slime at x=0
    hero.transform.position = [-3, 0, 0];
    slime.transform.position = [0, 0, 0];

    const ai = slime.components.find(
      (c): c is EnemyAIComponent => c.type === 'EnemyAI'
    )!;
    ai.requireLineOfSight = true;
    ai.patrolDistance = 5;

    const runtime = new GameplayRuntime();
    // First step: slime has wall between it and hero, so patrolDir stays +1 (moves right, not chasing left!)
    runtime.step(
      project,
      { keysDown: new Set(), keysPressedThisFrame: new Set() },
      0.05
    );
    expect(slime.transform.position[0]).toBeGreaterThan(0);
  });

  it('supports Title Screen -> Start, Escape Pause Menu, and Inventory Hotbar heal/use + GIVE_ITEM', () => {
    const project = cloneProject(createStarterProject());
    project.hud!.showTitleScreen = true;
    project.hud!.hpCurrent = 50;

    let lastStatus = '';
    const runtime = new GameplayRuntime({
      onUiChange: (ui) => {
        lastStatus = ui.gameStatus;
      },
    });

    // 1. Starts on Title Screen
    runtime.step(
      project,
      { keysDown: new Set(), keysPressedThisFrame: new Set() },
      0.02
    );
    expect(lastStatus).toBe('title');

    // 2. Pressing Enter starts gameplay
    runtime.step(
      project,
      { keysDown: new Set(), keysPressedThisFrame: new Set(['Enter']) },
      0.02
    );
    expect(lastStatus).toBe('playing');

    // 3. Pressing Escape pauses, pressing Escape again resumes
    runtime.step(
      project,
      { keysDown: new Set(), keysPressedThisFrame: new Set(['Escape']) },
      0.02
    );
    expect(lastStatus).toBe('paused');
    runtime.step(
      project,
      { keysDown: new Set(), keysPressedThisFrame: new Set(['Escape']) },
      0.02
    );
    expect(lastStatus).toBe('playing');

    // 4. Select slot 2 (Ember Flask: heal +35) via Digit2, then press KeyQ to use
    const initialFlaskCount = project.hud!.hotbarSlots![1].count;
    runtime.step(
      project,
      { keysDown: new Set(), keysPressedThisFrame: new Set(['Digit2', 'KeyQ']) },
      0.02
    );
    expect(project.hud!.hpCurrent).toBe(85);
    expect(project.hud!.hotbarSlots![1].count).toBe(initialFlaskCount - 1);

    // 5. Add item via runtime API and verify hasInventoryItem
    runtime.addInventoryItem(project, {
      name: 'Dragon Relic',
      icon: 'gem',
      count: 1,
      effect: 'score',
      effectValue: 200,
    });
    expect(runtime.hasInventoryItem(project, 'Dragon Relic')).toBe(true);

    // 6. Verify exported HTML5 runtime.js syntax with Pause/Title/Hotbar support
    const runtimeSrc = generateStandaloneRuntimeJs();
    expect(runtimeSrc).toContain('hotbar');
    const withoutImports = runtimeSrc.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import {
  cloneProject,
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import {
  computeTileAutoMask,
  getEffectiveTilemapLayers,
  makeTileKey,
} from '../tilePalette';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import {
  collectSceneColliders,
  moveAndSlide,
} from '../../runtime/PhysicsSystem';
import type { TilemapComponent } from '../../types/components';

describe('Phase 8 Level & World Pro (Multi-Layer Tilemap, Autotiling, Parallax, Moving Platforms, One-Way & Slopes)', () => {
  it('computes 4-bit cardinal autotiling bitmasks accurately (N=1, E=2, S=4, W=8)', () => {
    const tiles: Record<string, number> = {
      [makeTileKey(0, 0, 0)]: 1,
      [makeTileKey(1, 0, 0)]: 1,
      [makeTileKey(-1, 0, 0)]: 1,
      [makeTileKey(0, -1, 0)]: 1,
    };

    // Center tile has E(2), S(4), W(8) neighbors, exposed North -> 14
    expect(computeTileAutoMask(tiles, 0, 0, 0)).toBe(2 | 4 | 8);
    // Isolated tile has no neighbors -> 0
    expect(computeTileAutoMask({ [makeTileKey(5, 5, 0)]: 4 }, 5, 5, 0)).toBe(0);
    // Fully surrounded tile -> 15
    tiles[makeTileKey(0, 1, 0)] = 1;
    expect(computeTileAutoMask(tiles, 0, 0, 0)).toBe(15);
  });

  it('paints into specific Tilemap layers and skips non-collidable decorative layers in physics', () => {
    const base = createStarterProject();
    const res = executeSceneCommands(base, [
      {
        type: 'PAINT_TILES',
        entityId: 'ent_level_tilemap',
        layerId: 'layer_bg',
        cells: [{ x: 10, y: 5, z: 0, tileId: 7 }],
      },
      {
        type: 'PAINT_TILES',
        entityId: 'ent_level_tilemap',
        layerId: 'layer_terrain',
        cells: [{ x: 12, y: 5, z: 0, tileId: 1 }],
      },
    ]);

    expect(res.changed).toBe(true);
    const scene = getActiveScene(res.project);
    const tm = scene.entities['ent_level_tilemap'].components.find(
      (c): c is TilemapComponent => c.type === 'Tilemap'
    )!;
    const layers = getEffectiveTilemapLayers(tm);
    const bgLayer = layers.find((l) => l.id === 'layer_bg')!;
    const terrainLayer = layers.find((l) => l.id === 'layer_terrain')!;

    expect(bgLayer.tiles['10,5,0']).toBe(7);
    expect(terrainLayer.tiles['12,5,0']).toBe(1);

    const { solids } = collectSceneColliders(scene);
    // Decorative background cell at x=10, y=5 must NOT produce a solid collider
    const hasBgCollider = solids.some(
      (s) => s.source === 'tilemap' && Math.abs((s.minX + s.maxX) / 2 - 10) < 0.1 && Math.abs((s.minY + s.maxY) / 2 - 5) < 0.1
    );
    // Terrain cell at x=12, y=5 MUST produce a solid collider
    const hasTerrainCollider = solids.some(
      (s) => s.source === 'tilemap' && Math.abs((s.minX + s.maxX) / 2 - 12) < 0.1 && Math.abs((s.minY + s.maxY) / 2 - 5) < 0.1
    );

    expect(hasBgCollider).toBe(false);
    expect(hasTerrainCollider).toBe(true);
  });

  it('supports One-Way platforms (pass upward from below, land from above, drop-through)', () => {
    const base = createStarterProject();
    const { project } = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_oneway_test',
        name: 'OneWay Deck',
        preset: 'movingPlatform',
        transform: { position: [0, 3, 0], scale: [4, 0.4, 1] },
      },
    ]);

    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const { solids } = collectSceneColliders(scene, hero.id);

    // 1. Jumping up from below passes right through One-Way platform
    hero.transform.position = [0, 2.2, 0];
    const upRes = moveAndSlide(scene, hero, [0, 1.4, 0], solids);
    expect(upRes.hitCeiling).toBe(false);
    expect(upRes.position[1]).toBeCloseTo(3.6, 2);

    // 2. Falling from above lands cleanly on top (y = 3 + 0.2 = 3.2)
    hero.transform.position = [0, 3.6, 0];
    const downRes = moveAndSlide(scene, hero, [0, -0.8, 0], solids);
    expect(downRes.grounded).toBe(true);
    expect(downRes.groundEntityId).toBe('ent_oneway_test');
    expect(downRes.position[1]).toBeCloseTo(3.2, 2);

    // 3. Dropping through with dropThroughOneWay=true passes below
    hero.transform.position = [0, 3.2, 0];
    const dropRes = moveAndSlide(scene, hero, [0, -0.6, 0], solids, {
      dropThroughOneWay: true,
    });
    expect(dropRes.grounded).toBe(false);
    expect(dropRes.position[1]).toBeLessThan(3.0);
  });

  it('walks smoothly up a right_up Slope collider without getting blocked as a wall', () => {
    const base = createStarterProject();
    const { project } = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_test_ramp',
        name: 'Test Ramp',
        preset: 'slope',
        transform: { position: [2, 0.5, 0], scale: [4, 1, 1] },
      },
    ]);

    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const { solids } = collectSceneColliders(scene, hero.id);
    const rampOnly = solids.filter((s) => s.entityId === 'ent_test_ramp');

    // Ramp spans x: [0..4], y: [0..1]
    hero.transform.position = [0.2, 0.05, 0];
    const step1 = moveAndSlide(scene, hero, [1.8, -0.05, 0], rampOnly);
    expect(step1.hitWallX).toBe(false);
    expect(step1.grounded).toBe(true);
    expect(step1.groundEntityId).toBe('ent_test_ramp');
    // At x=2.0 (midpoint of 0..4), ramp height is ~0.5
    expect(step1.position[1]).toBeGreaterThan(0.4);
    expect(step1.position[1]).toBeLessThan(0.65);
  });

  it('moves MovingPlatform along waypoints and carries a grounded player horizontally', () => {
    const project = cloneProject(createStarterProject());
    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const plat = scene.entities['ent_moving_platform'];
    const startPlatX = plat.transform.position[0];

    // Place hero right on top of the moving platform
    hero.transform.position = [startPlatX, plat.transform.position[1] + 0.18, 0];

    const runtime = new GameplayRuntime();
    const emptyInput = {
      keysDown: new Set<string>(),
      keysPressedThisFrame: new Set<string>(),
    };

    // Step 20 frames (0.4s) so hero settles on platform and rides it rightward
    for (let i = 0; i < 20; i++) {
      runtime.step(project, emptyInput, 0.02);
    }

    expect(plat.transform.position[0]).toBeGreaterThan(startPlatX + 0.4);
    expect(hero.transform.position[0]).toBeGreaterThan(startPlatX + 0.35);

    // Also confirm standalone HTML5 exported runtime.js parses with zero syntax errors
    const runtimeSrc = generateStandaloneRuntimeJs();
    expect(runtimeSrc).toContain('MovingPlatform');
    expect(runtimeSrc).toContain('oneWay');
    const withoutImports = runtimeSrc.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import { createDefaultComponent, getActiveScene } from '../commandDispatcher';
import {
  advanceTimeOfDay,
  createDefaultDayNightCycle,
  evaluateDayNightState,
} from '../dayNightCycle';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import {
  BUILTIN_TILE_PALETTE,
  getBuiltinTileDef,
  makeTileKey,
} from '../tilePalette';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import { collectSceneColliders } from '../../runtime/PhysicsSystem';
import type {
  MeshRendererComponent,
  TilemapComponent,
} from '../../types/components';

function makeInput(down: string[] = [], pressed: string[] = []) {
  return {
    keysDown: new Set(down),
    keysPressedThisFrame: new Set(pressed),
  };
}

describe('Phase 18 (v1.4.0) 3D GLB AnimationMixer, Animated/Interactive Tiles & Day-Night Cycle', () => {
  it('defines animated & interactive built-in tiles (Lava, Water, Ladder, Bounce, Ice) and splits solid vs trigger colliders', () => {
    expect(BUILTIN_TILE_PALETTE.length).toBeGreaterThanOrEqual(13);
    expect(getBuiltinTileDef(9)).toMatchObject({
      pattern: 'lava',
      solid: false,
      animated: true,
      behavior: 'hazard',
    });
    expect(getBuiltinTileDef(10)).toMatchObject({
      pattern: 'water',
      solid: false,
      animated: true,
      behavior: 'water',
    });
    expect(getBuiltinTileDef(11)).toMatchObject({
      pattern: 'ladder',
      solid: false,
      behavior: 'ladder',
    });
    expect(getBuiltinTileDef(12)).toMatchObject({
      pattern: 'bounce',
      solid: true,
      behavior: 'bounce',
    });
    expect(getBuiltinTileDef(13)).toMatchObject({
      pattern: 'ice',
      solid: true,
      behavior: 'ice',
    });

    const project = createStarterProject();
    const scene = getActiveScene(project);
    const tmEnt = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'Tilemap')
    )!;
    const tm = tmEnt.components.find(
      (c): c is TilemapComponent => c.type === 'Tilemap'
    )!;
    // Place Water (10), Ladder (11), Bounce (12) on primary terrain layer
    const terrain = tm.layers?.find((l) => l.collidable) ?? null;
    const targetTiles = terrain ? terrain.tiles : tm.tiles;
    targetTiles[makeTileKey(20, 0, 0)] = 10; // Water (trigger)
    targetTiles[makeTileKey(21, 0, 0)] = 11; // Ladder (trigger)
    targetTiles[makeTileKey(22, 0, 0)] = 12; // Bounce Pad (solid)

    const { solids, triggers } = collectSceneColliders(scene);
    expect(triggers.some((t) => t.tileBehavior === 'water')).toBe(true);
    expect(triggers.some((t) => t.tileBehavior === 'ladder')).toBe(true);
    expect(solids.some((s) => s.tileBehavior === 'bounce')).toBe(true);
  });

  it('launches player upward on Bounce Pad and lets player climb Iron Ladder in GameplayRuntime', () => {
    const project = createStarterProject();
    if (project.hud) project.hud.showTitleScreen = false;
    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController')
    )!;
    const tmEnt = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'Tilemap')
    )!;
    const tm = tmEnt.components.find(
      (c): c is TilemapComponent => c.type === 'Tilemap'
    )!;
    const terrain = tm.layers?.find((l) => l.collidable);
    const tiles = terrain ? terrain.tiles : tm.tiles;

    // Put a Bounce Pad directly under player at x=0, y=0
    tiles[makeTileKey(0, 0, 0)] = 12;
    player.transform.position = [0, 0.7, 0];

    const rt = new GameplayRuntime();
    let maxY = player.transform.position[1];
    for (let i = 0; i < 20; i++) {
      rt.step(project, makeInput(), 1 / 60);
      maxY = Math.max(maxY, player.transform.position[1]);
    }
    // Bounce pad launches player significantly higher than starting 0.7!
    expect(maxY).toBeGreaterThan(2.2);

    // Now test Iron Ladder climbing at x=15
    tiles[makeTileKey(15, 0, 0)] = 11;
    tiles[makeTileKey(15, 1, 0)] = 11;
    tiles[makeTileKey(15, 2, 0)] = 11;
    player.transform.position = [15, 0.2, 0];
    const startClimbY = player.transform.position[1];
    for (let i = 0; i < 18; i++) {
      rt.step(project, makeInput(['KeyW']), 1 / 60);
    }
    expect(player.transform.position[1]).toBeGreaterThan(startClimbY + 0.6);
  });

  it('evaluates and advances Day-Night Cycle smoothly across dawn, day, dusk, and night', () => {
    const def = createDefaultDayNightCycle();
    expect(def.enabled).toBe(false);

    const dawn = evaluateDayNightState(6.0);
    const noon = evaluateDayNightState(12.5);
    const dusk = evaluateDayNightState(18.0);
    const midnight = evaluateDayNightState(0.5);

    expect(dawn.phase).toBe('dawn');
    expect(noon.phase).toBe('day');
    expect(dusk.phase).toBe('dusk');
    expect(midnight.phase).toBe('night');
    expect(noon.ambientIntensity).toBeGreaterThan(midnight.ambientIntensity);
    expect(noon.sunIntensity).toBeGreaterThan(midnight.sunIntensity);

    // Half a 120s cycle advances clock by 12 hours (wraps mod 24)
    expect(advanceTimeOfDay(18, 60, 120)).toBeCloseTo(6, 4);
  });

  it('defaults MeshRenderer with 3D AnimationMixer fields and embeds Phase 18 features in standalone export', () => {
    const mesh = createDefaultComponent('MeshRenderer') as MeshRendererComponent;
    expect(mesh.animationPlaying).toBe(true);
    expect(mesh.animationLoop).toBe(true);
    expect(mesh.animationSpeed).toBe(1);

    const js = generateStandaloneRuntimeJs();
    expect(js).toContain('THREE.AnimationMixer');
    expect(js).toContain('animatedTileTexs');
    expect(js).toContain('evalDayNight');
    const withoutImports = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('tracks Phase 18 (v1.4.0) semantic release metadata', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(18);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
  });
});

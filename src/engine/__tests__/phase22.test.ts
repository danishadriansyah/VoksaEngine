import { describe, expect, it } from 'vitest';
import { executeSceneCommands, getActiveScene } from '../commandDispatcher';
import { generateProceduralDungeon } from '../dungeonGenerator';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import {
  GameplayRuntime,
  type RuntimeUiSnapshot,
} from '../../runtime/GameplayRuntime';
import {
  InputReplayRecorder,
  parseReplay,
  serializeReplay,
} from '../../runtime/ReplayRecorder';

describe('Phase 22 (v1.8.0) Procedural Dungeon Generator (BSP), Dynamic Minimap HUD & Input Replay Ghost', () => {
  it('generates deterministic seeded Top-Down BSP rooms & Platformer Chambers directly as Undo-safe PAINT_TILES cells', () => {
    const runA = generateProceduralDungeon({ mode: 'topdown', seed: 4242, roomCount: 5 });
    const runB = generateProceduralDungeon({ mode: 'topdown', seed: 4242, roomCount: 5 });
    const runC = generateProceduralDungeon({ mode: 'topdown', seed: 9999, roomCount: 5 });

    // Same seed -> 100% identical cells & spawns
    expect(runA.cells).toEqual(runB.cells);
    expect(runA.playerSpawn).toEqual(runB.playerSpawn);
    expect(runA.rooms.length).toBeGreaterThanOrEqual(2);
    // Different seed -> different room layout
    expect(runA.rooms).not.toEqual(runC.rooms);

    // Platformer mode generates elevated copper platforms, ladder (11), bounce pad (12), and lava pit (9)
    const plat = generateProceduralDungeon({ mode: 'platformer', seed: 777 });
    expect(plat.cells.some((c) => c.tileId === 11)).toBe(true); // Iron Ladder
    expect(plat.cells.some((c) => c.tileId === 12)).toBe(true); // Bounce Pad
    expect(plat.cells.some((c) => c.tileId === 9)).toBe(true); // Molten Lava

    // Apply cleanly to starter project Tilemap via PAINT_TILES
    const project = createStarterProject();
    const tmEnt = Object.values(getActiveScene(project).entities).find((e) =>
      e.components.some((c) => c.type === 'Tilemap')
    )!;
    const painted = executeSceneCommands(project, [
      { type: 'PAINT_TILES', entityId: tmEnt.id, cells: runA.cells },
    ]);
    expect(painted.changed).toBe(true);
  });

  it('emits live Dynamic Minimap HUD blips (player, enemies, portals, tiles) when hud.showMinimap is enabled', () => {
    const project = createStarterProject();
    if (project.hud) {
      project.hud.showTitleScreen = false;
      project.hud.showMinimap = true;
    }

    let snap: RuntimeUiSnapshot | null = null;
    const rt = new GameplayRuntime({
      onUiChange: (ui) => {
        snap = ui;
      },
    });
    rt.step(project, { keysDown: new Set(), keysPressedThisFrame: new Set() }, 1 / 60);

    expect(snap).not.toBeNull();
    expect(snap!.minimap).not.toBeNull();
    expect(snap!.minimap!.blips.some((b) => b.kind === 'player')).toBe(true);
    expect(snap!.minimap!.blips.some((b) => b.kind === 'tile')).toBe(true);
  });

  it('records, serializes, parses, and replays player inputs + Ghost positions deterministically', () => {
    const rec = new InputReplayRecorder();
    expect(rec.getMode()).toBe('idle');

    rec.startRecording('scene_main');
    expect(rec.getMode()).toBe('recording');
    rec.recordFrame(1 / 60, { keysDown: new Set(['KeyD']), keysPressedThisFrame: new Set(['KeyD']) }, [0.5, 1, 0]);
    rec.recordFrame(1 / 60, { keysDown: new Set(['KeyD', 'Space']), keysPressedThisFrame: new Set(['Space']) }, [1.0, 1.4, 0]);
    const saved = rec.stopRecording();
    expect(saved).not.toBeNull();
    expect(saved!.frames).toHaveLength(2);

    // Round-trip JSON serialization
    const parsed = parseReplay(serializeReplay(saved!));
    expect(parsed.frames).toHaveLength(2);

    expect(rec.startPlayback(parsed)).toBe(true);
    expect(rec.getMode()).toBe('playing');

    const f1 = rec.stepPlayback(1 / 60);
    expect(f1.input?.keysDown.has('KeyD')).toBe(true);
    expect(f1.ghostPos).toEqual([0.5, 1, 0]);
    expect(f1.finished).toBe(false);

    const f2 = rec.stepPlayback(1 / 60);
    expect(f2.input?.keysPressedThisFrame.has('Space')).toBe(true);
    expect(f2.ghostPos).toEqual([1.0, 1.4, 0]);
    expect(f2.finished).toBe(true);
    expect(rec.getMode()).toBe('idle');
  });

  it('embeds Dynamic Minimap canvas rendering into standalone runtime.js cleanly', () => {
    const js = generateStandaloneRuntimeJs();
    expect(js).toContain("getElementById('minimap')");
    expect(js).toContain('hud.showMinimap');
    const withoutImports = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('tracks Phase 22 (v1.8.0) semantic release metadata', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(22);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
  });
});

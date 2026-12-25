import { describe, expect, it } from 'vitest';
import { executeSceneCommands, getActiveScene } from '../commandDispatcher';
import {
  createDefaultDataTables,
  findDataItem,
  findDataQuest,
  rollLootTable,
} from '../dataTables';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import { useEngineStore } from '../../store/useEngineStore';

describe('Phase 19 (v1.5.0) Offline Data Tables, Multi-Select & Performance Profiler', () => {
  it('creates, updates, queries, and deterministically rolls weighted offline Data Tables', () => {
    const tables = createDefaultDataTables();
    expect(tables.items.length).toBeGreaterThanOrEqual(4);
    expect(tables.quests.length).toBeGreaterThanOrEqual(1);
    expect(tables.lootTables.length).toBeGreaterThanOrEqual(1);

    expect(findDataItem(tables, 'Ember Potion')?.effect).toBe('heal');
    expect(findDataQuest(tables, 'Cleanse the Forge Sanctum')?.rewardScore).toBe(250);

    // Weighted loot roll: rng=0.1 picks first entry (weight 65), rng=0.95 picks second (weight 35)
    const dropA = rollLootTable(tables, 'loot_shadow_slime', () => 0.1);
    const dropB = rollLootTable(tables, 'loot_shadow_slime', () => 0.95);
    expect(dropA?.item.id).toBe('item_ember_gem');
    expect(dropB?.item.id).toBe('item_ember_potion');

    const project = createStarterProject();
    const res = executeSceneCommands(project, [
      {
        type: 'UPDATE_DATA_TABLES',
        patch: {
          items: [
            ...tables.items,
            {
              id: 'item_dragon_scale',
              name: 'Dragon Scale',
              icon: 'shield',
              category: 'armor',
              rarity: 'legendary',
              value: 500,
              effect: 'none',
              effectValue: 0,
              description: 'Legendary scale.',
            },
          ],
        },
      },
    ]);
    expect(res.changed).toBe(true);
    expect(findDataItem(res.project.dataTables, 'Dragon Scale')?.rarity).toBe(
      'legendary'
    );
  });

  it('exposes ctx.data (getItem / completeQuest / rollLoot) to Play Mode Scripts', () => {
    const project = createStarterProject();
    if (project.hud) project.hud.showTitleScreen = false;
    project.dataTables = createDefaultDataTables();
    const scene = getActiveScene(project);
    const ent = Object.values(scene.entities)[0];
    ent.components.push({
      id: 'cmp_data_test',
      type: 'Script',
      enabled: true,
      scriptName: 'QuestCompleter',
      code: `
        export function onStart(ctx) {
          const item = ctx.data.getItem('Ember Potion');
          if (item) ctx.data.completeQuest('quest_clear_sanctum');
        }
      `,
    });

    const rt = new GameplayRuntime();
    rt.step(project, { keysDown: new Set(), keysPressedThisFrame: new Set() }, 1 / 60);

    expect(findDataQuest(project.dataTables, 'quest_clear_sanctum')?.completed).toBe(
      true
    );
    expect(project.hud?.scoreValue).toBeGreaterThanOrEqual(250);
  });

  it('supports additive Multi-Select entity selection and live Profiler ring buffer in useEngineStore', () => {
    useEngineStore.setState({
      project: createStarterProject(),
      runtimeProject: null,
      playState: 'stopped',
      selectedEntityId: 'ent_hero_sprite',
      selectedEntityIds: ['ent_hero_sprite'],
      profilerOpen: false,
      fpsHistory: [60],
      past: [],
      future: [],
    });

    useEngineStore.getState().selectEntity('ent_forge_brazier', { additive: true });
    expect(useEngineStore.getState().selectedEntityIds).toEqual([
      'ent_hero_sprite',
      'ent_forge_brazier',
    ]);
    expect(useEngineStore.getState().selectedEntityId).toBe('ent_forge_brazier');

    // Toggle hero back off
    useEngineStore.getState().selectEntity('ent_hero_sprite', { additive: true });
    expect(useEngineStore.getState().selectedEntityIds).toEqual(['ent_forge_brazier']);

    // Profiler toggle + stats ring buffer
    useEngineStore.getState().toggleProfiler();
    expect(useEngineStore.getState().profilerOpen).toBe(true);
    useEngineStore.getState().setStats({
      fps: 58,
      entities: 12,
      drawCalls: 14,
      triangles: 2400,
      frameMs: 17.2,
    });
    expect(useEngineStore.getState().stats.triangles).toBe(2400);
    expect(useEngineStore.getState().fpsHistory.at(-1)).toBe(58);
  });

  it('embeds ctx.data Data Tables API in standalone runtime.js cleanly', () => {
    const js = generateStandaloneRuntimeJs();
    expect(js).toContain('completeQuest');
    expect(js).toContain('rollLoot');
    const withoutImports = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('tracks Phase 19 (v1.5.0) semantic release metadata', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(19);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
  });
});

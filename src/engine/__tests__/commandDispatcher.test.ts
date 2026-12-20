import { describe, expect, it } from 'vitest';
import {
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import { useEngineStore } from '../../store/useEngineStore';
import type { SpriteRendererComponent, TilemapComponent } from '../../types/components';

describe('executeSceneCommands', () => {
  it('creates, transforms, updates, and recursively deletes entities immutably', () => {
    const base = createStarterProject();
    const res1 = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_parent',
        name: 'Parent Node',
        preset: 'empty',
        transform: { position: [1, 2, 3] },
      },
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_child',
        name: 'Child Sprite',
        parentId: 'ent_parent',
        preset: 'billboard25d',
      },
    ]);

    expect(res1.changed).toBe(true);
    expect(res1.errors).toEqual([]);
    expect(getActiveScene(base).entities['ent_parent']).toBeUndefined();

    const scene1 = getActiveScene(res1.project);
    expect(scene1.entities['ent_parent'].transform.position).toEqual([1, 2, 3]);
    expect(scene1.entities['ent_parent'].childIds).toEqual(['ent_child']);
    expect(scene1.entities['ent_child'].parentId).toBe('ent_parent');

    const res2 = executeSceneCommands(res1.project, [
      {
        type: 'UPDATE_TRANSFORM',
        entityId: 'ent_child',
        transform: { position: [4, 0, -2], rotation: [0, 90, 0] },
      },
      {
        type: 'UPDATE_ENTITY',
        entityId: 'ent_child',
        patch: { name: 'Knight Clone', locked: true },
      },
    ]);

    const child = getActiveScene(res2.project).entities['ent_child'];
    expect(child.name).toBe('Knight Clone');
    expect(child.locked).toBe(true);
    expect(child.transform.position).toEqual([4, 0, -2]);
    expect(child.transform.rotation).toEqual([0, 90, 0]);

    const res3 = executeSceneCommands(res2.project, [
      { type: 'DELETE_ENTITY', entityId: 'ent_parent' },
    ]);
    const scene3 = getActiveScene(res3.project);
    expect(scene3.entities['ent_parent']).toBeUndefined();
    expect(scene3.entities['ent_child']).toBeUndefined();
  });

  it('reparents entities safely and rejects circular reparenting', () => {
    const base = createStarterProject();
    const setup = executeSceneCommands(base, [
      { type: 'CREATE_ENTITY', entityId: 'a', name: 'A' },
      { type: 'CREATE_ENTITY', entityId: 'b', name: 'B', parentId: 'a' },
      { type: 'CREATE_ENTITY', entityId: 'c', name: 'C', parentId: 'b' },
    ]);

    // Illegal circular reparent: A under C
    const circular = executeSceneCommands(setup.project, [
      { type: 'REPARENT_ENTITY', entityId: 'a', newParentId: 'c' },
    ]);
    expect(circular.changed).toBe(false);
    expect(circular.errors.length).toBeGreaterThan(0);

    // Legal reparent: C back to root
    const legal = executeSceneCommands(setup.project, [
      { type: 'REPARENT_ENTITY', entityId: 'c', newParentId: null, index: 0 },
    ]);
    expect(legal.changed).toBe(true);
    const scene = getActiveScene(legal.project);
    expect(scene.entities['c'].parentId).toBeNull();
    expect(scene.rootIds[0]).toBe('c');
    expect(scene.entities['b'].childIds).toEqual([]);
  });

  it('adds, updates, and removes components while protecting id and type', () => {
    const base = createStarterProject();
    const res1 = executeSceneCommands(base, [
      { type: 'CREATE_ENTITY', entityId: 'e1', name: 'Actor' },
      { type: 'ADD_COMPONENT', entityId: 'e1', componentType: 'SpriteRenderer' },
    ]);
    const comp = getActiveScene(res1.project).entities['e1'].components[0] as SpriteRendererComponent;
    expect(comp.type).toBe('SpriteRenderer');

    const res2 = executeSceneCommands(res1.project, [
      {
        type: 'UPDATE_COMPONENT',
        entityId: 'e1',
        componentId: comp.id,
        patch: { id: 'hacked', type: 'Light', activeTag: 'walk', flipX: true },
      },
    ]);
    const updated = getActiveScene(res2.project).entities['e1'].components[0] as SpriteRendererComponent;
    expect(updated.id).toBe(comp.id);
    expect(updated.type).toBe('SpriteRenderer');
    expect(updated.activeTag).toBe('walk');
    expect(updated.flipX).toBe(true);

    const res3 = executeSceneCommands(res2.project, [
      { type: 'REMOVE_COMPONENT', entityId: 'e1', componentId: comp.id },
    ]);
    expect(getActiveScene(res3.project).entities['e1'].components).toEqual([]);
  });

  it('paints and erases tiles via PAINT_TILES command', () => {
    const base = createStarterProject();
    const res = executeSceneCommands(base, [
      { type: 'CREATE_ENTITY', entityId: 'tm1', name: 'Ground', preset: 'tilemap' },
      {
        type: 'PAINT_TILES',
        entityId: 'tm1',
        cells: [
          { x: 0, y: 0, z: 0, tileId: 1 },
          { x: 1, y: 0, z: 0, tileId: 2 },
        ],
      },
    ]);

    const tm = getActiveScene(res.project).entities['tm1'].components[0] as TilemapComponent;
    expect(tm.tiles).toEqual({ '0,0,0': 1, '1,0,0': 2 });

    const erased = executeSceneCommands(res.project, [
      {
        type: 'PAINT_TILES',
        entityId: 'tm1',
        cells: [{ x: 0, y: 0, z: 0, tileId: null }],
      },
    ]);
    const tmAfter = getActiveScene(erased.project).entities['tm1'].components[0] as TilemapComponent;
    expect(tmAfter.tiles).toEqual({ '1,0,0': 2 });
  });

  it('clears dangling asset references when deleting an asset', () => {
    const base = createStarterProject();
    const res = executeSceneCommands(base, [
      { type: 'DELETE_ASSET', assetId: 'asset_voksa_knight' },
    ]);
    expect(res.project.assets['asset_voksa_knight']).toBeUndefined();
    const heroSprite = getActiveScene(res.project).entities['ent_hero_sprite']
      .components[0] as SpriteRendererComponent;
    expect(heroSprite.assetId).toBeNull();
  });

  it('handles scene creation, switching, and project settings updates', () => {
    const base = createStarterProject();
    const res = executeSceneCommands(base, [
      { type: 'CREATE_SCENE', sceneId: 'scene_2d', name: 'Dungeon 2D', cameraMode: '2D' },
      {
        type: 'UPDATE_PROJECT_SETTINGS',
        name: 'Voksa Quest',
        patch: { gridSnap: false, pixelsPerUnit: 16 },
      },
    ]);
    expect(res.project.activeSceneId).toBe('scene_2d');
    expect(res.project.name).toBe('Voksa Quest');
    expect(res.project.settings.gridSnap).toBe(false);
    expect(res.project.settings.pixelsPerUnit).toBe(16);
    expect(getActiveScene(res.project).cameraMode).toBe('2D');
  });
});

describe('useEngineStore Undo/Redo & Isolated Play Mode', () => {
  it('supports undo/redo and keeps Play Mode mutations isolated from editor state', () => {
    const store = useEngineStore.getState();
    store.resetStarterProject();

    store.executeCommands([
      {
        type: 'UPDATE_TRANSFORM',
        entityId: 'ent_hero_sprite',
        transform: { position: [3, 0, 0] },
      },
    ]);
    expect(
      getActiveScene(useEngineStore.getState().project).entities['ent_hero_sprite']
        .transform.position
    ).toEqual([3, 0, 0]);

    // Undo restores [0, 0, 0]
    useEngineStore.getState().undo();
    expect(
      getActiveScene(useEngineStore.getState().project).entities['ent_hero_sprite']
        .transform.position
    ).toEqual([0, 0, 0]);

    // Redo restores [3, 0, 0]
    useEngineStore.getState().redo();
    expect(
      getActiveScene(useEngineStore.getState().project).entities['ent_hero_sprite']
        .transform.position
    ).toEqual([3, 0, 0]);

    const pastLenBeforePlay = useEngineStore.getState().past.length;

    // Enter Play Mode & mutate runtime state
    useEngineStore.getState().play();
    useEngineStore.getState().executeCommands([
      {
        type: 'UPDATE_TRANSFORM',
        entityId: 'ent_hero_sprite',
        transform: { position: [99, 5, 0] },
      },
    ]);
    expect(
      getActiveScene(useEngineStore.getState().runtimeProject!).entities[
        'ent_hero_sprite'
      ].transform.position
    ).toEqual([99, 5, 0]);

    // Stop Play Mode restores pre-play [3, 0, 0] without adding Undo entries
    useEngineStore.getState().stop();
    expect(useEngineStore.getState().runtimeProject).toBeNull();
    expect(
      getActiveScene(useEngineStore.getState().project).entities['ent_hero_sprite']
        .transform.position
    ).toEqual([3, 0, 0]);
    expect(useEngineStore.getState().past.length).toBe(pastLenBeforePlay);
  });

  it('duplicates an entity with fresh component IDs and supports single-step Undo', () => {
    const store = useEngineStore.getState();
    store.resetStarterProject();
    const beforeCount = Object.keys(
      getActiveScene(useEngineStore.getState().project).entities
    ).length;

    useEngineStore.getState().duplicateEntity('ent_hero_sprite');
    const afterScene = getActiveScene(useEngineStore.getState().project);
    expect(Object.keys(afterScene.entities).length).toBe(beforeCount + 1);

    const copyId = useEngineStore.getState().selectedEntityId!;
    expect(copyId).not.toBe('ent_hero_sprite');
    expect(afterScene.entities[copyId].name).toBe('Voksa Knight Copy');
    expect(afterScene.entities[copyId].components[0].id).not.toBe(
      afterScene.entities['ent_hero_sprite'].components[0].id
    );

    useEngineStore.getState().undo();
    expect(
      Object.keys(getActiveScene(useEngineStore.getState().project).entities).length
    ).toBe(beforeCount);
  });
});

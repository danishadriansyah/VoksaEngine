import { describe, expect, it } from 'vitest';
import {
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import {
  applyAnimationClipAtTime,
  readEntityProperty,
} from '../../runtime/AnimationRuntime';
import { computeSpatialAttenuation } from '../../runtime/AudioMixer';
import { useEngineStore } from '../../store/useEngineStore';
import type {
  HealthComponent,
  ShaderEffectComponent,
} from '../../types/components';

describe('Phase 11 Editor & Visual Pro (Live Play Inspector, Prefab Instance Sync, Shader FX & Spatial Audio)', () => {
  it('propagates Prefab overrides across all linked instances across scenes while preserving world positions', () => {
    const base = createStarterProject();
    // Spawn a second linked Shadow Slime in Scene 1 at x = 8
    const s1 = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_slime_clone',
        name: 'Shadow Slime B',
        prefabId: 'prefab_shadow_slime',
        transform: { position: [8, 1, 0], scale: [1.15, 1.15, 1.15] },
        components: base.assets['prefab_shadow_slime'].kind === 'prefab'
          ? JSON.parse(JSON.stringify(base.assets['prefab_shadow_slime'].template.components))
          : [],
      },
    ]);

    const slimeA = getActiveScene(s1.project).entities['ent_slime_guard'];
    const hpComp = slimeA.components.find(
      (c): c is HealthComponent => c.type === 'Health'
    )!;

    // Modify Slime A's HP to 120 and add a ShaderEffect outline, then Apply & Sync All!
    const s2 = executeSceneCommands(s1.project, [
      {
        type: 'UPDATE_COMPONENT',
        entityId: slimeA.id,
        componentId: hpComp.id,
        patch: { current: 120, max: 120 },
      },
      {
        type: 'ADD_COMPONENT',
        entityId: slimeA.id,
        componentType: 'ShaderEffect',
      },
      {
        type: 'SYNC_PREFAB_INSTANCES',
        prefabId: 'prefab_shadow_slime',
        sourceEntityId: slimeA.id,
      },
    ]);

    expect(s2.changed).toBe(true);
    expect(s2.errors).toEqual([]);

    // Slime B in Scene 1 keeps its position [8, 1, 0] but received max HP 120 + ShaderEffect!
    const syncedB = getActiveScene(s2.project).entities['ent_slime_clone'];
    expect(syncedB.transform.position).toEqual([8, 1, 0]);
    const syncedBHp = syncedB.components.find(
      (c): c is HealthComponent => c.type === 'Health'
    )!;
    expect(syncedBHp.max).toBe(120);
    expect(syncedB.components.some((c) => c.type === 'ShaderEffect')).toBe(true);

    // Linked Slime in Scene 2 (Obsidian Vault) also synced!
    const scene2 = s2.project.scenes.find((sc) => sc.id === 'scene_vault')!;
    const vaultSlime = Object.values(scene2.entities).find(
      (e) => e.prefabId === 'prefab_shadow_slime'
    )!;
    expect(vaultSlime).toBeDefined();
    const vaultHp = vaultSlime.components.find(
      (c): c is HealthComponent => c.type === 'Health'
    )!;
    expect(vaultHp.max).toBe(120);
  });

  it('animates ShaderEffect intensity via AnimationPlayer keyframes cleanly', () => {
    const base = createStarterProject();
    const { project } = executeSceneCommands(base, [
      {
        type: 'ADD_COMPONENT',
        entityId: 'ent_hero_sprite',
        componentType: 'ShaderEffect',
      },
    ]);

    const hero = getActiveScene(project).entities['ent_hero_sprite'];
    const fx = hero.components.find(
      (c): c is ShaderEffectComponent => c.type === 'ShaderEffect'
    )!;
    fx.preset = 'dissolve';
    fx.intensity = 0;

    applyAnimationClipAtTime(
      hero,
      {
        id: 'clip_dissolve',
        name: 'Dissolve Out',
        duration: 1,
        loop: false,
        tracks: [
          {
            id: 't_fx',
            property: 'shader.intensity',
            keyframes: [
              { id: 'k1', time: 0, value: 0, easing: 'linear' },
              { id: 'k2', time: 1, value: 1, easing: 'linear' },
            ],
          },
        ],
      },
      0.5
    );

    expect(readEntityProperty(hero, 'shader.intensity')).toBeCloseTo(0.5, 2);
  });

  it('computes 2D/3D spatial distance audio attenuation accurately', () => {
    // Within refDistance (2.5) -> full volume (1.0)
    expect(computeSpatialAttenuation([0, 0, 0], [1.5, 0, 0], 2.5, 12.5)).toBe(1);
    // Beyond maxDistance (12.5) -> silent (0.0)
    expect(computeSpatialAttenuation([0, 0, 0], [15, 0, 0], 2.5, 12.5)).toBe(0);
    // Midpoint (distance 7.5 = 50% of falloff span) -> quadratic rolloff 0.25
    expect(computeSpatialAttenuation([0, 0, 0], [7.5, 0, 0], 2.5, 12.5)).toBeCloseTo(
      0.25,
      2
    );
  });

  it('applies Live Play-Mode Inspector edits to isolated runtimeProject and reverts cleanly on Stop', () => {
    useEngineStore.setState({
      project: createStarterProject(),
      runtimeProject: null,
      playState: 'stopped',
      past: [],
      future: [],
    });

    const origX = getActiveScene(useEngineStore.getState().project).entities[
      'ent_hero_sprite'
    ].transform.position[0];

    useEngineStore.getState().play();
    expect(useEngineStore.getState().playState).toBe('playing');

    // Live edit hero position during Play Mode
    useEngineStore.getState().executeCommands([
      {
        type: 'UPDATE_TRANSFORM',
        entityId: 'ent_hero_sprite',
        transform: { position: [9.5, 2, 0] },
      },
    ]);

    const liveX = getActiveScene(useEngineStore.getState().runtimeProject!).entities[
      'ent_hero_sprite'
    ].transform.position[0];
    expect(liveX).toBe(9.5);
    // Editor undo history remains untouched
    expect(useEngineStore.getState().past).toHaveLength(0);

    // Toggle Collision Debug ON/OFF
    useEngineStore.getState().toggleDebugColliders();
    expect(useEngineStore.getState().debugColliders).toBe(true);
    useEngineStore.getState().toggleDebugColliders();
    expect(useEngineStore.getState().debugColliders).toBe(false);

    // Stop reverts hero position back to exact pre-play editor state
    useEngineStore.getState().stop();
    const afterStopX = getActiveScene(useEngineStore.getState().project).entities[
      'ent_hero_sprite'
    ].transform.position[0];
    expect(afterStopX).toBe(origX);
  });
});

import { describe, expect, it } from 'vitest';
import {
  cloneProject,
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import {
  applyAnimationClipAtTime,
  evaluateAnimationTrack,
  resolveNextAnimatorState,
} from '../../runtime/AnimationRuntime';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import type {
  AnimationClip,
  AnimationTrack,
  AnimatorComponent,
  LightComponent,
  SpriteRendererComponent,
} from '../../types/components';

describe('Phase 9 Keyframe Property Timeline (AnimationPlayer) & Visual Animation State Machine (Animator)', () => {
  it('interpolates keyframes across linear, easeInOut, easeOut, and step curves with boundary clamping', () => {
    const linearTrack: AnimationTrack = {
      id: 't1',
      property: 'position.x',
      keyframes: [
        { id: 'k1', time: 0, value: 0, easing: 'linear' },
        { id: 'k2', time: 2, value: 10, easing: 'linear' },
      ],
    };
    expect(evaluateAnimationTrack(linearTrack, -1)).toBe(0);
    expect(evaluateAnimationTrack(linearTrack, 1)).toBeCloseTo(5, 3);
    expect(evaluateAnimationTrack(linearTrack, 5)).toBe(10);

    const stepTrack: AnimationTrack = {
      id: 't2',
      property: 'scale.x',
      keyframes: [
        { id: 'k1', time: 0, value: 1, easing: 'step' },
        { id: 'k2', time: 1, value: 3, easing: 'step' },
      ],
    };
    expect(evaluateAnimationTrack(stepTrack, 0.9)).toBe(1);
    expect(evaluateAnimationTrack(stepTrack, 1.0)).toBe(3);

    const easeTrack: AnimationTrack = {
      id: 't3',
      property: 'position.y',
      keyframes: [
        { id: 'k1', time: 0, value: 0, easing: 'easeInOut' },
        { id: 'k2', time: 1, value: 4, easing: 'easeInOut' },
      ],
    };
    expect(evaluateAnimationTrack(easeTrack, 0.25)).toBeCloseTo(0.5, 2);
    expect(evaluateAnimationTrack(easeTrack, 0.5)).toBeCloseTo(2.0, 2);
  });

  it('applies multi-track AnimationClip values onto transform, light intensity, and sprite opacity', () => {
    const project = cloneProject(createStarterProject());
    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const brazier = scene.entities['ent_forge_brazier'];

    const clipHero: AnimationClip = {
      id: 'clip_hero_fade',
      name: 'Fade & Grow',
      duration: 1,
      loop: false,
      tracks: [
        {
          id: 'tr_sx',
          property: 'scale.x',
          keyframes: [
            { id: 'a', time: 0, value: 1, easing: 'linear' },
            { id: 'b', time: 1, value: 2, easing: 'linear' },
          ],
        },
        {
          id: 'tr_op',
          property: 'sprite.opacity',
          keyframes: [
            { id: 'c', time: 0, value: 1, easing: 'linear' },
            { id: 'd', time: 1, value: 0.2, easing: 'linear' },
          ],
        },
      ],
    };

    applyAnimationClipAtTime(hero, clipHero, 0.5);
    expect(hero.transform.scale[0]).toBeCloseTo(1.5, 2);
    const sp = hero.components.find(
      (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
    )!;
    expect(sp.opacity).toBeCloseTo(0.6, 2);

    const clipLight: AnimationClip = {
      id: 'clip_pulse',
      name: 'Pulse',
      duration: 1,
      loop: true,
      tracks: [
        {
          id: 'tr_l',
          property: 'light.intensity',
          keyframes: [
            { id: 'a', time: 0, value: 2, easing: 'linear' },
            { id: 'b', time: 1, value: 8, easing: 'linear' },
          ],
        },
      ],
    };
    applyAnimationClipAtTime(brazier, clipLight, 0.5);
    const light = brazier.components.find(
      (c): c is LightComponent => c.type === 'Light'
    )!;
    expect(light.intensity).toBeCloseTo(5, 2);
  });

  it('auto-plays AnimationPlayer tracks and drives Animator State Machine transitions in GameplayRuntime', () => {
    const project = cloneProject(createStarterProject());
    const scene = getActiveScene(project);
    const cp = scene.entities['ent_arcane_checkpoint'];
    const hero = scene.entities['ent_hero_sprite'];

    const runtime = new GameplayRuntime();
    const idleInput = {
      keysDown: new Set<string>(),
      keysPressedThisFrame: new Set<string>(),
    };

    // Advance 0.6s -> checkpoint should hover above 2.5 and rotate on Y
    for (let i = 0; i < 30; i++) {
      runtime.step(project, idleInput, 0.02);
    }
    expect(cp.transform.position[1]).toBeGreaterThan(2.6);
    expect(cp.transform.rotation[1]).toBeGreaterThan(40);

    // Move hero right -> Animator auto-binds speed > 0.1 and switches sprite tag to 'walk'
    const walkInput = {
      keysDown: new Set<string>(['KeyD']),
      keysPressedThisFrame: new Set<string>(),
    };
    runtime.step(project, walkInput, 0.02);
    const heroSprite = hero.components.find(
      (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
    )!;
    expect(heroSprite.activeTag).toBe('walk');

    // Trigger Attack -> Animator auto-binds attacking == true -> 'attack'
    const atkInput = {
      keysDown: new Set<string>(),
      keysPressedThisFrame: new Set<string>(['KeyJ']),
    };
    runtime.step(project, atkInput, 0.02);
    expect(heroSprite.activeTag).toBe('attack');
  });

  it('triggers AnimationPlayer clips via EventGraph PLAY_ANIMATION_CLIP and exports valid runtime.js', () => {
    const base = createStarterProject();
    const { project } = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_cutscene_gate',
        name: 'Sanctum Gate',
        preset: 'mesh3d',
        transform: { position: [0, 0, 0] },
      },
      {
        type: 'ADD_COMPONENT',
        entityId: 'ent_cutscene_gate',
        componentType: 'AnimationPlayer',
      },
      {
        type: 'ADD_COMPONENT',
        entityId: 'ent_cutscene_gate',
        component: {
          id: 'cmp_gate_ev',
          type: 'EventGraph',
          enabled: true,
          rules: [
            {
              id: 'r_open',
              enabled: true,
              trigger: 'onKeyPress',
              triggerParam: 'KeyO',
              action: 'PLAY_ANIMATION_CLIP',
              targetEntityId: 'self',
              actionValue: 'Float & Spin',
            },
          ],
        },
      },
    ]);

    const scene = getActiveScene(project);
    const gate = scene.entities['ent_cutscene_gate'];
    const ap = gate.components.find((c) => c.type === 'AnimationPlayer')!;
    if (ap.type === 'AnimationPlayer') ap.playOnStart = false;

    const runtime = new GameplayRuntime();
    runtime.step(
      project,
      { keysDown: new Set(), keysPressedThisFrame: new Set(['KeyO']) },
      0.02
    );
    for (let i = 0; i < 20; i++) {
      runtime.step(
        project,
        { keysDown: new Set(), keysPressedThisFrame: new Set() },
        0.02
      );
    }
    expect(gate.transform.rotation[1]).toBeGreaterThan(20);

    // Verify standalone Animator transition resolution helper directly
    const animator = scene.entities['ent_hero_sprite'].components.find(
      (c): c is AnimatorComponent => c.type === 'Animator'
    )!;
    animator.parameters = [
      { name: 'speed', type: 'float', value: 4.5 },
      { name: 'grounded', type: 'bool', value: true },
      { name: 'attacking', type: 'bool', value: false },
    ];
    const next = resolveNextAnimatorState(animator, 'st_idle');
    expect(next?.name).toBe('Walk');

    // Verify generated HTML5 runtime.js parses cleanly
    const runtimeSrc = generateStandaloneRuntimeJs();
    expect(runtimeSrc).toContain('AnimationPlayer');
    expect(runtimeSrc).toContain('PLAY_ANIMATION_CLIP');
    const withoutImports = runtimeSrc.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });
});

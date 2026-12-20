import { describe, expect, it } from 'vitest';
import {
  cloneProject,
  createDefaultComponent,
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import {
  collectSceneColliders,
} from '../../runtime/PhysicsSystem';
import {
  compileUserScript,
  stripTypeScriptSyntax,
  type RuntimeInputState,
} from '../../runtime/ScriptRunner';
import type {
  CharacterControllerComponent,
  LightComponent,
  SpriteRendererComponent,
} from '../../types/components';

function makeInput(down: string[] = [], pressed: string[] = []): RuntimeInputState {
  return {
    keysDown: new Set(down),
    keysPressedThisFrame: new Set(pressed),
  };
}

describe('Phase 2 Physics, Tilemap Auto-Colliders & GameplayRuntime', () => {
  it('generates solid AABB colliders automatically from painted Tilemap cells', () => {
    const project = createStarterProject();
    const scene = getActiveScene(project);
    const { solids, triggers } = collectSceneColliders(scene, 'ent_hero_sprite');

    // Starter tilemap has >20 painted tiles + Elder Shrine, Checkpoint & Portal triggers
    const tilemapColliders = solids.filter((s) => s.source === 'tilemap');
    expect(tilemapColliders.length).toBeGreaterThan(20);
    expect(triggers.length).toBe(3);
    expect(triggers.map((t) => t.entityId)).toContain('ent_arcane_checkpoint');
    expect(triggers.map((t) => t.entityId)).toContain('ent_elder_shrine');
    expect(triggers.map((t) => t.entityId)).toContain('ent_level2_portal');
  });

  it('runs platformer gravity, landing, WASD walk, jump, flipX, and attack tag binding', () => {
    const project = cloneProject(createStarterProject());
    const runtime = new GameplayRuntime();
    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const sprite = hero.components.find(
      (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
    )!;

    // Let hero settle onto tilemap floor (top of y=-1 cell is y=-0.5)
    for (let i = 0; i < 30; i++) {
      runtime.step(project, makeInput(), 1 / 60);
    }
    expect(hero.transform.position[1]).toBeCloseTo(-0.5, 2);
    expect(sprite.activeTag).toBe('idle');

    // Walk right
    for (let i = 0; i < 10; i++) {
      runtime.step(project, makeInput(['KeyD']), 1 / 60);
    }
    expect(hero.transform.position[0]).toBeGreaterThan(0.5);
    expect(sprite.activeTag).toBe('walk');
    expect(sprite.flipX).toBe(false);

    // Walk left -> auto flips X
    runtime.step(project, makeInput(['KeyA']), 1 / 60);
    expect(sprite.flipX).toBe(true);

    // Jump -> rises above floor and binds 'jump' tag
    runtime.step(project, makeInput(['Space'], ['Space']), 1 / 60);
    runtime.step(project, makeInput(['Space']), 1 / 60);
    expect(hero.transform.position[1]).toBeGreaterThan(-0.4);
    expect(sprite.activeTag).toBe('jump');

    // Attack -> binds one-shot 'attack' tag
    runtime.step(project, makeInput(['KeyJ'], ['KeyJ']), 1 / 60);
    expect(sprite.activeTag).toBe('attack');
  });

  it('supports Top-Down 8-directional movement with normalized diagonal speed', () => {
    const project = cloneProject(createStarterProject());
    const scene = getActiveScene(project);
    scene.cameraMode = '2D';
    const hero = scene.entities['ent_hero_sprite'];
    hero.transform.position = [0, 3, 0];
    const ctrl = hero.components.find(
      (c): c is CharacterControllerComponent => c.type === 'CharacterController'
    )!;
    ctrl.mode = 'topdown';
    ctrl.moveSpeed = 4;

    const runtime = new GameplayRuntime();
    runtime.step(project, makeInput(['KeyD', 'KeyW']), 0.5);

    // Normalized diagonal distance = 4 * 0.5 = 2.0 -> dx ≈ 1.414, dy ≈ 1.414
    expect(hero.transform.position[0]).toBeCloseTo(Math.SQRT2, 2);
    expect(hero.transform.position[1]).toBeCloseTo(3 + Math.SQRT2, 2);
  });

  it('fires Visual EventGraph rules (Light, Score, VFX burst, SFX) on Trigger enter', () => {
    const project = cloneProject(createStarterProject());
    const logs: string[] = [];
    const sfxPlayed: string[] = [];
    const bursts: string[] = [];
    const runtime = new GameplayRuntime({
      onLog: (_lvl, _src, msg) => logs.push(msg),
      onPlayRetroSfx: (kind) => sfxPlayed.push(kind),
      onSpawnParticleBurst: (entityId) => bursts.push(entityId),
    });

    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const cyanLamp = scene.entities['ent_cyan_lamp'];
    const lightComp = cyanLamp.components.find(
      (c): c is LightComponent => c.type === 'Light'
    )!;

    expect(lightComp.intensity).toBe(4.5);

    // Place hero right inside Arcane Checkpoint trigger at (6.2, 2.5, 0)
    hero.transform.position = [6.2, 2.6, 0];
    runtime.step(project, makeInput(), 1 / 60);

    expect(lightComp.intensity).toBe(12);
    expect(project.hud?.scoreValue).toBe(100);
    expect(bursts).toContain('ent_arcane_checkpoint');
    expect(sfxPlayed).toContain('checkpoint');
    expect(logs.some((m) => m.includes('Checkpoint Reached'))).toBe(true);
  });

  it('opens NPC Dialogue on interact key and applies branching choice rewards to HUD', () => {
    const project = cloneProject(createStarterProject());
    let latestPrompt: string | null = null;
    let latestSpeaker: string | null = null;

    const runtime = new GameplayRuntime({
      onUiChange: (ui) => {
        latestPrompt = ui.interactPrompt;
        latestSpeaker = ui.activeDialogue?.node.speaker ?? null;
      },
    });

    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    // Stand next to Elder Shrine at (-2.4, 0, -0.2)
    hero.transform.position = [-2.4, 0, 0];
    runtime.step(project, makeInput(), 1 / 60);
    expect(latestPrompt).toContain('Press [E]');

    // Press E to open dialogue
    runtime.step(project, makeInput(['KeyE'], ['KeyE']), 1 / 60);
    expect(latestSpeaker).toBe('Sanctum Elder');

    // Advance from start node to choice node
    runtime.advanceDialogue(project);
    // Pick '+50 Ember Score' choice
    runtime.advanceDialogue(project, 'ch_ember');
    expect(project.hud?.scoreValue).toBe(50);
  });

  it('supports undoable UPDATE_HUD, UPDATE_ASSET (Dialogue), and Scene Fog commands', () => {
    const base = createStarterProject();
    const res = executeSceneCommands(base, [
      { type: 'UPDATE_HUD', patch: { hpCurrent: 42, scoreLabel: 'GOLD' } },
      { type: 'UPDATE_SCENE', patch: { fogEnabled: true, fogNear: 5, fogFar: 20 } },
      { type: 'UPDATE_ASSET', assetId: 'asset_dlg_elder', patch: { name: 'Elder V2' } },
    ]);
    expect(res.changed).toBe(true);
    expect(res.project.hud?.hpCurrent).toBe(42);
    expect(res.project.hud?.scoreLabel).toBe('GOLD');
    expect(getActiveScene(res.project).fogNear).toBe(5);
    expect(res.project.assets['asset_dlg_elder'].name).toBe('Elder V2');
  });

  it('transpiles and executes TypeScript ScriptComponent hooks inside GameplayRuntime', () => {
    const tsSource = `
      interface Config { speed: number; }
      type Axis = 'x' | 'y';
      export function onStart(ctx: any): void {
        ctx.log('TS script booted');
      }
      export function onUpdate(ctx: any, dt: number): void {
        const speed: number = 10 as number;
        ctx.move(speed * dt, 0, 0);
      }
    `;

    const stripped = stripTypeScriptSyntax(tsSource);
    expect(stripped).not.toContain('interface Config');
    expect(stripped).not.toContain('type Axis');

    const compiled = compileUserScript(tsSource);
    expect(compiled.error).toBeUndefined();
    expect(typeof compiled.hooks.onUpdate).toBe('function');

    const base = createStarterProject();
    const res = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_scripted',
        name: 'Moving Drone',
        transform: { position: [0, 4, 0] },
        components: [
          createDefaultComponent('Script', {
            scriptName: 'DroneMover',
            code: tsSource,
          }),
        ],
      },
    ]);

    const logs: string[] = [];
    const runtime = new GameplayRuntime({
      onLog: (_lvl, _src, msg) => logs.push(msg),
    });
    runtime.step(res.project, makeInput(), 0.25);

    const drone = getActiveScene(res.project).entities['ent_scripted'];
    expect(drone.transform.position[0]).toBeCloseTo(2.5, 3);
    expect(logs).toContain('TS script booted');
  });

  it('tracks Follow Target with Camera smoothing and clamps within bounds', () => {
    const project = cloneProject(createStarterProject());
    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const cam = scene.entities['ent_main_camera'];

    // Move hero far right beyond camera boundsMax X=6
    hero.transform.position = [20, 2, 0];
    const runtime = new GameplayRuntime();
    for (let i = 0; i < 60; i++) {
      runtime.step(project, makeInput(), 1 / 30);
    }

    // Camera X should smoothly clamp to boundsMax[0] = 7
    expect(cam.transform.position[0]).toBeCloseTo(7, 1);
  });
});

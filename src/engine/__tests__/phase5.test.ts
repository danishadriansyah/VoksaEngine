import { describe, expect, it } from 'vitest';
import { cloneProject, getActiveScene } from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import {
  GameplayRuntime,
  type RuntimeUiSnapshot,
} from '../../runtime/GameplayRuntime';
import type { RuntimeInputState } from '../../runtime/ScriptRunner';
import type { HealthComponent } from '../../types/components';

function makeInput(down: string[] = [], pressed: string[] = []): RuntimeInputState {
  return {
    keysDown: new Set(down),
    keysPressedThisFrame: new Set(pressed),
  };
}

describe('Phase 5 Combat, Enemy AI, Prefab Spawner & Multi-Scene Portals', () => {
  it('deals melee slash damage (J), respects invincibility frames, defeats enemy, and awards score', () => {
    const project = cloneProject(createStarterProject());
    const runtime = new GameplayRuntime();
    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const slime = scene.entities['ent_slime_guard'];
    const slimeHp = slime.components.find(
      (c): c is HealthComponent => c.type === 'Health'
    )!;

    // Stand right to the left of the slime facing right
    hero.transform.position = [slime.transform.position[0] - 0.8, slime.transform.position[1], 0];
    expect(slimeHp.current).toBe(50);

    // First melee strike -> 50 - 25 = 25 HP
    runtime.step(project, makeInput(['KeyJ'], ['KeyJ']), 1 / 60);
    expect(slimeHp.current).toBe(25);
    expect(slime.visible).toBe(true);

    // Wait out invincibility & attack cooldown (0.4s)
    for (let i = 0; i < 25; i++) {
      runtime.step(project, makeInput(), 1 / 60);
    }

    // Reposition next to slime and strike again -> 0 HP, enemy defeated +75 Ember
    hero.transform.position = [slime.transform.position[0] - 0.7, slime.transform.position[1], 0];
    runtime.step(project, makeInput(['KeyJ'], ['KeyJ']), 1 / 60);
    expect(slimeHp.current).toBe(0);
    expect(slime.visible).toBe(false);
    expect(project.hud?.scoreValue).toBe(75);
  });

  it('fires Forge Bolt projectile prefab (K) at runtime and damages Enemy on impact', () => {
    const project = cloneProject(createStarterProject());
    let sceneGraphNotified = 0;
    const runtime = new GameplayRuntime({
      onSceneGraphChanged: () => {
        sceneGraphNotified += 1;
      },
    });
    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const slime = scene.entities['ent_slime_guard'];
    const slimeHp = slime.components.find(
      (c): c is HealthComponent => c.type === 'Health'
    )!;

    // Position hero 1.8 units left of slime at same height and press K
    hero.transform.position = [slime.transform.position[0] - 1.8, slime.transform.position[1], 0];
    runtime.step(project, makeInput(['KeyK'], ['KeyK']), 1 / 60);
    expect(sceneGraphNotified).toBeGreaterThan(0);

    // Advance 15 frames (~0.25s, bolt moves at 12 u/s -> 3 units)
    for (let i = 0; i < 15; i++) {
      runtime.step(project, makeInput(), 1 / 60);
    }
    expect(slimeHp.current).toBeLessThan(50);
  });

  it('applies Enemy AI contact damage to Player and triggers Game Over at 0 HP', () => {
    const project = cloneProject(createStarterProject());
    const uiEvents: RuntimeUiSnapshot[] = [];
    const runtime = new GameplayRuntime({
      onUiChange: (ui) => {
        uiEvents.push(ui);
      },
    });
    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const heroHp = hero.components.find(
      (c): c is HealthComponent => c.type === 'Health'
    )!;
    const slime = scene.entities['ent_slime_guard'];

    heroHp.current = 10;
    hero.transform.position = [...slime.transform.position];
    runtime.step(project, makeInput(), 1 / 60);

    expect(heroHp.current).toBe(0);
    expect(project.hud?.hpCurrent).toBe(0);
    expect(uiEvents[uiEvents.length - 1]?.gameStatus).toBe('game_over');
  });

  it('transitions from Level 1 to Level 2 via PortalTrigger and reaches Victory Goal', () => {
    const project = cloneProject(createStarterProject());
    const uiEvents: RuntimeUiSnapshot[] = [];
    const runtime = new GameplayRuntime({
      onUiChange: (ui) => {
        uiEvents.push(ui);
      },
    });

    const scene1 = getActiveScene(project);
    expect(scene1.id).toBe('scene_main');
    const hero1 = scene1.entities['ent_hero_sprite'];
    project.hud!.scoreValue = 150;

    // Move hero into Vault Portal at (7.8, 3.1, -0.15) and press E
    hero1.transform.position = [7.8, 2.8, 0];
    runtime.step(project, makeInput(['KeyE'], ['KeyE']), 1 / 60);

    // Active scene should now be Obsidian Vault (Lv.2) with score preserved
    expect(project.activeSceneId).toBe('scene_vault');
    expect(project.hud?.scoreValue).toBe(150);

    const scene2 = getActiveScene(project);
    const hero2 = scene2.entities['ent_lv2_hero'];
    expect(hero2.transform.position[0]).toBeCloseTo(-3, 2);

    // Touch Forge Relic Victory Goal at (8.8, 4.1, 0)
    hero2.transform.position = [8.8, 3.8, 0];
    runtime.step(project, makeInput(), 1 / 60);
    expect(uiEvents[uiEvents.length - 1]?.gameStatus).toBe('victory');
  });
});

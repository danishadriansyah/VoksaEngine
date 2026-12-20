import { describe, expect, it } from 'vitest';
import { cloneProject, getActiveScene } from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import {
  deleteAssetFromSharedLibrary,
  listSharedLibraryAssets,
  saveAssetToSharedLibrary,
} from '../sharedLibrary';
import { normalizeSyncedSpritePayload } from '../voksaLiveSync';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import type { HealthComponent } from '../../types/components';

describe('Phase 6 Live Sync, Frame Animation Events & Shared Asset Library', () => {
  it('normalizes Voksa Pixel live sync payloads into valid SpritesheetAssets with stable IDs', () => {
    const asset = normalizeSyncedSpritePayload({
      type: 'VOKSA_SPRITE_SYNC',
      name: 'Cyber Hero',
      imageDataUrl: 'data:image/png;base64,AAAA',
      metadata: {
        meta: {
          image: 'spritesheet.png',
          tileWidth: 32,
          tileHeight: 32,
          columns: 4,
          totalFrames: 4,
          padding: 1,
        },
        frames: [
          { index: 0, x: 1, y: 1, w: 32, h: 32, durationMs: 120 },
          { index: 1, x: 34, y: 1, w: 32, h: 32, durationMs: 120 },
          { index: 2, x: 67, y: 1, w: 32, h: 32, durationMs: 120 },
          { index: 3, x: 100, y: 1, w: 32, h: 32, durationMs: 120 },
        ],
        tags: [{ name: 'idle', from: 0, to: 1 }],
      },
    });

    expect(asset.id).toBe('sync_cyber_hero');
    expect(asset.kind).toBe('spritesheet');
    expect(asset.sheetWidth).toBe(133);
    expect(asset.sheetHeight).toBe(34);
    expect(asset.metadata.tags[0].name).toBe('idle');
  });

  it('saves, lists, and deletes assets in the Cross-Project Shared Library', async () => {
    const project = createStarterProject();
    const prefab = project.assets['prefab_forge_bolt'];

    await saveAssetToSharedLibrary(prefab);
    const items = await listSharedLibraryAssets();
    expect(items.some((i) => i.id === 'prefab_forge_bolt')).toBe(true);

    await deleteAssetFromSharedLibrary('prefab_forge_bolt');
    const after = await listSharedLibraryAssets();
    expect(after.some((i) => i.id === 'prefab_forge_bolt')).toBe(false);
  });

  it('executes frame-accurate SpriteAnimationEvents (SFX, VFX, MELEE_HITBOX, LOG)', () => {
    const project = cloneProject(createStarterProject());
    const sfx: string[] = [];
    const bursts: string[] = [];
    const logs: string[] = [];

    const runtime = new GameplayRuntime({
      onPlayRetroSfx: (k) => sfx.push(k),
      onSpawnParticleBurst: (id, _c, preset) => bursts.push(`${id}:${preset}`),
      onLog: (_l, _s, msg) => logs.push(msg),
    });

    const scene = getActiveScene(project);
    const hero = scene.entities['ent_hero_sprite'];
    const slime = scene.entities['ent_slime_guard'];
    const slimeHp = slime.components.find(
      (c): c is HealthComponent => c.type === 'Health'
    )!;

    hero.transform.position = [slime.transform.position[0] - 0.75, slime.transform.position[1], 0];

    runtime.triggerAnimationEvent(project, hero.id, {
      id: 'ev1',
      frameIndex: 3,
      action: 'SPAWN_PARTICLE',
      value: 'dust',
    });
    runtime.triggerAnimationEvent(project, hero.id, {
      id: 'ev2',
      frameIndex: 7,
      action: 'PLAY_SFX',
      value: 'attack',
    });
    runtime.triggerAnimationEvent(project, hero.id, {
      id: 'ev3',
      frameIndex: 7,
      action: 'MELEE_HITBOX',
      value: '30',
    });
    runtime.triggerAnimationEvent(project, hero.id, {
      id: 'ev4',
      frameIndex: 7,
      action: 'LOG',
      value: 'Slash peak frame!',
    });

    expect(bursts).toContain('ent_hero_sprite:dust');
    expect(sfx).toContain('attack');
    expect(slimeHp.current).toBe(20);
    expect(logs).toContain('Slash peak frame!');
  });
});

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  createDefaultComponent,
  executeSceneCommands,
} from '../commandDispatcher';
import { generateNormalMapPixels } from '../normalMapGenerator';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import { normalizeSyncedSpritePayload } from '../voksaLiveSync';
import { importVoksaPixelZip } from '../voksaPixelImporter';
import type { SpriteRendererComponent } from '../../types/components';

describe('Phase 15: 2D Normal Map HD-2D Dynamic Lighting', () => {
  it('generates OpenGL tangent-space normals for flat, luminance-gradient, and alpha-silhouette sprites', () => {
    // 1. Uniform opaque 4x4 block -> flat tangent-space normal (128, 128, 255, 255)
    const flat = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      flat[i * 4] = 160;
      flat[i * 4 + 1] = 160;
      flat[i * 4 + 2] = 160;
      flat[i * 4 + 3] = 255;
    }
    const flatOut = generateNormalMapPixels(flat, 4, 4);
    const center = (2 * 4 + 2) * 4;
    expect([
      flatOut[center],
      flatOut[center + 1],
      flatOut[center + 2],
      flatOut[center + 3],
    ]).toEqual([128, 128, 255, 255]);

    // 2. Horizontal luminance ramp (dark left -> bright right) -> surface faces left (R < 128)
    const ramp = new Uint8ClampedArray(5 * 3 * 4);
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 5; x++) {
        const v = Math.round((x / 4) * 255);
        const p = (y * 5 + x) * 4;
        ramp[p] = v;
        ramp[p + 1] = v;
        ramp[p + 2] = v;
        ramp[p + 3] = 255;
      }
    }
    const rampOut = generateNormalMapPixels(ramp, 5, 3, { strength: 2.0, bevel: 0 });
    const midRampR = rampOut[(1 * 5 + 2) * 4];
    expect(midRampR).toBeLessThan(128);

    // 3. 5x5 sprite surrounded by transparent border -> silhouette bevel tilts outward in all 4 directions
    const sprite = new Uint8ClampedArray(5 * 5 * 4);
    for (let y = 1; y <= 3; y++) {
      for (let x = 1; x <= 3; x++) {
        const p = (y * 5 + x) * 4;
        sprite[p] = 210;
        sprite[p + 1] = 170;
        sprite[p + 2] = 130;
        sprite[p + 3] = 255;
      }
    }
    const bevelOut = generateNormalMapPixels(sprite, 5, 5);
    // Transparent corner preserves A=0 and flat RGB
    expect([bevelOut[0], bevelOut[1], bevelOut[2], bevelOut[3]]).toEqual([
      128, 128, 255, 0,
    ]);
    // Left edge faces left (-X -> R < 128), Right edge faces right (+X -> R > 128)
    expect(bevelOut[(2 * 5 + 1) * 4]).toBeLessThan(128);
    expect(bevelOut[(2 * 5 + 3) * 4]).toBeGreaterThan(128);
    // Top edge faces up (+Y -> G > 128), Bottom edge faces down (-Y -> G < 128)
    expect(bevelOut[(1 * 5 + 2) * 4 + 1]).toBeGreaterThan(128);
    expect(bevelOut[(3 * 5 + 2) * 4 + 1]).toBeLessThan(128);
  });

  it('extracts spritesheet_normal.png from Voksa Pixel _engine.zip without confusing diffuse texture', async () => {
    const zip = new JSZip();
    zip.file(
      'spritesheet.json',
      JSON.stringify({
        meta: {
          image: 'spritesheet.png',
          tileWidth: 32,
          tileHeight: 32,
          columns: 2,
          totalFrames: 2,
          padding: 1,
        },
        frames: [
          { index: 0, x: 1, y: 1, w: 32, h: 32, durationMs: 125 },
          { index: 1, x: 34, y: 1, w: 32, h: 32, durationMs: 125 },
        ],
        tags: [{ name: 'idle', from: 0, to: 1 }],
      })
    );
    zip.file('spritesheet.png', Uint8Array.from([137, 80, 78, 71, 1, 2]));
    zip.file('spritesheet_normal.png', Uint8Array.from([137, 80, 78, 71, 9, 9]));

    const buf = await zip.generateAsync({ type: 'uint8array' });
    const asset = await importVoksaPixelZip(buf, 'ember_knight_engine.zip');

    expect(asset.kind).toBe('spritesheet');
    expect(asset.imageDataUrl).toContain('data:image/png;base64,');
    expect(asset.normalMapDataUrl).toContain('data:image/png;base64,');
    expect(asset.normalMapDataUrl).not.toBe(asset.imageDataUrl);
  });

  it('preserves normalMapDataUrl in Voksa Live Sync payloads and UPDATE_ASSET command', () => {
    const synced = normalizeSyncedSpritePayload({
      type: 'VOKSA_SPRITE_SYNC',
      assetId: 'sync_paladin',
      name: 'Paladin',
      imageDataUrl: 'data:image/png;base64,DIFFUSE',
      normalMapDataUrl: 'data:image/png;base64,NORMAL',
      metadata: {
        meta: {
          image: 'spritesheet.png',
          tileWidth: 32,
          tileHeight: 32,
          columns: 1,
          totalFrames: 1,
          padding: 0,
        },
        frames: [{ index: 0, x: 0, y: 0, w: 32, h: 32, durationMs: 125 }],
        tags: [{ name: 'idle', from: 0, to: 0 }],
      },
    });
    expect(synced.normalMapDataUrl).toBe('data:image/png;base64,NORMAL');

    const defaultSprite = createDefaultComponent(
      'SpriteRenderer'
    ) as SpriteRendererComponent;
    expect(defaultSprite.useNormalMap).toBe(true);
    expect(defaultSprite.normalScale).toBe(1.2);

    const project = createStarterProject();
    const firstSpriteAsset = Object.values(project.assets).find(
      (a) => a.kind === 'spritesheet'
    );
    expect(firstSpriteAsset).toBeDefined();

    const updated = executeSceneCommands(project, [
      {
        type: 'UPDATE_ASSET',
        assetId: firstSpriteAsset!.id,
        patch: { normalMapDataUrl: 'data:image/png;base64,BAKED' },
      },
    ]);
    expect(updated.changed).toBe(true);
    const nextAsset = updated.project.assets[firstSpriteAsset!.id];
    expect(
      nextAsset.kind === 'spritesheet' ? nextAsset.normalMapDataUrl : null
    ).toBe('data:image/png;base64,BAKED');
  });

  it('embeds HD-2D normal map loading, NoColorSpace, and auto-Sobel generator in standalone runtime JS', () => {
    const js = generateStandaloneRuntimeJs();
    expect(js).toContain('buildAutoNormalCanvas');
    expect(js).toContain('THREE.NoColorSpace');
    expect(js).toContain('mat.normalMap = nt');
    expect(js).toContain('mat.normalScale.set');
    expect(js).toContain('sp.normTex.repeat.set');
    // Ensure generated standalone runtime JS parses cleanly
    const stripped = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(stripped)).not.toThrow();
  });

  it('tracks Phase 15 release version metadata cleanly', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(15);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
    expect(APP_RELEASE_LABEL).toContain(`v${APP_VERSION}`);
  });
});

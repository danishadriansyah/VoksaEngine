import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createStarterProject } from '../projectFactory';
import { deserializeProject, serializeProject } from '../projectSerializer';
import {
  computeFrameUv,
  importVoksaPixelZip,
  resolveTagFrameRange,
  validateVoksaSpritesheetMetadata,
} from '../voksaPixelImporter';

const SAMPLE_VOKSA_JSON = {
  meta: {
    image: 'spritesheet.png',
    tileWidth: 32,
    tileHeight: 32,
    columns: 4,
    totalFrames: 4,
    padding: 1,
  },
  frames: [
    { index: 0, x: 1, y: 1, w: 32, h: 32, durationMs: 125 },
    { index: 1, x: 34, y: 1, w: 32, h: 32, durationMs: 125 },
    { index: 2, x: 67, y: 1, w: 32, h: 32, durationMs: 100 },
    { index: 3, x: 100, y: 1, w: 32, h: 32, durationMs: 100 },
  ],
  tags: [
    { name: 'idle', from: 0, to: 1 },
    { name: 'walk', from: 2, to: 3 },
  ],
};

describe('Voksa Pixel Importer & UV Math', () => {
  it('validates the exact Voksa Pixel spritesheet.json schema', () => {
    const parsed = validateVoksaSpritesheetMetadata(SAMPLE_VOKSA_JSON);
    expect(parsed.meta.tileWidth).toBe(32);
    expect(parsed.meta.padding).toBe(1);
    expect(parsed.frames).toHaveLength(4);
    expect(parsed.tags).toEqual([
      { name: 'idle', from: 0, to: 1 },
      { name: 'walk', from: 2, to: 3 },
    ]);

    expect(() => validateVoksaSpritesheetMetadata({ meta: {} })).toThrow();
  });

  it('imports a Voksa Pixel _engine.zip archive cleanly', async () => {
    const zip = new JSZip();
    const tinyPngBytes = Uint8Array.from([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
    ]);
    zip.file('spritesheet.png', tinyPngBytes);
    zip.file('spritesheet.json', JSON.stringify(SAMPLE_VOKSA_JSON));

    const buffer = await zip.generateAsync({ type: 'uint8array' });
    const asset = await importVoksaPixelZip(buffer, 'slime_hero_engine.zip');

    expect(asset.kind).toBe('spritesheet');
    expect(asset.name).toBe('slime hero');
    expect(asset.imageDataUrl.startsWith('data:image/png;base64,')).toBe(true);
    // Inferred sheet dimensions: 1 + 4*(32+1) = 133, 1 + 1*(32+1) = 34
    expect(asset.sheetWidth).toBe(133);
    expect(asset.sheetHeight).toBe(34);
    expect(asset.metadata.tags[1].name).toBe('walk');
  });

  it('computes accurate Three.js bottom-left UV coordinates with padding and flip', () => {
    const frame = SAMPLE_VOKSA_JSON.frames[1]; // x=34, y=1, w=32, h=32
    const uv = computeFrameUv(frame, 133, 34, false, false);
    expect(uv.repeatX).toBeCloseTo(32 / 133, 5);
    expect(uv.repeatY).toBeCloseTo(32 / 34, 5);
    expect(uv.offsetX).toBeCloseTo(34 / 133, 5);
    expect(uv.offsetY).toBeCloseTo(1 - (1 + 32) / 34, 5);

    const flipped = computeFrameUv(frame, 133, 34, true, false);
    expect(flipped.repeatX).toBeCloseTo(-32 / 133, 5);
    expect(flipped.offsetX).toBeCloseTo((34 + 32) / 133, 5);
  });

  it('resolves tag frame ranges with case-insensitive match and fallback', () => {
    const meta = validateVoksaSpritesheetMetadata(SAMPLE_VOKSA_JSON);
    expect(resolveTagFrameRange(meta, 'WALK')).toEqual({ from: 2, to: 3 });
    expect(resolveTagFrameRange(meta, '')).toEqual({ from: 0, to: 3 });
    expect(resolveTagFrameRange(meta, 'nonexistent')).toEqual({ from: 0, to: 3 });
  });

  it('round-trips .voksa.json project serialization', () => {
    const starter = createStarterProject();
    const json = serializeProject(starter);
    const restored = deserializeProject(json);
    expect(restored.version).toBe(1);
    expect(restored.name).toBe(starter.name);
    expect(restored.scenes).toHaveLength(2);
    expect(restored.assets['asset_voksa_knight']).toBeDefined();
  });
});

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  createDefaultHud,
  createDefaultPostProcessing,
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import {
  buildStandaloneHtml5ZipBlob,
  generateStandaloneRuntimeJs,
} from '../standaloneExporter';
import { useEngineStore } from '../../store/useEngineStore';

describe('Phase 7 HD-2D Post-Processing, Visual HUD Designer & 100% Offline HTML5 Export', () => {
  it('merges HD-2D post-processing config via UPDATE_SCENE with full Undo/Redo support', () => {
    useEngineStore.setState({
      project: createStarterProject(),
      past: [],
      future: [],
    });

    const initialScene = getActiveScene(useEngineStore.getState().project);
    const defaultPp = initialScene.postProcessing ?? createDefaultPostProcessing();
    expect(defaultPp.enabled).toBe(true);
    expect(defaultPp.bloomEnabled).toBe(true);

    useEngineStore.getState().executeCommands([
      {
        type: 'UPDATE_SCENE',
        patch: {
          postProcessing: {
            ...defaultPp,
            bloomStrength: 0.78,
            tiltShiftEnabled: true,
            tiltShiftAmount: 0.55,
            vignetteIntensity: 0.62,
            pixelateEnabled: true,
            pixelSize: 4,
          },
        },
      },
    ]);

    const updatedPp = getActiveScene(useEngineStore.getState().project)
      .postProcessing!;
    expect(updatedPp.bloomStrength).toBe(0.78);
    expect(updatedPp.tiltShiftEnabled).toBe(true);
    expect(updatedPp.tiltShiftAmount).toBe(0.55);
    expect(updatedPp.vignetteIntensity).toBe(0.62);
    expect(updatedPp.pixelateEnabled).toBe(true);
    expect(updatedPp.pixelSize).toBe(4);

    useEngineStore.getState().undo();
    const afterUndo = getActiveScene(useEngineStore.getState().project)
      .postProcessing!;
    expect(afterUndo.pixelateEnabled).toBe(false);
    expect(afterUndo.bloomStrength).toBe(defaultPp.bloomStrength);

    useEngineStore.getState().redo();
    const afterRedo = getActiveScene(useEngineStore.getState().project)
      .postProcessing!;
    expect(afterRedo.pixelateEnabled).toBe(true);
    expect(afterRedo.pixelSize).toBe(4);
  });

  it('persists Visual Drag-and-Drop HUD widget coordinates and custom labels via UPDATE_HUD', () => {
    const base = createStarterProject();
    const defaults = createDefaultHud();
    expect(defaults.hpPos).toEqual({ x: 2, y: 12 });
    expect(defaults.scorePos).toEqual({ x: 82, y: 12 });
    expect(defaults.bannerPos).toEqual({ x: 42, y: 12 });

    const res = executeSceneCommands(base, [
      {
        type: 'UPDATE_HUD',
        patch: {
          hpPos: { x: 6, y: 80 },
          scorePos: { x: 70, y: 80 },
          bannerPos: { x: 45, y: 10 },
          customWidgets: [
            {
              id: 'hud_quest_1',
              text: 'Quest: Defeat the Shadow Slime',
              color: '#5cd6ed',
              bgColor: 'rgba(18,19,24,0.9)',
              x: 4,
              y: 16,
            },
          ],
        },
      },
    ]);

    expect(res.changed).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.project.hud?.hpPos).toEqual({ x: 6, y: 80 });
    expect(res.project.hud?.scorePos).toEqual({ x: 70, y: 80 });
    expect(res.project.hud?.customWidgets).toHaveLength(1);
    expect(res.project.hud?.customWidgets?.[0].text).toContain('Shadow Slime');
  });

  it('builds a 100% self-contained offline HTML5 .zip with bundled Three.js vendor files and PWA manifest', async () => {
    const base = createStarterProject();
    const { project } = executeSceneCommands(base, [
      {
        type: 'UPDATE_HUD',
        patch: {
          hpPos: { x: 5, y: 6 },
          customWidgets: [
            {
              id: 'w1',
              text: 'AREA 1 — FORGE',
              color: '#ffb692',
              bgColor: 'rgba(18,19,24,0.88)',
              x: 5,
              y: 18,
            },
          ],
        },
      },
    ]);

    const { blob, filename } = await buildStandaloneHtml5ZipBlob(project, {
      title: 'Forge Offline Edition',
      offlineBundle: true,
      includePwaManifest: true,
    });

    expect(filename).toBe('forge_sanctum_demo_html5.zip');

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files);

    expect(names).toContain('index.html');
    expect(names).toContain('runtime.js');
    expect(names).toContain('manifest.webmanifest');
    expect(names).toContain('vendor/three.module.js');
    expect(names).toContain('vendor/three.core.js');
    expect(names).toContain('vendor/addons/loaders/GLTFLoader.js');
    expect(names).toContain('vendor/addons/utils/BufferGeometryUtils.js');

    const threeMod = await zip.file('vendor/three.module.js')!.async('text');
    const threeCore = await zip.file('vendor/three.core.js')!.async('text');
    const gltfLoader = await zip
      .file('vendor/addons/loaders/GLTFLoader.js')!
      .async('text');
    expect(threeMod.length).toBeGreaterThan(1000);
    expect(threeCore.length).toBeGreaterThan(10000);
    expect(gltfLoader).toContain('class GLTFLoader');

    const html = await zip.file('index.html')!.async('text');
    expect(html).toContain('"three": "./vendor/three.module.js"');
    expect(html).toContain('"three/addons/": "./vendor/addons/"');
    expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest" />');
    expect(html).not.toContain('unpkg.com');

    const manifest = JSON.parse(
      await zip.file('manifest.webmanifest')!.async('text')
    );
    expect(manifest.name).toBe('Forge Offline Edition');
    expect(manifest.display).toBe('standalone');

    const runtimeSrc = generateStandaloneRuntimeJs();
    expect(runtimeSrc).toContain('hud.hpPos');
    expect(runtimeSrc).toContain('hud.customWidgets');
    expect(runtimeSrc).toContain('sceneData.postProcessing');

    const withoutImports = runtimeSrc.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('supports lightweight CDN HTML5 export mode when offlineBundle is disabled', async () => {
    const project = createStarterProject();
    const { blob } = await buildStandaloneHtml5ZipBlob(project, {
      offlineBundle: false,
      includePwaManifest: false,
    });

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files);

    expect(names).not.toContain('vendor/three.module.js');
    expect(names).not.toContain('manifest.webmanifest');

    const html = await zip.file('index.html')!.async('text');
    expect(html).toContain('https://unpkg.com/three@0.174.0/build/three.module.js');
  });
});

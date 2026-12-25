import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { executeSceneCommands, getActiveScene } from '../commandDispatcher';
import {
  DEFAULT_INPUT_MAP,
  formatKeyCodeLabel,
  isActionDown,
  resolveInputMap,
  wasActionPressed,
} from '../inputMap';
import { createStarterProject } from '../projectFactory';
import {
  buildAndroidCapacitorZipBlob,
  generateStandaloneRuntimeJs,
  sanitizeAndroidPackageId,
} from '../standaloneExporter';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';

function makeInput(down: string[] = [], pressed: string[] = []) {
  return {
    keysDown: new Set(down),
    keysPressedThisFrame: new Set(pressed),
  };
}

describe('Phase 17 (v1.3.0) Android Capacitor APK Export Kit & Godot-style InputMap', () => {
  it('resolves custom InputMap overrides cleanly and formats readable key labels', () => {
    const custom = resolveInputMap({ jump: ['KeyZ'], dash: ['KeyX'] });
    expect(custom.jump).toEqual(['KeyZ']);
    expect(custom.dash).toEqual(['KeyX']);
    expect(custom.moveLeft).toEqual(DEFAULT_INPUT_MAP.moveLeft);

    expect(isActionDown(new Set(['KeyZ']), custom, 'jump')).toBe(true);
    expect(wasActionPressed(new Set(['KeyX']), custom, 'dash')).toBe(true);
    expect(formatKeyCodeLabel('KeyZ')).toBe('Z');
    expect(formatKeyCodeLabel('ShiftLeft')).toBe('L-Shift');
    expect(formatKeyCodeLabel('ArrowUp')).toBe('↑');
  });

  it('respects rebound InputMap actions inside GameplayRuntime via UPDATE_PROJECT_SETTINGS', () => {
    const base = createStarterProject();
    if (base.hud) base.hud.showTitleScreen = false;

    const customMap = resolveInputMap({
      moveRight: ['KeyL'],
      dash: ['KeyC'],
    });
    const res = executeSceneCommands(base, [
      { type: 'UPDATE_PROJECT_SETTINGS', patch: { inputMap: customMap } },
    ]);
    expect(res.changed).toBe(true);

    const project = res.project;
    const player = Object.values(getActiveScene(project).entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController')
    )!;
    const startX = player.transform.position[0];

    const runtime = new GameplayRuntime();
    runtime.step(project, makeInput(), 1 / 60);
    // Custom rebound moveRight (KeyL) + dash (KeyC)
    runtime.step(project, makeInput(['KeyL', 'KeyC'], ['KeyC']), 1 / 60);
    for (let i = 0; i < 4; i++) {
      runtime.step(project, makeInput(['KeyL']), 1 / 60);
    }
    expect(player.transform.position[0]).toBeGreaterThan(startX + 0.8);
  });

  it('sanitizes Android package IDs and generates a complete Capacitor 7 APK Export Kit .zip', async () => {
    expect(sanitizeAndroidPackageId('My Cool Game!!', 'my_game')).toBe(
      'com.voksa.mygame'
    );
    expect(sanitizeAndroidPackageId('com.Studio.Forge2', 'forge')).toBe(
      'com.studio.forge2'
    );

    const project = createStarterProject();
    const { blob, filename } = await buildAndroidCapacitorZipBlob(project, {
      title: 'Forge Sanctum Mobile',
      appId: 'com.voksa.forgesanctum',
      versionName: '1.3.0',
      versionCode: 4,
      orientation: 'landscape',
    });

    expect(filename).toMatch(/_android_apk_kit\.zip$/);
    const zip = await JSZip.loadAsync(blob);

    // Offline www/ game files
    expect(zip.file('www/index.html')).toBeTruthy();
    expect(zip.file('www/runtime.js')).toBeTruthy();
    expect(zip.file('www/game-data.js')).toBeTruthy();
    expect(zip.file('www/vendor/three.module.js')).toBeTruthy();
    expect(zip.file('www/manifest.webmanifest')).toBeTruthy();

    // Capacitor 7 + CI + Local build scripts
    const capCfgRaw = await zip.file('capacitor.config.json')!.async('text');
    const capCfg = JSON.parse(capCfgRaw);
    expect(capCfg.appId).toBe('com.voksa.forgesanctum');
    expect(capCfg.webDir).toBe('www');

    const pkgRaw = await zip.file('package.json')!.async('text');
    const pkg = JSON.parse(pkgRaw);
    expect(pkg.dependencies['@capacitor/android']).toBeTruthy();
    expect(pkg.version).toBe('1.3.0');

    const cfgScript = await zip.file('scripts/configure-android.mjs')!.async('text');
    expect(cfgScript).toContain('sensorLandscape');
    expect(cfgScript).toContain('versionCode 4');

    const workflow = await zip
      .file('.github/workflows/build-android-apk.yml')!
      .async('text');
    expect(workflow).toContain('assembleDebug');
    expect(workflow).toContain('upload-artifact@v4');
    expect(zip.file('build-android.bat')).toBeTruthy();
    expect(zip.file('build-android.sh')).toBeTruthy();
    expect(zip.file('README-ANDROID.txt')).toBeTruthy();
  });

  it('embeds InputMap action helpers into standalone runtime.js cleanly', () => {
    const js = generateStandaloneRuntimeJs();
    expect(js).toContain('DEFAULT_IMAP');
    expect(js).toContain('actDown');
    expect(js).toContain('actPressed');
    expect(js).toContain('isActionDown');
    const withoutImports = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('tracks Phase 17 (v1.3.0) semantic release metadata', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(17);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
  });
});

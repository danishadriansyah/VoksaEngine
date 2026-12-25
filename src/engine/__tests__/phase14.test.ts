import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createStarterProject } from '../projectFactory';
import {
  buildDesktopElectronZipBlob,
  buildStandaloneHtml5ZipBlob,
  generateDesktopElectronMainJs,
} from '../standaloneExporter';
import { APP_VERSION, CURRENT_PHASE } from '../version';

describe('Phase 14 (v1.0.0) Web PWA Service Worker & PC Desktop Electron Export Kit', () => {
  it('exposes v1.0.0+ release version and Phase 14+ metadata', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(14);
  });

  it('bundles offline PWA sw.js and registers Service Worker inside Web HTML5 .zip export', async () => {
    const project = createStarterProject();
    const { blob } = await buildStandaloneHtml5ZipBlob(project, {
      offlineBundle: true,
      includePwaManifest: true,
    });

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files);
    expect(names).toContain('sw.js');
    expect(names).toContain('manifest.webmanifest');

    const sw = await zip.file('sw.js')!.async('text');
    expect(sw).toContain('caches.open');
    expect(sw).toContain('./vendor/three.module.js');

    const html = await zip.file('index.html')!.async('text');
    expect(html).toContain("serviceWorker.register('./sw.js')");
  });

  it('builds a complete PC Desktop Electron Kit (.zip) with offline game, loopback server, scripts & GitHub Actions CI', async () => {
    const project = createStarterProject();
    const { blob, filename } = await buildDesktopElectronZipBlob(project, {
      title: 'Forge Sanctum PC',
      windowWidth: 1600,
      windowHeight: 900,
      startFullscreen: true,
    });

    expect(filename).toBe('forge_sanctum_demo_pc_desktop.zip');

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files);

    expect(names).toContain('package.json');
    expect(names).toContain('main.js');
    expect(names).toContain('build-windows.bat');
    expect(names).toContain('build-mac-linux.sh');
    expect(names).toContain('.github/workflows/build-desktop.yml');
    expect(names).toContain('README-PC.txt');
    expect(names).toContain('app/index.html');
    expect(names).toContain('app/runtime.js');
    expect(names).toContain('app/vendor/three.module.js');
    expect(names).toContain('app/vendor/three.core.js');

    const pkg = JSON.parse(await zip.file('package.json')!.async('text'));
    expect(pkg.main).toBe('main.js');
    expect(pkg.scripts['dist:win']).toContain('electron-builder');
    expect(pkg.build.productName).toBe('Forge Sanctum PC');

    const mainJs = generateDesktopElectronMainJs('Forge Sanctum PC', 1600, 900, true);
    expect(mainJs).toContain('127.0.0.1');
    expect(mainJs).toContain('fullscreen: true');
    expect(() => new Function(mainJs)).not.toThrow();

    const ci = await zip.file('.github/workflows/build-desktop.yml')!.async('text');
    expect(ci).toContain('windows-latest');
    expect(ci).toContain('macos-latest');
    expect(ci).toContain('ubuntu-latest');
  });
});

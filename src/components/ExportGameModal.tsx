import {
  CheckCircle2,
  Download,
  FileJson,
  Globe,
  Monitor,
  Package,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getActiveScene } from '../engine/commandDispatcher';
import { downloadProjectFile } from '../engine/projectSerializer';
import {
  downloadAndroidCapacitorZip,
  downloadDesktopElectronZip,
  downloadStandaloneHtml5Zip,
  sanitizeAndroidPackageId,
  type AndroidOrientation,
} from '../engine/standaloneExporter';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';

interface ExportGameModalProps {
  open: boolean;
  onClose: () => void;
}

type ExportTarget = 'web' | 'desktop' | 'android';

export function ExportGameModal({ open, onClose }: ExportGameModalProps) {
  const project = useEngineStore((s) => s.project);
  const log = useConsoleStore((s) => s.log);

  const [target, setTarget] = useState<ExportTarget>('web');
  const [title, setTitle] = useState(project.name);
  const [showRestart, setShowRestart] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [offlineBundle, setOfflineBundle] = useState(true);
  const [windowWidth, setWindowWidth] = useState(1280);
  const [windowHeight, setWindowHeight] = useState(720);
  const [startFullscreen, setStartFullscreen] = useState(false);
  const [androidAppId, setAndroidAppId] = useState(() =>
    sanitizeAndroidPackageId('', project.name)
  );
  const [androidOrientation, setAndroidOrientation] =
    useState<AndroidOrientation>('landscape');
  const [androidVersionName, setAndroidVersionName] = useState('1.0.0');
  const [androidVersionCode, setAndroidVersionCode] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [doneFilename, setDoneFilename] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(project.name);
      setAndroidAppId(sanitizeAndroidPackageId('', project.name));
      setDoneFilename(null);
    }
  }, [open, project.name]);

  if (!open) return null;

  const activeScene = getActiveScene(project);
  const entityCount = Object.keys(activeScene.entities).length;
  const assetCount = Object.keys(project.assets).length;

  const handleExport = async () => {
    setExporting(true);
    setDoneFilename(null);
    try {
      if (target === 'android') {
        const filename = await downloadAndroidCapacitorZip(project, {
          title: title.trim() || project.name,
          appId: androidAppId,
          versionName: androidVersionName,
          versionCode: androidVersionCode,
          orientation: androidOrientation,
          showRestartButton: showRestart,
          showControlsBar: false,
        });
        setDoneFilename(filename);
        log(
          'info',
          'Export',
          `Built Android Capacitor APK Kit "${filename}" (100% offline www/ + build-android.bat + GitHub Actions CI auto-build .apk).`
        );
      } else if (target === 'desktop') {
        const filename = await downloadDesktopElectronZip(project, {
          title: title.trim() || project.name,
          windowWidth,
          windowHeight,
          startFullscreen,
          showRestartButton: showRestart,
          showControlsBar: showControls,
        });
        setDoneFilename(filename);
        log(
          'info',
          'Export',
          `Built PC Desktop Electron Kit "${filename}" (Windows .exe / macOS .dmg / Linux .AppImage + GitHub Actions CI).`
        );
      } else {
        const filename = await downloadStandaloneHtml5Zip(project, {
          title: title.trim() || project.name,
          showRestartButton: showRestart,
          showControlsBar: showControls,
          offlineBundle,
          includePwaManifest: true,
        });
        setDoneFilename(filename);
        log(
          'info',
          'Export',
          `Built ${offlineBundle ? '100% offline PWA' : 'CDN'} HTML5 game package "${filename}" (itch.io / Netlify ready).`
        );
      }
    } catch (err) {
      log(
        'error',
        'Export',
        `Export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#1a1b20] border border-[#3f4149] rounded-lg shadow-2xl overflow-hidden">
        <div className="h-10 px-3.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#e07a42]" />
            <span className="font-headline text-xs font-bold uppercase tracking-wider text-[#e3e2e8]">
              Multi-Platform Game Export Center
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#292a2f] text-[#b4b3bc] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {/* Target Platform Switcher */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setTarget('web');
                setDoneFilename(null);
              }}
              className={`rounded-md border p-2 text-left transition-colors cursor-pointer ${
                target === 'web'
                  ? 'bg-[#3d2d25]/70 border-[#e07a42] text-white'
                  : 'bg-[#121318] border-[#2f3035] text-[#b4b3bc] hover:border-[#5cd6ed]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                <Globe className="w-3.5 h-3.5 text-[#5cd6ed] shrink-0" />
                <span>Web / PWA</span>
              </div>
              <div className="text-[9px] text-[#76767d] mt-0.5">
                Offline HTML5 + sw.js
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTarget('desktop');
                setDoneFilename(null);
              }}
              className={`rounded-md border p-2 text-left transition-colors cursor-pointer ${
                target === 'desktop'
                  ? 'bg-[#3d2d25]/70 border-[#e07a42] text-white'
                  : 'bg-[#121318] border-[#2f3035] text-[#b4b3bc] hover:border-[#5cd6ed]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                <Monitor className="w-3.5 h-3.5 text-[#ffb692] shrink-0" />
                <span>PC Desktop</span>
              </div>
              <div className="text-[9px] text-[#76767d] mt-0.5">
                .exe / .dmg / AppImage
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTarget('android');
                setDoneFilename(null);
              }}
              className={`rounded-md border p-2 text-left transition-colors cursor-pointer ${
                target === 'android'
                  ? 'bg-[#3d2d25]/70 border-[#e07a42] text-white'
                  : 'bg-[#121318] border-[#2f3035] text-[#b4b3bc] hover:border-[#5cd6ed]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                <Smartphone className="w-3.5 h-3.5 text-[#4ade80] shrink-0" />
                <span>Android (.apk)</span>
              </div>
              <div className="text-[9px] text-[#76767d] mt-0.5">
                Capacitor 7 + Cloud CI
              </div>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-[#121318] border border-[#2f3035] rounded p-2">
              <div className="font-mono text-sm font-bold text-[#ffb692]">
                {project.scenes.length}
              </div>
              <div className="text-[10px] text-[#76767d]">Scene(s)</div>
            </div>
            <div className="bg-[#121318] border border-[#2f3035] rounded p-2">
              <div className="font-mono text-sm font-bold text-[#5cd6ed]">
                {entityCount}
              </div>
              <div className="text-[10px] text-[#76767d]">Entities</div>
            </div>
            <div className="bg-[#121318] border border-[#2f3035] rounded p-2">
              <div className="font-mono text-sm font-bold text-[#4ade80]">
                {assetCount}
              </div>
              <div className="text-[10px] text-[#76767d]">Embedded Assets</div>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] text-[#b4b3bc]">Game Window Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#e07a42] rounded px-2.5 py-1.5 text-xs outline-none"
            />
          </label>

          <div className="flex items-center gap-4 text-[11px] text-[#b4b3bc]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showRestart}
                onChange={(e) => setShowRestart(e.target.checked)}
                className="accent-[#e07a42]"
              />
              <span>Restart Button</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showControls}
                onChange={(e) => setShowControls(e.target.checked)}
                className="accent-[#e07a42]"
              />
              <span>Controls Hint Bar</span>
            </label>
          </div>

          {target === 'web' ? (
            <label className="flex items-start gap-2 rounded bg-[#121318] border border-[#2f3035] p-2 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={offlineBundle}
                onChange={(e) => setOfflineBundle(e.target.checked)}
                className="accent-[#5cd6ed] mt-0.5"
              />
              <div>
                <div className="font-semibold text-[#e3e2e8]">
                  100% Offline Bundle + PWA Service Worker (`sw.js`)
                </div>
                <div className="text-[10px] text-[#76767d]">
                  Embeds local Three.js ESM + GLTFLoader + `manifest.webmanifest`
                  + `sw.js` for zero-CDN offline play & mobile Home Screen install.
                </div>
              </div>
            </label>
          ) : target === 'desktop' ? (
            <div className="rounded bg-[#121318] border border-[#2f3035] p-2.5 space-y-2 text-[11px]">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Window Width</span>
                  <input
                    type="number"
                    min={640}
                    step={80}
                    value={windowWidth}
                    onChange={(e) =>
                      setWindowWidth(Math.max(640, parseInt(e.target.value, 10) || 1280))
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Window Height</span>
                  <input
                    type="number"
                    min={480}
                    step={60}
                    value={windowHeight}
                    onChange={(e) =>
                      setWindowHeight(Math.max(480, parseInt(e.target.value, 10) || 720))
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                  />
                </label>
              </div>
              <label className="flex items-center gap-1.5 text-[#b4b3bc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={startFullscreen}
                  onChange={(e) => setStartFullscreen(e.target.checked)}
                  className="accent-[#e07a42]"
                />
                <span>Start in Fullscreen Mode (F11 toggles anytime)</span>
              </label>
              <p className="text-[10px] text-[#76767d] leading-relaxed">
                Includes 100% offline game, loopback Electron `main.js`, `build-windows.bat`,
                and `.github/workflows/build-desktop.yml` for cloud `.exe` / `.dmg` / `.AppImage` builds.
              </p>
            </div>
          ) : (
            <div className="rounded bg-[#121318] border border-[#2f3035] p-2.5 space-y-2 text-[11px]">
              <label className="block space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Android Package ID</span>
                <input
                  value={androidAppId}
                  onChange={(e) => setAndroidAppId(e.target.value)}
                  placeholder="com.voksa.mygame"
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Orientation</span>
                  <select
                    value={androidOrientation}
                    onChange={(e) =>
                      setAndroidOrientation(e.target.value as AndroidOrientation)
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-1 text-xs"
                  >
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                    <option value="unspecified">Auto</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Version</span>
                  <input
                    value={androidVersionName}
                    onChange={(e) => setAndroidVersionName(e.target.value)}
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Code</span>
                  <input
                    type="number"
                    min={1}
                    value={androidVersionCode}
                    onChange={(e) =>
                      setAndroidVersionCode(Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                  />
                </label>
              </div>
              <p className="text-[10px] text-[#76767d] leading-relaxed">
                Includes 100% offline `www/` (auto touch controls), Capacitor 7 config,
                `build-android.bat`, and `.github/workflows/build-android-apk.yml` to build `.apk`
                in GitHub Actions with zero Android Studio installed locally.
              </p>
            </div>
          )}

          {doneFilename && (
            <div className="flex items-center gap-2 rounded bg-[#142a1e] border border-[#4ade80]/50 px-2.5 py-2 text-[11px] text-[#4ade80]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-mono truncate">Exported {doneFilename}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="w-full py-2 rounded-md bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {exporting
                  ? 'Building Package...'
                  : target === 'android'
                    ? 'Export Android APK Kit — Capacitor 7 (.zip)'
                    : target === 'desktop'
                      ? 'Export PC Desktop Kit — Electron (.zip)'
                      : 'One-Click Export Web / PWA Game (.zip)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const fn = downloadProjectFile(project);
                log('info', 'Storage', `Saved raw project "${fn}".`);
              }}
              className="w-full py-1.5 rounded-md bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[#e3e2e8] text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-[#b4b3bc]" />
              <span>Save Editable Project (.voksa.json)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import { CheckCircle2, Download, FileJson, Globe, Package, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getActiveScene } from '../engine/commandDispatcher';
import { downloadProjectFile } from '../engine/projectSerializer';
import { downloadStandaloneHtml5Zip } from '../engine/standaloneExporter';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';

interface ExportGameModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExportGameModal({ open, onClose }: ExportGameModalProps) {
  const project = useEngineStore((s) => s.project);
  const log = useConsoleStore((s) => s.log);

  const [title, setTitle] = useState(project.name);
  const [showRestart, setShowRestart] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [offlineBundle, setOfflineBundle] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [doneFilename, setDoneFilename] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(project.name);
      setDoneFilename(null);
    }
  }, [open, project.name]);

  if (!open) return null;

  const activeScene = getActiveScene(project);
  const entityCount = Object.keys(activeScene.entities).length;
  const assetCount = Object.keys(project.assets).length;

  const handleExportHtml5 = async () => {
    setExporting(true);
    setDoneFilename(null);
    try {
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
        `Built ${offlineBundle ? '100% offline' : 'CDN'} HTML5 game package "${filename}" (itch.io / Netlify ready).`
      );
    } catch (err) {
      log(
        'error',
        'Export',
        `HTML5 export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1a1b20] border border-[#3f4149] rounded-lg shadow-2xl overflow-hidden">
        <div className="h-10 px-3.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#e07a42]" />
            <span className="font-headline text-xs font-bold uppercase tracking-wider text-[#e3e2e8]">
              Export Standalone HTML5 Game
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
            <span className="text-[11px] text-[#b4b3bc]">Browser Window Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#e07a42] rounded px-2.5 py-1.5 text-xs outline-none"
            />
          </label>

          <div className="space-y-2 text-[11px] text-[#b4b3bc]">
            <div className="flex items-center gap-4">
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
            <label className="flex items-start gap-2 rounded bg-[#121318] border border-[#2f3035] p-2 cursor-pointer">
              <input
                type="checkbox"
                checked={offlineBundle}
                onChange={(e) => setOfflineBundle(e.target.checked)}
                className="accent-[#5cd6ed] mt-0.5"
              />
              <div>
                <div className="font-semibold text-[#e3e2e8]">
                  100% Self-Contained Offline Bundle (Zero CDN + PWA)
                </div>
                <div className="text-[10px] text-[#76767d]">
                  Embeds local Three.js ESM + GLTFLoader + `manifest.webmanifest`
                  inside `.zip` (~1.2 MB). Uncheck for lightweight CDN package.
                </div>
              </div>
            </label>
          </div>

          <div className="rounded-md bg-[#121318] border border-[#2f3035] p-2.5 space-y-1 text-[11px] text-[#b4b3bc]">
            <div className="flex items-center gap-1.5 font-semibold text-[#e3e2e8]">
              <Globe className="w-3.5 h-3.5 text-[#5cd6ed]" />
              <span>Ready for itch.io, Netlify Drop & Offline Play</span>
            </div>
            <p className="text-[10px] text-[#76767d] leading-relaxed">
              Bundles `index.html`, zero-React `runtime.js` (Three.js + physics +
              particles + Visual HUD layout + retro SFX), and embedded `game-data.js`.
              {offlineBundle
                ? ' Runs offline with zero external CDN requests.'
                : ' Loads Three.js from unpkg CDN.'}
            </p>
          </div>

          {doneFilename && (
            <div className="flex items-center gap-2 rounded bg-[#142a1e] border border-[#4ade80]/50 px-2.5 py-2 text-[11px] text-[#4ade80]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-mono truncate">Exported {doneFilename}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportHtml5}
              disabled={exporting}
              className="w-full py-2 rounded-md bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {exporting
                  ? 'Building HTML5 Package...'
                  : 'One-Click Export HTML5 Game (.zip)'}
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

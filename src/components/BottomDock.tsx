import {
  BookmarkPlus,
  Box,
  ChevronDown,
  ChevronUp,
  Database,
  Eraser,
  Film,
  FolderArchive,
  GitBranch,
  Grid3X3,
  Image as ImageIcon,
  Library,
  MessageSquare,
  Minus,
  Paintbrush,
  Play,
  Plus,
  Radio,
  Search,
  Terminal,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createDefaultSettings,
  generateId,
  getActiveScene,
} from '../engine/commandDispatcher';
import {
  generateProceduralDungeon,
  type DungeonGenMode,
} from '../engine/dungeonGenerator';
import {
  deleteAssetFromSharedLibrary,
  listSharedLibraryAssets,
  saveAssetToSharedLibrary,
  type SharedLibraryItem,
} from '../engine/sharedLibrary';
import {
  BUILTIN_TILE_PALETTE,
  getEffectiveTilemapLayers,
  parseTileKey,
} from '../engine/tilePalette';
import { voksaLiveSync } from '../engine/voksaLiveSync';
import { importAssetFiles } from '../engine/voksaPixelImporter';
import { AudioMixer, type RetroSfxName } from '../runtime/AudioMixer';
import { DataTablesDock } from './DataTablesDock';
import { TimelineEditorDock } from './TimelineEditorDock';
import { VisualScriptDock } from './VisualScriptDock';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';
import type { TilemapComponent } from '../types/components';
import type { AssetRecord, DialogueAsset } from '../types/project';

export function BottomDock() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const selectedAssetId = useEngineStore((s) => s.selectedAssetId);
  const bottomTab = useEngineStore((s) => s.bottomTab);
  const tileBrush = useEngineStore((s) => s.tileBrush);
  const watchedSyncFiles = useEngineStore((s) => s.watchedSyncFiles);
  const setBottomTab = useEngineStore((s) => s.setBottomTab);
  const setTileBrush = useEngineStore((s) => s.setTileBrush);
  const selectEntity = useEngineStore((s) => s.selectEntity);
  const selectAsset = useEngineStore((s) => s.selectAsset);
  const showToast = useEngineStore((s) => s.showToast);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const [libraryItems, setLibraryItems] = useState<SharedLibraryItem[]>([]);

  useEffect(() => {
    void listSharedLibraryAssets().then(setLibraryItems);
  }, [bottomTab]);

  const previewMixer = useMemo(() => new AudioMixer(), []);
  useEffect(() => {
    return () => {
      previewMixer.dispose();
    };
  }, [previewMixer]);

  const logs = useConsoleStore((s) => s.logs);
  const log = useConsoleStore((s) => s.log);
  const clearLogs = useConsoleStore((s) => s.clear);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [assetQuery, setAssetQuery] = useState('');
  const [dragHover, setDragHover] = useState(false);
  const [dungeonMode, setDungeonMode] = useState<DungeonGenMode>('topdown');
  const [dungeonSeed, setDungeonSeed] = useState(1337);
  const [dungeonRooms, setDungeonRooms] = useState(5);
  const [dockHeight, setDockHeight] = useState(196);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const startResizeDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = dockCollapsed ? 196 : dockHeight;
    if (dockCollapsed) setDockCollapsed(false);

    const onMove = (ev: MouseEvent) => {
      const next = Math.max(120, Math.min(380, startH + (startY - ev.clientY)));
      setDockHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const assets = Object.values(project.assets);
  const filteredAssets = assets.filter((a) =>
    a.name.toLowerCase().includes(assetQuery.trim().toLowerCase())
  );

  const scene = getActiveScene(project);
  const tilemapEntities = Object.values(scene.entities).filter((e) =>
    e.components.some((c) => c.type === 'Tilemap')
  );

  const errorCount = logs.filter((l) => l.level === 'error').length;
  const warnCount = logs.filter((l) => l.level === 'warn').length;

  const handleImportFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;
    const { assets: imported, errors } = await importAssetFiles(fileList);
    for (const err of errors) {
      log('error', 'Importer', err);
    }
    if (imported.length > 0) {
      executeCommands(
        imported.map((asset) => ({ type: 'IMPORT_ASSET' as const, asset })),
        `Imported ${imported.length} asset(s): ${imported.map((a) => a.name).join(', ')}.`
      );
    }
  };

  const handleSpawnAsset = (asset: AssetRecord) => {
    if (asset.kind === 'spritesheet' || asset.kind === 'texture') {
      const preset = scene.cameraMode === '2D' ? 'sprite2d' : 'billboard25d';
      const firstTag =
        asset.kind === 'spritesheet' ? asset.metadata.tags[0]?.name ?? '' : '';
      const result = executeCommands(
        [
          {
            type: 'CREATE_ENTITY',
            name: asset.name,
            preset,
            assetId: asset.id,
            transform: { position: [0, 0, 0] },
          },
        ],
        `Added "${asset.name}" to scene.`
      );
      const createdId = result.createdEntityIds[0];
      if (createdId && firstTag) {
        const ent = getActiveScene(result.project).entities[createdId];
        const comp = ent?.components.find((c) => c.type === 'SpriteRenderer');
        if (comp) {
          executeCommands([
            {
              type: 'UPDATE_COMPONENT',
              entityId: createdId,
              componentId: comp.id,
              patch: { activeTag: firstTag },
            },
          ]);
        }
      }
    } else if (asset.kind === 'model3d') {
      executeCommands(
        [
          {
            type: 'CREATE_ENTITY',
            name: asset.name,
            preset: 'mesh3d',
            assetId: asset.id,
            transform: { position: [0, 0, 0] },
          },
        ],
        `Added 3D model "${asset.name}" to scene.`
      );
    } else if (asset.kind === 'prefab') {
      const clonedComps = JSON.parse(JSON.stringify(asset.template.components)).map(
        (c: Record<string, unknown>) => ({ ...c, id: generateId('cmp') })
      );
      executeCommands(
        [
          {
            type: 'CREATE_ENTITY',
            name: asset.template.name,
            transform: { ...asset.template.transform, position: [0, 0.5, 0] },
            components: clonedComps,
          },
        ],
        `Spawned prefab "${asset.name}" into scene.`
      );
    }
  };

  return (
    <section
      style={{ height: dockCollapsed ? 33 : dockHeight }}
      className="bg-[#1a1b20] border-t border-[#2f3035] flex flex-col shrink-0 relative"
    >
      {/* Top Drag-to-Resize Handle */}
      <div
        onMouseDown={startResizeDrag}
        title="Drag to resize dock height"
        className="absolute -top-1 inset-x-0 h-2 cursor-ns-resize z-20 hover:bg-[#e07a42]/40 transition-colors"
      />

      {/* Tab Header */}
      <div className="h-8 bg-[#1e1f24] border-b border-[#2f3035] px-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setBottomTab('assets')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'assets'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <FolderArchive className="w-3.5 h-3.5" />
            <span>Assets</span>
            <span className="font-mono text-[10px] text-[#76767d]">
              ({assets.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('tilemap')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'tilemap'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Tilemap / GridMap</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('timeline')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'timeline'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Timeline</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('blueprint')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'blueprint'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Blueprint</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('data')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'data'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Data Tables</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('audio')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'audio'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Audio Mixer</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('library')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'library'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <Library className="w-3.5 h-3.5" />
            <span>Shared Library</span>
            <span className="font-mono text-[10px] text-[#76767d]">
              ({libraryItems.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('console')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-medium transition-colors cursor-pointer ${
              bottomTab === 'console'
                ? 'bg-[#1a1b20] text-[#ffb692] border-t-2 border-[#e07a42]'
                : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Console</span>
            {errorCount > 0 && (
              <span className="px-1 rounded bg-[#f87171]/20 text-[#f87171] font-mono text-[10px]">
                {errorCount}
              </span>
            )}
            {warnCount > 0 && (
              <span className="px-1 rounded bg-[#fbbf24]/20 text-[#fbbf24] font-mono text-[10px]">
                {warnCount}
              </span>
            )}
          </button>
        </div>

        {/* Right Tab Action Controls */}
        {bottomTab === 'assets' && (
          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="w-3 h-3 text-[#76767d] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                value={assetQuery}
                onChange={(e) => setAssetQuery(e.target.value)}
                placeholder="Filter assets..."
                className="w-36 bg-[#0d0e13] border border-[#2f3035] rounded pl-6 pr-2 py-0.5 text-[11px] text-[#e3e2e8] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const startId = generateId('node');
                const dlg: DialogueAsset = {
                  id: generateId('dlg'),
                  name: `Dialogue ${assets.filter((a) => a.kind === 'dialogue').length + 1}`,
                  kind: 'dialogue',
                  importedAt: Date.now(),
                  startNodeId: startId,
                  nodes: [
                    {
                      id: startId,
                      speaker: 'NPC',
                      text: 'Greetings traveler! Edit this line in the Dialogue Inspector.',
                      nextNodeId: null,
                    },
                  ],
                };
                executeCommands(
                  [{ type: 'IMPORT_ASSET', asset: dlg }],
                  `Created Dialogue asset "${dlg.name}".`
                );
                selectAsset(dlg.id);
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#292a2f] hover:bg-[#34343a] text-[#5cd6ed] border border-[#3f4149] transition-colors cursor-pointer"
            >
              <MessageSquare className="w-3 h-3" />
              <span>+ Dialogue</span>
            </button>

            <button
              type="button"
              onClick={() => void voksaLiveSync.pickAndWatchVoksaZip()}
              title="Watch a Voksa Pixel _engine.zip on disk for automatic live hot-reload"
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#004e5a]/70 hover:bg-[#5cd6ed] text-[#5cd6ed] hover:text-[#1a0a00] border border-[#5cd6ed]/60 transition-colors cursor-pointer"
            >
              <Radio className="w-3 h-3" />
              <span>Live Watch .zip</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#3d2d25] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] border border-[#e07a42]/60 transition-colors cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>Import Voksa Pixel .zip / .glb</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".zip,.png,.json,.glb,.gltf,.wav,.ogg,.mp3,.webp,.jpg"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                void handleImportFiles(files);
              }}
              className="hidden"
            />
          </div>
        )}

        {bottomTab === 'console' && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={clearLogs}
              className="px-2 py-0.5 rounded text-[11px] text-[#b4b3bc] hover:text-[#e3e2e8] hover:bg-[#292a2f] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              title={dockCollapsed ? 'Expand Bottom Dock' : 'Collapse Bottom Dock'}
              className="p-1 rounded hover:bg-[#292a2f] text-[#b4b3bc] cursor-pointer"
            >
              {dockCollapsed ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}

        {bottomTab !== 'console' && (
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            title={dockCollapsed ? 'Expand Bottom Dock' : 'Collapse Bottom Dock'}
            className="p-1 rounded hover:bg-[#292a2f] text-[#b4b3bc] cursor-pointer ml-1.5"
          >
            {dockCollapsed ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Tab Body */}
      {!dockCollapsed && bottomTab === 'assets' && (
        <div
          className={`flex-1 overflow-x-auto overflow-y-auto p-2 ${
            dragHover ? 'bg-[#004e5a]/25 ring-1 ring-inset ring-[#5cd6ed]' : ''
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragHover(true);
          }}
          onDragLeave={() => setDragHover(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragHover(false);
            const files = Array.from(e.dataTransfer.files);
            void handleImportFiles(files);
          }}
        >
          <div className="space-y-2">
            {watchedSyncFiles.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 bg-[#004e5a]/25 border border-[#5cd6ed]/40 rounded px-2 py-1 text-[10px] font-mono">
                <span className="text-[#5cd6ed] font-bold flex items-center gap-1">
                  <Radio className="w-3 h-3 animate-pulse" />
                  LIVE HOT-RELOAD:
                </span>
                {watchedSyncFiles.map((w) => (
                  <span
                    key={w.assetId}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#121318] border border-[#2f3035] text-[#e3e2e8]"
                  >
                    <span>{w.filename}</span>
                    <button
                      type="button"
                      onClick={() => voksaLiveSync.unwatchAsset(w.assetId)}
                      className="text-[#76767d] hover:text-[#f87171] cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

          <div className="flex flex-wrap gap-2">
            {filteredAssets.map((asset) => (
              <div
                key={asset.id}
                draggable={asset.kind !== 'dialogue'}
                onClick={() => {
                  if (asset.kind === 'dialogue') {
                    selectAsset(asset.id);
                  }
                }}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/voksa-asset', asset.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                className={`group w-36 bg-[#121318] border rounded-md p-1.5 flex flex-col gap-1.5 transition-colors ${
                  selectedAssetId === asset.id
                    ? 'border-[#5cd6ed] ring-1 ring-[#5cd6ed]/60'
                    : 'border-[#2f3035] hover:border-[#5cd6ed]'
                } ${asset.kind === 'dialogue' ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
              >
                <div className="relative h-16 rounded checker-bg border border-[#2f3035] flex items-center justify-center overflow-hidden">
                  {asset.kind === 'spritesheet' || asset.kind === 'texture' ? (
                    <img
                      src={asset.imageDataUrl}
                      alt={asset.name}
                      className="max-h-full max-w-full object-contain pixelated"
                    />
                  ) : asset.kind === 'model3d' ? (
                    <div className="flex flex-col items-center gap-0.5 text-[#5cd6ed]">
                      <Box className="w-6 h-6" />
                      <span className="font-mono text-[9px] uppercase">
                        .{asset.format}
                      </span>
                    </div>
                  ) : asset.kind === 'dialogue' ? (
                    <div className="flex flex-col items-center gap-0.5 text-[#ffb692]">
                      <MessageSquare className="w-6 h-6" />
                      <span className="font-mono text-[9px]">
                        {asset.nodes.length} NODES
                      </span>
                    </div>
                  ) : asset.kind === 'prefab' ? (
                    <div className="flex flex-col items-center gap-0.5 text-[#c084fc]">
                      <Box className="w-6 h-6" />
                      <span className="font-mono text-[9px]">
                        {asset.template.components.length} CMPS
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-0.5 text-[#4ade80]">
                      <Volume2 className="w-6 h-6" />
                      <span className="font-mono text-[9px]">AUDIO</span>
                    </div>
                  )}

                  <span className="absolute top-1 left-1 px-1 py-0 rounded bg-[#0d0e13]/90 font-mono text-[9px] text-[#ffb692] border border-[#2f3035]">
                    {asset.kind === 'spritesheet'
                      ? `${asset.metadata.frames.length}f`
                      : asset.kind === 'texture'
                        ? 'IMG'
                        : asset.kind === 'model3d'
                          ? '3D'
                          : asset.kind === 'dialogue'
                            ? 'DLG'
                            : asset.kind === 'prefab'
                              ? 'PFB'
                              : 'SFX'}
                  </span>

                  <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    {asset.kind !== 'audio' && asset.kind !== 'dialogue' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSpawnAsset(asset);
                        }}
                        title="Add to Scene"
                        className="p-0.5 rounded bg-[#e07a42] text-[#1a0a00] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void saveAssetToSharedLibrary(asset).then(async () => {
                          setLibraryItems(await listSharedLibraryAssets());
                          showToast(`Saved "${asset.name}" to Shared Library`);
                        });
                      }}
                      title="Save to Cross-Project Shared Library"
                      className="p-0.5 rounded bg-[#1e1f24] text-[#5cd6ed] hover:bg-[#004e5a] cursor-pointer"
                    >
                      <BookmarkPlus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        executeCommands(
                          [{ type: 'DELETE_ASSET', assetId: asset.id }],
                          `Removed asset "${asset.name}".`
                        );
                      }}
                      title="Delete Asset"
                      className="p-0.5 rounded bg-[#1e1f24] text-[#f87171] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#e3e2e8] truncate">
                    {asset.name}
                  </div>
                  <div className="font-mono text-[9px] text-[#76767d] truncate">
                    {asset.kind === 'spritesheet'
                      ? `${asset.metadata.meta.tileWidth}×${asset.metadata.meta.tileHeight} · ${asset.metadata.tags.map((t) => t.name).join(',') || 'sheet'}`
                      : asset.sourceFilename ?? asset.kind}
                  </div>
                </div>
              </div>
            ))}

            {/* Quick Drop Tile */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-36 h-[106px] rounded-md border border-dashed border-[#3f4149] hover:border-[#e07a42] bg-[#121318]/60 hover:bg-[#1e1f24] flex flex-col items-center justify-center gap-1 text-[#76767d] hover:text-[#ffb692] transition-colors cursor-pointer"
            >
              <ImageIcon className="w-5 h-5" />
              <span className="text-[10px] font-medium text-center px-2">
                Drop Voksa Pixel .zip, .png+.json, or .glb
              </span>
            </button>
          </div>
          </div>
        </div>
      )}

      {!dockCollapsed && bottomTab === 'tilemap' && (() => {
        const activeTilemapEntity =
          tilemapEntities.find((e) => e.id === selectedEntityId) ??
          tilemapEntities[0] ??
          null;
        const activeTilemapComp = activeTilemapEntity?.components.find(
          (c): c is TilemapComponent => c.type === 'Tilemap'
        );

        return (
          <div className="flex-1 p-2.5 flex flex-col gap-2 bg-[#121318]/60 overflow-y-auto">
            {/* Tilemap Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  value={activeTilemapEntity?.id ?? ''}
                  onChange={(e) => {
                    if (e.target.value) selectEntity(e.target.value);
                  }}
                  className="bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-[11px] text-[#e3e2e8]"
                >
                  {tilemapEntities.length === 0 ? (
                    <option value="">No Tilemap in Scene</option>
                  ) : (
                    tilemapEntities.map((ent) => {
                      const c = ent.components.find(
                        (comp): comp is TilemapComponent => comp.type === 'Tilemap'
                      );
                      return (
                        <option key={ent.id} value={ent.id}>
                          {ent.name} ({c?.mode.toUpperCase()} · {Object.keys(c?.tiles ?? {}).length} cells)
                        </option>
                      );
                    })
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    const res = executeCommands(
                      [{ type: 'CREATE_ENTITY', name: 'Tilemap 2D', preset: 'tilemap' }],
                      'Created 2D Tilemap node.'
                    );
                    if (res.createdEntityIds[0]) {
                      selectEntity(res.createdEntityIds[0]);
                      setTileBrush({ active: true, mode: 'paint' });
                    }
                  }}
                  className="px-2 py-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[11px] text-[#e3e2e8] cursor-pointer"
                >
                  + New Tilemap
                </button>
              </div>

              {activeTilemapEntity && activeTilemapComp && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      selectEntity(activeTilemapEntity.id);
                      setTileBrush({
                        active: !(tileBrush.active && tileBrush.mode === 'paint'),
                        mode: 'paint',
                      });
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                      tileBrush.active && tileBrush.mode === 'paint'
                        ? 'bg-[#e07a42] text-[#1a0a00] border-[#ffb692]'
                        : 'bg-[#292a2f] text-[#e3e2e8] border-[#3f4149] hover:bg-[#34343a]'
                    }`}
                  >
                    <Paintbrush className="w-3 h-3" />
                    <span>Paint (B)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      selectEntity(activeTilemapEntity.id);
                      setTileBrush({
                        active: !(tileBrush.active && tileBrush.mode === 'erase'),
                        mode: 'erase',
                      });
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                      tileBrush.active && tileBrush.mode === 'erase'
                        ? 'bg-[#f87171] text-[#1a0a00] border-[#fca5a5]'
                        : 'bg-[#292a2f] text-[#e3e2e8] border-[#3f4149] hover:bg-[#34343a]'
                    }`}
                  >
                    <Eraser className="w-3 h-3" />
                    <span>Erase</span>
                  </button>

                  <div className="flex items-center bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 gap-1 font-mono text-[10px]">
                    <span className="text-[#76767d]">
                      {activeTilemapComp.mode === '3d' ? 'Y-Layer' : 'Z-Layer'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTileBrush({ layer: tileBrush.layer - 1 })}
                      className="p-0.5 hover:text-[#ffb692] cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center text-[#5cd6ed] font-bold">
                      {tileBrush.layer}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTileBrush({ layer: tileBrush.layer + 1 })}
                      className="p-0.5 hover:text-[#ffb692] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <span className="px-2 py-0.5 rounded bg-[#1e1f24] border border-[#2f3035] font-mono text-[10px] text-[#4ade80]">
                    {activeTilemapComp.autoColliders !== false
                      ? 'Auto-Collider ON'
                      : 'Collider OFF'}
                  </span>

                  {/* Active Tilemap Layer Switcher + Autotile Badge */}
                  {(() => {
                    const tLayers = getEffectiveTilemapLayers(activeTilemapComp);
                    const curLayerId = activeTilemapComp.activeLayerId ?? tLayers[0]?.id;
                    return (
                      <>
                        <select
                          value={curLayerId}
                          onChange={(e) =>
                            executeCommands(
                              [
                                {
                                  type: 'UPDATE_COMPONENT',
                                  entityId: activeTilemapEntity.id,
                                  componentId: activeTilemapComp.id,
                                  patch: {
                                    layers: tLayers,
                                    activeLayerId: e.target.value,
                                  },
                                },
                              ],
                              'Switched active Tilemap layer.'
                            )
                          }
                          className="bg-[#0d0e13] border border-[#5cd6ed]/60 rounded px-2 py-0.5 font-mono text-[10px] text-[#5cd6ed]"
                        >
                          {tLayers.map((l) => (
                            <option key={l.id} value={l.id}>
                              Layer: {l.name} ({Object.keys(l.tiles).length})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            executeCommands([
                              {
                                type: 'UPDATE_COMPONENT',
                                entityId: activeTilemapEntity.id,
                                componentId: activeTilemapComp.id,
                                patch: { autoTile: activeTilemapComp.autoTile === false },
                              },
                            ])
                          }
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] cursor-pointer ${
                            activeTilemapComp.autoTile !== false
                              ? 'bg-[#004e5a]/50 border-[#5cd6ed] text-[#5cd6ed]'
                              : 'bg-[#1e1f24] border-[#2f3035] text-[#76767d]'
                          }`}
                        >
                          Autotile {activeTilemapComp.autoTile !== false ? 'ON' : 'OFF'}
                        </button>
                      </>
                    );
                  })()}

                  {Object.keys(activeTilemapComp.tiles).length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const cells = Object.keys(activeTilemapComp.tiles)
                          .map((k) => parseTileKey(k))
                          .filter((p): p is [number, number, number] => p !== null)
                          .map(([x, y, z]) => ({ x, y, z, tileId: null }));
                        if (cells.length > 0) {
                          executeCommands(
                            [
                              {
                                type: 'PAINT_TILES',
                                entityId: activeTilemapEntity.id,
                                cells,
                              },
                            ],
                            `Cleared ${cells.length} tile(s) from "${activeTilemapEntity.name}".`
                          );
                        }
                      }}
                      title="Clear all painted tiles (Undoable)"
                      className="px-2 py-1 rounded bg-[#292a2f] hover:bg-[#3d2022] border border-[#3f4149] hover:border-[#f87171]/60 text-[10px] text-[#b4b3bc] hover:text-[#f87171] cursor-pointer"
                    >
                      Clear Tiles
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Phase 22: Procedural Dungeon / Room Generator (BSP) */}
            {activeTilemapEntity && activeTilemapComp && (
              <div className="flex flex-wrap items-center gap-2 bg-[#1a1b20] border border-[#2f3035] rounded px-2 py-1 text-[10px]">
                <span className="font-headline uppercase tracking-wider text-[#5cd6ed] font-semibold">
                  Dungeon Gen (BSP)
                </span>
                <select
                  value={dungeonMode}
                  onChange={(e) => setDungeonMode(e.target.value as DungeonGenMode)}
                  className="bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[10px]"
                >
                  <option value="topdown">Top-Down Rooms</option>
                  <option value="platformer">Platformer Chambers</option>
                </select>
                <label className="flex items-center gap-1 text-[#b4b3bc]">
                  <span>Seed</span>
                  <input
                    type="number"
                    value={dungeonSeed}
                    onChange={(e) => setDungeonSeed(parseInt(e.target.value, 10) || 1)}
                    className="w-16 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono"
                  />
                </label>
                <label className="flex items-center gap-1 text-[#b4b3bc]">
                  <span>Rooms</span>
                  <input
                    type="number"
                    min={3}
                    max={10}
                    value={dungeonRooms}
                    onChange={(e) =>
                      setDungeonRooms(Math.max(3, Math.min(10, parseInt(e.target.value, 10) || 5)))
                    }
                    className="w-11 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const nextSeed = Math.floor(Math.random() * 99999) + 1;
                    setDungeonSeed(nextSeed);
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#35373e] border border-[#2f3035] text-[#b4b3bc] cursor-pointer"
                >
                  Rnd
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = generateProceduralDungeon({
                      mode: dungeonMode,
                      seed: dungeonSeed,
                      roomCount: dungeonRooms,
                    });
                    executeCommands(
                      [
                        {
                          type: 'PAINT_TILES',
                          entityId: activeTilemapEntity.id,
                          layerId: activeTilemapComp.activeLayerId,
                          cells: res.cells,
                        },
                      ],
                      `Generated ${dungeonMode} dungeon (seed ${res.seed}, ${res.rooms.length} rooms).`
                    );
                    showToast(
                      `Generated ${res.rooms.length} rooms (seed #${res.seed})`
                    );
                  }}
                  className="px-2 py-0.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold cursor-pointer"
                >
                  Generate Dungeon
                </button>
              </div>
            )}

            {/* Tile Palette Swatches */}
            <div className="flex flex-wrap gap-1.5">
              {BUILTIN_TILE_PALETTE.map((tile) => {
                const selected = tileBrush.tileId === tile.id && tileBrush.mode === 'paint';
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => {
                      if (activeTilemapEntity) {
                        selectEntity(activeTilemapEntity.id);
                      }
                      setTileBrush({
                        active: true,
                        mode: 'paint',
                        tileId: tile.id,
                      });
                    }}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                      selected && tileBrush.active
                        ? 'bg-[#3d2d25] border-[#e07a42] text-white'
                        : 'bg-[#1a1b20] border-[#2f3035] hover:border-[#5cd6ed] text-[#b4b3bc]'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-sm border border-black/50 shrink-0 relative overflow-hidden"
                      style={{ backgroundColor: tile.baseColor }}
                    >
                      <span
                        className="absolute inset-x-0 top-0 h-1.5"
                        style={{ backgroundColor: tile.accentColor }}
                      />
                      <span
                        className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-xs"
                        style={{ backgroundColor: tile.trimColor }}
                      />
                    </span>
                    <div className="leading-tight">
                      <div className="text-[11px] font-medium text-[#e3e2e8]">
                        {tile.name}
                      </div>
                      <div className="font-mono text-[9px] text-[#76767d]">
                        ID #{tile.id}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {!dockCollapsed && bottomTab === 'audio' && (() => {
        const mixer = project.settings.audioMixer ?? createDefaultSettings().audioMixer!;
        const audioClips = assets.filter((a) => a.kind === 'audio');
        const retroList: Array<{ id: RetroSfxName; label: string }> = [
          { id: 'jump', label: 'Jump' },
          { id: 'attack', label: 'Slash' },
          { id: 'coin', label: 'Ember/Coin' },
          { id: 'checkpoint', label: 'Checkpoint' },
          { id: 'explosion', label: 'Explosion' },
          { id: 'dialogue', label: 'Dialogue Blip' },
        ];

        const patchMixer = (patch: Partial<typeof mixer>) => {
          const next = { ...mixer, ...patch };
          previewMixer.updateSettings(next);
          executeCommands([
            { type: 'UPDATE_PROJECT_SETTINGS', patch: { audioMixer: next } },
          ]);
        };

        return (
          <div className="flex-1 p-3 grid grid-cols-[260px_1fr] gap-4 bg-[#121318]/60 overflow-y-auto text-xs">
            <div className="space-y-2 border-r border-[#2f3035] pr-4">
              <div className="flex items-center justify-between">
                <span className="font-headline text-[11px] uppercase tracking-wider text-[#b4b3bc]">
                  Mixer Channels
                </span>
                <button
                  type="button"
                  onClick={() => patchMixer({ muted: !mixer.muted })}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] border cursor-pointer ${
                    mixer.muted
                      ? 'bg-[#3d2022] border-[#f87171] text-[#f87171]'
                      : 'bg-[#292a2f] border-[#3f4149] text-[#4ade80]'
                  }`}
                >
                  {mixer.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  <span>{mixer.muted ? 'Muted' : 'Active'}</span>
                </button>
              </div>

              {(
                [
                  ['masterVolume', 'Master'],
                  ['bgmVolume', 'BGM Music'],
                  ['sfxVolume', 'SFX Effects'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-0.5">
                  <div className="flex justify-between text-[10px] text-[#b4b3bc]">
                    <span>{label}</span>
                    <span className="font-mono">{Math.round(mixer[key] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={mixer[key]}
                    onChange={(e) => patchMixer({ [key]: parseFloat(e.target.value) })}
                    className="w-full vk-slider"
                  />
                </div>
              ))}

              <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mixer.retroSfxEnabled}
                  onChange={(e) => patchMixer({ retroSfxEnabled: e.target.checked })}
                  className="accent-[#e07a42]"
                />
                <span>Built-In Retro Synth SFX</span>
              </label>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="font-headline text-[11px] uppercase tracking-wider text-[#76767d] mb-1.5">
                  Retro Synth Soundboard (Click to Test)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {retroList.map((sfx) => (
                    <button
                      key={sfx.id}
                      type="button"
                      onClick={() => {
                        previewMixer.updateSettings(mixer);
                        previewMixer.playRetroSfx(sfx.id);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#292a2f] hover:bg-[#e07a42] text-[#e3e2e8] hover:text-[#1a0a00] border border-[#3f4149] text-[11px] font-mono transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{sfx.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="font-headline text-[11px] uppercase tracking-wider text-[#76767d] mb-1">
                  Imported Audio Clips ({audioClips.length})
                </div>
                {audioClips.length === 0 ? (
                  <div className="text-[11px] text-[#76767d]">
                    Import `.wav`, `.ogg`, or `.mp3` files in the Assets tab to play BGM or custom SFX.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {audioClips.map((clip) => (
                      <button
                        key={clip.id}
                        type="button"
                        onClick={() => {
                          previewMixer.updateSettings(mixer);
                          previewMixer.playClip(clip.dataUrl, { volume: 0.9, channel: 'sfx' });
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1a1b20] hover:border-[#4ade80] border border-[#2f3035] text-[11px] text-[#e3e2e8] cursor-pointer"
                      >
                        <Play className="w-3 h-3 text-[#4ade80]" />
                        <span>{clip.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {!dockCollapsed && bottomTab === 'library' && (
        <div className="flex-1 p-2.5 overflow-y-auto bg-[#121318]/60">
          {libraryItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-1 text-[#76767d] text-xs">
              <Library className="w-6 h-6 text-[#5cd6ed]/60" />
              <div>Shared Asset Library is empty.</div>
              <div className="text-[11px]">
                Hover any asset in the <strong>Assets</strong> tab and click the bookmark icon to reuse sprites, dialogues, or prefabs across projects.
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {libraryItems.map((item) => (
                <div
                  key={item.id}
                  className="w-44 bg-[#1a1b20] border border-[#2f3035] hover:border-[#5cd6ed] rounded-md p-2 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-[#e3e2e8] truncate">
                      {item.asset.name}
                    </span>
                    <span className="font-mono text-[9px] px-1 rounded bg-[#0d0e13] text-[#ffb692] uppercase">
                      {item.asset.kind}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        executeCommands(
                          [{ type: 'IMPORT_ASSET', asset: item.asset }],
                          `Imported "${item.asset.name}" from Shared Library.`
                        );
                        showToast(`Added "${item.asset.name}" to Project`);
                      }}
                      className="flex-1 py-1 rounded bg-[#3d2d25] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] border border-[#e07a42]/60 text-[10px] font-semibold cursor-pointer"
                    >
                      + Add to Project
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteAssetFromSharedLibrary(item.id).then(async () => {
                          setLibraryItems(await listSharedLibraryAssets());
                        });
                      }}
                      title="Remove from Shared Library"
                      className="p-1 rounded bg-[#292a2f] hover:bg-[#3d2022] text-[#b4b3bc] hover:text-[#f87171] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!dockCollapsed && bottomTab === 'timeline' && <TimelineEditorDock />}

      {!dockCollapsed && bottomTab === 'blueprint' && <VisualScriptDock />}

      {!dockCollapsed && bottomTab === 'data' && <DataTablesDock />}

      {!dockCollapsed && bottomTab === 'console' && (
        <div className="flex-1 overflow-y-auto p-2 font-mono text-[11px] space-y-1 bg-[#0d0e13]">
          {logs.length === 0 ? (
            <div className="text-[#76767d] px-1">No console logs.</div>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start gap-2 px-1.5 py-0.5 rounded hover:bg-[#1a1b20]"
              >
                <span className="text-[#76767d] shrink-0">{entry.time}</span>
                <span
                  className={`uppercase font-bold w-11 shrink-0 ${
                    entry.level === 'error'
                      ? 'text-[#f87171]'
                      : entry.level === 'warn'
                        ? 'text-[#fbbf24]'
                        : 'text-[#5cd6ed]'
                  }`}
                >
                  {entry.level}
                </span>
                <span className="text-[#ffb692] shrink-0">[{entry.source}]</span>
                <span className="text-[#e3e2e8] break-all">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}

import {
  Box,
  Eraser,
  FolderArchive,
  Grid3X3,
  Image as ImageIcon,
  Minus,
  Paintbrush,
  Plus,
  Search,
  Terminal,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { getActiveScene } from '../engine/commandDispatcher';
import { BUILTIN_TILE_PALETTE } from '../engine/tilePalette';
import { importAssetFiles } from '../engine/voksaPixelImporter';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';
import type { TilemapComponent } from '../types/components';
import type { AssetRecord } from '../types/project';

export function BottomDock() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const bottomTab = useEngineStore((s) => s.bottomTab);
  const tileBrush = useEngineStore((s) => s.tileBrush);
  const setBottomTab = useEngineStore((s) => s.setBottomTab);
  const setTileBrush = useEngineStore((s) => s.setTileBrush);
  const selectEntity = useEngineStore((s) => s.selectEntity);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const logs = useConsoleStore((s) => s.logs);
  const log = useConsoleStore((s) => s.log);
  const clearLogs = useConsoleStore((s) => s.clear);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [assetQuery, setAssetQuery] = useState('');
  const [dragHover, setDragHover] = useState(false);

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
    }
  };

  return (
    <section className="h-48 bg-[#1a1b20] border-t border-[#2f3035] flex flex-col shrink-0">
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
          <button
            type="button"
            onClick={clearLogs}
            className="px-2 py-0.5 rounded text-[11px] text-[#b4b3bc] hover:text-[#e3e2e8] hover:bg-[#292a2f] cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {/* Tab Body */}
      {bottomTab === 'assets' && (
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
          <div className="flex flex-wrap gap-2">
            {filteredAssets.map((asset) => (
              <div
                key={asset.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/voksa-asset', asset.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                className="group w-36 bg-[#121318] border border-[#2f3035] hover:border-[#5cd6ed] rounded-md p-1.5 flex flex-col gap-1.5 transition-colors cursor-grab active:cursor-grabbing"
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
                          : 'SFX'}
                  </span>

                  <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    {asset.kind !== 'audio' && (
                      <button
                        type="button"
                        onClick={() => handleSpawnAsset(asset)}
                        title="Add to Scene"
                        className="p-0.5 rounded bg-[#e07a42] text-[#1a0a00] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        executeCommands(
                          [{ type: 'DELETE_ASSET', assetId: asset.id }],
                          `Removed asset "${asset.name}".`
                        )
                      }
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
      )}

      {bottomTab === 'tilemap' && (() => {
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
                </div>
              )}
            </div>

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

      {bottomTab === 'console' && (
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

import {
  Compass,
  Crosshair,
  Grid3X3,
  Hand,
  Home,
  Magnet,
  Maximize2,
  Move,
  RotateCw,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  createDefaultHud,
  generateId,
  getActiveScene,
} from '../engine/commandDispatcher';
import { importAssetFiles } from '../engine/voksaPixelImporter';
import { SceneViewportRuntime } from '../runtime/SceneViewportRuntime';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';
import type { GizmoMode, Vec3 } from '../types/project';
import { HudCanvasOverlay } from './HudCanvasOverlay';

const GIZMO_TOOLS: Array<{
  mode: GizmoMode;
  key: string;
  label: string;
  icon: typeof Move;
}> = [
  { mode: 'select', key: 'Q', label: 'Orbit / Hand', icon: Hand },
  { mode: 'translate', key: 'W', label: 'Move', icon: Move },
  { mode: 'rotate', key: 'E', label: 'Rotate', icon: RotateCw },
  { mode: 'scale', key: 'R', label: 'Scale', icon: Maximize2 },
];

export function ViewportCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<SceneViewportRuntime | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const activeProject = useEngineStore((s) => s.runtimeProject ?? s.project);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const gizmoMode = useEngineStore((s) => s.gizmoMode);
  const tileBrush = useEngineStore((s) => s.tileBrush);
  const playState = useEngineStore((s) => s.playState);
  const runtimeUi = useEngineStore((s) => s.runtimeUi);
  const hudPreviewInEditor = useEngineStore((s) => s.hudPreviewInEditor);
  const hudEditMode = useEngineStore((s) => s.hudEditMode);
  const debugColliders = useEngineStore((s) => s.debugColliders);
  const showTouchControls = useEngineStore((s) => s.showTouchControls);
  const profilerOpen = useEngineStore((s) => s.profilerOpen);
  const replayStatus = useEngineStore((s) => s.replayStatus);
  const toggleHudEditMode = useEngineStore((s) => s.toggleHudEditMode);
  const toggleDebugColliders = useEngineStore((s) => s.toggleDebugColliders);
  const toggleTouchControls = useEngineStore((s) => s.toggleTouchControls);
  const toggleProfiler = useEngineStore((s) => s.toggleProfiler);
  const setReplayStatus = useEngineStore((s) => s.setReplayStatus);
  const stepSignal = useEngineStore((s) => s.stepSignal);
  const focusSignal = useEngineStore((s) => s.focusSignal);
  const resetCameraSignal = useEngineStore((s) => s.resetCameraSignal);
  const burstPreviewSignal = useEngineStore((s) => s.burstPreviewSignal);
  const toastMessage = useEngineStore((s) => s.toastMessage);
  const stats = useEngineStore((s) => s.stats);
  const fpsHistory = useEngineStore((s) => s.fpsHistory);

  const selectEntity = useEngineStore((s) => s.selectEntity);
  const setGizmoMode = useEngineStore((s) => s.setGizmoMode);
  const setTileBrush = useEngineStore((s) => s.setTileBrush);
  const setRuntimeUi = useEngineStore((s) => s.setRuntimeUi);
  const executeCommands = useEngineStore((s) => s.executeCommands);
  const setStats = useEngineStore((s) => s.setStats);
  const triggerFocus = useEngineStore((s) => s.triggerFocus);
  const triggerResetCamera = useEngineStore((s) => s.triggerResetCamera);
  const showToast = useEngineStore((s) => s.showToast);
  const log = useConsoleStore((s) => s.log);

  const activeScene = getActiveScene(activeProject);
  const selectedEntity = selectedEntityId
    ? activeScene.entities[selectedEntityId] ?? null
    : null;
  const hasCharacterController = Object.values(activeScene.entities).some(
    (ent) =>
      ent.visible &&
      ent.components.some(
        (c) => c.type === 'CharacterController' && c.enabled
      )
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const runtime = new SceneViewportRuntime(el, {
      onSelectEntity: (id) => useEngineStore.getState().selectEntity(id),
      onTransformCommit: (entityId, transform) => {
        useEngineStore
          .getState()
          .executeCommands([{ type: 'UPDATE_TRANSFORM', entityId, transform }]);
      },
      onPaintTiles: (entityId, cells, layerId) => {
        useEngineStore
          .getState()
          .executeCommands(
            [{ type: 'PAINT_TILES', entityId, layerId, cells }],
            `Painted ${cells.length} tile(s).`
          );
      },
      onRuntimeUiChange: (ui) => setRuntimeUi(ui),
      onStats: (nextStats) => setStats(nextStats),
      onLog: (level, message) => useConsoleStore.getState().log(level, 'Viewport', message),
      onReplayStatus: (st) => setReplayStatus(st),
    });

    runtimeRef.current = runtime;
    const state = useEngineStore.getState();
    runtime.syncProject(state.runtimeProject ?? state.project);
    runtime.setSelectedEntity(state.selectedEntityId);
    runtime.setGizmoMode(state.gizmoMode);
    runtime.setTileBrush(state.tileBrush);
    runtime.setPlayState(state.playState);

    return () => {
      runtime.dispose();
      runtimeRef.current = null;
    };
  }, [setStats]);

  useEffect(() => {
    runtimeRef.current?.syncProject(activeProject);
  }, [activeProject]);

  useEffect(() => {
    runtimeRef.current?.setSelectedEntity(selectedEntityId);
  }, [selectedEntityId]);

  useEffect(() => {
    runtimeRef.current?.setGizmoMode(gizmoMode);
  }, [gizmoMode]);

  useEffect(() => {
    runtimeRef.current?.setTileBrush(tileBrush);
  }, [tileBrush]);

  useEffect(() => {
    runtimeRef.current?.setPlayState(playState);
  }, [playState]);

  useEffect(() => {
    runtimeRef.current?.setDebugColliders(debugColliders);
  }, [debugColliders]);

  useEffect(() => {
    if (stepSignal > 0) {
      runtimeRef.current?.stepOnce();
    }
  }, [stepSignal]);

  useEffect(() => {
    if (focusSignal > 0) {
      runtimeRef.current?.focusSelected();
    }
  }, [focusSignal]);

  useEffect(() => {
    if (resetCameraSignal > 0) {
      runtimeRef.current?.resetCameraView();
    }
  }, [resetCameraSignal]);

  useEffect(() => {
    if (burstPreviewSignal) {
      runtimeRef.current?.triggerParticleBurst(burstPreviewSignal.entityId);
    }
  }, [burstPreviewSignal]);

  const spawnAssetAtWorld = (assetId: string, worldPos: Vec3) => {
    const proj = useEngineStore.getState().project;
    const asset = proj.assets[assetId];
    if (!asset) return;
    const scene = getActiveScene(proj);

    if (asset.kind === 'spritesheet' || asset.kind === 'texture') {
      const preset = scene.cameraMode === '2D' ? 'sprite2d' : 'billboard25d';
      const defaultTag =
        asset.kind === 'spritesheet' ? asset.metadata.tags[0]?.name ?? '' : '';
      const result = executeCommands(
        [
          {
            type: 'CREATE_ENTITY',
            name: asset.name,
            preset,
            assetId: asset.id,
            transform: { position: worldPos },
          },
        ],
        `Placed sprite "${asset.name}" at (${worldPos.join(', ')}).`
      );
      const createdId = result.createdEntityIds[0];
      if (createdId && defaultTag) {
        const created = getActiveScene(result.project).entities[createdId];
        const comp = created?.components.find((c) => c.type === 'SpriteRenderer');
        if (comp) {
          executeCommands([
            {
              type: 'UPDATE_COMPONENT',
              entityId: createdId,
              componentId: comp.id,
              patch: { activeTag: defaultTag },
            },
          ]);
        }
      }
      if (createdId) selectEntity(createdId);
    } else if (asset.kind === 'model3d') {
      executeCommands(
        [
          {
            type: 'CREATE_ENTITY',
            name: asset.name,
            preset: 'mesh3d',
            assetId: asset.id,
            transform: { position: worldPos },
          },
        ],
        `Placed 3D model "${asset.name}" at (${worldPos.join(', ')}).`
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
            prefabId: asset.id,
            transform: {
              ...asset.template.transform,
              position: worldPos,
            },
            components: clonedComps,
          },
        ],
        `Spawned prefab "${asset.name}" at (${worldPos.join(', ')}).`
      );
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (playState !== 'stopped') return;

    const worldPos = runtimeRef.current?.projectScreenToWorld(
      e.clientX,
      e.clientY
    ) ?? [0, 0, 0];

    const droppedAssetId = e.dataTransfer.getData('text/voksa-asset');
    if (droppedAssetId) {
      spawnAssetAtWorld(droppedAssetId, worldPos);
      return;
    }

    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const { assets, errors } = await importAssetFiles(files);
    for (const err of errors) {
      log('error', 'Importer', err);
    }

    if (assets.length > 0) {
      executeCommands(
        assets.map((asset) => ({ type: 'IMPORT_ASSET' as const, asset })),
        `Imported ${assets.length} asset(s) via viewport drop.`
      );
      showToast(`Imported ${assets.length} asset(s)`);
      // Automatically spawn the first dropped visual asset right where the user dropped it
      const firstVisual = assets.find(
        (a) =>
          a.kind === 'spritesheet' || a.kind === 'texture' || a.kind === 'model3d'
      );
      if (firstVisual) {
        spawnAssetAtWorld(firstVisual.id, worldPos);
      }
    }
  };

  return (
    <div
      className={`relative flex-1 bg-[#0d0e13] overflow-hidden min-w-0 min-h-0 ${
        playState === 'playing'
          ? 'ring-2 ring-inset ring-[#e07a42]'
          : playState === 'paused'
            ? 'ring-2 ring-inset ring-[#fbbf24]'
            : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        if (playState === 'stopped') setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragOver(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Pure Three.js Mount Target */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Phase 3, 5 & 7 In-Game HUD, Visual Layout Designer & Game Over/Victory Overlay */}
      <HudCanvasOverlay
        projectName={activeProject.name}
        playActive={playState !== 'stopped'}
        previewInEditor={hudPreviewInEditor}
        hudEditMode={hudEditMode}
        editorHud={activeProject.hud ?? createDefaultHud()}
        runtimeUi={runtimeUi}
        hasCharacterController={hasCharacterController}
        onAdvanceDialogue={(choiceId) =>
          runtimeRef.current?.advanceDialogue(choiceId)
        }
        onCloseDialogue={() => runtimeRef.current?.closeDialogue()}
        onUpdateHudPatch={(patch) =>
          executeCommands([{ type: 'UPDATE_HUD', patch }], 'Updated HUD layout.')
        }
        onExitHudEdit={toggleHudEditMode}
        onRestartPlay={() => {
          useEngineStore.getState().stop();
          setTimeout(() => useEngineStore.getState().play(), 0);
        }}
        onSaveSlot={() => runtimeRef.current?.saveGameSlot()}
        onLoadSlot={() => runtimeRef.current?.loadGameSlot()}
        onStartFromTitle={() => runtimeRef.current?.startFromTitle()}
        onTogglePause={() => runtimeRef.current?.togglePause()}
        onSelectHotbar={(idx) => runtimeRef.current?.selectHotbarSlot(idx)}
        onUseHotbar={(idx) => runtimeRef.current?.useHotbarSlot(idx)}
        showTouchControls={showTouchControls}
        onVirtualKey={(code, down) => runtimeRef.current?.setVirtualKey(code, down)}
      />

      {/* Top-Left Floating Gizmo & Grid Toolbar */}
      {playState === 'stopped' && (
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 pointer-events-auto">
          <div className="flex items-center bg-[#1a1b20]/95 backdrop-blur border border-[#2f3035] rounded-md p-0.5 shadow-lg">
            {GIZMO_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = gizmoMode === tool.mode;
              return (
                <button
                  key={tool.mode}
                  type="button"
                  onClick={() => setGizmoMode(tool.mode)}
                  title={`${tool.label} (${tool.key})`}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#e07a42] text-[#1a0a00] font-semibold'
                      : 'text-[#b4b3bc] hover:bg-[#292a2f] hover:text-[#e3e2e8]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="font-mono text-[10px] opacity-80">{tool.key}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center bg-[#1a1b20]/95 backdrop-blur border border-[#2f3035] rounded-md p-0.5 shadow-lg">
            <button
              type="button"
              onClick={() =>
                executeCommands([
                  {
                    type: 'UPDATE_PROJECT_SETTINGS',
                    patch: { gridSnap: !activeProject.settings.gridSnap },
                  },
                ])
              }
              title={`Grid Snap (${activeProject.settings.snapSize}u)`}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                activeProject.settings.gridSnap
                  ? 'bg-[#3d2d25] text-[#ffb692]'
                  : 'text-[#76767d] hover:bg-[#292a2f] hover:text-[#e3e2e8]'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
              <span className="font-mono text-[10px]">
                {activeProject.settings.snapSize}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                executeCommands([
                  {
                    type: 'UPDATE_PROJECT_SETTINGS',
                    patch: { showGrid: !activeProject.settings.showGrid },
                  },
                ])
              }
              title="Toggle Grid"
              className={`p-1 rounded transition-colors cursor-pointer ${
                activeProject.settings.showGrid
                  ? 'text-[#e3e2e8] bg-[#292a2f]'
                  : 'text-[#76767d] hover:text-[#e3e2e8]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() =>
                executeCommands([
                  {
                    type: 'UPDATE_PROJECT_SETTINGS',
                    patch: { showAxes: !activeProject.settings.showAxes },
                  },
                ])
              }
              title="Toggle Axes"
              className={`p-1 rounded transition-colors cursor-pointer ${
                activeProject.settings.showAxes
                  ? 'text-[#e3e2e8] bg-[#292a2f]'
                  : 'text-[#76767d] hover:text-[#e3e2e8]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={triggerFocus}
              title="Focus Selected (F)"
              className="p-1 rounded text-[#b4b3bc] hover:bg-[#292a2f] hover:text-[#e3e2e8] cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={triggerResetCamera}
              title="Reset Viewport Camera"
              className="p-1 rounded text-[#b4b3bc] hover:bg-[#292a2f] hover:text-[#e3e2e8] cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Top-Right Telemetry & Mode Pill */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 pointer-events-auto z-20">
        <button
          type="button"
          onClick={toggleTouchControls}
          title="Toggle On-Screen Mobile Touch Controls during Play Mode"
          className={`px-2 py-1 rounded-md border font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
            showTouchControls
              ? 'bg-[#3d2d25]/95 border-[#e07a42] text-[#ffb692]'
              : 'bg-[#121318]/90 border-[#2f3035] text-[#76767d] hover:text-[#e3e2e8]'
          }`}
        >
          Touch {showTouchControls ? 'ON' : 'OFF'}
        </button>

        <button
          type="button"
          onClick={toggleDebugColliders}
          title="Toggle Visible Collision Shapes (even during Play Mode)"
          className={`px-2 py-1 rounded-md border font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
            debugColliders
              ? 'bg-[#004e5a]/90 border-[#5cd6ed] text-[#5cd6ed]'
              : 'bg-[#121318]/90 border-[#2f3035] text-[#76767d] hover:text-[#e3e2e8]'
          }`}
        >
          Colliders {debugColliders ? 'ON' : 'OFF'}
        </button>

        {playState !== 'stopped' && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (replayStatus.mode === 'recording') {
                  runtimeRef.current?.stopReplayRecording();
                  showToast('Saved Input Replay');
                } else {
                  runtimeRef.current?.startReplayRecording();
                  showToast('Recording Input Replay...');
                }
              }}
              title="Record Player Inputs & Ghost Path (Speedrun / QA)"
              className={`px-2 py-1 rounded-md border font-mono text-[10px] font-semibold cursor-pointer ${
                replayStatus.mode === 'recording'
                  ? 'bg-[#f87171] border-[#fca5a5] text-[#1a0a00] animate-pulse'
                  : 'bg-[#121318]/90 border-[#2f3035] text-[#f87171] hover:border-[#f87171]'
              }`}
            >
              {replayStatus.mode === 'recording' ? '■ Stop Rec' : '● Rec'}
            </button>
            {replayStatus.frames > 0 && replayStatus.mode !== 'recording' && (
              <button
                type="button"
                onClick={() => {
                  if (replayStatus.mode === 'playing') {
                    runtimeRef.current?.stopReplayPlayback();
                  } else {
                    runtimeRef.current?.startReplayPlayback();
                    showToast(`Replaying ${replayStatus.frames} frames + Ghost`);
                  }
                }}
                title="Replay Recorded Run with Translucent Ghost"
                className={`px-2 py-1 rounded-md border font-mono text-[10px] font-semibold cursor-pointer ${
                  replayStatus.mode === 'playing'
                    ? 'bg-[#5cd6ed] border-white text-[#1a0a00]'
                    : 'bg-[#004e5a]/90 border-[#5cd6ed] text-[#5cd6ed]'
                }`}
              >
                {replayStatus.mode === 'playing'
                  ? '■ Stop Ghost'
                  : `▶ Ghost (${replayStatus.frames}f)`}
              </button>
            )}
            <div
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold uppercase tracking-wider shadow-lg ${
                playState === 'playing'
                  ? 'bg-[#e07a42] text-[#1a0a00]'
                  : 'bg-[#fbbf24] text-[#1a0a00]'
              }`}
            >
              {playState === 'playing' ? '● Play Mode (Isolated)' : '❚❚ Paused'}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={toggleProfiler}
          title="Toggle Performance Profiler Overlay (FPS Graph, Draw Calls, Triangles)"
          className={`flex items-center gap-2.5 backdrop-blur border rounded-md px-2.5 py-1 font-mono text-[10px] tabular-nums shadow cursor-pointer transition-colors ${
            profilerOpen
              ? 'bg-[#004e5a]/90 border-[#5cd6ed] text-white'
              : 'bg-[#121318]/90 border-[#2f3035] text-[#b4b3bc] hover:border-[#5cd6ed]'
          }`}
        >
          <span className="text-[#5cd6ed] font-semibold">{activeScene.cameraMode}</span>
          <span>{stats.fps} FPS</span>
          <span>{stats.entities} ENT</span>
          <span>{stats.drawCalls} DC</span>
        </button>
      </div>

      {/* Phase 19: Live Performance Profiler Overlay */}
      {profilerOpen && (
        <div className="absolute top-12 right-2.5 z-30 w-56 rounded-md bg-[#121318]/95 backdrop-blur border border-[#5cd6ed]/60 p-2.5 shadow-2xl pointer-events-auto space-y-2 font-mono text-[10px]">
          <div className="flex items-center justify-between">
            <span className="text-[#5cd6ed] font-bold uppercase tracking-wider">
              Profiler
            </span>
            <span
              className={
                stats.fps >= 50
                  ? 'text-[#4ade80]'
                  : stats.fps >= 30
                    ? 'text-[#fbbf24]'
                    : 'text-[#f87171]'
              }
            >
              {stats.fps} FPS · {(stats.frameMs ?? 16.6).toFixed(1)}ms
            </span>
          </div>
          <svg viewBox="0 0 120 34" className="w-full h-9 bg-[#0d0e13] rounded border border-[#2f3035]">
            <polyline
              fill="none"
              stroke={stats.fps >= 50 ? '#4ade80' : stats.fps >= 30 ? '#fbbf24' : '#f87171'}
              strokeWidth="1.6"
              points={fpsHistory
                .map((v, i) => {
                  const x = (i / Math.max(1, fpsHistory.length - 1)) * 118 + 1;
                  const y = 32 - Math.min(1, v / 70) * 30;
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ')}
            />
          </svg>
          <div className="grid grid-cols-3 gap-1 text-center">
            <div className="bg-[#1a1b20] border border-[#2f3035] rounded py-1">
              <div className="text-[#ffb692] font-bold">{stats.drawCalls}</div>
              <div className="text-[8px] text-[#76767d]">DRAWS</div>
            </div>
            <div className="bg-[#1a1b20] border border-[#2f3035] rounded py-1">
              <div className="text-[#5cd6ed] font-bold">{stats.triangles ?? 0}</div>
              <div className="text-[8px] text-[#76767d]">TRIS</div>
            </div>
            <div className="bg-[#1a1b20] border border-[#2f3035] rounded py-1">
              <div className="text-[#4ade80] font-bold">{stats.entities}</div>
              <div className="text-[8px] text-[#76767d]">ENTS</div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Left Controls Hint */}
      {playState === 'stopped' ? (
        <div className="absolute bottom-2 left-2.5 flex items-center gap-2 pointer-events-auto">
          {tileBrush.active ? (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-[#004e5a]/90 border border-[#5cd6ed] font-mono text-[10px] text-[#e3e2e8]">
              <span className="text-[#5cd6ed] font-bold uppercase">
                {tileBrush.mode === 'erase' ? 'Tile Eraser' : `Tile Brush #${tileBrush.tileId}`}
              </span>
              <span>Layer {tileBrush.layer}</span>
              <span>· LMB Paint · RMB Orbit</span>
              <button
                type="button"
                onClick={() => setTileBrush({ active: false })}
                className="px-1.5 py-0.5 rounded bg-[#121318] text-[#ffb692] hover:bg-[#292a2f] cursor-pointer"
              >
                Exit
              </button>
            </div>
          ) : (
            <div className="px-2 py-0.5 rounded bg-[#121318]/80 border border-[#2f3035]/70 font-mono text-[10px] text-[#76767d] pointer-events-none">
              LMB Pick · RMB/Drag Orbit · Scroll Zoom · W/E/R Gizmo · F Focus · Drop Voksa Pixel .zip / .glb
            </div>
          )}
        </div>
      ) : (
        <div className="absolute bottom-2 left-2.5 px-2.5 py-1 rounded bg-[#121318]/90 border border-[#e07a42]/60 font-mono text-[10px] text-[#ffb692] pointer-events-none">
          WASD Move · Space Jump · J Slash · K Fire Bolt · E Talk · F5/F9 Save/Load
        </div>
      )}

      {/* Bottom-Right Selected Entity World Coords & Toast */}
      <div className="absolute bottom-2 right-2.5 flex items-center gap-2 pointer-events-none z-30">
        {toastMessage && (
          <div className="px-2.5 py-1 rounded bg-[#3d2d25]/95 border border-[#e07a42] font-mono text-[10px] font-semibold text-[#ffb692] shadow-lg">
            {toastMessage}
          </div>
        )}
        {playState === 'stopped' && selectedEntity && (
          <div className="px-2 py-0.5 rounded bg-[#121318]/85 border border-[#2f3035] font-mono text-[10px] text-[#b4b3bc] tabular-nums">
            <span className="text-[#5cd6ed] mr-1.5">{selectedEntity.name}</span>
            <span>
              ({selectedEntity.transform.position[0].toFixed(1)},{' '}
              {selectedEntity.transform.position[1].toFixed(1)},{' '}
              {selectedEntity.transform.position[2].toFixed(1)})
            </span>
          </div>
        )}
      </div>

      {/* Drag-and-Drop Overlay */}
      {dragOver && (
        <div className="absolute inset-2 rounded-lg border-2 border-dashed border-[#5cd6ed] bg-[#004e5a]/35 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Upload className="w-8 h-8 text-[#5cd6ed]" />
          <div className="font-headline text-sm font-semibold text-white">
            Drop to Place in {activeScene.cameraMode} Scene
          </div>
          <div className="text-xs text-[#b4b3bc]">
            Supports Voksa Pixel .zip, paired spritesheet.png + .json, and .glb / .gltf
          </div>
        </div>
      )}
    </div>
  );
}

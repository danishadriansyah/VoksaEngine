import { create } from 'zustand';
import {
  cloneProject,
  executeSceneCommands,
  generateId,
  getActiveScene,
} from '../engine/commandDispatcher';
import { createStarterProject } from '../engine/projectFactory';
import {
  loadProjectFromIndexedDb,
  saveProjectToIndexedDb,
} from '../engine/projectSerializer';
import type { RuntimeUiSnapshot } from '../runtime/GameplayRuntime';
import type { PlayState, TileBrushConfig } from '../runtime/SceneViewportRuntime';
import type { SceneCommand, SceneCommandResult } from '../types/commands';
import type { EntityComponent } from '../types/components';
import type { CameraMode, GizmoMode, VoksaProject } from '../types/project';
import { useConsoleStore } from './useConsoleStore';

export type BottomDockTab =
  | 'assets'
  | 'tilemap'
  | 'timeline'
  | 'blueprint'
  | 'data'
  | 'audio'
  | 'library'
  | 'console';

const MAX_UNDO_HISTORY = 80;
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutosave(project: VoksaProject): void {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    void saveProjectToIndexedDb(project);
  }, 600);
}

interface EngineStoreState {
  project: VoksaProject;
  runtimeProject: VoksaProject | null;
  past: VoksaProject[];
  future: VoksaProject[];
  selectedEntityId: string | null;
  selectedEntityIds: string[];
  selectedAssetId: string | null;
  gizmoMode: GizmoMode;
  tileBrush: TileBrushConfig;
  playState: PlayState;
  runtimeUi: RuntimeUiSnapshot | null;
  hudPreviewInEditor: boolean;
  hudEditMode: boolean;
  debugColliders: boolean;
  showTouchControls: boolean;
  profilerOpen: boolean;
  replayStatus: { mode: 'idle' | 'recording' | 'playing'; frames: number };
  copiedComponent: EntityComponent | null;
  stepSignal: number;
  focusSignal: number;
  resetCameraSignal: number;
  burstPreviewSignal: { entityId: string; seq: number } | null;
  toastMessage: string | null;
  watchedSyncFiles: Array<{ assetId: string; filename: string }>;
  bottomTab: BottomDockTab;
  aiDrawerOpen: boolean;
  stats: { fps: number; entities: number; drawCalls: number; triangles?: number; frameMs?: number };
  fpsHistory: number[];

  executeCommands: (commands: SceneCommand[], logLabel?: string) => SceneCommandResult;
  undo: () => void;
  redo: () => void;
  duplicateEntity: (entityId: string) => void;
  selectEntity: (entityId: string | null, options?: { additive?: boolean }) => void;
  selectEntities: (entityIds: string[]) => void;
  selectAsset: (assetId: string | null) => void;
  setGizmoMode: (mode: GizmoMode) => void;
  setTileBrush: (patch: Partial<TileBrushConfig>) => void;
  setCameraMode: (mode: CameraMode) => void;
  setBottomTab: (tab: BottomDockTab) => void;
  setRuntimeUi: (ui: RuntimeUiSnapshot | null) => void;
  toggleHudPreview: () => void;
  toggleHudEditMode: () => void;
  toggleDebugColliders: () => void;
  toggleTouchControls: () => void;
  toggleProfiler: () => void;
  setReplayStatus: (status: { mode: 'idle' | 'recording' | 'playing'; frames: number }) => void;
  setCopiedComponent: (comp: EntityComponent | null) => void;
  toggleAiDrawer: () => void;
  setStats: (stats: { fps: number; entities: number; drawCalls: number; triangles?: number; frameMs?: number }) => void;
  triggerFocus: () => void;
  triggerResetCamera: () => void;
  triggerBurstPreview: (entityId: string) => void;
  showToast: (message: string) => void;
  setWatchedSyncFiles: (files: Array<{ assetId: string; filename: string }>) => void;

  play: () => void;
  pause: () => void;
  stop: () => void;
  step: () => void;

  loadProject: (project: VoksaProject, sourceLabel?: string) => void;
  resetStarterProject: () => void;
  hydrateFromAutosave: () => Promise<void>;
}

const initialProject = createStarterProject();

export const useEngineStore = create<EngineStoreState>((set, get) => ({
  project: initialProject,
  runtimeProject: null,
  past: [],
  future: [],
  selectedEntityId: 'ent_hero_sprite',
  selectedEntityIds: ['ent_hero_sprite'],
  selectedAssetId: null,
  gizmoMode: 'translate',
  tileBrush: {
    active: false,
    mode: 'paint',
    tileId: 1,
    layer: 0,
  },
  playState: 'stopped',
  runtimeUi: null,
  hudPreviewInEditor: false,
  hudEditMode: false,
  debugColliders: false,
  showTouchControls: false,
  profilerOpen: false,
  replayStatus: { mode: 'idle', frames: 0 },
  copiedComponent: null,
  stepSignal: 0,
  focusSignal: 0,
  resetCameraSignal: 0,
  burstPreviewSignal: null,
  toastMessage: null,
  watchedSyncFiles: [],
  bottomTab: 'assets',
  aiDrawerOpen: false,
  stats: { fps: 60, entities: 7, drawCalls: 0, triangles: 0, frameMs: 16.6 },
  fpsHistory: [60],

  executeCommands: (commands, logLabel) => {
    const state = get();
    const isLiveRuntime = state.playState !== 'stopped' && state.runtimeProject !== null;
    const baseProject = isLiveRuntime ? state.runtimeProject! : state.project;
    const result = executeSceneCommands(baseProject, commands);

    if (result.errors.length > 0) {
      for (const err of result.errors) {
        useConsoleStore.getState().log('warn', 'Dispatcher', err);
      }
    }

    if (!result.changed) {
      return result;
    }

    if (isLiveRuntime) {
      set((s) => ({
        runtimeProject: result.project,
        selectedEntityId:
          result.selectedEntityIdOverride !== undefined
            ? result.selectedEntityIdOverride
            : s.selectedEntityId,
      }));
    } else {
      const nextPast = [...state.past.slice(-(MAX_UNDO_HISTORY - 1)), state.project];
      set((s) => ({
        project: result.project,
        past: nextPast,
        future: [],
        selectedEntityId:
          result.selectedEntityIdOverride !== undefined
            ? result.selectedEntityIdOverride
            : s.selectedEntityId,
      }));
      scheduleAutosave(result.project);
    }

    if (logLabel) {
      useConsoleStore.getState().log('info', 'Scene', logLabel);
    }

    return result;
  },

  undo: () => {
    const state = get();
    if (state.playState !== 'stopped' || state.past.length === 0) return;
    const previous = state.past[state.past.length - 1];
    const nextPast = state.past.slice(0, -1);
    const activeScene = getActiveScene(previous);
    const keepSelection =
      state.selectedEntityId && activeScene.entities[state.selectedEntityId]
        ? state.selectedEntityId
        : null;

    set({
      project: previous,
      past: nextPast,
      future: [state.project, ...state.future.slice(0, MAX_UNDO_HISTORY - 1)],
      selectedEntityId: keepSelection,
    });
    scheduleAutosave(previous);
    useConsoleStore.getState().log('info', 'History', 'Undo applied.');
    get().showToast('Undo');
  },

  redo: () => {
    const state = get();
    if (state.playState !== 'stopped' || state.future.length === 0) return;
    const nextProj = state.future[0];
    const nextFuture = state.future.slice(1);
    const activeScene = getActiveScene(nextProj);
    const keepSelection =
      state.selectedEntityId && activeScene.entities[state.selectedEntityId]
        ? state.selectedEntityId
        : null;

    set({
      project: nextProj,
      past: [...state.past, state.project],
      future: nextFuture,
      selectedEntityId: keepSelection,
    });
    scheduleAutosave(nextProj);
    useConsoleStore.getState().log('info', 'History', 'Redo applied.');
    get().showToast('Redo');
  },

  duplicateEntity: (entityId) => {
    const state = get();
    if (state.playState !== 'stopped') return;
    const scene = getActiveScene(state.project);
    const src = scene.entities[entityId];
    if (!src) return;
    const clonedComps = JSON.parse(JSON.stringify(src.components)).map(
      (c: Record<string, unknown>) => ({ ...c, id: generateId('cmp') })
    );
    state.executeCommands(
      [
        {
          type: 'CREATE_ENTITY',
          name: `${src.name} Copy`,
          parentId: src.parentId,
          transform: {
            position: [
              Math.round((src.transform.position[0] + 0.75) * 1000) / 1000,
              src.transform.position[1],
              src.transform.position[2],
            ],
            rotation: [...src.transform.rotation],
            scale: [...src.transform.scale],
          },
          components: clonedComps,
        },
      ],
      `Duplicated "${src.name}".`
    );
    get().showToast(`Duplicated ${src.name}`);
  },

  selectEntity: (entityId, options) =>
    set((s) => {
      if (!entityId) {
        return { selectedEntityId: null, selectedEntityIds: [], selectedAssetId: null };
      }
      if (options?.additive) {
        const exists = s.selectedEntityIds.includes(entityId);
        const nextIds = exists
          ? s.selectedEntityIds.filter((id) => id !== entityId)
          : [...s.selectedEntityIds, entityId];
        return {
          selectedEntityIds: nextIds,
          selectedEntityId: nextIds[nextIds.length - 1] ?? null,
          selectedAssetId: null,
        };
      }
      return {
        selectedEntityId: entityId,
        selectedEntityIds: [entityId],
        selectedAssetId: null,
      };
    }),

  selectEntities: (entityIds) =>
    set({
      selectedEntityIds: [...entityIds],
      selectedEntityId: entityIds[entityIds.length - 1] ?? null,
      selectedAssetId: null,
    }),

  selectAsset: (assetId) =>
    set({ selectedAssetId: assetId, selectedEntityId: null, selectedEntityIds: [] }),

  setGizmoMode: (mode) =>
    set((s) => ({
      gizmoMode: mode,
      tileBrush: s.tileBrush.active ? { ...s.tileBrush, active: false } : s.tileBrush,
    })),

  setTileBrush: (patch) =>
    set((s) => ({
      tileBrush: { ...s.tileBrush, ...patch },
    })),

  setCameraMode: (mode) => {
    get().executeCommands(
      [{ type: 'UPDATE_SCENE', patch: { cameraMode: mode } }],
      `Switched viewport camera mode to ${mode}.`
    );
  },

  setBottomTab: (tab) => set({ bottomTab: tab }),

  setRuntimeUi: (ui) => set({ runtimeUi: ui }),

  toggleHudPreview: () => set((s) => ({ hudPreviewInEditor: !s.hudPreviewInEditor })),

  toggleHudEditMode: () =>
    set((s) => ({
      hudEditMode: !s.hudEditMode,
      hudPreviewInEditor: !s.hudEditMode ? true : s.hudPreviewInEditor,
    })),

  toggleDebugColliders: () =>
    set((s) => ({ debugColliders: !s.debugColliders })),

  toggleTouchControls: () =>
    set((s) => ({ showTouchControls: !s.showTouchControls })),

  toggleProfiler: () => set((s) => ({ profilerOpen: !s.profilerOpen })),

  setReplayStatus: (replayStatus) => set({ replayStatus }),

  setCopiedComponent: (comp) =>
    set({
      copiedComponent: comp
        ? (JSON.parse(JSON.stringify(comp)) as EntityComponent)
        : null,
    }),

  toggleAiDrawer: () => set((s) => ({ aiDrawerOpen: !s.aiDrawerOpen })),

  setStats: (stats) =>
    set((s) => ({
      stats,
      fpsHistory: [...s.fpsHistory.slice(-31), stats.fps],
    })),

  triggerFocus: () => set((s) => ({ focusSignal: s.focusSignal + 1 })),

  triggerResetCamera: () =>
    set((s) => ({ resetCameraSignal: s.resetCameraSignal + 1 })),

  triggerBurstPreview: (entityId) =>
    set((s) => ({
      burstPreviewSignal: {
        entityId,
        seq: (s.burstPreviewSignal?.seq ?? 0) + 1,
      },
    })),

  showToast: (message) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage: message });
    toastTimer = setTimeout(() => {
      set({ toastMessage: null });
    }, 2400);
  },

  setWatchedSyncFiles: (watchedSyncFiles) => set({ watchedSyncFiles }),

  play: () => {
    const state = get();
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (state.playState === 'playing') return;
    if (state.playState === 'paused') {
      set({ playState: 'playing' });
      useConsoleStore.getState().log('info', 'Runtime', 'Resumed Play Mode.');
      return;
    }
    const cloned = cloneProject(state.project);
    set((s) => ({
      runtimeProject: cloned,
      playState: 'playing',
      runtimeUi: null,
      hudEditMode: false,
      tileBrush: { ...s.tileBrush, active: false },
    }));
    useConsoleStore
      .getState()
      .log('info', 'Runtime', 'Entered isolated Play Mode — use WASD/Arrows, Space to jump, J to attack, E to talk.');
  },

  pause: () => {
    const state = get();
    if (state.playState === 'playing') {
      set({ playState: 'paused' });
      useConsoleStore.getState().log('info', 'Runtime', 'Paused Play Mode.');
    } else if (state.playState === 'paused') {
      set({ playState: 'playing' });
      useConsoleStore.getState().log('info', 'Runtime', 'Resumed Play Mode.');
    }
  },

  stop: () => {
    const state = get();
    if (state.playState === 'stopped') return;
    set({
      runtimeProject: null,
      runtimeUi: null,
      playState: 'stopped',
    });
    useConsoleStore
      .getState()
      .log('info', 'Runtime', 'Stopped Play Mode — restored exact pre-play scene.');
  },

  step: () => {
    const state = get();
    if (state.playState === 'stopped') {
      const cloned = cloneProject(state.project);
      set({
        runtimeProject: cloned,
        playState: 'paused',
        stepSignal: state.stepSignal + 1,
      });
      useConsoleStore.getState().log('info', 'Runtime', 'Stepped 1 frame (paused).');
      return;
    }
    set({
      playState: 'paused',
      stepSignal: state.stepSignal + 1,
    });
  },

  loadProject: (project, sourceLabel = 'Project loaded') => {
    const activeScene = getActiveScene(project);
    const firstId = activeScene.rootIds[0] ?? null;
    set({
      project,
      runtimeProject: null,
      past: [],
      future: [],
      playState: 'stopped',
      selectedEntityId: firstId,
    });
    scheduleAutosave(project);
    useConsoleStore.getState().log('info', 'Project', `${sourceLabel}: "${project.name}".`);
  },

  resetStarterProject: () => {
    const fresh = createStarterProject();
    get().loadProject(fresh, 'Reset to Forge Sanctum Demo');
  },

  hydrateFromAutosave: async () => {
    const saved = await loadProjectFromIndexedDb();
    if (saved) {
      const activeScene = getActiveScene(saved);
      set({
        project: saved,
        selectedEntityId: activeScene.rootIds[0] ?? null,
      });
      useConsoleStore
        .getState()
        .log('info', 'Storage', `Restored IndexedDB autosave "${saved.name}".`);
    }
  },
}));

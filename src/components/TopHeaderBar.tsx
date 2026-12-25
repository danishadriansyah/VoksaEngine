import {
  Box,
  Download,
  FilePlus2,
  FolderOpen,
  HelpCircle,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  StepForward,
  Undo2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { getActiveScene } from '../engine/commandDispatcher';
import { APP_RELEASE_LABEL, APP_VERSION } from '../engine/version';
import {
  deserializeProject,
  downloadProjectFile,
} from '../engine/projectSerializer';
import { useAIStore } from '../store/useAIStore';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';
import type { CameraMode } from '../types/project';

const CAMERA_MODES: CameraMode[] = ['2D', '2.5D', '3D'];

interface TopHeaderBarProps {
  onOpenExport: () => void;
  onOpenTemplates: () => void;
}

export function TopHeaderBar({
  onOpenExport,
  onOpenTemplates,
}: TopHeaderBarProps) {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const canUndo = useEngineStore((s) => s.past.length > 0 && s.playState === 'stopped');
  const canRedo = useEngineStore((s) => s.future.length > 0 && s.playState === 'stopped');
  const playState = useEngineStore((s) => s.playState);
  const aiDrawerOpen = useEngineStore((s) => s.aiDrawerOpen);
  const mcpStatus = useAIStore((s) => s.mcpStatus);
  const setSettingsModalOpen = useAIStore((s) => s.setSettingsModalOpen);

  const executeCommands = useEngineStore((s) => s.executeCommands);
  const undo = useEngineStore((s) => s.undo);
  const redo = useEngineStore((s) => s.redo);
  const play = useEngineStore((s) => s.play);
  const pause = useEngineStore((s) => s.pause);
  const stop = useEngineStore((s) => s.stop);
  const step = useEngineStore((s) => s.step);
  const setCameraMode = useEngineStore((s) => s.setCameraMode);
  const toggleAiDrawer = useEngineStore((s) => s.toggleAiDrawer);
  const loadProject = useEngineStore((s) => s.loadProject);
  const resetStarterProject = useEngineStore((s) => s.resetStarterProject);
  const showToast = useEngineStore((s) => s.showToast);

  const log = useConsoleStore((s) => s.log);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(project.name);
  const [helpOpen, setHelpOpen] = useState(false);

  const activeScene = getActiveScene(project);
  const isPlaying = playState === 'playing';
  const isPaused = playState === 'paused';
  const isRuntimeActive = playState !== 'stopped';

  const commitProjectName = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== project.name) {
      executeCommands(
        [{ type: 'UPDATE_PROJECT_SETTINGS', name: trimmed }],
        `Renamed project to "${trimmed}".`
      );
    } else {
      setDraftName(project.name);
    }
  };

  const handleCreateScene = () => {
    const idx = project.scenes.length + 1;
    executeCommands(
      [
        {
          type: 'CREATE_SCENE',
          name: `Scene ${idx}`,
          cameraMode: activeScene.cameraMode,
        },
      ],
      `Created Scene ${idx}.`
    );
  };

  const handleSaveJson = () => {
    const baseProj = useEngineStore.getState().project;
    const filename = downloadProjectFile(baseProj);
    log('info', 'Storage', `Saved project file "${filename}".`);
    showToast(`Saved ${filename}`);
  };

  const handleLoadJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = deserializeProject(text);
      loadProject(parsed, `Loaded ${file.name}`);
    } catch (err) {
      log(
        'error',
        'Storage',
        `Failed to load project: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  return (
    <header className="h-11 bg-[#1e1f24] border-b border-[#2f3035] px-2.5 flex items-center justify-between gap-2 shrink-0">
      {/* Left: Brand + Project Name + Scene Switcher */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 pr-2 border-r border-[#2f3035]">
          <div className="w-6 h-6 rounded bg-[#e07a42] text-[#1a0a00] flex items-center justify-center shadow-sm">
            <Box className="w-3.5 h-3.5 stroke-[2.5]" />
          </div>
          <span className="font-headline font-bold tracking-wider text-xs text-[#e3e2e8] whitespace-nowrap">
            VOKSA <span className="text-[#e07a42]">ENGINE</span>
          </span>
          <span
            title={APP_RELEASE_LABEL}
            className="px-1.5 py-0.5 rounded bg-[#121318] border border-[#2f3035] font-mono text-[9px] text-[#5cd6ed]"
          >
            v{APP_VERSION}
          </span>
        </div>

        {editingName ? (
          <input
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitProjectName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitProjectName();
              if (e.key === 'Escape') {
                setDraftName(project.name);
                setEditingName(false);
              }
            }}
            className="bg-[#0d0e13] border border-[#e07a42] rounded px-2 py-0.5 text-xs text-[#e3e2e8] w-40 outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(project.name);
              setEditingName(true);
            }}
            title="Click to rename project"
            className="text-xs font-medium text-[#e3e2e8] hover:text-[#ffb692] truncate max-w-[160px] px-1.5 py-0.5 rounded hover:bg-[#292a2f] transition-colors"
          >
            {project.name}
          </button>
        )}

        {/* Scene Switcher */}
        <div className="flex items-center gap-1 pl-2 border-l border-[#2f3035]">
          <select
            value={activeScene.id}
            onChange={(e) =>
              executeCommands([{ type: 'SWITCH_SCENE', sceneId: e.target.value }])
            }
            disabled={isRuntimeActive}
            className="bg-[#0d0e13] border border-[#2f3035] hover:border-[#3f4149] rounded px-2 py-1 text-[11px] text-[#e3e2e8] outline-none disabled:opacity-50"
          >
            {project.scenes.map((scene) => (
              <option key={scene.id} value={scene.id}>
                {scene.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleCreateScene}
            disabled={isRuntimeActive}
            title="New Scene"
            className="p-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#2f3035] text-[#b4b3bc] hover:text-[#e3e2e8] disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Undo / Redo */}
        <div className="hidden xl:flex items-center gap-0.5 pl-2 border-l border-[#2f3035]">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded hover:bg-[#292a2f] text-[#b4b3bc] hover:text-[#e3e2e8] disabled:opacity-30"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded hover:bg-[#292a2f] text-[#b4b3bc] hover:text-[#e3e2e8] disabled:opacity-30"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center: Play / Pause / Step Transport */}
      <div className="flex items-center gap-1 bg-[#121318] border border-[#2f3035] rounded-md p-0.5">
        {!isRuntimeActive ? (
          <button
            type="button"
            onClick={play}
            title="Play Scene (Isolated Runtime)"
            className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stop}
            title="Stop Play Mode & Restore Scene"
            className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold bg-[#f87171] hover:bg-[#fca5a5] text-[#1a0a00] transition-colors cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Stop</span>
          </button>
        )}

        <button
          type="button"
          onClick={pause}
          disabled={!isRuntimeActive}
          title={isPaused ? 'Resume' : 'Pause'}
          className={`p-1.5 rounded transition-colors ${
            isPaused
              ? 'bg-[#fbbf24] text-[#1a0a00]'
              : 'text-[#b4b3bc] hover:bg-[#292a2f] hover:text-[#e3e2e8] disabled:opacity-35'
          }`}
        >
          <Pause className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={step}
          disabled={isPlaying}
          title="Step 1 Frame"
          className="p-1.5 rounded text-[#b4b3bc] hover:bg-[#292a2f] hover:text-[#e3e2e8] disabled:opacity-35"
        >
          <StepForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right: 2D/2.5D/3D Toggle + Save/Load + AI + Export */}
      <div className="flex items-center gap-1.5">
        <div
          className="flex items-center bg-[#121318] border border-[#2f3035] rounded p-0.5"
          title="Viewport Camera Mode"
        >
          {CAMERA_MODES.map((mode) => {
            const active = activeScene.cameraMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setCameraMode(mode)}
                className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3d2d25] text-[#ffb692] border border-[#e07a42]/60'
                    : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
                }`}
              >
                {mode}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 pl-1.5 border-l border-[#2f3035]">
          <button
            type="button"
            onClick={onOpenTemplates}
            title="New Project from Genre Template (2.5D / Top-Down / 3D / Blank)"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-[#292a2f] hover:bg-[#34343a] border border-[#2f3035] text-[#ffb692] cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">New</span>
          </button>

          <button
            type="button"
            onClick={handleSaveJson}
            title="Save Project (.voksa.json)"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-[#292a2f] hover:bg-[#34343a] border border-[#2f3035] text-[#e3e2e8] cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#b4b3bc]" />
            <span className="hidden lg:inline">Save</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Load Project (.voksa.json)"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-[#292a2f] hover:bg-[#34343a] border border-[#2f3035] text-[#e3e2e8] cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#b4b3bc]" />
            <span className="hidden lg:inline">Load</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.voksa.json"
            onChange={handleLoadJson}
            className="hidden"
          />

          <button
            type="button"
            onClick={resetStarterProject}
            title="Reset to Forge Sanctum Demo"
            className="p-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#2f3035] text-[#b4b3bc] hover:text-[#e3e2e8] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setHelpOpen((v) => !v)}
              title="Keyboard Shortcuts"
              className="p-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#2f3035] text-[#b4b3bc] hover:text-[#e3e2e8] cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
            {helpOpen && (
              <div className="absolute right-0 top-9 z-50 w-64 bg-[#1a1b20] border border-[#3f4149] rounded-md shadow-2xl p-2.5 text-[11px] space-y-1.5">
                <div className="font-headline text-[10px] font-bold uppercase tracking-wider text-[#ffb692] border-b border-[#2f3035] pb-1">
                  Studio Shortcuts
                </div>
                {(
                  [
                    ['Q / W / E / R', 'Orbit / Move / Rotate / Scale'],
                    ['B / Esc', 'Toggle / Exit Tile Brush'],
                    ['F', 'Focus Selected Entity'],
                    ['Ctrl + D', 'Duplicate Selected Entity'],
                    ['Ctrl + Z / Y', 'Undo / Redo'],
                    ['Delete', 'Delete Selected Entity'],
                    ['WASD / Space / J / E', 'Play Mode Controls'],
                  ] as const
                ).map(([k, desc]) => (
                  <div key={k} className="flex items-center justify-between gap-2">
                    <kbd className="px-1.5 py-0.5 rounded bg-[#0d0e13] border border-[#2f3035] font-mono text-[10px] text-[#5cd6ed]">
                      {k}
                    </kbd>
                    <span className="text-[#b4b3bc] text-right">{desc}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          title="AI Copilot & MCP Bridge Settings"
          className="hidden lg:flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-[#292a2f] hover:bg-[#34343a] border border-[#2f3035] text-[#b4b3bc] hover:text-[#e3e2e8] cursor-pointer"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              mcpStatus === 'connected' ? 'bg-[#4ade80]' : 'bg-[#5cd6ed]'
            }`}
          />
          <span>AI Settings</span>
        </button>

        <button
          type="button"
          onClick={toggleAiDrawer}
          title="Toggle AI Scene Copilot Panel"
          className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition-colors cursor-pointer ${
            aiDrawerOpen
              ? 'bg-[#004e5a] border-[#5cd6ed] text-[#5cd6ed]'
              : 'bg-[#292a2f] hover:bg-[#34343a] border-[#2f3035] text-[#b4b3bc] hover:text-[#e3e2e8]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Copilot</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          title="One-Click Standalone HTML5 Game Export (.zip)"
          className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Game</span>
        </button>
      </div>
    </header>
  );
}

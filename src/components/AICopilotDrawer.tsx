import { Copy, Sparkles, Terminal, X } from 'lucide-react';
import { useState } from 'react';
import { getActiveScene } from '../engine/commandDispatcher';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';

export function AICopilotDrawer() {
  const aiDrawerOpen = useEngineStore((s) => s.aiDrawerOpen);
  const toggleAiDrawer = useEngineStore((s) => s.toggleAiDrawer);
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const executeCommands = useEngineStore((s) => s.executeCommands);
  const log = useConsoleStore((s) => s.log);

  const [commandJson, setCommandJson] = useState(
    JSON.stringify(
      [
        {
          type: 'CREATE_ENTITY',
          name: 'Torch Light',
          preset: 'pointLight',
          transform: { position: [2, 2.2, 1] },
        },
      ],
      null,
      2
    )
  );

  if (!aiDrawerOpen) return null;

  const activeScene = getActiveScene(project);

  const handleCopySceneState = () => {
    const summary = {
      projectName: project.name,
      activeScene: {
        id: activeScene.id,
        name: activeScene.name,
        cameraMode: activeScene.cameraMode,
        entityCount: Object.keys(activeScene.entities).length,
        entities: Object.values(activeScene.entities).map((e) => ({
          id: e.id,
          name: e.name,
          parentId: e.parentId,
          transform: e.transform,
          components: e.components.map((c) => c.type),
        })),
      },
      assets: Object.values(project.assets).map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind,
      })),
    };
    void navigator.clipboard?.writeText(JSON.stringify(summary, null, 2));
    log('info', 'AI Bridge', 'Copied get_scene_state JSON summary to clipboard.');
  };

  const handleRunCommandBatch = () => {
    try {
      const parsed = JSON.parse(commandJson);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const result = executeCommands(
        list,
        `Executed ${list.length} SceneCommand(s) via Command Console.`
      );
      if (!result.changed && result.errors.length === 0) {
        log('warn', 'AI Bridge', 'Command batch produced no changes.');
      }
    } catch (err) {
      log(
        'error',
        'AI Bridge',
        `Invalid command JSON: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  return (
    <aside className="w-76 bg-[#1a1b20] border-l border-[#2f3035] flex flex-col shrink-0 min-h-0">
      <div className="h-8 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#5cd6ed]" />
          <span className="font-headline text-[11px] font-semibold uppercase tracking-wider text-[#5cd6ed]">
            AI Scene Copilot
          </span>
        </div>
        <button
          type="button"
          onClick={toggleAiDrawer}
          className="p-0.5 rounded hover:bg-[#292a2f] text-[#b4b3bc] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
        <div className="rounded-md bg-[#004e5a]/30 border border-[#5cd6ed]/40 p-2.5 space-y-1">
          <div className="font-headline text-[11px] font-semibold text-[#5cd6ed]">
            Dual-Mode Architecture (Phase 4)
          </div>
          <p className="text-[11px] text-[#b4b3bc] leading-relaxed">
            In-App Gemini API & Cloudflare Worker MCP Bridge (`get_scene_state` +{' '}
            `execute_scene_commands`) plug directly into this centralized Undo-safe dispatcher.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopySceneState}
          className="w-full py-1.5 px-2.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[#e3e2e8] text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5 text-[#5cd6ed]" />
          <span>Copy `get_scene_state` JSON</span>
        </button>

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#b4b3bc]">
            <Terminal className="w-3.5 h-3.5 text-[#e07a42]" />
            <span>Test `execute_scene_commands` Batch</span>
          </div>
          <textarea
            rows={10}
            value={commandJson}
            onChange={(e) => setCommandJson(e.target.value)}
            className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#5cd6ed] rounded p-2 font-mono text-[10px] text-[#e3e2e8] outline-none resize-y"
          />
          <button
            type="button"
            onClick={handleRunCommandBatch}
            className="w-full py-1.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs transition-colors cursor-pointer"
          >
            Execute Command Batch (Undoable)
          </button>
        </div>
      </div>
    </aside>
  );
}

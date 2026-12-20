import {
  ChevronDown,
  ChevronRight,
  Copy,
  Send,
  Settings,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  GeminiRateLimitError,
  generateSceneCommandsWithGemini,
} from '../engine/geminiSceneClient';
import { buildSceneStateSnapshot } from '../engine/sceneSnapshot';
import { useAIStore } from '../store/useAIStore';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';
import { resolveEffectiveModel } from '../types/ai';

const QUICK_PROMPTS = [
  'Add 3 glowing Forge Brazier torches with flickering point lights along the platforms',
  'Paint a floating copper bridge from x=-3 to x=1 at y=2 on the Sanctum Tilemap',
  'Enable eerie blue atmospheric fog and add an ambient rain particle emitter',
  'Create a Guard NPC shrine at x=4 with a new branching dialogue asset',
];

export function AICopilotDrawer() {
  const aiDrawerOpen = useEngineStore((s) => s.aiDrawerOpen);
  const toggleAiDrawer = useEngineStore((s) => s.toggleAiDrawer);
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const settings = useAIStore((s) => s.settings);
  const mcpStatus = useAIStore((s) => s.mcpStatus);
  const isGenerating = useAIStore((s) => s.isGenerating);
  const history = useAIStore((s) => s.history);
  const setGenerating = useAIStore((s) => s.setGenerating);
  const addHistoryEntry = useAIStore((s) => s.addHistoryEntry);
  const setSettingsModalOpen = useAIStore((s) => s.setSettingsModalOpen);

  const log = useConsoleStore((s) => s.log);

  const [prompt, setPrompt] = useState('');
  const [devConsoleOpen, setDevConsoleOpen] = useState(false);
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

  const handleCopySceneState = () => {
    const summary = buildSceneStateSnapshot(project);
    void navigator.clipboard?.writeText(JSON.stringify(summary, null, 2));
    log('info', 'AI Bridge', 'Copied get_scene_state JSON snapshot to clipboard.');
  };

  const handleSendPrompt = async (promptOverride?: string) => {
    const text = (promptOverride ?? prompt).trim();
    if (!text || isGenerating) return;

    if (settings.mode === 'mcp') {
      setSettingsModalOpen(true);
      return;
    }

    if (!settings.apiKey.trim()) {
      setSettingsModalOpen(true);
      log('warn', 'AI Copilot', 'Add your Gemini API key in AI Settings first.');
      return;
    }

    setGenerating(true);
    try {
      const snapshot = buildSceneStateSnapshot(useEngineStore.getState().project);
      const gen = await generateSceneCommandsWithGemini(text, snapshot, settings);
      const exec = executeCommands(gen.commands, `AI: ${gen.summary}`);

      addHistoryEntry({
        id: `ai_${Date.now()}`,
        timestamp: new Date().toTimeString().slice(0, 8),
        source: 'gemini',
        prompt: text,
        summary: gen.summary,
        commands: gen.commands,
        status: exec.changed ? 'success' : 'noop',
        errorMessage: exec.errors.join('; ') || undefined,
      });

      if (!promptOverride) setPrompt('');
    } catch (err) {
      const isRate = err instanceof GeminiRateLimitError;
      const msg = err instanceof Error ? err.message : String(err);
      log('error', 'AI Copilot', msg);
      addHistoryEntry({
        id: `ai_${Date.now()}`,
        timestamp: new Date().toTimeString().slice(0, 8),
        source: 'gemini',
        prompt: text,
        summary: isRate ? `Rate limited (${err.retryAfterSeconds}s)` : 'Failed',
        commands: [],
        status: isRate ? 'rate_limited' : 'error',
        errorMessage: msg,
      });
    } finally {
      setGenerating(false);
    }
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
    <aside className="w-80 bg-[#1a1b20] border-l border-[#2f3035] flex flex-col shrink-0 min-h-0">
      {/* Header */}
      <div className="h-8 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#5cd6ed]" />
          <span className="font-headline text-[11px] font-semibold uppercase tracking-wider text-[#5cd6ed]">
            AI Scene Copilot
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            title="AI & MCP Settings"
            className="p-1 rounded hover:bg-[#292a2f] text-[#b4b3bc] hover:text-[#e3e2e8] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleAiDrawer}
            className="p-1 rounded hover:bg-[#292a2f] text-[#b4b3bc] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Mode Banner */}
      <div className="px-3 py-2 bg-[#121318] border-b border-[#2f3035] flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              settings.mode === 'mcp'
                ? mcpStatus === 'connected'
                  ? 'bg-[#4ade80]'
                  : 'bg-[#fbbf24]'
                : settings.apiKey
                  ? 'bg-[#4ade80]'
                  : 'bg-[#76767d]'
            }`}
          />
          <span className="font-mono text-[10px] text-[#b4b3bc] truncate">
            {settings.mode === 'mcp'
              ? `MCP Bridge (${mcpStatus})`
              : resolveEffectiveModel(settings)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          className="text-[10px] text-[#5cd6ed] hover:underline shrink-0 cursor-pointer"
        >
          Configure
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-xs">
        {settings.mode === 'gemini' ? (
          <>
            {/* Quick Prompt Chips */}
            <div className="space-y-1">
              <div className="text-[10px] font-headline uppercase tracking-wider text-[#76767d]">
                Quick Level Prompts
              </div>
              <div className="flex flex-col gap-1">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void handleSendPrompt(chip)}
                    className="text-left px-2 py-1.5 rounded bg-[#121318] hover:bg-[#292a2f] border border-[#2f3035] hover:border-[#e07a42]/60 text-[10px] text-[#b4b3bc] hover:text-[#e3e2e8] transition-colors cursor-pointer disabled:opacity-40"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Prompt Box */}
            <div className="space-y-1.5">
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleSendPrompt();
                  }
                }}
                placeholder="Describe what to build (e.g. 'Add a boss platform on the right with red torches and an explosion trigger')..."
                className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#e07a42] rounded p-2 text-xs text-[#e3e2e8] outline-none resize-none"
              />
              <button
                type="button"
                disabled={isGenerating || !prompt.trim()}
                onClick={() => void handleSendPrompt()}
                className="w-full py-1.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isGenerating ? 'Generating Scene...' : 'Run AI Copilot (Ctrl+Enter)'}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="rounded-md bg-[#004e5a]/30 border border-[#5cd6ed]/40 p-2.5 space-y-2">
            <div className="font-headline text-[11px] font-semibold text-[#5cd6ed]">
              Cloud MCP Bridge Active
            </div>
            <p className="text-[11px] text-[#b4b3bc] leading-relaxed">
              Prompt from <strong>Gemini Web Developer Mode</strong> using your custom
              MCP app (`get_scene_state` + `execute_scene_commands`). Incoming commands
              apply live with full Undo/Redo support.
            </p>
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="w-full py-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[11px] text-[#5cd6ed] cursor-pointer"
            >
              Open MCP Bridge Setup
            </button>
          </div>
        )}

        {/* History Feed */}
        {history.length > 0 && (
          <div className="space-y-1.5 border-t border-[#2f3035] pt-2.5">
            <div className="text-[10px] font-headline uppercase tracking-wider text-[#76767d]">
              Recent AI Actions ({history.length})
            </div>
            {history.map((item) => (
              <div
                key={item.id}
                className="bg-[#121318] border border-[#2f3035] rounded p-2 space-y-0.5"
              >
                <div className="flex items-center justify-between font-mono text-[9px]">
                  <span className="uppercase text-[#5cd6ed]">{item.source}</span>
                  <span
                    className={
                      item.status === 'success'
                        ? 'text-[#4ade80]'
                        : item.status === 'error'
                          ? 'text-[#f87171]'
                          : 'text-[#fbbf24]'
                    }
                  >
                    {item.status} · {item.commands.length} cmds
                  </span>
                </div>
                <div className="text-[11px] text-[#e3e2e8] font-medium">
                  {item.summary}
                </div>
                {item.errorMessage && (
                  <div className="text-[10px] text-[#f87171] break-words">
                    {item.errorMessage}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Collapsible Raw JSON Command Tester */}
        <div className="border-t border-[#2f3035] pt-2 space-y-1.5">
          <button
            type="button"
            onClick={() => setDevConsoleOpen((v) => !v)}
            className="w-full flex items-center justify-between text-[11px] text-[#76767d] hover:text-[#e3e2e8] cursor-pointer"
          >
            <span className="flex items-center gap-1">
              <Terminal className="w-3 h-3 text-[#e07a42]" />
              <span>Raw Command JSON / Snapshot</span>
            </span>
            {devConsoleOpen ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {devConsoleOpen && (
            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                onClick={handleCopySceneState}
                className="w-full py-1 px-2 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[10px] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3 text-[#5cd6ed]" />
                <span>Copy `get_scene_state` JSON</span>
              </button>
              <textarea
                rows={7}
                value={commandJson}
                onChange={(e) => setCommandJson(e.target.value)}
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded p-1.5 font-mono text-[10px] text-[#e3e2e8] outline-none resize-y"
              />
              <button
                type="button"
                onClick={handleRunCommandBatch}
                className="w-full py-1 rounded bg-[#292a2f] hover:bg-[#e07a42] text-[#e3e2e8] hover:text-[#1a0a00] font-semibold text-[11px] cursor-pointer"
              >
                Execute Raw Batch
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

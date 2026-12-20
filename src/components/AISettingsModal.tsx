import {
  Check,
  Cloud,
  Copy,
  KeyRound,
  Plug,
  PlugZap,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { testGeminiConnection } from '../engine/geminiSceneClient';
import { mcpSceneBridge } from '../engine/mcpSceneBridge';
import { useAIStore } from '../store/useAIStore';
import {
  GEMINI_MODEL_PRESETS,
  buildMcpHttpEndpointUrl,
  maskUrlSecrets,
  type ThinkingLevel,
} from '../types/ai';

export function AISettingsModal() {
  const open = useAIStore((s) => s.settingsModalOpen);
  const setOpen = useAIStore((s) => s.setSettingsModalOpen);
  const settings = useAIStore((s) => s.settings);
  const updateSettings = useAIStore((s) => s.updateSettings);
  const mcpStatus = useAIStore((s) => s.mcpStatus);
  const mcpDetail = useAIStore((s) => s.mcpDetail);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  const mcpEndpoint = buildMcpHttpEndpointUrl(
    settings.mcpWsUrl,
    settings.mcpAuthToken,
    settings.mcpSessionId
  );

  const handleTestGemini = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiConnection(settings);
    setTestResult(res);
    setTesting(false);
  };

  const handleCopyMcpUrl = () => {
    if (!mcpEndpoint) return;
    void navigator.clipboard?.writeText(mcpEndpoint);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#1a1b20] border border-[#3f4149] rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="h-10 px-3.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#5cd6ed]" />
            <span className="font-headline text-xs font-bold uppercase tracking-wider text-[#e3e2e8]">
              AI Scene Copilot Settings
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-[#292a2f] text-[#b4b3bc] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="p-3 bg-[#121318] border-b border-[#2f3035] grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => updateSettings({ mode: 'gemini' })}
            className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
              settings.mode === 'gemini'
                ? 'bg-[#3d2d25] border-[#e07a42] text-white'
                : 'bg-[#1a1b20] border-[#2f3035] text-[#b4b3bc] hover:border-[#3f4149]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <KeyRound className="w-3.5 h-3.5 text-[#ffb692]" />
              <span>Mode A: In-App Gemini API</span>
            </div>
            <div className="text-[10px] opacity-75 mt-0.5">
              Direct browser calls · Google AI Studio key
            </div>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ mode: 'mcp' })}
            className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
              settings.mode === 'mcp'
                ? 'bg-[#004e5a] border-[#5cd6ed] text-white'
                : 'bg-[#1a1b20] border-[#2f3035] text-[#b4b3bc] hover:border-[#3f4149]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Cloud className="w-3.5 h-3.5 text-[#5cd6ed]" />
              <span>Mode B: Cloud MCP Bridge</span>
            </div>
            <div className="text-[10px] opacity-75 mt-0.5">
              Private Cloudflare Worker · Gemini Web Dev Mode
            </div>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 text-xs">
          {settings.mode === 'gemini' ? (
            <>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">
                  Google AI Studio API Key (stored locally in your browser)
                </span>
                <input
                  type="password"
                  value={settings.apiKey}
                  onChange={(e) => updateSettings({ apiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#e07a42] rounded px-2.5 py-1.5 font-mono text-xs text-[#e3e2e8] outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Model Preset</span>
                  <select
                    value={settings.modelPreset}
                    onChange={(e) => updateSettings({ modelPreset: e.target.value })}
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1.5 text-xs"
                  >
                    {GEMINI_MODEL_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Thinking Level</span>
                  <select
                    value={settings.thinkingLevel}
                    onChange={(e) =>
                      updateSettings({
                        thinkingLevel: e.target.value as ThinkingLevel,
                      })
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1.5 text-xs"
                  >
                    <option value="low">Low (Fastest)</option>
                    <option value="medium">Medium (Balanced)</option>
                    <option value="high">High (Deep Level Design)</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">
                  Custom Model ID (optional override)
                </span>
                <input
                  value={settings.customModelId}
                  onChange={(e) => updateSettings({ customModelId: e.target.value })}
                  placeholder="e.g. gemini-2.5-flash"
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2.5 py-1.5 font-mono text-xs"
                />
              </label>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={handleTestGemini}
                  disabled={testing}
                  className="px-3 py-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-xs font-medium text-[#e3e2e8] cursor-pointer disabled:opacity-50"
                >
                  {testing ? 'Testing...' : 'Test Connection'}
                </button>
                {testResult && (
                  <span
                    className={`font-mono text-[11px] ${
                      testResult.ok ? 'text-[#4ade80]' : 'text-[#f87171]'
                    }`}
                  >
                    {testResult.message}
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">
                  Cloudflare Worker URL (deployed from `cf-worker/`)
                </span>
                <input
                  value={settings.mcpWsUrl}
                  onChange={(e) => updateSettings({ mcpWsUrl: e.target.value })}
                  placeholder="https://voksa-engine-mcp-bridge.<subdomain>.workers.dev"
                  className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#5cd6ed] rounded px-2.5 py-1.5 font-mono text-xs outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">
                    Bridge Secret Token (`MCP_AUTH_TOKEN`)
                  </span>
                  <input
                    type="password"
                    value={settings.mcpAuthToken}
                    onChange={(e) => updateSettings({ mcpAuthToken: e.target.value })}
                    placeholder="Your Worker secret"
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Session ID</span>
                  <input
                    value={settings.mcpSessionId}
                    onChange={(e) => updateSettings({ mcpSessionId: e.target.value })}
                    placeholder="default"
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between bg-[#121318] border border-[#2f3035] rounded-md p-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        mcpStatus === 'connected'
                          ? 'bg-[#4ade80]'
                          : mcpStatus === 'connecting'
                            ? 'bg-[#fbbf24]'
                            : mcpStatus === 'error'
                              ? 'bg-[#f87171]'
                              : 'bg-[#76767d]'
                      }`}
                    />
                    <span className="capitalize">{mcpStatus}</span>
                  </div>
                  {mcpDetail && (
                    <div className="font-mono text-[10px] text-[#76767d] truncate max-w-[270px]">
                      {mcpDetail}
                    </div>
                  )}
                </div>

                {mcpStatus === 'connected' ? (
                  <button
                    type="button"
                    onClick={() => mcpSceneBridge.disconnect()}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#3d2022] hover:bg-[#f87171] text-[#f87171] hover:text-[#1a0a00] border border-[#f87171]/60 text-xs font-medium cursor-pointer"
                  >
                    <Plug className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => mcpSceneBridge.connect()}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#004e5a] hover:bg-[#5cd6ed] text-[#5cd6ed] hover:text-[#1a0a00] border border-[#5cd6ed]/60 text-xs font-medium cursor-pointer"
                  >
                    <PlugZap className="w-3.5 h-3.5" />
                    <span>Connect</span>
                  </button>
                )}
              </div>

              {mcpEndpoint && (
                <div className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">
                    Gemini Web Custom App MCP Endpoint URL
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      readOnly
                      value={maskUrlSecrets(mcpEndpoint)}
                      className="flex-1 bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-[10px] text-[#5cd6ed]"
                    />
                    <button
                      type="button"
                      onClick={handleCopyMcpUrl}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[11px] cursor-pointer"
                    >
                      {copiedUrl ? (
                        <Check className="w-3 h-3 text-[#4ade80]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#121318] border-t border-[#2f3035] flex justify-end">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-4 py-1.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

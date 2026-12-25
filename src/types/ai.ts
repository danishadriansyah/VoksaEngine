import type { SceneCommand } from './commands';
import type {
  CameraMode,
  HudConfig,
  PostProcessingConfig,
  Transform,
} from './project';

export type AIMode = 'gemini' | 'mcp';

export type ThinkingLevel = 'low' | 'medium' | 'high';

export type McpConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface AISettings {
  mode: AIMode;
  apiKey: string;
  modelPreset: string;
  customModelId: string;
  thinkingLevel: ThinkingLevel;
  mcpWsUrl: string;
  mcpAuthToken: string;
  mcpSessionId: string;
  mcpAutoReconnect: boolean;
}

export interface SceneStateSnapshot {
  projectName: string;
  activeSceneId: string;
  scenes: Array<{ id: string; name: string; cameraMode: CameraMode }>;
  activeScene: {
    id: string;
    name: string;
    cameraMode: CameraMode;
    backgroundColor: string;
    ambientLightColor: string;
    ambientLightIntensity: number;
    fogEnabled: boolean;
    postProcessing?: PostProcessingConfig;
    entityCount: number;
    entities: Array<{
      id: string;
      name: string;
      parentId: string | null;
      prefabId?: string | null;
      visible: boolean;
      transform: Transform;
      components: Array<Record<string, unknown>>;
    }>;
  };
  assets: Array<{
    id: string;
    name: string;
    kind: string;
    tags?: string[];
    nodeCount?: number;
  }>;
  hud?: HudConfig;
}

export interface CopilotLogEntry {
  id: string;
  timestamp: string;
  source: AIMode;
  prompt: string;
  summary: string;
  commands: SceneCommand[];
  status: 'success' | 'noop' | 'error' | 'rate_limited';
  errorMessage?: string;
}

export const GEMINI_MODEL_PRESETS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recommended)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Fast & Stable)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (High Quota)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Advanced Reasoning)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deepest Reasoning)' },
];

export const DEFAULT_AI_SETTINGS: AISettings = {
  mode: 'gemini',
  apiKey: '',
  modelPreset: 'gemini-4-hydrogen',
  customModelId: '',
  thinkingLevel: 'low',
  mcpWsUrl: '',
  mcpAuthToken: '',
  mcpSessionId: 'default',
  mcpAutoReconnect: true,
};

export function resolveEffectiveModel(settings: AISettings): string {
  const custom = settings.customModelId.trim();
  return custom.length > 0 ? custom : settings.modelPreset;
}

export function sanitizeSessionId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 64) || 'default';
}

export function buildMcpWebSocketUrl(
  rawUrl: string,
  authToken = '',
  sessionId = 'default'
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }

  if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
  else if (parsed.protocol === 'http:') parsed.protocol = 'ws:';

  if (
    parsed.pathname === '/' ||
    parsed.pathname === '' ||
    parsed.pathname === '/mcp'
  ) {
    parsed.pathname = '/ws';
  }

  const token = authToken.trim();
  if (token && !parsed.searchParams.has('token')) {
    parsed.searchParams.set('token', token);
  }

  const safeSession = sanitizeSessionId(sessionId);
  if (!parsed.searchParams.has('session')) {
    parsed.searchParams.set('session', safeSession);
  }

  return parsed.toString();
}

export function buildMcpHttpEndpointUrl(
  rawUrl: string,
  authToken = '',
  sessionId = 'default'
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol === 'wss:') parsed.protocol = 'https:';
  else if (parsed.protocol === 'ws:') parsed.protocol = 'http:';
  else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  parsed.pathname = '/mcp';
  parsed.search = '';

  const token = authToken.trim();
  if (token) {
    parsed.searchParams.set('token', token);
  }
  parsed.searchParams.set('session', sanitizeSessionId(sessionId));

  return parsed.toString();
}

export function maskUrlSecrets(rawUrl: string): string {
  return rawUrl.trim().replace(/([?&]token=)[^&]*/gi, '$1****');
}

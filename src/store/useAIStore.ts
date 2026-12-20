import { create } from 'zustand';
import {
  DEFAULT_AI_SETTINGS,
  type AISettings,
  type CopilotLogEntry,
  type McpConnectionStatus,
} from '../types/ai';

const STORAGE_KEY = 'voksa_engine_ai_settings_v1';

function loadSavedSettings(): AISettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_AI_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AISettings>;
    return { ...DEFAULT_AI_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

function persistSettings(settings: AISettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

interface AIStoreState {
  settings: AISettings;
  settingsModalOpen: boolean;
  mcpStatus: McpConnectionStatus;
  mcpDetail: string | null;
  isGenerating: boolean;
  rateLimitSeconds: number;
  history: CopilotLogEntry[];

  updateSettings: (patch: Partial<AISettings>) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setMcpStatus: (status: McpConnectionStatus, detail: string | null) => void;
  setGenerating: (busy: boolean) => void;
  setRateLimitSeconds: (sec: number) => void;
  addHistoryEntry: (entry: CopilotLogEntry) => void;
  clearHistory: () => void;
}

export const useAIStore = create<AIStoreState>((set) => ({
  settings: loadSavedSettings(),
  settingsModalOpen: false,
  mcpStatus: 'disconnected',
  mcpDetail: null,
  isGenerating: false,
  rateLimitSeconds: 0,
  history: [],

  updateSettings: (patch) =>
    set((state) => {
      const next = { ...state.settings, ...patch };
      persistSettings(next);
      return { settings: next };
    }),

  setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),

  setMcpStatus: (mcpStatus, mcpDetail) => set({ mcpStatus, mcpDetail }),

  setGenerating: (isGenerating) => set({ isGenerating }),

  setRateLimitSeconds: (rateLimitSeconds) => set({ rateLimitSeconds }),

  addHistoryEntry: (entry) =>
    set((state) => ({
      history: [entry, ...state.history.slice(0, 29)],
    })),

  clearHistory: () => set({ history: [] }),
}));

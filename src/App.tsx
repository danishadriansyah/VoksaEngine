import { useEffect, useState } from 'react';
import { AICopilotDrawer } from './components/AICopilotDrawer';
import { AISettingsModal } from './components/AISettingsModal';
import { BottomDock } from './components/BottomDock';
import { ExportGameModal } from './components/ExportGameModal';
import { HierarchyPanel } from './components/HierarchyPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { NewProjectModal } from './components/NewProjectModal';
import { TopHeaderBar } from './components/TopHeaderBar';
import { ViewportCanvas } from './components/ViewportCanvas';
import { mcpSceneBridge } from './engine/mcpSceneBridge';
import { voksaLiveSync } from './engine/voksaLiveSync';
import { useAIStore } from './store/useAIStore';
import { useConsoleStore } from './store/useConsoleStore';
import { useEngineStore } from './store/useEngineStore';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function App() {
  const hydrateFromAutosave = useEngineStore((s) => s.hydrateFromAutosave);
  const [exportOpen, setExportOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  useEffect(() => {
    void hydrateFromAutosave();
    const ai = useAIStore.getState().settings;
    if (ai.mode === 'mcp' && ai.mcpAutoReconnect && ai.mcpWsUrl.trim()) {
      mcpSceneBridge.connect();
    }

    voksaLiveSync.start({
      onSpriteSynced: (asset, sourceLabel) => {
        const store = useEngineStore.getState();
        store.executeCommands(
          [{ type: 'IMPORT_ASSET', asset }],
          `Live Sync [${sourceLabel}]: updated "${asset.name}".`
        );
        store.selectAsset(asset.id);
        store.showToast(`Live Sync: ${asset.name}`);
      },
      onStatusChange: (status) => {
        useEngineStore.getState().setWatchedSyncFiles(status.watchedFiles);
      },
      onError: (msg) => {
        useConsoleStore.getState().log('warn', 'LiveSync', msg);
      },
    });

    return () => {
      mcpSceneBridge.disconnect();
      voksaLiveSync.stop();
    };
  }, [hydrateFromAutosave]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      const state = useEngineStore.getState();
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
        return;
      }

      if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        state.redo();
        return;
      }

      if (ctrl && e.key.toLowerCase() === 'd') {
        if (state.selectedEntityId && state.playState === 'stopped') {
          e.preventDefault();
          state.duplicateEntity(state.selectedEntityId);
        }
        return;
      }

      if (ctrl) return;

      if (state.playState !== 'stopped') return;

      switch (e.key.toLowerCase()) {
        case 'q':
          state.setGizmoMode('select');
          break;
        case 'w':
          state.setGizmoMode('translate');
          break;
        case 'e':
          state.setGizmoMode('rotate');
          break;
        case 'r':
          state.setGizmoMode('scale');
          break;
        case 'b':
          state.setBottomTab('tilemap');
          state.setTileBrush({ active: !state.tileBrush.active });
          break;
        case 'escape':
          if (state.tileBrush.active) {
            state.setTileBrush({ active: false });
          }
          break;
        case 'f':
          state.triggerFocus();
          break;
        case 'delete':
        case 'backspace':
          if (state.selectedEntityId) {
            e.preventDefault();
            state.executeCommands(
              [{ type: 'DELETE_ENTITY', entityId: state.selectedEntityId }],
              'Deleted selected entity.'
            );
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#121318] text-[#e3e2e8] overflow-hidden">
      <TopHeaderBar
        onOpenExport={() => setExportOpen(true)}
        onOpenTemplates={() => setTemplatesOpen(true)}
      />

      <div className="flex-1 flex min-h-0 min-w-0">
        <HierarchyPanel />

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <ViewportCanvas />
          <BottomDock />
        </div>

        <InspectorPanel />
        <AICopilotDrawer />
      </div>

      <AISettingsModal />
      <NewProjectModal
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
      />
      <ExportGameModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}

export default App;

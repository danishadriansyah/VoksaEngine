import { buildSceneStateSnapshot } from './sceneSnapshot';
import { useAIStore } from '../store/useAIStore';
import { useConsoleStore } from '../store/useConsoleStore';
import { useEngineStore } from '../store/useEngineStore';
import { buildMcpWebSocketUrl, maskUrlSecrets } from '../types/ai';
import type { SceneCommand } from '../types/commands';

interface BridgeRequestMessage {
  id: string;
  type: 'GET_SCENE_STATE' | 'EXECUTE_SCENE_COMMANDS' | 'PING';
  commands?: SceneCommand[];
  summary?: string;
}

class McpSceneWebSocketBridge {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private manualDisconnect = false;

  connect(urlOverride?: string): void {
    this.manualDisconnect = false;
    this.clearTimers();

    const aiState = useAIStore.getState();
    const rawUrl = (urlOverride ?? aiState.settings.mcpWsUrl).trim();
    if (!rawUrl) {
      aiState.setMcpStatus('error', 'Worker / WebSocket URL is empty.');
      return;
    }

    const targetUrl = buildMcpWebSocketUrl(
      rawUrl,
      aiState.settings.mcpAuthToken,
      aiState.settings.mcpSessionId
    );
    const safeDisplay = maskUrlSecrets(targetUrl);

    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }

    aiState.setMcpStatus('connecting', `Connecting to ${safeDisplay}...`);

    try {
      const socket = new WebSocket(targetUrl);
      this.ws = socket;

      socket.onopen = () => {
        useAIStore.getState().setMcpStatus('connected', safeDisplay);
        useConsoleStore
          .getState()
          .log('info', 'MCP Bridge', `Connected to ${safeDisplay}`);
        socket.send(
          JSON.stringify({
            type: 'HELLO',
            client: 'voksa-engine',
            sessionId: useAIStore.getState().settings.mcpSessionId,
          })
        );
        this.heartbeatTimer = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            try {
              socket.send('ping');
            } catch {
              // ignore transient ping error
            }
          }
        }, 30000);
      };

      socket.onmessage = (event) => {
        this.handleMessage(socket, event.data);
      };

      socket.onerror = () => {
        useAIStore
          .getState()
          .setMcpStatus('error', `WebSocket error (${safeDisplay})`);
      };

      socket.onclose = () => {
        this.clearTimers();
        this.ws = null;
        const st = useAIStore.getState();
        if (this.manualDisconnect) {
          st.setMcpStatus('disconnected', null);
          return;
        }
        st.setMcpStatus('disconnected', 'Bridge disconnected');
        if (st.settings.mode === 'mcp' && st.settings.mcpAutoReconnect) {
          this.reconnectTimer = setTimeout(() => {
            const latest = useAIStore.getState();
            if (
              !this.manualDisconnect &&
              latest.settings.mode === 'mcp' &&
              latest.settings.mcpAutoReconnect
            ) {
              this.connect();
            }
          }, 2500);
        }
      };
    } catch (err) {
      useAIStore
        .getState()
        .setMcpStatus(
          'error',
          err instanceof Error ? err.message : 'Failed to open WebSocket'
        );
    }
  }

  disconnect(): void {
    this.manualDisconnect = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    useAIStore.getState().setMcpStatus('disconnected', null);
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private handleMessage(socket: WebSocket, raw: unknown): void {
    if (typeof raw !== 'string' || raw === 'pong') return;
    let msg: BridgeRequestMessage;
    try {
      msg = JSON.parse(raw) as BridgeRequestMessage;
    } catch {
      return;
    }

    if (msg.type === 'PING') {
      socket.send(JSON.stringify({ id: msg.id, type: 'PONG', ok: true }));
      return;
    }

    if (msg.type === 'GET_SCENE_STATE') {
      try {
        const proj = useEngineStore.getState().project;
        const snapshot = buildSceneStateSnapshot(proj);
        socket.send(JSON.stringify({ id: msg.id, ok: true, snapshot }));
      } catch (err) {
        socket.send(
          JSON.stringify({
            id: msg.id,
            ok: false,
            error: err instanceof Error ? err.message : 'Snapshot failed',
          })
        );
      }
      return;
    }

    if (msg.type === 'EXECUTE_SCENE_COMMANDS') {
      const commands = Array.isArray(msg.commands) ? msg.commands : [];
      const summary = msg.summary?.trim() || `MCP batch (${commands.length} cmds)`;
      try {
        const result = useEngineStore
          .getState()
          .executeCommands(commands, `MCP: ${summary}`);
        useAIStore.getState().addHistoryEntry({
          id: `mcp_${Date.now()}`,
          timestamp: new Date().toTimeString().slice(0, 8),
          source: 'mcp',
          prompt: summary,
          summary,
          commands,
          status: result.changed ? 'success' : 'noop',
          errorMessage: result.errors.join('; ') || undefined,
        });
        socket.send(
          JSON.stringify({
            id: msg.id,
            ok: true,
            changed: result.changed,
            createdEntityIds: result.createdEntityIds,
            createdAssetIds: result.createdAssetIds,
            errors: result.errors,
            snapshot: buildSceneStateSnapshot(useEngineStore.getState().project),
          })
        );
      } catch (err) {
        socket.send(
          JSON.stringify({
            id: msg.id,
            ok: false,
            error: err instanceof Error ? err.message : 'Command execution failed',
          })
        );
      }
    }
  }
}

export const mcpSceneBridge = new McpSceneWebSocketBridge();

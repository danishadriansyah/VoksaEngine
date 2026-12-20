import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  jsonRpcError,
  jsonRpcResult,
  validateSceneCommands,
  type JsonRpcRequest,
} from './mcpProtocol';

export interface Env {
  VOKSA_ENGINE_BRIDGE: DurableObjectNamespace<VoksaEngineBridgeDO>;
  MCP_AUTH_TOKEN?: string;
}

interface PendingBridgeCall {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, mcp-session-id, Last-Event-ID, Authorization',
  'Access-Control-Expose-Headers': 'mcp-session-id',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function extractRequestToken(request: Request, url: URL): string | null {
  const authHeader = request.headers.get('Authorization');
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]?.trim()) return match[1].trim();
  }
  const queryToken = url.searchParams.get('token')?.trim();
  return queryToken || null;
}

function sanitizeSessionId(raw: string | null): string {
  const cleaned = (raw ?? 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 64) || 'default';
}

function verifyAuth(request: Request, url: URL, env: Env): Response | null {
  const expected = env.MCP_AUTH_TOKEN?.trim();
  if (!expected) {
    return jsonResponse(
      {
        error:
          'MCP_AUTH_TOKEN secret is not configured on this Worker. Set it via `npx wrangler secret put MCP_AUTH_TOKEN` or in Cloudflare Dashboard -> Variables and Secrets.',
      },
      503
    );
  }
  const provided = extractRequestToken(request, url);
  if (!provided || !constantTimeEquals(provided, expected)) {
    return jsonResponse(
      { error: 'Unauthorized: invalid or missing MCP auth token.' },
      401
    );
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === '/health') {
      const expected = env.MCP_AUTH_TOKEN?.trim();
      const provided = extractRequestToken(request, url);
      if (expected && provided && constantTimeEquals(provided, expected)) {
        const sessionId = sanitizeSessionId(url.searchParams.get('session'));
        const stub = env.VOKSA_ENGINE_BRIDGE.get(
          env.VOKSA_ENGINE_BRIDGE.idFromName(sessionId)
        );
        const res = await stub.fetch(
          new Request('https://do.internal/status', { method: 'GET' })
        );
        const data = (await res.json()) as Record<string, unknown>;
        return jsonResponse({
          ok: true,
          service: 'voksa-engine-mcp-worker',
          authConfigured: true,
          sessionId,
          ...data,
        });
      }
      return jsonResponse({
        ok: true,
        service: 'voksa-engine-mcp-worker',
        authConfigured: Boolean(expected),
      });
    }

    if (url.pathname === '/ws') {
      const authError = verifyAuth(request, url, env);
      if (authError) return authError;

      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return jsonResponse({ error: 'Expected Upgrade: websocket' }, 426);
      }

      const sessionId = sanitizeSessionId(url.searchParams.get('session'));
      const stub = env.VOKSA_ENGINE_BRIDGE.get(
        env.VOKSA_ENGINE_BRIDGE.idFromName(sessionId)
      );
      return stub.fetch(request);
    }

    if (url.pathname === '/mcp') {
      const authError = verifyAuth(request, url, env);
      if (authError) return authError;

      if (request.method === 'DELETE') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (request.method !== 'POST') {
        return withCors(
          new Response(
            JSON.stringify({ error: 'Method Not Allowed. Use POST /mcp.' }),
            {
              status: 405,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                Allow: 'POST, DELETE, OPTIONS',
              },
            }
          )
        );
      }

      const sessionId = sanitizeSessionId(url.searchParams.get('session'));
      const stub = env.VOKSA_ENGINE_BRIDGE.get(
        env.VOKSA_ENGINE_BRIDGE.idFromName(sessionId)
      );
      const doResponse = await stub.fetch(request);
      return withCors(doResponse);
    }

    return jsonResponse(
      {
        service: 'voksa-engine-mcp-worker',
        endpoints: [
          '/health',
          '/ws?token=...&session=default',
          '/mcp?token=...&session=default',
        ],
      },
      404
    );
  },
};

export class VoksaEngineBridgeDO extends DurableObject<Env> {
  private pending = new Map<string, PendingBridgeCall>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('ping', 'pong')
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/status') {
      const sockets = this.ctx.getWebSockets();
      return jsonResponse({
        bridgeConnected: sockets.length > 0,
        clients: sockets.length,
      });
    }

    if (url.pathname === '/ws') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === '/mcp' && request.method === 'POST') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(
          jsonRpcError(null, -32700, 'Parse error: invalid JSON body.'),
          400
        );
      }

      if (Array.isArray(body)) {
        const responses = [];
        for (const item of body) {
          const res = await this.handleJsonRpc(item as JsonRpcRequest);
          if (res !== null) responses.push(res);
        }
        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: CORS_HEADERS });
        }
        return jsonResponse(responses, 200);
      }

      const single = await this.handleJsonRpc(body as JsonRpcRequest);
      if (single === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }
      return jsonResponse(single, 200);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }

  webSocketMessage(_ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== 'string' || message === 'ping' || message === 'pong') {
      return;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }
    const id = typeof parsed.id === 'string' ? parsed.id : null;
    if (!id) return;

    const pending = this.pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(id);
    pending.resolve(parsed);
  }

  webSocketClose(ws: WebSocket): void {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }

  private async forwardToEditor(
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const sockets = this.ctx.getWebSockets();
    const target = sockets[sockets.length - 1];
    if (!target) {
      throw new Error(
        'No Voksa Engine browser tab is connected to this session. Open Voksa Engine -> AI Settings -> MCP Bridge and click Connect.'
      );
    }

    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Timed out waiting for Voksa Engine tab response.'));
      }, 20000);

      this.pending.set(id, { resolve, reject, timer });
      target.send(JSON.stringify({ ...payload, id }));
    });
  }

  private async handleJsonRpc(req: JsonRpcRequest): Promise<unknown> {
    if (!req || typeof req.method !== 'string') {
      return jsonRpcError(req?.id, -32600, 'Invalid Request.');
    }

    if (req.method === 'notifications/initialized') {
      return null;
    }

    if (req.method === 'initialize') {
      const requestedVersion =
        typeof req.params?.protocolVersion === 'string'
          ? req.params.protocolVersion
          : DEFAULT_PROTOCOL_VERSION;
      return jsonRpcResult(req.id, {
        protocolVersion: requestedVersion,
        capabilities: { tools: {} },
        serverInfo: MCP_SERVER_INFO,
      });
    }

    if (req.method === 'ping') {
      return jsonRpcResult(req.id, {});
    }

    if (req.method === 'tools/list') {
      return jsonRpcResult(req.id, { tools: MCP_TOOLS });
    }

    if (req.method === 'tools/call') {
      const name = String(req.params?.name ?? '');
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;

      try {
        if (name === 'get_scene_state') {
          const reply = await this.forwardToEditor({ type: 'GET_SCENE_STATE' });
          if (!reply.ok) {
            throw new Error(String(reply.error || 'Failed to read scene state'));
          }
          return jsonRpcResult(req.id, {
            content: [
              {
                type: 'text',
                text: JSON.stringify(reply.snapshot, null, 2),
              },
            ],
          });
        }

        if (name === 'execute_scene_commands') {
          const { valid, error } = validateSceneCommands(args.commands);
          if (error) {
            return jsonRpcResult(req.id, {
              isError: true,
              content: [{ type: 'text', text: error }],
            });
          }
          const summary =
            typeof args.summary === 'string' ? args.summary : 'MCP Scene Edit';
          const reply = await this.forwardToEditor({
            type: 'EXECUTE_SCENE_COMMANDS',
            summary,
            commands: valid,
          });
          if (!reply.ok) {
            throw new Error(String(reply.error || 'Command execution failed'));
          }
          return jsonRpcResult(req.id, {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    changed: reply.changed,
                    createdEntityIds: reply.createdEntityIds,
                    createdAssetIds: reply.createdAssetIds,
                    errors: reply.errors,
                    sceneSummary: reply.snapshot,
                  },
                  null,
                  2
                ),
              },
            ],
          });
        }

        return jsonRpcError(req.id, -32601, `Unknown tool: ${name}`);
      } catch (err) {
        return jsonRpcResult(req.id, {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : String(err),
            },
          ],
        });
      }
    }

    return jsonRpcError(req.id, -32601, `Method not found: ${req.method}`);
  }
}

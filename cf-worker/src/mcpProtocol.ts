export const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

export const MCP_SERVER_INFO = {
  name: 'voksa-engine-mcp',
  version: '0.13.0',
};

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export function jsonRpcResult(
  id: string | number | null | undefined,
  result: unknown
) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result,
  };
}

export function jsonRpcError(
  id: string | number | null | undefined,
  code: number,
  message: string
) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code, message },
  };
}

const VALID_SCENE_COMMANDS = new Set<string>([
  'CREATE_ENTITY',
  'DELETE_ENTITY',
  'UPDATE_ENTITY',
  'REPARENT_ENTITY',
  'UPDATE_TRANSFORM',
  'ADD_COMPONENT',
  'UPDATE_COMPONENT',
  'REMOVE_COMPONENT',
  'PAINT_TILES',
  'IMPORT_ASSET',
  'UPDATE_ASSET',
  'DELETE_ASSET',
  'CREATE_SCENE',
  'SWITCH_SCENE',
  'UPDATE_SCENE',
  'UPDATE_HUD',
  'SYNC_PREFAB_INSTANCES',
  'UPDATE_PROJECT_SETTINGS',
]);

export function validateSceneCommands(raw: unknown): {
  valid: unknown[];
  error?: string;
} {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { valid: [], error: 'commands must be a non-empty array.' };
  }
  const valid: unknown[] = [];
  for (const item of raw) {
    if (item && typeof item === 'object') {
      const type = (item as { type?: unknown }).type;
      if (typeof type === 'string' && VALID_SCENE_COMMANDS.has(type)) {
        valid.push(item);
      }
    }
  }
  if (valid.length === 0) {
    return { valid: [], error: 'No valid SceneCommand types found in commands array.' };
  }
  return { valid };
}

export const MCP_TOOLS = [
  {
    name: 'get_scene_state',
    description:
      'Returns the active Voksa Engine scene state as compact JSON: cameraMode, postProcessing, entities (ids, prefabId, transforms, components including Tilemap layers, ParallaxLayer, MovingPlatform, AnimationPlayer, Animator, ShaderEffect, EnemyAI), asset registry (spritesheet tags, dialogue assets, prefabs), and HUD/inventory configuration.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'execute_scene_commands',
    description:
      'Executes a batch of Undo-safe SceneCommand mutations in Voksa Engine (CREATE_ENTITY with presets empty|sprite2d|billboard25d|mesh3d|tilemap|parallax|movingPlatform|slope|camera|directionalLight|pointLight|particle|dialogueNpc|enemy|portal|projectile|trigger, DELETE_ENTITY, UPDATE_ENTITY, REPARENT_ENTITY, UPDATE_TRANSFORM, ADD_COMPONENT, UPDATE_COMPONENT, REMOVE_COMPONENT, PAINT_TILES with optional layerId, IMPORT_ASSET, UPDATE_ASSET, DELETE_ASSET, CREATE_SCENE, SWITCH_SCENE, UPDATE_SCENE including postProcessing, UPDATE_HUD including title/hotbar/widgets, SYNC_PREFAB_INSTANCES, UPDATE_PROJECT_SETTINGS).',
    inputSchema: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description: 'Short description of the scene changes being applied.',
        },
        commands: {
          type: 'array',
          description: 'Ordered list of SceneCommand objects to execute atomically.',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string' },
            },
            required: ['type'],
          },
        },
      },
      required: ['commands'],
    },
  },
];

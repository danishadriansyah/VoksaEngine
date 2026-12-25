import {
  resolveEffectiveModel,
  type AISettings,
  type SceneStateSnapshot,
} from '../types/ai';
import type { SceneCommand } from '../types/commands';

export class GeminiRateLimitError extends Error {
  retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.name = 'GeminiRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface GeminiSceneResult {
  summary: string;
  commands: SceneCommand[];
  rawText: string;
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

const SYSTEM_PROMPT = `You are the AI Scene Co-Pilot inside Voksa Engine, a 2D, 2.5D (HD-2D), and 3D Web Game Engine (Phases 1-11).
Respond ONLY with valid JSON matching:
{
  "summary": "Short description of what you built or changed",
  "commands": [ ...SceneCommand ]
}

World Coordinate System:
- Right-handed 3D space: X is right, Y is up, Z is depth toward camera.
- 2D Tilemap cells sit at (x * cellSize, y * cellSize, z * cellSize). Top of y=-1 cell is y=-0.5.
- Built-in Tile IDs for PAINT_TILES: 1=Stone Floor, 2=Obsidian Brick, 3=Forge Copper, 4=Mossy Stone, 5=Timber Crate, 6=Arcane Block, 7=Steel Pillar, 8=Forge Hazard. Set tileId: null to erase.

Supported SceneCommand objects:
1. CREATE_ENTITY:
   { "type": "CREATE_ENTITY", "entityId": "optional_stable_id", "name": "Torch", "parentId": null, "prefabId": "optional_prefab_id", "preset": "empty|sprite2d|billboard25d|mesh3d|tilemap|parallax|movingPlatform|slope|camera|directionalLight|pointLight|particle|dialogueNpc|enemy|portal|projectile|trigger", "transform": { "position": [0, 1, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1] }, "assetId": "optional_asset_id", "components": [ ...optional explicit components ] }
2. DELETE_ENTITY: { "type": "DELETE_ENTITY", "entityId": "..." }
3. UPDATE_ENTITY: { "type": "UPDATE_ENTITY", "entityId": "...", "patch": { "name": "...", "visible": true, "locked": false, "prefabId": null } }
4. REPARENT_ENTITY: { "type": "REPARENT_ENTITY", "entityId": "...", "newParentId": null }
5. UPDATE_TRANSFORM: { "type": "UPDATE_TRANSFORM", "entityId": "...", "transform": { "position": [x, y, z], "rotation": [rx, ry, rz], "scale": [sx, sy, sz] } }
6. ADD_COMPONENT: { "type": "ADD_COMPONENT", "entityId": "...", "componentType": "SpriteRenderer|MeshRenderer|Light|Camera|Tilemap|ParallaxLayer|MovingPlatform|Collider|RigidBody|CharacterController|Health|EnemyAI|Projectile|PortalTrigger|AnimationPlayer|Animator|ShaderEffect|EventGraph|ParticleEmitter|DialogueTrigger|AudioSource|Script" }
7. UPDATE_COMPONENT: { "type": "UPDATE_COMPONENT", "entityId": "...", "componentId": "...", "patch": { ...fields } }
8. REMOVE_COMPONENT: { "type": "REMOVE_COMPONENT", "entityId": "...", "componentId": "..." }
9. PAINT_TILES: { "type": "PAINT_TILES", "entityId": "ent_level_tilemap", "layerId": "layer_terrain|layer_bg|layer_fg", "cells": [{ "x": 0, "y": 1, "z": 0, "tileId": 3 }] }
10. IMPORT_ASSET: { "type": "IMPORT_ASSET", "asset": { "id": "dlg_npc_1", "name": "Guard Dialogue", "kind": "dialogue", "importedAt": 1, "startNodeId": "n1", "nodes": [{ "id": "n1", "speaker": "Guard", "text": "Halt!", "nextNodeId": null }] } }
11. UPDATE_ASSET: { "type": "UPDATE_ASSET", "assetId": "...", "patch": { ... } }
12. DELETE_ASSET: { "type": "DELETE_ASSET", "assetId": "..." }
13. CREATE_SCENE: { "type": "CREATE_SCENE", "sceneId": "optional", "name": "Boss Arena", "cameraMode": "2D|2.5D|3D" }
14. SWITCH_SCENE: { "type": "SWITCH_SCENE", "sceneId": "..." }
15. UPDATE_SCENE: { "type": "UPDATE_SCENE", "patch": { "cameraMode": "2.5D", "backgroundColor": "#101219", "ambientLightColor": "#8d9ec4", "ambientLightIntensity": 0.7, "fogEnabled": true, "fogColor": "#101219", "fogNear": 10, "fogFar": 30, "postProcessing": { "enabled": true, "bloomEnabled": true, "bloomStrength": 0.45, "tiltShiftEnabled": true, "vignetteEnabled": true, "pixelateEnabled": false } } }
16. UPDATE_HUD: { "type": "UPDATE_HUD", "patch": { "enabled": true, "hpCurrent": 100, "hpMax": 100, "scoreLabel": "GOLD", "scoreValue": 0, "bannerText": "", "showTitleScreen": false, "showHotbar": true, "customWidgets": [] } }
17. SYNC_PREFAB_INSTANCES: { "type": "SYNC_PREFAB_INSTANCES", "prefabId": "prefab_shadow_slime", "sourceEntityId": "optional_source_id" }
18. UPDATE_PROJECT_SETTINGS: { "type": "UPDATE_PROJECT_SETTINGS", "name": "...", "patch": { "gridSnap": true, "gravity": -20 } }

Component tips:
- Collider supports oneWay: true (jump-through platforms) and slope: "none"|"right_up"|"left_up" (walkable ramps).
- EnemyAI supports behavior: "patrol"|"chase"|"stationary", usePathfinding: true (Grid A*), navPlane: "xy"|"xz", requireLineOfSight: true.
- ParallaxLayer presets: "sanctum_pillars", "distant_mountains", "starfield", "dungeon_bricks", "custom_texture".
- ShaderEffect presets: "none", "outline", "dissolve", "water_sway", "hit_flash", "hologram".
- ParticleEmitter presets: "embers", "explosion", "dust", "arcane", "rain".
- EventGraph actions: "LOG_MESSAGE", "SET_ANIMATION_TAG", "PLAY_ANIMATION_CLIP", "TELEPORT_ENTITY", "MOVE_ENTITY", "TOGGLE_VISIBILITY", "SET_LIGHT_INTENSITY", "SPAWN_PARTICLE_BURST", "SPAWN_PREFAB", "DAMAGE_ENTITY", "LOAD_SCENE", "TRIGGER_VICTORY", "TRIGGER_GAME_OVER", "ADD_SCORE", "MODIFY_HP", "GIVE_ITEM", "START_DIALOGUE", "PLAY_SFX", "PLAY_AUDIO", "DESTROY_ENTITY".
- Always use explicit stable entityId when chaining CREATE_ENTITY followed by PAINT_TILES or UPDATE_COMPONENT in the same batch.
- Reuse existing asset IDs from the provided scene snapshot whenever possible.`;

export function parseGeminiSceneResponse(rawText: string): GeminiSceneResult {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(
      `Invalid JSON from Gemini: ${err instanceof Error ? err.message : 'parse error'}`
    );
  }

  let rawCommands: unknown[] = [];
  let summary = 'Applied AI scene commands';

  if (Array.isArray(parsed)) {
    rawCommands = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.summary === 'string' && obj.summary.trim()) {
      summary = obj.summary.trim();
    }
    if (Array.isArray(obj.commands)) {
      rawCommands = obj.commands;
    } else if (typeof obj.type === 'string') {
      rawCommands = [obj];
    }
  }

  const commands: SceneCommand[] = [];
  for (const item of rawCommands) {
    if (item && typeof item === 'object') {
      const type = (item as { type?: unknown }).type;
      if (typeof type === 'string' && VALID_SCENE_COMMANDS.has(type)) {
        commands.push(item as SceneCommand);
      }
    }
  }

  if (commands.length === 0) {
    throw new Error('Model returned JSON without any valid SceneCommand items.');
  }

  return { summary, commands, rawText };
}

function parseRetryAfter(res: Response, errorBody: unknown): number {
  const retryHeader = res.headers.get('Retry-After');
  if (retryHeader) {
    const num = Number(retryHeader);
    if (Number.isFinite(num) && num > 0) return Math.ceil(num);
  }
  if (errorBody && typeof errorBody === 'object') {
    const details = (
      errorBody as { error?: { details?: Array<Record<string, unknown>> } }
    ).error?.details;
    if (Array.isArray(details)) {
      for (const detail of details) {
        const delay = detail.retryDelay;
        if (typeof delay === 'string') {
          const match = delay.match(/(\d+(?:\.\d+)?)s/);
          if (match) return Math.ceil(Number(match[1]));
        }
      }
    }
  }
  return 15;
}

export async function generateSceneCommandsWithGemini(
  prompt: string,
  snapshot: SceneStateSnapshot,
  settings: AISettings
): Promise<GeminiSceneResult> {
  const apiKey = settings.apiKey.trim();
  if (!apiKey) {
    throw new Error('Gemini API key is empty. Open AI Settings to configure it.');
  }
  const model = resolveEffectiveModel(settings);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const userPayload = `Current Scene State:\n${JSON.stringify(snapshot)}\n\nUser Request:\n${prompt.trim()}`;

  const body: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: SYSTEM_PROMPT }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPayload }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.35,
    },
  };

  if (settings.thinkingLevel) {
    (body.generationConfig as Record<string, unknown>).thinkingConfig = {
      thinkingLevel: settings.thinkingLevel.toUpperCase(),
    };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const errMsg =
      (errBody as { error?: { message?: string } } | null)?.error?.message ||
      `HTTP ${res.status} ${res.statusText}`;
    if (res.status === 429) {
      throw new GeminiRateLimitError(errMsg, parseRetryAfter(res, errBody));
    }
    throw new Error(errMsg);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim() ?? '';

  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  return parseGeminiSceneResponse(rawText);
}

export async function testGeminiConnection(
  settings: AISettings
): Promise<{ ok: boolean; message: string }> {
  const apiKey = settings.apiKey.trim();
  if (!apiKey) {
    return { ok: false, message: 'Enter a Gemini API key first.' };
  }
  const model = resolveEffectiveModel(settings);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetch(endpoint);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const msg =
        (body as { error?: { message?: string } } | null)?.error?.message ||
        `HTTP ${res.status}`;
      return { ok: false, message: msg };
    }
    return { ok: true, message: `Connected to ${model}` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

import type { ParticlePreset } from '../types/components';
import type {
  DataItemRecord,
  DataQuestRecord,
  EntityNode,
  InputActionName,
  InventorySlot,
  LocaleCode,
  Scene,
  Vec3,
} from '../types/project';
import type { RetroSfxName } from './AudioMixer';
import type { RaycastHit } from './PhysicsSystem';

export interface RuntimeInputState {
  keysDown: Set<string>;
  keysPressedThisFrame: Set<string>;
}

export interface ScriptRuntimeContext {
  entity: EntityNode;
  scene: Scene;
  input: {
    isDown: (code: string) => boolean;
    wasPressed: (code: string) => boolean;
    isActionDown: (action: InputActionName) => boolean;
    wasActionPressed: (action: InputActionName) => boolean;
  };
  log: (message: string) => void;
  setTag: (tagName: string) => void;
  move: (dx: number, dy: number, dz?: number) => void;
  teleport: (pos: Vec3) => void;
  findEntity: (nameOrId: string) => EntityNode | undefined;
  hud: {
    addScore: (delta: number) => void;
    modifyHp: (delta: number) => void;
    setBanner: (text: string) => void;
  };
  sfx: (name: RetroSfxName) => void;
  burst: (entityId?: string, preset?: ParticlePreset) => void;
  startDialogue: (dialogueAssetId: string) => void;
  playClip: (clipNameOrId: string) => void;
  setAnimParam: (paramName: string, value: number | boolean) => void;
  raycast: (origin: Vec3, direction: Vec3, maxDistance?: number) => RaycastHit | null;
  findPath: (goal: Vec3, plane?: 'xy' | 'xz') => Vec3[];
  inventory: {
    addItem: (slot: Omit<InventorySlot, 'id'>) => void;
    useSlot: (index: number) => boolean;
    hasItem: (name: string) => boolean;
  };
  data: {
    getItem: (idOrName: string) => DataItemRecord | undefined;
    getQuest: (idOrTitle: string) => DataQuestRecord | undefined;
    rollLoot: (lootTableIdOrName: string) => { item: DataItemRecord; quantity: number } | null;
    completeQuest: (idOrTitle: string) => boolean;
  };
  spawnPrefab: (prefabId: string, position?: Vec3) => EntityNode | null;
  damage: (entityId: string, amount: number) => void;
  loadScene: (sceneId: string, spawnPos?: Vec3) => void;
  shakeCamera: (intensity?: number, durationMs?: number) => void;
  hitstop: (durationMs?: number) => void;
  setTimeScale: (scale: number) => void;
  playCutscene: (nameOrEntityId: string) => boolean;
  t: (keyOrText: string) => string;
  setLocale: (locale: LocaleCode) => void;
  victory: () => void;
  gameOver: () => void;
}

export interface CompiledScriptHooks {
  onStart?: (ctx: ScriptRuntimeContext) => void;
  onUpdate?: (ctx: ScriptRuntimeContext, dt: number) => void;
  onTriggerEnter?: (ctx: ScriptRuntimeContext, otherEntityId: string) => void;
  onTriggerExit?: (ctx: ScriptRuntimeContext, otherEntityId: string) => void;
}

/**
 * Lightweight browser-safe TypeScript syntax stripper for user ScriptComponent code.
 * Supports `export function`, `interface`, `type` aliases, parameter/return annotations, and `as Type`.
 */
export function stripTypeScriptSyntax(source: string): string {
  let js = source;

  // Strip interface blocks
  js = js.replace(/\b(?:export\s+)?interface\s+\w+[^{]*\{[^}]*\}/gm, '');
  // Strip single-line type aliases
  js = js.replace(/\b(?:export\s+)?type\s+\w+\s*=\s*[^;\n]+;?/gm, '');
  // Convert `export function foo(...)` -> `function foo(...)`
  js = js.replace(/\bexport\s+(async\s+)?function\s+/g, '$1function ');
  // Convert `export const/let/var` -> `const/let/var`
  js = js.replace(/\bexport\s+(const|let|var)\s+/g, '$1 ');
  // Strip return type annotations on functions: `function f(a): ReturnType {`
  js = js.replace(
    /(\bfunction\s+\w+\s*\([^)]*\))\s*:\s*[A-Za-z0-9_<>\[\]|&\s.?]+(?=\s*\{)/g,
    '$1'
  );
  // Strip parameter type annotations inside function signatures: `(a: number, b?: string)`
  js = js.replace(
    /(\bfunction\s+\w+\s*\()([^)]*)(\))/g,
    (_m, open: string, params: string, close: string) => {
      const cleaned = params
        .split(',')
        .map((p) => p.replace(/(\??)\s*:\s*[A-Za-z0-9_<>\[\]|&\s.?]+(?=$|\s*=)/, ''))
        .join(',');
      return `${open}${cleaned}${close}`;
    }
  );
  // Strip typed variable declarations: `let x: number = 1`
  js = js.replace(
    /\b(const|let|var)\s+(\w+)\s*:\s*[A-Za-z0-9_<>\[\]|&\s.?]+(?=\s*=)/g,
    '$1 $2'
  );
  // Strip `as SomeType` assertions
  js = js.replace(/\s+as\s+[A-Za-z0-9_<>\[\]|.]+/g, '');

  return js;
}

export function compileUserScript(
  code: string
): { hooks: CompiledScriptHooks; error?: string } {
  try {
    const js = stripTypeScriptSyntax(code);
    const wrapped = `
      "use strict";
      ${js}
      return {
        onStart: typeof onStart === 'function' ? onStart : undefined,
        onUpdate: typeof onUpdate === 'function' ? onUpdate : undefined,
        onTriggerEnter: typeof onTriggerEnter === 'function' ? onTriggerEnter : undefined,
        onTriggerExit: typeof onTriggerExit === 'function' ? onTriggerExit : undefined,
      };
    `;
    // eslint-disable-next-line no-new-func
    const factory = new Function(wrapped) as () => CompiledScriptHooks;
    const hooks = factory();
    return { hooks };
  } catch (err) {
    return {
      hooks: {},
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

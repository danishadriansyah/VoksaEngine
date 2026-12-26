import type {
  VisualNodeKind,
  VisualScriptEdge,
  VisualScriptNode,
} from '../types/components';

export type VisualNodeCategory = 'trigger' | 'condition' | 'action';

export interface VisualNodeCatalogItem {
  kind: VisualNodeKind;
  category: VisualNodeCategory;
  label: string;
  defaultParam: string;
  defaultParam2?: string;
  paramPlaceholder: string;
}

export const VISUAL_NODE_CATALOG: VisualNodeCatalogItem[] = [
  // Triggers
  { kind: 'trigger_start', category: 'trigger', label: 'On Start', defaultParam: '', paramPlaceholder: '(none)' },
  { kind: 'trigger_update', category: 'trigger', label: 'On Update', defaultParam: '', paramPlaceholder: '(every frame)' },
  { kind: 'trigger_key', category: 'trigger', label: 'On Key Press', defaultParam: 'KeyE', paramPlaceholder: 'KeyE / Space' },
  { kind: 'trigger_enter', category: 'trigger', label: 'On Trigger Enter', defaultParam: '', paramPlaceholder: 'optional entity name' },
  // Conditions (True / False branches)
  { kind: 'cond_compare_score', category: 'condition', label: 'If Score >=', defaultParam: '50', paramPlaceholder: 'threshold (e.g. 50)' },
  { kind: 'cond_compare_hp', category: 'condition', label: 'If HP <=', defaultParam: '50', paramPlaceholder: 'threshold (e.g. 50)' },
  { kind: 'cond_has_item', category: 'condition', label: 'If Has Item', defaultParam: 'Ember Potion', paramPlaceholder: 'item name' },
  { kind: 'cond_random', category: 'condition', label: 'Random Chance %', defaultParam: '50', paramPlaceholder: '0..100' },
  // Actions
  { kind: 'action_add_score', category: 'action', label: 'Add Score', defaultParam: '25', paramPlaceholder: 'delta (e.g. 25)' },
  { kind: 'action_modify_hp', category: 'action', label: 'Modify HP', defaultParam: '20', paramPlaceholder: 'delta (+20 / -15)' },
  { kind: 'action_sfx', category: 'action', label: 'Play Retro SFX', defaultParam: 'coin', paramPlaceholder: 'coin / jump / attack / checkpoint' },
  { kind: 'action_shake', category: 'action', label: 'Shake Camera', defaultParam: '0.35,240', paramPlaceholder: 'intensity,ms' },
  { kind: 'action_hitstop', category: 'action', label: 'Hitstop Freeze', defaultParam: '55', paramPlaceholder: 'ms (e.g. 55)' },
  { kind: 'action_burst', category: 'action', label: 'Spawn Particle Burst', defaultParam: 'embers', paramPlaceholder: 'embers / arcane / dust / explosion' },
  { kind: 'action_dialogue', category: 'action', label: 'Start Dialogue', defaultParam: '', paramPlaceholder: 'dialogueAssetId' },
  { kind: 'action_give_item', category: 'action', label: 'Give Hotbar Item', defaultParam: 'Ember Gem|gem|1|score|50', paramPlaceholder: 'Name|icon|qty|effect|val' },
  { kind: 'action_teleport', category: 'action', label: 'Teleport Self', defaultParam: '0,2,0', paramPlaceholder: 'x,y,z' },
  { kind: 'action_anim_tag', category: 'action', label: 'Set Sprite Tag', defaultParam: 'attack', paramPlaceholder: 'idle / walk / attack' },
  { kind: 'action_play_clip', category: 'action', label: 'Play Anim Clip', defaultParam: '', paramPlaceholder: 'clip name' },
  { kind: 'action_log', category: 'action', label: 'Log Message', defaultParam: 'Blueprint fired!', paramPlaceholder: 'message' },
];

export function getVisualNodeCategory(kind: VisualNodeKind): VisualNodeCategory {
  if (kind.startsWith('trigger_')) return 'trigger';
  if (kind.startsWith('cond_')) return 'condition';
  return 'action';
}

export function createStarterVisualScriptGraph(): {
  nodes: VisualScriptNode[];
  edges: VisualScriptEdge[];
} {
  return {
    nodes: [
      {
        id: 'vn_trig_1',
        kind: 'trigger_key',
        label: 'On Key Press',
        x: 24,
        y: 36,
        param: 'KeyF',
      },
      {
        id: 'vn_cond_1',
        kind: 'cond_compare_score',
        label: 'If Score >=',
        x: 224,
        y: 36,
        param: '0',
      },
      {
        id: 'vn_act_1',
        kind: 'action_sfx',
        label: 'Play Retro SFX',
        x: 432,
        y: 16,
        param: 'coin',
      },
      {
        id: 'vn_act_2',
        kind: 'action_add_score',
        label: 'Add Score',
        x: 632,
        y: 16,
        param: '25',
      },
      {
        id: 'vn_act_3',
        kind: 'action_shake',
        label: 'Shake Camera',
        x: 632,
        y: 108,
        param: '0.28,180',
      },
    ],
    edges: [
      { id: 've_1', fromNodeId: 'vn_trig_1', fromPort: 'out', toNodeId: 'vn_cond_1' },
      { id: 've_2', fromNodeId: 'vn_cond_1', fromPort: 'true', toNodeId: 'vn_act_1' },
      { id: 've_3', fromNodeId: 'vn_act_1', fromPort: 'out', toNodeId: 'vn_act_2' },
      { id: 've_4', fromNodeId: 'vn_act_1', fromPort: 'out', toNodeId: 'vn_act_3' },
    ],
  };
}

export interface VisualGraphEvalHost {
  getScore: () => number;
  getHp: () => number;
  hasItem: (name: string) => boolean;
  random?: () => number;
  onAction: (node: VisualScriptNode) => void;
}

/**
 * Pure Blueprint graph traversal with cycle guard (max 48 hops per trigger).
 * Executes matching trigger entry nodes, branches on Condition `true`/`false` ports,
 * and fires Action chains in deterministic edge order.
 */
export function traverseVisualScriptGraph(
  nodes: VisualScriptNode[],
  edges: VisualScriptEdge[],
  entryKind: 'trigger_start' | 'trigger_update' | 'trigger_key' | 'trigger_enter',
  triggerArg: string | undefined,
  host: VisualGraphEvalHost
): number {
  if (!Array.isArray(nodes) || nodes.length === 0) return 0;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const entries = nodes.filter((n) => {
    if (n.kind !== entryKind) return false;
    if (entryKind === 'trigger_key' && n.param.trim()) {
      return n.param.trim().toLowerCase() === (triggerArg ?? '').toLowerCase();
    }
    if (entryKind === 'trigger_enter' && n.param.trim() && triggerArg) {
      return n.param.trim().toLowerCase() === triggerArg.toLowerCase();
    }
    return true;
  });

  if (entries.length === 0) return 0;

  let executedActions = 0;
  let steps = 0;
  const maxSteps = 48;

  const queue: string[] = [];
  for (const entry of entries) {
    for (const edge of edges) {
      if (edge.fromNodeId === entry.id && edge.fromPort === 'out') {
        queue.push(edge.toNodeId);
      }
    }
  }

  while (queue.length > 0 && steps < maxSteps) {
    steps += 1;
    const nextId = queue.shift()!;
    const node = nodeMap.get(nextId);
    if (!node) continue;

    const cat = getVisualNodeCategory(node.kind);
    if (cat === 'condition') {
      let passed = false;
      const threshold = parseFloat(node.param) || 0;
      if (node.kind === 'cond_compare_score') {
        passed = host.getScore() >= threshold;
      } else if (node.kind === 'cond_compare_hp') {
        passed = host.getHp() <= threshold;
      } else if (node.kind === 'cond_has_item') {
        passed = host.hasItem(node.param.trim());
      } else if (node.kind === 'cond_random') {
        const roll = (host.random ? host.random() : Math.random()) * 100;
        passed = roll < Math.max(0, Math.min(100, threshold));
      }
      const wantedPort = passed ? 'true' : 'false';
      for (const edge of edges) {
        if (edge.fromNodeId === node.id && edge.fromPort === wantedPort) {
          queue.push(edge.toNodeId);
        }
      }
    } else if (cat === 'action') {
      host.onAction(node);
      executedActions += 1;
      for (const edge of edges) {
        if (edge.fromNodeId === node.id && edge.fromPort === 'out') {
          queue.push(edge.toNodeId);
        }
      }
    }
  }

  return executedActions;
}

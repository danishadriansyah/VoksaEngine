import type {
  AnimatableProperty,
  AnimationClip,
  AnimationTrack,
  AnimatorCompareOp,
  AnimatorComponent,
  AnimatorState,
  KeyframeEasing,
  LightComponent,
  ShaderEffectComponent,
  SpriteRendererComponent,
} from '../types/components';
import type { EntityNode } from '../types/project';

export const ANIMATABLE_PROPERTIES: Array<{
  key: AnimatableProperty;
  label: string;
}> = [
  { key: 'position.x', label: 'Position X' },
  { key: 'position.y', label: 'Position Y' },
  { key: 'position.z', label: 'Position Z' },
  { key: 'rotation.x', label: 'Rotation X (deg)' },
  { key: 'rotation.y', label: 'Rotation Y (deg)' },
  { key: 'rotation.z', label: 'Rotation Z (deg)' },
  { key: 'scale.x', label: 'Scale X' },
  { key: 'scale.y', label: 'Scale Y' },
  { key: 'scale.z', label: 'Scale Z' },
  { key: 'sprite.opacity', label: 'Sprite Opacity' },
  { key: 'light.intensity', label: 'Light Intensity' },
  { key: 'shader.intensity', label: 'Shader FX Intensity' },
];

export function applyEasing(t: number, easing: KeyframeEasing): number {
  const c = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'step':
      return c >= 1 ? 1 : 0;
    case 'easeOut':
      return 1 - (1 - c) * (1 - c);
    case 'easeInOut':
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    case 'linear':
    default:
      return c;
  }
}

/**
 * Evaluates an AnimationTrack at a given time (seconds).
 * Returns null if the track has no keyframes.
 */
export function evaluateAnimationTrack(
  track: AnimationTrack,
  time: number
): number | null {
  if (!track.keyframes || track.keyframes.length === 0) return null;
  const sorted = [...track.keyframes].sort((a, b) => a.time - b.time);
  if (sorted.length === 1 || time <= sorted[0].time) {
    return sorted[0].value;
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.time) {
    return last.value;
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (time >= k0.time && time <= k1.time) {
      const span = Math.max(0.00001, k1.time - k0.time);
      const rawT = (time - k0.time) / span;
      const eased = applyEasing(rawT, k0.easing || 'linear');
      return k0.value + (k1.value - k0.value) * eased;
    }
  }
  return last.value;
}

export function readEntityProperty(
  entity: EntityNode,
  property: AnimatableProperty
): number {
  switch (property) {
    case 'position.x':
      return entity.transform.position[0];
    case 'position.y':
      return entity.transform.position[1];
    case 'position.z':
      return entity.transform.position[2];
    case 'rotation.x':
      return entity.transform.rotation[0];
    case 'rotation.y':
      return entity.transform.rotation[1];
    case 'rotation.z':
      return entity.transform.rotation[2];
    case 'scale.x':
      return entity.transform.scale[0];
    case 'scale.y':
      return entity.transform.scale[1];
    case 'scale.z':
      return entity.transform.scale[2];
    case 'sprite.opacity': {
      const sp = entity.components.find(
        (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
      );
      return sp ? sp.opacity : 1;
    }
    case 'light.intensity': {
      const l = entity.components.find(
        (c): c is LightComponent => c.type === 'Light'
      );
      return l ? l.intensity : 1;
    }
    case 'shader.intensity': {
      const sh = entity.components.find(
        (c): c is ShaderEffectComponent => c.type === 'ShaderEffect'
      );
      return sh ? sh.intensity : 0;
    }
  }
}

export function writeEntityProperty(
  entity: EntityNode,
  property: AnimatableProperty,
  value: number
): void {
  if (!Number.isFinite(value)) return;
  switch (property) {
    case 'position.x':
      entity.transform.position[0] = value;
      break;
    case 'position.y':
      entity.transform.position[1] = value;
      break;
    case 'position.z':
      entity.transform.position[2] = value;
      break;
    case 'rotation.x':
      entity.transform.rotation[0] = value;
      break;
    case 'rotation.y':
      entity.transform.rotation[1] = value;
      break;
    case 'rotation.z':
      entity.transform.rotation[2] = value;
      break;
    case 'scale.x':
      entity.transform.scale[0] = Math.max(0.01, value);
      break;
    case 'scale.y':
      entity.transform.scale[1] = Math.max(0.01, value);
      break;
    case 'scale.z':
      entity.transform.scale[2] = Math.max(0.01, value);
      break;
    case 'sprite.opacity': {
      const sp = entity.components.find(
        (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
      );
      if (sp) sp.opacity = Math.max(0, Math.min(1, value));
      break;
    }
    case 'light.intensity': {
      const l = entity.components.find(
        (c): c is LightComponent => c.type === 'Light'
      );
      if (l) l.intensity = Math.max(0, value);
      break;
    }
    case 'shader.intensity': {
      const sh = entity.components.find(
        (c): c is ShaderEffectComponent => c.type === 'ShaderEffect'
      );
      if (sh) sh.intensity = Math.max(0, Math.min(1, value));
      break;
    }
  }
}

export function applyAnimationClipAtTime(
  entity: EntityNode,
  clip: AnimationClip,
  time: number
): void {
  for (const track of clip.tracks) {
    const val = evaluateAnimationTrack(track, time);
    if (val !== null) {
      writeEntityProperty(entity, track.property, val);
    }
  }
}

export function evaluateAnimatorCondition(
  actual: number | boolean,
  op: AnimatorCompareOp,
  target: number | boolean
): boolean {
  if (typeof actual === 'boolean' || typeof target === 'boolean') {
    const a = Boolean(actual);
    const b = Boolean(target);
    return op === '!=' ? a !== b : a === b;
  }
  const a = Number(actual);
  const b = Number(target);
  switch (op) {
    case '>':
      return a > b;
    case '<':
      return a < b;
    case '!=':
      return Math.abs(a - b) > 0.0001;
    case '==':
    default:
      return Math.abs(a - b) <= 0.0001;
  }
}

/**
 * Resolves the next Animator state based on current state and parameter transition rules.
 */
export function resolveNextAnimatorState(
  animator: AnimatorComponent,
  currentStateId: string | null
): AnimatorState | null {
  if (!animator.states || animator.states.length === 0) return null;
  const activeId =
    currentStateId && animator.states.some((s) => s.id === currentStateId)
      ? currentStateId
      : animator.defaultStateId || animator.states[0].id;

  const paramMap = new Map<string, number | boolean>();
  for (const p of animator.parameters || []) {
    paramMap.set(p.name, p.value);
  }

  for (const tr of animator.transitions || []) {
    if (tr.fromStateId !== activeId && tr.fromStateId !== 'ANY') continue;
    if (tr.fromStateId === 'ANY' && tr.toStateId === activeId) continue;
    if (!paramMap.has(tr.paramName)) continue;
    const actual = paramMap.get(tr.paramName)!;
    if (evaluateAnimatorCondition(actual, tr.op, tr.targetValue)) {
      const nextState = animator.states.find((s) => s.id === tr.toStateId);
      if (nextState) return nextState;
    }
  }

  return animator.states.find((s) => s.id === activeId) ?? animator.states[0];
}

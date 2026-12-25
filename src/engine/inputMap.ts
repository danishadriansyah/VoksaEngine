import type { InputActionName, InputMapConfig } from '../types/project';

export const DEFAULT_INPUT_MAP: InputMapConfig = {
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  jump: ['Space'],
  dash: ['ShiftLeft', 'ShiftRight'],
  attack: ['KeyJ', 'Enter'],
  fire: ['KeyK'],
  interact: ['KeyE'],
  useItem: ['KeyQ', 'KeyU'],
  pause: ['Escape', 'KeyP'],
};

export const INPUT_ACTION_LIST: Array<{
  action: InputActionName;
  label: string;
}> = [
  { action: 'moveLeft', label: 'Move Left' },
  { action: 'moveRight', label: 'Move Right' },
  { action: 'moveUp', label: 'Move Up / Climb' },
  { action: 'moveDown', label: 'Move Down / Drop' },
  { action: 'jump', label: 'Jump' },
  { action: 'dash', label: 'Dash' },
  { action: 'attack', label: 'Melee Attack' },
  { action: 'fire', label: 'Fire Projectile' },
  { action: 'interact', label: 'Interact / Talk' },
  { action: 'useItem', label: 'Use Hotbar Item' },
  { action: 'pause', label: 'Pause Menu' },
];

export function resolveInputMap(
  custom?: Partial<InputMapConfig>
): InputMapConfig {
  const resolved = {} as InputMapConfig;
  for (const { action } of INPUT_ACTION_LIST) {
    const raw = custom?.[action];
    resolved[action] =
      Array.isArray(raw) && raw.length > 0
        ? [...raw]
        : [...DEFAULT_INPUT_MAP[action]];
  }
  return resolved;
}

export function isActionDown(
  keysDown: Set<string>,
  map: InputMapConfig,
  action: InputActionName
): boolean {
  const codes = map[action] ?? DEFAULT_INPUT_MAP[action];
  for (const code of codes) {
    if (keysDown.has(code)) return true;
  }
  return false;
}

export function wasActionPressed(
  keysPressed: Set<string>,
  map: InputMapConfig,
  action: InputActionName
): boolean {
  const codes = map[action] ?? DEFAULT_INPUT_MAP[action];
  for (const code of codes) {
    if (keysPressed.has(code)) return true;
  }
  return false;
}

export function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ShiftLeft':
      return 'L-Shift';
    case 'ShiftRight':
      return 'R-Shift';
    case 'ControlLeft':
      return 'L-Ctrl';
    case 'ControlRight':
      return 'R-Ctrl';
    case 'Escape':
      return 'Esc';
    default:
      return code;
  }
}

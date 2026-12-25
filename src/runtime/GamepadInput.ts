import type { RuntimeInputState } from './ScriptRunner';

export interface GamepadLike {
  axes: readonly number[];
  buttons: readonly ArrayLike<{ pressed: boolean; value?: number }>[number][];
}

/**
 * Maps a standard W3C Gamepad (Xbox / PlayStation / Switch Pro) snapshot
 * into Voksa Engine virtual key codes (WASD / Space / J / K / E / Q / Escape).
 */
export function mapGamepadToVirtualKeys(
  pad: { axes: readonly number[]; buttons: readonly { pressed: boolean }[] },
  deadzone = 0.24
): Set<string> {
  const keys = new Set<string>();
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  const btn = (i: number) => Boolean(pad.buttons[i]?.pressed);

  if (ax < -deadzone || btn(14)) keys.add('KeyA');
  if (ax > deadzone || btn(15)) keys.add('KeyD');
  if (ay < -deadzone || btn(12)) keys.add('KeyW');
  if (ay > deadzone || btn(13)) keys.add('KeyS');

  if (btn(0)) keys.add('Space'); // A / Cross -> Jump
  if (btn(2)) keys.add('KeyJ'); // X / Square -> Slash
  if (btn(1)) keys.add('KeyK'); // B / Circle -> Bolt
  if (btn(3)) keys.add('KeyE'); // Y / Triangle -> Interact / Talk
  if (btn(4) || btn(5)) keys.add('KeyQ'); // LB / RB -> Use Hotbar Item
  if (btn(6) || btn(7)) keys.add('ShiftLeft'); // LT / RT -> Dash
  if (btn(9)) keys.add('Escape'); // Start / Options -> Pause Menu

  return keys;
}

/**
 * Stateful poller that merges Gamepad API input cleanly into RuntimeInputState
 * without interfering with keyboard or mobile touch input.
 */
export class GamepadInputPoller {
  private prevKeys = new Set<string>();

  pollInto(input: RuntimeInputState): boolean {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.getGamepads !== 'function'
    ) {
      return false;
    }

    const pads = navigator.getGamepads();
    const activeKeys = new Set<string>();
    let connected = false;

    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      connected = true;
      for (const code of mapGamepadToVirtualKeys(pad)) {
        activeKeys.add(code);
      }
    }

    // Release keys no longer held on gamepad
    for (const oldKey of this.prevKeys) {
      if (!activeKeys.has(oldKey)) {
        input.keysDown.delete(oldKey);
      }
    }

    // Press newly active gamepad keys
    for (const key of activeKeys) {
      if (!this.prevKeys.has(key)) {
        input.keysPressedThisFrame.add(key);
      }
      input.keysDown.add(key);
    }

    this.prevKeys = activeKeys;
    return connected;
  }

  reset(): void {
    this.prevKeys.clear();
  }
}

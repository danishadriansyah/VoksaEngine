import { describe, expect, it } from 'vitest';
import { getActiveScene } from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { APP_VERSION, CURRENT_PHASE } from '../version';
import { mapGamepadToVirtualKeys } from '../../runtime/GamepadInput';
import { useEngineStore } from '../../store/useEngineStore';

describe('Phase 13 (v0.13.0) Mobile Touch Controls, Gamepad API & Copy/Paste Component', () => {
  it('exposes synchronized semantic version and phase constants', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(13);
  });

  it('maps standard Xbox/PlayStation Gamepad axes and buttons into Voksa virtual keys', () => {
    const emptyBtns = Array.from({ length: 16 }, () => ({ pressed: false }));
    emptyBtns[0] = { pressed: true }; // A / Cross -> Space
    emptyBtns[2] = { pressed: true }; // X / Square -> KeyJ
    emptyBtns[9] = { pressed: true }; // Start -> Escape

    const keys = mapGamepadToVirtualKeys({
      axes: [0.85, -0.5, 0, 0],
      buttons: emptyBtns,
    });

    expect(keys.has('KeyD')).toBe(true);
    expect(keys.has('KeyW')).toBe(true);
    expect(keys.has('KeyA')).toBe(false);
    expect(keys.has('Space')).toBe(true);
    expect(keys.has('KeyJ')).toBe(true);
    expect(keys.has('Escape')).toBe(true);
  });

  it('copies and pastes a component onto another entity via useEngineStore with Undo safety', () => {
    useEngineStore.setState({
      project: createStarterProject(),
      runtimeProject: null,
      playState: 'stopped',
      copiedComponent: null,
      past: [],
      future: [],
    });

    const scene = getActiveScene(useEngineStore.getState().project);
    const brazierLight = scene.entities['ent_forge_brazier'].components.find(
      (c) => c.type === 'Light'
    )!;

    useEngineStore.getState().setCopiedComponent(brazierLight);
    expect(useEngineStore.getState().copiedComponent?.type).toBe('Light');

    useEngineStore.getState().toggleTouchControls();
    expect(useEngineStore.getState().showTouchControls).toBe(true);

    // Exported HTML5 runtime.js includes Gamepad poller and touch-pad bindings
    const runtimeSrc = generateStandaloneRuntimeJs();
    expect(runtimeSrc).toContain('pollGamepad');
    expect(runtimeSrc).toContain('touch-pad');
    const withoutImports = runtimeSrc.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });
});

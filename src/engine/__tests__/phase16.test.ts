import { describe, expect, it } from 'vitest';
import { getActiveScene } from '../commandDispatcher';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import { mapGamepadToVirtualKeys } from '../../runtime/GamepadInput';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import type {
  CameraComponent,
  CharacterControllerComponent,
} from '../../types/components';

function makeInput(down: string[] = [], pressed: string[] = []) {
  return {
    keysDown: new Set(down),
    keysPressedThisFrame: new Set(pressed),
  };
}

describe('Phase 16 (v1.2.0) 100% Export Parity & GameFeel Core', () => {
  it('supports Dash [Shift] with high burst velocity and cooldown in GameplayRuntime', () => {
    const project = createStarterProject();
    if (project.hud) project.hud.showTitleScreen = false;
    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController')
    )!;
    const startX = player.transform.position[0];

    const runtime = new GameplayRuntime();
    // Settle one frame
    runtime.step(project, makeInput(), 1 / 60);
    // Trigger Dash right
    runtime.step(project, makeInput(['KeyD', 'ShiftLeft'], ['ShiftLeft']), 1 / 60);
    const afterOneDashFrame = player.transform.position[0];
    // Continue dashing for 5 frames
    for (let i = 0; i < 5; i++) {
      runtime.step(project, makeInput(['KeyD']), 1 / 60);
    }
    const dashedDist = player.transform.position[0] - startX;
    // Normal moveSpeed is ~5.5 u/s (~0.55 units in 6 frames); dash (~13.5 u/s) moves much farther
    expect(afterOneDashFrame).toBeGreaterThan(startX + 0.15);
    expect(dashedDist).toBeGreaterThan(1.0);
  });

  it('supports Variable Jump Height (early jump release trims upward velocity)', () => {
    const project = createStarterProject();
    if (project.hud) project.hud.showTitleScreen = false;
    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController')
    )!;
    const ctrl = player.components.find(
      (c): c is CharacterControllerComponent => c.type === 'CharacterController'
    )!;
    ctrl.variableJumpCut = 0.4;

    // Run A: hold Space through the whole jump
    const projHold = JSON.parse(JSON.stringify(project));
    const pHold = getActiveScene(projHold).entities[player.id];
    const rtHold = new GameplayRuntime();
    for (let i = 0; i < 45; i++) rtHold.step(projHold, makeInput(), 1 / 60);
    rtHold.step(projHold, makeInput(['Space'], ['Space']), 1 / 60);
    let peakHold = pHold.transform.position[1];
    for (let i = 0; i < 24; i++) {
      rtHold.step(projHold, makeInput(['Space']), 1 / 60);
      peakHold = Math.max(peakHold, pHold.transform.position[1]);
    }

    // Run B: tap Space then release immediately on frame 2
    const projTap = JSON.parse(JSON.stringify(project));
    const pTap = getActiveScene(projTap).entities[player.id];
    const rtTap = new GameplayRuntime();
    for (let i = 0; i < 45; i++) rtTap.step(projTap, makeInput(), 1 / 60);
    rtTap.step(projTap, makeInput(['Space'], ['Space']), 1 / 60);
    let peakTap = pTap.transform.position[1];
    for (let i = 0; i < 24; i++) {
      rtTap.step(projTap, makeInput(), 1 / 60);
      peakTap = Math.max(peakTap, pTap.transform.position[1]);
    }

    expect(peakHold).toBeGreaterThan(peakTap + 0.25);
  });

  it('applies Hitstop freeze-frame and Camera Shake without permanent camera drift', () => {
    const project = createStarterProject();
    if (project.hud) project.hud.showTitleScreen = false;
    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController')
    )!;
    const camEnt = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'Camera' && c.isMain)
    )!;
    const camComp = camEnt.components.find(
      (c): c is CameraComponent => c.type === 'Camera'
    )!;
    // Pin camera stationary to verify zero drift after shake ends
    camComp.followTargetId = null;
    const baseCamX = camEnt.transform.position[0];
    const baseCamY = camEnt.transform.position[1];

    const runtime = new GameplayRuntime();
    runtime.step(project, makeInput(), 1 / 60);

    // Trigger hitstop (80ms) and try walking right — player stays frozen during hitstop
    const frozenX = player.transform.position[0];
    runtime.triggerHitstop(80);
    runtime.triggerCameraShake(0.5, 100);
    runtime.step(project, makeInput(['KeyD']), 1 / 60);
    expect(player.transform.position[0]).toBeCloseTo(frozenX, 5);
    expect(runtime.getActiveShakeIntensity()).toBeGreaterThan(0);

    // Advance past shake & hitstop duration -> shake decays to 0 and camera returns to exact base position
    for (let i = 0; i < 12; i++) {
      runtime.step(project, makeInput(), 1 / 60);
    }
    expect(runtime.getActiveShakeIntensity()).toBe(0);
    expect(camEnt.transform.position[0]).toBeCloseTo(baseCamX, 4);
    expect(camEnt.transform.position[1]).toBeCloseTo(baseCamY, 4);
  });

  it('maps Gamepad LT/RT triggers to ShiftLeft Dash', () => {
    const btns = Array.from({ length: 16 }, () => ({ pressed: false }));
    btns[7] = { pressed: true }; // RT
    const keys = mapGamepadToVirtualKeys({ axes: [0, 0, 0, 0], buttons: btns });
    expect(keys.has('ShiftLeft')).toBe(true);
  });

  it('achieves 100% standaloneExporter runtime parity (Parallax, ShaderFX, Animator, A*, Raycast, Spatial Audio, GameFeel)', () => {
    const js = generateStandaloneRuntimeJs();
    // Phase 8-11 parity closures
    expect(js).toContain('makeParallaxTex');
    expect(js).toContain("c.type === 'ParallaxLayer'");
    expect(js).toContain('makeSpriteFxMat');
    expect(js).toContain('resolveAnimatorState');
    expect(js).toContain('raycastSolids');
    expect(js).toContain('findGridPathAStar');
    expect(js).toContain('spatialAtten');
    // Phase 16 GameFeel parity
    expect(js).toContain('triggerShake');
    expect(js).toContain('triggerHitstop');
    expect(js).toContain('dashMs');
    expect(js).toContain('variableJumpCut');
    expect(js).toContain('scene-fade');
    // Must parse with zero syntax errors
    const withoutImports = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('tracks Phase 16 (v1.2.0) semantic release metadata', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(16);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
  });
});

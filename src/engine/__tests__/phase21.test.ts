import { describe, expect, it } from 'vitest';
import {
  createDefaultComponent,
  executeSceneCommands,
  getActiveScene,
} from '../commandDispatcher';
import {
  createDefaultLocalization,
  cycleLocale,
  resolveLocalizedText,
} from '../localization';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import {
  GameplayRuntime,
  type RuntimeUiSnapshot,
} from '../../runtime/GameplayRuntime';
import type {
  CutsceneSequencerComponent,
  PressurePlateComponent,
} from '../../types/components';

function makeInput(down: string[] = [], pressed: string[] = []) {
  return {
    keysDown: new Set(down),
    keysPressedThisFrame: new Set(pressed),
  };
}

describe('Phase 21 (v1.7.0) Pushable Crates, Pressure Plates, Cutscene Sequencer & Offline Localization', () => {
  it('resolves @key strings across EN / ID / JP locales and supports UPDATE_LOCALIZATION command', () => {
    const loc = createDefaultLocalization();
    expect(resolveLocalizedText('@banner.welcome', loc)).toBe(
      'Welcome to the Forge Sanctum'
    );
    expect(resolveLocalizedText('Plain Text', loc)).toBe('Plain Text');

    const idLoc = { ...loc, activeLocale: cycleLocale('en') };
    expect(idLoc.activeLocale).toBe('id');
    expect(resolveLocalizedText('@banner.welcome', idLoc)).toBe(
      'Selamat Datang di Forge Sanctum'
    );

    const jpLoc = { ...loc, activeLocale: cycleLocale('id') };
    expect(jpLoc.activeLocale).toBe('jp');
    expect(resolveLocalizedText('@banner.welcome', jpLoc)).toBe(
      '鍛冶の聖域へようこそ'
    );

    const project = createStarterProject();
    const res = executeSceneCommands(project, [
      { type: 'UPDATE_LOCALIZATION', patch: { activeLocale: 'id' } },
    ]);
    expect(res.changed).toBe(true);
    expect(res.project.localization?.activeLocale).toBe('id');
  });

  it('lets player push a Pushable Crate onto a Pressure Plate to open a Gate entity', () => {
    const base = createStarterProject();
    if (base.hud) base.hud.showTitleScreen = false;

    const built = executeSceneCommands(base, [
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_puzzle_gate',
        name: 'Iron Gate',
        preset: 'mesh3d',
        transform: { position: [6, 1, 0] },
      },
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_puzzle_crate',
        name: 'Wooden Crate',
        preset: 'pushCrate',
        transform: { position: [1.0, 0.5, 0] },
      },
      {
        type: 'CREATE_ENTITY',
        entityId: 'ent_puzzle_plate',
        name: 'Stone Plate',
        preset: 'pressurePlate',
        transform: { position: [1.65, 0.5, 0] },
      },
    ]);
    const project = built.project;
    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController')
    )!;
    const plateComp = scene.entities['ent_puzzle_plate'].components.find(
      (c): c is PressurePlateComponent => c.type === 'PressurePlate'
    )!;
    plateComp.targetEntityId = 'ent_puzzle_gate';
    plateComp.action = 'hideTarget';
    plateComp.stayPressed = true;

    // Position player right next to the left side of the crate at floor level
    player.transform.position = [0.05, 0.5, 0];
    const startCrateX = scene.entities['ent_puzzle_crate'].transform.position[0];

    const rt = new GameplayRuntime();
    for (let i = 0; i < 35; i++) {
      rt.step(project, makeInput(['KeyD']), 1 / 60);
    }

    // Crate was pushed rightward onto the pressure plate -> Iron Gate opened (hidden)!
    expect(scene.entities['ent_puzzle_crate'].transform.position[0]).toBeGreaterThan(
      startCrateX + 0.35
    );
    expect(plateComp.pressed).toBe(true);
    expect(scene.entities['ent_puzzle_gate'].visible).toBe(false);
  });

  it('plays CutsceneSequencer cues with localized banner, letterbox bars, input lock, and shake', () => {
    const project = createStarterProject();
    if (project.hud) project.hud.showTitleScreen = false;
    project.localization = {
      ...createDefaultLocalization(),
      activeLocale: 'id',
    };
    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController')
    )!;
    const startPlayerX = player.transform.position[0];

    const csComp = createDefaultComponent('CutsceneSequencer', {
      cutsceneName: 'Sanctum Intro',
      playOnStart: true,
      lockPlayerInput: true,
      letterboxBars: true,
      steps: [
        { id: 's1', kind: 'banner', durationSec: 0.2, value: '@banner.welcome' },
        { id: 's2', kind: 'shake', durationSec: 0.15, value: '0.4,200' },
      ],
    }) as CutsceneSequencerComponent;

    scene.entities['ent_intro_cs'] = {
      id: 'ent_intro_cs',
      name: 'Intro Director',
      parentId: null,
      childIds: [],
      visible: true,
      locked: false,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      components: [csComp],
    };
    scene.rootIds.push('ent_intro_cs');

    let latestUi: RuntimeUiSnapshot | null = null;
    const rt = new GameplayRuntime({
      onUiChange: (snap) => {
        latestUi = snap;
      },
    });

    // Step 1: Cutscene auto-starts, locks player input, shows letterbox & Indonesian localized banner!
    rt.step(project, makeInput(['KeyD']), 1 / 60);
    expect(rt.isCutsceneActive()).toBe(true);
    expect(player.transform.position[0]).toBeCloseTo(startPlayerX, 4);
    expect(latestUi!.cutsceneLetterbox).toBe(true);
    expect(latestUi!.hud.bannerText).toBe('Selamat Datang di Forge Sanctum');

    // Step past banner into shake cue, then finish cutscene cleanly
    for (let i = 0; i < 30; i++) {
      rt.step(project, makeInput(), 1 / 60);
    }
    expect(rt.isCutsceneActive()).toBe(false);
    expect(latestUi!.cutsceneLetterbox).toBe(false);
  });

  it('embeds Pushable Crates, Pressure Plates, Cutscenes & Localization in standalone runtime.js', () => {
    const js = generateStandaloneRuntimeJs();
    expect(js).toContain('PressurePlate');
    expect(js).toContain('CutsceneSequencer');
    expect(js).toContain('c.pushable');
    expect(js).toContain('btn-lang');
    const withoutImports = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('tracks Phase 21 (v1.7.0) semantic release metadata', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(21);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
  });
});

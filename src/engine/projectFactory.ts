import type {
  DialogueAsset,
  SpritesheetAsset,
  VoksaProject,
  VoksaSpritesheetMetadata,
} from '../types/project';
import {
  createDefaultComponent,
  createDefaultHud,
  createDefaultSettings,
  createDefaultTransform,
  generateId,
} from './commandDispatcher';

/**
 * Generates a crisp procedural 32x32 8-frame Voksa Knight pixel-art spritesheet
 * formatted identically to Voksa Pixel's `_engine.zip` (`padding: 1`, `idle`/`walk`/`jump`/`attack` tags).
 */
export function createStarterKnightSpritesheetAsset(): SpritesheetAsset {
  const tileW = 32;
  const tileH = 32;
  const totalFrames = 8;
  const columns = 8;
  const padding = 1;
  const sheetWidth = padding + columns * (tileW + padding);
  const sheetHeight = padding + tileH + padding;

  const metadata: VoksaSpritesheetMetadata = {
    meta: {
      image: 'spritesheet.png',
      tileWidth: tileW,
      tileHeight: tileH,
      columns,
      totalFrames,
      padding,
    },
    frames: Array.from({ length: totalFrames }, (_, i) => ({
      index: i,
      x: padding + i * (tileW + padding),
      y: padding,
      w: tileW,
      h: tileH,
      durationMs: i < 2 ? 320 : i < 6 ? 110 : 140,
    })),
    tags: [
      { name: 'idle', from: 0, to: 1 },
      { name: 'walk', from: 2, to: 5 },
      { name: 'jump', from: 6, to: 6 },
      { name: 'attack', from: 7, to: 7 },
    ],
  };

  let imageDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = sheetWidth;
    canvas.height = sheetHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, sheetWidth, sheetHeight);

      const drawPx = (
        fx: number,
        fy: number,
        x: number,
        y: number,
        w: number,
        h: number,
        color: string
      ) => {
        ctx.fillStyle = color;
        ctx.fillRect(fx + x, fy + y, w, h);
      };

      for (let i = 0; i < totalFrames; i++) {
        const fx = padding + i * (tileW + padding);
        const fy = padding;
        const isIdle = i < 2;
        const isJump = i === 6;
        const isAttack = i === 7;
        const walkStep = i >= 2 && i <= 5 ? i - 2 : 0;

        const bob = isJump
          ? -2
          : isAttack
            ? 0
            : isIdle
              ? i === 1
                ? 1
                : 0
              : i % 2 === 1
                ? -1
                : 0;

        const leftLegY = isJump
          ? 23
          : walkStep === 1
            ? 24
            : walkStep === 3
              ? 26
              : 25;
        const rightLegY = isJump
          ? 22
          : walkStep === 3
            ? 24
            : walkStep === 1
              ? 26
              : 25;
        const capeSway = isJump
          ? 2
          : isAttack
            ? -1
            : isIdle
              ? i === 1
                ? 1
                : 0
              : walkStep % 2 === 0
                ? 1
                : -1;

        // Ground contact outline / boots
        drawPx(fx, fy, 10, leftLegY, 4, 6, '#14151d');
        drawPx(fx, fy, 11, leftLegY + 1, 2, 4, '#4e546a');
        drawPx(fx, fy, 18, rightLegY, 4, 6, '#14151d');
        drawPx(fx, fy, 19, rightLegY + 1, 2, 4, '#4e546a');

        // Forge Copper cape behind torso
        drawPx(fx, fy, 6 - capeSway, 13 + bob, 6, 12, '#7d3418');
        drawPx(fx, fy, 7 - capeSway, 14 + bob, 4, 10, '#e07a42');

        // Torso armor outline + steel chestplate
        drawPx(fx, fy, 10, 12 + bob, 12, 13, '#14151d');
        drawPx(fx, fy, 11, 13 + bob, 10, 11, '#58607a');
        drawPx(fx, fy, 12, 14 + bob, 8, 5, '#8c96b2');
        // Copper belt & chest emblem
        drawPx(fx, fy, 11, 21 + bob, 10, 2, '#e07a42');
        drawPx(fx, fy, 15, 16 + bob, 2, 3, '#ffb692');

        // Helmet & visor
        drawPx(fx, fy, 9, 4 + bob, 14, 10, '#14151d');
        drawPx(fx, fy, 10, 5 + bob, 12, 8, '#7c85a0');
        drawPx(fx, fy, 11, 5 + bob, 9, 3, '#b8c1d9');
        // Forge plume
        drawPx(fx, fy, 13, 1 + bob, 6, 3, '#e07a42');
        drawPx(fx, fy, 14, 2 + bob, 4, 2, '#ffb692');
        // Cyan visor eyes
        drawPx(fx, fy, 13, 9 + bob, 8, 3, '#11141c');
        drawPx(fx, fy, 14, 10 + bob, 2, 1, '#5cd6ed');
        drawPx(fx, fy, 18, 10 + bob, 2, 1, '#5cd6ed');

        if (isAttack) {
          // Extended sword + glowing Forge Copper slash arc
          drawPx(fx, fy, 21, 16, 9, 3, '#14151d');
          drawPx(fx, fy, 22, 17, 7, 1, '#ffffff');
          drawPx(fx, fy, 26, 10, 4, 4, '#ffb692');
          drawPx(fx, fy, 28, 13, 3, 7, '#e07a42');
          drawPx(fx, fy, 25, 20, 4, 4, '#ffb692');
        } else {
          // Upright sword on right hand
          const swordY =
            12 + bob + (walkStep === 1 ? -1 : walkStep === 3 ? 1 : 0);
          drawPx(fx, fy, 22, swordY, 3, 9, '#14151d');
          drawPx(fx, fy, 23, swordY + 1, 1, 7, '#dce4f5');
          drawPx(fx, fy, 21, swordY + 7, 5, 2, '#e07a42');
        }
      }

      imageDataUrl = canvas.toDataURL('image/png');
    }
  }

  return {
    id: 'asset_voksa_knight',
    name: 'Voksa Knight (Sample)',
    kind: 'spritesheet',
    imageDataUrl,
    sheetWidth,
    sheetHeight,
    metadata,
    sourceFilename: 'voksa_knight_engine.zip',
    importedAt: Date.now(),
  };
}

function buildStarterTiles(): Record<string, number> {
  const tiles: Record<string, number> = {};
  // Main stone floor strip from x=-7..8 at y=-1, z=0
  for (let x = -7; x <= 8; x++) {
    tiles[`${x},-1,0`] = x % 4 === 0 ? 4 : 1;
  }
  // Elevated stone & copper platforms to jump across
  tiles['2,1,0'] = 3;
  tiles['3,1,0'] = 3;
  tiles['4,1,0'] = 3;
  tiles['6,2,0'] = 6;
  tiles['7,2,0'] = 6;
  tiles['-4,1,0'] = 5;
  tiles['-5,1,0'] = 5;
  // Back wall obsidian pillars for HD-2D depth
  tiles['-6,0,0'] = 2;
  tiles['-6,1,0'] = 2;
  tiles['-6,2,0'] = 7;
  tiles['8,0,0'] = 2;
  tiles['8,1,0'] = 2;
  return tiles;
}

export function createStarterProject(): VoksaProject {
  const knightAsset = createStarterKnightSpritesheetAsset();
  const elderDialogue: DialogueAsset = {
    id: 'asset_dlg_elder',
    name: 'Sanctum Elder Dialogue',
    kind: 'dialogue',
    importedAt: Date.now(),
    startNodeId: 'dlg_start',
    nodes: [
      {
        id: 'dlg_start',
        speaker: 'Sanctum Elder',
        text: 'Welcome, Forge Knight! Jump across the copper platforms to ignite the Arcane Checkpoint ahead.',
        nextNodeId: 'dlg_choice',
      },
      {
        id: 'dlg_choice',
        speaker: 'Sanctum Elder',
        text: 'Before you go, choose a blessing from the Forge:',
        nextNodeId: null,
        choices: [
          {
            id: 'ch_ember',
            label: 'Claim +50 Ember Score',
            nextNodeId: 'dlg_ember',
            scoreDelta: 50,
          },
          {
            id: 'ch_heal',
            label: 'Restore +15 HP',
            nextNodeId: 'dlg_heal',
            hpDelta: 15,
          },
        ],
      },
      {
        id: 'dlg_ember',
        speaker: 'Sanctum Elder',
        text: 'The Forge burns bright within you! Strike with [J] and leap with [Space].',
        nextNodeId: null,
      },
      {
        id: 'dlg_heal',
        speaker: 'Sanctum Elder',
        text: 'Your armor is mended. Good luck on the sanctum platforms!',
        nextNodeId: null,
      },
    ],
  };

  const sceneId = 'scene_main';

  const heroId = 'ent_hero_sprite';
  const tilemapId = 'ent_level_tilemap';
  const backdropFloorId = 'ent_sanctum_floor';
  const brazierId = 'ent_forge_brazier';
  const elderNpcId = 'ent_elder_shrine';
  const checkpointId = 'ent_arcane_checkpoint';
  const pillarId = 'ent_obsidian_pillar';
  const sunId = 'ent_sun_light';
  const cyanLampId = 'ent_cyan_lamp';
  const camId = 'ent_main_camera';

  return {
    version: 1,
    id: generateId('vproj'),
    name: 'Forge Sanctum Demo',
    activeSceneId: sceneId,
    assets: {
      [knightAsset.id]: knightAsset,
      [elderDialogue.id]: elderDialogue,
    },
    settings: createDefaultSettings(),
    hud: {
      ...createDefaultHud(),
      hpCurrent: 85,
      hpMax: 100,
      scoreLabel: 'EMBER',
      scoreValue: 0,
    },
    scenes: [
      {
        id: sceneId,
        name: 'Main Scene (HD-2D)',
        cameraMode: '2.5D',
        backgroundColor: '#0f1118',
        ambientLightColor: '#8d9ec4',
        ambientLightIntensity: 0.68,
        fogEnabled: true,
        fogColor: '#0f1118',
        fogNear: 12,
        fogFar: 32,
        rootIds: [
          heroId,
          tilemapId,
          backdropFloorId,
          brazierId,
          elderNpcId,
          checkpointId,
          pillarId,
          sunId,
          cyanLampId,
          camId,
        ],
        entities: {
          [heroId]: {
            id: heroId,
            name: 'Voksa Knight',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [0, 0, 0],
              scale: [1.35, 1.35, 1.35],
            }),
            components: [
              createDefaultComponent('SpriteRenderer', {
                id: 'cmp_hero_sprite',
                assetId: knightAsset.id,
                activeTag: 'idle',
                playing: true,
                loop: true,
                playbackSpeed: 1,
                currentFrame: 0,
                pixelsPerUnit: 32,
                billboard: 'y-axis',
                lit: true,
                castShadow: true,
                receiveShadow: true,
                pivotY: 'bottom',
              }),
              createDefaultComponent('CharacterController', {
                id: 'cmp_hero_ctrl',
                mode: 'platformer',
                moveSpeed: 5.5,
                jumpForce: 9.6,
                gravity: -23,
                attackDurationMs: 260,
                idleTag: 'idle',
                walkTag: 'walk',
                jumpTag: 'jump',
                attackTag: 'attack',
                autoFlipX: true,
              }),
              createDefaultComponent('Collider', {
                id: 'cmp_hero_col',
                shape: 'box',
                size: [0.52, 0.88, 0.52],
                offset: [0, 0.44, 0],
                isTrigger: false,
              }),
              createDefaultComponent('ParticleEmitter', {
                id: 'cmp_hero_vfx',
                preset: 'dust',
                playing: false,
                loop: false,
                emitRate: 0,
                burstCount: 12,
                lifetime: 0.45,
                speed: 2.2,
                spread: 1.6,
                gravity: -2.0,
                startSize: 0.14,
                endSize: 0.02,
                startColor: '#ffb692',
                endColor: '#e07a42',
              }),
            ],
          },
          [tilemapId]: {
            id: tilemapId,
            name: 'Sanctum Tilemap',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [0, 0, 0],
            }),
            components: [
              createDefaultComponent('Tilemap', {
                id: 'cmp_level_tilemap',
                mode: '2d',
                cellSize: 1,
                assetId: null,
                autoColliders: true,
                tiles: buildStarterTiles(),
              }),
            ],
          },
          [backdropFloorId]: {
            id: backdropFloorId,
            name: 'Background Stage',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [0, -1.65, -2.2],
              scale: [22, 0.3, 8],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_floor_mesh',
                source: 'primitive',
                primitive: 'box',
                color: '#1b1e28',
                roughness: 0.9,
                metalness: 0.05,
                castShadow: false,
                receiveShadow: true,
              }),
            ],
          },
          [brazierId]: {
            id: brazierId,
            name: 'Forge Brazier VFX',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [2.8, 1.6, -0.6],
            }),
            components: [
              createDefaultComponent('ParticleEmitter', {
                id: 'cmp_brazier_embers',
                preset: 'embers',
                playing: true,
                loop: true,
                emitRate: 16,
                burstCount: 16,
                lifetime: 1.1,
                speed: 1.7,
                spread: 0.75,
                gravity: 1.1,
                startSize: 0.14,
                endSize: 0.02,
                startColor: '#ffb692',
                endColor: '#e07a42',
              }),
              createDefaultComponent('Light', {
                id: 'cmp_brazier_light',
                lightType: 'point',
                color: '#ff9b54',
                intensity: 4.0,
                distance: 9,
                castShadow: false,
                flicker: true,
                flickerSpeed: 8,
                flickerAmount: 0.25,
              }),
            ],
          },
          [elderNpcId]: {
            id: elderNpcId,
            name: 'Elder Shrine (NPC)',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [-2.4, 0, -0.2],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_elder_mesh',
                source: 'primitive',
                primitive: 'cylinder',
                color: '#255a69',
                roughness: 0.45,
                metalness: 0.35,
                castShadow: true,
                receiveShadow: true,
              }),
              createDefaultComponent('Collider', {
                id: 'cmp_elder_trig',
                shape: 'box',
                size: [2.2, 2.0, 2.0],
                offset: [0, 0.5, 0],
                isTrigger: true,
              }),
              createDefaultComponent('DialogueTrigger', {
                id: 'cmp_elder_dlg',
                dialogueAssetId: elderDialogue.id,
                interactKey: 'KeyE',
                autoTriggerOnEnter: false,
                promptText: 'Press [E] to Speak with Sanctum Elder',
              }),
              createDefaultComponent('ParticleEmitter', {
                id: 'cmp_elder_vfx',
                preset: 'arcane',
                playing: true,
                loop: true,
                emitRate: 10,
                burstCount: 12,
                lifetime: 1.4,
                speed: 1.1,
                spread: 1.2,
                gravity: 0.4,
                startSize: 0.11,
                endSize: 0.02,
                startColor: '#5cd6ed',
                endColor: '#818cf8',
              }),
            ],
          },
          [checkpointId]: {
            id: checkpointId,
            name: 'Arcane Checkpoint',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [6.5, 2.5, 0],
            }),
            components: [
              createDefaultComponent('Collider', {
                id: 'cmp_checkpoint_trig',
                shape: 'box',
                size: [1.4, 1.8, 1.4],
                offset: [0, 0.9, 0],
                isTrigger: true,
              }),
              createDefaultComponent('ParticleEmitter', {
                id: 'cmp_cp_burst',
                preset: 'explosion',
                playing: false,
                loop: false,
                emitRate: 0,
                burstCount: 36,
                lifetime: 0.75,
                speed: 5.0,
                spread: 3.0,
                gravity: -6.5,
                startSize: 0.2,
                endSize: 0.02,
                startColor: '#5cd6ed',
                endColor: '#ffb692',
              }),
              createDefaultComponent('EventGraph', {
                id: 'cmp_checkpoint_events',
                rules: [
                  {
                    id: 'rule_cp_log',
                    enabled: true,
                    trigger: 'onTriggerEnter',
                    triggerParam: 'Voksa Knight',
                    action: 'LOG_MESSAGE',
                    targetEntityId: 'self',
                    actionValue: 'Checkpoint Reached! +100 Ember & Arcane Burst!',
                  },
                  {
                    id: 'rule_cp_light',
                    enabled: true,
                    trigger: 'onTriggerEnter',
                    triggerParam: 'Voksa Knight',
                    action: 'SET_LIGHT_INTENSITY',
                    targetEntityId: cyanLampId,
                    actionValue: '12',
                  },
                  {
                    id: 'rule_cp_score',
                    enabled: true,
                    trigger: 'onTriggerEnter',
                    triggerParam: 'Voksa Knight',
                    action: 'ADD_SCORE',
                    targetEntityId: 'self',
                    actionValue: '100',
                  },
                  {
                    id: 'rule_cp_vfx',
                    enabled: true,
                    trigger: 'onTriggerEnter',
                    triggerParam: 'Voksa Knight',
                    action: 'SPAWN_PARTICLE_BURST',
                    targetEntityId: 'self',
                    actionValue: 'explosion',
                  },
                  {
                    id: 'rule_cp_sfx',
                    enabled: true,
                    trigger: 'onTriggerEnter',
                    triggerParam: 'Voksa Knight',
                    action: 'PLAY_SFX',
                    targetEntityId: 'self',
                    actionValue: 'checkpoint',
                  },
                ],
              }),
            ],
          },
          [pillarId]: {
            id: pillarId,
            name: 'Obsidian Pillar',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [-2.8, 1.2, -2.5],
              scale: [1.0, 4.2, 1.0],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_pillar_mesh',
                source: 'primitive',
                primitive: 'cylinder',
                color: '#2c3142',
                roughness: 0.72,
                metalness: 0.2,
                castShadow: true,
                receiveShadow: true,
              }),
            ],
          },
          [sunId]: {
            id: sunId,
            name: 'Forge Sun Light',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [6, 9, 5],
              rotation: [-45, 35, 0],
            }),
            components: [
              createDefaultComponent('Light', {
                id: 'cmp_sun_light',
                lightType: 'directional',
                color: '#ffe8d1',
                intensity: 2.3,
                castShadow: true,
              }),
            ],
          },
          [cyanLampId]: {
            id: cyanLampId,
            name: 'Arcane Cyan Light',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [6.5, 4.0, 0.8],
            }),
            components: [
              createDefaultComponent('Light', {
                id: 'cmp_cyan_light',
                lightType: 'point',
                color: '#5cd6ed',
                intensity: 4.5,
                distance: 12,
                castShadow: false,
                flicker: true,
                flickerSpeed: 4,
                flickerAmount: 0.15,
              }),
            ],
          },
          [camId]: {
            id: camId,
            name: 'Main Camera',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [0, 2.8, 8.6],
              rotation: [-14, 0, 0],
            }),
            components: [
              createDefaultComponent('Camera', {
                id: 'cmp_main_cam',
                projection: 'perspective',
                fov: 42,
                orthoSize: 4.5,
                near: 0.1,
                far: 120,
                isMain: true,
                followTargetId: heroId,
                followOffset: [0, 2.6, 8.6],
                followSmoothing: 7,
                useBounds: true,
                boundsMin: [-4, 1],
                boundsMax: [6, 7],
              }),
            ],
          },
        },
      },
    ],
  };
}

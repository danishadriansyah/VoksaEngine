import type {
  DialogueAsset,
  PrefabAsset,
  SpritesheetAsset,
  VoksaProject,
  VoksaSpritesheetMetadata,
} from '../types/project';
import {
  createDefaultComponent,
  createDefaultHud,
  createDefaultPostProcessing,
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

        drawPx(fx, fy, 10, leftLegY, 4, 6, '#14151d');
        drawPx(fx, fy, 11, leftLegY + 1, 2, 4, '#4e546a');
        drawPx(fx, fy, 18, rightLegY, 4, 6, '#14151d');
        drawPx(fx, fy, 19, rightLegY + 1, 2, 4, '#4e546a');

        drawPx(fx, fy, 6 - capeSway, 13 + bob, 6, 12, '#7d3418');
        drawPx(fx, fy, 7 - capeSway, 14 + bob, 4, 10, '#e07a42');

        drawPx(fx, fy, 10, 12 + bob, 12, 13, '#14151d');
        drawPx(fx, fy, 11, 13 + bob, 10, 11, '#58607a');
        drawPx(fx, fy, 12, 14 + bob, 8, 5, '#8c96b2');
        drawPx(fx, fy, 11, 21 + bob, 10, 2, '#e07a42');
        drawPx(fx, fy, 15, 16 + bob, 2, 3, '#ffb692');

        drawPx(fx, fy, 9, 4 + bob, 14, 10, '#14151d');
        drawPx(fx, fy, 10, 5 + bob, 12, 8, '#7c85a0');
        drawPx(fx, fy, 11, 5 + bob, 9, 3, '#b8c1d9');
        drawPx(fx, fy, 13, 1 + bob, 6, 3, '#e07a42');
        drawPx(fx, fy, 14, 2 + bob, 4, 2, '#ffb692');
        drawPx(fx, fy, 13, 9 + bob, 8, 3, '#11141c');
        drawPx(fx, fy, 14, 10 + bob, 2, 1, '#5cd6ed');
        drawPx(fx, fy, 18, 10 + bob, 2, 1, '#5cd6ed');

        if (isAttack) {
          drawPx(fx, fy, 21, 16, 9, 3, '#14151d');
          drawPx(fx, fy, 22, 17, 7, 1, '#ffffff');
          drawPx(fx, fy, 26, 10, 4, 4, '#ffb692');
          drawPx(fx, fy, 28, 13, 3, 7, '#e07a42');
          drawPx(fx, fy, 25, 20, 4, 4, '#ffb692');
        } else {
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

/**
 * Generates a crisp 4-frame 24x24 Shadow Slime enemy pixel spritesheet.
 */
export function createStarterSlimeSpritesheetAsset(): SpritesheetAsset {
  const tileW = 24;
  const tileH = 24;
  const totalFrames = 4;
  const padding = 1;
  const sheetWidth = padding + totalFrames * (tileW + padding);
  const sheetHeight = padding + tileH + padding;

  const metadata: VoksaSpritesheetMetadata = {
    meta: {
      image: 'slime_spritesheet.png',
      tileWidth: tileW,
      tileHeight: tileH,
      columns: totalFrames,
      totalFrames,
      padding,
    },
    frames: Array.from({ length: totalFrames }, (_, i) => ({
      index: i,
      x: padding + i * (tileW + padding),
      y: padding,
      w: tileW,
      h: tileH,
      durationMs: 150,
    })),
    tags: [
      { name: 'idle', from: 0, to: 1 },
      { name: 'walk', from: 0, to: 3 },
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
      for (let i = 0; i < totalFrames; i++) {
        const fx = padding + i * (tileW + padding);
        const fy = padding;
        const squash = i % 2 === 1 ? 2 : 0;
        const topY = 9 + squash;
        const h = 14 - squash;
        const w = 16 + squash * 2;
        const x0 = 12 - Math.floor(w / 2);

        // Outline
        ctx.fillStyle = '#180c24';
        ctx.fillRect(fx + x0 - 1, fy + topY, w + 2, h);
        ctx.fillRect(fx + x0 + 1, fy + topY - 1, w - 2, 2);
        // Body
        ctx.fillStyle = '#7e22ce';
        ctx.fillRect(fx + x0, fy + topY, w, h - 1);
        // Highlight
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(fx + x0 + 2, fy + topY + 1, Math.max(4, w - 6), 3);
        // Glowing red eyes
        ctx.fillStyle = '#f87171';
        ctx.fillRect(fx + x0 + 4, fy + topY + 5, 2, 3);
        ctx.fillRect(fx + x0 + w - 6, fy + topY + 5, 2, 3);
      }
      imageDataUrl = canvas.toDataURL('image/png');
    }
  }

  return {
    id: 'asset_shadow_slime',
    name: 'Shadow Slime (Enemy)',
    kind: 'spritesheet',
    imageDataUrl,
    sheetWidth,
    sheetHeight,
    metadata,
    sourceFilename: 'shadow_slime_engine.zip',
    importedAt: Date.now(),
  };
}

function buildLevel1Tiles(): Record<string, number> {
  const tiles: Record<string, number> = {};
  for (let x = -7; x <= 9; x++) {
    tiles[`${x},-1,0`] = x % 4 === 0 ? 4 : 1;
  }
  tiles['2,1,0'] = 3;
  tiles['3,1,0'] = 3;
  tiles['4,1,0'] = 3;
  tiles['6,2,0'] = 6;
  tiles['7,2,0'] = 6;
  tiles['8,2,0'] = 6;
  tiles['-4,1,0'] = 5;
  tiles['-5,1,0'] = 5;
  tiles['-6,0,0'] = 2;
  tiles['-6,1,0'] = 2;
  tiles['-6,2,0'] = 7;
  tiles['9,0,0'] = 2;
  tiles['9,1,0'] = 2;
  return tiles;
}

function buildLevel2Tiles(): Record<string, number> {
  const tiles: Record<string, number> = {};
  for (let x = -5; x <= 10; x++) {
    tiles[`${x},-1,0`] = 2;
  }
  tiles['1,1,0'] = 6;
  tiles['2,1,0'] = 6;
  tiles['3,1,0'] = 6;
  tiles['5,2,0'] = 3;
  tiles['6,2,0'] = 3;
  tiles['7,2,0'] = 3;
  tiles['8,3,0'] = 3;
  tiles['9,3,0'] = 3;
  tiles['-5,0,0'] = 7;
  tiles['-5,1,0'] = 7;
  tiles['-5,2,0'] = 7;
  tiles['10,0,0'] = 7;
  tiles['10,1,0'] = 7;
  tiles['10,2,0'] = 7;
  return tiles;
}

export function createStarterProject(): VoksaProject {
  const knightAsset = createStarterKnightSpritesheetAsset();
  const slimeAsset = createStarterSlimeSpritesheetAsset();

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
        text: 'Welcome, Forge Knight! Defeat the Shadow Slime with [J] Slash or [K] Forge Bolt, then enter the Portal to Level 2.',
        nextNodeId: 'dlg_choice',
      },
      {
        id: 'dlg_choice',
        speaker: 'Sanctum Elder',
        text: 'Before you venture into the Obsidian Vault, choose a blessing:',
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
            label: 'Restore +20 HP',
            nextNodeId: 'dlg_heal',
            hpDelta: 20,
          },
        ],
      },
      {
        id: 'dlg_ember',
        speaker: 'Sanctum Elder',
        text: 'The Forge burns bright! Press [F5] anytime to quick-save your progress.',
        nextNodeId: null,
      },
      {
        id: 'dlg_heal',
        speaker: 'Sanctum Elder',
        text: 'Your armor is mended. Claim the Forge Relic in Level 2!',
        nextNodeId: null,
      },
    ],
  };

  const boltPrefab: PrefabAsset = {
    id: 'prefab_forge_bolt',
    name: 'Forge Bolt (Projectile)',
    kind: 'prefab',
    importedAt: Date.now(),
    template: {
      name: 'Forge Bolt',
      visible: true,
      locked: false,
      transform: createDefaultTransform({ scale: [0.32, 0.32, 0.32] }),
      components: [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'sphere',
          color: '#ffb692',
          roughness: 0.2,
          metalness: 0.4,
          castShadow: false,
        }),
        createDefaultComponent('Projectile', {
          speed: 12,
          direction: [1, 0, 0],
          damage: 25,
          lifetime: 1.4,
          owner: 'player',
          destroyOnHit: true,
        }),
        createDefaultComponent('ParticleEmitter', {
          preset: 'embers',
          playing: true,
          loop: true,
          emitRate: 24,
          lifetime: 0.35,
          speed: 0.8,
          startSize: 0.1,
          endSize: 0.01,
        }),
      ],
    },
  };

  const slimePrefab: PrefabAsset = {
    id: 'prefab_shadow_slime',
    name: 'Shadow Slime (Prefab)',
    kind: 'prefab',
    importedAt: Date.now(),
    template: {
      name: 'Shadow Slime',
      visible: true,
      locked: false,
      transform: createDefaultTransform({ scale: [1.15, 1.15, 1.15] }),
      components: [
        createDefaultComponent('SpriteRenderer', {
          assetId: slimeAsset.id,
          activeTag: 'walk',
          playing: true,
          loop: true,
          pixelsPerUnit: 24,
          billboard: 'y-axis',
          lit: true,
          castShadow: true,
          receiveShadow: true,
          pivotY: 'bottom',
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [0.68, 0.65, 0.68],
          offset: [0, 0.33, 0],
          isTrigger: false,
        }),
        createDefaultComponent('Health', {
          current: 50,
          max: 50,
          invincibilityMs: 300,
          syncWithHud: false,
          destroyOnZero: true,
          scoreOnDefeat: 75,
          dropPrefabId: null,
        }),
        createDefaultComponent('EnemyAI', {
          behavior: 'chase',
          moveSpeed: 2.0,
          patrolDistance: 2.0,
          detectRange: 4.5,
          contactDamage: 15,
          knockbackForce: 5.5,
          gravity: -22,
          autoFlipX: true,
        }),
        createDefaultComponent('ParticleEmitter', {
          preset: 'explosion',
          playing: false,
          loop: false,
          emitRate: 0,
          burstCount: 24,
          startColor: '#c084fc',
          endColor: '#f87171',
        }),
      ],
    },
  };

  const scene1Id = 'scene_main';
  const scene2Id = 'scene_vault';

  const makeHeroEntity = (id: string, startPos: [number, number, number]) => ({
    id,
    name: 'Voksa Knight',
    parentId: null,
    childIds: [],
    visible: true,
    locked: false,
    transform: createDefaultTransform({
      position: startPos,
      scale: [1.35, 1.35, 1.35],
    }),
    components: [
      createDefaultComponent('SpriteRenderer', {
        id: `${id}_sprite`,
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
        animationEvents: [
          { id: `${id}_ev_step`, frameIndex: 3, action: 'SPAWN_PARTICLE', value: 'dust' },
          { id: `${id}_ev_slash`, frameIndex: 7, action: 'SPAWN_PARTICLE', value: 'embers' },
        ],
      }),
      createDefaultComponent('CharacterController', {
        id: `${id}_ctrl`,
        mode: 'platformer',
        moveSpeed: 5.5,
        jumpForce: 9.6,
        gravity: -23,
        attackDurationMs: 260,
        attackDamage: 25,
        attackRange: 1.45,
        attackKnockback: 5.5,
        projectilePrefabId: boltPrefab.id,
        idleTag: 'idle',
        walkTag: 'walk',
        jumpTag: 'jump',
        attackTag: 'attack',
        autoFlipX: true,
      }),
      createDefaultComponent('Health', {
        id: `${id}_hp`,
        current: 100,
        max: 100,
        invincibilityMs: 850,
        syncWithHud: true,
        destroyOnZero: false,
        scoreOnDefeat: 0,
        dropPrefabId: null,
      }),
      createDefaultComponent('Collider', {
        id: `${id}_col`,
        shape: 'box',
        size: [0.52, 0.88, 0.52],
        offset: [0, 0.44, 0],
        isTrigger: false,
      }),
      createDefaultComponent('ParticleEmitter', {
        id: `${id}_vfx`,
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
      createDefaultComponent('Animator', {
        id: `${id}_animator`,
      }),
    ],
  });

  const makeSlimeEntity = (
    id: string,
    name: string,
    pos: [number, number, number],
    speed = 2.0,
    hp = 50
  ) => ({
    id,
    name,
    parentId: null,
    childIds: [],
    prefabId: slimePrefab.id,
    visible: true,
    locked: false,
    transform: createDefaultTransform({
      position: pos,
      scale: [1.15, 1.15, 1.15],
    }),
    components: [
      createDefaultComponent('SpriteRenderer', {
        id: `${id}_sp`,
        assetId: slimeAsset.id,
        activeTag: 'walk',
        playing: true,
        loop: true,
        pixelsPerUnit: 24,
        billboard: 'y-axis',
        lit: true,
        castShadow: true,
        receiveShadow: true,
        pivotY: 'bottom',
      }),
      createDefaultComponent('Collider', {
        id: `${id}_col`,
        shape: 'box',
        size: [0.68, 0.65, 0.68],
        offset: [0, 0.33, 0],
        isTrigger: false,
      }),
      createDefaultComponent('Health', {
        id: `${id}_hp`,
        current: hp,
        max: hp,
        invincibilityMs: 280,
        syncWithHud: false,
        destroyOnZero: true,
        scoreOnDefeat: 75,
        dropPrefabId: null,
      }),
      createDefaultComponent('EnemyAI', {
        id: `${id}_ai`,
        behavior: 'chase',
        moveSpeed: speed,
        patrolDistance: 2.0,
        detectRange: 4.5,
        contactDamage: 15,
        knockbackForce: 5.5,
        gravity: -22,
        autoFlipX: true,
      }),
      createDefaultComponent('ParticleEmitter', {
        id: `${id}_vfx`,
        preset: 'explosion',
        playing: false,
        loop: false,
        emitRate: 0,
        burstCount: 24,
        startColor: '#c084fc',
        endColor: '#f87171',
      }),
    ],
  });

  const heroId = 'ent_hero_sprite';
  const tilemapId = 'ent_level_tilemap';
  const parallaxId = 'ent_parallax_vista';
  const movingPlatId = 'ent_moving_platform';
  const backdropFloorId = 'ent_sanctum_floor';
  const slime1Id = 'ent_slime_guard';
  const brazierId = 'ent_forge_brazier';
  const elderNpcId = 'ent_elder_shrine';
  const checkpointId = 'ent_arcane_checkpoint';
  const portalId = 'ent_level2_portal';
  const pillarId = 'ent_obsidian_pillar';
  const sunId = 'ent_sun_light';
  const cyanLampId = 'ent_cyan_lamp';
  const camId = 'ent_main_camera';

  return {
    version: 1,
    id: generateId('vproj'),
    name: 'Forge Sanctum Demo',
    activeSceneId: scene1Id,
    assets: {
      [knightAsset.id]: knightAsset,
      [slimeAsset.id]: slimeAsset,
      [elderDialogue.id]: elderDialogue,
      [boltPrefab.id]: boltPrefab,
      [slimePrefab.id]: slimePrefab,
    },
    settings: createDefaultSettings(),
    hud: {
      ...createDefaultHud(),
      hpCurrent: 100,
      hpMax: 100,
      scoreLabel: 'EMBER',
      scoreValue: 0,
    },
    scenes: [
      {
        id: scene1Id,
        name: 'Sanctum Courtyard (Lv.1)',
        cameraMode: '2.5D',
        backgroundColor: '#0f1118',
        ambientLightColor: '#8d9ec4',
        ambientLightIntensity: 0.68,
        fogEnabled: true,
        fogColor: '#0f1118',
        fogNear: 12,
        fogFar: 32,
        postProcessing: createDefaultPostProcessing(),
        rootIds: [
          heroId,
          slime1Id,
          tilemapId,
          parallaxId,
          movingPlatId,
          backdropFloorId,
          brazierId,
          elderNpcId,
          checkpointId,
          portalId,
          pillarId,
          sunId,
          cyanLampId,
          camId,
        ],
        entities: {
          [heroId]: makeHeroEntity(heroId, [0, 0, 0]),
          [slime1Id]: makeSlimeEntity(slime1Id, 'Shadow Slime', [3.2, 1.8, 0], 1.8, 50),
          [tilemapId]: {
            id: tilemapId,
            name: 'Sanctum Tilemap',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({ position: [0, 0, 0] }),
            components: [
              createDefaultComponent('Tilemap', {
                id: 'cmp_level_tilemap',
                mode: '2d',
                cellSize: 1,
                assetId: null,
                autoColliders: true,
                autoTile: true,
                activeLayerId: 'layer_terrain',
                layers: [
                  {
                    id: 'layer_bg',
                    name: 'Background',
                    visible: true,
                    collidable: false,
                    zOffset: -0.65,
                    opacity: 0.7,
                    tiles: {
                      '-4,0,0': 7,
                      '-4,1,0': 7,
                      '-4,2,0': 7,
                      '4,0,0': 7,
                      '4,1,0': 7,
                      '4,2,0': 7,
                    },
                  },
                  {
                    id: 'layer_terrain',
                    name: 'Terrain',
                    visible: true,
                    collidable: true,
                    zOffset: 0,
                    opacity: 1,
                    tiles: buildLevel1Tiles(),
                  },
                  {
                    id: 'layer_fg',
                    name: 'Foreground',
                    visible: true,
                    collidable: false,
                    zOffset: 0.55,
                    opacity: 1,
                    tiles: {},
                  },
                ],
                tiles: buildLevel1Tiles(),
              }),
            ],
          },
          [parallaxId]: {
            id: parallaxId,
            name: 'Sanctum Parallax Vista',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({ position: [0, 2.2, 0] }),
            components: [
              createDefaultComponent('ParallaxLayer', {
                id: 'cmp_parallax_vista',
                preset: 'sanctum_pillars',
                scrollFactorX: 0.25,
                scrollFactorY: 0.08,
                autoScrollX: 0.005,
                depthZ: -5.5,
                width: 38,
                height: 12,
                repeatX: 4,
                tint: '#ffffff',
                opacity: 0.88,
              }),
            ],
          },
          [movingPlatId]: {
            id: movingPlatId,
            name: 'Forge Lift Platform',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [-1.2, 2.3, 0],
              scale: [2.2, 0.35, 1.0],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_lift_mesh',
                source: 'primitive',
                primitive: 'box',
                color: '#c96832',
                roughness: 0.5,
                metalness: 0.35,
                castShadow: true,
                receiveShadow: true,
              }),
              createDefaultComponent('Collider', {
                id: 'cmp_lift_col',
                shape: 'box',
                size: [1, 1, 1],
                offset: [0, 0, 0],
                isTrigger: false,
                oneWay: true,
                slope: 'none',
              }),
              createDefaultComponent('MovingPlatform', {
                id: 'cmp_lift_mover',
                waypoints: [
                  [0, 0, 0],
                  [2.6, 0, 0],
                ],
                speed: 1.5,
                pauseMs: 500,
                mode: 'pingpong',
                carryPlayer: true,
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
              scale: [24, 0.3, 8],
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
            transform: createDefaultTransform({ position: [2.8, 1.6, -0.6] }),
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
            transform: createDefaultTransform({ position: [-2.4, 0, -0.2] }),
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
            transform: createDefaultTransform({ position: [6.2, 2.5, 0] }),
            components: [
              createDefaultComponent('AnimationPlayer', {
                id: 'cmp_checkpoint_anim',
                activeClipId: 'clip_cp_hover',
                playOnStart: true,
                speed: 1,
                clips: [
                  {
                    id: 'clip_cp_hover',
                    name: 'Crystal Hover',
                    duration: 2.4,
                    loop: true,
                    tracks: [
                      {
                        id: 'trk_cp_y',
                        property: 'position.y',
                        keyframes: [
                          { id: 'kf_cp_1', time: 0, value: 2.5, easing: 'easeInOut' },
                          { id: 'kf_cp_2', time: 1.2, value: 2.85, easing: 'easeInOut' },
                          { id: 'kf_cp_3', time: 2.4, value: 2.5, easing: 'easeInOut' },
                        ],
                      },
                      {
                        id: 'trk_cp_ry',
                        property: 'rotation.y',
                        keyframes: [
                          { id: 'kf_cp_r1', time: 0, value: 0, easing: 'linear' },
                          { id: 'kf_cp_r2', time: 2.4, value: 360, easing: 'linear' },
                        ],
                      },
                    ],
                  },
                ],
              }),
              createDefaultComponent('Collider', {
                id: 'cmp_checkpoint_trig',
                shape: 'box',
                size: [1.2, 1.8, 1.4],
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
          [portalId]: {
            id: portalId,
            name: 'Vault Portal (To Lv.2)',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [7.8, 3.1, -0.15],
              scale: [0.85, 1.4, 0.45],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_portal_mesh',
                source: 'primitive',
                primitive: 'cylinder',
                color: '#5cd6ed',
                roughness: 0.2,
                metalness: 0.6,
              }),
              createDefaultComponent('Collider', {
                id: 'cmp_portal_col',
                shape: 'box',
                size: [1.4, 1.6, 1.8],
                offset: [0, 0, 0],
                isTrigger: true,
              }),
              createDefaultComponent('PortalTrigger', {
                id: 'cmp_portal_trig',
                targetSceneId: scene2Id,
                spawnPosition: [-3, 0.2, 0],
                requireInteract: true,
                interactKey: 'KeyE',
                promptText: 'Press [E] to Enter Obsidian Vault (Lv.2)',
                isVictoryGoal: false,
              }),
              createDefaultComponent('ParticleEmitter', {
                id: 'cmp_portal_vfx',
                preset: 'arcane',
                playing: true,
                loop: true,
                emitRate: 18,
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
            transform: createDefaultTransform({ position: [6.5, 4.0, 0.8] }),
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
                boundsMax: [7, 7],
              }),
            ],
          },
        },
      },
      {
        id: scene2Id,
        name: 'Obsidian Vault (Lv.2)',
        cameraMode: '2.5D',
        backgroundColor: '#110d1b',
        ambientLightColor: '#a78bfa',
        ambientLightIntensity: 0.58,
        fogEnabled: true,
        fogColor: '#110d1b',
        fogNear: 10,
        fogFar: 28,
        postProcessing: {
          ...createDefaultPostProcessing(),
          bloomStrength: 0.55,
          vignetteIntensity: 0.42,
        },
        rootIds: [
          'ent_lv2_hero',
          'ent_lv2_slime_a',
          'ent_lv2_slime_b',
          'ent_lv2_tilemap',
          'ent_lv2_relic',
          'ent_lv2_sun',
          'ent_lv2_torch',
          'ent_lv2_cam',
        ],
        entities: {
          ent_lv2_hero: makeHeroEntity('ent_lv2_hero', [-3, 0.2, 0]),
          ent_lv2_slime_a: makeSlimeEntity(
            'ent_lv2_slime_a',
            'Vault Slime Scout',
            [2.0, 1.8, 0],
            2.3,
            50
          ),
          ent_lv2_slime_b: makeSlimeEntity(
            'ent_lv2_slime_b',
            'Vault Slime Captain',
            [6.0, 2.8, 0],
            2.8,
            75
          ),
          ent_lv2_tilemap: {
            id: 'ent_lv2_tilemap',
            name: 'Vault Tilemap',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({ position: [0, 0, 0] }),
            components: [
              createDefaultComponent('Tilemap', {
                id: 'cmp_lv2_tilemap',
                mode: '2d',
                cellSize: 1,
                assetId: null,
                autoColliders: true,
                tiles: buildLevel2Tiles(),
              }),
            ],
          },
          ent_lv2_relic: {
            id: 'ent_lv2_relic',
            name: 'Forge Relic (Victory)',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [8.8, 4.1, 0],
              scale: [0.7, 0.7, 0.7],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_relic_mesh',
                source: 'primitive',
                primitive: 'sphere',
                color: '#ffb692',
                roughness: 0.2,
                metalness: 0.7,
              }),
              createDefaultComponent('Collider', {
                id: 'cmp_relic_col',
                shape: 'box',
                size: [1.6, 1.8, 1.6],
                offset: [0, 0, 0],
                isTrigger: true,
              }),
              createDefaultComponent('PortalTrigger', {
                id: 'cmp_relic_goal',
                targetSceneId: '',
                spawnPosition: [0, 0, 0],
                requireInteract: false,
                interactKey: 'KeyE',
                promptText: 'Claim Forge Relic',
                isVictoryGoal: true,
              }),
              createDefaultComponent('ParticleEmitter', {
                id: 'cmp_relic_vfx',
                preset: 'embers',
                playing: true,
                loop: true,
                emitRate: 22,
                startColor: '#fbbf24',
                endColor: '#e07a42',
              }),
            ],
          },
          ent_lv2_sun: {
            id: 'ent_lv2_sun',
            name: 'Vault Light',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [5, 8, 5],
              rotation: [-45, 30, 0],
            }),
            components: [
              createDefaultComponent('Light', {
                id: 'cmp_lv2_sun',
                lightType: 'directional',
                color: '#e9d5ff',
                intensity: 2.0,
                castShadow: true,
              }),
            ],
          },
          ent_lv2_torch: {
            id: 'ent_lv2_torch',
            name: 'Relic Glow',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({ position: [8.5, 4.8, 1.2] }),
            components: [
              createDefaultComponent('Light', {
                id: 'cmp_lv2_torch',
                lightType: 'point',
                color: '#ffb692',
                intensity: 7.0,
                distance: 12,
                castShadow: false,
                flicker: true,
                flickerSpeed: 7,
                flickerAmount: 0.25,
              }),
            ],
          },
          ent_lv2_cam: {
            id: 'ent_lv2_cam',
            name: 'Vault Camera',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [-2, 2.8, 8.6],
              rotation: [-14, 0, 0],
            }),
            components: [
              createDefaultComponent('Camera', {
                id: 'cmp_lv2_cam',
                projection: 'perspective',
                fov: 42,
                orthoSize: 4.5,
                near: 0.1,
                far: 120,
                isMain: true,
                followTargetId: 'ent_lv2_hero',
                followOffset: [0, 2.6, 8.6],
                followSmoothing: 7,
                useBounds: true,
                boundsMin: [-3, 1],
                boundsMax: [8, 7],
              }),
            ],
          },
        },
      },
    ],
  };
}

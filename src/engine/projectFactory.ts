import type {
  SpritesheetAsset,
  VoksaProject,
  VoksaSpritesheetMetadata,
} from '../types/project';
import {
  createDefaultComponent,
  createDefaultSettings,
  createDefaultTransform,
  generateId,
} from './commandDispatcher';

/**
 * Generates a crisp procedural 32x32 6-frame Voksa Knight pixel-art spritesheet
 * formatted identically to Voksa Pixel's `_engine.zip` (`padding: 1`, `idle` + `walk` tags).
 */
export function createStarterKnightSpritesheetAsset(): SpritesheetAsset {
  const tileW = 32;
  const tileH = 32;
  const totalFrames = 6;
  const columns = 6;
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
      durationMs: i < 2 ? 320 : 120,
    })),
    tags: [
      { name: 'idle', from: 0, to: 1 },
      { name: 'walk', from: 2, to: 5 },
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
        const bob = isIdle ? (i === 1 ? 1 : 0) : i % 2 === 1 ? -1 : 0;
        const walkStep = isIdle ? 0 : i - 2; // 0..3
        const leftLegY = walkStep === 1 ? 24 : walkStep === 3 ? 26 : 25;
        const rightLegY = walkStep === 3 ? 24 : walkStep === 1 ? 26 : 25;
        const capeSway = isIdle ? (i === 1 ? 1 : 0) : walkStep % 2 === 0 ? 1 : -1;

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

        // Sword on right hand
        const swordY = 12 + bob + (walkStep === 1 ? -1 : walkStep === 3 ? 1 : 0);
        drawPx(fx, fy, 22, swordY, 3, 9, '#14151d');
        drawPx(fx, fy, 23, swordY + 1, 1, 7, '#dce4f5');
        drawPx(fx, fy, 21, swordY + 7, 5, 2, '#e07a42');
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

export function createStarterProject(): VoksaProject {
  const knightAsset = createStarterKnightSpritesheetAsset();
  const sceneId = 'scene_main';

  const heroId = 'ent_hero_sprite';
  const floorId = 'ent_stone_floor';
  const crateId = 'ent_copper_crate';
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
    },
    settings: createDefaultSettings(),
    scenes: [
      {
        id: sceneId,
        name: 'Main Scene (HD-2D)',
        cameraMode: '2.5D',
        backgroundColor: '#0f1118',
        ambientLightColor: '#8d9ec4',
        ambientLightIntensity: 0.65,
        rootIds: [
          heroId,
          floorId,
          crateId,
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
              scale: [1.5, 1.5, 1.5],
            }),
            components: [
              createDefaultComponent('SpriteRenderer', {
                id: 'cmp_hero_sprite',
                assetId: knightAsset.id,
                activeTag: 'walk',
                playing: true,
                loop: true,
                playbackSpeed: 1,
                currentFrame: 2,
                pixelsPerUnit: 32,
                billboard: 'y-axis',
                lit: true,
                castShadow: true,
                receiveShadow: true,
                pivotY: 'bottom',
              }),
            ],
          },
          [floorId]: {
            id: floorId,
            name: 'Sanctum Floor',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [0, -0.15, 0],
              scale: [14, 0.3, 10],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_floor_mesh',
                source: 'primitive',
                primitive: 'box',
                color: '#252834',
                roughness: 0.88,
                metalness: 0.08,
                castShadow: false,
                receiveShadow: true,
              }),
            ],
          },
          [crateId]: {
            id: crateId,
            name: 'Forge Crate',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({
              position: [2.5, 0.5, -1.0],
              rotation: [0, 22, 0],
              scale: [1, 1, 1],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_crate_mesh',
                source: 'primitive',
                primitive: 'box',
                color: '#b85c2d',
                roughness: 0.65,
                metalness: 0.25,
                castShadow: true,
                receiveShadow: true,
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
              position: [-2.8, 1.4, -2.0],
              scale: [0.9, 2.8, 0.9],
            }),
            components: [
              createDefaultComponent('MeshRenderer', {
                id: 'cmp_pillar_mesh',
                source: 'primitive',
                primitive: 'cylinder',
                color: '#343a4d',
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
              position: [-2.2, 2.4, -1.0],
            }),
            components: [
              createDefaultComponent('Light', {
                id: 'cmp_cyan_light',
                lightType: 'point',
                color: '#5cd6ed',
                intensity: 4.5,
                distance: 10,
                castShadow: false,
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
              position: [0, 3.2, 7.5],
              rotation: [-19, 0, 0],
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
              }),
            ],
          },
        },
      },
    ],
  };
}

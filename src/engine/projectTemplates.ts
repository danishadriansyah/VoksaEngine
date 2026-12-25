import type { VoksaProject } from '../types/project';
import {
  createDefaultComponent,
  createDefaultHud,
  createDefaultPostProcessing,
  createDefaultSettings,
  createDefaultTransform,
  generateId,
} from './commandDispatcher';
import { createStarterProject } from './projectFactory';
import { makeTileKey } from './tilePalette';

export type ProjectTemplateId =
  | 'hd2d_platformer'
  | 'topdown_rpg'
  | 'arena_3d'
  | 'blank';

export interface ProjectTemplateInfo {
  id: ProjectTemplateId;
  name: string;
  badge: string;
  cameraMode: '2D' | '2.5D' | '3D';
  description: string;
}

export const PROJECT_TEMPLATES: ProjectTemplateInfo[] = [
  {
    id: 'hd2d_platformer',
    name: 'Forge Sanctum (HD-2D Platformer)',
    badge: '2.5D HD-2D',
    cameraMode: '2.5D',
    description:
      '2-level playable showcase with Parallax Vista, Moving Platform, Autotiled Tilemap, Combat, Animator State Machine & Bloom.',
  },
  {
    id: 'topdown_rpg',
    name: 'Crypt Explorer (Top-Down RPG)',
    badge: '2D Top-Down',
    cameraMode: '2D',
    description:
      '8-direction top-down dungeon with A* Pathfinding enemy, Line-of-Sight raycast, pillars, Dialogue Shrine & Inventory Hotbar.',
  },
  {
    id: 'arena_3d',
    name: 'Obsidian Arena (3D Action)',
    badge: '3D Persp',
    cameraMode: '3D',
    description:
      '3D perspective arena with ThirdPerson3D WASD+Jump hero, 3D GridMap walls, Moving Lift, directional shadows & Arcane Beacon.',
  },
  {
    id: 'blank',
    name: 'Blank Studio Canvas',
    badge: 'Clean',
    cameraMode: '2.5D',
    description:
      'Minimal starting scene with Main Camera, Directional Sun Light, and an empty 3-layer Tilemap ready for your own Voksa Pixel sprites.',
  },
];

export function createProjectFromTemplate(
  templateId: ProjectTemplateId,
  customName?: string
): VoksaProject {
  if (templateId === 'hd2d_platformer') {
    const p = createStarterProject();
    if (customName?.trim()) p.name = customName.trim();
    return p;
  }

  // Reuse crisp procedural Knight + Slime sprites from starter factory
  const starter = createStarterProject();
  const knightAsset = starter.assets['asset_voksa_knight'];
  const slimeAsset = starter.assets['asset_shadow_slime'];
  const boltPrefab = starter.assets['prefab_forge_bolt'];

  if (templateId === 'topdown_rpg') {
    const wallTiles: Record<string, number> = {};
    for (let x = -6; x <= 6; x++) {
      wallTiles[makeTileKey(x, 4, 0)] = 2;
      wallTiles[makeTileKey(x, -4, 0)] = 2;
    }
    for (let y = -3; y <= 3; y++) {
      wallTiles[makeTileKey(-6, y, 0)] = 2;
      wallTiles[makeTileKey(6, y, 0)] = 2;
    }
    // Central dungeon pillars so A* pathfinding routes around them
    wallTiles[makeTileKey(0, 1, 0)] = 7;
    wallTiles[makeTileKey(0, 0, 0)] = 7;
    wallTiles[makeTileKey(0, -1, 0)] = 7;

    const floorTiles: Record<string, number> = {};
    for (let x = -5; x <= 5; x++) {
      for (let y = -3; y <= 3; y++) {
        floorTiles[makeTileKey(x, y, 0)] = (x + y) % 2 === 0 ? 1 : 4;
      }
    }

    return {
      version: 1,
      id: generateId('vproj'),
      name: customName?.trim() || 'Crypt Explorer RPG',
      activeSceneId: 'scene_crypt',
      assets: {
        [knightAsset.id]: knightAsset,
        [slimeAsset.id]: slimeAsset,
        [boltPrefab.id]: boltPrefab,
      },
      settings: { ...createDefaultSettings(), gravity: 0 },
      hud: {
        ...createDefaultHud(),
        scoreLabel: 'GOLD',
        showHotbar: true,
        showTitleScreen: false,
      },
      scenes: [
        {
          id: 'scene_crypt',
          name: 'Crypt Chamber',
          cameraMode: '2D',
          backgroundColor: '#0e1017',
          ambientLightColor: '#a6b6d8',
          ambientLightIntensity: 0.9,
          fogEnabled: false,
          postProcessing: {
            ...createDefaultPostProcessing(),
            tiltShiftEnabled: false,
            bloomStrength: 0.3,
          },
          rootIds: [
            'ent_td_hero',
            'ent_td_slime',
            'ent_td_map',
            'ent_td_torch',
            'ent_td_cam',
          ],
          entities: {
            ent_td_hero: {
              id: 'ent_td_hero',
              name: 'Crypt Knight',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({
                position: [-3, 0, 0],
                scale: [1.1, 1.1, 1.1],
              }),
              components: [
                createDefaultComponent('SpriteRenderer', {
                  assetId: knightAsset.id,
                  activeTag: 'idle',
                  playing: true,
                  loop: true,
                  pixelsPerUnit: 32,
                  billboard: 'none',
                  lit: true,
                  pivotY: 'center',
                }),
                createDefaultComponent('Collider', {
                  shape: 'box',
                  size: [0.65, 0.65, 1],
                  offset: [0, 0, 0],
                  isTrigger: false,
                }),
                createDefaultComponent('CharacterController', {
                  mode: 'topdown',
                  moveSpeed: 5.0,
                  gravity: 0,
                  projectilePrefabId: boltPrefab.id,
                }),
                createDefaultComponent('Health', {
                  current: 100,
                  max: 100,
                  syncWithHud: true,
                  destroyOnZero: false,
                }),
              ],
            },
            ent_td_slime: {
              id: 'ent_td_slime',
              name: 'A* Stalker Slime',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({ position: [3, 0, 0] }),
              components: [
                createDefaultComponent('SpriteRenderer', {
                  assetId: slimeAsset.id,
                  activeTag: 'walk',
                  playing: true,
                  loop: true,
                  pixelsPerUnit: 24,
                  billboard: 'none',
                  lit: true,
                  pivotY: 'center',
                }),
                createDefaultComponent('Collider', {
                  shape: 'box',
                  size: [0.65, 0.65, 1],
                  offset: [0, 0, 0],
                  isTrigger: false,
                }),
                createDefaultComponent('Health', {
                  current: 60,
                  max: 60,
                  scoreOnDefeat: 100,
                }),
                createDefaultComponent('EnemyAI', {
                  behavior: 'chase',
                  moveSpeed: 2.2,
                  detectRange: 8,
                  gravity: 0,
                  usePathfinding: true,
                  navPlane: 'xy',
                  requireLineOfSight: false,
                }),
                createDefaultComponent('ShaderEffect', {
                  preset: 'outline',
                  color: '#c084fc',
                  intensity: 0.7,
                  thickness: 1.5,
                }),
              ],
            },
            ent_td_map: {
              id: 'ent_td_map',
              name: 'Dungeon Tilemap',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform(),
              components: [
                createDefaultComponent('Tilemap', {
                  mode: '2d',
                  cellSize: 1,
                  autoColliders: true,
                  autoTile: true,
                  activeLayerId: 'layer_walls',
                  layers: [
                    {
                      id: 'layer_floor',
                      name: 'Floor',
                      visible: true,
                      collidable: false,
                      zOffset: -0.5,
                      opacity: 0.85,
                      tiles: floorTiles,
                    },
                    {
                      id: 'layer_walls',
                      name: 'Walls',
                      visible: true,
                      collidable: true,
                      zOffset: 0,
                      opacity: 1,
                      tiles: wallTiles,
                    },
                  ],
                  tiles: wallTiles,
                }),
              ],
            },
            ent_td_torch: {
              id: 'ent_td_torch',
              name: 'Center Brazier',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({ position: [0, 2.2, 0.6] }),
              components: [
                createDefaultComponent('Light', {
                  lightType: 'point',
                  color: '#ff9b54',
                  intensity: 4.5,
                  distance: 12,
                  flicker: true,
                }),
                createDefaultComponent('ParticleEmitter', {
                  preset: 'embers',
                  playing: true,
                  loop: true,
                  emitRate: 12,
                }),
              ],
            },
            ent_td_cam: {
              id: 'ent_td_cam',
              name: 'Top-Down Camera',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({ position: [0, 0, 12] }),
              components: [
                createDefaultComponent('Camera', {
                  projection: 'orthographic',
                  orthoSize: 5.5,
                  isMain: true,
                  followTargetId: 'ent_td_hero',
                  followOffset: [0, 0, 12],
                  followSmoothing: 8,
                }),
              ],
            },
          },
        },
      ],
    };
  }

  if (templateId === 'arena_3d') {
    const gridTiles: Record<string, number> = {};
    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        if (Math.abs(x) === 5 || Math.abs(z) === 5) {
          gridTiles[makeTileKey(x, 0, z)] = 2;
        }
      }
    }
    gridTiles[makeTileKey(2, 0, 2)] = 3;
    gridTiles[makeTileKey(-2, 0, -2)] = 6;

    return {
      version: 1,
      id: generateId('vproj'),
      name: customName?.trim() || 'Obsidian 3D Arena',
      activeSceneId: 'scene_arena3d',
      assets: {
        [knightAsset.id]: knightAsset,
        [boltPrefab.id]: boltPrefab,
      },
      settings: createDefaultSettings(),
      hud: { ...createDefaultHud(), scoreLabel: 'PTS' },
      scenes: [
        {
          id: 'scene_arena3d',
          name: '3D Arena',
          cameraMode: '3D',
          backgroundColor: '#10131d',
          ambientLightColor: '#8d9ec4',
          ambientLightIntensity: 0.72,
          fogEnabled: true,
          fogColor: '#10131d',
          fogNear: 14,
          fogFar: 38,
          postProcessing: createDefaultPostProcessing(),
          rootIds: [
            'ent_3d_hero',
            'ent_3d_floor',
            'ent_3d_grid',
            'ent_3d_beacon',
            'ent_3d_sun',
            'ent_3d_cam',
          ],
          entities: {
            ent_3d_hero: {
              id: 'ent_3d_hero',
              name: 'Arena Runner',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({
                position: [0, 0.5, 0],
                scale: [1.2, 1.2, 1.2],
              }),
              components: [
                createDefaultComponent('SpriteRenderer', {
                  assetId: knightAsset.id,
                  activeTag: 'idle',
                  playing: true,
                  loop: true,
                  billboard: 'y-axis',
                  lit: true,
                  castShadow: true,
                  pivotY: 'bottom',
                }),
                createDefaultComponent('Collider', {
                  shape: 'box',
                  size: [0.65, 1.0, 0.65],
                  offset: [0, 0.5, 0],
                }),
                createDefaultComponent('CharacterController', {
                  mode: 'thirdperson3d',
                  moveSpeed: 6.0,
                  jumpForce: 9.0,
                  projectilePrefabId: boltPrefab.id,
                }),
                createDefaultComponent('Health', {
                  current: 100,
                  max: 100,
                  syncWithHud: true,
                  destroyOnZero: false,
                }),
              ],
            },
            ent_3d_floor: {
              id: 'ent_3d_floor',
              name: 'Arena Floor',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({
                position: [0, -0.5, 0],
                scale: [12, 1, 12],
              }),
              components: [
                createDefaultComponent('MeshRenderer', {
                  primitive: 'box',
                  color: '#252938',
                  roughness: 0.88,
                  receiveShadow: true,
                }),
                createDefaultComponent('Collider', {
                  size: [1, 1, 1],
                  offset: [0, 0, 0],
                }),
              ],
            },
            ent_3d_grid: {
              id: 'ent_3d_grid',
              name: 'Arena 3D GridMap',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({ position: [0, 0.5, 0] }),
              components: [
                createDefaultComponent('Tilemap', {
                  mode: '3d',
                  cellSize: 1,
                  autoColliders: true,
                  autoTile: true,
                  tiles: gridTiles,
                }),
              ],
            },
            ent_3d_beacon: {
              id: 'ent_3d_beacon',
              name: 'Spinning Beacon',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({ position: [0, 1.6, -3] }),
              components: [
                createDefaultComponent('MeshRenderer', {
                  primitive: 'box',
                  color: '#5cd6ed',
                  metalness: 0.4,
                  roughness: 0.3,
                }),
                createDefaultComponent('AnimationPlayer', {
                  playOnStart: true,
                }),
                createDefaultComponent('Light', {
                  lightType: 'point',
                  color: '#5cd6ed',
                  intensity: 4,
                  distance: 10,
                }),
              ],
            },
            ent_3d_sun: {
              id: 'ent_3d_sun',
              name: 'Directional Sun',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({ position: [6, 10, 6] }),
              components: [
                createDefaultComponent('Light', {
                  lightType: 'directional',
                  color: '#fff4e0',
                  intensity: 2.2,
                  castShadow: true,
                }),
              ],
            },
            ent_3d_cam: {
              id: 'ent_3d_cam',
              name: 'Main 3D Camera',
              parentId: null,
              childIds: [],
              visible: true,
              locked: false,
              transform: createDefaultTransform({
                position: [0, 5.5, 9.5],
                rotation: [-26, 0, 0],
              }),
              components: [
                createDefaultComponent('Camera', {
                  projection: 'perspective',
                  fov: 48,
                  isMain: true,
                  followTargetId: 'ent_3d_hero',
                  followOffset: [0, 5.5, 9.5],
                  followSmoothing: 7,
                }),
              ],
            },
          },
        },
      ],
    };
  }

  // Blank Studio Canvas
  return {
    version: 1,
    id: generateId('vproj'),
    name: customName?.trim() || 'Untitled Voksa Game',
    activeSceneId: 'scene_blank',
    assets: {},
    settings: createDefaultSettings(),
    hud: createDefaultHud(),
    scenes: [
      {
        id: 'scene_blank',
        name: 'Main Scene',
        cameraMode: '2.5D',
        backgroundColor: '#101219',
        ambientLightColor: '#8d9ec4',
        ambientLightIntensity: 0.75,
        fogEnabled: false,
        postProcessing: createDefaultPostProcessing(),
        rootIds: ['ent_blank_tilemap', 'ent_blank_sun', 'ent_blank_cam'],
        entities: {
          ent_blank_tilemap: {
            id: 'ent_blank_tilemap',
            name: 'Tilemap',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform(),
            components: [createDefaultComponent('Tilemap')],
          },
          ent_blank_sun: {
            id: 'ent_blank_sun',
            name: 'Directional Light',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({ position: [5, 8, 5] }),
            components: [
              createDefaultComponent('Light', {
                lightType: 'directional',
                color: '#fff4e0',
                intensity: 2.0,
                castShadow: true,
              }),
            ],
          },
          ent_blank_cam: {
            id: 'ent_blank_cam',
            name: 'Main Camera',
            parentId: null,
            childIds: [],
            visible: true,
            locked: false,
            transform: createDefaultTransform({ position: [0, 3, 8.5] }),
            components: [
              createDefaultComponent('Camera', {
                projection: 'perspective',
                fov: 45,
                isMain: true,
              }),
            ],
          },
        },
      },
    ],
  };
}

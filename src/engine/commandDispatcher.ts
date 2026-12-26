import { createDefaultDataTables } from './dataTables';
import { createDefaultDayNightCycle } from './dayNightCycle';
import { createDefaultLocalization } from './localization';
import type {
  ComponentType,
  EntityComponent,
  TilemapComponent,
} from '../types/components';
import type { SceneCommand, SceneCommandResult } from '../types/commands';
import type {
  CameraMode,
  EntityNode,
  EntityPreset,
  HudConfig,
  PostProcessingConfig,
  ProjectSettings,
  Scene,
  Transform,
  Vec3,
  VoksaProject,
} from '../types/project';

let idCounter = 0;

export function generateId(prefix: string): string {
  idCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function cloneProject(project: VoksaProject): VoksaProject {
  if (typeof structuredClone === 'function') {
    return structuredClone(project);
  }
  return JSON.parse(JSON.stringify(project)) as VoksaProject;
}

export function createDefaultTransform(partial?: Partial<Transform>): Transform {
  return {
    position: partial?.position ? ([...partial.position] as Vec3) : [0, 0, 0],
    rotation: partial?.rotation ? ([...partial.rotation] as Vec3) : [0, 0, 0],
    scale: partial?.scale ? ([...partial.scale] as Vec3) : [1, 1, 1],
  };
}

export function createDefaultSettings(): ProjectSettings {
  return {
    pixelsPerUnit: 32,
    gridSnap: true,
    snapSize: 0.5,
    rotationSnapDeg: 15,
    scaleSnap: 0.25,
    showGrid: true,
    showAxes: true,
    gravity: -20,
    audioMixer: {
      masterVolume: 0.85,
      bgmVolume: 0.55,
      sfxVolume: 0.8,
      muted: false,
      retroSfxEnabled: true,
    },
  };
}

export function createDefaultPostProcessing(): PostProcessingConfig {
  return {
    enabled: true,
    bloomEnabled: true,
    bloomStrength: 0.42,
    bloomThreshold: 0.62,
    bloomRadius: 0.45,
    tiltShiftEnabled: true,
    tiltShiftFocus: 0.52,
    tiltShiftAmount: 0.35,
    vignetteEnabled: true,
    vignetteIntensity: 0.32,
    pixelateEnabled: false,
    pixelSize: 3,
    saturation: 1.08,
    contrast: 1.04,
  };
}

export function createDefaultHud(): HudConfig {
  return {
    enabled: true,
    showHpBar: true,
    hpLabel: 'HP',
    hpCurrent: 100,
    hpMax: 100,
    hpColor: '#4ade80',
    hpPos: { x: 2, y: 12 },
    showScore: true,
    scoreLabel: 'EMBER',
    scoreValue: 0,
    scorePos: { x: 82, y: 12 },
    showControlsHint: true,
    bannerText: '',
    bannerPos: { x: 42, y: 12 },
    customWidgets: [],
    showTitleScreen: false,
    titleSubtitle: 'HD-2D Action Adventure',
    showHotbar: true,
    activeHotbarIndex: 0,
    hotbarSlots: [
      { id: 'slot_blade', name: 'Forge Blade', icon: 'sword', count: 1, effect: 'none', effectValue: 0 },
      { id: 'slot_potion', name: 'Ember Flask', icon: 'potion', count: 2, effect: 'heal', effectValue: 35 },
      { id: 'slot_scroll', name: 'Bolt Scroll', icon: 'fireball', count: 3, effect: 'projectile', effectValue: 25 },
      { id: 'slot_key', name: 'Sanctum Key', icon: 'key', count: 1, effect: 'score', effectValue: 50 },
    ],
  };
}

export function createDefaultComponent(
  type: ComponentType,
  overrides?: Record<string, unknown>
): EntityComponent {
  const base = { id: generateId('cmp'), enabled: true };
  switch (type) {
    case 'SpriteRenderer':
      return {
        ...base,
        type: 'SpriteRenderer',
        assetId: null,
        activeTag: '',
        playing: true,
        loop: true,
        playbackSpeed: 1,
        currentFrame: 0,
        pixelsPerUnit: 32,
        flipX: false,
        flipY: false,
        tint: '#ffffff',
        opacity: 1,
        billboard: 'none',
        lit: true,
        useNormalMap: true,
        normalScale: 1.2,
        castShadow: true,
        receiveShadow: true,
        pivotY: 'bottom',
        animationEvents: [],
        ...overrides,
      } as EntityComponent;
    case 'MeshRenderer':
      return {
        ...base,
        type: 'MeshRenderer',
        source: 'primitive',
        primitive: 'box',
        assetId: null,
        color: '#6e7385',
        roughness: 0.78,
        metalness: 0.1,
        castShadow: true,
        receiveShadow: true,
        wireframe: false,
        animationClip: '',
        animationPlaying: true,
        animationLoop: true,
        animationSpeed: 1,
        ...overrides,
      } as EntityComponent;
    case 'Light':
      return {
        ...base,
        type: 'Light',
        lightType: 'point',
        color: '#ffb692',
        intensity: 2.2,
        distance: 14,
        castShadow: true,
        ...overrides,
      } as EntityComponent;
    case 'Camera':
      return {
        ...base,
        type: 'Camera',
        projection: 'perspective',
        fov: 45,
        orthoSize: 5,
        near: 0.1,
        far: 120,
        isMain: false,
        followTargetId: null,
        followOffset: [0, 3.2, 7.5],
        followSmoothing: 7,
        useBounds: false,
        boundsMin: [-12, -4],
        boundsMax: [12, 10],
        deadzone: [0, 0],
        lookaheadX: 0.7,
        shakeOnDamage: true,
        ...overrides,
      } as EntityComponent;
    case 'Tilemap':
      return {
        ...base,
        type: 'Tilemap',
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
            zOffset: -0.55,
            opacity: 0.72,
            tiles: {},
          },
          {
            id: 'layer_terrain',
            name: 'Terrain',
            visible: true,
            collidable: true,
            zOffset: 0,
            opacity: 1,
            tiles: {},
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
        tiles: {},
        ...overrides,
      } as EntityComponent;
    case 'ParallaxLayer':
      return {
        ...base,
        type: 'ParallaxLayer',
        preset: 'sanctum_pillars',
        assetId: null,
        scrollFactorX: 0.28,
        scrollFactorY: 0.08,
        autoScrollX: 0,
        depthZ: -5.5,
        width: 34,
        height: 12,
        repeatX: 4,
        tint: '#ffffff',
        opacity: 0.9,
        ...overrides,
      } as EntityComponent;
    case 'MovingPlatform':
      return {
        ...base,
        type: 'MovingPlatform',
        waypoints: [
          [0, 0, 0],
          [3.5, 0, 0],
        ],
        speed: 2.0,
        pauseMs: 450,
        mode: 'pingpong',
        carryPlayer: true,
        ...overrides,
      } as EntityComponent;
    case 'PathFollower':
      return {
        ...base,
        type: 'PathFollower',
        points: [
          [0, 0, 0],
          [2.5, 1.4, 0],
          [5.0, 0, 0],
          [2.5, -1.2, 0],
        ],
        curve: 'catmullRom',
        mode: 'loop',
        speed: 2.4,
        playing: true,
        relativeToStart: true,
        orientToPath: false,
        showPathInEditor: true,
        ...overrides,
      } as EntityComponent;
    case 'Collider':
      return {
        ...base,
        type: 'Collider',
        shape: 'box',
        size: [1, 1, 1],
        offset: [0, 0.5, 0],
        isTrigger: false,
        oneWay: false,
        slope: 'none',
        ...overrides,
      } as EntityComponent;
    case 'RigidBody':
      return {
        ...base,
        type: 'RigidBody',
        bodyType: 'dynamic',
        mass: 1,
        gravityScale: 1,
        lockZ: true,
        pushable: false,
        pushFriction: 8,
        ...overrides,
      } as EntityComponent;
    case 'PressurePlate':
      return {
        ...base,
        type: 'PressurePlate',
        targetEntityId: '',
        action: 'hideTarget',
        actionValue: '',
        stayPressed: false,
        pressed: false,
        ...overrides,
      } as EntityComponent;
    case 'CutsceneSequencer':
      return {
        ...base,
        type: 'CutsceneSequencer',
        cutsceneName: 'Intro Cutscene',
        playOnStart: false,
        lockPlayerInput: true,
        letterboxBars: true,
        steps: [
          {
            id: generateId('cs'),
            kind: 'banner',
            durationSec: 1.5,
            value: '@banner.welcome',
          },
          {
            id: generateId('cs'),
            kind: 'shake',
            durationSec: 0.3,
            value: '0.28,250',
          },
          {
            id: generateId('cs'),
            kind: 'sfx',
            durationSec: 0.1,
            value: 'checkpoint',
          },
        ],
        ...overrides,
      } as EntityComponent;
    case 'CharacterController':
      return {
        ...base,
        type: 'CharacterController',
        mode: 'platformer',
        moveSpeed: 5.5,
        jumpForce: 9.2,
        gravity: -22,
        attackDurationMs: 280,
        attackDamage: 25,
        attackRange: 1.35,
        attackKnockback: 5.5,
        projectilePrefabId: null,
        idleTag: 'idle',
        walkTag: 'walk',
        jumpTag: 'jump',
        attackTag: 'attack',
        autoFlipX: true,
        coyoteTimeMs: 120,
        jumpBufferMs: 120,
        variableJumpCut: 0.5,
        dashEnabled: true,
        dashSpeed: 13.5,
        dashDurationMs: 150,
        dashCooldownMs: 650,
        hitstopOnHitMs: 45,
        ...overrides,
      } as EntityComponent;
    case 'Health':
      return {
        ...base,
        type: 'Health',
        current: 50,
        max: 50,
        invincibilityMs: 500,
        syncWithHud: false,
        destroyOnZero: true,
        scoreOnDefeat: 50,
        dropPrefabId: null,
        ...overrides,
      } as EntityComponent;
    case 'EnemyAI':
      return {
        ...base,
        type: 'EnemyAI',
        behavior: 'patrol',
        moveSpeed: 2.2,
        patrolDistance: 2.2,
        detectRange: 4.5,
        contactDamage: 15,
        knockbackForce: 5.5,
        gravity: -22,
        autoFlipX: true,
        usePathfinding: false,
        navPlane: 'xy',
        requireLineOfSight: false,
        ...overrides,
      } as EntityComponent;
    case 'Projectile':
      return {
        ...base,
        type: 'Projectile',
        speed: 11,
        direction: [1, 0, 0],
        damage: 20,
        lifetime: 1.8,
        owner: 'player',
        destroyOnHit: true,
        ...overrides,
      } as EntityComponent;
    case 'PortalTrigger':
      return {
        ...base,
        type: 'PortalTrigger',
        targetSceneId: '',
        spawnPosition: [0, 0.5, 0],
        requireInteract: false,
        interactKey: 'KeyE',
        promptText: 'Press [E] to Enter Portal',
        isVictoryGoal: false,
        ...overrides,
      } as EntityComponent;
    case 'EventGraph':
      return {
        ...base,
        type: 'EventGraph',
        rules: [
          {
            id: generateId('rule'),
            enabled: true,
            trigger: 'onStart',
            triggerParam: '',
            action: 'LOG_MESSAGE',
            targetEntityId: 'self',
            actionValue: 'Entity started in Play Mode!',
          },
        ],
        nodes: [],
        edges: [],
        ...overrides,
      } as EntityComponent;
    case 'AnimationPlayer': {
      const clipId = generateId('clip');
      return {
        ...base,
        type: 'AnimationPlayer',
        activeClipId: clipId,
        playOnStart: true,
        speed: 1,
        clips: [
          {
            id: clipId,
            name: 'Float & Spin',
            duration: 2.0,
            loop: true,
            tracks: [
              {
                id: generateId('trk'),
                property: 'position.y',
                keyframes: [
                  { id: generateId('kf'), time: 0, value: 0, easing: 'easeInOut' },
                  { id: generateId('kf'), time: 1.0, value: 0.45, easing: 'easeInOut' },
                  { id: generateId('kf'), time: 2.0, value: 0, easing: 'easeInOut' },
                ],
              },
              {
                id: generateId('trk'),
                property: 'rotation.y',
                keyframes: [
                  { id: generateId('kf'), time: 0, value: 0, easing: 'linear' },
                  { id: generateId('kf'), time: 2.0, value: 360, easing: 'linear' },
                ],
              },
            ],
          },
        ],
        ...overrides,
      } as EntityComponent;
    }
    case 'Animator': {
      const stIdle = 'st_idle';
      const stWalk = 'st_walk';
      const stJump = 'st_jump';
      const stAttack = 'st_attack';
      return {
        ...base,
        type: 'Animator',
        defaultStateId: stIdle,
        autoBindController: true,
        parameters: [
          { name: 'speed', type: 'float', value: 0 },
          { name: 'grounded', type: 'bool', value: true },
          { name: 'attacking', type: 'bool', value: false },
        ],
        states: [
          { id: stIdle, name: 'Idle', spriteTag: 'idle', x: 14, y: 45 },
          { id: stWalk, name: 'Walk', spriteTag: 'walk', x: 50, y: 18 },
          { id: stJump, name: 'Jump', spriteTag: 'jump', x: 50, y: 74 },
          { id: stAttack, name: 'Attack', spriteTag: 'attack', x: 84, y: 45 },
        ],
        transitions: [
          { id: generateId('tr'), fromStateId: 'ANY', toStateId: stAttack, paramName: 'attacking', op: '==', targetValue: true },
          { id: generateId('tr'), fromStateId: stAttack, toStateId: stIdle, paramName: 'attacking', op: '==', targetValue: false },
          { id: generateId('tr'), fromStateId: stIdle, toStateId: stJump, paramName: 'grounded', op: '==', targetValue: false },
          { id: generateId('tr'), fromStateId: stWalk, toStateId: stJump, paramName: 'grounded', op: '==', targetValue: false },
          { id: generateId('tr'), fromStateId: stJump, toStateId: stIdle, paramName: 'grounded', op: '==', targetValue: true },
          { id: generateId('tr'), fromStateId: stIdle, toStateId: stWalk, paramName: 'speed', op: '>', targetValue: 0.1 },
          { id: generateId('tr'), fromStateId: stWalk, toStateId: stIdle, paramName: 'speed', op: '<', targetValue: 0.1 },
        ],
        ...overrides,
      } as EntityComponent;
    }
    case 'ParticleEmitter':
      return {
        ...base,
        type: 'ParticleEmitter',
        preset: 'embers',
        playing: true,
        loop: true,
        emitRate: 14,
        burstCount: 16,
        lifetime: 1.1,
        speed: 2.2,
        spread: 0.8,
        gravity: 0.6,
        startSize: 0.14,
        endSize: 0.02,
        startColor: '#ffb692',
        endColor: '#e07a42',
        ...overrides,
      } as EntityComponent;
    case 'DialogueTrigger':
      return {
        ...base,
        type: 'DialogueTrigger',
        dialogueAssetId: null,
        interactKey: 'KeyE',
        autoTriggerOnEnter: false,
        promptText: 'Press [E] to Talk',
        ...overrides,
      } as EntityComponent;
    case 'AudioSource':
      return {
        ...base,
        type: 'AudioSource',
        assetId: null,
        channel: 'sfx',
        volume: 0.8,
        loop: false,
        playOnStart: false,
        spatial: false,
        refDistance: 2.5,
        maxDistance: 14,
        crossfadeMs: 600,
        ...overrides,
      } as EntityComponent;
    case 'ShaderEffect':
      return {
        ...base,
        type: 'ShaderEffect',
        preset: 'outline',
        color: '#5cd6ed',
        intensity: 0.65,
        speed: 2.5,
        thickness: 1.5,
        ...overrides,
      } as EntityComponent;
    case 'Script':
      return {
        ...base,
        type: 'Script',
        scriptName: 'Behavior',
        code: `// TypeScript / JavaScript Behavior Script
export function onStart(ctx) {
  ctx.log(\`\${ctx.entity.name} ready!\`);
}

export function onUpdate(ctx, dt: number) {
  // Example: gently bob Y or respond to ctx.input.isDown('KeyE')
}
`,
        ...overrides,
      } as EntityComponent;
  }
}

export function createComponentsForPreset(
  preset: EntityPreset,
  assetId?: string | null,
  cameraMode: CameraMode = '2.5D'
): EntityComponent[] {
  switch (preset) {
    case 'empty':
      return [];
    case 'sprite2d':
      return [
        createDefaultComponent('SpriteRenderer', {
          assetId: assetId ?? null,
          billboard: 'none',
          lit: false,
          castShadow: false,
          receiveShadow: false,
          pivotY: 'center',
        }),
      ];
    case 'billboard25d':
      return [
        createDefaultComponent('SpriteRenderer', {
          assetId: assetId ?? null,
          billboard: 'y-axis',
          lit: true,
          castShadow: true,
          receiveShadow: true,
          pivotY: 'bottom',
        }),
      ];
    case 'mesh3d':
      return [
        createDefaultComponent('MeshRenderer', {
          source: assetId ? 'asset' : 'primitive',
          primitive: 'box',
          assetId: assetId ?? null,
          color: '#7c8294',
        }),
      ];
    case 'tilemap':
      return [
        createDefaultComponent('Tilemap', {
          mode: cameraMode === '3D' ? '3d' : '2d',
          assetId: assetId ?? null,
        }),
      ];
    case 'camera':
      return [
        createDefaultComponent('Camera', {
          projection: cameraMode === '2D' ? 'orthographic' : 'perspective',
          isMain: false,
        }),
      ];
    case 'directionalLight':
      return [
        createDefaultComponent('Light', {
          lightType: 'directional',
          color: '#fff1e0',
          intensity: 2.0,
          castShadow: true,
        }),
      ];
    case 'pointLight':
      return [
        createDefaultComponent('Light', {
          lightType: 'point',
          color: '#5cd6ed',
          intensity: 3.0,
          distance: 12,
          castShadow: false,
          flicker: false,
          flickerSpeed: 6,
          flickerAmount: 0.25,
        }),
      ];
    case 'particle':
      return [
        createDefaultComponent('ParticleEmitter', {
          preset: 'embers',
        }),
      ];
    case 'dialogueNpc':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'cylinder',
          color: '#2d5c6b',
          roughness: 0.5,
          metalness: 0.3,
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [2.0, 2.0, 2.0],
          offset: [0, 0.5, 0],
          isTrigger: true,
        }),
        createDefaultComponent('DialogueTrigger', {
          dialogueAssetId: assetId ?? null,
          interactKey: 'KeyE',
          autoTriggerOnEnter: false,
          promptText: 'Press [E] to Talk',
        }),
      ];
    case 'enemy':
      return [
        createDefaultComponent('SpriteRenderer', {
          assetId: assetId ?? null,
          billboard: 'y-axis',
          lit: true,
          castShadow: true,
          receiveShadow: true,
          pivotY: 'bottom',
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [0.7, 0.7, 0.7],
          offset: [0, 0.35, 0],
          isTrigger: false,
        }),
        createDefaultComponent('Health', {
          current: 50,
          max: 50,
          invincibilityMs: 320,
          syncWithHud: false,
          destroyOnZero: true,
          scoreOnDefeat: 75,
        }),
        createDefaultComponent('EnemyAI', {
          behavior: 'chase',
          moveSpeed: 2.2,
          patrolDistance: 2.0,
          detectRange: 4.5,
          contactDamage: 15,
        }),
        createDefaultComponent('ParticleEmitter', {
          preset: 'explosion',
          playing: false,
          loop: false,
          emitRate: 0,
          burstCount: 22,
          startColor: '#c084fc',
          endColor: '#f87171',
        }),
      ];
    case 'portal':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'cylinder',
          color: '#38bdf8',
          roughness: 0.3,
          metalness: 0.5,
          wireframe: false,
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [1.5, 2.0, 1.5],
          offset: [0, 0.8, 0],
          isTrigger: true,
        }),
        createDefaultComponent('PortalTrigger', {
          targetSceneId: '',
          spawnPosition: [0, 0.5, 0],
          requireInteract: false,
          promptText: 'Press [E] to Travel',
          isVictoryGoal: false,
        }),
        createDefaultComponent('ParticleEmitter', {
          preset: 'arcane',
          playing: true,
          loop: true,
          emitRate: 16,
        }),
      ];
    case 'projectile':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'sphere',
          color: '#ffb692',
          roughness: 0.25,
          metalness: 0.4,
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [0.35, 0.35, 0.35],
          offset: [0, 0, 0],
          isTrigger: true,
        }),
        createDefaultComponent('Projectile', {
          speed: 11,
          direction: [1, 0, 0],
          damage: 25,
          lifetime: 1.5,
          owner: 'player',
          destroyOnHit: true,
        }),
      ];
    case 'movingPlatform':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'box',
          color: '#b95a29',
          roughness: 0.55,
          metalness: 0.35,
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [1, 1, 1],
          offset: [0, 0, 0],
          isTrigger: false,
          oneWay: true,
          slope: 'none',
        }),
        createDefaultComponent('MovingPlatform', {
          waypoints: [
            [0, 0, 0],
            [3.5, 0, 0],
          ],
          speed: 2.0,
          pauseMs: 450,
          mode: 'pingpong',
          carryPlayer: true,
        }),
      ];
    case 'pathRoute':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'sphere',
          color: '#5cd6ed',
          roughness: 0.35,
          metalness: 0.25,
        }),
        createDefaultComponent('PathFollower'),
      ];
    case 'pushCrate':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'box',
          color: '#8f5d38',
          roughness: 0.82,
          metalness: 0.08,
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [1, 1, 1],
          offset: [0, 0.5, 0],
          isTrigger: false,
        }),
        createDefaultComponent('RigidBody', {
          bodyType: 'dynamic',
          mass: 2,
          gravityScale: 1,
          lockZ: true,
          pushable: true,
          pushFriction: 8,
        }),
      ];
    case 'pressurePlate':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'box',
          color: '#e07a42',
          roughness: 0.45,
          metalness: 0.35,
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [1.1, 0.35, 1.1],
          offset: [0, 0.15, 0],
          isTrigger: true,
        }),
        createDefaultComponent('PressurePlate'),
      ];
    case 'cutscene':
      return [createDefaultComponent('CutsceneSequencer')];
    case 'parallax':
      return [
        createDefaultComponent('ParallaxLayer', {
          preset: 'sanctum_pillars',
          scrollFactorX: 0.25,
          scrollFactorY: 0.08,
          depthZ: -5.5,
          width: 36,
          height: 12,
        }),
      ];
    case 'slope':
      return [
        createDefaultComponent('MeshRenderer', {
          source: 'primitive',
          primitive: 'box',
          color: '#4c5368',
          roughness: 0.85,
          metalness: 0.08,
        }),
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [1, 1, 1],
          offset: [0, 0, 0],
          isTrigger: false,
          oneWay: false,
          slope: 'right_up',
        }),
      ];
    case 'trigger':
      return [
        createDefaultComponent('Collider', {
          shape: 'box',
          size: [1.5, 1.5, 1.5],
          offset: [0, 0.75, 0],
          isTrigger: true,
        }),
      ];
  }
}

export function getActiveScene(project: VoksaProject): Scene {
  const found = project.scenes.find((s) => s.id === project.activeSceneId);
  return found ?? project.scenes[0];
}

function isDescendant(
  scene: Scene,
  ancestorId: string,
  candidateId: string
): boolean {
  let cursor: string | null = candidateId;
  let guard = 0;
  while (cursor && guard < 512) {
    if (cursor === ancestorId) return true;
    const node: EntityNode | undefined = scene.entities[cursor];
    cursor = node ? node.parentId : null;
    guard += 1;
  }
  return false;
}

function collectSubtreeIds(scene: Scene, rootId: string): string[] {
  const result: string[] = [];
  const stack = [rootId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = scene.entities[id];
    if (!node) continue;
    result.push(id);
    for (let i = node.childIds.length - 1; i >= 0; i--) {
      stack.push(node.childIds[i]);
    }
  }
  return result;
}

function removeFromParentList(scene: Scene, entity: EntityNode): void {
  if (entity.parentId) {
    const parent = scene.entities[entity.parentId];
    if (parent) {
      parent.childIds = parent.childIds.filter((id) => id !== entity.id);
    }
  } else {
    scene.rootIds = scene.rootIds.filter((id) => id !== entity.id);
  }
}

function defaultTransformForPreset(preset?: EntityPreset): Partial<Transform> {
  switch (preset) {
    case 'directionalLight':
      return { position: [5, 8, 6], rotation: [-45, 35, 0] };
    case 'pointLight':
      return { position: [0, 2.5, 0] };
    case 'camera':
      return { position: [0, 3, 8], rotation: [-18, 0, 0] };
    case 'mesh3d':
      return { position: [0, 0.5, 0] };
    default:
      return {};
  }
}

export function executeSceneCommands(
  currentProject: VoksaProject,
  commands: SceneCommand[]
): SceneCommandResult {
  if (commands.length === 0) {
    return {
      project: currentProject,
      changed: false,
      createdEntityIds: [],
      createdAssetIds: [],
      errors: [],
    };
  }

  const next = cloneProject(currentProject);
  let changed = false;
  const createdEntityIds: string[] = [];
  const createdAssetIds: string[] = [];
  const errors: string[] = [];
  let createdSceneId: string | undefined;
  let selectedEntityIdOverride: string | null | undefined;

  for (const cmd of commands) {
    const scene = getActiveScene(next);

    switch (cmd.type) {
      case 'CREATE_ENTITY': {
        const entityId = cmd.entityId?.trim() || generateId('ent');
        if (scene.entities[entityId]) {
          errors.push(`Entity '${entityId}' already exists.`);
          break;
        }
        const parentId =
          cmd.parentId && scene.entities[cmd.parentId] ? cmd.parentId : null;
        const presetComponents = cmd.preset
          ? createComponentsForPreset(cmd.preset, cmd.assetId, scene.cameraMode)
          : [];
        const mergedComponents = cmd.components
          ? cmd.components.map((c) => ({
              ...c,
              id: c.id || generateId('cmp'),
            }))
          : presetComponents;

        const basePresetTransform = defaultTransformForPreset(cmd.preset);
        const transform = createDefaultTransform({
          ...basePresetTransform,
          ...cmd.transform,
        });

        const node: EntityNode = {
          id: entityId,
          name: cmd.name.trim() || 'Entity',
          parentId,
          childIds: [],
          ...(cmd.prefabId ? { prefabId: cmd.prefabId } : {}),
          visible: true,
          locked: false,
          transform,
          components: mergedComponents,
        };

        scene.entities[entityId] = node;
        if (parentId) {
          scene.entities[parentId].childIds.push(entityId);
        } else {
          scene.rootIds.push(entityId);
        }

        createdEntityIds.push(entityId);
        selectedEntityIdOverride = entityId;
        changed = true;
        break;
      }

      case 'DELETE_ENTITY': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        removeFromParentList(scene, target);
        const toDelete = collectSubtreeIds(scene, target.id);
        for (const id of toDelete) {
          delete scene.entities[id];
        }
        selectedEntityIdOverride = null;
        changed = true;
        break;
      }

      case 'UPDATE_ENTITY': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        if (typeof cmd.patch.name === 'string') {
          const trimmed = cmd.patch.name.trim();
          if (trimmed && trimmed !== target.name) {
            target.name = trimmed;
            changed = true;
          }
        }
        if (
          typeof cmd.patch.visible === 'boolean' &&
          cmd.patch.visible !== target.visible
        ) {
          target.visible = cmd.patch.visible;
          changed = true;
        }
        if (
          typeof cmd.patch.locked === 'boolean' &&
          cmd.patch.locked !== target.locked
        ) {
          target.locked = cmd.patch.locked;
          changed = true;
        }
        if (cmd.patch.prefabId !== undefined && cmd.patch.prefabId !== target.prefabId) {
          target.prefabId = cmd.patch.prefabId;
          changed = true;
        }
        break;
      }

      case 'REPARENT_ENTITY': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        const newParentId = cmd.newParentId ?? null;
        if (newParentId !== null) {
          if (!scene.entities[newParentId]) {
            errors.push(`Target parent '${newParentId}' not found.`);
            break;
          }
          if (
            newParentId === target.id ||
            isDescendant(scene, target.id, newParentId)
          ) {
            errors.push(
              `Cannot reparent '${target.id}' under itself or its descendant '${newParentId}'.`
            );
            break;
          }
        }

        removeFromParentList(scene, target);
        target.parentId = newParentId;
        const destList = newParentId
          ? scene.entities[newParentId].childIds
          : scene.rootIds;
        const insertIdx =
          typeof cmd.index === 'number'
            ? Math.max(0, Math.min(destList.length, Math.trunc(cmd.index)))
            : destList.length;
        destList.splice(insertIdx, 0, target.id);
        changed = true;
        break;
      }

      case 'UPDATE_TRANSFORM': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        if (cmd.transform.position) {
          target.transform.position = [...cmd.transform.position] as Vec3;
          changed = true;
        }
        if (cmd.transform.rotation) {
          target.transform.rotation = [...cmd.transform.rotation] as Vec3;
          changed = true;
        }
        if (cmd.transform.scale) {
          target.transform.scale = [...cmd.transform.scale] as Vec3;
          changed = true;
        }
        break;
      }

      case 'ADD_COMPONENT': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        const comp = cmd.component
          ? { ...cmd.component, id: cmd.component.id || generateId('cmp') }
          : cmd.componentType
            ? createDefaultComponent(cmd.componentType)
            : null;
        if (!comp) {
          errors.push('ADD_COMPONENT requires component or componentType.');
          break;
        }
        target.components.push(comp);
        changed = true;
        break;
      }

      case 'UPDATE_COMPONENT': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        const idx = target.components.findIndex((c) => c.id === cmd.componentId);
        if (idx === -1) {
          errors.push(`Component '${cmd.componentId}' not found.`);
          break;
        }
        const existing = target.components[idx];
        const safePatch = { ...cmd.patch };
        delete safePatch.id;
        delete safePatch.type;
        target.components[idx] = {
          ...existing,
          ...safePatch,
        } as EntityComponent;
        changed = true;
        break;
      }

      case 'REMOVE_COMPONENT': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        const before = target.components.length;
        target.components = target.components.filter(
          (c) => c.id !== cmd.componentId
        );
        if (target.components.length !== before) {
          changed = true;
        } else {
          errors.push(`Component '${cmd.componentId}' not found.`);
        }
        break;
      }

      case 'PAINT_TILES': {
        const target = scene.entities[cmd.entityId];
        if (!target) {
          errors.push(`Entity '${cmd.entityId}' not found.`);
          break;
        }
        const tilemap = target.components.find(
          (c): c is TilemapComponent => c.type === 'Tilemap'
        );
        if (!tilemap) {
          errors.push(`Entity '${cmd.entityId}' has no Tilemap component.`);
          break;
        }

        // Resolve target tile dictionary (multi-layer or legacy single-layer)
        let targetTiles = tilemap.tiles;
        let mirrorToLegacy = true;
        if (Array.isArray(tilemap.layers) && tilemap.layers.length > 0) {
          const desiredId = cmd.layerId ?? tilemap.activeLayerId;
          const layer =
            (desiredId
              ? tilemap.layers.find((l) => l.id === desiredId)
              : undefined) ??
            tilemap.layers.find((l) => l.collidable) ??
            tilemap.layers[0];
          targetTiles = layer.tiles;
          mirrorToLegacy =
            layer.id === 'layer_terrain' || layer === tilemap.layers[0];
        }

        for (const cell of cmd.cells) {
          const key = `${Math.trunc(cell.x)},${Math.trunc(cell.y)},${Math.trunc(cell.z ?? 0)}`;
          if (cell.tileId === null) {
            if (key in targetTiles) {
              delete targetTiles[key];
              if (mirrorToLegacy && targetTiles !== tilemap.tiles) {
                delete tilemap.tiles[key];
              }
              changed = true;
            }
          } else if (targetTiles[key] !== cell.tileId) {
            targetTiles[key] = cell.tileId;
            if (mirrorToLegacy && targetTiles !== tilemap.tiles) {
              tilemap.tiles[key] = cell.tileId;
            }
            changed = true;
          }
        }
        break;
      }

      case 'IMPORT_ASSET': {
        const assetId = cmd.asset.id || generateId('asset');
        next.assets[assetId] = { ...cmd.asset, id: assetId };
        createdAssetIds.push(assetId);
        changed = true;
        break;
      }

      case 'UPDATE_ASSET': {
        const existing = next.assets[cmd.assetId];
        if (!existing) {
          errors.push(`Asset '${cmd.assetId}' not found.`);
          break;
        }
        const safePatch = { ...cmd.patch };
        delete safePatch.id;
        delete safePatch.kind;
        next.assets[cmd.assetId] = {
          ...existing,
          ...safePatch,
        } as typeof existing;
        changed = true;
        break;
      }

      case 'DELETE_ASSET': {
        if (!next.assets[cmd.assetId]) {
          errors.push(`Asset '${cmd.assetId}' not found.`);
          break;
        }
        delete next.assets[cmd.assetId];
        for (const s of next.scenes) {
          for (const ent of Object.values(s.entities)) {
            for (const comp of ent.components) {
              if ('assetId' in comp && comp.assetId === cmd.assetId) {
                comp.assetId = null;
              }
            }
          }
        }
        changed = true;
        break;
      }

      case 'CREATE_SCENE': {
        const sceneId = cmd.sceneId?.trim() || generateId('scene');
        if (next.scenes.some((s) => s.id === sceneId)) {
          errors.push(`Scene '${sceneId}' already exists.`);
          break;
        }
        const newScene: Scene = {
          id: sceneId,
          name: cmd.name.trim() || `Scene ${next.scenes.length + 1}`,
          cameraMode: cmd.cameraMode ?? '2.5D',
          backgroundColor: '#101219',
          ambientLightColor: '#a9b6d4',
          ambientLightIntensity: 0.65,
          rootIds: [],
          entities: {},
        };
        next.scenes.push(newScene);
        next.activeSceneId = sceneId;
        createdSceneId = sceneId;
        selectedEntityIdOverride = null;
        changed = true;
        break;
      }

      case 'SWITCH_SCENE': {
        if (!next.scenes.some((s) => s.id === cmd.sceneId)) {
          errors.push(`Scene '${cmd.sceneId}' not found.`);
          break;
        }
        if (next.activeSceneId !== cmd.sceneId) {
          next.activeSceneId = cmd.sceneId;
          selectedEntityIdOverride = null;
          changed = true;
        }
        break;
      }

      case 'UPDATE_SCENE': {
        const targetScene = cmd.sceneId
          ? next.scenes.find((s) => s.id === cmd.sceneId)
          : scene;
        if (!targetScene) {
          errors.push(`Scene '${cmd.sceneId}' not found.`);
          break;
        }
        if (typeof cmd.patch.name === 'string' && cmd.patch.name.trim()) {
          targetScene.name = cmd.patch.name.trim();
          changed = true;
        }
        if (cmd.patch.cameraMode) {
          targetScene.cameraMode = cmd.patch.cameraMode;
          changed = true;
        }
        if (typeof cmd.patch.backgroundColor === 'string') {
          targetScene.backgroundColor = cmd.patch.backgroundColor;
          changed = true;
        }
        if (typeof cmd.patch.ambientLightColor === 'string') {
          targetScene.ambientLightColor = cmd.patch.ambientLightColor;
          changed = true;
        }
        if (typeof cmd.patch.ambientLightIntensity === 'number') {
          targetScene.ambientLightIntensity = Math.max(
            0,
            Math.min(5, cmd.patch.ambientLightIntensity)
          );
          changed = true;
        }
        if (typeof cmd.patch.fogEnabled === 'boolean') {
          targetScene.fogEnabled = cmd.patch.fogEnabled;
          changed = true;
        }
        if (typeof cmd.patch.fogColor === 'string') {
          targetScene.fogColor = cmd.patch.fogColor;
          changed = true;
        }
        if (typeof cmd.patch.fogNear === 'number') {
          targetScene.fogNear = Math.max(0.1, cmd.patch.fogNear);
          changed = true;
        }
        if (typeof cmd.patch.fogFar === 'number') {
          targetScene.fogFar = Math.max(1, cmd.patch.fogFar);
          changed = true;
        }
        if (cmd.patch.dayNightCycle) {
          targetScene.dayNightCycle = {
            ...(targetScene.dayNightCycle ?? createDefaultDayNightCycle()),
            ...cmd.patch.dayNightCycle,
          };
          changed = true;
        }
        if (cmd.patch.postProcessing) {
          targetScene.postProcessing = {
            ...(targetScene.postProcessing ?? createDefaultPostProcessing()),
            ...cmd.patch.postProcessing,
          };
          changed = true;
        }
        break;
      }

      case 'UPDATE_HUD': {
        next.hud = {
          ...(next.hud ?? createDefaultHud()),
          ...cmd.patch,
        };
        changed = true;
        break;
      }

      case 'SYNC_PREFAB_INSTANCES': {
        const asset = next.assets[cmd.prefabId];
        if (!asset || asset.kind !== 'prefab') {
          errors.push(`Prefab '${cmd.prefabId}' not found.`);
          break;
        }

        if (cmd.sourceEntityId) {
          const sourceEnt = scene.entities[cmd.sourceEntityId];
          if (!sourceEnt) {
            errors.push(`Source entity '${cmd.sourceEntityId}' not found.`);
            break;
          }
          asset.template = {
            name: sourceEnt.name,
            visible: sourceEnt.visible,
            locked: sourceEnt.locked,
            transform: createDefaultTransform({
              rotation: sourceEnt.transform.rotation,
              scale: sourceEnt.transform.scale,
            }),
            components: JSON.parse(
              JSON.stringify(sourceEnt.components)
            ) as EntityComponent[],
          };
          changed = true;
        }

        for (const sc of next.scenes) {
          for (const ent of Object.values(sc.entities)) {
            if (ent.prefabId !== cmd.prefabId) continue;
            if (cmd.sourceEntityId && ent.id === cmd.sourceEntityId) continue;
            ent.transform.scale = [...asset.template.transform.scale] as Vec3;
            ent.components = (
              JSON.parse(
                JSON.stringify(asset.template.components)
              ) as EntityComponent[]
            ).map((c) => ({ ...c, id: generateId('cmp') }));
            changed = true;
          }
        }
        break;
      }

      case 'UPDATE_PROJECT_SETTINGS': {
        if (typeof cmd.name === 'string' && cmd.name.trim()) {
          next.name = cmd.name.trim();
          changed = true;
        }
        if (cmd.patch) {
          next.settings = {
            ...next.settings,
            ...cmd.patch,
          };
          changed = true;
        }
        break;
      }

      case 'UPDATE_DATA_TABLES': {
        const baseTables = next.dataTables ?? createDefaultDataTables();
        next.dataTables = {
          items: cmd.patch.items ?? baseTables.items,
          quests: cmd.patch.quests ?? baseTables.quests,
          lootTables: cmd.patch.lootTables ?? baseTables.lootTables,
        };
        changed = true;
        break;
      }

      case 'UPDATE_LOCALIZATION': {
        const baseLoc = next.localization ?? createDefaultLocalization();
        next.localization = {
          activeLocale: cmd.patch.activeLocale ?? baseLoc.activeLocale,
          entries: cmd.patch.entries ?? baseLoc.entries,
        };
        changed = true;
        break;
      }
    }
  }

  return {
    project: changed ? next : currentProject,
    changed,
    createdEntityIds,
    createdSceneId,
    createdAssetIds,
    selectedEntityIdOverride,
    errors,
  };
}

import type { Vec3 } from './project';

export type ComponentType =
  | 'SpriteRenderer'
  | 'MeshRenderer'
  | 'Light'
  | 'Camera'
  | 'Tilemap'
  | 'ParallaxLayer'
  | 'MovingPlatform'
  | 'PathFollower'
  | 'PressurePlate'
  | 'CutsceneSequencer'
  | 'Collider'
  | 'RigidBody'
  | 'CharacterController'
  | 'Health'
  | 'EnemyAI'
  | 'Projectile'
  | 'PortalTrigger'
  | 'EventGraph'
  | 'AnimationPlayer'
  | 'Animator'
  | 'ShaderEffect'
  | 'ParticleEmitter'
  | 'DialogueTrigger'
  | 'AudioSource'
  | 'Script';

interface BaseComponent {
  id: string;
  type: ComponentType;
  enabled: boolean;
}

export type BillboardMode = 'none' | 'y-axis' | 'full';
export type SpritePivotY = 'bottom' | 'center';

export type SpriteAnimEventAction =
  | 'PLAY_SFX'
  | 'SPAWN_PARTICLE'
  | 'MELEE_HITBOX'
  | 'LOG';

export interface SpriteAnimationEvent {
  id: string;
  frameIndex: number;
  action: SpriteAnimEventAction;
  value: string;
}

export interface SpriteRendererComponent extends BaseComponent {
  type: 'SpriteRenderer';
  assetId: string | null;
  activeTag: string;
  playing: boolean;
  loop: boolean;
  playbackSpeed: number;
  currentFrame: number;
  pixelsPerUnit: number;
  flipX: boolean;
  flipY: boolean;
  tint: string;
  opacity: number;
  billboard: BillboardMode;
  lit: boolean;
  /** Enable tangent-space 2D normal map lighting on lit sprites (HD-2D) */
  useNormalMap?: boolean;
  /** Normal map relief intensity (0.1..3.0, default 1.2) */
  normalScale?: number;
  castShadow: boolean;
  receiveShadow: boolean;
  pivotY: SpritePivotY;
  animationEvents?: SpriteAnimationEvent[];
}

export type PrimitiveMeshKind = 'box' | 'plane' | 'sphere' | 'cylinder';

export interface MeshRendererComponent extends BaseComponent {
  type: 'MeshRenderer';
  source: 'primitive' | 'asset';
  primitive: PrimitiveMeshKind;
  assetId: string | null;
  color: string;
  roughness: number;
  metalness: number;
  castShadow: boolean;
  receiveShadow: boolean;
  wireframe: boolean;
  /** Phase 18: 3D GLB/GLTF Skeletal AnimationMixer settings */
  animationClip?: string;
  animationPlaying?: boolean;
  animationLoop?: boolean;
  animationSpeed?: number;
}

export type LightKind = 'directional' | 'point' | 'hemisphere';

export interface LightComponent extends BaseComponent {
  type: 'Light';
  lightType: LightKind;
  color: string;
  intensity: number;
  distance: number;
  castShadow: boolean;
  flicker?: boolean;
  flickerSpeed?: number;
  flickerAmount?: number;
}

export interface CameraComponent extends BaseComponent {
  type: 'Camera';
  projection: 'orthographic' | 'perspective';
  fov: number;
  orthoSize: number;
  near: number;
  far: number;
  isMain: boolean;
  followTargetId?: string | null;
  followOffset?: Vec3;
  followSmoothing?: number;
  useBounds?: boolean;
  boundsMin?: [number, number];
  boundsMax?: [number, number];
  /** Phase 16: Cinemachine / Camera2D deadzone [halfWidth, halfHeight] before panning */
  deadzone?: [number, number];
  /** Phase 16: Horizontal lookahead distance in the direction target faces */
  lookaheadX?: number;
  /** Phase 16: Auto-shake camera when player/enemies take combat damage */
  shakeOnDamage?: boolean;
}

export interface TilemapLayer {
  id: string;
  name: string;
  visible: boolean;
  collidable: boolean;
  zOffset: number;
  opacity: number;
  tiles: Record<string, number>;
}

export interface TilemapComponent extends BaseComponent {
  type: 'Tilemap';
  mode: '2d' | '3d';
  cellSize: number;
  assetId: string | null;
  autoColliders: boolean;
  /** Enable 4-bit cardinal autotiling trim/edge rendering */
  autoTile?: boolean;
  /** Active layer id when multi-layer mode is enabled */
  activeLayerId?: string;
  /** Optional multi-layer stack (Background / Terrain / Foreground) */
  layers?: TilemapLayer[];
  /** Legacy / primary layer map of "x,y,z" -> tile index (1-based palette id) */
  tiles: Record<string, number>;
}

export type ParallaxPreset =
  | 'sanctum_pillars'
  | 'distant_mountains'
  | 'starfield'
  | 'dungeon_bricks'
  | 'custom_texture';

export interface ParallaxLayerComponent extends BaseComponent {
  type: 'ParallaxLayer';
  preset: ParallaxPreset;
  assetId: string | null;
  scrollFactorX: number;
  scrollFactorY: number;
  autoScrollX: number;
  depthZ: number;
  width: number;
  height: number;
  repeatX: number;
  tint: string;
  opacity: number;
}

export interface MovingPlatformComponent extends BaseComponent {
  type: 'MovingPlatform';
  /** Waypoints relative to the entity's starting position */
  waypoints: Vec3[];
  speed: number;
  pauseMs: number;
  mode: 'pingpong' | 'loop';
  carryPlayer: boolean;
}

export interface PathFollowerComponent extends BaseComponent {
  type: 'PathFollower';
  /** Waypoint control points for Godot Path2D/Path3D style spline routes */
  points: Vec3[];
  curve: 'linear' | 'catmullRom';
  mode: 'loop' | 'pingpong' | 'once';
  speed: number;
  playing: boolean;
  relativeToStart: boolean;
  orientToPath: boolean;
  showPathInEditor?: boolean;
}

export type ColliderSlope = 'none' | 'left_up' | 'right_up';

export interface ColliderComponent extends BaseComponent {
  type: 'Collider';
  shape: 'box' | 'capsule' | 'sphere';
  size: Vec3;
  offset: Vec3;
  isTrigger: boolean;
  /** Jump through from below, stand solidly on top */
  oneWay?: boolean;
  /** Smooth walkable ramp surface for 2D / 2.5D platformers */
  slope?: ColliderSlope;
}

export interface RigidBodyComponent extends BaseComponent {
  type: 'RigidBody';
  bodyType: 'dynamic' | 'kinematic' | 'static';
  mass: number;
  gravityScale: number;
  lockZ: boolean;
  /** Phase 21: Allow player to push this crate/boulder in 2D/2.5D/3D puzzles */
  pushable?: boolean;
  pushFriction?: number;
}

export type PressurePlateAction =
  | 'hideTarget'
  | 'showTarget'
  | 'toggleLight'
  | 'addScore'
  | 'playCutscene';

export interface PressurePlateComponent extends BaseComponent {
  type: 'PressurePlate';
  targetEntityId: string;
  action: PressurePlateAction;
  actionValue?: string;
  stayPressed: boolean;
  pressed?: boolean;
}

export type CutsceneStepKind =
  | 'camera_pan'
  | 'dialogue'
  | 'wait'
  | 'shake'
  | 'banner'
  | 'sfx'
  | 'fade';

export interface CutsceneStep {
  id: string;
  kind: CutsceneStepKind;
  durationSec: number;
  value: string;
}

export interface CutsceneSequencerComponent extends BaseComponent {
  type: 'CutsceneSequencer';
  cutsceneName: string;
  playOnStart: boolean;
  lockPlayerInput: boolean;
  letterboxBars: boolean;
  steps: CutsceneStep[];
}

export type CharacterControllerMode = 'platformer' | 'topdown' | 'thirdperson3d';

export interface CharacterControllerComponent extends BaseComponent {
  type: 'CharacterController';
  mode: CharacterControllerMode;
  moveSpeed: number;
  jumpForce: number;
  gravity: number;
  attackDurationMs: number;
  attackDamage?: number;
  attackRange?: number;
  attackKnockback?: number;
  projectilePrefabId?: string | null;
  idleTag: string;
  walkTag: string;
  jumpTag: string;
  attackTag: string;
  autoFlipX: boolean;
  /** Phase 16: Configurable platformer feel & Dash */
  coyoteTimeMs?: number;
  jumpBufferMs?: number;
  variableJumpCut?: number;
  dashEnabled?: boolean;
  dashSpeed?: number;
  dashDurationMs?: number;
  dashCooldownMs?: number;
  hitstopOnHitMs?: number;
}

export interface HealthComponent extends BaseComponent {
  type: 'Health';
  current: number;
  max: number;
  invincibilityMs: number;
  syncWithHud: boolean;
  destroyOnZero: boolean;
  scoreOnDefeat: number;
  dropPrefabId: string | null;
}

export type EnemyBehavior = 'patrol' | 'chase' | 'stationary';

export interface EnemyAIComponent extends BaseComponent {
  type: 'EnemyAI';
  behavior: EnemyBehavior;
  moveSpeed: number;
  patrolDistance: number;
  detectRange: number;
  contactDamage: number;
  knockbackForce: number;
  gravity: number;
  autoFlipX: boolean;
  /** Phase 10: Enable Grid A* obstacle-avoidance pathfinding */
  usePathfinding?: boolean;
  /** Navigation plane for Grid A* ('xy' for 2D/platformer, 'xz' for top-down/3D) */
  navPlane?: 'xy' | 'xz';
  /** Require clear raycast line-of-sight before chasing player */
  requireLineOfSight?: boolean;
}

export interface ProjectileComponent extends BaseComponent {
  type: 'Projectile';
  speed: number;
  direction: Vec3;
  damage: number;
  lifetime: number;
  owner: 'player' | 'enemy';
  destroyOnHit: boolean;
}

export interface PortalTriggerComponent extends BaseComponent {
  type: 'PortalTrigger';
  targetSceneId: string;
  spawnPosition: Vec3;
  requireInteract: boolean;
  interactKey: string;
  promptText: string;
  isVictoryGoal: boolean;
}

export type EventTriggerType =
  | 'onStart'
  | 'onUpdate'
  | 'onKeyPress'
  | 'onTriggerEnter'
  | 'onTriggerExit';

export type EventActionType =
  | 'LOG_MESSAGE'
  | 'SET_ANIMATION_TAG'
  | 'PLAY_ANIMATION_CLIP'
  | 'TELEPORT_ENTITY'
  | 'MOVE_ENTITY'
  | 'TOGGLE_VISIBILITY'
  | 'SET_LIGHT_INTENSITY'
  | 'SPAWN_PARTICLE_BURST'
  | 'SPAWN_PREFAB'
  | 'DAMAGE_ENTITY'
  | 'LOAD_SCENE'
  | 'TRIGGER_VICTORY'
  | 'TRIGGER_GAME_OVER'
  | 'ADD_SCORE'
  | 'MODIFY_HP'
  | 'GIVE_ITEM'
  | 'START_DIALOGUE'
  | 'PLAY_SFX'
  | 'PLAY_AUDIO'
  | 'SHAKE_CAMERA'
  | 'HITSTOP'
  | 'DESTROY_ENTITY';

export interface VisualEventRule {
  id: string;
  enabled: boolean;
  trigger: EventTriggerType;
  /** Key code (e.g. KeyE, Space) or optional otherEntityId for trigger events */
  triggerParam: string;
  action: EventActionType;
  /** Target entity id (empty or 'self' means current entity) */
  targetEntityId: string;
  /** Action payload string (message, tag name, "x,y,z", numeric value) */
  actionValue: string;
}

export type VisualNodeKind =
  | 'trigger_start'
  | 'trigger_update'
  | 'trigger_key'
  | 'trigger_enter'
  | 'cond_compare_score'
  | 'cond_compare_hp'
  | 'cond_has_item'
  | 'cond_random'
  | 'action_add_score'
  | 'action_modify_hp'
  | 'action_sfx'
  | 'action_shake'
  | 'action_hitstop'
  | 'action_burst'
  | 'action_dialogue'
  | 'action_give_item'
  | 'action_teleport'
  | 'action_anim_tag'
  | 'action_play_clip'
  | 'action_log';

export interface VisualScriptNode {
  id: string;
  kind: VisualNodeKind;
  label: string;
  x: number;
  y: number;
  param: string;
  param2?: string;
}

export interface VisualScriptEdge {
  id: string;
  fromNodeId: string;
  fromPort: 'out' | 'true' | 'false';
  toNodeId: string;
}

export interface EventGraphComponent extends BaseComponent {
  type: 'EventGraph';
  rules: VisualEventRule[];
  /** Phase 20: Optional node-based Blueprint / VisualScript graph */
  nodes?: VisualScriptNode[];
  edges?: VisualScriptEdge[];
}

export type KeyframeEasing = 'linear' | 'easeInOut' | 'easeOut' | 'step';

export type AnimatableProperty =
  | 'position.x'
  | 'position.y'
  | 'position.z'
  | 'rotation.x'
  | 'rotation.y'
  | 'rotation.z'
  | 'scale.x'
  | 'scale.y'
  | 'scale.z'
  | 'sprite.opacity'
  | 'light.intensity'
  | 'shader.intensity';

export interface AnimationKeyframe {
  id: string;
  time: number;
  value: number;
  easing: KeyframeEasing;
}

export interface AnimationTrack {
  id: string;
  property: AnimatableProperty;
  keyframes: AnimationKeyframe[];
}

export interface AnimationClip {
  id: string;
  name: string;
  duration: number;
  loop: boolean;
  tracks: AnimationTrack[];
}

export interface AnimationPlayerComponent extends BaseComponent {
  type: 'AnimationPlayer';
  clips: AnimationClip[];
  activeClipId: string | null;
  playOnStart: boolean;
  speed: number;
}

export type AnimatorParamType = 'float' | 'bool';
export type AnimatorCompareOp = '>' | '<' | '==' | '!=';

export interface AnimatorParameter {
  name: string;
  type: AnimatorParamType;
  value: number | boolean;
}

export interface AnimatorState {
  id: string;
  name: string;
  spriteTag: string;
  clipId?: string;
  /** Visual node position in Inspector state graph (0..100%) */
  x: number;
  y: number;
}

export interface AnimatorTransition {
  id: string;
  fromStateId: string;
  toStateId: string;
  paramName: string;
  op: AnimatorCompareOp;
  targetValue: number | boolean;
}

export interface AnimatorComponent extends BaseComponent {
  type: 'Animator';
  states: AnimatorState[];
  defaultStateId: string;
  parameters: AnimatorParameter[];
  transitions: AnimatorTransition[];
  /** Auto-syncs speed, grounded, attacking, velocityY from CharacterController */
  autoBindController: boolean;
}

export type ParticlePreset = 'embers' | 'explosion' | 'dust' | 'arcane' | 'rain';

export interface ParticleEmitterComponent extends BaseComponent {
  type: 'ParticleEmitter';
  preset: ParticlePreset;
  playing: boolean;
  loop: boolean;
  emitRate: number;
  burstCount: number;
  lifetime: number;
  speed: number;
  spread: number;
  gravity: number;
  startSize: number;
  endSize: number;
  startColor: string;
  endColor: string;
}

export interface DialogueTriggerComponent extends BaseComponent {
  type: 'DialogueTrigger';
  dialogueAssetId: string | null;
  interactKey: string;
  autoTriggerOnEnter: boolean;
  promptText: string;
}

export type ShaderFxPreset =
  | 'none'
  | 'outline'
  | 'dissolve'
  | 'water_sway'
  | 'hit_flash'
  | 'hologram';

export interface ShaderEffectComponent extends BaseComponent {
  type: 'ShaderEffect';
  preset: ShaderFxPreset;
  color: string;
  intensity: number;
  speed: number;
  thickness: number;
}

export interface AudioSourceComponent extends BaseComponent {
  type: 'AudioSource';
  assetId: string | null;
  channel?: 'sfx' | 'bgm';
  volume: number;
  loop: boolean;
  playOnStart: boolean;
  /** Phase 11: 2D/3D spatial distance attenuation relative to player/camera */
  spatial?: boolean;
  refDistance?: number;
  maxDistance?: number;
  /** Smoothly crossfade BGM when triggered */
  crossfadeMs?: number;
}

export interface ScriptComponent extends BaseComponent {
  type: 'Script';
  scriptName: string;
  code: string;
}

export type EntityComponent =
  | SpriteRendererComponent
  | MeshRendererComponent
  | LightComponent
  | CameraComponent
  | TilemapComponent
  | ParallaxLayerComponent
  | MovingPlatformComponent
  | PathFollowerComponent
  | PressurePlateComponent
  | CutsceneSequencerComponent
  | ColliderComponent
  | RigidBodyComponent
  | CharacterControllerComponent
  | HealthComponent
  | EnemyAIComponent
  | ProjectileComponent
  | PortalTriggerComponent
  | EventGraphComponent
  | AnimationPlayerComponent
  | AnimatorComponent
  | ShaderEffectComponent
  | ParticleEmitterComponent
  | DialogueTriggerComponent
  | AudioSourceComponent
  | ScriptComponent;

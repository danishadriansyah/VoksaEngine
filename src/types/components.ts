import type { Vec3 } from './project';

export type ComponentType =
  | 'SpriteRenderer'
  | 'MeshRenderer'
  | 'Light'
  | 'Camera'
  | 'Tilemap'
  | 'Collider'
  | 'RigidBody'
  | 'AudioSource'
  | 'Script';

interface BaseComponent {
  id: string;
  type: ComponentType;
  enabled: boolean;
}

export type BillboardMode = 'none' | 'y-axis' | 'full';
export type SpritePivotY = 'bottom' | 'center';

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
  castShadow: boolean;
  receiveShadow: boolean;
  pivotY: SpritePivotY;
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
}

export type LightKind = 'directional' | 'point' | 'hemisphere';

export interface LightComponent extends BaseComponent {
  type: 'Light';
  lightType: LightKind;
  color: string;
  intensity: number;
  distance: number;
  castShadow: boolean;
}

export interface CameraComponent extends BaseComponent {
  type: 'Camera';
  projection: 'orthographic' | 'perspective';
  fov: number;
  orthoSize: number;
  near: number;
  far: number;
  isMain: boolean;
}

export interface TilemapComponent extends BaseComponent {
  type: 'Tilemap';
  mode: '2d' | '3d';
  cellSize: number;
  assetId: string | null;
  /** Map of "x,y,z" -> tile index */
  tiles: Record<string, number>;
}

export interface ColliderComponent extends BaseComponent {
  type: 'Collider';
  shape: 'box' | 'capsule' | 'sphere';
  size: Vec3;
  offset: Vec3;
  isTrigger: boolean;
}

export interface RigidBodyComponent extends BaseComponent {
  type: 'RigidBody';
  bodyType: 'dynamic' | 'kinematic' | 'static';
  mass: number;
  gravityScale: number;
  lockZ: boolean;
}

export interface AudioSourceComponent extends BaseComponent {
  type: 'AudioSource';
  assetId: string | null;
  volume: number;
  loop: boolean;
  playOnStart: boolean;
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
  | ColliderComponent
  | RigidBodyComponent
  | AudioSourceComponent
  | ScriptComponent;

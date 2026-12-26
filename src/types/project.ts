import type { EntityComponent } from './components';

export type Vec3 = [number, number, number];

export type CameraMode = '2D' | '2.5D' | '3D';

export type GizmoMode = 'select' | 'translate' | 'rotate' | 'scale';

export interface Transform {
  position: Vec3;
  /** Euler angles in degrees [x, y, z] */
  rotation: Vec3;
  scale: Vec3;
}

/** Exact flat JSON schema exported by Voksa Pixel (`spritesheet.json`) */
export interface VoksaSpritesheetFrame {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  durationMs: number;
}

export interface VoksaSpritesheetTag {
  name: string;
  from: number;
  to: number;
}

export interface VoksaSpritesheetMeta {
  image: string;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  totalFrames: number;
  padding: number;
}

export interface VoksaSpritesheetMetadata {
  meta: VoksaSpritesheetMeta;
  frames: VoksaSpritesheetFrame[];
  tags: VoksaSpritesheetTag[];
}

export type AssetKind =
  | 'spritesheet'
  | 'texture'
  | 'model3d'
  | 'audio'
  | 'dialogue'
  | 'prefab';

interface BaseAssetRecord {
  id: string;
  name: string;
  kind: AssetKind;
  sourceFilename?: string;
  importedAt: number;
}

export interface SpritesheetAsset extends BaseAssetRecord {
  kind: 'spritesheet';
  imageDataUrl: string;
  /** Optional tangent-space 2D normal map (e.g. spritesheet_normal.png from Voksa Pixel) */
  normalMapDataUrl?: string | null;
  sheetWidth: number;
  sheetHeight: number;
  metadata: VoksaSpritesheetMetadata;
}

export interface TextureAsset extends BaseAssetRecord {
  kind: 'texture';
  imageDataUrl: string;
  /** Optional tangent-space 2D normal map for HD-2D dynamic lighting */
  normalMapDataUrl?: string | null;
  width: number;
  height: number;
}

export interface Model3DAsset extends BaseAssetRecord {
  kind: 'model3d';
  dataUrl: string;
  format: 'glb' | 'gltf';
}

export interface AudioAsset extends BaseAssetRecord {
  kind: 'audio';
  dataUrl: string;
  mimeType: string;
}

export interface DialogueChoice {
  id: string;
  label: string;
  nextNodeId: string | null;
  scoreDelta?: number;
  hpDelta?: number;
}

export interface DialogueNode {
  id: string;
  speaker: string;
  text: string;
  nextNodeId: string | null;
  choices?: DialogueChoice[];
}

export interface DialogueAsset extends BaseAssetRecord {
  kind: 'dialogue';
  startNodeId: string;
  nodes: DialogueNode[];
}

export interface PrefabTemplate {
  name: string;
  visible: boolean;
  locked: boolean;
  transform: Transform;
  components: EntityComponent[];
}

export interface PrefabAsset extends BaseAssetRecord {
  kind: 'prefab';
  template: PrefabTemplate;
}

export type AssetRecord =
  | SpritesheetAsset
  | TextureAsset
  | Model3DAsset
  | AudioAsset
  | DialogueAsset
  | PrefabAsset;

export type EntityPreset =
  | 'empty'
  | 'sprite2d'
  | 'billboard25d'
  | 'mesh3d'
  | 'tilemap'
  | 'camera'
  | 'directionalLight'
  | 'pointLight'
  | 'particle'
  | 'dialogueNpc'
  | 'enemy'
  | 'portal'
  | 'projectile'
  | 'movingPlatform'
  | 'pathRoute'
  | 'pushCrate'
  | 'pressurePlate'
  | 'cutscene'
  | 'parallax'
  | 'slope'
  | 'trigger';

export interface EntityNode {
  id: string;
  name: string;
  parentId: string | null;
  childIds: string[];
  /** Optional linked PrefabAsset id for Unity-style Prefab Instance Sync */
  prefabId?: string | null;
  visible: boolean;
  locked: boolean;
  transform: Transform;
  components: EntityComponent[];
}

export interface PostProcessingConfig {
  enabled: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  tiltShiftEnabled: boolean;
  tiltShiftFocus: number;
  tiltShiftAmount: number;
  vignetteEnabled: boolean;
  vignetteIntensity: number;
  pixelateEnabled: boolean;
  pixelSize: number;
  saturation: number;
  contrast: number;
}

export interface DayNightCycleConfig {
  enabled: boolean;
  /** Time of day in hours (0..24: 6=dawn, 12=noon, 18=dusk, 0=midnight) */
  timeOfDay: number;
  /** Full 24h cycle duration in real seconds */
  cycleDurationSec: number;
  /** Advance automatically during Play Mode */
  autoAdvance: boolean;
}

export interface Scene {
  id: string;
  name: string;
  cameraMode: CameraMode;
  backgroundColor: string;
  ambientLightColor: string;
  ambientLightIntensity: number;
  fogEnabled?: boolean;
  fogColor?: string;
  fogNear?: number;
  fogFar?: number;
  dayNightCycle?: DayNightCycleConfig;
  postProcessing?: PostProcessingConfig;
  rootIds: string[];
  entities: Record<string, EntityNode>;
}

export interface HudPos {
  /** Percentage from left (0..92) */
  x: number;
  /** Percentage from top (0..92) */
  y: number;
}

export interface HudCustomWidget {
  id: string;
  text: string;
  color: string;
  bgColor: string;
  x: number;
  y: number;
}

export interface InventorySlot {
  id: string;
  name: string;
  icon: 'sword' | 'potion' | 'key' | 'fireball' | 'shield' | 'gem';
  count: number;
  effect?: 'heal' | 'score' | 'projectile' | 'none';
  effectValue?: number;
}

export interface HudConfig {
  enabled: boolean;
  showHpBar: boolean;
  hpLabel: string;
  hpCurrent: number;
  hpMax: number;
  hpColor: string;
  hpPos?: HudPos;
  showScore: boolean;
  scoreLabel: string;
  scoreValue: number;
  scorePos?: HudPos;
  showControlsHint: boolean;
  bannerText: string;
  bannerPos?: HudPos;
  customWidgets?: HudCustomWidget[];
  /** Phase 10: Interactive Title Screen & Inventory Hotbar */
  showTitleScreen?: boolean;
  titleSubtitle?: string;
  showHotbar?: boolean;
  hotbarSlots?: InventorySlot[];
  activeHotbarIndex?: number;
  /** Phase 22: Dynamic 2D/2.5D/3D Minimap Radar HUD */
  showMinimap?: boolean;
}

export interface AudioMixerSettings {
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
  retroSfxEnabled: boolean;
}

export type InputActionName =
  | 'moveLeft'
  | 'moveRight'
  | 'moveUp'
  | 'moveDown'
  | 'jump'
  | 'dash'
  | 'attack'
  | 'fire'
  | 'interact'
  | 'useItem'
  | 'pause';

export type InputMapConfig = Record<InputActionName, string[]>;

export interface ProjectSettings {
  pixelsPerUnit: number;
  gridSnap: boolean;
  snapSize: number;
  rotationSnapDeg: number;
  scaleSnap: number;
  showGrid: boolean;
  showAxes: boolean;
  gravity: number;
  audioMixer?: AudioMixerSettings;
  /** Phase 17: Godot-style rebindable InputMap actions */
  inputMap?: InputMapConfig;
}

export interface DataItemRecord {
  id: string;
  name: string;
  icon: InventorySlot['icon'];
  category: 'consumable' | 'weapon' | 'armor' | 'key' | 'material';
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  value: number;
  effect: 'heal' | 'score' | 'projectile' | 'none';
  effectValue: number;
  description: string;
}

export interface DataQuestRecord {
  id: string;
  title: string;
  description: string;
  objective: string;
  targetCount: number;
  rewardScore: number;
  rewardItemId?: string | null;
  completed?: boolean;
}

export interface DataLootEntry {
  itemId: string;
  weight: number;
  minQty: number;
  maxQty: number;
}

export interface DataLootTableRecord {
  id: string;
  name: string;
  entries: DataLootEntry[];
}

export interface ProjectDataTables {
  items: DataItemRecord[];
  quests: DataQuestRecord[];
  lootTables: DataLootTableRecord[];
}

export type LocaleCode = 'en' | 'id' | 'jp';

export interface LocalizationEntry {
  key: string;
  en: string;
  id: string;
  jp: string;
}

export interface LocalizationConfig {
  activeLocale: LocaleCode;
  entries: LocalizationEntry[];
}

export interface VoksaProject {
  version: 1;
  id: string;
  name: string;
  activeSceneId: string;
  scenes: Scene[];
  assets: Record<string, AssetRecord>;
  settings: ProjectSettings;
  hud?: HudConfig;
  /** Phase 19: Unity ScriptableObject / Godot Resource offline RPG Data Tables */
  dataTables?: ProjectDataTables;
  /** Phase 21: Offline multi-language localization table (EN / ID / JP) */
  localization?: LocalizationConfig;
}

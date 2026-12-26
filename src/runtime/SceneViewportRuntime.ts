import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { getActiveScene } from '../engine/commandDispatcher';
import { samplePathPolyline } from '../engine/pathSpline';
import { getActiveTilemapLayer, getEffectiveTilemapLayers } from '../engine/tilePalette';
import type {
  CameraComponent,
  ColliderComponent,
  LightComponent,
  MeshRendererComponent,
  ParallaxLayerComponent,
  ParticleEmitterComponent,
  ParticlePreset,
  PathFollowerComponent,
  ShaderEffectComponent,
  SpriteRendererComponent,
  TilemapComponent,
} from '../types/components';
import type { TilePaintCell } from '../types/commands';
import type {
  CameraMode,
  EntityNode,
  GizmoMode,
  Transform,
  Vec3,
  VoksaProject,
} from '../types/project';
import { AudioMixer, type RetroSfxName } from './AudioMixer';
import { GamepadInputPoller } from './GamepadInput';
import { GameplayRuntime, type RuntimeUiSnapshot } from './GameplayRuntime';
import { GltfAssetLoader } from './GltfAssetLoader';
import { ParallaxLayerInstance } from './ParallaxBackgroundHelper';
import { ParticleEmitterInstance } from './ParticleSystem';
import { PostProcessingPipeline } from './PostProcessingPipeline';
import { InputReplayRecorder, type ReplayMode } from './ReplayRecorder';
import type { RuntimeInputState } from './ScriptRunner';
import {
  advanceTimeOfDay,
  evaluateDayNightState,
} from '../engine/dayNightCycle';
import { Sprite25DInstance } from './Sprite25DHelper';
import { TextureCache } from './TextureCache';
import {
  tickAnimatedTileTextures,
  TilemapInstance,
} from './TilemapRenderer';

export type PlayState = 'stopped' | 'playing' | 'paused';

export interface TileBrushConfig {
  active: boolean;
  mode: 'paint' | 'erase';
  tileId: number;
  /** Z index in 2D Tilemap mode, or Y height layer in 3D GridMap mode */
  layer: number;
}

export interface ViewportCallbacks {
  onSelectEntity: (entityId: string | null) => void;
  onTransformCommit: (entityId: string, transform: Transform) => void;
  onPaintTiles?: (entityId: string, cells: TilePaintCell[], layerId?: string) => void;
  onRuntimeUiChange?: (ui: RuntimeUiSnapshot | null) => void;
  onStats?: (stats: {
    fps: number;
    entities: number;
    drawCalls: number;
    triangles: number;
    frameMs: number;
  }) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
  onReplayStatus?: (status: { mode: ReplayMode; frames: number }) => void;
}

interface MeshRuntimeEntry {
  object: THREE.Object3D;
  signature: string;
  mixer?: THREE.AnimationMixer;
  clips?: THREE.AnimationClip[];
  activeAction?: THREE.AnimationAction;
  activeClipName?: string;
  playing?: boolean;
  loop?: boolean;
  speed?: number;
}

interface EntityRuntimeRecord {
  group: THREE.Group;
  sprites: Map<string, Sprite25DInstance>;
  meshes: Map<string, MeshRuntimeEntry>;
  tilemaps: Map<string, TilemapInstance>;
  parallaxes: Map<string, ParallaxLayerInstance>;
  particles: Map<string, ParticleEmitterInstance>;
  lights: Map<string, { light: THREE.Light; helper: THREE.Mesh; baseIntensity: number; flicker: boolean; flickerSpeed: number; flickerAmount: number; signature: string }>;
  cameras: Map<string, { camera: THREE.Camera; helper: THREE.Group; signature: string }>;
  colliders: Map<string, { helper: THREE.LineSegments; signature: string }>;
  paths: Map<string, { helper: THREE.Group; signature: string }>;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export class SceneViewportRuntime {
  private container: HTMLElement;
  private callbacks: ViewportCallbacks;
  private renderer: THREE.WebGLRenderer;
  private threeScene: THREE.Scene;
  private ambientLight: THREE.AmbientLight;
  private contentRoot: THREE.Group;
  private editorHelpersRoot: THREE.Group;

  private perspCamera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private activeEditorCamera: THREE.Camera;
  private orbitControls: OrbitControls;
  private transformControls: TransformControls;
  private transformHelper: THREE.Object3D;

  private gridHelper: THREE.GridHelper;
  private axesHelper: THREE.AxesHelper;
  private selectionBox: THREE.BoxHelper;
  private brushPreviewMesh: THREE.Mesh;

  private textureCache = new TextureCache();
  private gltfLoader = new GltfAssetLoader();
  private audioMixer = new AudioMixer();
  private gamepadPoller = new GamepadInputPoller();
  private replayRecorder = new InputReplayRecorder();
  private replayGhostMesh: THREE.Mesh;
  private postProcessing: PostProcessingPipeline;
  private gameplayRuntime: GameplayRuntime;
  private entityRecords = new Map<string, EntityRuntimeRecord>();
  private elapsedClock = 0;

  private currentProject: VoksaProject | null = null;
  private selectedEntityId: string | null = null;
  private cameraMode: CameraMode = '2.5D';
  private gizmoMode: GizmoMode = 'translate';
  private playState: PlayState = 'stopped';
  private debugColliders = false;
  private pendingStepCount = 0;

  private tileBrush: TileBrushConfig = {
    active: false,
    mode: 'paint',
    tileId: 1,
    layer: 0,
  };
  private isPaintingStroke = false;
  private strokePaintedCells = new Map<string, TilePaintCell>();

  private inputState: RuntimeInputState = {
    keysDown: new Set<string>(),
    keysPressedThisFrame: new Set<string>(),
  };

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
  private isDraggingGizmo = false;
  private resizeObserver: ResizeObserver;
  private rafId = 0;
  private lastFrameTime = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: ViewportCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const aspect = width / height;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.threeScene = new THREE.Scene();
    this.threeScene.background = new THREE.Color('#0f1118');

    this.ambientLight = new THREE.AmbientLight('#8d9ec4', 0.65);
    this.threeScene.add(this.ambientLight);

    // Phase 22: Translucent cyan Speedrun Replay Ghost Marker
    this.replayGhostMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 1.05, 0.35),
      new THREE.MeshBasicMaterial({
        color: '#5cd6ed',
        transparent: true,
        opacity: 0.42,
        wireframe: false,
      })
    );
    this.replayGhostMesh.visible = false;
    this.threeScene.add(this.replayGhostMesh);

    this.contentRoot = new THREE.Group();
    this.contentRoot.name = 'VoksaSceneRoot';
    this.threeScene.add(this.contentRoot);

    this.editorHelpersRoot = new THREE.Group();
    this.editorHelpersRoot.name = 'VoksaEditorHelpers';
    this.threeScene.add(this.editorHelpersRoot);

    this.perspCamera = new THREE.PerspectiveCamera(44, aspect, 0.1, 250);
    this.perspCamera.position.set(0, 4.2, 8.8);

    const frustum = 5;
    this.orthoCamera = new THREE.OrthographicCamera(
      -frustum * aspect,
      frustum * aspect,
      frustum,
      -frustum,
      0.1,
      200
    );
    this.orthoCamera.position.set(0, 1.2, 20);
    this.orthoCamera.lookAt(0, 1.2, 0);

    this.activeEditorCamera = this.perspCamera;

    this.postProcessing = new PostProcessingPipeline(
      this.renderer,
      this.threeScene,
      this.activeEditorCamera,
      width,
      height
    );

    this.orbitControls = new OrbitControls(
      this.activeEditorCamera,
      this.renderer.domElement
    );
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.target.set(0, 0.8, 0);

    this.transformControls = new TransformControls(
      this.activeEditorCamera,
      this.renderer.domElement
    );
    this.transformControls.setSize(0.85);
    this.transformHelper = this.transformControls.getHelper();
    this.threeScene.add(this.transformHelper);

    this.transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      this.isDraggingGizmo = dragging;
      this.orbitControls.enabled = !dragging;

      if (!dragging && this.selectedEntityId) {
        const rec = this.entityRecords.get(this.selectedEntityId);
        if (rec) {
          this.callbacks.onTransformCommit(this.selectedEntityId, {
            position: [
              round3(rec.group.position.x),
              round3(rec.group.position.y),
              round3(rec.group.position.z),
            ],
            rotation: [
              round3(rec.group.rotation.x * RAD2DEG),
              round3(rec.group.rotation.y * RAD2DEG),
              round3(rec.group.rotation.z * RAD2DEG),
            ],
            scale: [
              round3(rec.group.scale.x),
              round3(rec.group.scale.y),
              round3(rec.group.scale.z),
            ],
          });
        }
      }
    });

    this.gridHelper = new THREE.GridHelper(32, 32, '#3d404d', '#22242d');
    this.editorHelpersRoot.add(this.gridHelper);

    this.axesHelper = new THREE.AxesHelper(2.5);
    this.editorHelpersRoot.add(this.axesHelper);

    this.selectionBox = new THREE.BoxHelper(new THREE.Object3D(), '#5cd6ed');
    this.selectionBox.visible = false;
    this.editorHelpersRoot.add(this.selectionBox);

    this.brushPreviewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 1.02, 1.02),
      new THREE.MeshBasicMaterial({
        color: '#5cd6ed',
        wireframe: true,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.brushPreviewMesh.visible = false;
    this.editorHelpersRoot.add(this.brushPreviewMesh);

    this.gameplayRuntime = new GameplayRuntime({
      onLog: (level, source, message) =>
        this.callbacks.onLog?.(level, `[${source}] ${message}`),
      onPlayAudio: (assetId, volume, loop, channel, crossfadeMs) => {
        const asset = this.currentProject?.assets[assetId];
        if (asset?.kind === 'audio') {
          this.audioMixer.playClip(asset.dataUrl, {
            volume,
            loop,
            channel,
            crossfadeMs,
          });
        }
      },
      onPlayRetroSfx: (kind) => this.audioMixer.playRetroSfx(kind),
      onSpawnParticleBurst: (entityId, count, preset) =>
        this.triggerParticleBurst(entityId, count, preset),
      onSceneGraphChanged: () => {
        if (this.currentProject) {
          this.syncProject(this.currentProject);
        }
      },
      onUiChange: (snapshot) => this.callbacks.onRuntimeUiChange?.(snapshot),
    });

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.applyCameraMode('2.5D', true);
    this.loop();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;

    this.renderer.setSize(width, height);
    this.postProcessing.resize(width, height);
    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();

    const frustum = 5;
    this.orthoCamera.left = -frustum * aspect;
    this.orthoCamera.right = frustum * aspect;
    this.orthoCamera.top = frustum;
    this.orthoCamera.bottom = -frustum;
    this.orthoCamera.updateProjectionMatrix();
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.playState === 'stopped') return;
    if (
      e.target instanceof HTMLElement &&
      (e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.tagName === 'SELECT')
    ) {
      return;
    }
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'F5' ||
      e.code === 'F9'
    ) {
      e.preventDefault();
    }
    if (!this.inputState.keysDown.has(e.code)) {
      this.inputState.keysPressedThisFrame.add(e.code);
    }
    this.inputState.keysDown.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.inputState.keysDown.delete(e.code);
  };

  private getActiveTilemapTarget(): {
    entity: EntityNode;
    comp: TilemapComponent;
  } | null {
    if (!this.currentProject) return null;
    const scene = getActiveScene(this.currentProject);
    if (this.selectedEntityId) {
      const sel = scene.entities[this.selectedEntityId];
      const comp = sel?.components.find(
        (c): c is TilemapComponent => c.type === 'Tilemap' && c.enabled
      );
      if (sel && comp) return { entity: sel, comp };
    }
    for (const ent of Object.values(scene.entities)) {
      const comp = ent.components.find(
        (c): c is TilemapComponent => c.type === 'Tilemap' && c.enabled
      );
      if (comp) return { entity: ent, comp };
    }
    return null;
  }

  private raycastTileCell(
    clientX: number,
    clientY: number,
    entity: EntityNode,
    comp: TilemapComponent
  ): { x: number; y: number; z: number; worldCenter: Vec3 } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.activeEditorCamera);

    const cell = Math.max(0.1, comp.cellSize || 1);
    const origin = entity.transform.position;
    const layerOffset = this.tileBrush.layer * cell;

    const plane =
      comp.mode === '2d'
        ? new THREE.Plane(new THREE.Vector3(0, 0, 1), -(origin[2] + layerOffset))
        : new THREE.Plane(new THREE.Vector3(0, 1, 0), -(origin[1] + layerOffset));

    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;

    if (comp.mode === '2d') {
      const gx = Math.round((hit.x - origin[0]) / cell);
      const gy = Math.round((hit.y - origin[1]) / cell);
      const gz = Math.trunc(this.tileBrush.layer);
      return {
        x: gx,
        y: gy,
        z: gz,
        worldCenter: [
          origin[0] + gx * cell,
          origin[1] + gy * cell,
          origin[2] + gz * cell,
        ],
      };
    }

    const gx = Math.round((hit.x - origin[0]) / cell);
    const gy = Math.trunc(this.tileBrush.layer);
    const gz = Math.round((hit.z - origin[2]) / cell);
    return {
      x: gx,
      y: gy,
      z: gz,
      worldCenter: [
        origin[0] + gx * cell,
        origin[1] + gy * cell,
        origin[2] + gz * cell,
      ],
    };
  }

  private recordBrushCell(clientX: number, clientY: number): void {
    const target = this.getActiveTilemapTarget();
    if (!target) return;
    const hit = this.raycastTileCell(clientX, clientY, target.entity, target.comp);
    if (!hit) return;

    const tileId =
      this.tileBrush.mode === 'erase' ? null : this.tileBrush.tileId;
    const key = `${hit.x},${hit.y},${hit.z}`;
    this.strokePaintedCells.set(key, {
      x: hit.x,
      y: hit.y,
      z: hit.z,
      tileId,
    });

    // Non-mutating live preview during drag stroke so Undo snapshot stays pristine
    const activeLayer = getActiveTilemapLayer(target.comp);
    const previewTiles: Record<string, number> = { ...activeLayer.tiles };
    for (const [cellKey, cell] of this.strokePaintedCells.entries()) {
      if (cell.tileId === null) {
        delete previewTiles[cellKey];
      } else {
        previewTiles[cellKey] = cell.tileId;
      }
    }
    const rec = this.entityRecords.get(target.entity.id);
    const tm = rec?.tilemaps.get(target.comp.id);
    if (tm && this.currentProject) {
      const asset = target.comp.assetId
        ? this.currentProject.assets[target.comp.assetId]
        : undefined;
      const previewLayers = getEffectiveTilemapLayers(target.comp).map((l) =>
        l.id === activeLayer.id ? { ...l, tiles: previewTiles } : l
      );
      tm.update(
        { ...target.comp, tiles: previewTiles, layers: previewLayers },
        asset,
        this.textureCache
      );
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };

    if (
      this.playState === 'stopped' &&
      this.tileBrush.active &&
      e.button === 0 &&
      !e.altKey
    ) {
      const target = this.getActiveTilemapTarget();
      if (target) {
        this.isPaintingStroke = true;
        this.strokePaintedCells.clear();
        this.orbitControls.enabled = false;
        this.recordBrushCell(e.clientX, e.clientY);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.playState !== 'stopped' || !this.tileBrush.active) {
      this.brushPreviewMesh.visible = false;
      return;
    }

    const target = this.getActiveTilemapTarget();
    if (!target) {
      this.brushPreviewMesh.visible = false;
      return;
    }

    const hit = this.raycastTileCell(e.clientX, e.clientY, target.entity, target.comp);
    if (!hit) {
      this.brushPreviewMesh.visible = false;
      return;
    }

    const cell = Math.max(0.1, target.comp.cellSize || 1);
    const depth = target.comp.mode === '3d' ? cell : Math.min(0.45, cell * 0.45);
    this.brushPreviewMesh.scale.set(cell * 1.02, cell * 1.02, depth * 1.02);
    this.brushPreviewMesh.position.set(...hit.worldCenter);
    const mat = this.brushPreviewMesh.material as THREE.MeshBasicMaterial;
    mat.color.set(this.tileBrush.mode === 'erase' ? '#f87171' : '#5cd6ed');
    this.brushPreviewMesh.visible = true;

    if (this.isPaintingStroke) {
      this.recordBrushCell(e.clientX, e.clientY);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.isPaintingStroke) {
      this.isPaintingStroke = false;
      this.orbitControls.enabled = true;
      const target = this.getActiveTilemapTarget();
      if (target && this.strokePaintedCells.size > 0) {
        const cells = Array.from(this.strokePaintedCells.values());
        this.strokePaintedCells.clear();
        this.callbacks.onPaintTiles?.(
          target.entity.id,
          cells,
          target.comp.activeLayerId
        );
      }
      return;
    }

    if (this.playState !== 'stopped') return;
    if (e.button !== 0 || this.isDraggingGizmo || this.tileBrush.active) return;

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 5) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    this.raycaster.setFromCamera(ndc, this.activeEditorCamera);
    const hits = this.raycaster.intersectObjects(this.contentRoot.children, true);

    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj && obj !== this.contentRoot) {
        const entityId = obj.userData.entityId as string | undefined;
        if (entityId) {
          const scene = this.currentProject
            ? getActiveScene(this.currentProject)
            : null;
          const node = scene?.entities[entityId];
          if (node && !node.locked && node.visible) {
            this.callbacks.onSelectEntity(entityId);
            return;
          }
        }
        obj = obj.parent;
      }
    }

    this.callbacks.onSelectEntity(null);
  };

  projectScreenToWorld(clientX: number, clientY: number): Vec3 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.activeEditorCamera);

    const plane =
      this.cameraMode === '2D'
        ? new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
        : new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const target = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(plane, target);
    if (!hit) return [0, 0, 0];

    const settings = this.currentProject?.settings;
    const snap = settings?.gridSnap ? settings.snapSize || 0.5 : 0;
    const snapVal = (v: number) =>
      snap > 0 ? Math.round(v / snap) * snap : round3(v);

    if (this.cameraMode === '2D') {
      return [snapVal(target.x), snapVal(target.y), 0];
    }
    return [snapVal(target.x), 0, snapVal(target.z)];
  }

  applyCameraMode(mode: CameraMode, resetPosition = false): void {
    const modeChanged = this.cameraMode !== mode;
    this.cameraMode = mode;

    if (mode === '2D') {
      this.activeEditorCamera = this.orthoCamera;
      this.orbitControls.object = this.orthoCamera;
      this.orbitControls.enableRotate = false;
      this.orbitControls.enablePan = true;
      this.orbitControls.screenSpacePanning = true;
      this.gridHelper.rotation.set(Math.PI / 2, 0, 0);
      if (resetPosition || modeChanged) {
        this.orthoCamera.position.set(0, 1.0, 20);
        this.orthoCamera.zoom = 1;
        this.orthoCamera.updateProjectionMatrix();
        this.orbitControls.target.set(0, 1.0, 0);
      }
    } else if (mode === '2.5D') {
      this.activeEditorCamera = this.perspCamera;
      this.orbitControls.object = this.perspCamera;
      this.orbitControls.enableRotate = true;
      this.orbitControls.enablePan = true;
      this.orbitControls.screenSpacePanning = false;
      this.gridHelper.rotation.set(0, 0, 0);
      if (resetPosition || modeChanged) {
        this.perspCamera.fov = 42;
        this.perspCamera.updateProjectionMatrix();
        this.perspCamera.position.set(0, 3.8, 8.2);
        this.orbitControls.target.set(0, 0.7, 0);
      }
    } else {
      this.activeEditorCamera = this.perspCamera;
      this.orbitControls.object = this.perspCamera;
      this.orbitControls.enableRotate = true;
      this.orbitControls.enablePan = true;
      this.orbitControls.screenSpacePanning = false;
      this.gridHelper.rotation.set(0, 0, 0);
      if (resetPosition || modeChanged) {
        this.perspCamera.fov = 50;
        this.perspCamera.updateProjectionMatrix();
        this.perspCamera.position.set(6.5, 5.2, 8.5);
        this.orbitControls.target.set(0, 0.8, 0);
      }
    }

    this.transformControls.camera = this.activeEditorCamera;
    this.syncGizmoAxisConstraints();
    this.orbitControls.update();
  }

  resetCameraView(): void {
    this.applyCameraMode(this.cameraMode, true);
  }

  private syncGizmoAxisConstraints(): void {
    const is2D = this.cameraMode === '2D';
    if (is2D && this.gizmoMode === 'translate') {
      this.transformControls.showX = true;
      this.transformControls.showY = true;
      this.transformControls.showZ = false;
    } else if (is2D && this.gizmoMode === 'rotate') {
      this.transformControls.showX = false;
      this.transformControls.showY = false;
      this.transformControls.showZ = true;
    } else {
      this.transformControls.showX = true;
      this.transformControls.showY = true;
      this.transformControls.showZ = true;
    }
  }

  focusSelected(): void {
    if (!this.selectedEntityId) {
      this.applyCameraMode(this.cameraMode, true);
      return;
    }
    const rec = this.entityRecords.get(this.selectedEntityId);
    if (!rec) return;
    const worldPos = new THREE.Vector3();
    rec.group.getWorldPosition(worldPos);
    this.orbitControls.target.copy(worldPos);
    if (this.cameraMode === '2D') {
      this.orthoCamera.position.set(worldPos.x, worldPos.y, 20);
    } else {
      const offset = this.cameraMode === '2.5D'
        ? new THREE.Vector3(0, 2.8, 6.2)
        : new THREE.Vector3(4.5, 3.6, 5.8);
      this.perspCamera.position.copy(worldPos).add(offset);
    }
    this.orbitControls.update();
  }

  setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode = mode;
    this.syncGizmoAttachment();
  }

  setSelectedEntity(entityId: string | null): void {
    this.selectedEntityId = entityId;
    this.syncGizmoAttachment();
  }

  setTileBrush(config: TileBrushConfig): void {
    this.tileBrush = config;
    if (!config.active) {
      this.brushPreviewMesh.visible = false;
    }
    this.syncGizmoAttachment();
  }

  triggerParticleBurst(
    entityId: string,
    count?: number,
    preset?: ParticlePreset
  ): void {
    const rec = this.entityRecords.get(entityId);
    if (!rec) return;
    for (const emitter of rec.particles.values()) {
      emitter.burst(count, preset);
    }
  }

  previewRetroSfx(kind: RetroSfxName): void {
    this.audioMixer.playRetroSfx(kind);
  }

  advanceDialogue(choiceId?: string): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.advanceDialogue(this.currentProject, choiceId);
  }

  closeDialogue(): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.closeDialogue(this.currentProject);
  }

  saveGameSlot(): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.saveGameSlot(this.currentProject);
  }

  loadGameSlot(): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.loadGameSlot(this.currentProject);
  }

  startFromTitle(): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.startFromTitle(this.currentProject);
  }

  togglePause(): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.togglePause(this.currentProject);
  }

  selectHotbarSlot(index: number): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.selectHotbarSlot(this.currentProject, index);
  }

  useHotbarSlot(index?: number): void {
    if (!this.currentProject) return;
    this.gameplayRuntime.useHotbarSlot(this.currentProject, index);
  }

  setDebugColliders(enabled: boolean): void {
    this.debugColliders = enabled;
    const show = this.playState === 'stopped' || this.debugColliders;
    for (const rec of this.entityRecords.values()) {
      for (const col of rec.colliders.values()) {
        col.helper.visible = show;
      }
    }
  }

  setVirtualKey(code: string, down: boolean): void {
    if (this.playState === 'stopped') return;
    if (down) {
      if (!this.inputState.keysDown.has(code)) {
        this.inputState.keysPressedThisFrame.add(code);
      }
      this.inputState.keysDown.add(code);
    } else {
      this.inputState.keysDown.delete(code);
    }
  }

  setPlayState(state: PlayState): void {
    const prevState = this.playState;
    this.playState = state;
    const isStopped = state === 'stopped';

    if (isStopped) {
      this.audioMixer.stopAll();
      this.gamepadPoller.reset();
      this.gameplayRuntime.reset();
      this.inputState.keysDown.clear();
      this.inputState.keysPressedThisFrame.clear();
      this.callbacks.onRuntimeUiChange?.(null);
    } else if (prevState === 'stopped') {
      this.gameplayRuntime.reset();
      this.inputState.keysDown.clear();
      this.inputState.keysPressedThisFrame.clear();
    }

    this.editorHelpersRoot.visible = isStopped;
    this.brushPreviewMesh.visible = false;
    this.transformHelper.visible =
      isStopped &&
      !this.tileBrush.active &&
      this.gizmoMode !== 'select' &&
      Boolean(this.selectedEntityId);

    for (const rec of this.entityRecords.values()) {
      for (const l of rec.lights.values()) {
        l.helper.visible = isStopped;
      }
      for (const c of rec.cameras.values()) {
        c.helper.visible = isStopped;
      }
      for (const col of rec.colliders.values()) {
        col.helper.visible = isStopped || this.debugColliders;
      }
    }

    if (!isStopped) {
      this.transformControls.detach();
    } else {
      this.syncGizmoAttachment();
    }
  }

  stepOnce(): void {
    if (this.playState === 'paused') {
      this.pendingStepCount += 1;
    }
  }

  startReplayRecording(): void {
    if (!this.currentProject) return;
    const scene = getActiveScene(this.currentProject);
    this.replayRecorder.startRecording(scene.id);
    this.replayGhostMesh.visible = false;
    this.callbacks.onReplayStatus?.({ mode: 'recording', frames: 0 });
  }

  stopReplayRecording(): void {
    this.replayRecorder.stopRecording();
    this.callbacks.onReplayStatus?.({
      mode: 'idle',
      frames: this.replayRecorder.getFrameCount(),
    });
  }

  startReplayPlayback(): boolean {
    const ok = this.replayRecorder.startPlayback();
    this.callbacks.onReplayStatus?.({
      mode: ok ? 'playing' : 'idle',
      frames: this.replayRecorder.getFrameCount(),
    });
    return ok;
  }

  stopReplayPlayback(): void {
    this.replayRecorder.stopPlayback();
    this.replayGhostMesh.visible = false;
    this.callbacks.onReplayStatus?.({
      mode: 'idle',
      frames: this.replayRecorder.getFrameCount(),
    });
  }

  syncProject(project: VoksaProject): void {
    this.currentProject = project;
    const scene = getActiveScene(project);

    this.applySceneEnvironment(scene);
    this.postProcessing.updateConfig(scene.postProcessing);
    this.audioMixer.updateSettings(project.settings.audioMixer);

    this.gridHelper.visible = project.settings.showGrid;
    this.axesHelper.visible = project.settings.showAxes;

    if (project.settings.gridSnap) {
      this.transformControls.setTranslationSnap(project.settings.snapSize || 0.5);
      this.transformControls.setRotationSnap(
        (project.settings.rotationSnapDeg || 15) * DEG2RAD
      );
      this.transformControls.setScaleSnap(project.settings.scaleSnap || 0.25);
    } else {
      this.transformControls.setTranslationSnap(null);
      this.transformControls.setRotationSnap(null);
      this.transformControls.setScaleSnap(null);
    }

    if (this.cameraMode !== scene.cameraMode) {
      this.applyCameraMode(scene.cameraMode, false);
    }

    // 1. Remove deleted entities
    for (const [id, rec] of this.entityRecords.entries()) {
      if (!scene.entities[id]) {
        this.disposeEntityRecord(rec);
        this.entityRecords.delete(id);
      }
    }

    // 2. Ensure groups exist for all entities
    for (const entity of Object.values(scene.entities)) {
      if (!this.entityRecords.has(entity.id)) {
        const group = new THREE.Group();
        group.name = entity.name;
        group.userData.entityId = entity.id;
        this.entityRecords.set(entity.id, {
          group,
          sprites: new Map(),
          meshes: new Map(),
          tilemaps: new Map(),
          parallaxes: new Map(),
          particles: new Map(),
          lights: new Map(),
          cameras: new Map(),
          colliders: new Map(),
          paths: new Map(),
        });
      }
    }

    // 3. Reconcile parenting, transform, and components
    for (const entity of Object.values(scene.entities)) {
      const rec = this.entityRecords.get(entity.id)!;
      const desiredParent = entity.parentId
        ? this.entityRecords.get(entity.parentId)?.group ?? this.contentRoot
        : this.contentRoot;

      if (rec.group.parent !== desiredParent) {
        desiredParent.add(rec.group);
      }

      rec.group.name = entity.name;
      rec.group.visible = entity.visible;

      // Avoid overwriting live transform while user is dragging this exact entity's gizmo
      if (!(this.isDraggingGizmo && this.selectedEntityId === entity.id)) {
        rec.group.position.set(...entity.transform.position);
        rec.group.rotation.set(
          entity.transform.rotation[0] * DEG2RAD,
          entity.transform.rotation[1] * DEG2RAD,
          entity.transform.rotation[2] * DEG2RAD
        );
        rec.group.scale.set(...entity.transform.scale);
      }

      this.syncEntityComponents(entity, rec, project);
    }

    this.syncGizmoAttachment();
  }

  private syncEntityComponents(
    entity: EntityNode,
    rec: EntityRuntimeRecord,
    project: VoksaProject
  ): void {
    const activeIds = new Set(entity.components.map((c) => c.id));
    const showHelpers = this.playState === 'stopped';
    const showColliderHelpers = showHelpers || this.debugColliders;

    // Prune removed components
    for (const [cid, sp] of rec.sprites.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(sp.mesh);
        sp.dispose();
        rec.sprites.delete(cid);
      }
    }
    for (const [cid, entry] of rec.meshes.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(entry.object);
        this.disposeObject3D(entry.object);
        rec.meshes.delete(cid);
      }
    }
    for (const [cid, entry] of rec.lights.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(entry.light);
        rec.group.remove(entry.helper);
        this.disposeObject3D(entry.helper);
        rec.lights.delete(cid);
      }
    }
    for (const [cid, entry] of rec.cameras.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(entry.camera);
        rec.group.remove(entry.helper);
        this.disposeObject3D(entry.helper);
        rec.cameras.delete(cid);
      }
    }
    for (const [cid, entry] of rec.colliders.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(entry.helper);
        this.disposeObject3D(entry.helper);
        rec.colliders.delete(cid);
      }
    }
    for (const [cid, entry] of rec.paths.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(entry.helper);
        this.disposeObject3D(entry.helper);
        rec.paths.delete(cid);
      }
    }
    for (const [cid, tm] of rec.tilemaps.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(tm.group);
        tm.dispose();
        rec.tilemaps.delete(cid);
      }
    }
    for (const [cid, px] of rec.parallaxes.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(px.mesh);
        px.dispose();
        rec.parallaxes.delete(cid);
      }
    }
    for (const [cid, p] of rec.particles.entries()) {
      if (!activeIds.has(cid)) {
        rec.group.remove(p.mesh);
        p.dispose();
        rec.particles.delete(cid);
      }
    }

    const shaderFx = entity.components.find(
      (c): c is ShaderEffectComponent => c.type === 'ShaderEffect' && c.enabled
    );
    for (const comp of entity.components) {
      if (comp.type === 'SpriteRenderer') {
        this.syncSpriteComponent(entity.id, comp, rec, project, shaderFx);
      } else if (comp.type === 'MeshRenderer') {
        this.syncMeshComponent(entity.id, comp, rec, project);
      } else if (comp.type === 'Tilemap') {
        this.syncTilemapComponent(entity.id, comp, rec, project);
      } else if (comp.type === 'ParallaxLayer') {
        this.syncParallaxComponent(entity.id, comp, rec, project);
      } else if (comp.type === 'ParticleEmitter') {
        this.syncParticleComponent(entity.id, comp, rec);
      } else if (comp.type === 'Light') {
        this.syncLightComponent(entity.id, comp, rec, showHelpers);
      } else if (comp.type === 'Camera') {
        this.syncCameraComponent(entity.id, comp, rec, showHelpers);
      } else if (comp.type === 'Collider') {
        this.syncColliderComponent(entity.id, comp, rec, showColliderHelpers);
      } else if (comp.type === 'PathFollower') {
        this.syncPathFollowerGizmo(comp, rec, showHelpers);
      }
    }
  }

  private syncPathFollowerGizmo(
    comp: PathFollowerComponent,
    rec: EntityRuntimeRecord,
    showHelpers: boolean
  ): void {
    const visible = Boolean(showHelpers && comp.enabled && comp.showPathInEditor !== false);
    const sig = `${comp.curve}:${comp.mode}:${JSON.stringify(comp.points)}`;
    const existing = rec.paths.get(comp.id);
    if (existing && existing.signature === sig) {
      existing.helper.visible = visible;
      return;
    }
    if (existing) {
      rec.group.remove(existing.helper);
      this.disposeObject3D(existing.helper);
      rec.paths.delete(comp.id);
    }

    const helper = new THREE.Group();
    helper.visible = visible;
    if (comp.points.length >= 2) {
      const poly = samplePathPolyline(
        comp.points,
        comp.curve,
        comp.mode === 'loop',
        12
      );
      const verts = poly.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const lineGeom = new THREE.BufferGeometry().setFromPoints(verts);
      const lineMat = new THREE.LineBasicMaterial({ color: '#5cd6ed' });
      helper.add(new THREE.Line(lineGeom, lineMat));

      const dotGeom = new THREE.SphereGeometry(0.11, 8, 8);
      const dotMat = new THREE.MeshBasicMaterial({ color: '#ffb692' });
      for (const pt of comp.points) {
        const dot = new THREE.Mesh(dotGeom, dotMat);
        dot.position.set(pt[0], pt[1], pt[2]);
        helper.add(dot);
      }
    }
    rec.group.add(helper);
    rec.paths.set(comp.id, { helper, signature: sig });
  }

  private syncParticleComponent(
    entityId: string,
    comp: ParticleEmitterComponent,
    rec: EntityRuntimeRecord
  ): void {
    let instance = rec.particles.get(comp.id);
    if (!instance) {
      instance = new ParticleEmitterInstance(comp, entityId);
      rec.particles.set(comp.id, instance);
      rec.group.add(instance.mesh);
    }
    instance.updateConfig(comp);
  }

  private syncParallaxComponent(
    entityId: string,
    comp: ParallaxLayerComponent,
    rec: EntityRuntimeRecord,
    project: VoksaProject
  ): void {
    let instance = rec.parallaxes.get(comp.id);
    if (!instance) {
      instance = new ParallaxLayerInstance(comp, entityId);
      rec.parallaxes.set(comp.id, instance);
      rec.group.add(instance.mesh);
    }
    const asset = comp.assetId ? project.assets[comp.assetId] : undefined;
    instance.update(comp, asset, this.textureCache);
  }

  private syncTilemapComponent(
    entityId: string,
    comp: TilemapComponent,
    rec: EntityRuntimeRecord,
    project: VoksaProject
  ): void {
    let instance = rec.tilemaps.get(comp.id);
    if (!instance) {
      instance = new TilemapInstance(entityId);
      rec.tilemaps.set(comp.id, instance);
      rec.group.add(instance.group);
    }
    const asset = comp.assetId ? project.assets[comp.assetId] : undefined;
    instance.update(comp, asset, this.textureCache);
  }

  private syncSpriteComponent(
    entityId: string,
    comp: SpriteRendererComponent,
    rec: EntityRuntimeRecord,
    project: VoksaProject,
    shaderFx?: ShaderEffectComponent
  ): void {
    let instance = rec.sprites.get(comp.id);
    if (!instance) {
      instance = new Sprite25DInstance(comp, entityId);
      rec.sprites.set(comp.id, instance);
      rec.group.add(instance.mesh);
    }
    instance.mesh.visible = comp.enabled;
    const asset = comp.assetId ? project.assets[comp.assetId] : undefined;
    instance.updateConfig(comp, asset, this.textureCache, shaderFx);
  }

  private applySceneEnvironment(scene: ReturnType<typeof getActiveScene>): void {
    const dn = scene.dayNightCycle;
    if (dn && dn.enabled) {
      const state = evaluateDayNightState(dn.timeOfDay);
      this.threeScene.background = new THREE.Color(state.skyColor);
      this.ambientLight.color.set(state.ambientColor);
      this.ambientLight.intensity = state.ambientIntensity;
      if (scene.fogEnabled) {
        this.threeScene.fog = new THREE.Fog(
          state.fogColor,
          scene.fogNear ?? 8,
          scene.fogFar ?? 28
        );
      } else {
        this.threeScene.fog = null;
      }
      // Tint & arc directional sun lights cleanly
      for (const rec of this.entityRecords.values()) {
        for (const l of rec.lights.values()) {
          if (l.light instanceof THREE.DirectionalLight) {
            l.light.color.set(state.sunColor);
            l.light.intensity = state.sunIntensity;
            const r = 14;
            l.light.position.set(
              Math.cos(state.sunElevationRad) * r,
              Math.max(1.8, Math.sin(state.sunElevationRad) * r),
              6
            );
          }
        }
      }
      return;
    }

    this.threeScene.background = new THREE.Color(scene.backgroundColor || '#0f1118');
    if (scene.fogEnabled) {
      this.threeScene.fog = new THREE.Fog(
        scene.fogColor || scene.backgroundColor || '#0f1118',
        scene.fogNear ?? 8,
        scene.fogFar ?? 28
      );
    } else {
      this.threeScene.fog = null;
    }
    this.ambientLight.color.set(scene.ambientLightColor || '#8d9ec4');
    this.ambientLight.intensity = scene.ambientLightIntensity;
  }

  private applyMeshAnimationConfig(
    entry: MeshRuntimeEntry,
    comp: MeshRendererComponent
  ): void {
    entry.playing = comp.animationPlaying !== false;
    entry.loop = comp.animationLoop !== false;
    entry.speed = Math.max(0.05, comp.animationSpeed ?? 1);
    if (!entry.mixer || !entry.clips || entry.clips.length === 0) return;

    const query = (comp.animationClip ?? '').trim().toLowerCase();
    const clip =
      (query
        ? entry.clips.find((c) => c.name.toLowerCase() === query) ??
          entry.clips.find((c) => c.name.toLowerCase().includes(query))
        : null) ?? entry.clips[0];
    if (!clip) return;

    if (entry.activeClipName !== clip.name || !entry.activeAction) {
      const nextAction = entry.mixer.clipAction(clip);
      nextAction.setLoop(
        entry.loop ? THREE.LoopRepeat : THREE.LoopOnce,
        entry.loop ? Infinity : 1
      );
      nextAction.clampWhenFinished = !entry.loop;
      nextAction.reset();
      if (entry.activeAction && entry.activeAction !== nextAction) {
        entry.activeAction.crossFadeTo(nextAction, 0.18, false);
      }
      nextAction.play();
      entry.activeAction = nextAction;
      entry.activeClipName = clip.name;
    } else if (entry.activeAction) {
      entry.activeAction.setLoop(
        entry.loop ? THREE.LoopRepeat : THREE.LoopOnce,
        entry.loop ? Infinity : 1
      );
      entry.activeAction.clampWhenFinished = !entry.loop;
    }
  }

  private syncMeshComponent(
    entityId: string,
    comp: MeshRendererComponent,
    rec: EntityRuntimeRecord,
    project: VoksaProject
  ): void {
    const asset = comp.assetId ? project.assets[comp.assetId] : undefined;
    const sig = `${comp.source}:${comp.primitive}:${comp.assetId ?? ''}:${comp.color}:${comp.roughness}:${comp.metalness}:${comp.castShadow}:${comp.receiveShadow}:${comp.wireframe}`;
    const existing = rec.meshes.get(comp.id);

    if (existing && existing.signature === sig) {
      existing.object.visible = comp.enabled;
      this.applyMeshAnimationConfig(existing, comp);
      return;
    }

    if (existing) {
      existing.mixer?.stopAllAction();
      rec.group.remove(existing.object);
      this.disposeObject3D(existing.object);
      rec.meshes.delete(comp.id);
    }

    if (comp.source === 'asset' && asset?.kind === 'model3d') {
      const placeholder = new THREE.Group();
      placeholder.userData.entityId = entityId;
      placeholder.visible = comp.enabled;
      rec.group.add(placeholder);
      const entry: MeshRuntimeEntry = {
        object: placeholder,
        signature: sig,
        playing: comp.animationPlaying !== false,
        loop: comp.animationLoop !== false,
        speed: comp.animationSpeed ?? 1,
      };
      rec.meshes.set(comp.id, entry);

      this.gltfLoader
        .loadCloneWithAnimations(
          asset.id,
          asset.dataUrl,
          comp.castShadow,
          comp.receiveShadow,
          entityId
        )
        .then(({ group: modelGroup, animations }) => {
          const current = rec.meshes.get(comp.id);
          if (!current || current.signature !== sig) return;
          placeholder.add(modelGroup);
          if (animations.length > 0) {
            current.mixer = new THREE.AnimationMixer(modelGroup);
            current.clips = animations;
            this.applyMeshAnimationConfig(current, comp);
          }
        })
        .catch((err) => {
          this.callbacks.onLog?.(
            'error',
            `GLB load failed (${asset.name}): ${err instanceof Error ? err.message : String(err)}`
          );
        });
      return;
    }

    let geometry: THREE.BufferGeometry;
    switch (comp.primitive) {
      case 'plane':
        geometry = new THREE.PlaneGeometry(1, 1);
        geometry.rotateX(-Math.PI / 2);
        break;
      case 'sphere':
        geometry = new THREE.SphereGeometry(0.5, 24, 18);
        break;
      case 'cylinder':
        geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
        break;
      case 'box':
      default:
        geometry = new THREE.BoxGeometry(1, 1, 1);
        break;
    }

    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(comp.color || '#6e7385'),
      roughness: comp.roughness,
      metalness: comp.metalness,
      wireframe: comp.wireframe,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = comp.castShadow;
    mesh.receiveShadow = comp.receiveShadow;
    mesh.visible = comp.enabled;
    mesh.userData.entityId = entityId;
    rec.group.add(mesh);
    rec.meshes.set(comp.id, { object: mesh, signature: sig });
  }

  private syncLightComponent(
    entityId: string,
    comp: LightComponent,
    rec: EntityRuntimeRecord,
    showHelpers: boolean
  ): void {
    const sig = `${comp.lightType}:${comp.color}:${comp.intensity}:${comp.distance}:${comp.castShadow}:${Boolean(comp.flicker)}:${comp.flickerSpeed ?? 6}:${comp.flickerAmount ?? 0.25}`;
    const existing = rec.lights.get(comp.id);

    if (existing && existing.signature === sig) {
      existing.light.visible = comp.enabled;
      existing.helper.visible = showHelpers && comp.enabled;
      return;
    }

    if (existing) {
      rec.group.remove(existing.light);
      rec.group.remove(existing.helper);
      this.disposeObject3D(existing.helper);
      rec.lights.delete(comp.id);
    }

    let light: THREE.Light;
    if (comp.lightType === 'directional') {
      const dir = new THREE.DirectionalLight(comp.color, comp.intensity);
      dir.castShadow = comp.castShadow;
      dir.shadow.mapSize.set(2048, 2048);
      dir.shadow.camera.near = 0.5;
      dir.shadow.camera.far = 40;
      const d = 12;
      dir.shadow.camera.left = -d;
      dir.shadow.camera.right = d;
      dir.shadow.camera.top = d;
      dir.shadow.camera.bottom = -d;
      dir.shadow.bias = -0.0005;
      light = dir;
    } else if (comp.lightType === 'hemisphere') {
      light = new THREE.HemisphereLight(comp.color, '#181a24', comp.intensity);
    } else {
      const pt = new THREE.PointLight(comp.color, comp.intensity, comp.distance);
      pt.castShadow = comp.castShadow;
      light = pt;
    }

    light.visible = comp.enabled;

    const helper = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({
        color: comp.color,
        wireframe: true,
      })
    );
    helper.userData.entityId = entityId;
    helper.visible = showHelpers && comp.enabled;

    rec.group.add(light);
    rec.group.add(helper);
    rec.lights.set(comp.id, {
      light,
      helper,
      baseIntensity: comp.intensity,
      flicker: Boolean(comp.flicker),
      flickerSpeed: comp.flickerSpeed ?? 6,
      flickerAmount: comp.flickerAmount ?? 0.25,
      signature: sig,
    });
  }

  private syncCameraComponent(
    entityId: string,
    comp: CameraComponent,
    rec: EntityRuntimeRecord,
    showHelpers: boolean
  ): void {
    const sig = `${comp.projection}:${comp.fov}:${comp.orthoSize}:${comp.near}:${comp.far}:${comp.isMain}`;
    const existing = rec.cameras.get(comp.id);

    if (existing && existing.signature === sig) {
      existing.helper.visible = showHelpers && comp.enabled;
      return;
    }

    if (existing) {
      rec.group.remove(existing.camera);
      rec.group.remove(existing.helper);
      this.disposeObject3D(existing.helper);
      rec.cameras.delete(comp.id);
    }

    const aspect =
      Math.max(1, this.container.clientWidth) /
      Math.max(1, this.container.clientHeight);

    const camera =
      comp.projection === 'orthographic'
        ? new THREE.OrthographicCamera(
            -comp.orthoSize * aspect,
            comp.orthoSize * aspect,
            comp.orthoSize,
            -comp.orthoSize,
            comp.near,
            comp.far
          )
        : new THREE.PerspectiveCamera(comp.fov, aspect, comp.near, comp.far);

    const helper = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.28, 0.52),
      new THREE.MeshBasicMaterial({ color: '#5cd6ed', wireframe: true })
    );
    const lens = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.36, 4),
      new THREE.MeshBasicMaterial({ color: '#e07a42', wireframe: true })
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.z = -0.44;
    body.userData.entityId = entityId;
    lens.userData.entityId = entityId;
    helper.add(body, lens);
    helper.visible = showHelpers && comp.enabled;

    rec.group.add(camera);
    rec.group.add(helper);
    rec.cameras.set(comp.id, { camera, helper, signature: sig });
  }

  private syncColliderComponent(
    entityId: string,
    comp: ColliderComponent,
    rec: EntityRuntimeRecord,
    showHelpers: boolean
  ): void {
    const sig = `${comp.shape}:${comp.size.join(',')}:${comp.offset.join(',')}:${comp.isTrigger}:${Boolean(comp.oneWay)}:${comp.slope ?? 'none'}`;
    const existing = rec.colliders.get(comp.id);
    if (existing && existing.signature === sig) {
      existing.helper.visible = showHelpers && comp.enabled;
      return;
    }

    if (existing) {
      rec.group.remove(existing.helper);
      this.disposeObject3D(existing.helper);
      rec.colliders.delete(comp.id);
    }

    const sx = Math.max(0.05, comp.size[0]);
    const sy = Math.max(0.05, comp.size[1]);
    const sz = Math.max(0.05, comp.size[2]);

    let edges: THREE.BufferGeometry;
    if (comp.slope && comp.slope !== 'none') {
      const hx = sx / 2;
      const hy = sy / 2;
      const hz = sz / 2;
      const pts: number[] = [];
      const addSeg = (a: [number, number, number], b: [number, number, number]) => {
        pts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      };
      const lowX = comp.slope === 'right_up' ? -hx : hx;
      const highX = comp.slope === 'right_up' ? hx : -hx;
      for (const z of [-hz, hz]) {
        addSeg([lowX, -hy, z], [highX, -hy, z]);
        addSeg([highX, -hy, z], [highX, hy, z]);
        addSeg([lowX, -hy, z], [highX, hy, z]);
      }
      addSeg([lowX, -hy, -hz], [lowX, -hy, hz]);
      addSeg([highX, -hy, -hz], [highX, -hy, hz]);
      addSeg([highX, hy, -hz], [highX, hy, hz]);
      edges = new THREE.BufferGeometry();
      edges.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    } else {
      const baseGeom = new THREE.BoxGeometry(sx, sy, sz);
      edges = new THREE.EdgesGeometry(baseGeom);
      baseGeom.dispose();
    }

    const wireColor = comp.isTrigger
      ? '#fbbf24'
      : comp.slope && comp.slope !== 'none'
        ? '#ffb692'
        : comp.oneWay
          ? '#5cd6ed'
          : '#4ade80';
    const mat = new THREE.LineBasicMaterial({ color: wireColor });
    const lines = new THREE.LineSegments(edges, mat);
    lines.position.set(...comp.offset);
    lines.userData.entityId = entityId;
    lines.visible = showHelpers && comp.enabled;

    rec.group.add(lines);
    rec.colliders.set(comp.id, { helper: lines, signature: sig });
  }

  private syncGizmoAttachment(): void {
    if (this.playState !== 'stopped') {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      this.selectionBox.visible = false;
      return;
    }

    const scene = this.currentProject ? getActiveScene(this.currentProject) : null;
    const node =
      this.selectedEntityId && scene
        ? scene.entities[this.selectedEntityId]
        : null;
    const rec = this.selectedEntityId
      ? this.entityRecords.get(this.selectedEntityId)
      : null;

    if (!node || !rec) {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      this.selectionBox.visible = false;
      return;
    }

    this.selectionBox.setFromObject(rec.group);
    this.selectionBox.visible = true;

    if (this.gizmoMode === 'select' || node.locked || this.tileBrush.active) {
      this.transformControls.detach();
      this.transformHelper.visible = false;
    } else {
      this.transformControls.setMode(this.gizmoMode);
      this.syncGizmoAxisConstraints();
      this.transformControls.attach(rec.group);
      this.transformHelper.visible = true;
    }
  }

  private getActivePlayCamera(): THREE.Camera {
    if (!this.currentProject) return this.activeEditorCamera;
    const scene = getActiveScene(this.currentProject);

    for (const entity of Object.values(scene.entities)) {
      if (!entity.visible) continue;
      const camComp = entity.components.find(
        (c): c is CameraComponent => c.type === 'Camera' && c.enabled && c.isMain
      );
      if (camComp) {
        const rec = this.entityRecords.get(entity.id);
        const entry = rec?.cameras.get(camComp.id);
        if (entry) {
          const aspect =
            Math.max(1, this.container.clientWidth) /
            Math.max(1, this.container.clientHeight);
          if (entry.camera instanceof THREE.PerspectiveCamera) {
            entry.camera.aspect = aspect;
            entry.camera.updateProjectionMatrix();
          } else if (entry.camera instanceof THREE.OrthographicCamera) {
            entry.camera.left = -camComp.orthoSize * aspect;
            entry.camera.right = camComp.orthoSize * aspect;
            entry.camera.top = camComp.orthoSize;
            entry.camera.bottom = -camComp.orthoSize;
            entry.camera.updateProjectionMatrix();
          }
          return entry.camera;
        }
      }
    }

    return this.activeEditorCamera;
  }

  private syncLiveRuntimeMutations(): void {
    if (!this.currentProject) return;
    const scene = getActiveScene(this.currentProject);

    for (const entity of Object.values(scene.entities)) {
      const rec = this.entityRecords.get(entity.id);
      if (!rec) continue;
      rec.group.visible = entity.visible;
      rec.group.position.set(...entity.transform.position);
      rec.group.rotation.set(
        entity.transform.rotation[0] * DEG2RAD,
        entity.transform.rotation[1] * DEG2RAD,
        entity.transform.rotation[2] * DEG2RAD
      );
      rec.group.scale.set(...entity.transform.scale);

      const shaderFx = entity.components.find(
        (c): c is ShaderEffectComponent => c.type === 'ShaderEffect' && c.enabled
      );
      for (const comp of entity.components) {
        if (comp.type === 'SpriteRenderer') {
          const sp = rec.sprites.get(comp.id);
          if (sp) {
            const asset = comp.assetId
              ? this.currentProject.assets[comp.assetId]
              : undefined;
            sp.updateConfig(comp, asset, this.textureCache, shaderFx);
          }
        } else if (comp.type === 'Light') {
          const lightEntry = rec.lights.get(comp.id);
          if (lightEntry) {
            lightEntry.baseIntensity = comp.intensity;
            lightEntry.light.intensity = comp.intensity;
            lightEntry.light.visible = comp.enabled;
          }
        }
      }
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      const frameMs = Number(((this.fpsAccum / Math.max(1, this.fpsFrames)) * 1000).toFixed(1));
      this.callbacks.onStats?.({
        fps,
        entities: this.entityRecords.size,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        frameMs,
      });
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.playState === 'stopped') {
      this.orbitControls.update();
    }

    // Determine simulation delta
    let simDt = 0;
    let runGameplay = false;
    if (this.playState === 'playing') {
      simDt = rawDt;
      runGameplay = true;
    } else if (this.playState === 'paused' && this.pendingStepCount > 0) {
      simDt = 1 / 30;
      runGameplay = true;
      this.pendingStepCount -= 1;
    } else if (this.playState === 'stopped') {
      // Live preview of playing SpriteRenderers in editor mode
      simDt = rawDt;
    }

    if (runGameplay && this.currentProject) {
      this.gamepadPoller.pollInto(this.inputState);
      let activeInput = this.inputState;
      const rMode = this.replayRecorder.getMode();
      if (rMode === 'playing') {
        const repStep = this.replayRecorder.stepPlayback(simDt);
        if (repStep.input) {
          activeInput = repStep.input;
        }
        if (repStep.ghostPos) {
          this.replayGhostMesh.visible = true;
          this.replayGhostMesh.position.set(
            repStep.ghostPos[0],
            repStep.ghostPos[1] + 0.52,
            repStep.ghostPos[2]
          );
        }
        if (repStep.finished) {
          this.replayGhostMesh.visible = false;
          this.callbacks.onReplayStatus?.({
            mode: 'idle',
            frames: this.replayRecorder.getFrameCount(),
          });
        }
      } else {
        this.replayGhostMesh.visible = false;
      }

      if (rMode === 'recording') {
        const sc = getActiveScene(this.currentProject);
        const pl = Object.values(sc.entities).find((e) =>
          e.components.some((c) => c.type === 'CharacterController' && c.enabled)
        );
        this.replayRecorder.recordFrame(
          simDt,
          activeInput,
          pl ? pl.transform.position : [0, 0, 0]
        );
      }

      this.gameplayRuntime.step(this.currentProject, activeInput, simDt);
      this.inputState.keysPressedThisFrame.clear();
      this.syncLiveRuntimeMutations();
    }

    const renderCamera =
      this.playState === 'stopped'
        ? this.activeEditorCamera
        : this.getActivePlayCamera();

    const allowPlayback = simDt > 0;
    this.elapsedClock += simDt;
    if (allowPlayback) {
      tickAnimatedTileTextures(simDt);
      if (runGameplay && this.currentProject) {
        const activeScene = getActiveScene(this.currentProject);
        if (activeScene.dayNightCycle?.enabled && activeScene.dayNightCycle.autoAdvance) {
          activeScene.dayNightCycle.timeOfDay = advanceTimeOfDay(
            activeScene.dayNightCycle.timeOfDay,
            simDt,
            activeScene.dayNightCycle.cycleDurationSec
          );
          this.applySceneEnvironment(activeScene);
        }
      }
    }
    for (const [entityId, rec] of this.entityRecords.entries()) {
      if (allowPlayback) {
        for (const mEntry of rec.meshes.values()) {
          if (mEntry.mixer && mEntry.playing !== false) {
            mEntry.mixer.update(simDt * (mEntry.speed ?? 1));
          }
        }
      }
      for (const parallax of rec.parallaxes.values()) {
        parallax.syncCamera(renderCamera, rawDt);
      }
      for (const sprite of rec.sprites.values()) {
        const enteredFrame = sprite.tick(simDt, allowPlayback);
        if (enteredFrame !== null && runGameplay && this.currentProject) {
          for (const ev of sprite.getEventsForFrame(enteredFrame)) {
            this.gameplayRuntime.triggerAnimationEvent(
              this.currentProject,
              entityId,
              ev
            );
          }
        }
        sprite.updateBillboard(renderCamera);
      }
      if (allowPlayback) {
        for (const emitter of rec.particles.values()) {
          emitter.tick(simDt);
        }
        for (const l of rec.lights.values()) {
          if (l.flicker && l.light.visible) {
            const wave =
              Math.sin(this.elapsedClock * l.flickerSpeed) * 0.6 +
              Math.sin(this.elapsedClock * l.flickerSpeed * 2.3) * 0.4;
            l.light.intensity = Math.max(
              0.1,
              l.baseIntensity * (1 + wave * l.flickerAmount)
            );
          }
        }
      }
    }

    if (this.playState === 'stopped' && this.selectionBox.visible && this.selectedEntityId) {
      const rec = this.entityRecords.get(this.selectedEntityId);
      if (rec) {
        this.selectionBox.setFromObject(rec.group);
      }
    }

    if (this.postProcessing.isEnabled()) {
      this.postProcessing.render(renderCamera);
    } else {
      this.renderer.render(this.threeScene, renderCamera);
    }
  };

  private disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material?.dispose();
        }
      }
    });
  }

  private disposeEntityRecord(rec: EntityRuntimeRecord): void {
    for (const sp of rec.sprites.values()) sp.dispose();
    for (const m of rec.meshes.values()) this.disposeObject3D(m.object);
    for (const tm of rec.tilemaps.values()) tm.dispose();
    for (const px of rec.parallaxes.values()) px.dispose();
    for (const p of rec.particles.values()) p.dispose();
    for (const l of rec.lights.values()) this.disposeObject3D(l.helper);
    for (const c of rec.cameras.values()) this.disposeObject3D(c.helper);
    for (const col of rec.colliders.values()) this.disposeObject3D(col.helper);
    for (const pt of rec.paths.values()) this.disposeObject3D(pt.helper);
    rec.group.parent?.remove(rec.group);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    for (const rec of this.entityRecords.values()) {
      this.disposeEntityRecord(rec);
    }
    this.entityRecords.clear();
    this.textureCache.dispose();
    this.gltfLoader.dispose();
    this.audioMixer.dispose();
    this.postProcessing.dispose();
    this.transformControls.dispose();
    this.orbitControls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

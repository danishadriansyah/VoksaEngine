import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { getActiveScene } from '../engine/commandDispatcher';
import type {
  CameraComponent,
  ColliderComponent,
  LightComponent,
  MeshRendererComponent,
  SpriteRendererComponent,
} from '../types/components';
import type {
  CameraMode,
  EntityNode,
  GizmoMode,
  Transform,
  Vec3,
  VoksaProject,
} from '../types/project';
import { GltfAssetLoader } from './GltfAssetLoader';
import { Sprite25DInstance } from './Sprite25DHelper';
import { TextureCache } from './TextureCache';

export type PlayState = 'stopped' | 'playing' | 'paused';

export interface ViewportCallbacks {
  onSelectEntity: (entityId: string | null) => void;
  onTransformCommit: (entityId: string, transform: Transform) => void;
  onStats?: (stats: { fps: number; entities: number; drawCalls: number }) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
}

interface EntityRuntimeRecord {
  group: THREE.Group;
  sprites: Map<string, Sprite25DInstance>;
  meshes: Map<string, { object: THREE.Object3D; signature: string }>;
  lights: Map<string, { light: THREE.Light; helper: THREE.Mesh; signature: string }>;
  cameras: Map<string, { camera: THREE.Camera; helper: THREE.Group; signature: string }>;
  colliders: Map<string, { helper: THREE.LineSegments; signature: string }>;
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

  private textureCache = new TextureCache();
  private gltfLoader = new GltfAssetLoader();
  private entityRecords = new Map<string, EntityRuntimeRecord>();

  private currentProject: VoksaProject | null = null;
  private selectedEntityId: string | null = null;
  private cameraMode: CameraMode = '2.5D';
  private gizmoMode: GizmoMode = 'translate';
  private playState: PlayState = 'stopped';
  private pendingStepCount = 0;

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

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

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
    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();

    const frustum = 5;
    this.orthoCamera.left = -frustum * aspect;
    this.orthoCamera.right = frustum * aspect;
    this.orthoCamera.top = frustum;
    this.orthoCamera.bottom = -frustum;
    this.orthoCamera.updateProjectionMatrix();
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.playState !== 'stopped') return;
    if (e.button !== 0 || this.isDraggingGizmo) return;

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
    this.orbitControls.update();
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

  setPlayState(state: PlayState): void {
    this.playState = state;
    const isStopped = state === 'stopped';
    this.editorHelpersRoot.visible = isStopped;
    this.transformHelper.visible = isStopped && this.gizmoMode !== 'select' && Boolean(this.selectedEntityId);

    for (const rec of this.entityRecords.values()) {
      for (const l of rec.lights.values()) {
        l.helper.visible = isStopped;
      }
      for (const c of rec.cameras.values()) {
        c.helper.visible = isStopped;
      }
      for (const col of rec.colliders.values()) {
        col.helper.visible = isStopped;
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

  syncProject(project: VoksaProject): void {
    this.currentProject = project;
    const scene = getActiveScene(project);

    this.threeScene.background = new THREE.Color(scene.backgroundColor || '#0f1118');
    this.ambientLight.color.set(scene.ambientLightColor || '#8d9ec4');
    this.ambientLight.intensity = scene.ambientLightIntensity;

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
          lights: new Map(),
          cameras: new Map(),
          colliders: new Map(),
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

    for (const comp of entity.components) {
      if (comp.type === 'SpriteRenderer') {
        this.syncSpriteComponent(entity.id, comp, rec, project);
      } else if (comp.type === 'MeshRenderer') {
        this.syncMeshComponent(entity.id, comp, rec, project);
      } else if (comp.type === 'Light') {
        this.syncLightComponent(entity.id, comp, rec, showHelpers);
      } else if (comp.type === 'Camera') {
        this.syncCameraComponent(entity.id, comp, rec, showHelpers);
      } else if (comp.type === 'Collider') {
        this.syncColliderComponent(entity.id, comp, rec, showHelpers);
      }
    }
  }

  private syncSpriteComponent(
    entityId: string,
    comp: SpriteRendererComponent,
    rec: EntityRuntimeRecord,
    project: VoksaProject
  ): void {
    let instance = rec.sprites.get(comp.id);
    if (!instance) {
      instance = new Sprite25DInstance(comp, entityId);
      rec.sprites.set(comp.id, instance);
      rec.group.add(instance.mesh);
    }
    instance.mesh.visible = comp.enabled;
    const asset = comp.assetId ? project.assets[comp.assetId] : undefined;
    instance.updateConfig(comp, asset, this.textureCache);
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
      return;
    }

    if (existing) {
      rec.group.remove(existing.object);
      this.disposeObject3D(existing.object);
      rec.meshes.delete(comp.id);
    }

    if (comp.source === 'asset' && asset?.kind === 'model3d') {
      const placeholder = new THREE.Group();
      placeholder.userData.entityId = entityId;
      placeholder.visible = comp.enabled;
      rec.group.add(placeholder);
      rec.meshes.set(comp.id, { object: placeholder, signature: sig });

      this.gltfLoader
        .loadClone(
          asset.id,
          asset.dataUrl,
          comp.castShadow,
          comp.receiveShadow,
          entityId
        )
        .then((modelGroup) => {
          const current = rec.meshes.get(comp.id);
          if (!current || current.signature !== sig) return;
          placeholder.add(modelGroup);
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
    const sig = `${comp.lightType}:${comp.color}:${comp.intensity}:${comp.distance}:${comp.castShadow}`;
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
    rec.lights.set(comp.id, { light, helper, signature: sig });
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
    const sig = `${comp.shape}:${comp.size.join(',')}:${comp.offset.join(',')}:${comp.isTrigger}`;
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

    const baseGeom = new THREE.BoxGeometry(
      Math.max(0.05, comp.size[0]),
      Math.max(0.05, comp.size[1]),
      Math.max(0.05, comp.size[2])
    );
    const edges = new THREE.EdgesGeometry(baseGeom);
    baseGeom.dispose();
    const mat = new THREE.LineBasicMaterial({
      color: comp.isTrigger ? '#fbbf24' : '#4ade80',
    });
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

    if (this.gizmoMode === 'select' || node.locked) {
      this.transformControls.detach();
      this.transformHelper.visible = false;
    } else {
      this.transformControls.setMode(this.gizmoMode);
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

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const rawDt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.callbacks.onStats?.({
        fps,
        entities: this.entityRecords.size,
        drawCalls: this.renderer.info.render.calls,
      });
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.playState === 'stopped') {
      this.orbitControls.update();
    }

    const renderCamera =
      this.playState === 'stopped'
        ? this.activeEditorCamera
        : this.getActivePlayCamera();

    // Determine simulation delta
    let simDt = 0;
    if (this.playState === 'playing') {
      simDt = rawDt;
    } else if (this.playState === 'paused' && this.pendingStepCount > 0) {
      simDt = 0.1; // Deterministic 100ms frame step
      this.pendingStepCount -= 1;
    } else if (this.playState === 'stopped') {
      // Live preview of playing SpriteRenderers in editor mode
      simDt = rawDt;
    }

    const allowPlayback = simDt > 0;
    for (const rec of this.entityRecords.values()) {
      for (const sprite of rec.sprites.values()) {
        sprite.tick(simDt, allowPlayback);
        sprite.updateBillboard(renderCamera);
      }
    }

    if (this.playState === 'stopped' && this.selectionBox.visible && this.selectedEntityId) {
      const rec = this.entityRecords.get(this.selectedEntityId);
      if (rec) {
        this.selectionBox.setFromObject(rec.group);
      }
    }

    this.renderer.render(this.threeScene, renderCamera);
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
    for (const l of rec.lights.values()) this.disposeObject3D(l.helper);
    for (const c of rec.cameras.values()) this.disposeObject3D(c.helper);
    for (const col of rec.colliders.values()) this.disposeObject3D(col.helper);
    rec.group.parent?.remove(rec.group);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);

    for (const rec of this.entityRecords.values()) {
      this.disposeEntityRecord(rec);
    }
    this.entityRecords.clear();
    this.textureCache.dispose();
    this.gltfLoader.dispose();
    this.transformControls.dispose();
    this.orbitControls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

import {
  createDefaultHud,
  generateId,
  getActiveScene,
} from '../engine/commandDispatcher';
import {
  findDataItem,
  findDataQuest,
  getEffectiveDataTables,
  rollLootTable,
} from '../engine/dataTables';
import {
  isActionDown,
  resolveInputMap,
  wasActionPressed,
} from '../engine/inputMap';
import {
  getEffectiveLocalization,
  resolveLocalizedText,
} from '../engine/localization';
import { computePathLength, samplePathPoint } from '../engine/pathSpline';
import { traverseVisualScriptGraph } from '../engine/visualScriptGraph';
import type {
  AnimationPlayerComponent,
  AnimatorComponent,
  AudioSourceComponent,
  CameraComponent,
  CharacterControllerComponent,
  CutsceneSequencerComponent,
  DialogueTriggerComponent,
  EnemyAIComponent,
  EventGraphComponent,
  HealthComponent,
  LightComponent,
  MovingPlatformComponent,
  ParticlePreset,
  PathFollowerComponent,
  PortalTriggerComponent,
  PressurePlateComponent,
  ProjectileComponent,
  RigidBodyComponent,
  ScriptComponent,
  SpriteAnimationEvent,
  SpriteRendererComponent,
  VisualEventRule,
  VisualScriptNode,
} from '../types/components';
import type {
  DialogueAsset,
  DialogueNode,
  EntityNode,
  HudConfig,
  InventorySlot,
  PrefabAsset,
  Scene,
  Vec3,
  VoksaProject,
} from '../types/project';
import {
  applyAnimationClipAtTime,
  resolveNextAnimatorState,
} from './AnimationRuntime';
import { computeSpatialAttenuation, type RetroSfxName } from './AudioMixer';
import { findGridPath } from './PathfindingSystem';
import {
  aabbIntersects,
  collectSceneColliders,
  getCharacterAabb,
  moveAndSlide,
  raycastScene,
} from './PhysicsSystem';
import {
  compileUserScript,
  type CompiledScriptHooks,
  type RuntimeInputState,
  type ScriptRuntimeContext,
} from './ScriptRunner';

const SAVE_SLOT_KEY = 'voksa_game_save_slot_1';

interface EntitySimState {
  velocity: Vec3;
  knockbackVel: Vec3;
  grounded: boolean;
  groundEntityId: string | null;
  onIce: boolean;
  coyoteTimerMs: number;
  jumpBufferMs: number;
  wasJumpHeld: boolean;
  dashTimerMs: number;
  dashCooldownMs: number;
  dashDir: [number, number, number];
  attackTimerMs: number;
  invincibilityMs: number;
  hurtFlashMs: number;
  originalTint: string | null;
  spawnOrigin: Vec3 | null;
  patrolDir: 1 | -1;
  platformWaypointIdx: number;
  platformDir: 1 | -1;
  platformPauseMs: number;
  pathOrigin: Vec3 | null;
  pathProgress: number;
  pathDir: 1 | -1;
  animClipId: string | null;
  animTime: number;
  animPlaying: boolean;
  animatorStateId: string | null;
  projectileAge: number;
  facingDir: 'left' | 'right' | 'up' | 'down';
  activeTriggers: Set<string>;
}

export type GameStatus = 'title' | 'playing' | 'paused' | 'game_over' | 'victory';

export interface ActiveDialogueState {
  assetId: string;
  assetName: string;
  node: DialogueNode;
}

export interface MinimapBlip {
  x: number;
  y: number;
  kind: 'player' | 'enemy' | 'portal' | 'npc' | 'crate' | 'tile';
}

export interface MinimapSnapshot {
  centerX: number;
  centerY: number;
  range: number;
  blips: MinimapBlip[];
}

export interface RuntimeUiSnapshot {
  hud: HudConfig;
  activeDialogue: ActiveDialogueState | null;
  interactPrompt: string | null;
  gameStatus: GameStatus;
  activeSceneName: string;
  sceneFadeActive: boolean;
  cutsceneLetterbox: boolean;
  minimap: MinimapSnapshot | null;
  statusToast: string | null;
}

export interface GameplayRuntimeHooks {
  onLog?: (level: 'info' | 'warn' | 'error', source: string, message: string) => void;
  onPlayAudio?: (
    assetId: string,
    volume: number,
    loop: boolean,
    channel?: 'sfx' | 'bgm',
    crossfadeMs?: number
  ) => void;
  onPlayRetroSfx?: (kind: RetroSfxName) => void;
  onSpawnParticleBurst?: (
    entityId: string,
    count?: number,
    preset?: ParticlePreset
  ) => void;
  onSceneGraphChanged?: () => void;
  onUiChange?: (snapshot: RuntimeUiSnapshot) => void;
}

function pickAvailableTag(
  project: VoksaProject,
  sprite: SpriteRendererComponent,
  candidates: string[]
): string {
  const asset = sprite.assetId ? project.assets[sprite.assetId] : undefined;
  if (!asset || asset.kind !== 'spritesheet') {
    return candidates[0] ?? '';
  }
  const available = asset.metadata.tags.map((t) => t.name);
  for (const cand of candidates) {
    if (!cand) continue;
    const exact = available.find((a) => a.toLowerCase() === cand.toLowerCase());
    if (exact) return exact;
  }
  return available[0] ?? '';
}

function parseVec3String(raw: string, fallback: Vec3 = [0, 0, 0]): Vec3 {
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2] ?? 0];
  }
  return fallback;
}

/**
 * Pure Play Mode Gameplay Runtime (zero React dependencies):
 * - Runs CharacterController (Platformer / TopDown / 3D) with auto tag-binding
 * - Runs AABB Physics, Tilemap auto-colliders, and Trigger enter/exit events
 * - Runs Visual EventGraph rules & compiled TypeScript ScriptComponents
 * - Runs Main Camera follow + smoothing + bounds clamping
 */
export class GameplayRuntime {
  private simStates = new Map<string, EntitySimState>();
  private compiledScripts = new Map<
    string,
    { code: string; hooks: CompiledScriptHooks }
  >();
  private started = false;
  private titleDismissed = false;
  private hooks: GameplayRuntimeHooks;
  private activeDialogue: ActiveDialogueState | null = null;
  private interactPrompt: string | null = null;
  private gameStatus: GameStatus = 'playing';
  private sceneFadeTimerMs = 0;
  private statusToast: string | null = null;
  private statusToastTimerMs = 0;
  private hitstopTimerMs = 0;
  private timeScale = 1;
  private shakeIntensity = 0;
  private shakeDurationMs = 0;
  private shakeRemainingMs = 0;
  private shakePhase = 0;
  private lastCameraShakeOffset: [number, number] = [0, 0];
  private cameraLookaheadX = 0;
  private activeCutscene: {
    entityId: string;
    compId: string;
    stepIdx: number;
    stepElapsed: number;
    stepInit: boolean;
    panStart: Vec3 | null;
    lockInput: boolean;
    letterbox: boolean;
  } | null = null;
  private lastUiSignature = '';

  constructor(hooks: GameplayRuntimeHooks = {}) {
    this.hooks = hooks;
  }

  reset(): void {
    this.simStates.clear();
    this.compiledScripts.clear();
    this.started = false;
    this.titleDismissed = false;
    this.activeDialogue = null;
    this.interactPrompt = null;
    this.gameStatus = 'playing';
    this.sceneFadeTimerMs = 0;
    this.statusToast = null;
    this.statusToastTimerMs = 0;
    this.hitstopTimerMs = 0;
    this.timeScale = 1;
    this.shakeIntensity = 0;
    this.shakeDurationMs = 0;
    this.shakeRemainingMs = 0;
    this.shakePhase = 0;
    this.lastCameraShakeOffset = [0, 0];
    this.cameraLookaheadX = 0;
    this.activeCutscene = null;
    this.lastUiSignature = '';
  }

  startCutscene(project: VoksaProject, nameOrEntityId: string): boolean {
    const scene = getActiveScene(project);
    const q = nameOrEntityId.trim().toLowerCase();
    for (const ent of Object.values(scene.entities)) {
      if (!ent.visible) continue;
      const cs = ent.components.find(
        (c): c is CutsceneSequencerComponent =>
          c.type === 'CutsceneSequencer' && c.enabled && c.steps.length > 0
      );
      if (!cs) continue;
      if (
        !q ||
        ent.id === nameOrEntityId ||
        ent.name.toLowerCase() === q ||
        cs.cutsceneName.toLowerCase() === q
      ) {
        this.activeCutscene = {
          entityId: ent.id,
          compId: cs.id,
          stepIdx: 0,
          stepElapsed: 0,
          stepInit: false,
          panStart: null,
          lockInput: cs.lockPlayerInput,
          letterbox: cs.letterboxBars,
        };
        this.emitUiIfChanged(project);
        return true;
      }
    }
    return false;
  }

  isCutsceneActive(): boolean {
    return this.activeCutscene !== null;
  }

  triggerCameraShake(intensity = 0.3, durationMs = 220): void {
    const nextIntensity = Math.max(0.02, Math.min(3, intensity));
    const nextDur = Math.max(40, Math.min(3000, durationMs));
    if (nextIntensity >= this.shakeIntensity || this.shakeRemainingMs <= 0) {
      this.shakeIntensity = nextIntensity;
      this.shakeDurationMs = nextDur;
      this.shakeRemainingMs = nextDur;
    }
  }

  triggerHitstop(durationMs = 50): void {
    const clamped = Math.max(0, Math.min(600, durationMs));
    this.hitstopTimerMs = Math.max(this.hitstopTimerMs, clamped);
  }

  setTimeScale(scale: number): void {
    this.timeScale = Math.max(0.05, Math.min(4, Number.isFinite(scale) ? scale : 1));
  }

  getTimeScale(): number {
    return this.timeScale;
  }

  getActiveShakeIntensity(): number {
    if (this.shakeRemainingMs <= 0 || this.shakeDurationMs <= 0) return 0;
    return this.shakeIntensity * (this.shakeRemainingMs / this.shakeDurationMs);
  }

  private ensureHud(project: VoksaProject): HudConfig {
    if (!project.hud) {
      project.hud = createDefaultHud();
    }
    return project.hud;
  }

  private showStatusToast(message: string, durationMs = 2000): void {
    this.statusToast = message;
    this.statusToastTimerMs = durationMs;
  }

  private emitUiIfChanged(project: VoksaProject): void {
    const hud = this.ensureHud(project);
    const scene = getActiveScene(project);
    const fadeActive = this.sceneFadeTimerMs > 0;
    const letterbox = Boolean(this.activeCutscene?.letterbox);
    const loc = project.localization;
    const localeKey = loc?.activeLocale ?? 'en';
    const hotbarSig = (hud.hotbarSlots ?? [])
      .map((s) => `${s.id}:${s.count}`)
      .join(',');
    const minimap =
      hud.enabled && hud.showMinimap ? this.buildMinimapSnapshot(scene) : null;
    const mapSig = minimap
      ? `${minimap.centerX.toFixed(1)},${minimap.centerY.toFixed(1)}:${minimap.blips.length}`
      : 'off';
    const sig = `${localeKey}:${hud.enabled}:${hud.hpCurrent}/${hud.hpMax}:${hud.scoreValue}:${hud.bannerText}:${hud.activeHotbarIndex ?? 0}:${hotbarSig}:${this.activeDialogue?.assetId ?? ''}:${this.activeDialogue?.node.id ?? ''}:${this.interactPrompt ?? ''}:${this.gameStatus}:${scene.name}:${fadeActive}:${letterbox}:${mapSig}:${this.statusToast ?? ''}`;
    if (sig === this.lastUiSignature) return;
    this.lastUiSignature = sig;
    this.hooks.onUiChange?.({
      hud: {
        ...hud,
        hpLabel: resolveLocalizedText(hud.hpLabel, loc),
        scoreLabel: resolveLocalizedText(hud.scoreLabel, loc),
        bannerText: resolveLocalizedText(hud.bannerText, loc),
        hotbarSlots: (hud.hotbarSlots ?? []).map((s) => ({ ...s })),
      },
      activeDialogue: this.activeDialogue
        ? {
            ...this.activeDialogue,
            node: {
              ...this.activeDialogue.node,
              speaker: resolveLocalizedText(this.activeDialogue.node.speaker, loc),
              text: resolveLocalizedText(this.activeDialogue.node.text, loc),
              choices: this.activeDialogue.node.choices?.map((ch) => ({
                ...ch,
                label: resolveLocalizedText(ch.label, loc),
              })),
            },
          }
        : null,
      interactPrompt: this.interactPrompt
        ? resolveLocalizedText(this.interactPrompt, loc)
        : null,
      gameStatus: this.gameStatus,
      activeSceneName: scene.name,
      sceneFadeActive: fadeActive,
      cutsceneLetterbox: letterbox,
      minimap,
      statusToast: this.statusToast,
    });
  }

  private buildMinimapSnapshot(scene: Scene): MinimapSnapshot {
    const entities = Object.values(scene.entities);
    const player = entities.find(
      (e) =>
        e.visible &&
        e.components.some((c) => c.type === 'CharacterController' && c.enabled)
    );
    const useXZ = scene.cameraMode === '3D';
    const cx = player ? player.transform.position[0] : 0;
    const cy = player
      ? useXZ
        ? -player.transform.position[2]
        : player.transform.position[1]
      : 0;
    const range = 16;
    const blips: MinimapBlip[] = [];

    for (const ent of entities) {
      if (!ent.visible) continue;
      const ex = ent.transform.position[0];
      const ey = useXZ ? -ent.transform.position[2] : ent.transform.position[1];

      if (ent.components.some((c) => c.type === 'CharacterController' && c.enabled)) {
        blips.push({ x: ex, y: ey, kind: 'player' });
      } else if (ent.components.some((c) => c.type === 'EnemyAI' && c.enabled)) {
        blips.push({ x: ex, y: ey, kind: 'enemy' });
      } else if (ent.components.some((c) => c.type === 'PortalTrigger' && c.enabled)) {
        blips.push({ x: ex, y: ey, kind: 'portal' });
      } else if (ent.components.some((c) => c.type === 'DialogueTrigger' && c.enabled)) {
        blips.push({ x: ex, y: ey, kind: 'npc' });
      } else if (
        ent.components.some(
          (c) => c.type === 'RigidBody' && c.enabled && Boolean(c.pushable)
        )
      ) {
        blips.push({ x: ex, y: ey, kind: 'crate' });
      }

      const tm = ent.components.find((c) => c.type === 'Tilemap' && c.enabled);
      if (tm && tm.type === 'Tilemap') {
        const cell = tm.cellSize || 1;
        const layers =
          Array.isArray(tm.layers) && tm.layers.length > 0
            ? tm.layers
            : [{ visible: true, collidable: true, tiles: tm.tiles ?? {} }];
        for (const layer of layers) {
          if (!layer.visible || !layer.collidable) continue;
          let cap = 0;
          for (const [k, tid] of Object.entries(layer.tiles ?? {})) {
            if (!tid || cap > 240) continue;
            const parts = k.split(',').map(Number);
            if (parts.length < 2) continue;
            const tx = ent.transform.position[0] + parts[0] * cell;
            const ty = useXZ
              ? -(ent.transform.position[2] + (parts[2] ?? 0) * cell)
              : ent.transform.position[1] + parts[1] * cell;
            if (Math.abs(tx - cx) <= range && Math.abs(ty - cy) <= range) {
              blips.push({ x: tx, y: ty, kind: 'tile' });
              cap += 1;
            }
          }
        }
      }
    }

    return { centerX: cx, centerY: cy, range, blips };
  }

  spawnPrefab(
    project: VoksaProject,
    prefabId: string,
    position?: Vec3,
    patchProjectile?: Partial<ProjectileComponent>
  ): EntityNode | null {
    const asset = project.assets[prefabId] as PrefabAsset | undefined;
    if (!asset || asset.kind !== 'prefab') return null;

    const scene = getActiveScene(project);
    const newId = generateId('spawn');
    const clonedTemplate = JSON.parse(JSON.stringify(asset.template)) as PrefabAsset['template'];
    const components = clonedTemplate.components.map((c) => {
      const next = { ...c, id: generateId('cmp') };
      if (next.type === 'Projectile' && patchProjectile) {
        Object.assign(next, patchProjectile);
      }
      return next;
    });

    const entity: EntityNode = {
      id: newId,
      name: clonedTemplate.name,
      parentId: null,
      childIds: [],
      prefabId: asset.id,
      visible: true,
      locked: false,
      transform: {
        position: position ? [...position] : [...clonedTemplate.transform.position],
        rotation: [...clonedTemplate.transform.rotation],
        scale: [...clonedTemplate.transform.scale],
      },
      components,
    };

    scene.entities[newId] = entity;
    scene.rootIds.push(newId);
    this.hooks.onSceneGraphChanged?.();
    return entity;
  }

  applyDamage(
    project: VoksaProject,
    target: EntityNode,
    amount: number,
    knockbackDirX = 0,
    knockbackForce = 4.5
  ): boolean {
    const health = target.components.find(
      (c): c is HealthComponent => c.type === 'Health' && c.enabled
    );
    if (!health || amount <= 0) return false;

    const sim = this.getSimState(target.id);
    if (sim.invincibilityMs > 0) return false;

    health.current = Math.max(0, health.current - amount);
    sim.invincibilityMs = Math.max(80, health.invincibilityMs || 400);
    sim.hurtFlashMs = 150;

    const sprite = target.components.find(
      (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
    );
    if (sprite) {
      if (sim.originalTint === null) sim.originalTint = sprite.tint || '#ffffff';
      sprite.tint = '#f87171';
    }

    if (knockbackDirX !== 0 && knockbackForce > 0) {
      sim.knockbackVel = [
        Math.sign(knockbackDirX) * knockbackForce,
        Math.max(2.6, knockbackForce * 0.55),
        0,
      ];
    }

    if (health.syncWithHud) {
      const hud = this.ensureHud(project);
      hud.hpCurrent = health.current;
      hud.hpMax = health.max;
    }

    this.hooks.onSpawnParticleBurst?.(target.id, 14, 'explosion');
    this.hooks.onPlayRetroSfx?.(health.current <= 0 ? 'explosion' : 'attack');

    // Phase 16 GameFeel: Auto Camera Shake + Hitstop on Combat Impact
    const scene = getActiveScene(project);
    const mainCam = Object.values(scene.entities)
      .flatMap((e) => e.components)
      .find((c): c is CameraComponent => c.type === 'Camera' && c.enabled && c.isMain);
    const isPlayerTarget = target.components.some(
      (c) => c.type === 'CharacterController' && c.enabled
    );
    if (!mainCam || mainCam.shakeOnDamage !== false) {
      this.triggerCameraShake(
        health.current <= 0 ? 0.45 : isPlayerTarget ? 0.34 : 0.2,
        health.current <= 0 ? 280 : 180
      );
    }
    const playerCtrl = Object.values(scene.entities)
      .flatMap((e) => e.components)
      .find((c): c is CharacterControllerComponent => c.type === 'CharacterController' && c.enabled);
    const hitstopMs = playerCtrl?.hitstopOnHitMs ?? 45;
    if (hitstopMs > 0) {
      this.triggerHitstop(health.current <= 0 ? Math.min(90, hitstopMs * 1.5) : hitstopMs);
    }

    if (health.current <= 0) {
      const isPlayer = target.components.some(
        (c) => c.type === 'CharacterController' && c.enabled
      );
      if (isPlayer) {
        this.gameStatus = 'game_over';
        this.hooks.onLog?.('warn', 'Combat', `${target.name} defeated — Game Over.`);
      } else {
        const hud = this.ensureHud(project);
        if (health.scoreOnDefeat > 0) {
          hud.scoreValue += health.scoreOnDefeat;
          this.hooks.onPlayRetroSfx?.('coin');
        }
        if (health.dropPrefabId) {
          this.spawnPrefab(project, health.dropPrefabId, target.transform.position);
        }
        if (health.destroyOnZero) {
          target.visible = false;
        }
        this.hooks.onLog?.(
          'info',
          'Combat',
          `Defeated ${target.name} (+${health.scoreOnDefeat} score).`
        );
      }
    }

    this.emitUiIfChanged(project);
    return true;
  }

  transitionToScene(
    project: VoksaProject,
    targetSceneId: string,
    spawnPos?: Vec3
  ): boolean {
    const destScene = project.scenes.find((s) => s.id === targetSceneId);
    if (!destScene) return false;

    const hud = this.ensureHud(project);
    project.activeSceneId = destScene.id;
    this.simStates.clear();
    this.activeDialogue = null;
    this.interactPrompt = null;
    this.started = false;
    this.sceneFadeTimerMs = 450;

    // Position and sync Player health in target scene
    for (const ent of Object.values(destScene.entities)) {
      const hasCtrl = ent.components.some(
        (c) => c.type === 'CharacterController' && c.enabled
      );
      if (hasCtrl) {
        if (spawnPos) {
          ent.transform.position = [...spawnPos];
        }
        const hp = ent.components.find(
          (c): c is HealthComponent => c.type === 'Health' && c.syncWithHud
        );
        if (hp) {
          hp.current = Math.max(1, Math.min(hp.max, hud.hpCurrent));
        }
      }
    }

    this.hooks.onPlayRetroSfx?.('checkpoint');
    this.showStatusToast(`Entered ${destScene.name}`);
    this.hooks.onLog?.('info', 'Portal', `Transitioned to scene "${destScene.name}".`);
    this.hooks.onSceneGraphChanged?.();
    this.emitUiIfChanged(project);
    return true;
  }

  triggerAnimationEvent(
    project: VoksaProject,
    entityId: string,
    event: SpriteAnimationEvent
  ): void {
    const scene = getActiveScene(project);
    const entity = scene.entities[entityId];
    if (!entity || !entity.visible) return;

    switch (event.action) {
      case 'PLAY_SFX':
        this.hooks.onPlayRetroSfx?.(
          (event.value.trim() || 'dialogue') as RetroSfxName
        );
        break;
      case 'SPAWN_PARTICLE':
        this.hooks.onSpawnParticleBurst?.(
          entity.id,
          10,
          (event.value.trim() || 'dust') as ParticlePreset
        );
        break;
      case 'MELEE_HITBOX': {
        const sim = this.getSimState(entity.id);
        const ctrl = entity.components.find(
          (c): c is CharacterControllerComponent =>
            c.type === 'CharacterController'
        );
        const dmg = Math.max(1, parseFloat(event.value) || ctrl?.attackDamage || 20);
        const dirX = sim.facingDir === 'left' ? -1 : 1;
        const range = ctrl?.attackRange ?? 1.45;
        const [ax, ay, az] = entity.transform.position;
        const hitBox = {
          entityId: entity.id,
          minX: dirX > 0 ? ax : ax - range,
          maxX: dirX > 0 ? ax + range : ax,
          minY: ay - 0.1,
          maxY: ay + 1.35,
          minZ: az - 0.8,
          maxZ: az + 0.8,
          isTrigger: true,
          source: 'collider' as const,
        };
        for (const target of Object.values(scene.entities)) {
          if (!target.visible || target.id === entity.id) continue;
          if (!target.components.some((c) => c.type === 'Health' && c.enabled)) {
            continue;
          }
          if (aabbIntersects(hitBox, getCharacterAabb(scene, target))) {
            this.applyDamage(project, target, dmg, dirX, ctrl?.attackKnockback ?? 5);
          }
        }
        break;
      }
      case 'LOG':
        this.hooks.onLog?.(
          'info',
          `AnimEvent:${entity.name}`,
          event.value || `Frame ${event.frameIndex} event`
        );
        break;
    }
  }

  saveGameSlot(project: VoksaProject): boolean {
    if (typeof localStorage === 'undefined') return false;
    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find((e) =>
      e.components.some((c) => c.type === 'CharacterController' && c.enabled)
    );
    const hud = this.ensureHud(project);
    const payload = {
      activeSceneId: project.activeSceneId,
      playerPos: player ? [...player.transform.position] : [0, 0, 0],
      hpCurrent: hud.hpCurrent,
      scoreValue: hud.scoreValue,
      savedAt: Date.now(),
    };
    try {
      localStorage.setItem(SAVE_SLOT_KEY, JSON.stringify(payload));
      this.hooks.onPlayRetroSfx?.('coin');
      this.showStatusToast('Saved to Slot 1 [F5]');
      this.emitUiIfChanged(project);
      return true;
    } catch {
      return false;
    }
  }

  loadGameSlot(project: VoksaProject): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      const raw = localStorage.getItem(SAVE_SLOT_KEY);
      if (!raw) {
        this.showStatusToast('Save Slot 1 is empty');
        this.emitUiIfChanged(project);
        return false;
      }
      const saved = JSON.parse(raw) as {
        activeSceneId: string;
        playerPos: Vec3;
        hpCurrent: number;
        scoreValue: number;
      };
      const hud = this.ensureHud(project);
      hud.hpCurrent = saved.hpCurrent ?? hud.hpMax;
      hud.scoreValue = saved.scoreValue ?? 0;
      this.gameStatus = 'playing';

      const ok = this.transitionToScene(
        project,
        saved.activeSceneId,
        saved.playerPos
      );
      if (ok) {
        this.showStatusToast('Loaded Save Slot 1 [F9]');
        this.emitUiIfChanged(project);
      }
      return ok;
    } catch {
      return false;
    }
  }

  startDialogue(project: VoksaProject, assetId: string): boolean {
    const asset = project.assets[assetId];
    if (!asset || asset.kind !== 'dialogue') return false;
    const startNode =
      asset.nodes.find((n) => n.id === asset.startNodeId) ?? asset.nodes[0];
    if (!startNode) return false;

    this.activeDialogue = {
      assetId: asset.id,
      assetName: asset.name,
      node: startNode,
    };
    this.hooks.onPlayRetroSfx?.('dialogue');
    this.emitUiIfChanged(project);
    return true;
  }

  advanceDialogue(project: VoksaProject, choiceId?: string): void {
    if (!this.activeDialogue) return;
    const asset = project.assets[this.activeDialogue.assetId] as
      | DialogueAsset
      | undefined;
    if (!asset || asset.kind !== 'dialogue') {
      this.activeDialogue = null;
      this.emitUiIfChanged(project);
      return;
    }

    const currentNode = this.activeDialogue.node;
    let nextId: string | null = currentNode.nextNodeId;

    if (choiceId && currentNode.choices) {
      const picked = currentNode.choices.find((c) => c.id === choiceId);
      if (picked) {
        nextId = picked.nextNodeId;
        const hud = this.ensureHud(project);
        if (picked.scoreDelta) {
          hud.scoreValue += picked.scoreDelta;
          this.hooks.onPlayRetroSfx?.('coin');
        }
        if (picked.hpDelta) {
          hud.hpCurrent = Math.max(
            0,
            Math.min(hud.hpMax, hud.hpCurrent + picked.hpDelta)
          );
        }
      }
    }

    if (!nextId) {
      this.activeDialogue = null;
      this.emitUiIfChanged(project);
      return;
    }

    const nextNode = asset.nodes.find((n) => n.id === nextId);
    this.activeDialogue = nextNode
      ? { assetId: asset.id, assetName: asset.name, node: nextNode }
      : null;
    this.hooks.onPlayRetroSfx?.('dialogue');
    this.emitUiIfChanged(project);
  }

  closeDialogue(project: VoksaProject): void {
    this.activeDialogue = null;
    this.emitUiIfChanged(project);
  }

  startFromTitle(project: VoksaProject): void {
    this.titleDismissed = true;
    if (this.gameStatus === 'title') {
      this.gameStatus = 'playing';
      this.hooks.onPlayRetroSfx?.('checkpoint');
      this.emitUiIfChanged(project);
    }
  }

  togglePause(project: VoksaProject): void {
    if (this.gameStatus === 'playing') {
      this.gameStatus = 'paused';
      this.emitUiIfChanged(project);
    } else if (this.gameStatus === 'paused') {
      this.gameStatus = 'playing';
      this.emitUiIfChanged(project);
    }
  }

  selectHotbarSlot(project: VoksaProject, index: number): void {
    const hud = this.ensureHud(project);
    const slots = hud.hotbarSlots ?? [];
    if (index < 0 || index >= slots.length) return;
    hud.activeHotbarIndex = index;
    this.emitUiIfChanged(project);
  }

  addInventoryItem(
    project: VoksaProject,
    item: Omit<InventorySlot, 'id'>
  ): void {
    const hud = this.ensureHud(project);
    const slots = hud.hotbarSlots ?? [];
    const existing = slots.find(
      (s) => s.name.toLowerCase() === item.name.toLowerCase()
    );
    if (existing) {
      existing.count += Math.max(1, item.count);
    } else {
      slots.push({
        id: generateId('item'),
        ...item,
        count: Math.max(1, item.count),
      });
    }
    hud.hotbarSlots = slots;
    this.hooks.onPlayRetroSfx?.('coin');
    this.showStatusToast(`+${item.count} ${item.name}`);
    this.emitUiIfChanged(project);
  }

  hasInventoryItem(project: VoksaProject, name: string): boolean {
    const hud = this.ensureHud(project);
    return (hud.hotbarSlots ?? []).some(
      (s) => s.name.toLowerCase() === name.toLowerCase() && s.count > 0
    );
  }

  useHotbarSlot(project: VoksaProject, slotIndex?: number): boolean {
    const hud = this.ensureHud(project);
    const slots = hud.hotbarSlots ?? [];
    const idx = slotIndex ?? hud.activeHotbarIndex ?? 0;
    const slot = slots[idx];
    if (!slot || slot.count <= 0) return false;
    hud.activeHotbarIndex = idx;

    const scene = getActiveScene(project);
    const player = Object.values(scene.entities).find(
      (e) =>
        e.visible &&
        e.components.some((c) => c.type === 'CharacterController' && c.enabled)
    );

    if (slot.effect === 'heal') {
      const healVal = slot.effectValue || 30;
      hud.hpCurrent = Math.min(hud.hpMax, hud.hpCurrent + healVal);
      if (player) {
        const hp = player.components.find(
          (c): c is HealthComponent => c.type === 'Health' && c.syncWithHud
        );
        if (hp) hp.current = hud.hpCurrent;
        this.hooks.onSpawnParticleBurst?.(player.id, 14, 'arcane');
      }
      slot.count -= 1;
      this.hooks.onPlayRetroSfx?.('checkpoint');
      this.showStatusToast(`Used ${slot.name} (+${healVal} HP)`);
      this.emitUiIfChanged(project);
      return true;
    }

    if (slot.effect === 'score') {
      const pts = slot.effectValue || 50;
      hud.scoreValue += pts;
      slot.count -= 1;
      this.hooks.onPlayRetroSfx?.('coin');
      this.showStatusToast(`Used ${slot.name} (+${pts} ${hud.scoreLabel})`);
      this.emitUiIfChanged(project);
      return true;
    }

    if (slot.effect === 'projectile' && player) {
      const ctrl = player.components.find(
        (c): c is CharacterControllerComponent => c.type === 'CharacterController'
      );
      const sim = this.getSimState(player.id);
      const dirX = sim.facingDir === 'left' ? -1 : 1;
      const prefabId = ctrl?.projectilePrefabId ?? 'prefab_forge_bolt';
      this.spawnPrefab(
        project,
        prefabId,
        [
          player.transform.position[0] + dirX * 0.65,
          player.transform.position[1] + 0.55,
          player.transform.position[2],
        ],
        { direction: [dirX, 0, 0], damage: slot.effectValue || 25, owner: 'player' }
      );
      slot.count -= 1;
      this.hooks.onPlayRetroSfx?.('attack');
      this.showStatusToast(`Cast ${slot.name}`);
      this.emitUiIfChanged(project);
      return true;
    }

    this.showStatusToast(`Equipped ${slot.name}`);
    this.emitUiIfChanged(project);
    return true;
  }

  private getSimState(entityId: string): EntitySimState {
    let state = this.simStates.get(entityId);
    if (!state) {
      state = {
        velocity: [0, 0, 0],
        knockbackVel: [0, 0, 0],
        grounded: false,
        groundEntityId: null,
        onIce: false,
        coyoteTimerMs: 0,
        jumpBufferMs: 0,
        wasJumpHeld: false,
        dashTimerMs: 0,
        dashCooldownMs: 0,
        dashDir: [1, 0, 0],
        attackTimerMs: 0,
        invincibilityMs: 0,
        hurtFlashMs: 0,
        originalTint: null,
        spawnOrigin: null,
        patrolDir: 1,
        platformWaypointIdx: 1,
        platformDir: 1,
        platformPauseMs: 0,
        pathOrigin: null,
        pathProgress: 0,
        pathDir: 1,
        animClipId: null,
        animTime: 0,
        animPlaying: false,
        animatorStateId: null,
        projectileAge: 0,
        facingDir: 'right',
        activeTriggers: new Set<string>(),
      };
      this.simStates.set(entityId, state);
    }
    return state;
  }

  private getOrCompileScript(comp: ScriptComponent): CompiledScriptHooks {
    const cached = this.compiledScripts.get(comp.id);
    if (cached && cached.code === comp.code) {
      return cached.hooks;
    }
    const { hooks, error } = compileUserScript(comp.code);
    if (error) {
      this.hooks.onLog?.(
        'error',
        `Script:${comp.scriptName}`,
        `Compile error: ${error}`
      );
    }
    this.compiledScripts.set(comp.id, { code: comp.code, hooks });
    return hooks;
  }

  private makeScriptContext(
    project: VoksaProject,
    scene: Scene,
    entity: EntityNode,
    input: RuntimeInputState
  ): ScriptRuntimeContext {
    const inputMap = resolveInputMap(project.settings.inputMap);
    return {
      entity,
      scene,
      input: {
        isDown: (code) => input.keysDown.has(code),
        wasPressed: (code) => input.keysPressedThisFrame.has(code),
        isActionDown: (action) => isActionDown(input.keysDown, inputMap, action),
        wasActionPressed: (action) =>
          wasActionPressed(input.keysPressedThisFrame, inputMap, action),
      },
      log: (msg) =>
        this.hooks.onLog?.('info', `Script:${entity.name}`, String(msg)),
      setTag: (tagName) => {
        const sprite = entity.components.find(
          (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
        );
        if (sprite) {
          sprite.activeTag = pickAvailableTag(project, sprite, [tagName]);
          sprite.playing = true;
        }
      },
      move: (dx, dy, dz = 0) => {
        entity.transform.position[0] += dx;
        entity.transform.position[1] += dy;
        entity.transform.position[2] += dz;
      },
      teleport: (pos) => {
        entity.transform.position = [...pos];
      },
      findEntity: (nameOrId) =>
        scene.entities[nameOrId] ??
        Object.values(scene.entities).find(
          (e) => e.name.toLowerCase() === nameOrId.toLowerCase()
        ),
      hud: {
        addScore: (delta) => {
          const hud = this.ensureHud(project);
          hud.scoreValue += delta;
          this.emitUiIfChanged(project);
        },
        modifyHp: (delta) => {
          const hud = this.ensureHud(project);
          hud.hpCurrent = Math.max(0, Math.min(hud.hpMax, hud.hpCurrent + delta));
          this.emitUiIfChanged(project);
        },
        setBanner: (text) => {
          const hud = this.ensureHud(project);
          hud.bannerText = text;
          this.emitUiIfChanged(project);
        },
      },
      sfx: (name) => this.hooks.onPlayRetroSfx?.(name),
      burst: (targetId, preset) =>
        this.hooks.onSpawnParticleBurst?.(targetId ?? entity.id, undefined, preset),
      startDialogue: (dialogueAssetId) => {
        this.startDialogue(project, dialogueAssetId);
      },
      playClip: (clipNameOrId) => {
        this.playAnimationClip(entity, clipNameOrId);
      },
      setAnimParam: (paramName, value) => {
        this.setAnimatorParameter(entity, paramName, value);
      },
      raycast: (origin, direction, maxDistance = 30) =>
        raycastScene(scene, origin, direction, maxDistance, {
          excludeEntityId: entity.id,
        }),
      findPath: (goal, plane = 'xy') =>
        findGridPath(scene, entity.transform.position, goal, {
          plane,
          excludeEntityIds: [entity.id],
        }),
      inventory: {
        addItem: (slot) => this.addInventoryItem(project, slot),
        useSlot: (index) => this.useHotbarSlot(project, index),
        hasItem: (name) => this.hasInventoryItem(project, name),
      },
      data: {
        getItem: (idOrName) => findDataItem(project.dataTables, idOrName),
        getQuest: (idOrTitle) => findDataQuest(project.dataTables, idOrTitle),
        rollLoot: (lootTableIdOrName) =>
          rollLootTable(project.dataTables, lootTableIdOrName),
        completeQuest: (idOrTitle) => {
          const tables = getEffectiveDataTables(project.dataTables);
          project.dataTables = tables;
          const q = findDataQuest(tables, idOrTitle);
          if (!q || q.completed) return false;
          q.completed = true;
          const hud = this.ensureHud(project);
          if (q.rewardScore > 0) hud.scoreValue += q.rewardScore;
          if (q.rewardItemId) {
            const rewardItem = findDataItem(tables, q.rewardItemId);
            if (rewardItem) {
              this.addInventoryItem(project, {
                name: rewardItem.name,
                icon: rewardItem.icon,
                count: 1,
                effect: rewardItem.effect,
                effectValue: rewardItem.effectValue,
              });
            }
          }
          this.showStatusToast(`Quest Completed: ${q.title}`);
          this.hooks.onPlayRetroSfx?.('checkpoint');
          this.emitUiIfChanged(project);
          return true;
        },
      },
      spawnPrefab: (prefabId, pos) =>
        this.spawnPrefab(project, prefabId, pos ?? entity.transform.position),
      damage: (targetId, amount) => {
        const tgt = scene.entities[targetId];
        if (tgt) this.applyDamage(project, tgt, amount);
      },
      loadScene: (sceneId, spawnPos) => {
        this.transitionToScene(project, sceneId, spawnPos);
      },
      shakeCamera: (intensity = 0.3, durationMs = 220) => {
        this.triggerCameraShake(intensity, durationMs);
      },
      hitstop: (durationMs = 50) => {
        this.triggerHitstop(durationMs);
      },
      setTimeScale: (scale) => {
        this.setTimeScale(scale);
      },
      playCutscene: (nameOrEntityId) => this.startCutscene(project, nameOrEntityId),
      t: (keyOrText) => resolveLocalizedText(keyOrText, project.localization),
      setLocale: (locale) => {
        const eff = getEffectiveLocalization(project.localization);
        project.localization = { ...eff, activeLocale: locale };
        this.emitUiIfChanged(project);
      },
      victory: () => {
        this.gameStatus = 'victory';
        this.hooks.onPlayRetroSfx?.('checkpoint');
        this.emitUiIfChanged(project);
      },
      gameOver: () => {
        this.gameStatus = 'game_over';
        this.hooks.onPlayRetroSfx?.('explosion');
        this.emitUiIfChanged(project);
      },
    };
  }

  private executeVisualRuleAction(
    project: VoksaProject,
    scene: Scene,
    owner: EntityNode,
    rule: VisualEventRule
  ): void {
    const target =
      !rule.targetEntityId || rule.targetEntityId === 'self'
        ? owner
        : scene.entities[rule.targetEntityId] ??
          Object.values(scene.entities).find(
            (e) => e.name.toLowerCase() === rule.targetEntityId.toLowerCase()
          );

    if (!target) return;

    switch (rule.action) {
      case 'LOG_MESSAGE':
        this.hooks.onLog?.(
          'info',
          `Event:${owner.name}`,
          rule.actionValue || `Triggered on ${target.name}`
        );
        break;
      case 'SET_ANIMATION_TAG': {
        const sprite = target.components.find(
          (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
        );
        if (sprite) {
          sprite.activeTag = pickAvailableTag(project, sprite, [
            rule.actionValue,
          ]);
          sprite.playing = true;
        }
        break;
      }
      case 'PLAY_ANIMATION_CLIP': {
        this.playAnimationClip(target, rule.actionValue);
        break;
      }
      case 'TELEPORT_ENTITY':
        target.transform.position = parseVec3String(
          rule.actionValue,
          target.transform.position
        );
        break;
      case 'MOVE_ENTITY': {
        const d = parseVec3String(rule.actionValue, [0, 0, 0]);
        target.transform.position[0] += d[0];
        target.transform.position[1] += d[1];
        target.transform.position[2] += d[2];
        break;
      }
      case 'TOGGLE_VISIBILITY':
        target.visible = !target.visible;
        break;
      case 'SET_LIGHT_INTENSITY': {
        const light = target.components.find(
          (c): c is LightComponent => c.type === 'Light'
        );
        const val = parseFloat(rule.actionValue);
        if (light && Number.isFinite(val)) {
          light.intensity = Math.max(0, val);
        }
        break;
      }
      case 'SPAWN_PARTICLE_BURST': {
        const presetVal = rule.actionValue.trim() as ParticlePreset | '';
        this.hooks.onSpawnParticleBurst?.(
          target.id,
          undefined,
          presetVal || undefined
        );
        break;
      }
      case 'SPAWN_PREFAB': {
        const [prefabId, posRaw] = rule.actionValue.split('@');
        const pos = posRaw
          ? parseVec3String(posRaw, target.transform.position)
          : target.transform.position;
        this.spawnPrefab(project, prefabId.trim(), pos);
        break;
      }
      case 'DAMAGE_ENTITY': {
        const dmg = parseFloat(rule.actionValue) || 15;
        this.applyDamage(project, target, dmg);
        break;
      }
      case 'LOAD_SCENE': {
        if (rule.actionValue.trim()) {
          this.transitionToScene(project, rule.actionValue.trim());
        }
        break;
      }
      case 'TRIGGER_VICTORY':
        this.gameStatus = 'victory';
        this.hooks.onPlayRetroSfx?.('checkpoint');
        this.emitUiIfChanged(project);
        break;
      case 'TRIGGER_GAME_OVER':
        this.gameStatus = 'game_over';
        this.hooks.onPlayRetroSfx?.('explosion');
        this.emitUiIfChanged(project);
        break;
      case 'ADD_SCORE': {
        const delta = parseFloat(rule.actionValue) || 10;
        const hud = this.ensureHud(project);
        hud.scoreValue += delta;
        this.hooks.onPlayRetroSfx?.('coin');
        this.emitUiIfChanged(project);
        break;
      }
      case 'MODIFY_HP': {
        const delta = parseFloat(rule.actionValue) || -10;
        const hud = this.ensureHud(project);
        hud.hpCurrent = Math.max(0, Math.min(hud.hpMax, hud.hpCurrent + delta));
        this.emitUiIfChanged(project);
        break;
      }
      case 'GIVE_ITEM': {
        const [nameRaw, iconRaw, countRaw, effectRaw, effectValRaw] = (
          rule.actionValue || 'Ember Gem|gem|1|score|25'
        )
          .split('|')
          .map((s) => s.trim());
        this.addInventoryItem(project, {
          name: nameRaw || 'Item',
          icon: (iconRaw as InventorySlot['icon']) || 'gem',
          count: Math.max(1, parseInt(countRaw || '1', 10) || 1),
          effect: (effectRaw as InventorySlot['effect']) || 'none',
          effectValue: parseFloat(effectValRaw || '0') || 0,
        });
        break;
      }
      case 'START_DIALOGUE': {
        if (rule.actionValue) {
          this.startDialogue(project, rule.actionValue);
        }
        break;
      }
      case 'PLAY_SFX': {
        const sfx = (rule.actionValue.trim() || 'checkpoint') as RetroSfxName;
        this.hooks.onPlayRetroSfx?.(sfx);
        break;
      }
      case 'PLAY_AUDIO': {
        const audioComp = target.components.find(
          (c): c is AudioSourceComponent => c.type === 'AudioSource'
        );
        if (audioComp && audioComp.assetId) {
          const listener =
            Object.values(scene.entities).find((e) =>
              e.components.some((c) => c.type === 'CharacterController' && c.enabled)
            ) ?? owner;
          const atten = audioComp.spatial
            ? computeSpatialAttenuation(
                target.transform.position,
                listener.transform.position,
                audioComp.refDistance ?? 2.5,
                audioComp.maxDistance ?? 14
              )
            : 1;
          this.hooks.onPlayAudio?.(
            audioComp.assetId,
            audioComp.volume * atten,
            audioComp.loop,
            audioComp.channel,
            audioComp.crossfadeMs
          );
        } else if (rule.actionValue && project.assets[rule.actionValue]) {
          this.hooks.onPlayAudio?.(rule.actionValue, 0.8, false, 'sfx');
        }
        break;
      }
      case 'SHAKE_CAMERA': {
        const [iRaw, dRaw] = (rule.actionValue || '0.32,220').split(',');
        this.triggerCameraShake(parseFloat(iRaw) || 0.32, parseFloat(dRaw) || 220);
        break;
      }
      case 'HITSTOP': {
        this.triggerHitstop(parseFloat(rule.actionValue) || 55);
        break;
      }
      case 'DESTROY_ENTITY':
        target.visible = false;
        break;
    }
  }

  private fireEventRules(
    project: VoksaProject,
    scene: Scene,
    entity: EntityNode,
    trigger: VisualEventRule['trigger'],
    param?: string
  ): void {
    const graphs = entity.components.filter(
      (c): c is EventGraphComponent => c.type === 'EventGraph' && c.enabled
    );
    for (const graph of graphs) {
      for (const rule of graph.rules) {
        if (!rule.enabled || rule.trigger !== trigger) continue;
        if (trigger === 'onKeyPress') {
          if (
            rule.triggerParam &&
            rule.triggerParam.toLowerCase() !== (param ?? '').toLowerCase()
          ) {
            continue;
          }
        }
        if (trigger === 'onTriggerEnter' || trigger === 'onTriggerExit') {
          if (
            rule.triggerParam &&
            param &&
            rule.triggerParam !== param &&
            scene.entities[param]?.name.toLowerCase() !==
              rule.triggerParam.toLowerCase()
          ) {
            continue;
          }
        }
        this.executeVisualRuleAction(project, scene, entity, rule);
      }

      // Phase 20: Node-Based Blueprint Visual Scripting Graph evaluation
      if (graph.nodes && graph.nodes.length > 0 && trigger !== 'onTriggerExit') {
        const entryKind =
          trigger === 'onStart'
            ? 'trigger_start'
            : trigger === 'onUpdate'
              ? 'trigger_update'
              : trigger === 'onKeyPress'
                ? 'trigger_key'
                : 'trigger_enter';
        const triggerArg =
          trigger === 'onTriggerEnter' && param
            ? scene.entities[param]?.name ?? param
            : param;
        traverseVisualScriptGraph(
          graph.nodes,
          graph.edges ?? [],
          entryKind,
          triggerArg,
          {
            getScore: () => this.ensureHud(project).scoreValue,
            getHp: () => this.ensureHud(project).hpCurrent,
            hasItem: (name) => this.hasInventoryItem(project, name),
            onAction: (node) =>
              this.executeVisualScriptNodeAction(project, scene, entity, node),
          }
        );
      }
    }
  }

  private executeVisualScriptNodeAction(
    project: VoksaProject,
    scene: Scene,
    owner: EntityNode,
    node: VisualScriptNode
  ): void {
    const mapKindToAction: Partial<
      Record<VisualScriptNode['kind'], VisualEventRule['action']>
    > = {
      action_add_score: 'ADD_SCORE',
      action_modify_hp: 'MODIFY_HP',
      action_sfx: 'PLAY_SFX',
      action_shake: 'SHAKE_CAMERA',
      action_hitstop: 'HITSTOP',
      action_burst: 'SPAWN_PARTICLE_BURST',
      action_dialogue: 'START_DIALOGUE',
      action_give_item: 'GIVE_ITEM',
      action_teleport: 'TELEPORT_ENTITY',
      action_anim_tag: 'SET_ANIMATION_TAG',
      action_play_clip: 'PLAY_ANIMATION_CLIP',
      action_log: 'LOG_MESSAGE',
    };
    const action = mapKindToAction[node.kind];
    if (!action) return;
    this.executeVisualRuleAction(project, scene, owner, {
      id: node.id,
      enabled: true,
      trigger: 'onStart',
      triggerParam: '',
      action,
      targetEntityId: node.param2?.trim() || 'self',
      actionValue: node.param,
    });
  }

  step(project: VoksaProject, input: RuntimeInputState, dt: number): void {
    // Quick Save [F5] / Load [F9] in Play Mode
    if (input.keysPressedThisFrame.has('F5')) {
      this.saveGameSlot(project);
    } else if (input.keysPressedThisFrame.has('F9')) {
      this.loadGameSlot(project);
      return;
    }

    if (this.sceneFadeTimerMs > 0) {
      this.sceneFadeTimerMs = Math.max(0, this.sceneFadeTimerMs - dt * 1000);
    }
    if (this.statusToastTimerMs > 0) {
      this.statusToastTimerMs = Math.max(0, this.statusToastTimerMs - dt * 1000);
      if (this.statusToastTimerMs <= 0) this.statusToast = null;
    }

    // Initialize Title Screen gate if configured
    if (
      !this.titleDismissed &&
      !this.started &&
      this.ensureHud(project).showTitleScreen &&
      this.gameStatus === 'playing'
    ) {
      this.gameStatus = 'title';
      this.emitUiIfChanged(project);
      return;
    }

    if (this.gameStatus === 'title') {
      if (
        input.keysPressedThisFrame.has('Enter') ||
        input.keysPressedThisFrame.has('Space')
      ) {
        this.startFromTitle(project);
      } else {
        this.emitUiIfChanged(project);
      }
      return;
    }

    const inputMap = resolveInputMap(project.settings.inputMap);

    // Pause Menu toggle [Escape / P or custom pause binding] when not inside Dialogue
    if (
      !this.activeDialogue &&
      (this.gameStatus === 'playing' || this.gameStatus === 'paused') &&
      wasActionPressed(input.keysPressedThisFrame, inputMap, 'pause')
    ) {
      this.togglePause(project);
      return;
    }

    if (this.gameStatus !== 'playing') {
      this.emitUiIfChanged(project);
      return;
    }

    // Phase 16: Hitstop impact freeze-frame (camera shake still vibrates during freeze!)
    if (this.hitstopTimerMs > 0) {
      this.hitstopTimerMs = Math.max(0, this.hitstopTimerMs - dt * 1000);
      this.stepCameraFollow(getActiveScene(project), dt);
      this.emitUiIfChanged(project);
      return;
    }

    // Apply timeScale to simulation dt (keeps UI/fade in real time above)
    dt = dt * this.timeScale;

    // Hotbar quick-select (1-5) & use item (Q / U or custom useItem binding)
    for (let i = 0; i < 5; i++) {
      if (input.keysPressedThisFrame.has(`Digit${i + 1}`)) {
        this.selectHotbarSlot(project, i);
      }
    }
    if (
      !this.activeDialogue &&
      wasActionPressed(input.keysPressedThisFrame, inputMap, 'useItem')
    ) {
      this.useHotbarSlot(project);
    }

    const scene = getActiveScene(project);
    const entities = Object.values(scene.entities);

    // 1. One-time onStart hooks, Health->HUD initial sync & AudioSource playOnStart
    if (!this.started) {
      this.started = true;
      for (const entity of entities) {
        if (!entity.visible) continue;
        const hp = entity.components.find(
          (c): c is HealthComponent => c.type === 'Health' && c.enabled && c.syncWithHud
        );
        if (hp) {
          const hud = this.ensureHud(project);
          hud.hpCurrent = hp.current;
          hud.hpMax = hp.max;
        }
        const animPlayer = entity.components.find(
          (c): c is AnimationPlayerComponent =>
            c.type === 'AnimationPlayer' && c.enabled
        );
        if (animPlayer && animPlayer.playOnStart && animPlayer.clips.length > 0) {
          const startClip =
            animPlayer.clips.find((cl) => cl.id === animPlayer.activeClipId) ??
            animPlayer.clips[0];
          const sim = this.getSimState(entity.id);
          sim.animClipId = startClip.id;
          sim.animTime = 0;
          sim.animPlaying = true;
        }
        const animator = entity.components.find(
          (c): c is AnimatorComponent => c.type === 'Animator' && c.enabled
        );
        if (animator && animator.states.length > 0) {
          const sim = this.getSimState(entity.id);
          sim.animatorStateId = animator.defaultStateId || animator.states[0].id;
        }
        const cs = entity.components.find(
          (c): c is CutsceneSequencerComponent =>
            c.type === 'CutsceneSequencer' && c.enabled && c.playOnStart && c.steps.length > 0
        );
        if (cs && !this.activeCutscene) {
          this.startCutscene(project, entity.id);
        }
        this.fireEventRules(project, scene, entity, 'onStart');
        for (const comp of entity.components) {
          if (comp.type === 'AudioSource' && comp.enabled && comp.playOnStart && comp.assetId) {
            this.hooks.onPlayAudio?.(comp.assetId, comp.volume, comp.loop, comp.channel);
          }
          if (comp.type === 'Script' && comp.enabled) {
            const compiled = this.getOrCompileScript(comp);
            try {
              compiled.onStart?.(
                this.makeScriptContext(project, scene, entity, input)
              );
            } catch (err) {
              this.hooks.onLog?.(
                'error',
                `Script:${comp.scriptName}`,
                `onStart error: ${err instanceof Error ? err.message : String(err)}`
              );
            }
          }
        }
      }
      this.emitUiIfChanged(project);
    }

    // Tick invincibility & hurt flash timers for all entities
    for (const entity of entities) {
      const sim = this.simStates.get(entity.id);
      if (!sim) continue;
      if (sim.invincibilityMs > 0) {
        sim.invincibilityMs = Math.max(0, sim.invincibilityMs - dt * 1000);
      }
      if (sim.hurtFlashMs > 0) {
        sim.hurtFlashMs = Math.max(0, sim.hurtFlashMs - dt * 1000);
        if (sim.hurtFlashMs <= 0 && sim.originalTint !== null) {
          const sprite = entity.components.find(
            (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer'
          );
          if (sprite) sprite.tint = sim.originalTint;
          sim.originalTint = null;
        }
      }
    }

    // If Dialogue Box is open, let Space / Enter / KeyE advance dialogue (unless choices are shown)
    if (this.activeDialogue) {
      const hasChoices =
        Array.isArray(this.activeDialogue.node.choices) &&
        this.activeDialogue.node.choices.length > 0;
      if (
        !hasChoices &&
        (input.keysPressedThisFrame.has('Space') ||
          input.keysPressedThisFrame.has('Enter') ||
          input.keysPressedThisFrame.has('KeyE'))
      ) {
        this.advanceDialogue(project);
      } else if (input.keysPressedThisFrame.has('Escape')) {
        this.closeDialogue(project);
      }
      this.emitUiIfChanged(project);
      return;
    }

    // 1.5 Step Moving Platforms first and record per-frame carry deltas
    const platformCarryDeltas = new Map<string, Vec3>();
    for (const entity of entities) {
      if (!entity.visible) continue;
      const plat = entity.components.find(
        (c): c is MovingPlatformComponent =>
          c.type === 'MovingPlatform' && c.enabled
      );
      if (plat) {
        const delta = this.stepMovingPlatform(entity, plat, dt);
        if (plat.carryPlayer !== false && (delta[0] !== 0 || delta[1] !== 0 || delta[2] !== 0)) {
          platformCarryDeltas.set(entity.id, delta);
        }
      }
      const pathComp = entity.components.find(
        (c): c is PathFollowerComponent =>
          c.type === 'PathFollower' && c.enabled && c.playing
      );
      if (pathComp && pathComp.points.length >= 2) {
        const delta = this.stepPathFollower(entity, pathComp, dt);
        if (delta[0] !== 0 || delta[1] !== 0 || delta[2] !== 0) {
          platformCarryDeltas.set(entity.id, delta);
        }
      }
    }

    // 2. Character Controllers, Enemy AI, Projectiles & RigidBodies
    for (const entity of entities) {
      if (!entity.visible) continue;

      const controller = entity.components.find(
        (c): c is CharacterControllerComponent =>
          c.type === 'CharacterController' && c.enabled
      );

      if (controller) {
        const sim = this.getSimState(entity.id);
        const carry = sim.groundEntityId
          ? platformCarryDeltas.get(sim.groundEntityId)
          : undefined;
        if (carry) {
          entity.transform.position[0] += carry[0];
          entity.transform.position[1] += carry[1];
          entity.transform.position[2] += carry[2];
        }
        this.stepCharacterController(project, scene, entity, controller, input, dt);
        continue;
      }

      const enemyAi = entity.components.find(
        (c): c is EnemyAIComponent => c.type === 'EnemyAI' && c.enabled
      );
      if (enemyAi) {
        this.stepEnemyAI(project, scene, entity, enemyAi, dt);
        continue;
      }

      const projectile = entity.components.find(
        (c): c is ProjectileComponent => c.type === 'Projectile' && c.enabled
      );
      if (projectile) {
        this.stepProjectile(project, scene, entity, projectile, dt);
        continue;
      }

      const rb = entity.components.find(
        (c): c is RigidBodyComponent =>
          c.type === 'RigidBody' && c.enabled && c.bodyType === 'dynamic'
      );
      if (rb) {
        const sim = this.getSimState(entity.id);
        const g = (project.settings.gravity ?? -20) * rb.gravityScale;
        sim.velocity[1] += g * dt;
        const fric = Math.max(0.5, rb.pushFriction ?? 8);
        sim.velocity[0] *= Math.exp(-fric * dt);
        sim.velocity[2] *= Math.exp(-fric * dt);
        const { solids: rawSolids } = collectSceneColliders(scene, entity.id);
        // Do not treat EnemyAI hurtboxes as solid platforms so contact damage + knockback fires cleanly
        const solids = rawSolids.filter(
          (s) => !scene.entities[s.entityId]?.components.some((c) => c.type === 'EnemyAI' && c.enabled)
        );
        const result = moveAndSlide(
          scene,
          entity,
          [
            sim.velocity[0] * dt,
            sim.velocity[1] * dt,
            rb.lockZ ? 0 : sim.velocity[2] * dt,
          ],
          solids
        );
        entity.transform.position = result.position;
        sim.grounded = result.grounded;
        if (result.grounded && sim.velocity[1] < 0) sim.velocity[1] = 0;
        if (result.hitCeiling && sim.velocity[1] > 0) sim.velocity[1] = 0;
      }
    }

    // 2.5 Step Pressure Plates (Zelda / Sokoban puzzle switches) & Cutscene Sequencer
    this.stepPressurePlates(project, scene);
    const cutscenePanning = this.stepActiveCutscene(project, scene, dt);

    // 3. Trigger Volume Detection (Enter / Exit + DialogueTrigger prompts)
    const { triggers } = collectSceneColliders(scene);
    let nextInteractPrompt: string | null = null;
    if (triggers.length > 0) {
      for (const actor of entities) {
        if (!actor.visible) continue;
        const hasControllerOrBody = actor.components.some(
          (c) =>
            (c.type === 'CharacterController' || c.type === 'RigidBody') &&
            c.enabled
        );
        if (!hasControllerOrBody) continue;

        const actorBox = getCharacterAabb(scene, actor);
        const sim = this.getSimState(actor.id);
        const nowInside = new Set<string>();

        for (const trig of triggers) {
          if (trig.entityId === actor.id) continue;
          if (aabbIntersects(actorBox, trig)) {
            nowInside.add(trig.entityId);
            const triggerEntity = scene.entities[trig.entityId];
            const dlgComp = triggerEntity?.components.find(
              (c): c is DialogueTriggerComponent =>
                c.type === 'DialogueTrigger' && c.enabled && Boolean(c.dialogueAssetId)
            );

            if (!sim.activeTriggers.has(trig.entityId)) {
              this.fireEventRules(project, scene, actor, 'onTriggerEnter', trig.entityId);
              if (triggerEntity) {
                this.fireEventRules(project, scene, triggerEntity, 'onTriggerEnter', actor.id);
              }
              this.invokeScriptTrigger(project, scene, actor, input, 'onTriggerEnter', trig.entityId);
              if (triggerEntity) {
                this.invokeScriptTrigger(project, scene, triggerEntity, input, 'onTriggerEnter', actor.id);
              }
              if (dlgComp && dlgComp.autoTriggerOnEnter && dlgComp.dialogueAssetId) {
                this.startDialogue(project, dlgComp.dialogueAssetId);
              }
            }

            if (dlgComp && dlgComp.dialogueAssetId && !this.activeDialogue) {
              nextInteractPrompt = dlgComp.promptText || 'Press [E] to Talk';
              if (input.keysPressedThisFrame.has(dlgComp.interactKey || 'KeyE')) {
                this.startDialogue(project, dlgComp.dialogueAssetId);
              }
            }

            const portal = triggerEntity?.components.find(
              (c): c is PortalTriggerComponent => c.type === 'PortalTrigger' && c.enabled
            );
            if (portal && actor.components.some((c) => c.type === 'CharacterController' && c.enabled)) {
              const triggered =
                !portal.requireInteract ||
                input.keysPressedThisFrame.has(portal.interactKey || 'KeyE');
              if (portal.requireInteract && !triggered) {
                nextInteractPrompt = portal.promptText || 'Press [E] to Enter Portal';
              } else if (triggered) {
                if (portal.isVictoryGoal) {
                  this.gameStatus = 'victory';
                  this.hooks.onPlayRetroSfx?.('checkpoint');
                  this.hooks.onSpawnParticleBurst?.(triggerEntity.id, 36, 'explosion');
                  this.emitUiIfChanged(project);
                  return;
                } else if (portal.targetSceneId) {
                  this.transitionToScene(
                    project,
                    portal.targetSceneId,
                    portal.spawnPosition
                  );
                  return;
                }
              }
            }
          }
        }

        for (const prevTrigId of sim.activeTriggers) {
          if (!nowInside.has(prevTrigId)) {
            const triggerEntity = scene.entities[prevTrigId];
            this.fireEventRules(project, scene, actor, 'onTriggerExit', prevTrigId);
            if (triggerEntity) {
              this.fireEventRules(project, scene, triggerEntity, 'onTriggerExit', actor.id);
            }
            this.invokeScriptTrigger(project, scene, actor, input, 'onTriggerExit', prevTrigId);
            if (triggerEntity) {
              this.invokeScriptTrigger(project, scene, triggerEntity, input, 'onTriggerExit', actor.id);
            }
          }
        }

        sim.activeTriggers = nowInside;
      }
    }
    this.interactPrompt = nextInteractPrompt;

    // 4. Visual EventGraph (onUpdate, onKeyPress) & Scripts (onUpdate)
    for (const entity of entities) {
      if (!entity.visible) continue;
      this.fireEventRules(project, scene, entity, 'onUpdate');
      for (const keyCode of input.keysPressedThisFrame) {
        this.fireEventRules(project, scene, entity, 'onKeyPress', keyCode);
      }

      for (const comp of entity.components) {
        if (comp.type === 'Script' && comp.enabled) {
          const compiled = this.getOrCompileScript(comp);
          try {
            compiled.onUpdate?.(
              this.makeScriptContext(project, scene, entity, input),
              dt
            );
          } catch (err) {
            this.hooks.onLog?.(
              'error',
              `Script:${comp.scriptName}`,
              `onUpdate error: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      }
    }

    // 4.5 AnimationPlayer Keyframe Timelines & Visual Animator State Machines
    for (const entity of entities) {
      if (!entity.visible) continue;
      this.stepAnimationAndAnimator(project, entity, dt);
    }

    // 5. Camera Follow & Bounds + HUD sync (paused during cutscene camera_pan)
    if (!cutscenePanning) {
      this.stepCameraFollow(scene, dt);
    }
    this.emitUiIfChanged(project);
  }

  playAnimationClip(entity: EntityNode, clipNameOrId: string): boolean {
    const player = entity.components.find(
      (c): c is AnimationPlayerComponent =>
        c.type === 'AnimationPlayer' && c.enabled
    );
    if (!player || player.clips.length === 0) return false;
    const query = clipNameOrId.trim().toLowerCase();
    const clip =
      player.clips.find(
        (c) => c.id === clipNameOrId.trim() || c.name.toLowerCase() === query
      ) ?? player.clips[0];
    if (!clip) return false;
    const sim = this.getSimState(entity.id);
    sim.animClipId = clip.id;
    sim.animTime = 0;
    sim.animPlaying = true;
    applyAnimationClipAtTime(entity, clip, 0);
    return true;
  }

  setAnimatorParameter(
    entity: EntityNode,
    paramName: string,
    value: number | boolean
  ): void {
    const animator = entity.components.find(
      (c): c is AnimatorComponent => c.type === 'Animator' && c.enabled
    );
    if (!animator) return;
    const existing = animator.parameters.find((p) => p.name === paramName);
    if (existing) {
      existing.value = value;
    } else {
      animator.parameters.push({
        name: paramName,
        type: typeof value === 'boolean' ? 'bool' : 'float',
        value,
      });
    }
  }

  private stepAnimationAndAnimator(
    project: VoksaProject,
    entity: EntityNode,
    dt: number
  ): void {
    const sim = this.getSimState(entity.id);

    const animator = entity.components.find(
      (c): c is AnimatorComponent => c.type === 'Animator' && c.enabled
    );
    if (animator) {
      if (animator.autoBindController) {
        const horizSpeed = Math.hypot(sim.velocity[0], sim.velocity[2]);
        this.setAnimatorParameter(entity, 'speed', Math.round(horizSpeed * 100) / 100);
        this.setAnimatorParameter(entity, 'grounded', sim.grounded);
        this.setAnimatorParameter(entity, 'attacking', sim.attackTimerMs > 0);
      }
      const nextState = resolveNextAnimatorState(animator, sim.animatorStateId);
      if (nextState) {
        const changedState = sim.animatorStateId !== nextState.id;
        sim.animatorStateId = nextState.id;
        const sprite = entity.components.find(
          (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer' && c.enabled
        );
        if (sprite && nextState.spriteTag) {
          const picked = pickAvailableTag(project, sprite, [nextState.spriteTag]);
          if (picked && sprite.activeTag !== picked) {
            sprite.activeTag = picked;
          }
        }
        if (changedState && nextState.clipId) {
          this.playAnimationClip(entity, nextState.clipId);
        }
      }
    }

    const player = entity.components.find(
      (c): c is AnimationPlayerComponent =>
        c.type === 'AnimationPlayer' && c.enabled
    );
    if (player && sim.animPlaying && player.clips.length > 0) {
      const clip =
        player.clips.find((c) => c.id === (sim.animClipId ?? player.activeClipId)) ??
        player.clips[0];
      if (!clip) return;
      const dur = Math.max(0.05, clip.duration || 1);
      sim.animTime += dt * (player.speed || 1);
      if (sim.animTime >= dur) {
        if (clip.loop) {
          sim.animTime = sim.animTime % dur;
        } else {
          sim.animTime = dur;
          sim.animPlaying = false;
        }
      }
      applyAnimationClipAtTime(entity, clip, sim.animTime);
    }
  }

  private performMeleeHitCheck(
    project: VoksaProject,
    scene: Scene,
    attacker: EntityNode,
    ctrl: CharacterControllerComponent,
    sim: EntitySimState
  ): void {
    const dirX = sim.facingDir === 'left' ? -1 : 1;
    const range = Math.max(0.5, ctrl.attackRange ?? 1.35);
    const dmg = Math.max(1, ctrl.attackDamage ?? 25);
    const kb = ctrl.attackKnockback ?? 5.5;
    const [ax, ay, az] = attacker.transform.position;

    const hitBox = {
      entityId: attacker.id,
      minX: dirX > 0 ? ax : ax - range,
      maxX: dirX > 0 ? ax + range : ax,
      minY: ay - 0.1,
      maxY: ay + 1.35,
      minZ: az - 0.8,
      maxZ: az + 0.8,
      isTrigger: true,
      source: 'collider' as const,
    };

    for (const target of Object.values(scene.entities)) {
      if (!target.visible || target.id === attacker.id) continue;
      if (!target.components.some((c) => c.type === 'Health' && c.enabled)) continue;
      const targetBox = getCharacterAabb(scene, target);
      if (aabbIntersects(hitBox, targetBox)) {
        this.applyDamage(project, target, dmg, dirX, kb);
      }
    }
  }

  private stepEnemyAI(
    project: VoksaProject,
    scene: Scene,
    enemy: EntityNode,
    ai: EnemyAIComponent,
    dt: number
  ): void {
    const sim = this.getSimState(enemy.id);
    if (!sim.spawnOrigin) {
      sim.spawnOrigin = [...enemy.transform.position];
    }

    const player = Object.values(scene.entities).find(
      (e) =>
        e.visible &&
        e.components.some((c) => c.type === 'CharacterController' && c.enabled)
    );

    let desiredVx = 0;
    let desiredVz = 0;
    if (ai.behavior !== 'stationary') {
      let chasing = false;
      if (ai.behavior === 'chase' && player) {
        const dx = player.transform.position[0] - enemy.transform.position[0];
        const dy = player.transform.position[1] - enemy.transform.position[1];
        const dz = player.transform.position[2] - enemy.transform.position[2];
        const distToPlayer = Math.hypot(dx, dy, dz);
        let canSee = distToPlayer <= ai.detectRange;

        if (canSee && ai.requireLineOfSight) {
          const hit = raycastScene(
            scene,
            [
              enemy.transform.position[0],
              enemy.transform.position[1] + 0.45,
              enemy.transform.position[2],
            ],
            [dx, dy, dz],
            distToPlayer,
            { excludeEntityIds: [enemy.id, player.id] }
          );
          if (hit) canSee = false;
        }

        if (canSee && distToPlayer > 0.25) {
          chasing = true;
          if (ai.usePathfinding) {
            const plane = ai.navPlane ?? 'xy';
            const path = findGridPath(
              scene,
              enemy.transform.position,
              player.transform.position,
              {
                plane,
                cellSize: 1,
                excludeEntityIds: [enemy.id, player.id],
              }
            );
            const wp = path[0];
            if (wp) {
              const wx = wp[0] - enemy.transform.position[0];
              const wz = wp[2] - enemy.transform.position[2];
              const wLen = Math.hypot(wx, wz) || 1;
              desiredVx = (wx / wLen) * ai.moveSpeed * 1.15;
              desiredVz = plane === 'xz' ? (wz / wLen) * ai.moveSpeed * 1.15 : 0;
              if (Math.abs(wx) > 0.05) sim.patrolDir = wx > 0 ? 1 : -1;
            } else if (Math.abs(dx) > 0.2) {
              sim.patrolDir = dx > 0 ? 1 : -1;
              desiredVx = sim.patrolDir * ai.moveSpeed * 1.15;
            }
          } else if (Math.abs(dx) > 0.2) {
            sim.patrolDir = dx > 0 ? 1 : -1;
            desiredVx = sim.patrolDir * ai.moveSpeed * 1.2;
          }
        }
      }
      if (!chasing) {
        const offsetFromOrigin = enemy.transform.position[0] - sim.spawnOrigin[0];
        if (offsetFromOrigin >= ai.patrolDistance) sim.patrolDir = -1;
        else if (offsetFromOrigin <= -ai.patrolDistance) sim.patrolDir = 1;
        desiredVx = sim.patrolDir * ai.moveSpeed;
      }
    }

    if (Math.abs(sim.knockbackVel[0]) > 0.05 || Math.abs(sim.knockbackVel[1]) > 0.05) {
      sim.velocity[1] = Math.max(sim.velocity[1], sim.knockbackVel[1]);
      sim.knockbackVel[1] = 0;
      sim.knockbackVel[0] *= Math.exp(-8 * dt);
    } else {
      sim.knockbackVel[0] = 0;
    }

    sim.velocity[0] = desiredVx + sim.knockbackVel[0];
    sim.velocity[2] = desiredVz;
    sim.velocity[1] += ai.gravity * dt;

    // Exclude player from enemy solid blockers so contact damage overlap succeeds
    const { solids } = collectSceneColliders(scene, enemy.id);
    const filteredSolids = player
      ? solids.filter((s) => s.entityId !== player.id)
      : solids;

    const result = moveAndSlide(
      scene,
      enemy,
      [sim.velocity[0] * dt, sim.velocity[1] * dt, sim.velocity[2] * dt],
      filteredSolids
    );
    enemy.transform.position = result.position;
    sim.grounded = result.grounded;
    if (result.grounded && sim.velocity[1] < 0) sim.velocity[1] = 0;
    if (result.hitWallX) sim.patrolDir = sim.patrolDir === 1 ? -1 : 1;

    const sprite = enemy.components.find(
      (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer' && c.enabled
    );
    if (sprite && ai.autoFlipX && desiredVx !== 0) {
      sprite.flipX = desiredVx < 0;
    }

    // Contact damage against Player
    if (player && ai.contactDamage > 0) {
      const enemyBox = getCharacterAabb(scene, enemy);
      const playerBox = getCharacterAabb(scene, player);
      if (aabbIntersects(enemyBox, playerBox)) {
        const kbDir =
          player.transform.position[0] >= enemy.transform.position[0] ? 1 : -1;
        this.applyDamage(project, player, ai.contactDamage, kbDir, ai.knockbackForce);
      }
    }
  }

  private stepProjectile(
    project: VoksaProject,
    scene: Scene,
    proj: EntityNode,
    comp: ProjectileComponent,
    dt: number
  ): void {
    const sim = this.getSimState(proj.id);
    sim.projectileAge += dt;
    if (sim.projectileAge >= comp.lifetime) {
      proj.visible = false;
      return;
    }

    proj.transform.position[0] += comp.direction[0] * comp.speed * dt;
    proj.transform.position[1] += comp.direction[1] * comp.speed * dt;
    proj.transform.position[2] += comp.direction[2] * comp.speed * dt;

    const projBox = {
      entityId: proj.id,
      minX: proj.transform.position[0] - 0.22,
      maxX: proj.transform.position[0] + 0.22,
      minY: proj.transform.position[1] - 0.22,
      maxY: proj.transform.position[1] + 0.22,
      minZ: proj.transform.position[2] - 0.4,
      maxZ: proj.transform.position[2] + 0.4,
      isTrigger: true,
      source: 'collider' as const,
    };

    // Hit opposing Health targets
    for (const target of Object.values(scene.entities)) {
      if (!target.visible || target.id === proj.id) continue;
      if (!target.components.some((c) => c.type === 'Health' && c.enabled)) continue;
      const targetIsPlayer = target.components.some(
        (c) => c.type === 'CharacterController' && c.enabled
      );
      if (comp.owner === 'player' && targetIsPlayer) continue;
      if (comp.owner === 'enemy' && !targetIsPlayer) continue;

      if (aabbIntersects(projBox, getCharacterAabb(scene, target))) {
        this.applyDamage(project, target, comp.damage, comp.direction[0] || 1, 4.0);
        if (comp.destroyOnHit) proj.visible = false;
        return;
      }
    }

    // Hit solid world tiles / walls
    if (comp.destroyOnHit) {
      const { solids } = collectSceneColliders(scene, proj.id);
      for (const s of solids) {
        const hitEnt = scene.entities[s.entityId];
        const isPlayerSolid = hitEnt?.components.some(
          (c) => c.type === 'CharacterController'
        );
        if (comp.owner === 'player' && isPlayerSolid) continue;
        if (aabbIntersects(projBox, s)) {
          proj.visible = false;
          return;
        }
      }
    }
  }

  private invokeScriptTrigger(
    project: VoksaProject,
    scene: Scene,
    entity: EntityNode,
    input: RuntimeInputState,
    hookName: 'onTriggerEnter' | 'onTriggerExit',
    otherId: string
  ): void {
    for (const comp of entity.components) {
      if (comp.type === 'Script' && comp.enabled) {
        const compiled = this.getOrCompileScript(comp);
        try {
          compiled[hookName]?.(
            this.makeScriptContext(project, scene, entity, input),
            otherId
          );
        } catch (err) {
          this.hooks.onLog?.(
            'error',
            `Script:${comp.scriptName}`,
            `${hookName} error: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    }
  }

  private stepMovingPlatform(
    entity: EntityNode,
    plat: MovingPlatformComponent,
    dt: number
  ): Vec3 {
    const wps = plat.waypoints;
    if (!Array.isArray(wps) || wps.length < 2) return [0, 0, 0];

    const sim = this.getSimState(entity.id);
    if (!sim.spawnOrigin) {
      sim.spawnOrigin = [...entity.transform.position];
      sim.platformWaypointIdx = 1;
      sim.platformDir = 1;
      sim.platformPauseMs = 0;
    }

    if (sim.platformPauseMs > 0) {
      sim.platformPauseMs = Math.max(0, sim.platformPauseMs - dt * 1000);
      return [0, 0, 0];
    }

    const idx = Math.max(0, Math.min(wps.length - 1, sim.platformWaypointIdx));
    const targetWp = wps[idx];
    const targetPos: Vec3 = [
      sim.spawnOrigin[0] + targetWp[0],
      sim.spawnOrigin[1] + targetWp[1],
      sim.spawnOrigin[2] + targetWp[2],
    ];

    const prev: Vec3 = [...entity.transform.position];
    const dx = targetPos[0] - prev[0];
    const dy = targetPos[1] - prev[1];
    const dz = targetPos[2] - prev[2];
    const dist = Math.hypot(dx, dy, dz);
    const maxStep = Math.max(0.05, plat.speed || 2) * dt;

    if (dist <= maxStep) {
      entity.transform.position = [...targetPos];
      sim.platformPauseMs = Math.max(0, plat.pauseMs || 0);
      if (plat.mode === 'loop') {
        sim.platformWaypointIdx = (idx + 1) % wps.length;
      } else {
        let nextIdx = idx + sim.platformDir;
        if (nextIdx >= wps.length) {
          sim.platformDir = -1;
          nextIdx = Math.max(0, wps.length - 2);
        } else if (nextIdx < 0) {
          sim.platformDir = 1;
          nextIdx = Math.min(wps.length - 1, 1);
        }
        sim.platformWaypointIdx = nextIdx;
      }
    } else {
      const k = maxStep / dist;
      entity.transform.position = [
        prev[0] + dx * k,
        prev[1] + dy * k,
        prev[2] + dz * k,
      ];
    }

    return [
      entity.transform.position[0] - prev[0],
      entity.transform.position[1] - prev[1],
      entity.transform.position[2] - prev[2],
    ];
  }

  private stepCharacterController(
    project: VoksaProject,
    scene: Scene,
    entity: EntityNode,
    ctrl: CharacterControllerComponent,
    input: RuntimeInputState,
    dt: number
  ): void {
    const sim = this.getSimState(entity.id);
    if (this.activeCutscene?.lockInput) {
      return;
    }
    const inputMap = resolveInputMap(project.settings.inputMap);
    const left = isActionDown(input.keysDown, inputMap, 'moveLeft');
    const right = isActionDown(input.keysDown, inputMap, 'moveRight');
    const up = isActionDown(input.keysDown, inputMap, 'moveUp');
    const down = isActionDown(input.keysDown, inputMap, 'moveDown');
    const jumpPressed =
      wasActionPressed(input.keysPressedThisFrame, inputMap, 'jump') ||
      (ctrl.mode === 'platformer' &&
        wasActionPressed(input.keysPressedThisFrame, inputMap, 'moveUp'));
    const jumpHeld =
      isActionDown(input.keysDown, inputMap, 'jump') ||
      (ctrl.mode === 'platformer' && isActionDown(input.keysDown, inputMap, 'moveUp'));
    const dashPressed = wasActionPressed(input.keysPressedThisFrame, inputMap, 'dash');
    const attackPressed = wasActionPressed(input.keysPressedThisFrame, inputMap, 'attack');
    const firePressed = wasActionPressed(input.keysPressedThisFrame, inputMap, 'fire');

    if (sim.dashCooldownMs > 0) {
      sim.dashCooldownMs = Math.max(0, sim.dashCooldownMs - dt * 1000);
    }
    if (sim.dashTimerMs > 0) {
      sim.dashTimerMs = Math.max(0, sim.dashTimerMs - dt * 1000);
    }

    const moveX = (right ? 1 : 0) - (left ? 1 : 0);
    const moveYOrZ = (down ? 1 : 0) - (up ? 1 : 0);

    if (
      ctrl.dashEnabled !== false &&
      dashPressed &&
      sim.dashCooldownMs <= 0 &&
      sim.dashTimerMs <= 0
    ) {
      const dur = Math.max(60, ctrl.dashDurationMs ?? 150);
      sim.dashTimerMs = dur;
      sim.dashCooldownMs = Math.max(dur + 80, ctrl.dashCooldownMs ?? 650);
      sim.invincibilityMs = Math.max(sim.invincibilityMs, dur + 40);
      if (ctrl.mode === 'platformer') {
        const dx = moveX !== 0 ? Math.sign(moveX) : sim.facingDir === 'left' ? -1 : 1;
        sim.dashDir = [dx, 0, 0];
      } else if (ctrl.mode === 'topdown') {
        let dx = moveX;
        let dy = -moveYOrZ;
        const len = Math.hypot(dx, dy);
        if (len > 0.01) {
          dx /= len;
          dy /= len;
        } else {
          dx = sim.facingDir === 'left' ? -1 : sim.facingDir === 'right' ? 1 : 0;
          dy = sim.facingDir === 'up' ? 1 : sim.facingDir === 'down' ? -1 : 0;
        }
        sim.dashDir = scene.cameraMode === '2D' ? [dx, dy, 0] : [dx, 0, -dy];
      } else {
        let dx = moveX;
        let dz = moveYOrZ;
        const len = Math.hypot(dx, dz);
        if (len > 0.01) {
          dx /= len;
          dz /= len;
        } else {
          dx = sim.facingDir === 'left' ? -1 : 1;
          dz = 0;
        }
        sim.dashDir = [dx, 0, dz];
      }
      this.hooks.onPlayRetroSfx?.('jump');
      this.hooks.onSpawnParticleBurst?.(entity.id, 10, 'arcane');
    }

    if (attackPressed && sim.attackTimerMs <= 0) {
      sim.attackTimerMs = Math.max(80, ctrl.attackDurationMs || 280);
      this.hooks.onPlayRetroSfx?.('attack');
      this.hooks.onSpawnParticleBurst?.(entity.id, 12, 'embers');
      this.performMeleeHitCheck(project, scene, entity, ctrl, sim);
    }
    if (firePressed && ctrl.projectilePrefabId) {
      const dirX = sim.facingDir === 'left' ? -1 : 1;
      this.spawnPrefab(
        project,
        ctrl.projectilePrefabId,
        [
          entity.transform.position[0] + dirX * 0.65,
          entity.transform.position[1] + 0.55,
          entity.transform.position[2],
        ],
        { direction: [dirX, 0, 0], owner: 'player' }
      );
      this.hooks.onPlayRetroSfx?.('attack');
    }
    if (sim.attackTimerMs > 0) {
      sim.attackTimerMs = Math.max(0, sim.attackTimerMs - dt * 1000);
    }

    // Apply decaying knockback velocity
    if (Math.abs(sim.knockbackVel[0]) > 0.05 || Math.abs(sim.knockbackVel[1]) > 0.05) {
      sim.velocity[1] = Math.max(sim.velocity[1], sim.knockbackVel[1]);
      sim.knockbackVel[1] = 0;
      sim.knockbackVel[0] *= Math.exp(-9 * dt);
    } else {
      sim.knockbackVel[0] = 0;
    }

    const { solids: rawSolids, triggers: rawTriggers } = collectSceneColliders(
      scene,
      entity.id
    );
    // Do not treat EnemyAI hurtboxes as solid platforms so contact damage + knockback fires cleanly
    const solids = rawSolids.filter(
      (s) => !scene.entities[s.entityId]?.components.some((c) => c.type === 'EnemyAI' && c.enabled)
    );

    // Phase 18: Check interactive tile zones (Ladder / Water / Lava Hazard)
    const charBoxNow = getCharacterAabb(scene, entity);
    let inWater = false;
    let onLadder = false;
    let hazardTileDamage = 0;
    for (const tr of rawTriggers) {
      if (tr.source !== 'tilemap' || !aabbIntersects(charBoxNow, tr)) continue;
      if (tr.tileBehavior === 'water') inWater = true;
      else if (tr.tileBehavior === 'ladder') onLadder = true;
      else if (tr.tileBehavior === 'hazard') {
        hazardTileDamage = Math.max(hazardTileDamage, tr.tileDamage ?? 15);
      }
    }
    if (hazardTileDamage > 0) {
      this.applyDamage(project, entity, hazardTileDamage, 0, 3.2);
    }

    // Phase 21: Pushable Physics Crates (push dynamic pushable RigidBody when walking into it)
    if (moveX !== 0 || (ctrl.mode !== 'platformer' && moveYOrZ !== 0)) {
      const pushDistX = moveX !== 0 ? Math.sign(moveX) * ctrl.moveSpeed * 0.65 * dt : 0;
      const pushDistZ =
        ctrl.mode !== 'platformer' && moveYOrZ !== 0
          ? Math.sign(moveYOrZ) * ctrl.moveSpeed * 0.65 * dt
          : 0;
      const probeBox = {
        ...charBoxNow,
        minX: charBoxNow.minX + Math.min(0, pushDistX) - (moveX < 0 ? 0.08 : 0),
        maxX: charBoxNow.maxX + Math.max(0, pushDistX) + (moveX > 0 ? 0.08 : 0),
        minZ: charBoxNow.minZ + Math.min(0, pushDistZ) - (moveYOrZ < 0 ? 0.08 : 0),
        maxZ: charBoxNow.maxZ + Math.max(0, pushDistZ) + (moveYOrZ > 0 ? 0.08 : 0),
      };
      for (const s of solids) {
        if (s.source !== 'collider' || !aabbIntersects(probeBox, s)) continue;
        const crate = scene.entities[s.entityId];
        if (!crate) continue;
        const crateRb = crate.components.find(
          (c): c is RigidBodyComponent =>
            c.type === 'RigidBody' && c.enabled && Boolean(c.pushable)
        );
        if (!crateRb) continue;
        const crateSolids = collectSceneColliders(scene, crate.id).solids.filter(
          (cs) => cs.entityId !== entity.id
        );
        const crateRes = moveAndSlide(
          scene,
          crate,
          [pushDistX, 0, crateRb.lockZ ? 0 : pushDistZ],
          crateSolids
        );
        crate.transform.position = crateRes.position;
      }
    }

    let moving = false;
    const coyoteMax = Math.max(0, ctrl.coyoteTimeMs ?? 120);
    const bufferMax = Math.max(0, ctrl.jumpBufferMs ?? 120);
    const dashSpeed = Math.max(ctrl.moveSpeed, ctrl.dashSpeed ?? 13.5);
    const isDashing = sim.dashTimerMs > 0;

    if (ctrl.mode === 'platformer') {
      const targetSpeedX = moveX * ctrl.moveSpeed * (inWater ? 0.72 : 1);
      if (isDashing) {
        sim.velocity[0] = sim.dashDir[0] * dashSpeed;
      } else if (sim.onIce && sim.grounded) {
        // Glacier Ice: low-friction momentum slide!
        const slipLerp = 1 - Math.exp(-2.8 * dt);
        sim.velocity[0] =
          sim.velocity[0] + (targetSpeedX - sim.velocity[0]) * slipLerp + sim.knockbackVel[0] * dt * 4;
      } else {
        sim.velocity[0] = targetSpeedX + sim.knockbackVel[0];
      }
      sim.velocity[2] = 0;
      moving = moveX !== 0 || isDashing || (onLadder && moveYOrZ !== 0);

      const dropThrough =
        !isDashing &&
        !onLadder &&
        down &&
        input.keysPressedThisFrame.has('Space') &&
        sim.grounded;

      if (isDashing) {
        sim.velocity[1] = 0;
      } else if (onLadder) {
        // Iron Ladder: zero gravity, W/S climb up/down, Space jumps off
        const climbInput = (up ? 1 : 0) - (down ? 1 : 0);
        sim.velocity[1] = climbInput * ctrl.moveSpeed * 0.75;
        if (wasActionPressed(input.keysPressedThisFrame, inputMap, 'jump')) {
          sim.velocity[1] = ctrl.jumpForce * 0.9;
          this.hooks.onPlayRetroSfx?.('jump');
        }
      } else if (inWater) {
        // Crystal Water: low gravity & repeatable swim kicks
        if (jumpPressed) {
          sim.velocity[1] = Math.max(sim.velocity[1], ctrl.jumpForce * 0.62);
          this.hooks.onPlayRetroSfx?.('jump');
          this.hooks.onSpawnParticleBurst?.(entity.id, 6, 'arcane');
        }
        sim.velocity[1] = Math.max(-3.6, sim.velocity[1] + ctrl.gravity * 0.35 * dt);
      } else if (dropThrough) {
        sim.velocity[1] = -2.2;
        sim.grounded = false;
        sim.groundEntityId = null;
        sim.coyoteTimerMs = 0;
        sim.jumpBufferMs = 0;
      } else {
        if (sim.grounded) sim.coyoteTimerMs = coyoteMax;
        else sim.coyoteTimerMs = Math.max(0, sim.coyoteTimerMs - dt * 1000);

        if (jumpPressed) sim.jumpBufferMs = bufferMax;
        else sim.jumpBufferMs = Math.max(0, sim.jumpBufferMs - dt * 1000);

        if (sim.jumpBufferMs > 0 && sim.coyoteTimerMs > 0) {
          sim.velocity[1] = ctrl.jumpForce;
          sim.grounded = false;
          sim.groundEntityId = null;
          sim.coyoteTimerMs = 0;
          sim.jumpBufferMs = 0;
          this.hooks.onPlayRetroSfx?.('jump');
          this.hooks.onSpawnParticleBurst?.(entity.id, 10, 'dust');
        } else if (!jumpHeld && sim.wasJumpHeld && sim.velocity[1] > 1.5) {
          // Variable Jump Height: releasing jump early trims upward velocity
          const cut = Math.max(0.15, Math.min(1, ctrl.variableJumpCut ?? 0.5));
          sim.velocity[1] *= cut;
        }
      }

      if (!isDashing && !onLadder && !inWater) {
        sim.velocity[1] += ctrl.gravity * dt;
      }

      const result = moveAndSlide(
        scene,
        entity,
        [sim.velocity[0] * dt, sim.velocity[1] * dt, 0],
        solids,
        { dropThroughOneWay: dropThrough }
      );
      entity.transform.position = result.position;
      sim.grounded = result.grounded;
      sim.groundEntityId = result.groundEntityId;
      sim.onIce = result.grounded && result.groundTileBehavior === 'ice';
      if (result.grounded && result.groundTileBehavior === 'bounce') {
        sim.velocity[1] = result.groundTileBounce ?? 13.5;
        sim.grounded = false;
        this.hooks.onPlayRetroSfx?.('jump');
        this.hooks.onSpawnParticleBurst?.(entity.id, 14, 'arcane');
      } else if (result.grounded && sim.velocity[1] < 0) {
        sim.velocity[1] = 0;
      }
      if (result.grounded && result.groundTileBehavior === 'hazard') {
        this.applyDamage(project, entity, result.groundTileDamage ?? 15, 0, 3.2);
      }
      if (result.hitCeiling && sim.velocity[1] > 0) sim.velocity[1] = 0;
    } else if (ctrl.mode === 'topdown') {
      let ix = moveX;
      let iy = -moveYOrZ; // W = +Y in 2D, or -Z in 2.5D/3D
      const len = Math.hypot(ix, iy);
      if (len > 1) {
        ix /= len;
        iy /= len;
      }
      moving = len > 0.01 || isDashing;

      const delta: Vec3 = isDashing
        ? [
            sim.dashDir[0] * dashSpeed * dt,
            sim.dashDir[1] * dashSpeed * dt,
            sim.dashDir[2] * dashSpeed * dt,
          ]
        : scene.cameraMode === '2D'
          ? [ix * ctrl.moveSpeed * dt, iy * ctrl.moveSpeed * dt, 0]
          : [ix * ctrl.moveSpeed * dt, 0, -iy * ctrl.moveSpeed * dt];

      const result = moveAndSlide(scene, entity, delta, solids);
      entity.transform.position = result.position;
      sim.grounded = true;

      if (Math.abs(iy) > Math.abs(ix)) {
        sim.facingDir = iy > 0 ? 'up' : 'down';
      } else if (ix !== 0) {
        sim.facingDir = ix > 0 ? 'right' : 'left';
      }
    } else {
      // thirdperson3d: XZ movement + Space jump + Dash + gravity
      let ix = moveX;
      let iz = moveYOrZ;
      const len = Math.hypot(ix, iz);
      if (len > 1) {
        ix /= len;
        iz /= len;
      }
      moving = len > 0.01 || isDashing;
      sim.velocity[0] = isDashing ? sim.dashDir[0] * dashSpeed : ix * ctrl.moveSpeed;
      sim.velocity[2] = isDashing ? sim.dashDir[2] * dashSpeed : iz * ctrl.moveSpeed;

      if (sim.grounded) sim.coyoteTimerMs = coyoteMax;
      else sim.coyoteTimerMs = Math.max(0, sim.coyoteTimerMs - dt * 1000);
      if (jumpPressed) sim.jumpBufferMs = bufferMax;
      else sim.jumpBufferMs = Math.max(0, sim.jumpBufferMs - dt * 1000);

      if (!isDashing && sim.jumpBufferMs > 0 && sim.coyoteTimerMs > 0) {
        sim.velocity[1] = ctrl.jumpForce;
        sim.grounded = false;
        sim.coyoteTimerMs = 0;
        sim.jumpBufferMs = 0;
        this.hooks.onPlayRetroSfx?.('jump');
        this.hooks.onSpawnParticleBurst?.(entity.id, 10, 'dust');
      } else if (!jumpHeld && sim.wasJumpHeld && sim.velocity[1] > 1.5) {
        const cut = Math.max(0.15, Math.min(1, ctrl.variableJumpCut ?? 0.5));
        sim.velocity[1] *= cut;
      }

      if (!isDashing) {
        sim.velocity[1] += ctrl.gravity * dt;
      } else {
        sim.velocity[1] = 0;
      }

      const result = moveAndSlide(
        scene,
        entity,
        [sim.velocity[0] * dt, sim.velocity[1] * dt, sim.velocity[2] * dt],
        solids
      );
      entity.transform.position = result.position;
      sim.grounded = result.grounded;
      sim.groundEntityId = result.groundEntityId;
      if (result.grounded && sim.velocity[1] < 0) sim.velocity[1] = 0;
      if (result.hitCeiling && sim.velocity[1] > 0) sim.velocity[1] = 0;
    }

    sim.wasJumpHeld = jumpHeld;

    if (moveX > 0) sim.facingDir = 'right';
    else if (moveX < 0) sim.facingDir = 'left';

    // Auto-bind Voksa Pixel animation tags & flipX on SpriteRenderer
    const hasAnimator = entity.components.some(
      (c) => c.type === 'Animator' && c.enabled
    );
    const sprite = entity.components.find(
      (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer' && c.enabled
    );
    if (sprite) {
      if (ctrl.autoFlipX && moveX !== 0) {
        sprite.flipX = moveX < 0;
      }

      if (!hasAnimator) {
        let desiredTags: string[];
        if (sim.attackTimerMs > 0) {
          desiredTags = [ctrl.attackTag, ctrl.walkTag, ctrl.idleTag];
        } else if (ctrl.mode !== 'topdown' && !sim.grounded) {
          desiredTags = [ctrl.jumpTag, ctrl.walkTag, ctrl.idleTag];
        } else if (ctrl.mode === 'topdown') {
          const dirSuffix =
            sim.facingDir === 'up'
              ? 'up'
              : sim.facingDir === 'down'
                ? 'down'
                : 'side';
          desiredTags = moving
            ? [`walk_${dirSuffix}`, ctrl.walkTag, ctrl.idleTag]
            : [`idle_${dirSuffix}`, ctrl.idleTag, ctrl.walkTag];
        } else {
          desiredTags = moving
            ? [ctrl.walkTag, ctrl.idleTag]
            : [ctrl.idleTag, ctrl.walkTag];
        }

        const nextTag = pickAvailableTag(project, sprite, desiredTags);
        if (nextTag && sprite.activeTag !== nextTag) {
          sprite.activeTag = nextTag;
        }
      }
      sprite.playing = true;
    }
  }

  private stepPressurePlates(project: VoksaProject, scene: Scene): void {
    const entities = Object.values(scene.entities);
    const weightActors = entities.filter(
      (e) =>
        e.visible &&
        e.components.some(
          (c) =>
            c.enabled &&
            (c.type === 'CharacterController' ||
              (c.type === 'RigidBody' && Boolean(c.pushable)))
        )
    );

    for (const plateEnt of entities) {
      if (!plateEnt.visible) continue;
      const plate = plateEnt.components.find(
        (c): c is PressurePlateComponent => c.type === 'PressurePlate' && c.enabled
      );
      if (!plate) continue;

      const [px, py, pz] = plateEnt.transform.position;
      const plateBox = {
        entityId: plateEnt.id,
        minX: px - 0.65,
        maxX: px + 0.65,
        minY: py - 0.35,
        maxY: py + 0.65,
        minZ: pz - 0.65,
        maxZ: pz + 0.65,
        isTrigger: true,
        source: 'collider' as const,
      };

      const isNowPressed = weightActors.some(
        (actor) => actor.id !== plateEnt.id && aabbIntersects(getCharacterAabb(scene, actor), plateBox)
      );

      const wasPressed = Boolean(plate.pressed);
      if (isNowPressed && !wasPressed) {
        plate.pressed = true;
        this.hooks.onPlayRetroSfx?.('checkpoint');
        this.hooks.onSpawnParticleBurst?.(plateEnt.id, 12, 'arcane');
        const target =
          scene.entities[plate.targetEntityId] ??
          entities.find(
            (e) => e.name.toLowerCase() === (plate.targetEntityId || '').toLowerCase()
          );
        if (plate.action === 'hideTarget' && target) target.visible = false;
        else if (plate.action === 'showTarget' && target) target.visible = true;
        else if (plate.action === 'toggleLight' && target) {
          const l = target.components.find((c): c is LightComponent => c.type === 'Light');
          if (l) l.intensity = l.intensity > 0.5 ? 0 : 2.6;
        } else if (plate.action === 'addScore') {
          this.ensureHud(project).scoreValue += parseFloat(plate.actionValue || '50') || 50;
          this.hooks.onPlayRetroSfx?.('coin');
        } else if (plate.action === 'playCutscene') {
          this.startCutscene(project, plate.actionValue || plate.targetEntityId || '');
        }
      } else if (!isNowPressed && wasPressed && !plate.stayPressed) {
        plate.pressed = false;
        const target =
          scene.entities[plate.targetEntityId] ??
          entities.find(
            (e) => e.name.toLowerCase() === (plate.targetEntityId || '').toLowerCase()
          );
        if (plate.action === 'hideTarget' && target) target.visible = true;
        else if (plate.action === 'showTarget' && target) target.visible = false;
      }
    }
  }

  private stepActiveCutscene(
    project: VoksaProject,
    scene: Scene,
    dt: number
  ): boolean {
    if (!this.activeCutscene) return false;
    const ent = scene.entities[this.activeCutscene.entityId];
    const cs = ent?.components.find(
      (c): c is CutsceneSequencerComponent =>
        c.id === this.activeCutscene?.compId && c.type === 'CutsceneSequencer'
    );
    if (!cs || this.activeCutscene.stepIdx >= cs.steps.length) {
      this.activeCutscene = null;
      return false;
    }

    const step = cs.steps[this.activeCutscene.stepIdx];
    const dur = Math.max(0.05, step.durationSec || 0.5);
    let panning = false;

    if (!this.activeCutscene.stepInit) {
      this.activeCutscene.stepInit = true;
      this.activeCutscene.stepElapsed = 0;
      if (step.kind === 'banner') {
        this.ensureHud(project).bannerText = step.value;
      } else if (step.kind === 'shake') {
        const [iR, dR] = (step.value || '0.3,240').split(',');
        this.triggerCameraShake(parseFloat(iR) || 0.3, parseFloat(dR) || 240);
      } else if (step.kind === 'sfx') {
        this.hooks.onPlayRetroSfx?.((step.value.trim() || 'checkpoint') as RetroSfxName);
      } else if (step.kind === 'fade') {
        this.sceneFadeTimerMs = Math.max(250, dur * 1000);
      } else if (step.kind === 'dialogue' && step.value.trim()) {
        this.startDialogue(project, step.value.trim());
      } else if (step.kind === 'camera_pan') {
        const camEnt = Object.values(scene.entities).find((e) =>
          e.components.some((c) => c.type === 'Camera' && c.enabled && c.isMain)
        );
        this.activeCutscene.panStart = camEnt ? [...camEnt.transform.position] : null;
      }
    }

    if (step.kind === 'dialogue') {
      if (this.activeDialogue) return false;
      this.activeCutscene.stepIdx += 1;
      this.activeCutscene.stepInit = false;
      if (this.activeCutscene.stepIdx >= cs.steps.length) {
        this.activeCutscene = null;
      }
      return false;
    }

    this.activeCutscene.stepElapsed += dt;
    if (step.kind === 'camera_pan') {
      panning = true;
      const camEnt = Object.values(scene.entities).find((e) =>
        e.components.some((c) => c.type === 'Camera' && c.enabled && c.isMain)
      );
      if (camEnt && this.activeCutscene.panStart) {
        const targetPos = parseVec3String(step.value, camEnt.transform.position);
        const t = Math.min(1, this.activeCutscene.stepElapsed / dur);
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        camEnt.transform.position = [
          this.activeCutscene.panStart[0] + (targetPos[0] - this.activeCutscene.panStart[0]) * e,
          this.activeCutscene.panStart[1] + (targetPos[1] - this.activeCutscene.panStart[1]) * e,
          this.activeCutscene.panStart[2] + (targetPos[2] - this.activeCutscene.panStart[2]) * e,
        ];
      }
    }

    if (this.activeCutscene.stepElapsed >= dur) {
      this.activeCutscene.stepIdx += 1;
      this.activeCutscene.stepInit = false;
      this.activeCutscene.panStart = null;
      if (this.activeCutscene.stepIdx >= cs.steps.length) {
        this.activeCutscene = null;
      }
    }
    return panning;
  }

  private stepPathFollower(
    entity: EntityNode,
    pathComp: PathFollowerComponent,
    dt: number
  ): Vec3 {
    const sim = this.getSimState(entity.id);
    if (!sim.pathOrigin) {
      sim.pathOrigin = [...entity.transform.position];
      sim.pathProgress = 0;
      sim.pathDir = 1;
    }

    const closed = pathComp.mode === 'loop';
    const totalLen = computePathLength(pathComp.points, pathComp.curve, closed);
    const stepT = (Math.max(0.05, pathComp.speed || 2) * dt) / totalLen;

    if (pathComp.mode === 'loop') {
      sim.pathProgress = (sim.pathProgress + stepT) % 1;
    } else if (pathComp.mode === 'pingpong') {
      sim.pathProgress += stepT * sim.pathDir;
      if (sim.pathProgress >= 1) {
        sim.pathProgress = 1;
        sim.pathDir = -1;
      } else if (sim.pathProgress <= 0) {
        sim.pathProgress = 0;
        sim.pathDir = 1;
      }
    } else {
      sim.pathProgress = Math.min(1, sim.pathProgress + stepT);
    }

    const sampled = samplePathPoint(
      pathComp.points,
      sim.pathProgress,
      pathComp.curve,
      closed
    );
    const ox = pathComp.relativeToStart ? sim.pathOrigin[0] : 0;
    const oy = pathComp.relativeToStart ? sim.pathOrigin[1] : 0;
    const oz = pathComp.relativeToStart ? sim.pathOrigin[2] : 0;
    const prev = [...entity.transform.position] as Vec3;
    const nextPos: Vec3 = [
      ox + sampled.position[0],
      oy + sampled.position[1],
      oz + sampled.position[2],
    ];
    entity.transform.position = nextPos;

    if (pathComp.orientToPath) {
      const yawDeg =
        (Math.atan2(sampled.tangent[0], sampled.tangent[2] || 0.0001) * 180) /
        Math.PI;
      entity.transform.rotation[1] = yawDeg;
    }

    return [nextPos[0] - prev[0], nextPos[1] - prev[1], nextPos[2] - prev[2]];
  }

  private stepCameraFollow(scene: Scene, dt: number): void {
    // Advance camera shake decay timer
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeRemainingMs > 0 && this.shakeDurationMs > 0) {
      this.shakeRemainingMs = Math.max(0, this.shakeRemainingMs - dt * 1000);
      this.shakePhase += dt * 52;
      const decay = this.shakeRemainingMs / this.shakeDurationMs;
      const amp = this.shakeIntensity * decay * decay;
      shakeX = Math.sin(this.shakePhase * 1.7) * amp;
      shakeY = Math.cos(this.shakePhase * 2.3) * amp * 0.75;
    }

    for (const entity of Object.values(scene.entities)) {
      if (!entity.visible) continue;
      const cam = entity.components.find(
        (c): c is CameraComponent =>
          c.type === 'Camera' && c.enabled && (Boolean(c.followTargetId) || c.isMain)
      );
      if (!cam) continue;

      // Strip previous frame shake before computing base follow position
      const baseX = entity.transform.position[0] - this.lastCameraShakeOffset[0];
      const baseY = entity.transform.position[1] - this.lastCameraShakeOffset[1];
      let nextX = baseX;
      let nextY = baseY;
      let nextZ = entity.transform.position[2];

      if (cam.followTargetId) {
        const target = scene.entities[cam.followTargetId];
        if (target) {
          const offset = cam.followOffset ?? [0, 3.2, 7.5];
          const targetSim = this.simStates.get(target.id);
          const lookDist = cam.lookaheadX ?? 0;
          const desiredLook =
            lookDist > 0 && targetSim
              ? (targetSim.facingDir === 'left' ? -1 : 1) * lookDist
              : 0;
          this.cameraLookaheadX +=
            (desiredLook - this.cameraLookaheadX) * (1 - Math.exp(-5 * dt));

          let desiredX = target.transform.position[0] + offset[0] + this.cameraLookaheadX;
          let desiredY = target.transform.position[1] + offset[1];
          const desiredZ = target.transform.position[2] + offset[2];

          // Cinemachine / Camera2D Deadzone
          const dzX = Math.max(0, cam.deadzone?.[0] ?? 0);
          const dzY = Math.max(0, cam.deadzone?.[1] ?? 0);
          if (dzX > 0) {
            const diffX = desiredX - baseX;
            if (Math.abs(diffX) <= dzX) desiredX = baseX;
            else desiredX = baseX + (diffX - Math.sign(diffX) * dzX);
          }
          if (dzY > 0) {
            const diffY = desiredY - baseY;
            if (Math.abs(diffY) <= dzY) desiredY = baseY;
            else desiredY = baseY + (diffY - Math.sign(diffY) * dzY);
          }

          if (cam.useBounds && cam.boundsMin && cam.boundsMax) {
            desiredX = Math.max(cam.boundsMin[0], Math.min(cam.boundsMax[0], desiredX));
            desiredY = Math.max(cam.boundsMin[1], Math.min(cam.boundsMax[1], desiredY));
          }

          const smooth = Math.max(0.5, cam.followSmoothing ?? 7);
          const t = 1 - Math.exp(-smooth * dt);
          nextX = baseX + (desiredX - baseX) * t;
          nextY = baseY + (desiredY - baseY) * t;
          nextZ = entity.transform.position[2] + (desiredZ - entity.transform.position[2]) * t;
        }
      }

      entity.transform.position[0] = nextX + shakeX;
      entity.transform.position[1] = nextY + shakeY;
      entity.transform.position[2] = nextZ;
    }

    this.lastCameraShakeOffset = [shakeX, shakeY];
  }
}

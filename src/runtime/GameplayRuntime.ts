import { getActiveScene } from '../engine/commandDispatcher';
import type {
  CameraComponent,
  CharacterControllerComponent,
  EventGraphComponent,
  LightComponent,
  RigidBodyComponent,
  ScriptComponent,
  SpriteRendererComponent,
  VisualEventRule,
} from '../types/components';
import type { EntityNode, Scene, Vec3, VoksaProject } from '../types/project';
import {
  aabbIntersects,
  collectSceneColliders,
  getCharacterAabb,
  moveAndSlide,
} from './PhysicsSystem';
import {
  compileUserScript,
  type CompiledScriptHooks,
  type RuntimeInputState,
  type ScriptRuntimeContext,
} from './ScriptRunner';

interface EntitySimState {
  velocity: Vec3;
  grounded: boolean;
  coyoteTimerMs: number;
  jumpBufferMs: number;
  attackTimerMs: number;
  facingDir: 'left' | 'right' | 'up' | 'down';
  activeTriggers: Set<string>;
}

export interface GameplayRuntimeHooks {
  onLog?: (level: 'info' | 'warn' | 'error', source: string, message: string) => void;
  onPlayAudio?: (assetId: string, volume: number, loop: boolean) => void;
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
  private hooks: GameplayRuntimeHooks;

  constructor(hooks: GameplayRuntimeHooks = {}) {
    this.hooks = hooks;
  }

  reset(): void {
    this.simStates.clear();
    this.compiledScripts.clear();
    this.started = false;
  }

  private getSimState(entityId: string): EntitySimState {
    let state = this.simStates.get(entityId);
    if (!state) {
      state = {
        velocity: [0, 0, 0],
        grounded: false,
        coyoteTimerMs: 0,
        jumpBufferMs: 0,
        attackTimerMs: 0,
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
    return {
      entity,
      scene,
      input: {
        isDown: (code) => input.keysDown.has(code),
        wasPressed: (code) => input.keysPressedThisFrame.has(code),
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
      case 'PLAY_AUDIO': {
        const audioComp = target.components.find((c) => c.type === 'AudioSource');
        if (audioComp && audioComp.assetId) {
          this.hooks.onPlayAudio?.(
            audioComp.assetId,
            audioComp.volume,
            audioComp.loop
          );
        } else if (rule.actionValue && project.assets[rule.actionValue]) {
          this.hooks.onPlayAudio?.(rule.actionValue, 0.8, false);
        }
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
    }
  }

  step(project: VoksaProject, input: RuntimeInputState, dt: number): void {
    const scene = getActiveScene(project);
    const entities = Object.values(scene.entities);

    // 1. One-time onStart hooks
    if (!this.started) {
      this.started = true;
      for (const entity of entities) {
        if (!entity.visible) continue;
        this.fireEventRules(project, scene, entity, 'onStart');
        for (const comp of entity.components) {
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
    }

    // 2. Character Controllers & RigidBodies
    for (const entity of entities) {
      if (!entity.visible) continue;

      const controller = entity.components.find(
        (c): c is CharacterControllerComponent =>
          c.type === 'CharacterController' && c.enabled
      );

      if (controller) {
        this.stepCharacterController(project, scene, entity, controller, input, dt);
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
        const { solids } = collectSceneColliders(scene, entity.id);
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

    // 3. Trigger Volume Detection (Enter / Exit)
    const { triggers } = collectSceneColliders(scene);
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
            if (!sim.activeTriggers.has(trig.entityId)) {
              const triggerEntity = scene.entities[trig.entityId];
              this.fireEventRules(project, scene, actor, 'onTriggerEnter', trig.entityId);
              if (triggerEntity) {
                this.fireEventRules(project, scene, triggerEntity, 'onTriggerEnter', actor.id);
              }
              this.invokeScriptTrigger(project, scene, actor, input, 'onTriggerEnter', trig.entityId);
              if (triggerEntity) {
                this.invokeScriptTrigger(project, scene, triggerEntity, input, 'onTriggerEnter', actor.id);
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

    // 5. Camera Follow & Bounds
    this.stepCameraFollow(scene, dt);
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

  private stepCharacterController(
    project: VoksaProject,
    scene: Scene,
    entity: EntityNode,
    ctrl: CharacterControllerComponent,
    input: RuntimeInputState,
    dt: number
  ): void {
    const sim = this.getSimState(entity.id);
    const left = input.keysDown.has('KeyA') || input.keysDown.has('ArrowLeft');
    const right = input.keysDown.has('KeyD') || input.keysDown.has('ArrowRight');
    const up = input.keysDown.has('KeyW') || input.keysDown.has('ArrowUp');
    const down = input.keysDown.has('KeyS') || input.keysDown.has('ArrowDown');
    const jumpPressed =
      input.keysPressedThisFrame.has('Space') ||
      (ctrl.mode === 'platformer' &&
        (input.keysPressedThisFrame.has('KeyW') ||
          input.keysPressedThisFrame.has('ArrowUp')));
    const attackPressed =
      input.keysPressedThisFrame.has('KeyJ') ||
      input.keysPressedThisFrame.has('KeyK') ||
      input.keysPressedThisFrame.has('Enter');

    if (attackPressed && sim.attackTimerMs <= 0) {
      sim.attackTimerMs = Math.max(80, ctrl.attackDurationMs || 280);
    }
    if (sim.attackTimerMs > 0) {
      sim.attackTimerMs = Math.max(0, sim.attackTimerMs - dt * 1000);
    }

    const moveX = (right ? 1 : 0) - (left ? 1 : 0);
    const moveYOrZ = (down ? 1 : 0) - (up ? 1 : 0);

    const { solids } = collectSceneColliders(scene, entity.id);
    let moving = false;

    if (ctrl.mode === 'platformer') {
      sim.velocity[0] = moveX * ctrl.moveSpeed;
      sim.velocity[2] = 0;
      moving = moveX !== 0;

      if (sim.grounded) sim.coyoteTimerMs = 110;
      else sim.coyoteTimerMs = Math.max(0, sim.coyoteTimerMs - dt * 1000);

      if (jumpPressed) sim.jumpBufferMs = 120;
      else sim.jumpBufferMs = Math.max(0, sim.jumpBufferMs - dt * 1000);

      if (sim.jumpBufferMs > 0 && sim.coyoteTimerMs > 0) {
        sim.velocity[1] = ctrl.jumpForce;
        sim.grounded = false;
        sim.coyoteTimerMs = 0;
        sim.jumpBufferMs = 0;
      }

      sim.velocity[1] += ctrl.gravity * dt;

      const result = moveAndSlide(
        scene,
        entity,
        [sim.velocity[0] * dt, sim.velocity[1] * dt, 0],
        solids
      );
      entity.transform.position = result.position;
      sim.grounded = result.grounded;
      if (result.grounded && sim.velocity[1] < 0) sim.velocity[1] = 0;
      if (result.hitCeiling && sim.velocity[1] > 0) sim.velocity[1] = 0;
    } else if (ctrl.mode === 'topdown') {
      let ix = moveX;
      let iy = -moveYOrZ; // W = +Y in 2D, or -Z in 2.5D/3D
      const len = Math.hypot(ix, iy);
      if (len > 1) {
        ix /= len;
        iy /= len;
      }
      moving = len > 0.01;

      const delta: Vec3 =
        scene.cameraMode === '2D'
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
      // thirdperson3d: XZ movement + Space jump + gravity
      let ix = moveX;
      let iz = moveYOrZ;
      const len = Math.hypot(ix, iz);
      if (len > 1) {
        ix /= len;
        iz /= len;
      }
      moving = len > 0.01;
      sim.velocity[0] = ix * ctrl.moveSpeed;
      sim.velocity[2] = iz * ctrl.moveSpeed;

      if (sim.grounded) sim.coyoteTimerMs = 110;
      else sim.coyoteTimerMs = Math.max(0, sim.coyoteTimerMs - dt * 1000);
      if (jumpPressed) sim.jumpBufferMs = 120;
      else sim.jumpBufferMs = Math.max(0, sim.jumpBufferMs - dt * 1000);

      if (sim.jumpBufferMs > 0 && sim.coyoteTimerMs > 0) {
        sim.velocity[1] = ctrl.jumpForce;
        sim.grounded = false;
        sim.coyoteTimerMs = 0;
        sim.jumpBufferMs = 0;
      }

      sim.velocity[1] += ctrl.gravity * dt;

      const result = moveAndSlide(
        scene,
        entity,
        [sim.velocity[0] * dt, sim.velocity[1] * dt, sim.velocity[2] * dt],
        solids
      );
      entity.transform.position = result.position;
      sim.grounded = result.grounded;
      if (result.grounded && sim.velocity[1] < 0) sim.velocity[1] = 0;
      if (result.hitCeiling && sim.velocity[1] > 0) sim.velocity[1] = 0;
    }

    if (moveX > 0) sim.facingDir = 'right';
    else if (moveX < 0) sim.facingDir = 'left';

    // Auto-bind Voksa Pixel animation tags & flipX on SpriteRenderer
    const sprite = entity.components.find(
      (c): c is SpriteRendererComponent => c.type === 'SpriteRenderer' && c.enabled
    );
    if (sprite) {
      if (ctrl.autoFlipX && moveX !== 0) {
        sprite.flipX = moveX < 0;
      }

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
      sprite.playing = true;
    }
  }

  private stepCameraFollow(scene: Scene, dt: number): void {
    for (const entity of Object.values(scene.entities)) {
      if (!entity.visible) continue;
      const cam = entity.components.find(
        (c): c is CameraComponent =>
          c.type === 'Camera' && c.enabled && Boolean(c.followTargetId)
      );
      if (!cam || !cam.followTargetId) continue;

      const target = scene.entities[cam.followTargetId];
      if (!target) continue;

      const offset = cam.followOffset ?? [0, 3.2, 7.5];
      let desiredX = target.transform.position[0] + offset[0];
      let desiredY = target.transform.position[1] + offset[1];
      const desiredZ = target.transform.position[2] + offset[2];

      if (cam.useBounds && cam.boundsMin && cam.boundsMax) {
        desiredX = Math.max(cam.boundsMin[0], Math.min(cam.boundsMax[0], desiredX));
        desiredY = Math.max(cam.boundsMin[1], Math.min(cam.boundsMax[1], desiredY));
      }

      const smooth = Math.max(0.5, cam.followSmoothing ?? 7);
      const t = 1 - Math.exp(-smooth * dt);
      entity.transform.position[0] += (desiredX - entity.transform.position[0]) * t;
      entity.transform.position[1] += (desiredY - entity.transform.position[1]) * t;
      entity.transform.position[2] += (desiredZ - entity.transform.position[2]) * t;
    }
  }
}

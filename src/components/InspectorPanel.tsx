import {
  Box,
  Camera,
  ClipboardPaste,
  Code2,
  Copy,
  DoorOpen,
  Eye,
  Flame,
  Gamepad2,
  Grid3X3,
  Heart,
  Image as ImageIcon,
  MessageSquare,
  PackagePlus,
  Paintbrush,
  Plus,
  RotateCcw,
  Search,
  Skull,
  Sliders,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Volume2,
  Workflow,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  createDefaultHud,
  createDefaultPostProcessing,
  generateId,
  getActiveScene,
} from '../engine/commandDispatcher';
import {
  createDefaultDayNightCycle,
  evaluateDayNightState,
} from '../engine/dayNightCycle';
import {
  DEFAULT_INPUT_MAP,
  formatKeyCodeLabel,
  INPUT_ACTION_LIST,
  resolveInputMap,
} from '../engine/inputMap';
import { generateNormalMapDataUrlFromImage } from '../engine/normalMapGenerator';
import {
  getEffectiveTilemapLayers,
  makeTileKey,
} from '../engine/tilePalette';
import { resolveTagFrameRange } from '../engine/voksaPixelImporter';
import { getParticlePresetDefaults } from '../runtime/ParticleSystem';
import { useEngineStore } from '../store/useEngineStore';
import type {
  ComponentType,
  EntityComponent,
  EventActionType,
  EventTriggerType,
  ParticlePreset,
  SpriteAnimEventAction,
  SpriteAnimationEvent,
  SpriteRendererComponent,
  VisualEventRule,
} from '../types/components';
import type {
  DialogueAsset,
  DialogueNode,
  InputActionName,
  SpritesheetAsset,
  Vec3,
} from '../types/project';

const ADDABLE_COMPONENTS: Array<{
  type: ComponentType;
  label: string;
  phase: string;
}> = [
  { type: 'SpriteRenderer', label: 'Sprite Renderer (2D/2.5D)', phase: 'P1' },
  { type: 'MeshRenderer', label: 'Mesh Renderer (Primitive / GLB)', phase: 'P1' },
  { type: 'Light', label: 'Light (Directional / Point / Flicker)', phase: 'P3' },
  { type: 'Camera', label: 'Camera (Follow & Bounds)', phase: 'P2' },
  { type: 'Tilemap', label: 'Tilemap / 3D GridMap (Multi-Layer)', phase: 'P8' },
  { type: 'ParallaxLayer', label: 'Parallax Background Layer', phase: 'P8' },
  { type: 'MovingPlatform', label: 'Moving Platform (Waypoints + Carry)', phase: 'P8' },
  { type: 'PathFollower', label: 'Path2D / Path3D Follower (Spline Route)', phase: 'P20' },
  { type: 'PressurePlate', label: 'Pressure Plate (Puzzle Switch)', phase: 'P21' },
  { type: 'CutsceneSequencer', label: 'Cutscene Sequencer (Camera/Dialog/Fade)', phase: 'P21' },
  { type: 'CharacterController', label: 'Character Controller (WASD/Jump/Atk)', phase: 'P2' },
  { type: 'Health', label: 'Health & Combat Damage / HP', phase: 'P5' },
  { type: 'EnemyAI', label: 'Enemy AI (Patrol / Chase)', phase: 'P5' },
  { type: 'Projectile', label: 'Projectile (Damage Bolt)', phase: 'P5' },
  { type: 'PortalTrigger', label: 'Portal / Scene Transition / Goal', phase: 'P5' },
  { type: 'Collider', label: 'Collider (Solid / Trigger)', phase: 'P2' },
  { type: 'RigidBody', label: 'RigidBody Physics', phase: 'P2' },
  { type: 'ParticleEmitter', label: 'Particle VFX Emitter (Embers/Dust/Boom)', phase: 'P3' },
  { type: 'DialogueTrigger', label: 'Dialogue NPC Trigger', phase: 'P3' },
  { type: 'AnimationPlayer', label: 'AnimationPlayer (Keyframe Timeline)', phase: 'P9' },
  { type: 'Animator', label: 'Animator (Visual State Machine)', phase: 'P9' },
  { type: 'ShaderEffect', label: 'Shader FX (Outline/Dissolve/Water/Holo)', phase: 'P11' },
  { type: 'EventGraph', label: 'Visual Events (Trigger -> Action)', phase: 'P2' },
  { type: 'Script', label: 'TypeScript / JS Script', phase: 'P2' },
  { type: 'AudioSource', label: 'Audio Source (SFX / BGM)', phase: 'P3' },
];

function SpriteLivePreview({
  asset,
  comp,
}: {
  asset: SpritesheetAsset;
  comp: SpriteRendererComponent;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    let rafId = 0;
    const img = new Image();
    img.src = asset.imageDataUrl;

    img.onload = () => {
      if (cancelled) return;
      const range = resolveTagFrameRange(asset.metadata, comp.activeTag);
      let frameIdx = range.from;
      let lastTime = performance.now();
      let accum = 0;

      const draw = () => {
        if (cancelled) return;
        const now = performance.now();
        const dt = now - lastTime;
        lastTime = now;

        const frames = asset.metadata.frames;
        const f = frames[frameIdx] ?? frames[0];
        if (!f) return;

        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const pad = 8;
        const scale = Math.min(
          (canvas.width - pad * 2) / Math.max(1, f.w),
          (canvas.height - pad * 2) / Math.max(1, f.h)
        );
        const drawW = Math.max(1, Math.floor(f.w * scale));
        const drawH = Math.max(1, Math.floor(f.h * scale));
        const dx = Math.floor((canvas.width - drawW) / 2);
        const dy = Math.floor((canvas.height - drawH) / 2);

        ctx.save();
        ctx.translate(dx + drawW / 2, dy + drawH / 2);
        ctx.scale(comp.flipX ? -1 : 1, comp.flipY ? -1 : 1);
        ctx.drawImage(img, f.x, f.y, f.w, f.h, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();

        if (comp.playing && range.to > range.from) {
          accum += dt * Math.max(0.05, comp.playbackSpeed);
          if (accum >= f.durationMs) {
            accum %= f.durationMs;
            frameIdx = frameIdx + 1 > range.to ? range.from : frameIdx + 1;
          }
          rafId = requestAnimationFrame(draw);
        }
      };

      draw();
    };

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [asset, comp.activeTag, comp.playing, comp.playbackSpeed, comp.flipX, comp.flipY, comp.currentFrame]);

  return (
    <div className="flex items-center gap-2.5 bg-[#0d0e13] border border-[#2f3035] rounded p-1.5">
      <canvas
        ref={canvasRef}
        width={64}
        height={64}
        className="w-16 h-16 rounded checker-bg pixelated border border-[#2f3035] shrink-0"
      />
      <div className="min-w-0 text-[10px] font-mono text-[#b4b3bc] space-y-0.5">
        <div className="text-[#e3e2e8] font-sans font-medium text-xs truncate">
          {asset.name}
        </div>
        <div>
          {asset.metadata.meta.tileWidth}×{asset.metadata.meta.tileHeight}px ·{' '}
          {asset.metadata.frames.length}f
        </div>
        <div className="text-[#5cd6ed]">
          {asset.metadata.tags.length > 0
            ? `Tags: ${asset.metadata.tags.map((t) => t.name).join(', ')}`
            : 'No animation tags'}
        </div>
      </div>
    </div>
  );
}

function Vec3Row({
  label,
  value,
  step = 0.1,
  onChange,
}: {
  label: string;
  value: Vec3;
  step?: number;
  onChange: (next: Vec3) => void;
}) {
  const axes: Array<{ idx: 0 | 1 | 2; tag: string; color: string }> = [
    { idx: 0, tag: 'X', color: 'text-[#f87171]' },
    { idx: 1, tag: 'Y', color: 'text-[#4ade80]' },
    { idx: 2, tag: 'Z', color: 'text-[#5cd6ed]' },
  ];

  return (
    <div className="grid grid-cols-[62px_1fr] items-center gap-1.5">
      <span className="text-[11px] text-[#b4b3bc]">{label}</span>
      <div className="grid grid-cols-3 gap-1">
        {axes.map((a) => (
          <div
            key={a.tag}
            className="flex items-center bg-[#0d0e13] border border-[#2f3035] focus-within:border-[#e07a42] rounded px-1 h-6"
          >
            <span className={`font-mono text-[10px] font-bold mr-1 ${a.color}`}>
              {a.tag}
            </span>
            <input
              type="number"
              step={step}
              value={Number.isFinite(value[a.idx]) ? value[a.idx] : 0}
              onChange={(e) => {
                const parsed = parseFloat(e.target.value);
                const next: Vec3 = [...value];
                next[a.idx] = Number.isFinite(parsed) ? parsed : 0;
                onChange(next);
              }}
              className="w-full min-w-0 bg-transparent font-mono text-[11px] tabular-nums text-[#e3e2e8] outline-none"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function componentIcon(type: ComponentType) {
  switch (type) {
    case 'SpriteRenderer':
      return <ImageIcon className="w-3.5 h-3.5 text-[#ffb692]" />;
    case 'MeshRenderer':
      return <Box className="w-3.5 h-3.5 text-[#9aa4c2]" />;
    case 'Light':
      return <Sun className="w-3.5 h-3.5 text-[#fbbf24]" />;
    case 'Camera':
      return <Camera className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'Tilemap':
      return <Grid3X3 className="w-3.5 h-3.5 text-[#4ade80]" />;
    case 'ParallaxLayer':
      return <ImageIcon className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'MovingPlatform':
      return <Zap className="w-3.5 h-3.5 text-[#e07a42]" />;
    case 'PathFollower':
      return <Workflow className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'PressurePlate':
      return <Target className="w-3.5 h-3.5 text-[#ffb692]" />;
    case 'CutsceneSequencer':
      return <Camera className="w-3.5 h-3.5 text-[#e07a42]" />;
    case 'Collider':
    case 'RigidBody':
      return <Target className="w-3.5 h-3.5 text-[#4ade80]" />;
    case 'CharacterController':
      return <Gamepad2 className="w-3.5 h-3.5 text-[#e07a42]" />;
    case 'Health':
      return <Heart className="w-3.5 h-3.5 text-[#f87171]" />;
    case 'EnemyAI':
      return <Skull className="w-3.5 h-3.5 text-[#c084fc]" />;
    case 'Projectile':
      return <Zap className="w-3.5 h-3.5 text-[#fbbf24]" />;
    case 'PortalTrigger':
      return <DoorOpen className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'EventGraph':
      return <Workflow className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'AnimationPlayer':
      return <Sparkles className="w-3.5 h-3.5 text-[#e07a42]" />;
    case 'Animator':
      return <Workflow className="w-3.5 h-3.5 text-[#ffb692]" />;
    case 'ShaderEffect':
      return <Sparkles className="w-3.5 h-3.5 text-[#c084fc]" />;
    case 'ParticleEmitter':
      return <Flame className="w-3.5 h-3.5 text-[#ffb692]" />;
    case 'DialogueTrigger':
      return <MessageSquare className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'AudioSource':
      return <Volume2 className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'Script':
      return <Code2 className="w-3.5 h-3.5 text-[#e07a42]" />;
  }
}

export function InspectorPanel() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const playState = useEngineStore((s) => s.playState);
  const setBottomTab = useEngineStore((s) => s.setBottomTab);
  const setTileBrush = useEngineStore((s) => s.setTileBrush);
  const selectEntity = useEngineStore((s) => s.selectEntity);
  const selectAsset = useEngineStore((s) => s.selectAsset);
  const triggerBurstPreview = useEngineStore((s) => s.triggerBurstPreview);
  const showToast = useEngineStore((s) => s.showToast);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const copiedComponent = useEngineStore((s) => s.copiedComponent);
  const setCopiedComponent = useEngineStore((s) => s.setCopiedComponent);
  const [, setLivePollTick] = useState(0);

  // Live Play-Mode Inspector polling so real-time Position / HP / Animator values stay synced
  useEffect(() => {
    if (playState === 'stopped') return;
    const id = setInterval(() => setLivePollTick((t) => t + 1), 160);
    return () => clearInterval(id);
  }, [playState]);
  const selectedAssetId = useEngineStore((s) => s.selectedAssetId);
  const hudPreviewInEditor = useEngineStore((s) => s.hudPreviewInEditor);
  const hudEditMode = useEngineStore((s) => s.hudEditMode);
  const toggleHudPreview = useEngineStore((s) => s.toggleHudPreview);
  const toggleHudEditMode = useEngineStore((s) => s.toggleHudEditMode);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedAnimFrame, setSelectedAnimFrame] = useState(0);
  const [bakingNormalAssetId, setBakingNormalAssetId] = useState<string | null>(null);
  const [rebindingAction, setRebindingAction] = useState<InputActionName | null>(null);

  useEffect(() => {
    if (!rebindingAction) return;
    const onKey = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.code === 'Escape' && rebindingAction !== 'pause') {
        setRebindingAction(null);
        return;
      }
      const curMap = resolveInputMap(project.settings.inputMap);
      const existing = curMap[rebindingAction];
      const nextCodes = existing.includes(ev.code)
        ? existing
        : [...existing, ev.code];
      executeCommands([
        {
          type: 'UPDATE_PROJECT_SETTINGS',
          patch: {
            inputMap: {
              ...curMap,
              [rebindingAction]: nextCodes,
            },
          },
        },
      ]);
      setRebindingAction(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [rebindingAction, project.settings.inputMap, executeCommands]);

  const scene = getActiveScene(project);
  const entity = selectedEntityId ? scene.entities[selectedEntityId] : null;
  const selectedAsset = selectedAssetId ? project.assets[selectedAssetId] : null;
  const assetList = Object.values(project.assets);

  const patchComponent = (
    componentId: string,
    patch: Record<string, unknown>
  ) => {
    if (!entity) return;
    executeCommands([
      { type: 'UPDATE_COMPONENT', entityId: entity.id, componentId, patch },
    ]);
  };

  // Dialogue / Data Asset Inspector
  if (!entity && selectedAsset?.kind === 'dialogue') {
    const dlg: DialogueAsset = selectedAsset;
    const patchDialogue = (patch: Partial<DialogueAsset>) => {
      executeCommands([{ type: 'UPDATE_ASSET', assetId: dlg.id, patch }]);
    };

    const updateNode = (nodeId: string, patch: Partial<DialogueNode>) => {
      patchDialogue({
        nodes: dlg.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
      });
    };

    return (
      <aside className="w-80 bg-[#1a1b20] border-l border-[#2f3035] flex flex-col shrink-0 min-h-0">
        <div className="h-8 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-[#5cd6ed]" />
            <span className="font-headline text-[11px] font-semibold uppercase tracking-wider text-[#5cd6ed]">
              Dialogue Asset
            </span>
          </div>
          <button
            type="button"
            onClick={() => selectAsset(null)}
            className="text-[10px] text-[#76767d] hover:text-[#e3e2e8] cursor-pointer"
          >
            Done
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
          <label className="block space-y-1">
            <span className="text-[10px] text-[#b4b3bc]">Dialogue Name</span>
            <input
              value={dlg.name}
              onChange={(e) => patchDialogue({ name: e.target.value })}
              className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[10px] text-[#b4b3bc]">Entry Node</span>
            <select
              value={dlg.startNodeId}
              onChange={(e) => patchDialogue({ startNodeId: e.target.value })}
              className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs font-mono"
            >
              {dlg.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.id} ({n.speaker})
                </option>
              ))}
            </select>
          </label>

          {dlg.nodes.map((node, i) => (
            <div
              key={node.id}
              className="bg-[#121318] border border-[#2f3035] rounded-md p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-[#ffb692]">
                  #{i + 1} · {node.id}
                </span>
                {dlg.nodes.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      patchDialogue({
                        nodes: dlg.nodes.filter((n) => n.id !== node.id),
                      })
                    }
                    className="text-[#76767d] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              <input
                value={node.speaker}
                onChange={(e) => updateNode(node.id, { speaker: e.target.value })}
                placeholder="Speaker name"
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs font-medium"
              />

              <textarea
                rows={2}
                value={node.text}
                onChange={(e) => updateNode(node.id, { text: e.target.value })}
                placeholder="Dialogue text..."
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded p-1.5 text-[11px] text-[#e3e2e8] resize-y"
              />

              <label className="flex items-center justify-between gap-2 text-[10px] text-[#b4b3bc]">
                <span>Next Node</span>
                <select
                  value={node.nextNodeId ?? ''}
                  onChange={(e) =>
                    updateNode(node.id, { nextNodeId: e.target.value || null })
                  }
                  className="bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 font-mono text-[10px]"
                >
                  <option value="">(End Dialogue)</option>
                  {dlg.nodes
                    .filter((other) => other.id !== node.id)
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.id} ({other.speaker})
                      </option>
                    ))}
                </select>
              </label>

              {node.choices && node.choices.length > 0 && (
                <div className="pt-1 border-t border-[#2f3035] space-y-1">
                  <div className="text-[10px] text-[#5cd6ed] font-mono">
                    Choices ({node.choices.length})
                  </div>
                  {node.choices.map((ch) => (
                    <div key={ch.id} className="flex gap-1 items-center">
                      <input
                        value={ch.label}
                        onChange={(e) =>
                          updateNode(node.id, {
                            choices: node.choices?.map((c) =>
                              c.id === ch.id ? { ...c, label: e.target.value } : c
                            ),
                          })
                        }
                        className="flex-1 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[10px]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateNode(node.id, {
                            choices: node.choices?.filter((c) => c.id !== ch.id),
                          })
                        }
                        className="text-[#76767d] hover:text-[#f87171] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  updateNode(node.id, {
                    choices: [
                      ...(node.choices ?? []),
                      {
                        id: generateId('ch'),
                        label: 'New Option (+10 Score)',
                        nextNodeId: null,
                        scoreDelta: 10,
                      },
                    ],
                  })
                }
                className="text-[10px] text-[#5cd6ed] hover:underline cursor-pointer"
              >
                + Add Branch Choice
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={() => {
              const newId = generateId('node');
              patchDialogue({
                nodes: [
                  ...dlg.nodes,
                  {
                    id: newId,
                    speaker: dlg.nodes[0]?.speaker || 'NPC',
                    text: 'New dialogue line...',
                    nextNodeId: null,
                  },
                ],
              });
            }}
            className="w-full py-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-xs text-[#e3e2e8] flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#5cd6ed]" />
            <span>Add Dialogue Node</span>
          </button>
        </div>
      </aside>
    );
  }

  if (!entity) {
    const hud = project.hud ?? createDefaultHud();
    const pp = scene.postProcessing ?? createDefaultPostProcessing();
    const patchPP = (patch: Partial<typeof pp>) => {
      executeCommands([{ type: 'UPDATE_SCENE', patch: { postProcessing: patch } }]);
    };
    return (
      <aside className="w-80 bg-[#1a1b20] border-l border-[#2f3035] flex flex-col shrink-0 min-h-0">
        <div className="h-8 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center gap-1.5 shrink-0">
          <Sliders className="w-3.5 h-3.5 text-[#e07a42]" />
          <span className="font-headline text-[11px] font-semibold uppercase tracking-wider text-[#b4b3bc]">
            Scene, Fog & HUD
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          <div className="space-y-2">
            <div className="font-headline text-[11px] uppercase tracking-wider text-[#76767d]">
              Active Scene & Atmosphere
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Scene Name</span>
              <input
                value={scene.name}
                onChange={(e) =>
                  executeCommands([
                    { type: 'UPDATE_SCENE', patch: { name: e.target.value } },
                  ])
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#e07a42] rounded px-2 py-1 text-xs text-[#e3e2e8] outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Background</span>
                <input
                  type="color"
                  value={scene.backgroundColor}
                  onChange={(e) =>
                    executeCommands([
                      {
                        type: 'UPDATE_SCENE',
                        patch: { backgroundColor: e.target.value },
                      },
                    ])
                  }
                  className="w-full h-7 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Ambient Tint</span>
                <input
                  type="color"
                  value={scene.ambientLightColor}
                  onChange={(e) =>
                    executeCommands([
                      {
                        type: 'UPDATE_SCENE',
                        patch: { ambientLightColor: e.target.value },
                      },
                    ])
                  }
                  className="w-full h-7 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-[#b4b3bc]">
                <span>Ambient Intensity</span>
                <span className="font-mono text-[#e3e2e8]">
                  {scene.ambientLightIntensity.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.05}
                value={scene.ambientLightIntensity}
                onChange={(e) =>
                  executeCommands([
                    {
                      type: 'UPDATE_SCENE',
                      patch: { ambientLightIntensity: parseFloat(e.target.value) },
                    },
                  ])
                }
                className="w-full vk-slider"
              />
            </label>

            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(scene.fogEnabled)}
                onChange={(e) =>
                  executeCommands([
                    { type: 'UPDATE_SCENE', patch: { fogEnabled: e.target.checked } },
                  ])
                }
                className="accent-[#e07a42]"
              />
              <span>Atmospheric Depth Fog (HD-2D / 3D)</span>
            </label>

            {scene.fogEnabled && (
              <div className="grid grid-cols-3 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Fog Color</span>
                  <input
                    type="color"
                    value={scene.fogColor || scene.backgroundColor}
                    onChange={(e) =>
                      executeCommands([
                        { type: 'UPDATE_SCENE', patch: { fogColor: e.target.value } },
                      ])
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Near</span>
                  <input
                    type="number"
                    value={scene.fogNear ?? 12}
                    onChange={(e) =>
                      executeCommands([
                        {
                          type: 'UPDATE_SCENE',
                          patch: { fogNear: parseFloat(e.target.value) || 8 },
                        },
                      ])
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Far</span>
                  <input
                    type="number"
                    value={scene.fogFar ?? 32}
                    onChange={(e) =>
                      executeCommands([
                        {
                          type: 'UPDATE_SCENE',
                          patch: { fogFar: parseFloat(e.target.value) || 28 },
                        },
                      ])
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                  />
                </label>
              </div>
            )}
            {/* Phase 18: Day-Night Cycle & Dynamic Sky */}
            {(() => {
              const dn = scene.dayNightCycle ?? createDefaultDayNightCycle();
              const dnState = evaluateDayNightState(dn.timeOfDay);
              const patchDn = (patch: Partial<typeof dn>) =>
                executeCommands([
                  {
                    type: 'UPDATE_SCENE',
                    patch: { dayNightCycle: { ...dn, ...patch } },
                  },
                ]);
              return (
                <div className="border-t border-[#2f3035] pt-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#e3e2e8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dn.enabled}
                        onChange={(e) => patchDn({ enabled: e.target.checked })}
                        className="accent-[#e07a42]"
                      />
                      <span>Day-Night Cycle</span>
                    </label>
                    {dn.enabled && (
                      <span className="px-1.5 py-0.5 rounded font-mono text-[9px] uppercase bg-[#292a2f] border border-[#2f3035] text-[#ffb692]">
                        {dnState.phase} · {dn.timeOfDay.toFixed(1)}h
                      </span>
                    )}
                  </div>
                  {dn.enabled && (
                    <div className="space-y-2 bg-[#121318] border border-[#2f3035] rounded p-2">
                      <label className="block space-y-1">
                        <div className="flex justify-between text-[10px] text-[#b4b3bc]">
                          <span>Time of Day (0–24h)</span>
                          <span className="font-mono text-[#e3e2e8]">
                            {Math.floor(dn.timeOfDay)
                              .toString()
                              .padStart(2, '0')}
                            :
                            {Math.floor((dn.timeOfDay % 1) * 60)
                              .toString()
                              .padStart(2, '0')}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={24}
                          step={0.25}
                          value={dn.timeOfDay}
                          onChange={(e) =>
                            patchDn({ timeOfDay: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full vk-slider"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2 items-center text-[10px]">
                        <label className="space-y-0.5">
                          <span className="text-[#76767d]">Day Length (s)</span>
                          <input
                            type="number"
                            min={10}
                            step={10}
                            value={dn.cycleDurationSec}
                            onChange={(e) =>
                              patchDn({
                                cycleDurationSec: Math.max(
                                  10,
                                  parseFloat(e.target.value) || 120
                                ),
                              })
                            }
                            className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-[#b4b3bc] pt-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={dn.autoAdvance}
                            onChange={(e) =>
                              patchDn({ autoAdvance: e.target.checked })
                            }
                            className="accent-[#5cd6ed]"
                          />
                          <span>Auto Advance</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* HD-2D Post-Processing Pipeline (Phase 7) */}
          <div className="border-t border-[#2f3035] pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-headline text-[11px] uppercase tracking-wider text-[#ffb692]">
                HD-2D Post-Processing
              </span>
              <label className="flex items-center gap-1 text-[10px] text-[#b4b3bc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pp.enabled}
                  onChange={(e) => patchPP({ enabled: e.target.checked })}
                  className="accent-[#e07a42]"
                />
                <span>Active</span>
              </label>
            </div>

            {pp.enabled && (
              <div className="space-y-2 bg-[#121318] border border-[#2f3035] rounded p-2">
                <div className="flex items-center justify-between text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pp.bloomEnabled}
                      onChange={(e) => patchPP({ bloomEnabled: e.target.checked })}
                      className="accent-[#e07a42]"
                    />
                    <span>Unreal Bloom</span>
                  </label>
                  <span className="font-mono text-[10px] text-[#ffb692]">
                    {pp.bloomStrength.toFixed(2)}
                  </span>
                </div>
                {pp.bloomEnabled && (
                  <input
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={pp.bloomStrength}
                    onChange={(e) =>
                      patchPP({ bloomStrength: parseFloat(e.target.value) })
                    }
                    className="w-full vk-slider"
                  />
                )}

                <div className="flex items-center justify-between text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pp.tiltShiftEnabled}
                      onChange={(e) =>
                        patchPP({ tiltShiftEnabled: e.target.checked })
                      }
                      className="accent-[#e07a42]"
                    />
                    <span>Tilt-Shift DoF</span>
                  </label>
                  <span className="font-mono text-[10px] text-[#5cd6ed]">
                    {pp.tiltShiftAmount.toFixed(2)}
                  </span>
                </div>
                {pp.tiltShiftEnabled && (
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={pp.tiltShiftAmount}
                    onChange={(e) =>
                      patchPP({ tiltShiftAmount: parseFloat(e.target.value) })
                    }
                    className="w-full vk-slider"
                  />
                )}

                <div className="flex items-center justify-between text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pp.vignetteEnabled}
                      onChange={(e) =>
                        patchPP({ vignetteEnabled: e.target.checked })
                      }
                      className="accent-[#e07a42]"
                    />
                    <span>Vignette</span>
                  </label>
                  <span className="font-mono text-[10px] text-[#b4b3bc]">
                    {pp.vignetteIntensity.toFixed(2)}
                  </span>
                </div>
                {pp.vignetteEnabled && (
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={pp.vignetteIntensity}
                    onChange={(e) =>
                      patchPP({ vignetteIntensity: parseFloat(e.target.value) })
                    }
                    className="w-full vk-slider"
                  />
                )}

                <div className="flex items-center justify-between text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pp.pixelateEnabled}
                      onChange={(e) =>
                        patchPP({ pixelateEnabled: e.target.checked })
                      }
                      className="accent-[#e07a42]"
                    />
                    <span>Retro Pixelate Pass</span>
                  </label>
                  <span className="font-mono text-[10px] text-[#4ade80]">
                    {pp.pixelSize}px
                  </span>
                </div>
                {pp.pixelateEnabled && (
                  <input
                    type="range"
                    min={2}
                    max={8}
                    step={1}
                    value={pp.pixelSize}
                    onChange={(e) =>
                      patchPP({ pixelSize: parseInt(e.target.value, 10) || 3 })
                    }
                    className="w-full vk-slider"
                  />
                )}
              </div>
            )}
          </div>

          {/* In-Game HUD / UI Canvas Designer */}
          <div className="border-t border-[#2f3035] pt-3 space-y-2">
            <div className="flex items-center justify-between gap-1">
              <span className="font-headline text-[11px] uppercase tracking-wider text-[#5cd6ed]">
                Visual HUD Canvas
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={toggleHudEditMode}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                    hudEditMode
                      ? 'bg-[#e07a42] border-[#ffb692] text-[#1a0a00]'
                      : 'bg-[#292a2f] border-[#3f4149] text-[#ffb692]'
                  }`}
                >
                  {hudEditMode ? 'Done' : 'Design'}
                </button>
                <button
                  type="button"
                  onClick={toggleHudPreview}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                    hudPreviewInEditor
                      ? 'bg-[#004e5a] border-[#5cd6ed] text-[#5cd6ed]'
                      : 'bg-[#292a2f] border-[#3f4149] text-[#b4b3bc]'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-[#b4b3bc]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.enabled}
                  onChange={(e) =>
                    executeCommands([
                      { type: 'UPDATE_HUD', patch: { enabled: e.target.checked } },
                    ])
                  }
                  className="accent-[#e07a42]"
                />
                <span>Enable HUD</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showHpBar}
                  onChange={(e) =>
                    executeCommands([
                      { type: 'UPDATE_HUD', patch: { showHpBar: e.target.checked } },
                    ])
                  }
                  className="accent-[#e07a42]"
                />
                <span>HP Bar</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showScore}
                  onChange={(e) =>
                    executeCommands([
                      { type: 'UPDATE_HUD', patch: { showScore: e.target.checked } },
                    ])
                  }
                  className="accent-[#e07a42]"
                />
                <span>Score</span>
              </label>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-[#5cd6ed]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(hud.showTitleScreen)}
                  onChange={(e) =>
                    executeCommands([
                      {
                        type: 'UPDATE_HUD',
                        patch: { showTitleScreen: e.target.checked },
                      },
                    ])
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>Title Screen</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showHotbar !== false}
                  onChange={(e) =>
                    executeCommands([
                      { type: 'UPDATE_HUD', patch: { showHotbar: e.target.checked } },
                    ])
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>Inventory Hotbar</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(hud.showMinimap)}
                  onChange={(e) =>
                    executeCommands([
                      { type: 'UPDATE_HUD', patch: { showMinimap: e.target.checked } },
                    ])
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>Minimap</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Start HP</span>
                <input
                  type="number"
                  value={hud.hpCurrent}
                  onChange={(e) =>
                    executeCommands([
                      {
                        type: 'UPDATE_HUD',
                        patch: { hpCurrent: parseFloat(e.target.value) || 0 },
                      },
                    ])
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Max HP</span>
                <input
                  type="number"
                  value={hud.hpMax}
                  onChange={(e) =>
                    executeCommands([
                      {
                        type: 'UPDATE_HUD',
                        patch: { hpMax: Math.max(1, parseFloat(e.target.value) || 100) },
                      },
                    ])
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Score Tag</span>
                <input
                  value={hud.scoreLabel}
                  onChange={(e) =>
                    executeCommands([
                      { type: 'UPDATE_HUD', patch: { scoreLabel: e.target.value } },
                    ])
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
            </div>

            {/* Custom Draggable HUD Labels */}
            <div className="space-y-1.5 pt-1">
              {(hud.customWidgets ?? []).map((w) => (
                <div
                  key={w.id}
                  className="flex items-center gap-1 bg-[#121318] border border-[#2f3035] rounded p-1"
                >
                  <input
                    value={w.text}
                    onChange={(e) =>
                      executeCommands([
                        {
                          type: 'UPDATE_HUD',
                          patch: {
                            customWidgets: (hud.customWidgets ?? []).map((item) =>
                              item.id === w.id
                                ? { ...item, text: e.target.value }
                                : item
                            ),
                          },
                        },
                      ])
                    }
                    className="flex-1 min-w-0 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[10px]"
                  />
                  <input
                    type="color"
                    value={w.color}
                    onChange={(e) =>
                      executeCommands([
                        {
                          type: 'UPDATE_HUD',
                          patch: {
                            customWidgets: (hud.customWidgets ?? []).map((item) =>
                              item.id === w.id
                                ? { ...item, color: e.target.value }
                                : item
                            ),
                          },
                        },
                      ])
                    }
                    className="w-5 h-5 bg-transparent cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      executeCommands([
                        {
                          type: 'UPDATE_HUD',
                          patch: {
                            customWidgets: (hud.customWidgets ?? []).filter(
                              (item) => item.id !== w.id
                            ),
                          },
                        },
                      ])
                    }
                    className="text-[#76767d] hover:text-[#f87171] p-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = [
                      ...(hud.customWidgets ?? []),
                      {
                        id: generateId('hudw'),
                        text: 'QUEST: Claim Forge Relic',
                        color: '#5cd6ed',
                        bgColor: 'rgba(18,19,24,0.88)',
                        x: 2,
                        y: 22,
                      },
                    ];
                    executeCommands([
                      { type: 'UPDATE_HUD', patch: { customWidgets: next } },
                    ]);
                  }}
                  className="flex-1 py-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[10px] text-[#5cd6ed] cursor-pointer"
                >
                  + Add HUD Label
                </button>
                <button
                  type="button"
                  onClick={() =>
                    executeCommands([
                      {
                        type: 'UPDATE_HUD',
                        patch: {
                          hpPos: { x: 2, y: 12 },
                          scorePos: { x: 82, y: 12 },
                          bannerPos: { x: 42, y: 12 },
                        },
                      },
                    ])
                  }
                  className="px-2 py-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[10px] text-[#b4b3bc] cursor-pointer"
                >
                  Reset Pos
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-[#2f3035] pt-3 space-y-2">
            <div className="font-headline text-[11px] uppercase tracking-wider text-[#76767d]">
              Studio Snap & Pixel Scale
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Grid Snap (u)</span>
                <input
                  type="number"
                  step={0.25}
                  min={0.05}
                  value={project.settings.snapSize}
                  onChange={(e) =>
                    executeCommands([
                      {
                        type: 'UPDATE_PROJECT_SETTINGS',
                        patch: { snapSize: Math.max(0.05, parseFloat(e.target.value) || 0.5) },
                      },
                    ])
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs text-[#e3e2e8]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Pixels / Unit</span>
                <input
                  type="number"
                  step={8}
                  min={1}
                  value={project.settings.pixelsPerUnit}
                  onChange={(e) =>
                    executeCommands([
                      {
                        type: 'UPDATE_PROJECT_SETTINGS',
                        patch: {
                          pixelsPerUnit: Math.max(1, parseInt(e.target.value, 10) || 32),
                        },
                      },
                    ])
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs text-[#e3e2e8]"
                />
              </label>
            </div>
          </div>

          {/* Phase 17: Godot-style InputMap (Rebindable Actions) */}
          <div className="border-t border-[#2f3035] pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-headline text-[11px] uppercase tracking-wider text-[#5cd6ed]">
                InputMap (Key Bindings)
              </span>
              <button
                type="button"
                onClick={() => {
                  setRebindingAction(null);
                  executeCommands([
                    {
                      type: 'UPDATE_PROJECT_SETTINGS',
                      patch: { inputMap: { ...DEFAULT_INPUT_MAP } },
                    },
                  ]);
                }}
                className="text-[10px] px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#35373e] border border-[#2f3035] text-[#b4b3bc]"
              >
                Reset
              </button>
            </div>
            <div className="space-y-1.5 bg-[#121318] border border-[#2f3035] rounded p-2">
              {INPUT_ACTION_LIST.map(({ action, label }) => {
                const resolvedMap = resolveInputMap(project.settings.inputMap);
                const codes = resolvedMap[action];
                const listening = rebindingAction === action;
                return (
                  <div
                    key={action}
                    className="flex items-center justify-between gap-1.5 text-[10px]"
                  >
                    <span className="text-[#b4b3bc] shrink-0">{label}</span>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {codes.map((code) => (
                        <span
                          key={code}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1e1f24] border border-[#2f3035] font-mono text-[9px] text-[#e3e2e8]"
                        >
                          {formatKeyCodeLabel(code)}
                          {codes.length > 1 && (
                            <button
                              type="button"
                              title={`Remove ${code}`}
                              onClick={() => {
                                const nextCodes = codes.filter((c) => c !== code);
                                executeCommands([
                                  {
                                    type: 'UPDATE_PROJECT_SETTINGS',
                                    patch: {
                                      inputMap: {
                                        ...resolvedMap,
                                        [action]: nextCodes,
                                      },
                                    },
                                  },
                                ]);
                              }}
                              className="text-[#76767d] hover:text-[#f87171]"
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setRebindingAction(listening ? null : action)
                        }
                        className={`px-1.5 py-0.5 rounded font-mono text-[9px] border ${
                          listening
                            ? 'bg-[#e07a42] border-[#ffb692] text-[#1a0a00] font-bold animate-pulse'
                            : 'bg-[#292a2f] border-[#2f3035] text-[#5cd6ed] hover:bg-[#35373e]'
                        }`}
                      >
                        {listening ? 'Press key...' : '+'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded bg-[#121318] border border-[#2f3035] p-2.5 text-[11px] text-[#76767d]">
            Select an entity in the Hierarchy or Viewport to inspect its Transform and Components.
          </div>
        </div>
      </aside>
    );
  }

  const renderComponentFields = (comp: EntityComponent) => {
    switch (comp.type) {
      case 'SpriteRenderer': {
        const visualAssets = assetList.filter(
          (a) => a.kind === 'spritesheet' || a.kind === 'texture'
        );
        const linked = comp.assetId ? project.assets[comp.assetId] : undefined;
        const spritesheet = linked?.kind === 'spritesheet' ? linked : null;

        return (
          <div className="space-y-2.5">
            {spritesheet && <SpriteLivePreview asset={spritesheet} comp={comp} />}

            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Sprite / Spritesheet Asset</span>
              <select
                value={comp.assetId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  const nextAsset = nextId ? project.assets[nextId] : null;
                  const firstTag =
                    nextAsset?.kind === 'spritesheet'
                      ? nextAsset.metadata.tags[0]?.name ?? ''
                      : '';
                  patchComponent(comp.id, {
                    assetId: nextId,
                    activeTag: firstTag,
                    currentFrame: 0,
                  });
                }}
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8] outline-none"
              >
                <option value="">(None)</option>
                {visualAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.kind === 'spritesheet' ? `${a.metadata.frames.length}f` : 'tex'})
                  </option>
                ))}
              </select>
            </label>

            {spritesheet && (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Animation Tag</span>
                  <select
                    value={comp.activeTag}
                    onChange={(e) =>
                      patchComponent(comp.id, { activeTag: e.target.value })
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8]"
                  >
                    <option value="">All Frames</option>
                    {spritesheet.metadata.tags.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.name} ({t.from}–{t.to})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Speed</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.1}
                    max={5}
                    value={comp.playbackSpeed}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        playbackSpeed: Math.max(0.1, parseFloat(e.target.value) || 1),
                      })
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs text-[#e3e2e8]"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Billboard</span>
                <select
                  value={comp.billboard}
                  onChange={(e) =>
                    patchComponent(comp.id, { billboard: e.target.value })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8]"
                >
                  <option value="none">Flat (None)</option>
                  <option value="y-axis">Y-Axis (HD-2D)</option>
                  <option value="full">Full Camera</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Pivot Y</span>
                <select
                  value={comp.pivotY}
                  onChange={(e) =>
                    patchComponent(comp.id, { pivotY: e.target.value })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8]"
                >
                  <option value="bottom">Bottom (Feet)</option>
                  <option value="center">Center</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1.5 items-center">
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Tint</span>
                <input
                  type="color"
                  value={comp.tint}
                  onChange={(e) => patchComponent(comp.id, { tint: e.target.value })}
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">PPU</span>
                <input
                  type="number"
                  min={1}
                  step={8}
                  value={comp.pixelsPerUnit}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      pixelsPerUnit: Math.max(1, parseInt(e.target.value, 10) || 32),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px] text-[#e3e2e8]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Opacity</span>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={comp.opacity}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      opacity: Math.max(0, Math.min(1, parseFloat(e.target.value) || 0)),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px] text-[#e3e2e8]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-y-1.5 gap-x-2 text-[11px] text-[#b4b3bc] pt-1">
              {(
                [
                  ['playing', 'Auto Play'],
                  ['loop', 'Loop Clip'],
                  ['flipX', 'Flip X'],
                  ['lit', 'Lit (2.5D)'],
                  ['castShadow', 'Cast Shadow'],
                  ['receiveShadow', 'Recv Shadow'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(comp[field])}
                    onChange={(e) =>
                      patchComponent(comp.id, { [field]: e.target.checked })
                    }
                    className="accent-[#e07a42]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            {/* Phase 15: HD-2D Normal Map Dynamic Lighting */}
            {linked && (linked.kind === 'spritesheet' || linked.kind === 'texture') && (
              <div className="border-t border-[#2f3035] pt-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-[#e3e2e8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comp.useNormalMap !== false}
                      disabled={!comp.lit}
                      onChange={(e) =>
                        patchComponent(comp.id, { useNormalMap: e.target.checked })
                      }
                      className="accent-[#5cd6ed]"
                    />
                    <span className={!comp.lit ? 'text-[#76767d]' : ''}>
                      HD-2D Normal Map
                    </span>
                  </label>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[9px] border ${
                      linked.normalMapDataUrl
                        ? 'bg-[#4ade80]/10 border-[#4ade80]/40 text-[#4ade80]'
                        : 'bg-[#5cd6ed]/10 border-[#5cd6ed]/40 text-[#5cd6ed]'
                    }`}
                  >
                    {linked.normalMapDataUrl ? 'Baked' : 'Auto Sobel'}
                  </span>
                </div>

                {!comp.lit && (
                  <p className="text-[10px] text-[#76767d]">
                    Enable <span className="text-[#b4b3bc]">Lit (2.5D)</span> above to receive dynamic normal-mapped light.
                  </p>
                )}

                {comp.lit && comp.useNormalMap !== false && (
                  <div className="space-y-2">
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-[#b4b3bc]">
                        <span>Normal Relief Depth</span>
                        <span className="font-mono text-[#e3e2e8]">
                          {(comp.normalScale ?? 1.2).toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={3.0}
                        step={0.1}
                        value={comp.normalScale ?? 1.2}
                        onChange={(e) =>
                          patchComponent(comp.id, {
                            normalScale: parseFloat(e.target.value) || 1.2,
                          })
                        }
                        className="w-full accent-[#e07a42]"
                      />
                    </label>

                    <div className="flex items-center gap-1.5">
                      {linked.normalMapDataUrl && (
                        <img
                          src={linked.normalMapDataUrl}
                          alt="Normal Map Preview"
                          style={{ imageRendering: 'pixelated' }}
                          className="w-7 h-7 rounded border border-[#2f3035] bg-[#0d0e13] object-contain shrink-0"
                        />
                      )}
                      <button
                        type="button"
                        disabled={bakingNormalAssetId === linked.id}
                        onClick={async () => {
                          setBakingNormalAssetId(linked.id);
                          try {
                            const normalUrl = await generateNormalMapDataUrlFromImage(
                              linked.imageDataUrl
                            );
                            executeCommands([
                              {
                                type: 'UPDATE_ASSET',
                                assetId: linked.id,
                                patch: {
                                  normalMapDataUrl: normalUrl,
                                  importedAt: Date.now(),
                                },
                              },
                            ]);
                          } catch {
                            // Ignore canvas bake failures
                          } finally {
                            setBakingNormalAssetId(null);
                          }
                        }}
                        className="flex-1 px-2 py-1 rounded text-[10px] font-medium bg-[#292a2f] hover:bg-[#35373e] border border-[#2f3035] text-[#e3e2e8] disabled:opacity-50"
                      >
                        {bakingNormalAssetId === linked.id
                          ? 'Baking...'
                          : linked.normalMapDataUrl
                            ? 'Re-Bake Normal Map'
                            : 'Bake Normal Map to Asset'}
                      </button>
                      {linked.normalMapDataUrl && (
                        <button
                          type="button"
                          title="Clear baked normal map (revert to Auto Sobel)"
                          onClick={() =>
                            executeCommands([
                              {
                                type: 'UPDATE_ASSET',
                                assetId: linked.id,
                                patch: {
                                  normalMapDataUrl: null,
                                  importedAt: Date.now(),
                                },
                              },
                            ])
                          }
                          className="px-2 py-1 rounded text-[10px] bg-[#1e1f24] hover:bg-[#292a2f] border border-[#2f3035] text-[#b4b3bc]"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Phase 6 Frame Animation Event Track */}
            {spritesheet && (
              <div className="border-t border-[#2f3035] pt-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-headline text-[10px] font-semibold uppercase tracking-wider text-[#5cd6ed]">
                    Frame Events ({(comp.animationEvents ?? []).length})
                  </span>
                  <span className="font-mono text-[9px] text-[#76767d]">
                    Frame #{selectedAnimFrame}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1">
                  {spritesheet.metadata.frames.map((fr) => {
                    const hasEvents = (comp.animationEvents ?? []).some(
                      (ev) => ev.frameIndex === fr.index
                    );
                    const isPicked = selectedAnimFrame === fr.index;
                    return (
                      <button
                        key={fr.index}
                        type="button"
                        onClick={() => setSelectedAnimFrame(fr.index)}
                        className={`relative w-6 h-6 rounded font-mono text-[10px] border transition-colors cursor-pointer ${
                          isPicked
                            ? 'bg-[#e07a42] text-[#1a0a00] border-[#ffb692] font-bold'
                            : 'bg-[#0d0e13] text-[#b4b3bc] border-[#2f3035] hover:border-[#5cd6ed]'
                        }`}
                      >
                        {fr.index}
                        {hasEvents && (
                          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#5cd6ed] border border-[#0d0e13]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {(comp.animationEvents ?? [])
                  .filter((ev) => ev.frameIndex === selectedAnimFrame)
                  .map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center gap-1 bg-[#0d0e13] border border-[#2f3035] rounded p-1"
                    >
                      <select
                        value={ev.action}
                        onChange={(e) => {
                          const next = (comp.animationEvents ?? []).map((item) =>
                            item.id === ev.id
                              ? {
                                  ...item,
                                  action: e.target.value as SpriteAnimEventAction,
                                }
                              : item
                          );
                          patchComponent(comp.id, { animationEvents: next });
                        }}
                        className="bg-[#1a1b20] border border-[#2f3035] rounded px-1 py-0.5 text-[10px] text-[#ffb692]"
                      >
                        <option value="PLAY_SFX">SFX</option>
                        <option value="SPAWN_PARTICLE">VFX</option>
                        <option value="MELEE_HITBOX">Hitbox</option>
                        <option value="LOG">Log</option>
                      </select>
                      <input
                        value={ev.value}
                        onChange={(e) => {
                          const next = (comp.animationEvents ?? []).map((item) =>
                            item.id === ev.id
                              ? { ...item, value: e.target.value }
                              : item
                          );
                          patchComponent(comp.id, { animationEvents: next });
                        }}
                        placeholder="dust / attack / 25"
                        className="flex-1 min-w-0 bg-[#1a1b20] border border-[#2f3035] rounded px-1.5 py-0.5 font-mono text-[10px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (comp.animationEvents ?? []).filter(
                            (item) => item.id !== ev.id
                          );
                          patchComponent(comp.id, { animationEvents: next });
                        }}
                        className="text-[#76767d] hover:text-[#f87171] p-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}

                <button
                  type="button"
                  onClick={() => {
                    const nextEv: SpriteAnimationEvent = {
                      id: generateId('aev'),
                      frameIndex: selectedAnimFrame,
                      action: 'PLAY_SFX',
                      value: 'attack',
                    };
                    patchComponent(comp.id, {
                      animationEvents: [...(comp.animationEvents ?? []), nextEv],
                    });
                  }}
                  className="w-full py-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[10px] text-[#5cd6ed] cursor-pointer"
                >
                  + Add Event on Frame #{selectedAnimFrame}
                </button>
              </div>
            )}
          </div>
        );
      }

      case 'MeshRenderer': {
        const modelAssets = assetList.filter((a) => a.kind === 'model3d');
        return (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Source</span>
                <select
                  value={comp.source}
                  onChange={(e) =>
                    patchComponent(comp.id, { source: e.target.value })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8]"
                >
                  <option value="primitive">Primitive</option>
                  <option value="asset">3D Model (.glb)</option>
                </select>
              </label>

              {comp.source === 'primitive' ? (
                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Shape</span>
                  <select
                    value={comp.primitive}
                    onChange={(e) =>
                      patchComponent(comp.id, { primitive: e.target.value })
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8]"
                  >
                    <option value="box">Box</option>
                    <option value="plane">Plane</option>
                    <option value="sphere">Sphere</option>
                    <option value="cylinder">Cylinder</option>
                  </select>
                </label>
              ) : (
                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">GLB Asset</span>
                  <select
                    value={comp.assetId ?? ''}
                    onChange={(e) =>
                      patchComponent(comp.id, { assetId: e.target.value || null })
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8]"
                  >
                    <option value="">(Select .glb)</option>
                    {modelAssets.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {comp.source === 'primitive' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#b4b3bc]">Color</span>
                    <input
                      type="color"
                      value={comp.color}
                      onChange={(e) =>
                        patchComponent(comp.id, { color: e.target.value })
                      }
                      className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#b4b3bc]">Rough</span>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={comp.roughness}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          roughness: Math.max(0, Math.min(1, parseFloat(e.target.value) || 0)),
                        })
                      }
                      className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#b4b3bc]">Metal</span>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={comp.metalness}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          metalness: Math.max(0, Math.min(1, parseFloat(e.target.value) || 0)),
                        })
                      }
                      className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                    />
                  </label>
                </div>
              </>
            )}

            {comp.source === 'asset' && (
              <div className="border-t border-[#2f3035] pt-2 space-y-2">
                <div className="font-headline text-[10px] font-semibold uppercase tracking-wider text-[#5cd6ed]">
                  3D Skeletal Animation (.glb Mixer)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#76767d]">Clip Name (blank = 1st)</span>
                    <input
                      value={comp.animationClip ?? ''}
                      placeholder="Idle / Walk / Run"
                      onChange={(e) =>
                        patchComponent(comp.id, { animationClip: e.target.value })
                      }
                      className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px] text-[#5cd6ed]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#76767d]">Playback Speed</span>
                    <input
                      type="number"
                      min={0.05}
                      max={5}
                      step={0.1}
                      value={comp.animationSpeed ?? 1}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          animationSpeed: Math.max(
                            0.05,
                            parseFloat(e.target.value) || 1
                          ),
                        })
                      }
                      className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[#b4b3bc]">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comp.animationPlaying !== false}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          animationPlaying: e.target.checked,
                        })
                      }
                      className="accent-[#e07a42]"
                    />
                    <span>Play Clip</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comp.animationLoop !== false}
                      onChange={(e) =>
                        patchComponent(comp.id, { animationLoop: e.target.checked })
                      }
                      className="accent-[#e07a42]"
                    />
                    <span>Loop</span>
                  </label>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 text-[11px] text-[#b4b3bc]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.castShadow}
                  onChange={(e) =>
                    patchComponent(comp.id, { castShadow: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Cast Shadow</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.receiveShadow}
                  onChange={(e) =>
                    patchComponent(comp.id, { receiveShadow: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Receive</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.wireframe}
                  onChange={(e) =>
                    patchComponent(comp.id, { wireframe: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Wire</span>
              </label>
            </div>
          </div>
        );
      }

      case 'Light':
        return (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Light Type</span>
                <select
                  value={comp.lightType}
                  onChange={(e) =>
                    patchComponent(comp.id, { lightType: e.target.value })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs text-[#e3e2e8]"
                >
                  <option value="directional">Directional</option>
                  <option value="point">Point</option>
                  <option value="hemisphere">Hemisphere</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Color</span>
                <input
                  type="color"
                  value={comp.color}
                  onChange={(e) =>
                    patchComponent(comp.id, { color: e.target.value })
                  }
                  className="w-full h-7 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Intensity</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={comp.intensity}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      intensity: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>

              {comp.lightType === 'point' && (
                <label className="space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Range</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0}
                    value={comp.distance}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        distance: Math.max(0, parseFloat(e.target.value) || 0),
                      })
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                  />
                </label>
              )}
            </div>

            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.castShadow}
                onChange={(e) =>
                  patchComponent(comp.id, { castShadow: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Cast Dynamic Shadows</span>
            </label>

            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(comp.flicker)}
                onChange={(e) =>
                  patchComponent(comp.id, {
                    flicker: e.target.checked,
                    flickerSpeed: comp.flickerSpeed ?? 7,
                    flickerAmount: comp.flickerAmount ?? 0.25,
                  })
                }
                className="accent-[#e07a42]"
              />
              <span>Torch / Arcane Flicker Pulse</span>
            </label>
          </div>
        );

      case 'Camera': {
        const sceneEntities = Object.values(scene.entities).filter(
          (e) => e.id !== entity.id
        );
        const followOffset = comp.followOffset ?? [0, 2.6, 8.6];
        const boundsMin = comp.boundsMin ?? [-12, -4];
        const boundsMax = comp.boundsMax ?? [12, 10];
        return (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Projection</span>
                <select
                  value={comp.projection}
                  onChange={(e) =>
                    patchComponent(comp.id, { projection: e.target.value })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
                >
                  <option value="perspective">Perspective</option>
                  <option value="orthographic">Orthographic</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">
                  {comp.projection === 'perspective' ? 'FOV' : 'Ortho Size'}
                </span>
                <input
                  type="number"
                  step={1}
                  value={comp.projection === 'perspective' ? comp.fov : comp.orthoSize}
                  onChange={(e) =>
                    patchComponent(
                      comp.id,
                      comp.projection === 'perspective'
                        ? { fov: Math.max(10, Math.min(120, parseFloat(e.target.value) || 45)) }
                        : { orthoSize: Math.max(0.5, parseFloat(e.target.value) || 5) }
                    )
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
            </div>

            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.isMain}
                onChange={(e) =>
                  patchComponent(comp.id, { isMain: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Main Play-Mode Camera</span>
            </label>

            <div className="border-t border-[#2f3035] pt-2 space-y-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Follow Target</span>
                <select
                  value={comp.followTargetId ?? ''}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      followTargetId: e.target.value || null,
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
                >
                  <option value="">(None — Static Camera)</option>
                  {sceneEntities.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.name}
                    </option>
                  ))}
                </select>
              </label>

              {comp.followTargetId && (
                <>
                  <Vec3Row
                    label="Offset"
                    value={followOffset}
                    step={0.5}
                    onChange={(next) =>
                      patchComponent(comp.id, { followOffset: next })
                    }
                  />

                  <div className="grid grid-cols-2 gap-2 items-center">
                    <label className="space-y-1">
                      <span className="text-[10px] text-[#b4b3bc]">Smoothing</span>
                      <input
                        type="number"
                        step={0.5}
                        min={0.5}
                        value={comp.followSmoothing ?? 7}
                        onChange={(e) =>
                          patchComponent(comp.id, {
                            followSmoothing: Math.max(0.5, parseFloat(e.target.value) || 7),
                          })
                        }
                        className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                      />
                    </label>

                    <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] pt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(comp.useBounds)}
                        onChange={(e) =>
                          patchComponent(comp.id, { useBounds: e.target.checked })
                        }
                        className="accent-[#e07a42]"
                      />
                      <span>Clamp Bounds</span>
                    </label>
                  </div>

                  {comp.useBounds && (
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                      <label className="space-y-0.5">
                        <span className="text-[#76767d]">Min X / Y</span>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            value={boundsMin[0]}
                            onChange={(e) =>
                              patchComponent(comp.id, {
                                boundsMin: [parseFloat(e.target.value) || 0, boundsMin[1]],
                              })
                            }
                            className="w-1/2 h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                          />
                          <input
                            type="number"
                            value={boundsMin[1]}
                            onChange={(e) =>
                              patchComponent(comp.id, {
                                boundsMin: [boundsMin[0], parseFloat(e.target.value) || 0],
                              })
                            }
                            className="w-1/2 h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                          />
                        </div>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[#76767d]">Max X / Y</span>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            value={boundsMax[0]}
                            onChange={(e) =>
                              patchComponent(comp.id, {
                                boundsMax: [parseFloat(e.target.value) || 0, boundsMax[1]],
                              })
                            }
                            className="w-1/2 h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                          />
                          <input
                            type="number"
                            value={boundsMax[1]}
                            onChange={(e) =>
                              patchComponent(comp.id, {
                                boundsMax: [boundsMax[0], parseFloat(e.target.value) || 0],
                              })
                            }
                            className="w-1/2 h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                          />
                        </div>
                      </label>
                    </div>
                  )}

                  {/* Phase 16: Cinemachine / Camera2D Juice */}
                  <div className="border-t border-[#2f3035] pt-2 space-y-2">
                    <div className="font-headline text-[10px] font-semibold uppercase tracking-wider text-[#5cd6ed]">
                      Camera Juice & Deadzone
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                      <label className="space-y-0.5">
                        <span className="text-[#76767d]">Deadzone X</span>
                        <input
                          type="number"
                          min={0}
                          step={0.2}
                          value={comp.deadzone?.[0] ?? 0}
                          onChange={(e) =>
                            patchComponent(comp.id, {
                              deadzone: [
                                Math.max(0, parseFloat(e.target.value) || 0),
                                comp.deadzone?.[1] ?? 0,
                              ],
                            })
                          }
                          className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[#76767d]">Deadzone Y</span>
                        <input
                          type="number"
                          min={0}
                          step={0.2}
                          value={comp.deadzone?.[1] ?? 0}
                          onChange={(e) =>
                            patchComponent(comp.id, {
                              deadzone: [
                                comp.deadzone?.[0] ?? 0,
                                Math.max(0, parseFloat(e.target.value) || 0),
                              ],
                            })
                          }
                          className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[#76767d]">Lookahead X</span>
                        <input
                          type="number"
                          min={0}
                          step={0.2}
                          value={comp.lookaheadX ?? 0.7}
                          onChange={(e) =>
                            patchComponent(comp.id, {
                              lookaheadX: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                        />
                      </label>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={comp.shakeOnDamage !== false}
                        onChange={(e) =>
                          patchComponent(comp.id, { shakeOnDamage: e.target.checked })
                        }
                        className="accent-[#e07a42]"
                      />
                      <span>Auto Screen Shake on Combat Hit</span>
                    </label>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      }

      case 'Collider':
        return (
          <div className="space-y-2">
            <Vec3Row
              label="Size"
              value={comp.size}
              onChange={(size) => patchComponent(comp.id, { size })}
            />
            <Vec3Row
              label="Offset"
              value={comp.offset}
              onChange={(offset) => patchComponent(comp.id, { offset })}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.isTrigger}
                  onChange={(e) =>
                    patchComponent(comp.id, { isTrigger: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Is Trigger</span>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#5cd6ed] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(comp.oneWay)}
                  onChange={(e) =>
                    patchComponent(comp.id, { oneWay: e.target.checked })
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>One-Way Top</span>
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Slope / Ramp Mode</span>
              <select
                value={comp.slope ?? 'none'}
                onChange={(e) =>
                  patchComponent(comp.id, { slope: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="none">Flat Box (None)</option>
                <option value="right_up">Ramp Up Right (/)</option>
                <option value="left_up">Ramp Up Left (\)</option>
              </select>
            </label>
          </div>
        );

      case 'ParallaxLayer': {
        const texAssets = assetList.filter(
          (a) => a.kind === 'texture' || a.kind === 'spritesheet'
        );
        return (
          <div className="space-y-2 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Backdrop Preset</span>
              <select
                value={comp.preset}
                onChange={(e) =>
                  patchComponent(comp.id, { preset: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="sanctum_pillars">Sanctum Pillars (HD-2D)</option>
                <option value="distant_mountains">Distant Mountains</option>
                <option value="starfield">Pixel Starfield</option>
                <option value="dungeon_bricks">Dungeon Wall Bricks</option>
                <option value="custom_texture">Custom Texture Asset</option>
              </select>
            </label>
            {comp.preset === 'custom_texture' && (
              <label className="block space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Texture Asset</span>
                <select
                  value={comp.assetId ?? ''}
                  onChange={(e) =>
                    patchComponent(comp.id, { assetId: e.target.value || null })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
                >
                  <option value="">(Select Texture / Sprite)</option>
                  {texAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Scroll Factor X</span>
                <input
                  type="number"
                  step={0.05}
                  value={comp.scrollFactorX}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      scrollFactorX: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Auto-Scroll X</span>
                <input
                  type="number"
                  step={0.02}
                  value={comp.autoScrollX}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      autoScrollX: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Depth Z</span>
                <input
                  type="number"
                  step={0.5}
                  value={comp.depthZ}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      depthZ: parseFloat(e.target.value) || -5,
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Repeat X</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={comp.repeatX}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      repeatX: Math.max(1, parseInt(e.target.value, 10) || 1),
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
            </div>
          </div>
        );
      }

      case 'MovingPlatform': {
        const wps = comp.waypoints ?? [
          [0, 0, 0],
          [3.5, 0, 0],
        ];
        return (
          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Speed (u/s)</span>
                <input
                  type="number"
                  min={0.2}
                  step={0.25}
                  value={comp.speed}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      speed: Math.max(0.1, parseFloat(e.target.value) || 2),
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Pause (ms)</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={comp.pauseMs}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      pauseMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={comp.mode}
                onChange={(e) => patchComponent(comp.id, { mode: e.target.value })}
                className="bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-[11px]"
              >
                <option value="pingpong">Ping-Pong</option>
                <option value="loop">Loop</option>
              </select>
              <label className="flex items-center gap-1.5 text-[11px] text-[#4ade80] cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.carryPlayer !== false}
                  onChange={(e) =>
                    patchComponent(comp.id, { carryPlayer: e.target.checked })
                  }
                  className="accent-[#4ade80]"
                />
                <span>Carry Player</span>
              </label>
            </div>
            <div className="space-y-1.5 border-t border-[#2f3035] pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-[#76767d]">
                  Relative Waypoints ({wps.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    patchComponent(comp.id, {
                      waypoints: [...wps, [0, 2, 0]],
                    })
                  }
                  className="px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#34343a] text-[10px] text-[#5cd6ed] cursor-pointer"
                >
                  + Point
                </button>
              </div>
              {wps.map((wp, idx) => (
                <div key={idx} className="flex items-center gap-1">
                  <span className="font-mono text-[10px] text-[#76767d] w-5">
                    #{idx}
                  </span>
                  <div className="flex-1">
                    <Vec3Row
                      label=""
                      value={wp}
                      onChange={(nextVec) => {
                        const updated = wps.map((p, i) =>
                          i === idx ? nextVec : p
                        );
                        patchComponent(comp.id, { waypoints: updated });
                      }}
                    />
                  </div>
                  {wps.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        patchComponent(comp.id, {
                          waypoints: wps.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-0.5 text-[#76767d] hover:text-[#f87171] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'Tilemap': {
        const sheetAssets = assetList.filter((a) => a.kind === 'spritesheet');
        const layers = getEffectiveTilemapLayers(comp);
        const activeLayerId = comp.activeLayerId ?? layers[0]?.id;
        const totalCells = layers.reduce(
          (sum, l) => sum + Object.keys(l.tiles).length,
          0
        );
        return (
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Grid Mode</span>
                <select
                  value={comp.mode}
                  onChange={(e) =>
                    patchComponent(comp.id, { mode: e.target.value })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
                >
                  <option value="2d">2D Tilemap (XY)</option>
                  <option value="3d">3D GridMap (XZ+Y)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Cell Size</span>
                <input
                  type="number"
                  step={0.25}
                  min={0.25}
                  value={comp.cellSize}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      cellSize: Math.max(0.25, parseFloat(e.target.value) || 1),
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Tileset Source</span>
              <select
                value={comp.assetId ?? ''}
                onChange={(e) =>
                  patchComponent(comp.id, { assetId: e.target.value || null })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="">Built-In Forge Pixel Tileset (8)</option>
                {sheetAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.metadata.frames.length} tiles)
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.autoColliders !== false}
                  onChange={(e) =>
                    patchComponent(comp.id, { autoColliders: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Auto-Colliders</span>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#5cd6ed] cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.autoTile !== false}
                  onChange={(e) =>
                    patchComponent(comp.id, { autoTile: e.target.checked })
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>4-Bit Autotile</span>
              </label>
              <span className="font-mono text-[10px] text-[#ffb692]">
                {totalCells} cells
              </span>
            </div>

            {/* Multi-Layer Tilemap Stack */}
            <div className="space-y-1.5 border-t border-[#2f3035] pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-[#76767d]">
                  Tilemap Layers ({layers.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const newLayerId = generateId('tlayer');
                    const nextLayers = [
                      ...layers,
                      {
                        id: newLayerId,
                        name: `Layer ${layers.length + 1}`,
                        visible: true,
                        collidable: false,
                        zOffset: 0.35 * layers.length,
                        opacity: 1,
                        tiles: {},
                      },
                    ];
                    patchComponent(comp.id, {
                      layers: nextLayers,
                      activeLayerId: newLayerId,
                    });
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#34343a] text-[10px] text-[#5cd6ed] cursor-pointer"
                >
                  + Layer
                </button>
              </div>
              {layers.map((layer) => {
                const isActive = layer.id === activeLayerId;
                return (
                  <div
                    key={layer.id}
                    onClick={() =>
                      patchComponent(comp.id, {
                        layers,
                        activeLayerId: layer.id,
                      })
                    }
                    className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                      isActive
                        ? 'bg-[#004e5a]/35 border-[#5cd6ed] text-white'
                        : 'bg-[#121318] border-[#2f3035] text-[#b4b3bc]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          patchComponent(comp.id, {
                            layers: layers.map((l) =>
                              l.id === layer.id ? { ...l, visible: !l.visible } : l
                            ),
                          });
                        }}
                        title="Toggle Layer Visibility"
                        className="text-[#5cd6ed] cursor-pointer"
                      >
                        <Eye
                          className={`w-3 h-3 ${layer.visible ? 'opacity-100' : 'opacity-30'}`}
                        />
                      </button>
                      <span className="truncate font-medium">{layer.name}</span>
                      <span className="font-mono text-[9px] text-[#76767d]">
                        z:{layer.zOffset} ({Object.keys(layer.tiles).length})
                      </span>
                    </div>
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 font-mono text-[9px] text-[#4ade80] cursor-pointer shrink-0"
                    >
                      <input
                        type="checkbox"
                        checked={layer.collidable}
                        onChange={(e) =>
                          patchComponent(comp.id, {
                            layers: layers.map((l) =>
                              l.id === layer.id
                                ? { ...l, collidable: e.target.checked }
                                : l
                            ),
                          })
                        }
                        className="accent-[#4ade80]"
                      />
                      <span>Col</span>
                    </label>
                  </div>
                );
              })}
              <span className="sr-only">{makeTileKey(0, 0, 0)}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setBottomTab('tilemap');
                setTileBrush({ active: true, mode: 'paint' });
              }}
              className="w-full py-1.5 rounded bg-[#3d2d25] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] border border-[#e07a42]/60 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Paintbrush className="w-3.5 h-3.5" />
              <span>Open Tilemap Painter</span>
            </button>
          </div>
        );
      }

      case 'CharacterController':
        return (
          <div className="space-y-2.5 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Control Scheme</span>
              <select
                value={comp.mode}
                onChange={(e) =>
                  patchComponent(comp.id, { mode: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="platformer">2D / 2.5D Platformer (A/D + Space + J)</option>
                <option value="topdown">Top-Down 8-Dir (WASD + J)</option>
                <option value="thirdperson3d">3D XZ + Jump (WASD + Space + J)</option>
              </select>
            </label>

            <div className="grid grid-cols-3 gap-1.5">
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Speed</span>
                <input
                  type="number"
                  step={0.5}
                  value={comp.moveSpeed}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      moveSpeed: Math.max(0.5, parseFloat(e.target.value) || 5),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Jump</span>
                <input
                  type="number"
                  step={0.5}
                  value={comp.jumpForce}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      jumpForce: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#b4b3bc]">Gravity</span>
                <input
                  type="number"
                  step={1}
                  value={comp.gravity}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      gravity: parseFloat(e.target.value) || -22,
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['idleTag', 'Idle Tag'],
                  ['walkTag', 'Walk Tag'],
                  ['jumpTag', 'Jump Tag'],
                  ['attackTag', 'Attack Tag'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">{label}</span>
                  <input
                    value={comp[field]}
                    onChange={(e) =>
                      patchComponent(comp.id, { [field]: e.target.value })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px] text-[#5cd6ed]"
                  />
                </label>
              ))}
            </div>

            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.autoFlipX}
                onChange={(e) =>
                  patchComponent(comp.id, { autoFlipX: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Auto-Flip Sprite on Left/Right</span>
            </label>

            <div className="border-t border-[#2f3035] pt-2 space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Slash Dmg</span>
                  <input
                    type="number"
                    value={comp.attackDamage ?? 25}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        attackDamage: Math.max(1, parseFloat(e.target.value) || 25),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#76767d]">Slash Range</span>
                  <input
                    type="number"
                    step={0.1}
                    value={comp.attackRange ?? 1.4}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        attackRange: Math.max(0.4, parseFloat(e.target.value) || 1.4),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                  />
                </label>
              </div>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-[#76767d]">[K] Projectile Prefab</span>
                <select
                  value={comp.projectilePrefabId ?? ''}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      projectilePrefabId: e.target.value || null,
                    })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
                >
                  <option value="">(Melee Only)</option>
                  {assetList
                    .filter((a) => a.kind === 'prefab')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            {/* Phase 16: Platformer GameFeel & Dash */}
            <div className="border-t border-[#2f3035] pt-2 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-headline text-[10px] font-semibold uppercase tracking-wider text-[#5cd6ed]">
                  GameFeel & Dash [Shift]
                </span>
                <label className="flex items-center gap-1 text-[10px] text-[#b4b3bc] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={comp.dashEnabled !== false}
                    onChange={(e) =>
                      patchComponent(comp.id, { dashEnabled: e.target.checked })
                    }
                    className="accent-[#e07a42]"
                  />
                  <span>Dash</span>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-[#76767d]">Coyote ms</span>
                  <input
                    type="number"
                    min={0}
                    step={20}
                    value={comp.coyoteTimeMs ?? 120}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        coyoteTimeMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[#76767d]">Jump Buf</span>
                  <input
                    type="number"
                    min={0}
                    step={20}
                    value={comp.jumpBufferMs ?? 120}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        jumpBufferMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[#76767d]">Jump Cut</span>
                  <input
                    type="number"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={comp.variableJumpCut ?? 0.5}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        variableJumpCut: Math.max(
                          0.15,
                          Math.min(1, parseFloat(e.target.value) || 0.5)
                        ),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-[#76767d]">Dash Spd</span>
                  <input
                    type="number"
                    min={2}
                    step={0.5}
                    value={comp.dashSpeed ?? 13.5}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        dashSpeed: Math.max(2, parseFloat(e.target.value) || 13.5),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[#76767d]">Dash CD</span>
                  <input
                    type="number"
                    min={100}
                    step={50}
                    value={comp.dashCooldownMs ?? 650}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        dashCooldownMs: Math.max(100, parseInt(e.target.value, 10) || 650),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[#76767d]">Hitstop ms</span>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={comp.hitstopOnHitMs ?? 45}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        hitstopOnHitMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1"
                  />
                </label>
              </div>
            </div>
          </div>
        );

      case 'Health':
        return (
          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-3 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">HP</span>
                <input
                  type="number"
                  value={comp.current}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      current: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Max HP</span>
                <input
                  type="number"
                  value={comp.max}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      max: Math.max(1, parseFloat(e.target.value) || 50),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Score</span>
                <input
                  type="number"
                  value={comp.scoreOnDefeat}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      scoreOnDefeat: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#b4b3bc]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.syncWithHud}
                  onChange={(e) =>
                    patchComponent(comp.id, { syncWithHud: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Sync HUD</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.destroyOnZero}
                  onChange={(e) =>
                    patchComponent(comp.id, { destroyOnZero: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Destroy on 0</span>
              </label>
            </div>
          </div>
        );

      case 'EnemyAI':
        return (
          <div className="space-y-2 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">AI Behavior</span>
              <select
                value={comp.behavior}
                onChange={(e) =>
                  patchComponent(comp.id, { behavior: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="patrol">Patrol Back & Forth</option>
                <option value="chase">Patrol + Chase Player</option>
                <option value="stationary">Stationary Guard</option>
              </select>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Speed</span>
                <input
                  type="number"
                  step={0.2}
                  value={comp.moveSpeed}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      moveSpeed: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Patrol</span>
                <input
                  type="number"
                  step={0.5}
                  value={comp.patrolDistance}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      patrolDistance: Math.max(0.5, parseFloat(e.target.value) || 2),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Dmg</span>
                <input
                  type="number"
                  value={comp.contactDamage}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      contactDamage: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
            </div>
            <div className="space-y-1.5 border-t border-[#2f3035] pt-2">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-[#5cd6ed] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(comp.usePathfinding)}
                    onChange={(e) =>
                      patchComponent(comp.id, { usePathfinding: e.target.checked })
                    }
                    className="accent-[#5cd6ed]"
                  />
                  <span>Grid A* Pathfinding</span>
                </label>
                {comp.usePathfinding && (
                  <select
                    value={comp.navPlane ?? 'xy'}
                    onChange={(e) =>
                      patchComponent(comp.id, { navPlane: e.target.value })
                    }
                    className="bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 font-mono text-[10px]"
                  >
                    <option value="xy">XY Plane</option>
                    <option value="xz">XZ TopDown</option>
                  </select>
                )}
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(comp.requireLineOfSight)}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      requireLineOfSight: e.target.checked,
                    })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Require Raycast Line-of-Sight</span>
              </label>
            </div>
          </div>
        );

      case 'Projectile':
        return (
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#76767d]">Speed</span>
              <input
                type="number"
                value={comp.speed}
                onChange={(e) =>
                  patchComponent(comp.id, { speed: parseFloat(e.target.value) || 10 })
                }
                className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#76767d]">Damage</span>
              <input
                type="number"
                value={comp.damage}
                onChange={(e) =>
                  patchComponent(comp.id, { damage: parseFloat(e.target.value) || 20 })
                }
                className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#76767d]">Owner</span>
              <select
                value={comp.owner}
                onChange={(e) => patchComponent(comp.id, { owner: e.target.value })}
                className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1 text-[10px]"
              >
                <option value="player">Player</option>
                <option value="enemy">Enemy</option>
              </select>
            </label>
          </div>
        );

      case 'PortalTrigger':
        return (
          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-1.5 text-[11px] text-[#ffb692] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.isVictoryGoal}
                onChange={(e) =>
                  patchComponent(comp.id, { isVictoryGoal: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Victory Goal (Triggers Win Screen)</span>
            </label>

            {!comp.isVictoryGoal && (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#b4b3bc]">Target Scene</span>
                  <select
                    value={comp.targetSceneId}
                    onChange={(e) =>
                      patchComponent(comp.id, { targetSceneId: e.target.value })
                    }
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
                  >
                    <option value="">(Select Destination Scene)</option>
                    {project.scenes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <Vec3Row
                  label="Spawn"
                  value={comp.spawnPosition}
                  step={0.5}
                  onChange={(spawnPosition) =>
                    patchComponent(comp.id, { spawnPosition })
                  }
                />
              </>
            )}

            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.requireInteract}
                onChange={(e) =>
                  patchComponent(comp.id, { requireInteract: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Require Key Press ({comp.interactKey})</span>
            </label>
          </div>
        );

      case 'AnimationPlayer': {
        return (
          <div className="space-y-2 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Active Clip</span>
              <select
                value={comp.activeClipId ?? comp.clips[0]?.id ?? ''}
                onChange={(e) =>
                  patchComponent(comp.id, { activeClipId: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                {comp.clips.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.duration}s · {c.tracks.length} tracks)
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.playOnStart}
                  onChange={(e) =>
                    patchComponent(comp.id, { playOnStart: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Play On Start</span>
              </label>
              <label className="flex items-center gap-1 text-[11px] text-[#b4b3bc]">
                <span>Speed</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  value={comp.speed}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      speed: Math.max(0.1, parseFloat(e.target.value) || 1),
                    })
                  }
                  className="w-16 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 font-mono text-xs"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => setBottomTab('timeline')}
              className="w-full py-1.5 rounded bg-[#3d2d25] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] border border-[#e07a42]/60 text-[11px] font-semibold cursor-pointer"
            >
              Open Keyframe Timeline Editor
            </button>
          </div>
        );
      }

      case 'Animator': {
        const states = comp.states ?? [];
        const params = comp.parameters ?? [];
        const transitions = comp.transitions ?? [];
        return (
          <div className="space-y-2.5 text-xs">
            {/* Visual State Machine Node Graph */}
            <div className="relative h-32 rounded border border-[#2f3035] bg-[#0d0e13] overflow-hidden">
              <svg className="absolute inset-0 w-full h-full pointer-events-none">
                {transitions.map((tr) => {
                  const from = states.find((s) => s.id === tr.fromStateId);
                  const to = states.find((s) => s.id === tr.toStateId);
                  if (!from || !to) return null;
                  return (
                    <line
                      key={tr.id}
                      x1={`${from.x}%`}
                      y1={`${from.y}%`}
                      x2={`${to.x}%`}
                      y2={`${to.y}%`}
                      stroke="#5cd6ed"
                      strokeOpacity="0.45"
                      strokeWidth="1.5"
                    />
                  );
                })}
              </svg>
              {states.map((st) => {
                const isDef = st.id === comp.defaultStateId;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      patchComponent(comp.id, { defaultStateId: st.id })
                    }
                    title="Click to set as Default State"
                    style={{ left: `${st.x}%`, top: `${st.y}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded border font-mono text-[10px] cursor-pointer ${
                      isDef
                        ? 'bg-[#e07a42] text-[#1a0a00] border-[#ffb692] font-bold shadow'
                        : 'bg-[#1e1f24] text-[#e3e2e8] border-[#3f4149] hover:border-[#5cd6ed]'
                    }`}
                  >
                    {st.name}
                  </button>
                );
              })}
            </div>

            <label className="flex items-center gap-1.5 text-[11px] text-[#5cd6ed] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.autoBindController !== false}
                onChange={(e) =>
                  patchComponent(comp.id, { autoBindController: e.target.checked })
                }
                className="accent-[#5cd6ed]"
              />
              <span>Auto-Bind Controller (speed, grounded, attacking)</span>
            </label>

            {/* States */}
            <div className="space-y-1 border-t border-[#2f3035] pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-[#76767d]">
                  States ({states.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const id = generateId('st');
                    patchComponent(comp.id, {
                      states: [
                        ...states,
                        {
                          id,
                          name: `State${states.length + 1}`,
                          spriteTag: 'idle',
                          x: 20 + ((states.length * 22) % 65),
                          y: 25 + ((states.length * 19) % 55),
                        },
                      ],
                    });
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#292a2f] text-[10px] text-[#5cd6ed] cursor-pointer"
                >
                  + State
                </button>
              </div>
              {states.map((st) => (
                <div key={st.id} className="grid grid-cols-12 gap-1 items-center">
                  <input
                    value={st.name}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        states: states.map((s) =>
                          s.id === st.id ? { ...s, name: e.target.value } : s
                        ),
                      })
                    }
                    className="col-span-5 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[10px]"
                  />
                  <input
                    value={st.spriteTag}
                    placeholder="tag"
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        states: states.map((s) =>
                          s.id === st.id ? { ...s, spriteTag: e.target.value } : s
                        ),
                      })
                    }
                    className="col-span-5 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 font-mono text-[10px] text-[#ffb692]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchComponent(comp.id, {
                        states: states.filter((s) => s.id !== st.id),
                        transitions: transitions.filter(
                          (t) => t.fromStateId !== st.id && t.toStateId !== st.id
                        ),
                      })
                    }
                    className="col-span-2 flex justify-center text-[#76767d] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* Transitions */}
            <div className="space-y-1 border-t border-[#2f3035] pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-[#76767d]">
                  Transitions ({transitions.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (states.length < 2) return;
                    patchComponent(comp.id, {
                      transitions: [
                        ...transitions,
                        {
                          id: generateId('tr'),
                          fromStateId: states[0].id,
                          toStateId: states[1].id,
                          paramName: params[0]?.name ?? 'speed',
                          op: '>',
                          targetValue: 0.1,
                        },
                      ],
                    });
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#292a2f] text-[10px] text-[#5cd6ed] cursor-pointer"
                >
                  + Rule
                </button>
              </div>
              {transitions.slice(0, 8).map((tr) => {
                const fromName =
                  states.find((s) => s.id === tr.fromStateId)?.name ?? '?';
                const toName =
                  states.find((s) => s.id === tr.toStateId)?.name ?? '?';
                return (
                  <div
                    key={tr.id}
                    className="flex items-center justify-between gap-1 px-1.5 py-1 rounded bg-[#121318] border border-[#2f3035] font-mono text-[9px]"
                  >
                    <span className="truncate text-[#e3e2e8]">
                      {fromName} → {toName}{' '}
                      <span className="text-[#5cd6ed]">
                        ({tr.paramName} {tr.op} {String(tr.targetValue)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        patchComponent(comp.id, {
                          transitions: transitions.filter((x) => x.id !== tr.id),
                        })
                      }
                      className="text-[#76767d] hover:text-[#f87171] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      case 'PathFollower': {
        const pts = comp.points ?? [];
        return (
          <div className="space-y-2 text-[11px]">
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Curve</span>
                <select
                  value={comp.curve}
                  onChange={(e) => patchComponent(comp.id, { curve: e.target.value })}
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-1 text-xs"
                >
                  <option value="catmullRom">Catmull-Rom Spline</option>
                  <option value="linear">Linear Segments</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Loop Mode</span>
                <select
                  value={comp.mode}
                  onChange={(e) => patchComponent(comp.id, { mode: e.target.value })}
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-1 text-xs"
                >
                  <option value="loop">Loop Closed</option>
                  <option value="pingpong">Ping-Pong</option>
                  <option value="once">Once</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Speed (u/s)</span>
                <input
                  type="number"
                  min={0.1}
                  step={0.2}
                  value={comp.speed}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      speed: Math.max(0.1, parseFloat(e.target.value) || 2),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-xs"
                />
              </label>
              <div className="flex flex-col gap-1 pt-2 text-[10px] text-[#b4b3bc]">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={comp.orientToPath}
                    onChange={(e) =>
                      patchComponent(comp.id, { orientToPath: e.target.checked })
                    }
                    className="accent-[#5cd6ed]"
                  />
                  <span>Orient to Path</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={comp.showPathInEditor !== false}
                    onChange={(e) =>
                      patchComponent(comp.id, { showPathInEditor: e.target.checked })
                    }
                    className="accent-[#e07a42]"
                  />
                  <span>Show Spline Gizmo</span>
                </label>
              </div>
            </div>
            <div className="border-t border-[#2f3035] pt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-[#5cd6ed]">
                  Waypoints ({pts.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const last = pts[pts.length - 1] ?? [0, 0, 0];
                    patchComponent(comp.id, {
                      points: [...pts, [last[0] + 2, last[1], last[2]]],
                    });
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#35373e] border border-[#2f3035] text-[10px] text-[#ffb692] cursor-pointer"
                >
                  + Point
                </button>
              </div>
              {pts.map((pt, idx) => (
                <div key={idx} className="flex items-center gap-1">
                  <span className="font-mono text-[9px] text-[#76767d] w-4">#{idx}</span>
                  {([0, 1, 2] as const).map((axis) => (
                    <input
                      key={axis}
                      type="number"
                      step={0.5}
                      value={pt[axis]}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        const nextPts = pts.map((p, i) =>
                          i === idx
                            ? ([
                                axis === 0 ? val : p[0],
                                axis === 1 ? val : p[1],
                                axis === 2 ? val : p[2],
                              ] as Vec3)
                            : p
                        );
                        patchComponent(comp.id, { points: nextPts });
                      }}
                      className="w-14 h-5 bg-[#0d0e13] border border-[#2f3035] rounded px-1 font-mono text-[10px]"
                    />
                  ))}
                  {pts.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        patchComponent(comp.id, {
                          points: pts.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-[#76767d] hover:text-[#f87171] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'EventGraph': {
        const updateRule = (ruleId: string, patch: Partial<VisualEventRule>) => {
          const nextRules = comp.rules.map((r) =>
            r.id === ruleId ? { ...r, ...patch } : r
          );
          patchComponent(comp.id, { rules: nextRules });
        };

        const addRule = () => {
          const nextRule: VisualEventRule = {
            id: generateId('rule'),
            enabled: true,
            trigger: 'onTriggerEnter',
            triggerParam: '',
            action: 'LOG_MESSAGE',
            targetEntityId: 'self',
            actionValue: 'Triggered!',
          };
          patchComponent(comp.id, { rules: [...comp.rules, nextRule] });
        };

        const removeRule = (ruleId: string) => {
          patchComponent(comp.id, {
            rules: comp.rules.filter((r) => r.id !== ruleId),
          });
        };

        const allEntities = Object.values(scene.entities);

        return (
          <div className="space-y-2 text-[11px]">
            <button
              type="button"
              onClick={() => useEngineStore.getState().setBottomTab('blueprint')}
              className="w-full py-1.5 rounded bg-[#004e5a]/60 hover:bg-[#5cd6ed] border border-[#5cd6ed]/60 text-[#5cd6ed] hover:text-[#1a0a00] font-semibold text-[11px] transition-colors cursor-pointer"
            >
              Open Node-Based Blueprint Graph ({(comp.nodes ?? []).length} nodes)
            </button>
            {comp.rules.map((rule, idx) => (
              <div
                key={rule.id}
                className="bg-[#0d0e13] border border-[#2f3035] rounded p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 font-mono text-[10px] text-[#5cd6ed]">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) =>
                        updateRule(rule.id, { enabled: e.target.checked })
                      }
                      className="accent-[#e07a42]"
                    />
                    <span>RULE #{idx + 1}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => removeRule(rule.id)}
                    className="p-0.5 text-[#76767d] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={rule.trigger}
                    onChange={(e) =>
                      updateRule(rule.id, {
                        trigger: e.target.value as EventTriggerType,
                      })
                    }
                    className="bg-[#1a1b20] border border-[#2f3035] rounded px-1.5 py-1 text-[10px]"
                  >
                    <option value="onStart">On Start</option>
                    <option value="onUpdate">On Update</option>
                    <option value="onKeyPress">On Key Press</option>
                    <option value="onTriggerEnter">On Trigger Enter</option>
                    <option value="onTriggerExit">On Trigger Exit</option>
                  </select>

                  <input
                    value={rule.triggerParam}
                    onChange={(e) =>
                      updateRule(rule.id, { triggerParam: e.target.value })
                    }
                    placeholder={
                      rule.trigger === 'onKeyPress'
                        ? 'KeyE / Space'
                        : 'Filter entity (optional)'
                    }
                    className="bg-[#1a1b20] border border-[#2f3035] rounded px-1.5 py-1 font-mono text-[10px]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={rule.action}
                    onChange={(e) =>
                      updateRule(rule.id, {
                        action: e.target.value as EventActionType,
                      })
                    }
                    className="bg-[#1a1b20] border border-[#2f3035] rounded px-1.5 py-1 text-[10px] text-[#ffb692]"
                  >
                    <option value="LOG_MESSAGE">Log Message</option>
                    <option value="SET_ANIMATION_TAG">Set Anim Tag</option>
                    <option value="PLAY_ANIMATION_CLIP">Play Anim Clip</option>
                    <option value="TELEPORT_ENTITY">Teleport (x,y,z)</option>
                    <option value="MOVE_ENTITY">Move Delta (x,y,z)</option>
                    <option value="TOGGLE_VISIBILITY">Toggle Visible</option>
                    <option value="SET_LIGHT_INTENSITY">Set Light Power</option>
                    <option value="SPAWN_PARTICLE_BURST">Particle VFX Burst</option>
                    <option value="SPAWN_PREFAB">Spawn Prefab (id@x,y,z)</option>
                    <option value="DAMAGE_ENTITY">Damage Entity (N)</option>
                    <option value="LOAD_SCENE">Load Scene (sceneId)</option>
                    <option value="TRIGGER_VICTORY">Trigger Victory Screen</option>
                    <option value="TRIGGER_GAME_OVER">Trigger Game Over</option>
                    <option value="ADD_SCORE">Add Score (+N)</option>
                    <option value="MODIFY_HP">Modify HP (+/-N)</option>
                    <option value="GIVE_ITEM">Give Inventory Item</option>
                    <option value="START_DIALOGUE">Start Dialogue (ID)</option>
                    <option value="PLAY_SFX">Play Retro SFX</option>
                    <option value="PLAY_AUDIO">Play Audio Clip</option>
                    <option value="SHAKE_CAMERA">Shake Camera (intensity,ms)</option>
                    <option value="HITSTOP">Hitstop Freeze (ms)</option>
                    <option value="DESTROY_ENTITY">Hide / Destroy</option>
                  </select>

                  <select
                    value={rule.targetEntityId}
                    onChange={(e) =>
                      updateRule(rule.id, { targetEntityId: e.target.value })
                    }
                    className="bg-[#1a1b20] border border-[#2f3035] rounded px-1.5 py-1 text-[10px]"
                  >
                    <option value="self">Target: Self</option>
                    {allEntities.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.name}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  value={rule.actionValue}
                  onChange={(e) =>
                    updateRule(rule.id, { actionValue: e.target.value })
                  }
                  placeholder="Value (message, tag, 0,2,0, or number)"
                  className="w-full bg-[#1a1b20] border border-[#2f3035] rounded px-1.5 py-1 font-mono text-[10px] text-[#e3e2e8]"
                />
              </div>
            ))}

            <button
              type="button"
              onClick={addRule}
              className="w-full py-1 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[11px] text-[#e3e2e8] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-[#5cd6ed]" />
              <span>Add Event Rule</span>
            </button>
          </div>
        );
      }

      case 'RigidBody':
        return (
          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Body Type</span>
                <select
                  value={comp.bodyType}
                  onChange={(e) => patchComponent(comp.id, { bodyType: e.target.value })}
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
                >
                  <option value="dynamic">Dynamic</option>
                  <option value="kinematic">Kinematic</option>
                  <option value="static">Static</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#b4b3bc]">Gravity Scale</span>
                <input
                  type="number"
                  step={0.1}
                  value={comp.gravityScale}
                  onChange={(e) =>
                    patchComponent(comp.id, { gravityScale: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 font-mono text-xs"
                />
              </label>
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.lockZ}
                onChange={(e) =>
                  patchComponent(comp.id, { lockZ: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Lock Z-Axis (2D / 2.5D)</span>
            </label>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#2f3035]">
              <label className="flex items-center gap-1.5 text-[11px] text-[#e3e2e8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(comp.pushable)}
                  onChange={(e) =>
                    patchComponent(comp.id, { pushable: e.target.checked })
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>Pushable Puzzle Crate</span>
              </label>
              {comp.pushable && (
                <label className="flex items-center gap-1 text-[10px] text-[#76767d]">
                  <span>Fric</span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={comp.pushFriction ?? 8}
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        pushFriction: Math.max(1, parseFloat(e.target.value) || 8),
                      })
                    }
                    className="w-12 h-5 bg-[#0d0e13] border border-[#2f3035] rounded px-1 font-mono text-[#e3e2e8]"
                  />
                </label>
              )}
            </div>
          </div>
        );

      case 'PressurePlate': {
        const otherEntities = Object.values(scene.entities).filter(
          (e) => e.id !== entity.id
        );
        return (
          <div className="space-y-2 text-[11px]">
            <label className="block space-y-0.5">
              <span className="text-[10px] text-[#76767d]">Target Entity (Gate / Light / Cutscene)</span>
              <select
                value={comp.targetEntityId}
                onChange={(e) =>
                  patchComponent(comp.id, { targetEntityId: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="">(Select Target)</option>
                {otherEntities.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Action</span>
                <select
                  value={comp.action}
                  onChange={(e) => patchComponent(comp.id, { action: e.target.value })}
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-1 text-xs"
                >
                  <option value="hideTarget">Open / Hide Target</option>
                  <option value="showTarget">Reveal / Show Target</option>
                  <option value="toggleLight">Toggle Target Light</option>
                  <option value="addScore">Add Score</option>
                  <option value="playCutscene">Play Cutscene</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Value (Optional)</span>
                <input
                  value={comp.actionValue ?? ''}
                  placeholder="50 or Cutscene Name"
                  onChange={(e) =>
                    patchComponent(comp.id, { actionValue: e.target.value })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.stayPressed}
                onChange={(e) =>
                  patchComponent(comp.id, { stayPressed: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Latch (Stay Pressed After Leaving)</span>
            </label>
          </div>
        );
      }

      case 'CutsceneSequencer': {
        const steps = comp.steps ?? [];
        return (
          <div className="space-y-2 text-[11px]">
            <label className="block space-y-0.5">
              <span className="text-[10px] text-[#76767d]">Cutscene Name</span>
              <input
                value={comp.cutsceneName}
                onChange={(e) =>
                  patchComponent(comp.id, { cutsceneName: e.target.value })
                }
                className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-2 text-xs"
              />
            </label>
            <div className="flex flex-wrap gap-3 text-[10px] text-[#b4b3bc]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.playOnStart}
                  onChange={(e) =>
                    patchComponent(comp.id, { playOnStart: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Play on Start</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.lockPlayerInput}
                  onChange={(e) =>
                    patchComponent(comp.id, { lockPlayerInput: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Lock Input</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.letterboxBars}
                  onChange={(e) =>
                    patchComponent(comp.id, { letterboxBars: e.target.checked })
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>Letterbox</span>
              </label>
            </div>
            <div className="border-t border-[#2f3035] pt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-[#5cd6ed]">
                  Director Cues ({steps.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    patchComponent(comp.id, {
                      steps: [
                        ...steps,
                        {
                          id: generateId('cs'),
                          kind: 'banner',
                          durationSec: 1.5,
                          value: '@banner.welcome',
                        },
                      ],
                    })
                  }
                  className="px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#35373e] border border-[#2f3035] text-[10px] text-[#ffb692] cursor-pointer"
                >
                  + Cue
                </button>
              </div>
              {steps.map((st, idx) => (
                <div
                  key={st.id}
                  className="bg-[#0d0e13] border border-[#2f3035] rounded p-1.5 space-y-1"
                >
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-[9px] text-[#76767d]">#{idx + 1}</span>
                    <select
                      value={st.kind}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          steps: steps.map((x) =>
                            x.id === st.id ? { ...x, kind: e.target.value } : x
                          ),
                        })
                      }
                      className="flex-1 bg-[#1a1b20] border border-[#2f3035] rounded px-1 py-0.5 text-[10px]"
                    >
                      <option value="banner">Banner Text</option>
                      <option value="camera_pan">Camera Pan (x,y,z)</option>
                      <option value="dialogue">Start Dialogue</option>
                      <option value="shake">Shake Camera</option>
                      <option value="sfx">Play Retro SFX</option>
                      <option value="fade">Fade Veil</option>
                      <option value="wait">Wait</option>
                    </select>
                    <input
                      type="number"
                      min={0.1}
                      step={0.2}
                      value={st.durationSec}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          steps: steps.map((x) =>
                            x.id === st.id
                              ? { ...x, durationSec: Math.max(0.05, parseFloat(e.target.value) || 0.5) }
                              : x
                          ),
                        })
                      }
                      title="Duration (sec)"
                      className="w-12 h-5 bg-[#1a1b20] border border-[#2f3035] rounded px-1 font-mono text-[10px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        patchComponent(comp.id, {
                          steps: steps.filter((x) => x.id !== st.id),
                        })
                      }
                      className="text-[#76767d] hover:text-[#f87171] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <input
                    value={st.value}
                    placeholder="Payload (text / x,y,z / dialogueId / sfx)"
                    onChange={(e) =>
                      patchComponent(comp.id, {
                        steps: steps.map((x) =>
                          x.id === st.id ? { ...x, value: e.target.value } : x
                        ),
                      })
                    }
                    className="w-full h-5 bg-[#1a1b20] border border-[#2f3035] rounded px-1.5 font-mono text-[10px] text-[#e3e2e8]"
                  />
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'ParticleEmitter':
        return (
          <div className="space-y-2.5 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">VFX Preset</span>
              <select
                value={comp.preset}
                onChange={(e) => {
                  const preset = e.target.value as ParticlePreset;
                  patchComponent(comp.id, getParticlePresetDefaults(preset));
                }}
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="embers">Forge Embers / Fire</option>
                <option value="explosion">Explosion / Sparks Burst</option>
                <option value="dust">Jump / Footstep Dust</option>
                <option value="arcane">Arcane Magic Wisps</option>
                <option value="rain">Ambient Rain / Weather</option>
              </select>
            </label>

            <div className="grid grid-cols-3 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Rate/s</span>
                <input
                  type="number"
                  min={0}
                  value={comp.emitRate}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      emitRate: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Speed</span>
                <input
                  type="number"
                  step={0.2}
                  value={comp.speed}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      speed: parseFloat(e.target.value) || 1,
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Life (s)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  value={comp.lifetime}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      lifetime: Math.max(0.1, parseFloat(e.target.value) || 0.5),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Start Color</span>
                <input
                  type="color"
                  value={comp.startColor}
                  onChange={(e) =>
                    patchComponent(comp.id, { startColor: e.target.value })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">End Color</span>
                <input
                  type="color"
                  value={comp.endColor}
                  onChange={(e) =>
                    patchComponent(comp.id, { endColor: e.target.value })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[11px] text-[#b4b3bc]">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={comp.playing}
                    onChange={(e) =>
                      patchComponent(comp.id, { playing: e.target.checked })
                    }
                    className="accent-[#e07a42]"
                  />
                  <span>Playing</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={comp.loop}
                    onChange={(e) =>
                      patchComponent(comp.id, { loop: e.target.checked })
                    }
                    className="accent-[#e07a42]"
                  />
                  <span>Loop</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => triggerBurstPreview(entity.id)}
                className="px-2 py-0.5 rounded bg-[#3d2d25] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] border border-[#e07a42]/60 font-mono text-[10px] font-semibold cursor-pointer"
              >
                Test Burst
              </button>
            </div>
          </div>
        );

      case 'DialogueTrigger': {
        const dialogueAssets = assetList.filter((a) => a.kind === 'dialogue');
        return (
          <div className="space-y-2 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Dialogue Asset</span>
              <select
                value={comp.dialogueAssetId ?? ''}
                onChange={(e) =>
                  patchComponent(comp.id, { dialogueAssetId: e.target.value || null })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="">(Select Dialogue)</option>
                {dialogueAssets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.nodes.length} nodes)
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Interact Key</span>
                <input
                  value={comp.interactKey}
                  onChange={(e) =>
                    patchComponent(comp.id, { interactKey: e.target.value })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.autoTriggerOnEnter}
                  onChange={(e) =>
                    patchComponent(comp.id, { autoTriggerOnEnter: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Auto-Open</span>
              </label>
            </div>

            <label className="block space-y-0.5">
              <span className="text-[10px] text-[#76767d]">Prompt Text</span>
              <input
                value={comp.promptText}
                onChange={(e) =>
                  patchComponent(comp.id, { promptText: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              />
            </label>

            {comp.dialogueAssetId && (
              <button
                type="button"
                onClick={() => selectAsset(comp.dialogueAssetId)}
                className="w-full py-1 rounded bg-[#004e5a]/60 hover:bg-[#004e5a] border border-[#5cd6ed]/60 text-[11px] text-[#5cd6ed] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Edit Dialogue Nodes</span>
              </button>
            )}
          </div>
        );
      }

      case 'ShaderEffect':
        return (
          <div className="space-y-2 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#b4b3bc]">Shader FX Preset</span>
              <select
                value={comp.preset}
                onChange={(e) =>
                  patchComponent(comp.id, { preset: e.target.value })
                }
                className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="none">None (Standard Lit)</option>
                <option value="outline">Pixel Outline Border</option>
                <option value="dissolve">Pixel Dissolve (Burn Edge)</option>
                <option value="water_sway">Water / Foliage Wave Sway</option>
                <option value="hit_flash">Solid Hit Flash Overlay</option>
                <option value="hologram">Hologram Scanlines</option>
              </select>
            </label>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#b4b3bc]">FX Color</span>
              <input
                type="color"
                value={comp.color}
                onChange={(e) => patchComponent(comp.id, { color: e.target.value })}
                className="w-7 h-5 bg-transparent cursor-pointer"
              />
            </div>
            <label className="block space-y-1">
              <div className="flex justify-between text-[10px] text-[#b4b3bc]">
                <span>Intensity / Progress</span>
                <span className="font-mono text-[#c084fc]">
                  {comp.intensity.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={comp.intensity}
                onChange={(e) =>
                  patchComponent(comp.id, {
                    intensity: parseFloat(e.target.value) || 0,
                  })
                }
                className="w-full accent-[#c084fc]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Speed</span>
                <input
                  type="number"
                  step={0.25}
                  value={comp.speed}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      speed: parseFloat(e.target.value) || 1,
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#76767d]">Thickness</span>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  value={comp.thickness}
                  onChange={(e) =>
                    patchComponent(comp.id, {
                      thickness: Math.max(0.5, parseFloat(e.target.value) || 1),
                    })
                  }
                  className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                />
              </label>
            </div>
          </div>
        );

      case 'AudioSource': {
        const audioAssets = assetList.filter((a) => a.kind === 'audio');
        return (
          <div className="space-y-2">
            <select
              value={comp.assetId ?? ''}
              onChange={(e) =>
                patchComponent(comp.id, { assetId: e.target.value || null })
              }
              className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
            >
              <option value="">(Select audio clip)</option>
              {audioAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-2 items-center">
              <select
                value={comp.channel ?? 'sfx'}
                onChange={(e) => patchComponent(comp.id, { channel: e.target.value })}
                className="bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs"
              >
                <option value="sfx">Channel: SFX</option>
                <option value="bgm">Channel: BGM</option>
              </select>
              <div className="flex items-center justify-between text-[11px] text-[#b4b3bc]">
                <span>Vol</span>
                <span className="font-mono">{Math.round(comp.volume * 100)}%</span>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={comp.volume}
              onChange={(e) =>
                patchComponent(comp.id, { volume: parseFloat(e.target.value) })
              }
              className="w-full vk-slider"
            />

            <div className="flex items-center gap-3 text-[11px] text-[#b4b3bc]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.loop}
                  onChange={(e) => patchComponent(comp.id, { loop: e.target.checked })}
                  className="accent-[#e07a42]"
                />
                <span>Loop</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comp.playOnStart}
                  onChange={(e) =>
                    patchComponent(comp.id, { playOnStart: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                <span>Play On Start</span>
              </label>
            </div>

            <div className="space-y-1.5 border-t border-[#2f3035] pt-2 text-[11px]">
              <label className="flex items-center gap-1.5 text-[#5cd6ed] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(comp.spatial)}
                  onChange={(e) =>
                    patchComponent(comp.id, { spatial: e.target.checked })
                  }
                  className="accent-[#5cd6ed]"
                />
                <span>2D/3D Spatial Distance Attenuation</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {comp.spatial && (
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#76767d]">Max Dist</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={comp.maxDistance ?? 14}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          maxDistance: Math.max(1, parseFloat(e.target.value) || 14),
                        })
                      }
                      className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                    />
                  </label>
                )}
                {comp.channel === 'bgm' && (
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#76767d]">Crossfade ms</span>
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={comp.crossfadeMs ?? 600}
                      onChange={(e) =>
                        patchComponent(comp.id, {
                          crossfadeMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                        })
                      }
                      className="w-full h-6 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 font-mono text-[11px]"
                    />
                  </label>
                )}
              </div>
            </div>
          </div>
        );
      }

      case 'Script':
        return (
          <div className="space-y-1.5">
            <input
              value={comp.scriptName}
              onChange={(e) =>
                patchComponent(comp.id, { scriptName: e.target.value })
              }
              className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-1 text-xs font-mono"
            />
            <textarea
              rows={4}
              value={comp.code}
              onChange={(e) => patchComponent(comp.id, { code: e.target.value })}
              className="w-full bg-[#0d0e13] border border-[#2f3035] rounded p-2 font-mono text-[10px] text-[#b4b3bc] outline-none resize-y"
            />
          </div>
        );
    }
  };

  const filteredComponents = ADDABLE_COMPONENTS.filter((item) =>
    item.label.toLowerCase().includes(pickerSearch.trim().toLowerCase())
  );

  return (
    <aside className="w-80 bg-[#1a1b20] border-l border-[#2f3035] flex flex-col shrink-0 min-h-0">
      {/* Header */}
      <div className="h-8 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-[#e07a42]" />
          <span className="font-headline text-[11px] font-semibold uppercase tracking-wider text-[#b4b3bc]">
            Inspector
          </span>
        </div>
        <button
          type="button"
          onClick={() => selectEntity(null)}
          title="Switch to Scene, Fog & HUD Inspector"
          className="px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] font-mono text-[10px] text-[#5cd6ed] cursor-pointer"
        >
          Scene & HUD
        </button>
      </div>

      {/* Scrollable Component Stack */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {/* Live Play-Mode Inspector Indicator */}
        {playState !== 'stopped' && (
          <div className="rounded-md bg-[#3d2d25]/90 border border-[#e07a42] px-2.5 py-1.5 text-[10px] font-mono text-[#ffb692]">
            ● LIVE PLAY INSPECTOR — Values stream live; edits revert cleanly on Stop.
          </div>
        )}

        {/* Linked Prefab Instance Sync Bar */}
        {entity.prefabId && project.assets[entity.prefabId]?.kind === 'prefab' && (
          <div className="rounded-md bg-[#004e5a]/30 border border-[#5cd6ed]/60 p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#5cd6ed]">
              <span className="truncate font-semibold">
                Prefab: {project.assets[entity.prefabId].name}
              </span>
              <button
                type="button"
                onClick={() =>
                  executeCommands(
                    [
                      {
                        type: 'UPDATE_ENTITY',
                        entityId: entity.id,
                        patch: { prefabId: null },
                      },
                    ],
                    `Unlinked "${entity.name}" from prefab.`
                  )
                }
                className="text-[#b4b3bc] hover:text-[#f87171] cursor-pointer"
              >
                Unlink
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                executeCommands(
                  [
                    {
                      type: 'SYNC_PREFAB_INSTANCES',
                      prefabId: entity.prefabId!,
                      sourceEntityId: entity.id,
                    },
                  ],
                  `Applied "${entity.name}" changes to Prefab & synced all linked instances.`
                );
                showToast('Synced all Prefab instances!');
              }}
              className="w-full py-1 rounded bg-[#004e5a] hover:bg-[#5cd6ed] text-white hover:text-[#1a0a00] font-semibold text-[10px] cursor-pointer"
            >
              Apply Overrides & Sync All Instances
            </button>
          </div>
        )}

        {/* 1-Click Helper for Static Sprites */}
        {entity.components.some((c) => c.type === 'SpriteRenderer') &&
          !entity.components.some((c) => c.type === 'CharacterController') && (
            <button
              type="button"
              onClick={() => {
                executeCommands(
                  [
                    {
                      type: 'ADD_COMPONENT',
                      entityId: entity.id,
                      componentType: 'CharacterController',
                    },
                    ...(entity.components.some((c) => c.type === 'Collider')
                      ? []
                      : [
                          {
                            type: 'ADD_COMPONENT' as const,
                            entityId: entity.id,
                            componentType: 'Collider' as const,
                          },
                        ]),
                  ],
                  `Made "${entity.name}" playable (CharacterController + Collider).`
                );
                showToast(`${entity.name} is now playable!`);
              }}
              className="w-full py-1.5 px-2.5 rounded-md bg-[#3d2d25] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] border border-[#e07a42]/70 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>Make Playable Character (1-Click)</span>
            </button>
          )}
        {/* Entity Identity Bar */}
        <div className="bg-[#121318] border border-[#2f3035] rounded-md p-2 space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={entity.visible}
              onChange={(e) =>
                executeCommands([
                  {
                    type: 'UPDATE_ENTITY',
                    entityId: entity.id,
                    patch: { visible: e.target.checked },
                  },
                ])
              }
              title="Entity Visible"
              className="accent-[#e07a42]"
            />
            <input
              value={entity.name}
              onChange={(e) =>
                executeCommands([
                  {
                    type: 'UPDATE_ENTITY',
                    entityId: entity.id,
                    patch: { name: e.target.value },
                  },
                ])
              }
              className="flex-1 bg-[#0d0e13] border border-[#2f3035] focus:border-[#5cd6ed] rounded px-2 py-1 text-xs font-medium text-[#e3e2e8] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const prefabId = generateId('prefab');
                executeCommands(
                  [
                    {
                      type: 'IMPORT_ASSET',
                      asset: {
                        id: prefabId,
                        name: `${entity.name} (Prefab)`,
                        kind: 'prefab',
                        importedAt: Date.now(),
                        template: {
                          name: entity.name,
                          visible: entity.visible,
                          locked: false,
                          transform: JSON.parse(JSON.stringify(entity.transform)),
                          components: JSON.parse(JSON.stringify(entity.components)),
                        },
                      },
                    },
                  ],
                  `Saved "${entity.name}" as reusable Prefab.`
                );
                showToast(`Saved Prefab: ${entity.name}`);
              }}
              title="Save Entity as Reusable Prefab Asset"
              className="p-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[#c084fc] cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Transform Card */}
        <div className="bg-[#121318] border border-[#2f3035] rounded-md overflow-hidden">
          <div className="h-7 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between">
            <span className="font-headline text-[11px] font-semibold text-[#e3e2e8]">
              Transform
            </span>
            <button
              type="button"
              onClick={() =>
                executeCommands([
                  {
                    type: 'UPDATE_TRANSFORM',
                    entityId: entity.id,
                    transform: {
                      position: [0, 0, 0],
                      rotation: [0, 0, 0],
                      scale: [1, 1, 1],
                    },
                  },
                ])
              }
              title="Reset Transform"
              className="p-0.5 rounded hover:bg-[#292a2f] text-[#76767d] hover:text-[#e3e2e8] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
          <div className="p-2.5 space-y-1.5">
            <Vec3Row
              label="Position"
              value={entity.transform.position}
              step={0.25}
              onChange={(position) =>
                executeCommands([
                  { type: 'UPDATE_TRANSFORM', entityId: entity.id, transform: { position } },
                ])
              }
            />
            <Vec3Row
              label="Rotation"
              value={entity.transform.rotation}
              step={5}
              onChange={(rotation) =>
                executeCommands([
                  { type: 'UPDATE_TRANSFORM', entityId: entity.id, transform: { rotation } },
                ])
              }
            />
            <Vec3Row
              label="Scale"
              value={entity.transform.scale}
              step={0.1}
              onChange={(scale) =>
                executeCommands([
                  { type: 'UPDATE_TRANSFORM', entityId: entity.id, transform: { scale } },
                ])
              }
            />
          </div>
        </div>

        {/* Modular Components */}
        {entity.components.map((comp) => (
          <div
            key={comp.id}
            className="bg-[#121318] border border-[#2f3035] rounded-md overflow-hidden"
          >
            <div className="h-7 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between">
              <div className="flex items-center gap-1.5 min-w-0">
                <input
                  type="checkbox"
                  checked={comp.enabled}
                  onChange={(e) =>
                    patchComponent(comp.id, { enabled: e.target.checked })
                  }
                  className="accent-[#e07a42]"
                />
                {componentIcon(comp.type)}
                <span className="font-headline text-[11px] font-semibold text-[#e3e2e8] truncate">
                  {comp.type}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setCopiedComponent(comp);
                    showToast(`Copied ${comp.type} component`);
                  }}
                  title="Copy Component Values"
                  className="p-0.5 rounded hover:bg-[#292a2f] text-[#76767d] hover:text-[#5cd6ed] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    executeCommands(
                      [
                        {
                          type: 'REMOVE_COMPONENT',
                          entityId: entity.id,
                          componentId: comp.id,
                        },
                      ],
                      `Removed ${comp.type} from "${entity.name}".`
                    )
                  }
                  title="Remove Component"
                  className="p-0.5 rounded hover:bg-[#3d2022] text-[#76767d] hover:text-[#f87171] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="p-2.5">{renderComponentFields(comp)}</div>
          </div>
        ))}

        {/* Add / Paste Component Picker */}
        <div className="relative pt-1 space-y-1.5">
          {copiedComponent && (
            <button
              type="button"
              onClick={() => {
                const cloned = {
                  ...(JSON.parse(JSON.stringify(copiedComponent)) as EntityComponent),
                  id: generateId('cmp'),
                };
                executeCommands(
                  [
                    {
                      type: 'ADD_COMPONENT',
                      entityId: entity.id,
                      component: cloned,
                    },
                  ],
                  `Pasted ${cloned.type} onto "${entity.name}".`
                );
                showToast(`Pasted ${cloned.type}`);
              }}
              className="w-full h-7 rounded-md bg-[#004e5a]/50 hover:bg-[#004e5a] border border-[#5cd6ed]/60 text-[11px] font-medium text-[#5cd6ed] hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste {copiedComponent.type} Component</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            className="w-full h-8 rounded-md bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-xs font-medium text-[#e3e2e8] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#e07a42]" />
            <span>Add Component</span>
          </button>

          {pickerOpen && (
            <div className="mt-1.5 bg-[#1e1f24] border border-[#3f4149] rounded-md shadow-xl overflow-hidden">
              <div className="p-1.5 border-b border-[#2f3035] relative">
                <Search className="w-3 h-3 text-[#76767d] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search components..."
                  className="w-full bg-[#0d0e13] border border-[#2f3035] rounded pl-6 pr-2 py-1 text-[11px] text-[#e3e2e8] outline-none"
                />
              </div>
              <div className="max-h-44 overflow-y-auto py-1">
                {filteredComponents.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => {
                      setPickerOpen(false);
                      setPickerSearch('');
                      executeCommands(
                        [
                          {
                            type: 'ADD_COMPONENT',
                            entityId: entity.id,
                            componentType: item.type,
                          },
                        ],
                        `Added ${item.type} to "${entity.name}".`
                      );
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-xs text-[#e3e2e8] hover:bg-[#292a2f] flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      {componentIcon(item.type)}
                      <span>{item.label}</span>
                    </span>
                    <span className="font-mono text-[9px] px-1 rounded bg-[#121318] text-[#76767d]">
                      {item.phase}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

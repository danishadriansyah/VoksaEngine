import {
  Box,
  Camera,
  Code2,
  Grid3X3,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Sliders,
  Sun,
  Target,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getActiveScene } from '../engine/commandDispatcher';
import { resolveTagFrameRange } from '../engine/voksaPixelImporter';
import { useEngineStore } from '../store/useEngineStore';
import type {
  ComponentType,
  EntityComponent,
  SpriteRendererComponent,
} from '../types/components';
import type { SpritesheetAsset, Vec3 } from '../types/project';

const ADDABLE_COMPONENTS: Array<{
  type: ComponentType;
  label: string;
  phase: string;
}> = [
  { type: 'SpriteRenderer', label: 'Sprite Renderer (2D/2.5D)', phase: 'P1' },
  { type: 'MeshRenderer', label: 'Mesh Renderer (Primitive / GLB)', phase: 'P1' },
  { type: 'Light', label: 'Light (Directional / Point)', phase: 'P1' },
  { type: 'Camera', label: 'Camera (Ortho / Perspective)', phase: 'P1' },
  { type: 'Tilemap', label: 'Tilemap / GridMap', phase: 'P2' },
  { type: 'Collider', label: 'Collider (Box / Capsule / Sphere)', phase: 'P2' },
  { type: 'RigidBody', label: 'RigidBody Physics', phase: 'P2' },
  { type: 'AudioSource', label: 'Audio Source', phase: 'P3' },
  { type: 'Script', label: 'Script / Behavior', phase: 'P2' },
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
    case 'Collider':
    case 'RigidBody':
      return <Target className="w-3.5 h-3.5 text-[#4ade80]" />;
    case 'AudioSource':
      return <Volume2 className="w-3.5 h-3.5 text-[#5cd6ed]" />;
    case 'Script':
      return <Code2 className="w-3.5 h-3.5 text-[#e07a42]" />;
  }
}

export function InspectorPanel() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const scene = getActiveScene(project);
  const entity = selectedEntityId ? scene.entities[selectedEntityId] : null;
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

  if (!entity) {
    return (
      <aside className="w-80 bg-[#1a1b20] border-l border-[#2f3035] flex flex-col shrink-0 min-h-0">
        <div className="h-8 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center gap-1.5 shrink-0">
          <Sliders className="w-3.5 h-3.5 text-[#e07a42]" />
          <span className="font-headline text-[11px] font-semibold uppercase tracking-wider text-[#b4b3bc]">
            Scene & Settings
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          <div className="space-y-2">
            <div className="font-headline text-[11px] uppercase tracking-wider text-[#76767d]">
              Active Scene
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
          </div>
        );

      case 'Camera':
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
          </div>
        );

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
            <label className="flex items-center gap-1.5 text-[11px] text-[#b4b3bc] cursor-pointer">
              <input
                type="checkbox"
                checked={comp.isTrigger}
                onChange={(e) =>
                  patchComponent(comp.id, { isTrigger: e.target.checked })
                }
                className="accent-[#e07a42]"
              />
              <span>Is Trigger Volume</span>
            </label>
          </div>
        );

      case 'Tilemap':
        return (
          <div className="space-y-1.5 text-[11px] text-[#b4b3bc]">
            <div className="flex justify-between font-mono">
              <span>Painted Cells:</span>
              <span className="text-[#5cd6ed]">{Object.keys(comp.tiles).length}</span>
            </div>
            <div className="text-[10px] text-[#76767d]">
              Interactive Tilemap / 3D GridMap Brush activates in Phase 2 (schema & PAINT_TILES command ready).
            </div>
          </div>
        );

      case 'RigidBody':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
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
            <div className="flex items-center justify-between text-[11px] text-[#b4b3bc]">
              <span>Volume</span>
              <span className="font-mono">{Math.round(comp.volume * 100)}%</span>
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
        <span className="font-mono text-[10px] text-[#76767d] truncate max-w-[130px]">
          {entity.id}
        </span>
      </div>

      {/* Scrollable Component Stack */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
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
            <div className="p-2.5">{renderComponentFields(comp)}</div>
          </div>
        ))}

        {/* Add Component Picker */}
        <div className="relative pt-1">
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

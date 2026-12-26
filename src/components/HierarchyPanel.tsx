import {
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Grid3X3,
  Image,
  Layers,
  Lock,
  Plus,
  Search,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useState } from 'react';
import { getActiveScene } from '../engine/commandDispatcher';
import { useEngineStore } from '../store/useEngineStore';
import type { EntityNode, EntityPreset } from '../types/project';

const PRESETS: Array<{ preset: EntityPreset; label: string; badge: string }> = [
  { preset: 'empty', label: 'Empty Node', badge: 'Node' },
  { preset: 'billboard25d', label: 'Billboard 2.5D Sprite', badge: 'HD-2D' },
  { preset: 'sprite2d', label: 'Sprite 2D', badge: '2D' },
  { preset: 'mesh3d', label: 'Mesh 3D (Box)', badge: '3D' },
  { preset: 'tilemap', label: 'Tilemap / GridMap', badge: 'Grid' },
  { preset: 'parallax', label: 'Parallax Background', badge: 'BG' },
  { preset: 'movingPlatform', label: 'Moving Platform (One-Way)', badge: 'Plat' },
  { preset: 'pathRoute', label: 'Waypoint Path2D/3D Route', badge: 'Path' },
  { preset: 'pushCrate', label: 'Pushable Puzzle Crate', badge: 'Box' },
  { preset: 'pressurePlate', label: 'Pressure Plate Switch', badge: 'Sw' },
  { preset: 'cutscene', label: 'Cutscene Sequencer', badge: 'Cine' },
  { preset: 'slope', label: 'Walkable Slope / Ramp', badge: 'Ramp' },
  { preset: 'camera', label: 'Camera', badge: 'Cam' },
  { preset: 'directionalLight', label: 'Directional Light', badge: 'Light' },
  { preset: 'pointLight', label: 'Point Light', badge: 'Light' },
  { preset: 'particle', label: 'Particle VFX Emitter', badge: 'VFX' },
  { preset: 'dialogueNpc', label: 'Dialogue NPC Shrine', badge: 'NPC' },
  { preset: 'enemy', label: 'Shadow Slime Enemy', badge: 'AI' },
  { preset: 'portal', label: 'Scene Portal / Goal', badge: 'LvL' },
  { preset: 'projectile', label: 'Projectile Bolt', badge: 'Atk' },
  { preset: 'trigger', label: 'Trigger Collider', badge: 'Phys' },
];

function getEntityIcon(node: EntityNode) {
  const types = new Set(node.components.map((c) => c.type));
  if (types.has('SpriteRenderer')) return <Image className="w-3.5 h-3.5 text-[#ffb692]" />;
  if (types.has('ParticleEmitter')) return <Sparkles className="w-3.5 h-3.5 text-[#e07a42]" />;
  if (types.has('Light')) return <Sun className="w-3.5 h-3.5 text-[#fbbf24]" />;
  if (types.has('Camera')) return <Camera className="w-3.5 h-3.5 text-[#5cd6ed]" />;
  if (types.has('Tilemap')) return <Grid3X3 className="w-3.5 h-3.5 text-[#4ade80]" />;
  if (types.has('MeshRenderer')) return <Box className="w-3.5 h-3.5 text-[#9aa4c2]" />;
  if (types.has('Collider')) return <Target className="w-3.5 h-3.5 text-[#fbbf24]" />;
  return <Layers className="w-3.5 h-3.5 text-[#76767d]" />;
}

export function HierarchyPanel() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const selectedEntityIds = useEngineStore((s) => s.selectedEntityIds);
  const selectEntity = useEngineStore((s) => s.selectEntity);
  const selectEntities = useEngineStore((s) => s.selectEntities);
  const duplicateEntity = useEngineStore((s) => s.duplicateEntity);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | 'ROOT' | null>(null);

  const scene = getActiveScene(project);
  const firstSpriteAsset = Object.values(project.assets).find(
    (a) => a.kind === 'spritesheet'
  );
  const slimeSpriteAsset =
    project.assets['asset_shadow_slime'] ?? firstSpriteAsset;

  const handleCreate = (preset: EntityPreset, label: string) => {
    setMenuOpen(false);
    const useSpriteAsset =
      preset === 'enemy'
        ? slimeSpriteAsset?.id
        : preset === 'sprite2d' || preset === 'billboard25d'
          ? firstSpriteAsset?.id
          : undefined;
    executeCommands(
      [
        {
          type: 'CREATE_ENTITY',
          name: label,
          preset,
          assetId: useSpriteAsset,
          parentId: null,
        },
      ],
      `Created ${label}.`
    );
  };

  const commitRename = (entityId: string) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (trimmed) {
      executeCommands([{ type: 'UPDATE_ENTITY', entityId, patch: { name: trimmed } }]);
    }
  };

  const handleDropOnEntity = (targetId: string | null) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDropTargetId(null);
      return;
    }
    executeCommands(
      [{ type: 'REPARENT_ENTITY', entityId: draggedId, newParentId: targetId }],
      `Reparented entity.`
    );
    setDraggedId(null);
    setDropTargetId(null);
  };

  const query = search.trim().toLowerCase();

  const matchesSubtree = (entityId: string): boolean => {
    const node = scene.entities[entityId];
    if (!node) return false;
    if (!query || node.name.toLowerCase().includes(query)) return true;
    return node.childIds.some((cid) => matchesSubtree(cid));
  };

  const renderNode = (entityId: string, depth: number) => {
    const node = scene.entities[entityId];
    if (!node || !matchesSubtree(entityId)) return null;

    const isSelected =
      selectedEntityId === node.id || selectedEntityIds.includes(node.id);
    const hasChildren = node.childIds.length > 0;
    const isCollapsed = Boolean(collapsed[node.id]) && !query;
    const isDropTarget = dropTargetId === node.id;

    return (
      <div key={node.id}>
        <div
          draggable
          onDragStart={(e) => {
            setDraggedId(node.id);
            e.dataTransfer.setData('text/voksa-entity', node.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (draggedId && draggedId !== node.id) {
              setDropTargetId(node.id);
            }
          }}
          onDragLeave={() => {
            if (dropTargetId === node.id) setDropTargetId(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleDropOnEntity(node.id);
          }}
          onClick={(e) =>
            selectEntity(node.id, {
              additive: e.ctrlKey || e.metaKey || e.shiftKey,
            })
          }
          onDoubleClick={() => {
            setRenamingId(node.id);
            setRenameDraft(node.name);
          }}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`group flex items-center gap-1 pr-1.5 h-7 text-xs cursor-pointer border-l-2 transition-colors ${
            isDropTarget
              ? 'bg-[#004e5a] border-[#5cd6ed] text-white'
              : isSelected
                ? 'bg-[#292a2f] border-[#5cd6ed] text-[#e3e2e8]'
                : 'border-transparent hover:bg-[#23242b] text-[#b4b3bc]'
          } ${!node.visible ? 'opacity-50' : ''}`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) {
                setCollapsed((prev) => ({ ...prev, [node.id]: !prev[node.id] }));
              }
            }}
            className={`w-4 h-4 flex items-center justify-center shrink-0 ${
              hasChildren ? 'text-[#76767d] hover:text-[#e3e2e8]' : 'invisible'
            }`}
          >
            {isCollapsed ? (
              <ChevronRight className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>

          <span className="shrink-0">{getEntityIcon(node)}</span>

          {renamingId === node.id ? (
            <input
              autoFocus
              value={renameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => commitRename(node.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(node.id);
                if (e.key === 'Escape') setRenamingId(null);
              }}
              className="flex-1 min-w-0 bg-[#0d0e13] border border-[#e07a42] rounded px-1 py-0 text-xs text-[#e3e2e8] outline-none"
            />
          ) : (
            <span className="flex-1 truncate">{node.name}</span>
          )}

          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                executeCommands([
                  {
                    type: 'UPDATE_ENTITY',
                    entityId: node.id,
                    patch: { visible: !node.visible },
                  },
                ]);
              }}
              title={node.visible ? 'Hide' : 'Show'}
              className="p-0.5 rounded hover:bg-[#34343a] text-[#b4b3bc]"
            >
              {node.visible ? (
                <Eye className="w-3 h-3" />
              ) : (
                <EyeOff className="w-3 h-3 text-[#f87171]" />
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                executeCommands([
                  {
                    type: 'UPDATE_ENTITY',
                    entityId: node.id,
                    patch: { locked: !node.locked },
                  },
                ]);
              }}
              title={node.locked ? 'Unlock' : 'Lock'}
              className="p-0.5 rounded hover:bg-[#34343a] text-[#b4b3bc]"
            >
              {node.locked ? (
                <Lock className="w-3 h-3 text-[#fbbf24]" />
              ) : (
                <Unlock className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                duplicateEntity(node.id);
              }}
              title="Duplicate (Ctrl+D)"
              className="p-0.5 rounded hover:bg-[#34343a] text-[#b4b3bc] hover:text-[#5cd6ed]"
            >
              <Copy className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                executeCommands(
                  [{ type: 'DELETE_ENTITY', entityId: node.id }],
                  `Deleted "${node.name}".`
                );
              }}
              title="Delete Entity"
              className="p-0.5 rounded hover:bg-[#3d2022] text-[#b4b3bc] hover:text-[#f87171]"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <div>{node.childIds.map((cid) => renderNode(cid, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <aside className="w-60 bg-[#1a1b20] border-r border-[#2f3035] flex flex-col shrink-0 min-h-0">
      {/* Header */}
      <div className="h-8 px-2.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between shrink-0 relative">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3 h-3 text-[#e07a42]" />
          <span className="font-headline text-[11px] font-semibold uppercase tracking-wider text-[#b4b3bc]">
            Hierarchy
          </span>
          <span className="font-mono text-[10px] text-[#76767d]">
            ({Object.keys(scene.entities).length})
          </span>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          title="Add Entity"
          className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-[#292a2f] hover:bg-[#e07a42] text-[#e3e2e8] hover:text-[#1a0a00] border border-[#2f3035] transition-colors cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>Add</span>
        </button>

        {menuOpen && (
          <div className="absolute right-2 top-8 z-30 w-52 bg-[#1e1f24] border border-[#3f4149] rounded-md shadow-xl py-1">
            {PRESETS.map((item) => (
              <button
                key={item.preset}
                type="button"
                onClick={() => handleCreate(item.preset, item.label)}
                className="w-full px-2.5 py-1.5 text-left text-xs text-[#e3e2e8] hover:bg-[#292a2f] flex items-center justify-between cursor-pointer"
              >
                <span>{item.label}</span>
                <span className="font-mono text-[10px] px-1 rounded bg-[#121318] text-[#76767d]">
                  {item.badge}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Search */}
      <div className="p-1.5 border-b border-[#2f3035] shrink-0 space-y-1.5">
        <div className="relative">
          <Search className="w-3 h-3 text-[#76767d] absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter entities..."
            className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#5cd6ed] rounded pl-6 pr-2 py-1 text-[11px] text-[#e3e2e8] placeholder-[#76767d] outline-none"
          />
        </div>
        {selectedEntityIds.length > 1 && (
          <div className="flex items-center justify-between gap-1 bg-[#004e5a]/35 border border-[#5cd6ed]/50 rounded px-1.5 py-1 text-[10px]">
            <span className="font-mono text-[#5cd6ed] font-semibold">
              {selectedEntityIds.length} selected
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Toggle Visibility for Selected"
                onClick={() => {
                  const targets = selectedEntityIds
                    .map((id) => scene.entities[id])
                    .filter(Boolean);
                  const anyVisible = targets.some((t) => t.visible);
                  executeCommands(
                    targets.map((t) => ({
                      type: 'UPDATE_ENTITY' as const,
                      entityId: t.id,
                      patch: { visible: !anyVisible },
                    })),
                    `Toggled visibility for ${targets.length} entities.`
                  );
                }}
                className="px-1.5 py-0.5 rounded bg-[#1e1f24] hover:bg-[#292a2f] text-[#e3e2e8] cursor-pointer"
              >
                Vis
              </button>
              <button
                type="button"
                title="Delete All Selected (Undo-safe)"
                onClick={() => {
                  const ids = selectedEntityIds.filter((id) => scene.entities[id]);
                  if (ids.length === 0) return;
                  executeCommands(
                    ids.map((entityId) => ({ type: 'DELETE_ENTITY' as const, entityId })),
                    `Deleted ${ids.length} selected entities.`
                  );
                  selectEntities([]);
                }}
                className="px-1.5 py-0.5 rounded bg-[#3d2022] hover:bg-[#f87171] text-[#f87171] hover:text-[#1a0a00] cursor-pointer"
              >
                Del
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Entity Tree */}
      <div
        className={`flex-1 overflow-y-auto py-1 ${
          dropTargetId === 'ROOT' ? 'bg-[#004e5a]/30' : ''
        }`}
        onClick={() => {
          if (menuOpen) setMenuOpen(false);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (draggedId) setDropTargetId('ROOT');
        }}
        onDragLeave={() => {
          if (dropTargetId === 'ROOT') setDropTargetId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropOnEntity(null);
        }}
      >
        {scene.rootIds.length === 0 ? (
          <div className="px-3 py-6 text-center text-[11px] text-[#76767d]">
            Scene is empty. Click <strong>+ Add</strong> or drag a Voksa Pixel sprite
            into the viewport.
          </div>
        ) : (
          scene.rootIds.map((rootId) => renderNode(rootId, 0))
        )}
      </div>

      <div className="px-2 py-1 border-t border-[#2f3035] bg-[#121318] text-[10px] text-[#76767d] flex justify-between">
        <span>Drag to reparent</span>
        <span>Dbl-click rename</span>
      </div>
    </aside>
  );
}

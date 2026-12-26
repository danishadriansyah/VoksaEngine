import { GitBranch, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { generateId, getActiveScene } from '../engine/commandDispatcher';
import {
  createStarterVisualScriptGraph,
  getVisualNodeCategory,
  VISUAL_NODE_CATALOG,
} from '../engine/visualScriptGraph';
import { useEngineStore } from '../store/useEngineStore';
import type {
  EventGraphComponent,
  VisualNodeKind,
  VisualScriptEdge,
  VisualScriptNode,
} from '../types/components';

const NODE_W = 172;
const NODE_H = 74;

function getOutputPortCoords(
  node: VisualScriptNode,
  port: 'out' | 'true' | 'false'
): { x: number; y: number } {
  const x = node.x + NODE_W;
  if (port === 'true') return { x, y: node.y + 32 };
  if (port === 'false') return { x, y: node.y + 54 };
  return { x, y: node.y + 38 };
}

function getInputPortCoords(node: VisualScriptNode): { x: number; y: number } {
  return { x: node.x, y: node.y + 38 };
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(40, Math.abs(x2 - x1) * 0.55);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function VisualScriptDock() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const canvasRef = useRef<HTMLDivElement>(null);
  const [addKind, setAddKind] = useState<VisualNodeKind>('action_add_score');
  const [dragNode, setDragNode] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [connecting, setConnecting] = useState<{
    fromNodeId: string;
    fromPort: 'out' | 'true' | 'false';
    mouseX: number;
    mouseY: number;
  } | null>(null);

  const scene = getActiveScene(project);
  const entity = selectedEntityId ? scene.entities[selectedEntityId] : null;
  const graphComp = entity?.components.find(
    (c): c is EventGraphComponent => c.type === 'EventGraph'
  );

  if (!entity) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#0d0e13] text-xs text-[#76767d]">
        Select an entity in the Hierarchy to edit its Node-Based Visual Script (Blueprint).
      </div>
    );
  }

  if (!graphComp) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 bg-[#0d0e13] text-xs text-[#b4b3bc]">
        <div>
          <span className="text-[#5cd6ed] font-semibold">{entity.name}</span> does not have an{' '}
          <span className="font-mono text-[#ffb692]">EventGraph</span> component yet.
        </div>
        <button
          type="button"
          onClick={() => {
            const starter = createStarterVisualScriptGraph();
            executeCommands(
              [
                {
                  type: 'ADD_COMPONENT',
                  entityId: entity.id,
                  component: {
                    id: generateId('cmp'),
                    type: 'EventGraph',
                    enabled: true,
                    rules: [],
                    nodes: starter.nodes,
                    edges: starter.edges,
                  },
                },
              ],
              `Added Blueprint Visual Script to "${entity.name}".`
            );
          }}
          className="px-3 py-1.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>+ Create Blueprint Graph on {entity.name}</span>
        </button>
      </div>
    );
  }

  const nodes = graphComp.nodes ?? [];
  const edges = graphComp.edges ?? [];

  const commitGraph = (
    nextNodes: VisualScriptNode[],
    nextEdges: VisualScriptEdge[],
    label?: string
  ) => {
    executeCommands(
      [
        {
          type: 'UPDATE_COMPONENT',
          entityId: entity.id,
          componentId: graphComp.id,
          patch: { nodes: nextNodes, edges: nextEdges },
        },
      ],
      label
    );
  };

  const addNode = () => {
    const item =
      VISUAL_NODE_CATALOG.find((c) => c.kind === addKind) ?? VISUAL_NODE_CATALOG[0];
    const nextNode: VisualScriptNode = {
      id: generateId('vn'),
      kind: item.kind,
      label: item.label,
      x: 32 + (nodes.length % 4) * 195,
      y: 22 + Math.floor(nodes.length / 4) * 96,
      param: item.defaultParam,
    };
    commitGraph([...nodes, nextNode], edges, `Added Blueprint node "${item.label}".`);
  };

  const deleteNode = (nodeId: string) => {
    commitGraph(
      nodes.filter((n) => n.id !== nodeId),
      edges.filter((e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId),
      'Deleted Blueprint node.'
    );
  };

  const connectEdge = (
    fromNodeId: string,
    fromPort: 'out' | 'true' | 'false',
    toNodeId: string
  ) => {
    if (fromNodeId === toNodeId) return;
    const dup = edges.some(
      (e) =>
        e.fromNodeId === fromNodeId &&
        e.fromPort === fromPort &&
        e.toNodeId === toNodeId
    );
    if (dup) return;
    const nextEdge: VisualScriptEdge = {
      id: generateId('ve'),
      fromNodeId,
      fromPort,
      toNodeId,
    };
    commitGraph(nodes, [...edges, nextEdge], 'Connected Blueprint wire.');
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = e.clientX - rect.left + (canvasRef.current?.scrollLeft ?? 0);
    const cy = e.clientY - rect.top + (canvasRef.current?.scrollTop ?? 0);

    if (dragNode) {
      const nx = Math.max(8, Math.round(cx - dragNode.offsetX));
      const ny = Math.max(8, Math.round(cy - dragNode.offsetY));
      commitGraph(
        nodes.map((n) => (n.id === dragNode.id ? { ...n, x: nx, y: ny } : n)),
        edges
      );
    } else if (connecting) {
      setConnecting((prev) => (prev ? { ...prev, mouseX: cx, mouseY: cy } : null));
    }
  };

  const handleCanvasPointerUp = () => {
    if (dragNode) setDragNode(null);
    if (connecting) setConnecting(null);
  };

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  return (
    <div className="flex-1 flex flex-col bg-[#0d0e13] overflow-hidden min-h-0">
      {/* Toolbar */}
      <div className="h-8 px-2.5 bg-[#1a1b20] border-b border-[#2f3035] flex items-center justify-between gap-2 shrink-0 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[#5cd6ed] font-semibold truncate max-w-[130px]">
            {entity.name}
          </span>
          <select
            value={addKind}
            onChange={(e) => setAddKind(e.target.value as VisualNodeKind)}
            className="bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-0.5 text-[11px] text-[#e3e2e8]"
          >
            <optgroup label="Triggers (Copper)">
              {VISUAL_NODE_CATALOG.filter((c) => c.category === 'trigger').map((c) => (
                <option key={c.kind} value={c.kind}>
                  {c.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Conditions (Amber)">
              {VISUAL_NODE_CATALOG.filter((c) => c.category === 'condition').map((c) => (
                <option key={c.kind} value={c.kind}>
                  {c.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Actions (Cyan)">
              {VISUAL_NODE_CATALOG.filter((c) => c.category === 'action').map((c) => (
                <option key={c.kind} value={c.kind}>
                  {c.label}
                </option>
              ))}
            </optgroup>
          </select>
          <button
            type="button"
            onClick={addNode}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-[10px] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add Node</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-[#76767d]">
            Drag port → In to wire · Click wire to cut
          </span>
          <button
            type="button"
            onClick={() => {
              const starter = createStarterVisualScriptGraph();
              commitGraph(starter.nodes, starter.edges, 'Loaded starter Blueprint graph.');
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#292a2f] hover:bg-[#35373e] border border-[#2f3035] text-[#ffb692] text-[10px] cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>Sample Graph</span>
          </button>
        </div>
      </div>

      {/* Interactive Blueprint Canvas */}
      <div
        ref={canvasRef}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerLeave={handleCanvasPointerUp}
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(92,214,237,0.14) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
        className="flex-1 relative overflow-auto select-none"
      >
        <div className="relative min-w-[960px] min-h-[260px]">
          {/* SVG Cubic Bézier Wire Layer */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            {edges.map((edge) => {
              const from = nodeMap.get(edge.fromNodeId);
              const to = nodeMap.get(edge.toNodeId);
              if (!from || !to) return null;
              const p1 = getOutputPortCoords(from, edge.fromPort);
              const p2 = getInputPortCoords(to);
              const stroke =
                edge.fromPort === 'true'
                  ? '#4ade80'
                  : edge.fromPort === 'false'
                    ? '#f87171'
                    : '#5cd6ed';
              return (
                <path
                  key={edge.id}
                  d={bezierPath(p1.x, p1.y, p2.x, p2.y)}
                  fill="none"
                  stroke={stroke}
                  strokeWidth="2.2"
                  className="pointer-events-auto cursor-pointer hover:stroke-white"
                  onClick={() =>
                    commitGraph(
                      nodes,
                      edges.filter((e) => e.id !== edge.id),
                      'Removed Blueprint wire.'
                    )
                  }
                >
                  <title>Click to disconnect wire</title>
                </path>
              );
            })}
            {connecting && (() => {
              const from = nodeMap.get(connecting.fromNodeId);
              if (!from) return null;
              const p1 = getOutputPortCoords(from, connecting.fromPort);
              return (
                <path
                  d={bezierPath(p1.x, p1.y, connecting.mouseX, connecting.mouseY)}
                  fill="none"
                  stroke="#ffb692"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
              );
            })()}
          </svg>

          {/* Draggable Node Cards */}
          {nodes.map((node) => {
            const cat = getVisualNodeCategory(node.kind);
            const catalogItem = VISUAL_NODE_CATALOG.find((c) => c.kind === node.kind);
            const headerBg =
              cat === 'trigger'
                ? 'bg-[#e07a42]/25 border-[#e07a42] text-[#ffb692]'
                : cat === 'condition'
                  ? 'bg-[#fbbf24]/20 border-[#fbbf24] text-[#fde047]'
                  : 'bg-[#004e5a]/60 border-[#5cd6ed] text-[#5cd6ed]';
            return (
              <div
                key={node.id}
                style={{
                  left: node.x,
                  top: node.y,
                  width: NODE_W,
                  minHeight: NODE_H,
                }}
                onPointerUp={(e) => {
                  if (connecting && cat !== 'trigger') {
                    e.stopPropagation();
                    connectEdge(connecting.fromNodeId, connecting.fromPort, node.id);
                    setConnecting(null);
                  }
                }}
                className="absolute rounded-md bg-[#1a1b20] border border-[#3f4149] shadow-lg text-[10px]"
              >
                {/* Header (Drag Handle) */}
                <div
                  onPointerDown={(e) => {
                    const rect = canvasRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const cx = e.clientX - rect.left + (canvasRef.current?.scrollLeft ?? 0);
                    const cy = e.clientY - rect.top + (canvasRef.current?.scrollTop ?? 0);
                    setDragNode({
                      id: node.id,
                      offsetX: cx - node.x,
                      offsetY: cy - node.y,
                    });
                  }}
                  className={`px-2 py-1 rounded-t-md border-b flex items-center justify-between cursor-grab active:cursor-grabbing ${headerBg}`}
                >
                  <span className="font-headline font-semibold truncate">{node.label}</span>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => deleteNode(node.id)}
                    className="text-[#b4b3bc] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>

                {/* Body */}
                <div className="p-1.5 relative">
                  <input
                    value={node.param}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      commitGraph(
                        nodes.map((n) =>
                          n.id === node.id ? { ...n, param: e.target.value } : n
                        ),
                        edges
                      )
                    }
                    placeholder={catalogItem?.paramPlaceholder ?? 'value'}
                    className="w-full bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 font-mono text-[10px] text-[#e3e2e8] outline-none"
                  />
                </div>

                {/* Input Port (left) */}
                {cat !== 'trigger' && (
                  <button
                    type="button"
                    title="Input Port (drop wire here)"
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      if (connecting) {
                        connectEdge(connecting.fromNodeId, connecting.fromPort, node.id);
                        setConnecting(null);
                      }
                    }}
                    className="absolute -left-2 top-[32px] w-3.5 h-3.5 rounded-full bg-[#121318] border-2 border-[#5cd6ed] hover:bg-[#5cd6ed] cursor-crosshair"
                  />
                )}

                {/* Output Port(s) (right) */}
                {cat === 'condition' ? (
                  <>
                    <button
                      type="button"
                      title="True Branch — drag to connect"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const p = getOutputPortCoords(node, 'true');
                        setConnecting({
                          fromNodeId: node.id,
                          fromPort: 'true',
                          mouseX: p.x + 20,
                          mouseY: p.y,
                        });
                      }}
                      className="absolute -right-2 top-[26px] w-3.5 h-3.5 rounded-full bg-[#121318] border-2 border-[#4ade80] hover:bg-[#4ade80] cursor-crosshair"
                    />
                    <button
                      type="button"
                      title="False Branch — drag to connect"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const p = getOutputPortCoords(node, 'false');
                        setConnecting({
                          fromNodeId: node.id,
                          fromPort: 'false',
                          mouseX: p.x + 20,
                          mouseY: p.y,
                        });
                      }}
                      className="absolute -right-2 top-[48px] w-3.5 h-3.5 rounded-full bg-[#121318] border-2 border-[#f87171] hover:bg-[#f87171] cursor-crosshair"
                    />
                  </>
                ) : (
                  <button
                    type="button"
                    title="Output — drag to connect"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const p = getOutputPortCoords(node, 'out');
                      setConnecting({
                        fromNodeId: node.id,
                        fromPort: 'out',
                        mouseX: p.x + 20,
                        mouseY: p.y,
                      });
                    }}
                    className="absolute -right-2 top-[32px] w-3.5 h-3.5 rounded-full bg-[#121318] border-2 border-[#ffb692] hover:bg-[#ffb692] cursor-crosshair"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

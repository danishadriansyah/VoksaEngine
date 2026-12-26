import {
  Flame,
  FolderOpen,
  Gem,
  Heart,
  KeyRound,
  MessageSquare,
  Move,
  Pause,
  Play,
  RotateCcw,
  Save,
  Shield,
  Skull,
  Sparkles,
  Sword,
  Trophy,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RuntimeUiSnapshot } from '../runtime/GameplayRuntime';
import type { HudConfig, HudPos, InventorySlot } from '../types/project';

interface HudCanvasOverlayProps {
  projectName?: string;
  playActive: boolean;
  previewInEditor: boolean;
  hudEditMode: boolean;
  editorHud: HudConfig;
  runtimeUi: RuntimeUiSnapshot | null;
  hasCharacterController: boolean;
  onAdvanceDialogue: (choiceId?: string) => void;
  onCloseDialogue: () => void;
  onUpdateHudPatch?: (patch: Partial<HudConfig>) => void;
  onExitHudEdit?: () => void;
  onRestartPlay?: () => void;
  onSaveSlot?: () => void;
  onLoadSlot?: () => void;
  onStartFromTitle?: () => void;
  onTogglePause?: () => void;
  onSelectHotbar?: (index: number) => void;
  onUseHotbar?: (index: number) => void;
  showTouchControls?: boolean;
  onVirtualKey?: (code: string, down: boolean) => void;
}

function renderItemIcon(icon: InventorySlot['icon']) {
  switch (icon) {
    case 'sword':
      return <Sword className="w-4 h-4 text-[#ffb692]" />;
    case 'potion':
      return <Heart className="w-4 h-4 text-[#f87171]" />;
    case 'key':
      return <KeyRound className="w-4 h-4 text-[#fbbf24]" />;
    case 'fireball':
      return <Flame className="w-4 h-4 text-[#e07a42]" />;
    case 'shield':
      return <Shield className="w-4 h-4 text-[#5cd6ed]" />;
    case 'gem':
    default:
      return <Gem className="w-4 h-4 text-[#c084fc]" />;
  }
}

type DragTarget =
  | { kind: 'hp' }
  | { kind: 'score' }
  | { kind: 'banner' }
  | { kind: 'custom'; id: string };

export function HudCanvasOverlay({
  projectName = 'Voksa Game',
  playActive,
  previewInEditor,
  hudEditMode,
  editorHud,
  runtimeUi,
  hasCharacterController,
  onAdvanceDialogue,
  onCloseDialogue,
  onUpdateHudPatch,
  onExitHudEdit,
  onRestartPlay,
  onSaveSlot,
  onLoadSlot,
  onStartFromTitle,
  onTogglePause,
  onSelectHotbar,
  onUseHotbar,
  showTouchControls = false,
  onVirtualKey,
}: HudCanvasOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hud = playActive && runtimeUi ? runtimeUi.hud : editorHud;
  const activeDialogue = playActive ? runtimeUi?.activeDialogue ?? null : null;
  const interactPrompt = playActive ? runtimeUi?.interactPrompt ?? null : null;
  const gameStatus = playActive ? runtimeUi?.gameStatus ?? 'playing' : 'playing';
  const sceneFadeActive = playActive && Boolean(runtimeUi?.sceneFadeActive);
  const statusToast = playActive ? runtimeUi?.statusToast ?? null : null;

  const isDesigning = !playActive && hudEditMode;
  const [dragPos, setDragPos] = useState<{ key: string; x: number; y: number } | null>(
    null
  );
  const [typedLen, setTypedLen] = useState(0);
  const fullText = activeDialogue?.node.text ?? '';

  useEffect(() => {
    if (!activeDialogue) {
      setTypedLen(0);
      return;
    }
    setTypedLen(0);
    const interval = setInterval(() => {
      setTypedLen((prev) => {
        if (prev >= fullText.length) {
          clearInterval(interval);
          return fullText.length;
        }
        return prev + 2;
      });
    }, 18);
    return () => clearInterval(interval);
  }, [activeDialogue?.assetId, activeDialogue?.node.id, fullText]);

  const showHud = hud.enabled && (playActive || previewInEditor || isDesigning);
  if (!showHud && !playActive) return null;

  const hpPos: HudPos = hud.hpPos ?? { x: 2, y: 12 };
  const scorePos: HudPos = hud.scorePos ?? { x: 82, y: 12 };
  const bannerPos: HudPos = hud.bannerPos ?? { x: 42, y: 12 };

  const startDragWidget = (
    target: DragTarget,
    startX: number,
    startY: number,
    e: React.MouseEvent
  ) => {
    if (!isDesigning || !containerRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = containerRef.current.getBoundingClientRect();
    const originClientX = e.clientX;
    const originClientY = e.clientY;
    const targetKey = target.kind === 'custom' ? `custom:${target.id}` : target.kind;

    let latestX = startX;
    let latestY = startY;

    const onMove = (ev: MouseEvent) => {
      const dxPct = ((ev.clientX - originClientX) / Math.max(1, rect.width)) * 100;
      const dyPct = ((ev.clientY - originClientY) / Math.max(1, rect.height)) * 100;
      latestX = Math.max(0, Math.min(88, Math.round((startX + dxPct) * 2) / 2));
      latestY = Math.max(2, Math.min(90, Math.round((startY + dyPct) * 2) / 2));
      setDragPos({ key: targetKey, x: latestX, y: latestY });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setDragPos(null);

      if (!onUpdateHudPatch) return;
      if (target.kind === 'hp') {
        onUpdateHudPatch({ hpPos: { x: latestX, y: latestY } });
      } else if (target.kind === 'score') {
        onUpdateHudPatch({ scorePos: { x: latestX, y: latestY } });
      } else if (target.kind === 'banner') {
        onUpdateHudPatch({ bannerPos: { x: latestX, y: latestY } });
      } else if (target.kind === 'custom') {
        const nextWidgets = (hud.customWidgets ?? []).map((w) =>
          w.id === target.id ? { ...w, x: latestX, y: latestY } : w
        );
        onUpdateHudPatch({ customWidgets: nextWidgets });
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const resolvePos = (key: string, fallback: HudPos): HudPos => {
    if (dragPos && dragPos.key === key) return { x: dragPos.x, y: dragPos.y };
    return fallback;
  };

  const effHpPos = resolvePos('hp', hpPos);
  const effScorePos = resolvePos('score', scorePos);
  const effBannerPos = resolvePos('banner', bannerPos);

  const hpPct =
    hud.hpMax > 0 ? Math.max(0, Math.min(100, (hud.hpCurrent / hud.hpMax) * 100)) : 0;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 pointer-events-none z-20 overflow-hidden"
    >
      {/* Visual HUD Designer Grid Guide */}
      {isDesigning && (
        <div
          className="absolute inset-0 pointer-events-none z-10"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(92,214,237,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(92,214,237,0.12) 1px, transparent 1px)',
            backgroundSize: '10% 10%',
          }}
        >
          <div className="absolute top-12 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2 px-3 py-1 rounded-full bg-[#004e5a]/95 border border-[#5cd6ed] font-mono text-[10px] text-white shadow-lg">
            <Move className="w-3 h-3 text-[#5cd6ed]" />
            <span>HUD Layout Designer — Drag widgets to position</span>
            {onExitHudEdit && (
              <button
                type="button"
                onClick={onExitHudEdit}
                className="px-1.5 py-0.5 rounded bg-[#121318] text-[#ffb692] hover:bg-[#292a2f] cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </div>
      )}

      {/* Scene Transition Fade Veil */}
      <div
        className={`absolute inset-0 bg-[#07080d] transition-opacity duration-300 pointer-events-none z-30 ${
          sceneFadeActive ? 'opacity-90' : 'opacity-0'
        }`}
      />

      {/* Phase 21: Cinematic Cutscene Letterbox Bars */}
      <div
        className={`absolute top-0 inset-x-0 bg-black transition-all duration-300 pointer-events-none z-25 ${
          playActive && runtimeUi?.cutsceneLetterbox ? 'h-12' : 'h-0'
        }`}
      />
      <div
        className={`absolute bottom-0 inset-x-0 bg-black transition-all duration-300 pointer-events-none z-25 ${
          playActive && runtimeUi?.cutsceneLetterbox ? 'h-12' : 'h-0'
        }`}
      />

      {/* Positioned HUD Widgets */}
      {showHud && (
        <>
          {hud.showHpBar && (
            <div
              onMouseDown={(e) =>
                startDragWidget({ kind: 'hp' }, effHpPos.x, effHpPos.y, e)
              }
              style={{ left: `${effHpPos.x}%`, top: `${effHpPos.y}%` }}
              className={`absolute z-20 bg-[#121318]/90 backdrop-blur border rounded-md px-2.5 py-1.5 min-w-[185px] shadow-lg ${
                isDesigning
                  ? 'border-[#5cd6ed] border-dashed cursor-grab active:cursor-grabbing pointer-events-auto'
                  : 'border-[#2f3035]'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                <span className="flex items-center gap-1 font-bold text-[#e3e2e8]">
                  <Heart className="w-3 h-3 text-[#f87171] fill-[#f87171]" />
                  {hud.hpLabel}
                </span>
                <span className="tabular-nums text-[#b4b3bc]">
                  {Math.round(hud.hpCurrent)} / {Math.round(hud.hpMax)}
                </span>
              </div>
              <div className="h-2 w-full bg-[#0d0e13] rounded-full overflow-hidden border border-[#2f3035]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor:
                      hpPct <= 25 ? '#f87171' : hud.hpColor || '#4ade80',
                  }}
                />
              </div>
              {isDesigning && (
                <div className="mt-1 font-mono text-[9px] text-[#5cd6ed]">
                  HP ({effHpPos.x}%, {effHpPos.y}%)
                </div>
              )}
            </div>
          )}

          {(hud.bannerText || isDesigning) && (
            <div
              onMouseDown={(e) =>
                startDragWidget({ kind: 'banner' }, effBannerPos.x, effBannerPos.y, e)
              }
              style={{ left: `${effBannerPos.x}%`, top: `${effBannerPos.y}%` }}
              className={`absolute z-20 px-3 py-1 rounded bg-[#3d2d25]/90 border font-headline text-xs font-semibold text-[#ffb692] shadow-lg ${
                isDesigning
                  ? 'border-[#5cd6ed] border-dashed cursor-grab active:cursor-grabbing pointer-events-auto'
                  : 'border-[#e07a42]'
              }`}
            >
              {hud.bannerText || 'Banner Slot'}
            </div>
          )}

          {hud.showScore && (
            <div
              onMouseDown={(e) =>
                startDragWidget({ kind: 'score' }, effScorePos.x, effScorePos.y, e)
              }
              style={{ left: `${effScorePos.x}%`, top: `${effScorePos.y}%` }}
              className={`absolute z-20 bg-[#121318]/90 backdrop-blur border rounded-md px-3 py-1.5 flex items-center gap-2 shadow-lg ${
                isDesigning
                  ? 'border-[#5cd6ed] border-dashed cursor-grab active:cursor-grabbing pointer-events-auto'
                  : 'border-[#2f3035]'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-[#e07a42]" />
              <div className="font-mono text-xs tabular-nums whitespace-nowrap">
                <span className="text-[#76767d] mr-1.5">{hud.scoreLabel}</span>
                <span className="text-[#ffb692] font-bold">{hud.scoreValue}</span>
              </div>
            </div>
          )}

          {/* Custom User-Designed HUD Text Widgets */}
          {(hud.customWidgets ?? []).map((w) => {
            const p = resolvePos(`custom:${w.id}`, { x: w.x, y: w.y });
            return (
              <div
                key={w.id}
                onMouseDown={(e) =>
                  startDragWidget({ kind: 'custom', id: w.id }, p.x, p.y, e)
                }
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  color: w.color || '#e3e2e8',
                  backgroundColor: w.bgColor || 'rgba(18,19,24,0.88)',
                }}
                className={`absolute z-20 px-2.5 py-1 rounded border font-mono text-xs shadow-lg whitespace-nowrap ${
                  isDesigning
                    ? 'border-[#5cd6ed] border-dashed cursor-grab active:cursor-grabbing pointer-events-auto'
                    : 'border-[#2f3035]'
                }`}
              >
                {w.text}
              </div>
            );
          })}
        </>
      )}

      {/* Phase 22: Dynamic Minimap Radar Overlay */}
      {showHud && hud.showMinimap && runtimeUi?.minimap && (
        <div className="absolute top-14 right-3 z-20 rounded-md bg-[#0d0e13]/90 backdrop-blur border border-[#5cd6ed]/60 p-1.5 shadow-xl pointer-events-none">
          <div className="flex items-center justify-between font-mono text-[8px] text-[#5cd6ed] mb-1 px-0.5">
            <span>MINIMAP</span>
            <span className="text-[#76767d]">
              {Math.round(runtimeUi.minimap.centerX)},{Math.round(runtimeUi.minimap.centerY)}
            </span>
          </div>
          <svg
            width="116"
            height="84"
            viewBox="0 0 116 84"
            className="bg-[#121318] rounded border border-[#2f3035]"
          >
            {runtimeUi.minimap.blips.map((b, idx) => {
              const range = runtimeUi.minimap!.range || 16;
              const sx = 58 + ((b.x - runtimeUi.minimap!.centerX) / range) * 52;
              const sy = 42 - ((b.y - runtimeUi.minimap!.centerY) / range) * 38;
              if (sx < 2 || sx > 114 || sy < 2 || sy > 82) return null;
              if (b.kind === 'tile') {
                return (
                  <rect
                    key={idx}
                    x={sx - 1.5}
                    y={sy - 1.5}
                    width={3}
                    height={3}
                    fill="#383c4d"
                  />
                );
              }
              const fill =
                b.kind === 'player'
                  ? '#5cd6ed'
                  : b.kind === 'enemy'
                    ? '#f87171'
                    : b.kind === 'portal'
                      ? '#e07a42'
                      : b.kind === 'npc'
                        ? '#4ade80'
                        : '#fbbf24';
              const r = b.kind === 'player' ? 3 : 2.3;
              return <circle key={idx} cx={sx} cy={sy} r={r} fill={fill} />;
            })}
          </svg>
        </div>
      )}

      {/* Play Mode Quick Save / Load / Pause Pills & Status Toast */}
      {playActive && (
        <div className="absolute bottom-10 right-3 z-20 flex flex-col items-end gap-1.5">
          {onSaveSlot && onLoadSlot && (
            <div className="flex items-center gap-1 pointer-events-auto">
              {onTogglePause && (
                <button
                  type="button"
                  onClick={onTogglePause}
                  title="Pause Menu (Esc / P)"
                  className="flex items-center gap-1 px-2 py-1 rounded bg-[#121318]/90 hover:bg-[#292a2f] border border-[#2f3035] font-mono text-[10px] text-[#b4b3bc] hover:text-[#e3e2e8] cursor-pointer"
                >
                  <Pause className="w-3 h-3 text-[#e07a42]" />
                  <span>Menu</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSaveSlot}
                title="Quick Save Slot 1 (F5)"
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#121318]/90 hover:bg-[#292a2f] border border-[#2f3035] font-mono text-[10px] text-[#b4b3bc] hover:text-[#e3e2e8] cursor-pointer"
              >
                <Save className="w-3 h-3 text-[#5cd6ed]" />
                <span>F5</span>
              </button>
              <button
                type="button"
                onClick={onLoadSlot}
                title="Quick Load Slot 1 (F9)"
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#121318]/90 hover:bg-[#292a2f] border border-[#2f3035] font-mono text-[10px] text-[#b4b3bc] hover:text-[#e3e2e8] cursor-pointer"
              >
                <FolderOpen className="w-3 h-3 text-[#ffb692]" />
                <span>F9</span>
              </button>
            </div>
          )}

          {statusToast && (
            <div className="px-3 py-1 rounded bg-[#004e5a]/95 border border-[#5cd6ed] font-mono text-[11px] font-semibold text-white shadow-lg">
              {statusToast}
            </div>
          )}
        </div>
      )}

      {/* Mobile / Virtual Touch Controls Overlay */}
      {playActive &&
        showTouchControls &&
        onVirtualKey &&
        !activeDialogue &&
        gameStatus === 'playing' && (
          <div className="absolute inset-x-4 bottom-16 z-25 flex items-end justify-between pointer-events-none select-none">
            {/* Left Virtual D-Pad */}
            <div className="grid grid-cols-3 gap-1 pointer-events-auto">
              <div />
              <button
                type="button"
                onPointerDown={() => onVirtualKey('KeyW', true)}
                onPointerUp={() => onVirtualKey('KeyW', false)}
                onPointerLeave={() => onVirtualKey('KeyW', false)}
                onPointerCancel={() => onVirtualKey('KeyW', false)}
                className="w-11 h-11 rounded-lg bg-[#121318]/85 active:bg-[#e07a42] border border-[#3f4149] text-[#e3e2e8] active:text-[#1a0a00] font-mono text-xs font-bold touch-none"
              >
                ▲
              </button>
              <div />
              <button
                type="button"
                onPointerDown={() => onVirtualKey('KeyA', true)}
                onPointerUp={() => onVirtualKey('KeyA', false)}
                onPointerLeave={() => onVirtualKey('KeyA', false)}
                onPointerCancel={() => onVirtualKey('KeyA', false)}
                className="w-11 h-11 rounded-lg bg-[#121318]/85 active:bg-[#e07a42] border border-[#3f4149] text-[#e3e2e8] active:text-[#1a0a00] font-mono text-xs font-bold touch-none"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualKey('KeyS', true)}
                onPointerUp={() => onVirtualKey('KeyS', false)}
                onPointerLeave={() => onVirtualKey('KeyS', false)}
                onPointerCancel={() => onVirtualKey('KeyS', false)}
                className="w-11 h-11 rounded-lg bg-[#121318]/85 active:bg-[#e07a42] border border-[#3f4149] text-[#e3e2e8] active:text-[#1a0a00] font-mono text-xs font-bold touch-none"
              >
                ▼
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualKey('KeyD', true)}
                onPointerUp={() => onVirtualKey('KeyD', false)}
                onPointerLeave={() => onVirtualKey('KeyD', false)}
                onPointerCancel={() => onVirtualKey('KeyD', false)}
                className="w-11 h-11 rounded-lg bg-[#121318]/85 active:bg-[#e07a42] border border-[#3f4149] text-[#e3e2e8] active:text-[#1a0a00] font-mono text-xs font-bold touch-none"
              >
                ▶
              </button>
            </div>

            {/* Right Action Cluster */}
            <div className="grid grid-cols-3 gap-2 pointer-events-auto">
              <button
                type="button"
                onPointerDown={() => onVirtualKey('ShiftLeft', true)}
                onPointerUp={() => onVirtualKey('ShiftLeft', false)}
                onPointerLeave={() => onVirtualKey('ShiftLeft', false)}
                onPointerCancel={() => onVirtualKey('ShiftLeft', false)}
                className="w-12 h-12 rounded-full bg-[#241f3a]/90 active:bg-[#a78bfa] border border-[#a78bfa] text-[#ddd6fe] active:text-[#1a0a00] font-mono text-[10px] font-bold touch-none"
              >
                DASH
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualKey('KeyE', true)}
                onPointerUp={() => onVirtualKey('KeyE', false)}
                onPointerLeave={() => onVirtualKey('KeyE', false)}
                onPointerCancel={() => onVirtualKey('KeyE', false)}
                className="w-12 h-12 rounded-full bg-[#004e5a]/90 active:bg-[#5cd6ed] border border-[#5cd6ed] text-white active:text-[#1a0a00] font-mono text-[10px] font-bold touch-none"
              >
                ACT
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualKey('KeyK', true)}
                onPointerUp={() => onVirtualKey('KeyK', false)}
                onPointerLeave={() => onVirtualKey('KeyK', false)}
                onPointerCancel={() => onVirtualKey('KeyK', false)}
                className="w-12 h-12 rounded-full bg-[#1e1f24]/90 active:bg-[#ffb692] border border-[#e07a42] text-[#ffb692] active:text-[#1a0a00] font-mono text-[10px] font-bold touch-none"
              >
                BOLT
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualKey('KeyJ', true)}
                onPointerUp={() => onVirtualKey('KeyJ', false)}
                onPointerLeave={() => onVirtualKey('KeyJ', false)}
                onPointerCancel={() => onVirtualKey('KeyJ', false)}
                className="w-12 h-12 rounded-full bg-[#3d2d25]/90 active:bg-[#e07a42] border border-[#ffb692] text-[#ffb692] active:text-[#1a0a00] font-mono text-[10px] font-bold touch-none"
              >
                ATK
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualKey('Space', true)}
                onPointerUp={() => onVirtualKey('Space', false)}
                onPointerLeave={() => onVirtualKey('Space', false)}
                onPointerCancel={() => onVirtualKey('Space', false)}
                className="w-12 h-12 rounded-full bg-[#e07a42]/90 active:bg-[#ffb692] border border-[#ffb692] text-[#1a0a00] font-mono text-[10px] font-bold touch-none"
              >
                JUMP
              </button>
            </div>
          </div>
        )}

      {/* Interactive Inventory Hotbar (Keys 1-5 select, Q/U or click to use) */}
      {showHud &&
        hud.showHotbar &&
        (hud.hotbarSlots?.length ?? 0) > 0 &&
        !activeDialogue &&
        gameStatus === 'playing' && (
          <div className="absolute bottom-9 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-[#121318]/90 backdrop-blur border border-[#2f3035] rounded-lg px-2 py-1.5 shadow-xl pointer-events-auto">
            {(hud.hotbarSlots ?? []).slice(0, 5).map((slot, idx) => {
              const active = (hud.activeHotbarIndex ?? 0) === idx;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => {
                    if (active && onUseHotbar) onUseHotbar(idx);
                    else if (onSelectHotbar) onSelectHotbar(idx);
                  }}
                  title={`${slot.name} [${idx + 1}] — Click again or press Q to use`}
                  className={`relative w-11 h-11 rounded-md border flex flex-col items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3d2d25] border-[#e07a42] ring-1 ring-[#ffb692]/60'
                      : 'bg-[#1a1b20] border-[#2f3035] hover:border-[#5cd6ed]'
                  } ${slot.count <= 0 ? 'opacity-40' : ''}`}
                >
                  <span className="absolute top-0.5 left-1 font-mono text-[8px] text-[#76767d]">
                    {idx + 1}
                  </span>
                  {renderItemIcon(slot.icon)}
                  <span className="absolute bottom-0.5 right-1 font-mono text-[9px] font-bold text-[#e3e2e8]">
                    x{slot.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

      {/* Interactive Title Screen Overlay */}
      {playActive && gameStatus === 'title' && (
        <div className="absolute inset-0 bg-[#090a10]/86 backdrop-blur-[4px] flex items-center justify-center pointer-events-auto z-40">
          <div className="w-full max-w-md rounded-xl border-2 border-[#e07a42] bg-[#1a1b20]/95 p-7 text-center shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#5cd6ed]">
                Voksa Engine Interactive
              </div>
              <h1 className="font-headline text-2xl font-bold tracking-wide text-[#ffb692]">
                {projectName}
              </h1>
              {hud.titleSubtitle && (
                <p className="text-xs text-[#b4b3bc]">{hud.titleSubtitle}</p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onStartFromTitle}
                className="w-full py-2.5 rounded-md bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Game [Enter]</span>
              </button>
              {onLoadSlot && (
                <button
                  type="button"
                  onClick={onLoadSlot}
                  className="w-full py-2 rounded-md bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-xs text-[#e3e2e8] cursor-pointer"
                >
                  Continue Saved Game [F9]
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Pause Menu Overlay */}
      {playActive && gameStatus === 'paused' && (
        <div className="absolute inset-0 bg-[#0a0b10]/78 backdrop-blur-[3px] flex items-center justify-center pointer-events-auto z-40">
          <div className="w-full max-w-xs rounded-xl border border-[#5cd6ed] bg-[#1a1b20] p-5 text-center shadow-2xl space-y-3">
            <h2 className="font-headline text-base font-bold uppercase tracking-wider text-[#5cd6ed]">
              Paused
            </h2>
            <div className="flex flex-col gap-2">
              {onTogglePause && (
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="w-full py-2 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs cursor-pointer"
                >
                  Resume [Esc]
                </button>
              )}
              {onSaveSlot && (
                <button
                  type="button"
                  onClick={onSaveSlot}
                  className="w-full py-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-xs text-[#e3e2e8] cursor-pointer"
                >
                  Quick Save [F5]
                </button>
              )}
              {onLoadSlot && (
                <button
                  type="button"
                  onClick={onLoadSlot}
                  className="w-full py-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-xs text-[#e3e2e8] cursor-pointer"
                >
                  Load Save [F9]
                </button>
              )}
              {onRestartPlay && (
                <button
                  type="button"
                  onClick={onRestartPlay}
                  className="w-full py-1.5 rounded bg-[#3d2022] hover:bg-[#f87171] text-[#fca5a5] hover:text-[#1a0a00] border border-[#f87171]/50 text-xs cursor-pointer"
                >
                  Restart Level
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Game Over / Victory Full-Screen Overlay */}
      {playActive && (gameStatus === 'game_over' || gameStatus === 'victory') && (
        <div className="absolute inset-0 bg-[#0a0b10]/82 backdrop-blur-[3px] flex items-center justify-center pointer-events-auto z-40">
          <div
            className={`w-full max-w-sm rounded-xl border-2 p-6 text-center shadow-2xl space-y-4 ${
              gameStatus === 'victory'
                ? 'bg-[#1a1b20] border-[#e07a42]'
                : 'bg-[#1a1619] border-[#f87171]'
            }`}
          >
            <div className="flex justify-center">
              {gameStatus === 'victory' ? (
                <div className="w-12 h-12 rounded-full bg-[#3d2d25] border border-[#e07a42] flex items-center justify-center">
                  <Trophy className="w-6 h-6 text-[#ffb692]" />
                </div>
              ) : (
                <div className="w-12 h-12 rounded-full bg-[#3d2022] border border-[#f87171] flex items-center justify-center">
                  <Skull className="w-6 h-6 text-[#f87171]" />
                </div>
              )}
            </div>

            <div className="space-y-1">
              <h2
                className={`font-headline text-xl font-bold uppercase tracking-wider ${
                  gameStatus === 'victory' ? 'text-[#ffb692]' : 'text-[#f87171]'
                }`}
              >
                {gameStatus === 'victory' ? 'Sanctum Cleared!' : 'Game Over'}
              </h2>
              <p className="text-xs text-[#b4b3bc]">
                {gameStatus === 'victory'
                  ? 'You conquered all levels and claimed the Forge Relic.'
                  : 'Your knight fell in battle. Rise again!'}
              </p>
            </div>

            <div className="bg-[#121318] border border-[#2f3035] rounded-lg py-2.5 px-4 flex items-center justify-around font-mono text-xs">
              <div>
                <div className="text-[10px] text-[#76767d]">FINAL {hud.scoreLabel}</div>
                <div className="text-base font-bold text-[#ffb692]">
                  {hud.scoreValue}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#76767d]">HP LEFT</div>
                <div className="text-base font-bold text-[#4ade80]">
                  {Math.round(hud.hpCurrent)}
                </div>
              </div>
            </div>

            <div className="flex gap-2 justify-center">
              {onRestartPlay && (
                <button
                  type="button"
                  onClick={onRestartPlay}
                  className="px-4 py-2 rounded-md bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{gameStatus === 'victory' ? 'Play Again' : 'Retry'}</span>
                </button>
              )}
              {onLoadSlot && (
                <button
                  type="button"
                  onClick={onLoadSlot}
                  className="px-3 py-2 rounded-md bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-xs text-[#e3e2e8] cursor-pointer"
                >
                  Load Slot [F9]
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Area: Warning / Interact Prompt / Dialogue Box */}
      <div className="absolute bottom-9 inset-x-3 flex flex-col items-center gap-2 z-20">
        {playActive && !hasCharacterController && (
          <div className="px-3 py-1 rounded bg-[#3d2022]/95 border border-[#f87171] text-[11px] font-mono text-[#fca5a5]">
            No CharacterController in scene — select your sprite and click &quot;Make Playable Character&quot;
          </div>
        )}

        {playActive && interactPrompt && !activeDialogue && gameStatus === 'playing' && (
          <div className="px-3 py-1 rounded-full bg-[#004e5a]/95 border border-[#5cd6ed] text-xs font-mono text-white shadow-lg flex items-center gap-1.5 animate-pulse">
            <MessageSquare className="w-3.5 h-3.5 text-[#5cd6ed]" />
            <span>{interactPrompt}</span>
          </div>
        )}

        {activeDialogue && gameStatus === 'playing' && (
          <div className="w-full max-w-xl bg-[#121318]/95 backdrop-blur border-2 border-[#e07a42] rounded-lg p-3.5 shadow-2xl pointer-events-auto">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#5cd6ed]" />
                <span className="font-headline text-xs font-bold uppercase tracking-wider text-[#ffb692]">
                  {activeDialogue.node.speaker}
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseDialogue}
                className="font-mono text-[10px] text-[#76767d] hover:text-[#e3e2e8] cursor-pointer"
              >
                [ESC] Close
              </button>
            </div>

            <p className="text-xs text-[#e3e2e8] leading-relaxed min-h-[2.4rem]">
              {fullText.slice(0, typedLen)}
              {typedLen < fullText.length && (
                <span className="inline-block w-1.5 h-3 bg-[#e07a42] ml-0.5 animate-pulse" />
              )}
            </p>

            {activeDialogue.node.choices && activeDialogue.node.choices.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {activeDialogue.node.choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => onAdvanceDialogue(choice.id)}
                    className="px-3 py-1.5 rounded bg-[#292a2f] hover:bg-[#e07a42] text-[#e3e2e8] hover:text-[#1a0a00] border border-[#3f4149] hover:border-[#ffb692] text-xs font-medium transition-colors cursor-pointer"
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => onAdvanceDialogue()}
                  className="px-3 py-1 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-mono text-[11px] font-bold cursor-pointer"
                >
                  {activeDialogue.node.nextNodeId ? 'Continue [Space / E] →' : 'Finish [Space / E]'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

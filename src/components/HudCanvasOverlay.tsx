import {
  Flame,
  FolderOpen,
  Heart,
  MessageSquare,
  RotateCcw,
  Save,
  Skull,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RuntimeUiSnapshot } from '../runtime/GameplayRuntime';
import type { HudConfig } from '../types/project';

interface HudCanvasOverlayProps {
  playActive: boolean;
  previewInEditor: boolean;
  editorHud: HudConfig;
  runtimeUi: RuntimeUiSnapshot | null;
  hasCharacterController: boolean;
  onAdvanceDialogue: (choiceId?: string) => void;
  onCloseDialogue: () => void;
  onRestartPlay?: () => void;
  onSaveSlot?: () => void;
  onLoadSlot?: () => void;
}

export function HudCanvasOverlay({
  playActive,
  previewInEditor,
  editorHud,
  runtimeUi,
  hasCharacterController,
  onAdvanceDialogue,
  onCloseDialogue,
  onRestartPlay,
  onSaveSlot,
  onLoadSlot,
}: HudCanvasOverlayProps) {
  const hud = playActive && runtimeUi ? runtimeUi.hud : editorHud;
  const activeDialogue = playActive ? runtimeUi?.activeDialogue ?? null : null;
  const interactPrompt = playActive ? runtimeUi?.interactPrompt ?? null : null;
  const gameStatus = playActive ? runtimeUi?.gameStatus ?? 'playing' : 'playing';
  const sceneFadeActive = playActive && Boolean(runtimeUi?.sceneFadeActive);
  const statusToast = playActive ? runtimeUi?.statusToast ?? null : null;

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

  const showHud = hud.enabled && (playActive || previewInEditor);
  if (!showHud && !playActive) return null;

  const hpPct =
    hud.hpMax > 0 ? Math.max(0, Math.min(100, (hud.hpCurrent / hud.hpMax) * 100)) : 0;

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-3 z-20">
      {/* Scene Transition Fade Veil */}
      <div
        className={`absolute inset-0 bg-[#07080d] transition-opacity duration-300 pointer-events-none z-30 ${
          sceneFadeActive ? 'opacity-90' : 'opacity-0'
        }`}
      />

      {/* Top HUD Row: HP Bar + Scene/Toast + Score & Save/Load */}
      {showHud ? (
        <div className="flex items-start justify-between gap-3 mt-9 relative z-20">
          {hud.showHpBar ? (
            <div className="bg-[#121318]/90 backdrop-blur border border-[#2f3035] rounded-md px-2.5 py-1.5 min-w-[185px] shadow-lg">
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
            </div>
          ) : (
            <div />
          )}

          <div className="flex flex-col items-center gap-1">
            {hud.bannerText && (
              <div className="px-3 py-1 rounded bg-[#3d2d25]/90 border border-[#e07a42] font-headline text-xs font-semibold text-[#ffb692] shadow-lg">
                {hud.bannerText}
              </div>
            )}
            {statusToast && (
              <div className="px-3 py-1 rounded bg-[#004e5a]/95 border border-[#5cd6ed] font-mono text-[11px] font-semibold text-white shadow-lg">
                {statusToast}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {playActive && onSaveSlot && onLoadSlot && (
              <div className="flex items-center gap-1 pointer-events-auto">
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

            {hud.showScore && (
              <div className="bg-[#121318]/90 backdrop-blur border border-[#2f3035] rounded-md px-3 py-1.5 flex items-center gap-2 shadow-lg">
                <Flame className="w-3.5 h-3.5 text-[#e07a42]" />
                <div className="font-mono text-xs tabular-nums">
                  <span className="text-[#76767d] mr-1.5">{hud.scoreLabel}</span>
                  <span className="text-[#ffb692] font-bold">{hud.scoreValue}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div />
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
      <div className="flex flex-col items-center gap-2 mb-7 relative z-20">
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

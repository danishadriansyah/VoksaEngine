import { Flame, Heart, MessageSquare, Sparkles } from 'lucide-react';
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
}

export function HudCanvasOverlay({
  playActive,
  previewInEditor,
  editorHud,
  runtimeUi,
  hasCharacterController,
  onAdvanceDialogue,
  onCloseDialogue,
}: HudCanvasOverlayProps) {
  const hud = playActive && runtimeUi ? runtimeUi.hud : editorHud;
  const activeDialogue = playActive ? runtimeUi?.activeDialogue ?? null : null;
  const interactPrompt = playActive ? runtimeUi?.interactPrompt ?? null : null;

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
      {/* Top HUD Row: HP Bar + Score */}
      {showHud ? (
        <div className="flex items-start justify-between gap-3 mt-9">
          {hud.showHpBar ? (
            <div className="bg-[#121318]/90 backdrop-blur border border-[#2f3035] rounded-md px-2.5 py-1.5 min-w-[180px] shadow-lg">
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
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor: hud.hpColor || '#4ade80',
                  }}
                />
              </div>
            </div>
          ) : (
            <div />
          )}

          {hud.bannerText && (
            <div className="px-3 py-1 rounded bg-[#3d2d25]/90 border border-[#e07a42] font-headline text-xs font-semibold text-[#ffb692] shadow-lg">
              {hud.bannerText}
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
      ) : (
        <div />
      )}

      {/* Bottom Area: Warning / Interact Prompt / Dialogue Box */}
      <div className="flex flex-col items-center gap-2 mb-7">
        {playActive && !hasCharacterController && (
          <div className="px-3 py-1 rounded bg-[#3d2022]/95 border border-[#f87171] text-[11px] font-mono text-[#fca5a5]">
            No CharacterController in scene — select your sprite and Add Component → CharacterController
          </div>
        )}

        {playActive && interactPrompt && !activeDialogue && (
          <div className="px-3 py-1 rounded-full bg-[#004e5a]/95 border border-[#5cd6ed] text-xs font-mono text-white shadow-lg flex items-center gap-1.5 animate-pulse">
            <MessageSquare className="w-3.5 h-3.5 text-[#5cd6ed]" />
            <span>{interactPrompt}</span>
          </div>
        )}

        {activeDialogue && (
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

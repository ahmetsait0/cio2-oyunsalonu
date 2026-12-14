'use client';

import { useCafeStore } from '@/stores/use-cafe-store';
import { useSocialStore } from '@/stores/use-social-store';

/**
 * Ekran ortası sade crosshair noktası, bağlama duyarlı [E]/[R] etkileşim etiketi,
 * şaplak kırmızı flaş vinyeti ve toast bildirimleri.
 */
export function CrosshairAndPrompt() {
  const posture = useCafeStore((s) => s.posture);
  const isPaused = useCafeStore((s) => s.isPaused);
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPointerLocked = useCafeStore((s) => s.isPointerLocked);
  const hoveredPrompt = useCafeStore((s) => s.hoveredPrompt);
  const toast = useCafeStore((s) => s.toast);
  const slapFlashActive = useSocialStore((s) => s.slapFlashActive);

  const showCrosshair = hasEnteredCafe && !isPaused && posture === 'STANDING';
  const hasTarget = Boolean(hoveredPrompt);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Şaplak Yiyince Kısa Kırmızı Kenar Flaşı */}
      <div
        className={`fixed inset-0 transition-opacity duration-300 ${
          slapFlashActive ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          boxShadow: 'inset 0 0 110px 36px rgba(225, 29, 72, 0.55)',
        }}
      />

      {/* Crosshair Noktası */}
      {showCrosshair && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`rounded-full transition-all duration-150 ${
              hasTarget
                ? 'h-2.5 w-2.5 bg-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.9)] ring-2 ring-amber-200/60'
                : 'h-1.5 w-1.5 bg-amber-100/85 shadow-[0_0_4px_rgba(0,0,0,0.85)]'
            }`}
          />
        </div>
      )}

      {/* Etkileşim Etiketi ([E] Otur / [E] Çay Doldur / [R] Şaplak At) */}
      {showCrosshair && hoveredPrompt && (
        <div className="absolute left-1/2 top-[56%] -translate-x-1/2">
          <div className="flex flex-col gap-1.5 rounded-xl border border-amber-300/35 bg-[#1b110b]/88 px-3.5 py-2 text-amber-50 shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <kbd className="flex h-6 min-w-6 items-center justify-center rounded-md border border-amber-300/50 bg-amber-400/20 px-1.5 font-mono text-xs font-bold text-amber-200">
                {hoveredPrompt.primaryKey}
              </kbd>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold tracking-wide text-amber-50">
                  {hoveredPrompt.primaryLabel}
                </span>
                {(hoveredPrompt.disabledReason || hoveredPrompt.subtitle) && (
                  <span className="text-[11px] text-amber-200/75">
                    {hoveredPrompt.disabledReason ?? hoveredPrompt.subtitle}
                  </span>
                )}
              </div>
            </div>

            {hoveredPrompt.secondaryKey && hoveredPrompt.secondaryLabel && (
              <div className="flex items-center gap-2 border-t border-amber-200/15 pt-1.5">
                <kbd
                  className={`flex h-5 min-w-5 items-center justify-center rounded border px-1 font-mono text-[10px] font-bold ${
                    hoveredPrompt.targetId === 'prop_vintage_radio' ||
                    hoveredPrompt.targetId === 'prop_crt_tv'
                      ? 'border-amber-300/50 bg-amber-400/20 text-amber-200'
                      : 'border-rose-300/50 bg-rose-500/20 text-rose-200'
                  }`}
                >
                  {hoveredPrompt.secondaryKey}
                </kbd>
                <span
                  className={`text-xs font-medium ${
                    hoveredPrompt.targetId === 'prop_vintage_radio' ||
                    hoveredPrompt.targetId === 'prop_crt_tv'
                      ? 'text-amber-100'
                      : 'text-rose-100'
                  }`}
                >
                  {hoveredPrompt.secondaryLabel}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Kalktıktan sonra fare kilidi açık değilse zarif alt ipucu */}
      {showCrosshair && !isPointerLocked && !toast && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2">
          <div className="rounded-full border border-amber-300/25 bg-[#1a1009]/75 px-3.5 py-1 text-xs text-amber-200/85 backdrop-blur-md">
            Fareyle etrafa bakmak için ekrana tıkla
          </div>
        </div>
      )}

      {/* Kısa Bilgi Bildirimi (Toast) */}
      {toast && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2">
          <div className="rounded-lg border border-amber-400/30 bg-[#1a1009]/92 px-4 py-2 text-sm text-amber-100 shadow-lg backdrop-blur-md">
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}

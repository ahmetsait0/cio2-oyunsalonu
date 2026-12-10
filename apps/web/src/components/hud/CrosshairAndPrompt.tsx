'use client';

import { useCafeStore } from '@/stores/use-cafe-store';

/**
 * Ekran ortası sade crosshair noktası, bağlama duyarlı [E] etkileşim etiketi ve toast bildirimleri.
 */
export function CrosshairAndPrompt() {
  const posture = useCafeStore((s) => s.posture);
  const isPaused = useCafeStore((s) => s.isPaused);
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPointerLocked = useCafeStore((s) => s.isPointerLocked);
  const hoveredPrompt = useCafeStore((s) => s.hoveredPrompt);
  const toast = useCafeStore((s) => s.toast);

  const showCrosshair = hasEnteredCafe && !isPaused && posture === 'STANDING';
  const hasTarget = Boolean(hoveredPrompt);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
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

      {/* Etkileşim Etiketi ([E] Otur / [E] Kapıyı Aç) */}
      {showCrosshair && hoveredPrompt && (
        <div className="absolute left-1/2 top-[56%] -translate-x-1/2">
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-300/35 bg-[#1b110b]/85 px-3.5 py-2 text-amber-50 shadow-xl backdrop-blur-md">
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
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2">
          <div className="rounded-lg border border-amber-400/30 bg-[#1a1009]/90 px-4 py-2 text-sm text-amber-100 shadow-lg backdrop-blur-md">
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import { useCafeStore } from '@/stores/use-cafe-store';
import { useRadioStore } from '@/stores/use-radio-store';

/**
 * Radyo şarkısı değiştiğinde veya açıldığında sağ üstte 3 saniyeliğine görünen minimal bildirim.
 */
export function RadioNowPlayingToast() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const posture = useCafeStore((s) => s.posture);
  const banner = useRadioStore((s) => s.nowPlayingBanner);

  if (!hasEnteredCafe || isPaused || !banner) {
    return null;
  }

  return (
    <div
      key={banner.seq}
      className={`pointer-events-none fixed right-3 z-30 select-none transition-all duration-300 ${
        posture === 'SEATED' ? 'top-28' : 'top-3'
      }`}
    >
      <div className="flex items-center gap-2.5 rounded-2xl border border-amber-300/45 bg-[#1a1009]/92 px-3.5 py-2 text-xs text-amber-100 shadow-2xl backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
        <span className="font-semibold text-amber-200">📻 Çalıyor:</span>
        <span className="max-w-[230px] truncate font-medium text-amber-50">{banner.title}</span>
      </div>
    </div>
  );
}

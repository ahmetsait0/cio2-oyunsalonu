'use client';

import { useEffect } from 'react';
import { BEVERAGE_CATALOG, type BeverageKey } from '@kafe101/shared';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useSocialStore } from '@/stores/use-social-store';

const BEVERAGE_LIST: readonly BeverageKey[] = [
  'tea',
  'oralet_orange',
  'oralet_kiwi',
  'oralet_banana',
  'kusburnu',
  'ihlamur',
  'turkish_coffee',
];

/**
 * Çaycı Hüseyin Usta Sıcak İçecek Sipariş Menüsü.
 * Çay, Portakallı/Kivili/Muzlu Oralet, Kuşburnu ve Ihlamur siparişi verir.
 */
export function BeverageOrderModal() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const playMode = useMultiplayerStore((s) => s.playMode);

  const beverageMenuOpen = useSocialStore((s) => s.beverageMenuOpen);
  const setBeverageMenuOpen = useSocialStore((s) => s.setBeverageMenuOpen);
  const orderBeverage = useSocialStore((s) => s.orderBeverage);

  useEffect(() => {
    if (!beverageMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setBeverageMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [beverageMenuOpen, setBeverageMenuOpen]);

  if (!hasEnteredCafe || isPaused || !beverageMenuOpen) {
    return null;
  }

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm select-none">
      <div className="w-full max-w-md rounded-3xl border-2 border-amber-400/45 bg-gradient-to-b from-[#2a190f] via-[#20120a] to-[#150c07] p-5 text-amber-50 shadow-2xl">
        <div className="flex items-start justify-between border-b border-amber-300/20 pb-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              Çaycı Hüseyin Usta
            </p>
            <h2 className="mt-0.5 font-serif text-xl font-bold text-amber-100">
              Ne İçersin Abim?
            </h2>
            <p className="mt-0.5 text-xs text-amber-200/75">
              İnce belli bardakta sıcacık servis edilir.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBeverageMenuOpen(false)}
            className="cursor-pointer rounded-xl border border-amber-300/25 bg-white/5 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-white/10"
          >
            Kapat
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {BEVERAGE_LIST.map((key) => {
            const item = BEVERAGE_CATALOG[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => orderBeverage(key, playMode)}
                className="flex cursor-pointer items-center gap-3 rounded-2xl border border-amber-300/25 bg-black/30 p-3 text-left transition hover:border-amber-300/70 hover:bg-amber-500/15"
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 text-lg shadow-inner"
                  style={{ backgroundColor: item.color }}
                >
                  {item.emoji}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-amber-50">{item.label}</p>
                  <p className="text-[10px] text-amber-200/70">
                    {key === 'turkish_coffee' ? 'Fincan + Soğuk Su' : 'İnce Belli Bardak'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

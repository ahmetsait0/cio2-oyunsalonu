'use client';

import { useEffect, useState } from 'react';
import { BEVERAGE_CATALOG, SOCIAL_CONSTANTS, type QuickEmoteId } from '@kafe101/shared';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { getBrewStatusLabel, useSocialStore } from '@/stores/use-social-store';

const EMOTE_IDS: readonly QuickEmoteId[] = [1, 2, 3, 4];

/**
 * Faz 5 Sosyal Yaşam, Envanter, Çay Durumu, Hızlı Reaksiyonlar (1-4, H) ve 3D Ses Kontrol HUD'ı.
 */
export function SocialHud() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const posture = useCafeStore((s) => s.posture);
  const activeSeatIndex = useCafeStore((s) => s.activeSeatIndex);
  const activeTable = useCafeStore((s) => s.activeTable);

  const playMode = useMultiplayerStore((s) => s.playMode);
  const localPlayerName = useMultiplayerStore((s) => s.localPlayerName);

  const props = useSocialStore((s) => s.props);
  const localHeldItem = useSocialStore((s) => s.localHeldItem);
  const socialFeed = useSocialStore((s) => s.socialFeed);
  const soundMuted = useSocialStore((s) => s.soundMuted);
  const waiterNearby = useSocialStore((s) => s.waiterNearby);
  const setBeverageMenuOpen = useSocialStore((s) => s.setBeverageMenuOpen);
  const toggleSoundMuted = useSocialStore((s) => s.toggleSoundMuted);
  const sipTea = useSocialStore((s) => s.sipTea);
  const dropHeldPropNearest = useSocialStore((s) => s.dropHeldPropNearest);
  const wave = useSocialStore((s) => s.wave);
  const sendQuickEmote = useSocialStore((s) => s.sendQuickEmote);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!hasEnteredCafe) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasEnteredCafe]);

  if (!hasEnteredCafe || isPaused) {
    return null;
  }

  const recentFeed = socialFeed.filter((item) => nowMs - item.timestampMs < 8000);

  const heldGlass =
    localHeldItem?.kind === 'tea_glass'
      ? props.glasses.find((g) => g.id === localHeldItem.id) ?? null
      : null;

  const seatedCoasterGlass =
    posture === 'SEATED'
      ? activeTable === 'tavla'
        ? props.glasses.find(
            (g) =>
              g.location === 'surface' &&
              g.surfaceSlotId === 'side_north_0' &&
              g.fillLevel > 0.01
          ) ?? null
        : activeSeatIndex !== null
          ? props.glasses.find(
              (g) =>
                g.location === 'surface' &&
                g.surfaceSlotId === `okey_coaster_${activeSeatIndex}` &&
                g.fillLevel > 0.01
            ) ?? null
          : null
      : null;

  const heldBev = heldGlass ? BEVERAGE_CATALOG[heldGlass.beverage] ?? BEVERAGE_CATALOG.tea : null;
  const seatedBev = seatedCoasterGlass
    ? BEVERAGE_CATALOG[seatedCoasterGlass.beverage] ?? BEVERAGE_CATALOG.tea
    : null;

  const potStatusLabel = getBrewStatusLabel(props.teapot.brewStatus, props.teapot.brewProgress);

  return (
    <>
      {/* Sol Alt: Sosyal Bildirim Akışı, Hızlı Reaksiyonlar (H, 1-4) & 3D Ses Aç/Kapa */}
      <div
        className={`pointer-events-none fixed left-3 z-20 flex flex-col gap-2 select-none ${
          posture === 'SEATED' ? 'bottom-16' : 'bottom-3'
        }`}
      >
        {/* Son Sosyal Olaylar (Çay İkramı, Şaplak, Selam, Reaksiyonlar) */}
        {recentFeed.length > 0 && (
          <div className="flex max-w-xs flex-col gap-1">
            {recentFeed.map((item) => (
              <div
                key={item.id}
                className="w-fit rounded-lg border border-amber-300/20 bg-[#160e08]/80 px-2.5 py-1 text-[11px] text-amber-100/95 shadow backdrop-blur-md"
              >
                {item.text}
              </div>
            ))}
          </div>
        )}

        {/* Hızlı Reaksiyon & Ses Kontrol Şeridi */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSoundMuted}
            title="3D Kahvehane Sesleri Aç/Kapa"
            className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold shadow backdrop-blur-md transition ${
              soundMuted
                ? 'border-rose-400/40 bg-rose-950/80 text-rose-200'
                : 'border-amber-300/30 bg-[#180f09]/85 text-amber-100 hover:border-amber-300/60'
            }`}
          >
            {soundMuted ? '🔇 Ses Kapalı' : '🔊 3D Ses'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (document.pointerLockElement) {
                document.exitPointerLock();
              }
              setBeverageMenuOpen(true);
            }}
            className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold shadow backdrop-blur-md transition ${
              waiterNearby
                ? 'animate-pulse border-amber-300/80 bg-amber-500/30 text-amber-100 ring-1 ring-amber-300/50 hover:bg-amber-500/45'
                : 'border-amber-300/25 bg-[#180f09]/82 text-amber-100 hover:border-amber-300/55'
            }`}
          >
            {waiterNearby ? '☕ Çaycıya Sipariş Ver' : '☕ İçecek İste'}
          </button>

          <button
            type="button"
            onClick={() => wave(playMode, localPlayerName)}
            className="cursor-pointer rounded-xl border border-amber-300/25 bg-[#180f09]/82 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 shadow backdrop-blur-md transition hover:border-amber-300/55"
          >
            <span className="mr-1 font-mono text-[10px] text-amber-300">[H]</span>
            👋 Selam
          </button>

          {EMOTE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => sendQuickEmote(id, playMode, localPlayerName)}
              className="hidden cursor-pointer rounded-xl border border-amber-300/20 bg-[#180f09]/78 px-2 py-1.5 text-[11px] text-amber-100/90 shadow backdrop-blur-md transition hover:border-amber-300/50 sm:inline-flex"
            >
              <span className="mr-1 font-mono text-[10px] text-amber-300">[{id}]</span>
              {SOCIAL_CONSTANTS.quickEmotes[id]}
            </button>
          ))}
        </div>
      </div>

      {/* Alt Orta: Eldeki Nesne Envanter Göstergesi veya Masadaki Çay Yudumlama */}
      {posture === 'STANDING' && localHeldItem && (
        <div className="pointer-events-auto fixed bottom-3 left-1/2 z-20 -translate-x-1/2 select-none">
          <div className="flex items-center gap-3 rounded-2xl border border-amber-300/40 bg-[#1a1009]/90 px-4 py-2 text-xs text-amber-50 shadow-xl backdrop-blur-md">
            {localHeldItem.kind === 'teapot' && (
              <>
                <span className="text-base">🫖</span>
                <div className="flex flex-col leading-tight">
                  <span className="font-semibold text-amber-100">
                    Çaydanlık · {potStatusLabel}
                  </span>
                  <span className="text-[11px] text-amber-200/75">
                    Su %{Math.round(props.teapot.waterLevel)} · [E] Sobaya Koy / Doldur · [G]/[Q]
                    Bırak
                  </span>
                </div>
              </>
            )}

            {localHeldItem.kind === 'tea_glass' && heldGlass && heldBev && (
              <>
                <span className="text-base">{heldBev.emoji}</span>
                <div className="flex flex-col leading-tight">
                  <span className="font-semibold text-amber-100">
                    {heldBev.label} ·{' '}
                    {heldGlass.fillLevel > 0.01
                      ? `%${Math.round(heldGlass.fillLevel * 100)} Dolu`
                      : 'Boş'}
                  </span>
                  <span className="text-[11px] text-amber-200/75">
                    {heldGlass.fillLevel > 0.01
                      ? '[F] Yudumla · [E] İkram Et / Bırak · [G]/[Q] Bırak'
                      : 'Demli çaydanlığa yaklaşıp [E] Doldur · [G]/[Q] Bırak'}
                  </span>
                </div>
                {heldGlass.fillLevel > 0.01 && (
                  <button
                    type="button"
                    onClick={() => sipTea(playMode, heldGlass.id)}
                    className="cursor-pointer rounded-lg bg-amber-500/25 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/40"
                  >
                    Yudumla [F]
                  </button>
                )}
              </>
            )}

            {localHeldItem.kind === 'tea_tray' && (
              <>
                <span className="text-base">🍽️</span>
                <div className="flex flex-col leading-tight">
                  <span className="font-semibold text-amber-100">Kahveci Çay Tepsisi</span>
                  <span className="text-[11px] text-amber-200/75">
                    [E] Masa/Tezgâha Koy · [G]/[Q] Bırak
                  </span>
                </div>
              </>
            )}

            {localHeldItem.kind === 'firewood' && (
              <>
                <span className="text-base">🪵</span>
                <div className="flex flex-col leading-tight">
                  <span className="font-semibold text-amber-100">Meşe Odun Kütüğü</span>
                  <span className="text-[11px] text-amber-200/75">
                    Odun sobasına yaklaşıp [E] ile ateşe at · [G]/[Q] Kovaya Bırak
                  </span>
                </div>
              </>
            )}

            {localHeldItem.kind === 'tespih' && (
              <>
                <span className="text-base">📿</span>
                <div className="flex flex-col leading-tight">
                  <span className="font-semibold text-amber-100">Kehribar Tespih</span>
                  <span className="text-[11px] text-amber-200/75">
                    [Sol Tık] Tespih Çek · [G]/[Q] Sehpaya Bırak
                  </span>
                </div>
              </>
            )}

            {localHeldItem.kind === 'newspaper' && (
              <>
                <span className="text-base">📰</span>
                <div className="flex flex-col leading-tight">
                  <span className="font-semibold text-amber-100">Kahvehane Gazetesi</span>
                  <span className="text-[11px] text-amber-200/75">
                    Okumak için elinde · [G]/[Q] Sehpaya Bırak
                  </span>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => dropHeldPropNearest(playMode)}
              className="cursor-pointer rounded-lg border border-amber-300/30 bg-white/5 px-2 py-1 text-[11px] text-amber-200 hover:bg-white/10"
            >
              Bırak [G]
            </button>
          </div>
        </div>
      )}

      {/* Otururken Önündeki Bardak Altlığında İçecek Varsa Tek Tık / [T] Yudumlama */}
      {seatedCoasterGlass && seatedBev && (
        <div className="pointer-events-auto fixed top-14 right-3 z-20 select-none">
          <button
            type="button"
            onClick={() => sipTea(playMode, seatedCoasterGlass.id)}
            className="flex cursor-pointer items-center gap-2 rounded-2xl border border-amber-300/45 bg-[#1b110b]/90 px-3.5 py-2 text-xs font-semibold text-amber-100 shadow-xl backdrop-blur-md transition hover:border-amber-300/75 hover:bg-[#27180f]"
          >
            <span>{seatedBev.emoji}</span>
            <span>{seatedBev.label} Yudumla [T]</span>
            <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
              %{Math.round(seatedCoasterGlass.fillLevel * 100)}
            </span>
          </button>
        </div>
      )}
    </>
  );
}

'use client';

import { useEffect } from 'react';
import type { PlayerSeatIndex, TileColor } from '@kafe101/okey-engine';
import { OKEY_SEATS } from '@kafe101/shared';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useOkeyStore } from '@/stores/use-okey-store';
import { useSettingsStore } from '@/stores/use-settings-store';

const COLOR_DOT: Record<TileColor, string> = {
  red: 'bg-red-600 text-white',
  blue: 'bg-blue-600 text-white',
  black: 'bg-zinc-900 text-amber-50',
  yellow: 'bg-amber-500 text-zinc-950',
};

function isTypingField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * [TAB] tuşu ile açılıp kapanan nostaljik Türk Kahvehanesi Yazboz / Adisyon Skor Kağıdı
 * + ESC ayarlarından açılabilen kompakt WebGL FPS / Draw Call performans göstergesi.
 */
export function ScorepadModal() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const posture = useCafeStore((s) => s.posture);
  const scorepadOpen = useCafeStore((s) => s.scorepadOpen);
  const setScorepadOpen = useCafeStore((s) => s.setScorepadOpen);
  const toggleScorepad = useCafeStore((s) => s.toggleScorepad);

  const playMode = useMultiplayerStore((s) => s.playMode);
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const room = useMultiplayerStore((s) => s.room);

  const gameState = useOkeyStore((s) => s.gameState);
  const humanSeat = useOkeyStore((s) => s.humanSeat);

  const showPerfStats = useSettingsStore((s) => s.showPerfStats);
  const perfStats = useSettingsStore((s) => s.perfStats);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Tab' || e.repeat || isTypingField(e.target)) return;
      const cafe = useCafeStore.getState();
      if (!cafe.hasEnteredCafe || cafe.isPaused) return;
      e.preventDefault();
      toggleScorepad();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleScorepad]);

  if (!hasEnteredCafe) return null;

  const seats: readonly PlayerSeatIndex[] = [0, 1, 2, 3];
  const minScore = gameState
    ? Math.min(...seats.map((s) => gameState.players[s].totalScore))
    : 0;

  return (
    <>
      {/* Opsiyonel Canlı WebGL Performans Göstergesi (FPS & Draw Call) */}
      {showPerfStats && !isPaused && (
        <div
          className={`pointer-events-none fixed right-3 z-20 flex items-center gap-2 rounded-xl border border-amber-300/25 bg-[#120b07]/82 px-2.5 py-1 font-mono text-[11px] text-amber-100 shadow-lg backdrop-blur-md select-none ${
            posture === 'SEATED' ? 'bottom-16' : 'top-3'
          }`}
        >
          <span
            className={
              perfStats.fps >= 50
                ? 'font-bold text-emerald-300'
                : perfStats.fps >= 30
                  ? 'font-bold text-amber-300'
                  : 'font-bold text-rose-400'
            }
          >
            {perfStats.fps} FPS
          </span>
          <span className="text-amber-200/40">·</span>
          <span className={perfStats.drawCalls <= 120 ? 'text-amber-100' : 'text-amber-300'}>
            {perfStats.drawCalls} DC
          </span>
          <span className="text-amber-200/40">·</span>
          <span className="text-amber-200/75">
            {(perfStats.triangles / 1000).toFixed(1)}k tri
          </span>
        </div>
      )}

      {/* TAB ile Açılan Nostaljik Kahvehane Adisyonu / Yazboz Skor Kağıdı */}
      {scorepadOpen && !isPaused && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setScorepadOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl overflow-hidden rounded-2xl border-2 border-[#c8b288] bg-[#f6eedc] text-[#2a1d13] shadow-[0_24px_80px_rgba(0,0,0,0.75)] select-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent, transparent 27px, rgba(96, 128, 168, 0.14) 28px)',
            }}
          >
            {/* Üst Kırmızı Adisyon Başlık Şeridi */}
            <div className="flex items-center justify-between border-b-2 border-[#a83828]/60 bg-[#efe3c8]/95 px-6 py-3.5">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.26em] text-[#9b2c1e]">
                  KAFE 101 · MASA ADİSYONU &amp; YAZBOZ
                </p>
                <h2 className="font-serif text-xl font-extrabold tracking-wide text-[#24160d]">
                  {gameState
                    ? `${gameState.roundIndex}. El / ${gameState.config.totalRounds} El`
                    : 'Masa Bekleme Listesi'}
                </h2>
              </div>

              <div className="flex items-center gap-3">
                {playMode === 'multiplayer' && roomCode && (
                  <span className="rounded-lg border border-[#a83828]/40 bg-[#a83828]/10 px-2.5 py-1 font-mono text-xs font-bold tracking-widest text-[#8f2618]">
                    ODA {roomCode}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setScorepadOpen(false)}
                  className="cursor-pointer rounded-lg border border-[#2a1d13]/25 bg-white/50 px-2.5 py-1 font-mono text-[11px] font-bold text-[#2a1d13] hover:bg-white/80"
                >
                  [TAB] Kapat
                </button>
              </div>
            </div>

            <div className="px-6 py-4">
              {gameState ? (
                <>
                  {/* Masa Özeti: Sıradaki Oyuncu, Kalan Taş, Gösterge & Okey */}
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2a1d13]/15 bg-[#ece0c5]/70 px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#5a3e28]">Sıradaki:</span>
                      <span className="rounded-md bg-[#2a1d13] px-2 py-0.5 font-bold text-amber-200">
                        {gameState.turn
                          ? gameState.players[gameState.turn.activeSeat].displayName
                          : gameState.phase === 'ROLLING_DICE'
                            ? 'Zar Atılıyor'
                            : 'El Sonu'}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-[11px] font-semibold">
                      <span>Kalan Deste: {gameState.deckRemainingCount} taş</span>
                      {gameState.indicatorTile?.color && gameState.indicatorTile.number && (
                        <span className="flex items-center gap-1">
                          Gösterge:
                          <span
                            className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[11px] font-extrabold ${COLOR_DOT[gameState.indicatorTile.color]}`}
                          >
                            {gameState.indicatorTile.number}
                          </span>
                        </span>
                      )}
                      {gameState.okeySpec && (
                        <span className="flex items-center gap-1">
                          Okey:
                          <span
                            className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[11px] font-extrabold ${COLOR_DOT[gameState.okeySpec.color]}`}
                          >
                            {gameState.okeySpec.number}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 4 Sütunlu Yazboz Adisyon Tablosu */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {seats.map((seat) => {
                      const p = gameState.players[seat];
                      const isActive =
                        gameState.phase === 'PLAYING' && gameState.turn?.activeSeat === seat;
                      const isLeader = p.totalScore === minScore;
                      const isMe = seat === humanSeat;
                      const seatPenalties = gameState.penalties.filter((pen) => pen.seat === seat);
                      const lastEntry = gameState.lastRoundResult?.entries.find(
                        (e) => e.seat === seat
                      );

                      return (
                        <div
                          key={seat}
                          className={`flex flex-col justify-between rounded-xl border-2 p-3 transition ${
                            isActive
                              ? 'border-[#9b2c1e] bg-[#fffaf0] shadow-md'
                              : 'border-[#c6b18b] bg-[#fbf5e6]/90'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1 border-b border-[#2a1d13]/15 pb-1.5">
                              <span className="truncate font-serif text-sm font-bold text-[#24160d]">
                                {p.displayName}
                              </span>
                              {isLeader && (
                                <span title="Lider (En düşük puan)" className="text-sm">
                                  👑
                                </span>
                              )}
                            </div>

                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#5a3e28]">
                              <span>{isMe ? 'Sen' : p.isBot ? 'Bot' : OKEY_SEATS[seat]?.label.split(' ')[0]}</span>
                              <span className="font-mono font-semibold">{p.handCount} taş</span>
                            </div>

                            <div className="mt-1 text-[11px]">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                                  p.openedType === 'pairs'
                                    ? 'bg-sky-700/15 text-sky-900'
                                    : p.openedType === 'runs'
                                      ? 'bg-emerald-700/15 text-emerald-900'
                                      : 'bg-[#2a1d13]/10 text-[#5a3e28]'
                                }`}
                              >
                                {p.openedType === 'pairs'
                                  ? 'Çift Açtı'
                                  : p.openedType === 'runs'
                                    ? 'Seri Açtı'
                                    : 'Henüz Açmadı'}
                              </span>
                            </div>

                            {/* Tur İçi Cezalar (Kırmızı Mürekkep) */}
                            <div className="mt-2 min-h-[34px] space-y-0.5 border-t border-dashed border-[#2a1d13]/15 pt-1.5 font-mono text-[11px]">
                              {seatPenalties.length > 0 ? (
                                seatPenalties.map((pen, idx) => (
                                  <div key={idx} className="font-bold text-[#b3261e]">
                                    +{pen.points} Ceza
                                  </div>
                                ))
                              ) : (
                                <div className="text-[#7d6750]">Ceza yok</div>
                              )}
                              {lastEntry && (
                                <div className="text-[10px] text-[#5a3e28]">
                                  Son el:{' '}
                                  <span
                                    className={
                                      lastEntry.netRoundScore < 0
                                        ? 'font-bold text-emerald-800'
                                        : 'font-bold text-[#8f2618]'
                                    }
                                  >
                                    {lastEntry.netRoundScore > 0
                                      ? `+${lastEntry.netRoundScore}`
                                      : lastEntry.netRoundScore}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Toplam Puan (Yazboz Alt Çizgisi) */}
                          <div className="mt-3 flex items-baseline justify-between border-t-2 border-[#2a1d13]/30 pt-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6a4e36]">
                              Toplam
                            </span>
                            <span className="font-mono text-xl font-black text-[#1d120a]">
                              {p.totalScore}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="py-5 text-center">
                  <p className="font-serif text-base font-bold text-[#2a1d13]">
                    Henüz 101 Okey eli başlamadı
                  </p>
                  <p className="mt-1 text-xs text-[#6a4e36]">
                    Okey masası sandalyelerine yaklaşıp <kbd className="rounded border border-[#2a1d13]/30 bg-white/70 px-1.5 py-0.5 font-mono font-bold">E</kbd> ile oturarak maçı başlatabilirsin.
                  </p>

                  {room && (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {room.players.map((p) => (
                        <span
                          key={p.playerId}
                          className="rounded-full border border-[#2a1d13]/20 bg-[#efe3c8] px-3 py-1 text-xs font-semibold text-[#2a1d13]"
                        >
                          {p.displayName} {p.isPhysicallySeated ? '(Masada)' : '(Salonda)'}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Alt İpucu */}
              <div className="mt-4 flex items-center justify-between border-t border-[#2a1d13]/15 pt-2.5 text-[11px] text-[#6b533e]">
                <span>101 Okey&apos;de en düşük toplam puanı alan oyuncu kazanır.</span>
                <span className="font-mono font-semibold">TAB · Kapat / Aç</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

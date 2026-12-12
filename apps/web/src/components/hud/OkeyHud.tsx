'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeRackGroups,
  type TileColor,
  type TileSpec,
} from '@kafe101/okey-engine';
import { OKEY_SEATS } from '@kafe101/shared';
import { soundManager } from '@/lib/sound-manager';
import { getLeftSeatIndex, useOkeyStore } from '@/stores/use-okey-store';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { requestSeatedCameraRecenter } from '@/stores/use-transient-store';
import { TableMeldsVirtualScreen } from './TableMeldsVirtualScreen';

const COLOR_BADGE: Record<TileColor, string> = {
  red: 'bg-red-600 text-white border-red-400',
  blue: 'bg-blue-600 text-white border-blue-400',
  black: 'bg-zinc-900 text-amber-50 border-zinc-600',
  yellow: 'bg-amber-500 text-zinc-950 border-amber-300',
};

const FINISH_LABELS: Record<string, string> = {
  NORMAL: 'Normal Bitiş (-101)',
  HAND_FINISH: 'Elden Bitiş (-202)',
  PAIR_FINISH: 'Çift Bitiş (-202)',
  OKEY_FINISH: 'Okey Atarak Bitiş (-202)',
  HAND_AND_OKEY_FINISH: 'Elden + Okey Bitiş (-404)',
  PAIR_AND_OKEY_FINISH: 'Çift + Okey Bitiş (-404)',
  HAND_AND_PAIR_FINISH: 'Elden Çift Bitiş (-404)',
  HAND_PAIR_AND_OKEY_FINISH: 'Elden Çift + Okey Bitiş (-404)',
  DECK_EXHAUSTED: 'Orta Deste Tükendi',
};

function TilePill({ label, spec }: { label: string; spec: TileSpec }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] text-amber-200/75">{label}</span>
      <span
        className={`inline-flex h-6 min-w-6 items-center justify-center rounded border px-1.5 text-xs font-extrabold shadow ${COLOR_BADGE[spec.color]}`}
      >
        {spec.number}
      </span>
    </div>
  );
}

/**
 * 101 Okey minimal HUD:
 * - Ayaktayken oyun devam ediyorsa üstte canlı sıra hatırlatıcısı
 * - Masada otururken üst bilgi şeridi (gösterge/okey, 4 oyuncu puanları)
 * - Alt hızlı eylem çubuğu (Seri Diz, Çift Diz, Masaya Aç puan hesaplayıcı, Kalk)
 * - Tur sonu / Maç sonu Yazboz puan tablosu
 */
export function OkeyHud() {
  const posture = useCafeStore((s) => s.posture);
  const activeTable = useCafeStore((s) => s.activeTable);
  const isPaused = useCafeStore((s) => s.isPaused);
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const startStandTransition = useCafeStore((s) => s.startStandTransition);
  const toggleScorepad = useCafeStore((s) => s.toggleScorepad);
  const playMode = useMultiplayerStore((s) => s.playMode);
  const roomHostId = useMultiplayerStore((s) => s.room?.hostPlayerId ?? null);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const turnDeadlineMs = useMultiplayerStore((s) => s.turnDeadlineMs);

  const gameState = useOkeyStore((s) => s.gameState);
  const humanSeat = useOkeyStore((s) => s.humanSeat);
  const rackSlots = useOkeyStore((s) => s.rackSlots);
  const selectedTileId = useOkeyStore((s) => s.selectedTileId);
  const isDiceRolling = useOkeyStore((s) => s.isDiceRolling);
  const actionLog = useOkeyStore((s) => s.actionLog);
  const soloTurnDeadlineMs = useOkeyStore((s) => s.soloTurnDeadlineMs);
  const turnOverdue = useOkeyStore((s) => s.turnOverdue);
  const setTurnOverdue = useOkeyStore((s) => s.setTurnOverdue);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastSoloWarnAtRef = useRef(0);

  const requestDiceRoll = useOkeyStore((s) => s.requestDiceRoll);
  const sortRackByRuns = useOkeyStore((s) => s.sortRackByRuns);
  const sortRackByPairs = useOkeyStore((s) => s.sortRackByPairs);
  const drawFromDeck = useOkeyStore((s) => s.drawFromDeck);
  const takeDiscard = useOkeyStore((s) => s.takeDiscard);
  const returnTakenDiscard = useOkeyStore((s) => s.returnTakenDiscard);
  const openHandRunsFromRack = useOkeyStore((s) => s.openHandRunsFromRack);
  const openHandPairsFromRack = useOkeyStore((s) => s.openHandPairsFromRack);
  const placeMeldsFromRack = useOkeyStore((s) => s.placeMeldsFromRack);
  const layoffTile = useOkeyStore((s) => s.layoffTile);
  const stealOkey = useOkeyStore((s) => s.stealOkey);
  const discardTile = useOkeyStore((s) => s.discardTile);
  const startNextRound = useOkeyStore((s) => s.startNextRound);
  const startNewMatch = useOkeyStore((s) => s.startNewMatch);

  const humanPlayer =
    gameState && humanSeat !== null ? gameState.players[humanSeat] : null;

  const activeSeat = gameState?.turn?.activeSeat ?? null;
  const isHumanTurn =
    gameState?.phase === 'PLAYING' && activeSeat !== null && humanSeat !== null && activeSeat === humanSeat;
  const effectiveDeadlineMs = playMode === 'multiplayer' ? turnDeadlineMs : soloTurnDeadlineMs;

  useEffect(() => {
    lastSoloWarnAtRef.current = 0;
  }, [soloTurnDeadlineMs, isHumanTurn]);

  useEffect(() => {
    if (
      !hasEnteredCafe ||
      isPaused ||
      gameState?.phase !== 'PLAYING' ||
      effectiveDeadlineMs === null
    ) {
      return;
    }

    const checkTick = () => {
      const now = Date.now();
      setNowMs(now);
      if (
        playMode === 'solo' &&
        isHumanTurn &&
        humanSeat !== null &&
        soloTurnDeadlineMs !== null &&
        now >= soloTurnDeadlineMs
      ) {
        const currentOverdue = useOkeyStore.getState().turnOverdue;
        if (!currentOverdue) {
          setTurnOverdue({
            seat: humanSeat,
            playerName: humanPlayer?.displayName ?? 'Sen',
          });
        }
        if (now - lastSoloWarnAtRef.current >= 10_000) {
          lastSoloWarnAtRef.current = now;
          soundManager.play('turn_warning', undefined, 0.95);
        }
      }
    };

    checkTick();
    const id = setInterval(checkTick, 500);
    return () => clearInterval(id);
  }, [
    effectiveDeadlineMs,
    gameState?.phase,
    hasEnteredCafe,
    humanPlayer?.displayName,
    humanSeat,
    isHumanTurn,
    isPaused,
    playMode,
    setTurnOverdue,
    soloTurnDeadlineMs,
  ]);

  const rackAnalysis = useMemo(() => {
    if (!gameState?.okeySpec || !humanPlayer) return null;
    return analyzeRackGroups(rackSlots, humanPlayer.hand ?? [], gameState.okeySpec);
  }, [gameState?.okeySpec, humanPlayer, rackSlots]);

  if (!hasEnteredCafe || isPaused || activeTable === 'tavla' || !gameState || humanSeat === null) {
    return null;
  }

  const remainingSec =
    effectiveDeadlineMs !== null ? Math.max(0, Math.ceil((effectiveDeadlineMs - nowMs) / 1000)) : null;
  const subPhase = gameState.turn?.subPhase ?? null;
  const leftSeat = getLeftSeatIndex(humanSeat);
  const leftDiscardTop =
    gameState.discardPiles[leftSeat]?.[gameState.discardPiles[leftSeat].length - 1] ?? null;

  // === AYAKTAYKEN OYUN DURUM BİLDİRİMİ ===
  if (posture !== 'SEATED') {
    const activeName =
      activeSeat !== null ? gameState.players[activeSeat].displayName : 'Masa';
    const seatLabel = OKEY_SEATS[humanSeat]?.label ?? `Koltuk ${humanSeat + 1}`;

    return (
      <div className="pointer-events-none fixed inset-x-0 top-4 z-20 flex flex-col items-center gap-1.5 px-4 select-none">
        <div
          className={`flex items-center gap-3 rounded-2xl border px-4 py-2 text-xs shadow-xl backdrop-blur-md ${
            isHumanTurn
              ? 'border-amber-300/70 bg-amber-950/90 text-amber-100'
              : 'border-amber-300/25 bg-[#1a100a]/85 text-amber-100/90'
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isHumanTurn ? 'animate-ping bg-amber-400' : 'bg-emerald-400'
            }`}
          />
          <span className="font-semibold">
            {gameState.phase === 'ROLLING_DICE'
              ? `El ${gameState.roundIndex}/${gameState.config.totalRounds} · Zar bekleniyor (${seatLabel})`
              : isHumanTurn
                ? `Sıra Sende! ${seatLabel} sandalyesine dönüp [E] ile otur`
                : `Tur ${gameState.roundIndex}/${gameState.config.totalRounds} · ${activeName} oynuyor · Kalan deste: ${gameState.deckRemainingCount}`}
          </span>
          {gameState.phase === 'PLAYING' && remainingSec !== null && (
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                remainingSec === 0
                  ? 'animate-pulse bg-rose-500/35 text-rose-200'
                  : remainingSec <= 10
                    ? 'bg-amber-500/30 text-amber-200'
                    : 'bg-black/30 text-amber-200/90'
              }`}
            >
              {remainingSec === 0 ? '⏰ Süre Doldu' : `⏱ ${remainingSec}s`}
            </span>
          )}
        </div>
        {turnOverdue && gameState.phase === 'PLAYING' && (
          <div className="animate-pulse rounded-full border border-rose-400/50 bg-rose-950/90 px-4 py-1 text-xs font-bold text-rose-100 shadow-lg backdrop-blur-md">
            {turnOverdue.seat === humanSeat
              ? '⏰ Süren doldu! Sıra sende — oynamak için bekleniyorsun.'
              : `⏰ ${turnOverdue.playerName} süresi doldu — hamlesi bekleniyor...`}
          </div>
        )}
      </div>
    );
  }

  const runScore = rackAnalysis?.totalRunScore ?? 0;
  const pairCount = rackAnalysis?.pairCount ?? 0;
  const canMeetRunThreshold = runScore >= gameState.runOpeningThreshold;
  const canMeetPairThreshold = pairCount >= gameState.pairOpeningThreshold;
  const hasMustUse = Boolean(gameState.turn?.mustUseTileId);
  const mustUseTitle = hasMustUse ? 'Önce yandan aldığın taşı masaya inmelisin' : undefined;
  const selectedTile =
    selectedTileId && humanPlayer?.hand
      ? humanPlayer.hand.find((t) => t.id === selectedTileId) ?? null
      : null;
  const canModifyTable = Boolean(
    isHumanTurn &&
      subPhase === 'AWAITING_ACTION_OR_DISCARD' &&
      humanPlayer &&
      humanPlayer.openedType !== null &&
      (humanPlayer.openedType === 'runs' || gameState.config.pairOpenerCanLayoff)
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 select-none">
      {/* === ÜST BÖLGE: BİLGİ ŞERİDİ + SON HAMLE + MASA SANAL EKRANI === */}
      <div className="flex flex-col items-stretch">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/25 bg-[#180f09]/82 px-3.5 py-2 text-xs text-amber-50 shadow-lg backdrop-blur-md">
            <span className="font-bold text-amber-300">
              El {gameState.roundIndex}/{gameState.config.totalRounds}
            </span>
            <span className="text-amber-200/45">·</span>
            <span>
              Sıra:{' '}
              <strong className={isHumanTurn ? 'text-emerald-300' : 'text-amber-100'}>
                {activeSeat !== null ? gameState.players[activeSeat].displayName : 'Masa'}
              </strong>
            </span>
            <span className="text-amber-200/45">·</span>
            <span>Kalan Taş: {gameState.deckRemainingCount}</span>

            {gameState.phase === 'PLAYING' && remainingSec !== null && (
              <>
                <span className="text-amber-200/45">·</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                    remainingSec === 0
                      ? 'animate-pulse border border-rose-400/50 bg-rose-500/30 text-rose-200'
                      : remainingSec <= 10
                        ? 'border border-amber-400/40 bg-amber-500/25 text-amber-200'
                        : 'bg-white/5 text-amber-200/90'
                  }`}
                >
                  {remainingSec === 0 ? '⏰ Süre Doldu' : `⏱ ${remainingSec}s`}
                </span>
              </>
            )}

            {gameState.indicatorTile &&
              gameState.indicatorTile.color &&
              gameState.indicatorTile.number && (
                <>
                  <span className="text-amber-200/45">·</span>
                  <TilePill
                    label="Gösterge:"
                    spec={{
                      color: gameState.indicatorTile.color,
                      number: gameState.indicatorTile.number,
                    }}
                  />
                </>
              )}

            {gameState.okeySpec && <TilePill label="Okey:" spec={gameState.okeySpec} />}
          </div>

          {/* Sağ Üst Minimal Adisyon Tetikleyici */}
          <button
            type="button"
            onClick={() => toggleScorepad()}
            className="pointer-events-auto flex cursor-pointer items-center gap-2 rounded-2xl border border-amber-300/30 bg-[#180f09]/82 px-3.5 py-2 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md transition hover:border-amber-300/60"
          >
            <span>📋 Adisyon / Puanlar</span>
            <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
              TAB
            </kbd>
          </button>
        </div>

        {/* Orta Üst: Son Hamle & Sıra Durumu */}
        {actionLog && (
          <div className="mx-auto mt-1 rounded-full border border-amber-300/20 bg-[#180f09]/75 px-4 py-1 text-xs text-amber-100/90 shadow backdrop-blur-sm">
            {isHumanTurn && (
              <span className="mr-2 font-bold text-amber-300">
                {subPhase === 'AWAITING_DRAW'
                  ? '● Sıra Sende (Ortadan veya Soldan Çek)'
                  : '● Sıra Sende (Aç / İşle / Sağ Alana At)'}
              </span>
            )}
            <span className="text-amber-200/75">{actionLog}</span>
          </div>
        )}

        {/* Süre Doldu Uyarı Şeridi (Sıra atlanmaz, oyuncu beklenir) */}
        {turnOverdue && gameState.phase === 'PLAYING' && (
          <div className="mx-auto mt-1.5 animate-pulse rounded-full border border-rose-400/60 bg-rose-950/90 px-4 py-1 text-xs font-bold text-rose-100 shadow-lg backdrop-blur-md">
            {turnOverdue.seat === humanSeat
              ? '⏰ Süren doldu! Sıra sende — oynamak için bekleniyorsun.'
              : `⏰ ${turnOverdue.playerName} süresi doldu — hamlesi bekleniyor...`}
          </div>
        )}

        {/* Masaya Açılan Taşların Net Sanal Ekranı (Masanın Tam Üzerinde) */}
        {gameState.phase === 'PLAYING' && (
          <TableMeldsVirtualScreen
            melds={gameState.tableMelds}
            players={gameState.players}
            humanSeat={humanSeat}
            okeySpec={gameState.okeySpec}
            selectedTile={selectedTile}
            canModifyTable={canModifyTable}
            onLayoff={layoffTile}
            onStealOkey={stealOkey}
          />
        )}
      </div>

      {/* === TUR SONU / MAÇ SONU SKOR TABLOSU (YAZBOZ) === */}
      {(gameState.phase === 'ROUND_END' || gameState.phase === 'MATCH_END') &&
        gameState.lastRoundResult && (
          <div className="pointer-events-auto mx-auto my-auto w-full max-w-xl rounded-3xl border border-amber-300/35 bg-[#180f09]/95 p-6 text-amber-50 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-amber-200/15 pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-300">
                  {gameState.phase === 'MATCH_END' ? 'Maç Tamamlandı' : `${gameState.roundIndex}. El Sonucu`}
                </p>
                <h2 className="font-serif text-2xl font-bold text-amber-100">
                  {gameState.lastRoundResult.winnerSeat !== null
                    ? `${gameState.players[gameState.lastRoundResult.winnerSeat].displayName} Kazandı!`
                    : 'El Berabere Bitti'}
                </h2>
              </div>
              <span className="rounded-lg border border-amber-300/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
                {FINISH_LABELS[gameState.lastRoundResult.finishType] ??
                  gameState.lastRoundResult.finishType}
              </span>
            </div>

            <div className="mt-4 overflow-hidden rounded-xl border border-amber-200/15">
              <table className="w-full text-left text-xs">
                <thead className="bg-black/35 text-amber-300/85">
                  <tr>
                    <th className="px-3 py-2">Oyuncu</th>
                    <th className="px-3 py-2">Durum</th>
                    <th className="px-3 py-2 text-right">Ceza</th>
                    <th className="px-3 py-2 text-right">El Net</th>
                    <th className="px-3 py-2 text-right">Toplam</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-200/10">
                  {gameState.lastRoundResult.entries.map((entry) => {
                    const p = gameState.players[entry.seat];
                    const isWinner = entry.seat === gameState.lastRoundResult?.winnerSeat;
                    return (
                      <tr key={entry.seat} className={isWinner ? 'bg-emerald-950/35' : ''}>
                        <td className="px-3 py-2 font-semibold">
                          {p.displayName} {entry.seat === humanSeat ? '(Sen)' : ''}
                        </td>
                        <td className="px-3 py-2 text-amber-200/75">
                          {isWinner
                            ? 'Bitti'
                            : entry.openedType === 'pairs'
                              ? `Çift (${entry.remainingHandSum}×)`
                              : entry.openedType === 'runs'
                                ? `Açtı (${entry.remainingHandSum})`
                                : 'Açmadı'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-rose-300">
                          {entry.midRoundPenalties > 0 ? `+${entry.midRoundPenalties}` : '—'}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold ${
                            entry.netRoundScore < 0 ? 'text-emerald-300' : 'text-amber-100'
                          }`}
                        >
                          {entry.netRoundScore > 0
                            ? `+${entry.netRoundScore}`
                            : entry.netRoundScore}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-amber-300">
                          {entry.newTotalScore}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => startStandTransition()}
                className="cursor-pointer rounded-xl border border-amber-300/25 bg-white/5 px-4 py-2 text-xs font-semibold text-amber-100 hover:bg-white/10"
              >
                [F] Masadan Kalk
              </button>
              {gameState.phase === 'ROUND_END' ? (
                <button
                  type="button"
                  onClick={() => startNextRound()}
                  className="cursor-pointer rounded-xl bg-amber-500 px-5 py-2 text-xs font-bold text-[#1a0f07] shadow hover:bg-amber-400"
                >
                  Sonraki Ele Geç ({gameState.roundIndex + 1}/{gameState.config.totalRounds})
                </button>
              ) : playMode !== 'multiplayer' || (localPlayerId !== null && localPlayerId === roomHostId) ? (
                <button
                  type="button"
                  onClick={() => startNewMatch()}
                  className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-zinc-950 shadow hover:bg-emerald-400"
                >
                  Yeni Maç Başlat
                </button>
              ) : (
                <span className="rounded-xl border border-amber-300/20 bg-white/5 px-4 py-2 text-xs text-amber-200/80">
                  Oda sahibinin yeni maç başlatması bekleniyor...
                </span>
              )}
            </div>
          </div>
        )}

      {/* === ALT HIZLI EYLEM ÇUBUĞU (ISTAKA KENARI) === */}
      <div className="flex justify-center">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-amber-300/30 bg-[#170e09]/88 px-3.5 py-2 text-xs text-amber-50 shadow-2xl backdrop-blur-md">
          {gameState.phase === 'ROLLING_DICE' && (
            <button
              type="button"
              disabled={isDiceRolling}
              onClick={() => requestDiceRoll()}
              className="cursor-pointer rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-1.5 text-xs font-bold text-[#1a0f07] shadow transition hover:from-amber-400 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isDiceRolling ? 'Zarlar Yuvarlanıyor...' : '[SPACE] Zar At'}
            </button>
          )}

          {gameState.phase === 'PLAYING' && (
            <>
              {/* Sıralama Butonları */}
              <button
                type="button"
                onClick={() => sortRackByRuns()}
                className="cursor-pointer rounded-lg border border-amber-300/30 bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-100 transition hover:bg-amber-500/25"
              >
                Seri Diz
              </button>
              <button
                type="button"
                onClick={() => sortRackByPairs()}
                className="cursor-pointer rounded-lg border border-sky-300/30 bg-sky-500/15 px-3 py-1.5 font-semibold text-sky-100 transition hover:bg-sky-500/25"
              >
                Çift Diz
              </button>

              {/* Çekme Aşaması Hızlı Butonları */}
              {isHumanTurn && subPhase === 'AWAITING_DRAW' && (
                <>
                  <button
                    type="button"
                    onClick={() => drawFromDeck()}
                    className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-zinc-950 transition hover:bg-emerald-400"
                  >
                    Ortadan Çek
                  </button>
                  {leftDiscardTop && !gameState.turn?.hasReturnedDiscardThisTurn && (
                    <button
                      type="button"
                      onClick={() => takeDiscard()}
                      className="cursor-pointer rounded-lg bg-sky-500 px-3 py-1.5 font-bold text-zinc-950 transition hover:bg-sky-400"
                    >
                      Yandan Al
                    </button>
                  )}
                </>
              )}

              {/* Açma / Per İndirme Butonları + Canlı Puan Hesaplayıcı */}
              {humanPlayer?.openedType === null ? (
                <>
                  <button
                    type="button"
                    disabled={!isHumanTurn || subPhase !== 'AWAITING_ACTION_OR_DISCARD' || !canMeetRunThreshold}
                    onClick={() => openHandRunsFromRack()}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      canMeetRunThreshold
                        ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                        : 'border border-amber-200/20 bg-white/5 text-amber-200'
                    }`}
                  >
                    Masaya Aç ({runScore} / {gameState.runOpeningThreshold})
                  </button>
                  <button
                    type="button"
                    disabled={!isHumanTurn || subPhase !== 'AWAITING_ACTION_OR_DISCARD' || !canMeetPairThreshold}
                    onClick={() => openHandPairsFromRack()}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      canMeetPairThreshold
                        ? 'bg-sky-400 text-zinc-950 hover:bg-sky-300'
                        : 'border border-amber-200/20 bg-white/5 text-sky-200'
                    }`}
                  >
                    Çift Aç ({pairCount} / {gameState.pairOpeningThreshold})
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!isHumanTurn || subPhase !== 'AWAITING_ACTION_OR_DISCARD'}
                  onClick={() => placeMeldsFromRack()}
                  className="cursor-pointer rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Per İndir
                </button>
              )}

              {/* Yandan Taş Geri Bırakma (+101) */}
              {isHumanTurn && hasMustUse && !gameState.turn?.hasTableActionThisTurn && (
                <button
                  type="button"
                  onClick={() => returnTakenDiscard()}
                  className="cursor-pointer rounded-lg border border-rose-400/50 bg-rose-500/25 px-3 py-1.5 font-semibold text-rose-100 hover:bg-rose-500/35"
                >
                  Yandan Alınanı Bırak (+101)
                </button>
              )}

              {/* Seçili Taşı At (Sürükle-Bırak Alternatifi) */}
              {isHumanTurn && subPhase === 'AWAITING_ACTION_OR_DISCARD' && selectedTileId && (
                <button
                  type="button"
                  disabled={hasMustUse}
                  title={mustUseTitle}
                  onClick={() => discardTile(selectedTileId)}
                  className="cursor-pointer rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-[#1a0f07] transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Seçili Taşı At
                </button>
              )}
            </>
          )}

          <span className="hidden text-amber-200/25 sm:inline">|</span>
          <span className="hidden text-[11px] text-amber-200/70 md:inline">
            Sağ Tık: Etrafa Bak
          </span>

          <button
            type="button"
            onClick={() => requestSeatedCameraRecenter()}
            className="cursor-pointer rounded-lg border border-amber-300/25 bg-white/5 px-2.5 py-1.5 text-[11px] text-amber-100 hover:bg-white/10"
          >
            [R] Odak
          </button>

          <button
            type="button"
            onClick={() => startStandTransition()}
            className="cursor-pointer rounded-lg border border-amber-300/45 bg-amber-500/25 px-3 py-1.5 font-semibold text-amber-50 transition hover:bg-amber-500/40"
          >
            [F] Kalk
          </button>

          <button
            type="button"
            onClick={() => useCafeStore.getState().setPaused(true)}
            className="cursor-pointer rounded-lg border border-amber-300/25 bg-white/5 px-2.5 py-1.5 text-[11px] text-amber-100 hover:bg-white/10"
          >
            [ESC] Menü
          </button>
        </div>
      </div>
    </div>
  );
}

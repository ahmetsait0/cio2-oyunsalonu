'use client';

import type { TavlaColor, TavlaMove } from '@kafe101/shared';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useTavlaStore } from '@/stores/use-tavla-store';

const TOP_LEFT_POINTS = [12, 13, 14, 15, 16, 17] as const;
const TOP_RIGHT_POINTS = [18, 19, 20, 21, 22, 23] as const;
const BOTTOM_LEFT_POINTS = [11, 10, 9, 8, 7, 6] as const;
const BOTTOM_RIGHT_POINTS = [5, 4, 3, 2, 1, 0] as const;

interface PointColumnProps {
  pointIdx: number;
  countSigned: number;
  isTop: boolean;
  isSelected: boolean;
  isClickableSource: boolean;
  targetMoves: TavlaMove[];
  onSelectSource: () => void;
  onExecuteMove: (move: TavlaMove) => void;
}

function PointColumn({
  pointIdx,
  countSigned,
  isTop,
  isSelected,
  isClickableSource,
  targetMoves,
  onSelectSource,
  onExecuteMove,
}: PointColumnProps) {
  const absCount = Math.abs(countSigned);
  const checkerColor: TavlaColor | null =
    countSigned > 0 ? 'white' : countSigned < 0 ? 'black' : null;
  const isTarget = targetMoves.length > 0;
  const triangleBg =
    pointIdx % 2 === 0 ? 'bg-[#7c2d12]/80' : 'bg-[#29170f]/85';

  const visibleCheckers = Math.min(5, absCount);

  return (
    <div
      onClick={() => {
        if (isTarget) {
          onExecuteMove(targetMoves[0]!);
        } else if (isClickableSource) {
          onSelectSource();
        }
      }}
      className={`relative flex h-36 flex-1 flex-col items-center justify-between rounded border transition sm:h-44 ${
        isTop ? 'pt-1 pb-2' : 'pt-2 pb-1'
      } ${
        isTarget
          ? 'cursor-pointer border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-400/70'
          : isSelected
            ? 'cursor-pointer border-amber-300 bg-amber-400/20 ring-2 ring-amber-300'
            : isClickableSource
              ? 'cursor-pointer border-amber-200/20 hover:border-amber-300/60'
              : 'border-amber-900/35'
      }`}
    >
      {/* Üçgen arka plan göstergesi */}
      <div
        className={`pointer-events-none absolute inset-x-1 ${
          isTop ? 'top-0 bottom-5 rounded-b-full' : 'top-5 bottom-0 rounded-t-full'
        } ${triangleBg} opacity-75`}
      />

      {/* Hane numarası */}
      <span
        className={`relative z-10 font-mono text-[9px] text-amber-200/65 ${
          isTop ? 'order-first' : 'order-last'
        }`}
      >
        {pointIdx + 1}
      </span>

      {/* Pullar */}
      <div
        className={`relative z-10 flex flex-1 flex-col items-center gap-0.5 ${
          isTop ? 'justify-start' : 'justify-end'
        }`}
      >
        {Array.from({ length: visibleCheckers }).map((_, i) => (
          <div
            key={i}
            className={`flex h-5 w-5 items-center justify-center rounded-full border-2 text-[9px] font-extrabold shadow sm:h-6 sm:w-6 ${
              checkerColor === 'white'
                ? 'border-amber-200 bg-gradient-to-b from-[#fffaf0] to-[#dfd0b4] text-zinc-800'
                : 'border-zinc-500 bg-gradient-to-b from-zinc-700 to-zinc-950 text-amber-100'
            }`}
          >
            {absCount > 5 && i === visibleCheckers - 1 ? absCount : ''}
          </div>
        ))}
      </div>

      {/* Birden fazla zar seçeneği varsa hedef rozeti */}
      {isTarget && (
        <span className="relative z-10 rounded bg-emerald-500 px-1 text-[9px] font-extrabold text-zinc-950">
          {targetMoves.map((m) => m.die).join('/')}
        </span>
      )}
    </div>
  );
}

/**
 * Yan masadaki etkileşimli 2 kişilik Türk Tavlası oyun arayüzü.
 * (Solo: Tavla Ustası Bot'a karşı, Multiplayer: 2 gerçek oyuncu veya bot).
 */
export function TavlaGameOverlay() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const posture = useCafeStore((s) => s.posture);
  const activeTable = useCafeStore((s) => s.activeTable);
  const toggleScorepad = useCafeStore((s) => s.toggleScorepad);

  const playMode = useMultiplayerStore((s) => s.playMode);
  const tavlaState = useTavlaStore((s) => s.tavlaState);
  const localSeat = useTavlaStore((s) => s.localSeat);
  const selectedFrom = useTavlaStore((s) => s.selectedFrom);
  const rollDice = useTavlaStore((s) => s.rollDice);
  const selectPoint = useTavlaStore((s) => s.selectPoint);
  const makeMove = useTavlaStore((s) => s.makeMove);
  const startVsBot = useTavlaStore((s) => s.startVsBot);
  const startNewGame = useTavlaStore((s) => s.startNewGame);
  const standFromTavla = useTavlaStore((s) => s.standFromTavla);

  if (
    !hasEnteredCafe ||
    isPaused ||
    posture !== 'SEATED' ||
    activeTable !== 'tavla' ||
    !tavlaState
  ) {
    return null;
  }

  const myColor: TavlaColor = localSeat === 1 ? 'black' : 'white';
  const isMyTurn = tavlaState.turn === myColor;
  const legalMoves = isMyTurn ? tavlaState.legalMoves : [];

  const movesBySource = new Map<number | 'bar', TavlaMove[]>();
  for (const m of legalMoves) {
    const arr = movesBySource.get(m.from) ?? [];
    arr.push(m);
    movesBySource.set(m.from, arr);
  }

  const activeMovesFromSelected =
    selectedFrom !== null ? (movesBySource.get(selectedFrom) ?? []) : [];
  const offMoves = activeMovesFromSelected.filter((m) => m.to === 'off');

  const getTargetMoves = (pointIdx: number): TavlaMove[] =>
    activeMovesFromSelected.filter((m) => m.to === pointIdx);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between p-3 select-none">
      {/* Üst Bilgi Çubuğu */}
      <div className="pointer-events-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/35 bg-[#1b1009]/92 px-4 py-2 text-xs text-amber-50 shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-3">
          <span className="font-serif text-base font-bold text-amber-300">TAVLA MASASI</span>
          <span className="rounded-lg border border-amber-200/20 bg-white/10 px-2 py-0.5 font-semibold">
            ⚪ {tavlaState.whiteName}: {tavlaState.score.white}
          </span>
          <span className="text-amber-300/60">vs</span>
          <span className="rounded-lg border border-zinc-500/40 bg-black/40 px-2 py-0.5 font-semibold">
            ⚫ {tavlaState.blackName}: {tavlaState.score.black}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              isMyTurn
                ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50'
                : 'bg-white/10 text-amber-200/80'
            }`}
          >
            {tavlaState.phase === 'WAITING'
              ? 'Rakip Bekleniyor'
              : isMyTurn
                ? `Sıra Sende (${myColor === 'white' ? 'Beyaz' : 'Siyah'})`
                : `Sıra: ${tavlaState.turn === 'white' ? tavlaState.whiteName : tavlaState.blackName}`}
          </span>

          <button
            type="button"
            onClick={() => toggleScorepad()}
            className="cursor-pointer rounded-lg border border-amber-300/25 bg-white/5 px-2.5 py-1 text-[11px] text-amber-100 hover:bg-white/10"
          >
            [TAB] Skor
          </button>
          <button
            type="button"
            onClick={() => standFromTavla()}
            className="cursor-pointer rounded-lg border border-amber-300/45 bg-amber-500/25 px-3 py-1 font-semibold text-amber-50 hover:bg-amber-500/40"
          >
            [F] Kalk
          </button>
        </div>
      </div>

      {/* Ana Tavla Tahtası */}
      <div className="pointer-events-auto w-full max-w-4xl rounded-3xl border-4 border-[#4d2914] bg-gradient-to-b from-[#cfa974] to-[#b88f5a] p-3 shadow-[0_24px_80px_rgba(0,0,0,0.8)]">
        {/* Durum & Zar Satırı */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#2c170b]/90 px-3 py-2 text-xs text-amber-100">
          <span>{tavlaState.lastLog}</span>

          <div className="flex items-center gap-2">
            {tavlaState.dice && (
              <div className="flex items-center gap-1.5">
                {tavlaState.dice.map((d, idx) => (
                  <span
                    key={idx}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-200 bg-[#faf5ea] font-mono text-sm font-extrabold text-zinc-900 shadow"
                  >
                    {d}
                  </span>
                ))}
                {tavlaState.remainingDice.length > 0 && (
                  <span className="ml-1 text-[11px] text-emerald-300">
                    Kalan: [{tavlaState.remainingDice.join(', ')}]
                  </span>
                )}
              </div>
            )}

            {tavlaState.phase === 'WAITING' && playMode === 'multiplayer' && (
              <button
                type="button"
                onClick={() => startVsBot()}
                className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1 font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Tavla Botu ile Oyna
              </button>
            )}

            {tavlaState.phase === 'ROLLING' && isMyTurn && (
              <button
                type="button"
                onClick={() => rollDice()}
                className="cursor-pointer rounded-lg bg-amber-400 px-4 py-1 font-bold text-[#1a0f07] shadow hover:bg-amber-300"
              >
                🎲 [SPACE] Zar At
              </button>
            )}

            {tavlaState.phase === 'GAME_END' && (
              <button
                type="button"
                onClick={() => startNewGame()}
                className="cursor-pointer rounded-lg bg-emerald-500 px-4 py-1 font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Yeni El Başlat
              </button>
            )}
          </div>
        </div>

        {/* Tahta Üst + Orta Bar + Alt Sıra */}
        <div className="grid grid-cols-[1fr_54px_1fr_72px] gap-2 rounded-2xl border-2 border-[#3f200e] bg-[#402210] p-2">
          {/* Sol Üst: 13..18 */}
          <div className="flex gap-1">
            {TOP_LEFT_POINTS.map((pIdx) => (
              <PointColumn
                key={pIdx}
                pointIdx={pIdx}
                countSigned={tavlaState.points[pIdx] ?? 0}
                isTop
                isSelected={selectedFrom === pIdx}
                isClickableSource={movesBySource.has(pIdx)}
                targetMoves={getTargetMoves(pIdx)}
                onSelectSource={() => selectPoint(selectedFrom === pIdx ? null : pIdx)}
                onExecuteMove={makeMove}
              />
            ))}
          </div>

          {/* Orta Bar (Kırık Pullar) */}
          <div className="row-span-2 flex flex-col items-center justify-center gap-3 rounded-xl border border-amber-300/20 bg-[#2a160b] px-1 py-2">
            <span className="text-[9px] font-bold uppercase tracking-wider text-amber-300/70">
              BAR
            </span>
            <button
              type="button"
              disabled={!movesBySource.has('bar') || myColor !== 'black'}
              onClick={() => selectPoint(selectedFrom === 'bar' ? null : 'bar')}
              className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-zinc-500 bg-zinc-900 text-xs font-extrabold text-amber-100 ${
                selectedFrom === 'bar' && myColor === 'black'
                  ? 'ring-2 ring-amber-300'
                  : movesBySource.has('bar') && myColor === 'black'
                    ? 'cursor-pointer ring-2 ring-emerald-400'
                    : ''
              }`}
              title="Siyah kırık pullar"
            >
              {tavlaState.bar.black}
            </button>

            <button
              type="button"
              disabled={!movesBySource.has('bar') || myColor !== 'white'}
              onClick={() => selectPoint(selectedFrom === 'bar' ? null : 'bar')}
              className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-amber-200 bg-[#f6ebd4] text-xs font-extrabold text-zinc-900 ${
                selectedFrom === 'bar' && myColor === 'white'
                  ? 'ring-2 ring-amber-400'
                  : movesBySource.has('bar') && myColor === 'white'
                    ? 'cursor-pointer ring-2 ring-emerald-500'
                    : ''
              }`}
              title="Beyaz kırık pullar"
            >
              {tavlaState.bar.white}
            </button>
          </div>

          {/* Sağ Üst: 19..24 (Siyah Ev) */}
          <div className="flex gap-1">
            {TOP_RIGHT_POINTS.map((pIdx) => (
              <PointColumn
                key={pIdx}
                pointIdx={pIdx}
                countSigned={tavlaState.points[pIdx] ?? 0}
                isTop
                isSelected={selectedFrom === pIdx}
                isClickableSource={movesBySource.has(pIdx)}
                targetMoves={getTargetMoves(pIdx)}
                onSelectSource={() => selectPoint(selectedFrom === pIdx ? null : pIdx)}
                onExecuteMove={makeMove}
              />
            ))}
          </div>

          {/* Sağ Üst: Siyah Toplama Yuvası */}
          <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-amber-300/20 bg-[#231209] p-1.5 text-center">
            <span className="text-[9px] font-bold text-amber-200/75">⚫ Toplanan</span>
            <span className="font-mono text-lg font-extrabold text-amber-100">
              {tavlaState.borneOff.black}/15
            </span>
            {myColor === 'black' && offMoves.length > 0 && (
              <button
                type="button"
                onClick={() => makeMove(offMoves[0]!)}
                className="w-full cursor-pointer rounded-lg bg-emerald-500 px-1 py-1 text-[10px] font-extrabold text-zinc-950 hover:bg-emerald-400"
              >
                + Topla ({offMoves[0]!.die})
              </button>
            )}
          </div>

          {/* Sol Alt: 12..7 */}
          <div className="flex gap-1">
            {BOTTOM_LEFT_POINTS.map((pIdx) => (
              <PointColumn
                key={pIdx}
                pointIdx={pIdx}
                countSigned={tavlaState.points[pIdx] ?? 0}
                isTop={false}
                isSelected={selectedFrom === pIdx}
                isClickableSource={movesBySource.has(pIdx)}
                targetMoves={getTargetMoves(pIdx)}
                onSelectSource={() => selectPoint(selectedFrom === pIdx ? null : pIdx)}
                onExecuteMove={makeMove}
              />
            ))}
          </div>

          {/* Sağ Alt: 6..1 (Beyaz Ev) */}
          <div className="flex gap-1">
            {BOTTOM_RIGHT_POINTS.map((pIdx) => (
              <PointColumn
                key={pIdx}
                pointIdx={pIdx}
                countSigned={tavlaState.points[pIdx] ?? 0}
                isTop={false}
                isSelected={selectedFrom === pIdx}
                isClickableSource={movesBySource.has(pIdx)}
                targetMoves={getTargetMoves(pIdx)}
                onSelectSource={() => selectPoint(selectedFrom === pIdx ? null : pIdx)}
                onExecuteMove={makeMove}
              />
            ))}
          </div>

          {/* Sağ Alt: Beyaz Toplama Yuvası */}
          <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-amber-300/20 bg-[#231209] p-1.5 text-center">
            <span className="text-[9px] font-bold text-amber-200/75">⚪ Toplanan</span>
            <span className="font-mono text-lg font-extrabold text-amber-100">
              {tavlaState.borneOff.white}/15
            </span>
            {myColor === 'white' && offMoves.length > 0 && (
              <button
                type="button"
                onClick={() => makeMove(offMoves[0]!)}
                className="w-full cursor-pointer rounded-lg bg-emerald-500 px-1 py-1 text-[10px] font-extrabold text-zinc-950 hover:bg-emerald-400"
              >
                + Topla ({offMoves[0]!.die})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Alt Boşluk */}
      <div className="text-[11px] text-amber-200/80">
        Sağ Tık basılı tutarak etrafa bakabilir, [T] ile içeceğini yudumlayabilirsin.
      </div>
    </div>
  );
}

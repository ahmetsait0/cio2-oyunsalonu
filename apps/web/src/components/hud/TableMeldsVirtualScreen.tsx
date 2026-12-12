'use client';

import { useState } from 'react';
import {
  validateLayoffTile,
  validateStealOkey,
  type PlayerSeatIndex,
  type SanitizedGameState,
  type TableMeld,
  type Tile,
  type TileColor,
  type TileSpec,
} from '@kafe101/okey-engine';

interface TableMeldsVirtualScreenProps {
  melds: readonly TableMeld[];
  players: SanitizedGameState['players'];
  humanSeat: PlayerSeatIndex;
  okeySpec: TileSpec | null;
  selectedTile: Tile | null;
  canModifyTable: boolean;
  onLayoff: (tileId: string, targetMeldId: string, position?: 'start' | 'end') => void;
  onStealOkey: (targetMeldId: string, slotIndex: number, replacementTileId: string) => void;
}

const TILE_TEXT_COLOR: Record<TileColor, string> = {
  red: 'text-red-600',
  blue: 'text-blue-700',
  black: 'text-zinc-900',
  yellow: 'text-amber-600',
};

const TILE_DOT_COLOR: Record<TileColor, string> = {
  red: 'bg-red-600',
  blue: 'bg-blue-700',
  black: 'bg-zinc-900',
  yellow: 'bg-amber-500',
};

const SEAT_OWNER_COLOR: Record<PlayerSeatIndex, string> = {
  0: 'text-amber-300',
  1: 'text-sky-300',
  2: 'text-emerald-300',
  3: 'text-rose-300',
};

const MELD_KIND_LABEL = {
  run: 'Seri',
  set: 'Grup',
  pair: 'Çift',
} as const;

/**
 * Sandalyede otururken masanın tam üzerinde açılan net sanal masa ekranı.
 * Masaya açılan tüm perleri/çiftleri, Sahte Okey ve Gerçek Okey karşılıklarıyla
 * kristal netliğinde gösterir; seçili taşla tek tıkla işleme (+) ve Okey çalma imkânı sunar.
 */
export function TableMeldsVirtualScreen({
  melds,
  players,
  humanSeat,
  okeySpec,
  selectedTile,
  canModifyTable,
  onLayoff,
  onStealOkey,
}: TableMeldsVirtualScreenProps) {
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);

  if (melds.length === 0) {
    return (
      <div className="pointer-events-auto mx-auto mt-1.5 flex items-center gap-2 rounded-2xl border border-amber-300/25 bg-[#121f17]/82 px-4 py-1.5 text-xs text-amber-100/90 shadow-lg backdrop-blur-md">
        <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
        <span className="font-semibold text-amber-200">Masa Sanal Ekranı</span>
        <span className="text-amber-200/50">·</span>
        <span className="text-amber-100/75">
          Henüz masaya açılan taş yok — 101 puan seri veya 5 çiftle açılabilir
        </span>
      </div>
    );
  }

  let totalTiles = 0;
  for (const m of melds) {
    totalTiles += m.slots.length;
  }

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        className="pointer-events-auto mx-auto mt-1.5 flex cursor-pointer items-center gap-2 rounded-2xl border border-amber-300/40 bg-[#122219]/90 px-4 py-1.5 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md transition hover:border-amber-300/70 hover:bg-[#172b20]"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        <span>
          Masa Sanal Ekranını Göster ({melds.length} per · {totalTiles} taş)
        </span>
      </button>
    );
  }

  const meldStates = melds.map((meld) => {
    const canStart = Boolean(
      canModifyTable &&
        selectedTile &&
        okeySpec &&
        meld.kind === 'run' &&
        validateLayoffTile(selectedTile, meld, okeySpec, 'start').ok
    );
    const canEnd = Boolean(
      canModifyTable &&
        selectedTile &&
        okeySpec &&
        meld.kind === 'run' &&
        validateLayoffTile(selectedTile, meld, okeySpec, 'end').ok
    );
    const canSet = Boolean(
      canModifyTable &&
        selectedTile &&
        okeySpec &&
        meld.kind === 'set' &&
        validateLayoffTile(selectedTile, meld, okeySpec).ok
    );
    const stealSlots = meld.slots.map((slot, sIdx) =>
      Boolean(
        canModifyTable &&
          selectedTile &&
          okeySpec &&
          slot.isWildcard &&
          validateStealOkey(selectedTile, meld, sIdx, okeySpec).ok
      )
    );
    const hasAction =
      canStart || canEnd || canSet || stealSlots.some((allowed) => allowed);

    return { meld, canStart, canEnd, canSet, stealSlots, hasAction };
  });

  const anyActionAvailable = meldStates.some((ms) => ms.hasAction);

  return (
    <section
      aria-label="Masa Sanal Ekranı"
      className="pointer-events-auto mx-auto mt-1.5 w-full max-w-4xl rounded-2xl border border-amber-300/40 bg-gradient-to-b from-[#13261b]/92 via-[#102017]/94 to-[#0d1912]/95 shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-md"
    >
      {/* Üst Başlık Şeridi */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/15 px-3.5 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
          <span className="font-bold tracking-wider text-amber-200">MASA SANAL EKRANI</span>
          <span className="rounded-md border border-amber-300/25 bg-black/30 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-200">
            {melds.length} Per · {totalTiles} Taş
          </span>
        </div>

        {canModifyTable && (
          <span className="text-[11px] font-medium text-emerald-200/90">
            {selectedTile
              ? anyActionAvailable
                ? 'İşlemek için + butonuna, Okey çalmak için ★ taşına tıkla'
                : 'Seçili taş bu masadaki perlere uymuyor'
              : 'Taş işlemek veya Okey çalmak için ıstakadan bir taş seç'}
          </span>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="cursor-pointer rounded-lg border border-amber-300/25 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 transition hover:bg-white/10"
          >
            {expanded ? 'Normal' : 'Genişlet'}
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="cursor-pointer rounded-lg border border-amber-300/25 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200/85 transition hover:bg-white/10"
          >
            Gizle
          </button>
        </div>
      </div>

      {/* Açılan Perler Izgarası */}
      <div
        className={`${
          expanded ? 'max-h-[50vh]' : 'max-h-[30vh]'
        } overflow-y-auto p-2.5`}
      >
        <div className="flex flex-wrap items-start justify-center gap-2.5">
          {meldStates.map(({ meld, canStart, canEnd, canSet, stealSlots, hasAction }) => {
            const owner = players[meld.ownerSeat];
            const ownerLabel = `${owner.displayName}${meld.ownerSeat === humanSeat ? ' (Sen)' : ''}`;

            return (
              <div
                key={meld.id}
                className={`rounded-xl border px-2.5 py-1.5 transition ${
                  hasAction
                    ? 'border-emerald-400/70 bg-emerald-950/35 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                    : 'border-amber-200/15 bg-black/28'
                }`}
              >
                {/* Kart Başlığı */}
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                  <span className={`font-bold ${SEAT_OWNER_COLOR[meld.ownerSeat]}`}>
                    {ownerLabel}
                  </span>
                  <span className="font-mono text-amber-200/75">
                    {MELD_KIND_LABEL[meld.kind]}
                    {meld.kind !== 'pair' ? ` · ${meld.scoreValue}` : ''}
                  </span>
                </div>

                {/* Taş Sırası */}
                <div className="flex items-center gap-1">
                  {canStart && selectedTile && (
                    <button
                      type="button"
                      title="Seçili taşı başa işle"
                      onClick={() => onLayoff(selectedTile.id, meld.id, 'start')}
                      className="flex h-11 w-6 cursor-pointer items-center justify-center rounded-md border border-emerald-400/70 bg-emerald-500/25 text-sm font-extrabold text-emerald-200 transition hover:bg-emerald-500/40 sm:h-12"
                    >
                      +
                    </button>
                  )}

                  {meld.slots.map((slot, sIdx) => {
                    const textColor = TILE_TEXT_COLOR[slot.resolvedColor];
                    const dotColor = TILE_DOT_COLOR[slot.resolvedColor];
                    const canSteal = stealSlots[sIdx] ?? false;

                    const tileContent = (
                      <>
                        {slot.isWildcard && (
                          <span className="text-[9px] leading-none font-bold text-amber-600">
                            ★
                          </span>
                        )}
                        {!slot.isWildcard && slot.tile.isFalseJoker && (
                          <span className="absolute top-0.5 right-0.5 rounded bg-purple-700 px-0.5 text-[8px] leading-tight font-extrabold text-white">
                            S
                          </span>
                        )}
                        <span
                          className={`font-sans text-sm leading-none font-extrabold sm:text-base ${textColor}`}
                        >
                          {slot.resolvedNumber}
                        </span>
                        <span className={`mt-1 h-1.5 w-1.5 rounded-full ${dotColor}`} />
                      </>
                    );

                    if (canSteal && selectedTile) {
                      return (
                        <button
                          key={slot.tileId}
                          type="button"
                          title="Gerçek Okey'i Çal!"
                          onClick={() => onStealOkey(meld.id, sIdx, selectedTile.id)}
                          className="relative flex h-11 w-8 cursor-pointer flex-col items-center justify-center rounded-md border-2 border-amber-400 bg-gradient-to-b from-[#fff7dc] to-[#f4dfa6] shadow ring-2 ring-emerald-400 animate-pulse sm:h-12 sm:w-9"
                        >
                          {tileContent}
                        </button>
                      );
                    }

                    return (
                      <div
                        key={slot.tileId}
                        title={
                          slot.isWildcard
                            ? `Okey (${slot.resolvedColor} ${slot.resolvedNumber})`
                            : slot.tile.isFalseJoker
                              ? `Sahte Okey (${slot.resolvedColor} ${slot.resolvedNumber})`
                              : undefined
                        }
                        className={`relative flex h-11 w-8 flex-col items-center justify-center rounded-md border-b-2 shadow-sm sm:h-12 sm:w-9 ${
                          slot.isWildcard
                            ? 'border border-amber-400/90 border-b-2 border-b-amber-600 bg-gradient-to-b from-[#fff7dc] to-[#f5e3af]'
                            : 'border border-[#e6d5b3] border-b-2 border-b-[#bda57a] bg-gradient-to-b from-[#fffbf2] to-[#efe2c6]'
                        }`}
                      >
                        {tileContent}
                      </div>
                    );
                  })}

                  {canEnd && selectedTile && (
                    <button
                      type="button"
                      title="Seçili taşı sona işle"
                      onClick={() => onLayoff(selectedTile.id, meld.id, 'end')}
                      className="flex h-11 w-6 cursor-pointer items-center justify-center rounded-md border border-emerald-400/70 bg-emerald-500/25 text-sm font-extrabold text-emerald-200 transition hover:bg-emerald-500/40 sm:h-12"
                    >
                      +
                    </button>
                  )}

                  {canSet && selectedTile && (
                    <button
                      type="button"
                      title="Seçili taşı gruba işle"
                      onClick={() => onLayoff(selectedTile.id, meld.id)}
                      className="flex h-11 w-6 cursor-pointer items-center justify-center rounded-md border border-emerald-400/70 bg-emerald-500/25 text-sm font-extrabold text-emerald-200 transition hover:bg-emerald-500/40 sm:h-12"
                    >
                      +
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

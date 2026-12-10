import { getLeftSeat, isTrueOkey, resolveEffectiveTile } from './deck.js';
import { sortByPairs, sortByRuns } from './sorter.js';
import type { GameAction, GameState, PlayerSeatIndex, Tile, TileSpec } from './types.js';
import { isTilePlayableOnTable, validateLayoffTile, validateStealOkey } from './validator.js';

export type BotMode = 'FULL_BOT' | 'SAFE_FALLBACK';

function chooseSafestDiscard(state: GameState, seat: PlayerSeatIndex): Tile {
  const player = state.players[seat];
  const okeySpec = state.okeySpec!;

  if (player.hand.length === 1) {
    return player.hand[0]!;
  }

  // Her taşın tutma skorunu hesapla (en düşük skorlu taş atılır)
  let bestTile = player.hand[0]!;
  let lowestKeepScore = Number.POSITIVE_INFINITY;

  for (const tile of player.hand) {
    let keepScore = 0;

    // Bitiş dışı Gerçek Okey'i asla atma
    if (isTrueOkey(tile, okeySpec)) {
      keepScore += 10000;
    } else if (isTilePlayableOnTable(tile, state.tableMelds, okeySpec)) {
      // İşlek taş atıp +101 ceza yeme
      keepScore += 5000;
    }

    const eff = resolveEffectiveTile(tile, okeySpec);
    if (!eff.isWildcard && eff.color !== null && eff.number !== null) {
      // Eldeki komşu taşlara yakınlık bonusu (per potansiyeli)
      for (const other of player.hand) {
        if (other.id === tile.id) continue;
        const oe = resolveEffectiveTile(other, okeySpec);
        if (oe.isWildcard || oe.color === null || oe.number === null) continue;

        if (oe.color === eff.color && Math.abs(oe.number - eff.number) === 1) {
          keepScore += 28;
        } else if (oe.number === eff.number && oe.color !== eff.color) {
          keepScore += 24;
        } else if (oe.color === eff.color && oe.number === eff.number) {
          keepScore += 18;
        }
      }

      // Eşitlikte eldeki yüksek sayıyı elden çıkar (ceza riskini azalt)
      keepScore -= eff.number * 0.6;
    }

    if (keepScore < lowestKeepScore) {
      lowestKeepScore = keepScore;
      bestTile = tile;
    }
  }

  return bestTile;
}

function findLayoffOpportunity(
  state: GameState,
  seat: PlayerSeatIndex,
  restrictToTileId?: string
): GameAction | null {
  const player = state.players[seat];
  const okeySpec = state.okeySpec!;
  if (player.openedType === null) return null;
  if (player.openedType === 'pairs' && !state.config.pairOpenerCanLayoff) return null;

  const rawTiles = restrictToTileId
    ? player.hand.filter((t) => t.id === restrictToTileId)
    : player.hand;

  // 2 taş kaldığında Gerçek Okey'i son atış (OKEY_FINISH) için saklamak adına önce normal taşları dene
  const tiles = [...rawTiles].sort(
    (a, b) => Number(isTrueOkey(a, okeySpec)) - Number(isTrueOkey(b, okeySpec))
  );

  for (const tile of tiles) {
    // Gerçek Okey'i sadece el 1-2 taşa indiyse veya zorunluysa işle
    if (isTrueOkey(tile, okeySpec) && player.hand.length > 2 && tile.id !== restrictToTileId) {
      continue;
    }
    for (const meld of state.tableMelds) {
      if (meld.kind === 'run') {
        if (validateLayoffTile(tile, meld, okeySpec, 'end').ok) {
          return { type: 'LAYOFF_TILE', seat, tileId: tile.id, targetMeldId: meld.id, position: 'end' };
        }
        if (validateLayoffTile(tile, meld, okeySpec, 'start').ok) {
          return { type: 'LAYOFF_TILE', seat, tileId: tile.id, targetMeldId: meld.id, position: 'start' };
        }
      } else if (meld.kind === 'set') {
        if (validateLayoffTile(tile, meld, okeySpec).ok) {
          return { type: 'LAYOFF_TILE', seat, tileId: tile.id, targetMeldId: meld.id };
        }
      }
    }
  }

  return null;
}

function findStealOkeyOpportunity(
  state: GameState,
  seat: PlayerSeatIndex,
  restrictToTileId?: string
): GameAction | null {
  const player = state.players[seat];
  const okeySpec = state.okeySpec!;
  if (player.openedType === null) return null;
  if (player.openedType === 'pairs' && !state.config.pairOpenerCanLayoff) return null;

  const rawTiles = restrictToTileId
    ? player.hand.filter((t) => t.id === restrictToTileId)
    : player.hand;

  // 2 taş kaldığında Gerçek Okey'i son atış (OKEY_FINISH) için saklamak adına önce normal taşları dene
  const tiles = [...rawTiles].sort(
    (a, b) => Number(isTrueOkey(a, okeySpec)) - Number(isTrueOkey(b, okeySpec))
  );

  for (const tile of tiles) {
    for (const meld of state.tableMelds) {
      for (let i = 0; i < meld.slots.length; i += 1) {
        if (meld.slots[i]?.isWildcard && validateStealOkey(tile, meld, i, okeySpec).ok) {
          return {
            type: 'STEAL_OKEY',
            seat,
            targetMeldId: meld.id,
            slotIndex: i,
            replacementTileId: tile.id,
          };
        }
      }
    }
  }

  return null;
}

function shouldTakeDiscard(state: GameState, seat: PlayerSeatIndex, okeySpec: TileSpec): boolean {
  const turn = state.turn;
  if (!turn || turn.hasReturnedDiscardThisTurn) return false;
  const leftPile = state.discardPiles[getLeftSeat(seat)];
  const topDiscard = leftPile[leftPile.length - 1];
  if (!topDiscard) return false;

  const player = state.players[seat];
  const simulatedHand = [...player.hand, topDiscard];

  if (player.openedType === null) {
    const runPlan = sortByRuns(simulatedHand, okeySpec);
    if (
      runPlan.totalCandidateScore >= state.runOpeningThreshold &&
      runPlan.candidateMelds.some((g) => g.includes(topDiscard.id))
    ) {
      return true;
    }
    const pairPlan = sortByPairs(simulatedHand, okeySpec);
    if (
      pairPlan.pairCount >= state.pairOpeningThreshold &&
      pairPlan.candidatePairs.some(([a, b]) => a === topDiscard.id || b === topDiscard.id)
    ) {
      return true;
    }
    return false;
  }

  // Zaten açtıysa: taşı doğrudan işleyebiliyor veya yeni per yapabiliyorsa al
  if (player.openedType === 'runs' || state.config.pairOpenerCanLayoff) {
    if (isTilePlayableOnTable(topDiscard, state.tableMelds, okeySpec)) {
      return true;
    }
  }
  if (player.openedType === 'runs') {
    const runPlan = sortByRuns(simulatedHand, okeySpec);
    if (runPlan.candidateMelds.some((g) => g.includes(topDiscard.id))) {
      return true;
    }
  } else if (player.openedType === 'pairs') {
    const pairPlan = sortByPairs(simulatedHand, okeySpec);
    if (pairPlan.candidatePairs.some(([a, b]) => a === topDiscard.id || b === topDiscard.id)) {
      return true;
    }
  }

  return false;
}

/**
 * Sunucu-taraflı 101 Okey Bot Karar Motoru.
 * - `FULL_BOT`: Lobideki bot koltukları ve kalıcı devralmalar için tam 101 stratejisi.
 * - `SAFE_FALLBACK`: Bağlantısı kopan oyuncunun sırasını kilitlenmeden güvenli ilerletir.
 */
export function decideBotAction(
  state: GameState,
  seat: PlayerSeatIndex,
  mode: BotMode = 'FULL_BOT',
  nowMs = 0
): GameAction | null {
  if (state.phase !== 'PLAYING' || !state.turn || !state.okeySpec) return null;
  if (state.turn.activeSeat !== seat) return null;

  const turn = state.turn;
  const player = state.players[seat];
  const okeySpec = state.okeySpec;

  // SAFE_FALLBACK: Oyuncunun elini bozmadan sadece ortadan çekip en güvenli taşı atar
  if (mode === 'SAFE_FALLBACK') {
    if (turn.subPhase === 'AWAITING_DRAW') {
      return { type: 'DRAW_FROM_DECK', seat };
    }
    if (turn.mustUseTileId && !turn.hasTableActionThisTurn) {
      return { type: 'RETURN_TAKEN_DISCARD', seat };
    }
    const safeTile = chooseSafestDiscard(state, seat);
    return { type: 'DISCARD_TILE', seat, tileId: safeTile.id, nowMs };
  }

  // 1) Çekme aşaması
  if (turn.subPhase === 'AWAITING_DRAW') {
    if (shouldTakeDiscard(state, seat, okeySpec)) {
      return { type: 'TAKE_DISCARD', seat };
    }
    return { type: 'DRAW_FROM_DECK', seat };
  }

  // 2) Gösterge bonusu kontrolü (ilk turda, yandan taş almadan)
  if (
    state.config.enableIndicatorBonus &&
    turn.turnNumber <= 4 &&
    turn.drewFrom !== 'discard' &&
    !player.indicatorDeclared &&
    state.indicatorTile &&
    player.hand.some(
      (t) =>
        !t.isFalseJoker &&
        t.color === state.indicatorTile!.color &&
        t.number === state.indicatorTile!.number
    )
  ) {
    return { type: 'DECLARE_INDICATOR', seat };
  }

  // 3) Yandan alınan taş varsa önce onu kullanan hamleyi bul
  const mustId = turn.mustUseTileId;

  if (player.openedType === null) {
    const runPlan = sortByRuns(player.hand, okeySpec);
    if (
      runPlan.totalCandidateScore >= state.runOpeningThreshold &&
      (!mustId || runPlan.candidateMelds.some((g) => g.includes(mustId)))
    ) {
      return { type: 'OPEN_HAND_RUNS', seat, groups: runPlan.candidateMelds };
    }

    const pairPlan = sortByPairs(player.hand, okeySpec);
    if (
      pairPlan.pairCount >= state.pairOpeningThreshold &&
      (!mustId || pairPlan.candidatePairs.some(([a, b]) => a === mustId || b === mustId))
    ) {
      return { type: 'OPEN_HAND_PAIRS', seat, pairs: pairPlan.candidatePairs };
    }

    if (mustId && !turn.hasTableActionThisTurn) {
      return { type: 'RETURN_TAKEN_DISCARD', seat };
    }
  } else if (mustId) {
    // Yandan alınan taş henüz kullanılmadıysa ÖNCE sadece onu kullanan hamleyi yap
    const mustSteal = findStealOkeyOpportunity(state, seat, mustId);
    if (mustSteal) return mustSteal;

    const mustLayoff = findLayoffOpportunity(state, seat, mustId);
    if (mustLayoff) return mustLayoff;

    if (player.openedType === 'runs') {
      const runPlan = sortByRuns(player.hand, okeySpec);
      const picked = runPlan.candidateMelds.find((g) => g.includes(mustId));
      if (picked) {
        return { type: 'PLACE_MELD', seat, tileIds: picked };
      }
    } else if (player.openedType === 'pairs') {
      const pairPlan = sortByPairs(player.hand, okeySpec);
      const picked = pairPlan.candidatePairs.find(([a, b]) => a === mustId || b === mustId);
      if (picked) {
        return { type: 'PLACE_MELD', seat, tileIds: [picked[0], picked[1]], kind: 'pair' };
      }
    }

    if (!turn.hasTableActionThisTurn) {
      return { type: 'RETURN_TAKEN_DISCARD', seat };
    }
  } else {
    // Önce varsa masadan Okey çal
    const steal = findStealOkeyOpportunity(state, seat);
    if (steal) return steal;

    // Sonra işleme yap
    const layoff = findLayoffOpportunity(state, seat);
    if (layoff) return layoff;

    // Yeni per/çift indir
    if (player.openedType === 'runs') {
      const runPlan = sortByRuns(player.hand, okeySpec);
      const picked = runPlan.candidateMelds[0];
      if (picked) {
        return { type: 'PLACE_MELD', seat, tileIds: picked };
      }
    } else if (player.openedType === 'pairs') {
      const pairPlan = sortByPairs(player.hand, okeySpec);
      const picked = pairPlan.candidatePairs[0];
      if (picked) {
        return { type: 'PLACE_MELD', seat, tileIds: [picked[0], picked[1]], kind: 'pair' };
      }
    }
  }

  // 4) Atış aşaması: en güvenli taşı at
  const discardTile = chooseSafestDiscard(state, seat);
  return { type: 'DISCARD_TILE', seat, tileId: discardTile.id, nowMs };
}

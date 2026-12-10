import {
  OKEY_IN_HAND_PENALTY,
  SEATS,
  UNOPENED_BASE_PENALTY,
} from './constants.js';
import { isTrueOkey, resolveEffectiveTile } from './deck.js';
import type {
  GameState,
  PlayerSeatIndex,
  RoundFinishType,
  RoundResult,
  RoundScoreEntry,
  Tile,
  TileSpec,
} from './types.js';

export interface FinishContext {
  readonly winnerSeat: PlayerSeatIndex | null;
  readonly discardedLastTile: Tile | null;
}

/**
 * Elde kalan taşların 101 Okey ceza puanı toplamını hesaplar:
 * - Normal taş & Sahte Okey: efektif sayı değeri (1..13)
 * - Elde kalan her Gerçek Okey: +101 puan
 */
export function calculateRemainingHandSum(
  hand: readonly Tile[],
  okeySpec: TileSpec
): { sum: number; okeyCount: number } {
  let sum = 0;
  let okeyCount = 0;

  for (const tile of hand) {
    if (isTrueOkey(tile, okeySpec)) {
      sum += OKEY_IN_HAND_PENALTY;
      okeyCount += 1;
    } else {
      const eff = resolveEffectiveTile(tile, okeySpec);
      sum += eff.number ?? 0;
    }
  }

  return { sum, okeyCount };
}

function resolveFinishType(
  isHandFinish: boolean,
  isPairFinish: boolean,
  isOkeyFinish: boolean
): RoundFinishType {
  if (isHandFinish && isPairFinish && isOkeyFinish) return 'HAND_PAIR_AND_OKEY_FINISH';
  if (isHandFinish && isOkeyFinish) return 'HAND_AND_OKEY_FINISH';
  if (isPairFinish && isOkeyFinish) return 'PAIR_AND_OKEY_FINISH';
  if (isHandFinish && isPairFinish) return 'HAND_AND_PAIR_FINISH';
  if (isHandFinish) return 'HAND_FINISH';
  if (isPairFinish) return 'PAIR_FINISH';
  if (isOkeyFinish) return 'OKEY_FINISH';
  return 'NORMAL';
}

/**
 * Tur sonu puan tablosunu tam 101 Okey kurallarına göre hesaplar.
 */
export function computeRoundResult(state: GameState, ctx: FinishContext): RoundResult {
  const okeySpec = state.okeySpec;
  if (!okeySpec) {
    throw new Error('okeySpec olmadan tur puanlaması yapılamaz.');
  }

  const { winnerSeat, discardedLastTile } = ctx;
  const turnNumber = state.turn?.turnNumber ?? 0;

  let finishType: RoundFinishType = 'DECK_EXHAUSTED';
  let specialCount = 0;

  if (winnerSeat !== null) {
    const winner = state.players[winnerSeat];
    const isHandFinish = winner.openedOnTurn === null || winner.openedOnTurn === turnNumber;
    const isPairFinish = winner.openedType === 'pairs';
    const isOkeyFinish = discardedLastTile !== null && isTrueOkey(discardedLastTile, okeySpec);

    specialCount = Number(isHandFinish) + Number(isPairFinish) + Number(isOkeyFinish);
    finishType = resolveFinishType(isHandFinish, isPairFinish, isOkeyFinish);
  }

  const winnerBonus =
    winnerSeat === null
      ? 0
      : specialCount === 0
        ? -101
        : specialCount === 1
          ? -202
          : -404;

  // Özel bitişlerde (Elden / Çift / Okey atarak) kaybedenlerin cezası 2 katına çıkar
  const roundFinishMult = winnerSeat !== null && specialCount >= 1 ? 2 : 1;

  const revealedHands: Record<PlayerSeatIndex, Tile[]> = {
    0: state.players[0].hand.slice(),
    1: state.players[1].hand.slice(),
    2: state.players[2].hand.slice(),
    3: state.players[3].hand.slice(),
  };

  const entries: RoundScoreEntry[] = SEATS.map((seat) => {
    const player = state.players[seat];
    const isWinner = winnerSeat === seat;
    const { sum: remainingHandSum, okeyCount: remainingOkeyCount } = calculateRemainingHandSum(
      player.hand,
      okeySpec
    );

    const finishBonus = isWinner ? winnerBonus : 0;

    let handPenalty = 0;
    if (!isWinner) {
      if (player.openedType === null) {
        handPenalty = UNOPENED_BASE_PENALTY * roundFinishMult;
      } else {
        const personalMult = player.openedType === 'pairs' ? 2 : 1;
        handPenalty = remainingHandSum * personalMult * roundFinishMult;
      }
    }

    const netRoundScore = finishBonus + handPenalty + player.roundPenalty + player.roundBonus;
    const newTotalScore = player.totalScore + netRoundScore;

    return {
      seat,
      playerId: player.playerId,
      openedType: player.openedType,
      remainingHandSum,
      remainingOkeyCount,
      finishBonus,
      handPenalty,
      midRoundPenalties: player.roundPenalty,
      indicatorBonus: player.roundBonus,
      netRoundScore,
      newTotalScore,
    };
  });

  return {
    roundIndex: state.roundIndex,
    winnerSeat,
    finishType,
    entries,
    revealedHands,
  };
}

/**
 * En düşük toplam puana sahip oyuncu(ları) maç kazananı olarak döndürür.
 */
export function determineMatchWinners(state: GameState): PlayerSeatIndex[] {
  let minScore = Number.POSITIVE_INFINITY;
  for (const seat of SEATS) {
    const score = state.players[seat].totalScore;
    if (score < minScore) {
      minScore = score;
    }
  }
  return SEATS.filter((seat) => state.players[seat].totalScore === minScore);
}

import {
  DEFAULT_MATCH_CONFIG,
  DEFAULT_PAIR_OPENING_THRESHOLD,
  DEFAULT_RUN_OPENING_THRESHOLD,
  INDICATOR_BONUS_POINTS,
  PENALTY_POINTS,
  SEATS,
} from './constants.js';
import { dealRoundTiles, getLeftSeat, getNextSeat, isTrueOkey } from './deck.js';
import { computeRoundResult, determineMatchWinners } from './scorer.js';
import type {
  DomainEvent,
  EngineErrorCode,
  EngineResult,
  GameAction,
  GameState,
  MatchConfig,
  PenaltyReason,
  PenaltyRecord,
  PlayerGameState,
  PlayerSeatIndex,
  PlayerSeatSeed,
  SanitizedGameState,
  SanitizedPlayerState,
  TableMeld,
  Tile,
} from './types.js';
import {
  isTilePlayableOnTable,
  validateLayoffTile,
  validateMeld,
  validatePair,
  validateRun,
  validateSet,
  validateStealOkey,
} from './validator.js';

function fail(errorCode: EngineErrorCode, message: string): EngineResult {
  return { ok: false, errorCode, message };
}

function cloneState(state: GameState): GameState {
  return {
    ...state,
    config: { ...state.config },
    dice: state.dice ? [state.dice[0], state.dice[1]] : null,
    indicatorTile: state.indicatorTile ? { ...state.indicatorTile } : null,
    okeySpec: state.okeySpec ? { ...state.okeySpec } : null,
    drawPile: state.drawPile.slice(),
    discardPiles: {
      0: state.discardPiles[0].slice(),
      1: state.discardPiles[1].slice(),
      2: state.discardPiles[2].slice(),
      3: state.discardPiles[3].slice(),
    },
    tableMelds: state.tableMelds.map((m) => ({
      ...m,
      slots: m.slots.map((s) => ({ ...s })),
    })),
    players: {
      0: { ...state.players[0], hand: state.players[0].hand.slice(), roundHistory: state.players[0].roundHistory.slice() },
      1: { ...state.players[1], hand: state.players[1].hand.slice(), roundHistory: state.players[1].roundHistory.slice() },
      2: { ...state.players[2], hand: state.players[2].hand.slice(), roundHistory: state.players[2].roundHistory.slice() },
      3: { ...state.players[3], hand: state.players[3].hand.slice(), roundHistory: state.players[3].roundHistory.slice() },
    },
    turn: state.turn ? { ...state.turn } : null,
    penalties: state.penalties.slice(),
    lastRoundResult: state.lastRoundResult,
    winnerSeats: state.winnerSeats.slice(),
  };
}

function makePlayerState(seed: PlayerSeatSeed): PlayerGameState {
  return {
    seat: seed.seat,
    playerId: seed.playerId,
    displayName: seed.displayName,
    isBot: Boolean(seed.isBot),
    hand: [],
    openedType: null,
    openedOnTurn: null,
    indicatorDeclared: false,
    roundPenalty: 0,
    roundBonus: 0,
    totalScore: 0,
    roundHistory: [],
  };
}

/**
 * 4 koltuklu başlangıç `LOBBY` durumunu oluşturur.
 */
export function createInitialGameState(
  seats: readonly [PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed],
  configOverrides?: Partial<MatchConfig>
): GameState {
  const sorted = seats.slice().sort((a, b) => a.seat - b.seat);
  const bySeat: Record<PlayerSeatIndex, PlayerGameState> = {
    0: makePlayerState(sorted[0]!),
    1: makePlayerState(sorted[1]!),
    2: makePlayerState(sorted[2]!),
    3: makePlayerState(sorted[3]!),
  };

  return {
    phase: 'LOBBY',
    config: { ...DEFAULT_MATCH_CONFIG, ...configOverrides },
    roundIndex: 0,
    startingSeat: 0,
    rngSeed: 1,
    dice: null,
    indicatorTile: null,
    okeySpec: null,
    drawPile: [],
    discardPiles: { 0: [], 1: [], 2: [], 3: [] },
    tableMelds: [],
    runOpeningThreshold: DEFAULT_RUN_OPENING_THRESHOLD,
    pairOpeningThreshold: DEFAULT_PAIR_OPENING_THRESHOLD,
    players: bySeat,
    turn: null,
    penalties: [],
    lastRoundResult: null,
    winnerSeats: [],
    nextMeldSeq: 1,
  };
}

function recordPenalty(
  next: GameState,
  seat: PlayerSeatIndex,
  reason: PenaltyReason,
  tileId: string,
  events: DomainEvent[]
): void {
  const record: PenaltyRecord = {
    seat,
    reason,
    points: PENALTY_POINTS,
    tileId,
    turnNumber: next.turn?.turnNumber ?? 0,
  };
  next.players[seat].roundPenalty += PENALTY_POINTS;
  next.penalties.push(record);
  events.push({ type: 'PENALTY_APPLIED', record });
}

function finishRound(
  next: GameState,
  winnerSeat: PlayerSeatIndex | null,
  discardedLastTile: Tile | null,
  events: DomainEvent[]
): void {
  const result = computeRoundResult(next, { winnerSeat, discardedLastTile });

  for (const entry of result.entries) {
    const p = next.players[entry.seat];
    p.totalScore = entry.newTotalScore;
    p.roundHistory.push(entry.netRoundScore);
  }

  next.lastRoundResult = result;
  next.turn = null;
  events.push({ type: 'ROUND_ENDED', result });

  if (next.roundIndex >= next.config.totalRounds) {
    next.phase = 'MATCH_END';
    next.winnerSeats = determineMatchWinners(next);
    events.push({ type: 'MATCH_ENDED', winnerSeats: next.winnerSeats });
  } else {
    next.phase = 'ROUND_END';
  }
}

function extractTilesFromHand(
  hand: readonly Tile[],
  tileIds: readonly string[]
): { ok: true; tiles: Tile[]; idSet: Set<string> } | { ok: false; errorCode: EngineErrorCode; message: string } {
  const seen = new Set<string>();
  const byId = new Map<string, Tile>();
  for (const t of hand) byId.set(t.id, t);

  const tiles: Tile[] = [];
  for (const id of tileIds) {
    if (seen.has(id)) {
      return { ok: false, errorCode: 'DUPLICATE_TILE_ID', message: `Aynı taş birden fazla gönderildi: ${id}` };
    }
    const tile = byId.get(id);
    if (!tile) {
      return { ok: false, errorCode: 'TILE_NOT_IN_HAND', message: `Taş elinizde bulunmuyor: ${id}` };
    }
    seen.add(id);
    tiles.push(tile);
  }

  return { ok: true, tiles, idSet: seen };
}

/**
 * 101 Okey Saf Durum Makinesi (Pure Reducer).
 * Gelen durumu değiştirmez; geçerliyse yeni `GameState` ve `DomainEvent[]` döndürür.
 */
export function applyAction(state: GameState, action: GameAction): EngineResult {
  const next = cloneState(state);
  const events: DomainEvent[] = [];

  switch (action.type) {
    case 'RESET_TO_LOBBY': {
      next.phase = 'LOBBY';
      next.roundIndex = 0;
      next.dice = null;
      next.indicatorTile = null;
      next.okeySpec = null;
      next.drawPile = [];
      next.discardPiles = { 0: [], 1: [], 2: [], 3: [] };
      next.tableMelds = [];
      next.turn = null;
      next.penalties = [];
      next.lastRoundResult = null;
      next.winnerSeats = [];
      next.runOpeningThreshold = DEFAULT_RUN_OPENING_THRESHOLD;
      next.pairOpeningThreshold = DEFAULT_PAIR_OPENING_THRESHOLD;
      for (const s of SEATS) {
        const p = next.players[s];
        p.hand = [];
        p.openedType = null;
        p.openedOnTurn = null;
        p.indicatorDeclared = false;
        p.roundPenalty = 0;
        p.roundBonus = 0;
        p.totalScore = 0;
        p.roundHistory = [];
      }
      return { ok: true, state: next, events };
    }

    case 'START_MATCH': {
      if (next.phase !== 'LOBBY') {
        return fail('INVALID_PHASE', 'Maç yalnızca LOBBY aşamasında başlatılabilir.');
      }
      next.phase = 'ROLLING_DICE';
      next.roundIndex = 1;
      next.rngSeed = action.seed;
      next.dice = null;
      next.lastRoundResult = null;
      next.winnerSeats = [];
      for (const s of SEATS) {
        const p = next.players[s];
        p.totalScore = 0;
        p.roundHistory = [];
      }
      events.push({ type: 'MATCH_STARTED', roundIndex: 1 });
      return { ok: true, state: next, events };
    }

    case 'RESOLVE_DICE': {
      if (next.phase !== 'ROLLING_DICE') {
        return fail('INVALID_PHASE', 'Zar yalnızca ROLLING_DICE aşamasında sonuçlandırılabilir.');
      }
      const [d1, d2] = action.dice;
      if (!Number.isInteger(d1) || !Number.isInteger(d2) || d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) {
        return fail('INVALID_DICE', 'Zar değerleri 1 ile 6 arasında tam sayı olmalıdır.');
      }
      next.dice = [d1, d2];
      next.startingSeat =
        next.roundIndex === 1
          ? (((d1 + d2 - 1) % 4) as PlayerSeatIndex)
          : getNextSeat(next.startingSeat);
      next.phase = 'DEALING';
      events.push({ type: 'DICE_RESOLVED', dice: [d1, d2], startingSeat: next.startingSeat });
      return { ok: true, state: next, events };
    }

    case 'FINISH_DEALING': {
      if (next.phase !== 'DEALING') {
        return fail('INVALID_PHASE', 'Taş dağıtımı yalnızca DEALING aşamasında tamamlanabilir.');
      }
      const dealt = dealRoundTiles(next.rngSeed, next.startingSeat);
      next.indicatorTile = dealt.indicatorTile;
      next.okeySpec = dealt.okeySpec;
      next.drawPile = dealt.drawPile;
      next.discardPiles = { 0: [], 1: [], 2: [], 3: [] };
      next.tableMelds = [];
      next.penalties = [];
      next.lastRoundResult = null;
      next.runOpeningThreshold = DEFAULT_RUN_OPENING_THRESHOLD;
      next.pairOpeningThreshold = DEFAULT_PAIR_OPENING_THRESHOLD;
      next.nextMeldSeq = 1;

      for (const s of SEATS) {
        const p = next.players[s];
        p.hand = dealt.hands[s];
        p.openedType = null;
        p.openedOnTurn = null;
        p.indicatorDeclared = false;
        p.roundPenalty = 0;
        p.roundBonus = 0;
      }

      next.phase = 'PLAYING';
      next.turn = {
        turnNumber: 1,
        activeSeat: next.startingSeat,
        subPhase: 'AWAITING_ACTION_OR_DISCARD', // 22 taşla başlayan ilk oyuncu çekmeden oynar
        drewFrom: 'none',
        mustUseTileId: null,
        takenDiscardSnapshot: null,
        hasReturnedDiscardThisTurn: false,
        hasTableActionThisTurn: false,
        turnStartedAtMs: action.nowMs ?? 0,
      };

      events.push({
        type: 'CARDS_DEALT',
        indicatorTile: dealt.indicatorTile,
        okeySpec: dealt.okeySpec,
        startingSeat: next.startingSeat,
      });
      return { ok: true, state: next, events };
    }

    case 'NEXT_ROUND': {
      if (next.phase !== 'ROUND_END') {
        return fail('INVALID_PHASE', 'Sonraki tura yalnızca ROUND_END aşamasından geçilebilir.');
      }
      if (next.roundIndex >= next.config.totalRounds) {
        return fail('NO_MORE_ROUNDS', 'Tüm turlar tamamlandı.');
      }
      next.roundIndex += 1;
      next.rngSeed = action.seed;
      next.dice = null;
      next.phase = 'ROLLING_DICE';
      return { ok: true, state: next, events };
    }

    default:
      break;
  }

  // Buradan sonraki tüm aksiyonlar PLAYING aşamasında ve aktif oyuncuya aittir
  if (next.phase !== 'PLAYING' || !next.turn || !next.okeySpec) {
    return fail('INVALID_PHASE', 'Bu aksiyon yalnızca PLAYING aşamasında yapılabilir.');
  }

  const turn = next.turn;
  const okeySpec = next.okeySpec;

  if (action.seat !== turn.activeSeat) {
    return fail('NOT_YOUR_TURN', 'Oyun sırası sizde değil.');
  }

  const player = next.players[action.seat];

  switch (action.type) {
    case 'DECLARE_INDICATOR': {
      if (!next.config.enableIndicatorBonus) {
        return fail('INDICATOR_BONUS_DISABLED', 'Bu masada gösterge bonusu kapalı.');
      }
      if (
        turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD' ||
        turn.turnNumber > 4 ||
        player.indicatorDeclared ||
        turn.drewFrom === 'discard'
      ) {
        return fail('INDICATOR_WINDOW_CLOSED', 'Gösterge yalnızca kendi ilk turunuzda atış öncesi (yandan almadan) beyan edilebilir.');
      }
      const indicator = next.indicatorTile;
      const hasMatch =
        indicator !== null &&
        player.hand.some(
          (t) =>
            !t.isFalseJoker &&
            t.color === indicator.color &&
            t.number === indicator.number
        );
      if (!hasMatch) {
        return fail('INDICATOR_NOT_IN_HAND', 'Elinizde gösterge taşının eşi bulunmuyor.');
      }
      player.indicatorDeclared = true;
      player.roundBonus += INDICATOR_BONUS_POINTS;
      events.push({ type: 'INDICATOR_DECLARED', seat: action.seat, bonus: INDICATOR_BONUS_POINTS });
      return { ok: true, state: next, events };
    }

    case 'DRAW_FROM_DECK': {
      if (turn.subPhase !== 'AWAITING_DRAW') {
        return fail('INVALID_SUBPHASE', 'Şu anda taş çekme aşamasında değilsiniz.');
      }
      const drawn = next.drawPile.pop();
      if (!drawn) {
        return fail('EMPTY_DRAW_PILE', 'Orta destede taş kalmadı.');
      }
      player.hand.push(drawn);
      turn.subPhase = 'AWAITING_ACTION_OR_DISCARD';
      turn.drewFrom = 'deck';
      events.push({ type: 'TILE_DRAWN', seat: action.seat, source: 'deck' });
      return { ok: true, state: next, events };
    }

    case 'TAKE_DISCARD': {
      if (turn.subPhase !== 'AWAITING_DRAW') {
        return fail('INVALID_SUBPHASE', 'Yandan taş yalnızca çekme aşamasında alınabilir.');
      }
      if (turn.hasReturnedDiscardThisTurn) {
        return fail('DISCARD_ALREADY_RETURNED', 'Bu turda yandan aldığınız taşı geri koyduğunuz için ortadan çekmelisiniz.');
      }
      const leftSeat = getLeftSeat(action.seat);
      const leftPile = next.discardPiles[leftSeat];
      const taken = leftPile.pop();
      if (!taken) {
        return fail('EMPTY_DISCARD_PILE', 'Sol oyuncunun atış yığınında taş yok.');
      }
      player.hand.push(taken);
      turn.subPhase = 'AWAITING_ACTION_OR_DISCARD';
      turn.drewFrom = 'discard';
      turn.mustUseTileId = taken.id;
      turn.takenDiscardSnapshot = taken;
      events.push({ type: 'TILE_DRAWN', seat: action.seat, source: 'discard' });
      return { ok: true, state: next, events };
    }

    case 'RETURN_TAKEN_DISCARD': {
      if (turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD') {
        return fail('INVALID_SUBPHASE', 'Yandan alınan taş yalnızca aksiyon aşamasında geri bırakılabilir.');
      }
      if (!turn.mustUseTileId) {
        return fail('NO_TAKEN_DISCARD', 'Geri bırakılacak yandan alınmış bir taş yok.');
      }
      if (turn.hasTableActionThisTurn) {
        return fail('CANNOT_RETURN_AFTER_TABLE_ACTION', 'Bu turda masaya hamle yaptıktan sonra yandan alınan taş geri bırakılamaz.');
      }
      const tileIdx = player.hand.findIndex((t) => t.id === turn.mustUseTileId);
      if (tileIdx === -1) {
        return fail('TILE_NOT_IN_HAND', 'Yandan alınan taş elinizde değil.');
      }
      const [returnedTile] = player.hand.splice(tileIdx, 1);
      const leftSeat = getLeftSeat(action.seat);
      next.discardPiles[leftSeat].push(returnedTile!);

      recordPenalty(next, action.seat, 'RETURN_TAKEN_DISCARD', returnedTile!.id, events);
      events.push({
        type: 'DISCARD_RETURNED',
        seat: action.seat,
        tileId: returnedTile!.id,
        penalty: PENALTY_POINTS,
      });

      turn.subPhase = 'AWAITING_DRAW';
      turn.drewFrom = 'none';
      turn.mustUseTileId = null;
      turn.takenDiscardSnapshot = null;
      turn.hasReturnedDiscardThisTurn = true;

      return { ok: true, state: next, events };
    }

    case 'OPEN_HAND_RUNS': {
      if (turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD') {
        return fail('INVALID_SUBPHASE', 'Önce taş çekmelisiniz.');
      }
      if (player.openedType !== null) {
        return fail('ALREADY_OPENED', 'Elinizi zaten açtınız.');
      }
      if (action.groups.length === 0) {
        return fail('INVALID_MELD', 'El açmak için en az bir geçerli per göndermelisiniz.');
      }

      const flatIds = action.groups.flat();
      const extracted = extractTilesFromHand(player.hand, flatIds);
      if (!extracted.ok) {
        return fail(extracted.errorCode, extracted.message);
      }

      if (turn.mustUseTileId !== null && !extracted.idSet.has(turn.mustUseTileId)) {
        return fail(
          'MUST_USE_TAKEN_DISCARD',
          'Yandan aldığınız taşı elinizi açarken perlerden birinde kullanmak zorundasınız.'
        );
      }

      const byId = new Map(extracted.tiles.map((t) => [t.id, t]));
      const validatedMelds: TableMeld[] = [];
      let totalScore = 0;

      for (const groupIds of action.groups) {
        const grpTiles = groupIds.map((id) => byId.get(id)!);
        const asRun = validateRun(grpTiles, okeySpec);
        const asSet = validateSet(grpTiles, okeySpec);
        const validation =
          asRun.ok && asSet.ok
            ? asSet.scoreValue > asRun.scoreValue
              ? asSet
              : asRun
            : asRun.ok
              ? asRun
              : asSet;
        if (!validation.ok) {
          return fail('INVALID_MELD', validation.reason);
        }
        const meldId = `meld_${next.nextMeldSeq}`;
        next.nextMeldSeq += 1;
        validatedMelds.push({
          id: meldId,
          ownerSeat: action.seat,
          kind: validation.kind,
          slots: validation.slots,
          scoreValue: validation.scoreValue,
        });
        totalScore += validation.scoreValue;
      }

      if (totalScore < next.runOpeningThreshold) {
        return fail(
          'THRESHOLD_NOT_MET',
          `Seri açma barajı sağlanmadı: ${totalScore} / ${next.runOpeningThreshold} puan.`
        );
      }

      player.hand = player.hand.filter((t) => !extracted.idSet.has(t.id));
      next.tableMelds.push(...validatedMelds);
      player.openedType = 'runs';
      player.openedOnTurn = turn.turnNumber;
      turn.hasTableActionThisTurn = true;
      if (turn.mustUseTileId && extracted.idSet.has(turn.mustUseTileId)) {
        turn.mustUseTileId = null;
        turn.takenDiscardSnapshot = null;
      }

      if (next.config.mode === 'folding') {
        next.runOpeningThreshold = totalScore + 1;
      }

      events.push({
        type: 'HAND_OPENED',
        seat: action.seat,
        openedType: 'runs',
        totalValue: totalScore,
        meldIds: validatedMelds.map((m) => m.id),
      });

      if (player.hand.length === 0) {
        finishRound(next, action.seat, null, events);
      }

      return { ok: true, state: next, events };
    }

    case 'OPEN_HAND_PAIRS': {
      if (turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD') {
        return fail('INVALID_SUBPHASE', 'Önce taş çekmelisiniz.');
      }
      if (player.openedType !== null) {
        return fail('ALREADY_OPENED', 'Elinizi zaten açtınız.');
      }
      if (action.pairs.length < next.pairOpeningThreshold) {
        return fail(
          'THRESHOLD_NOT_MET',
          `Çift açmak için en az ${next.pairOpeningThreshold} çift gereklidir (gönderilen: ${action.pairs.length}).`
        );
      }

      const flatIds = action.pairs.flat();
      const extracted = extractTilesFromHand(player.hand, flatIds);
      if (!extracted.ok) {
        return fail(extracted.errorCode, extracted.message);
      }

      if (turn.mustUseTileId !== null && !extracted.idSet.has(turn.mustUseTileId)) {
        return fail(
          'MUST_USE_TAKEN_DISCARD',
          'Yandan aldığınız taşı çift açarken çiftlerden birinde kullanmak zorundasınız.'
        );
      }

      const byId = new Map(extracted.tiles.map((t) => [t.id, t]));
      const validatedMelds: TableMeld[] = [];

      for (const [id0, id1] of action.pairs) {
        const pairTiles = [byId.get(id0)!, byId.get(id1)!];
        const validation = validatePair(pairTiles, okeySpec);
        if (!validation.ok) {
          return fail('INVALID_MELD', validation.reason);
        }
        const meldId = `meld_${next.nextMeldSeq}`;
        next.nextMeldSeq += 1;
        validatedMelds.push({
          id: meldId,
          ownerSeat: action.seat,
          kind: 'pair',
          slots: validation.slots,
          scoreValue: validation.scoreValue,
        });
      }

      player.hand = player.hand.filter((t) => !extracted.idSet.has(t.id));
      next.tableMelds.push(...validatedMelds);
      player.openedType = 'pairs';
      player.openedOnTurn = turn.turnNumber;
      turn.hasTableActionThisTurn = true;
      if (turn.mustUseTileId && extracted.idSet.has(turn.mustUseTileId)) {
        turn.mustUseTileId = null;
        turn.takenDiscardSnapshot = null;
      }

      if (next.config.mode === 'folding') {
        next.pairOpeningThreshold = action.pairs.length + 1;
      }

      events.push({
        type: 'HAND_OPENED',
        seat: action.seat,
        openedType: 'pairs',
        totalValue: action.pairs.length,
        meldIds: validatedMelds.map((m) => m.id),
      });

      if (player.hand.length === 0) {
        finishRound(next, action.seat, null, events);
      }

      return { ok: true, state: next, events };
    }

    case 'PLACE_MELD': {
      if (turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD') {
        return fail('INVALID_SUBPHASE', 'Önce taş çekmelisiniz.');
      }
      if (player.openedType === null) {
        return fail('NOT_OPENED', 'Yeni per indirmeden önce elinizi açmalısınız.');
      }

      const extracted = extractTilesFromHand(player.hand, action.tileIds);
      if (!extracted.ok) {
        return fail(extracted.errorCode, extracted.message);
      }

      if (turn.mustUseTileId !== null && !extracted.idSet.has(turn.mustUseTileId)) {
        return fail(
          'MUST_USE_TAKEN_DISCARD',
          'Yandan aldığınız taşı önce masada kullanmalı veya geri bırakmalısınız.'
        );
      }

      const validation = validateMeld(extracted.tiles, okeySpec, action.kind);
      if (!validation.ok) {
        return fail('INVALID_MELD', validation.reason);
      }

      if (player.openedType === 'pairs' && validation.kind !== 'pair') {
        return fail(
          'PAIR_OPENER_CANNOT_PLACE_RUN_OR_SET',
          'Çift açan oyuncu bu elde seri veya grup per açamaz.'
        );
      }
      if (player.openedType === 'runs' && validation.kind === 'pair') {
        return fail(
          'RUN_OPENER_CANNOT_PLACE_PAIR',
          'Seri açan oyuncu çift per indiremez.'
        );
      }

      const meldId = `meld_${next.nextMeldSeq}`;
      next.nextMeldSeq += 1;
      next.tableMelds.push({
        id: meldId,
        ownerSeat: action.seat,
        kind: validation.kind,
        slots: validation.slots,
        scoreValue: validation.scoreValue,
      });

      player.hand = player.hand.filter((t) => !extracted.idSet.has(t.id));
      turn.hasTableActionThisTurn = true;
      if (turn.mustUseTileId && extracted.idSet.has(turn.mustUseTileId)) {
        turn.mustUseTileId = null;
        turn.takenDiscardSnapshot = null;
      }

      events.push({ type: 'MELD_PLACED', seat: action.seat, meldId });

      if (player.hand.length === 0) {
        finishRound(next, action.seat, null, events);
      }

      return { ok: true, state: next, events };
    }

    case 'LAYOFF_TILE': {
      if (turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD') {
        return fail('INVALID_SUBPHASE', 'Önce taş çekmelisiniz.');
      }
      if (player.openedType === null) {
        return fail('NOT_OPENED', 'Taş işleyebilmek için önce elinizi açmalısınız.');
      }
      if (player.openedType === 'pairs' && !next.config.pairOpenerCanLayoff) {
        return fail('LAYOFF_NOT_ALLOWED', 'Bu masa ayarında çift açan oyuncu işleme yapamaz.');
      }

      const tileIdx = player.hand.findIndex((t) => t.id === action.tileId);
      if (tileIdx === -1) {
        return fail('TILE_NOT_IN_HAND', `Taş elinizde bulunmuyor: ${action.tileId}`);
      }
      const tile = player.hand[tileIdx]!;

      if (turn.mustUseTileId !== null && tile.id !== turn.mustUseTileId) {
        return fail(
          'MUST_USE_TAKEN_DISCARD',
          'Yandan aldığınız taşı önce masada kullanmalı veya geri bırakmalısınız.'
        );
      }

      const meldIdx = next.tableMelds.findIndex((m) => m.id === action.targetMeldId);
      if (meldIdx === -1) {
        return fail('MELD_NOT_FOUND', `Hedef per bulunamadı: ${action.targetMeldId}`);
      }
      const targetMeld = next.tableMelds[meldIdx]!;

      const layoff = validateLayoffTile(tile, targetMeld, okeySpec, action.position);
      if (!layoff.ok) {
        return fail(layoff.errorCode, layoff.reason);
      }

      player.hand.splice(tileIdx, 1);
      next.tableMelds[meldIdx] = {
        ...targetMeld,
        slots: layoff.updatedSlots,
        scoreValue: layoff.updatedScoreValue,
      };
      turn.hasTableActionThisTurn = true;
      if (turn.mustUseTileId === tile.id) {
        turn.mustUseTileId = null;
        turn.takenDiscardSnapshot = null;
      }

      events.push({
        type: 'TILE_LAID_OFF',
        seat: action.seat,
        tileId: tile.id,
        targetMeldId: targetMeld.id,
      });

      if (player.hand.length === 0) {
        finishRound(next, action.seat, null, events);
      }

      return { ok: true, state: next, events };
    }

    case 'STEAL_OKEY': {
      if (turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD') {
        return fail('INVALID_SUBPHASE', 'Önce taş çekmelisiniz.');
      }
      if (player.openedType === null) {
        return fail('NOT_OPENED', 'Okey çalabilmek için önce elinizi açmalısınız.');
      }
      if (player.openedType === 'pairs' && !next.config.pairOpenerCanLayoff) {
        return fail('LAYOFF_NOT_ALLOWED', 'Bu masa ayarında çift açan oyuncu masadan Okey çalamaz.');
      }

      const repIdx = player.hand.findIndex((t) => t.id === action.replacementTileId);
      if (repIdx === -1) {
        return fail('TILE_NOT_IN_HAND', `Taş elinizde bulunmuyor: ${action.replacementTileId}`);
      }
      const replacementTile = player.hand[repIdx]!;

      if (turn.mustUseTileId !== null && replacementTile.id !== turn.mustUseTileId) {
        return fail(
          'MUST_USE_TAKEN_DISCARD',
          'Yandan aldığınız taşı önce masada kullanmalı veya geri bırakmalısınız.'
        );
      }

      const meldIdx = next.tableMelds.findIndex((m) => m.id === action.targetMeldId);
      if (meldIdx === -1) {
        return fail('MELD_NOT_FOUND', `Hedef per bulunamadı: ${action.targetMeldId}`);
      }
      const targetMeld = next.tableMelds[meldIdx]!;

      const steal = validateStealOkey(replacementTile, targetMeld, action.slotIndex, okeySpec);
      if (!steal.ok) {
        return fail(steal.errorCode, steal.reason);
      }

      player.hand.splice(repIdx, 1, steal.stolenTile);
      next.tableMelds[meldIdx] = {
        ...targetMeld,
        slots: steal.updatedSlots,
      };
      turn.hasTableActionThisTurn = true;
      if (turn.mustUseTileId === replacementTile.id) {
        turn.mustUseTileId = null;
        turn.takenDiscardSnapshot = null;
      }

      events.push({
        type: 'OKEY_STOLEN',
        seat: action.seat,
        targetMeldId: targetMeld.id,
        stolenTileId: steal.stolenTile.id,
        replacementTileId: replacementTile.id,
      });

      return { ok: true, state: next, events };
    }

    case 'DISCARD_TILE': {
      if (turn.subPhase !== 'AWAITING_ACTION_OR_DISCARD') {
        return fail('INVALID_SUBPHASE', 'Taş atmadan önce taş çekmelisiniz.');
      }
      if (turn.mustUseTileId !== null) {
        return fail(
          'MUST_USE_TAKEN_DISCARD',
          'Yandan aldığınız taşı masaya inmeden taş atamazsınız (açamıyorsanız geri bırakabilirsiniz).'
        );
      }

      const tileIdx = player.hand.findIndex((t) => t.id === action.tileId);
      if (tileIdx === -1) {
        return fail('TILE_NOT_IN_HAND', `Taş elinizde bulunmuyor: ${action.tileId}`);
      }

      const [discarded] = player.hand.splice(tileIdx, 1);
      const discardedTile = discarded!;
      next.discardPiles[action.seat].push(discardedTile);
      events.push({ type: 'TILE_DISCARDED', seat: action.seat, tile: discardedTile });

      // 1) Oyuncu son taşını atarak bitti! (Son taş Okey veya işlek olsa da ASLA ceza verilmez)
      if (player.hand.length === 0) {
        finishRound(next, action.seat, discardedTile, events);
        return { ok: true, state: next, events };
      }

      // 2) Bitiş dışı otomatik +101 ceza tespiti
      const canLayoffThisHand =
        !(player.openedType === 'pairs' && !next.config.pairOpenerCanLayoff);
      if (isTrueOkey(discardedTile, okeySpec)) {
        recordPenalty(next, action.seat, 'DISCARD_OKEY', discardedTile.id, events);
      } else if (canLayoffThisHand && isTilePlayableOnTable(discardedTile, next.tableMelds, okeySpec)) {
        recordPenalty(next, action.seat, 'DISCARD_PLAYABLE_TILE', discardedTile.id, events);
      }

      // 3) Orta deste tükendiyse el biter ve mevcut ellere göre puanlanır
      if (next.drawPile.length === 0) {
        finishRound(next, null, null, events);
        return { ok: true, state: next, events };
      }

      // 4) Sıra saat yönünün tersine bir sonraki oyuncuya geçer
      next.turn = {
        turnNumber: turn.turnNumber + 1,
        activeSeat: getNextSeat(action.seat),
        subPhase: 'AWAITING_DRAW',
        drewFrom: 'none',
        mustUseTileId: null,
        takenDiscardSnapshot: null,
        hasReturnedDiscardThisTurn: false,
        hasTableActionThisTurn: false,
        turnStartedAtMs: action.nowMs ?? 0,
      };

      return { ok: true, state: next, events };
    }
  }
}

/**
 * Koltuk indeksine göre anti-cheat maskeli durum projeksiyonu üretir:
 * - Orta destedeki kapalı taşlar gizlenir (yalnızca `deckRemainingCount` verilir).
 * - Diğer 3 oyuncunun elindeki taşlar gizlenir (yalnızca `handCount` verilir).
 */
export function projectStateForSeat(
  state: GameState,
  viewerSeat: PlayerSeatIndex | null
): SanitizedGameState {
  const sanitizedPlayers = {} as Record<PlayerSeatIndex, SanitizedPlayerState>;

  for (const seat of SEATS) {
    const p = state.players[seat];
    const { hand, ...rest } = p;
    sanitizedPlayers[seat] =
      viewerSeat === seat
        ? { ...rest, handCount: hand.length, hand: hand.slice() }
        : { ...rest, handCount: hand.length };
  }

  const { drawPile, players: _ignoredPlayers, rngSeed: _ignoredSeed, ...restState } = state;

  return {
    ...restState,
    viewerSeat,
    deckRemainingCount: drawPile.length,
    players: sanitizedPlayers,
  };
}

/**
 * Oyuncu kimliğine (`playerId`) göre anti-cheat maskeli durum döndürür.
 * İzleyici veya bilinmeyen `playerId` için hiçbir oyuncunun eli görünmez (`viewerSeat = null`).
 */
export function getSanitizedStateForPlayer(
  state: GameState,
  playerId: string | null
): SanitizedGameState {
  if (!playerId) {
    return projectStateForSeat(state, null);
  }
  const matchedSeat = SEATS.find((s) => state.players[s].playerId === playerId) ?? null;
  return projectStateForSeat(state, matchedSeat);
}

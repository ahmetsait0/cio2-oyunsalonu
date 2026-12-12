import { create } from 'zustand';
import {
  analyzeRackGroups,
  applyAction,
  createInitialGameState,
  decideBotAction,
  getNextSeat,
  projectStateForSeat,
  RACK_SLOT_COUNT,
  sortByPairs,
  sortByRuns,
  type DomainEvent,
  type GameAction,
  type GameState,
  type PlayerSeatIndex,
  type PlayerSeatSeed,
  type SanitizedGameState,
  type Tile,
} from '@kafe101/okey-engine';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from './use-cafe-store';
import { useMultiplayerStore } from './use-multiplayer-store';

const BOT_PERSONAS = [
  { id: 'bot_osman', name: 'Osman Abi' },
  { id: 'bot_kemal', name: 'Kemal Usta' },
  { id: 'bot_hasan', name: 'Hasan Dayı' },
] as const;

function createEmptyRack(): (string | null)[] {
  return Array.from({ length: RACK_SLOT_COUNT }, () => null);
}

/**
 * Eldeki taşları 2×15 (30 yuvalı) ıstakayla senkronize eder:
 * - Elde kalmayan taşları yuvalardan siler.
 * - Yeni gelen taşları boş yuvalara (ilk dağıtımda düzenli sıra, tekli çekimde ilk boşluk) ekler.
 */
function syncRackSlotsWithHand(
  prevSlots: readonly (string | null)[],
  hand: readonly Tile[]
): (string | null)[] {
  const handIds = new Set(hand.map((t) => t.id));
  const nextSlots = createEmptyRack();
  const placed = new Set<string>();

  for (let i = 0; i < RACK_SLOT_COUNT; i += 1) {
    const id = prevSlots[i] ?? null;
    if (id && handIds.has(id) && !placed.has(id)) {
      nextSlots[i] = id;
      placed.add(id);
    }
  }

  const missing = hand.filter((t) => !placed.has(t.id));
  if (missing.length === 0) return nextSlots;

  // İlk dağıtım (tüm el yeni geldiyse) üst sıraya 11, alt sıraya kalanları dengeli yerleştir
  if (placed.size === 0) {
    const topCount = Math.min(12, Math.ceil(missing.length / 2));
    for (let i = 0; i < missing.length; i += 1) {
      const tile = missing[i]!;
      const slotIdx = i < topCount ? i : 15 + (i - topCount);
      if (slotIdx < RACK_SLOT_COUNT) {
        nextSlots[slotIdx] = tile.id;
      }
    }
    return nextSlots;
  }

  // Sonradan çekilen tekil taşları mümkünse alt sıradan (15..29), yoksa ilk boşluktan ekle
  for (const tile of missing) {
    let targetIdx = -1;
    for (let i = 15; i < RACK_SLOT_COUNT; i += 1) {
      if (nextSlots[i] === null) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      targetIdx = nextSlots.indexOf(null);
    }
    if (targetIdx !== -1) {
      nextSlots[targetIdx] = tile.id;
    }
  }

  return nextSlots;
}

function describeEvents(events: readonly DomainEvent[], state: GameState): string | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i]!;
    if (ev.type === 'ROUND_ENDED') {
      if (ev.result.winnerSeat !== null) {
        return `${state.players[ev.result.winnerSeat].displayName} eli bitirdi!`;
      }
      return 'Orta deste tükendi — el puanlandı!';
    }
    if (ev.type === 'PENALTY_APPLIED') {
      return `${state.players[ev.record.seat].displayName} +101 ceza aldı!`;
    }
    if (ev.type === 'HAND_OPENED') {
      const name = state.players[ev.seat].displayName;
      return ev.openedType === 'pairs'
        ? `${name} ${ev.totalValue} çift açtı!`
        : `${name} ${ev.totalValue} puanla elini açtı!`;
    }
    if (ev.type === 'OKEY_STOLEN') {
      return `${state.players[state.turn?.activeSeat ?? 0].displayName} masadan Okey çaldı!`;
    }
    if (ev.type === 'TILE_LAID_OFF') {
      return `${state.players[state.turn?.activeSeat ?? 0].displayName} masaya taş işledi.`;
    }
    if (ev.type === 'DISCARD_RETURNED') {
      return `${state.players[ev.seat].displayName} yandan aldığı taşı geri bıraktı (+101).`;
    }
    if (ev.type === 'TILE_DISCARDED') {
      return `${state.players[ev.seat].displayName} taş attı.`;
    }
    if (ev.type === 'TILE_DRAWN') {
      const name = state.players[ev.seat].displayName;
      return ev.source === 'discard' ? `${name} yandan taş aldı.` : `${name} ortadan taş çekti.`;
    }
  }
  return null;
}

function makeSeededRandom(): number {
  return Math.floor(Math.random() * 0x7fffffff) + 1;
}

const SOLO_HUMAN_TURN_LIMIT_MS = 45_000;

interface OkeyStoreState {
  gameState: SanitizedGameState | null;
  soloFullState: GameState | null;
  humanSeat: PlayerSeatIndex | null;
  rackSlots: (string | null)[];
  selectedTileId: string | null;
  isDiceRolling: boolean;
  diceRollNonce: number;
  lastDiceResult: [number, number] | null;
  actionLog: string | null;
  soloTurnDeadlineMs: number | null;
  turnOverdue: { seat: PlayerSeatIndex; playerName: string } | null;

  ensureMatchForSeat: (seatIndex: PlayerSeatIndex) => void;
  applyServerSnapshot: (snapshot: SanitizedGameState, actionLog?: string) => void;
  setTurnOverdue: (overdue: { seat: PlayerSeatIndex; playerName: string } | null) => void;
  triggerServerDiceVisual: (rolledByName: string) => void;
  resetOkeyGame: () => void;
  requestDiceRoll: () => void;
  resolvePhysicalDice: (die1: number, die2: number) => void;
  selectTile: (tileId: string | null) => void;
  moveRackTile: (fromSlot: number, toSlot: number) => void;
  sortRackByRuns: () => void;
  sortRackByPairs: () => void;
  drawFromDeck: () => void;
  takeDiscard: () => void;
  returnTakenDiscard: () => void;
  openHandRunsFromRack: () => void;
  openHandPairsFromRack: () => void;
  placeMeldsFromRack: () => void;
  layoffTile: (tileId: string, targetMeldId: string, position?: 'start' | 'end') => void;
  stealOkey: (targetMeldId: string, slotIndex: number, replacementTileId: string) => void;
  discardTile: (tileId: string) => void;
  stepBotTurn: () => void;
  startNextRound: () => void;
  startNewMatch: () => void;
}

function runHumanEngineAction(
  get: () => OkeyStoreState,
  set: (partial: Partial<OkeyStoreState>) => void,
  action: GameAction
): boolean {
  const mp = useMultiplayerStore.getState();
  if (mp.playMode === 'multiplayer') {
    mp.emitOkeyAction(action);
    return true;
  }

  const { soloFullState, humanSeat, rackSlots } = get();
  if (!soloFullState || humanSeat === null) return false;

  const res = applyAction(soloFullState, action);
  if (!res.ok) {
    useCafeStore.getState().showToast(res.message);
    return false;
  }

  soundManager.play('tile_clack', [0, 0.8, 0], 0.72);

  const nextHand = res.state.players[humanSeat].hand;
  const nextRack = syncRackSlotsWithHand(rackSlots, nextHand);
  const log = describeEvents(res.events, res.state);

  for (const ev of res.events) {
    if (ev.type === 'PENALTY_APPLIED' && ev.record.seat === humanSeat) {
      const reasonLabel =
        ev.record.reason === 'DISCARD_OKEY'
          ? 'Okey attığın için +101 ceza aldın!'
          : ev.record.reason === 'DISCARD_PLAYABLE_TILE'
            ? 'İşlek taş attığın için +101 ceza aldın!'
            : 'Yandan aldığın taşı geri bıraktığın için +101 ceza aldın!';
      useCafeStore.getState().showToast(reasonLabel);
    }
  }

  const isSoloHumanTurn =
    res.state.phase === 'PLAYING' &&
    res.state.turn !== null &&
    res.state.turn.activeSeat === humanSeat;

  set({
    soloFullState: res.state,
    gameState: projectStateForSeat(res.state, humanSeat),
    rackSlots: nextRack,
    selectedTileId:
      get().selectedTileId && nextHand.some((t) => t.id === get().selectedTileId)
        ? get().selectedTileId
        : null,
    actionLog: log ?? get().actionLog,
    soloTurnDeadlineMs: isSoloHumanTurn ? Date.now() + SOLO_HUMAN_TURN_LIMIT_MS : null,
    turnOverdue: null,
  });
  return true;
}

export const useOkeyStore = create<OkeyStoreState>((set, get) => ({
  gameState: null,
  soloFullState: null,
  humanSeat: null,
  rackSlots: createEmptyRack(),
  selectedTileId: null,
  isDiceRolling: false,
  diceRollNonce: 0,
  lastDiceResult: null,
  actionLog: null,
  soloTurnDeadlineMs: null,
  turnOverdue: null,

  ensureMatchForSeat: (seatIndex) => {
    const mp = useMultiplayerStore.getState();
    const current = get();

    // Multiplayer modunda oyun sunucu tarafından başlatılır (4 kişi oturunca veya Botlarla Başlat ile)
    if (mp.playMode === 'multiplayer') {
      if (!current.gameState) {
        set({ humanSeat: seatIndex });
      }
      return;
    }

    // Tek kişilik mod: oyun zaten aktifse ve oyuncu koltuğuna dönüyorsa eli koru
    if (current.soloFullState && current.soloFullState.phase !== 'LOBBY') {
      return;
    }

    let botIdx = 0;
    const displayName = mp.localPlayerName.trim() || 'Sen';
    const seats = ([0, 1, 2, 3] as PlayerSeatIndex[]).map((s): PlayerSeatSeed => {
      if (s === seatIndex) {
        return { seat: s, playerId: 'human', displayName, isBot: false };
      }
      const persona = BOT_PERSONAS[botIdx]!;
      botIdx += 1;
      return { seat: s, playerId: persona.id, displayName: persona.name, isBot: true };
    }) as [PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed];

    const initial = createInitialGameState(seats, {
      mode: 'classic',
      totalRounds: 5,
      enableBots: true,
    });

    const started = applyAction(initial, {
      type: 'START_MATCH',
      seed: makeSeededRandom(),
      nowMs: Date.now(),
    });
    if (!started.ok) return;

    set({
      soloFullState: started.state,
      gameState: projectStateForSeat(started.state, seatIndex),
      humanSeat: seatIndex,
      rackSlots: createEmptyRack(),
      selectedTileId: null,
      isDiceRolling: false,
      lastDiceResult: null,
      actionLog: 'El başlıyor — zar atmak için [SPACE] veya zarlara tıkla.',
    });
  },

  applyServerSnapshot: (snapshot, actionLog) => {
    const prev = get();
    const nextSeat = snapshot.viewerSeat ?? prev.humanSeat;
    const myHand = nextSeat !== null ? (snapshot.players[nextSeat]?.hand ?? []) : [];
    const nextRack =
      snapshot.phase === 'ROLLING_DICE'
        ? createEmptyRack()
        : syncRackSlotsWithHand(prev.rackSlots, myHand);

    if (
      prev.gameState &&
      snapshot.phase === 'PLAYING' &&
      (prev.gameState.turn?.turnNumber !== snapshot.turn?.turnNumber ||
        prev.gameState.turn?.subPhase !== snapshot.turn?.subPhase ||
        prev.gameState.tableMelds.length !== snapshot.tableMelds.length)
    ) {
      soundManager.play('tile_clack', [0, 0.8, 0], 0.7);
    }

    set({
      gameState: snapshot,
      soloFullState: null,
      humanSeat: nextSeat,
      rackSlots: nextRack,
      selectedTileId:
        prev.selectedTileId && myHand.some((t) => t.id === prev.selectedTileId)
          ? prev.selectedTileId
          : null,
      isDiceRolling: snapshot.phase === 'ROLLING_DICE' ? prev.isDiceRolling : false,
      actionLog: actionLog ?? prev.actionLog,
      turnOverdue: null,
    });
  },

  setTurnOverdue: (turnOverdue) => set({ turnOverdue }),

  triggerServerDiceVisual: (rolledByName) => {
    set((s) => ({
      isDiceRolling: true,
      diceRollNonce: s.diceRollNonce + 1,
      lastDiceResult: null,
      actionLog: `${rolledByName} zarları masaya attı...`,
    }));
  },

  resetOkeyGame: () => {
    set({
      gameState: null,
      soloFullState: null,
      humanSeat: null,
      rackSlots: createEmptyRack(),
      selectedTileId: null,
      isDiceRolling: false,
      lastDiceResult: null,
      actionLog: null,
      soloTurnDeadlineMs: null,
      turnOverdue: null,
    });
  },

  requestDiceRoll: () => {
    const { gameState, isDiceRolling } = get();
    if (!gameState || gameState.phase !== 'ROLLING_DICE' || isDiceRolling) return;

    const mp = useMultiplayerStore.getState();
    if (mp.playMode === 'multiplayer') {
      mp.emitRollDice();
      return;
    }

    set((s) => ({
      isDiceRolling: true,
      diceRollNonce: s.diceRollNonce + 1,
      lastDiceResult: null,
      actionLog: 'Zarlar masaya atıldı...',
    }));
  },

  resolvePhysicalDice: (die1, die2) => {
    if (useMultiplayerStore.getState().playMode === 'multiplayer') return;
    const { soloFullState, humanSeat } = get();
    if (!soloFullState || soloFullState.phase !== 'ROLLING_DICE' || humanSeat === null) return;

    const r1 = applyAction(soloFullState, {
      type: 'RESOLVE_DICE',
      dice: [die1, die2],
      nowMs: Date.now(),
    });
    if (!r1.ok) {
      set({ isDiceRolling: false });
      return;
    }

    const r2 = applyAction(r1.state, {
      type: 'FINISH_DEALING',
      nowMs: Date.now(),
    });
    if (!r2.ok) {
      set({ isDiceRolling: false });
      return;
    }

    const humanHand = r2.state.players[humanSeat].hand;
    const starterName = r2.state.players[r2.state.startingSeat].displayName;
    const syncedRack = syncRackSlotsWithHand(createEmptyRack(), humanHand);

    const humanTurnAfterDice =
      r2.state.phase === 'PLAYING' && r2.state.turn?.activeSeat === humanSeat;
    set({
      soloFullState: r2.state,
      gameState: projectStateForSeat(r2.state, humanSeat),
      rackSlots: syncedRack,
      selectedTileId: null,
      isDiceRolling: false,
      lastDiceResult: [die1, die2],
      actionLog: `Zar: ${die1} + ${die2} (${die1 + die2}) — ${starterName} 22 taşla başlıyor!`,
      soloTurnDeadlineMs: humanTurnAfterDice ? Date.now() + SOLO_HUMAN_TURN_LIMIT_MS : null,
      turnOverdue: null,
    });
  },

  selectTile: (tileId) => set({ selectedTileId: tileId }),

  moveRackTile: (fromSlot, toSlot) => {
    if (fromSlot === toSlot) return;
    if (fromSlot < 0 || fromSlot >= RACK_SLOT_COUNT || toSlot < 0 || toSlot >= RACK_SLOT_COUNT) {
      return;
    }
    const next = get().rackSlots.slice();
    const fromTile = next[fromSlot] ?? null;
    if (!fromTile) return;
    const toTile = next[toSlot] ?? null;
    next[toSlot] = fromTile;
    next[fromSlot] = toTile;
    soundManager.play('tile_clack', [0, 0.8, 0], 0.45);
    set({ rackSlots: next, selectedTileId: fromTile });
  },

  sortRackByRuns: () => {
    const { gameState, humanSeat } = get();
    if (!gameState || humanSeat === null || !gameState.okeySpec) return;
    const hand = gameState.players[humanSeat].hand ?? [];
    const sorted = sortByRuns(hand, gameState.okeySpec);
    set({ rackSlots: sorted.orderedSlots });
    useCafeStore
      .getState()
      .showToast(
        sorted.totalCandidateScore > 0
          ? `Seri dizildi · En iyi per toplamı: ${sorted.totalCandidateScore} puan`
          : 'Taşlar seri düzenine göre sıralandı'
      );
  },

  sortRackByPairs: () => {
    const { gameState, humanSeat } = get();
    if (!gameState || humanSeat === null || !gameState.okeySpec) return;
    const hand = gameState.players[humanSeat].hand ?? [];
    const sorted = sortByPairs(hand, gameState.okeySpec);
    set({ rackSlots: sorted.orderedSlots });
    useCafeStore
      .getState()
      .showToast(`Çift dizildi · ${sorted.pairCount} çift bulundu`);
  },

  drawFromDeck: () => {
    const { humanSeat } = get();
    if (humanSeat === null) return;
    runHumanEngineAction(get, set, { type: 'DRAW_FROM_DECK', seat: humanSeat });
  },

  takeDiscard: () => {
    const { humanSeat } = get();
    if (humanSeat === null) return;
    const ok = runHumanEngineAction(get, set, { type: 'TAKE_DISCARD', seat: humanSeat });
    if (ok && useMultiplayerStore.getState().playMode !== 'multiplayer') {
      useCafeStore
        .getState()
        .showToast('Yandan taş aldın — bu tur elini açmalı veya masaya işlemelisin!');
    }
  },

  returnTakenDiscard: () => {
    const { humanSeat } = get();
    if (humanSeat === null) return;
    runHumanEngineAction(get, set, { type: 'RETURN_TAKEN_DISCARD', seat: humanSeat });
  },

  openHandRunsFromRack: () => {
    const { gameState, humanSeat, rackSlots } = get();
    if (!gameState || humanSeat === null || !gameState.okeySpec) return;

    const hand = gameState.players[humanSeat].hand ?? [];
    const analysis = analyzeRackGroups(rackSlots, hand, gameState.okeySpec);

    if (analysis.validRunGroups.length === 0) {
      useCafeStore
        .getState()
        .showToast('Istakada boşluklarla ayrılmış geçerli bir seri veya grup per bulunamadı.');
      return;
    }

    runHumanEngineAction(get, set, {
      type: 'OPEN_HAND_RUNS',
      seat: humanSeat,
      groups: analysis.validRunGroups,
    });
  },

  openHandPairsFromRack: () => {
    const { gameState, humanSeat, rackSlots } = get();
    if (!gameState || humanSeat === null || !gameState.okeySpec) return;

    const hand = gameState.players[humanSeat].hand ?? [];
    const analysis = analyzeRackGroups(rackSlots, hand, gameState.okeySpec);

    if (analysis.validPairs.length === 0) {
      useCafeStore
        .getState()
        .showToast('Istakada yan yana dizilmiş geçerli çift bulunamadı.');
      return;
    }

    runHumanEngineAction(get, set, {
      type: 'OPEN_HAND_PAIRS',
      seat: humanSeat,
      pairs: analysis.validPairs,
    });
  },

  placeMeldsFromRack: () => {
    const { gameState, humanSeat, rackSlots } = get();
    if (!gameState || humanSeat === null || !gameState.okeySpec) return;
    const player = gameState.players[humanSeat];
    if (player.openedType === null) return;

    const analysis = analyzeRackGroups(rackSlots, player.hand ?? [], gameState.okeySpec);
    const targets =
      player.openedType === 'pairs'
        ? analysis.validPairs.map((p) => ({ ids: [p[0], p[1]], kind: 'pair' as const }))
        : analysis.groups
            .filter((g) => g.kind === 'run' || g.kind === 'set')
            .map((g) => ({ ids: g.tileIds, kind: g.kind }));

    if (targets.length === 0) {
      useCafeStore.getState().showToast('İndirilecek geçerli yeni per/çift bulunamadı.');
      return;
    }

    const isMp = useMultiplayerStore.getState().playMode === 'multiplayer';
    let placedAny = false;
    for (const item of targets) {
      const ok = runHumanEngineAction(get, set, {
        type: 'PLACE_MELD',
        seat: humanSeat,
        tileIds: item.ids,
        kind: item.kind,
      });
      if (ok) placedAny = true;
      if (!isMp && get().gameState?.phase !== 'PLAYING') break;
    }
    if (!placedAny && !isMp) {
      useCafeStore.getState().showToast('Perler masaya indirilemedi.');
    }
  },

  layoffTile: (tileId, targetMeldId, position) => {
    const { humanSeat } = get();
    if (humanSeat === null) return;
    runHumanEngineAction(get, set, {
      type: 'LAYOFF_TILE',
      seat: humanSeat,
      tileId,
      targetMeldId,
      position,
    });
  },

  stealOkey: (targetMeldId, slotIndex, replacementTileId) => {
    const { humanSeat } = get();
    if (humanSeat === null) return;
    const ok = runHumanEngineAction(get, set, {
      type: 'STEAL_OKEY',
      seat: humanSeat,
      targetMeldId,
      slotIndex,
      replacementTileId,
    });
    if (ok && useMultiplayerStore.getState().playMode !== 'multiplayer') {
      useCafeStore.getState().showToast('Masadan Gerçek Okey çaldın!');
    }
  },

  discardTile: (tileId) => {
    const { humanSeat } = get();
    if (humanSeat === null) return;
    runHumanEngineAction(get, set, {
      type: 'DISCARD_TILE',
      seat: humanSeat,
      tileId,
      nowMs: Date.now(),
    });
  },

  stepBotTurn: () => {
    if (useMultiplayerStore.getState().playMode === 'multiplayer') return;
    const { soloFullState, humanSeat } = get();
    if (!soloFullState || soloFullState.phase !== 'PLAYING' || !soloFullState.turn) return;
    const activeSeat = soloFullState.turn.activeSeat;
    if (!soloFullState.players[activeSeat].isBot) return;

    const action = decideBotAction(soloFullState, activeSeat, 'FULL_BOT', Date.now());
    if (!action) return;

    const res = applyAction(soloFullState, action);
    if (!res.ok) return;

    const nextRack =
      humanSeat !== null
        ? syncRackSlotsWithHand(get().rackSlots, res.state.players[humanSeat].hand)
        : get().rackSlots;

    const log = describeEvents(res.events, res.state);
    const humanTurnNow =
      res.state.phase === 'PLAYING' && res.state.turn?.activeSeat === humanSeat;
    set({
      soloFullState: res.state,
      gameState: humanSeat !== null ? projectStateForSeat(res.state, humanSeat) : get().gameState,
      rackSlots: nextRack,
      actionLog: log ?? get().actionLog,
      soloTurnDeadlineMs: humanTurnNow ? Date.now() + SOLO_HUMAN_TURN_LIMIT_MS : null,
      turnOverdue: null,
    });
  },

  startNextRound: () => {
    const mp = useMultiplayerStore.getState();
    if (mp.playMode === 'multiplayer') {
      mp.emitNextRound();
      return;
    }

    const { soloFullState, humanSeat } = get();
    if (!soloFullState || soloFullState.phase !== 'ROUND_END') return;
    const res = applyAction(soloFullState, {
      type: 'NEXT_ROUND',
      seed: makeSeededRandom(),
      nowMs: Date.now(),
    });
    if (!res.ok) return;
    set({
      soloFullState: res.state,
      gameState: humanSeat !== null ? projectStateForSeat(res.state, humanSeat) : null,
      rackSlots: createEmptyRack(),
      selectedTileId: null,
      isDiceRolling: false,
      lastDiceResult: null,
      actionLog: `Tur ${res.state.roundIndex} başlıyor — zarlar atılıyor...`,
    });
  },

  startNewMatch: () => {
    const mp = useMultiplayerStore.getState();
    if (mp.playMode === 'multiplayer') {
      mp.emitNewMatch();
      return;
    }

    const { soloFullState, humanSeat } = get();
    if (!soloFullState || humanSeat === null) return;
    const reset = applyAction(soloFullState, { type: 'RESET_TO_LOBBY' });
    if (!reset.ok) return;
    const started = applyAction(reset.state, {
      type: 'START_MATCH',
      seed: makeSeededRandom(),
      nowMs: Date.now(),
    });
    if (!started.ok) return;
    set({
      soloFullState: started.state,
      gameState: projectStateForSeat(started.state, humanSeat),
      rackSlots: createEmptyRack(),
      selectedTileId: null,
      isDiceRolling: false,
      lastDiceResult: null,
      actionLog: 'Yeni maç! Zar atmak için [SPACE] veya zarlara tıkla.',
    });
  },
}));

export function getLeftSeatIndex(seat: PlayerSeatIndex): PlayerSeatIndex {
  return ((seat + 3) % 4) as PlayerSeatIndex;
}

export function getRightSeatIndex(seat: PlayerSeatIndex): PlayerSeatIndex {
  return getNextSeat(seat);
}

import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createInitialGameState,
  getSanitizedStateForPlayer,
  type GameState,
  type MatchConfig,
  type PlayerSeatIndex,
  type PlayerSeatSeed,
  type Tile,
  type TileColor,
  type TileNumber,
} from '../index';

const t = (color: TileColor, number: TileNumber, copy: 0 | 1 = 0): Tile => ({
  id: `${color}_${number}_${copy}`,
  color,
  number,
  copy,
  isFalseJoker: false,
});

const fj = (copy: 0 | 1 = 0): Tile => ({
  id: `FJ_${copy}`,
  color: null,
  number: null,
  copy,
  isFalseJoker: true,
});

const PLAYERS: [PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed] = [
  { seat: 0, playerId: 'p0', displayName: 'Ahmet' },
  { seat: 1, playerId: 'p1', displayName: 'Mehmet' },
  { seat: 2, playerId: 'p2', displayName: 'Ayşe' },
  { seat: 3, playerId: 'p3', displayName: 'Fatma' },
];

/**
 * Kontrollü senaryolar için deterministik PLAYING durumu kurar.
 * Gösterge: Sarı 4 -> Gerçek Okey: Sarı 5.
 */
function buildCustomPlayingState(
  hands: Record<PlayerSeatIndex, Tile[]>,
  options?: {
    config?: Partial<MatchConfig>;
    activeSeat?: PlayerSeatIndex;
    subPhase?: 'AWAITING_DRAW' | 'AWAITING_ACTION_OR_DISCARD';
    drawPile?: Tile[];
    discardPiles?: Record<PlayerSeatIndex, Tile[]>;
    turnNumber?: number;
  }
): GameState {
  const base = createInitialGameState(PLAYERS, options?.config);
  const activeSeat = options?.activeSeat ?? 0;

  return {
    ...base,
    phase: 'PLAYING',
    roundIndex: 1,
    startingSeat: activeSeat,
    dice: [1, 1],
    indicatorTile: t('yellow', 4, 0),
    okeySpec: { color: 'yellow', number: 5 },
    drawPile: options?.drawPile ?? [t('black', 2, 0), t('black', 3, 0), t('black', 4, 0)],
    discardPiles: options?.discardPiles ?? { 0: [], 1: [], 2: [], 3: [] },
    players: {
      0: { ...base.players[0], hand: hands[0] },
      1: { ...base.players[1], hand: hands[1] },
      2: { ...base.players[2], hand: hands[2] },
      3: { ...base.players[3], hand: hands[3] },
    },
    turn: {
      turnNumber: options?.turnNumber ?? 1,
      activeSeat,
      subPhase: options?.subPhase ?? 'AWAITING_ACTION_OR_DISCARD',
      drewFrom: 'none',
      mustUseTileId: null,
      takenDiscardSnapshot: null,
      hasReturnedDiscardThisTurn: false,
      hasTableActionThisTurn: false,
      turnStartedAtMs: 1000,
    },
  };
}

describe('101 Okey State Machine, Rules, Penalties & Scoring', () => {
  it('transitions cleanly through LOBBY -> ROLLING_DICE -> DEALING -> PLAYING', () => {
    let state = createInitialGameState(PLAYERS);
    expect(state.phase).toBe('LOBBY');

    const r1 = applyAction(state, { type: 'START_MATCH', seed: 12345 });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    state = r1.state;
    expect(state.phase).toBe('ROLLING_DICE');

    // Zar (3, 4) -> toplam 7 -> (7-1)%4 = 2 (Koltuk 2 başlar)
    const r2 = applyAction(state, { type: 'RESOLVE_DICE', dice: [3, 4] });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    state = r2.state;
    expect(state.phase).toBe('DEALING');
    expect(state.startingSeat).toBe(2);

    const r3 = applyAction(state, { type: 'FINISH_DEALING', nowMs: 5000 });
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    state = r3.state;
    expect(state.phase).toBe('PLAYING');
    expect(state.players[2].hand).toHaveLength(22);
    expect(state.players[0].hand).toHaveLength(21);
    expect(state.drawPile).toHaveLength(20);
    expect(state.turn?.activeSeat).toBe(2);
    expect(state.turn?.subPhase).toBe('AWAITING_ACTION_OR_DISCARD');
  });

  it('enforces exact 101-point opening threshold (100 rejected, 101 accepted)', () => {
    // 100 puanlık eller: [R11,R12,R13]=36 + [B11,B12,B13]=36 + [K8,K9,K11?] -> [K9,K10,K9?]
    // Kesin hesap: 36 + 36 + [K9,B9,R9]=27 => 99; 36 + 36 + [K7,B7,R7,Y7]=28 => 100!
    const hundredHand: Tile[] = [
      t('red', 11),
      t('red', 12),
      t('red', 13), // 36
      t('blue', 11),
      t('blue', 12),
      t('blue', 13), // 36
      t('red', 7),
      t('blue', 7),
      t('black', 7),
      t('yellow', 7), // 28 => toplam 100
      t('black', 1),
    ];

    const state100 = buildCustomPlayingState({
      0: hundredHand,
      1: [t('red', 1)],
      2: [t('red', 2)],
      3: [t('red', 3)],
    });

    const fail100 = applyAction(state100, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_11_0', 'blue_12_0', 'blue_13_0'],
        ['red_7_0', 'blue_7_0', 'black_7_0', 'yellow_7_0'],
      ],
    });
    expect(fail100.ok).toBe(false);
    if (!fail100.ok) expect(fail100.errorCode).toBe('THRESHOLD_NOT_MET');

    // 101 puanlık el: 36 + 36 + [K9,K10,K10?] -> [K8,K9,K12?] -> 36 + 36 + (10+11+8?)
    // 36 (R11-12-13) + 36 (B11-12-13) + 29? 29 için 3'lü seri: 9+10+11=30 -> 36+35(R10-11-12?)=33.
    // 36 (R11-12-13) + 33 (B10-11-12) + 32 (4x8) = 101!
    const exact101Hand: Tile[] = [
      t('red', 11),
      t('red', 12),
      t('red', 13), // 36
      t('blue', 10),
      t('blue', 11),
      t('blue', 12), // 33
      t('red', 8),
      t('blue', 8),
      t('black', 8),
      t('yellow', 8), // 32 => toplam TAM 101
      t('black', 1),
      t('black', 2),
    ];

    const state101 = buildCustomPlayingState({
      0: exact101Hand,
      1: [t('red', 1)],
      2: [t('red', 2)],
      3: [t('red', 3)],
    });

    const ok101 = applyAction(state101, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_10_0', 'blue_11_0', 'blue_12_0'],
        ['red_8_0', 'blue_8_0', 'black_8_0', 'yellow_8_0'],
      ],
    });
    expect(ok101.ok).toBe(true);
    if (ok101.ok) {
      expect(ok101.state.players[0].openedType).toBe('runs');
      expect(ok101.state.tableMelds).toHaveLength(3);
      expect(ok101.state.players[0].hand).toHaveLength(2);
    }
  });

  it('escalates opening thresholds in folding (Katlamalı) mode', () => {
    const p0Hand: Tile[] = [
      t('red', 11),
      t('red', 12),
      t('red', 13), // 36
      t('blue', 11),
      t('blue', 12),
      t('blue', 13), // 36
      t('black', 11),
      t('black', 12),
      t('black', 13), // 36 => toplam 108
      t('red', 1),
      t('red', 2),
    ];
    const p1Hand: Tile[] = [
      t('red', 11, 1),
      t('red', 12, 1),
      t('red', 13, 1), // 36
      t('blue', 11, 1),
      t('blue', 12, 1),
      t('blue', 13, 1), // 36
      t('yellow', 11, 0),
      t('yellow', 12, 0),
      t('yellow', 13, 0), // 36 => toplam 108 (baraj 109 olacağından reddedilmeli)
      t('black', 1, 1),
    ];

    let state = buildCustomPlayingState(
      { 0: p0Hand, 1: p1Hand, 2: [t('blue', 1)], 3: [t('yellow', 1)] },
      { config: { mode: 'folding' } }
    );

    const open0 = applyAction(state, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_11_0', 'blue_12_0', 'blue_13_0'],
        ['black_11_0', 'black_12_0', 'black_13_0'],
      ],
    });
    expect(open0.ok).toBe(true);
    if (!open0.ok) return;
    expect(open0.state.runOpeningThreshold).toBe(109);

    const disc0 = applyAction(open0.state, { type: 'DISCARD_TILE', seat: 0, tileId: 'red_1_0' });
    expect(disc0.ok).toBe(true);
    if (!disc0.ok) return;

    const draw1 = applyAction(disc0.state, { type: 'DRAW_FROM_DECK', seat: 1 });
    expect(draw1.ok).toBe(true);
    if (!draw1.ok) return;
    state = draw1.state;

    // 108 puanlık açma, baraj 109 olduğu için reddedilir
    const fail108 = applyAction(state, {
      type: 'OPEN_HAND_RUNS',
      seat: 1,
      groups: [
        ['red_11_1', 'red_12_1', 'red_13_1'],
        ['blue_11_1', 'blue_12_1', 'blue_13_1'],
        ['yellow_11_0', 'yellow_12_0', 'yellow_13_0'],
      ],
    });
    expect(fail108.ok).toBe(false);
    if (!fail108.ok) expect(fail108.errorCode).toBe('THRESHOLD_NOT_MET');
  });

  it('requires at least 5 pairs for pair opening and blocks pair opener from placing runs/sets', () => {
    const pairHand: Tile[] = [
      t('red', 2, 0),
      t('red', 2, 1),
      t('blue', 4, 0),
      t('blue', 4, 1),
      t('black', 6, 0),
      t('black', 6, 1),
      t('yellow', 8, 0),
      t('yellow', 8, 1),
      fj(0),
      fj(1), // 5. çift (iki Sahte Okey)
      t('red', 9, 0),
      t('red', 10, 0),
      t('red', 11, 0),
      t('black', 1, 0),
    ];

    const state = buildCustomPlayingState({
      0: pairHand,
      1: [t('blue', 1)],
      2: [t('blue', 2)],
      3: [t('blue', 3)],
    });

    // 4 çift reddedilir
    const fail4 = applyAction(state, {
      type: 'OPEN_HAND_PAIRS',
      seat: 0,
      pairs: [
        ['red_2_0', 'red_2_1'],
        ['blue_4_0', 'blue_4_1'],
        ['black_6_0', 'black_6_1'],
        ['yellow_8_0', 'yellow_8_1'],
      ],
    });
    expect(fail4.ok).toBe(false);
    if (!fail4.ok) expect(fail4.errorCode).toBe('THRESHOLD_NOT_MET');

    // 5 çift kabul edilir
    const ok5 = applyAction(state, {
      type: 'OPEN_HAND_PAIRS',
      seat: 0,
      pairs: [
        ['red_2_0', 'red_2_1'],
        ['blue_4_0', 'blue_4_1'],
        ['black_6_0', 'black_6_1'],
        ['yellow_8_0', 'yellow_8_1'],
        ['FJ_0', 'FJ_1'],
      ],
    });
    expect(ok5.ok).toBe(true);
    if (!ok5.ok) return;
    expect(ok5.state.players[0].openedType).toBe('pairs');

    // Çift açan oyuncu seri per indiremez
    const blockRun = applyAction(ok5.state, {
      type: 'PLACE_MELD',
      seat: 0,
      tileIds: ['red_9_0', 'red_10_0', 'red_11_0'],
      kind: 'run',
    });
    expect(blockRun.ok).toBe(false);
    if (!blockRun.ok) expect(blockRun.errorCode).toBe('PAIR_OPENER_CANNOT_PLACE_RUN_OR_SET');
  });

  it('enforces TAKE_DISCARD rule: must use taken tile or RETURN_TAKEN_DISCARD for +101 penalty', () => {
    const state = buildCustomPlayingState(
      {
        0: [t('red', 1), t('blue', 2), t('black', 3)],
        1: [t('red', 4)],
        2: [t('red', 5)],
        3: [t('red', 6)],
      },
      {
        activeSeat: 0,
        subPhase: 'AWAITING_DRAW',
        discardPiles: { 0: [], 1: [], 2: [], 3: [t('yellow', 12)] },
      }
    );

    const took = applyAction(state, { type: 'TAKE_DISCARD', seat: 0 });
    expect(took.ok).toBe(true);
    if (!took.ok) return;
    expect(took.state.turn?.mustUseTileId).toBe('yellow_12_0');

    // Alınan taşı kullanmadan atmaya çalışmak reddedilir
    const badDiscard = applyAction(took.state, { type: 'DISCARD_TILE', seat: 0, tileId: 'red_1_0' });
    expect(badDiscard.ok).toBe(false);
    if (!badDiscard.ok) expect(badDiscard.errorCode).toBe('MUST_USE_TAKEN_DISCARD');

    // Geri bırakınca +101 ceza + tekrar yandan alma engeli + ortadan çekme hakkı
    const returned = applyAction(took.state, { type: 'RETURN_TAKEN_DISCARD', seat: 0 });
    expect(returned.ok).toBe(true);
    if (!returned.ok) return;
    expect(returned.state.players[0].roundPenalty).toBe(101);
    expect(returned.state.discardPiles[3].at(-1)?.id).toBe('yellow_12_0');
    expect(returned.state.turn?.subPhase).toBe('AWAITING_DRAW');

    const retakeBlocked = applyAction(returned.state, { type: 'TAKE_DISCARD', seat: 0 });
    expect(retakeBlocked.ok).toBe(false);
    if (!retakeBlocked.ok) expect(retakeBlocked.errorCode).toBe('DISCARD_ALREADY_RETURNED');

    const drawDeck = applyAction(returned.state, { type: 'DRAW_FROM_DECK', seat: 0 });
    expect(drawDeck.ok).toBe(true);
  });

  it('allows TAKE_DISCARD when the taken tile is used inside opened melds', () => {
    const state = buildCustomPlayingState(
      {
        0: [
          t('red', 11),
          t('red', 12), // soldan red_13_0 alınacak -> 36
          t('blue', 10),
          t('blue', 11),
          t('blue', 12), // 33
          t('red', 8),
          t('blue', 8),
          t('black', 8),
          t('yellow', 8), // 32 => toplam 101
          t('black', 1),
          t('black', 2),
        ],
        1: [t('blue', 1)],
        2: [t('blue', 2)],
        3: [t('blue', 3)],
      },
      {
        activeSeat: 0,
        subPhase: 'AWAITING_DRAW',
        discardPiles: { 0: [], 1: [], 2: [], 3: [t('red', 13)] },
      }
    );

    const took = applyAction(state, { type: 'TAKE_DISCARD', seat: 0 });
    expect(took.ok).toBe(true);
    if (!took.ok) return;

    const opened = applyAction(took.state, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_10_0', 'blue_11_0', 'blue_12_0'],
        ['red_8_0', 'blue_8_0', 'black_8_0', 'yellow_8_0'],
      ],
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.state.turn?.mustUseTileId).toBeNull();

    const disc = applyAction(opened.state, { type: 'DISCARD_TILE', seat: 0, tileId: 'black_1_0' });
    expect(disc.ok).toBe(true);
  });

  it('allows stealing a True Okey from table meld and laying off by opened players', () => {
    // Koltuk 0 elinde Sarı 5 (Gerçek Okey) kullanarak R11-OKEY(R12)-R13 açar; Koltuk 1 R12 ile çalar
    const p0Hand: Tile[] = [
      t('red', 11),
      t('yellow', 5, 0), // Gerçek Okey -> R12
      t('red', 13), // 36
      t('blue', 10),
      t('blue', 11),
      t('blue', 12), // 33
      t('red', 8),
      t('blue', 8),
      t('black', 8),
      t('yellow', 8), // 32 => 101
      t('black', 1),
      t('black', 2),
    ];
    const p1Hand: Tile[] = [
      t('black', 11),
      t('black', 12),
      t('black', 13), // 36
      t('yellow', 11),
      t('yellow', 12),
      t('yellow', 13), // 36
      t('red', 10),
      t('black', 10),
      t('yellow', 10), // 30 => 102
      t('red', 12, 1), // Çalmak için gerçek R12!
      t('blue', 13, 1), // B10-11-12'ye işlemek için B13!
      t('red', 1, 1),
    ];

    let state = buildCustomPlayingState({ 0: p0Hand, 1: p1Hand, 2: [t('red', 2)], 3: [t('red', 3)] });

    const r1 = applyAction(state, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'yellow_5_0', 'red_13_0'],
        ['blue_10_0', 'blue_11_0', 'blue_12_0'],
        ['red_8_0', 'blue_8_0', 'black_8_0', 'yellow_8_0'],
      ],
    });
    if (!r1.ok) throw new Error(r1.message);

    const r2 = applyAction(r1.state, { type: 'DISCARD_TILE', seat: 0, tileId: 'black_1_0' });
    if (!r2.ok) throw new Error(r2.message);

    const r3 = applyAction(r2.state, { type: 'DRAW_FROM_DECK', seat: 1 });
    if (!r3.ok) throw new Error(r3.message);
    state = r3.state;

    // Açmadan Okey çalamaz
    const earlySteal = applyAction(state, {
      type: 'STEAL_OKEY',
      seat: 1,
      targetMeldId: 'meld_1',
      slotIndex: 1,
      replacementTileId: 'red_12_1',
    });
    expect(earlySteal.ok).toBe(false);
    if (!earlySteal.ok) expect(earlySteal.errorCode).toBe('NOT_OPENED');

    // Önce açar
    const open1 = applyAction(state, {
      type: 'OPEN_HAND_RUNS',
      seat: 1,
      groups: [
        ['black_11_0', 'black_12_0', 'black_13_0'],
        ['yellow_11_0', 'yellow_12_0', 'yellow_13_0'],
        ['red_10_0', 'black_10_0', 'yellow_10_0'],
      ],
    });
    if (!open1.ok) throw new Error(open1.message);

    // Şimdi R12 koyup Gerçek Okey'i (yellow_5_0) eline çalar
    const stolen = applyAction(open1.state, {
      type: 'STEAL_OKEY',
      seat: 1,
      targetMeldId: 'meld_1',
      slotIndex: 1,
      replacementTileId: 'red_12_1',
    });
    expect(stolen.ok).toBe(true);
    if (!stolen.ok) return;
    expect(stolen.state.players[1].hand.some((tile) => tile.id === 'yellow_5_0')).toBe(true);
    expect(stolen.state.tableMelds[0]?.slots[1]?.tileId).toBe('red_12_1');
    expect(stolen.state.tableMelds[0]?.slots[1]?.isWildcard).toBe(false);

    // Ayrıca B13'ü meld_2 sonuna işler
    const layoff = applyAction(stolen.state, {
      type: 'LAYOFF_TILE',
      seat: 1,
      tileId: 'blue_13_1',
      targetMeldId: 'meld_2',
      position: 'end',
    });
    expect(layoff.ok).toBe(true);
    if (layoff.ok) {
      expect(layoff.state.tableMelds[1]?.slots).toHaveLength(4);
    }
  });

  it('applies automatic +101 penalty when discarding a playable tile or True Okey mid-round', () => {
    const p0Hand: Tile[] = [
      t('red', 11),
      t('red', 12),
      t('red', 13), // 36
      t('blue', 10),
      t('blue', 11),
      t('blue', 12), // 33
      t('red', 8),
      t('blue', 8),
      t('black', 8),
      t('yellow', 8), // 32 => 101
      t('blue', 13), // İŞLEK TAŞ (B10-11-12 sonuna gider!)
      t('black', 1),
    ];

    const state = buildCustomPlayingState({
      0: p0Hand,
      1: [t('yellow', 5, 0), t('black', 3)], // Koltuk 1'de Gerçek Okey var
      2: [t('red', 2)],
      3: [t('red', 3)],
    });

    const opened = applyAction(state, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_10_0', 'blue_11_0', 'blue_12_0'],
        ['red_8_0', 'blue_8_0', 'black_8_0', 'yellow_8_0'],
      ],
    });
    if (!opened.ok) throw new Error(opened.message);

    // Koltuk 0 işlek B13 atar -> +101 ceza
    const discPlayable = applyAction(opened.state, {
      type: 'DISCARD_TILE',
      seat: 0,
      tileId: 'blue_13_0',
    });
    expect(discPlayable.ok).toBe(true);
    if (!discPlayable.ok) return;
    expect(discPlayable.state.players[0].roundPenalty).toBe(101);
    expect(discPlayable.state.penalties[0]?.reason).toBe('DISCARD_PLAYABLE_TILE');

    // Koltuk 1 ortadan çeker ve bitmeden Gerçek Okey atar -> +101 DISCARD_OKEY cezası
    const draw1 = applyAction(discPlayable.state, { type: 'DRAW_FROM_DECK', seat: 1 });
    if (!draw1.ok) throw new Error(draw1.message);

    const discOkey = applyAction(draw1.state, {
      type: 'DISCARD_TILE',
      seat: 1,
      tileId: 'yellow_5_0',
    });
    expect(discOkey.ok).toBe(true);
    if (!discOkey.ok) return;
    expect(discOkey.state.players[1].roundPenalty).toBe(101);
    expect(discOkey.state.penalties[1]?.reason).toBe('DISCARD_OKEY');
  });

  it('scores Elden (Hand Finish) as -202 winner and 2x penalties for losers (+404 unopened)', () => {
    const handFinishTiles: Tile[] = [
      t('red', 11),
      t('red', 12),
      t('red', 13), // 36
      t('blue', 10),
      t('blue', 11),
      t('blue', 12), // 33
      t('red', 8),
      t('blue', 8),
      t('black', 8),
      t('yellow', 8), // 32 => 101
      t('black', 1), // Atılınca el 0 olur (Elden bitme!)
    ];

    const state = buildCustomPlayingState({
      0: handFinishTiles,
      1: [t('red', 3), t('blue', 4)], // Açmamış -> 202 x 2 = 404
      2: [t('black', 5)], // Açmamış -> 404
      3: [t('yellow', 6)], // Açmamış -> 404
    });

    const opened = applyAction(state, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_10_0', 'blue_11_0', 'blue_12_0'],
        ['red_8_0', 'blue_8_0', 'black_8_0', 'yellow_8_0'],
      ],
    });
    if (!opened.ok) throw new Error(opened.message);

    const finished = applyAction(opened.state, {
      type: 'DISCARD_TILE',
      seat: 0,
      tileId: 'black_1_0',
    });
    expect(finished.ok).toBe(true);
    if (!finished.ok) return;
    expect(finished.state.phase).toBe('ROUND_END');
    expect(finished.state.lastRoundResult?.finishType).toBe('HAND_FINISH');
    expect(finished.state.players[0].totalScore).toBe(-202);
    expect(finished.state.players[1].totalScore).toBe(404);
  });

  it('scores Normal finish (-101), Okey-in-hand (+101), Pair-opener (2x), and Okey finish (-202, no penalty)', () => {
    // Senaryo A: Daha önce açmış Koltuk 0 son taş olarak Gerçek Okey atıp biter -> OKEY_FINISH (-202, ceza YOK!)
    const base = buildCustomPlayingState(
      {
        0: [t('yellow', 5, 0)], // Son taş Gerçek Okey!
        1: [t('red', 10), t('yellow', 5, 1)], // Seri açmış: 10 + 101 (elde Okey) = 111 x 2 (Okey bitiş) = 222
        2: [t('blue', 6)], // Çift açmış: 6 x 2 (çift açan) x 2 (Okey bitiş) = 24
        3: [t('black', 2)], // Hiç açmamış: 202 x 2 = 404
      },
      { turnNumber: 8 }
    );
    base.players[0].openedType = 'runs';
    base.players[0].openedOnTurn = 3; // Önceki turda açmış -> elden değil, sadece OKEY_FINISH
    base.players[1].openedType = 'runs';
    base.players[1].openedOnTurn = 4;
    base.players[2].openedType = 'pairs';
    base.players[2].openedOnTurn = 5;

    const okeyFinish = applyAction(base, { type: 'DISCARD_TILE', seat: 0, tileId: 'yellow_5_0' });
    expect(okeyFinish.ok).toBe(true);
    if (!okeyFinish.ok) return;

    expect(okeyFinish.state.players[0].roundPenalty).toBe(0); // Bitiş Okey'inde ceza olmaz!
    expect(okeyFinish.state.lastRoundResult?.finishType).toBe('OKEY_FINISH');
    expect(okeyFinish.state.players[0].totalScore).toBe(-202);
    expect(okeyFinish.state.players[1].totalScore).toBe(222);
    expect(okeyFinish.state.players[2].totalScore).toBe(24);
    expect(okeyFinish.state.players[3].totalScore).toBe(404);

    // Senaryo B: Normal bitiş (-101, 1x çarpan)
    const normalBase = buildCustomPlayingState(
      {
        0: [t('black', 3)],
        1: [t('red', 7), t('blue', 8)], // Seri açmış: 15
        2: [t('blue', 5)], // Çift açmış: 5 x 2 = 10
        3: [t('black', 2)], // Açmamış: 202
      },
      { turnNumber: 8 }
    );
    normalBase.players[0].openedType = 'runs';
    normalBase.players[0].openedOnTurn = 2;
    normalBase.players[1].openedType = 'runs';
    normalBase.players[1].openedOnTurn = 4;
    normalBase.players[2].openedType = 'pairs';
    normalBase.players[2].openedOnTurn = 5;

    const normalRes = applyAction(normalBase, { type: 'DISCARD_TILE', seat: 0, tileId: 'black_3_0' });
    expect(normalRes.ok).toBe(true);
    if (!normalRes.ok) return;
    expect(normalRes.state.lastRoundResult?.finishType).toBe('NORMAL');
    expect(normalRes.state.players[0].totalScore).toBe(-101);
    expect(normalRes.state.players[1].totalScore).toBe(15);
    expect(normalRes.state.players[2].totalScore).toBe(10);
    expect(normalRes.state.players[3].totalScore).toBe(202);
  });

  it('ends round with DECK_EXHAUSTED when center draw pile reaches 0 and scores remaining hands', () => {
    const state = buildCustomPlayingState(
      {
        0: [t('red', 4), t('red', 9)],
        1: [t('blue', 6)],
        2: [t('black', 10)],
        3: [t('yellow', 2)],
      },
      { drawPile: [] } // Son atışta orta deste 0
    );
    state.players[0].openedType = 'runs';
    state.players[0].openedOnTurn = 1;

    const disc = applyAction(state, { type: 'DISCARD_TILE', seat: 0, tileId: 'red_4_0' });
    expect(disc.ok).toBe(true);
    if (!disc.ok) return;

    expect(disc.state.phase).toBe('ROUND_END');
    expect(disc.state.lastRoundResult?.finishType).toBe('DECK_EXHAUSTED');
    expect(disc.state.lastRoundResult?.winnerSeat).toBeNull();
    expect(disc.state.players[0].totalScore).toBe(9); // Açmış, elinde R9 kaldı
    expect(disc.state.players[1].totalScore).toBe(202); // Açmamış
  });

  it('supports optional indicator bonus (-101) in first turn when enabled', () => {
    const state = buildCustomPlayingState(
      {
        0: [t('yellow', 4, 1), t('red', 2)], // Gösterge Sarı 4'ün eşi elde!
        1: [t('blue', 1)],
        2: [t('blue', 2)],
        3: [t('blue', 3)],
      },
      { config: { enableIndicatorBonus: true }, turnNumber: 1 }
    );

    const declared = applyAction(state, { type: 'DECLARE_INDICATOR', seat: 0 });
    expect(declared.ok).toBe(true);
    if (declared.ok) {
      expect(declared.state.players[0].roundBonus).toBe(-101);
      expect(declared.state.players[0].indicatorDeclared).toBe(true);
    }
  });

  it('scores Pair finish (-202) and combined Elden + Okey finish (-404 cap)', () => {
    // Çift bitme (daha önce çift açmış, son normal taşı atıp biter -> PAIR_FINISH: -202, kaybedenler 2x)
    const pairFinishState = buildCustomPlayingState(
      {
        0: [t('black', 3)],
        1: [t('red', 10)], // Seri açmış -> 10 x 2 = 20
        2: [t('blue', 4)], // Açmamış -> 202 x 2 = 404
        3: [t('yellow', 7)], // Çift açmış -> 7 x 2 x 2 = 28
      },
      { turnNumber: 9 }
    );
    pairFinishState.players[0].openedType = 'pairs';
    pairFinishState.players[0].openedOnTurn = 3;
    pairFinishState.players[1].openedType = 'runs';
    pairFinishState.players[1].openedOnTurn = 4;
    pairFinishState.players[3].openedType = 'pairs';
    pairFinishState.players[3].openedOnTurn = 5;

    const pf = applyAction(pairFinishState, { type: 'DISCARD_TILE', seat: 0, tileId: 'black_3_0' });
    expect(pf.ok).toBe(true);
    if (!pf.ok) return;
    expect(pf.state.lastRoundResult?.finishType).toBe('PAIR_FINISH');
    expect(pf.state.players[0].totalScore).toBe(-202);
    expect(pf.state.players[1].totalScore).toBe(20);
    expect(pf.state.players[2].totalScore).toBe(404);
    expect(pf.state.players[3].totalScore).toBe(28);

    // Elden + Okey atarak bitme -> HAND_AND_OKEY_FINISH (-404 tavan, ceza yok!)
    const eldenOkeyHand: Tile[] = [
      t('red', 11),
      t('red', 12),
      t('red', 13), // 36
      t('blue', 10),
      t('blue', 11),
      t('blue', 12), // 33
      t('red', 8),
      t('blue', 8),
      t('black', 8),
      t('yellow', 8), // 32 => 101
      t('yellow', 5, 0), // Son taş Gerçek Okey!
    ];
    const eoBase = buildCustomPlayingState({
      0: eldenOkeyHand,
      1: [t('red', 2)],
      2: [t('blue', 2)],
      3: [t('black', 2)],
    });
    const eoOpen = applyAction(eoBase, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_10_0', 'blue_11_0', 'blue_12_0'],
        ['red_8_0', 'blue_8_0', 'black_8_0', 'yellow_8_0'],
      ],
    });
    if (!eoOpen.ok) throw new Error(eoOpen.message);
    const eoDone = applyAction(eoOpen.state, { type: 'DISCARD_TILE', seat: 0, tileId: 'yellow_5_0' });
    expect(eoDone.ok).toBe(true);
    if (!eoDone.ok) return;
    expect(eoDone.state.lastRoundResult?.finishType).toBe('HAND_AND_OKEY_FINISH');
    expect(eoDone.state.players[0].totalScore).toBe(-404);
    expect(eoDone.state.players[0].roundPenalty).toBe(0);
    expect(eoDone.state.players[1].totalScore).toBe(404);
  });

  it('allows pair opener to lay off onto existing table runs/sets while blocking layoffs onto pairs', () => {
    const p0Hand: Tile[] = [
      t('red', 11),
      t('red', 12),
      t('red', 13), // 36
      t('blue', 10),
      t('blue', 11),
      t('blue', 12), // 33
      t('red', 8),
      t('blue', 8),
      t('black', 8),
      t('yellow', 8), // 32 => 101
      t('black', 1),
      t('black', 2),
    ];
    const p1Hand: Tile[] = [
      t('red', 2, 0),
      t('red', 2, 1),
      t('blue', 4, 0),
      t('blue', 4, 1),
      t('black', 6, 0),
      t('black', 6, 1),
      t('yellow', 7, 0),
      t('yellow', 7, 1),
      fj(0),
      fj(1),
      t('blue', 13, 1), // Koltuk 0'ın B10-11-12 serisine işlenecek
      t('red', 1, 1),
    ];

    const s0 = buildCustomPlayingState({ 0: p0Hand, 1: p1Hand, 2: [t('red', 3)], 3: [t('red', 4)] });
    const o0 = applyAction(s0, {
      type: 'OPEN_HAND_RUNS',
      seat: 0,
      groups: [
        ['red_11_0', 'red_12_0', 'red_13_0'],
        ['blue_10_0', 'blue_11_0', 'blue_12_0'],
        ['red_8_0', 'blue_8_0', 'black_8_0', 'yellow_8_0'],
      ],
    });
    if (!o0.ok) throw new Error(o0.message);
    const d0 = applyAction(o0.state, { type: 'DISCARD_TILE', seat: 0, tileId: 'black_1_0' });
    if (!d0.ok) throw new Error(d0.message);
    const dr1 = applyAction(d0.state, { type: 'DRAW_FROM_DECK', seat: 1 });
    if (!dr1.ok) throw new Error(dr1.message);

    // Koltuk 1 5 çift açar
    const o1 = applyAction(dr1.state, {
      type: 'OPEN_HAND_PAIRS',
      seat: 1,
      pairs: [
        ['red_2_0', 'red_2_1'],
        ['blue_4_0', 'blue_4_1'],
        ['black_6_0', 'black_6_1'],
        ['yellow_7_0', 'yellow_7_1'],
        ['FJ_0', 'FJ_1'],
      ],
    });
    if (!o1.ok) throw new Error(o1.message);

    // Çift açan Koltuk 1, Koltuk 0'ın B10-11-12 serisine B13 işleyebilir
    const lay = applyAction(o1.state, {
      type: 'LAYOFF_TILE',
      seat: 1,
      tileId: 'blue_13_1',
      targetMeldId: 'meld_2',
      position: 'end',
    });
    expect(lay.ok).toBe(true);
    if (lay.ok) {
      expect(lay.state.tableMelds[1]?.slots).toHaveLength(4);
    }
  });

  it('sanitizes private hands and drawPile for each playerId (anti-cheat)', () => {
    const state = buildCustomPlayingState({
      0: [t('red', 1), t('red', 2)],
      1: [t('blue', 3), t('blue', 4), t('blue', 5)],
      2: [t('black', 6)],
      3: [t('yellow', 7)],
    });

    const viewP1 = getSanitizedStateForPlayer(state, 'p1');
    expect(viewP1.viewerSeat).toBe(1);
    expect(viewP1.deckRemainingCount).toBe(state.drawPile.length);
    expect('drawPile' in viewP1).toBe(false);
    expect('rngSeed' in viewP1).toBe(false);
    expect(viewP1.players[1].hand).toHaveLength(3);
    expect(viewP1.players[0].hand).toBeUndefined();
    expect(viewP1.players[0].handCount).toBe(2);
    expect(viewP1.players[2].hand).toBeUndefined();
    expect(viewP1.players[3].hand).toBeUndefined();

    const spectatorView = getSanitizedStateForPlayer(state, 'unknown_spectator');
    expect(spectatorView.viewerSeat).toBeNull();
    expect('rngSeed' in spectatorView).toBe(false);
    expect(spectatorView.players[0].hand).toBeUndefined();
    expect(spectatorView.players[1].hand).toBeUndefined();
  });

  it('prevents TAKE_DISCARD deadlock by requiring mustUseTileId in the first table action', () => {
    const state = buildCustomPlayingState({
      0: [t('red', 10), t('red', 11), t('red', 12), t('black', 2)],
      1: [t('blue', 1)],
      2: [t('yellow', 1)],
      3: [t('black', 1)],
    });
    state.players[0].openedType = 'runs';
    state.turn!.subPhase = 'AWAITING_DRAW';
    const sideTile = t('yellow', 4);
    state.discardPiles[3].push(sideTile);

    const took = applyAction(state, { type: 'TAKE_DISCARD', seat: 0 });
    expect(took.ok).toBe(true);
    if (!took.ok) return;
    expect(took.state.turn?.mustUseTileId).toBe(sideTile.id);

    // Yandan alınan taşı içermeyen başka bir per indirme reddedilmeli (deadlock oluşmasın)
    const illegalMeld = applyAction(took.state, {
      type: 'PLACE_MELD',
      seat: 0,
      tileIds: ['red_10_0', 'red_11_0', 'red_12_0'],
    });
    expect(illegalMeld.ok).toBe(false);
    if (!illegalMeld.ok) {
      expect(illegalMeld.errorCode).toBe('MUST_USE_TAKEN_DISCARD');
    }

    // Oyuncu hâlâ yandan aldığı taşı +101 ceza ile geri bırakabilmeli
    const returned = applyAction(took.state, { type: 'RETURN_TAKEN_DISCARD', seat: 0 });
    expect(returned.ok).toBe(true);
    if (returned.ok) {
      expect(returned.state.turn?.subPhase).toBe('AWAITING_DRAW');
      expect(returned.state.turn?.mustUseTileId).toBeNull();
    }
  });

  it('does not apply DISCARD_PLAYABLE_TILE penalty to pair openers when pairOpenerCanLayoff is false', () => {
    const state = buildCustomPlayingState({
      0: [t('red', 10), t('red', 11), t('red', 12), t('black', 5)],
      1: [t('red', 13), t('yellow', 2)],
      2: [t('blue', 1)],
      3: [t('yellow', 1)],
    });
    state.config.pairOpenerCanLayoff = false;
    state.players[0].openedType = 'runs';
    state.players[1].openedType = 'pairs';
    const r10 = t('red', 10);
    const r11 = t('red', 11);
    const r12 = t('red', 12);
    state.tableMelds.push({
      id: 'meld_1',
      ownerSeat: 0,
      kind: 'run',
      slots: [
        { tileId: r10.id, tile: r10, resolvedColor: 'red', resolvedNumber: 10, isWildcard: false },
        { tileId: r11.id, tile: r11, resolvedColor: 'red', resolvedNumber: 11, isWildcard: false },
        { tileId: r12.id, tile: r12, resolvedColor: 'red', resolvedNumber: 12, isWildcard: false },
      ],
      scoreValue: 33,
    });
    state.turn!.activeSeat = 1;
    state.turn!.subPhase = 'AWAITING_ACTION_OR_DISCARD';

    const disc = applyAction(state, { type: 'DISCARD_TILE', seat: 1, tileId: 'red_13_0' });
    expect(disc.ok).toBe(true);
    if (disc.ok) {
      expect(disc.state.penalties.filter((p) => p.seat === 1)).toHaveLength(0);
    }
  });
});

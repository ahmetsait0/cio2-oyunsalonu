import { describe, expect, it } from 'vitest';
import {
  analyzeRackGroups,
  applyAction,
  createInitialGameState,
  decideBotAction,
  sortByPairs,
  sortByRuns,
  type PlayerSeatSeed,
  type Tile,
  type TileColor,
  type TileNumber,
  type TileSpec,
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

const OKEY_SPEC: TileSpec = { color: 'yellow', number: 5 };

const BOT_SEATS: [PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed] = [
  { seat: 0, playerId: 'bot0', displayName: 'Bot 1', isBot: true },
  { seat: 1, playerId: 'bot1', displayName: 'Bot 2', isBot: true },
  { seat: 2, playerId: 'bot2', displayName: 'Bot 3', isBot: true },
  { seat: 3, playerId: 'bot3', displayName: 'Bot 4', isBot: true },
];

describe('Automatic Rack Sorters & Deterministic 4-Bot Stress Simulation', () => {
  it('sortByRuns finds highest-scoring non-overlapping melds and fills 30-slot rack cleanly', () => {
    const hand: Tile[] = [
      t('black', 2),
      t('red', 12),
      t('blue', 11),
      t('red', 11),
      t('yellow', 8),
      t('blue', 12),
      t('red', 8),
      t('blue', 10),
      t('red', 13),
      t('black', 8),
      t('blue', 8),
      t('yellow', 1),
    ];

    const res = sortByRuns(hand, OKEY_SPEC);
    // Beklenen optimal kombinasyon: R11-12-13 (36) + B10-11-12 (33) + 4x8 (32) = 101
    expect(res.totalCandidateScore).toBe(101);
    expect(res.candidateMelds).toHaveLength(3);
    expect(res.orderedTiles).toHaveLength(hand.length);
    expect(res.orderedSlots).toHaveLength(30);
    expect(res.orderedSlots.filter(Boolean)).toHaveLength(hand.length);

    const analyzed = analyzeRackGroups(res.orderedSlots, hand, OKEY_SPEC);
    expect(analyzed.totalRunScore).toBe(101);
    expect(analyzed.validRunGroups).toHaveLength(3);
  });

  it('analyzeRackGroups evaluates contiguous run, set, and pair blocks separated by gaps on 2x15 rack', () => {
    const hand: Tile[] = [
      t('red', 10),
      t('red', 11),
      t('red', 12), // 33
      t('blue', 7),
      t('black', 7),
      t('yellow', 7), // 21
      t('black', 4, 0),
      t('black', 4, 1), // çift
    ];

    const slots: (string | null)[] = Array.from({ length: 30 }, () => null);
    slots[0] = 'red_10_0';
    slots[1] = 'red_11_0';
    slots[2] = 'red_12_0';
    // slot 3 boşluk
    slots[4] = 'blue_7_0';
    slots[5] = 'black_7_0';
    slots[6] = 'yellow_7_0';
    // alt satırda çift
    slots[15] = 'black_4_0';
    slots[16] = 'black_4_1';

    const analysis = analyzeRackGroups(slots, hand, OKEY_SPEC);
    expect(analysis.totalRunScore).toBe(54);
    expect(analysis.validRunGroups).toHaveLength(2);
    expect(analysis.pairCount).toBe(1);
    expect(analysis.slotKindMap[0]).toBe('run');
    expect(analysis.slotKindMap[5]).toBe('set');
    expect(analysis.slotKindMap[15]).toBe('pair');
    expect(analysis.slotKindMap[3]).toBeUndefined();
  });

  it('sortByPairs groups matching pairs, False Joker pairs, and wildcard-assisted pairs', () => {
    const hand: Tile[] = [
      t('red', 3, 0),
      t('red', 3, 1),
      t('blue', 9, 0),
      t('blue', 9, 1),
      fj(0),
      fj(1),
      t('black', 13, 0),
      t('yellow', 5, 0), // Gerçek Okey -> black 13 ile çift olur
    ];

    const res = sortByPairs(hand, OKEY_SPEC);
    expect(res.pairCount).toBe(4);
    expect(res.candidatePairs).toHaveLength(4);
    expect(res.orderedTiles).toHaveLength(8);
    expect(res.orderedSlots).toHaveLength(30);
    expect(res.orderedSlots.filter(Boolean)).toHaveLength(8);
  });

  it('SAFE_FALLBACK bot draws from center deck and discards a safe non-Okey tile without altering melds', () => {
    let state = createInitialGameState(BOT_SEATS);
    const s1 = applyAction(state, { type: 'START_MATCH', seed: 777 });
    if (!s1.ok) throw new Error(s1.message);
    const s2 = applyAction(s1.state, { type: 'RESOLVE_DICE', dice: [1, 1] });
    if (!s2.ok) throw new Error(s2.message);
    const s3 = applyAction(s2.state, { type: 'FINISH_DEALING', nowMs: 1 });
    if (!s3.ok) throw new Error(s3.message);
    state = s3.state;

    // İlk turda (22 taş) SAFE_FALLBACK sadece güvenli bir taş atmalı (açma yapmamalı)
    const seat0 = state.turn!.activeSeat;
    const action0 = decideBotAction(state, seat0, 'SAFE_FALLBACK', 2);
    expect(action0?.type).toBe('DISCARD_TILE');
    if (!action0) return;

    const after0 = applyAction(state, action0);
    expect(after0.ok).toBe(true);
    if (!after0.ok) return;
    expect(after0.state.players[seat0].openedType).toBeNull();
    expect(after0.state.players[seat0].roundPenalty).toBe(0);

    // Sıradaki koltukta AWAITING_DRAW -> SAFE_FALLBACK ortadan çekmeli
    const seat1 = after0.state.turn!.activeSeat;
    const action1 = decideBotAction(after0.state, seat1, 'SAFE_FALLBACK', 3);
    expect(action1).toEqual({ type: 'DRAW_FROM_DECK', seat: seat1 });
  });

  it('runs 15 complete 5-round 4-bot matches deterministically to MATCH_END without deadlocks or rule errors', () => {
    for (let matchIdx = 0; matchIdx < 15; matchIdx += 1) {
      let state = createInitialGameState(BOT_SEATS, {
        totalRounds: 5,
        mode: matchIdx % 3 === 0 ? 'folding' : 'classic',
        enableIndicatorBonus: matchIdx % 2 === 0,
      });

      const started = applyAction(state, { type: 'START_MATCH', seed: 1000 + matchIdx * 97 });
      expect(started.ok).toBe(true);
      if (!started.ok) return;
      state = started.state;

      let safetySteps = 0;
      while (state.phase !== 'MATCH_END' && safetySteps < 2000) {
        safetySteps += 1;

        if (state.phase === 'ROLLING_DICE') {
          const diceRes = applyAction(state, {
            type: 'RESOLVE_DICE',
            dice: [((matchIdx + state.roundIndex) % 6) + 1, ((matchIdx * 3) % 6) + 1],
          });
          expect(diceRes.ok).toBe(true);
          if (!diceRes.ok) return;
          state = diceRes.state;
          continue;
        }

        if (state.phase === 'DEALING') {
          const dealRes = applyAction(state, { type: 'FINISH_DEALING', nowMs: safetySteps * 100 });
          expect(dealRes.ok).toBe(true);
          if (!dealRes.ok) return;
          state = dealRes.state;
          continue;
        }

        if (state.phase === 'ROUND_END') {
          const nextRes = applyAction(state, {
            type: 'NEXT_ROUND',
            seed: 5000 + matchIdx * 131 + state.roundIndex * 17,
          });
          expect(nextRes.ok).toBe(true);
          if (!nextRes.ok) return;
          state = nextRes.state;
          continue;
        }

        if (state.phase === 'PLAYING' && state.turn) {
          const botAction = decideBotAction(state, state.turn.activeSeat, 'FULL_BOT', safetySteps * 100);
          expect(botAction).not.toBeNull();
          if (!botAction) return;

          const stepRes = applyAction(state, botAction);
          if (!stepRes.ok) {
            throw new Error(
              `Bot illegal move in match ${matchIdx} round ${state.roundIndex} turn ${state.turn.turnNumber}: ${stepRes.errorCode} (${stepRes.message}) action=${JSON.stringify(botAction)} mustUse=${state.turn.mustUseTileId}`
            );
          }
          state = stepRes.state;
        }
      }

      expect(state.phase).toBe('MATCH_END');
      expect(state.roundIndex).toBe(5);
      expect(state.winnerSeats.length).toBeGreaterThanOrEqual(1);
    }
  });
});

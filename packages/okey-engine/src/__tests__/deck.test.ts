import { describe, expect, it } from 'vitest';
import {
  createFullTileSet,
  dealRoundTiles,
  deriveOkeyFromIndicator,
  isTrueOkey,
  resolveEffectiveTile,
  type Tile,
} from '../index';

describe('106-Tile Deck, Indicator, Okey & Deterministic Dealing', () => {
  it('creates exactly 106 unique tiles (4 colors x 1-13 x 2 + 2 false jokers)', () => {
    const tiles = createFullTileSet();
    expect(tiles).toHaveLength(106);

    const uniqueIds = new Set(tiles.map((t) => t.id));
    expect(uniqueIds.size).toBe(106);

    const falseJokers = tiles.filter((t) => t.isFalseJoker);
    const numbered = tiles.filter((t) => !t.isFalseJoker);
    expect(falseJokers).toHaveLength(2);
    expect(numbered).toHaveLength(104);
  });

  it('derives Okey as indicator + 1 of the same color and wraps 13 -> 1', () => {
    const red7: Tile = { id: 'red_7_0', color: 'red', number: 7, copy: 0, isFalseJoker: false };
    expect(deriveOkeyFromIndicator(red7)).toEqual({ color: 'red', number: 8 });

    const black13: Tile = { id: 'black_13_0', color: 'black', number: 13, copy: 0, isFalseJoker: false };
    expect(deriveOkeyFromIndicator(black13)).toEqual({ color: 'black', number: 1 });
  });

  it('resolves True Okey as wildcard and False Joker as Okey printed value', () => {
    const okeySpec = { color: 'blue' as const, number: 5 as const };
    const trueOkey: Tile = { id: 'blue_5_0', color: 'blue', number: 5, copy: 0, isFalseJoker: false };
    const falseJoker: Tile = { id: 'FJ_0', color: null, number: null, copy: 0, isFalseJoker: true };
    const normalTile: Tile = { id: 'red_9_0', color: 'red', number: 9, copy: 0, isFalseJoker: false };

    expect(isTrueOkey(trueOkey, okeySpec)).toBe(true);
    expect(isTrueOkey(falseJoker, okeySpec)).toBe(false);

    expect(resolveEffectiveTile(trueOkey, okeySpec)).toEqual({
      isWildcard: true,
      color: null,
      number: null,
    });
    expect(resolveEffectiveTile(falseJoker, okeySpec)).toEqual({
      isWildcard: false,
      color: 'blue',
      number: 5,
    });
    expect(resolveEffectiveTile(normalTile, okeySpec)).toEqual({
      isWildcard: false,
      color: 'red',
      number: 9,
    });
  });

  it('deals deterministically: 22 to starting seat, 21 to others, 1 non-FJ indicator, 20 in draw pile', () => {
    const dealA = dealRoundTiles(424242, 2);
    const dealB = dealRoundTiles(424242, 2);

    expect(dealA).toEqual(dealB);
    expect(dealA.indicatorTile.isFalseJoker).toBe(false);
    expect(dealA.hands[2]).toHaveLength(22);
    expect(dealA.hands[3]).toHaveLength(21);
    expect(dealA.hands[0]).toHaveLength(21);
    expect(dealA.hands[1]).toHaveLength(21);
    expect(dealA.drawPile).toHaveLength(20);

    const allIds = [
      dealA.indicatorTile.id,
      ...dealA.hands[0].map((t) => t.id),
      ...dealA.hands[1].map((t) => t.id),
      ...dealA.hands[2].map((t) => t.id),
      ...dealA.hands[3].map((t) => t.id),
      ...dealA.drawPile.map((t) => t.id),
    ];
    expect(allIds).toHaveLength(106);
    expect(new Set(allIds).size).toBe(106);
  });
});

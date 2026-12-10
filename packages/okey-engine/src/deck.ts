import {
  REGULAR_HAND_SIZE,
  SEATS,
  STARTING_HAND_SIZE,
  TILE_COLORS,
  TILE_NUMBERS,
} from './constants.js';
import { createRng, shuffleArray } from './rng.js';
import type { EffectiveTile, PlayerSeatIndex, Tile, TileNumber, TileSpec } from './types.js';

/**
 * 106 taşlık standart 101 Okey setini üretir:
 * 4 renk × 1..13 × 2 kopya (104) + 2 Sahte Okey = 106 taş.
 */
export function createFullTileSet(): Tile[] {
  const tiles: Tile[] = [];

  for (const color of TILE_COLORS) {
    for (const number of TILE_NUMBERS) {
      for (const copy of [0, 1] as const) {
        tiles.push({
          id: `${color}_${number}_${copy}`,
          color,
          number,
          copy,
          isFalseJoker: false,
        });
      }
    }
  }

  tiles.push(
    { id: 'FJ_0', color: null, number: null, copy: 0, isFalseJoker: true },
    { id: 'FJ_1', color: null, number: null, copy: 1, isFalseJoker: true }
  );

  return tiles;
}

/**
 * Gösterge taşından Gerçek Okey (wildcard) renk ve sayısını türetir.
 * 13'ten sonra 1 döner (örn. Kırmızı 13 gösterge -> Kırmızı 1 Okey).
 */
export function deriveOkeyFromIndicator(indicatorTile: Tile): TileSpec {
  if (indicatorTile.isFalseJoker || indicatorTile.color === null || indicatorTile.number === null) {
    throw new Error('Gösterge taşı Sahte Okey olamaz.');
  }
  const nextNum = ((indicatorTile.number % 13) + 1) as TileNumber;
  return {
    color: indicatorTile.color,
    number: nextNum,
  };
}

/**
 * Taşın bu el için Gerçek Okey (wildcard) olup olmadığını döndürür.
 */
export function isTrueOkey(tile: Tile, okeySpec: TileSpec): boolean {
  return (
    !tile.isFalseJoker &&
    tile.color === okeySpec.color &&
    tile.number === okeySpec.number
  );
}

/**
 * Taşın efektif rolünü çözer:
 * - Gerçek Okey -> wildcard (color/number null)
 * - Sahte Okey -> okeySpec'in renk ve sayısı (wildcard DEĞİL)
 * - Normal taş -> kendi renk ve sayısı
 */
export function resolveEffectiveTile(tile: Tile, okeySpec: TileSpec): EffectiveTile {
  if (tile.isFalseJoker) {
    return {
      isWildcard: false,
      color: okeySpec.color,
      number: okeySpec.number,
    };
  }
  if (tile.color === okeySpec.color && tile.number === okeySpec.number) {
    return {
      isWildcard: true,
      color: null,
      number: null,
    };
  }
  return {
    isWildcard: false,
    color: tile.color,
    number: tile.number,
  };
}

export interface DealtRound {
  readonly indicatorTile: Tile;
  readonly okeySpec: TileSpec;
  readonly hands: Record<PlayerSeatIndex, Tile[]>;
  readonly drawPile: Tile[];
}

/**
 * 106 taşı deterministik olarak karıştırır, Sahte Okey olmayan bir gösterge açar,
 * startingSeat'e 22, diğer 3 koltuğa 21 taş dağıtır, kalan 20 taşı orta desteye koyar.
 */
export function dealRoundTiles(seed: number, startingSeat: PlayerSeatIndex): DealtRound {
  const rng = createRng(seed);
  const shuffled = shuffleArray(createFullTileSet(), rng);

  // Sahte Okey olmayan bir gösterge taşı seç
  const indicatorIdx = shuffled.findIndex((t) => !t.isFalseJoker);
  if (indicatorIdx === -1) {
    throw new Error('Gösterge seçilemedi.');
  }

  const [indicatorTile] = shuffled.splice(indicatorIdx, 1);
  if (!indicatorTile) {
    throw new Error('Gösterge çıkarılamadı.');
  }

  const okeySpec = deriveOkeyFromIndicator(indicatorTile);

  const hands: Record<PlayerSeatIndex, Tile[]> = {
    0: [],
    1: [],
    2: [],
    3: [],
  };

  let cursor = 0;
  for (let offset = 0; offset < SEATS.length; offset += 1) {
    const seat = ((startingSeat + offset) % 4) as PlayerSeatIndex;
    const count = seat === startingSeat ? STARTING_HAND_SIZE : REGULAR_HAND_SIZE;
    hands[seat] = shuffled.slice(cursor, cursor + count);
    cursor += count;
  }

  const drawPile = shuffled.slice(cursor);

  return {
    indicatorTile,
    okeySpec,
    hands,
    drawPile,
  };
}

export function getNextSeat(seat: PlayerSeatIndex): PlayerSeatIndex {
  return ((seat + 1) % 4) as PlayerSeatIndex;
}

export function getLeftSeat(seat: PlayerSeatIndex): PlayerSeatIndex {
  return ((seat + 3) % 4) as PlayerSeatIndex;
}

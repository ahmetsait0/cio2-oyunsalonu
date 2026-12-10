import type { MatchConfig, PlayerSeatIndex, TileColor, TileNumber } from './types.js';

export const TILE_COLORS: readonly TileColor[] = ['red', 'yellow', 'blue', 'black'] as const;

export const TILE_NUMBERS: readonly TileNumber[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
] as const;

export const SEATS: readonly PlayerSeatIndex[] = [0, 1, 2, 3] as const;

export const TOTAL_TILES = 106;
export const STARTING_HAND_SIZE = 22;
export const REGULAR_HAND_SIZE = 21;
export const RACK_ROW_WIDTH = 15;
export const RACK_SLOT_COUNT = 30; // 2 satır x 15 yuva

export const DEFAULT_RUN_OPENING_THRESHOLD = 101;
export const DEFAULT_PAIR_OPENING_THRESHOLD = 5;

export const PENALTY_POINTS = 101 as const;
export const UNOPENED_BASE_PENALTY = 202 as const;
export const OKEY_IN_HAND_PENALTY = 101 as const;
export const INDICATOR_BONUS_POINTS = -101 as const;

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  mode: 'classic',
  totalRounds: 5,
  enableIndicatorBonus: false,
  pairOpenerCanLayoff: true,
  turnTimeoutSec: 60,
  reconnectGraceSec: 90,
  enableBots: true,
};

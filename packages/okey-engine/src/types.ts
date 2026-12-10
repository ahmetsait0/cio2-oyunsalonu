export type TileColor = 'red' | 'yellow' | 'blue' | 'black';
export type TileNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export type PlayerSeatIndex = 0 | 1 | 2 | 3;

export interface Tile {
  readonly id: string;
  readonly color: TileColor | null;
  readonly number: TileNumber | null;
  readonly copy: 0 | 1;
  readonly isFalseJoker: boolean;
}

export interface TileSpec {
  readonly color: TileColor;
  readonly number: TileNumber;
}

export interface EffectiveTile {
  readonly isWildcard: boolean;
  readonly color: TileColor | null;
  readonly number: TileNumber | null;
}

export type GamePhase =
  | 'LOBBY'
  | 'ROLLING_DICE'
  | 'DEALING'
  | 'PLAYING'
  | 'ROUND_END'
  | 'MATCH_END';

export type TurnSubPhase = 'AWAITING_DRAW' | 'AWAITING_ACTION_OR_DISCARD';
export type GameMode = 'classic' | 'folding';
export type OpenedType = 'runs' | 'pairs' | null;
export type MeldKind = 'run' | 'set' | 'pair';

export interface MatchConfig {
  mode: GameMode;
  totalRounds: 3 | 5 | 7 | 9 | 11;
  enableIndicatorBonus: boolean;
  pairOpenerCanLayoff: boolean;
  turnTimeoutSec: number;
  reconnectGraceSec: number;
  enableBots: boolean;
}

export interface ResolvedMeldSlot {
  readonly tileId: string;
  readonly tile: Tile;
  readonly resolvedColor: TileColor;
  readonly resolvedNumber: TileNumber;
  readonly isWildcard: boolean;
}

export interface TableMeld {
  readonly id: string;
  readonly ownerSeat: PlayerSeatIndex;
  readonly kind: MeldKind;
  readonly slots: ResolvedMeldSlot[];
  readonly scoreValue: number;
}

export type PenaltyReason =
  | 'DISCARD_PLAYABLE_TILE'
  | 'DISCARD_OKEY'
  | 'RETURN_TAKEN_DISCARD';

export interface PenaltyRecord {
  readonly seat: PlayerSeatIndex;
  readonly reason: PenaltyReason;
  readonly points: 101;
  readonly tileId: string;
  readonly turnNumber: number;
}

export interface PlayerSeatSeed {
  readonly seat: PlayerSeatIndex;
  readonly playerId: string;
  readonly displayName: string;
  readonly isBot?: boolean;
}

export interface PlayerGameState {
  readonly seat: PlayerSeatIndex;
  readonly playerId: string;
  readonly displayName: string;
  readonly isBot: boolean;
  hand: Tile[];
  openedType: OpenedType;
  openedOnTurn: number | null;
  indicatorDeclared: boolean;
  roundPenalty: number;
  roundBonus: number;
  totalScore: number;
  roundHistory: number[];
}

export interface TurnState {
  turnNumber: number;
  activeSeat: PlayerSeatIndex;
  subPhase: TurnSubPhase;
  drewFrom: 'none' | 'deck' | 'discard';
  mustUseTileId: string | null;
  takenDiscardSnapshot: Tile | null;
  hasReturnedDiscardThisTurn: boolean;
  hasTableActionThisTurn: boolean;
  turnStartedAtMs: number;
}

export type RoundFinishType =
  | 'NORMAL'
  | 'HAND_FINISH'
  | 'PAIR_FINISH'
  | 'OKEY_FINISH'
  | 'HAND_AND_OKEY_FINISH'
  | 'PAIR_AND_OKEY_FINISH'
  | 'HAND_AND_PAIR_FINISH'
  | 'HAND_PAIR_AND_OKEY_FINISH'
  | 'DECK_EXHAUSTED';

export interface RoundScoreEntry {
  readonly seat: PlayerSeatIndex;
  readonly playerId: string;
  readonly openedType: OpenedType;
  readonly remainingHandSum: number;
  readonly remainingOkeyCount: number;
  readonly finishBonus: number;
  readonly handPenalty: number;
  readonly midRoundPenalties: number;
  readonly indicatorBonus: number;
  readonly netRoundScore: number;
  readonly newTotalScore: number;
}

export interface RoundResult {
  readonly roundIndex: number;
  readonly winnerSeat: PlayerSeatIndex | null;
  readonly finishType: RoundFinishType;
  readonly entries: RoundScoreEntry[];
  readonly revealedHands: Record<PlayerSeatIndex, Tile[]>;
}

export interface GameState {
  phase: GamePhase;
  config: MatchConfig;
  roundIndex: number;
  startingSeat: PlayerSeatIndex;
  rngSeed: number;
  dice: [number, number] | null;
  indicatorTile: Tile | null;
  okeySpec: TileSpec | null;
  drawPile: Tile[];
  discardPiles: Record<PlayerSeatIndex, Tile[]>;
  tableMelds: TableMeld[];
  runOpeningThreshold: number;
  pairOpeningThreshold: number;
  players: Record<PlayerSeatIndex, PlayerGameState>;
  turn: TurnState | null;
  penalties: PenaltyRecord[];
  lastRoundResult: RoundResult | null;
  winnerSeats: PlayerSeatIndex[];
  nextMeldSeq: number;
}

export interface SanitizedPlayerState extends Omit<PlayerGameState, 'hand'> {
  readonly handCount: number;
  readonly hand?: Tile[];
}

export interface SanitizedGameState extends Omit<GameState, 'drawPile' | 'players' | 'rngSeed'> {
  readonly viewerSeat: PlayerSeatIndex | null;
  readonly deckRemainingCount: number;
  readonly players: Record<PlayerSeatIndex, SanitizedPlayerState>;
}

export type GameAction =
  | { type: 'START_MATCH'; seed: number; nowMs?: number }
  | { type: 'RESOLVE_DICE'; dice: [number, number]; nowMs?: number }
  | { type: 'FINISH_DEALING'; nowMs?: number }
  | { type: 'DECLARE_INDICATOR'; seat: PlayerSeatIndex }
  | { type: 'DRAW_FROM_DECK'; seat: PlayerSeatIndex }
  | { type: 'TAKE_DISCARD'; seat: PlayerSeatIndex }
  | { type: 'RETURN_TAKEN_DISCARD'; seat: PlayerSeatIndex }
  | { type: 'OPEN_HAND_RUNS'; seat: PlayerSeatIndex; groups: string[][] }
  | { type: 'OPEN_HAND_PAIRS'; seat: PlayerSeatIndex; pairs: [string, string][] }
  | { type: 'PLACE_MELD'; seat: PlayerSeatIndex; tileIds: string[]; kind?: MeldKind }
  | {
      type: 'LAYOFF_TILE';
      seat: PlayerSeatIndex;
      tileId: string;
      targetMeldId: string;
      position?: 'start' | 'end';
    }
  | {
      type: 'STEAL_OKEY';
      seat: PlayerSeatIndex;
      targetMeldId: string;
      slotIndex: number;
      replacementTileId: string;
    }
  | { type: 'DISCARD_TILE'; seat: PlayerSeatIndex; tileId: string; nowMs?: number }
  | { type: 'NEXT_ROUND'; seed: number; nowMs?: number }
  | { type: 'RESET_TO_LOBBY' };

export type EngineErrorCode =
  | 'INVALID_PHASE'
  | 'NOT_YOUR_TURN'
  | 'INVALID_SUBPHASE'
  | 'INVALID_DICE'
  | 'EMPTY_DRAW_PILE'
  | 'EMPTY_DISCARD_PILE'
  | 'DISCARD_ALREADY_RETURNED'
  | 'NO_TAKEN_DISCARD'
  | 'CANNOT_RETURN_AFTER_TABLE_ACTION'
  | 'MUST_USE_TAKEN_DISCARD'
  | 'TILE_NOT_IN_HAND'
  | 'DUPLICATE_TILE_ID'
  | 'ALREADY_OPENED'
  | 'NOT_OPENED'
  | 'INVALID_MELD'
  | 'THRESHOLD_NOT_MET'
  | 'PAIR_OPENER_CANNOT_PLACE_RUN_OR_SET'
  | 'RUN_OPENER_CANNOT_PLACE_PAIR'
  | 'LAYOFF_NOT_ALLOWED'
  | 'MELD_NOT_FOUND'
  | 'CANNOT_LAYOFF_ON_PAIR'
  | 'INVALID_LAYOFF'
  | 'INVALID_OKEY_STEAL'
  | 'SET_NEEDS_FOURTH_TILE_TO_STEAL_OKEY'
  | 'INDICATOR_BONUS_DISABLED'
  | 'INDICATOR_WINDOW_CLOSED'
  | 'INDICATOR_NOT_IN_HAND'
  | 'NO_MORE_ROUNDS';

export type DomainEvent =
  | { type: 'MATCH_STARTED'; roundIndex: number }
  | { type: 'DICE_RESOLVED'; dice: [number, number]; startingSeat: PlayerSeatIndex }
  | { type: 'CARDS_DEALT'; indicatorTile: Tile; okeySpec: TileSpec; startingSeat: PlayerSeatIndex }
  | { type: 'INDICATOR_DECLARED'; seat: PlayerSeatIndex; bonus: number }
  | { type: 'TILE_DRAWN'; seat: PlayerSeatIndex; source: 'deck' | 'discard' }
  | { type: 'DISCARD_RETURNED'; seat: PlayerSeatIndex; tileId: string; penalty: 101 }
  | { type: 'HAND_OPENED'; seat: PlayerSeatIndex; openedType: 'runs' | 'pairs'; totalValue: number; meldIds: string[] }
  | { type: 'MELD_PLACED'; seat: PlayerSeatIndex; meldId: string }
  | { type: 'TILE_LAID_OFF'; seat: PlayerSeatIndex; tileId: string; targetMeldId: string }
  | { type: 'OKEY_STOLEN'; seat: PlayerSeatIndex; targetMeldId: string; stolenTileId: string; replacementTileId: string }
  | { type: 'TILE_DISCARDED'; seat: PlayerSeatIndex; tile: Tile }
  | { type: 'PENALTY_APPLIED'; record: PenaltyRecord }
  | { type: 'ROUND_ENDED'; result: RoundResult }
  | { type: 'MATCH_ENDED'; winnerSeats: PlayerSeatIndex[] };

export type EngineResult =
  | { readonly ok: true; readonly state: GameState; readonly events: DomainEvent[] }
  | { readonly ok: false; readonly errorCode: EngineErrorCode; readonly message: string };

export interface RunSortResult {
  readonly orderedTiles: Tile[];
  readonly orderedSlots: (string | null)[];
  readonly candidateMelds: string[][];
  readonly totalCandidateScore: number;
}

export interface PairSortResult {
  readonly orderedTiles: Tile[];
  readonly orderedSlots: (string | null)[];
  readonly candidatePairs: [string, string][];
  readonly pairCount: number;
}

export interface RackGroupSummary {
  readonly slotIndices: number[];
  readonly tileIds: string[];
  readonly kind: MeldKind;
  readonly scoreValue: number;
}

export interface RackAnalysis {
  readonly groups: RackGroupSummary[];
  readonly validRunGroups: string[][];
  readonly totalRunScore: number;
  readonly validPairs: [string, string][];
  readonly pairCount: number;
  readonly slotKindMap: Record<number, MeldKind>;
}

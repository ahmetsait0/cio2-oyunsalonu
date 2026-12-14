import type { PlayerSeatIndex } from '@kafe101/okey-engine';
import type { BeverageKey } from './cafe-layout.js';
import type { RadioSyncState } from './radio.js';

export type PlayerPosture =
  | 'STANDING'
  | 'TRANSITIONING_TO_SEAT'
  | 'SEATED'
  | 'TRANSITIONING_TO_STAND';

export type PlayerActionState =
  | 'idle'
  | 'walking'
  | 'running'
  | 'sitting'
  | 'holding_item'
  | 'slapping'
  | 'waving'
  | 'sipping';

export type BeverageType = BeverageKey;

export type HeldItemKind =
  | 'teapot'
  | 'tea_glass'
  | 'tea_tray'
  | 'firewood'
  | 'tespih'
  | 'newspaper';

export type TvChannel = 'off' | 'match' | 'static' | 'weather';

export type FanSpeed = 0 | 1 | 2;

export interface StoveChestnutsState {
  count: number;
  cookProgress: number; // 0..100
  isCooked: boolean;
}

export interface CafeEnvironmentState {
  lightsOn: boolean;
  fanSpeed: FanSpeed;
  tvChannel: TvChannel;
  tvHitNonce: number;
  stoveFireBoostUntilMs: number | null;
  stoveDoorOpenUntilMs: number | null;
  chestnuts: StoveChestnutsState;
  tespihHolderId: string | null;
  newspaperHolderId: string | null;
}

export interface EnvEffectPayload {
  kind:
    | 'lights_toggled'
    | 'fan_changed'
    | 'tv_changed'
    | 'tv_slapped'
    | 'firewood_added'
    | 'chestnuts_placed'
    | 'chestnut_eaten'
    | 'tespih_clicked';
  actorId: string;
  actorName: string;
  position: [number, number, number];
  detail?: string;
}

export interface HeldItemRef {
  readonly kind: HeldItemKind;
  readonly id: string;
}

export interface Transform3D {
  position: [number, number, number];
  yaw: number;
  pitch: number;
}

export interface PlayerPosePacket {
  position: [number, number, number];
  yaw: number;
  pitch: number;
  actionState: PlayerActionState;
}

export interface RemotePoseEntry extends PlayerPosePacket {
  playerId: string;
}

export interface RemotePlayerInfo {
  readonly playerId: string;
  displayName: string;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  seatIndex: PlayerSeatIndex | null;
  isPhysicallySeated: boolean;
  posture: PlayerPosture;
  actionState: PlayerActionState;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  speaking: boolean;
  muted: boolean;
  avatarStyleIndex: number;
  heldItem: HeldItemRef | null;
}

export type TeapotBrewStatus = 'cold' | 'heating' | 'brewed';

export interface TeapotState {
  readonly id: 'main_teapot';
  location: 'counter' | 'stove' | 'held';
  holderId: string | null;
  waterLevel: number;
  brewProgress: number;
  brewStatus: TeapotBrewStatus;
  temperature: number;
  isBrewed: boolean;
  pouringUntilMs: number | null;
}

export interface TeaCupState {
  readonly id: string;
  location: 'counter' | 'held' | 'surface';
  holderId: string | null;
  surfaceSlotId: string | null;
  fillLevel: number;
  temperature: number;
  beverage: BeverageType;
}

export interface TeaTrayState {
  readonly id: 'main_tray';
  location: 'counter' | 'held' | 'surface';
  holderId: string | null;
  surfaceSlotId: string | null;
}

export interface WorldPropsState {
  teapot: TeapotState;
  tray: TeaTrayState;
  glasses: TeaCupState[];
}

export interface RoomPublicState {
  readonly roomCode: string;
  readonly hostPlayerId: string;
  readonly players: RemotePlayerInfo[];
  readonly seatOwners: Record<PlayerSeatIndex, string | null>;
  readonly doorOpen: boolean;
  readonly matchActive: boolean;
  readonly turnDeadlineMs: number | null;
  readonly props: WorldPropsState;
  readonly env: CafeEnvironmentState;
  readonly radio: RadioSyncState;
}

export interface SlapEventPayload {
  attackerId: string;
  attackerName: string;
  targetId: string;
  targetName: string;
  position: [number, number, number];
  timestampMs: number;
}

export interface EmoteEventPayload {
  playerId: string;
  displayName: string;
  kind: 'wave' | 'quick';
  emoteId?: 1 | 2 | 3 | 4;
  text: string;
  position: [number, number, number];
  timestampMs: number;
}

export interface PourEventPayload {
  actorId: string;
  glassId: string;
  position: [number, number, number];
  durationMs: number;
}

export interface SipEventPayload {
  actorId: string;
  actorName: string;
  glassId: string;
  fillLevel: number;
  position: [number, number, number];
}

export interface TeaOfferEventPayload {
  fromPlayerId: string;
  fromName: string;
  toPlayerId: string;
  toName: string;
  glassId: string;
  position: [number, number, number];
}

export interface WaiterServedPayload {
  targetPlayerId: string;
  targetName: string;
  beverage: BeverageType;
  glassId: string;
  position: [number, number, number];
}

export interface ChatMessagePayload {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: 'player' | 'waiter' | 'system';
  timestampMs: number;
}

export interface TurnWarningPayload {
  seat: PlayerSeatIndex;
  playerName: string;
  overdueSec: number;
}

export interface SeatOccupancy {
  seatIndex: PlayerSeatIndex;
  occupantId: string | null;
}


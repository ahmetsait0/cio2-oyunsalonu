import type { GameAction, PlayerSeatIndex, SanitizedGameState } from '@kafe101/okey-engine';
import type { QuickEmoteId } from './cafe-layout.js';
import type { RadioSyncState } from './radio.js';
import type { TavlaMove, TavlaPublicState } from './tavla.js';
import type {
  BeverageType,
  CafeEnvironmentState,
  ChatMessagePayload,
  EmoteEventPayload,
  EnvEffectPayload,
  HeldItemKind,
  PlayerPosePacket,
  PourEventPayload,
  RemotePoseEntry,
  RoomPublicState,
  SipEventPayload,
  SlapEventPayload,
  TeaOfferEventPayload,
  TurnWarningPayload,
  WaiterServedPayload,
  WorldPropsState,
} from './world-types.js';

export interface ServerHealthResponse {
  ok: true;
  service: 'kafe-101-server';
  version: string;
  uptimeSec: number;
  connectedClients: number;
  timestampMs: number;
}

export type BasicAck = { ok: true } | { ok: false; error: string };

export type RoomJoinAck =
  | {
      ok: true;
      roomCode: string;
      playerId: string;
      reconnectToken: string;
      room: RoomPublicState;
      gameState: SanitizedGameState | null;
    }
  | { ok: false; error: string };

/** Node.js ve tarayıcı ortak WebRTC SDP/ICE JSON taşıyıcıları (DOM lib gerektirmez) */
export interface RtcSessionDescriptionPayload {
  type: 'offer' | 'answer' | 'pranswer' | 'rollback';
  sdp?: string;
}

export interface RtcIceCandidatePayload {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export interface ClientToServerEvents {
  'ping:check': (ack: (serverTimeMs: number) => void) => void;

  // Oda ve Bağlantı
  'room:create': (payload: { playerName: string }, ack: (res: RoomJoinAck) => void) => void;
  'room:join': (
    payload: { roomCode: string; playerName: string; reconnectToken?: string },
    ack: (res: RoomJoinAck) => void
  ) => void;
  'room:leave': (ack?: (res: BasicAck) => void) => void;
  'room:start_with_bots': (ack: (res: BasicAck) => void) => void;

  // 3D Dünya Senkronizasyonu
  'world:pose': (payload: PlayerPosePacket) => void;
  'world:sit': (payload: { seatIndex: PlayerSeatIndex }, ack: (res: BasicAck) => void) => void;
  'world:stand': (ack?: (res: BasicAck) => void) => void;
  'world:toggle_door': (ack?: (res: BasicAck) => void) => void;

  // Faz 5: Elde Taşıma, Çay Demleme, İkram & Sosyal Etkileşimler
  'prop:pickup': (
    payload: { kind: HeldItemKind; id: string },
    ack: (res: BasicAck) => void
  ) => void;
  'prop:place': (
    payload: { targetSurface: 'stove' | 'counter' | 'surface'; slotId?: string },
    ack: (res: BasicAck) => void
  ) => void;
  'tea:pour': (payload: { glassId?: string }, ack: (res: BasicAck) => void) => void;
  'tea:sip': (payload: { glassId?: string }, ack: (res: BasicAck) => void) => void;
  'tea:offer': (payload: { targetPlayerId: string }, ack: (res: BasicAck) => void) => void;
  'social:slap': (payload: { targetPlayerId: string }, ack: (res: BasicAck) => void) => void;
  'social:wave': (ack?: (res: BasicAck) => void) => void;
  'social:emote': (payload: { emoteId: QuickEmoteId }, ack?: (res: BasicAck) => void) => void;
  'tea:order_beverage': (payload: { beverage: BeverageType }, ack: (res: BasicAck) => void) => void;
  'beverage:prepare': (payload: { beverage: BeverageType }, ack: (res: BasicAck) => void) => void;
  'chat:send': (payload: { text: string }, ack?: (res: BasicAck) => void) => void;

  // Kahvehane Çevre & Sosyal Objeler (Işık, Vantilatör, TV, Soba/Kestane, Tespih)
  'env:toggle_lights': (ack?: (res: BasicAck) => void) => void;
  'env:cycle_fan': (ack?: (res: BasicAck) => void) => void;
  'env:tv_cycle': (ack?: (res: BasicAck) => void) => void;
  'env:tv_slap': (ack?: (res: BasicAck) => void) => void;
  'env:stove_add_wood': (ack?: (res: BasicAck) => void) => void;
  'env:stove_chestnuts': (ack?: (res: BasicAck) => void) => void;
  'social:tespih_click': (ack?: (res: BasicAck) => void) => void;

  // Senkronize Nostaljik Kahvehane Radyosu
  'radio:toggle': (ack?: (res: BasicAck) => void) => void;
  'radio:next': (ack?: (res: BasicAck) => void) => void;
  'radio:request_sync': (ack?: (res: BasicAck) => void) => void;

  // Authoritative Tavla (Yan Masa)
  'tavla:sit': (payload: { seatIndex: 0 | 1 }, ack: (res: BasicAck) => void) => void;
  'tavla:stand': (ack?: (res: BasicAck) => void) => void;
  'tavla:start_vs_bot': (ack: (res: BasicAck) => void) => void;
  'tavla:roll_dice': (ack: (res: BasicAck) => void) => void;
  'tavla:move': (payload: TavlaMove, ack: (res: BasicAck) => void) => void;
  'tavla:new_game': (ack: (res: BasicAck) => void) => void;

  // Authoritative 101 Okey
  'okey:roll_dice': (ack: (res: BasicAck) => void) => void;
  'okey:action': (payload: GameAction, ack: (res: BasicAck) => void) => void;
  'okey:next_round': (ack?: (res: BasicAck) => void) => void;
  'okey:new_match': (ack?: (res: BasicAck) => void) => void;

  // WebRTC Mesh Sinyalizasyon
  'rtc:offer': (payload: { toPlayerId: string; sdp: RtcSessionDescriptionPayload }) => void;
  'rtc:answer': (payload: { toPlayerId: string; sdp: RtcSessionDescriptionPayload }) => void;
  'rtc:ice': (payload: { toPlayerId: string; candidate: RtcIceCandidatePayload }) => void;
  'rtc:voice_state': (payload: { speaking: boolean; muted: boolean }) => void;
}

export interface ServerToClientEvents {
  'server:welcome': (payload: { socketId: string; serverTimeMs: number }) => void;
  'room:state': (payload: RoomPublicState) => void;
  'world:poses_snapshot': (payload: { serverTimeMs: number; poses: RemotePoseEntry[] }) => void;

  // Faz 5 & Yeni Sosyal/Çevre Olay Yayınları
  'props:state': (payload: WorldPropsState) => void;
  'env:state': (payload: CafeEnvironmentState) => void;
  'env:effect': (payload: EnvEffectPayload) => void;
  'tea:poured': (payload: PourEventPayload) => void;
  'tea:sipped': (payload: SipEventPayload) => void;
  'tea:offered': (payload: TeaOfferEventPayload) => void;
  'tea:waiter_served': (payload: WaiterServedPayload) => void;
  'social:slapped': (payload: SlapEventPayload) => void;
  'social:emoted': (payload: EmoteEventPayload) => void;
  'chat:message': (payload: ChatMessagePayload) => void;
  'okey:turn_warning': (payload: TurnWarningPayload) => void;
  'tavla:state': (payload: TavlaPublicState | null) => void;
  'radio:sync': (payload: RadioSyncState) => void;

  // Authoritative 101 Okey (kişiye özel maskeli snapshot)
  'okey:snapshot': (payload: {
    state: SanitizedGameState;
    actionLog?: string;
    turnDeadlineMs: number | null;
  }) => void;
  'okey:dice_rolled': (payload: {
    dice: [number, number];
    rolledByName: string;
    nonce: number;
  }) => void;
  'okey:penalty_notice': (payload: { seat: PlayerSeatIndex; message: string }) => void;

  // WebRTC Mesh Sinyalizasyon
  'rtc:offer': (payload: { fromPlayerId: string; sdp: RtcSessionDescriptionPayload }) => void;
  'rtc:answer': (payload: { fromPlayerId: string; sdp: RtcSessionDescriptionPayload }) => void;
  'rtc:ice': (payload: { fromPlayerId: string; candidate: RtcIceCandidatePayload }) => void;
  'rtc:voice_state': (payload: { playerId: string; speaking: boolean; muted: boolean }) => void;
}


import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type { GameAction } from '@kafe101/okey-engine';
import {
  beveragePrepareSchema,
  chatSendSchema,
  okeyActionSchema,
  posePacketSchema,
  propPickupSchema,
  propPlaceSchema,
  roomCreateSchema,
  roomJoinSchema,
  rtcAnswerSchema,
  rtcIceSchema,
  rtcOfferSchema,
  rtcVoiceStateSchema,
  sitSchema,
  socialEmoteSchema,
  socialSlapSchema,
  tavlaMoveSchema,
  tavlaSitSchema,
  teaOfferSchema,
  teaOrderSchema,
  teaPourSchema,
  teaSipSchema,
  type ClientToServerEvents,
  type ServerHealthResponse,
  type ServerToClientEvents,
} from '@kafe101/shared';
import { isAllowedOrigin } from './cors.js';
import type { GameRoomTimingOptions } from './rooms/game-room.js';
import { RoomManager } from './rooms/room-manager.js';

export interface KafeServerOptions {
  port?: number;
  timing?: GameRoomTimingOptions;
}

export interface KafeServerInstance {
  app: express.Express;
  httpServer: http.Server;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  roomManager: RoomManager;
  listen: (port?: number) => Promise<number>;
  close: () => Promise<void>;
}

/**
 * Fonksiyon olmayan bir `ack` parametresiyle sunucunun çökmesini önler (Remote DoS koruması).
 */
function safeAck<T>(ack: unknown, payload: T): void {
  if (typeof ack === 'function') {
    (ack as (value: T) => void)(payload);
  }
}

export function createKafeServer(options?: KafeServerOptions): KafeServerInstance {
  const startedAtMs = Date.now();
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        callback(null, isAllowedOrigin(origin));
      },
      credentials: true,
    })
  );
  app.use(express.json());

  const httpServer = http.createServer(app);

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin(origin, callback) {
        callback(null, isAllowedOrigin(origin));
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 15000,
    pingTimeout: 10000,
  });

  const roomManager = new RoomManager(io, options?.timing);

  app.get('/health', (_req, res) => {
    const payload: ServerHealthResponse = {
      ok: true,
      service: 'kafe-101-server',
      version: '0.2.0',
      uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      connectedClients: io.engine.clientsCount,
      timestampMs: Date.now(),
    };
    res.json(payload);
  });

  io.on('connection', (socket) => {
    let rtcWindowStartMs = Date.now();
    let rtcWindowCount = 0;

    const allowRtcSignal = (): boolean => {
      const now = Date.now();
      if (now - rtcWindowStartMs >= 1000) {
        rtcWindowStartMs = now;
        rtcWindowCount = 0;
      }
      rtcWindowCount += 1;
      return rtcWindowCount <= 60;
    };

    socket.emit('server:welcome', {
      socketId: socket.id,
      serverTimeMs: Date.now(),
    });

    socket.on('ping:check', (ack) => {
      safeAck(ack, Date.now());
    });

    socket.on('room:create', (payload, ack) => {
      const parsed = roomCreateSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: parsed.error.issues[0]?.message ?? 'Geçersiz istek.' });
        return;
      }

      const prevMembership = roomManager.getMembership(socket.id);
      if (prevMembership) {
        void socket.leave(prevMembership.room.roomCode);
      }

      try {
        const created = roomManager.createRoom(parsed.data.playerName, socket.id);
        void socket.join(created.room.roomCode);

        safeAck(ack, {
          ok: true,
          roomCode: created.room.roomCode,
          playerId: created.playerId,
          reconnectToken: created.reconnectToken,
          room: created.room.getPublicState(),
          gameState: created.room.getSanitizedGameStateFor(created.playerId),
        });
        socket.emit('env:state', created.room.getEnvState());
        socket.emit('radio:sync', created.room.getRadioState());
      } catch (err) {
        safeAck(ack, {
          ok: false,
          error: err instanceof Error ? err.message : 'Oda oluşturulamadı.',
        });
      }
    });

    socket.on('room:join', (payload, ack) => {
      const parsed = roomJoinSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Geçersiz oda bilgisi.',
        });
        return;
      }

      const prevMembership = roomManager.getMembership(socket.id);
      if (prevMembership && prevMembership.room.roomCode !== parsed.data.roomCode) {
        void socket.leave(prevMembership.room.roomCode);
      }

      const joined = roomManager.joinRoom(
        parsed.data.roomCode,
        parsed.data.playerName,
        socket.id,
        parsed.data.reconnectToken
      );

      if (!joined.ok) {
        safeAck(ack, { ok: false, error: joined.error });
        return;
      }

      void socket.join(joined.room.roomCode);
      const sanitized = joined.room.getSanitizedGameStateFor(joined.playerId);

      safeAck(ack, {
        ok: true,
        roomCode: joined.room.roomCode,
        playerId: joined.playerId,
        reconnectToken: joined.reconnectToken,
        room: joined.room.getPublicState(),
        gameState: sanitized,
      });

      if (sanitized) {
        socket.emit('okey:snapshot', {
          state: sanitized,
          turnDeadlineMs: joined.room.getPublicState().turnDeadlineMs,
        });
      }
      const tavlaState = joined.room.getTavlaPublicState();
      if (tavlaState) {
        socket.emit('tavla:state', tavlaState);
      }
      socket.emit('env:state', joined.room.getEnvState());
      socket.emit('radio:sync', joined.room.getRadioState());
    });

    socket.on('room:leave', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (membership) {
        void socket.leave(membership.room.roomCode);
      }
      roomManager.leaveSocket(socket.id);
      safeAck(ack, { ok: true });
    });

    socket.on('room:start_with_bots', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.startWithBots(membership.playerId));
    });

    socket.on('world:pose', (payload) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) return;
      const parsed = posePacketSchema.safeParse(payload);
      if (!parsed.success) return;
      membership.room.updatePose(membership.playerId, parsed.data);
    });

    socket.on('world:sit', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = sitSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz koltuk indeksi.' });
        return;
      }
      safeAck(ack, membership.room.sit(membership.playerId, parsed.data.seatIndex));
    });

    socket.on('world:stand', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.stand(membership.playerId));
    });

    socket.on('world:toggle_door', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.toggleDoor(membership.playerId));
    });

    // Faz 5: Elde Taşıma, Çay Demleme, İkram & Sosyal Etkileşimler
    socket.on('prop:pickup', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = propPickupSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz nesne bilgisi.' });
        return;
      }
      safeAck(ack, membership.room.pickupProp(membership.playerId, parsed.data.kind, parsed.data.id));
    });

    socket.on('prop:place', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = propPlaceSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz yüzey hedefi.' });
        return;
      }
      safeAck(
        ack,
        membership.room.placeProp(
          membership.playerId,
          parsed.data.targetSurface,
          parsed.data.slotId
        )
      );
    });

    socket.on('tea:pour', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = teaPourSchema.safeParse(payload ?? {});
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz çay doldurma isteği.' });
        return;
      }
      safeAck(ack, membership.room.pourTea(membership.playerId, parsed.data.glassId));
    });

    socket.on('tea:sip', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = teaSipSchema.safeParse(payload ?? {});
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz yudum isteği.' });
        return;
      }
      safeAck(ack, membership.room.sipTea(membership.playerId, parsed.data.glassId));
    });

    socket.on('tea:offer', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = teaOfferSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz ikram hedefi.' });
        return;
      }
      safeAck(ack, membership.room.offerTea(membership.playerId, parsed.data.targetPlayerId));
    });

    socket.on('social:slap', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = socialSlapSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz şaplak hedefi.' });
        return;
      }
      safeAck(ack, membership.room.slapPlayer(membership.playerId, parsed.data.targetPlayerId));
    });

    socket.on('social:wave', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.wave(membership.playerId));
    });

    socket.on('social:emote', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = socialEmoteSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz reaksiyon kodu.' });
        return;
      }
      safeAck(ack, membership.room.sendQuickEmote(membership.playerId, parsed.data.emoteId));
    });

    socket.on('tea:order_beverage', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = teaOrderSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz içecek siparişi.' });
        return;
      }
      safeAck(ack, membership.room.orderBeverage(membership.playerId, parsed.data.beverage));
    });

    socket.on('beverage:prepare', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = beveragePrepareSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz içecek seçimi.' });
        return;
      }
      safeAck(
        ack,
        membership.room.prepareBeverageAtCounter(membership.playerId, parsed.data.beverage)
      );
    });

    socket.on('env:toggle_lights', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.toggleLights(membership.playerId));
    });

    socket.on('env:cycle_fan', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.cycleFan(membership.playerId));
    });

    socket.on('env:tv_cycle', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.cycleTvChannel(membership.playerId));
    });

    socket.on('env:tv_slap', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.slapTv(membership.playerId));
    });

    socket.on('env:stove_add_wood', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.addFirewoodToStove(membership.playerId));
    });

    socket.on('env:stove_chestnuts', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.interactChestnuts(membership.playerId));
    });

    socket.on('social:tespih_click', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.clickTespih(membership.playerId));
    });

    socket.on('chat:send', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = chatSendSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Geçersiz sohbet mesajı.',
        });
        return;
      }
      safeAck(ack, membership.room.sendChatMessage(membership.playerId, parsed.data.text));
    });

    socket.on('tavla:sit', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = tavlaSitSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz tavla koltuğu.' });
        return;
      }
      safeAck(ack, membership.room.tavlaSit(membership.playerId, parsed.data.seatIndex));
    });

    socket.on('tavla:stand', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.tavlaStand(membership.playerId));
    });

    socket.on('tavla:start_vs_bot', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.tavlaStartVsBot(membership.playerId));
    });

    socket.on('tavla:roll_dice', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.tavlaRollDice(membership.playerId));
    });

    socket.on('tavla:move', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = tavlaMoveSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz tavla hamlesi.' });
        return;
      }
      safeAck(ack, membership.room.tavlaMove(membership.playerId, parsed.data));
    });

    socket.on('tavla:new_game', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.tavlaNewGame(membership.playerId));
    });

    socket.on('radio:toggle', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.toggleRadio(membership.playerId));
    });

    socket.on('radio:next', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.nextRadioTrack(membership.playerId));
    });

    socket.on('radio:request_sync', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      socket.emit('radio:sync', membership.room.getRadioState());
      safeAck(ack, { ok: true });
    });

    socket.on('okey:roll_dice', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.rollDice(membership.playerId));
    });

    socket.on('okey:action', (payload, ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      const parsed = okeyActionSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Geçersiz Okey aksiyonu.' });
        return;
      }
      safeAck(ack, membership.room.handleOkeyAction(membership.playerId, parsed.data as GameAction));
    });

    socket.on('okey:next_round', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.nextRound(membership.playerId));
    });

    socket.on('okey:new_match', (ack) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) {
        safeAck(ack, { ok: false, error: 'Bir odada değilsiniz.' });
        return;
      }
      safeAck(ack, membership.room.newMatch(membership.playerId));
    });

    // WebRTC Mesh Sinyalizasyon (yalnızca aynı oda içindeki hedefe ve hız sınırı altında yönlendirilir)
    socket.on('rtc:offer', (payload) => {
      if (!allowRtcSignal()) return;
      const membership = roomManager.getMembership(socket.id);
      if (!membership) return;
      const parsed = rtcOfferSchema.safeParse(payload);
      if (!parsed.success) return;
      const targetSocketId = membership.room.getPlayerSocketId(parsed.data.toPlayerId);
      if (!targetSocketId) return;
      io.to(targetSocketId).emit('rtc:offer', {
        fromPlayerId: membership.playerId,
        sdp: parsed.data.sdp,
      });
    });

    socket.on('rtc:answer', (payload) => {
      if (!allowRtcSignal()) return;
      const membership = roomManager.getMembership(socket.id);
      if (!membership) return;
      const parsed = rtcAnswerSchema.safeParse(payload);
      if (!parsed.success) return;
      const targetSocketId = membership.room.getPlayerSocketId(parsed.data.toPlayerId);
      if (!targetSocketId) return;
      io.to(targetSocketId).emit('rtc:answer', {
        fromPlayerId: membership.playerId,
        sdp: parsed.data.sdp,
      });
    });

    socket.on('rtc:ice', (payload) => {
      if (!allowRtcSignal()) return;
      const membership = roomManager.getMembership(socket.id);
      if (!membership) return;
      const parsed = rtcIceSchema.safeParse(payload);
      if (!parsed.success) return;
      const targetSocketId = membership.room.getPlayerSocketId(parsed.data.toPlayerId);
      if (!targetSocketId) return;
      io.to(targetSocketId).emit('rtc:ice', {
        fromPlayerId: membership.playerId,
        candidate: parsed.data.candidate,
      });
    });

    socket.on('rtc:voice_state', (payload) => {
      const membership = roomManager.getMembership(socket.id);
      if (!membership) return;
      const parsed = rtcVoiceStateSchema.safeParse(payload);
      if (!parsed.success) return;
      membership.room.updateVoiceState(
        membership.playerId,
        parsed.data.speaking,
        parsed.data.muted
      );
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });

  const listen = (port = options?.port ?? Number(process.env.PORT ?? 3001)): Promise<number> =>
    new Promise((resolve) => {
      httpServer.listen(port, '0.0.0.0', () => {
        const addr = httpServer.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve(boundPort);
      });
    });

  const close = (): Promise<void> =>
    new Promise((resolve) => {
      roomManager.destroyAll();
      io.close(() => {
        httpServer.close(() => resolve());
      });
    });

  return {
    app,
    httpServer,
    io,
    roomManager,
    listen,
    close,
  };
}

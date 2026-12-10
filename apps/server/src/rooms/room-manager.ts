import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@kafe101/shared';
import { GameRoom, type GameRoomTimingOptions } from './game-room.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMPTY_ACTIVE_ROOM_TTL_MS = 90_000;

export interface SocketMembership {
  room: GameRoom;
  playerId: string;
}

export class RoomManager {
  private readonly io: Server<ClientToServerEvents, ServerToClientEvents>;
  private readonly timing?: GameRoomTimingOptions;
  private readonly rooms = new Map<string, GameRoom>();
  private readonly socketMembership = new Map<string, SocketMembership>();
  private readonly emptyRoomTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    timing?: GameRoomTimingOptions
  ) {
    this.io = io;
    this.timing = timing;
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) {
        code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)]!;
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Benzersiz oda kodu üretilemedi.');
  }

  private cancelEmptyRoomCleanup(roomCode: string): void {
    const timer = this.emptyRoomTimers.get(roomCode);
    if (timer) {
      clearTimeout(timer);
      this.emptyRoomTimers.delete(roomCode);
    }
  }

  private scheduleOrCleanupIfEmpty(room: GameRoom): void {
    if (room.hasConnectedHumans()) {
      this.cancelEmptyRoomCleanup(room.roomCode);
      return;
    }

    // Lobi aşamasındaki veya tamamlanmış (MATCH_END) boş odaları anında temizle
    if (room.isCleanableImmediatelyWhenEmpty()) {
      this.cleanupRoom(room.roomCode);
      return;
    }

    // Aktif maçta tüm oyuncular koptuysa geri dönme penceresi (90 sn) sonunda temizle
    if (!this.emptyRoomTimers.has(room.roomCode)) {
      const ttl = this.timing?.emptyRoomTtlMs ?? EMPTY_ACTIVE_ROOM_TTL_MS;
      const timer = setTimeout(() => {
        this.emptyRoomTimers.delete(room.roomCode);
        const current = this.rooms.get(room.roomCode);
        if (current && !current.hasConnectedHumans()) {
          this.cleanupRoom(room.roomCode);
        }
      }, ttl);
      timer.unref?.();
      this.emptyRoomTimers.set(room.roomCode, timer);
    }
  }

  public createRoom(hostName: string, socketId: string): { room: GameRoom; playerId: string; reconnectToken: string } {
    this.leaveSocket(socketId);

    const code = this.generateUniqueRoomCode();
    const room = new GameRoom(code, hostName, socketId, this.io, this.timing);
    const host = room.getHostRecord();

    this.rooms.set(code, room);
    this.socketMembership.set(socketId, { room, playerId: host.playerId });

    return {
      room,
      playerId: host.playerId,
      reconnectToken: host.reconnectToken,
    };
  }

  public joinRoom(
    rawRoomCode: string,
    playerName: string,
    socketId: string,
    reconnectToken?: string
  ):
    | { ok: true; room: GameRoom; playerId: string; reconnectToken: string }
    | { ok: false; error: string } {
    const code = rawRoomCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `${code} kodlu oda bulunamadı.` };
    }

    const existingMembership = this.socketMembership.get(socketId);
    if (existingMembership) {
      if (existingMembership.room === room) {
        // Aynı soketten tekrar room:join geldiğinde hayalet yuva açma; mevcut kaydı döndür
        const currentPlayer = room.getPlayer(existingMembership.playerId);
        if (currentPlayer) {
          this.cancelEmptyRoomCleanup(room.roomCode);
          return {
            ok: true,
            room,
            playerId: currentPlayer.playerId,
            reconnectToken: currentPlayer.reconnectToken,
          };
        }
      } else {
        this.leaveSocket(socketId);
      }
    }

    const joined = room.joinOrReconnect(playerName, socketId, reconnectToken);
    if (!joined.ok) {
      return joined;
    }

    // Eski soket hâlâ açıksa (reconnectToken ile yeni bağlantı alındıysa) eski soketi temizle
    if (joined.previousSocketId && joined.previousSocketId !== socketId) {
      this.socketMembership.delete(joined.previousSocketId);
      const staleSocket = this.io.sockets.sockets.get(joined.previousSocketId);
      if (staleSocket) {
        void staleSocket.leave(room.roomCode);
        staleSocket.disconnect(true);
      }
    }

    this.cancelEmptyRoomCleanup(room.roomCode);
    this.socketMembership.set(socketId, { room, playerId: joined.player.playerId });
    return {
      ok: true,
      room,
      playerId: joined.player.playerId,
      reconnectToken: joined.player.reconnectToken,
    };
  }

  public getMembership(socketId: string): SocketMembership | undefined {
    return this.socketMembership.get(socketId);
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public handleDisconnect(socketId: string): void {
    const membership = this.socketMembership.get(socketId);
    if (!membership) return;

    this.socketMembership.delete(socketId);
    membership.room.handleDisconnect(membership.playerId);
    this.scheduleOrCleanupIfEmpty(membership.room);
  }

  public leaveSocket(socketId: string): void {
    const membership = this.socketMembership.get(socketId);
    if (!membership) return;

    this.socketMembership.delete(socketId);
    membership.room.leavePlayer(membership.playerId);
    this.scheduleOrCleanupIfEmpty(membership.room);
  }

  private cleanupRoom(roomCode: string): void {
    this.cancelEmptyRoomCleanup(roomCode);
    const room = this.rooms.get(roomCode);
    if (!room) return;
    room.destroy();
    this.rooms.delete(roomCode);
  }

  public destroyAll(): void {
    for (const timer of this.emptyRoomTimers.values()) {
      clearTimeout(timer);
    }
    this.emptyRoomTimers.clear();
    for (const room of this.rooms.values()) {
      room.destroy();
    }
    this.rooms.clear();
    this.socketMembership.clear();
  }
}

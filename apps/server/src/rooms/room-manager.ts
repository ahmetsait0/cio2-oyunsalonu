import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@kafe101/shared';
import { GameRoom, type GameRoomTimingOptions } from './game-room';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface SocketMembership {
  room: GameRoom;
  playerId: string;
}

export class RoomManager {
  private readonly io: Server<ClientToServerEvents, ServerToClientEvents>;
  private readonly timing?: GameRoomTimingOptions;
  private readonly rooms = new Map<string, GameRoom>();
  private readonly socketMembership = new Map<string, SocketMembership>();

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
    if (existingMembership && existingMembership.room !== room) {
      this.leaveSocket(socketId);
    }

    const joined = room.joinOrReconnect(playerName, socketId, reconnectToken);
    if (!joined.ok) {
      return joined;
    }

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

  public handleDisconnect(socketId: string): void {
    const membership = this.socketMembership.get(socketId);
    if (!membership) return;

    this.socketMembership.delete(socketId);
    membership.room.handleDisconnect(membership.playerId);

    // Eğer oyun başlamadıysa ve odada bağlı kimse kalmadıysa odayı temizle
    const publicState = membership.room.getPublicState();
    if (!publicState.matchActive && !membership.room.hasConnectedHumans()) {
      this.cleanupRoom(membership.room.roomCode);
    }
  }

  public leaveSocket(socketId: string): void {
    const membership = this.socketMembership.get(socketId);
    if (!membership) return;

    this.socketMembership.delete(socketId);
    membership.room.leavePlayer(membership.playerId);

    const publicState = membership.room.getPublicState();
    if (!publicState.matchActive && !membership.room.hasConnectedHumans()) {
      this.cleanupRoom(membership.room.roomCode);
    }
  }

  private cleanupRoom(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    room.destroy();
    this.rooms.delete(roomCode);
  }

  public destroyAll(): void {
    for (const room of this.rooms.values()) {
      room.destroy();
    }
    this.rooms.clear();
    this.socketMembership.clear();
  }
}

import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@kafe101/shared';
import { resolveServerConfig } from './server-connection';

export type TypedKafeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface StoredRoomSession {
  roomCode: string;
  playerName: string;
  reconnectToken: string;
  playerId: string;
  serverUrl: string;
}

const SESSION_STORAGE_KEY = 'kafe101_room_session';

let activeSocket: TypedKafeSocket | null = null;
let activeServerUrl: string | null = null;

/**
 * Resolve edilmiş Socket.io sunucu bağlantısını (tekil instance) döner.
 * Sunucu URL'si değiştiyse eski bağlantıyı kapatıp yenisini açar.
 */
export function getOrCreateSocket(explicitUrl?: string): TypedKafeSocket | null {
  const url = explicitUrl ?? resolveServerConfig().url;
  if (!url) return null;

  if (activeSocket && activeServerUrl === url) {
    if (!activeSocket.connected) {
      activeSocket.connect();
    }
    return activeSocket;
  }

  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
  }

  activeServerUrl = url;
  activeSocket = io(url, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 800,
    timeout: 8000,
  });

  return activeSocket;
}

export function getActiveSocket(): TypedKafeSocket | null {
  return activeSocket;
}

export function disconnectActiveSocket(): void {
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
    activeServerUrl = null;
  }
}

export function saveRoomSession(session: StoredRoomSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore quota/private mode errors
  }
}

export function loadRoomSession(): StoredRoomSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRoomSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerName === 'string' &&
      typeof parsed.reconnectToken === 'string' &&
      typeof parsed.playerId === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerName: parsed.playerName,
        reconnectToken: parsed.reconnectToken,
        playerId: parsed.playerId,
        serverUrl: typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRoomSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

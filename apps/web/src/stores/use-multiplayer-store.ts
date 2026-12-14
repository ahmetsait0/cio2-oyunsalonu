import { create } from 'zustand';
import type { GameAction, PlayerSeatIndex, SanitizedGameState } from '@kafe101/okey-engine';
import {
  ENTRANCE_DOOR,
  type ClientToServerEvents,
  type PlayerPosePacket,
  type RadioSyncState,
  type RemotePoseEntry,
  type RoomJoinAck,
  type RoomPublicState,
  type TavlaPublicState,
} from '@kafe101/shared';
import { radioAudioEngine } from '@/lib/radio-audio';
import {
  clearRoomSession,
  disconnectActiveSocket,
  getActiveSocket,
  getOrCreateSocket,
  loadRoomSession,
  saveRoomSession,
  type StoredRoomSession,
  type TypedKafeSocket,
} from '@/lib/socket-client';
import { resolveServerConfig } from '@/lib/server-connection';
import { soundManager } from '@/lib/sound-manager';
import { spatialVoiceManager } from '@/lib/spatial-voice';
import { useCafeStore } from './use-cafe-store';
import { useChatStore } from './use-chat-store';
import { useSocialStore } from './use-social-store';
import { clearRemotePoses, pushRemotePosesSnapshot } from './use-transient-store';
import { useVoiceStore } from './use-voice-store';

export type PlayMode = 'menu' | 'solo' | 'multiplayer';
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export type ClientOkeyActionPayload = Parameters<ClientToServerEvents['okey:action']>[0];

interface MultiplayerStoreState {
  playMode: PlayMode;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  roomCode: string | null;
  localPlayerId: string | null;
  localPlayerName: string;
  room: RoomPublicState | null;
  turnDeadlineMs: number | null;
  savedSession: StoredRoomSession | null;
  isBusy: boolean;

  setLocalPlayerName: (name: string) => void;
  refreshSavedSession: () => void;
  startSoloMode: (playerName: string) => void;
  createRoom: (playerName: string) => Promise<boolean>;
  joinRoom: (
    roomCode: string,
    playerName: string,
    reconnectToken?: string,
    overrideServerUrl?: string
  ) => Promise<boolean>;
  reconnectSavedSession: () => Promise<boolean>;
  leaveToMenu: () => void;

  requestSit: (seatIndex: PlayerSeatIndex) => Promise<boolean>;
  requestStand: () => Promise<void>;
  requestToggleDoor: () => void;
  requestStartWithBots: () => Promise<void>;
  emitPose: (pose: PlayerPosePacket) => void;
  emitRollDice: () => void;
  emitOkeyAction: (action: ClientOkeyActionPayload | GameAction) => void;
  emitNextRound: () => void;
  emitNewMatch: () => void;
}

// Dairesel bağımlılığı önlemek için okey store'u yalnızca runtime'da dinamik import/lazy alırız
let boundListenersSocket: TypedKafeSocket | null = null;
let boundOnReconnectAttempt: (() => void) | null = null;
let boundOnReconnect: (() => void) | null = null;
let shouldAutoSnapSeatOnJoin = false;

function detachBoundSocketListeners(): void {
  if (!boundListenersSocket) return;
  boundListenersSocket.removeAllListeners();
  if (boundOnReconnectAttempt) {
    boundListenersSocket.io.off('reconnect_attempt', boundOnReconnectAttempt);
    boundOnReconnectAttempt = null;
  }
  if (boundOnReconnect) {
    boundListenersSocket.io.off('reconnect', boundOnReconnect);
    boundOnReconnect = null;
  }
  boundListenersSocket = null;
}

async function syncOkeySnapshot(state: SanitizedGameState, actionLog?: string): Promise<void> {
  const { useOkeyStore } = await import('./use-okey-store');
  useOkeyStore.getState().applyServerSnapshot(state, actionLog);
}

async function triggerOkeyDiceVisual(rolledByName: string): Promise<void> {
  const { useOkeyStore } = await import('./use-okey-store');
  useOkeyStore.getState().triggerServerDiceVisual(rolledByName);
}

async function resetOkeyClient(): Promise<void> {
  const { useOkeyStore } = await import('./use-okey-store');
  useOkeyStore.getState().resetOkeyGame();
}

async function syncTavlaSnapshot(state: TavlaPublicState | null): Promise<void> {
  const { useTavlaStore } = await import('./use-tavla-store');
  useTavlaStore.getState().applyServerTavlaState(state);
}

async function resetTavlaClient(): Promise<void> {
  const { useTavlaStore } = await import('./use-tavla-store');
  useTavlaStore.getState().resetTavla();
}

async function syncRadioSnapshot(state: RadioSyncState): Promise<void> {
  const { useRadioStore } = await import('./use-radio-store');
  useRadioStore.getState().applyServerRadioSync(state);
}

async function initSoloRadioClient(): Promise<void> {
  const { useRadioStore } = await import('./use-radio-store');
  await useRadioStore.getState().initSoloRadio();
}

async function stopRadioClient(): Promise<void> {
  const { useRadioStore } = await import('./use-radio-store');
  useRadioStore.getState().stopAndResetRadio();
}

async function setOkeyTurnOverdue(seat: PlayerSeatIndex, playerName: string): Promise<void> {
  const { useOkeyStore } = await import('./use-okey-store');
  useOkeyStore.getState().setTurnOverdue({ seat, playerName });
}

function attachSocketListeners(
  socket: TypedKafeSocket,
  get: () => MultiplayerStoreState,
  set: (partial: Partial<MultiplayerStoreState>) => void
): void {
  if (boundListenersSocket === socket) return;
  detachBoundSocketListeners();
  boundListenersSocket = socket;

  socket.on('connect', () => {
    set({ connectionStatus: 'connected', connectionError: null });
  });

  socket.on('disconnect', () => {
    if (get().playMode === 'multiplayer') {
      set({ connectionStatus: 'reconnecting' });
    }
  });

  boundOnReconnectAttempt = () => {
    if (get().playMode === 'multiplayer') {
      set({ connectionStatus: 'reconnecting' });
    }
  };
  socket.io.on('reconnect_attempt', boundOnReconnectAttempt);

  boundOnReconnect = () => {
    const saved = loadRoomSession();
    const { playMode, roomCode } = get();
    if (playMode === 'multiplayer' && saved && saved.roomCode === roomCode) {
      socket.emit(
        'room:join',
        {
          roomCode: saved.roomCode,
          playerName: saved.playerName,
          reconnectToken: saved.reconnectToken,
        },
        (ack: RoomJoinAck) => {
          if (ack.ok) {
            shouldAutoSnapSeatOnJoin = true;
            applyJoinAck(ack, set);
          } else {
            useCafeStore.getState().showToast(ack.error || 'Oda oturumu sona erdi.');
            get().leaveToMenu();
          }
        }
      );
    }
  };
  socket.io.on('reconnect', boundOnReconnect);

  socket.on('room:state', (room) => {
    const localPlayerId = get().localPlayerId;
    set({ room, turnDeadlineMs: room.turnDeadlineMs });

    const cafe = useCafeStore.getState();
    if (cafe.doorOpen !== room.doorOpen) {
      useCafeStore.setState({ doorOpen: room.doorOpen });
      soundManager.play('door_creak', ENTRANCE_DOOR.hingePosition, 0.85);
    }

    if (room.env) {
      useSocialStore.getState().applyServerEnv(room.env, localPlayerId);
    }
    if (room.props) {
      useSocialStore.getState().applyServerProps(room.props, localPlayerId);
    }

    if (localPlayerId) {
      spatialVoiceManager.syncPeers(room.players, localPlayerId);

      const me = room.players.find((p) => p.playerId === localPlayerId);
      if (me) {
        const curHeld = useSocialStore.getState().localHeldItem;
        if (curHeld?.kind !== me.heldItem?.kind && me.heldItem?.kind === 'firewood') {
          useSocialStore.setState({ localHeldItem: me.heldItem });
        } else if (curHeld?.kind === 'firewood' && me.heldItem === null) {
          useSocialStore.setState({ localHeldItem: null });
        }
        if (
          me.isPhysicallySeated &&
          me.seatIndex !== null &&
          (shouldAutoSnapSeatOnJoin ||
            (cafe.posture === 'STANDING' && cafe.activeSeatIndex === null))
        ) {
          shouldAutoSnapSeatOnJoin = false;
          if (cafe.posture !== 'SEATED' || cafe.activeSeatIndex !== me.seatIndex) {
            cafe.startSitTransition(me.seatIndex);
          }
        } else {
          shouldAutoSnapSeatOnJoin = false;
        }
      }
    }
  });

  socket.on('world:poses_snapshot', (payload: { serverTimeMs: number; poses: RemotePoseEntry[] }) => {
    pushRemotePosesSnapshot(payload.serverTimeMs, payload.poses);
  });

  socket.on('okey:snapshot', (payload) => {
    set({ turnDeadlineMs: payload.turnDeadlineMs });
    void syncOkeySnapshot(payload.state, payload.actionLog);
  });

  socket.on('okey:dice_rolled', (payload) => {
    void triggerOkeyDiceVisual(payload.rolledByName);
  });

  socket.on('okey:penalty_notice', (payload) => {
    useCafeStore.getState().showToast(payload.message);
  });

  socket.on('okey:turn_warning', (payload) => {
    soundManager.play('turn_warning', undefined, 0.95);
    void setOkeyTurnOverdue(payload.seat, payload.playerName);
    const meSeat = get().room?.players.find((p) => p.playerId === get().localPlayerId)?.seatIndex;
    useCafeStore
      .getState()
      .showToast(
        meSeat === payload.seat
          ? '⏰ Sıra sende! Lütfen hamleni yap.'
          : `⏰ ${payload.playerName} oynaması bekleniyor!`
      );
  });

  socket.on('rtc:voice_state', (payload) => {
    useVoiceStore.getState().setPeerVoiceState(payload.playerId, {
      speaking: payload.speaking,
      muted: payload.muted,
    });
  });

  // Faz 5 & Kahvehane Çevre/Sosyal Etkileşim Olayları
  socket.on('props:state', (props) => {
    useSocialStore.getState().applyServerProps(props, get().localPlayerId);
  });

  socket.on('env:state', (env) => {
    useSocialStore.getState().applyServerEnv(env, get().localPlayerId);
  });

  socket.on('env:effect', (payload) => {
    useSocialStore.getState().handleServerEnvEffect(payload, get().localPlayerId);
  });

  socket.on('tea:poured', (payload) => {
    useSocialStore.getState().handleServerTeaPoured(payload, get().localPlayerId);
  });

  socket.on('tea:sipped', (payload) => {
    useSocialStore.getState().handleServerTeaSipped(payload, get().localPlayerId);
  });

  socket.on('tea:offered', (payload) => {
    useSocialStore.getState().handleServerTeaOffered(payload);
  });

  socket.on('tea:waiter_served', (payload) => {
    useSocialStore.getState().handleServerWaiterServed(payload, get().localPlayerId);
  });

  socket.on('social:slapped', (payload) => {
    useSocialStore.getState().handleServerSlapped(payload, get().localPlayerId);
  });

  socket.on('social:emoted', (payload) => {
    useSocialStore.getState().handleServerEmoted(payload, get().localPlayerId);
  });

  socket.on('chat:message', (payload) => {
    useChatStore.getState().receiveMessage(payload);
  });

  socket.on('tavla:state', (payload) => {
    void syncTavlaSnapshot(payload);
  });

  socket.on('radio:sync', (payload) => {
    void syncRadioSnapshot(payload);
  });
}

function applyJoinAck(
  ack: Extract<RoomJoinAck, { ok: true }>,
  set: (partial: Partial<MultiplayerStoreState>) => void
): void {
  const serverUrl = resolveServerConfig().url ?? '';
  const me = ack.room.players.find((p) => p.playerId === ack.playerId);
  const displayName = me?.displayName ?? 'Oyuncu';

  const session: StoredRoomSession = {
    roomCode: ack.roomCode,
    playerName: displayName,
    reconnectToken: ack.reconnectToken,
    playerId: ack.playerId,
    serverUrl,
  };
  saveRoomSession(session);

  set({
    playMode: 'multiplayer',
    connectionStatus: 'connected',
    connectionError: null,
    roomCode: ack.roomCode,
    localPlayerId: ack.playerId,
    localPlayerName: displayName,
    room: ack.room,
    turnDeadlineMs: ack.room.turnDeadlineMs,
    savedSession: session,
    isBusy: false,
  });

  const socket = getActiveSocket();
  if (socket) {
    spatialVoiceManager.bindSocket(socket, ack.playerId);
    spatialVoiceManager.syncPeers(ack.room.players, ack.playerId);
  }

  useCafeStore.setState({ doorOpen: ack.room.doorOpen });
  if (ack.room.env) {
    useSocialStore.getState().applyServerEnv(ack.room.env, ack.playerId);
  }
  if (ack.room.props) {
    useSocialStore.getState().applyServerProps(ack.room.props, ack.playerId);
  }
  if (ack.room.radio) {
    void syncRadioSnapshot(ack.room.radio);
  }
  radioAudioEngine.unlockAndResume();
  useCafeStore.getState().enterCafe();

  if (me?.isPhysicallySeated && me.seatIndex !== null) {
    useCafeStore.getState().startSitTransition(me.seatIndex);
  }

  if (ack.gameState) {
    void syncOkeySnapshot(ack.gameState);
  } else {
    void resetOkeyClient();
  }
}

export const useMultiplayerStore = create<MultiplayerStoreState>((set, get) => ({
  playMode: 'menu',
  connectionStatus: 'idle',
  connectionError: null,
  roomCode: null,
  localPlayerId: null,
  localPlayerName: 'Misafir',
  room: null,
  turnDeadlineMs: null,
  savedSession: null,
  isBusy: false,

  setLocalPlayerName: (localPlayerName) => set({ localPlayerName }),

  refreshSavedSession: () => set({ savedSession: loadRoomSession() }),

  startSoloMode: (playerName) => {
    const cleanName = playerName.trim() || 'Misafir';
    spatialVoiceManager.teardown();
    soundManager.stopAmbience();
    useSocialStore.getState().resetSocialState();
    clearRemotePoses();
    detachBoundSocketListeners();
    disconnectActiveSocket();

    set({
      playMode: 'solo',
      connectionStatus: 'idle',
      connectionError: null,
      roomCode: null,
      localPlayerId: 'local_solo_player',
      localPlayerName: cleanName,
      room: null,
      turnDeadlineMs: null,
      isBusy: false,
    });

    useCafeStore.setState({
      posture: 'STANDING',
      activeTable: 'none',
      activeSeatIndex: null,
      activeTavlaSeat: null,
      chatInputFocused: false,
      doorOpen: false,
      hoveredPrompt: null,
    });
    useSocialStore.getState().resetSocialState();
    useChatStore.getState().resetChat();
    useCafeStore.getState().enterCafe();
    void resetOkeyClient();
    void resetTavlaClient();
    void initSoloRadioClient();
  },

  createRoom: async (playerName) => {
    const cleanName = playerName.trim() || 'Misafir';
    const resolved = resolveServerConfig();
    if (!resolved.url) {
      set({
        connectionStatus: 'error',
        connectionError: 'Sunucu adresi yapılandırılmamış. Sağ üstteki ayarlardan sunucu ekleyin.',
      });
      return false;
    }

    set({ isBusy: true, connectionStatus: 'connecting', connectionError: null });
    const socket = getOrCreateSocket(resolved.url);
    if (!socket) {
      set({ isBusy: false, connectionStatus: 'error', connectionError: 'Soket başlatılamadı.' });
      return false;
    }

    attachSocketListeners(socket, get, set);
    clearRemotePoses();

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const sendCreate = () => {
        if (settled) return;
        socket.emit('room:create', { playerName: cleanName }, (ack) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          if (!ack.ok) {
            set({ isBusy: false, connectionStatus: 'error', connectionError: ack.error });
            resolve(false);
            return;
          }
          shouldAutoSnapSeatOnJoin = false;
          applyJoinAck(ack, set);
          resolve(true);
        });
      };

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.off('connect', sendCreate);
        set({
          isBusy: false,
          connectionStatus: 'error',
          connectionError: 'Sunucuya bağlanılamadı (zaman aşımı).',
        });
        resolve(false);
      }, 6500);

      if (socket.connected) {
        sendCreate();
      } else {
        socket.once('connect', sendCreate);
      }
    });
  },

  joinRoom: async (roomCodeInput, playerName, reconnectToken, overrideServerUrl) => {
    const cleanCode = roomCodeInput.trim().toUpperCase();
    const cleanName = playerName.trim() || 'Misafir';
    if (cleanCode.length !== 6) {
      set({ connectionError: 'Oda kodu 6 karakter olmalıdır.' });
      return false;
    }

    const resolved = resolveServerConfig();
    const targetUrl = overrideServerUrl?.trim() || resolved.url;
    if (!targetUrl) {
      set({
        connectionStatus: 'error',
        connectionError: 'Sunucu adresi yapılandırılmamış.',
      });
      return false;
    }

    set({ isBusy: true, connectionStatus: 'connecting', connectionError: null });
    const socket = getOrCreateSocket(targetUrl);
    if (!socket) {
      set({ isBusy: false, connectionStatus: 'error', connectionError: 'Soket başlatılamadı.' });
      return false;
    }

    attachSocketListeners(socket, get, set);
    clearRemotePoses();

    // Aynı oda kodu için kayıtlı reconnectToken varsa otomatik kullan
    const stored = loadRoomSession();
    const effectiveToken =
      reconnectToken ?? (stored && stored.roomCode === cleanCode ? stored.reconnectToken : undefined);

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const sendJoin = () => {
        if (settled) return;
        socket.emit(
          'room:join',
          {
            roomCode: cleanCode,
            playerName: cleanName,
            reconnectToken: effectiveToken,
          },
          (ack) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            if (!ack.ok) {
              set({ isBusy: false, connectionStatus: 'error', connectionError: ack.error });
              resolve(false);
              return;
            }
            shouldAutoSnapSeatOnJoin = true;
            applyJoinAck(ack, set);
            resolve(true);
          }
        );
      };

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.off('connect', sendJoin);
        set({
          isBusy: false,
          connectionStatus: 'error',
          connectionError: 'Sunucuya bağlanılamadı (zaman aşımı).',
        });
        resolve(false);
      }, 6500);

      if (socket.connected) {
        sendJoin();
      } else {
        socket.once('connect', sendJoin);
      }
    });
  },

  reconnectSavedSession: async () => {
    const saved = loadRoomSession();
    if (!saved) return false;
    return get().joinRoom(saved.roomCode, saved.playerName, saved.reconnectToken, saved.serverUrl);
  },

  leaveToMenu: () => {
    const socket = getActiveSocket();
    if (socket && socket.connected && get().playMode === 'multiplayer') {
      socket.emit('room:leave', () => {});
    }

    spatialVoiceManager.teardown();
    soundManager.stopAmbience();
    useSocialStore.getState().resetSocialState();
    clearRemotePoses();
    clearRoomSession();
    detachBoundSocketListeners();
    disconnectActiveSocket();

    set({
      playMode: 'menu',
      connectionStatus: 'idle',
      connectionError: null,
      roomCode: null,
      localPlayerId: null,
      room: null,
      turnDeadlineMs: null,
      savedSession: null,
      isBusy: false,
    });

    if (typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock();
    }

    useCafeStore.setState({
      hasEnteredCafe: false,
      isPaused: false,
      isPointerLocked: false,
      posture: 'STANDING',
      activeTable: 'none',
      activeSeatIndex: null,
      activeTavlaSeat: null,
      chatInputFocused: false,
      doorOpen: false,
      hoveredPrompt: null,
    });
    useChatStore.getState().resetChat();
    void resetOkeyClient();
    void resetTavlaClient();
    void stopRadioClient();
  },

  requestSit: async (seatIndex) => {
    if (get().playMode !== 'multiplayer') return true;
    const socket = getActiveSocket();
    if (!socket || !socket.connected) {
      useCafeStore.getState().showToast('Sunucu bağlantısı yok.');
      return false;
    }

    return new Promise<boolean>((resolve) => {
      socket.emit('world:sit', { seatIndex }, (ack) => {
        if (!ack.ok) {
          useCafeStore.getState().showToast(ack.error);
          resolve(false);
          return;
        }
        useCafeStore.getState().startSitTransition(seatIndex);
        resolve(true);
      });
    });
  },

  requestStand: async () => {
    if (get().playMode !== 'multiplayer') return;
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;

    await new Promise<void>((resolve) => {
      socket.emit('world:stand', () => resolve());
    });
  },

  requestToggleDoor: () => {
    if (get().playMode !== 'multiplayer') {
      useCafeStore.getState().toggleDoor();
      soundManager.play('door_creak', ENTRANCE_DOOR.hingePosition, 0.85);
      return;
    }
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;
    socket.emit('world:toggle_door', (ack) => {
      if (!ack.ok) {
        useCafeStore.getState().showToast(ack.error);
      }
    });
  },

  requestStartWithBots: async () => {
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;

    await new Promise<void>((resolve) => {
      socket.emit('room:start_with_bots', (ack) => {
        if (!ack.ok) {
          useCafeStore.getState().showToast(ack.error);
        }
        resolve();
      });
    });
  },

  emitPose: (pose) => {
    if (get().playMode !== 'multiplayer') return;
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;
    socket.volatile.emit('world:pose', pose);
  },

  emitRollDice: () => {
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;
    socket.emit('okey:roll_dice', (ack) => {
      if (!ack.ok) {
        useCafeStore.getState().showToast(ack.error);
      }
    });
  },

  emitOkeyAction: (action) => {
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;
    socket.emit('okey:action', action as ClientOkeyActionPayload, (ack) => {
      if (!ack.ok) {
        useCafeStore.getState().showToast(ack.error);
      }
    });
  },

  emitNextRound: () => {
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;
    socket.emit('okey:next_round', (ack) => {
      if (!ack.ok) {
        useCafeStore.getState().showToast(ack.error);
      }
    });
  },

  emitNewMatch: () => {
    const socket = getActiveSocket();
    if (!socket || !socket.connected) return;
    socket.emit('okey:new_match', (ack) => {
      if (!ack.ok) {
        useCafeStore.getState().showToast(ack.error);
      }
    });
  },
}));

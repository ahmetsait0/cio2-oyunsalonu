import { create } from 'zustand';
import {
  applyTavlaMove,
  chooseTavlaAiMove,
  createInitialTavlaState,
  getLegalTavlaMoves,
  rollTavlaDice,
  TAVLA_TABLE_POS,
  type TavlaColor,
  type TavlaGameState,
  type TavlaMove,
  type TavlaPublicState,
} from '@kafe101/shared';
import { getActiveSocket } from '@/lib/socket-client';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from './use-cafe-store';
import { useMultiplayerStore } from './use-multiplayer-store';

interface TavlaStoreState {
  tavlaState: TavlaPublicState | null;
  soloState: TavlaGameState | null;
  localSeat: 0 | 1 | null;
  selectedFrom: number | 'bar' | null;

  applyServerTavlaState: (state: TavlaPublicState | null) => void;
  resetTavla: () => void;
  sitAtTavla: (seatIndex: 0 | 1) => void;
  standFromTavla: () => void;
  startVsBot: () => void;
  rollDice: () => void;
  selectPoint: (from: number | 'bar' | null) => void;
  makeMove: (move: TavlaMove) => void;
  startNewGame: () => void;
}

let soloAiTimer: ReturnType<typeof setTimeout> | null = null;

function toSoloPublic(state: TavlaGameState, seat: 0 | 1): TavlaPublicState {
  return {
    ...state,
    seats: {
      white: seat === 0 ? 'local_solo' : null,
      black: seat === 1 ? 'local_solo' : null,
    },
    seatNames: {
      white: seat === 0 ? state.whiteName : null,
      black: seat === 1 ? state.blackName : null,
    },
    legalMoves: getLegalTavlaMoves(state),
  };
}

export const useTavlaStore = create<TavlaStoreState>((set, get) => {
  const clearSoloAi = () => {
    if (soloAiTimer) {
      clearTimeout(soloAiTimer);
      soloAiTimer = null;
    }
  };

  const scheduleSoloAiIfNeeded = () => {
    clearSoloAi();
    const { soloState, localSeat } = get();
    if (!soloState || localSeat === null) return;
    if (soloState.phase === 'GAME_END' || soloState.phase === 'WAITING') return;

    const myColor: TavlaColor = localSeat === 0 ? 'white' : 'black';
    if (soloState.turn === myColor) return;

    soloAiTimer = setTimeout(() => {
      soloAiTimer = null;
      const cur = get().soloState;
      const seat = get().localSeat;
      if (!cur || seat === null) return;
      const humanColor: TavlaColor = seat === 0 ? 'white' : 'black';
      if (cur.turn === humanColor) return;

      if (cur.phase === 'ROLLING') {
        const rolled = rollTavlaDice(cur);
        soundManager.play('dice_roll', [TAVLA_TABLE_POS[0], 0.85, TAVLA_TABLE_POS[2]], 0.75);
        set({
          soloState: rolled,
          tavlaState: toSoloPublic(rolled, seat),
          selectedFrom: null,
        });
        scheduleSoloAiIfNeeded();
        return;
      }

      if (cur.phase === 'MOVING') {
        const aiMove = chooseTavlaAiMove(cur);
        if (aiMove) {
          const res = applyTavlaMove(cur, aiMove);
          if (res.ok) {
            soundManager.play('tavla_move', [TAVLA_TABLE_POS[0], 0.82, TAVLA_TABLE_POS[2]], 0.75);
            set({
              soloState: res.state,
              tavlaState: toSoloPublic(res.state, seat),
              selectedFrom: null,
            });
            scheduleSoloAiIfNeeded();
          }
        }
      }
    }, 680);
  };

  return {
    tavlaState: null,
    soloState: null,
    localSeat: null,
    selectedFrom: null,

    applyServerTavlaState: (tavlaState) => {
      const localId = useMultiplayerStore.getState().localPlayerId;
      let seat: 0 | 1 | null = null;
      if (tavlaState && localId) {
        if (tavlaState.seats.white === localId) seat = 0;
        else if (tavlaState.seats.black === localId) seat = 1;
      }
      set({ tavlaState, localSeat: seat, selectedFrom: null });
    },

    resetTavla: () => {
      clearSoloAi();
      set({ tavlaState: null, soloState: null, localSeat: null, selectedFrom: null });
    },

    sitAtTavla: (seatIndex) => {
      const mp = useMultiplayerStore.getState();
      if (mp.playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('tavla:sit', { seatIndex }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          } else {
            useCafeStore.getState().startTavlaSitTransition(seatIndex);
          }
        });
        return;
      }

      const name = mp.localPlayerName.trim() || 'Sen';
      const whiteName = seatIndex === 0 ? name : 'Tavla Ustası Bot';
      const blackName = seatIndex === 1 ? name : 'Tavla Ustası Bot';
      const initial = createInitialTavlaState(whiteName, blackName, true);
      set({
        localSeat: seatIndex,
        soloState: initial,
        tavlaState: toSoloPublic(initial, seatIndex),
        selectedFrom: null,
      });
      useCafeStore.getState().startTavlaSitTransition(seatIndex);
      scheduleSoloAiIfNeeded();
    },

    standFromTavla: () => {
      clearSoloAi();
      const mp = useMultiplayerStore.getState();
      if (mp.playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (socket?.connected) {
          socket.emit('tavla:stand');
        }
      }
      set({ selectedFrom: null });
      useCafeStore.getState().startStandTransition();
    },

    startVsBot: () => {
      if (useMultiplayerStore.getState().playMode !== 'multiplayer') return;
      const socket = getActiveSocket();
      if (!socket?.connected) return;
      socket.emit('tavla:start_vs_bot', (ack) => {
        if (!ack.ok) useCafeStore.getState().showToast(ack.error);
      });
    },

    rollDice: () => {
      const mp = useMultiplayerStore.getState();
      if (mp.playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket?.connected) return;
        socket.emit('tavla:roll_dice', (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          } else {
            soundManager.play('dice_roll', [TAVLA_TABLE_POS[0], 0.85, TAVLA_TABLE_POS[2]], 0.8);
          }
        });
        return;
      }

      const { soloState, localSeat } = get();
      if (!soloState || localSeat === null) return;
      const rolled = rollTavlaDice(soloState);
      soundManager.play('dice_roll', [TAVLA_TABLE_POS[0], 0.85, TAVLA_TABLE_POS[2]], 0.8);
      set({
        soloState: rolled,
        tavlaState: toSoloPublic(rolled, localSeat),
        selectedFrom: null,
      });
      scheduleSoloAiIfNeeded();
    },

    selectPoint: (from) => set({ selectedFrom: from }),

    makeMove: (move) => {
      const mp = useMultiplayerStore.getState();
      if (mp.playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket?.connected) return;
        socket.emit('tavla:move', move, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          } else {
            soundManager.play('tavla_move', [TAVLA_TABLE_POS[0], 0.82, TAVLA_TABLE_POS[2]], 0.85);
            set({ selectedFrom: null });
          }
        });
        return;
      }

      const { soloState, localSeat } = get();
      if (!soloState || localSeat === null) return;
      const res = applyTavlaMove(soloState, move);
      if (!res.ok) {
        useCafeStore.getState().showToast(res.error);
        return;
      }
      soundManager.play('tavla_move', [TAVLA_TABLE_POS[0], 0.82, TAVLA_TABLE_POS[2]], 0.85);
      set({
        soloState: res.state,
        tavlaState: toSoloPublic(res.state, localSeat),
        selectedFrom: null,
      });
      scheduleSoloAiIfNeeded();
    },

    startNewGame: () => {
      const mp = useMultiplayerStore.getState();
      if (mp.playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket?.connected) return;
        socket.emit('tavla:new_game', (ack) => {
          if (!ack.ok) useCafeStore.getState().showToast(ack.error);
        });
        return;
      }

      const { soloState, localSeat } = get();
      if (localSeat === null) return;
      const name = mp.localPlayerName.trim() || 'Sen';
      const next = createInitialTavlaState(
        localSeat === 0 ? name : 'Tavla Ustası Bot',
        localSeat === 1 ? name : 'Tavla Ustası Bot',
        true,
        soloState?.score ?? { white: 0, black: 0 }
      );
      set({
        soloState: next,
        tavlaState: toSoloPublic(next, localSeat),
        selectedFrom: null,
      });
      scheduleSoloAiIfNeeded();
    },
  };
});

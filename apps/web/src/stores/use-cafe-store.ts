import { create } from 'zustand';
import type { PlayerSeatIndex } from '@kafe101/okey-engine';
import type { PlayerPosture } from '@kafe101/shared';
import type { InteractionPrompt } from '@/interaction/types';

export interface ToastNotice {
  id: number;
  text: string;
}

interface CafeStoreState {
  hasEnteredCafe: boolean;
  isPaused: boolean;
  isPointerLocked: boolean;
  posture: PlayerPosture;
  activeSeatIndex: PlayerSeatIndex | null;
  doorOpen: boolean;
  scorepadOpen: boolean;
  hoveredPrompt: InteractionPrompt | null;
  toast: ToastNotice | null;

  enterCafe: () => void;
  setPaused: (paused: boolean) => void;
  pauseFromPointerUnlock: () => void;
  togglePauseFromEscape: () => void;
  setPointerLocked: (locked: boolean) => void;
  setScorepadOpen: (open: boolean) => void;
  toggleScorepad: () => void;
  startSitTransition: (seatIndex: PlayerSeatIndex) => void;
  finishSitTransition: () => void;
  startStandTransition: () => void;
  finishStandTransition: () => void;
  toggleDoor: () => void;
  setHoveredPrompt: (prompt: InteractionPrompt | null) => void;
  showToast: (text: string) => void;
}

let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let lastUnlockPauseAtMs = 0;

export const useCafeStore = create<CafeStoreState>((set, get) => ({
  hasEnteredCafe: false,
  isPaused: true,
  isPointerLocked: false,
  posture: 'STANDING',
  activeSeatIndex: null,
  doorOpen: false,
  scorepadOpen: false,
  hoveredPrompt: null,
  toast: null,

  enterCafe: () => set({ hasEnteredCafe: true, isPaused: false, scorepadOpen: false }),

  setPaused: (paused) =>
    set((s) => ({
      isPaused: paused,
      scorepadOpen: paused ? false : s.scorepadOpen,
    })),

  pauseFromPointerUnlock: () => {
    lastUnlockPauseAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    set({ isPaused: true, scorepadOpen: false });
  },

  togglePauseFromEscape: () => {
    const { hasEnteredCafe, isPaused, scorepadOpen } = get();
    if (!hasEnteredCafe) return;

    if (scorepadOpen) {
      set({ scorepadOpen: false });
      return;
    }

    if (!isPaused) {
      set({ isPaused: true });
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        document.exitPointerLock();
      }
      return;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastUnlockPauseAtMs > 300) {
      set({ isPaused: false });
    }
  },

  setPointerLocked: (locked) => set({ isPointerLocked: locked }),

  setScorepadOpen: (scorepadOpen) => set({ scorepadOpen }),

  toggleScorepad: () => set((s) => ({ scorepadOpen: !s.scorepadOpen })),

  startSitTransition: (seatIndex) => {
    const current = get().posture;
    if (current !== 'STANDING') return;
    set({
      posture: 'TRANSITIONING_TO_SEAT',
      activeSeatIndex: seatIndex,
      hoveredPrompt: null,
      isPaused: false,
    });
  },

  finishSitTransition: () => {
    if (get().posture !== 'TRANSITIONING_TO_SEAT') return;
    set({ posture: 'SEATED' });
  },

  startStandTransition: () => {
    if (get().posture !== 'SEATED') return;
    set({
      posture: 'TRANSITIONING_TO_STAND',
      hoveredPrompt: null,
    });
  },

  finishStandTransition: () => {
    if (get().posture !== 'TRANSITIONING_TO_STAND') return;
    set({
      posture: 'STANDING',
      activeSeatIndex: null,
    });
  },

  toggleDoor: () =>
    set((state) => ({
      doorOpen: !state.doorOpen,
    })),

  setHoveredPrompt: (prompt) => {
    const prev = get().hoveredPrompt;
    if (
      prev?.targetId === prompt?.targetId &&
      prev?.primaryKey === prompt?.primaryKey &&
      prev?.primaryLabel === prompt?.primaryLabel &&
      prev?.secondaryKey === prompt?.secondaryKey &&
      prev?.secondaryLabel === prompt?.secondaryLabel &&
      prev?.subtitle === prompt?.subtitle &&
      prev?.disabledReason === prompt?.disabledReason
    ) {
      return;
    }
    set({ hoveredPrompt: prompt });
  },

  showToast: (text) => {
    toastSeq += 1;
    const id = toastSeq;
    set({ toast: { id, text } });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 2600);
  },
}));

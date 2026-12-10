import { create } from 'zustand';

export type MicPermissionState = 'idle' | 'granted' | 'denied' | 'unavailable';

export interface PeerVoiceState {
  speaking: boolean;
  muted: boolean;
}

interface VoiceStoreState {
  micEnabled: boolean;
  pttActive: boolean;
  isSpeaking: boolean;
  micPermission: MicPermissionState;
  peerVoiceStates: Record<string, PeerVoiceState>;

  setMicEnabled: (enabled: boolean) => void;
  setPttActive: (active: boolean) => void;
  setIsSpeaking: (speaking: boolean) => void;
  setMicPermission: (perm: MicPermissionState) => void;
  setPeerVoiceState: (playerId: string, state: PeerVoiceState) => void;
  resetVoiceState: () => void;
}

export const useVoiceStore = create<VoiceStoreState>((set) => ({
  micEnabled: false,
  pttActive: false,
  isSpeaking: false,
  micPermission: 'idle',
  peerVoiceStates: {},

  setMicEnabled: (micEnabled) => set({ micEnabled }),
  setPttActive: (pttActive) => set({ pttActive }),
  setIsSpeaking: (isSpeaking) => set({ isSpeaking }),
  setMicPermission: (micPermission) => set({ micPermission }),
  setPeerVoiceState: (playerId, state) =>
    set((prev) => ({
      peerVoiceStates: {
        ...prev.peerVoiceStates,
        [playerId]: state,
      },
    })),
  resetVoiceState: () =>
    set({
      micEnabled: false,
      pttActive: false,
      isSpeaking: false,
      peerVoiceStates: {},
    }),
}));

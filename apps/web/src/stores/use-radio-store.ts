import { create } from 'zustand';
import {
  CAFE_PROPS,
  FALLBACK_RADIO_TRACKS,
  shuffleTracksNoImmediateRepeat,
  type RadioManifestFile,
  type RadioSyncState,
  type RadioTrack,
} from '@kafe101/shared';
import { radioAudioEngine } from '@/lib/radio-audio';
import { getActiveSocket } from '@/lib/socket-client';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from './use-cafe-store';
import type { PlayMode } from './use-multiplayer-store';

interface RadioStoreState {
  radioState: RadioSyncState;
  nowPlayingBanner: { title: string; seq: number } | null;
  knobTurnNonce: number;
  powerClickNonce: number;

  initSoloRadio: () => Promise<void>;
  applyServerRadioSync: (state: RadioSyncState) => void;
  toggleRadio: (playMode: PlayMode) => void;
  nextRadioTrack: (playMode: PlayMode) => void;
  stopAndResetRadio: () => void;
}

const DEFAULT_TRACK = FALLBACK_RADIO_TRACKS[0]!;

function createDefaultRadioState(): RadioSyncState {
  return {
    isPlaying: true,
    currentTrackId: DEFAULT_TRACK.id,
    currentTrackTitle: DEFAULT_TRACK.title,
    currentTrackUrl: DEFAULT_TRACK.url,
    trackDuration: DEFAULT_TRACK.durationSec,
    trackStartedAt: Date.now(),
    isFallback: true,
    serverTimeMs: Date.now(),
    changeSeq: 0,
    changeReason: 'init',
  };
}

let bannerTimer: ReturnType<typeof setTimeout> | null = null;
let soloAdvanceTimer: ReturnType<typeof setTimeout> | null = null;
let soloCatalog: RadioTrack[] = [...FALLBACK_RADIO_TRACKS];
let soloQueue: RadioTrack[] = shuffleTracksNoImmediateRepeat(soloCatalog);
let soloQueueIndex = 0;
let soloPausedOffsetSec = 0;
let soloActionThrottleMs = 0;

function clearSoloTimers(): void {
  if (soloAdvanceTimer) {
    clearTimeout(soloAdvanceTimer);
    soloAdvanceTimer = null;
  }
}

function clearBannerTimer(): void {
  if (bannerTimer) {
    clearTimeout(bannerTimer);
    bannerTimer = null;
  }
}

function scheduleSoloAutoAdvance(
  durationSec: number,
  startedAt: number,
  onAdvance: () => void
): void {
  clearSoloTimers();
  const remainingMs = Math.max(50, Math.round(durationSec * 1000) - Math.max(0, Date.now() - startedAt));
  soloAdvanceTimer = setTimeout(onAdvance, remainingMs);
}

export const useRadioStore = create<RadioStoreState>((set, get) => {
  const commitSyncState = (next: RadioSyncState) => {
    const prev = get().radioState;
    const isTrackChanged = prev.currentTrackId !== next.currentTrackId;
    const turnedOn = !prev.isPlaying && next.isPlaying;
    const isToggle = next.changeReason === 'toggle' && next.changeSeq !== prev.changeSeq;
    const isSkip = next.changeReason === 'skip' && next.changeSeq !== prev.changeSeq;

    if (isToggle) {
      soundManager.play('radio_click', CAFE_PROPS.vintageRadio, 0.9);
    } else if (isSkip) {
      soundManager.play('radio_static', CAFE_PROPS.vintageRadio, 0.78);
    }

    radioAudioEngine.applySyncState(next);

    let nextBanner = get().nowPlayingBanner;
    if (next.isPlaying && (isTrackChanged || turnedOn || prev.changeSeq === 0)) {
      clearBannerTimer();
      nextBanner = { title: next.currentTrackTitle, seq: next.changeSeq || Date.now() };
      bannerTimer = setTimeout(() => {
        set({ nowPlayingBanner: null });
      }, 3000);
    } else if (!next.isPlaying) {
      clearBannerTimer();
      nextBanner = null;
    }

    set((cur) => ({
      radioState: next,
      nowPlayingBanner: nextBanner,
      powerClickNonce: isToggle ? cur.powerClickNonce + 1 : cur.powerClickNonce,
      knobTurnNonce: isSkip || isTrackChanged ? cur.knobTurnNonce + 1 : cur.knobTurnNonce,
    }));
  };

  const advanceSoloTrack = (reason: 'auto_next' | 'skip' | 'toggle') => {
    const prevTrack = soloQueue[soloQueueIndex] ?? soloCatalog[0] ?? DEFAULT_TRACK;
    if (soloQueueIndex + 1 < soloQueue.length) {
      soloQueueIndex += 1;
    } else {
      soloQueue = shuffleTracksNoImmediateRepeat(soloCatalog, prevTrack.id);
      soloQueueIndex = 0;
    }

    const nextTrack = soloQueue[soloQueueIndex] ?? DEFAULT_TRACK;
    const now = Date.now();
    soloPausedOffsetSec = 0;

    const nextState: RadioSyncState = {
      isPlaying: true,
      currentTrackId: nextTrack.id,
      currentTrackTitle: nextTrack.title,
      currentTrackUrl: nextTrack.url,
      trackDuration: nextTrack.durationSec,
      trackStartedAt: now,
      isFallback: Boolean(nextTrack.isFallback || !nextTrack.url),
      serverTimeMs: now,
      changeSeq: get().radioState.changeSeq + 1,
      changeReason: reason,
    };

    scheduleSoloAutoAdvance(nextTrack.durationSec, now, () => advanceSoloTrack('auto_next'));
    commitSyncState(nextState);
  };

  return {
    radioState: createDefaultRadioState(),
    nowPlayingBanner: null,
    knobTurnNonce: 0,
    powerClickNonce: 0,

    initSoloRadio: async () => {
      clearSoloTimers();
      let loadedTracks: RadioTrack[] = [...FALLBACK_RADIO_TRACKS];
      if (typeof window !== 'undefined') {
        try {
          const res = await fetch('/audio/radio/tracks.json', { cache: 'no-store' });
          if (res.ok) {
            const manifest = (await res.json()) as Partial<RadioManifestFile>;
            if (Array.isArray(manifest.tracks) && manifest.tracks.length > 0) {
              loadedTracks = manifest.tracks;
            }
          }
        } catch {
          // tracks.json yoksa sessizce fallback kullan
        }
      }

      soloCatalog = loadedTracks;
      soloQueue = shuffleTracksNoImmediateRepeat(soloCatalog);
      soloQueueIndex = 0;
      soloPausedOffsetSec = 0;

      const first = soloQueue[0] ?? DEFAULT_TRACK;
      const now = Date.now();
      const initialState: RadioSyncState = {
        isPlaying: true,
        currentTrackId: first.id,
        currentTrackTitle: first.title,
        currentTrackUrl: first.url,
        trackDuration: first.durationSec,
        trackStartedAt: now,
        isFallback: Boolean(first.isFallback || !first.url),
        serverTimeMs: now,
        changeSeq: 1,
        changeReason: 'init',
      };

      scheduleSoloAutoAdvance(first.durationSec, now, () => advanceSoloTrack('auto_next'));
      commitSyncState(initialState);
    },

    applyServerRadioSync: (state) => {
      clearSoloTimers();
      commitSyncState(state);
    },

    toggleRadio: (playMode) => {
      const nowMs = Date.now();
      if (nowMs - soloActionThrottleMs < 250) return;
      soloActionThrottleMs = nowMs;

      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) {
          useCafeStore.getState().showToast('Sunucu bağlantısı yok.');
          return;
        }
        socket.emit('radio:toggle', (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      const cur = get().radioState;
      if (cur.isPlaying) {
        clearSoloTimers();
        soloPausedOffsetSec = Math.max(
          0,
          Math.min(cur.trackDuration, (nowMs - cur.trackStartedAt) / 1000)
        );
        commitSyncState({
          ...cur,
          isPlaying: false,
          serverTimeMs: nowMs,
          trackStartedAt: nowMs - Math.round(soloPausedOffsetSec * 1000),
          changeSeq: cur.changeSeq + 1,
          changeReason: 'toggle',
        });
      } else {
        if (cur.trackDuration - soloPausedOffsetSec <= 0.4) {
          advanceSoloTrack('toggle');
          return;
        }
        const resumedStart = nowMs - Math.round(soloPausedOffsetSec * 1000);
        scheduleSoloAutoAdvance(cur.trackDuration, resumedStart, () => advanceSoloTrack('auto_next'));
        commitSyncState({
          ...cur,
          isPlaying: true,
          serverTimeMs: nowMs,
          trackStartedAt: resumedStart,
          changeSeq: cur.changeSeq + 1,
          changeReason: 'toggle',
        });
      }
    },

    nextRadioTrack: (playMode) => {
      const nowMs = Date.now();
      if (nowMs - soloActionThrottleMs < 250) return;
      soloActionThrottleMs = nowMs;

      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) {
          useCafeStore.getState().showToast('Sunucu bağlantısı yok.');
          return;
        }
        socket.emit('radio:next', (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      advanceSoloTrack('skip');
    },

    stopAndResetRadio: () => {
      clearSoloTimers();
      clearBannerTimer();
      radioAudioEngine.stop();
      set({
        radioState: createDefaultRadioState(),
        nowPlayingBanner: null,
      });
    },
  };
});

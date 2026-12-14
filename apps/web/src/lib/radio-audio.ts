import { CAFE_PROPS, type RadioSyncState } from '@kafe101/shared';
import { soundManager } from './sound-manager';

interface NostalgicPreset {
  scale: readonly number[];
  pattern: readonly number[];
  stepMs: number;
  baseGain: number;
}

// Kürdi, Nihavend, Hicaz ve Rast esintili sıcak nostaljik makam kalıpları
const FALLBACK_PRESETS: readonly NostalgicPreset[] = [
  {
    scale: [220, 233.08, 261.63, 293.66, 329.63, 349.23, 392.0, 440],
    pattern: [0, 2, 4, 3, 2, 1, 0, -1, 4, 5, 4, 3, 2, 1, 0, -1],
    stepMs: 620,
    baseGain: 0.055,
  },
  {
    scale: [196, 220, 233.08, 261.63, 293.66, 311.13, 392, 440],
    pattern: [0, 1, 2, 4, 3, 2, 1, 0, 2, 3, 4, 5, 4, 2, 1, -1],
    stepMs: 680,
    baseGain: 0.05,
  },
  {
    scale: [246.94, 261.63, 311.13, 329.63, 370.0, 392.0, 440, 493.88],
    pattern: [0, 2, 3, 4, 3, 2, 1, 0, 3, 4, 5, 4, 2, 1, 0, -1],
    stepMs: 580,
    baseGain: 0.05,
  },
  {
    scale: [196, 220, 246.94, 261.63, 293.66, 329.63, 349.23, 392],
    pattern: [0, 2, 4, 5, 4, 3, 2, 1, 0, 4, 3, 2, 1, 0, -1, -1],
    stepMs: 650,
    baseGain: 0.052,
  },
];

function hashTrackSeed(trackId: string): number {
  let h = 0;
  for (let i = 0; i < trackId.length; i += 1) {
    h = (h * 31 + trackId.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * 3D Konumsal (Web Audio PannerNode) Nostaljik Kahvehane Radyo Oynatıcısı.
 * - Sunucu `trackStartedAt` damgasına göre tam doğru saniyeden başlatır ve kaymayı önler.
 * - MP3 mevcutsa HTMLAudioElement -> MediaElementAudioSourceNode -> sıcak lambalı radyo EQ -> PannerNode zincirinden çalar.
 * - Klasör boşsa veya dosya bulunamazsa nostaljik lambalı arka plan/melodi sentezine düşer.
 */
class SpatialRadioAudioEngine {
  private panner: PannerNode | null = null;
  private busInput: BiquadFilterNode | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private currentAudioUrl: string | null = null;

  private fallbackNoiseSrc: AudioBufferSourceNode | null = null;
  private fallbackNoiseGain: GainNode | null = null;
  private fallbackMelodicTimer: ReturnType<typeof setInterval> | null = null;
  private fallbackStepIdx = 0;

  private driftTimer: ReturnType<typeof setInterval> | null = null;
  private latestState: RadioSyncState | null = null;
  private serverClockOffsetMs = 0;
  private pendingAutoplayRetry = false;
  private activeMediaFailed = false;

  private ensureAudioGraph(): { ctx: AudioContext; busInput: AudioNode } | null {
    if (typeof window === 'undefined') return null;
    const radioOut = soundManager.getRadioOutputNode();
    const ctx = soundManager.getAudioContext();
    if (!ctx || !radioOut) return null;

    if (!this.panner || !this.busInput) {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.6;
      panner.rolloffFactor = 0.85;
      panner.maxDistance = 18;

      const [rx, ry, rz] = CAFE_PROPS.vintageRadio;
      if ('positionX' in panner && panner.positionX) {
        panner.positionX.value = rx;
        panner.positionY.value = ry;
        panner.positionZ.value = rz;
      } else if (typeof panner.setPosition === 'function') {
        panner.setPosition(rx, ry, rz);
      }

      // Eski ahşap kasa sıcak lambalı radyo frekans karakteri
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 125;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6200;

      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 1100;
      presence.Q.value = 0.9;
      presence.gain.value = 2.5;

      hp.connect(lp);
      lp.connect(presence);
      presence.connect(panner);
      panner.connect(radioOut);

      this.panner = panner;
      this.busInput = hp;
    }

    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.addEventListener('error', () => {
        this.activeMediaFailed = true;
        if (this.latestState?.isPlaying) {
          this.startFallbackPlayback(this.latestState.currentTrackId);
        }
      });
      this.audioEl = el;
      this.mediaSource = ctx.createMediaElementSource(el);
      this.mediaSource.connect(this.busInput);
    }

    return { ctx, busInput: this.busInput };
  }

  private getExpectedElapsedSec(state: RadioSyncState): number {
    const duration = Math.max(0.5, state.trackDuration);
    const alignedNow = Date.now() + this.serverClockOffsetMs;
    const raw = (alignedNow - state.trackStartedAt) / 1000;
    return Math.max(0, Math.min(Math.max(0, duration - 0.15), raw));
  }

  private clearFallbackPlayback(): void {
    if (this.fallbackMelodicTimer) {
      clearInterval(this.fallbackMelodicTimer);
      this.fallbackMelodicTimer = null;
    }
    if (this.fallbackNoiseSrc) {
      try {
        this.fallbackNoiseSrc.stop();
      } catch {
        // ignore
      }
      this.fallbackNoiseSrc.disconnect();
      this.fallbackNoiseSrc = null;
    }
    if (this.fallbackNoiseGain) {
      this.fallbackNoiseGain.disconnect();
      this.fallbackNoiseGain = null;
    }
  }

  private startFallbackPlayback(trackId: string): void {
    this.clearFallbackPlayback();
    const graph = this.ensureAudioGraph();
    if (!graph) return;
    const { ctx, busInput } = graph;

    // Hafif lambalı taş plak zemin sesi
    const pink = soundManager.getPinkNoiseBuffer();
    if (pink) {
      const src = ctx.createBufferSource();
      src.buffer = pink;
      src.loop = true;

      const g = ctx.createGain();
      g.gain.value = 0.014;
      src.connect(g);
      g.connect(busInput);
      src.start();
      this.fallbackNoiseSrc = src;
      this.fallbackNoiseGain = g;
    }

    const preset = FALLBACK_PRESETS[hashTrackSeed(trackId) % FALLBACK_PRESETS.length]!;
    this.fallbackStepIdx = 0;

    const playStep = () => {
      if (!this.latestState?.isPlaying) return;
      if (ctx.state !== 'running') return;

      const noteSlot = preset.pattern[this.fallbackStepIdx % preset.pattern.length] ?? -1;
      this.fallbackStepIdx += 1;
      if (noteSlot < 0) return;

      const freq = preset.scale[noteSlot % preset.scale.length] ?? 220;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const harmonic = ctx.createOscillator();
      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(freq * 2, now);

      const noteFilter = ctx.createBiquadFilter();
      noteFilter.type = 'lowpass';
      noteFilter.frequency.setValueAtTime(1250, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(preset.baseGain, now + 0.06);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

      const harmGain = ctx.createGain();
      harmGain.gain.value = 0.25;

      osc.connect(noteFilter);
      harmonic.connect(harmGain);
      harmGain.connect(noteFilter);
      noteFilter.connect(env);
      env.connect(busInput);

      osc.start(now);
      harmonic.start(now);
      osc.stop(now + 0.9);
      harmonic.stop(now + 0.9);
    };

    playStep();
    this.fallbackMelodicTimer = setInterval(playStep, preset.stepMs);
  }

  private clearDriftCheck(): void {
    if (this.driftTimer) {
      clearInterval(this.driftTimer);
      this.driftTimer = null;
    }
  }

  private startDriftCheck(): void {
    this.clearDriftCheck();
    this.driftTimer = setInterval(() => {
      const state = this.latestState;
      const el = this.audioEl;
      if (!state || !state.isPlaying || !el || this.activeMediaFailed || !state.currentTrackUrl) {
        return;
      }
      if (el.readyState < 1 || el.paused) return;

      const expected = this.getExpectedElapsedSec(state);
      if (Math.abs(el.currentTime - expected) > 1.5) {
        try {
          el.currentTime = expected;
        } catch {
          // ignore
        }
      }
    }, 4000);
  }

  private playMp3Synchronized(state: RadioSyncState): void {
    const graph = this.ensureAudioGraph();
    if (!graph || !this.audioEl || !state.currentTrackUrl) return;

    this.clearFallbackPlayback();
    const el = this.audioEl;
    const url = state.currentTrackUrl;

    const seekAndPlay = () => {
      if (!this.latestState?.isPlaying || this.latestState.currentTrackUrl !== url) return;
      const targetSec = this.getExpectedElapsedSec(this.latestState);
      if (Number.isFinite(el.duration) && el.duration > 0) {
        try {
          el.currentTime = Math.min(targetSec, Math.max(0, el.duration - 0.15));
        } catch {
          // ignore
        }
      } else {
        try {
          el.currentTime = targetSec;
        } catch {
          // ignore
        }
      }

      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise
          .then(() => {
            this.pendingAutoplayRetry = false;
            this.startDriftCheck();
          })
          .catch(() => {
            this.pendingAutoplayRetry = true;
          });
      }
    };

    if (this.currentAudioUrl !== url) {
      this.currentAudioUrl = url;
      this.activeMediaFailed = false;
      el.src = url;
      el.load();
      el.onloadedmetadata = () => {
        el.onloadedmetadata = null;
        seekAndPlay();
      };
    } else if (el.readyState >= 1) {
      seekAndPlay();
    } else {
      el.onloadedmetadata = () => {
        el.onloadedmetadata = null;
        seekAndPlay();
      };
    }
  }

  public applySyncState(state: RadioSyncState): void {
    this.serverClockOffsetMs = state.serverTimeMs - Date.now();
    this.latestState = state;
    this.activeMediaFailed = false;

    if (!state.isPlaying) {
      this.stopPlaybackOnly();
      return;
    }

    const graph = this.ensureAudioGraph();
    if (!graph) {
      this.pendingAutoplayRetry = true;
      return;
    }

    if (graph.ctx.state === 'suspended') {
      this.pendingAutoplayRetry = true;
      void graph.ctx
        .resume()
        .then(() => {
          if (this.latestState?.isPlaying) {
            this.applySyncState(this.latestState);
          }
        })
        .catch(() => {});
    }

    if (!state.isFallback && state.currentTrackUrl) {
      this.playMp3Synchronized(state);
    } else {
      this.pauseAudioElementOnly();
      this.startFallbackPlayback(state.currentTrackId);
    }
  }

  /**
   * Kullanıcı etkileşimi ("Odaya Katıl" veya ilk tıklama/tuş) sırasında AudioContext'i uyandırır
   * ve radyonun canlı senkronize saniyesinden çalmaya başlamasını garanti eder.
   */
  public unlockAndResume(): void {
    const graph = this.ensureAudioGraph();
    if (!graph) return;
    if (graph.ctx.state === 'suspended') {
      void graph.ctx
        .resume()
        .then(() => {
          if (this.latestState?.isPlaying) {
            this.pendingAutoplayRetry = false;
            this.applySyncState(this.latestState);
          }
        })
        .catch(() => {});
    } else if (this.pendingAutoplayRetry && this.latestState?.isPlaying) {
      this.pendingAutoplayRetry = false;
      this.applySyncState(this.latestState);
    }
  }

  private pauseAudioElementOnly(): void {
    this.clearDriftCheck();
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  private stopPlaybackOnly(): void {
    this.pendingAutoplayRetry = false;
    this.pauseAudioElementOnly();
    this.clearFallbackPlayback();
  }

  public stop(): void {
    this.latestState = null;
    this.stopPlaybackOnly();
  }

  public dispose(): void {
    this.stop();
    this.currentAudioUrl = null;
    if (this.audioEl) {
      this.audioEl.src = '';
    }
    this.mediaSource?.disconnect();
    this.busInput?.disconnect();
    this.panner?.disconnect();
    this.mediaSource = null;
    this.busInput = null;
    this.panner = null;
    this.audioEl = null;
  }
}

export const radioAudioEngine = new SpatialRadioAudioEngine();

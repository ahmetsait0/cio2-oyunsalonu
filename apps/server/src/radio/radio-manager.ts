import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FALLBACK_RADIO_TRACKS,
  RADIO_TRACKS_MANIFEST,
  shuffleTracksNoImmediateRepeat,
  type RadioChangeReason,
  type RadioManifestFile,
  type RadioSyncState,
  type RadioTrack,
} from '@kafe101/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface RadioManagerOptions {
  tracks?: readonly RadioTrack[];
  onSync?: (state: RadioSyncState) => void;
  initialPlaying?: boolean;
  now?: () => number;
  random?: () => number;
}

function isValidRadioTrack(raw: unknown): raw is RadioTrack {
  if (!raw || typeof raw !== 'object') return false;
  const t = raw as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    t.id.length > 0 &&
    typeof t.title === 'string' &&
    t.title.length > 0 &&
    typeof t.durationSec === 'number' &&
    Number.isFinite(t.durationSec) &&
    t.durationSec > 0 &&
    (t.url === null || typeof t.url === 'string')
  );
}

/**
 * `apps/web/public/audio/radio/tracks.json` dosyasını veya paylaşılan manifesti yükler.
 * Klasör boşsa veya dosya bulunamazsa yerleşik nostaljik fallback parçalarına döner.
 */
export function loadRadioTrackCatalog(
  tracksJsonPath?: string,
  fallbackManifest: readonly RadioTrack[] = RADIO_TRACKS_MANIFEST
): RadioTrack[] {
  const candidatePaths = tracksJsonPath
    ? [tracksJsonPath]
    : [
        path.resolve(process.cwd(), 'apps', 'web', 'public', 'audio', 'radio', 'tracks.json'),
        path.resolve(process.cwd(), '..', 'web', 'public', 'audio', 'radio', 'tracks.json'),
        path.resolve(__dirname, '..', '..', '..', '..', 'apps', 'web', 'public', 'audio', 'radio', 'tracks.json'),
        path.resolve(__dirname, '..', '..', '..', 'web', 'public', 'audio', 'radio', 'tracks.json'),
      ];

  for (const filePath of candidatePaths) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const rawText = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(rawText) as Partial<RadioManifestFile>;
      if (Array.isArray(parsed.tracks)) {
        const validTracks = parsed.tracks.filter(isValidRadioTrack);
        if (validTracks.length > 0) {
          return validTracks.map((t) => ({ ...t, isFallback: Boolean(t.isFallback || !t.url) }));
        }
      }
    } catch {
      // Bozuk manifest okunamazsa bir sonraki kaynağa/fallback'e geç
    }
  }

  if (fallbackManifest.length > 0) {
    return fallbackManifest.map((t) => ({ ...t }));
  }

  return FALLBACK_RADIO_TRACKS.map((t) => ({ ...t }));
}

/**
 * Sunucu otoriteli, sürekli Fisher-Yates karıştırmalı ve zamana bağlı senkronize kahvehane radyosu yöneticisi.
 */
export class RadioManager {
  private readonly catalog: RadioTrack[];
  private readonly onSync?: (state: RadioSyncState) => void;
  private readonly now: () => number;
  private readonly random: () => number;

  private queue: RadioTrack[];
  private queueIndex = 0;
  private isPlaying: boolean;
  private trackStartedAt: number;
  private pausedOffsetSec = 0;
  private changeSeq = 1;
  private lastChangeReason: RadioChangeReason = 'init';
  private advanceTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor(options?: RadioManagerOptions) {
    this.onSync = options?.onSync;
    this.now = options?.now ?? (() => Date.now());
    this.random = options?.random ?? Math.random;
    this.isPlaying = options?.initialPlaying ?? true;

    const customTracks = options?.tracks?.filter(isValidRadioTrack);
    this.catalog =
      customTracks && customTracks.length > 0
        ? customTracks.map((t) => ({ ...t }))
        : loadRadioTrackCatalog();

    this.queue = shuffleTracksNoImmediateRepeat(this.catalog, null, this.random);
    this.queueIndex = 0;
    this.trackStartedAt = this.now();

    if (this.isPlaying) {
      this.scheduleAutoAdvance();
    }
  }

  private getCurrentTrack(): RadioTrack {
    return this.queue[this.queueIndex] ?? this.catalog[0] ?? FALLBACK_RADIO_TRACKS[0]!;
  }

  private clearAdvanceTimer(): void {
    if (this.advanceTimer) {
      clearTimeout(this.advanceTimer);
      this.advanceTimer = null;
    }
  }

  private scheduleAutoAdvance(): void {
    this.clearAdvanceTimer();
    if (this.destroyed || !this.isPlaying) return;

    const track = this.getCurrentTrack();
    const durationMs = Math.max(50, Math.round(track.durationSec * 1000));
    const elapsedMs = Math.max(0, this.now() - this.trackStartedAt);
    const remainingMs = Math.max(25, durationMs - elapsedMs);

    this.advanceTimer = setTimeout(() => {
      this.advanceTimer = null;
      if (this.destroyed || !this.isPlaying) return;
      this.nextTrack('auto_next');
    }, remainingMs);
    this.advanceTimer.unref?.();
  }

  public getState(reason: RadioChangeReason = this.lastChangeReason): RadioSyncState {
    const track = this.getCurrentTrack();
    const serverTimeMs = this.now();
    const effectiveStartedAt = this.isPlaying
      ? this.trackStartedAt
      : serverTimeMs - Math.round(this.pausedOffsetSec * 1000);

    return {
      isPlaying: this.isPlaying,
      currentTrackId: track.id,
      currentTrackTitle: track.title,
      currentTrackUrl: track.url ?? null,
      trackDuration: track.durationSec,
      trackStartedAt: effectiveStartedAt,
      isFallback: Boolean(track.isFallback || !track.url),
      serverTimeMs,
      changeSeq: this.changeSeq,
      changeReason: reason,
    };
  }

  public toggle(): RadioSyncState {
    const nowMs = this.now();
    const current = this.getCurrentTrack();

    if (this.isPlaying) {
      const elapsedSec = Math.max(
        0,
        Math.min(current.durationSec, (nowMs - this.trackStartedAt) / 1000)
      );
      this.pausedOffsetSec = elapsedSec;
      this.isPlaying = false;
      this.clearAdvanceTimer();
      this.changeSeq += 1;
      this.lastChangeReason = 'toggle';
      const state = this.getState('toggle');
      this.onSync?.(state);
      return state;
    }

    // Radyo tekrar açıldığında kalan süre çok azsa yeni parçaya geç, yoksa kaldığı saniyeden devam et
    const minRemainingSec = Math.min(0.4, current.durationSec * 0.15);
    if (current.durationSec - this.pausedOffsetSec <= minRemainingSec) {
      return this.nextTrack('toggle');
    }

    this.trackStartedAt = nowMs - Math.round(this.pausedOffsetSec * 1000);
    this.isPlaying = true;
    this.changeSeq += 1;
    this.lastChangeReason = 'toggle';
    this.scheduleAutoAdvance();

    const state = this.getState('toggle');
    this.onSync?.(state);
    return state;
  }

  public nextTrack(reason: RadioChangeReason = 'skip'): RadioSyncState {
    const prevTrack = this.getCurrentTrack();
    this.clearAdvanceTimer();

    if (this.queueIndex + 1 < this.queue.length) {
      this.queueIndex += 1;
    } else {
      this.queue = shuffleTracksNoImmediateRepeat(this.catalog, prevTrack.id, this.random);
      this.queueIndex = 0;
    }

    this.isPlaying = true;
    this.pausedOffsetSec = 0;
    this.trackStartedAt = this.now();
    this.changeSeq += 1;
    this.lastChangeReason = reason;
    this.scheduleAutoAdvance();

    const state = this.getState(reason);
    this.onSync?.(state);
    return state;
  }

  public destroy(): void {
    this.destroyed = true;
    this.clearAdvanceTimer();
  }
}

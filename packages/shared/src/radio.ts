export interface RadioTrack {
  readonly id: string;
  readonly title: string;
  readonly file: string | null;
  readonly url: string | null;
  readonly durationSec: number;
  readonly isFallback?: boolean;
}

export interface RadioManifestFile {
  generatedAt: string;
  tracks: RadioTrack[];
}

export type RadioChangeReason = 'init' | 'auto_next' | 'toggle' | 'skip';

export interface RadioSyncState {
  isPlaying: boolean;
  currentTrackId: string;
  currentTrackTitle: string;
  currentTrackUrl: string | null;
  trackDuration: number;
  trackStartedAt: number;
  isFallback: boolean;
  serverTimeMs: number;
  changeSeq: number;
  changeReason?: RadioChangeReason;
}

export const FALLBACK_RADIO_TRACKS: readonly RadioTrack[] = [
  {
    id: 'fallback_nostalji_1',
    title: 'Nostalji FM — Sıcak Taş Plak',
    file: null,
    url: null,
    durationSec: 95,
    isFallback: true,
  },
  {
    id: 'fallback_nostalji_2',
    title: 'Boğaziçi Akşamı — Klasik Makam',
    file: null,
    url: null,
    durationSec: 105,
    isFallback: true,
  },
  {
    id: 'fallback_nostalji_3',
    title: 'Eski Kahvehane — Gece Yayını',
    file: null,
    url: null,
    durationSec: 90,
    isFallback: true,
  },
  {
    id: 'fallback_nostalji_4',
    title: 'İstanbul Radyosu — Lambalı Melodi',
    file: null,
    url: null,
    durationSec: 110,
    isFallback: true,
  },
] as const;

/**
 * Fisher-Yates algoritmasıyla parça listesini karıştırır.
 * Liste yeniden karıştırılırken bir önceki şarkının hemen ilk sırada tekrar gelmesini önler.
 */
export function shuffleTracksNoImmediateRepeat<T extends { readonly id: string }>(
  tracks: readonly T[],
  lastTrackId?: string | null,
  random: () => number = Math.random
): T[] {
  const result = [...tracks];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }

  if (result.length > 1 && lastTrackId && result[0]!.id === lastTrackId) {
    const swapIdx = 1 + Math.floor(random() * (result.length - 1));
    const tmp = result[0]!;
    result[0] = result[swapIdx]!;
    result[swapIdx] = tmp;
  }

  return result;
}

/**
 * Senkronize radyo durumunda geçerli saniyeyi (0..trackDuration) hesaplar.
 */
export function computeRadioElapsedSec(
  state: Pick<RadioSyncState, 'trackStartedAt' | 'trackDuration'>,
  nowMs: number = Date.now()
): number {
  const duration = Math.max(0, state.trackDuration);
  if (duration <= 0) return 0;
  const elapsed = (nowMs - state.trackStartedAt) / 1000;
  return Math.max(0, Math.min(duration, elapsed));
}

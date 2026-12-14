import { create } from 'zustand';
import { soundManager } from '@/lib/sound-manager';
import { spatialVoiceManager } from '@/lib/spatial-voice';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface QualityPreset {
  readonly label: string;
  readonly dpr: [number, number];
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  readonly steamEnabled: boolean;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, QualityPreset> = {
  low: {
    label: 'Düşük',
    dpr: [0.75, 1],
    shadows: false,
    shadowMapSize: 512,
    steamEnabled: false,
  },
  medium: {
    label: 'Orta',
    dpr: [1, 1.3],
    shadows: true,
    shadowMapSize: 512,
    steamEnabled: true,
  },
  high: {
    label: 'Yüksek',
    dpr: [1, 1.75],
    shadows: true,
    shadowMapSize: 1024,
    steamEnabled: true,
  },
};

export interface PersistedSettings {
  graphicsQuality: GraphicsQuality;
  masterVolume: number; // 0..1
  ambientVolume: number; // 0..1
  radioVolume: number; // 0..1
  voiceVolume: number; // 0..1
  mouseSensitivity: number; // 0.3..2.0
  showPerfStats: boolean;
}

export interface PerfStatsSnapshot {
  fps: number;
  drawCalls: number;
  triangles: number;
}

const SETTINGS_STORAGE_KEY = 'kafe101_settings_v1';

const DEFAULT_SETTINGS: PersistedSettings = {
  graphicsQuality: 'high',
  masterVolume: 0.8,
  ambientVolume: 0.7,
  radioVolume: 0.65,
  voiceVolume: 1.0,
  mouseSensitivity: 1.0,
  showPerfStats: false,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function saveSettingsToStorage(s: PersistedSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(s));
  } catch {
    // ignore storage restrictions
  }
}

function loadSettingsFromStorage(): PersistedSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    const quality: GraphicsQuality =
      parsed.graphicsQuality === 'low' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'high'
        ? parsed.graphicsQuality
        : DEFAULT_SETTINGS.graphicsQuality;

    return {
      graphicsQuality: quality,
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? clamp(parsed.masterVolume, 0, 1)
          : DEFAULT_SETTINGS.masterVolume,
      ambientVolume:
        typeof parsed.ambientVolume === 'number'
          ? clamp(parsed.ambientVolume, 0, 1)
          : DEFAULT_SETTINGS.ambientVolume,
      radioVolume:
        typeof parsed.radioVolume === 'number'
          ? clamp(parsed.radioVolume, 0, 1)
          : DEFAULT_SETTINGS.radioVolume,
      voiceVolume:
        typeof parsed.voiceVolume === 'number'
          ? clamp(parsed.voiceVolume, 0, 1)
          : DEFAULT_SETTINGS.voiceVolume,
      mouseSensitivity:
        typeof parsed.mouseSensitivity === 'number'
          ? clamp(parsed.mouseSensitivity, 0.3, 2.0)
          : DEFAULT_SETTINGS.mouseSensitivity,
      showPerfStats:
        typeof parsed.showPerfStats === 'boolean'
          ? parsed.showPerfStats
          : DEFAULT_SETTINGS.showPerfStats,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function syncAudioEngines(s: PersistedSettings): void {
  soundManager.setMasterVolume(s.masterVolume);
  soundManager.setAmbientVolume(s.ambientVolume);
  soundManager.setRadioVolume(s.radioVolume);
  spatialVoiceManager.setVoiceVolume(s.voiceVolume);
}

interface SettingsStoreState extends PersistedSettings {
  hydrated: boolean;
  perfStats: PerfStatsSnapshot;

  hydrateSettings: () => void;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  setMasterVolume: (volume: number) => void;
  setAmbientVolume: (volume: number) => void;
  setRadioVolume: (volume: number) => void;
  setVoiceVolume: (volume: number) => void;
  setMouseSensitivity: (sensitivity: number) => void;
  setShowPerfStats: (show: boolean) => void;
  resetDefaults: () => void;
  setPerfStats: (stats: PerfStatsSnapshot) => void;
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => {
  const persistCurrent = (override: Partial<PersistedSettings>) => {
    const cur = get();
    const next: PersistedSettings = {
      graphicsQuality: override.graphicsQuality ?? cur.graphicsQuality,
      masterVolume: override.masterVolume ?? cur.masterVolume,
      ambientVolume: override.ambientVolume ?? cur.ambientVolume,
      radioVolume: override.radioVolume ?? cur.radioVolume,
      voiceVolume: override.voiceVolume ?? cur.voiceVolume,
      mouseSensitivity: override.mouseSensitivity ?? cur.mouseSensitivity,
      showPerfStats: override.showPerfStats ?? cur.showPerfStats,
    };
    saveSettingsToStorage(next);
    syncAudioEngines(next);
    set(next);
  };

  return {
    ...DEFAULT_SETTINGS,
    hydrated: false,
    perfStats: { fps: 60, drawCalls: 0, triangles: 0 },

    hydrateSettings: () => {
      if (get().hydrated) return;
      const loaded = loadSettingsFromStorage();
      syncAudioEngines(loaded);
      set({ ...loaded, hydrated: true });
    },

    setGraphicsQuality: (graphicsQuality) => persistCurrent({ graphicsQuality }),

    setMasterVolume: (volume) => persistCurrent({ masterVolume: clamp(volume, 0, 1) }),

    setAmbientVolume: (volume) => persistCurrent({ ambientVolume: clamp(volume, 0, 1) }),

    setRadioVolume: (volume) => persistCurrent({ radioVolume: clamp(volume, 0, 1) }),

    setVoiceVolume: (volume) => persistCurrent({ voiceVolume: clamp(volume, 0, 1) }),

    setMouseSensitivity: (sensitivity) =>
      persistCurrent({ mouseSensitivity: clamp(sensitivity, 0.3, 2.0) }),

    setShowPerfStats: (showPerfStats) => persistCurrent({ showPerfStats }),

    resetDefaults: () => persistCurrent({ ...DEFAULT_SETTINGS }),

    setPerfStats: (perfStats) => set({ perfStats }),
  };
});

'use client';

import { useCallback, useEffect, useState } from 'react';
import { radioAudioEngine } from '@/lib/radio-audio';
import { soundManager } from '@/lib/sound-manager';
import { spatialVoiceManager } from '@/lib/spatial-voice';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import {
  GRAPHICS_PRESETS,
  useSettingsStore,
  type GraphicsQuality,
} from '@/stores/use-settings-store';
import { ServerSettingsPopover } from './ServerSettingsPopover';

const PLAYER_NAME_KEY = 'kafe101_player_name';
const QUALITY_TIERS: readonly GraphicsQuality[] = ['low', 'medium', 'high'];

const KEYBIND_SECTIONS = [
  {
    title: 'Hareket & Kamera',
    items: [
      { label: 'Yürüme', key: 'W A S D' },
      { label: 'Koşma / Zıplama', key: 'Shift / Space' },
      { label: 'Etkileşim / Otur', key: 'E' },
      { label: 'Masadan Kalk', key: 'F' },
      { label: 'Otururken Etrafa Bak / Odakla', key: 'Sağ Tık / R' },
    ],
  },
  {
    title: 'Çay, Envanter & Sosyal',
    items: [
      { label: 'Nesneyi Uygun Yüzeye Bırak', key: 'G / Q' },
      { label: 'Çay Yudumla (Ayakta / Masada)', key: 'F / T' },
      { label: 'Radyo Aç / Kapat & Kanal Değiştir', key: 'E / R' },
      { label: 'Yakın Oyuncuya Şaplak At (1.8m)', key: 'R' },
      { label: 'Selam / El Sallama', key: 'H' },
      { label: 'Hızlı Kahvehane Reaksiyonları', key: '1 - 4' },
    ],
  },
  {
    title: 'Arayüz & Sesli Sohbet',
    items: [
      { label: 'Adisyon / Skor Kağıdı', key: 'TAB' },
      { label: 'Duraklatma & Ayarlar Menüsü', key: 'ESC' },
      { label: 'Mikrofon Aç/Kapa', key: 'M' },
      { label: 'Bas-Konuş (Push-to-Talk)', key: 'V' },
      { label: 'Zar At (Okey Başlangıcı)', key: 'Space' },
    ],
  },
] as const;

function tryRequestPointerLockForStanding() {
  if (useCafeStore.getState().posture !== 'STANDING') return;
  const canvas = document.querySelector('canvas');
  if (!canvas) return;
  try {
    const maybePromise = canvas.requestPointerLock?.() as Promise<void> | undefined;
    maybePromise?.catch?.(() => {
      // Pointer lock tarayıcı tarafından reddedilse bile oyun açılır
    });
  } catch {
    // ignore
  }
}

/**
 * Nostaljik Türk Kahvehanesi tabelası estetiğinde giriş ekranı (Oda Oluştur,
 * Odaya Katıl, Son Odaya Dön, Tek Kişilik Botlarla Oyna) ve kapsamlı ESC Ayarlar Menüsü.
 */
export function CafeOverlay() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const posture = useCafeStore((s) => s.posture);
  const setPaused = useCafeStore((s) => s.setPaused);

  const playMode = useMultiplayerStore((s) => s.playMode);
  const room = useMultiplayerStore((s) => s.room);
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const savedSession = useMultiplayerStore((s) => s.savedSession);
  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const connectionError = useMultiplayerStore((s) => s.connectionError);

  const setLocalPlayerName = useMultiplayerStore((s) => s.setLocalPlayerName);
  const refreshSavedSession = useMultiplayerStore((s) => s.refreshSavedSession);
  const startSoloMode = useMultiplayerStore((s) => s.startSoloMode);
  const createRoom = useMultiplayerStore((s) => s.createRoom);
  const joinRoom = useMultiplayerStore((s) => s.joinRoom);
  const reconnectSavedSession = useMultiplayerStore((s) => s.reconnectSavedSession);
  const requestStartWithBots = useMultiplayerStore((s) => s.requestStartWithBots);
  const leaveToMenu = useMultiplayerStore((s) => s.leaveToMenu);

  const graphicsQuality = useSettingsStore((s) => s.graphicsQuality);
  const masterVolume = useSettingsStore((s) => s.masterVolume);
  const ambientVolume = useSettingsStore((s) => s.ambientVolume);
  const radioVolume = useSettingsStore((s) => s.radioVolume);
  const voiceVolume = useSettingsStore((s) => s.voiceVolume);
  const mouseSensitivity = useSettingsStore((s) => s.mouseSensitivity);
  const showPerfStats = useSettingsStore((s) => s.showPerfStats);

  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);
  const setGraphicsQuality = useSettingsStore((s) => s.setGraphicsQuality);
  const setMasterVolume = useSettingsStore((s) => s.setMasterVolume);
  const setAmbientVolume = useSettingsStore((s) => s.setAmbientVolume);
  const setRadioVolume = useSettingsStore((s) => s.setRadioVolume);
  const setVoiceVolume = useSettingsStore((s) => s.setVoiceVolume);
  const setMouseSensitivity = useSettingsStore((s) => s.setMouseSensitivity);
  const setShowPerfStats = useSettingsStore((s) => s.setShowPerfStats);
  const resetDefaults = useSettingsStore((s) => s.resetDefaults);

  const [playerName, setPlayerName] = useState('Misafir');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [pauseTab, setPauseTab] = useState<'settings' | 'controls'>('settings');

  useEffect(() => {
    hydrateSettings();
    refreshSavedSession();
    try {
      const savedName = window.localStorage.getItem(PLAYER_NAME_KEY);
      if (savedName && savedName.trim()) {
        setPlayerName(savedName.trim());
        setLocalPlayerName(savedName.trim());
      }
    } catch {
      // ignore storage errors
    }
  }, [hydrateSettings, refreshSavedSession, setLocalPlayerName]);

  const persistName = useCallback(
    (name: string) => {
      setPlayerName(name);
      const trimmed = name.trim() || 'Misafir';
      setLocalPlayerName(trimmed);
      try {
        window.localStorage.setItem(PLAYER_NAME_KEY, trimmed);
      } catch {
        // ignore
      }
    },
    [setLocalPlayerName]
  );

  const handleResume = useCallback(() => {
    setPaused(false);
    tryRequestPointerLockForStanding();
  }, [setPaused]);

  const handleSoloPlay = useCallback(() => {
    const clean = playerName.trim() || 'Misafir';
    persistName(clean);
    soundManager.unlock();
    radioAudioEngine.unlockAndResume();
    startSoloMode(clean);
    tryRequestPointerLockForStanding();
  }, [persistName, playerName, startSoloMode]);

  const handleCreateRoom = useCallback(async () => {
    const clean = playerName.trim() || 'Misafir';
    persistName(clean);
    soundManager.unlock();
    radioAudioEngine.unlockAndResume();
    spatialVoiceManager.ensureAudioContextResumed();
    const ok = await createRoom(clean);
    if (ok) {
      radioAudioEngine.unlockAndResume();
      requestAnimationFrame(() => tryRequestPointerLockForStanding());
    }
  }, [createRoom, persistName, playerName]);

  const handleJoinRoom = useCallback(async () => {
    const clean = playerName.trim() || 'Misafir';
    persistName(clean);
    soundManager.unlock();
    radioAudioEngine.unlockAndResume();
    spatialVoiceManager.ensureAudioContextResumed();
    const ok = await joinRoom(joinCodeInput, clean);
    if (ok) {
      radioAudioEngine.unlockAndResume();
      requestAnimationFrame(() => tryRequestPointerLockForStanding());
    }
  }, [joinCodeInput, joinRoom, persistName, playerName]);

  const handleReconnect = useCallback(async () => {
    soundManager.unlock();
    radioAudioEngine.unlockAndResume();
    spatialVoiceManager.ensureAudioContextResumed();
    const ok = await reconnectSavedSession();
    if (ok) {
      radioAudioEngine.unlockAndResume();
      requestAnimationFrame(() => tryRequestPointerLockForStanding());
    }
  }, [reconnectSavedSession]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Escape' || e.key === 'Escape') && !e.repeat) {
        if (
          e.target instanceof HTMLElement &&
          (e.target.tagName === 'INPUT' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.tagName === 'SELECT' ||
            e.target.isContentEditable)
        ) {
          return;
        }
        const st = useCafeStore.getState();
        if (!st.hasEnteredCafe) return;
        e.preventDefault();
        st.togglePauseFromEscape();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const showOverlay = !hasEnteredCafe || isPaused;
  if (!showOverlay) {
    return null;
  }

  const isHost = Boolean(room && localPlayerId && room.hostPlayerId === localPlayerId);

  return (
    <>
      <ServerSettingsPopover />

      <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#100804]/80 px-4 py-6 backdrop-blur-sm">
        {/* Ahşap & Pirinç Kahvehane Tabelası Çerçevesi */}
        <div className="relative w-full max-w-xl rounded-3xl border-2 border-amber-400/45 bg-gradient-to-b from-[#2b190f]/96 via-[#21130b]/96 to-[#160d08]/98 p-6 text-amber-50 shadow-[0_28px_90px_rgba(0,0,0,0.85)]">
          {/* Köşe Pirinç Perçin Detayları */}
          <span className="absolute top-3 left-3 h-2 w-2 rounded-full bg-amber-400/70" />
          <span className="absolute top-3 right-3 h-2 w-2 rounded-full bg-amber-400/70" />
          <span className="absolute bottom-3 left-3 h-2 w-2 rounded-full bg-amber-400/70" />
          <span className="absolute bottom-3 right-3 h-2 w-2 rounded-full bg-amber-400/70" />

          {/* Tabela Başlığı */}
          <div className="border-b border-amber-300/20 pb-3.5 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-amber-300/80">
              Çay Ocağı &amp; 101 Okey Salonu
            </p>
            <h1 className="mt-0.5 font-serif text-3xl font-bold tracking-wider text-amber-100 drop-shadow sm:text-4xl">
              KAFE 101
            </h1>
            <p className="mt-1 text-xs text-amber-200/75">
              {hasEnteredCafe
                ? 'Oyun duraklatıldı · Grafik, ses ve fare ayarlarını buradan düzenleyebilirsin.'
                : 'Odun sobası sıcak, çaylar taze. Arkadaşlarınla masa kur veya botlara karşı oyna.'}
            </p>
          </div>

          {!hasEnteredCafe ? (
            <div className="mt-5 space-y-4">
              {/* Oyuncu Adı */}
              <div>
                <label
                  htmlFor="kafe-player-name"
                  className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-amber-300/85"
                >
                  Oyuncu Adı
                </label>
                <input
                  id="kafe-player-name"
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => persistName(e.target.value)}
                  placeholder="Adını yaz..."
                  className="w-full rounded-xl border border-amber-300/30 bg-black/35 px-3.5 py-2.5 text-sm font-medium text-amber-50 placeholder-amber-200/35 outline-none transition focus:border-amber-400"
                />
              </div>

              {/* Kayıtlı Odaya Tek Tıkla Geri Bağlanma */}
              {savedSession && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleReconnect()}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Son Odaya Geri Dön ({savedSession.playerName})</span>
                  <span className="rounded bg-emerald-400/20 px-2 py-0.5 font-mono font-bold text-emerald-200">
                    ODA: {savedSession.roomCode}
                  </span>
                </button>
              )}

              {/* Hata Mesajı */}
              {connectionError && (
                <div className="rounded-xl border border-rose-400/45 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200">
                  {connectionError}
                </div>
              )}

              {/* Multiplayer Oda Oluşturma & Katılma */}
              <div className="space-y-2.5 rounded-2xl border border-amber-200/15 bg-black/25 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/80">
                  Çok Oyunculu (4 Kişilik Masa)
                </p>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleCreateRoom()}
                  className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-4 py-2.5 text-sm font-bold text-[#1a0f07] shadow-lg shadow-amber-500/15 transition hover:from-amber-400 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isBusy ? 'Bağlanılıyor...' : 'Yeni Oda Oluştur (6 Haneli Kod)'}
                </button>

                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && joinCodeInput.trim().length === 6) {
                        void handleJoinRoom();
                      }
                    }}
                    placeholder="ODA KODU (ÖRN. AB12CD)"
                    className="min-w-0 flex-1 rounded-xl border border-amber-300/25 bg-black/40 px-3 py-2 font-mono text-xs font-bold uppercase tracking-widest text-amber-100 placeholder-amber-200/35 outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    disabled={isBusy || joinCodeInput.trim().length !== 6}
                    onClick={() => void handleJoinRoom()}
                    className="cursor-pointer rounded-xl border border-amber-300/40 bg-amber-500/20 px-4 py-2 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Odaya Katıl
                  </button>
                </div>
              </div>

              {/* Tek Kişilik Botlarla Oyna */}
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSoloPlay}
                className="w-full cursor-pointer rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-5 py-3 text-sm font-bold tracking-wide text-emerald-100 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Tek Kişilik Botlarla Oyna
              </button>

              {/* Kısa Başlangıç İpucu */}
              <p className="text-center text-[11px] text-amber-200/60">
                İçeride <kbd className="rounded bg-amber-300/15 px-1 font-mono text-amber-200">TAB</kbd> ile Adisyon, <kbd className="rounded bg-amber-300/15 px-1 font-mono text-amber-200">ESC</kbd> ile grafik/ses ayarlarını açabilirsin.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Aktif Oda Bilgisi & Hızlı Aksiyonlar */}
              {playMode === 'multiplayer' && roomCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/25 bg-black/30 px-4 py-2 text-xs">
                  <div>
                    <span className="text-amber-200/70">Aktif Oda: </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(roomCode);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1800);
                      }}
                      className="cursor-pointer font-mono font-bold tracking-widest text-amber-300 underline-offset-2 hover:underline"
                    >
                      {roomCode} {copiedCode ? '(Kopyalandı)' : ''}
                    </button>
                  </div>
                  <span className="text-amber-200/80">
                    {room?.players.filter((p) => p.connected).length ?? 1}/4 Oyuncu
                  </span>
                </div>
              )}

              {/* Sekme Seçici: Ayarlar | Tuş Atamaları */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-amber-200/15 bg-black/30 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setPauseTab('settings')}
                  className={`cursor-pointer rounded-lg py-1.5 font-semibold transition ${
                    pauseTab === 'settings'
                      ? 'bg-amber-400/25 text-amber-100 shadow'
                      : 'text-amber-200/65 hover:text-amber-100'
                  }`}
                >
                  Grafik &amp; Ses Ayarları
                </button>
                <button
                  type="button"
                  onClick={() => setPauseTab('controls')}
                  className={`cursor-pointer rounded-lg py-1.5 font-semibold transition ${
                    pauseTab === 'controls'
                      ? 'bg-amber-400/25 text-amber-100 shadow'
                      : 'text-amber-200/65 hover:text-amber-100'
                  }`}
                >
                  Tuş Atamaları Rehberi
                </button>
              </div>

              {pauseTab === 'settings' ? (
                <div className="space-y-3.5 rounded-2xl border border-amber-200/15 bg-black/25 p-4 text-xs">
                  {/* Grafik Kalitesi (Gölge + DPR) */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-amber-100">Grafik Kalitesi</span>
                      <span className="text-[11px] text-amber-200/70">
                        {graphicsQuality === 'low'
                          ? 'Gölge Kapalı · 1.0x DPR'
                          : graphicsQuality === 'medium'
                            ? '512px Gölge · 1.3x DPR'
                            : '1024px Gölge · 1.75x DPR'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {QUALITY_TIERS.map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setGraphicsQuality(tier)}
                          className={`cursor-pointer rounded-xl border py-2 font-semibold transition ${
                            graphicsQuality === tier
                              ? 'border-amber-300/70 bg-amber-400/25 text-amber-50'
                              : 'border-amber-200/15 bg-black/25 text-amber-200/75 hover:border-amber-300/35'
                          }`}
                        >
                          {GRAPHICS_PRESETS[tier].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3 Bağımsız Ses Seviyesi */}
                  <div className="space-y-2.5 border-t border-amber-200/10 pt-3">
                    <label className="block">
                      <div className="mb-1 flex justify-between text-amber-100/90">
                        <span>Ana Ses (Efektler &amp; Genel)</span>
                        <span className="font-mono text-amber-300">
                          %{Math.round(masterVolume * 100)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(masterVolume * 100)}
                        onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
                        className="h-1.5 w-full cursor-pointer accent-amber-400"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-amber-100/90">
                        <span>Ortam Sesi (Soba, Kaynama, Kahvehane)</span>
                        <span className="font-mono text-amber-300">
                          %{Math.round(ambientVolume * 100)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(ambientVolume * 100)}
                        onChange={(e) => setAmbientVolume(Number(e.target.value) / 100)}
                        className="h-1.5 w-full cursor-pointer accent-amber-400"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-amber-100/90">
                        <span>Radyo Sesi (Nostaljik Kahvehane Radyosu)</span>
                        <span className="font-mono text-amber-300">
                          %{Math.round(radioVolume * 100)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(radioVolume * 100)}
                        onChange={(e) => setRadioVolume(Number(e.target.value) / 100)}
                        className="h-1.5 w-full cursor-pointer accent-amber-400"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-amber-100/90">
                        <span>Sesli Sohbet (WebRTC Oyuncular)</span>
                        <span className="font-mono text-amber-300">
                          %{Math.round(voiceVolume * 100)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(voiceVolume * 100)}
                        onChange={(e) => setVoiceVolume(Number(e.target.value) / 100)}
                        className="h-1.5 w-full cursor-pointer accent-emerald-400"
                      />
                    </label>
                  </div>

                  {/* Fare Hassasiyeti & Performans Göstergesi */}
                  <div className="space-y-2.5 border-t border-amber-200/10 pt-3">
                    <label className="block">
                      <div className="mb-1 flex justify-between text-amber-100/90">
                        <span>Fare Hassasiyeti</span>
                        <span className="font-mono text-amber-300">
                          {mouseSensitivity.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={30}
                        max={200}
                        step={5}
                        value={Math.round(mouseSensitivity * 100)}
                        onChange={(e) => setMouseSensitivity(Number(e.target.value) / 100)}
                        className="h-1.5 w-full cursor-pointer accent-amber-400"
                      />
                    </label>

                    <div className="flex items-center justify-between pt-1">
                      <label className="flex cursor-pointer items-center gap-2 text-amber-100/90">
                        <input
                          type="checkbox"
                          checked={showPerfStats}
                          onChange={(e) => setShowPerfStats(e.target.checked)}
                          className="h-3.5 w-3.5 accent-amber-400"
                        />
                        <span>FPS &amp; Draw Call Göstergesi</span>
                      </label>

                      <button
                        type="button"
                        onClick={resetDefaults}
                        className="cursor-pointer text-[11px] text-amber-300/80 underline-offset-2 hover:text-amber-200 hover:underline"
                      >
                        Varsayılanlara Sıfırla
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="max-h-72 space-y-3 overflow-y-auto rounded-2xl border border-amber-200/15 bg-black/25 p-4 text-xs">
                  {KEYBIND_SECTIONS.map((section) => (
                    <div key={section.title}>
                      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300/85">
                        {section.title}
                      </p>
                      <div className="space-y-1.5">
                        {section.items.map((item) => (
                          <div
                            key={item.label}
                            className="flex items-center justify-between gap-2 border-b border-amber-200/10 pb-1 last:border-b-0"
                          >
                            <span className="text-amber-100/85">{item.label}</span>
                            <kbd className="rounded bg-amber-300/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                              {item.key}
                            </kbd>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Alt Aksiyon Butonları */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleResume}
                  className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-3 text-sm font-bold tracking-wide text-[#1a0f07] shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-amber-300"
                >
                  Oyuna Devam Et
                </button>

                {playMode === 'multiplayer' && isHost && !room?.matchActive && (
                  <button
                    type="button"
                    onClick={() => {
                      void requestStartWithBots();
                      handleResume();
                    }}
                    className="w-full cursor-pointer rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-5 py-2.5 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/30"
                  >
                    Eksik Koltukları Botlarla Doldur &amp; Oyunu Başlat
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => leaveToMenu()}
                  className="w-full cursor-pointer rounded-xl border border-rose-400/40 bg-rose-950/40 px-5 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-950/60"
                >
                  Odadan Ayrıl
                </button>
              </div>

              {posture === 'SEATED' && (
                <p className="text-center text-[11px] text-amber-300/75">
                  Şu an okey masasında oturuyorsun — devam edince imleç serbest kalacak.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

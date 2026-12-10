'use client';

import { useCallback, useEffect, useState } from 'react';
import { spatialVoiceManager } from '@/lib/spatial-voice';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { ServerSettingsPopover } from './ServerSettingsPopover';

const PLAYER_NAME_KEY = 'kafe101_player_name';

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
 * Odaya Katıl, Son Odaya Dön, Tek Kişilik Botlarla Oyna) ve ESC duraklatma menüsü.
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
  const startSoloMode = useMultiplayerStore((s) => s.startSoloMode);
  const createRoom = useMultiplayerStore((s) => s.createRoom);
  const joinRoom = useMultiplayerStore((s) => s.joinRoom);
  const reconnectSavedSession = useMultiplayerStore((s) => s.reconnectSavedSession);
  const requestStartWithBots = useMultiplayerStore((s) => s.requestStartWithBots);
  const leaveToMenu = useMultiplayerStore((s) => s.leaveToMenu);

  const [playerName, setPlayerName] = useState('Misafir');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    try {
      const savedName = window.localStorage.getItem(PLAYER_NAME_KEY);
      if (savedName && savedName.trim()) {
        setPlayerName(savedName.trim());
        setLocalPlayerName(savedName.trim());
      }
    } catch {
      // ignore storage errors
    }
  }, [setLocalPlayerName]);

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
    startSoloMode(clean);
    requestAnimationFrame(() => tryRequestPointerLockForStanding());
  }, [persistName, playerName, startSoloMode]);

  const handleCreateRoom = useCallback(async () => {
    const clean = playerName.trim() || 'Misafir';
    persistName(clean);
    spatialVoiceManager.ensureAudioContextResumed();
    const ok = await createRoom(clean);
    if (ok) {
      requestAnimationFrame(() => tryRequestPointerLockForStanding());
    }
  }, [createRoom, persistName, playerName]);

  const handleJoinRoom = useCallback(async () => {
    const clean = playerName.trim() || 'Misafir';
    persistName(clean);
    spatialVoiceManager.ensureAudioContextResumed();
    const ok = await joinRoom(joinCodeInput, clean);
    if (ok) {
      requestAnimationFrame(() => tryRequestPointerLockForStanding());
    }
  }, [joinCodeInput, joinRoom, persistName, playerName]);

  const handleReconnect = useCallback(async () => {
    spatialVoiceManager.ensureAudioContextResumed();
    const ok = await reconnectSavedSession();
    if (ok) {
      requestAnimationFrame(() => tryRequestPointerLockForStanding());
    }
  }, [reconnectSavedSession]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'Escape' || e.key === 'Escape') && !e.repeat) {
        const st = useCafeStore.getState();
        if (!st.hasEnteredCafe) {
          if (
            e.target instanceof HTMLElement &&
            (e.target.tagName === 'INPUT' ||
              e.target.tagName === 'TEXTAREA' ||
              e.target.tagName === 'SELECT' ||
              e.target.isContentEditable)
          ) {
            return;
          }
          return;
        }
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

      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#100804]/78 px-4 backdrop-blur-sm">
        {/* Ahşap & Pirinç Kahvehane Tabelası Çerçevesi */}
        <div className="relative w-full max-w-lg rounded-3xl border-2 border-amber-400/45 bg-gradient-to-b from-[#2b190f]/95 via-[#21130b]/95 to-[#160d08]/98 p-6 text-amber-50 shadow-[0_28px_90px_rgba(0,0,0,0.85)]">
          {/* Köşe Pirinç Perçin Detayları */}
          <span className="absolute top-3 left-3 h-2 w-2 rounded-full bg-amber-400/70" />
          <span className="absolute top-3 right-3 h-2 w-2 rounded-full bg-amber-400/70" />
          <span className="absolute bottom-3 left-3 h-2 w-2 rounded-full bg-amber-400/70" />
          <span className="absolute bottom-3 right-3 h-2 w-2 rounded-full bg-amber-400/70" />

          {/* Tabela Başlığı */}
          <div className="border-b border-amber-300/20 pb-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-amber-300/80">
              Çay Ocağı &amp; 101 Okey Salonu
            </p>
            <h1 className="mt-1 font-serif text-4xl font-bold tracking-wider text-amber-100 drop-shadow">
              KAFE 101
            </h1>
            <p className="mt-1.5 text-xs text-amber-200/75">
              {hasEnteredCafe
                ? 'Oyun duraklatıldı. Kahvehaneye dönebilir veya ana menüye çıkabilirsiniz.'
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
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {playMode === 'multiplayer' && roomCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/25 bg-black/30 px-4 py-2.5 text-xs">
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

              <button
                type="button"
                onClick={handleResume}
                className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-3 text-sm font-bold tracking-wide text-[#1a0f07] shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-amber-300"
              >
                Devam Et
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
                className="w-full cursor-pointer rounded-xl border border-rose-400/35 bg-rose-950/35 px-5 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-950/55"
              >
                Ana Menüye Dön
              </button>
            </div>
          )}

          {/* Kontroller Özeti */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-amber-200/15 bg-black/25 p-3.5 text-left text-xs text-amber-100/85">
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Yürüme</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                W A S D
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Koşma / Zıplama</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                Shift / Space
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Etkileşim / Otur</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                E
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Kalk / Etrafa Bak</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                TAB / Sağ Tık
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Nesneyi Bırak</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                G / Q
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Çay Yudumla</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                F / T
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Şaplak At (1.8m)</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                R
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Selam / Reaksiyon</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                H / 1-4
              </kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-200/70">Mikrofon / Bas-Konuş</span>
              <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                M / V
              </kbd>
            </div>
          </div>

          {hasEnteredCafe && posture === 'SEATED' && (
            <p className="mt-3 text-center text-[11px] text-amber-300/75">
              Şu an okey masasında oturuyorsunuz — devam edince imleç serbest kalacaktır.
            </p>
          )}
        </div>
      </div>
    </>
  );
}

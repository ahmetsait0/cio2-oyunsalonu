'use client';

import { useEffect, useState } from 'react';
import { spatialVoiceManager } from '@/lib/spatial-voice';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useOkeyStore } from '@/stores/use-okey-store';
import { useVoiceStore } from '@/stores/use-voice-store';

/**
 * Multiplayer oda bilgisi (oda kodu, Botlarla Başlat, 45s tur zamanlayıcı)
 * ve konumsal sesli sohbet ([M] Aç/Kapa, [V] Bas-Konuş) kontrol HUD'ı.
 */
export function VoiceAndRoomHud() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const posture = useCafeStore((s) => s.posture);

  const playMode = useMultiplayerStore((s) => s.playMode);
  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const room = useMultiplayerStore((s) => s.room);
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const turnDeadlineMs = useMultiplayerStore((s) => s.turnDeadlineMs);
  const requestStartWithBots = useMultiplayerStore((s) => s.requestStartWithBots);

  const gameState = useOkeyStore((s) => s.gameState);

  const micEnabled = useVoiceStore((s) => s.micEnabled);
  const pttActive = useVoiceStore((s) => s.pttActive);
  const isSpeaking = useVoiceStore((s) => s.isSpeaking);
  const micPermission = useVoiceStore((s) => s.micPermission);

  const [copied, setCopied] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  useEffect(() => {
    if (!turnDeadlineMs || gameState?.phase !== 'PLAYING') {
      setRemainingSec(null);
      return;
    }

    const updateTick = () => {
      const diff = Math.max(0, Math.ceil((turnDeadlineMs - Date.now()) / 1000));
      setRemainingSec(diff);
    };

    updateTick();
    const id = setInterval(updateTick, 500);
    return () => clearInterval(id);
  }, [turnDeadlineMs, gameState?.phase]);

  if (!hasEnteredCafe || isPaused) {
    return null;
  }

  if (playMode !== 'multiplayer' || !room || !roomCode) {
    return null;
  }

  const isHost = room.hostPlayerId === localPlayerId;
  const connectedCount = room.players.filter((p) => p.connected).length;
  const seatedCount = ([0, 1, 2, 3] as const).filter((s) => room.seatOwners[s] !== null).length;
  const activeSeat = gameState?.phase === 'PLAYING' ? gameState.turn?.activeSeat ?? null : null;
  const activePlayerName =
    activeSeat !== null && gameState ? gameState.players[activeSeat].displayName : null;

  const isTransmitting = micEnabled || pttActive;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      useCafeStore.getState().showToast(`Oda Kodu: ${roomCode}`);
    }
  };

  return (
    <>
      {/* Sol Üst: Oda Kodu, Oyuncu Sayısı, Botlarla Başlat & Sıra Süresi */}
      <div
        className={`pointer-events-auto fixed left-3 z-20 flex flex-col gap-1.5 select-none ${
          posture === 'SEATED' ? 'top-14' : 'top-3'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300/30 bg-[#180f09]/88 px-3 py-2 text-xs text-amber-50 shadow-xl backdrop-blur-md">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              connectionStatus === 'connected'
                ? 'bg-emerald-400'
                : connectionStatus === 'reconnecting'
                  ? 'animate-ping bg-amber-400'
                  : 'bg-rose-400'
            }`}
          />
          <button
            type="button"
            onClick={handleCopyCode}
            title="Oda kodunu kopyala"
            className="cursor-pointer rounded-lg border border-amber-300/30 bg-amber-500/15 px-2 py-0.5 font-mono font-bold tracking-wider text-amber-200 transition hover:bg-amber-500/25"
          >
            ODA: {roomCode} {copied ? '✓' : ''}
          </button>

          <span className="text-[11px] text-amber-200/80">
            {connectedCount}/4 Müşteri · {seatedCount}/4 Masada
          </span>

          {!room.matchActive && isHost && (
            <button
              type="button"
              onClick={() => void requestStartWithBots()}
              className="cursor-pointer rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950 shadow transition hover:bg-emerald-400"
            >
              Botlarla Başlat
            </button>
          )}
        </div>

        {remainingSec !== null && activePlayerName && (
          <div
            className={`inline-flex w-fit items-center gap-2 rounded-xl border px-3 py-1 text-[11px] font-semibold shadow backdrop-blur-md ${
              remainingSec <= 10
                ? 'border-rose-400/60 bg-rose-950/90 text-rose-100'
                : 'border-amber-300/25 bg-[#180f09]/80 text-amber-100/90'
            }`}
          >
            <span>Sıra: {activePlayerName}</span>
            <span className="font-mono font-bold text-amber-300">{remainingSec} sn</span>
          </div>
        )}
      </div>

      {/* Sağ Alt: WebRTC Konumsal Ses Kontrolü */}
      <div className="pointer-events-auto fixed right-3 bottom-3 z-20 flex flex-col items-end gap-1 select-none">
        <button
          type="button"
          onClick={() => {
            spatialVoiceManager.ensureAudioContextResumed();
            void spatialVoiceManager.toggleMic();
          }}
          className={`flex cursor-pointer items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-semibold shadow-xl backdrop-blur-md transition ${
            isSpeaking
              ? 'border-emerald-300/80 bg-emerald-900/90 text-emerald-50'
              : isTransmitting
                ? 'border-amber-300/60 bg-[#23150c]/90 text-amber-100'
                : 'border-amber-200/20 bg-[#180f09]/85 text-amber-200/75 hover:border-amber-300/40'
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isSpeaking
                ? 'animate-ping bg-emerald-400'
                : isTransmitting
                  ? 'bg-emerald-400'
                  : 'bg-zinc-500'
            }`}
          />
          <span>
            {micPermission === 'denied'
              ? 'Mikrofon İzni Yok'
              : pttActive
                ? 'Bas-Konuş Aktif [V]'
                : micEnabled
                  ? 'Mikrofon Açık [M]'
                  : 'Mikrofon Kapalı [M]'}
          </span>
        </button>
        <span className="rounded-md bg-black/40 px-2 py-0.5 text-[10px] text-amber-200/60 backdrop-blur-sm">
          [M] Aç/Kapa · [V] Basılı Tut Konuş
        </span>
      </div>
    </>
  );
}

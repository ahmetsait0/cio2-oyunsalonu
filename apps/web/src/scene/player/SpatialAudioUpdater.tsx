'use client';

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  SOCIAL_CONSTANTS,
  TEA_STATIONS,
  type QuickEmoteId,
} from '@kafe101/shared';
import { radioAudioEngine } from '@/lib/radio-audio';
import { soundManager } from '@/lib/sound-manager';
import { spatialVoiceManager } from '@/lib/spatial-voice';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useSocialStore } from '@/stores/use-social-store';
import {
  remoteWorldPositions,
  transientMotion,
} from '@/stores/use-transient-store';

function isTypingInFormField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * 1) Web Audio API 3D AudioListener + 3D ortam seslerini (soba, çaydanlık kaynama, kahvehane uğultusu)
 *    hem Solo hem Multiplayer modda her karede günceller.
 * 2) WebRTC sesli sohbet ([M] Aç/Kapa, [V] Bas-Konuş) pozisyonlarını ve kısayollarını yönetir.
 * 3) Faz 5 sosyal & envanter kısayollarını ([G]/[Q] Bırak, [F] Çay Yudumla, [R] Şaplak, [H] El Salla, [1-4] Reaksiyon) dinler.
 */
export function SpatialAudioUpdater() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const soloAccumRef = useRef(0);
  const pruneAccumRef = useRef(0);

  // Kahvehaneye girince 3D ortam seslerini (soba çıtırtısı, kaynama, uğultu) başlat
  useEffect(() => {
    if (!hasEnteredCafe) {
      soundManager.stopAmbience();
      return;
    }
    soundManager.startAmbience();

    const unlockAudio = () => {
      soundManager.unlock();
      soundManager.startAmbience();
      radioAudioEngine.unlockAndResume();
      if (useMultiplayerStore.getState().playMode === 'multiplayer') {
        spatialVoiceManager.ensureAudioContextResumed();
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      soundManager.stopAmbience();
    };
  }, [hasEnteredCafe]);

  useFrame(({ camera }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const mp = useMultiplayerStore.getState();

    // 3D Dinleyici pozisyon & bakış yönü güncellemesi (Solo + Multiplayer)
    soundManager.updateListener(camera);
    if (mp.playMode === 'multiplayer') {
      spatialVoiceManager.updateSpatialPositions(camera);
    }

    // Çaydanlık 3D kaynama sesi pozisyonu ve şiddeti
    const social = useSocialStore.getState();
    const pot = social.props.teapot;
    let potPos: readonly [number, number, number] = TEA_STATIONS.counterTeapotPos;
    if (pot.location === 'stove') {
      potPos = [
        TEA_STATIONS.stoveBurnerPos[0],
        TEA_STATIONS.stoveBurnerPos[1] + 0.16,
        TEA_STATIONS.stoveBurnerPos[2],
      ];
    } else if (pot.location === 'held' && pot.holderId) {
      if (pot.holderId === mp.localPlayerId || mp.playMode === 'solo') {
        potPos = [camera.position.x, camera.position.y - 0.25, camera.position.z];
      } else {
        const rp = remoteWorldPositions.get(pot.holderId);
        if (rp) potPos = [rp[0], rp[1] + 1.15, rp[2]];
      }
    }

    const boilIntensity =
      pot.location === 'stove' && pot.waterLevel >= 15
        ? Math.max(0.15, Math.min(1, pot.brewProgress / 100))
        : pot.isBrewed && pot.temperature > 75
          ? 0.22
          : 0;
    soundManager.updateTeapotBoilSource(potPos, boilIntensity);
    soundManager.updateFanHum(social.env.fanSpeed);
    soundManager.setStoveFireBoost(
      Boolean(social.env.stoveFireBoostUntilMs && Date.now() < social.env.stoveFireBoostUntilMs)
    );

    // Solo modda sobada çay demlenme simülasyonunu ilerlet
    if (mp.playMode === 'solo') {
      soloAccumRef.current += dt;
      if (soloAccumRef.current >= 0.25) {
        social.tickSoloSimulation(soloAccumRef.current);
        soloAccumRef.current = 0;
      }
    }

    // Süresi dolan 3D konuşma balonlarını temizle
    pruneAccumRef.current += dt;
    if (pruneAccumRef.current >= 0.8) {
      social.pruneExpiredBubbles();
      pruneAccumRef.current = 0;
    }
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingInFormField(e.target) || e.repeat) return;
      const cafe = useCafeStore.getState();
      const mp = useMultiplayerStore.getState();
      const social = useSocialStore.getState();

      if (
        !cafe.hasEnteredCafe ||
        cafe.isPaused ||
        cafe.scorepadOpen ||
        social.beverageMenuOpen
      ) {
        return;
      }

      // WebRTC sesli sohbet (sadece multiplayer)
      if (mp.playMode === 'multiplayer') {
        if (e.code === 'KeyM') {
          spatialVoiceManager.ensureAudioContextResumed();
          void spatialVoiceManager.toggleMic();
          return;
        }
        if (e.code === 'KeyV') {
          spatialVoiceManager.ensureAudioContextResumed();
          void spatialVoiceManager.setPushToTalk(true);
          return;
        }
      }

      // [G] veya [Q]: Eldeki nesneyi uygun yüzeye bırak
      if ((e.code === 'KeyG' || e.code === 'KeyQ') && cafe.posture === 'STANDING') {
        if (social.localHeldItem) {
          social.dropHeldPropNearest(mp.playMode);
        }
        return;
      }

      // [F] (Ayaktayken elde bardak varsa) veya [T] (Masada otururken önünde bardak varsa): Çay yudumla
      if (e.code === 'KeyF' && cafe.posture === 'STANDING') {
        if (social.localHeldItem?.kind === 'tea_glass') {
          social.sipTea(mp.playMode, social.localHeldItem.id);
        }
        return;
      }
      if (e.code === 'KeyT' && cafe.posture === 'SEATED') {
        const slotId =
          cafe.activeTable === 'tavla'
            ? 'side_north_0'
            : cafe.activeSeatIndex !== null
              ? `okey_coaster_${cafe.activeSeatIndex}`
              : null;
        if (slotId) {
          const coasterGlass = social.props.glasses.find(
            (g) => g.location === 'surface' && g.surfaceSlotId === slotId && g.fillLevel > 0.01
          );
          if (coasterGlass) {
            social.sipTea(mp.playMode, coasterGlass.id);
          } else {
            cafe.showToast('Önündeki bardak altlığında dolu içecek yok.');
          }
        }
        return;
      }

      // [R] (Ayaktayken): Radyo/TV nişangâh altındaysa InteractableRaycaster çalışır; aksi halde şaplak at
      if (e.code === 'KeyR' && cafe.posture === 'STANDING') {
        const hovered = cafe.hoveredPrompt;
        if (
          hovered?.targetId === 'prop_vintage_radio' ||
          hovered?.targetId === 'prop_crt_tv'
        ) {
          return;
        }
        if (hovered && hovered.targetId.startsWith('player_avatar_')) {
          const targetId = hovered.targetId.replace('player_avatar_', '');
          const targetPlayer = mp.room?.players.find((p) => p.playerId === targetId);
          if (targetPlayer) {
            const pos = remoteWorldPositions.get(targetId) ?? targetPlayer.position;
            const dist = Math.hypot(
              transientMotion.position[0] - pos[0],
              transientMotion.position[2] - pos[2]
            );
            if (dist <= SOCIAL_CONSTANTS.slapMaxDistance + 0.15) {
              social.slapPlayer(targetId, targetPlayer.displayName, pos, mp.playMode);
            } else {
              cafe.showToast('Şaplak için oyuncuya biraz daha yaklaş (<= 1.8m)!');
            }
            return;
          }
        }

        // Nişangâh üstünde olmasa bile 1.8m içindeki en yakın oyuncuyu bul
        if (mp.playMode === 'multiplayer' && mp.room) {
          let closestId: string | null = null;
          let closestName = '';
          let closestPos: [number, number, number] = [0, 1.4, 0];
          let bestDist: number = SOCIAL_CONSTANTS.slapMaxDistance;

          for (const p of mp.room.players) {
            if (p.playerId === mp.localPlayerId || !p.connected) continue;
            const rp = remoteWorldPositions.get(p.playerId) ?? p.position;
            const d = Math.hypot(
              transientMotion.position[0] - rp[0],
              transientMotion.position[2] - rp[2]
            );
            if (d <= bestDist) {
              bestDist = d;
              closestId = p.playerId;
              closestName = p.displayName;
              closestPos = [rp[0], rp[1] + 1.4, rp[2]];
            }
          }

          if (closestId) {
            social.slapPlayer(closestId, closestName, closestPos, mp.playMode);
          } else {
            cafe.showToast('Şaplak atabileceğin mesafede (1.8m) kimse yok.');
          }
        }
        return;
      }

      // [H]: Selam / El Sallama
      if (e.code === 'KeyH') {
        social.wave(mp.playMode, mp.localPlayerName);
        return;
      }

      // [1]-[4]: Hızlı kahvehane reaksiyonları
      if (
        e.code === 'Digit1' ||
        e.code === 'Digit2' ||
        e.code === 'Digit3' ||
        e.code === 'Digit4'
      ) {
        const emoteId = Number(e.code.replace('Digit', '')) as QuickEmoteId;
        social.sendQuickEmote(emoteId, mp.playMode, mp.localPlayerName);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || isTypingInFormField(e.target)) return;
      const cafe = useCafeStore.getState();
      const social = useSocialStore.getState();
      if (
        !cafe.hasEnteredCafe ||
        cafe.isPaused ||
        cafe.scorepadOpen ||
        cafe.chatInputFocused ||
        social.beverageMenuOpen
      ) {
        return;
      }
      if (social.localHeldItem?.kind === 'tespih') {
        social.clickTespih(useMultiplayerStore.getState().playMode);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyV') {
        void spatialVoiceManager.setPushToTalk(false);
      }
    };

    const onBlur = () => {
      void spatialVoiceManager.setPushToTalk(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return null;
}

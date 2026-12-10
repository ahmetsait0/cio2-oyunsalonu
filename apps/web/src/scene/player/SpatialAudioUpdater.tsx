'use client';

import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { spatialVoiceManager } from '@/lib/spatial-voice';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';

function isTypingInFormField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Web Audio API 3D AudioListener + uzak PannerNode pozisyonlarını her karede günceller
 * ve V (Bas-Konuş) / M (Mikrofon Aç-Kapa) kısayollarını dinler.
 */
export function SpatialAudioUpdater() {
  useFrame(({ camera }) => {
    if (useMultiplayerStore.getState().playMode !== 'multiplayer') return;
    spatialVoiceManager.updateSpatialPositions(camera);
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingInFormField(e.target)) return;
      const cafe = useCafeStore.getState();
      const mp = useMultiplayerStore.getState();
      if (!cafe.hasEnteredCafe || mp.playMode !== 'multiplayer') return;

      if (e.code === 'KeyM' && !e.repeat) {
        spatialVoiceManager.ensureAudioContextResumed();
        void spatialVoiceManager.toggleMic();
      } else if (e.code === 'KeyV' && !e.repeat) {
        spatialVoiceManager.ensureAudioContextResumed();
        void spatialVoiceManager.setPushToTalk(true);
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
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return null;
}

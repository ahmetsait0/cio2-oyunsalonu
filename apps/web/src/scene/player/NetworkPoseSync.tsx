'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PlayerActionState } from '@kafe101/shared';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { transientMotion } from '@/stores/use-transient-store';

/**
 * Multiplayer modunda yerel oyuncunun konum, bakış (yaw/pitch) ve aksiyon durumunu
 * 20 Hz (50 ms) frekansıyla sunucuya aktarır.
 */
export function NetworkPoseSync() {
  const lastEmitTimeRef = useRef(0);
  const lastPoseRef = useRef<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    state: PlayerActionState;
  }>({
    x: 0,
    y: 0,
    z: 3.3,
    yaw: 0,
    pitch: 0,
    state: 'idle',
  });

  useFrame(({ clock }) => {
    const mp = useMultiplayerStore.getState();
    const cafe = useCafeStore.getState();
    if (mp.playMode !== 'multiplayer' || !cafe.hasEnteredCafe) return;

    const now = clock.getElapsedTime();
    const elapsed = now - lastEmitTimeRef.current;
    if (elapsed < 0.05) return; // En fazla 20 Hz

    const [px, py, pz] = transientMotion.position;
    const yaw = transientMotion.cameraYaw;
    const pitch = transientMotion.cameraPitch;
    const actionState =
      cafe.posture === 'SEATED' ? 'sitting' : transientMotion.actionState;

    const prev = lastPoseRef.current;
    const moved =
      Math.abs(px - prev.x) > 0.015 ||
      Math.abs(py - prev.y) > 0.015 ||
      Math.abs(pz - prev.z) > 0.015 ||
      Math.abs(yaw - prev.yaw) > 0.01 ||
      Math.abs(pitch - prev.pitch) > 0.01 ||
      actionState !== prev.state;

    // Hareket yoksa her 500 ms'de bir heartbeat gönder
    if (!moved && elapsed < 0.5) return;

    lastEmitTimeRef.current = now;
    lastPoseRef.current = { x: px, y: py, z: pz, yaw, pitch, state: actionState };

    mp.emitPose({
      position: [px, py, pz],
      yaw,
      pitch,
      actionState,
    });
  });

  return null;
}

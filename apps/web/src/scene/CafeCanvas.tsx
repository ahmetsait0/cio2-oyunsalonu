'use client';

import { Suspense, useCallback } from 'react';
import { Canvas } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import { CafeRoom } from './environment/CafeRoom';
import { CafeFurnishings } from './environment/CafeFurnishings';
import { OkeyTableGame3D } from './okey/OkeyTableGame3D';
import { FpsController } from './player/FpsController';
import { FirstPersonHands } from './player/FirstPersonHands';
import { NetworkPoseSync } from './player/NetworkPoseSync';
import { RemotePlayers3D } from './player/RemotePlayers3D';
import { SpatialAudioUpdater } from './player/SpatialAudioUpdater';
import { InteractableRaycaster } from '@/interaction/InteractableRaycaster';
import { useCafeStore } from '@/stores/use-cafe-store';

/**
 * Ana 3D KAFE 101 WebGL Sahnesi (yalnızca istemcide render edilir).
 */
export function CafeCanvas() {
  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const st = useCafeStore.getState();
    if (!st.hasEnteredCafe || st.isPaused || st.posture !== 'STANDING') return;
    const canvas = e.currentTarget.querySelector('canvas');
    if (canvas && document.pointerLockElement !== canvas) {
      try {
        const res = canvas.requestPointerLock?.() as Promise<void> | undefined;
        res?.catch?.(() => {
          // Tarayıcı kısıtı durumunda sessizce yoksay
        });
      } catch {
        // ignore
      }
    }
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#1a110b]" onClick={handleCanvasClick}>
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ fov: 68, near: 0.06, far: 45, position: [0, 1.62, 3.35] }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <color attach="background" args={['#211610']} />
        <fog attach="fog" args={['#231710', 9, 24]} />

        {/* === SICAK NOSTALJİK KAHVEHANE AYDINLATMASI === */}
        <hemisphereLight args={['#ffe4be', '#362317', 0.72]} />
        <ambientLight color="#ffd8ad" intensity={0.22} />

        {/* Ana Okey Masası Üstü Sarkıt Lamba (Tek Gölge Üreten Ana Işık) */}
        <pointLight
          position={[0, 2.66, 0]}
          color="#ffcf88"
          intensity={14}
          distance={13}
          decay={1.65}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0005}
        />

        {/* Çay Ocağı Üstü Sıcak Dolgu Işığı */}
        <pointLight position={[-3.3, 2.66, 1.3]} color="#ffc77d" intensity={6.5} distance={9} decay={1.8} />

        {/* Yan Masalar Tarafı Sıcak Sarkıt Dolgusu */}
        <pointLight position={[3.6, 2.66, -0.2]} color="#ffc982" intensity={6.2} distance={10} decay={1.8} />

        {/* Doğu Pencerelerinden Süzülen Akşamüstü Güneş Işığı */}
        <directionalLight
          position={[9.5, 4.2, 0.8]}
          color="#ffbe73"
          intensity={0.9}
        />

        <Suspense fallback={null}>
          <Physics gravity={[0, -18, 0]}>
            <CafeRoom />
            <CafeFurnishings />
            <OkeyTableGame3D />
            <FpsController />
          </Physics>
          <FirstPersonHands />
          <RemotePlayers3D />
          <NetworkPoseSync />
          <SpatialAudioUpdater />
          <InteractableRaycaster />
        </Suspense>
      </Canvas>
    </div>
  );
}

'use client';

import { Suspense, useCallback, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import { disposeCafeLifeResources } from '@/assets/procedural/CafeLifeAssets';
import { disposeKahvehaneSandalyesiResources } from '@/assets/procedural/KahvehaneSandalyesi';
import { disposeTeaStationGeometries } from '@/assets/procedural/TeaStationAssets';
import { disposeVintageRadioResources } from '@/assets/procedural/VintageRadioAsset';
import { disposeCachedTextures } from '@/assets/textures';
import { disposeTileResources } from '@/scene/okey/TileTextures';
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
import { GRAPHICS_PRESETS, useSettingsStore } from '@/stores/use-settings-store';
import { useSocialStore } from '@/stores/use-social-store';

let activeSceneMountCount = 0;
let pendingGlobalDisposeTimer: ReturnType<typeof setTimeout> | null = null;

function disposeMaterialWithMaps(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  std.map?.dispose();
  std.normalMap?.dispose();
  std.roughnessMap?.dispose();
  std.metalnessMap?.dispose();
  std.emissiveMap?.dispose();
  std.aoMap?.dispose();
  mat.dispose();
}

/**
 * WebGL performans izleme (FPS / Draw Call / Üçgen sayısı — yalnızca kullanıcı açtıysa)
 * ve sahne unmount edildiğinde tüm 3D geometri, materyal ve dokuların GPU'dan temizlenmesi.
 */
function SceneResourceManager() {
  const { gl, scene } = useThree();
  const frameCountRef = useRef(0);
  const elapsedRef = useRef(0);

  useFrame((_state, delta) => {
    const settings = useSettingsStore.getState();
    if (!settings.showPerfStats) {
      frameCountRef.current = 0;
      elapsedRef.current = 0;
      return;
    }

    frameCountRef.current += 1;
    elapsedRef.current += delta;

    if (elapsedRef.current >= 0.5) {
      const fps = Math.round(frameCountRef.current / Math.max(0.001, elapsedRef.current));
      settings.setPerfStats({
        fps,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
      });
      frameCountRef.current = 0;
      elapsedRef.current = 0;
    }
  });

  useEffect(() => {
    activeSceneMountCount += 1;
    if (pendingGlobalDisposeTimer) {
      clearTimeout(pendingGlobalDisposeTimer);
      pendingGlobalDisposeTimer = null;
    }

    return () => {
      activeSceneMountCount = Math.max(0, activeSceneMountCount - 1);
      // React StrictMode (dev) çift mount döngüsünde canlı GPU kaynaklarını erken yok etme;
      // yalnızca sahne gerçekten unmount edildiğinde (remount olmadığında) belleği temizle.
      pendingGlobalDisposeTimer = setTimeout(() => {
        pendingGlobalDisposeTimer = null;
        if (activeSceneMountCount > 0) return;

        scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) {
            mesh.geometry.dispose();
          }
          if (mesh.material) {
            if (Array.isArray(mesh.material)) {
              for (const m of mesh.material) {
                disposeMaterialWithMaps(m);
              }
            } else {
              disposeMaterialWithMaps(mesh.material);
            }
          }
        });

        disposeCachedTextures();
        disposeTileResources();
        disposeTeaStationGeometries();
        disposeKahvehaneSandalyesiResources();
        disposeVintageRadioResources();
        disposeCafeLifeResources();
        gl.renderLists.dispose();
      }, 150);
    };
  }, [gl, scene]);

  return null;
}

function CafeCeilingLights() {
  const lightsOn = useSocialStore((s) => s.env.lightsOn);
  const graphicsQuality = useSettingsStore((s) => s.graphicsQuality);
  const preset = GRAPHICS_PRESETS[graphicsQuality];

  return (
    <>
      <hemisphereLight args={['#ffe4be', '#362317', lightsOn ? 0.72 : 0.14]} />
      <ambientLight color="#ffd8ad" intensity={lightsOn ? 0.22 : 0.06} />

      {/* Ana Okey Masası Üstü Sarkıt Lamba (Tek Gölge Üreten Ana Işık) */}
      <pointLight
        key={`main_lamp_${preset.shadows}_${preset.shadowMapSize}`}
        position={[0, 2.66, 0]}
        color="#ffcf88"
        intensity={lightsOn ? 14 : 0}
        distance={13}
        decay={1.65}
        castShadow={preset.shadows && lightsOn}
        shadow-mapSize={[preset.shadowMapSize, preset.shadowMapSize]}
        shadow-camera-near={0.35}
        shadow-camera-far={10}
        shadow-bias={-0.0004}
      />

      {/* Çay Ocağı & Yan Masalar Dolgu Işıkları */}
      <pointLight
        position={[-3.3, 2.66, 1.3]}
        color="#ffc77d"
        intensity={lightsOn ? 6.5 : 0}
        distance={9}
        decay={1.8}
      />
      <pointLight
        position={[3.6, 2.66, -0.2]}
        color="#ffc982"
        intensity={lightsOn ? 6.2 : 0}
        distance={10}
        decay={1.8}
      />

      {/* Doğu Pencerelerinden Süzülen Akşamüstü Güneş Işığı (Elektrik kesilince kalır!) */}
      <directionalLight position={[9.5, 4.2, 0.8]} color="#ffbe73" intensity={lightsOn ? 0.9 : 0.52} />
    </>
  );
}

/**
 * Ana 3D KAFE 101 WebGL Sahnesi (yalnızca istemcide render edilir).
 * Grafik kalitesi (Düşük/Orta/Yüksek) ayarına göre DPR ve gölge haritasını dinamik optimize eder.
 */
export function CafeCanvas() {
  const graphicsQuality = useSettingsStore((s) => s.graphicsQuality);
  const preset = GRAPHICS_PRESETS[graphicsQuality];

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const st = useCafeStore.getState();
    if (!st.hasEnteredCafe || st.isPaused || st.scorepadOpen || st.posture !== 'STANDING') return;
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
        shadows={preset.shadows}
        dpr={preset.dpr}
        camera={{ fov: 68, near: 0.06, far: 45, position: [0, 1.62, 3.35] }}
        gl={{
          antialias: graphicsQuality !== 'low',
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <color attach="background" args={['#211610']} />
        <fog attach="fog" args={['#231710', 9, 24]} />

        {/* === SICAK NOSTALJİK KAHVEHANE AYDINLATMASI (ANAHTARLA KONTROL EDİLİR) === */}
        <CafeCeilingLights />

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
          <SceneResourceManager />
        </Suspense>
      </Canvas>
    </div>
  );
}

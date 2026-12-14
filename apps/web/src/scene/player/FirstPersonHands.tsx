'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type * as THREE from 'three';
import {
  FirewoodLogProcedural,
  NewspaperProcedural,
  TespihProcedural,
} from '@/assets/procedural/CafeLifeAssets';
import {
  TeaGlassProcedural,
  TeapotProcedural,
  TeaTrayProcedural,
} from '@/assets/procedural/TeaStationAssets';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useSocialStore } from '@/stores/use-social-store';
import { transientMotion } from '@/stores/use-transient-store';

/**
 * Kamera önünde stilize FPS elleri & kıvrılmış gömlek kolları + elde taşınan 3D nesne.
 * - Yürürken/koşarken doğal salınım
 * - [E] etkileşim uzanması
 * - [F] çay yudumlama animasyonu
 * - [R] şaplak savurma animasyonu
 * - [H] el sallama animasyonu
 * - Çay doldururken çaydanlık eğme animasyonu
 */
export function FirstPersonHands() {
  const { camera } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const walkClockRef = useRef(0);
  const hideFactorRef = useRef(0);

  const localHeldItem = useSocialStore((s) => s.localHeldItem);
  const activePour = useSocialStore((s) => s.activePour);
  const teapot = useSocialStore((s) => s.props.teapot);
  const heldGlass = useSocialStore((s) =>
    s.localHeldItem?.kind === 'tea_glass'
      ? s.props.glasses.find((g) => g.id === s.localHeldItem?.id) ?? null
      : null
  );

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const root = rootRef.current;
    if (!root) return;

    // Kamerayı gecikmesiz takip et
    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);

    const posture = useCafeStore.getState().posture;
    const isSipping = transientMotion.sipImpulse > 0.005;
    const isSeatedSip = posture === 'SEATED' && isSipping && transientMotion.seatedSipGlass !== null;
    const targetHide = posture === 'STANDING' || isSeatedSip ? 0 : 1;
    hideFactorRef.current += (targetHide - hideFactorRef.current) * (1 - Math.exp(-10 * delta));

    const speed = transientMotion.horizontalSpeed;
    const t = clock.getElapsedTime();
    if (speed > 0.25 && transientMotion.isGrounded) {
      walkClockRef.current += delta * (transientMotion.isSprinting ? 13.0 : 8.8);
    }

    // Animasyon dürtülerini söndür
    if (transientMotion.interactImpulse > 0.001) {
      transientMotion.interactImpulse = Math.max(0, transientMotion.interactImpulse - delta * 4.5);
    }
    if (transientMotion.slapSwingImpulse > 0.001) {
      transientMotion.slapSwingImpulse = Math.max(0, transientMotion.slapSwingImpulse - delta * 3.1);
    }
    if (transientMotion.waveImpulse > 0.001) {
      transientMotion.waveImpulse = Math.max(0, transientMotion.waveImpulse - delta * 0.72);
    }
    if (transientMotion.sipImpulse > 0.001) {
      transientMotion.sipImpulse = Math.max(0, transientMotion.sipImpulse - delta * 0.95);
      if (transientMotion.sipImpulse <= 0.001) {
        transientMotion.activeSipGlassId = null;
        transientMotion.seatedSipGlass = null;
      }
    }
    if (transientMotion.pourImpulse > 0.001) {
      transientMotion.pourImpulse = Math.max(0, transientMotion.pourImpulse - delta * 0.9);
    }
    if (transientMotion.tespihClickImpulse > 0.001) {
      transientMotion.tespihClickImpulse = Math.max(
        0,
        transientMotion.tespihClickImpulse - delta * 3.8
      );
    }

    const walkAmp = Math.min(speed / 4.2, 1.15);
    const swayX = Math.cos(walkClockRef.current * 0.5) * 0.016 * walkAmp;
    const swayY = Math.abs(Math.sin(walkClockRef.current * 0.5)) * 0.022 * walkAmp;
    const idleBreath = Math.sin(t * 2.1) * 0.004;
    const reach = Math.sin(transientMotion.interactImpulse * Math.PI) * 0.095;
    const dropY = hideFactorRef.current * -0.35;

    // Şaplak savurma eğrisi (sağdan sola keskin savurma)
    const slapPhase = 1 - transientMotion.slapSwingImpulse;
    const slapActive = transientMotion.slapSwingImpulse > 0.005;
    const slapArc = slapActive ? Math.sin(slapPhase * Math.PI) : 0;
    const slapSweepX = slapActive ? Math.cos(slapPhase * Math.PI) * 0.24 - 0.14 : 0;

    // El sallama eğrisi
    const waveEnv =
      transientMotion.waveImpulse > 0.005
        ? Math.sin(Math.min(1, transientMotion.waveImpulse * 2.5) * Math.PI * 0.5) *
          Math.min(1, transientMotion.waveImpulse * 3)
        : 0;
    const waveOsc = waveEnv > 0.01 ? Math.sin(t * 14) * 0.22 * waveEnv : 0;

    // İçecek yudumlama eğrisi (bardağı ağza kaldır -> beklet & iç -> yavaşça indir)
    const sipT = 1 - transientMotion.sipImpulse;
    const sipArc =
      transientMotion.sipImpulse > 0.005
        ? sipT < 0.3
          ? Math.sin((sipT / 0.3) * (Math.PI / 2))
          : sipT < 0.72
            ? 1
            : Math.cos(((sipT - 0.72) / 0.28) * (Math.PI / 2))
        : 0;
    const sipTilt =
      transientMotion.sipImpulse > 0.005 && sipT >= 0.25 && sipT <= 0.78
        ? Math.sin(((sipT - 0.25) / 0.53) * Math.PI)
        : 0;

    // Çay dökme eğrisi & tespih ritmik çekme hareketi
    const pourArc = Math.sin(transientMotion.pourImpulse * Math.PI);
    const tespihArc = Math.sin(transientMotion.tespihClickImpulse * Math.PI);
    const holdingTespih = useSocialStore.getState().localHeldItem?.kind === 'tespih';
    const tespihIdleSway = holdingTespih ? Math.sin(t * 4.2) * 0.14 : 0;

    if (leftHandRef.current) {
      leftHandRef.current.position.set(
        -0.27 + swayX,
        -0.285 - swayY + idleBreath + dropY,
        -0.41
      );
      leftHandRef.current.rotation.set(0.24 + swayY * 1.4, 0.26, -0.16);
    }

    if (rightHandRef.current) {
      const hasHeld =
        Boolean(useSocialStore.getState().localHeldItem) || isSeatedSip;
      const baseX = hasHeld ? 0.24 : 0.27;
      const baseY = hasHeld ? -0.255 : -0.285;
      const baseZ = hasHeld ? -0.44 : -0.41;

      rightHandRef.current.position.set(
        baseX + swayX + slapSweepX - sipArc * 0.19 + waveEnv * 0.04,
        baseY - swayY + idleBreath + reach * 0.3 + dropY + slapArc * 0.08 + sipArc * 0.2 + waveEnv * 0.16 + tespihArc * 0.04,
        baseZ - reach - slapArc * 0.14 + sipArc * 0.16 - pourArc * 0.08
      );
      rightHandRef.current.rotation.set(
        0.24 + reach * 1.8 + sipArc * 0.32 + sipTilt * 0.36 - waveEnv * 0.55 - pourArc * 0.35 + tespihArc * 0.38,
        -0.26 + slapArc * 1.15 - sipArc * 0.28,
        0.16 - slapArc * 0.95 + sipTilt * 0.24 + waveOsc - pourArc * 0.48 + tespihIdleSway + tespihArc * 0.3
      );
    }

    root.visible = hideFactorRef.current < 0.96;
  });

  const isPouringNow =
    localHeldItem?.kind === 'teapot' &&
    (activePour !== null ||
      (teapot.pouringUntilMs !== null && Date.now() < teapot.pouringUntilMs));
  const posture = useCafeStore((s) => s.posture);
  const seatedSip =
    posture === 'SEATED' && transientMotion.sipImpulse > 0.01 ? transientMotion.seatedSipGlass : null;

  return (
    <group ref={rootRef} name="fps_hands" userData={{ ignoreRaycast: true }}>
      {/* Sol Kol & El */}
      <group ref={leftHandRef} position={[-0.25, -0.24, -0.38]}>
        <mesh position={[0, -0.02, 0.16]} rotation={[Math.PI / 2, 0, 0]} userData={{ ignoreRaycast: true }}>
          <cylinderGeometry args={[0.044, 0.052, 0.22, 12]} />
          <meshStandardMaterial color="#d9ccb8" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]} userData={{ ignoreRaycast: true }}>
          <cylinderGeometry args={[0.032, 0.038, 0.14, 12]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.68} />
        </mesh>
        <mesh position={[0, 0.005, -0.068]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[0.062, 0.034, 0.088]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.65} />
        </mesh>
        <mesh position={[0.036, 0.012, -0.055]} rotation={[0, -0.35, -0.2]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[0.022, 0.02, 0.048]} />
          <meshStandardMaterial color="#d39b74" roughness={0.65} />
        </mesh>
      </group>

      {/* Sağ Kol, El & Taşınan 3D Nesne */}
      <group ref={rightHandRef} position={[0.25, -0.24, -0.38]}>
        <mesh position={[0, -0.02, 0.16]} rotation={[Math.PI / 2, 0, 0]} userData={{ ignoreRaycast: true }}>
          <cylinderGeometry args={[0.044, 0.052, 0.22, 12]} />
          <meshStandardMaterial color="#d9ccb8" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]} userData={{ ignoreRaycast: true }}>
          <cylinderGeometry args={[0.032, 0.038, 0.14, 12]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.68} />
        </mesh>
        <mesh position={[0, 0.005, -0.068]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[0.062, 0.034, 0.088]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.65} />
        </mesh>
        <mesh position={[-0.036, 0.012, -0.055]} rotation={[0, 0.35, 0.2]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[0.022, 0.02, 0.048]} />
          <meshStandardMaterial color="#d39b74" roughness={0.65} />
        </mesh>

        {/* Elde Taşınan 3D Çaydanlık */}
        {localHeldItem?.kind === 'teapot' && (
          <group
            position={[-0.02, -0.08, -0.14]}
            rotation={[-0.22, -Math.PI * 0.45, 0]}
            scale={[0.82, 0.82, 0.82]}
            userData={{ ignoreRaycast: true }}
          >
            <TeapotProcedural
              steamIntensity={teapot.isBrewed ? 0.8 : teapot.temperature > 45 ? 0.35 : 0}
              isPouring={isPouringNow}
            />
          </group>
        )}

        {/* Elde Taşınan 3D İnce Belli Çay Bardağı & Tabak (Ayakta veya Masada Yudumlarken) */}
        {((localHeldItem?.kind === 'tea_glass' && heldGlass) || seatedSip) && (
          <group
            position={[-0.01, 0.015, -0.095]}
            rotation={[-0.22, 0.2, 0]}
            scale={[1.05, 1.05, 1.05]}
            userData={{ ignoreRaycast: true }}
          >
            <TeaGlassProcedural
              fillLevel={heldGlass ? heldGlass.fillLevel : seatedSip!.fillLevel}
              isHot={heldGlass ? heldGlass.temperature > 55 : true}
              beverage={heldGlass ? heldGlass.beverage : seatedSip!.beverage}
            />
          </group>
        )}

        {/* Elde Taşınan 3D Askılı Çay Tepsisi */}
        {localHeldItem?.kind === 'tea_tray' && (
          <group
            position={[-0.02, -0.25, -0.12]}
            rotation={[-0.2, 0.25, 0]}
            scale={[0.88, 0.88, 0.88]}
            userData={{ ignoreRaycast: true }}
          >
            <TeaTrayProcedural />
          </group>
        )}

        {/* Elde Taşınan 3D Meşe Odunu Kütüğü */}
        {localHeldItem?.kind === 'firewood' && (
          <group
            position={[-0.02, 0.01, -0.12]}
            rotation={[0.35, 0.55, 0.15]}
            userData={{ ignoreRaycast: true }}
          >
            <FirewoodLogProcedural />
          </group>
        )}

        {/* Elde Taşınan ve Sallanan 3D Kehribar Tespih */}
        {localHeldItem?.kind === 'tespih' && (
          <group
            position={[-0.01, 0.005, -0.095]}
            rotation={[0.15, 0.2, 0]}
            scale={[1.15, 1.15, 1.15]}
            userData={{ ignoreRaycast: true }}
          >
            <TespihProcedural variant="hand" />
          </group>
        )}

        {/* Elde Taşınan 3D Katlı Kahvehane Gazetesi */}
        {localHeldItem?.kind === 'newspaper' && (
          <group
            position={[-0.04, 0.02, -0.14]}
            rotation={[0.52, -0.18, 0.12]}
            scale={[1.05, 1.05, 1.05]}
            userData={{ ignoreRaycast: true }}
          >
            <NewspaperProcedural />
          </group>
        )}
      </group>
    </group>
  );
}

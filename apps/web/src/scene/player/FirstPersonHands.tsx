'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type * as THREE from 'three';
import { useCafeStore } from '@/stores/use-cafe-store';
import { transientMotion } from '@/stores/use-transient-store';

/**
 * Kamera önünde stilize FPS elleri & kıvrılmış gömlek kolları.
 * Yürürken/koşarken doğal salınım, [E] etkileşiminde kısa uzanma tepkisi verir.
 */
export function FirstPersonHands() {
  const { camera } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const walkClockRef = useRef(0);
  const hideFactorRef = useRef(0);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const root = rootRef.current;
    if (!root) return;

    // Kamerayı gecikmesiz takip et
    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);

    const posture = useCafeStore.getState().posture;
    const targetHide = posture === 'STANDING' ? 0 : 1;
    hideFactorRef.current += (targetHide - hideFactorRef.current) * (1 - Math.exp(-10 * delta));

    const speed = transientMotion.horizontalSpeed;
    const t = clock.getElapsedTime();
    if (speed > 0.25 && transientMotion.isGrounded) {
      walkClockRef.current += delta * (transientMotion.isSprinting ? 13.0 : 8.8);
    }

    // Etkileşim uzanma dürtüsünü söndür
    if (transientMotion.interactImpulse > 0.001) {
      transientMotion.interactImpulse = Math.max(0, transientMotion.interactImpulse - delta * 4.5);
    }

    const walkAmp = Math.min(speed / 4.2, 1.15);
    const swayX = Math.cos(walkClockRef.current * 0.5) * 0.016 * walkAmp;
    const swayY = Math.abs(Math.sin(walkClockRef.current * 0.5)) * 0.022 * walkAmp;
    const idleBreath = Math.sin(t * 2.1) * 0.004;
    const reach = Math.sin(transientMotion.interactImpulse * Math.PI) * 0.095;
    const dropY = hideFactorRef.current * -0.35;

    if (leftHandRef.current) {
      leftHandRef.current.position.set(
        -0.27 + swayX,
        -0.285 - swayY + idleBreath + dropY,
        -0.41
      );
      leftHandRef.current.rotation.set(0.24 + swayY * 1.4, 0.26, -0.16);
    }

    if (rightHandRef.current) {
      rightHandRef.current.position.set(
        0.27 + swayX,
        -0.285 - swayY + idleBreath + reach * 0.3 + dropY,
        -0.41 - reach
      );
      rightHandRef.current.rotation.set(0.24 + reach * 1.8, -0.26, 0.16);
    }

    root.visible = hideFactorRef.current < 0.96;
  });

  return (
    <group ref={rootRef} name="fps_hands" userData={{ ignoreRaycast: true }}>
      {/* Sol Kol & El */}
      <group ref={leftHandRef} position={[-0.25, -0.24, -0.38]}>
        {/* Kıvrılmış Kahvehane Gömlek Kolu */}
        <mesh position={[0, -0.02, 0.16]} rotation={[Math.PI / 2, 0, 0]} userData={{ ignoreRaycast: true }}>
          <cylinderGeometry args={[0.044, 0.052, 0.22, 12]} />
          <meshStandardMaterial color="#d9ccb8" roughness={0.85} />
        </mesh>
        {/* Ön Kol */}
        <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]} userData={{ ignoreRaycast: true }}>
          <cylinderGeometry args={[0.032, 0.038, 0.14, 12]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.68} />
        </mesh>
        {/* Avuç / El */}
        <mesh position={[0, 0.005, -0.068]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[0.062, 0.034, 0.088]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.65} />
        </mesh>
        {/* Başparmak */}
        <mesh position={[0.036, 0.012, -0.055]} rotation={[0, -0.35, -0.2]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[0.022, 0.02, 0.048]} />
          <meshStandardMaterial color="#d39b74" roughness={0.65} />
        </mesh>
      </group>

      {/* Sağ Kol & El */}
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
      </group>
    </group>
  );
}

'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { OKEY_SEATS } from '@kafe101/shared';
import type { PlayerSeatIndex } from '@kafe101/okey-engine';
import {
  applyClampedSeatedPose,
  SEATED_IDLE_POSE,
  type SeatedAvatarRigRefs,
  SeatedPatronAvatar,
} from '@/scene/shared/SeatedPatronAvatar';

interface BotAvatar3DProps {
  seatIndex: PlayerSeatIndex;
  displayName: string;
  isActiveTurn: boolean;
}

const BOT_STYLE: Record<number, { vest: string; shirt: string; hair: string; hasGlasses: boolean }> = {
  0: { vest: '#5b3124', shirt: '#e8dec8', hair: '#3b3330', hasGlasses: false },
  1: { vest: '#1f4434', shirt: '#e6e2d8', hair: '#6b6560', hasGlasses: true },
  2: { vest: '#2a3754', shirt: '#ece6d8', hair: '#2b2421', hasGlasses: false },
  3: { vest: '#63411e', shirt: '#e7dcc8', hair: '#8d867e', hasGlasses: true },
};

/**
 * Boş sandalyelerde oturan stilize 3D kahvehane müdavimi (Bot) avatarı.
 */
export function BotAvatar3D({ seatIndex, isActiveTurn }: BotAvatar3DProps) {
  const seat = OKEY_SEATS[seatIndex]!;
  const style = BOT_STYLE[seatIndex] ?? BOT_STYLE[0]!;
  const rigRef = useRef<SeatedAvatarRigRefs | null>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const yaw = useMemo(() => seat.chairRotationY, [seat.chairRotationY]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const damp = 1 - Math.exp(-6 * dt);
    const t = clock.getElapsedTime() + seatIndex * 1.3;

    applyClampedSeatedPose(
      rigRef.current,
      {
        torsoLean: (isActiveTurn ? -0.1 : -0.055) + Math.sin(t * 1.9) * 0.014,
        rightShoulderRx: isActiveTurn
          ? 1.02 + Math.sin(t * 2.4) * 0.07
          : SEATED_IDLE_POSE.shoulderRx + Math.sin(t * 1.2) * 0.03,
        rightElbowRx: isActiveTurn
          ? 0.68 - Math.sin(t * 2.4) * 0.08
          : SEATED_IDLE_POSE.elbowRx,
        rightShoulderRz: isActiveTurn ? -0.18 : SEATED_IDLE_POSE.rightShoulderRz,
        leftShoulderRx: SEATED_IDLE_POSE.shoulderRx + Math.cos(t * 1.1) * 0.02,
        leftElbowRx: SEATED_IDLE_POSE.elbowRx,
        leftShoulderRz: SEATED_IDLE_POSE.leftShoulderRz,
        headPitch: isActiveTurn ? -0.25 : -0.21,
        headYaw: Math.sin(t * 0.8 + seatIndex) * (isActiveTurn ? 0.08 : 0.18),
      },
      damp
    );

    if (ringRef.current) {
      const pulse = 0.88 + Math.sin(t * 4.5) * 0.12;
      ringRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group
      name={`bot_avatar_${seatIndex}`}
      position={[seat.chairPosition[0], 0, seat.chairPosition[2]]}
      rotation={[0, yaw, 0]}
    >
      <SeatedPatronAvatar
        style={{
          vest: style.vest,
          shirt: style.shirt,
          pants: '#27262b',
          hair: style.hair,
          skin: '#dba47e',
          hasGlasses: style.hasGlasses,
          hasMustache: true,
        }}
        onRigReady={(refs) => {
          rigRef.current = refs;
        }}
      />

      {/* Sıra Kimdeyse Baş Üstünde Sıcak Altın Halka */}
      {isActiveTurn && (
        <mesh ref={ringRef} position={[0, 1.46, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.12, 0.012, 8, 24]} />
          <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.9} />
        </mesh>
      )}
    </group>
  );
}

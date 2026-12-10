'use client';

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';
import { OKEY_SEATS } from '@kafe101/shared';
import type { PlayerSeatIndex } from '@kafe101/okey-engine';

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
  const torsoRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const yaw = useMemo(() => seat.chairRotationY, [seat.chairRotationY]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + seatIndex * 1.3;
    if (torsoRef.current) {
      // Hafif nefes alma ve sırası gelince öne eğilme
      const lean = isActiveTurn ? -0.1 : -0.02;
      torsoRef.current.rotation.x = lean + Math.sin(t * 1.9) * 0.015;
    }
    if (ringRef.current) {
      const pulse = 0.88 + Math.sin(t * 4.5) * 0.12;
      ringRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group
      name={`bot_avatar_${seatIndex}`}
      position={[seat.chairPosition[0], 0.49, seat.chairPosition[2]]}
      rotation={[0, yaw, 0]}
    >
      {/* Kalça / Oturan Bacaklar */}
      <mesh position={[0, 0.055, -0.06]} castShadow>
        <boxGeometry args={[0.31, 0.11, 0.28]} />
        <meshStandardMaterial color="#27262b" roughness={0.85} />
      </mesh>
      {/* Sol & Sağ Diz / Alt Bacak */}
      <mesh position={[-0.095, -0.15, -0.18]} castShadow>
        <boxGeometry args={[0.1, 0.34, 0.1]} />
        <meshStandardMaterial color="#232227" roughness={0.85} />
      </mesh>
      <mesh position={[0.095, -0.15, -0.18]} castShadow>
        <boxGeometry args={[0.1, 0.34, 0.1]} />
        <meshStandardMaterial color="#232227" roughness={0.85} />
      </mesh>

      {/* Üst Gövde + Kafa */}
      <group ref={torsoRef} position={[0, 0.1, 0.02]}>
        {/* Gömlek / Yelek Gövde */}
        <mesh position={[0, 0.21, 0]} castShadow>
          <boxGeometry args={[0.34, 0.4, 0.2]} />
          <meshStandardMaterial color={style.vest} roughness={0.78} />
        </mesh>
        {/* Gömlek Yaka / Ön Detay */}
        <mesh position={[0, 0.28, -0.095]}>
          <boxGeometry args={[0.14, 0.24, 0.025]} />
          <meshStandardMaterial color={style.shirt} roughness={0.82} />
        </mesh>

        {/* Kollar (Omuzdan Masaya Doğru İnen) */}
        <mesh position={[-0.19, 0.22, -0.12]} rotation={[-2.18, 0, -0.08]} castShadow>
          <cylinderGeometry args={[0.044, 0.038, 0.27, 10]} />
          <meshStandardMaterial color={style.shirt} roughness={0.8} />
        </mesh>
        <mesh position={[0.19, 0.22, -0.12]} rotation={[-2.18, 0, 0.08]} castShadow>
          <cylinderGeometry args={[0.044, 0.038, 0.27, 10]} />
          <meshStandardMaterial color={style.shirt} roughness={0.8} />
        </mesh>
        {/* Eller */}
        <mesh position={[-0.175, 0.135, -0.24]}>
          <sphereGeometry args={[0.036, 10, 10]} />
          <meshStandardMaterial color="#d9a37d" roughness={0.68} />
        </mesh>
        <mesh position={[0.175, 0.135, -0.24]}>
          <sphereGeometry args={[0.036, 10, 10]} />
          <meshStandardMaterial color="#d9a37d" roughness={0.68} />
        </mesh>

        {/* Boyun & Kafa */}
        <mesh position={[0, 0.44, -0.01]}>
          <cylinderGeometry args={[0.052, 0.058, 0.08, 10]} />
          <meshStandardMaterial color="#d59e77" roughness={0.7} />
        </mesh>
        <group position={[0, 0.56, -0.02]} rotation={[0.16, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.18, 0.21, 0.19]} />
            <meshStandardMaterial color="#dba47e" roughness={0.68} />
          </mesh>
          {/* Saç */}
          <mesh position={[0, 0.095, 0.01]}>
            <boxGeometry args={[0.19, 0.055, 0.2]} />
            <meshStandardMaterial color={style.hair} roughness={0.85} />
          </mesh>
          {/* Gözler (-Z yüz yönü) */}
          <mesh position={[-0.042, 0.02, -0.097]}>
            <boxGeometry args={[0.022, 0.018, 0.01]} />
            <meshStandardMaterial color="#1b1817" />
          </mesh>
          <mesh position={[0.042, 0.02, -0.097]}>
            <boxGeometry args={[0.022, 0.018, 0.01]} />
            <meshStandardMaterial color="#1b1817" />
          </mesh>
          {/* Gözlük */}
          {style.hasGlasses && (
            <mesh position={[0, 0.02, -0.102]}>
              <boxGeometry args={[0.145, 0.03, 0.008]} />
              <meshStandardMaterial color="#b4893e" roughness={0.35} metalness={0.75} />
            </mesh>
          )}
          {/* Klasik Bıyık */}
          <mesh position={[0, -0.032, -0.1]}>
            <boxGeometry args={[0.085, 0.022, 0.016]} />
            <meshStandardMaterial color={style.hair} roughness={0.88} />
          </mesh>
        </group>
      </group>

      {/* Sıra Kimdeyse Baş Üstünde Sıcak Altın Halka */}
      {isActiveTurn && (
        <mesh ref={ringRef} position={[0, 0.9, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.12, 0.012, 8, 24]} />
          <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.9} />
        </mesh>
      )}
    </group>
  );
}

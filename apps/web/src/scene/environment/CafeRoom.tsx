'use client';

import { memo, useMemo } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { CAFE_ROOM, ENTRANCE_DOOR } from '@kafe101/shared';
import {
  getPlasterTexture,
  getWainscotingTexture,
  getWoodFloorTexture,
} from '@/assets/textures';

interface WindowFrameProps {
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  withLightShaft?: boolean;
}

function MullionedWindow({
  position,
  rotationY = 0,
  width = 1.85,
  height = 1.95,
  withLightShaft = true,
}: WindowFrameProps) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Dışarıdan Gelen Sıcak Akşamüstü Gökyüzü Camı */}
      <mesh position={[0, 0, -0.02]}>
        <planeGeometry args={[width - 0.14, height - 0.14]} />
        <meshStandardMaterial
          color="#ffdca0"
          emissive="#ffae52"
          emissiveIntensity={1.25}
          roughness={0.2}
        />
      </mesh>

      {/* Dış Ahşap Pencere Çerçevesi */}
      <mesh position={[0, height / 2 - 0.045, 0.02]}>
        <boxGeometry args={[width, 0.09, 0.1]} />
        <meshStandardMaterial color="#3c2212" roughness={0.55} />
      </mesh>
      <mesh position={[0, -height / 2 + 0.045, 0.03]}>
        <boxGeometry args={[width + 0.1, 0.09, 0.14]} />
        <meshStandardMaterial color="#3c2212" roughness={0.55} />
      </mesh>
      <mesh position={[-width / 2 + 0.045, 0, 0.02]}>
        <boxGeometry args={[0.09, height, 0.1]} />
        <meshStandardMaterial color="#3c2212" roughness={0.55} />
      </mesh>
      <mesh position={[width / 2 - 0.045, 0, 0.02]}>
        <boxGeometry args={[0.09, height, 0.1]} />
        <meshStandardMaterial color="#3c2212" roughness={0.55} />
      </mesh>

      {/* İç Ahşap Kayıtlar (Klasik 6 Bölmeli Pencere) */}
      <mesh position={[0, 0, 0.025]}>
        <boxGeometry args={[0.045, height - 0.1, 0.05]} />
        <meshStandardMaterial color="#4a2b17" roughness={0.55} />
      </mesh>
      <mesh position={[0, height * 0.18, 0.025]}>
        <boxGeometry args={[width - 0.1, 0.04, 0.05]} />
        <meshStandardMaterial color="#4a2b17" roughness={0.55} />
      </mesh>
      <mesh position={[0, -height * 0.18, 0.025]}>
        <boxGeometry args={[width - 0.1, 0.04, 0.05]} />
        <meshStandardMaterial color="#4a2b17" roughness={0.55} />
      </mesh>

      {/* Yan Tül Perdeler */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * (width / 2 - 0.2), 0.02, 0.08]}
          userData={{ ignoreRaycast: true }}
        >
          <boxGeometry args={[0.34, height + 0.08, 0.035]} />
          <meshStandardMaterial
            color="#f5e6cc"
            roughness={0.95}
            transparent
            opacity={0.78}
          />
        </mesh>
      ))}
      {/* Korniş Çubuğu */}
      <mesh position={[0, height / 2 + 0.07, 0.085]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.015, 0.015, width + 0.3, 10]} />
        <meshStandardMaterial color="#b3873b" roughness={0.35} metalness={0.78} />
      </mesh>

      {/* Pencereden İçeri Süzülen Sıcak Güneş Huzmesi */}
      {withLightShaft && (
        <mesh
          position={[0, -0.82, 1.15]}
          rotation={[0.56, 0, 0]}
          userData={{ ignoreRaycast: true }}
        >
          <boxGeometry args={[width * 0.72, 0.28, 2.35]} />
          <meshBasicMaterial
            color="#ffc97a"
            transparent
            opacity={0.04}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

/**
 * 3D Türk Kahvehanesi mimari kabuğu:
 * Ahşap tahta zemin, lambri duvarlar, sıcak sıva, tavan kirişleri,
 * pencereler, ışık huzmeleri, kapı dış eşiği ve tam Rapier çarpışma sınırları.
 */
export const CafeRoom = memo(function CafeRoom() {
  const floorTex = useMemo(() => getWoodFloorTexture(), []);
  const lambriTex = useMemo(() => getWainscotingTexture(), []);
  const plasterTex = useMemo(() => getPlasterTexture(), []);

  const W = CAFE_ROOM.width; // 12
  const H = CAFE_ROOM.height; // 3.8
  const D = CAFE_ROOM.depth; // 10
  const T = CAFE_ROOM.wallThickness; // 0.24
  const lambriH = 1.24;
  const plasterH = H - lambriH;

  const doorHalfW = ENTRANCE_DOOR.width / 2; // 0.65
  const sideWallWidth = W / 2 - doorHalfW; // 5.35
  const sideWallCenterX = doorHalfW + sideWallWidth / 2; // 3.325
  const transomH = H - ENTRANCE_DOOR.height; // 1.5

  return (
    <group name="cafe_room_shell">
      {/* === FİZİKSEL ZEMİN & DUVAR COLLIDER'LARI === */}
      <RigidBody type="fixed" colliders={false} friction={0.8}>
        {/* İç Mekân + Kapı Önü Veranda Zemini (Üst yüzeyi tam y=0) */}
        <CuboidCollider args={[W / 2 + 0.5, 0.1, D / 2 + 2.8]} position={[0, -0.1, 1.2]} />
        {/* Tavan */}
        <CuboidCollider args={[W / 2, 0.1, D / 2]} position={[0, H + 0.1, 0]} />
        {/* Kuzey Duvarı */}
        <CuboidCollider args={[W / 2, H / 2, T / 2]} position={[0, H / 2, -D / 2]} />
        {/* Batı Duvarı */}
        <CuboidCollider args={[T / 2, H / 2, D / 2]} position={[-W / 2, H / 2, 0]} />
        {/* Doğu Duvarı */}
        <CuboidCollider args={[T / 2, H / 2, D / 2]} position={[W / 2, H / 2, 0]} />
        {/* Güney Duvarı (Kapı açıklığı hariç sol, sağ ve üst lento) */}
        <CuboidCollider
          args={[sideWallWidth / 2, H / 2, T / 2]}
          position={[-sideWallCenterX, H / 2, D / 2]}
        />
        <CuboidCollider
          args={[sideWallWidth / 2, H / 2, T / 2]}
          position={[sideWallCenterX, H / 2, D / 2]}
        />
        <CuboidCollider
          args={[doorHalfW, transomH / 2, T / 2]}
          position={[0, ENTRANCE_DOOR.height + transomH / 2, D / 2]}
        />
        {/* Dış Veranda Güvenlik Sınırları (Kapı açılınca dışarı adım atılabilir ama boşluğa düşülmez) */}
        <CuboidCollider args={[3.0, 1.5, 0.15]} position={[0, 1.5, D / 2 + 2.5]} />
        <CuboidCollider args={[0.15, 1.5, 1.4]} position={[-2.7, 1.5, D / 2 + 1.25]} />
        <CuboidCollider args={[0.15, 1.5, 1.4]} position={[2.7, 1.5, D / 2 + 1.25]} />
      </RigidBody>

      {/* === AHŞAP ZEMİN === */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={floorTex} roughness={0.78} metalness={0.04} />
      </mesh>

      {/* Kapı Önü Dış Arnavut Kaldırımı Eşik & Akşam Sokak Feneri */}
      <group position={[0, 0, D / 2 + 1.35]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} receiveShadow>
          <planeGeometry args={[5.8, 2.7]} />
          <meshStandardMaterial color="#49423a" roughness={0.92} />
        </mesh>
        {/* Kapı Önü Pas Pası */}
        <mesh position={[0, 0.008, -0.82]} receiveShadow>
          <boxGeometry args={[1.22, 0.016, 0.62]} />
          <meshStandardMaterial color="#6e3c24" roughness={0.95} />
        </mesh>
        {/* Dış Fener */}
        <mesh position={[0, 2.68, -1.16]}>
          <sphereGeometry args={[0.1, 12, 12]} />
          <meshStandardMaterial
            color="#ffe5ad"
            emissive="#ffae42"
            emissiveIntensity={2.6}
          />
        </mesh>
        {/* Dış Akşam Arka Planı (Ufuk) */}
        <mesh position={[0, 1.6, 1.32]}>
          <boxGeometry args={[6.4, 3.8, 0.1]} />
          <meshStandardMaterial color="#231c2c" roughness={0.95} />
        </mesh>
      </group>

      {/* === TAVAN & AHŞAP KİRİŞLER === */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, H, 0]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#3c2618" roughness={0.85} />
      </mesh>
      {[-3.6, -1.8, 0, 1.8, 3.6].map((bz, idx) => (
        <mesh key={idx} position={[0, H - 0.11, bz]} castShadow>
          <boxGeometry args={[W, 0.22, 0.18]} />
          <meshStandardMaterial color="#2d1a0f" roughness={0.72} />
        </mesh>
      ))}

      {/* === KUZEY DUVARI (Z = -5) === */}
      <group position={[0, 0, -D / 2]}>
        <mesh position={[0, lambriH / 2, 0]} receiveShadow>
          <boxGeometry args={[W, lambriH, T]} />
          <meshStandardMaterial map={lambriTex} roughness={0.68} />
        </mesh>
        <mesh position={[0, lambriH + plasterH / 2, 0]} receiveShadow>
          <boxGeometry args={[W, plasterH, T]} />
          <meshStandardMaterial map={plasterTex} roughness={0.88} />
        </mesh>
        {/* Ahşap Süpürgelik & Orta Çıta */}
        <mesh position={[0, lambriH, T / 2 + 0.02]}>
          <boxGeometry args={[W, 0.06, 0.05]} />
          <meshStandardMaterial color="#331d10" roughness={0.55} />
        </mesh>
      </group>

      {/* === BATI DUVARI (X = -6) === */}
      <group position={[-W / 2, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, lambriH / 2, 0]} receiveShadow>
          <boxGeometry args={[D, lambriH, T]} />
          <meshStandardMaterial map={lambriTex} roughness={0.68} />
        </mesh>
        <mesh position={[0, lambriH + plasterH / 2, 0]} receiveShadow>
          <boxGeometry args={[D, plasterH, T]} />
          <meshStandardMaterial map={plasterTex} roughness={0.88} />
        </mesh>
        <mesh position={[0, lambriH, T / 2 + 0.02]}>
          <boxGeometry args={[D, 0.06, 0.05]} />
          <meshStandardMaterial color="#331d10" roughness={0.55} />
        </mesh>
      </group>

      {/* === DOĞU DUVARI (X = +6) + 2 BÜYÜK PENCERE === */}
      <group position={[W / 2, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, lambriH / 2, 0]} receiveShadow>
          <boxGeometry args={[D, lambriH, T]} />
          <meshStandardMaterial map={lambriTex} roughness={0.68} />
        </mesh>
        <mesh position={[0, lambriH + plasterH / 2, 0]} receiveShadow>
          <boxGeometry args={[D, plasterH, T]} />
          <meshStandardMaterial map={plasterTex} roughness={0.88} />
        </mesh>
        <mesh position={[0, lambriH, T / 2 + 0.02]}>
          <boxGeometry args={[D, 0.06, 0.05]} />
          <meshStandardMaterial color="#331d10" roughness={0.55} />
        </mesh>

        {/* Doğu Pencereleri (Sıcak Akşamüstü Güneşi İçeri Sızar) */}
        <MullionedWindow position={[-2.2, 2.08, T / 2 + 0.03]} />
        <MullionedWindow position={[2.2, 2.08, T / 2 + 0.03]} />
      </group>

      {/* === GÜNEY DUVARI (Z = +5) — KAPI BOŞLUĞU + 2 SOKAK PENCERESİ === */}
      {/* Sol Bölüm */}
      <group position={[-sideWallCenterX, 0, D / 2]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, lambriH / 2, 0]} receiveShadow>
          <boxGeometry args={[sideWallWidth, lambriH, T]} />
          <meshStandardMaterial map={lambriTex} roughness={0.68} />
        </mesh>
        <mesh position={[0, lambriH + plasterH / 2, 0]} receiveShadow>
          <boxGeometry args={[sideWallWidth, plasterH, T]} />
          <meshStandardMaterial map={plasterTex} roughness={0.88} />
        </mesh>
        <MullionedWindow
          position={[0.35, 2.08, T / 2 + 0.03]}
          width={1.7}
          height={1.85}
          withLightShaft={false}
        />
      </group>

      {/* Sağ Bölüm */}
      <group position={[sideWallCenterX, 0, D / 2]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, lambriH / 2, 0]} receiveShadow>
          <boxGeometry args={[sideWallWidth, lambriH, T]} />
          <meshStandardMaterial map={lambriTex} roughness={0.68} />
        </mesh>
        <mesh position={[0, lambriH + plasterH / 2, 0]} receiveShadow>
          <boxGeometry args={[sideWallWidth, plasterH, T]} />
          <meshStandardMaterial map={plasterTex} roughness={0.88} />
        </mesh>
        <MullionedWindow
          position={[-0.35, 2.08, T / 2 + 0.03]}
          width={1.7}
          height={1.85}
          withLightShaft={false}
        />
      </group>

      {/* Kapı Üstü Lento Duvarı */}
      <mesh position={[0, ENTRANCE_DOOR.height + transomH / 2, D / 2]} receiveShadow>
        <boxGeometry args={[ENTRANCE_DOOR.width + 0.04, transomH, T]} />
        <meshStandardMaterial map={plasterTex} roughness={0.88} />
      </mesh>

      {/* Ahşap Kapı Pervaz Çerçevesi */}
      <mesh position={[-doorHalfW - 0.04, ENTRANCE_DOOR.height / 2, D / 2]}>
        <boxGeometry args={[0.09, ENTRANCE_DOOR.height, T + 0.06]} />
        <meshStandardMaterial color="#321c0f" roughness={0.52} />
      </mesh>
      <mesh position={[doorHalfW + 0.04, ENTRANCE_DOOR.height / 2, D / 2]}>
        <boxGeometry args={[0.09, ENTRANCE_DOOR.height, T + 0.06]} />
        <meshStandardMaterial color="#321c0f" roughness={0.52} />
      </mesh>
      <mesh position={[0, ENTRANCE_DOOR.height + 0.045, D / 2]}>
        <boxGeometry args={[ENTRANCE_DOOR.width + 0.24, 0.1, T + 0.06]} />
        <meshStandardMaterial color="#321c0f" roughness={0.52} />
      </mesh>
    </group>
  );
});

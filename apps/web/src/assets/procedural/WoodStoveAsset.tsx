'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useSocialStore } from '@/stores/use-social-store';
import type { AssetRenderProps } from '../registry';

/**
 * Geleneksel Türk kuzine / odun sobası:
 * - Odun atılınca 60 sn güçlenen turuncu kor ışığı (flicker) + açılan döküm kapak
 * - Tavana uzanan dirsekli siyah soba borusu
 * - Yanında metal odun kovası, meşe kütükleri, kömür küreği ve maşa
 */
export function WoodStoveProcedural(_props: AssetRenderProps) {
  const fireLightRef = useRef<THREE.PointLight>(null);
  const emberMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const fireDoorRef = useRef<THREE.Group>(null);
  const smokeGroupRef = useRef<THREE.Group>(null);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const env = useSocialStore.getState().env;
    const now = Date.now();
    const isBoosted = Boolean(env.stoveFireBoostUntilMs && now < env.stoveFireBoostUntilMs);
    const doorOpening = Boolean(env.stoveDoorOpenUntilMs && now < env.stoveDoorOpenUntilMs);

    // Doğal kor titreşimi (odun atıldığında daha canlı & güçlü!)
    const speedMult = isBoosted ? 1.65 : 1;
    const flicker =
      Math.sin(t * 7.3 * speedMult) * 0.24 +
      Math.sin(t * 15.1 * speedMult + 1.4) * 0.14 +
      Math.cos(t * 3.2) * 0.16;

    if (fireLightRef.current) {
      const baseIntensity = isBoosted ? 5.6 : 3.1;
      const targetDist = isBoosted ? 10.5 : 7.5;
      fireLightRef.current.intensity = THREE.MathUtils.lerp(
        fireLightRef.current.intensity,
        baseIntensity + flicker * (isBoosted ? 1.8 : 1.1),
        1 - Math.exp(-8 * dt)
      );
      fireLightRef.current.distance = THREE.MathUtils.lerp(
        fireLightRef.current.distance,
        targetDist,
        1 - Math.exp(-5 * dt)
      );
    }
    if (emberMatRef.current) {
      const targetEmissive = (isBoosted ? 4.2 : 2.4) + flicker * (isBoosted ? 1.4 : 0.9);
      emberMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        emberMatRef.current.emissiveIntensity,
        targetEmissive,
        1 - Math.exp(-8 * dt)
      );
    }
    if (fireDoorRef.current) {
      const targetRot = doorOpening ? -1.05 : 0;
      fireDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        fireDoorRef.current.rotation.y,
        targetRot,
        1 - Math.exp(-10 * dt)
      );
    }

    // Üst kapaktan yükselen hafif sıcak hava/duman halkaları
    if (smokeGroupRef.current) {
      smokeGroupRef.current.children.forEach((child, index) => {
        const phase = (t * (isBoosted ? 0.68 : 0.45) + index * 0.33) % 1;
        child.position.y = phase * 0.85;
        child.position.x = Math.sin(t * 1.3 + index * 2.1) * 0.045;
        child.position.z = Math.cos(t * 1.1 + index * 1.7) * 0.04;
        const scale = (0.65 + phase * 1.15) * (isBoosted ? 1.2 : 1);
        child.scale.setScalar(scale);
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.sin(phase * Math.PI) * (isBoosted ? 0.18 : 0.12);
      });
    }
  });

  return (
    <group name="wood_stove_procedural">
      {/* Alt Sac Soba Altlığı */}
      <mesh position={[0, 0.012, 0]} receiveShadow>
        <boxGeometry args={[1.15, 0.024, 0.98]} />
        <meshStandardMaterial color="#252323" roughness={0.62} metalness={0.65} />
      </mesh>

      {/* 4 Döküm Soba Ayağı */}
      {(
        [
          [-0.3, -0.22],
          [0.3, -0.22],
          [-0.3, 0.22],
          [0.3, 0.22],
        ] as [number, number][]
      ).map(([fx, fz], idx) => (
        <mesh key={idx} position={[fx, 0.11, fz]} castShadow>
          <cylinderGeometry args={[0.028, 0.022, 0.2, 8]} />
          <meshStandardMaterial color="#1d1b1b" roughness={0.55} metalness={0.7} />
        </mesh>
      ))}

      {/* Kuzine Ana Döküm Gövde */}
      <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.74, 0.64, 0.56]} />
        <meshStandardMaterial color="#242223" roughness={0.58} metalness={0.68} />
      </mesh>

      {/* Üst Pişirme & Çaydanlık Plakası */}
      <mesh position={[0, 0.855, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.036, 0.62]} />
        <meshStandardMaterial color="#1a1818" roughness={0.48} metalness={0.78} />
      </mesh>

      {/* Üst Döküm Kuzine Halkası (Çaydanlık Yuvası) */}
      <mesh position={[-0.14, 0.878, 0.02]}>
        <cylinderGeometry args={[0.135, 0.145, 0.012, 20]} />
        <meshStandardMaterial color="#312c2a" roughness={0.45} metalness={0.82} />
      </mesh>

      {/* Kuzine Fırın Kapağı (Sağ Ön) */}
      <mesh position={[0.16, 0.49, 0.288]}>
        <boxGeometry args={[0.3, 0.34, 0.024]} />
        <meshStandardMaterial color="#2e2a2b" roughness={0.45} metalness={0.75} />
      </mesh>
      {/* Fırın Pirinç Kulpu */}
      <mesh position={[0.16, 0.61, 0.312]}>
        <boxGeometry args={[0.14, 0.022, 0.024]} />
        <meshStandardMaterial color="#c49440" roughness={0.32} metalness={0.85} />
      </mesh>

      {/* Ateş Haznesi Penceresi + Parlayan Kor */}
      <mesh position={[-0.18, 0.54, 0.285]}>
        <boxGeometry args={[0.24, 0.2, 0.018]} />
        <meshStandardMaterial
          ref={emberMatRef}
          color="#ff4e00"
          emissive="#ff6200"
          emissiveIntensity={2.4}
          roughness={0.4}
        />
      </mesh>
      {/* Odun Atılırken Açılan Menteşeli Ateş Haznesi Kapağı */}
      <group ref={fireDoorRef} position={[-0.3, 0.54, 0.302]}>
        {[-0.07, 0.0, 0.07].map((gx, idx) => (
          <mesh key={idx} position={[0.12 + gx, 0, 0]}>
            <boxGeometry args={[0.014, 0.21, 0.012]} />
            <meshStandardMaterial color="#191717" roughness={0.5} metalness={0.8} />
          </mesh>
        ))}
        <mesh position={[0.12, 0.102, 0]}>
          <boxGeometry args={[0.24, 0.018, 0.016]} />
          <meshStandardMaterial color="#191717" roughness={0.5} metalness={0.8} />
        </mesh>
        <mesh position={[0.12, -0.102, 0]}>
          <boxGeometry args={[0.24, 0.018, 0.016]} />
          <meshStandardMaterial color="#191717" roughness={0.5} metalness={0.8} />
        </mesh>
        <mesh position={[0.22, 0, 0.016]}>
          <sphereGeometry args={[0.014, 8, 8]} />
          <meshStandardMaterial color="#c49440" roughness={0.3} metalness={0.85} />
        </mesh>
      </group>

      {/* Alt Kül Çekmecesi */}
      <mesh position={[-0.18, 0.33, 0.288]}>
        <boxGeometry args={[0.24, 0.11, 0.022]} />
        <meshStandardMaterial color="#2c2829" roughness={0.5} metalness={0.75} />
      </mesh>
      <mesh position={[-0.18, 0.33, 0.31]}>
        <cylinderGeometry args={[0.014, 0.014, 0.03, 10]} />
        <meshStandardMaterial color="#c49440" roughness={0.3} metalness={0.85} />
      </mesh>

      {/* Dirsekli Siyah Soba Borusu (Alt dikey -> 90° Dirsek -> Geri yatay -> Dirsek -> Tavan rozeti) */}
      <group>
        {/* Soba çıkışı dikey boru */}
        <mesh position={[0.2, 1.38, -0.12]} castShadow>
          <cylinderGeometry args={[0.072, 0.072, 1.05, 16]} />
          <meshStandardMaterial color="#1d1b1c" roughness={0.44} metalness={0.78} />
        </mesh>
        {/* Alt 90° Dirsek Boğumu */}
        <mesh position={[0.2, 1.91, -0.18]} rotation={[Math.PI / 4, 0, 0]}>
          <cylinderGeometry args={[0.078, 0.078, 0.22, 14]} />
          <meshStandardMaterial color="#232021" roughness={0.46} metalness={0.8} />
        </mesh>
        {/* Yatay Dirsek Kol */}
        <mesh position={[0.2, 1.97, -0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.072, 0.072, 0.36, 14]} />
          <meshStandardMaterial color="#1d1b1c" roughness={0.44} metalness={0.78} />
        </mesh>
        {/* Üst 90° Dirsek Boğumu */}
        <mesh position={[0.2, 2.04, -0.52]} rotation={[-Math.PI / 4, 0, 0]}>
          <cylinderGeometry args={[0.078, 0.078, 0.22, 14]} />
          <meshStandardMaterial color="#232021" roughness={0.46} metalness={0.8} />
        </mesh>
        {/* Üst Dikey Baca Borusu */}
        <mesh position={[0.2, 2.91, -0.56]} castShadow>
          <cylinderGeometry args={[0.072, 0.072, 1.72, 16]} />
          <meshStandardMaterial color="#1d1b1c" roughness={0.44} metalness={0.78} />
        </mesh>
        {/* Tavan Rozeti */}
        <mesh position={[0.2, 3.74, -0.56]}>
          <cylinderGeometry args={[0.14, 0.14, 0.05, 16]} />
          <meshStandardMaterial color="#2b2626" roughness={0.5} metalness={0.75} />
        </mesh>
      </group>

      {/* Sobadan Yayılan Sıcak Turuncu Flicker Işığı */}
      <pointLight
        ref={fireLightRef}
        position={[-0.16, 0.62, 0.62]}
        color="#ff7a28"
        intensity={3.1}
        distance={7.5}
        decay={1.8}
      />

      {/* Yükselen İnce Sıcaklık/Buhar Parçacıkları */}
      <group ref={smokeGroupRef} position={[-0.14, 0.92, 0.02]}>
        {[0, 1, 2].map((idx) => (
          <mesh key={idx} userData={{ ignoreRaycast: true }}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshBasicMaterial color="#ffe5c4" transparent opacity={0.1} depthWrite={false} />
          </mesh>
        ))}
      </group>

      {/* Metal Odun Kovası + İçindeki Meşe Kütükleri (Soba Yanı) */}
      <group position={[0.64, 0, 0.05]}>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.18, 0.14, 0.34, 16, 1, true]} />
          <meshStandardMaterial color="#2e2d30" roughness={0.48} metalness={0.78} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.016, 0]}>
          <cylinderGeometry args={[0.14, 0.14, 0.02, 14]} />
          <meshStandardMaterial color="#1f1e20" roughness={0.6} metalness={0.7} />
        </mesh>
        {/* Kova Taşıma Kulbu */}
        <mesh position={[0, 0.34, 0]} rotation={[0.35, 0, 0]}>
          <torusGeometry args={[0.18, 0.008, 6, 16, Math.PI]} />
          <meshStandardMaterial color="#46454a" roughness={0.35} metalness={0.85} />
        </mesh>
        {/* Kova İçinde Dik Duran Odun Kütükleri */}
        <mesh position={[-0.04, 0.24, 0.02]} rotation={[0.14, 0, 0.12]}>
          <cylinderGeometry args={[0.044, 0.048, 0.38, 8]} />
          <meshStandardMaterial color="#5c381f" roughness={0.9} />
        </mesh>
        <mesh position={[0.05, 0.23, -0.03]} rotation={[-0.16, 0.3, -0.1]}>
          <cylinderGeometry args={[0.042, 0.045, 0.36, 8]} />
          <meshStandardMaterial color="#6a4326" roughness={0.88} />
        </mesh>
        <mesh position={[0.01, 0.25, 0.04]} rotation={[0.08, -0.2, -0.14]}>
          <cylinderGeometry args={[0.04, 0.044, 0.4, 8]} />
          <meshStandardMaterial color="#4e2e18" roughness={0.92} />
        </mesh>
      </group>

      {/* Duvara/Sobaya Yaslı Kömür Küreği & Maşa */}
      <group position={[-0.56, 0, -0.14]} rotation={[0, 0.25, -0.14]}>
        {/* Kömür Küreği */}
        <mesh position={[0, 0.36, 0]}>
          <cylinderGeometry args={[0.01, 0.01, 0.62, 8]} />
          <meshStandardMaterial color="#232224" roughness={0.45} metalness={0.82} />
        </mesh>
        <mesh position={[0, 0.06, 0.02]} rotation={[0.25, 0, 0]}>
          <boxGeometry args={[0.12, 0.14, 0.012]} />
          <meshStandardMaterial color="#2a292b" roughness={0.5} metalness={0.8} />
        </mesh>
        {/* Ateş Maşası */}
        <mesh position={[0.09, 0.34, 0.04]} rotation={[0, 0, 0.05]}>
          <cylinderGeometry args={[0.007, 0.007, 0.58, 8]} />
          <meshStandardMaterial color="#38363a" roughness={0.4} metalness={0.86} />
        </mesh>
        <mesh position={[0.11, 0.34, 0.04]} rotation={[0, 0, -0.05]}>
          <cylinderGeometry args={[0.007, 0.007, 0.58, 8]} />
          <meshStandardMaterial color="#38363a" roughness={0.4} metalness={0.86} />
        </mesh>
      </group>
    </group>
  );
}

'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GRAPHICS_PRESETS, useSettingsStore } from '@/stores/use-settings-store';

export type SemaverVariant = 'copper' | 'brass' | 'steel';

export interface KahvehaneSemaveriProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  /** Gövde metal kaplaması: bakır, pirinç veya paslanmaz çelik */
  variant?: SemaverVariant;
  /** Köz ışığı ve buhar efektini açıp kapatır */
  isLit?: boolean;
  /** Musluğu çevirir ve çay akışı animasyonunu başlatır */
  isPouring?: boolean;
  /** Üstteki porselen demliği göster/gizle */
  showTeapot?: boolean;
  /** Etkileşim (ör. tıklayınca çay doldurma) */
  onClick?: () => void;
  onPointerOver?: () => void;
  onPointerOut?: () => void;
}

const VARIANT_COLORS: Record<
  SemaverVariant,
  { main: string; accent: string; metalness: number; roughness: number }
> = {
  copper: { main: '#b86b3a', accent: '#d4a359', metalness: 0.88, roughness: 0.26 },
  brass: { main: '#c59b47', accent: '#8c6523', metalness: 0.9, roughness: 0.24 },
  steel: { main: '#cfd4d8', accent: '#9ba3aa', metalness: 0.92, roughness: 0.2 },
};

const STEAM_COUNT = 8;

export const KahvehaneSemaveri: React.FC<KahvehaneSemaveriProps> = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  variant = 'copper',
  isLit = true,
  isPouring = false,
  showTeapot = true,
  onClick,
  onPointerOver,
  onPointerOut,
}) => {
  const palette = VARIANT_COLORS[variant];

  const valveRef = useRef<THREE.Group>(null);
  const emberLightRef = useRef<THREE.PointLight>(null);
  const emberMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);

  // Prosedürel geometriler (Lathe & Tube)
  const geometries = useMemo(() => {
    // 1. Semaver ana gövde + taban + ateşlik profili (y: 0 -> 0.50m)
    const bodyPoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.175, 0.0),
      new THREE.Vector2(0.175, 0.015),
      new THREE.Vector2(0.155, 0.032),
      new THREE.Vector2(0.115, 0.042),
      new THREE.Vector2(0.115, 0.125), // Ateşlik (köz haznesi)
      new THREE.Vector2(0.135, 0.145),
      new THREE.Vector2(0.168, 0.185),
      new THREE.Vector2(0.186, 0.26), // Gövde karnı
      new THREE.Vector2(0.188, 0.345),
      new THREE.Vector2(0.172, 0.425),
      new THREE.Vector2(0.142, 0.475),
      new THREE.Vector2(0.154, 0.488), // Üst dudak
      new THREE.Vector2(0.132, 0.498),
      new THREE.Vector2(0.102, 0.498),
    ];
    const bodyGeo = new THREE.LatheGeometry(bodyPoints, 32);

    // 2. Üst porselen demlik gövdesi (lokal y: 0 -> 0.165m)
    const teapotPoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.082, 0.0),
      new THREE.Vector2(0.112, 0.038),
      new THREE.Vector2(0.118, 0.082),
      new THREE.Vector2(0.095, 0.132),
      new THREE.Vector2(0.068, 0.155),
      new THREE.Vector2(0.072, 0.165),
      new THREE.Vector2(0.06, 0.165),
    ];
    const teapotGeo = new THREE.LatheGeometry(teapotPoints, 28);

    // 3. Demlik emziği (S kıvrımlı ibrik ucu)
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.055, 0.098),
      new THREE.Vector3(0, 0.068, 0.142),
      new THREE.Vector3(0, 0.125, 0.158),
      new THREE.Vector3(0, 0.155, 0.184),
    ]);
    const teapotSpoutGeo = new THREE.TubeGeometry(spoutCurve, 16, 0.013, 12, false);

    // 4. Demlik kulpu
    const teapotHandleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.132, -0.082),
      new THREE.Vector3(0, 0.128, -0.152),
      new THREE.Vector3(0, 0.075, -0.155),
      new THREE.Vector3(0, 0.038, -0.095),
    ]);
    const teapotHandleGeo = new THREE.TubeGeometry(teapotHandleCurve, 16, 0.01, 10, false);

    // 5. Semaver musluk kıvrımlı ucu
    const faucetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22, 0.175),
      new THREE.Vector3(0, 0.22, 0.245),
      new THREE.Vector3(0, 0.212, 0.262),
      new THREE.Vector3(0, 0.188, 0.266),
    ]);
    const faucetGeo = new THREE.TubeGeometry(faucetCurve, 12, 0.011, 10, false);

    return {
      bodyGeo,
      teapotGeo,
      teapotSpoutGeo,
      teapotHandleGeo,
      faucetGeo,
    };
  }, []);

  // Bellek sızıntısını önlemek için unmount sırasında geometrileri temizle
  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((geo) => geo.dispose());
    };
  }, [geometries]);

  // Buhar parçacıkları için başlangıç fazları
  const steamSeeds = useMemo(
    () =>
      Array.from({ length: STEAM_COUNT }, (_, i) => ({
        offset: i / STEAM_COUNT,
        driftX: (Math.random() - 0.5) * 0.04,
        driftZ: (Math.random() - 0.5) * 0.04,
        speed: 0.28 + Math.random() * 0.12,
      })),
    []
  );

  // Oyun döngüsü animasyonları (musluk, köz titreşimi, buhar)
  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    // 1. Musluk kelebeği yumuşak dönüş animasyonu
    if (valveRef.current) {
      const targetAngle = isPouring ? Math.PI / 2 : 0;
      valveRef.current.rotation.y = THREE.MathUtils.lerp(
        valveRef.current.rotation.y,
        targetAngle,
        Math.min(1, delta * 10)
      );
    }

    // 2. Köz parlaması (hafif nefes alma efekti)
    if (isLit) {
      const flicker = 0.85 + Math.sin(t * 7.5) * 0.1 + Math.sin(t * 13.2) * 0.05;
      if (emberLightRef.current) {
        emberLightRef.current.intensity = 1.4 * flicker;
      }
      if (emberMatRef.current) {
        emberMatRef.current.emissiveIntensity = 2.2 * flicker;
      }
    }

    // 3. Demlik ağzından çıkan buhar animasyonu (grafik ayarına saygılı)
    if (isLit && showTeapot) {
      const steamAllowed =
        GRAPHICS_PRESETS[useSettingsStore.getState().graphicsQuality].steamEnabled;
      steamRefs.current.forEach((mesh, i) => {
        if (!mesh) return;
        if (!steamAllowed) {
          mesh.visible = false;
          return;
        }
        mesh.visible = true;
        const seed = steamSeeds[i];
        if (!seed) return;
        const progress = (t * seed.speed + seed.offset) % 1;

        mesh.position.set(
          Math.sin(t * 2 + i) * 0.015 + seed.driftX * progress,
          0.705 + progress * 0.28,
          0.185 + progress * 0.05 + seed.driftZ * progress
        );

        const s = 0.012 + progress * 0.032;
        mesh.scale.setScalar(s);

        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.sin(progress * Math.PI) * 0.35;
      });
    }
  });

  // Taç (demlik oturağı) sütun açıları
  const crownPillars = useMemo(
    () => Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2),
    []
  );

  // Ateşlik hava delikleri açıları
  const ventAngles = useMemo(
    () => Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2 + Math.PI / 6),
    []
  );

  return (
    <group
      name="kahvehane_semaveri"
      position={position}
      rotation={rotation}
      scale={scale}
      onClick={onClick}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    >
      {/* ANA GÖVDE VE TABAN */}
      <mesh geometry={geometries.bodyGeo} castShadow receiveShadow>
        <meshStandardMaterial
          color={palette.main}
          metalness={palette.metalness}
          roughness={palette.roughness}
        />
      </mesh>

      {/* DEKORATİF BİLEZİKLER (HALKALAR) */}
      {[
        { y: 0.145, r: 0.136, tube: 0.006 },
        { y: 0.345, r: 0.189, tube: 0.005 },
        { y: 0.488, r: 0.155, tube: 0.006 },
      ].map((ring, idx) => (
        <mesh key={idx} position={[0, ring.y, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[ring.r, ring.tube, 10, 32]} />
          <meshStandardMaterial color={palette.accent} metalness={0.92} roughness={0.2} />
        </mesh>
      ))}

      {/* ATEŞLİK HAVA DELİKLERİ VE KÖZ PARLAMASI */}
      {ventAngles.map((angle, idx) => (
        <group key={idx} rotation={[0, angle, 0]}>
          <mesh position={[0, 0.084, 0.116]}>
            <boxGeometry args={[0.026, 0.042, 0.008]} />
            <meshStandardMaterial
              ref={idx === 0 ? emberMatRef : undefined}
              color={isLit ? '#3a0d00' : '#181412'}
              emissive={isLit ? '#ff4500' : '#000000'}
              emissiveIntensity={isLit ? 2.2 : 0}
              roughness={0.8}
            />
          </mesh>
        </group>
      ))}

      {isLit && (
        <pointLight
          ref={emberLightRef}
          position={[0, 0.085, 0.16]}
          color="#ff5e1a"
          intensity={1.4}
          distance={1.2}
          decay={2}
        />
      )}

      {/* KÜL ÇEKMECESİ KULPU */}
      <mesh position={[0, 0.052, 0.125]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.005, 0.005, 0.04, 8]} />
        <meshStandardMaterial color={palette.accent} metalness={0.85} roughness={0.3} />
      </mesh>

      {/* ÜST TAÇ (DEMLİK YUVASI) VE İÇ BACA */}
      <group position={[0, 0.5, 0]}>
        {/* İç baca borusu */}
        <mesh position={[0, 0.025, 0]}>
          <cylinderGeometry args={[0.042, 0.046, 0.055, 16, 1, true]} />
          <meshStandardMaterial
            color="#2b2623"
            metalness={0.6}
            roughness={0.7}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Taç sütunları */}
        {crownPillars.map((angle, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(angle) * 0.095, 0.025, Math.sin(angle) * 0.095]}
            castShadow
          >
            <cylinderGeometry args={[0.006, 0.006, 0.05, 8]} />
            <meshStandardMaterial color={palette.accent} metalness={0.9} roughness={0.22} />
          </mesh>
        ))}

        {/* Taç üst halkası */}
        <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.095, 0.008, 10, 28]} />
          <meshStandardMaterial color={palette.accent} metalness={0.9} roughness={0.22} />
        </mesh>
      </group>

      {/* YAN KULPLAR (AHŞAP TUTAMAKLI PİRİNÇ) */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.185, 0.34, 0]}>
          {/* Üst & alt bağlantı kolları */}
          <mesh position={[side * 0.025, 0.045, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.007, 0.007, 0.055, 8]} />
            <meshStandardMaterial color={palette.accent} metalness={0.9} roughness={0.25} />
          </mesh>
          <mesh position={[side * 0.025, -0.045, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.007, 0.007, 0.055, 8]} />
            <meshStandardMaterial color={palette.accent} metalness={0.9} roughness={0.25} />
          </mesh>
          {/* Ahşap tutamak */}
          <mesh position={[side * 0.05, 0, 0]} castShadow>
            <cylinderGeometry args={[0.013, 0.013, 0.095, 12]} />
            <meshStandardMaterial color="#3b2012" roughness={0.75} metalness={0.05} />
          </mesh>
        </group>
      ))}

      {/* ÇAY MUSLUĞU VE DAMLALIK */}
      <group>
        {/* Musluk gövde rozeti */}
        <mesh position={[0, 0.22, 0.175]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.024, 0.028, 0.018, 16]} />
          <meshStandardMaterial color={palette.accent} metalness={0.9} roughness={0.22} />
        </mesh>

        {/* Kıvrımlı musluk borusu */}
        <mesh geometry={geometries.faucetGeo} castShadow>
          <meshStandardMaterial color={palette.accent} metalness={0.92} roughness={0.2} />
        </mesh>

        {/* Vana yatağı */}
        <mesh position={[0, 0.228, 0.232]} castShadow>
          <cylinderGeometry args={[0.014, 0.014, 0.032, 12]} />
          <meshStandardMaterial color={palette.accent} metalness={0.92} roughness={0.2} />
        </mesh>

        {/* Dönen musluk kelebeği */}
        <group ref={valveRef} position={[0, 0.252, 0.232]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.005, 0.005, 0.02, 8]} />
            <meshStandardMaterial color={palette.accent} metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.012, 0]} castShadow>
            <boxGeometry args={[0.052, 0.012, 0.008]} />
            <meshStandardMaterial color={palette.accent} metalness={0.9} roughness={0.22} />
          </mesh>
        </group>

        {/* Çay akışı (isPouring aktifken) */}
        {isPouring && (
          <mesh position={[0, 0.11, 0.266]}>
            <cylinderGeometry args={[0.0035, 0.0045, 0.155, 8]} />
            <meshPhysicalMaterial
              color="#7a1c05"
              transmission={0.55}
              transparent
              opacity={0.9}
              roughness={0.1}
            />
          </mesh>
        )}

        {/* Damlalık (bardaklık tepsisi) */}
        <group position={[0, 0.018, 0.235]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.068, 0.062, 0.026, 20]} />
            <meshStandardMaterial
              color={palette.main}
              metalness={palette.metalness}
              roughness={palette.roughness}
            />
          </mesh>
          {/* Süzgeç ızgarası */}
          <mesh position={[0, 0.014, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.003, 20]} />
            <meshStandardMaterial color="#3c3734" metalness={0.8} roughness={0.4} />
          </mesh>
        </group>
      </group>

      {/* PORSELEN KAHVEHANE DEMLİĞİ */}
      {showTeapot && (
        <group position={[0, 0.548, 0]}>
          {/* Demlik gövdesi */}
          <mesh geometry={geometries.teapotGeo} castShadow receiveShadow>
            <meshStandardMaterial color="#f6f3ec" roughness={0.14} metalness={0.05} />
          </mesh>

          {/* Altın yaldızlı kahvehane şeridi */}
          <mesh position={[0, 0.088, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.118, 0.0025, 8, 32]} />
            <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.2} />
          </mesh>

          {/* Emzik ve kulp */}
          <mesh geometry={geometries.teapotSpoutGeo} castShadow>
            <meshStandardMaterial color="#f6f3ec" roughness={0.14} metalness={0.05} />
          </mesh>
          <mesh geometry={geometries.teapotHandleGeo} castShadow>
            <meshStandardMaterial color="#f6f3ec" roughness={0.14} metalness={0.05} />
          </mesh>

          {/* Demlik kapağı ve tutacağı */}
          <mesh position={[0, 0.165, 0]} castShadow>
            <sphereGeometry args={[0.062, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45]} />
            <meshStandardMaterial color="#f6f3ec" roughness={0.14} metalness={0.05} />
          </mesh>
          <mesh position={[0, 0.205, 0]} castShadow>
            <sphereGeometry args={[0.014, 12, 12]} />
            <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>
      )}

      {/* BUHAR PARÇACIKLARI */}
      {isLit &&
        showTeapot &&
        steamSeeds.map((_, i) => (
          <mesh
            key={i}
            ref={(el) => {
              steamRefs.current[i] = el;
            }}
            position={[0, 0.71, 0.185]}
            userData={{ ignoreRaycast: true }}
          >
            <sphereGeometry args={[1, 8, 8]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0} depthWrite={false} />
          </mesh>
        ))}
    </group>
  );
};

export default KahvehaneSemaveri;

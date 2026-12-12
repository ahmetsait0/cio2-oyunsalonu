'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { ENTRANCE_DOOR } from '@kafe101/shared';
import {
  getDoorGlassTexture,
  getMarbleTexture,
  getNewspaperTexture,
  getRealPaintingTexture,
  getTavlaTexture,
  getWallClockTexture,
  type PaintingVariant,
} from '../textures';
import type { AssetRenderProps } from '../registry';

/**
 * Yuvarlak mermer kahvehane yan masası (üzerinde tavla veya gazete varyantı).
 */
export function SideTableProcedural({ variant }: AssetRenderProps) {
  const marbleTex = useMemo(() => getMarbleTexture(), []);
  const tavlaTex = useMemo(() => getTavlaTexture(), []);
  const newspaperTex = useMemo(() => getNewspaperTexture(), []);

  return (
    <group name="side_table_procedural">
      {/* Döküm Demir Ayak Kaidesi */}
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.16, 0.28, 0.06, 16]} />
        <meshStandardMaterial color="#211f20" roughness={0.5} metalness={0.78} />
      </mesh>
      <mesh position={[0, 0.38, 0]} castShadow>
        <cylinderGeometry args={[0.036, 0.048, 0.68, 12]} />
        <meshStandardMaterial color="#211f20" roughness={0.48} metalness={0.78} />
      </mesh>

      {/* Mermer Yuvarlak Tabla + Pirinç Çember */}
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.48, 0.48, 0.036, 28]} />
        <meshStandardMaterial map={marbleTex} roughness={0.3} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.74, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.48, 0.012, 8, 28]} />
        <meshStandardMaterial color="#b48a3e" roughness={0.32} metalness={0.78} />
      </mesh>

      {/* Masa Üstü Dekoratif Öğeler */}
      {variant === 'tavla' ? (
        <group position={[0, 0.768, 0]} rotation={[0, 0.35, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.46, 0.022, 0.44]} />
            <meshStandardMaterial map={tavlaTex} roughness={0.55} />
          </mesh>
          {/* Birkaç tavla pulu */}
          {[-0.14, -0.1, -0.06].map((zOff, idx) => (
            <mesh key={`w-${idx}`} position={[-0.15, 0.016, zOff]} castShadow>
              <cylinderGeometry args={[0.016, 0.016, 0.008, 12]} />
              <meshStandardMaterial color="#f2e4c8" roughness={0.4} />
            </mesh>
          ))}
          {[0.08, 0.12].map((zOff, idx) => (
            <mesh key={`b-${idx}`} position={[0.14, 0.016, zOff]} castShadow>
              <cylinderGeometry args={[0.016, 0.016, 0.008, 12]} />
              <meshStandardMaterial color="#381d12" roughness={0.4} />
            </mesh>
          ))}
          {/* İki küçük beyaz zar */}
          <mesh position={[0.04, 0.019, -0.02]} rotation={[0, 0.5, 0]} castShadow>
            <boxGeometry args={[0.016, 0.016, 0.016]} />
            <meshStandardMaterial color="#faf6ee" roughness={0.3} />
          </mesh>
          <mesh position={[-0.03, 0.019, 0.04]} rotation={[0, 1.1, 0]} castShadow>
            <boxGeometry args={[0.016, 0.016, 0.016]} />
            <meshStandardMaterial color="#faf6ee" roughness={0.3} />
          </mesh>
        </group>
      ) : (
        <group position={[0, 0.762, 0]}>
          {/* Katlanmış Nostaljik Gazete */}
          <mesh position={[-0.08, 0.004, 0.04]} rotation={[0, -0.28, 0]} receiveShadow>
            <boxGeometry args={[0.26, 0.008, 0.34]} />
            <meshStandardMaterial map={newspaperTex} roughness={0.9} />
          </mesh>
          {/* Cam Kül Tablası */}
          <mesh position={[0.16, 0.016, -0.09]} castShadow>
            <cylinderGeometry args={[0.052, 0.044, 0.028, 14]} />
            <meshStandardMaterial color="#8aa19a" roughness={0.18} transparent opacity={0.78} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * Kahvehane Ahşap & Buzlu Cam Giriş Kapısı.
 * Menteşe noktası (0, 0, 0) ekseninde olup kapı kanadı +X boyunca 1.30 m uzanır.
 */
export function EntranceDoorProcedural(_props: AssetRenderProps) {
  const glassTex = useMemo(() => getDoorGlassTexture(), []);
  const w = ENTRANCE_DOOR.width;
  const h = ENTRANCE_DOOR.height;
  const t = ENTRANCE_DOOR.thickness;

  return (
    <group name="entrance_door_procedural">
      {/* Alt Ahşap Panel */}
      <mesh position={[w / 2, 0.52, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 1.04, t]} />
        <meshStandardMaterial color="#4a2a16" roughness={0.55} />
      </mesh>
      {/* Pirinç Tekmelik */}
      <mesh position={[w / 2, 0.1, 0]}>
        <boxGeometry args={[w - 0.08, 0.16, t + 0.01]} />
        <meshStandardMaterial color="#b3883b" roughness={0.35} metalness={0.75} />
      </mesh>

      {/* Sol & Sağ & Üst Ahşap Cam Çerçeve Dikmeleri */}
      <mesh position={[0.09, 1.66, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.18, 1.28, t]} />
        <meshStandardMaterial color="#4a2a16" roughness={0.55} />
      </mesh>
      <mesh position={[w - 0.09, 1.66, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.18, 1.28, t]} />
        <meshStandardMaterial color="#4a2a16" roughness={0.55} />
      </mesh>
      <mesh position={[w / 2, h - 0.09, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.18, t]} />
        <meshStandardMaterial color="#4a2a16" roughness={0.55} />
      </mesh>

      {/* Buzlu Cam + "KAFE 101" Yazısı (Ön & Arka Yüz) */}
      <mesh position={[w / 2, 1.62, 0]}>
        <boxGeometry args={[w - 0.34, 1.12, 0.022]} />
        <meshStandardMaterial
          map={glassTex}
          roughness={0.35}
          emissive="#f5c685"
          emissiveIntensity={0.14}
        />
      </mesh>

      {/* Pirinç Kapı Kolu (İç ve Dış) */}
      {[-1, 1].map((side) => (
        <group key={side} position={[w - 0.12, 1.04, side * (t / 2 + 0.025)]}>
          <mesh>
            <boxGeometry args={[0.045, 0.18, 0.012]} />
            <meshStandardMaterial color="#c99b42" roughness={0.28} metalness={0.85} />
          </mesh>
          <mesh position={[-0.045, 0, side * 0.028]}>
            <boxGeometry args={[0.12, 0.022, 0.022]} />
            <meshStandardMaterial color="#d4a64a" roughness={0.26} metalness={0.88} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Gerçek saatle çalışan analog kahvehane duvar saati.
 */
export function WallClockProcedural(_props: AssetRenderProps) {
  const clockTex = useMemo(() => getWallClockTexture(), []);
  const hourRef = useRef<THREE.Group>(null);
  const minuteRef = useRef<THREE.Group>(null);
  const secondRef = useRef<THREE.Group>(null);
  const tzOffsetMsRef = useRef<number | null>(null);

  useFrame(() => {
    if (tzOffsetMsRef.current === null) {
      tzOffsetMsRef.current = new Date().getTimezoneOffset() * 60_000;
    }
    const localMs = Date.now() - tzOffsetMsRef.current;
    const totalSec = ((localMs % 86_400_000) + 86_400_000) % 86_400_000 / 1000;
    const secs = totalSec % 60;
    const mins = (totalSec / 60) % 60;
    const hrs = (totalSec / 3600) % 12;

    if (secondRef.current) secondRef.current.rotation.z = -(secs / 60) * Math.PI * 2;
    if (minuteRef.current) minuteRef.current.rotation.z = -(mins / 60) * Math.PI * 2;
    if (hourRef.current) hourRef.current.rotation.z = -(hrs / 12) * Math.PI * 2;
  });

  return (
    <group name="wall_clock_procedural">
      {/* Ahşap Çerçeve */}
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.25, 0.26, 0.055, 28]} />
        <meshStandardMaterial color="#422413" roughness={0.48} />
      </mesh>
      {/* Pirinç İç Çember */}
      <mesh position={[0, 0, 0.026]}>
        <torusGeometry args={[0.222, 0.012, 8, 28]} />
        <meshStandardMaterial color="#c79941" roughness={0.28} metalness={0.84} />
      </mesh>
      {/* Kadran */}
      <mesh position={[0, 0, 0.029]}>
        <circleGeometry args={[0.218, 28]} />
        <meshStandardMaterial map={clockTex} roughness={0.5} />
      </mesh>

      {/* Akrep */}
      <group ref={hourRef} position={[0, 0, 0.036]}>
        <mesh position={[0, 0.055, 0]}>
          <boxGeometry args={[0.014, 0.11, 0.005]} />
          <meshStandardMaterial color="#1f130c" roughness={0.4} />
        </mesh>
      </group>
      {/* Yelkovan */}
      <group ref={minuteRef} position={[0, 0, 0.041]}>
        <mesh position={[0, 0.078, 0]}>
          <boxGeometry args={[0.009, 0.155, 0.004]} />
          <meshStandardMaterial color="#1f130c" roughness={0.4} />
        </mesh>
      </group>
      {/* Saniye İbresi */}
      <group ref={secondRef} position={[0, 0, 0.045]}>
        <mesh position={[0, 0.082, 0]}>
          <boxGeometry args={[0.004, 0.17, 0.003]} />
          <meshStandardMaterial color="#a62419" roughness={0.4} />
        </mesh>
      </group>
      {/* Merkez Pimi */}
      <mesh position={[0, 0, 0.049]}>
        <sphereGeometry args={[0.011, 10, 10]} />
        <meshStandardMaterial color="#c99b42" roughness={0.28} metalness={0.86} />
      </mesh>
    </group>
  );
}

/**
 * Ahşap Duvar Rafı (çay kutuları, eski radyo, bardaklar).
 */
export function WallShelfProcedural({ variant }: AssetRenderProps) {
  return (
    <group name="wall_shelf_procedural">
      {/* Raf Tablası */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.5, 0.04, 0.26]} />
        <meshStandardMaterial color="#4e2e19" roughness={0.55} />
      </mesh>
      {/* İki Konsol Ayağı */}
      {[-0.55, 0.55].map((bx, idx) => (
        <mesh key={idx} position={[bx, -0.09, -0.04]} castShadow>
          <boxGeometry args={[0.04, 0.16, 0.16]} />
          <meshStandardMaterial color="#3c2212" roughness={0.6} />
        </mesh>
      ))}

      {variant === 'radio' ? (
        <>
          {/* Nostaljik Ahşap Kahvehane Radyosu */}
          <group position={[-0.25, 0.13, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.38, 0.22, 0.18]} />
              <meshStandardMaterial color="#5c3419" roughness={0.45} />
            </mesh>
            {/* Hoparlör Kumaşı */}
            <mesh position={[-0.07, 0.01, 0.092]}>
              <boxGeometry args={[0.18, 0.15, 0.008]} />
              <meshStandardMaterial color="#b89d72" roughness={0.9} />
            </mesh>
            {/* Parlayan Amber Frekans Ekranı */}
            <mesh position={[0.1, 0.04, 0.092]}>
              <boxGeometry args={[0.11, 0.06, 0.008]} />
              <meshStandardMaterial
                color="#ffe099"
                emissive="#ffae3d"
                emissiveIntensity={1.4}
              />
            </mesh>
          </group>
          {/* Çay Kutuları */}
          <mesh position={[0.25, 0.1, 0]} castShadow>
            <boxGeometry args={[0.12, 0.16, 0.1]} />
            <meshStandardMaterial color="#9c291d" roughness={0.55} />
          </mesh>
          <mesh position={[0.42, 0.09, 0.01]} castShadow>
            <boxGeometry args={[0.11, 0.14, 0.1]} />
            <meshStandardMaterial color="#215c3a" roughness={0.55} />
          </mesh>
        </>
      ) : (
        <>
          {/* Çay Ocağı Rafı: Kavanozlar & Rize Çay Paketleri */}
          {[-0.5, -0.32, -0.14].map((xPos, idx) => (
            <mesh key={idx} position={[xPos, 0.095, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 0.15, 14]} />
              <meshStandardMaterial
                color={idx === 1 ? '#b8833c' : '#efe7db'}
                roughness={0.32}
              />
            </mesh>
          ))}
          {[0.18, 0.36, 0.54].map((xPos, idx) => (
            <mesh key={idx} position={[xPos, 0.1, 0]} castShadow>
              <boxGeometry args={[0.13, 0.16, 0.11]} />
              <meshStandardMaterial
                color={idx % 2 === 0 ? '#a82a1e' : '#1f5e3b'}
                roughness={0.58}
              />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
}

/**
 * Dekoratif Çerçeveli Nostaljik Kahvehane Tablosu.
 */
export function PaintingFrameProcedural({ variant }: AssetRenderProps) {
  const artKey = (variant as PaintingVariant | undefined) ?? 'bosphorus';
  const artTex = useMemo(() => getRealPaintingTexture(artKey), [artKey]);

  return (
    <group name={`painting_${artKey}`}>
      {/* Dış Ahşap Çerçeve */}
      <mesh castShadow>
        <boxGeometry args={[1.18, 0.88, 0.045]} />
        <meshStandardMaterial color="#3c2212" roughness={0.48} />
      </mesh>
      {/* Altın İç Paspartu */}
      <mesh position={[0, 0, 0.018]}>
        <boxGeometry args={[1.06, 0.76, 0.016]} />
        <meshStandardMaterial color="#c49540" roughness={0.35} metalness={0.72} />
      </mesh>
      {/* Tablo Tuvali */}
      <mesh position={[0, 0, 0.028]}>
        <planeGeometry args={[1.0, 0.7]} />
        <meshStandardMaterial map={artTex} roughness={0.72} />
      </mesh>
    </group>
  );
}

/**
 * Tavandan Sarkan Retro Kahvehane Sarkıt Lambası (emaye başlık + sıcak Edison ampul).
 */
export function CeilingLampProcedural(_props: AssetRenderProps) {
  return (
    <group name="ceiling_lamp_procedural">
      {/* Tavan Rozeti */}
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.065, 0.075, 0.04, 14]} />
        <meshStandardMaterial color="#2a221d" roughness={0.45} metalness={0.7} />
      </mesh>
      {/* Kablo / Askı Çubuğu */}
      <mesh position={[0, -0.45, 0]}>
        <cylinderGeometry args={[0.008, 0.008, 0.9, 8]} />
        <meshStandardMaterial color="#1f1a17" roughness={0.7} />
      </mesh>
      {/* Pirinç Duy */}
      <mesh position={[0, -0.92, 0]}>
        <cylinderGeometry args={[0.032, 0.042, 0.08, 12]} />
        <meshStandardMaterial color="#c6963e" roughness={0.3} metalness={0.85} />
      </mesh>
      {/* Yeşil Emaye Başlık */}
      <mesh position={[0, -1.0, 0]} castShadow>
        <coneGeometry args={[0.26, 0.14, 22, 1, true]} />
        <meshStandardMaterial
          color="#1e4d34"
          roughness={0.32}
          metalness={0.35}
          side={2}
        />
      </mesh>
      {/* Sıcak Parlayan Edison Ampul */}
      <mesh position={[0, -1.04, 0]}>
        <sphereGeometry args={[0.055, 14, 12]} />
        <meshStandardMaterial
          color="#fff0c9"
          emissive="#ffbd59"
          emissiveIntensity={3.2}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}

'use client';

import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BEVERAGE_CATALOG, type BeverageType } from '@kafe101/shared';
import { GRAPHICS_PRESETS, useSettingsStore } from '@/stores/use-settings-store';
import { getMarbleTexture, getWainscotingTexture } from '../textures';
import type { AssetRenderProps } from '../registry';
import { KahvehaneSemaveri } from './KahvehaneSemaveri';

let sharedGlassGeo: THREE.LatheGeometry | null = null;
let sharedLiquidGeo: THREE.LatheGeometry | null = null;

function getSharedTeaGlassGeometries(): {
  glassGeo: THREE.LatheGeometry;
  liquidGeo: THREE.LatheGeometry;
} {
  if (!sharedGlassGeo) {
    const outerProfile = [
      new THREE.Vector2(0.0, 0.012),
      new THREE.Vector2(0.022, 0.012),
      new THREE.Vector2(0.029, 0.035),
      new THREE.Vector2(0.022, 0.062), // İnce bel
      new THREE.Vector2(0.029, 0.096), // Üst ağız
    ];
    sharedGlassGeo = new THREE.LatheGeometry(outerProfile, 18);
  }
  if (!sharedLiquidGeo) {
    const innerLiquid = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.019, 0.0),
      new THREE.Vector2(0.025, 0.02),
      new THREE.Vector2(0.019, 0.046),
      new THREE.Vector2(0.024, 0.066),
      new THREE.Vector2(0.0, 0.066),
    ];
    sharedLiquidGeo = new THREE.LatheGeometry(innerLiquid, 16);
  }
  return { glassGeo: sharedGlassGeo, liquidGeo: sharedLiquidGeo };
}

export function disposeTeaStationGeometries(): void {
  if (sharedGlassGeo) {
    sharedGlassGeo.dispose();
    sharedGlassGeo = null;
  }
  if (sharedLiquidGeo) {
    sharedLiquidGeo.dispose();
    sharedLiquidGeo = null;
  }
}

const ORALET_JARS = [
  { label: 'Portakal', z: -0.55, color: '#f97316', cap: '#c9973e' },
  { label: 'Kivi', z: -0.36, color: '#22c55e', cap: '#c9973e' },
  { label: 'Kuşburnu', z: -0.17, color: '#e11d48', cap: '#c9973e' },
] as const;

/**
 * Çay Ocağı Tezgâhı: Ahşap lambri ön yüz, mermer tezgâh, parlak bakır semaver/kazan,
 * renkli Oralet kavanozları, metal şekerlik, kaşıklık ve bakır Türk kahvesi cezvesi.
 * Yerel koordinatta ön yüz +X yönüne (salona) bakar.
 */
export const TeaCounterProcedural = memo(function TeaCounterProcedural(_props: AssetRenderProps) {
  const marbleTex = useMemo(() => getMarbleTexture(), []);
  const woodTex = useMemo(() => getWainscotingTexture(), []);

  return (
    <group name="tea_counter_procedural">
      {/* Ana Ahşap Tezgâh Gövdesi */}
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.88, 0.88, 3.1]} />
        <meshStandardMaterial map={woodTex} roughness={0.62} />
      </mesh>

      {/* Mermer Tezgâh Üst Tablası */}
      <mesh position={[0.03, 0.905, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.98, 0.055, 3.2]} />
        <meshStandardMaterial map={marbleTex} roughness={0.32} metalness={0.05} />
      </mesh>

      {/* Arka Mermer Süpürgelik */}
      <mesh position={[-0.43, 0.99, 0]}>
        <boxGeometry args={[0.04, 0.14, 3.18]} />
        <meshStandardMaterial map={marbleTex} roughness={0.35} />
      </mesh>

      {/* Bakır Kahvehane Semaveri / Kazanı (Tezgâhın Kuzey Ucunda, musluk salona +X yönüne bakar) */}
      <KahvehaneSemaveri
        position={[-0.06, 0.933, -1.05]}
        rotation={[0, Math.PI / 2, 0]}
        scale={1.18}
        variant="copper"
        isLit
        showTeapot
      />

      {/* Cam Oralet Toz Kavanozları (Portakal, Kivi, Kuşburnu) */}
      {ORALET_JARS.map((jar) => (
        <group key={jar.label} position={[-0.22, 0.933, jar.z]}>
          {/* İç Renkli Oralet Tozu */}
          <mesh position={[0, 0.072, 0]}>
            <cylinderGeometry args={[0.052, 0.052, 0.13, 14]} />
            <meshStandardMaterial color={jar.color} roughness={0.68} />
          </mesh>
          {/* Dış Cam Kavanoz */}
          <mesh position={[0, 0.088, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.17, 16]} />
            <meshPhysicalMaterial
              color="#f8fbff"
              roughness={0.08}
              transmission={0.68}
              transparent
              opacity={0.48}
            />
          </mesh>
          {/* Pirinç Vida Kapak & Tutamak */}
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.063, 0.063, 0.022, 16]} />
            <meshStandardMaterial color={jar.cap} roughness={0.28} metalness={0.86} />
          </mesh>
          <mesh position={[0, 0.198, 0]}>
            <sphereGeometry args={[0.015, 10, 10]} />
            <meshStandardMaterial color={jar.cap} roughness={0.26} metalness={0.88} />
          </mesh>
        </group>
      ))}

      {/* İstiflenmiş Çay Tabakları */}
      <group position={[0.14, 0.94, 0.72]}>
        {[0, 1, 2, 3, 4].map((idx) => (
          <mesh key={idx} position={[0, idx * 0.014, 0]}>
            <cylinderGeometry args={[0.062, 0.045, 0.012, 14]} />
            <meshStandardMaterial color="#ede7dc" roughness={0.22} />
          </mesh>
        ))}
      </group>

      {/* Parlak Metal Şekerlik */}
      <group position={[-0.16, 0.933, 1.02]}>
        <mesh position={[0, 0.012, 0]}>
          <cylinderGeometry args={[0.045, 0.052, 0.024, 14]} />
          <meshStandardMaterial color="#cfd5db" roughness={0.22} metalness={0.9} />
        </mesh>
        <mesh position={[0, 0.078, 0]}>
          <cylinderGeometry args={[0.064, 0.048, 0.11, 16]} />
          <meshStandardMaterial color="#d8dee4" roughness={0.2} metalness={0.92} />
        </mesh>
        <mesh position={[0, 0.138, 0]}>
          <sphereGeometry args={[0.062, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
          <meshStandardMaterial color="#d8dee4" roughness={0.2} metalness={0.92} />
        </mesh>
        <mesh position={[0, 0.175, 0]}>
          <sphereGeometry args={[0.014, 10, 10]} />
          <meshStandardMaterial color="#c9973e" roughness={0.26} metalness={0.88} />
        </mesh>
      </group>

      {/* Çay Kaşığı Kavanozu */}
      <group position={[0.12, 0.933, 1.06]}>
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[0.04, 0.036, 0.11, 14]} />
          <meshStandardMaterial color="#d7ece8" roughness={0.18} transparent opacity={0.62} />
        </mesh>
        {[-0.015, 0, 0.015].map((off, idx) => (
          <mesh key={idx} position={[off, 0.09, (idx - 1) * 0.01]} rotation={[0.12 * (idx - 1), 0.3 * idx, -0.14]}>
            <cylinderGeometry args={[0.003, 0.005, 0.13, 6]} />
            <meshStandardMaterial color="#dce1e6" roughness={0.2} metalness={0.92} />
          </mesh>
        ))}
      </group>

      {/* Bakır Cezveli Türk Kahvesi İstasyonu */}
      <group position={[0.18, 0.933, 1.33]}>
        {/* Mini Pirinç Ocak Kaidesi */}
        <mesh position={[0, 0.025, 0]}>
          <cylinderGeometry args={[0.095, 0.105, 0.05, 16]} />
          <meshStandardMaterial color="#2a2523" roughness={0.5} metalness={0.75} />
        </mesh>
        <mesh position={[0, 0.052, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.008, 16]} />
          <meshStandardMaterial color="#d9601a" emissive="#ff4d00" emissiveIntensity={1.4} />
        </mesh>
        {/* Bakır Cezve */}
        <mesh position={[0, 0.1, 0]}>
          <cylinderGeometry args={[0.036, 0.052, 0.095, 16]} />
          <meshStandardMaterial color="#b86b3a" roughness={0.24} metalness={0.88} />
        </mesh>
        {/* Cezve Sapı */}
        <mesh position={[-0.09, 0.135, 0]} rotation={[0, 0, 0.28]}>
          <cylinderGeometry args={[0.006, 0.007, 0.13, 8]} />
          <meshStandardMaterial color="#2f1b10" roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
});

export interface TeapotProceduralProps extends AssetRenderProps {
  steamIntensity?: number;
  isPouring?: boolean;
}

/**
 * Klasik iki katlı Türk çaydanlığı (alt suluk + üst demlik + ısıya bağlı buhar & dökme eğimi).
 */
export function TeapotProcedural({
  steamIntensity = 0.25,
  isPouring = false,
}: TeapotProceduralProps) {
  const rootRef = useRef<THREE.Group>(null);
  const steamRef = useRef<THREE.Group>(null);
  const tiltRef = useRef(0);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const targetTilt = isPouring ? -0.46 : 0;
    tiltRef.current += (targetTilt - tiltRef.current) * (1 - Math.exp(-10 * dt));
    if (rootRef.current) {
      rootRef.current.rotation.z = tiltRef.current;
    }

    if (!steamRef.current) return;
    const steamAllowed = GRAPHICS_PRESETS[useSettingsStore.getState().graphicsQuality].steamEnabled;
    const clampedSteam = steamAllowed ? Math.max(0, Math.min(1, steamIntensity)) : 0;
    steamRef.current.visible = clampedSteam > 0.04;
    if (clampedSteam <= 0.04) return;

    const t = clock.getElapsedTime();
    const speed = 0.55 + clampedSteam * 0.75;
    steamRef.current.children.forEach((child, idx) => {
      const p = (t * speed + idx * 0.2) % 1;
      child.position.y = p * (0.22 + clampedSteam * 0.24);
      child.position.x = Math.sin(t * 2.6 + idx * 1.9) * (0.015 + p * 0.025);
      child.position.z = Math.cos(t * 2.1 + idx * 1.3) * (0.012 + p * 0.02);
      child.scale.setScalar((0.45 + p * 1.1) * (0.65 + clampedSteam * 0.6));
      const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(p * Math.PI) * (0.1 + clampedSteam * 0.28);
    });
  });

  return (
    <group ref={rootRef} name="teapot_procedural">
      {/* Alt Suluk */}
      <mesh position={[0, 0.075, 0]} castShadow>
        <cylinderGeometry args={[0.082, 0.105, 0.15, 18]} />
        <meshStandardMaterial color="#c9cfd4" roughness={0.22} metalness={0.88} />
      </mesh>
      {/* Alt Kulp */}
      <mesh position={[-0.11, 0.09, 0]} rotation={[0, 0, 0.25]}>
        <torusGeometry args={[0.045, 0.01, 8, 14, Math.PI]} />
        <meshStandardMaterial color="#1d1b1b" roughness={0.6} />
      </mesh>
      {/* Alt İbrik Emziği */}
      <mesh position={[0.105, 0.105, 0]} rotation={[0, 0, -0.65]}>
        <cylinderGeometry args={[0.01, 0.022, 0.09, 10]} />
        <meshStandardMaterial color="#c9cfd4" roughness={0.22} metalness={0.88} />
      </mesh>

      {/* Üst Demlik */}
      <mesh position={[0, 0.205, 0]} castShadow>
        <cylinderGeometry args={[0.062, 0.082, 0.125, 18]} />
        <meshStandardMaterial color="#d4d9de" roughness={0.2} metalness={0.9} />
      </mesh>
      {/* Demlik Kapağı ve Siyah Tutacağı */}
      <mesh position={[0, 0.275, 0]} castShadow>
        <sphereGeometry args={[0.06, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <meshStandardMaterial color="#d4d9de" roughness={0.2} metalness={0.9} />
      </mesh>
      <mesh position={[0, 0.34, 0]}>
        <sphereGeometry args={[0.016, 10, 10]} />
        <meshStandardMaterial color="#1b1919" roughness={0.5} />
      </mesh>
      {/* Üst Kulp */}
      <mesh position={[-0.088, 0.21, 0]} rotation={[0, 0, 0.25]}>
        <torusGeometry args={[0.036, 0.009, 8, 14, Math.PI]} />
        <meshStandardMaterial color="#1d1b1b" roughness={0.6} />
      </mesh>
      {/* Üst Emzik */}
      <mesh position={[0.085, 0.22, 0]} rotation={[0, 0, -0.6]}>
        <cylinderGeometry args={[0.008, 0.018, 0.075, 10]} />
        <meshStandardMaterial color="#d4d9de" roughness={0.2} metalness={0.9} />
      </mesh>

      {/* Buhar */}
      <group ref={steamRef} position={[0.115, 0.255, 0]}>
        {[0, 1, 2, 3, 4].map((idx) => (
          <mesh key={idx} userData={{ ignoreRaycast: true }}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <meshBasicMaterial color="#fff9f0" transparent opacity={0.22} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export interface TeaGlassProceduralProps extends AssetRenderProps {
  fillLevel?: number;
  isHot?: boolean;
  beverage?: BeverageType;
}

/**
 * İnce belli Türk çay bardağı (LatheGeometry profili) + çay tabağı + küçük kaşık.
 * fillLevel (0..1) değerine göre dinamik içecek seviyesi, içecek rengi (çay/oralet/muz/kuşburnu/ıhlamur) ve sıcak buhar gösterir.
 */
export function TeaGlassProcedural({
  variant,
  fillLevel,
  isHot,
  beverage = 'tea',
}: TeaGlassProceduralProps) {
  const steamRef = useRef<THREE.Group>(null);
  const { glassGeo, liquidGeo } = useMemo(() => getSharedTeaGlassGeometries(), []);
  const drinkVisual = BEVERAGE_CATALOG[beverage] ?? BEVERAGE_CATALOG.tea;

  const effectiveFill =
    typeof fillLevel === 'number'
      ? Math.max(0, Math.min(1, fillLevel))
      : variant === 'empty'
        ? 0
        : 1;
  const showSteam = (isHot ?? effectiveFill > 0.1) && effectiveFill > 0.05;

  useFrame(({ clock }) => {
    if (!steamRef.current) return;
    const steamAllowed = GRAPHICS_PRESETS[useSettingsStore.getState().graphicsQuality].steamEnabled;
    const visible = steamAllowed && showSteam;
    steamRef.current.visible = visible;
    if (!visible) return;
    const t = clock.getElapsedTime();
    steamRef.current.children.forEach((child, idx) => {
      const p = (t * 0.7 + idx * 0.5) % 1;
      child.position.y = p * 0.12;
      child.position.x = Math.sin(t * 2.5 + idx * 2.2) * 0.008;
      child.scale.setScalar(0.5 + p * 0.85);
      const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(p * Math.PI) * 0.2;
    });
  });

  if (beverage === 'turkish_coffee') {
    return (
      <group name="turkish_coffee_fincan_procedural">
        {/* Porselen Tabak */}
        <mesh position={[0, 0.006, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.062, 0.042, 0.012, 18]} />
          <meshStandardMaterial color="#f5efe7" roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.0125, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.052, 0.06, 18]} />
          <meshStandardMaterial color="#c9973e" roughness={0.3} metalness={0.82} />
        </mesh>

        {/* Porselen Kahve Fincanı + Kulbu */}
        <mesh position={[-0.012, 0.036, 0]} castShadow>
          <cylinderGeometry args={[0.031, 0.022, 0.052, 16]} />
          <meshStandardMaterial color="#f5efe7" roughness={0.2} />
        </mesh>
        <mesh position={[0.022, 0.038, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <torusGeometry args={[0.013, 0.0035, 8, 12, Math.PI]} />
          <meshStandardMaterial color="#f5efe7" roughness={0.22} />
        </mesh>
        {/* Köpüklü Kahve Yüzeyi */}
        {effectiveFill > 0.01 && (
          <mesh position={[-0.012, 0.024 + effectiveFill * 0.032, 0]}>
            <cylinderGeometry args={[0.027, 0.024, 0.014, 14]} />
            <meshStandardMaterial color="#593320" roughness={0.55} />
          </mesh>
        )}

        {/* Yanında Küçük Soğuk Su Bardağı */}
        <mesh position={[0.058, 0.034, 0.026]}>
          <cylinderGeometry args={[0.018, 0.015, 0.056, 14]} />
          <meshPhysicalMaterial
            color="#e7f5ff"
            roughness={0.08}
            transmission={0.7}
            transparent
            opacity={0.55}
          />
        </mesh>
        <mesh position={[0.058, 0.028, 0.026]}>
          <cylinderGeometry args={[0.015, 0.013, 0.038, 12]} />
          <meshStandardMaterial color="#bde0fe" transparent opacity={0.55} roughness={0.12} />
        </mesh>

        {/* Sıcak Kahve Buharı */}
        <group ref={steamRef} position={[-0.012, 0.072, 0]}>
          {[0, 1].map((idx) => (
            <mesh key={idx} userData={{ ignoreRaycast: true }}>
              <sphereGeometry args={[0.011, 6, 6]} />
              <meshBasicMaterial color="#fff8ef" transparent opacity={0.16} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>
    );
  }

  return (
    <group name="tea_glass_procedural">
      {/* Kırmızı Kenarlı Beyaz Çay Tabağı */}
      <mesh position={[0, 0.006, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.056, 0.036, 0.012, 18]} />
        <meshStandardMaterial color="#f2ece2" roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.0125, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.044, 0.054, 18]} />
        <meshStandardMaterial color="#a6281c" roughness={0.35} />
      </mesh>

      {/* Çay Sıvısı (Tavşan Kanı — doluluk oranına göre yükselir/azalır) */}
      {effectiveFill > 0.01 && (
        <mesh
          geometry={liquidGeo}
          position={[0, 0.016, 0]}
          scale={[1, Math.max(0.12, effectiveFill), 1]}
        >
          <meshStandardMaterial
            color={drinkVisual.color}
            emissive={drinkVisual.emissive}
            emissiveIntensity={0.28}
            roughness={0.14}
            transparent
            opacity={drinkVisual.opacity}
          />
        </mesh>
      )}

      {/* İnce Belli Cam */}
      <mesh geometry={glassGeo} castShadow>
        <meshPhysicalMaterial
          color="#fff9f0"
          roughness={0.08}
          metalness={0.0}
          transmission={0.62}
          transparent
          opacity={0.55}
        />
      </mesh>

      {/* Küçük Çay Kaşığı */}
      <mesh position={[0.04, 0.015, 0.015]} rotation={[0, 0.4, 0.08]}>
        <boxGeometry args={[0.065, 0.003, 0.01]} />
        <meshStandardMaterial color="#cfd4d8" roughness={0.2} metalness={0.9} />
      </mesh>

      {/* Sıcak Çay Buharı */}
      <group ref={steamRef} position={[0, 0.1, 0]}>
        {[0, 1].map((idx) => (
          <mesh key={idx} userData={{ ignoreRaycast: true }}>
            <sphereGeometry args={[0.012, 6, 6]} />
            <meshBasicMaterial color="#fff8ef" transparent opacity={0.16} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Askılı geleneksel metal kahveci çay tepsisi.
 */
export function TeaTrayProcedural(_props: AssetRenderProps) {
  return (
    <group name="tea_tray_procedural">
      {/* Tepsi Tabanı */}
      <mesh position={[0, 0.008, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.175, 0.165, 0.014, 24]} />
        <meshStandardMaterial color="#c9cfd4" roughness={0.25} metalness={0.86} />
      </mesh>
      {/* Yükseltilmiş Kenarlık */}
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.172, 0.008, 8, 24]} />
        <meshStandardMaterial color="#b48a3e" roughness={0.3} metalness={0.84} />
      </mesh>
      {/* 3 Askı Çubuğu */}
      {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, idx) => (
        <mesh
          key={idx}
          position={[Math.cos(angle) * 0.09, 0.165, Math.sin(angle) * 0.09]}
          rotation={[Math.sin(angle) * 0.44, 0, -Math.cos(angle) * 0.44]}
        >
          <cylinderGeometry args={[0.004, 0.004, 0.34, 6]} />
          <meshStandardMaterial color="#b89044" roughness={0.28} metalness={0.86} />
        </mesh>
      ))}
      {/* Üst Tutma Halkası */}
      <mesh position={[0, 0.33, 0]}>
        <torusGeometry args={[0.032, 0.007, 8, 16]} />
        <meshStandardMaterial color="#b89044" roughness={0.28} metalness={0.88} />
      </mesh>
    </group>
  );
}

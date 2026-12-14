'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useRadioStore } from '@/stores/use-radio-store';
import type { AssetRenderProps } from '../registry';

interface RadioTextures {
  woodMap: THREE.CanvasTexture | null;
  grilleMap: THREE.CanvasTexture | null;
  dialMap: THREE.CanvasTexture | null;
}

let cachedRadioTextures: RadioTextures | null = null;

function createRadioTextures(): RadioTextures {
  if (typeof document === 'undefined') {
    return { woodMap: null, grilleMap: null, dialMap: null };
  }
  if (cachedRadioTextures) return cachedRadioTextures;

  // 1) Ceviz ahşap kasa dokusu
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wCtx = woodCanvas.getContext('2d');
  if (wCtx) {
    wCtx.fillStyle = '#5a3118';
    wCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i += 1) {
      wCtx.strokeStyle = i % 3 === 0 ? '#3e1f0d' : '#734223';
      wCtx.globalAlpha = 0.22;
      wCtx.lineWidth = 1.5 + (i % 3);
      wCtx.beginPath();
      const y = (i / 90) * 256;
      wCtx.moveTo(0, y);
      wCtx.bezierCurveTo(85, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
      wCtx.stroke();
    }
    wCtx.globalAlpha = 1;
  }
  const woodMap = new THREE.CanvasTexture(woodCanvas);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.needsUpdate = true;

  // 2) Dokuma kumaş hoparlör ızgarası dokusu
  const grilleCanvas = document.createElement('canvas');
  grilleCanvas.width = 128;
  grilleCanvas.height = 128;
  const gCtx = grilleCanvas.getContext('2d');
  if (gCtx) {
    gCtx.fillStyle = '#baa074';
    gCtx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        gCtx.fillStyle = (x + y) % 8 === 0 ? '#d2bc93' : '#967c52';
        gCtx.fillRect(x, y, 2, 2);
      }
    }
    gCtx.strokeStyle = '#d4aa57';
    gCtx.globalAlpha = 0.35;
    gCtx.lineWidth = 1;
    for (let x = 16; x < 128; x += 32) {
      gCtx.beginPath();
      gCtx.moveTo(x, 0);
      gCtx.lineTo(x, 128);
      gCtx.stroke();
    }
    gCtx.globalAlpha = 1;
  }
  const grilleMap = new THREE.CanvasTexture(grilleCanvas);
  grilleMap.colorSpace = THREE.SRGBColorSpace;
  grilleMap.wrapS = THREE.RepeatWrapping;
  grilleMap.wrapT = THREE.RepeatWrapping;
  grilleMap.repeat.set(2, 2);
  grilleMap.needsUpdate = true;

  // 3) Sıcak kehribar nostaljik frekans kadranı dokusu
  const dialCanvas = document.createElement('canvas');
  dialCanvas.width = 256;
  dialCanvas.height = 128;
  const dCtx = dialCanvas.getContext('2d');
  if (dCtx) {
    const grad = dCtx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#ffe4a8');
    grad.addColorStop(0.5, '#f6be61');
    grad.addColorStop(1, '#d18832');
    dCtx.fillStyle = grad;
    dCtx.fillRect(0, 0, 256, 128);

    dCtx.strokeStyle = '#3c1e0c';
    dCtx.lineWidth = 4;
    dCtx.strokeRect(4, 4, 248, 120);

    // FM ölçek çizgisi ve frekans rakamları
    dCtx.strokeStyle = '#4a250e';
    dCtx.lineWidth = 2;
    dCtx.beginPath();
    dCtx.moveTo(22, 66);
    dCtx.lineTo(234, 66);
    dCtx.stroke();

    for (let i = 0; i <= 20; i += 1) {
      const x = 24 + (i / 20) * 208;
      const major = i % 4 === 0;
      dCtx.beginPath();
      dCtx.moveTo(x, major ? 54 : 59);
      dCtx.lineTo(x, 66);
      dCtx.stroke();
    }

    const freqs = ['88', '92', '96', '100', '104', '108'];
    dCtx.fillStyle = '#321708';
    dCtx.font = 'bold 17px Georgia, serif';
    dCtx.textAlign = 'center';
    freqs.forEach((f, idx) => {
      const x = 24 + (idx / 5) * 208;
      dCtx.fillText(f, x, 46);
    });

    dCtx.font = 'bold 16px Georgia, serif';
    dCtx.fillStyle = '#5c260a';
    dCtx.fillText('KAFE 101 · İSTANBUL FM', 128, 96);
  }
  const dialMap = new THREE.CanvasTexture(dialCanvas);
  dialMap.colorSpace = THREE.SRGBColorSpace;
  dialMap.needsUpdate = true;

  cachedRadioTextures = { woodMap, grilleMap, dialMap };
  return cachedRadioTextures;
}

export function disposeVintageRadioResources(): void {
  if (!cachedRadioTextures) return;
  cachedRadioTextures.woodMap?.dispose();
  cachedRadioTextures.grilleMap?.dispose();
  cachedRadioTextures.dialMap?.dispose();
  cachedRadioTextures = null;
}

/**
 * KAFE 101 3D Nostaljik Ahşap Kahvehane Radyosu (`VintageRadio`).
 * Yerel koordinatta alt pabuçları y = 0 düzleminde durur ve ön yüzü +Z yönüne bakar.
 * Radyo açıkken kehribar frekans kadranı parlar, güç/frekans düğmeleri animasyonla döner.
 */
export function VintageRadioProcedural(_props: AssetRenderProps) {
  const textures = useMemo(() => createRadioTextures(), []);

  const dialMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pilotMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const needleRef = useRef<THREE.Mesh>(null);
  const powerKnobRef = useRef<THREE.Group>(null);
  const tuneKnobRef = useRef<THREE.Group>(null);

  const animRef = useRef({
    glow: 1,
    powerRot: 0.45,
    tuneRot: 0,
    lastKnobNonce: -1,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const { radioState, knobTurnNonce } = useRadioStore.getState();
    const a = animRef.current;

    if (a.lastKnobNonce === -1) {
      a.lastKnobNonce = knobTurnNonce;
    } else if (a.lastKnobNonce !== knobTurnNonce) {
      a.lastKnobNonce = knobTurnNonce;
      a.tuneRot += 1.15;
    }

    const targetGlow = radioState.isPlaying ? 1 : 0;
    a.glow = THREE.MathUtils.lerp(a.glow, targetGlow, 1 - Math.exp(-9 * dt));

    const targetPowerRot = radioState.isPlaying ? 0.55 : -0.65;
    a.powerRot = THREE.MathUtils.lerp(a.powerRot, targetPowerRot, 1 - Math.exp(-12 * dt));

    if (dialMatRef.current) {
      const shimmer = radioState.isPlaying ? 0.06 * Math.sin(clock.getElapsedTime() * 3.1) : 0;
      dialMatRef.current.emissiveIntensity = a.glow * (1.45 + shimmer);
    }
    if (pilotMatRef.current) {
      pilotMatRef.current.emissiveIntensity = a.glow * 2.1;
    }
    if (powerKnobRef.current) {
      powerKnobRef.current.rotation.z = -a.powerRot;
    }
    if (tuneKnobRef.current) {
      tuneKnobRef.current.rotation.z = THREE.MathUtils.lerp(
        tuneKnobRef.current.rotation.z,
        -a.tuneRot,
        1 - Math.exp(-10 * dt)
      );
    }
    if (needleRef.current) {
      let seed = 0;
      for (let i = 0; i < radioState.currentTrackId.length; i += 1) {
        seed = (seed * 31 + radioState.currentTrackId.charCodeAt(i)) % 997;
      }
      const targetX = 0.06 + ((seed % 100) / 100) * 0.11;
      needleRef.current.position.x = THREE.MathUtils.lerp(
        needleRef.current.position.x,
        targetX,
        1 - Math.exp(-8 * dt)
      );
    }
  });

  return (
    <group name="vintage_radio_procedural">
      {/* 4 Kauçuk Ayak (alt yüzey y = 0) */}
      {(
        [
          [-0.17, -0.065],
          [0.17, -0.065],
          [-0.17, 0.065],
          [0.17, 0.065],
        ] as const
      ).map(([fx, fz], idx) => (
        <mesh key={idx} position={[fx, 0.006, fz]}>
          <cylinderGeometry args={[0.015, 0.017, 0.012, 10]} />
          <meshStandardMaterial color="#1c1917" roughness={0.85} />
        </mesh>
      ))}

      {/* Ana Ceviz Ahşap Gövde */}
      <mesh position={[0, 0.132, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.44, 0.24, 0.19]} />
        <meshStandardMaterial
          map={textures.woodMap}
          color="#b8845d"
          roughness={0.42}
          metalness={0.06}
        />
      </mesh>

      {/* Üst & Ön Pirinç Dekoratif Çerçeve Şeridi */}
      <mesh position={[0, 0.246, 0.01]} castShadow>
        <boxGeometry args={[0.448, 0.014, 0.196]} />
        <meshStandardMaterial color="#b98e40" roughness={0.32} metalness={0.78} />
      </mesh>
      <mesh position={[0, 0.132, 0.095]}>
        <boxGeometry args={[0.415, 0.21, 0.008]} />
        <meshStandardMaterial color="#3c1f0e" roughness={0.5} />
      </mesh>

      {/* Sol Taraf: Kumaş Hoparlör Izgarası + Yatay Pirinç Çubuklar */}
      <mesh position={[-0.082, 0.134, 0.1]}>
        <boxGeometry args={[0.21, 0.165, 0.006]} />
        <meshStandardMaterial map={textures.grilleMap} roughness={0.92} />
      </mesh>
      {[-0.04, 0, 0.04].map((yOff, idx) => (
        <mesh key={idx} position={[-0.082, 0.134 + yOff, 0.105]}>
          <boxGeometry args={[0.215, 0.006, 0.004]} />
          <meshStandardMaterial color="#c99c49" roughness={0.28} metalness={0.86} />
        </mesh>
      ))}

      {/* Sağ Üst: Parlayan Kehribar Frekans Kadranı + İbre */}
      <group position={[0.115, 0.17, 0.101]}>
        {/* Pirinç Kadran Çerçevesi */}
        <mesh position={[0, 0, -0.002]}>
          <boxGeometry args={[0.155, 0.085, 0.006]} />
          <meshStandardMaterial color="#c79941" roughness={0.28} metalness={0.85} />
        </mesh>
        {/* Parlayan Emissive Kadran Camı */}
        <mesh position={[0, 0, 0.002]}>
          <planeGeometry args={[0.142, 0.072]} />
          <meshStandardMaterial
            ref={dialMatRef}
            map={textures.dialMap}
            emissive="#ff9f2e"
            emissiveMap={textures.dialMap}
            emissiveIntensity={1.45}
            roughness={0.22}
          />
        </mesh>
      </group>

      {/* Hareketli Kırmızı Frekans İbresi */}
      <mesh ref={needleRef} position={[0.115, 0.172, 0.105]}>
        <boxGeometry args={[0.004, 0.056, 0.003]} />
        <meshStandardMaterial color="#c8231a" emissive="#ff3b2e" emissiveIntensity={0.35} />
      </mesh>

      {/* Küçük Yeşil/Kehribar "Magic Eye" Güç Lambası */}
      <mesh position={[0.115, 0.223, 0.101]}>
        <sphereGeometry args={[0.007, 10, 10]} />
        <meshStandardMaterial
          ref={pilotMatRef}
          color="#a8ff78"
          emissive="#7cff4f"
          emissiveIntensity={2.0}
        />
      </mesh>

      {/* İki Adet Bakelit + Pirinç Çevirmeli Düğme (Sol: Güç/Ses, Sağ: Frekans) */}
      <group ref={powerKnobRef} position={[0.072, 0.078, 0.106]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.023, 0.018, 16]} />
          <meshStandardMaterial color="#211813" roughness={0.38} />
        </mesh>
        <mesh position={[0, 0, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 0.004, 14]} />
          <meshStandardMaterial color="#d2a54d" roughness={0.26} metalness={0.86} />
        </mesh>
        <mesh position={[0, 0.012, 0.009]}>
          <boxGeometry args={[0.003, 0.012, 0.005]} />
          <meshStandardMaterial color="#f5e6c4" roughness={0.3} />
        </mesh>
      </group>

      <group ref={tuneKnobRef} position={[0.158, 0.078, 0.106]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.02, 0.023, 0.018, 16]} />
          <meshStandardMaterial color="#211813" roughness={0.38} />
        </mesh>
        <mesh position={[0, 0, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 0.004, 14]} />
          <meshStandardMaterial color="#d2a54d" roughness={0.26} metalness={0.86} />
        </mesh>
        <mesh position={[0, 0.012, 0.009]}>
          <boxGeometry args={[0.003, 0.012, 0.005]} />
          <meshStandardMaterial color="#f5e6c4" roughness={0.3} />
        </mesh>
      </group>

      {/* Metal Teleskopik Anten (Sağ Arka Köşeden Açılı Yükselir) */}
      <group position={[0.175, 0.252, -0.055]} rotation={[0.16, 0, -0.3]}>
        {/* Döner Anten Tabanı */}
        <mesh position={[0, 0.01, 0]}>
          <cylinderGeometry args={[0.01, 0.013, 0.02, 10]} />
          <meshStandardMaterial color="#bfc6cc" roughness={0.22} metalness={0.9} />
        </mesh>
        {/* Alt, Orta, Üst Teleskopik Çubuk */}
        <mesh position={[0, 0.11, 0]} castShadow>
          <cylinderGeometry args={[0.005, 0.006, 0.18, 8]} />
          <meshStandardMaterial color="#d0d6dc" roughness={0.18} metalness={0.92} />
        </mesh>
        <mesh position={[0, 0.26, 0]} castShadow>
          <cylinderGeometry args={[0.0035, 0.0045, 0.14, 8]} />
          <meshStandardMaterial color="#dde3e9" roughness={0.16} metalness={0.94} />
        </mesh>
        <mesh position={[0, 0.37, 0]} castShadow>
          <cylinderGeometry args={[0.0022, 0.003, 0.1, 8]} />
          <meshStandardMaterial color="#e5eaef" roughness={0.15} metalness={0.95} />
        </mesh>
        {/* Anten Uç Topuzu */}
        <mesh position={[0, 0.425, 0]}>
          <sphereGeometry args={[0.0065, 10, 10]} />
          <meshStandardMaterial color="#e5eaef" roughness={0.15} metalness={0.95} />
        </mesh>
      </group>
    </group>
  );
}

export default VintageRadioProcedural;

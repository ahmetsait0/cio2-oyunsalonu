'use client';

import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { WAITER_WAYPOINTS } from '@kafe101/shared';
import { TeaGlassProcedural, TeaTrayProcedural } from '@/assets/procedural/TeaStationAssets';
import { interactionRegistry } from '@/interaction/registry';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useSocialStore } from '@/stores/use-social-store';
import { transientMotion } from '@/stores/use-transient-store';

const WAITER_LINES = [
  'Çaylar taze, oralet, muz, kuşburnu, ıhlamur var!',
  'Buyurun abim, tavşan kanı çay mı portakal oralet mi?',
  'Muzlu oralet yeni açıldı, deneyen bayılıyor!',
  'Sıcak çay, ıhlamur, kuşburnu... İsteyen [E] bassın!',
] as const;

const WAYPOINT_SPEED = 1.15; // m/sn

/**
 * Kahvehane içinde dolaşan interaktif 3D Çaycı NPC ("Çaycı Hüseyin Usta").
 * Elinde askılı gümüş çay tepsisi (çay, portakal oralet, muzlu oralet) taşır.
 * Yakınındaki oyunculara [E] veya butonla sıcak içecek menüsünü açar.
 */
export function CafeWaiterNpc() {
  const rootRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Mesh>(null);
  const rightLegRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const badgeRef = useRef<HTMLDivElement>(null);

  const navRef = useRef({
    waypointIdx: 0,
    pauseTimerSec: 4.5,
    walkPhase: 0,
    posX: WAITER_WAYPOINTS[0]!.position[0],
    posZ: WAITER_WAYPOINTS[0]!.position[2],
    yaw: 0,
    nearbyReported: false,
    lineIdx: 0,
    lineTimerSec: 0,
  });

  const [speechText, setSpeechText] = useState<string>(WAITER_LINES[0]);

  useEffect(() => {
    return interactionRegistry.register({
      id: 'npc_cafe_waiter',
      kind: 'waiter_npc',
      maxDistance: 3.1,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        return {
          targetId: 'npc_cafe_waiter',
          primaryKey: 'E',
          primaryLabel: 'Çaycıdan İçecek İste',
          subtitle: 'Çay · Portakal / Kivi / Muz Oralet · Kuşburnu · Ihlamur',
        };
      },
      canInteract(ctx) {
        return ctx.posture === 'STANDING';
      },
      onInteract() {
        if (document.pointerLockElement) {
          document.exitPointerLock();
        }
        useSocialStore.getState().setBeverageMenuOpen(true);
      },
    });
  }, []);

  useFrame(({ camera, clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const nav = navRef.current;

    const pPos = transientMotion.position;
    const dxPlayer = pPos[0] - nav.posX;
    const dzPlayer = pPos[2] - nav.posZ;
    const distToPlayer = Math.hypot(dxPlayer, dzPlayer);

    const isNearPlayer = distToPlayer <= 3.0;
    if (isNearPlayer !== nav.nearbyReported) {
      nav.nearbyReported = isNearPlayer;
      useSocialStore.getState().setWaiterNearby(isNearPlayer);
    }

    // Oyuncu çok yakındaysa durup müşteriye döner; yoksa devriye noktasından sonrakine yürür
    let isMoving = false;
    if (isNearPlayer && useCafeStore.getState().hasEnteredCafe) {
      const targetYaw = Math.atan2(-dxPlayer, -dzPlayer);
      let diff = ((targetYaw - nav.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      nav.yaw += diff * (1 - Math.exp(-6 * dt));
    } else if (nav.pauseTimerSec > 0) {
      nav.pauseTimerSec -= dt;
    } else {
      const nextIdx = (nav.waypointIdx + 1) % WAITER_WAYPOINTS.length;
      const wp = WAITER_WAYPOINTS[nextIdx]!;
      const tx = wp.position[0];
      const tz = wp.position[2];
      const dx = tx - nav.posX;
      const dz = tz - nav.posZ;
      const dist = Math.hypot(dx, dz);

      if (dist <= 0.12) {
        nav.waypointIdx = nextIdx;
        nav.pauseTimerSec = 5.5 + (nextIdx % 2) * 1.5;
      } else {
        isMoving = true;
        const step = Math.min(dist, WAYPOINT_SPEED * dt);
        nav.posX += (dx / dist) * step;
        nav.posZ += (dz / dist) * step;

        const targetYaw = Math.atan2(-dx, -dz);
        let diff = ((targetYaw - nav.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        nav.yaw += diff * (1 - Math.exp(-8 * dt));
      }
    }

    // Konuşma cümlelerini düzenli döndür
    nav.lineTimerSec += dt;
    if (nav.lineTimerSec >= 7.5) {
      nav.lineTimerSec = 0;
      nav.lineIdx = (nav.lineIdx + 1) % WAITER_LINES.length;
      setSpeechText(WAITER_LINES[nav.lineIdx]!);
    }

    if (rootRef.current) {
      rootRef.current.position.set(nav.posX, 0, nav.posZ);
      rootRef.current.rotation.set(0, nav.yaw, 0);
    }

    const t = clock.getElapsedTime();
    const damp = 1 - Math.exp(-10 * dt);
    if (isMoving) {
      nav.walkPhase += dt * 7.2;
      const swing = Math.sin(nav.walkPhase) * 0.42;
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = swing;
        rightLegRef.current.rotation.x = -swing;
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = -swing * 0.65;
      }
    } else {
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, damp);
        rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, damp);
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = THREE.MathUtils.lerp(leftArmRef.current.rotation.x, 0, damp);
      }
    }

    if (rightArmRef.current) {
      // Tepsi taşıyan sağ kol her zaman dengede
      rightArmRef.current.rotation.x = -1.18 + Math.sin(t * 2.2) * 0.03;
    }
    if (headRef.current) {
      headRef.current.rotation.y = isNearPlayer ? 0 : Math.sin(t * 0.9) * 0.22;
    }

    if (badgeRef.current) {
      const dxCam = camera.position.x - nav.posX;
      const dzCam = camera.position.z - nav.posZ;
      const show =
        useCafeStore.getState().hasEnteredCafe && dxCam * dxCam + dzCam * dzCam <= 56;
      badgeRef.current.style.display = show ? 'flex' : 'none';
    }
  });

  return (
    <group
      ref={rootRef}
      name="cafe_waiter_npc"
      position={[WAITER_WAYPOINTS[0]!.position[0], 0, WAITER_WAYPOINTS[0]!.position[2]]}
    >
      {/* Görünmez etkileşim hedef kutusu */}
      <mesh position={[0, 1.05, 0]} userData={{ interactableId: 'npc_cafe_waiter' }}>
        <boxGeometry args={[0.65, 1.85, 0.55]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Bacaklar */}
      <group position={[0, 0.82, 0]}>
        <mesh ref={leftLegRef} position={[-0.095, -0.41, 0]} castShadow>
          <boxGeometry args={[0.11, 0.78, 0.11]} />
          <meshStandardMaterial color="#1f2024" roughness={0.85} />
        </mesh>
        <mesh ref={rightLegRef} position={[0.095, -0.41, 0]} castShadow>
          <boxGeometry args={[0.11, 0.78, 0.11]} />
          <meshStandardMaterial color="#1f2024" roughness={0.85} />
        </mesh>
      </group>

      {/* Üst Gövde (Beyaz Gömlek + Kahveci Önlüğü / Yeleği) */}
      <group position={[0, 0.82, 0]}>
        <mesh position={[0, 0.23, 0]} castShadow>
          <boxGeometry args={[0.37, 0.45, 0.22]} />
          <meshStandardMaterial color="#f5f0e6" roughness={0.75} />
        </mesh>
        {/* Kahveci Önlüğü */}
        <mesh position={[0, 0.08, -0.115]} castShadow>
          <boxGeometry args={[0.34, 0.58, 0.018]} />
          <meshStandardMaterial color="#5b2217" roughness={0.8} />
        </mesh>

        {/* Sol Kol */}
        <group ref={leftArmRef} position={[-0.22, 0.38, 0]}>
          <mesh position={[0, -0.16, 0]} castShadow>
            <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
            <meshStandardMaterial color="#f5f0e6" roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.34, 0]}>
            <sphereGeometry args={[0.038, 10, 10]} />
            <meshStandardMaterial color="#dca680" roughness={0.68} />
          </mesh>
        </group>

        {/* Sağ Kol + Askılı Gümüş Kahveci Tepsisi (Çay, Portakal & Muz Oralet) */}
        <group ref={rightArmRef} position={[0.22, 0.38, 0]}>
          <mesh position={[0, -0.16, 0]} castShadow>
            <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
            <meshStandardMaterial color="#f5f0e6" roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.34, 0]}>
            <sphereGeometry args={[0.038, 10, 10]} />
            <meshStandardMaterial color="#dca680" roughness={0.68} />
          </mesh>

          <group position={[0, -0.62, -0.05]} rotation={[1.18, 0, 0]} userData={{ ignoreRaycast: true }}>
            <TeaTrayProcedural />
            {/* Tepsideki Sıcak İçecekler */}
            <group position={[-0.06, 0.016, 0.03]} scale={[0.78, 0.78, 0.78]}>
              <TeaGlassProcedural fillLevel={0.95} isHot beverage="tea" />
            </group>
            <group position={[0.06, 0.016, 0.03]} scale={[0.78, 0.78, 0.78]}>
              <TeaGlassProcedural fillLevel={0.95} isHot beverage="oralet_orange" />
            </group>
            <group position={[0, 0.016, -0.065]} scale={[0.78, 0.78, 0.78]}>
              <TeaGlassProcedural fillLevel={0.95} isHot beverage="oralet_banana" />
            </group>
          </group>
        </group>

        {/* Boyun, Kafa & Pala Bıyık */}
        <mesh position={[0, 0.47, 0]}>
          <cylinderGeometry args={[0.052, 0.058, 0.08, 10]} />
          <meshStandardMaterial color="#dca680" roughness={0.7} />
        </mesh>
        <group ref={headRef} position={[0, 0.59, -0.01]}>
          <mesh castShadow>
            <boxGeometry args={[0.19, 0.22, 0.2]} />
            <meshStandardMaterial color="#dca680" roughness={0.68} />
          </mesh>
          {/* Kasket / Şapka */}
          <mesh position={[0, 0.11, -0.01]}>
            <boxGeometry args={[0.205, 0.055, 0.22]} />
            <meshStandardMaterial color="#2e2a27" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.085, -0.12]}>
            <boxGeometry args={[0.18, 0.018, 0.06]} />
            <meshStandardMaterial color="#25211e" roughness={0.8} />
          </mesh>
          {/* Gözler & Bıyık */}
          <mesh position={[-0.045, 0.02, -0.102]}>
            <boxGeometry args={[0.022, 0.018, 0.01]} />
            <meshStandardMaterial color="#1b1817" />
          </mesh>
          <mesh position={[0.045, 0.02, -0.102]}>
            <boxGeometry args={[0.022, 0.018, 0.01]} />
            <meshStandardMaterial color="#1b1817" />
          </mesh>
          <mesh position={[0, -0.028, -0.105]}>
            <boxGeometry args={[0.085, 0.022, 0.016]} />
            <meshStandardMaterial color="#3b2f2a" roughness={0.9} />
          </mesh>
        </group>

        {/* Çaycı Etiketi & Konuşma Balonu */}
        <Html position={[0, 0.96, 0]} center distanceFactor={6}>
          <div
            ref={badgeRef}
            style={{ display: 'none' }}
            className="pointer-events-none flex-col items-center gap-1"
          >
            <div className="max-w-[230px] rounded-2xl border border-amber-300/60 bg-[#1e120a]/92 px-3 py-1 text-center text-[11px] font-semibold text-amber-100 shadow-xl backdrop-blur-md">
              {speechText}
            </div>
            <div className="flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-[#2a170c]/90 px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap text-amber-200 shadow">
              <span>☕ Çaycı Hüseyin Usta</span>
            </div>
          </div>
        </Html>
      </group>
    </group>
  );
}

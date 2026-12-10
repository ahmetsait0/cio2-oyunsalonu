'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { OKEY_RACK_LAYOUT } from '@kafe101/shared';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useOkeyStore } from '@/stores/use-okey-store';
import { getDieMaterials, getSharedDieGeometry } from './TileTextures';

/**
 * BoxGeometry yüz normallerine göre zarın üst yüz sayısını dot-product ile okur.
 * [+X:3, -X:4, +Y:1, -Y:6, +Z:2, -Z:5]
 */
const DIE_FACE_NORMALS: readonly { local: THREE.Vector3; value: number }[] = [
  { local: new THREE.Vector3(1, 0, 0), value: 3 },
  { local: new THREE.Vector3(-1, 0, 0), value: 4 },
  { local: new THREE.Vector3(0, 1, 0), value: 1 },
  { local: new THREE.Vector3(0, -1, 0), value: 6 },
  { local: new THREE.Vector3(0, 0, 1), value: 2 },
  { local: new THREE.Vector3(0, 0, -1), value: 5 },
];

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const TEMP_NORMAL = new THREE.Vector3();

export function readDieTopFace(quat: THREE.Quaternion): number {
  let bestVal = 1;
  let bestDot = -Infinity;

  for (const face of DIE_FACE_NORMALS) {
    TEMP_NORMAL.copy(face.local).applyQuaternion(quat);
    const dot = TEMP_NORMAL.dot(WORLD_UP);
    if (dot > bestDot) {
      bestDot = dot;
      bestVal = face.value;
    }
  }
  return bestVal;
}

/**
 * Rapier fizik motoruyla masaya atılan 2 adet 3D zar.
 * Zarlar masada yuvarlanıp durunca üst yüzler dot-product ile okunur ve oyun motoruna iletilir.
 */
export function PhysicalDice3D() {
  const phase = useOkeyStore((s) => s.gameState?.phase ?? null);
  const isDiceRolling = useOkeyStore((s) => s.isDiceRolling);
  const diceRollNonce = useOkeyStore((s) => s.diceRollNonce);
  const requestDiceRoll = useOkeyStore((s) => s.requestDiceRoll);
  const resolvePhysicalDice = useOkeyStore((s) => s.resolvePhysicalDice);

  const die1Ref = useRef<RapierRigidBody>(null);
  const die2Ref = useRef<RapierRigidBody>(null);

  const dieGeometry = useMemo(() => getSharedDieGeometry(), []);
  const dieMaterials = useMemo(() => getDieMaterials(), []);

  const [showDiceOnTable, setShowDiceOnTable] = useState(false);

  const simStateRef = useRef<{
    active: boolean;
    settledFrames: number;
    startedAtMs: number;
    resolved: boolean;
    lastResolvedValues: [number, number] | null;
  }>({
    active: false,
    settledFrames: 0,
    startedAtMs: 0,
    resolved: false,
    lastResolvedValues: null,
  });

  const quat1 = useRef(new THREE.Quaternion());
  const quat2 = useRef(new THREE.Quaternion());
  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
    };
  }, []);

  // ROLLING_DICE aşamasında zarları göster; oyun ilerleyince gizle
  useEffect(() => {
    if (phase === 'ROLLING_DICE') {
      setShowDiceOnTable(true);
    } else if (phase !== null && phase !== 'DEALING') {
      setShowDiceOnTable(false);
    }
  }, [phase]);

  // Zar fırlatma tetiklendiğinde iki zarı dinamik Rapier itkisiyle masa merkezine fırlat
  useEffect(() => {
    if (!isDiceRolling || diceRollNonce === 0) return;

    soundManager.play('dice_roll', [0, OKEY_RACK_LAYOUT.feltY + 0.05, 0], 0.92);

    if (resolveTimerRef.current) {
      clearTimeout(resolveTimerRef.current);
      resolveTimerRef.current = null;
    }

    const rafId = requestAnimationFrame(() => {
      const b1 = die1Ref.current;
      const b2 = die2Ref.current;
      if (!b1 || !b2) return;

      const baseY = OKEY_RACK_LAYOUT.feltY + 0.19;
      const angle = Math.random() * Math.PI * 2;
      const dirX = Math.cos(angle);
      const dirZ = Math.sin(angle);

      b1.setTranslation({ x: -dirX * 0.14 - 0.03, y: baseY, z: -dirZ * 0.14 }, true);
      b2.setTranslation({ x: -dirX * 0.14 + 0.04, y: baseY + 0.03, z: -dirZ * 0.14 + 0.02 }, true);

      b1.setRotation(
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)
        ),
        true
      );
      b2.setRotation(
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)
        ),
        true
      );

      b1.setLinvel(
        {
          x: dirX * (0.48 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.12,
          y: -0.35,
          z: dirZ * (0.48 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.12,
        },
        true
      );
      b2.setLinvel(
        {
          x: dirX * (0.45 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.14,
          y: -0.25,
          z: dirZ * (0.45 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.14,
        },
        true
      );

      b1.setAngvel(
        {
          x: (Math.random() - 0.5) * 26,
          y: (Math.random() - 0.5) * 26,
          z: (Math.random() - 0.5) * 26,
        },
        true
      );
      b2.setAngvel(
        {
          x: (Math.random() - 0.5) * 26,
          y: (Math.random() - 0.5) * 26,
          z: (Math.random() - 0.5) * 26,
        },
        true
      );
      b1.wakeUp();
      b2.wakeUp();

      simStateRef.current = {
        active: true,
        settledFrames: 0,
        startedAtMs: performance.now(),
        resolved: false,
        lastResolvedValues: null,
      };
    });

    return () => cancelAnimationFrame(rafId);
  }, [isDiceRolling, diceRollNonce]);

  useFrame(() => {
    const sim = simStateRef.current;
    if (!sim.active || sim.resolved) return;

    const b1 = die1Ref.current;
    const b2 = die2Ref.current;
    if (!b1 || !b2) return;

    const elapsedSec = (performance.now() - sim.startedAtMs) / 1000;

    const v1 = b1.linvel();
    const w1 = b1.angvel();
    const v2 = b2.linvel();
    const w2 = b2.angvel();

    const speed1 = Math.hypot(v1.x, v1.y, v1.z) + Math.hypot(w1.x, w1.y, w1.z);
    const speed2 = Math.hypot(v2.x, v2.y, v2.z) + Math.hypot(w2.x, w2.y, w2.z);

    if (elapsedSec > 0.45 && speed1 < 0.12 && speed2 < 0.12) {
      sim.settledFrames += 1;
    } else {
      sim.settledFrames = 0;
    }

    if (sim.settledFrames >= 8 || elapsedSec >= 2.8) {
      sim.resolved = true;
      sim.active = false;

      // Zarlar durduğunda hızlarını sıfırla ki gizli sensör modunda aşağı sürüklenmesinler
      b1.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b1.setAngvel({ x: 0, y: 0, z: 0 }, true);
      b2.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b2.setAngvel({ x: 0, y: 0, z: 0 }, true);

      const r1 = b1.rotation();
      const r2 = b2.rotation();
      quat1.current.set(r1.x, r1.y, r1.z, r1.w);
      quat2.current.set(r2.x, r2.y, r2.z, r2.w);

      const d1 = readDieTopFace(quat1.current);
      const d2 = readDieTopFace(quat2.current);
      sim.lastResolvedValues = [d1, d2];

      // Tek kişilik modda duran zarları okuyup yerel oyun motorunu ilerlet;
      // multiplayer'da sunucu authoritative zar sonucunu gönderir.
      if (useMultiplayerStore.getState().playMode !== 'multiplayer') {
        resolveTimerRef.current = setTimeout(() => {
          resolvePhysicalDice(d1, d2);
        }, 550);
      }
    }
  });

  const idleY = OKEY_RACK_LAYOUT.feltY + 0.016;

  return (
    <group name="physical_dice_system">
      {/* Bekleme konumunda (henüz atılmamışken) tıklanabilir 2 zar */}
      {showDiceOnTable && phase === 'ROLLING_DICE' && !isDiceRolling && (
        <group
          onClick={(e) => {
            if (useCafeStore.getState().posture !== 'SEATED') return;
            e.stopPropagation();
            requestDiceRoll();
          }}
        >
          <mesh
            position={[-0.028, idleY, 0]}
            rotation={[0, 0.35, 0]}
            geometry={dieGeometry}
            material={dieMaterials}
            castShadow
          />
          <mesh
            position={[0.028, idleY, 0.014]}
            rotation={[0, -0.45, 0]}
            geometry={dieGeometry}
            material={dieMaterials}
            castShadow
          />
          {/* Tıklama vurgusu halkası */}
          <mesh position={[0, OKEY_RACK_LAYOUT.feltY + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.058, 0.072, 28]} />
            <meshBasicMaterial color="#fbbf24" transparent opacity={0.75} />
          </mesh>
        </group>
      )}

      {/* Kalıcı dinamik Rapier RigidBody zarlar (asla remount edilmez) */}
      <group visible={isDiceRolling}>
        <RigidBody
          ref={die1Ref}
          type="dynamic"
          gravityScale={isDiceRolling ? 1 : 0}
          colliders={false}
          restitution={0.38}
          friction={0.62}
          linearDamping={0.45}
          angularDamping={0.55}
          position={[-0.03, OKEY_RACK_LAYOUT.feltY + 0.5, 0]}
        >
          <CuboidCollider args={[0.014, 0.014, 0.014]} sensor={!isDiceRolling} />
          <mesh geometry={dieGeometry} material={dieMaterials} castShadow receiveShadow />
        </RigidBody>

        <RigidBody
          ref={die2Ref}
          type="dynamic"
          gravityScale={isDiceRolling ? 1 : 0}
          colliders={false}
          restitution={0.38}
          friction={0.62}
          linearDamping={0.45}
          angularDamping={0.55}
          position={[0.03, OKEY_RACK_LAYOUT.feltY + 0.5, 0]}
        >
          <CuboidCollider args={[0.014, 0.014, 0.014]} sensor={!isDiceRolling} />
          <mesh geometry={dieGeometry} material={dieMaterials} castShadow receiveShadow />
        </RigidBody>
      </group>
    </group>
  );
}

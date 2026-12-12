'use client';

import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { AMBIENT_NPC_TABLE_POS, type BeverageType } from '@kafe101/shared';
import { ASSET_REGISTRY, type AssetId } from '@/assets/registry';
import { ModelSlot } from '@/assets/ModelSlot';
import { TeaGlassProcedural } from '@/assets/procedural/TeaStationAssets';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from '@/stores/use-cafe-store';

interface AmbientNpcSeat {
  name: string;
  vest: string;
  shirt: string;
  pants: string;
  hair: string;
  skin: string;
  chairPos: [number, number, number];
  chairRotY: number;
  beverage: BeverageType;
  coasterPos: [number, number, number];
}

const NPC_PLAYERS: readonly AmbientNpcSeat[] = [
  {
    name: 'İsmail Amca',
    vest: '#4e342e',
    shirt: '#e8dec8',
    pants: '#222428',
    hair: '#8a8279',
    skin: '#d9a17b',
    chairPos: [0, 0, 1.15],
    chairRotY: 0,
    beverage: 'tea',
    coasterPos: [0.52, 0.768, 0.56],
  },
  {
    name: 'Salih Abi',
    vest: '#1e4231',
    shirt: '#ece4d4',
    pants: '#25262b',
    hair: '#2c2421',
    skin: '#d69c75',
    chairPos: [1.15, 0, 0],
    chairRotY: Math.PI / 2,
    beverage: 'oralet_orange',
    coasterPos: [0.56, 0.768, -0.52],
  },
  {
    name: 'Nuri Dayı',
    vest: '#2b3957',
    shirt: '#e9e1cf',
    pants: '#202226',
    hair: '#9c968d',
    skin: '#dca580',
    chairPos: [0, 0, -1.15],
    chairRotY: Math.PI,
    beverage: 'oralet_banana',
    coasterPos: [-0.52, 0.768, -0.56],
  },
  {
    name: 'Cemal Usta',
    vest: '#643d1d',
    shirt: '#eadec9',
    pants: '#272522',
    hair: '#3a2d28',
    skin: '#d49a73',
    chairPos: [-1.15, 0, 0],
    chairRotY: -Math.PI / 2,
    beverage: 'kusburnu',
    coasterPos: [-0.56, 0.768, 0.52],
  },
] as const;

const NPC_CHATTER = [
  'Bu taş beklediğim taştı be Salih!',
  'Çift gidiyorum bu el, dikkat et...',
  'Çaycıı! İki demli çay bir de muzlu!',
  'Okey kimde kaldı acaba?',
  'Per çok sağlam geldi bu tur!',
] as const;

function NpcCollider({ assetId }: { assetId: AssetId }) {
  const spec = ASSET_REGISTRY[assetId].collider;
  const offset = spec.offset ?? [0, 0, 0];
  if (spec.shape === 'cuboid' && spec.args.length >= 3) {
    return (
      <CuboidCollider
        args={[spec.args[0]!, spec.args[1]!, spec.args[2]!]}
        position={offset}
      />
    );
  }
  return null;
}

/**
 * Kahvehanede sürekli göstermelik oyun oynayan 2. NPC Masası (4 mahalle abisi).
 * Sırayla taş çekme/atma animasyonu, 3D taş tıkırtısı sesi, sıcak içecekler ve sohbet balonları içerir.
 */
export function AmbientNpcTable() {
  const armRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const headRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const badgeRef = useRef<HTMLDivElement>(null);

  const simRef = useRef({
    activeSeat: 0,
    turnElapsedSec: 0,
    turnDurationSec: 2.6,
    movePulse: 0,
    chatterIdx: 0,
    chatterElapsedSec: 0,
  });

  const [bubbleLine, setBubbleLine] = useState<{ seat: number; text: string }>({
    seat: 0,
    text: NPC_CHATTER[0],
  });

  // Sabit masa ortası sahte taş dizilimi (GC dostu)
  const centerStacks = useMemo(
    () => [
      [-0.14, 0.78, -0.06] as [number, number, number],
      [-0.08, 0.78, -0.06] as [number, number, number],
      [-0.02, 0.78, -0.06] as [number, number, number],
      [0.05, 0.78, 0.04] as [number, number, number],
      [0.11, 0.78, 0.04] as [number, number, number],
      [0.17, 0.78, 0.04] as [number, number, number],
      [-0.16, 0.78, 0.1] as [number, number, number],
      [-0.1, 0.78, 0.1] as [number, number, number],
      [0.14, 0.78, -0.14] as [number, number, number],
    ],
    []
  );

  useFrame(({ camera, clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const sim = simRef.current;

    sim.turnElapsedSec += dt;
    if (sim.turnElapsedSec >= sim.turnDurationSec) {
      sim.turnElapsedSec = 0;
      sim.activeSeat = (sim.activeSeat + 1) % 4;
      sim.turnDurationSec = 2.1 + Math.random() * 1.4;
      sim.movePulse = 1;

      if (useCafeStore.getState().hasEnteredCafe) {
        soundManager.play(
          'tile_clack',
          [AMBIENT_NPC_TABLE_POS[0], 0.82, AMBIENT_NPC_TABLE_POS[2]],
          0.35
        );
      }
    }

    if (sim.movePulse > 0.001) {
      sim.movePulse = Math.max(0, sim.movePulse - dt * 1.9);
    }

    sim.chatterElapsedSec += dt;
    if (sim.chatterElapsedSec >= 5.2) {
      sim.chatterElapsedSec = 0;
      sim.chatterIdx = (sim.chatterIdx + 1) % NPC_CHATTER.length;
      setBubbleLine({
        seat: sim.chatterIdx % 4,
        text: NPC_CHATTER[sim.chatterIdx]!,
      });
    }

    const t = clock.getElapsedTime();
    for (let i = 0; i < 4; i += 1) {
      const arm = armRefs.current[i];
      if (arm) {
        if (i === sim.activeSeat && sim.movePulse > 0.01) {
          const swing = Math.sin(sim.movePulse * Math.PI);
          arm.rotation.x = -1.45 - swing * 0.45;
        } else {
          arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, -1.45, 1 - Math.exp(-8 * dt));
        }
      }

      const head = headRefs.current[i];
      if (head) {
        const targetYaw =
          i === sim.activeSeat ? Math.sin(t * 2.2) * 0.12 : Math.sin(t * 0.9 + i * 1.7) * 0.24;
        head.rotation.y = targetYaw;
        head.rotation.x = 0.22; // Masadaki taşlara bakar
      }
    }

    if (badgeRef.current) {
      const dx = camera.position.x - AMBIENT_NPC_TABLE_POS[0];
      const dz = camera.position.z - AMBIENT_NPC_TABLE_POS[2];
      const show = useCafeStore.getState().hasEnteredCafe && dx * dx + dz * dz <= 42;
      badgeRef.current.style.display = show ? 'flex' : 'none';
    }
  });

  return (
    <group name="ambient_npc_game_table" position={AMBIENT_NPC_TABLE_POS}>
      {/* Fiziksel Masa */}
      <RigidBody type="fixed" colliders={false}>
        <NpcCollider assetId="furniture.okey_table" />
        <ModelSlot assetId="furniture.okey_table" />
      </RigidBody>

      {/* Masa Üstü Göstermelik Taşlar & İçecekler */}
      {centerStacks.map((pos, idx) => (
        <mesh key={idx} position={pos} castShadow>
          <boxGeometry args={[0.044, 0.012, 0.034]} />
          <meshStandardMaterial color="#f5ebd1" roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 0.785, 0]} castShadow>
        <boxGeometry args={[0.042, 0.02, 0.042]} />
        <meshStandardMaterial color="#efe0be" roughness={0.4} />
      </mesh>

      {/* 4 Koltuk, 4 Oturan NPC, 4 Istaka & Bardak */}
      {NPC_PLAYERS.map((npc, idx) => (
        <group key={npc.name}>
          <RigidBody
            type="fixed"
            colliders={false}
            position={npc.chairPos}
            rotation={[0, npc.chairRotY, 0]}
          >
            <NpcCollider assetId="furniture.chair" />
            <ModelSlot assetId="furniture.chair" variant="side" />
          </RigidBody>

          {/* Masadaki Küçük Ahşap Istaka + Kapalı Taş Dizisi */}
          <group position={[0, 0.77, 0]} rotation={[0, npc.chairRotY, 0]}>
            <mesh position={[0, 0.036, 0.52]} rotation={[-0.28, 0, 0]} castShadow>
              <boxGeometry args={[0.56, 0.085, 0.025]} />
              <meshStandardMaterial color="#5d3519" roughness={0.5} />
            </mesh>
            {[-0.2, -0.12, -0.04, 0.04, 0.12, 0.2].map((ox, tIdx) => (
              <mesh key={tIdx} position={[ox, 0.044, 0.505]} rotation={[-0.28, 0, 0]} castShadow>
                <boxGeometry args={[0.036, 0.048, 0.011]} />
                <meshStandardMaterial color="#f2e6cb" roughness={0.38} />
              </mesh>
            ))}
          </group>

          {/* Masadaki Sıcak İçecek (Çay / Oralet / Muzlu / Kuşburnu) */}
          <group position={npc.coasterPos} scale={[0.92, 0.92, 0.92]}>
            <TeaGlassProcedural fillLevel={0.78} isHot beverage={npc.beverage} />
          </group>

          {/* Oturan NPC Karakteri */}
          <group position={[npc.chairPos[0], 0.05, npc.chairPos[2]]} rotation={[0, npc.chairRotY, 0]}>
            {/* Oturan Bacaklar */}
            <mesh position={[0, 0.055, -0.06]} castShadow>
              <boxGeometry args={[0.31, 0.11, 0.28]} />
              <meshStandardMaterial color={npc.pants} roughness={0.85} />
            </mesh>
            <mesh position={[-0.095, -0.15, -0.18]} castShadow>
              <boxGeometry args={[0.1, 0.34, 0.1]} />
              <meshStandardMaterial color={npc.pants} roughness={0.85} />
            </mesh>
            <mesh position={[0.095, -0.15, -0.18]} castShadow>
              <boxGeometry args={[0.1, 0.34, 0.1]} />
              <meshStandardMaterial color={npc.pants} roughness={0.85} />
            </mesh>

            {/* Gövde */}
            <group position={[0, 0.1, 0]}>
              <mesh position={[0, 0.23, 0]} castShadow>
                <boxGeometry args={[0.36, 0.44, 0.21]} />
                <meshStandardMaterial color={npc.vest} roughness={0.78} />
              </mesh>
              <mesh position={[0, 0.3, -0.098]}>
                <boxGeometry args={[0.14, 0.24, 0.025]} />
                <meshStandardMaterial color={npc.shirt} roughness={0.82} />
              </mesh>

              {/* Sol Kol */}
              <group position={[-0.21, 0.38, 0]} rotation={[-1.4, 0, 0]}>
                <mesh position={[0, -0.16, 0]} castShadow>
                  <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
                  <meshStandardMaterial color={npc.shirt} roughness={0.8} />
                </mesh>
                <mesh position={[0, -0.34, 0]}>
                  <sphereGeometry args={[0.038, 10, 10]} />
                  <meshStandardMaterial color={npc.skin} roughness={0.68} />
                </mesh>
              </group>

              {/* Sağ Kol (Taş Oynayan El) */}
              <group
                ref={(el) => {
                  armRefs.current[idx] = el;
                }}
                position={[0.21, 0.38, 0]}
                rotation={[-1.45, 0, 0]}
              >
                <mesh position={[0, -0.16, 0]} castShadow>
                  <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
                  <meshStandardMaterial color={npc.shirt} roughness={0.8} />
                </mesh>
                <mesh position={[0, -0.34, 0]}>
                  <sphereGeometry args={[0.038, 10, 10]} />
                  <meshStandardMaterial color={npc.skin} roughness={0.68} />
                </mesh>
              </group>

              {/* Kafa */}
              <group
                ref={(el) => {
                  headRefs.current[idx] = el;
                }}
                position={[0, 0.59, -0.01]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.19, 0.22, 0.2]} />
                  <meshStandardMaterial color={npc.skin} roughness={0.68} />
                </mesh>
                <mesh position={[0, 0.1, 0.008]}>
                  <boxGeometry args={[0.2, 0.055, 0.21]} />
                  <meshStandardMaterial color={npc.hair} roughness={0.85} />
                </mesh>
                <mesh position={[-0.045, 0.02, -0.102]}>
                  <boxGeometry args={[0.022, 0.018, 0.01]} />
                  <meshStandardMaterial color="#1b1817" />
                </mesh>
                <mesh position={[0.045, 0.02, -0.102]}>
                  <boxGeometry args={[0.022, 0.018, 0.01]} />
                  <meshStandardMaterial color="#1b1817" />
                </mesh>
              </group>
            </group>
          </group>
        </group>
      ))}

      {/* Masa Üstü Sohbet Balonu */}
      <Html position={[0, 1.55, 0]} center distanceFactor={6}>
        <div
          ref={badgeRef}
          style={{ display: 'none' }}
          className="pointer-events-none flex-col items-center gap-1"
        >
          <div className="rounded-2xl border border-amber-300/45 bg-[#1a110a]/90 px-3 py-1 text-[11px] font-semibold whitespace-nowrap text-amber-100 shadow-lg backdrop-blur-md">
            {NPC_PLAYERS[bubbleLine.seat]?.name}: &ldquo;{bubbleLine.text}&rdquo;
          </div>
          <span className="rounded-full border border-emerald-400/35 bg-emerald-950/85 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
            Yan Okey Masası (NPC)
          </span>
        </div>
      </Html>
    </group>
  );
}

'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { RemotePlayerInfo } from '@kafe101/shared';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import {
  remoteWorldPositions,
  sampleInterpolatedPose,
} from '@/stores/use-transient-store';
import { useVoiceStore } from '@/stores/use-voice-store';

const PATRON_STYLES = [
  { vest: '#5b3124', shirt: '#ebe1cc', pants: '#27262b', hair: '#312926', skin: '#dca680' },
  { vest: '#1f4434', shirt: '#e6e2d8', pants: '#21262e', hair: '#655f5a', skin: '#d89f79' },
  { vest: '#2a3754', shirt: '#ece6d8', pants: '#242329', hair: '#231c19', skin: '#d59a74' },
  { vest: '#63411e', shirt: '#e7dcc8', pants: '#2b2522', hair: '#807972', skin: '#dda883' },
] as const;

const PROXIMITY_BADGE_DISTANCE_SQ = 5.5 * 5.5;

interface RemoteAvatarProps {
  player: RemotePlayerInfo;
}

function RemotePlayerAvatar({ player }: RemoteAvatarProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyPostureRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Mesh>(null);
  const rightLegRef = useRef<THREE.Mesh>(null);
  const seatedLegsRef = useRef<THREE.Group>(null);
  const standingLegsRef = useRef<THREE.Group>(null);
  const badgeRef = useRef<HTMLDivElement>(null);

  const voiceState = useVoiceStore((s) => s.peerVoiceStates[player.playerId]);
  const style = PATRON_STYLES[player.avatarStyleIndex % PATRON_STYLES.length]!;
  const walkPhaseRef = useRef(player.avatarStyleIndex * 1.4);

  const fallbackPose = useMemo(
    () => ({
      position: player.position,
      yaw: player.yaw,
      pitch: player.pitch,
      actionState: player.actionState,
    }),
    [player.position, player.yaw, player.pitch, player.actionState]
  );

  useEffect(() => {
    return () => {
      remoteWorldPositions.delete(player.playerId);
    };
  }, [player.playerId]);

  useFrame(({ camera, clock }, delta) => {
    const dt = Math.min(0.05, delta);
    const pose = sampleInterpolatedPose(player.playerId, fallbackPose);

    remoteWorldPositions.set(player.playerId, pose.position);

    const root = rootRef.current;
    if (root) {
      root.position.set(pose.position[0], pose.position[1], pose.position[2]);
      root.rotation.set(0, pose.yaw, 0);
    }

    const isSitting = pose.actionState === 'sitting' || player.isPhysicallySeated;
    const isMoving = pose.actionState === 'walking' || pose.actionState === 'running';
    const isRunning = pose.actionState === 'running';

    if (seatedLegsRef.current && standingLegsRef.current && bodyPostureRef.current) {
      seatedLegsRef.current.visible = isSitting;
      standingLegsRef.current.visible = !isSitting;
      // Otururken root position[1] = ~0.5 (sandalye), ayaktayken 0.0 (zemin -> kalça 0.85)
      bodyPostureRef.current.position.y = isSitting ? 0.1 : 0.82;
    }

    if (headRef.current) {
      headRef.current.rotation.x = THREE.MathUtils.clamp(-pose.pitch * 0.55, -0.5, 0.5);
    }

    if (isMoving && !isSitting) {
      const speed = isRunning ? 12 : 7;
      const amp = isRunning ? 0.65 : 0.42;
      walkPhaseRef.current += dt * speed;
      const swing = Math.sin(walkPhaseRef.current) * amp;

      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = swing;
        rightLegRef.current.rotation.x = -swing;
      }
      if (leftArmRef.current && rightArmRef.current) {
        leftArmRef.current.rotation.x = -swing * 0.75;
        rightArmRef.current.rotation.x = swing * 0.75;
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = Math.abs(Math.sin(walkPhaseRef.current)) * 0.025;
      }
    } else {
      const t = clock.getElapsedTime() + player.avatarStyleIndex * 1.1;
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, 0.18);
        rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, 0.18);
      }
      if (leftArmRef.current && rightArmRef.current) {
        const targetArmX = isSitting ? -1.45 : 0;
        leftArmRef.current.rotation.x = THREE.MathUtils.lerp(
          leftArmRef.current.rotation.x,
          targetArmX,
          0.18
        );
        rightArmRef.current.rotation.x = THREE.MathUtils.lerp(
          rightArmRef.current.rotation.x,
          targetArmX,
          0.18
        );
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = Math.sin(t * 2) * 0.008;
      }
    }

    // Yalnızca yakın mesafedeki oyuncuların baş üstü isim etiketini göster (<= 5.5m)
    if (badgeRef.current) {
      const dx = camera.position.x - pose.position[0];
      const dy = camera.position.y - (pose.position[1] + (isSitting ? 1.0 : 1.75));
      const dz = camera.position.z - pose.position[2];
      const distSq = dx * dx + dy * dy + dz * dz;
      const shouldShow =
        useCafeStore.getState().hasEnteredCafe && distSq <= PROXIMITY_BADGE_DISTANCE_SQ;
      badgeRef.current.style.display = shouldShow ? 'flex' : 'none';
    }
  });

  const isSpeaking = voiceState?.speaking ?? false;
  const isMuted = voiceState?.muted ?? player.muted;

  return (
    <group ref={rootRef} name={`remote_player_${player.playerId}`} position={player.position}>
      {/* Ayakta duran bacaklar */}
      <group ref={standingLegsRef} position={[0, 0.82, 0]}>
        <mesh ref={leftLegRef} position={[-0.095, -0.41, 0]} castShadow>
          <boxGeometry args={[0.11, 0.78, 0.11]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh ref={rightLegRef} position={[0.095, -0.41, 0]} castShadow>
          <boxGeometry args={[0.11, 0.78, 0.11]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
      </group>

      {/* Sandalyede oturan bacaklar */}
      <group ref={seatedLegsRef} visible={false}>
        <mesh position={[0, 0.055, -0.06]} castShadow>
          <boxGeometry args={[0.31, 0.11, 0.28]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[-0.095, -0.15, -0.18]} castShadow>
          <boxGeometry args={[0.1, 0.34, 0.1]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[0.095, -0.15, -0.18]} castShadow>
          <boxGeometry args={[0.1, 0.34, 0.1]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
      </group>

      {/* Üst Gövde + Kollar + Kafa */}
      <group ref={bodyPostureRef} position={[0, 0.82, 0]}>
        <group ref={torsoRef}>
          <mesh position={[0, 0.23, 0]} castShadow>
            <boxGeometry args={[0.36, 0.44, 0.21]} />
            <meshStandardMaterial color={style.vest} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.3, -0.098]}>
            <boxGeometry args={[0.14, 0.24, 0.025]} />
            <meshStandardMaterial color={style.shirt} roughness={0.82} />
          </mesh>

          <group ref={leftArmRef} position={[-0.21, 0.38, 0]}>
            <mesh position={[0, -0.16, 0]} castShadow>
              <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.34, 0]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color={style.skin} roughness={0.68} />
            </mesh>
          </group>

          <group ref={rightArmRef} position={[0.21, 0.38, 0]}>
            <mesh position={[0, -0.16, 0]} castShadow>
              <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.34, 0]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color={style.skin} roughness={0.68} />
            </mesh>
          </group>

          {/* Boyun & Kafa (-Z bakış) */}
          <mesh position={[0, 0.47, 0]}>
            <cylinderGeometry args={[0.052, 0.058, 0.08, 10]} />
            <meshStandardMaterial color={style.skin} roughness={0.7} />
          </mesh>
          <group ref={headRef} position={[0, 0.59, -0.01]}>
            <mesh castShadow>
              <boxGeometry args={[0.19, 0.22, 0.2]} />
              <meshStandardMaterial color={style.skin} roughness={0.68} />
            </mesh>
            <mesh position={[0, 0.1, 0.008]}>
              <boxGeometry args={[0.2, 0.055, 0.21]} />
              <meshStandardMaterial color={style.hair} roughness={0.85} />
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

          {/* Yakın Mesafe İsim & Mikrofon Etiketi */}
          <Html position={[0, 0.88, 0]} center distanceFactor={6}>
            <div
              ref={badgeRef}
              style={{ display: 'none' }}
              className="pointer-events-none items-center gap-1.5 rounded-full border border-amber-300/40 bg-[#180f09]/90 px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-amber-50 shadow-lg backdrop-blur-sm"
            >
              <span
                className={`inline-flex h-2 w-2 rounded-full ${
                  !player.connected
                    ? 'bg-rose-400'
                    : isSpeaking
                      ? 'animate-ping bg-emerald-400'
                      : isMuted
                        ? 'bg-amber-200/35'
                        : 'bg-emerald-400'
                }`}
              />
              <span>{player.displayName}</span>
              {!player.connected && (
                <span className="text-[9px] text-rose-300">(Bağlantı koptu)</span>
              )}
              {isSpeaking ? (
                <span className="text-[10px] text-emerald-300" title="Konuşuyor">
                  🎙
                </span>
              ) : isMuted ? (
                <span className="text-[10px] text-amber-200/50" title="Mikrofon Kapalı">
                  🔇
                </span>
              ) : (
                <span className="text-[10px] text-emerald-200/80" title="Mikrofon Açık">
                  🎤
                </span>
              )}
            </div>
          </Html>
        </group>
      </group>
    </group>
  );
}

/**
 * Multiplayer modunda aynı kahvehane odasındaki diğer gerçek oyuncuları
 * 100 ms gecikmeli lerp/slerp interpolasyonuyla sahnede render eder.
 */
export function RemotePlayers3D() {
  const playMode = useMultiplayerStore((s) => s.playMode);
  const room = useMultiplayerStore((s) => s.room);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);

  if (playMode !== 'multiplayer' || !room) {
    return null;
  }

  const remoteHumans = room.players.filter(
    (p) => p.playerId !== localPlayerId && !p.isBot
  );

  return (
    <group name="remote_players_3d">
      {remoteHumans.map((player) => (
        <RemotePlayerAvatar key={player.playerId} player={player} />
      ))}
    </group>
  );
}

'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { BEVERAGE_CATALOG, SOCIAL_CONSTANTS, type RemotePlayerInfo } from '@kafe101/shared';
import {
  FirewoodLogProcedural,
  NewspaperProcedural,
  TespihProcedural,
} from '@/assets/procedural/CafeLifeAssets';
import {
  TeaGlassProcedural,
  TeapotProcedural,
  TeaTrayProcedural,
} from '@/assets/procedural/TeaStationAssets';
import { interactionRegistry } from '@/interaction/registry';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useSocialStore } from '@/stores/use-social-store';
import {
  remoteAvatarAnims,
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

const PROXIMITY_BADGE_DISTANCE_SQ = 5.8 * 5.8;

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
  const bubble = useSocialStore((s) => s.activeBubbles[player.playerId]);
  const teapotIsBrewed = useSocialStore((s) => s.props.teapot.isBrewed);
  const heldGlass = useSocialStore((s) =>
    player.heldItem?.kind === 'tea_glass'
      ? s.props.glasses.find((g) => g.id === player.heldItem?.id) ?? null
      : null
  );

  const style = PATRON_STYLES[player.avatarStyleIndex % PATRON_STYLES.length]!;
  const walkPhaseRef = useRef(player.avatarStyleIndex * 1.4);
  const interactId = `player_avatar_${player.playerId}`;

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
      remoteAvatarAnims.delete(player.playerId);
    };
  }, [player.playerId]);

  // Uzak oyuncuyu çay ikramı ([E]) ve yakın mesafe şaplak ([R]) hedefi olarak kaydet
  useEffect(() => {
    return interactionRegistry.register({
      id: interactId,
      kind: 'player_avatar',
      maxDistance: SOCIAL_CONSTANTS.offerMaxDistance,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING' || !player.connected) return null;

        const social = useSocialStore.getState();
        const heldGlass =
          ctx.heldItem?.kind === 'tea_glass'
            ? social.props.glasses.find((g) => g.id === ctx.heldItem?.id)
            : null;
        const canOffer = Boolean(heldGlass && heldGlass.fillLevel > 0.05);
        const canSlap = ctx.distance <= SOCIAL_CONSTANTS.slapMaxDistance;

        if (canOffer && heldGlass) {
          const bevLabel = (BEVERAGE_CATALOG[heldGlass.beverage] ?? BEVERAGE_CATALOG.tea).label;
          return {
            targetId: interactId,
            primaryKey: 'E',
            primaryLabel: `${player.displayName}'a ${bevLabel} İkram Et`,
            secondaryKey: canSlap ? 'R' : undefined,
            secondaryLabel: canSlap ? 'Şaplak At' : undefined,
            subtitle: `${bevLabel} (%${Math.round(heldGlass.fillLevel * 100)})`,
          };
        }

        if (canSlap) {
          return {
            targetId: interactId,
            primaryKey: 'R',
            primaryLabel: `${player.displayName}'a Şaplak At`,
            subtitle: 'Yakın Mesafe Şakalaşma (3 sn cooldown)',
          };
        }

        return null;
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING' || !player.connected) return false;
        if (ctx.heldItem?.kind !== 'tea_glass') return false;
        const heldGlass = useSocialStore
          .getState()
          .props.glasses.find((g) => g.id === ctx.heldItem?.id);
        return Boolean(heldGlass && heldGlass.fillLevel > 0.05);
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore.getState().offerTea(player.playerId, playMode);
      },
    });
  }, [interactId, player.connected, player.displayName, player.playerId]);

  useFrame(({ camera, clock }, delta) => {
    const dt = Math.min(0.05, delta);
    const pose = sampleInterpolatedPose(player.playerId, fallbackPose);
    const nowPerf = performance.now();
    const anim = remoteAvatarAnims.get(player.playerId);

    remoteWorldPositions.set(player.playerId, pose.position);

    const root = rootRef.current;
    if (root) {
      root.position.set(pose.position[0], pose.position[1], pose.position[2]);
      root.rotation.set(0, pose.yaw, 0);
    }

    const isSitting = pose.actionState === 'sitting' || player.isPhysicallySeated;
    const isMoving = pose.actionState === 'walking' || pose.actionState === 'running';
    const isRunning = pose.actionState === 'running';
    const isWaving = Boolean(anim && nowPerf < anim.waveUntilMs) || pose.actionState === 'waving';
    const isSlapAttacking = Boolean(anim && nowPerf < anim.slapAttackUntilMs);
    const isSlapHit = Boolean(anim && nowPerf < anim.slapHitUntilMs);
    const isSipping =
      Boolean(anim && nowPerf < anim.sipUntilMs) || pose.actionState === 'sipping';
    const isTespihClicking = Boolean(anim && nowPerf < anim.tespihUntilMs);
    const hasHeld = player.heldItem !== null;

    if (seatedLegsRef.current && standingLegsRef.current && bodyPostureRef.current) {
      seatedLegsRef.current.visible = isSitting;
      standingLegsRef.current.visible = !isSitting;
      bodyPostureRef.current.position.y = isSitting ? 0.09 : 0.82;
      bodyPostureRef.current.position.z = isSitting ? 0.01 : 0;
    }

    const t = clock.getElapsedTime() + player.avatarStyleIndex * 1.1;
    const damp = 1 - Math.exp(-10 * dt);

    // Kafa rotasyonu (şaplak yiyince baş dönmesi / geri tepme animasyonu!)
    if (headRef.current) {
      const basePitch = THREE.MathUtils.clamp(pose.pitch * 0.55, -0.5, 0.5);
      if (isSlapHit && anim) {
        const remain = Math.max(0, (anim.slapHitUntilMs - nowPerf) / 950);
        headRef.current.rotation.x = basePitch + remain * 0.35;
        headRef.current.rotation.y = Math.sin(t * 24) * 0.65 * remain;
        headRef.current.rotation.z = Math.cos(t * 18) * 0.35 * remain;
      } else {
        headRef.current.rotation.x = basePitch;
        headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, 0, damp);
        headRef.current.rotation.z = THREE.MathUtils.lerp(headRef.current.rotation.z, 0, damp);
      }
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
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = -swing * 0.75;
        leftArmRef.current.rotation.z = THREE.MathUtils.lerp(leftArmRef.current.rotation.z, 0, damp);
      }
      if (rightArmRef.current && !isWaving && !isSlapAttacking && !isSipping && !isTespihClicking) {
        rightArmRef.current.rotation.x = hasHeld ? 1.05 : swing * 0.75;
        rightArmRef.current.rotation.z = THREE.MathUtils.lerp(
          rightArmRef.current.rotation.z,
          0,
          damp
        );
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = Math.abs(Math.sin(walkPhaseRef.current)) * 0.025;
        torsoRef.current.rotation.z = THREE.MathUtils.lerp(torsoRef.current.rotation.z, 0, damp);
      }
    } else {
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, damp);
        rightLegRef.current.rotation.x = THREE.MathUtils.lerp(
          rightLegRef.current.rotation.x,
          0,
          damp
        );
      }
      if (leftArmRef.current) {
        const targetLeftX = isSitting ? 1.02 : 0;
        leftArmRef.current.rotation.x = THREE.MathUtils.lerp(
          leftArmRef.current.rotation.x,
          targetLeftX,
          damp
        );
        leftArmRef.current.rotation.z = THREE.MathUtils.lerp(leftArmRef.current.rotation.z, 0, damp);
      }
      if (rightArmRef.current && !isWaving && !isSlapAttacking && !isSipping && !isTespihClicking) {
        const targetRightX = hasHeld ? 1.05 : isSitting ? 1.02 : 0;
        rightArmRef.current.rotation.x = THREE.MathUtils.lerp(
          rightArmRef.current.rotation.x,
          targetRightX,
          damp
        );
        rightArmRef.current.rotation.z = THREE.MathUtils.lerp(
          rightArmRef.current.rotation.z,
          0,
          damp
        );
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = Math.sin(t * 2) * 0.008;
        if (isSlapHit && anim) {
          const remain = Math.max(0, (anim.slapHitUntilMs - nowPerf) / 950);
          torsoRef.current.rotation.z = Math.sin(t * 16) * 0.16 * remain;
        } else {
          torsoRef.current.rotation.z = THREE.MathUtils.lerp(torsoRef.current.rotation.z, 0, damp);
        }
      }
    }

    // Sağ kol özel aksiyon animasyonları (El sallama, şaplak savurma, çay yudumlama; +X rotasyonu ileri -Z uzatır)
    if (rightArmRef.current) {
      if (isSlapAttacking && anim) {
        const p = 1 - Math.max(0, (anim.slapAttackUntilMs - nowPerf) / 420);
        rightArmRef.current.rotation.x = 1.35;
        rightArmRef.current.rotation.z = -0.7 + Math.sin(p * Math.PI) * 1.85;
      } else if (isWaving) {
        rightArmRef.current.rotation.x = 2.65;
        rightArmRef.current.rotation.z = -0.35 + Math.sin(t * 13) * 0.35;
      } else if (isSipping) {
        rightArmRef.current.rotation.x = 2.05;
        rightArmRef.current.rotation.z = 0.34;
        if (headRef.current) {
          headRef.current.rotation.x = 0.16;
        }
      } else if (isTespihClicking && anim) {
        const p = 1 - Math.max(0, (anim.tespihUntilMs - nowPerf) / 340);
        rightArmRef.current.rotation.x = 1.15 + Math.sin(p * Math.PI) * 0.25;
        rightArmRef.current.rotation.z = 0.18 + Math.sin(p * Math.PI) * 0.22;
      }
    }

    // Yakın mesafe isim & konuşma balonu görünürlüğü
    if (badgeRef.current) {
      const dx = camera.position.x - pose.position[0];
      const dy = camera.position.y - (pose.position[1] + (isSitting ? 1.0 : 1.75));
      const dz = camera.position.z - pose.position[2];
      const distSq = dx * dx + dy * dy + dz * dz;
      const shouldShow =
        useCafeStore.getState().hasEnteredCafe &&
        (distSq <= PROXIMITY_BADGE_DISTANCE_SQ || Boolean(bubble));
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

      {/* Sandalyede oturan bacaklar (root.y = 0.50 referansıyla zemin y = -0.50) */}
      <group ref={seatedLegsRef} visible={false}>
        <mesh position={[0, 0.045, 0.01]} castShadow>
          <boxGeometry args={[0.33, 0.1, 0.22]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[-0.095, 0.0475, -0.11]} castShadow>
          <boxGeometry args={[0.115, 0.105, 0.34]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[0.095, 0.0475, -0.11]} castShadow>
          <boxGeometry args={[0.115, 0.105, 0.34]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[-0.095, 0.042, -0.275]} castShadow>
          <sphereGeometry args={[0.052, 10, 10]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[0.095, 0.042, -0.275]} castShadow>
          <sphereGeometry args={[0.052, 10, 10]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[-0.095, -0.21, -0.275]} castShadow>
          <boxGeometry args={[0.095, 0.46, 0.095]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[0.095, -0.21, -0.275]} castShadow>
          <boxGeometry args={[0.095, 0.46, 0.095]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>
        <mesh position={[-0.095, -0.468, -0.315]} castShadow receiveShadow>
          <boxGeometry args={[0.1, 0.064, 0.2]} />
          <meshStandardMaterial color="#1d1612" roughness={0.78} />
        </mesh>
        <mesh position={[0.095, -0.468, -0.315]} castShadow receiveShadow>
          <boxGeometry args={[0.1, 0.064, 0.2]} />
          <meshStandardMaterial color="#1d1612" roughness={0.78} />
        </mesh>
      </group>

      {/* Üst Gövde + Kollar + Kafa */}
      <group ref={bodyPostureRef} position={[0, 0.82, 0]}>
        <group ref={torsoRef}>
          {/* Çay ikramı ve şaplak için görünmez raycast hedef kutusu */}
          <mesh position={[0, 0.36, 0]} userData={{ interactableId: interactId }}>
            <boxGeometry args={[0.52, 0.92, 0.42]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>

          <mesh position={[0, 0.23, 0]} castShadow>
            <boxGeometry args={[0.36, 0.44, 0.21]} />
            <meshStandardMaterial color={style.vest} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.3, -0.098]}>
            <boxGeometry args={[0.14, 0.24, 0.025]} />
            <meshStandardMaterial color={style.shirt} roughness={0.82} />
          </mesh>

          <group ref={leftArmRef} position={[-0.21, 0.41, -0.01]}>
            <mesh position={[0, -0.16, 0]} castShadow>
              <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.34, 0]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color={style.skin} roughness={0.68} />
            </mesh>
          </group>

          {/* Sağ Kol + Elde Taşınan 3D Nesne (Diğer oyunculara senkronize) */}
          <group ref={rightArmRef} position={[0.21, 0.41, -0.01]}>
            <mesh position={[0, -0.16, 0]} castShadow>
              <cylinderGeometry args={[0.044, 0.038, 0.32, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.34, 0]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color={style.skin} roughness={0.68} />
            </mesh>

            {player.heldItem?.kind === 'teapot' && (
              <group
                position={[0, -0.38, 0.06]}
                rotation={[-1.05, 0, 0]}
                scale={[0.85, 0.85, 0.85]}
                userData={{ ignoreRaycast: true }}
              >
                <TeapotProcedural
                  steamIntensity={teapotIsBrewed ? 0.7 : 0.15}
                />
              </group>
            )}

            {player.heldItem?.kind === 'tea_glass' && heldGlass && (
              <group
                position={[0, -0.35, 0.04]}
                rotation={[-1.05, 0, 0]}
                userData={{ ignoreRaycast: true }}
              >
                <TeaGlassProcedural
                  fillLevel={heldGlass.fillLevel}
                  isHot={heldGlass.temperature > 55}
                  beverage={heldGlass.beverage}
                />
              </group>
            )}

            {player.heldItem?.kind === 'tea_tray' && (
              <group
                position={[0, -0.58, 0.06]}
                rotation={[-1.05, 0, 0]}
                scale={[0.85, 0.85, 0.85]}
                userData={{ ignoreRaycast: true }}
              >
                <TeaTrayProcedural />
              </group>
            )}

            {player.heldItem?.kind === 'firewood' && (
              <group
                position={[0, -0.35, 0.08]}
                rotation={[-1.05, 0.4, 0]}
                userData={{ ignoreRaycast: true }}
              >
                <FirewoodLogProcedural />
              </group>
            )}

            {player.heldItem?.kind === 'tespih' && (
              <group
                position={[0, -0.35, 0.05]}
                rotation={[-0.9, 0, 0]}
                userData={{ ignoreRaycast: true }}
              >
                <TespihProcedural variant="hand" />
              </group>
            )}

            {player.heldItem?.kind === 'newspaper' && (
              <group
                position={[0, -0.36, 0.1]}
                rotation={[-1.2, 0.2, 0]}
                userData={{ ignoreRaycast: true }}
              >
                <NewspaperProcedural />
              </group>
            )}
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

          {/* Yakın Mesafe İsim, Mikrofon & 3D Konuşma/Tepki Balonu */}
          <Html position={[0, 0.92, 0]} center distanceFactor={6}>
            <div ref={badgeRef} style={{ display: 'none' }} className="pointer-events-none flex-col items-center gap-1">
              {bubble && (
                <div
                  className={`rounded-2xl border px-3 py-1 text-xs font-bold whitespace-nowrap shadow-xl backdrop-blur-md ${
                    bubble.kind === 'slap'
                      ? 'border-rose-400/70 bg-rose-950/95 text-rose-100'
                      : bubble.kind === 'tea'
                        ? 'border-amber-300/70 bg-amber-950/95 text-amber-100'
                        : 'border-emerald-300/60 bg-[#1a110b]/95 text-amber-50'
                  }`}
                >
                  {bubble.text}
                </div>
              )}

              <div className="flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-[#180f09]/90 px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-amber-50 shadow-lg backdrop-blur-sm">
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

  const remoteHumans = room.players.filter((p) => p.playerId !== localPlayerId && !p.isBot);

  return (
    <group name="remote_players_3d">
      {remoteHumans.map((player) => (
        <RemotePlayerAvatar key={player.playerId} player={player} />
      ))}
    </group>
  );
}

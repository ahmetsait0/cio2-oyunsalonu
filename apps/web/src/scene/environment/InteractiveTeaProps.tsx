'use client';

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  BEVERAGE_CATALOG,
  SURFACE_SLOTS,
  TEA_STATIONS,
  type SurfaceSlotSpec,
  type TeaCupState,
} from '@kafe101/shared';
import {
  TeaGlassProcedural,
  TeapotProcedural,
  TeaTrayProcedural,
} from '@/assets/procedural/TeaStationAssets';
import { interactionRegistry } from '@/interaction/registry';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import {
  getBrewStatusLabel,
  getSlotPosition,
  useSocialStore,
} from '@/stores/use-social-store';

/**
 * Demleme veya doldurma sırasında bardak üzerine akan ince kehribar çay akışı.
 */
function PourStreamVisual({ position }: { position: [number, number, number] }) {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();
    const pulse = 0.88 + Math.sin(t * 28) * 0.14;
    meshRef.current.scale.set(pulse, 1, pulse);
  });

  return (
    <group position={position} userData={{ ignoreRaycast: true }}>
      <mesh ref={meshRef} position={[0, 0.135, 0]} userData={{ ignoreRaycast: true }}>
        <cylinderGeometry args={[0.0045, 0.007, 0.16, 8]} />
        <meshStandardMaterial
          color="#9e1e0c"
          emissive="#5c1005"
          emissiveIntensity={0.45}
          transparent
          opacity={0.88}
          roughness={0.12}
        />
      </mesh>
    </group>
  );
}

/**
 * Odun sobası üst gözü etkileşim alanı + canlı çay demlenme durumu göstergesi.
 */
function InteractiveStoveBurner() {
  const teapot = useSocialStore((s) => s.props.teapot);
  const activePour = useSocialStore((s) => s.activePour);
  const localHeldItem = useSocialStore((s) => s.localHeldItem);
  const badgeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_stove_main',
      kind: 'stove_burner',
      maxDistance: 2.6,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const pot = useSocialStore.getState().props.teapot;
        const statusLabel = getBrewStatusLabel(pot.brewStatus, pot.brewProgress);

        if (ctx.heldItem?.kind === 'firewood') {
          return {
            targetId: 'prop_stove_main',
            primaryKey: 'E',
            primaryLabel: 'Sobaya Odun At',
            subtitle: 'Kapağı açar · Korları 60 sn harlar',
          };
        }

        if (ctx.heldItem?.kind === 'teapot') {
          return {
            targetId: 'prop_stove_main',
            primaryKey: 'E',
            primaryLabel: 'Çaydanlığı Sobaya Koy',
            subtitle: 'Odun Sobası · 15 sn demlenme',
          };
        }

        if (pot.location === 'stove') {
          if (ctx.heldItem?.kind === 'tea_glass') {
            const glass = useSocialStore
              .getState()
              .props.glasses.find((g) => g.id === ctx.heldItem?.id);
            if (glass && glass.fillLevel >= 0.99) {
              return {
                targetId: 'prop_stove_main',
                primaryKey: '—',
                primaryLabel: 'Bardak Zaten Dolu',
                subtitle: `Çaydanlık: ${statusLabel}`,
                disabledReason: '[F] Yudumla veya masaya bırak',
              };
            }
            if (pot.isBrewed) {
              return {
                targetId: 'prop_stove_main',
                primaryKey: 'E',
                primaryLabel: 'Çay Doldur',
                subtitle: `Demlendi · Su %${Math.round(pot.waterLevel)}`,
              };
            }
            return {
              targetId: 'prop_stove_main',
              primaryKey: '—',
              primaryLabel: 'Çay Demleniyor...',
              subtitle: `${statusLabel} · ${Math.round(pot.temperature)}°C`,
              disabledReason: 'Demlenmesi için birkaç saniye bekle',
            };
          }

          if (ctx.heldItem === null) {
            return {
              targetId: 'prop_stove_main',
              primaryKey: 'E',
              primaryLabel: 'Çaydanlığı Al',
              subtitle: `${statusLabel} · Su %${Math.round(pot.waterLevel)}`,
            };
          }

          return {
            targetId: 'prop_stove_main',
            primaryKey: '—',
            primaryLabel: `Çaydanlık: ${statusLabel}`,
            subtitle: `Sıcaklık ${Math.round(pot.temperature)}°C`,
            disabledReason: 'Önce elindeki nesneyi [G]/[Q] ile bırak',
          };
        }

        return {
          targetId: 'prop_stove_main',
          primaryKey: '—',
          primaryLabel: 'Odun Sobası (Kor Sıcak)',
          subtitle: 'Çay ocağından çaydanlığı alıp buraya koy',
        };
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        const pot = useSocialStore.getState().props.teapot;
        if (ctx.heldItem?.kind === 'firewood') return true;
        if (ctx.heldItem?.kind === 'teapot') return true;
        if (pot.location === 'stove' && ctx.heldItem === null) return true;
        if (pot.location === 'stove' && ctx.heldItem?.kind === 'tea_glass' && pot.isBrewed) {
          const glass = useSocialStore
            .getState()
            .props.glasses.find((g) => g.id === ctx.heldItem?.id);
          return Boolean(glass && glass.fillLevel < 0.99);
        }
        return false;
      },
      onInteract(ctx) {
        const playMode = useMultiplayerStore.getState().playMode;
        const social = useSocialStore.getState();
        const pot = social.props.teapot;

        if (ctx.heldItem?.kind === 'firewood') {
          social.addFirewoodToStove(playMode);
          return;
        }
        if (ctx.heldItem?.kind === 'teapot') {
          social.placeHeldProp('stove', playMode);
          return;
        }
        if (pot.location === 'stove' && ctx.heldItem?.kind === 'tea_glass') {
          social.pourTea(playMode, ctx.heldItem.id);
          return;
        }
        if (pot.location === 'stove' && ctx.heldItem === null) {
          social.pickupProp('teapot', pot.id, playMode);
        }
      },
    });
  }, []);

  useFrame(({ camera }) => {
    if (!badgeRef.current) return;
    const dx = camera.position.x - TEA_STATIONS.stoveBurnerPos[0];
    const dz = camera.position.z - TEA_STATIONS.stoveBurnerPos[2];
    const show =
      useCafeStore.getState().hasEnteredCafe &&
      teapot.location === 'stove' &&
      dx * dx + dz * dz <= 22;
    badgeRef.current.style.display = show ? 'flex' : 'none';
  });

  const isPotOnStove = teapot.location === 'stove';
  const showPlacementRing = !isPotOnStove && localHeldItem?.kind === 'teapot';
  const statusLabel = getBrewStatusLabel(teapot.brewStatus, teapot.brewProgress);

  return (
    <group position={[TEA_STATIONS.stoveBurnerPos[0], TEA_STATIONS.stoveBurnerPos[1], TEA_STATIONS.stoveBurnerPos[2]]}>
      {/* Soba üstü görünmez raycast hacmi */}
      <mesh position={[0, 0.16, 0]} userData={{ interactableId: 'prop_stove_main' }}>
        <cylinderGeometry args={[0.22, 0.22, 0.34, 14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Çaydanlık eldeyken soba gözü bırakma halkası */}
      {showPlacementRing && (
        <mesh
          position={[0, 0.008, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          userData={{ ignoreRaycast: true }}
        >
          <ringGeometry args={[0.1, 0.14, 24]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.7} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Sobanın üstünde duran canlı çaydanlık */}
      {isPotOnStove && (
        <group userData={{ interactableId: 'prop_stove_main' }}>
          <TeapotProcedural
            steamIntensity={
              teapot.isBrewed
                ? 1
                : teapot.waterLevel >= 15
                  ? Math.max(0.25, teapot.brewProgress / 100)
                  : 0
            }
            isPouring={
              activePour !== null ||
              (teapot.pouringUntilMs !== null && Date.now() < teapot.pouringUntilMs)
            }
          />
          <Html position={[0, 0.48, 0]} center distanceFactor={5.5}>
            <div
              ref={badgeRef}
              style={{ display: 'none' }}
              className={`pointer-events-none items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-lg backdrop-blur-sm ${
                teapot.isBrewed
                  ? 'border-emerald-300/60 bg-emerald-950/90 text-emerald-100'
                  : 'border-amber-300/50 bg-[#1f120a]/90 text-amber-100'
              }`}
            >
              <span>{teapot.isBrewed ? '☕' : '🔥'}</span>
              <span>{statusLabel}</span>
              {!teapot.isBrewed && (
                <span className="text-[10px] text-amber-300/80">
                  {Math.round(teapot.temperature)}°C
                </span>
              )}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

/**
 * Çay ocağı tezgâhındaki çaydanlık yuvası + çaydanlık nesnesi.
 */
function InteractiveCounterTeapot() {
  const teapot = useSocialStore((s) => s.props.teapot);
  const activePour = useSocialStore((s) => s.activePour);
  const localHeldItem = useSocialStore((s) => s.localHeldItem);

  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_teapot_counter',
      kind: 'teapot',
      maxDistance: 2.6,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const pot = useSocialStore.getState().props.teapot;
        const statusLabel = getBrewStatusLabel(pot.brewStatus, pot.brewProgress);

        if (pot.location === 'counter') {
          if (ctx.heldItem === null) {
            return {
              targetId: 'prop_teapot_counter',
              primaryKey: 'E',
              primaryLabel: 'Çaydanlığı Al',
              subtitle: `${statusLabel} · Su %${Math.round(pot.waterLevel)}`,
            };
          }
          if (ctx.heldItem.kind === 'tea_glass') {
            const glass = useSocialStore
              .getState()
              .props.glasses.find((g) => g.id === ctx.heldItem?.id);
            if (glass && glass.fillLevel >= 0.99) {
              return {
                targetId: 'prop_teapot_counter',
                primaryKey: '—',
                primaryLabel: 'Bardak Zaten Dolu',
                subtitle: `Çaydanlık: ${statusLabel}`,
                disabledReason: '[F] Yudumla veya masaya bırak',
              };
            }
            if (pot.isBrewed) {
              return {
                targetId: 'prop_teapot_counter',
                primaryKey: 'E',
                primaryLabel: 'Çay Doldur',
                subtitle: `Demlendi · Su %${Math.round(pot.waterLevel)}`,
              };
            }
            return {
              targetId: 'prop_teapot_counter',
              primaryKey: '—',
              primaryLabel: 'Çay Soğuk',
              disabledReason: 'Önce çaydanlığı alıp odun sobasına koy',
            };
          }
          return null;
        }

        if (ctx.heldItem?.kind === 'teapot') {
          return {
            targetId: 'prop_teapot_counter',
            primaryKey: 'E',
            primaryLabel: 'Çaydanlığı Tezgâha Bırak',
            subtitle: pot.waterLevel < 15 ? 'Su otomatik tazelenir' : 'Çay Ocağı Tezgâhı',
          };
        }

        return null;
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        const pot = useSocialStore.getState().props.teapot;
        if (pot.location === 'counter' && ctx.heldItem === null) return true;
        if (pot.location === 'counter' && ctx.heldItem?.kind === 'tea_glass' && pot.isBrewed) {
          const glass = useSocialStore
            .getState()
            .props.glasses.find((g) => g.id === ctx.heldItem?.id);
          return Boolean(glass && glass.fillLevel < 0.99);
        }
        if (pot.location !== 'counter' && ctx.heldItem?.kind === 'teapot') return true;
        return false;
      },
      onInteract(ctx) {
        const playMode = useMultiplayerStore.getState().playMode;
        const social = useSocialStore.getState();
        const pot = social.props.teapot;

        if (pot.location === 'counter' && ctx.heldItem === null) {
          social.pickupProp('teapot', pot.id, playMode);
        } else if (pot.location === 'counter' && ctx.heldItem?.kind === 'tea_glass') {
          social.pourTea(playMode, ctx.heldItem.id);
        } else if (ctx.heldItem?.kind === 'teapot') {
          social.placeHeldProp('counter', playMode);
        }
      },
    });
  }, []);

  const isOnCounter = teapot.location === 'counter';
  const showDropRing = !isOnCounter && localHeldItem?.kind === 'teapot';

  if (!isOnCounter && !showDropRing) return null;

  return (
    <group
      position={[
        TEA_STATIONS.counterTeapotPos[0],
        TEA_STATIONS.counterTeapotPos[1],
        TEA_STATIONS.counterTeapotPos[2],
      ]}
      rotation={[0, -0.35, 0]}
    >
      <mesh position={[0, 0.16, 0]} userData={{ interactableId: 'prop_teapot_counter' }}>
        <cylinderGeometry args={[0.16, 0.16, 0.34, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {showDropRing && (
        <mesh
          position={[0, 0.008, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          userData={{ ignoreRaycast: true }}
        >
          <ringGeometry args={[0.09, 0.13, 24]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.65} side={THREE.DoubleSide} />
        </mesh>
      )}

      {isOnCounter && (
        <group userData={{ interactableId: 'prop_teapot_counter' }}>
          <TeapotProcedural
            steamIntensity={teapot.isBrewed ? 0.55 : teapot.temperature > 45 ? 0.2 : 0}
            isPouring={
              activePour !== null ||
              (teapot.pouringUntilMs !== null && Date.now() < teapot.pouringUntilMs)
            }
          />
        </group>
      )}
    </group>
  );
}

/**
 * Etkileşimli Kahveci Çay Tepsisi (Tezgâhta veya masada).
 */
function InteractiveTeaTray() {
  const tray = useSocialStore((s) => s.props.tray);
  const localHeldItem = useSocialStore((s) => s.localHeldItem);

  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_tea_tray',
      kind: 'tea_tray',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const currentTray = useSocialStore.getState().props.tray;
        if (currentTray.location !== 'held' && ctx.heldItem === null) {
          return {
            targetId: 'prop_tea_tray',
            primaryKey: 'E',
            primaryLabel: 'Çay Tepsisini Al',
            subtitle: 'Geleneksel Askılı Kahveci Tepsisi',
          };
        }
        if (currentTray.location === 'held' && ctx.heldItem?.kind === 'tea_tray') {
          return {
            targetId: 'prop_tea_tray',
            primaryKey: 'E',
            primaryLabel: 'Tepsiyi Tezgâha Bırak',
            subtitle: 'Çay Ocağı Tezgâhı',
          };
        }
        return null;
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        const currentTray = useSocialStore.getState().props.tray;
        return (
          (currentTray.location !== 'held' && ctx.heldItem === null) ||
          (currentTray.location === 'held' && ctx.heldItem?.kind === 'tea_tray')
        );
      },
      onInteract(ctx) {
        const playMode = useMultiplayerStore.getState().playMode;
        const social = useSocialStore.getState();
        if (ctx.heldItem === null) {
          social.pickupProp('tea_tray', 'main_tray', playMode);
        } else if (ctx.heldItem.kind === 'tea_tray') {
          social.placeHeldProp('counter', playMode);
        }
      },
    });
  }, []);

  const isHeld = tray.location === 'held';
  const showReturnRing = isHeld && localHeldItem?.kind === 'tea_tray';
  if (isHeld && !showReturnRing) return null;

  const pos: [number, number, number] =
    tray.location === 'surface' && tray.surfaceSlotId
      ? getSlotPosition(tray.surfaceSlotId)
      : [TEA_STATIONS.counterTrayPos[0], TEA_STATIONS.counterTrayPos[1], TEA_STATIONS.counterTrayPos[2]];

  return (
    <group position={pos}>
      <mesh position={[0, 0.14, 0]} userData={{ interactableId: 'prop_tea_tray' }}>
        <cylinderGeometry args={[0.19, 0.19, 0.3, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {showReturnRing && (
        <mesh
          position={[0, 0.008, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          userData={{ ignoreRaycast: true }}
        >
          <ringGeometry args={[0.13, 0.17, 24]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.6} side={THREE.DoubleSide} />
        </mesh>
      )}
      {!isHeld && (
        <group userData={{ interactableId: 'prop_tea_tray' }}>
          <TeaTrayProcedural />
        </group>
      )}
    </group>
  );
}

/**
 * Tek bir etkileşimli ince belli çay bardağı.
 */
function InteractiveTeaGlass({ glass }: { glass: TeaCupState }) {
  const activePour = useSocialStore((s) => s.activePour);
  const interactId = `prop_tea_glass_${glass.id}`;

  useEffect(() => {
    return interactionRegistry.register({
      id: interactId,
      kind: 'tea_glass',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const social = useSocialStore.getState();
        const cur = social.props.glasses.find((g) => g.id === glass.id);
        if (!cur || cur.location === 'held') return null;

        const fillPct = Math.round(cur.fillLevel * 100);
        const bevMeta = BEVERAGE_CATALOG[cur.beverage] ?? BEVERAGE_CATALOG.tea;
        if (ctx.heldItem === null) {
          return {
            targetId: interactId,
            primaryKey: 'E',
            primaryLabel: fillPct > 0 ? `${bevMeta.label} Al` : 'Boş Bardağı Al',
            subtitle:
              fillPct > 0
                ? `${bevMeta.emoji} ${bevMeta.label} %${fillPct} · [F] Yudumla`
                : 'İnce Belli Bardak & Tabak',
          };
        }

        if (ctx.heldItem.kind === 'teapot') {
          const pot = social.props.teapot;
          if (fillPct >= 99) {
            return {
              targetId: interactId,
              primaryKey: '—',
              primaryLabel: 'Bardak Zaten Dolu',
              disabledReason: 'Başka boş bir bardağa doldurabilirsin',
            };
          }
          if (pot.isBrewed) {
            return {
              targetId: interactId,
              primaryKey: 'E',
              primaryLabel: 'Çay Doldur',
              subtitle: `Demlendi · Su %${Math.round(pot.waterLevel)}`,
            };
          }
          return {
            targetId: interactId,
            primaryKey: '—',
            primaryLabel: 'Çay Demlenmemiş',
            disabledReason: 'Önce çaydanlığı sobada demle',
          };
        }

        return null;
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        const social = useSocialStore.getState();
        const cur = social.props.glasses.find((g) => g.id === glass.id);
        if (!cur || cur.location === 'held') return false;
        if (ctx.heldItem === null) return true;
        if (ctx.heldItem.kind === 'teapot') {
          return social.props.teapot.isBrewed && cur.fillLevel < 0.99;
        }
        return false;
      },
      onInteract(ctx) {
        const playMode = useMultiplayerStore.getState().playMode;
        const social = useSocialStore.getState();
        if (ctx.heldItem === null) {
          social.pickupProp('tea_glass', glass.id, playMode);
        } else if (ctx.heldItem.kind === 'teapot') {
          social.pourTea(playMode, glass.id);
        }
      },
    });
  }, [glass.id, interactId]);

  if (glass.location === 'held') return null;

  const pos = getSlotPosition(glass.surfaceSlotId);
  const isPouringHere =
    activePour !== null && activePour.glassId === glass.id && Date.now() < activePour.endsAtMs;

  return (
    <group position={pos}>
      <mesh position={[0, 0.06, 0]} userData={{ interactableId: interactId }}>
        <cylinderGeometry args={[0.075, 0.075, 0.14, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group userData={{ interactableId: interactId }}>
        <TeaGlassProcedural
          fillLevel={glass.fillLevel}
          isHot={glass.temperature > 55}
          beverage={glass.beverage}
        />
      </group>
      {isPouringHere && <PourStreamVisual position={[0, 0, 0]} />}
    </group>
  );
}

/**
 * Oyuncu elinde bardak veya tepsi tutarken uygun masa/tezgâh bırakma noktalarını vurgular.
 */
function InteractiveDropSlot({ slot, occupied }: { slot: SurfaceSlotSpec; occupied: boolean }) {
  const localHeldItem = useSocialStore((s) => s.localHeldItem);
  const interactId = `surface_slot_${slot.id}`;
  const isActive =
    !occupied && (localHeldItem?.kind === 'tea_glass' || localHeldItem?.kind === 'tea_tray');

  useEffect(() => {
    if (!isActive) return;
    return interactionRegistry.register({
      id: interactId,
      kind: 'surface_slot',
      maxDistance: 2.6,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING' || !ctx.heldItem) return null;
        if (ctx.heldItem.kind !== 'tea_glass' && ctx.heldItem.kind !== 'tea_tray') return null;
        return {
          targetId: interactId,
          primaryKey: 'E',
          primaryLabel:
            ctx.heldItem.kind === 'tea_glass' ? 'Bardağı Buraya Bırak' : 'Tepsiyi Buraya Bırak',
          subtitle: `${slot.label} · (veya [G]/[Q])`,
        };
      },
      canInteract(ctx) {
        return (
          ctx.posture === 'STANDING' &&
          (ctx.heldItem?.kind === 'tea_glass' || ctx.heldItem?.kind === 'tea_tray')
        );
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore
          .getState()
          .placeHeldProp(slot.surface === 'counter' ? 'counter' : 'surface', playMode, slot.id);
      },
    });
  }, [interactId, isActive, slot.id, slot.label, slot.surface]);

  if (!isActive) return null;

  return (
    <group position={[slot.position[0], slot.position[1], slot.position[2]]}>
      <mesh position={[0, 0.04, 0]} userData={{ interactableId: interactId }}>
        <cylinderGeometry args={[0.09, 0.09, 0.09, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh
        position={[0, 0.005, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        userData={{ ignoreRaycast: true }}
      >
        <ringGeometry args={[0.045, 0.068, 20]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.48} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/**
 * Faz 5: Senkronize çaydanlık, tepsi, ince belli bardaklar, soba demleme gözü ve bırakma yuvaları.
 */
export function InteractiveTeaProps() {
  const props = useSocialStore((s) => s.props);

  const occupiedSlots = new Set<string>();
  if (props.tray.location === 'surface' && props.tray.surfaceSlotId) {
    occupiedSlots.add(props.tray.surfaceSlotId);
  }
  for (const g of props.glasses) {
    if (g.location !== 'held' && g.surfaceSlotId) {
      occupiedSlots.add(g.surfaceSlotId);
    }
  }

  return (
    <group name="interactive_tea_props">
      <InteractiveStoveBurner />
      <InteractiveCounterTeapot />
      <InteractiveTeaTray />
      {props.glasses.map((glass) => (
        <InteractiveTeaGlass key={glass.id} glass={glass} />
      ))}
      {SURFACE_SLOTS.map((slot) => (
        <InteractiveDropSlot key={slot.id} slot={slot} occupied={occupiedSlots.has(slot.id)} />
      ))}
    </group>
  );
}

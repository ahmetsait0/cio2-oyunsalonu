'use client';

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  CAFE_PROPS,
  CAFE_ROOM,
  ENTRANCE_DOOR,
  OKEY_SEATS,
  OKEY_TABLE,
  type SeatLayoutSpec,
} from '@kafe101/shared';
import { ASSET_REGISTRY, type AssetId } from '@/assets/registry';
import { ModelSlot } from '@/assets/ModelSlot';
import { interactionRegistry } from '@/interaction/registry';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useOkeyStore } from '@/stores/use-okey-store';

/**
 * AssetRegistry collider spesifikasyonunu Rapier collider'ına dönüştürür.
 */
function AssetCollider({ assetId }: { assetId: AssetId }) {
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
  if (spec.shape === 'cylinder' && spec.args.length >= 2) {
    return <CylinderCollider args={[spec.args[0]!, spec.args[1]!]} position={offset} />;
  }
  return null;
}

/**
 * 4 kişilik Okey masasının etkileşimli sandalyelerinden biri ([E] Otur).
 */
function InteractiveOkeyChair({ seat }: { seat: SeatLayoutSpec }) {
  useEffect(() => {
    return interactionRegistry.register({
      id: seat.id,
      kind: 'chair',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;

        const mp = useMultiplayerStore.getState();
        if (mp.playMode === 'multiplayer' && mp.room) {
          const ownerId = mp.room.seatOwners[seat.seatIndex];
          const me = mp.room.players.find((p) => p.playerId === mp.localPlayerId);
          const mySeat = me?.seatIndex ?? null;
          const matchActive = mp.room.matchActive;

          if (ownerId !== null && ownerId !== mp.localPlayerId) {
            const ownerPlayer = mp.room.players.find((p) => p.playerId === ownerId);
            const ownerName = ownerPlayer?.displayName ?? 'Oyuncu';
            return {
              targetId: seat.id,
              primaryKey: '—',
              primaryLabel: `${ownerName} Oturuyor`,
              subtitle: seat.label,
              disabledReason: 'Bu koltukta başka oyuncu oturuyor',
            };
          }

          if (matchActive && mySeat !== seat.seatIndex) {
            const gameSeatName =
              useOkeyStore.getState().gameState?.players[seat.seatIndex]?.displayName ??
              'Oyuncu';
            return {
              targetId: seat.id,
              primaryKey: '—',
              primaryLabel: `${gameSeatName} (Oyun Devam Ediyor)`,
              subtitle: seat.label,
              disabledReason: 'Aktif oyunda koltuk değiştirilemez',
            };
          }

          return {
            targetId: seat.id,
            primaryKey: 'E',
            primaryLabel: mySeat === seat.seatIndex ? 'Masaya Dön' : 'Otur',
            subtitle: seat.label,
          };
        }

        const okey = useOkeyStore.getState();
        if (okey.humanSeat !== null && okey.humanSeat !== seat.seatIndex) {
          const botName = okey.gameState?.players[seat.seatIndex]?.displayName ?? 'Oyuncu';
          return {
            targetId: seat.id,
            primaryKey: '—',
            primaryLabel: `${botName} Oturuyor`,
            subtitle: seat.label,
            disabledReason: 'Bu koltukta başka oyuncu oturuyor',
          };
        }
        return {
          targetId: seat.id,
          primaryKey: 'E',
          primaryLabel: okey.humanSeat === seat.seatIndex ? 'Masaya Dön' : 'Otur',
          subtitle: seat.label,
        };
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;

        const mp = useMultiplayerStore.getState();
        if (mp.playMode === 'multiplayer' && mp.room) {
          const ownerId = mp.room.seatOwners[seat.seatIndex];
          const me = mp.room.players.find((p) => p.playerId === mp.localPlayerId);
          const mySeat = me?.seatIndex ?? null;
          if (ownerId !== null && ownerId !== mp.localPlayerId) return false;
          if (mp.room.matchActive && mySeat !== seat.seatIndex) return false;
          return true;
        }

        const okey = useOkeyStore.getState();
        return okey.humanSeat === null || okey.humanSeat === seat.seatIndex;
      },
      onInteract() {
        const mp = useMultiplayerStore.getState();
        if (mp.playMode === 'multiplayer') {
          void mp.requestSit(seat.seatIndex);
          return;
        }
        useOkeyStore.getState().ensureMatchForSeat(seat.seatIndex);
        useCafeStore.getState().startSitTransition(seat.seatIndex);
      },
    });
  }, [seat]);

  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[seat.chairPosition[0], seat.chairPosition[1], seat.chairPosition[2]]}
      rotation={[0, seat.chairRotationY, 0]}
    >
      <AssetCollider assetId="furniture.chair" />
      <ModelSlot assetId="furniture.chair" interactableId={seat.id} />
      {/* Sırt çıtalarının arasından raycast kaçmasını önleyen görünmez etkileşim hacmi */}
      <mesh position={[0, 0.56, 0.02]} userData={{ interactableId: seat.id }}>
        <boxGeometry args={[0.52, 1.12, 0.52]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </RigidBody>
  );
}

/**
 * Etkileşimli, menteşesinden yumuşakça açılıp kapanan ve fiziksel çarpışması
 * kapıyla birlikte dönen giriş kapısı ([E] Kapıyı Aç / Kapıyı Kapat).
 */
function InteractiveEntranceDoor() {
  const doorBodyRef = useRef<RapierRigidBody>(null);
  const currentAngleRef = useRef(0);
  const quatHelper = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));

  useEffect(() => {
    return interactionRegistry.register({
      id: ENTRANCE_DOOR.id,
      kind: 'door',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        return {
          targetId: ENTRANCE_DOOR.id,
          primaryKey: 'E',
          primaryLabel: ctx.doorOpen ? 'Kapıyı Kapat' : 'Kapıyı Aç',
          subtitle: 'KAFE 101 Giriş Kapısı',
        };
      },
      canInteract(ctx) {
        return ctx.posture === 'STANDING';
      },
      onInteract() {
        useMultiplayerStore.getState().requestToggleDoor();
      },
    });
  }, []);

  useFrame((_state, delta) => {
    const doorOpen = useCafeStore.getState().doorOpen;
    const targetAngle = doorOpen ? ENTRANCE_DOOR.openAngleRad : 0;
    const smooth = 1 - Math.exp(-8 * Math.min(delta, 0.05));
    currentAngleRef.current += (targetAngle - currentAngleRef.current) * smooth;

    if (doorBodyRef.current) {
      quatHelper.current.setFromAxisAngle(yAxis.current, currentAngleRef.current);
      doorBodyRef.current.setNextKinematicRotation(quatHelper.current);
    }
  });

  return (
    <RigidBody
      ref={doorBodyRef}
      type="kinematicPosition"
      colliders={false}
      position={[
        ENTRANCE_DOOR.hingePosition[0],
        ENTRANCE_DOOR.hingePosition[1],
        ENTRANCE_DOOR.hingePosition[2],
      ]}
    >
      <AssetCollider assetId="prop.entrance_door" />
      <ModelSlot assetId="prop.entrance_door" interactableId={ENTRANCE_DOOR.id} />
    </RigidBody>
  );
}

/**
 * Çay ve soba etkileşimlerini Faz 1'de IInteractable arayüzüyle kayıtlı tutar
 * (sonraki çay demleme fazına hazır iskelet).
 */
function useInspectableProp(id: string, label: string, subtitle: string, toastText: string) {
  useEffect(() => {
    return interactionRegistry.register({
      id,
      kind: 'prop_inspect',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        return {
          targetId: id,
          primaryKey: 'E',
          primaryLabel: label,
          subtitle,
        };
      },
      canInteract(ctx) {
        return ctx.posture === 'STANDING';
      },
      onInteract() {
        useCafeStore.getState().showToast(toastText);
      },
    });
  }, [id, label, subtitle, toastText]);
}

/**
 * Kahvehanedeki tüm mobilya, aydınlatma ve aksesuarları AssetRegistry üzerinden yerleştirir.
 */
export function CafeFurnishings() {
  useInspectableProp(
    'prop_stove_main',
    'Kuzine Sobayı Kontrol Et',
    'Odun Sobası · Kor Sıcak',
    'Odun sobası harlı yanıyor — çay demleme sistemi bir sonraki fazda aktif olacak!'
  );
  useInspectableProp(
    'prop_teapot_main',
    'Çaydanlığı İncele',
    'Taze Demli Rize Çayı',
    'Çaydanlık hazır — demleme ve ikram etkileşimleri Çay Sistemi fazında eklenecek.'
  );

  const ceilingY = CAFE_ROOM.height;
  const counterPos = CAFE_PROPS.teaCounter;

  return (
    <group name="cafe_furnishings">
      {/* === 1. ORTADAKİ 4 KİŞİLİK 101 OKEY MASASI === */}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[OKEY_TABLE.position[0], OKEY_TABLE.position[1], OKEY_TABLE.position[2]]}
      >
        <AssetCollider assetId="furniture.okey_table" />
        <ModelSlot assetId="furniture.okey_table" />
      </RigidBody>

      {/* === 2. OKEY MASASININ 4 ETKİLEŞİMLİ SANDALYESİ === */}
      {OKEY_SEATS.map((seat) => (
        <InteractiveOkeyChair key={seat.id} seat={seat} />
      ))}

      {/* === 3. KUZİNE / ODUN SOBASI === */}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[CAFE_PROPS.woodStove[0], CAFE_PROPS.woodStove[1], CAFE_PROPS.woodStove[2]]}
        rotation={[0, 0.52, 0]}
      >
        <AssetCollider assetId="prop.wood_stove" />
        <ModelSlot assetId="prop.wood_stove" interactableId="prop_stove_main" />
      </RigidBody>

      {/* === 4. ÇAY OCAĞI TEZGÂHI, ÇAYDANLIK, BARDAKLAR & TEPSİ === */}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[counterPos[0], counterPos[1], counterPos[2]]}
      >
        <AssetCollider assetId="furniture.tea_counter" />
        <ModelSlot assetId="furniture.tea_counter" />
      </RigidBody>

      {/* Çay Ocağı Üzerindeki Çaydanlık, İnce Belli Bardaklar ve Tepsi */}
      <ModelSlot
        assetId="prop.teapot"
        position={[counterPos[0] + 0.1, 0.935, counterPos[2] - 0.18]}
        rotation={[0, -0.35, 0]}
        interactableId="prop_teapot_main"
      />
      <ModelSlot
        assetId="prop.tea_tray"
        position={[counterPos[0] + 0.08, 0.935, counterPos[2] + 0.3]}
      />
      <ModelSlot
        assetId="prop.tea_glass"
        variant="filled"
        position={[counterPos[0] + 0.24, 0.935, counterPos[2] + 0.08]}
      />
      <ModelSlot
        assetId="prop.tea_glass"
        variant="filled"
        position={[counterPos[0] + 0.28, 0.935, counterPos[2] - 0.08]}
      />
      <ModelSlot
        assetId="prop.tea_glass"
        variant="empty"
        position={[counterPos[0] - 0.06, 0.935, counterPos[2] + 0.62]}
      />

      {/* === 5. EK YAN MASALAR (TAVLA & GAZETE) + SANDALYELER === */}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[
          CAFE_PROPS.sideTableNorth[0],
          CAFE_PROPS.sideTableNorth[1],
          CAFE_PROPS.sideTableNorth[2],
        ]}
      >
        <AssetCollider assetId="furniture.side_table" />
        <ModelSlot assetId="furniture.side_table" variant="tavla" />
      </RigidBody>
      <RigidBody
        type="fixed"
        colliders={false}
        position={[CAFE_PROPS.sideTableNorth[0] - 0.85, 0, CAFE_PROPS.sideTableNorth[2]]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <AssetCollider assetId="furniture.chair" />
        <ModelSlot assetId="furniture.chair" variant="side" />
      </RigidBody>
      <RigidBody
        type="fixed"
        colliders={false}
        position={[CAFE_PROPS.sideTableNorth[0] + 0.85, 0, CAFE_PROPS.sideTableNorth[2]]}
        rotation={[0, Math.PI / 2, 0]}
      >
        <AssetCollider assetId="furniture.chair" />
        <ModelSlot assetId="furniture.chair" variant="side" />
      </RigidBody>

      <RigidBody
        type="fixed"
        colliders={false}
        position={[
          CAFE_PROPS.sideTableSouth[0],
          CAFE_PROPS.sideTableSouth[1],
          CAFE_PROPS.sideTableSouth[2],
        ]}
      >
        <AssetCollider assetId="furniture.side_table" />
        <ModelSlot assetId="furniture.side_table" variant="newspaper" />
      </RigidBody>
      <ModelSlot
        assetId="prop.tea_glass"
        variant="filled"
        position={[CAFE_PROPS.sideTableSouth[0] + 0.22, 0.76, CAFE_PROPS.sideTableSouth[2] + 0.16]}
      />
      <RigidBody
        type="fixed"
        colliders={false}
        position={[CAFE_PROPS.sideTableSouth[0] - 0.85, 0, CAFE_PROPS.sideTableSouth[2]]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <AssetCollider assetId="furniture.chair" />
        <ModelSlot assetId="furniture.chair" variant="side" />
      </RigidBody>
      <RigidBody
        type="fixed"
        colliders={false}
        position={[CAFE_PROPS.sideTableSouth[0] + 0.85, 0, CAFE_PROPS.sideTableSouth[2]]}
        rotation={[0, Math.PI / 2, 0]}
      >
        <AssetCollider assetId="furniture.chair" />
        <ModelSlot assetId="furniture.chair" variant="side" />
      </RigidBody>

      {/* === 6. ETKİLEŞİMLİ GİRİŞ KAPISI === */}
      <InteractiveEntranceDoor />

      {/* === 7. DUVAR SAATİ, RAFLAR VE DEKORATİF TABLOLAR === */}
      <ModelSlot
        assetId="prop.wall_clock"
        position={[CAFE_PROPS.wallClock[0], CAFE_PROPS.wallClock[1], CAFE_PROPS.wallClock[2]]}
      />

      {/* Kuzey Duvarı Radyolu Raf */}
      <ModelSlot
        assetId="prop.wall_shelf"
        variant="radio"
        position={[-1.95, 1.85, -4.74]}
      />
      {/* Çay Ocağı Üstü Batı Duvarı Rafı */}
      <ModelSlot
        assetId="prop.wall_shelf"
        variant="tea"
        position={[-5.74, 1.98, 1.15]}
        rotation={[0, Math.PI / 2, 0]}
      />

      {/* 4 Nostaljik Çerçeveli Tablo */}
      <ModelSlot
        assetId="prop.painting_frame"
        variant="bosphorus"
        position={[2.25, 2.28, -4.85]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="calligraphy"
        position={[-2.1, 2.66, -4.85]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="tea_poster"
        position={[-5.85, 2.35, -1.55]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="tram"
        position={[5.85, 2.28, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      />

      {/* === 8. TAVANDAN SARKAN KAHVEHANE LAMBALARI === */}
      <ModelSlot assetId="prop.ceiling_lamp" position={[0, ceilingY, 0]} />
      <ModelSlot assetId="prop.ceiling_lamp" position={[-3.3, ceilingY, 1.3]} />
      <ModelSlot assetId="prop.ceiling_lamp" position={[3.6, ceilingY, -2.8]} />
      <ModelSlot assetId="prop.ceiling_lamp" position={[3.6, ceilingY, 2.7]} />
    </group>
  );
}

'use client';

import { memo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  CAFE_PROPS,
  CAFE_ROOM,
  ENTRANCE_DOOR,
  OKEY_SEATS,
  OKEY_TABLE,
  TAVLA_SEATS,
  type SeatLayoutSpec,
  type TavlaSeatLayoutSpec,
} from '@kafe101/shared';
import { ASSET_REGISTRY, type AssetId } from '@/assets/registry';
import { ModelSlot } from '@/assets/ModelSlot';
import { interactionRegistry } from '@/interaction/registry';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useOkeyStore } from '@/stores/use-okey-store';
import { useRadioStore } from '@/stores/use-radio-store';
import { useTavlaStore } from '@/stores/use-tavla-store';
import { AmbientNpcTable } from './AmbientNpcTable';
import { CafeWaiterNpc } from './CafeWaiterNpc';
import { InteractiveCafeLife } from './InteractiveCafeLife';
import { InteractiveTeaProps } from './InteractiveTeaProps';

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
 * Yan masadaki etkileşimli Tavla sandalyesi ([E] Tavla Masasına Otur).
 */
function InteractiveTavlaChair({ seat }: { seat: TavlaSeatLayoutSpec }) {
  useEffect(() => {
    return interactionRegistry.register({
      id: seat.id,
      kind: 'chair',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const tavlaState = useTavlaStore.getState().tavlaState;
        const mp = useMultiplayerStore.getState();
        const seatKey = seat.seatIndex === 0 ? 'white' : 'black';
        const ownerId = tavlaState?.seats[seatKey] ?? null;

        if (mp.playMode === 'multiplayer' && ownerId && ownerId !== mp.localPlayerId) {
          const ownerName = tavlaState?.seatNames[seatKey] ?? 'Oyuncu';
          return {
            targetId: seat.id,
            primaryKey: '—',
            primaryLabel: `${ownerName} Tavla Oynuyor`,
            subtitle: seat.label,
            disabledReason: 'Bu tavla sandalyesi dolu',
          };
        }

        return {
          targetId: seat.id,
          primaryKey: 'E',
          primaryLabel: 'Tavla Masasına Otur',
          subtitle: seat.label,
        };
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        const tavlaState = useTavlaStore.getState().tavlaState;
        const mp = useMultiplayerStore.getState();
        const seatKey = seat.seatIndex === 0 ? 'white' : 'black';
        const ownerId = tavlaState?.seats[seatKey] ?? null;
        if (mp.playMode === 'multiplayer' && ownerId && ownerId !== mp.localPlayerId) {
          return false;
        }
        return true;
      },
      onInteract() {
        useTavlaStore.getState().sitAtTavla(seat.seatIndex);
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
      <ModelSlot assetId="furniture.chair" variant="side" interactableId={seat.id} />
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

const StaticCafeDecor = memo(function StaticCafeDecor() {
  const ceilingY = CAFE_ROOM.height;
  const counterPos = CAFE_PROPS.teaCounter;

  return (
    <>
      {/* === 1. ORTADAKİ 4 KİŞİLİK 101 OKEY MASASI === */}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[OKEY_TABLE.position[0], OKEY_TABLE.position[1], OKEY_TABLE.position[2]]}
      >
        <AssetCollider assetId="furniture.okey_table" />
        <ModelSlot assetId="furniture.okey_table" />
      </RigidBody>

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

      {/* === 4. ÇAY OCAĞI TEZGÂHI === */}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[counterPos[0], counterPos[1], counterPos[2]]}
      >
        <AssetCollider assetId="furniture.tea_counter" />
        <ModelSlot assetId="furniture.tea_counter" />
      </RigidBody>

      {/* === 5. TAVLA MASASI (KUZEY YAN MASA) + ETKİLEŞİMLİ SANDALYELER === */}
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
      {TAVLA_SEATS.map((seat) => (
        <InteractiveTavlaChair key={seat.id} seat={seat} />
      ))}

      {/* === 6. GERÇEKÇİ TABLOLAR (TÜM DUVARLARDA NOSTALJİK YAĞLIBOYA RESİMLER) === */}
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

      {/* 9 Yeni Duvar Tablosu (Kuzey, Batı, Doğu ve Güney Duvarları) */}
      {/* Kuzey Duvarı */}
      <ModelSlot
        assetId="prop.painting_frame"
        variant="seyfo_dayi"
        position={[-3.42, 2.24, -4.85]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="landscape_wide"
        position={[-1.95, 2.94, -4.85]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="album_cover"
        position={[1.65, 2.26, -4.85]}
      />

      {/* Batı Duvarı */}
      <ModelSlot
        assetId="prop.painting_frame"
        variant="duran_emmi"
        position={[-5.85, 2.3, -3.35]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="cj_gtasa"
        position={[-5.85, 2.48, -1.45]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="poster_tall"
        position={[-5.85, 2.28, 3.35]}
        rotation={[0, Math.PI / 2, 0]}
      />

      {/* Doğu Duvarı */}
      <ModelSlot
        assetId="prop.painting_frame"
        variant="niko_bellic"
        position={[5.85, 2.26, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      />
      <ModelSlot
        assetId="prop.painting_frame"
        variant="price"
        position={[5.85, 2.22, 4.1]}
        rotation={[0, -Math.PI / 2, 0]}
      />

      {/* Güney Duvarı */}
      <ModelSlot
        assetId="prop.painting_frame"
        variant="portrait_1"
        position={[1.82, 2.28, 4.85]}
        rotation={[0, Math.PI, 0]}
      />

      {/* === 8. TAVANDAN SARKAN KAHVEHANE LAMBALARI === */}
      <ModelSlot assetId="prop.ceiling_lamp" position={[0, ceilingY, 0]} />
      <ModelSlot assetId="prop.ceiling_lamp" position={[-3.3, ceilingY, 1.3]} />
      <ModelSlot assetId="prop.ceiling_lamp" position={[3.6, ceilingY, -2.8]} />
      <ModelSlot assetId="prop.ceiling_lamp" position={[3.6, ceilingY, 2.7]} />
    </>
  );
});

/**
 * Etkileşimli Nostaljik Ahşap Kahvehane Radyosu ([E] Aç/Kapat · [R] Kanal/Şarkı Değiştir).
 */
function InteractiveVintageRadio() {
  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_vintage_radio',
      kind: 'vintage_radio',
      maxDistance: 2.8,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const radio = useRadioStore.getState().radioState;
        return {
          targetId: 'prop_vintage_radio',
          primaryKey: 'E',
          primaryLabel: radio.isPlaying ? 'Radyoyu Kapat' : 'Radyoyu Aç',
          secondaryKey: 'R',
          secondaryLabel: 'Kanal / Şarkı Değiştir',
          subtitle: radio.isPlaying
            ? `📻 ${radio.currentTrackTitle}`
            : '📻 Nostaljik Kahvehane Radyosu (Kapalı)',
        };
      },
      canInteract(ctx) {
        return ctx.posture === 'STANDING';
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useRadioStore.getState().toggleRadio(playMode);
      },
      onSecondaryInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useRadioStore.getState().nextRadioTrack(playMode);
      },
    });
  }, []);

  return (
    <group
      position={[
        CAFE_PROPS.vintageRadio[0],
        CAFE_PROPS.vintageRadio[1],
        CAFE_PROPS.vintageRadio[2],
      ]}
    >
      <ModelSlot assetId="prop.vintage_radio" interactableId="prop_vintage_radio" />
      <mesh position={[0, 0.14, 0]} userData={{ interactableId: 'prop_vintage_radio' }}>
        <boxGeometry args={[0.52, 0.34, 0.28]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/**
 * Kahvehanedeki tüm mobilya, aydınlatma ve aksesuarları AssetRegistry üzerinden yerleştirir.
 */
export const CafeFurnishings = memo(function CafeFurnishings() {
  return (
    <group name="cafe_furnishings">
      <StaticCafeDecor />
      <InteractiveVintageRadio />

      {/* === 2. OKEY MASASININ 4 ETKİLEŞİMLİ SANDALYESİ === */}
      {OKEY_SEATS.map((seat) => (
        <InteractiveOkeyChair key={seat.id} seat={seat} />
      ))}

      {/* === 4B. FAZ 5 ETKİLEŞİMLİ ÇAYDANLIK, BARDAKLAR & TEPSİ === */}
      <InteractiveTeaProps />

      {/* === 4B-2. YENİ KAHVEHANE VARLIKLARI & ETKİLEŞİMLER === */}
      <InteractiveCafeLife />

      {/* === 4C. GÖSTERMELİK OYUN OYNAYAN 2. NPC MASASI & GEZEN ÇAYCI NPC === */}
      <AmbientNpcTable />
      <CafeWaiterNpc />

      {/* === 6. ETKİLEŞİMLİ GİRİŞ KAPISI === */}
      <InteractiveEntranceDoor />
    </group>
  );
});

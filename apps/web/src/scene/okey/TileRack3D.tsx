'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  analyzeRackGroups,
  isTrueOkey,
  RACK_ROW_WIDTH,
  RACK_SLOT_COUNT,
  type PlayerSeatIndex,
  type TableMeld,
  type Tile,
  type TileSpec,
} from '@kafe101/okey-engine';
import { OKEY_RACK_LAYOUT } from '@kafe101/shared';
import { useOkeyStore } from '@/stores/use-okey-store';
import { useCafeStore } from '@/stores/use-cafe-store';
import { OkeyTile3D } from './OkeyTile3D';

export interface TableMeldDropTarget {
  meld: TableMeld;
  centerWorld: THREE.Vector3;
  yaw: number;
  halfWidth: number;
  halfDepth: number;
  slotWorlds: THREE.Vector3[];
}

interface TileRack3DProps {
  seatIndex: PlayerSeatIndex;
  isHuman: boolean;
  hand: readonly Tile[];
  handCount: number;
  okeySpec: TileSpec | null;
  revealBotHand: boolean;
  mustUseTileId: string | null;
  meldTargetsRef: React.MutableRefObject<TableMeldDropTarget[]>;
  onDragTargetChange?: (target: 'none' | 'discard' | 'meld') => void;
}

function getSlotLocalPosition(slotIndex: number): [number, number, number] {
  const row = Math.floor(slotIndex / RACK_ROW_WIDTH);
  const col = slotIndex % RACK_ROW_WIDTH;
  const x = (col - (RACK_ROW_WIDTH - 1) / 2) * OKEY_RACK_LAYOUT.slotStepX;
  const y = row === 0 ? 0.034 : -0.019;
  const z = row === 0 ? 0.011 : 0.015;
  return [x, y, z];
}

/**
 * 2 sıralı, 30 yuvalı (2×15) ahşap Türk Okey ıstakası.
 * İnsan oyuncunun ıstakasında raycast destekli sürükle-bırak sıralama,
 * masaya taş atma, per işleme ve Okey çalma desteklenir.
 */
export function TileRack3D({
  seatIndex,
  isHuman,
  hand,
  handCount,
  okeySpec,
  revealBotHand,
  mustUseTileId,
  meldTargetsRef,
  onDragTargetChange,
}: TileRack3DProps) {
  const { camera, gl } = useThree();
  const rackSlots = useOkeyStore((s) => s.rackSlots);
  const selectedTileId = useOkeyStore((s) => s.selectedTileId);
  const selectTile = useOkeyStore((s) => s.selectTile);
  const moveRackTile = useOkeyStore((s) => s.moveRackTile);
  const discardTile = useOkeyStore((s) => s.discardTile);
  const layoffTile = useOkeyStore((s) => s.layoffTile);
  const stealOkey = useOkeyStore((s) => s.stealOkey);
  const posture = useCafeStore((s) => s.posture);

  const seatGroupRef = useRef<THREE.Group>(null);
  const rackGroupRef = useRef<THREE.Group>(null);

  const [dragState, setDragState] = useState<{
    tileId: string;
    fromSlot: number;
    localPos: [number, number, number];
    hoverSlot: number | null;
    hoverZone: 'rack' | 'discard' | 'meld' | 'none';
  } | null>(null);

  const dragRuntimeRef = useRef<{
    active: boolean;
    tileId: string;
    fromSlot: number;
    startX: number;
    startY: number;
    moved: boolean;
    hoverSlot: number | null;
    hoverZone: 'rack' | 'discard' | 'meld' | 'none';
    hoverMeldId: string | null;
    hoverOkeySlotIdx: number | null;
  }>({
    active: false,
    tileId: '',
    fromSlot: -1,
    startX: 0,
    startY: 0,
    moved: false,
    hoverSlot: null,
    hoverZone: 'none',
    hoverMeldId: null,
    hoverOkeySlotIdx: null,
  });

  const handById = useMemo(() => {
    const map = new Map<string, Tile>();
    for (const tile of hand) {
      map.set(tile.id, tile);
    }
    return map;
  }, [hand]);

  const rackAnalysis = useMemo(() => {
    if (!isHuman || !okeySpec || hand.length === 0) return null;
    return analyzeRackGroups(rackSlots, hand, okeySpec);
  }, [isHuman, okeySpec, rackSlots, hand]);

  // Sürükleme yardımcı objeleri (GC dostu)
  const raycasterRef = useRef(new THREE.Raycaster());
  const ndcVec = useRef(new THREE.Vector2());
  const rackPlane = useRef(new THREE.Plane());
  const tablePlane = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(OKEY_RACK_LAYOUT.feltY + 0.025)));
  const rackNormal = useRef(new THREE.Vector3());
  const rackWorldPos = useRef(new THREE.Vector3());
  const rackWorldQuat = useRef(new THREE.Quaternion());
  const hitWorld = useRef(new THREE.Vector3());
  const localPt = useRef(new THREE.Vector3());
  const seatLocalPt = useRef(new THREE.Vector3());

  const cleanupWindowListeners = useRef<(() => void) | null>(null);

  const cancelActiveDrag = useCallback(() => {
    if (!dragRuntimeRef.current.active) return;
    dragRuntimeRef.current.active = false;
    cleanupWindowListeners.current?.();
    cleanupWindowListeners.current = null;
    onDragTargetChange?.('none');
    setDragState(null);
  }, [onDragTargetChange]);

  useEffect(() => {
    return () => {
      cleanupWindowListeners.current?.();
    };
  }, []);

  // Masa kalkışı, el değişimi veya sunucu timeout'unda taşın elden çıkması halinde sürüklemeyi temizle
  useEffect(() => {
    const runtime = dragRuntimeRef.current;
    if (!runtime.active) return;
    if (posture !== 'SEATED' || !handById.has(runtime.tileId)) {
      cancelActiveDrag();
    }
  }, [cancelActiveDrag, handById, posture]);

  const beginTilePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>, tileId: string, slotIndex: number) => {
      if (!isHuman || posture !== 'SEATED') return;
      if (e.button !== 0) return; // Sağ tık serbest bakış içindir!
      e.stopPropagation();

      cleanupWindowListeners.current?.();

      const runtime = dragRuntimeRef.current;
      runtime.active = true;
      runtime.tileId = tileId;
      runtime.fromSlot = slotIndex;
      runtime.startX = e.nativeEvent.clientX;
      runtime.startY = e.nativeEvent.clientY;
      runtime.moved = false;
      runtime.hoverSlot = slotIndex;
      runtime.hoverZone = 'rack';
      runtime.hoverMeldId = null;
      runtime.hoverOkeySlotIdx = null;

      const handleMove = (ev: PointerEvent) => {
        if (!runtime.active) return;

        const distPx = Math.hypot(ev.clientX - runtime.startX, ev.clientY - runtime.startY);
        if (distPx > 6) {
          runtime.moved = true;
        }
        if (!runtime.moved) return;

        const rect = gl.domElement.getBoundingClientRect();
        ndcVec.current.set(
          ((ev.clientX - rect.left) / rect.width) * 2 - 1,
          -((ev.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycasterRef.current.setFromCamera(ndcVec.current, camera);

        const rackGrp = rackGroupRef.current;
        const seatGrp = seatGroupRef.current;
        if (!rackGrp || !seatGrp) return;

        rackGrp.getWorldPosition(rackWorldPos.current);
        rackGrp.getWorldQuaternion(rackWorldQuat.current);
        rackNormal.current.set(0, 0, 1).applyQuaternion(rackWorldQuat.current).normalize();
        rackPlane.current.setFromNormalAndCoplanarPoint(rackNormal.current, rackWorldPos.current);

        let snappedToRack = false;
        if (raycasterRef.current.ray.intersectPlane(rackPlane.current, hitWorld.current)) {
          localPt.current.copy(hitWorld.current);
          rackGrp.worldToLocal(localPt.current);

          if (
            Math.abs(localPt.current.x) <= 0.34 &&
            localPt.current.y >= -0.055 &&
            localPt.current.y <= 0.085
          ) {
            snappedToRack = true;
            const row = localPt.current.y >= 0.008 ? 0 : 1;
            const rawCol = Math.round(
              localPt.current.x / OKEY_RACK_LAYOUT.slotStepX + (RACK_ROW_WIDTH - 1) / 2
            );
            const col = Math.max(0, Math.min(RACK_ROW_WIDTH - 1, rawCol));
            const targetSlot = row * RACK_ROW_WIDTH + col;

            runtime.hoverSlot = targetSlot;
            runtime.hoverZone = 'rack';
            runtime.hoverMeldId = null;
            runtime.hoverOkeySlotIdx = null;
            onDragTargetChange?.('none');

            setDragState({
              tileId: runtime.tileId,
              fromSlot: runtime.fromSlot,
              localPos: [localPt.current.x, localPt.current.y, 0.036],
              hoverSlot: targetSlot,
              hoverZone: 'rack',
            });
          }
        }

        if (!snappedToRack && raycasterRef.current.ray.intersectPlane(tablePlane.current, hitWorld.current)) {
          seatLocalPt.current.copy(hitWorld.current);
          seatGrp.worldToLocal(seatLocalPt.current);

          const [dx, , dz] = OKEY_RACK_LAYOUT.discardLocalPos;
          const distDiscard = Math.hypot(seatLocalPt.current.x - dx, seatLocalPt.current.z - dz);

          let zone: 'discard' | 'meld' | 'none' = 'none';
          let meldId: string | null = null;
          let okeySlotIdx: number | null = null;

          if (distDiscard <= 0.16) {
            zone = 'discard';
          } else {
            for (const target of meldTargetsRef.current) {
              const dxWorld = hitWorld.current.x - target.centerWorld.x;
              const dzWorld = hitWorld.current.z - target.centerWorld.z;
              const cos = Math.cos(target.yaw);
              const sin = Math.sin(target.yaw);
              // Dünya farkını per grubunun yerel eksenlerine (inverse Y yaw) döndür
              const distX = Math.abs(dxWorld * cos - dzWorld * sin);
              const distZ = Math.abs(dxWorld * sin + dzWorld * cos);
              if (distX <= target.halfWidth + 0.05 && distZ <= target.halfDepth + 0.05) {
                zone = 'meld';
                meldId = target.meld.id;
                // Wildcard slotuna çok yakınsa Okey çalma olarak işaretle
                for (let si = 0; si < target.meld.slots.length; si += 1) {
                  if (target.meld.slots[si]?.isWildcard) {
                    const sw = target.slotWorlds[si];
                    if (sw && sw.distanceTo(hitWorld.current) <= 0.045) {
                      okeySlotIdx = si;
                      break;
                    }
                  }
                }
                break;
              }
            }
          }

          runtime.hoverSlot = null;
          runtime.hoverZone = zone;
          runtime.hoverMeldId = meldId;
          runtime.hoverOkeySlotIdx = okeySlotIdx;
          onDragTargetChange?.(zone === 'none' ? 'none' : zone);

          localPt.current.copy(hitWorld.current);
          rackGrp.worldToLocal(localPt.current);
          setDragState({
            tileId: runtime.tileId,
            fromSlot: runtime.fromSlot,
            localPos: [localPt.current.x, localPt.current.y, localPt.current.z + 0.015],
            hoverSlot: null,
            hoverZone: zone,
          });
        }
      };

      const handleUp = () => {
        if (!runtime.active) return;
        runtime.active = false;
        cleanupWindowListeners.current?.();
        cleanupWindowListeners.current = null;
        onDragTargetChange?.('none');

        if (useCafeStore.getState().posture !== 'SEATED') {
          setDragState(null);
          return;
        }

        const currentOkey = useOkeyStore.getState();
        const stillHasTile = currentOkey.rackSlots.includes(runtime.tileId);
        if (!stillHasTile) {
          setDragState(null);
          return;
        }

        if (!runtime.moved) {
          const prev = currentOkey.selectedTileId;
          selectTile(prev === runtime.tileId ? null : runtime.tileId);
          setDragState(null);
          return;
        }

        if (runtime.hoverZone === 'rack' && runtime.hoverSlot !== null) {
          if (currentOkey.rackSlots[runtime.fromSlot] === runtime.tileId) {
            moveRackTile(runtime.fromSlot, runtime.hoverSlot);
          }
        } else if (runtime.hoverZone === 'discard') {
          discardTile(runtime.tileId);
        } else if (runtime.hoverZone === 'meld' && runtime.hoverMeldId) {
          if (runtime.hoverOkeySlotIdx !== null) {
            stealOkey(runtime.hoverMeldId, runtime.hoverOkeySlotIdx, runtime.tileId);
          } else {
            layoffTile(runtime.tileId, runtime.hoverMeldId);
          }
        }

        setDragState(null);
      };

      const handleCancel = () => {
        cancelActiveDrag();
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleCancel);
      window.addEventListener('blur', handleCancel);
      cleanupWindowListeners.current = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleCancel);
        window.removeEventListener('blur', handleCancel);
      };
    },
    [
      camera,
      cancelActiveDrag,
      discardTile,
      gl.domElement,
      isHuman,
      layoffTile,
      meldTargetsRef,
      moveRackTile,
      onDragTargetChange,
      posture,
      selectTile,
      stealOkey,
    ]
  );

  // Bot koltuklarında taşlar kapalı dizilir (el sonu açılır)
  const botDisplayTiles = useMemo(() => {
    if (isHuman) return [];
    if (revealBotHand) {
      return hand.slice(0, RACK_SLOT_COUNT);
    }
    return Array.from({ length: Math.min(handCount, RACK_SLOT_COUNT) }, () => null);
  }, [hand, handCount, isHuman, revealBotHand]);

  const seatYaw = seatIndex * (Math.PI / 2);

  return (
    <group
      ref={seatGroupRef}
      position={[0, OKEY_RACK_LAYOUT.feltY, 0]}
      rotation={[0, seatYaw, 0]}
    >
      <group
        ref={rackGroupRef}
        position={[0, 0.055, OKEY_RACK_LAYOUT.rackRadius]}
        rotation={[OKEY_RACK_LAYOUT.rackTiltRad, 0, 0]}
      >
        {/* === 2 SIRALI (2×15) AHŞAP TÜRK OKEY ISTAKASI GÖVDESİ === */}
        {/* Arka Ahşap Sırtlık */}
        <mesh position={[0, 0.012, -0.008]} castShadow receiveShadow>
          <boxGeometry args={[OKEY_RACK_LAYOUT.rackWidth, 0.112, 0.016]} />
          <meshStandardMaterial color="#6d3e1e" roughness={0.48} metalness={0.05} />
        </mesh>
        {/* Alt Sıra Rafı (15 yuva) */}
        <mesh position={[0, -0.044, 0.012]} castShadow receiveShadow>
          <boxGeometry args={[OKEY_RACK_LAYOUT.rackWidth, 0.012, 0.032]} />
          <meshStandardMaterial color="#583117" roughness={0.5} />
        </mesh>
        {/* Üst Sıra Rafı (15 yuva) */}
        <mesh position={[0, 0.012, 0.01]} castShadow receiveShadow>
          <boxGeometry args={[OKEY_RACK_LAYOUT.rackWidth, 0.011, 0.028]} />
          <meshStandardMaterial color="#583117" roughness={0.5} />
        </mesh>
        {/* Sol & Sağ Pirinç Kenar Çıtaları */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * (OKEY_RACK_LAYOUT.rackWidth / 2 + 0.005), 0.01, 0.004]} castShadow>
            <boxGeometry args={[0.012, 0.116, 0.044]} />
            <meshStandardMaterial color="#b3873a" roughness={0.34} metalness={0.78} />
          </mesh>
        ))}

        {/* İnsan Oyuncu Sürüklerken Hedef Yuva Altın Göstergesi */}
        {isHuman && dragState && dragState.hoverSlot !== null && (
          <mesh position={getSlotLocalPosition(dragState.hoverSlot)}>
            <boxGeometry
              args={[
                OKEY_RACK_LAYOUT.tileWidth + 0.004,
                OKEY_RACK_LAYOUT.tileHeight + 0.004,
                0.006,
              ]}
            />
            <meshBasicMaterial color="#fbbf24" transparent opacity={0.45} />
          </mesh>
        )}

        {/* === İNSAN OYUNCU TAŞLARI (30 SLOTTAN YERLEŞİMLİ) === */}
        {isHuman &&
          rackSlots.map((tileId, slotIdx) => {
            if (!tileId) return null;
            const tile = handById.get(tileId);
            if (!tile) return null;

            const isDraggingThis = dragState?.tileId === tileId;
            const slotPos = getSlotLocalPosition(slotIdx);
            const pos: [number, number, number] = isDraggingThis
              ? dragState.localPos
              : [slotPos[0], slotPos[1] + (selectedTileId === tileId ? 0.011 : 0), slotPos[2]];

            return (
              <OkeyTile3D
                key={tile.id}
                tile={tile}
                position={pos}
                isOkey={okeySpec !== null && isTrueOkey(tile, okeySpec)}
                isSelected={selectedTileId === tile.id}
                isMustUse={mustUseTileId === tile.id}
                isDragging={isDraggingThis}
                groupKind={rackAnalysis?.slotKindMap[slotIdx]}
                onPointerDown={(e) => beginTilePointerDown(e, tile.id, slotIdx)}
              />
            );
          })}

        {/* === BOT OYUNCU TAŞLARI === */}
        {!isHuman &&
          botDisplayTiles.map((tileOrNull, idx) => {
            const topCount = Math.min(12, Math.ceil(botDisplayTiles.length / 2));
            const slotIdx = idx < topCount ? idx : 15 + (idx - topCount);
            if (slotIdx >= RACK_SLOT_COUNT) return null;
            const pos = getSlotLocalPosition(slotIdx);

            return (
              <OkeyTile3D
                key={tileOrNull ? tileOrNull.id : `bot_hidden_${seatIndex}_${idx}`}
                tile={tileOrNull}
                position={pos}
                faceDown={!revealBotHand}
                isOkey={
                  revealBotHand &&
                  tileOrNull !== null &&
                  okeySpec !== null &&
                  isTrueOkey(tileOrNull, okeySpec)
                }
              />
            );
          })}
      </group>
    </group>
  );
}

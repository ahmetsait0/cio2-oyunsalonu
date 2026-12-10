'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { isTrueOkey, type PlayerSeatIndex, type TableMeld } from '@kafe101/okey-engine';
import { OKEY_RACK_LAYOUT } from '@kafe101/shared';
import { getLeftSeatIndex, useOkeyStore } from '@/stores/use-okey-store';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { BotAvatar3D } from './BotAvatar3D';
import { OkeyTile3D } from './OkeyTile3D';
import { PhysicalDice3D } from './PhysicalDice3D';
import { TileRack3D, type TableMeldDropTarget } from './TileRack3D';

/**
 * Masanın merkezinde 4 koltuklu tam 101 Okey sahnesi:
 * - 4 adet 2×15 ahşap ıstaka
 * - Orta deste (deckRemainingCount) & Açık Gösterge taşı
 * - 4 atış bölgesi (sağa atış, soldan çekme)
 * - Masaya açılan perlerin 3D dizilimi (tıklama/sürükleme ile işleme & Okey çalma)
 * - Rapier fizik tabanlı 2 zar + masa kenarlık duvarları
 * - Yerel Bot avatarları & tek kişilik modda otomatik tur zamanlayıcısı
 */
export function OkeyTableGame3D() {
  const playMode = useMultiplayerStore((s) => s.playMode);
  const gameState = useOkeyStore((s) => s.gameState);
  const humanSeat = useOkeyStore((s) => s.humanSeat);
  const selectedTileId = useOkeyStore((s) => s.selectedTileId);
  const isDiceRolling = useOkeyStore((s) => s.isDiceRolling);
  const drawFromDeck = useOkeyStore((s) => s.drawFromDeck);
  const takeDiscard = useOkeyStore((s) => s.takeDiscard);
  const discardTile = useOkeyStore((s) => s.discardTile);
  const layoffTile = useOkeyStore((s) => s.layoffTile);
  const stealOkey = useOkeyStore((s) => s.stealOkey);
  const stepBotTurn = useOkeyStore((s) => s.stepBotTurn);
  const requestDiceRoll = useOkeyStore((s) => s.requestDiceRoll);
  const posture = useCafeStore((s) => s.posture);

  const [dragZone, setDragZone] = useState<'none' | 'discard' | 'meld'>('none');
  const meldTargetsRef = useRef<TableMeldDropTarget[]>([]);

  // Yalnızca tek kişilik modda yerel bot adımlarını oynat (multiplayer'da sunucu yönetir)
  useEffect(() => {
    if (!gameState || playMode === 'multiplayer') return;

    if (gameState.phase === 'ROLLING_DICE' && !isDiceRolling && gameState.roundIndex > 1) {
      const t = setTimeout(() => {
        requestDiceRoll();
      }, 650);
      return () => clearTimeout(t);
    }

    if (gameState.phase === 'PLAYING' && gameState.turn) {
      const active = gameState.players[gameState.turn.activeSeat];
      if (active.isBot) {
        const delay = gameState.turn.subPhase === 'AWAITING_DRAW' ? 420 : 620;
        const t = setTimeout(() => {
          stepBotTurn();
        }, delay);
        return () => clearTimeout(t);
      }
    }
  }, [gameState, isDiceRolling, playMode, requestDiceRoll, stepBotTurn]);

  const humanTurn =
    gameState?.phase === 'PLAYING' &&
    gameState.turn !== null &&
    humanSeat !== null &&
    gameState.turn.activeSeat === humanSeat;

  const canDraw = humanTurn && gameState?.turn?.subPhase === 'AWAITING_DRAW';
  const canActionOrDiscard =
    humanTurn && gameState?.turn?.subPhase === 'AWAITING_ACTION_OR_DISCARD';

  const leftSeat = humanSeat !== null ? getLeftSeatIndex(humanSeat) : null;
  const humanHasOpened =
    humanSeat !== null && gameState ? gameState.players[humanSeat].openedType !== null : false;

  // Masaya açılan perleri koltuk bakış açısına hizalı 3D koordinatlara diz
  const viewerYaw = (humanSeat ?? 0) * (Math.PI / 2);
  const { layouts: tableMeldsLayout, targets: computedMeldTargets } = useMemo(() => {
    const melds = gameState?.tableMelds ?? [];
    if (melds.length === 0) {
      return {
        layouts: [] as {
          meld: TableMeld;
          localCenter: [number, number, number];
          slotOffsetsX: number[];
        }[],
        targets: [] as TableMeldDropTarget[],
      };
    }

    const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), viewerYaw);
    const centerBase = new THREE.Vector3(0, OKEY_RACK_LAYOUT.feltY + 0.007, 0);

    // Yerel (viewer-aligned) grid: yoğun masalarda sıkılaştırarak atış/ıstaka bölgesine taşmayı önle
    const layouts: {
      meld: TableMeld;
      localCenter: [number, number, number];
      slotOffsetsX: number[];
    }[] = [];

    const isDense = melds.length > 9;
    let cursorX = isDense ? -0.4 : -0.35;
    let cursorZ = isDense ? -0.33 : -0.27;
    const maxRowX = isDense ? 0.42 : 0.36;
    const rowStepZ = isDense ? 0.068 : 0.082;
    const maxZ = 0.34;
    const tileStep = 0.036;
    const targets: TableMeldDropTarget[] = [];

    for (const meld of melds) {
      const meldWidth = meld.slots.length * tileStep;
      const rowStartX = isDense ? -0.4 : -0.35;
      if (cursorX + meldWidth > maxRowX && cursorX > rowStartX) {
        cursorX = rowStartX;
        cursorZ = Math.min(maxZ, cursorZ + rowStepZ);
      }

      // Orta deste, gösterge ve zar alanını (z: -0.05..+0.09) her zaman boş bırak
      if (cursorZ > -0.05 && cursorZ < 0.09) {
        cursorZ = 0.11;
      }

      const clampedZ = Math.min(maxZ, cursorZ);
      const centerX = cursorX + meldWidth / 2 - tileStep / 2;
      const slotOffsetsX = meld.slots.map(
        (_slot, idx) => (idx - (meld.slots.length - 1) / 2) * tileStep
      );

      const localVec = new THREE.Vector3(centerX, 0, clampedZ)
        .applyQuaternion(yawQuat)
        .add(centerBase);

      const slotWorlds = slotOffsetsX.map((ox) =>
        new THREE.Vector3(centerX + ox, 0, clampedZ).applyQuaternion(yawQuat).add(centerBase)
      );

      targets.push({
        meld,
        centerWorld: localVec,
        yaw: viewerYaw,
        halfWidth: Math.max(0.06, meldWidth / 2),
        halfDepth: 0.04,
        slotWorlds,
      });

      layouts.push({
        meld,
        localCenter: [centerX, 0.007, clampedZ],
        slotOffsetsX,
      });

      cursorX += meldWidth + (isDense ? 0.026 : 0.036);
    }

    return { layouts, targets };
  }, [gameState?.tableMelds, viewerYaw]);

  useEffect(() => {
    meldTargetsRef.current = computedMeldTargets;
  }, [computedMeldTargets]);

  const revealAllHands =
    gameState?.phase === 'ROUND_END' || gameState?.phase === 'MATCH_END';

  const feltY = OKEY_RACK_LAYOUT.feltY;

  return (
    <group name="okey_table_game_3d">
      {/* Zarların masadan düşmesini önleyen 4 görünmez kenarlık duvarı */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.74, 0.05, 0.04]} position={[0, feltY + 0.04, 0.69]} />
        <CuboidCollider args={[0.74, 0.05, 0.04]} position={[0, feltY + 0.04, -0.69]} />
        <CuboidCollider args={[0.04, 0.05, 0.68]} position={[0.69, feltY + 0.04, 0]} />
        <CuboidCollider args={[0.04, 0.05, 0.68]} position={[-0.69, feltY + 0.04, 0]} />
      </RigidBody>

      {/* === 4 KOLTUK: BOT AVATARLARI & 2x15 ISTAKALAR === */}
      {([0, 1, 2, 3] as PlayerSeatIndex[]).map((seatIdx) => {
        const player = gameState?.players[seatIdx];
        const isHuman = humanSeat === seatIdx;
        const isActiveTurn =
          gameState?.phase === 'PLAYING' && gameState.turn?.activeSeat === seatIdx;

        return (
          <group key={seatIdx}>
            {player && player.isBot && (
              <BotAvatar3D
                seatIndex={seatIdx}
                displayName={player.displayName}
                isActiveTurn={isActiveTurn}
              />
            )}

            <TileRack3D
              seatIndex={seatIdx}
              isHuman={isHuman}
              hand={player?.hand ?? []}
              handCount={player?.handCount ?? 0}
              okeySpec={gameState?.okeySpec ?? null}
              revealBotHand={revealAllHands}
              mustUseTileId={isHuman ? gameState?.turn?.mustUseTileId ?? null : null}
              meldTargetsRef={meldTargetsRef}
              onDragTargetChange={isHuman ? setDragZone : undefined}
            />
          </group>
        );
      })}

      {/* === ORTA DESTE & AÇIK GÖSTERGE === */}
      {gameState && (gameState.phase === 'PLAYING' || revealAllHands) && (
        <group position={[0, feltY, 0]} rotation={[0, viewerYaw, 0]}>
          {/* Orta Kapalı Deste */}
          {gameState.deckRemainingCount > 0 && (
            <group
              position={[-0.045, 0.006, 0.02]}
              onClick={(e) => {
                if (!canDraw || posture !== 'SEATED') return;
                e.stopPropagation();
                drawFromDeck();
              }}
            >
              {Array.from({
                length: Math.min(8, Math.max(1, Math.ceil(gameState.deckRemainingCount / 3))),
              }).map(
                (_unused, stackIdx) => (
                  <OkeyTile3D
                    key={`deck_${stackIdx}`}
                    tile={null}
                    faceDown
                    position={[0, stackIdx * 0.012, 0]}
                    rotation={[-Math.PI / 2, 0, 0]}
                  />
                )
              )}
              {canDraw && (
                <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.036, 0.046, 20]} />
                  <meshBasicMaterial color="#10b981" transparent opacity={0.85} />
                </mesh>
              )}
            </group>
          )}

          {/* Açık Gösterge Taşı */}
          {gameState.indicatorTile && (
            <group position={[0.045, 0.012, 0.02]}>
              <OkeyTile3D
                tile={gameState.indicatorTile}
                position={[0, 0, 0]}
                rotation={[-Math.PI / 2 + 0.14, 0, 0]}
              />
            </group>
          )}
        </group>
      )}

      {/* === 4 ATIŞ BÖLGESİ (DİSCARD PİLES) === */}
      {([0, 1, 2, 3] as PlayerSeatIndex[]).map((seatIdx) => {
        const pile = gameState?.discardPiles[seatIdx] ?? [];
        const topTile = pile[pile.length - 1] ?? null;
        const isMyRightDiscardZone = humanSeat === seatIdx;
        const isMyLeftPickupZone = leftSeat === seatIdx;
        const canPickupLeft = Boolean(canDraw && isMyLeftPickupZone && topTile);
        const canDropRight = Boolean(
          canActionOrDiscard &&
            isMyRightDiscardZone &&
            (selectedTileId !== null || dragZone === 'discard') &&
            gameState?.turn?.mustUseTileId === null
        );

        return (
          <group key={`discard_${seatIdx}`} position={[0, feltY, 0]} rotation={[0, seatIdx * (Math.PI / 2), 0]}>
            <group
              position={[
                OKEY_RACK_LAYOUT.discardLocalPos[0],
                OKEY_RACK_LAYOUT.discardLocalPos[1],
                OKEY_RACK_LAYOUT.discardLocalPos[2],
              ]}
              onClick={(e) => {
                if (posture !== 'SEATED') return;
                if (canPickupLeft) {
                  e.stopPropagation();
                  takeDiscard();
                } else if (isMyRightDiscardZone && canActionOrDiscard && selectedTileId) {
                  e.stopPropagation();
                  discardTile(selectedTileId);
                }
              }}
            >
              {/* Taş Atma Yuvası Alt Çerçevesi */}
              <mesh position={[0, 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <planeGeometry args={[0.056, 0.068]} />
                <meshStandardMaterial
                  color={
                    canDropRight
                      ? '#d97706'
                      : canPickupLeft
                        ? '#0ea5e9'
                        : '#123e27'
                  }
                  emissive={
                    canDropRight
                      ? '#f59e0b'
                      : canPickupLeft
                        ? '#0284c7'
                        : '#000000'
                  }
                  emissiveIntensity={canDropRight || canPickupLeft ? 0.65 : 0}
                  roughness={0.9}
                />
              </mesh>

              {/* Atılmış En Üst Taş(lar) */}
              {pile.slice(Math.max(0, pile.length - 4)).map((tile, idx) => (
                <OkeyTile3D
                  key={tile.id}
                  tile={tile}
                  position={[0, 0.006 + idx * 0.011, 0]}
                  rotation={[-Math.PI / 2, 0, (idx % 2 === 0 ? 1 : -1) * 0.04]}
                  isOkey={
                    gameState?.okeySpec !== null &&
                    gameState?.okeySpec !== undefined &&
                    isTrueOkey(tile, gameState.okeySpec)
                  }
                />
              ))}
            </group>
          </group>
        );
      })}

      {/* === MASAYA AÇILAN PERLER === */}
      <group position={[0, feltY, 0]} rotation={[0, viewerYaw, 0]}>
        {tableMeldsLayout.map(({ meld, localCenter, slotOffsetsX }) => (
          <group
            key={meld.id}
            position={localCenter}
            onClick={(e) => {
              if (!canActionOrDiscard || !humanHasOpened || !selectedTileId || posture !== 'SEATED') {
                return;
              }
              e.stopPropagation();
              layoffTile(selectedTileId, meld.id);
            }}
          >
            {meld.slots.map((slot, sIdx) => (
              <OkeyTile3D
                key={slot.tileId}
                tile={slot.tile}
                position={[slotOffsetsX[sIdx] ?? 0, 0, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                isOkey={slot.isWildcard}
                onClick={
                  slot.isWildcard
                    ? (e) => {
                        if (
                          !canActionOrDiscard ||
                          !humanHasOpened ||
                          !selectedTileId ||
                          posture !== 'SEATED'
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        stealOkey(meld.id, sIdx, selectedTileId);
                      }
                    : undefined
                }
              />
            ))}
          </group>
        ))}
      </group>

      {/* === FİZİKSEL RAPIER ZAR SİSTEMİ === */}
      <PhysicalDice3D />
    </group>
  );
}

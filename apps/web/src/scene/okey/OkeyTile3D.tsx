'use client';

import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { MeldKind, Tile } from '@kafe101/okey-engine';
import { OKEY_RACK_LAYOUT } from '@kafe101/shared';
import {
  getOkeyTileBackMaterial,
  getOkeyTileFaceMaterial,
  getOkeyTileSideMaterial,
  getSharedOkeyTileGeometry,
} from './TileTextures';

interface OkeyTile3DProps {
  tile: Tile | null; // null -> kapalı (bot) taş
  position: [number, number, number];
  rotation?: [number, number, number];
  faceDown?: boolean;
  isOkey?: boolean;
  isSelected?: boolean;
  isMustUse?: boolean;
  isDragging?: boolean;
  groupKind?: MeldKind;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}

/**
 * Yumuşak pozisyon/rotasyon interpolasyonlu 3D Okey taşı.
 * Paylaşılan BoxGeometry + memoized CanvasTexture materyal dizisi kullanır.
 */
export function OkeyTile3D({
  tile,
  position,
  rotation = [0, 0, 0],
  faceDown = false,
  isOkey = false,
  isSelected = false,
  isMustUse = false,
  isDragging = false,
  groupKind,
  onPointerDown,
  onClick,
}: OkeyTile3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  const initializedRef = useRef(false);
  const targetPosVec = useRef(new THREE.Vector3(...position));
  const targetEuler = useRef(new THREE.Euler(...rotation));
  const targetQuat = useRef(new THREE.Quaternion());

  targetPosVec.current.set(position[0], position[1], position[2]);
  targetEuler.current.set(rotation[0], rotation[1], rotation[2]);
  targetQuat.current.setFromEuler(targetEuler.current);

  const geometry = useMemo(() => getSharedOkeyTileGeometry(), []);
  const materials = useMemo(() => {
    const side = getOkeyTileSideMaterial();
    const back = getOkeyTileBackMaterial();
    if (faceDown || !tile) {
      return [side, side, side, side, back, back];
    }
    const face = getOkeyTileFaceMaterial(tile.color, tile.number, tile.isFalseJoker);
    // BoxGeometry: [+X, -X, +Y, -Y, +Z (ön yüz), -Z (arka yüz)]
    return [side, side, side, side, face, back];
  }, [faceDown, tile]);

  useFrame((_state, rawDelta) => {
    const grp = groupRef.current;
    if (!grp) return;

    if (!initializedRef.current) {
      grp.position.copy(targetPosVec.current);
      grp.quaternion.copy(targetQuat.current);
      initializedRef.current = true;
      return;
    }

    if (isDragging) {
      grp.position.copy(targetPosVec.current);
      grp.quaternion.copy(targetQuat.current);
      return;
    }

    const smooth = 1 - Math.exp(-18 * Math.min(rawDelta, 0.05));
    grp.position.lerp(targetPosVec.current, smooth);
    grp.quaternion.slerp(targetQuat.current, smooth);
  });

  const w = OKEY_RACK_LAYOUT.tileWidth;
  const h = OKEY_RACK_LAYOUT.tileHeight;
  const d = OKEY_RACK_LAYOUT.tileDepth;

  return (
    <group
      ref={groupRef}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      <mesh geometry={geometry} material={materials} receiveShadow />

      {/* Seçili taş çerçevesi */}
      {isSelected && !faceDown && (
        <mesh position={[0, 0, -0.001]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[w + 0.004, h + 0.004, d * 0.9]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.42} />
        </mesh>
      )}

      {/* Yandan alınan zorunlu taş vurgusu */}
      {isMustUse && !faceDown && (
        <mesh position={[0, h / 2 + 0.003, 0]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[w, 0.0035, d]} />
          <meshStandardMaterial color="#f97316" emissive="#fb923c" emissiveIntensity={1.6} />
        </mesh>
      )}

      {/* Gerçek Okey yıldızı / altın üst şerit */}
      {isOkey && !faceDown && (
        <mesh position={[w * 0.28, h * 0.36, d / 2 + 0.001]} userData={{ ignoreRaycast: true }}>
          <circleGeometry args={[0.0036, 12]} />
          <meshStandardMaterial color="#facc15" emissive="#eab308" emissiveIntensity={1.8} />
        </mesh>
      )}

      {/* Geçerli per grubunun alt zümrüt / mavi çizgisi */}
      {groupKind && !faceDown && (
        <mesh position={[0, -h / 2 - 0.0025, 0]} userData={{ ignoreRaycast: true }}>
          <boxGeometry args={[w * 0.92, 0.0028, d * 0.9]} />
          <meshStandardMaterial
            color={groupKind === 'pair' ? '#38bdf8' : '#10b981'}
            emissive={groupKind === 'pair' ? '#0ea5e9' : '#059669'}
            emissiveIntensity={1.4}
          />
        </mesh>
      )}
    </group>
  );
}

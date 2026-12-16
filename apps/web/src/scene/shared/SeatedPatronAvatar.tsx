'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/** KahvehaneSandalyesi minderi üst yüzeyi (zemin y = 0'dan itibaren metre) */
export const CHAIR_SEAT_Y = 0.491;
/** 101 Okey masası yeşil çuha yüzeyi */
export const OKEY_TABLE_TOP_Y = 0.768;
/** 101 Okey masası ahşap yükseltilmiş kenarlık üstü */
export const OKEY_TABLE_RIM_Y = 0.791;
/** Pelvis/gövde pivot yüksekliği (kalça üstü) */
export const SEATED_TORSO_BASE_Y = 0.585;
/** Sırtlık (+Z) çarpışmasını önleyen ileri (-Z) pelvis ofseti */
export const SEATED_PELVIS_Z = 0.01;

/**
 * Oturan avatar eklemleri için açı sınırları (Three.js sağ-el kuralı, yerel ileri = -Z).
 * Kolun geri (+Z) dönüp sandalye sırtlığını delmesini veya masaya batmasını engeller.
 */
export const SEATED_POSE_LIMITS = {
  shoulderRxMin: 0.72,
  shoulderRxMax: 1.32,
  elbowRxMin: 0.35,
  elbowRxMax: 0.95,
  shoulderRzMaxAbs: 0.28,
  headPitchMin: -0.32,
  headPitchMax: -0.1,
  headYawMin: -0.32,
  headYawMax: 0.32,
  torsoLeanMin: -0.14,
  torsoLeanMax: -0.02,
} as const;

export const SEATED_IDLE_POSE = {
  torsoLean: -0.06,
  shoulderRx: 0.92,
  elbowRx: 0.76,
  leftShoulderRz: 0.14,
  rightShoulderRz: -0.14,
  headPitch: -0.22,
} as const;

export interface SeatedAvatarRigRefs {
  torso: THREE.Group | null;
  head: THREE.Group | null;
  leftShoulder: THREE.Group | null;
  leftElbow: THREE.Group | null;
  rightShoulder: THREE.Group | null;
  rightElbow: THREE.Group | null;
}

export interface SeatedPoseTarget {
  torsoLean?: number;
  headPitch?: number;
  headYaw?: number;
  leftShoulderRx?: number;
  leftShoulderRz?: number;
  leftElbowRx?: number;
  rightShoulderRx?: number;
  rightShoulderRz?: number;
  rightElbowRx?: number;
}

function setAxisAngle(
  current: number,
  target: number,
  min: number,
  max: number,
  lerpAlpha?: number
): number {
  const clamped = THREE.MathUtils.clamp(target, min, max);
  if (lerpAlpha === undefined || lerpAlpha >= 1) {
    return clamped;
  }
  return THREE.MathUtils.lerp(current, clamped, lerpAlpha);
}

/**
 * Oturan NPC/Bot eklem rotasyonlarını güvenli açı sınırları içinde günceller.
 */
export function applyClampedSeatedPose(
  refs: SeatedAvatarRigRefs | null | undefined,
  targets: SeatedPoseTarget,
  lerpAlpha?: number
): void {
  if (!refs) return;

  if (refs.torso && targets.torsoLean !== undefined) {
    refs.torso.rotation.x = setAxisAngle(
      refs.torso.rotation.x,
      targets.torsoLean,
      SEATED_POSE_LIMITS.torsoLeanMin,
      SEATED_POSE_LIMITS.torsoLeanMax,
      lerpAlpha
    );
  }

  if (refs.head) {
    if (targets.headPitch !== undefined) {
      refs.head.rotation.x = setAxisAngle(
        refs.head.rotation.x,
        targets.headPitch,
        SEATED_POSE_LIMITS.headPitchMin,
        SEATED_POSE_LIMITS.headPitchMax,
        lerpAlpha
      );
    }
    if (targets.headYaw !== undefined) {
      refs.head.rotation.y = setAxisAngle(
        refs.head.rotation.y,
        targets.headYaw,
        SEATED_POSE_LIMITS.headYawMin,
        SEATED_POSE_LIMITS.headYawMax,
        lerpAlpha
      );
    }
  }

  if (refs.leftShoulder) {
    if (targets.leftShoulderRx !== undefined) {
      refs.leftShoulder.rotation.x = setAxisAngle(
        refs.leftShoulder.rotation.x,
        targets.leftShoulderRx,
        SEATED_POSE_LIMITS.shoulderRxMin,
        SEATED_POSE_LIMITS.shoulderRxMax,
        lerpAlpha
      );
    }
    if (targets.leftShoulderRz !== undefined) {
      refs.leftShoulder.rotation.z = setAxisAngle(
        refs.leftShoulder.rotation.z,
        targets.leftShoulderRz,
        -SEATED_POSE_LIMITS.shoulderRzMaxAbs,
        SEATED_POSE_LIMITS.shoulderRzMaxAbs,
        lerpAlpha
      );
    }
  }

  if (refs.leftElbow && targets.leftElbowRx !== undefined) {
    refs.leftElbow.rotation.x = setAxisAngle(
      refs.leftElbow.rotation.x,
      targets.leftElbowRx,
      SEATED_POSE_LIMITS.elbowRxMin,
      SEATED_POSE_LIMITS.elbowRxMax,
      lerpAlpha
    );
  }

  if (refs.rightShoulder) {
    if (targets.rightShoulderRx !== undefined) {
      refs.rightShoulder.rotation.x = setAxisAngle(
        refs.rightShoulder.rotation.x,
        targets.rightShoulderRx,
        SEATED_POSE_LIMITS.shoulderRxMin,
        SEATED_POSE_LIMITS.shoulderRxMax,
        lerpAlpha
      );
    }
    if (targets.rightShoulderRz !== undefined) {
      refs.rightShoulder.rotation.z = setAxisAngle(
        refs.rightShoulder.rotation.z,
        targets.rightShoulderRz,
        -SEATED_POSE_LIMITS.shoulderRzMaxAbs,
        SEATED_POSE_LIMITS.shoulderRzMaxAbs,
        lerpAlpha
      );
    }
  }

  if (refs.rightElbow && targets.rightElbowRx !== undefined) {
    refs.rightElbow.rotation.x = setAxisAngle(
      refs.rightElbow.rotation.x,
      targets.rightElbowRx,
      SEATED_POSE_LIMITS.elbowRxMin,
      SEATED_POSE_LIMITS.elbowRxMax,
      lerpAlpha
    );
  }
}

export interface SeatedPatronStyle {
  vest: string;
  shirt: string;
  pants: string;
  hair: string;
  skin: string;
  shoe?: string;
  hasGlasses?: boolean;
  hasMustache?: boolean;
}

interface SeatedPatronAvatarProps {
  name?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  style: SeatedPatronStyle;
  onRigReady?: (refs: SeatedAvatarRigRefs | null) => void;
}

/**
 * Sandalye ölçüleriyle birebir hizalı, iki parçalı kollu (omuz + dirsek pivotlu)
 * ve 90° bükülü oturan kahvehane karakteri bileşeni.
 * Zemin referansı y = 0'dır; yerel ileri yön (-Z) doğrudan masaya bakar.
 */
export function SeatedPatronAvatar({
  name,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  style,
  onRigReady,
}: SeatedPatronAvatarProps) {
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftShoulderRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightShoulderRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);

  const onRigReadyRef = useRef(onRigReady);
  onRigReadyRef.current = onRigReady;

  useEffect(() => {
    onRigReadyRef.current?.({
      torso: torsoRef.current,
      head: headRef.current,
      leftShoulder: leftShoulderRef.current,
      leftElbow: leftElbowRef.current,
      rightShoulder: rightShoulderRef.current,
      rightElbow: rightElbowRef.current,
    });
    return () => {
      onRigReadyRef.current?.(null);
    };
  }, []);

  const shoeColor = style.shoe ?? '#1d1612';

  return (
    <group name={name} position={position} rotation={rotation}>
      {/* === KALÇA VE 90° BÜKÜLÜ BACAKLAR (y = 0 zemininden sandalye minderi y = 0.491 üstüne) === */}
      {/* Kalça/Pelvis tabanı tam CHAIR_SEAT_Y (0.491) üstünde, sırtlıktan ileride (z = +0.01) */}
      <mesh position={[0, CHAIR_SEAT_Y + 0.05, SEATED_PELVIS_Z]} castShadow>
        <boxGeometry args={[0.33, 0.1, 0.22]} />
        <meshStandardMaterial color={style.pants} roughness={0.85} />
      </mesh>

      {/* Sol & Sağ Üst Bacak (masa eteğinin y = 0.64 altından öne uzanır) */}
      <mesh position={[-0.095, CHAIR_SEAT_Y + 0.0525, -0.11]} castShadow>
        <boxGeometry args={[0.115, 0.105, 0.34]} />
        <meshStandardMaterial color={style.pants} roughness={0.85} />
      </mesh>
      <mesh position={[0.095, CHAIR_SEAT_Y + 0.0525, -0.11]} castShadow>
        <boxGeometry args={[0.115, 0.105, 0.34]} />
        <meshStandardMaterial color={style.pants} roughness={0.85} />
      </mesh>

      {/* Diz Kapakları (z = -0.275, ön sandalye ayağı ve çıtasından tamamen ileride) */}
      <mesh position={[-0.095, 0.538, -0.275]} castShadow>
        <sphereGeometry args={[0.052, 10, 10]} />
        <meshStandardMaterial color={style.pants} roughness={0.85} />
      </mesh>
      <mesh position={[0.095, 0.538, -0.275]} castShadow>
        <sphereGeometry args={[0.052, 10, 10]} />
        <meshStandardMaterial color={style.pants} roughness={0.85} />
      </mesh>

      {/* Alt Bacaklar (dizden yere dik inen kaval kemikleri) */}
      <mesh position={[-0.095, 0.29, -0.275]} castShadow>
        <boxGeometry args={[0.095, 0.46, 0.095]} />
        <meshStandardMaterial color={style.pants} roughness={0.85} />
      </mesh>
      <mesh position={[0.095, 0.29, -0.275]} castShadow>
        <boxGeometry args={[0.095, 0.46, 0.095]} />
        <meshStandardMaterial color={style.pants} roughness={0.85} />
      </mesh>

      {/* Ayakkabılar (taban y = 0.000 zemine tam basar) */}
      <mesh position={[-0.095, 0.032, -0.315]} castShadow receiveShadow>
        <boxGeometry args={[0.1, 0.064, 0.2]} />
        <meshStandardMaterial color={shoeColor} roughness={0.78} />
      </mesh>
      <mesh position={[0.095, 0.032, -0.315]} castShadow receiveShadow>
        <boxGeometry args={[0.1, 0.064, 0.2]} />
        <meshStandardMaterial color={shoeColor} roughness={0.78} />
      </mesh>

      {/* === ÜST GÖVDE (OMUZLAR y ≈ 1.014, KAFA y ≈ 1.203) === */}
      <group
        ref={torsoRef}
        position={[0, SEATED_TORSO_BASE_Y, SEATED_PELVIS_Z]}
        rotation={[SEATED_IDLE_POSE.torsoLean, 0, 0]}
      >
        {/* Yelek / Gövde */}
        <mesh position={[0, 0.235, 0]} castShadow>
          <boxGeometry args={[0.36, 0.47, 0.2]} />
          <meshStandardMaterial color={style.vest} roughness={0.78} />
        </mesh>
        {/* Gömlek Ön Detayı (-Z ön yüz) */}
        <mesh position={[0, 0.31, -0.096]}>
          <boxGeometry args={[0.14, 0.28, 0.022]} />
          <meshStandardMaterial color={style.shirt} roughness={0.82} />
        </mesh>

        {/* Sol Kol: Omuz Pivotu -> Üst Kol -> Dirsek Pivotu -> Önkol + El */}
        <group
          ref={leftShoulderRef}
          position={[-0.215, 0.43, -0.01]}
          rotation={[SEATED_IDLE_POSE.shoulderRx, 0, SEATED_IDLE_POSE.leftShoulderRz]}
        >
          <mesh>
            <sphereGeometry args={[0.048, 10, 10]} />
            <meshStandardMaterial color={style.shirt} roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.125, 0]} castShadow>
            <cylinderGeometry args={[0.044, 0.038, 0.25, 10]} />
            <meshStandardMaterial color={style.shirt} roughness={0.8} />
          </mesh>

          <group
            ref={leftElbowRef}
            position={[0, -0.25, 0]}
            rotation={[SEATED_IDLE_POSE.elbowRx, 0, 0]}
          >
            <mesh>
              <sphereGeometry args={[0.039, 10, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.12, 0]} castShadow>
              <cylinderGeometry args={[0.037, 0.031, 0.24, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.255, 0]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color={style.skin} roughness={0.68} />
            </mesh>
          </group>
        </group>

        {/* Sağ Kol: Omuz Pivotu -> Üst Kol -> Dirsek Pivotu -> Önkol + El */}
        <group
          ref={rightShoulderRef}
          position={[0.215, 0.43, -0.01]}
          rotation={[SEATED_IDLE_POSE.shoulderRx, 0, SEATED_IDLE_POSE.rightShoulderRz]}
        >
          <mesh>
            <sphereGeometry args={[0.048, 10, 10]} />
            <meshStandardMaterial color={style.shirt} roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.125, 0]} castShadow>
            <cylinderGeometry args={[0.044, 0.038, 0.25, 10]} />
            <meshStandardMaterial color={style.shirt} roughness={0.8} />
          </mesh>

          <group
            ref={rightElbowRef}
            position={[0, -0.25, 0]}
            rotation={[SEATED_IDLE_POSE.elbowRx, 0, 0]}
          >
            <mesh>
              <sphereGeometry args={[0.039, 10, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.12, 0]} castShadow>
              <cylinderGeometry args={[0.037, 0.031, 0.24, 10]} />
              <meshStandardMaterial color={style.shirt} roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.255, 0]}>
              <sphereGeometry args={[0.038, 10, 10]} />
              <meshStandardMaterial color={style.skin} roughness={0.68} />
            </mesh>
          </group>
        </group>

        {/* Boyun & Kafa (-Z bakış yönü) */}
        <mesh position={[0, 0.5, -0.01]}>
          <cylinderGeometry args={[0.052, 0.058, 0.08, 10]} />
          <meshStandardMaterial color={style.skin} roughness={0.7} />
        </mesh>
        <group
          ref={headRef}
          position={[0, 0.62, -0.02]}
          rotation={[SEATED_IDLE_POSE.headPitch, 0, 0]}
        >
          <mesh castShadow>
            <boxGeometry args={[0.19, 0.22, 0.2]} />
            <meshStandardMaterial color={style.skin} roughness={0.68} />
          </mesh>
          <mesh position={[0, 0.1, 0.008]}>
            <boxGeometry args={[0.2, 0.055, 0.21]} />
            <meshStandardMaterial color={style.hair} roughness={0.85} />
          </mesh>
          <mesh position={[-0.044, 0.02, -0.102]}>
            <boxGeometry args={[0.022, 0.018, 0.01]} />
            <meshStandardMaterial color="#1b1817" />
          </mesh>
          <mesh position={[0.044, 0.02, -0.102]}>
            <boxGeometry args={[0.022, 0.018, 0.01]} />
            <meshStandardMaterial color="#1b1817" />
          </mesh>
          {style.hasGlasses && (
            <mesh position={[0, 0.02, -0.106]}>
              <boxGeometry args={[0.145, 0.03, 0.008]} />
              <meshStandardMaterial color="#b4893e" roughness={0.35} metalness={0.75} />
            </mesh>
          )}
          {style.hasMustache && (
            <mesh position={[0, -0.032, -0.104]}>
              <boxGeometry args={[0.085, 0.022, 0.016]} />
              <meshStandardMaterial color={style.hair} roughness={0.88} />
            </mesh>
          )}
        </group>
      </group>
    </group>
  );
}

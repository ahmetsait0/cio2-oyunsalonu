import type { BeverageType, PlayerActionState, RemotePoseEntry } from '@kafe101/shared';

/**
 * React yeniden render'ı tetiklemeden 60 FPS useFrame döngüsünde
 * paylaşılan yüksek frekanslı FPS hareket ve animasyon verileri.
 */
export interface TransientPlayerMotion {
  position: [number, number, number];
  horizontalSpeed: number; // m/s
  isSprinting: boolean;
  isGrounded: boolean;
  interactImpulse: number; // 0..1 (E basınca sağ el hafif uzanma)
  slapSwingImpulse: number; // 0..1 (R basınca FPS şaplak savurma)
  slapShakeTrauma: number; // 0..1 (Şaplak yiyince kamera sarsıntısı & baş dönmesi)
  waveImpulse: number; // 0..1 (H basınca FPS el sallama)
  sipImpulse: number; // 0..1 (F/T basınca çay yudumlama animasyonu)
  activeSipGlassId: string | null;
  seatedSipGlass: { beverage: BeverageType; fillLevel: number } | null;
  pourImpulse: number; // 0..1 (Çay doldururken çaydanlık eğme)
  tespihClickImpulse: number; // 0..1 (Sol tık tespih çekme)
  seatedRecenterRequested: boolean;
  cameraYaw: number;
  cameraPitch: number;
  actionState: PlayerActionState;
}

export const transientMotion: TransientPlayerMotion = {
  position: [0, 0, 3.3],
  horizontalSpeed: 0,
  isSprinting: false,
  isGrounded: true,
  interactImpulse: 0,
  slapSwingImpulse: 0,
  slapShakeTrauma: 0,
  waveImpulse: 0,
  sipImpulse: 0,
  activeSipGlassId: null,
  seatedSipGlass: null,
  pourImpulse: 0,
  tespihClickImpulse: 0,
  seatedRecenterRequested: false,
  cameraYaw: 0,
  cameraPitch: 0,
  actionState: 'idle',
};

export function triggerHandInteractPulse(): void {
  transientMotion.interactImpulse = 1;
}

export function triggerSlapSwingPulse(): void {
  transientMotion.slapSwingImpulse = 1;
}

export function triggerSlapHitTrauma(): void {
  transientMotion.slapShakeTrauma = 1;
}

export function triggerWavePulse(): void {
  transientMotion.waveImpulse = 1;
}

export function triggerSipPulse(
  glassId?: string | null,
  seatedGlass?: { beverage: BeverageType; fillLevel: number } | null
): void {
  transientMotion.sipImpulse = 1;
  transientMotion.activeSipGlassId = glassId ?? null;
  transientMotion.seatedSipGlass = seatedGlass ?? null;
}

export function triggerPourPulse(): void {
  transientMotion.pourImpulse = 1;
}

export function triggerTespihClickPulse(): void {
  transientMotion.tespihClickImpulse = 1;
}

export function requestSeatedCameraRecenter(): void {
  transientMotion.seatedRecenterRequested = true;
}

export interface RemoteAvatarAnimState {
  waveUntilMs: number;
  slapAttackUntilMs: number;
  slapHitUntilMs: number;
  sipUntilMs: number;
  tespihUntilMs: number;
}

export const remoteAvatarAnims = new Map<string, RemoteAvatarAnimState>();

function ensureRemoteAnim(playerId: string): RemoteAvatarAnimState {
  let entry = remoteAvatarAnims.get(playerId);
  if (!entry) {
    entry = { waveUntilMs: 0, slapAttackUntilMs: 0, slapHitUntilMs: 0, sipUntilMs: 0, tespihUntilMs: 0 };
    remoteAvatarAnims.set(playerId, entry);
  }
  return entry;
}

export function triggerRemoteWaveAnim(playerId: string, durationMs = 1500): void {
  ensureRemoteAnim(playerId).waveUntilMs = performance.now() + durationMs;
}

export function triggerRemoteSlapAttackAnim(playerId: string, durationMs = 420): void {
  ensureRemoteAnim(playerId).slapAttackUntilMs = performance.now() + durationMs;
}

export function triggerRemoteSlapHitAnim(playerId: string, durationMs = 950): void {
  ensureRemoteAnim(playerId).slapHitUntilMs = performance.now() + durationMs;
}

export function triggerRemoteSipAnim(playerId: string, durationMs = 750): void {
  ensureRemoteAnim(playerId).sipUntilMs = performance.now() + durationMs;
}

export function triggerRemoteTespihAnim(playerId: string, durationMs = 340): void {
  ensureRemoteAnim(playerId).tespihUntilMs = performance.now() + durationMs;
}

// --- Uzak Oyuncu 20Hz Snapshot Ring Buffer & 100ms İnterpolasyon ---

export interface BufferedPoseSample {
  serverTimeMs: number;
  receivedAtMs: number;
  poses: Map<string, RemotePoseEntry>;
}

const POSE_BUFFER_MAX = 8;
const INTERPOLATION_DELAY_MS = 100;

const poseSnapshotBuffer: BufferedPoseSample[] = [];
let serverClockOffsetMs: number | null = null;

/**
 * Her uzak oyuncunun mevcut frame'deki interpolasyonlu dünya pozisyonu.
 * SpatialAudioUpdater (Web Audio PannerNode) ve RemotePlayers3D buradan sıfır React render'ı ile okur.
 */
export const remoteWorldPositions = new Map<string, [number, number, number]>();

export function pushRemotePosesSnapshot(
  serverTimeMs: number,
  poses: RemotePoseEntry[]
): void {
  const now = performance.now();
  const sampleOffset = serverTimeMs - now;
  if (serverClockOffsetMs === null) {
    serverClockOffsetMs = sampleOffset;
  } else {
    // Hafif clock drift yumuşatması
    serverClockOffsetMs = serverClockOffsetMs * 0.92 + sampleOffset * 0.08;
  }

  const poseMap = new Map<string, RemotePoseEntry>();
  for (const pose of poses) {
    poseMap.set(pose.playerId, pose);
  }

  poseSnapshotBuffer.push({
    serverTimeMs,
    receivedAtMs: now,
    poses: poseMap,
  });

  if (poseSnapshotBuffer.length > POSE_BUFFER_MAX) {
    poseSnapshotBuffer.shift();
  }
}

export function clearRemotePoses(): void {
  poseSnapshotBuffer.length = 0;
  serverClockOffsetMs = null;
  remoteWorldPositions.clear();
  remoteAvatarAnims.clear();
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export interface InterpolatedPose {
  position: [number, number, number];
  yaw: number;
  pitch: number;
  actionState: PlayerActionState;
}

export function sampleInterpolatedPose(
  playerId: string,
  fallback: InterpolatedPose
): InterpolatedPose {
  const len = poseSnapshotBuffer.length;
  if (len === 0 || serverClockOffsetMs === null) {
    return fallback;
  }

  const renderServerTime = performance.now() + serverClockOffsetMs - INTERPOLATION_DELAY_MS;

  // En güncel tek snapshot veya zaman öncesiyse ilkini al
  const first = poseSnapshotBuffer[0]!;
  if (renderServerTime <= first.serverTimeMs) {
    const p = first.poses.get(playerId);
    return p
      ? {
          position: [p.position[0], p.position[1], p.position[2]],
          yaw: p.yaw,
          pitch: p.pitch,
          actionState: p.actionState,
        }
      : fallback;
  }

  // Aralığı bul: buffer[i].serverTimeMs <= renderServerTime <= buffer[i+1].serverTimeMs
  for (let i = 0; i < len - 1; i++) {
    const prev = poseSnapshotBuffer[i]!;
    const next = poseSnapshotBuffer[i + 1]!;
    if (renderServerTime <= next.serverTimeMs) {
      const p0 = prev.poses.get(playerId);
      const p1 = next.poses.get(playerId);
      if (!p0 && !p1) return fallback;
      if (!p0) {
        return {
          position: [p1!.position[0], p1!.position[1], p1!.position[2]],
          yaw: p1!.yaw,
          pitch: p1!.pitch,
          actionState: p1!.actionState,
        };
      }
      if (!p1) {
        return {
          position: [p0.position[0], p0.position[1], p0.position[2]],
          yaw: p0.yaw,
          pitch: p0.pitch,
          actionState: p0.actionState,
        };
      }

      const span = Math.max(1, next.serverTimeMs - prev.serverTimeMs);
      const alpha = Math.max(0, Math.min(1, (renderServerTime - prev.serverTimeMs) / span));

      // Teleport / kapı geçişi > 2.5m ise snap yap
      const dx = p1.position[0] - p0.position[0];
      const dy = p1.position[1] - p0.position[1];
      const dz = p1.position[2] - p0.position[2];
      if (dx * dx + dy * dy + dz * dz > 6.25) {
        return {
          position: [p1.position[0], p1.position[1], p1.position[2]],
          yaw: p1.yaw,
          pitch: p1.pitch,
          actionState: p1.actionState,
        };
      }

      return {
        position: [
          lerp(p0.position[0], p1.position[0], alpha),
          lerp(p0.position[1], p1.position[1], alpha),
          lerp(p0.position[2], p1.position[2], alpha),
        ],
        yaw: lerpAngle(p0.yaw, p1.yaw, alpha),
        pitch: lerp(p0.pitch, p1.pitch, alpha),
        actionState: alpha > 0.5 ? p1.actionState : p0.actionState,
      };
    }
  }

  // Son snapshot'tan daha yeniyiz (hafif ekstrapolasyonsuz hold)
  const last = poseSnapshotBuffer[len - 1]!;
  const pLast = last.poses.get(playerId);
  return pLast
    ? {
        position: [pLast.position[0], pLast.position[1], pLast.position[2]],
        yaw: pLast.yaw,
        pitch: pLast.pitch,
        actionState: pLast.actionState,
      }
    : fallback;
}

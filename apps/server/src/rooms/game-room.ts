import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import {
  applyAction,
  createInitialGameState,
  decideBotAction,
  getSanitizedStateForPlayer,
  type DomainEvent,
  type GameAction,
  type GameState,
  type PlayerSeatIndex,
  type PlayerSeatSeed,
} from '@kafe101/okey-engine';
import {
  applyTavlaMove,
  BEVERAGE_CATALOG,
  CAFE_PROPS,
  chooseTavlaAiMove,
  createInitialTavlaState,
  getLegalTavlaMoves,
  OKEY_SEATS,
  rollTavlaDice,
  SOCIAL_CONSTANTS,
  SURFACE_SLOTS,
  TAVLA_SEATS,
  TAVLA_TABLE_POS,
  TEA_STATIONS,
  type BasicAck,
  type BeverageType,
  type CafeEnvironmentState,
  type ClientToServerEvents,
  type EnvEffectPayload,
  type HeldItemKind,
  type HeldItemRef,
  type PlayerActionState,
  type PlayerPosePacket,
  type PlayerPosture,
  type QuickEmoteId,
  type RadioSyncState,
  type RadioTrack,
  type RemotePlayerInfo,
  type RemotePoseEntry,
  type RoomPublicState,
  type ServerToClientEvents,
  type SurfaceSlotSpec,
  type TavlaColor,
  type TavlaGameState,
  type TavlaMove,
  type TavlaPublicState,
  type TeaCupState,
  type TeapotBrewStatus,
  type WorldPropsState,
} from '@kafe101/shared';

import { RadioManager } from '../radio/radio-manager.js';

export interface GameRoomTimingOptions {
  turnTimeoutMs?: number;
  turnWarningRepeatMs?: number;
  disconnectedTurnTimeoutMs?: number;
  botStepMs?: number;
  tavlaBotStepMs?: number;
  diceSettleMs?: number;
  poseBroadcastMs?: number;
  brewDurationMs?: number;
  brewTickMs?: number;
  chestnutCookDurationMs?: number;
  stoveFireBoostMs?: number;
  slapCooldownMs?: number;
  emptyRoomTtlMs?: number;
  radioTracks?: readonly RadioTrack[];
  radioInitialPlaying?: boolean;
}

export type ResolvedGameRoomTiming = Required<
  Omit<GameRoomTimingOptions, 'radioTracks' | 'radioInitialPlaying'>
>;

interface RoomPlayerRecord {
  readonly playerId: string;
  readonly reconnectToken: string;
  socketId: string | null;
  displayName: string;
  connected: boolean;
  leftPermanently: boolean;
  seatIndex: PlayerSeatIndex | null;
  tavlaSeat: 0 | 1 | null;
  isPhysicallySeated: boolean;
  posture: PlayerPosture;
  actionState: PlayerActionState;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  speaking: boolean;
  muted: boolean;
  avatarStyleIndex: number;
  heldItem: HeldItemRef | null;
  lastSlapAtMs: number;
  lastWaveAtMs: number;
  lastEmoteAtMs: number;
  lastDoorAtMs: number;
  lastChatAtMs: number;
  lastRadioActionAtMs: number;
  lastTespihAtMs: number;
  poseDirty: boolean;
}

const BOT_NAMES = ['Osman Abi', 'Kemal Usta', 'Hasan Dayı', 'Rıza Emmi'] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function distXZ(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

function createInitialWorldProps(): WorldPropsState {
  return {
    teapot: {
      id: 'main_teapot',
      location: 'counter',
      holderId: null,
      waterLevel: 100,
      brewProgress: 0,
      brewStatus: 'cold',
      temperature: 24,
      isBrewed: false,
      pouringUntilMs: null,
    },
    tray: {
      id: 'main_tray',
      location: 'counter',
      holderId: null,
      surfaceSlotId: null,
    },
    glasses: [
      {
        id: 'glass_0',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_0',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
      {
        id: 'glass_1',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_1',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
      {
        id: 'glass_2',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_2',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
      {
        id: 'glass_3',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_3',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
    ],
  };
}

function computeBrewStatus(
  location: 'counter' | 'stove' | 'held',
  brewProgress: number,
  waterLevel: number,
  temperature: number
): TeapotBrewStatus {
  if (brewProgress >= 100 && waterLevel >= 15) return 'brewed';
  if ((location === 'stove' && waterLevel >= 15) || temperature >= 40) {
    return 'heating';
  }
  return 'cold';
}

function createInitialEnvState(): CafeEnvironmentState {
  return {
    lightsOn: true,
    fanSpeed: 1,
    tvChannel: 'match',
    tvHitNonce: 0,
    stoveFireBoostUntilMs: null,
    stoveDoorOpenUntilMs: null,
    chestnuts: {
      count: 0,
      cookProgress: 0,
      isCooked: false,
    },
    tespihHolderId: null,
    newspaperHolderId: null,
  };
}

function makeSeededRandom(): number {
  return crypto.randomInt(1, 0x7fffffff);
}

function formatEventLog(events: readonly DomainEvent[], state: GameState): string | undefined {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i]!;
    if (ev.type === 'ROUND_ENDED') {
      return ev.result.winnerSeat !== null
        ? `${state.players[ev.result.winnerSeat].displayName} eli bitirdi!`
        : 'Orta deste tükendi — el puanlandı!';
    }
    if (ev.type === 'PENALTY_APPLIED') {
      return `${state.players[ev.record.seat].displayName} +101 ceza aldı!`;
    }
    if (ev.type === 'HAND_OPENED') {
      const name = state.players[ev.seat].displayName;
      return ev.openedType === 'pairs'
        ? `${name} ${ev.totalValue} çift açtı!`
        : `${name} ${ev.totalValue} puanla elini açtı!`;
    }
    if (ev.type === 'OKEY_STOLEN') {
      return `${state.players[state.turn?.activeSeat ?? 0].displayName} masadan Okey çaldı!`;
    }
    if (ev.type === 'TILE_LAID_OFF') {
      return `${state.players[state.turn?.activeSeat ?? 0].displayName} masaya taş işledi.`;
    }
    if (ev.type === 'DISCARD_RETURNED') {
      return `${state.players[ev.seat].displayName} yandan aldığı taşı geri bıraktı (+101).`;
    }
    if (ev.type === 'TILE_DISCARDED') {
      return `${state.players[ev.seat].displayName} taş attı.`;
    }
    if (ev.type === 'TILE_DRAWN') {
      const name = state.players[ev.seat].displayName;
      return ev.source === 'discard' ? `${name} yandan taş aldı.` : `${name} ortadan taş çekti.`;
    }
  }
  return undefined;
}

export class GameRoom {
  public readonly roomCode: string;
  private readonly io: Server<ClientToServerEvents, ServerToClientEvents>;
  private readonly timing: ResolvedGameRoomTiming;

  private hostPlayerId: string;
  private readonly players = new Map<string, RoomPlayerRecord>();
  private readonly seatOwners: Record<PlayerSeatIndex, string | null> = {
    0: null,
    1: null,
    2: null,
    3: null,
  };
  private doorOpen = false;
  private props: WorldPropsState = createInitialWorldProps();
  private env: CafeEnvironmentState = createInitialEnvState();
  private gameState: GameState | null = null;
  private diceRolling = false;
  private diceNonce = 0;
  private turnDeadlineMs: number | null = null;
  private turnOverdueSinceMs: number | null = null;
  private lastActionLog: string | undefined;

  private readonly tavlaSeats: { white: string | null; black: string | null } = {
    white: null,
    black: null,
  };
  private tavlaState: TavlaGameState | null = null;
  private readonly radioManager: RadioManager;

  private poseTimer: ReturnType<typeof setInterval> | null = null;
  private teaTimer: ReturnType<typeof setInterval> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private turnWarningTimer: ReturnType<typeof setInterval> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private diceTimer: ReturnType<typeof setTimeout> | null = null;
  private tavlaBotTimer: ReturnType<typeof setTimeout> | null = null;
  private avatarCounter = 0;
  private destroyed = false;

  constructor(
    roomCode: string,
    hostName: string,
    hostSocketId: string,
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    timing?: GameRoomTimingOptions
  ) {
    this.roomCode = roomCode;
    this.io = io;
    this.timing = {
      turnTimeoutMs: timing?.turnTimeoutMs ?? 45_000,
      turnWarningRepeatMs: timing?.turnWarningRepeatMs ?? 10_000,
      disconnectedTurnTimeoutMs: timing?.disconnectedTurnTimeoutMs ?? 15_000,
      botStepMs: timing?.botStepMs ?? 650,
      tavlaBotStepMs: timing?.tavlaBotStepMs ?? 700,
      diceSettleMs: timing?.diceSettleMs ?? 1100,
      poseBroadcastMs: timing?.poseBroadcastMs ?? 50,
      brewDurationMs: timing?.brewDurationMs ?? SOCIAL_CONSTANTS.brewDurationMs,
      brewTickMs: timing?.brewTickMs ?? 1000,
      chestnutCookDurationMs: timing?.chestnutCookDurationMs ?? SOCIAL_CONSTANTS.chestnutCookDurationMs,
      stoveFireBoostMs: timing?.stoveFireBoostMs ?? SOCIAL_CONSTANTS.stoveFireBoostMs,
      slapCooldownMs: timing?.slapCooldownMs ?? SOCIAL_CONSTANTS.slapCooldownMs,
      emptyRoomTtlMs: timing?.emptyRoomTtlMs ?? 90_000,
    };

    const hostRecord = this.createHumanRecord(hostName, hostSocketId);
    this.hostPlayerId = hostRecord.playerId;
    this.players.set(hostRecord.playerId, hostRecord);

    this.poseTimer = setInterval(() => {
      this.flushPosesSnapshot();
    }, this.timing.poseBroadcastMs);

    this.teaTimer = setInterval(() => {
      this.tickTeaSimulation();
    }, this.timing.brewTickMs);

    this.radioManager = new RadioManager({
      tracks: timing?.radioTracks,
      initialPlaying: timing?.radioInitialPlaying ?? true,
      onSync: (state) => {
        this.broadcastRadioSync(state);
      },
    });
  }

  private createHumanRecord(displayName: string, socketId: string): RoomPlayerRecord {
    const idx = this.avatarCounter;
    this.avatarCounter += 1;
    const spawnOffset = (idx % 4) * 0.45 - 0.65;
    return {
      playerId: `p_${crypto.randomUUID().slice(0, 8)}`,
      reconnectToken: crypto.randomBytes(16).toString('hex'),
      socketId,
      displayName: displayName.trim(),
      connected: true,
      leftPermanently: false,
      seatIndex: null,
      tavlaSeat: null,
      isPhysicallySeated: false,
      posture: 'STANDING',
      actionState: 'idle',
      position: [CAFE_PROPS.spawnPoint[0] + spawnOffset, 0, CAFE_PROPS.spawnPoint[2]],
      yaw: 0,
      pitch: 0,
      speaking: false,
      muted: true,
      avatarStyleIndex: idx % 4,
      heldItem: null,
      lastSlapAtMs: 0,
      lastWaveAtMs: 0,
      lastEmoteAtMs: 0,
      lastDoorAtMs: 0,
      lastChatAtMs: 0,
      lastRadioActionAtMs: 0,
      lastTespihAtMs: 0,
      poseDirty: true,
    };
  }

  public getHostRecord(): RoomPlayerRecord {
    return this.players.get(this.hostPlayerId)!;
  }

  public getPlayer(playerId: string): RoomPlayerRecord | undefined {
    return this.players.get(playerId);
  }

  public getPlayerSocketId(playerId: string): string | null {
    return this.players.get(playerId)?.socketId ?? null;
  }

  public getPublicState(): RoomPublicState {
    const list: RemotePlayerInfo[] = [];
    for (const p of this.players.values()) {
      list.push({
        playerId: p.playerId,
        displayName: p.displayName,
        isHost: p.playerId === this.hostPlayerId,
        isBot: false,
        connected: p.connected,
        seatIndex: p.seatIndex,
        isPhysicallySeated: p.isPhysicallySeated,
        posture: p.posture,
        actionState: p.actionState,
        position: [...p.position],
        yaw: p.yaw,
        pitch: p.pitch,
        speaking: p.speaking,
        muted: p.muted,
        avatarStyleIndex: p.avatarStyleIndex,
        heldItem: p.heldItem ? { ...p.heldItem } : null,
      });
    }

    return {
      roomCode: this.roomCode,
      hostPlayerId: this.hostPlayerId,
      players: list,
      seatOwners: { ...this.seatOwners },
      doorOpen: this.doorOpen,
      matchActive: this.gameState !== null && this.gameState.phase !== 'LOBBY',
      turnDeadlineMs: this.turnDeadlineMs,
      props: this.clonePropsState(),
      env: this.cloneEnvState(),
      radio: this.radioManager.getState(),
    };
  }

  private cloneEnvState(): CafeEnvironmentState {
    return {
      ...this.env,
      chestnuts: { ...this.env.chestnuts },
    };
  }

  public getEnvState(): CafeEnvironmentState {
    return this.cloneEnvState();
  }

  private clonePropsState(): WorldPropsState {
    return {
      teapot: { ...this.props.teapot },
      tray: { ...this.props.tray },
      glasses: this.props.glasses.map((g) => ({ ...g })),
    };
  }

  public getSanitizedGameStateFor(playerId: string) {
    if (!this.gameState) return null;
    return getSanitizedStateForPlayer(this.gameState, playerId);
  }

  public getHumanCount(): number {
    return this.players.size;
  }

  public hasConnectedHumans(): boolean {
    for (const p of this.players.values()) {
      if (p.connected) return true;
    }
    return false;
  }

  public isCleanableImmediatelyWhenEmpty(): boolean {
    return (
      this.gameState === null ||
      this.gameState.phase === 'LOBBY' ||
      this.gameState.phase === 'MATCH_END'
    );
  }

  public joinOrReconnect(
    playerName: string,
    socketId: string,
    reconnectToken?: string
  ):
    | { ok: true; player: RoomPlayerRecord; reconnected: boolean; previousSocketId: string | null }
    | { ok: false; error: string } {
    // 1) Yalnızca gizli reconnectToken ile güvenli koltuk/oturum devralma
    if (reconnectToken) {
      for (const existing of this.players.values()) {
        if (existing.reconnectToken === reconnectToken) {
          const previousSocketId = existing.socketId;
          existing.socketId = socketId;
          existing.connected = true;
          existing.leftPermanently = false;
          existing.displayName = playerName.trim() || existing.displayName;
          existing.poseDirty = true;

          // Aktif maçtaki görünen adı ve sıra süresini geri yükle
          if (this.gameState && existing.seatIndex !== null) {
            const seatIdx = existing.seatIndex;
            const updatedPlayers = [
              this.gameState.players[0],
              this.gameState.players[1],
              this.gameState.players[2],
              this.gameState.players[3],
            ] as [
              (typeof this.gameState.players)[0],
              (typeof this.gameState.players)[1],
              (typeof this.gameState.players)[2],
              (typeof this.gameState.players)[3],
            ];
            updatedPlayers[seatIdx] = {
              ...updatedPlayers[seatIdx],
              displayName: existing.displayName,
            };
            this.gameState = {
              ...this.gameState,
              players: updatedPlayers,
            };
            if (
              this.gameState.phase === 'PLAYING' &&
              this.gameState.turn?.activeSeat === seatIdx
            ) {
              this.scheduleTurnOrBot();
            }
          }

          this.broadcastRoomState();
          return { ok: true, player: existing, reconnected: true, previousSocketId };
        }
      }
    }

    // 2) Yeni oyuncu girişi (en fazla 4 insan)
    if (this.players.size >= 4) {
      return { ok: false, error: 'Oda dolu (en fazla 4 oyuncu katılabilir).' };
    }
    if (this.gameState && this.gameState.phase !== 'LOBBY') {
      return { ok: false, error: 'Bu odada aktif bir oyun devam ediyor.' };
    }

    const created = this.createHumanRecord(playerName, socketId);
    this.players.set(created.playerId, created);
    this.broadcastRoomState();
    return { ok: true, player: created, reconnected: false, previousSocketId: null };
  }

  public handleDisconnect(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) return;
    player.connected = false;
    player.socketId = null;
    player.speaking = false;

    // Bağlantısı kopan oyuncunun elindeki nesneyi güvenli şekilde geri bırak (kilitlenmesin)
    this.releaseHeldItemSafe(player);

    // Maç aktif değilse koltuğu serbest bırak
    if (!this.gameState && player.seatIndex !== null) {
      this.seatOwners[player.seatIndex] = null;
      player.seatIndex = null;
      player.isPhysicallySeated = false;
      player.posture = 'STANDING';
      player.actionState = 'idle';
    }

    // Oda kurucusu düştüyse bağlı ilk kişiye geçici devir (aktif değilse)
    if (playerId === this.hostPlayerId) {
      for (const candidate of this.players.values()) {
        if (candidate.connected) {
          this.hostPlayerId = candidate.playerId;
          break;
        }
      }
    }

    // Tavla koltuğunu bırak
    this.releaseTavlaSeat(player);

    // Sıra düşen oyuncudaysa daha kısa bir timeout kur
    if (
      this.gameState?.phase === 'PLAYING' &&
      this.gameState.turn !== null &&
      player.seatIndex === this.gameState.turn.activeSeat
    ) {
      this.scheduleTurnOrBot();
    }

    this.broadcastRoomState();
  }

  public leavePlayer(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) return;

    this.releaseHeldItemSafe(player);
    this.releaseTavlaSeat(player);

    if (!this.gameState && player.seatIndex !== null) {
      this.seatOwners[player.seatIndex] = null;
    }

    if (!this.gameState || this.gameState.phase === 'MATCH_END') {
      if (player.seatIndex !== null) {
        this.seatOwners[player.seatIndex] = null;
      }
      this.players.delete(playerId);
    } else {
      // Aktif oyunda ayrılan koltuk bağlantısız kalır (kısa timeout ile otomatik hamle yapılır; yeni maçta temizlenir)
      player.connected = false;
      player.leftPermanently = true;
      player.socketId = null;
      player.speaking = false;

      if (
        this.gameState.phase === 'PLAYING' &&
        this.gameState.turn !== null &&
        player.seatIndex === this.gameState.turn.activeSeat
      ) {
        this.scheduleTurnOrBot();
      }
    }

    if (playerId === this.hostPlayerId) {
      for (const candidate of this.players.values()) {
        if (candidate.connected) {
          this.hostPlayerId = candidate.playerId;
          break;
        }
      }
    }

    this.broadcastRoomState();
  }

  public updatePose(playerId: string, pose: PlayerPosePacket): void {
    const player = this.players.get(playerId);
    if (!player) return;

    player.yaw = pose.yaw;
    player.pitch = clamp(pose.pitch, -1.45, 1.45);

    if (player.isPhysicallySeated && player.seatIndex !== null) {
      // Oturan oyuncu pozisyon ışınlayamaz; koltuk koordinatına kilitli kalır
      const spec = OKEY_SEATS[player.seatIndex]!;
      player.position = [spec.chairPosition[0], 0.5, spec.chairPosition[2]];
      player.actionState = 'sitting';
    } else if (player.tavlaSeat !== null) {
      const tSpec = TAVLA_SEATS[player.tavlaSeat]!;
      player.position = [tSpec.chairPosition[0], 0.5, tSpec.chairPosition[2]];
      player.actionState = 'sitting';
    } else {
      player.position = [
        clamp(pose.position[0], -5.85, 5.85),
        clamp(pose.position[1], 0, 3.4),
        clamp(pose.position[2], -4.85, 5.2),
      ];
      player.actionState =
        pose.actionState === 'sitting'
          ? player.heldItem
            ? 'holding_item'
            : 'idle'
          : pose.actionState;
    }
    player.poseDirty = true;
  }

  public sit(playerId: string, seatIndex: PlayerSeatIndex): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const owner = this.seatOwners[seatIndex];
    if (owner !== null && owner !== playerId) {
      return { ok: false, error: 'Bu sandalye başka bir oyuncu tarafından tutuluyor.' };
    }

    const matchRunning = this.gameState !== null && this.gameState.phase !== 'LOBBY';
    if (matchRunning && player.seatIndex !== null && player.seatIndex !== seatIndex) {
      return { ok: false, error: 'Aktif maçta başka bir sandalyeye oturamazsınız.' };
    }
    if (matchRunning && player.seatIndex === null) {
      return { ok: false, error: 'Maç başladıktan sonra boş koltuğa geçilemez.' };
    }

    if (!matchRunning && player.seatIndex !== null && player.seatIndex !== seatIndex) {
      this.seatOwners[player.seatIndex] = null;
    }

    this.seatOwners[seatIndex] = playerId;
    player.seatIndex = seatIndex;
    player.isPhysicallySeated = true;
    player.posture = 'SEATED';
    player.actionState = 'sitting';

    const spec = OKEY_SEATS[seatIndex]!;
    player.position = [spec.chairPosition[0], 0.5, spec.chairPosition[2]];
    player.yaw = spec.chairRotationY;
    player.poseDirty = true;

    this.broadcastRoomState();

    // 4 gerçek oyuncu sandalyelere oturduysa maçı otomatik başlat
    const allHumanSeated = ([0, 1, 2, 3] as PlayerSeatIndex[]).every(
      (s) => this.seatOwners[s] !== null
    );
    if (allHumanSeated && !matchRunning) {
      this.startMatchInternal();
    }

    return { ok: true };
  }

  public stand(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const matchRunning = this.gameState !== null && this.gameState.phase !== 'LOBBY';
    const prevSeat = player.seatIndex;

    player.isPhysicallySeated = false;
    player.posture = 'STANDING';
    player.actionState = player.heldItem ? 'holding_item' : 'idle';

    if (prevSeat !== null) {
      const spec = OKEY_SEATS[prevSeat]!;
      player.position = [spec.standUpPosition[0], 0, spec.standUpPosition[2]];
      player.yaw = spec.standUpYaw;
      player.poseDirty = true;

      // Maç başlamadıysa koltuğu boşa çıkar; başladıysa koltuk sahipliğini koru!
      if (!matchRunning) {
        this.seatOwners[prevSeat] = null;
        player.seatIndex = null;
      }
    }

    this.broadcastRoomState();
    return { ok: true };
  }

  public toggleDoor(requesterId?: string): BasicAck {
    if (requesterId) {
      const player = this.players.get(requesterId);
      if (player) {
        const now = Date.now();
        if (now - player.lastDoorAtMs < 250) {
          return { ok: false, error: 'Kapıyı biraz yavaş açıp kapatın.' };
        }
        player.lastDoorAtMs = now;
      }
    }
    this.doorOpen = !this.doorOpen;
    this.broadcastRoomState();
    return { ok: true };
  }

  // =========================================================================
  // FAZ 5: ELDE TAŞIMA, ÇAY DEMLEME/DOLDURMA/İÇME/İKRAM & SOSYAL ETKİLEŞİM
  // =========================================================================

  private getSlotSpec(slotId: string | null | undefined): SurfaceSlotSpec | undefined {
    if (!slotId) return undefined;
    return SURFACE_SLOTS.find((s) => s.id === slotId);
  }

  private isSlotOccupied(slotId: string): boolean {
    if (this.props.tray.location === 'surface' && this.props.tray.surfaceSlotId === slotId) {
      return true;
    }
    return this.props.glasses.some(
      (g) => (g.location === 'counter' || g.location === 'surface') && g.surfaceSlotId === slotId
    );
  }

  private getTeapotWorldPosition(): [number, number, number] {
    const t = this.props.teapot;
    if (t.location === 'stove') {
      return [...TEA_STATIONS.stoveBurnerPos];
    }
    if (t.location === 'held' && t.holderId) {
      const holder = this.players.get(t.holderId);
      if (holder) {
        return [holder.position[0], holder.position[1] + 1.15, holder.position[2]];
      }
    }
    return [...TEA_STATIONS.counterTeapotPos];
  }

  private getTrayWorldPosition(): [number, number, number] {
    const tr = this.props.tray;
    if (tr.location === 'held' && tr.holderId) {
      const holder = this.players.get(tr.holderId);
      if (holder) {
        return [holder.position[0], holder.position[1] + 1.15, holder.position[2]];
      }
    }
    if (tr.location === 'surface' && tr.surfaceSlotId) {
      const slot = this.getSlotSpec(tr.surfaceSlotId);
      if (slot) return [...slot.position];
    }
    return [...TEA_STATIONS.counterTrayPos];
  }

  private getGlassWorldPosition(glass: TeaCupState): [number, number, number] {
    if (glass.location === 'held' && glass.holderId) {
      const holder = this.players.get(glass.holderId);
      if (holder) {
        return [holder.position[0], holder.position[1] + 1.15, holder.position[2]];
      }
    }
    if (glass.surfaceSlotId) {
      const slot = this.getSlotSpec(glass.surfaceSlotId);
      if (slot) return [...slot.position];
    }
    return [...SURFACE_SLOTS[0]!.position];
  }

  private findFreeSlotNear(
    origin: readonly [number, number, number],
    maxDist: number,
    filterSurface?: 'counter' | 'non_counter'
  ): SurfaceSlotSpec | null {
    let best: SurfaceSlotSpec | null = null;
    let bestDist = Infinity;

    for (const slot of SURFACE_SLOTS) {
      if (this.isSlotOccupied(slot.id)) continue;
      if (filterSurface === 'counter' && slot.surface !== 'counter') continue;
      if (filterSurface === 'non_counter' && slot.surface === 'counter') continue;
      const d = distXZ(origin, slot.position);
      if (d <= maxDist && d < bestDist) {
        bestDist = d;
        best = slot;
      }
    }
    return best;
  }

  private releaseHeldItemSafe(player: RoomPlayerRecord): void {
    const held = player.heldItem;
    if (!held) return;

    if (held.kind === 'teapot' && this.props.teapot.holderId === player.playerId) {
      this.props.teapot.location = 'counter';
      this.props.teapot.holderId = null;
      this.props.teapot.pouringUntilMs = null;
    } else if (held.kind === 'tea_tray' && this.props.tray.holderId === player.playerId) {
      this.props.tray.location = 'counter';
      this.props.tray.holderId = null;
      this.props.tray.surfaceSlotId = null;
    } else if (held.kind === 'tea_glass') {
      const glass = this.props.glasses.find(
        (g) => g.id === held.id && g.holderId === player.playerId
      );
      if (glass) {
        const freeSlot =
          this.findFreeSlotNear(TEA_STATIONS.counterTeapotPos, 20, 'counter') ??
          this.findFreeSlotNear(player.position, 20);
        glass.holderId = null;
        glass.surfaceSlotId = freeSlot?.id ?? 'counter_glass_0';
        glass.location = freeSlot?.surface === 'counter' ? 'counter' : 'surface';
      }
    } else if (held.kind === 'tespih' && this.env.tespihHolderId === player.playerId) {
      this.env.tespihHolderId = null;
      this.broadcastEnvState();
    } else if (held.kind === 'newspaper' && this.env.newspaperHolderId === player.playerId) {
      this.env.newspaperHolderId = null;
      this.broadcastEnvState();
    }

    player.heldItem = null;
    this.broadcastPropsState();
  }

  public pickupProp(playerId: string, kind: HeldItemKind, id: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (player.heldItem !== null) {
      return { ok: false, error: 'Elinizde zaten bir nesne var. Önce [G] veya [Q] ile bırakın.' };
    }

    if (kind === 'teapot') {
      if (id !== this.props.teapot.id) return { ok: false, error: 'Çaydanlık bulunamadı.' };
      if (this.props.teapot.location === 'held' && this.props.teapot.holderId !== null) {
        return { ok: false, error: 'Çaydanlık şu an başka bir oyuncunun elinde.' };
      }
      const pos = this.getTeapotWorldPosition();
      if (distXZ(player.position, pos) > 3.4) {
        return { ok: false, error: 'Çaydanlığa biraz daha yaklaşın.' };
      }
      this.props.teapot.location = 'held';
      this.props.teapot.holderId = playerId;
      player.heldItem = { kind: 'teapot', id: this.props.teapot.id };
    } else if (kind === 'tea_tray') {
      if (id !== this.props.tray.id) return { ok: false, error: 'Tepsi bulunamadı.' };
      if (this.props.tray.location === 'held' && this.props.tray.holderId !== null) {
        return { ok: false, error: 'Tepsi şu an başka bir oyuncunun elinde.' };
      }
      const pos = this.getTrayWorldPosition();
      if (distXZ(player.position, pos) > 3.4) {
        return { ok: false, error: 'Tepsiye biraz daha yaklaşın.' };
      }
      this.props.tray.location = 'held';
      this.props.tray.holderId = playerId;
      this.props.tray.surfaceSlotId = null;
      player.heldItem = { kind: 'tea_tray', id: this.props.tray.id };
    } else if (kind === 'firewood') {
      if (distXZ(player.position, CAFE_PROPS.firewoodBucket) > 3.6) {
        return { ok: false, error: 'Odun kovasına biraz daha yaklaşın.' };
      }
      player.heldItem = { kind: 'firewood', id: 'firewood_log' };
    } else if (kind === 'tespih') {
      if (this.env.tespihHolderId !== null && this.env.tespihHolderId !== playerId) {
        return { ok: false, error: 'Tespih şu an başka bir oyuncunun elinde.' };
      }
      if (distXZ(player.position, CAFE_PROPS.zigonSehpa) > 3.6) {
        return { ok: false, error: 'Tespihe biraz daha yaklaşın.' };
      }
      this.env.tespihHolderId = playerId;
      player.heldItem = { kind: 'tespih', id: 'main_tespih' };
      this.broadcastEnvState();
    } else if (kind === 'newspaper') {
      if (this.env.newspaperHolderId !== null && this.env.newspaperHolderId !== playerId) {
        return { ok: false, error: 'Gazete şu an başka bir oyuncunun elinde.' };
      }
      if (distXZ(player.position, CAFE_PROPS.zigonSehpa) > 3.6) {
        return { ok: false, error: 'Gazeteye biraz daha yaklaşın.' };
      }
      this.env.newspaperHolderId = playerId;
      player.heldItem = { kind: 'newspaper', id: 'main_newspaper' };
      this.broadcastEnvState();
    } else {
      const glass = this.props.glasses.find((g) => g.id === id);
      if (!glass) return { ok: false, error: 'Bardak bulunamadı.' };
      if (glass.location === 'held' && glass.holderId !== null) {
        return { ok: false, error: 'Bu bardak başka bir oyuncunun elinde.' };
      }
      const pos = this.getGlassWorldPosition(glass);
      if (distXZ(player.position, pos) > 3.4) {
        return { ok: false, error: 'Bardağa biraz daha yaklaşın.' };
      }
      glass.location = 'held';
      glass.holderId = playerId;
      glass.surfaceSlotId = null;
      player.heldItem = { kind: 'tea_glass', id: glass.id };
    }

    if (!player.isPhysicallySeated) {
      player.actionState = 'holding_item';
      player.poseDirty = true;
    }

    this.broadcastPropsState();
    this.broadcastRoomState();
    return { ok: true };
  }

  public placeProp(
    playerId: string,
    targetSurface: 'stove' | 'counter' | 'surface',
    slotId?: string
  ): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (!player.heldItem) return { ok: false, error: 'Elinizde bırakılacak bir nesne yok.' };

    const held = player.heldItem;
    const maxDrop = SOCIAL_CONSTANTS.dropMaxDistance + 0.8;

    if (held.kind === 'firewood') {
      if (targetSurface === 'stove' || distXZ(player.position, CAFE_PROPS.woodStove) <= maxDrop) {
        return this.addFirewoodToStove(playerId);
      }
      player.heldItem = null;
      if (!player.isPhysicallySeated && player.actionState === 'holding_item') {
        player.actionState = 'idle';
        player.poseDirty = true;
      }
      this.broadcastRoomState();
      return { ok: true };
    }

    if (held.kind === 'tespih') {
      this.env.tespihHolderId = null;
      player.heldItem = null;
      if (!player.isPhysicallySeated && player.actionState === 'holding_item') {
        player.actionState = 'idle';
        player.poseDirty = true;
      }
      this.broadcastEnvState();
      this.broadcastRoomState();
      return { ok: true };
    }

    if (held.kind === 'newspaper') {
      this.env.newspaperHolderId = null;
      player.heldItem = null;
      if (!player.isPhysicallySeated && player.actionState === 'holding_item') {
        player.actionState = 'idle';
        player.poseDirty = true;
      }
      this.broadcastEnvState();
      this.broadcastRoomState();
      return { ok: true };
    }

    if (held.kind === 'teapot') {
      if (targetSurface === 'stove') {
        if (distXZ(player.position, TEA_STATIONS.stoveBurnerPos) > maxDrop) {
          return { ok: false, error: 'Odun sobasına biraz daha yaklaşın.' };
        }
        this.props.teapot.location = 'stove';
        this.props.teapot.holderId = null;
        this.props.teapot.brewStatus = computeBrewStatus(
          'stove',
          this.props.teapot.brewProgress,
          this.props.teapot.waterLevel,
          this.props.teapot.temperature
        );
      } else {
        // Çaydanlık soba dışında yalnızca çay ocağı tezgâhına bırakılabilir
        const nearStove =
          targetSurface === 'surface' &&
          distXZ(player.position, TEA_STATIONS.stoveBurnerPos) <= maxDrop;
        const nearCounter = distXZ(player.position, TEA_STATIONS.counterTeapotPos) <= maxDrop;

        if (nearStove && !nearCounter) {
          this.props.teapot.location = 'stove';
          this.props.teapot.holderId = null;
          this.props.teapot.brewStatus = computeBrewStatus(
            'stove',
            this.props.teapot.brewProgress,
            this.props.teapot.waterLevel,
            this.props.teapot.temperature
          );
        } else if (nearCounter) {
          this.props.teapot.location = 'counter';
          this.props.teapot.holderId = null;
          // Su bittiyse tezgâha konduğunda otomatik taze su doldur
          if (this.props.teapot.waterLevel < 15) {
            this.props.teapot.waterLevel = 100;
            this.props.teapot.brewProgress = 0;
            this.props.teapot.temperature = 24;
            this.props.teapot.isBrewed = false;
            this.props.teapot.brewStatus = 'cold';
          }
        } else {
          return {
            ok: false,
            error: 'Çaydanlığı odun sobasına veya çay ocağı tezgâhına bırakabilirsiniz.',
          };
        }
      }
    } else if (held.kind === 'tea_tray') {
      if (targetSurface === 'counter') {
        if (distXZ(player.position, TEA_STATIONS.counterTrayPos) > maxDrop) {
          return { ok: false, error: 'Çay tezgâhına biraz daha yaklaşın.' };
        }
        this.props.tray.location = 'counter';
        this.props.tray.holderId = null;
        this.props.tray.surfaceSlotId = null;
      } else {
        let slot: SurfaceSlotSpec | null = null;
        if (slotId) {
          const requested = this.getSlotSpec(slotId);
          if (
            requested &&
            !this.isSlotOccupied(requested.id) &&
            distXZ(player.position, requested.position) <= maxDrop
          ) {
            slot = requested;
          }
        }
        if (!slot) {
          if (distXZ(player.position, TEA_STATIONS.counterTrayPos) <= maxDrop) {
            this.props.tray.location = 'counter';
            this.props.tray.holderId = null;
            this.props.tray.surfaceSlotId = null;
          } else {
            slot = this.findFreeSlotNear(player.position, maxDrop);
            if (!slot) {
              return { ok: false, error: 'Tepsiyi bırakabileceğiniz uygun bir masa/tezgâh yok.' };
            }
          }
        }
        if (slot) {
          this.props.tray.location = slot.surface === 'counter' ? 'counter' : 'surface';
          this.props.tray.holderId = null;
          this.props.tray.surfaceSlotId = slot.surface === 'counter' ? null : slot.id;
        }
      }
    } else {
      const glass = this.props.glasses.find((g) => g.id === held.id);
      if (!glass) {
        player.heldItem = null;
        this.broadcastRoomState();
        return { ok: false, error: 'Bardak bulunamadı.' };
      }

      let chosen: SurfaceSlotSpec | null = null;
      if (slotId) {
        const requested = this.getSlotSpec(slotId);
        if (
          requested &&
          !this.isSlotOccupied(requested.id) &&
          distXZ(player.position, requested.position) <= maxDrop
        ) {
          chosen = requested;
        }
      }
      if (!chosen) {
        chosen = this.findFreeSlotNear(
          player.position,
          maxDrop,
          targetSurface === 'counter' ? 'counter' : undefined
        );
      }
      if (!chosen) {
        return {
          ok: false,
          error: 'Bardağı bırakmak için bir masaya veya çay tezgâhına yaklaşın.',
        };
      }
      glass.holderId = null;
      glass.surfaceSlotId = chosen.id;
      glass.location = chosen.surface === 'counter' ? 'counter' : 'surface';
    }

    player.heldItem = null;
    if (!player.isPhysicallySeated && player.actionState === 'holding_item') {
      player.actionState = 'idle';
      player.poseDirty = true;
    }

    this.broadcastPropsState();
    this.broadcastRoomState();
    return { ok: true };
  }

  public pourTea(playerId: string, glassId?: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const teapot = this.props.teapot;
    if (!teapot.isBrewed || teapot.brewStatus !== 'brewed') {
      return {
        ok: false,
        error:
          teapot.location === 'stove'
            ? `Çay henüz demlenmedi (%${Math.round(teapot.brewProgress)}).`
            : 'Çay henüz demlenmedi! Önce çaydanlığı odun sobasına koyun.',
      };
    }
    if (teapot.waterLevel < 15) {
      return { ok: false, error: 'Çaydanlıkta su bitti — tezgâha bırakıp tazeleyin.' };
    }
    if (teapot.pouringUntilMs !== null && Date.now() < teapot.pouringUntilMs) {
      return { ok: false, error: 'Şu an zaten çay dolduruluyor.' };
    }

    let targetGlass: TeaCupState | undefined;

    if (player.heldItem?.kind === 'tea_glass') {
      // Akış A: Oyuncu elinde bardakla demlenmiş çaydanlığa yaklaştı
      if (teapot.location === 'held' && teapot.holderId !== playerId) {
        return { ok: false, error: 'Çaydanlık başka bir oyuncunun elinde.' };
      }
      const potPos = this.getTeapotWorldPosition();
      if (distXZ(player.position, potPos) > 3.2) {
        return { ok: false, error: 'Çay doldurmak için çaydanlığa yaklaşın.' };
      }
      targetGlass = this.props.glasses.find((g) => g.id === player.heldItem?.id);
    } else if (player.heldItem?.kind === 'teapot') {
      // Akış B: Oyuncu elinde demlenmiş çaydanlıkla masa/tezgâhtaki bardağa dolduruyor
      targetGlass = glassId
        ? this.props.glasses.find((g) => g.id === glassId && g.location !== 'held')
        : this.props.glasses.find(
            (g) => g.location !== 'held' && g.fillLevel < 0.99 && distXZ(player.position, this.getGlassWorldPosition(g)) <= 3.2
          );
      if (!targetGlass) {
        return { ok: false, error: 'Yakında doldurulacak boş bir çay bardağı yok.' };
      }
      if (distXZ(player.position, this.getGlassWorldPosition(targetGlass)) > 3.2) {
        return { ok: false, error: 'Bardağa biraz daha yaklaşın.' };
      }
    } else {
      return {
        ok: false,
        error: 'Çay doldurmak için elinize bir çay bardağı veya demlenmiş çaydanlığı alın.',
      };
    }

    if (!targetGlass) return { ok: false, error: 'Hedef çay bardağı bulunamadı.' };
    if (targetGlass.fillLevel >= 0.99) {
      return { ok: false, error: 'Bu bardak zaten ağzına kadar dolu!' };
    }

    targetGlass.fillLevel = 1;
    targetGlass.beverage = 'tea';
    targetGlass.temperature = Math.max(45, teapot.temperature - 5);
    teapot.waterLevel = Math.max(0, teapot.waterLevel - 20);
    teapot.pouringUntilMs = Date.now() + SOCIAL_CONSTANTS.pourDurationMs;

    if (teapot.waterLevel < 15) {
      teapot.isBrewed = false;
      teapot.brewProgress = 0;
      teapot.brewStatus = 'cold';
    }

    const pos = this.getGlassWorldPosition(targetGlass);
    this.io.to(this.roomCode).emit('tea:poured', {
      actorId: playerId,
      glassId: targetGlass.id,
      position: pos,
      durationMs: SOCIAL_CONSTANTS.pourDurationMs,
    });
    this.broadcastPropsState();
    return { ok: true };
  }

  public sipTea(playerId: string, glassId?: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    let glass: TeaCupState | undefined;
    if (player.heldItem?.kind === 'tea_glass') {
      glass = this.props.glasses.find((g) => g.id === player.heldItem?.id);
    } else if (glassId) {
      const candidate = this.props.glasses.find((g) => g.id === glassId);
      if (candidate && candidate.location !== 'held') {
        const gPos = this.getGlassWorldPosition(candidate);
        if (distXZ(player.position, gPos) <= 2.4) {
          glass = candidate;
        }
      }
    } else if (player.isPhysicallySeated && player.seatIndex !== null) {
      const coasterId = `okey_coaster_${player.seatIndex}`;
      glass = this.props.glasses.find(
        (g) => g.location === 'surface' && g.surfaceSlotId === coasterId
      );
    }

    if (!glass) {
      return { ok: false, error: 'Yudumlamak için elinizde veya önünüzde bir çay bardağı olmalı.' };
    }
    if (glass.fillLevel <= 0.01) {
      return { ok: false, error: 'Bardakta çay kalmadı!' };
    }

    glass.fillLevel = Math.max(0, Number((glass.fillLevel - 0.25).toFixed(2)));
    const pos = this.getGlassWorldPosition(glass);

    this.io.to(this.roomCode).emit('tea:sipped', {
      actorId: playerId,
      actorName: player.displayName,
      glassId: glass.id,
      fillLevel: glass.fillLevel,
      position: pos,
    });
    this.broadcastPropsState();
    return { ok: true };
  }

  public offerTea(playerId: string, targetPlayerId: string): BasicAck {
    const offerer = this.players.get(playerId);
    const target = this.players.get(targetPlayerId);
    if (!offerer) return { ok: false, error: 'Oyuncu odada değil.' };
    if (!target || !target.connected) return { ok: false, error: 'Hedef oyuncu bulunamadı.' };
    if (playerId === targetPlayerId) return { ok: false, error: 'Kendinize çay ikram edemezsiniz.' };

    if (offerer.heldItem?.kind !== 'tea_glass') {
      return { ok: false, error: 'İkram etmek için elinizde dolu bir çay bardağı olmalı.' };
    }
    const glass = this.props.glasses.find((g) => g.id === offerer.heldItem?.id);
    if (!glass || glass.fillLevel <= 0.05) {
      return { ok: false, error: 'Boş bardak ikram edilmez, önce çay doldurun!' };
    }

    if (distXZ(offerer.position, target.position) > SOCIAL_CONSTANTS.offerMaxDistance + 0.7) {
      return { ok: false, error: 'Çay ikram etmek için oyuncuya biraz daha yaklaşın.' };
    }

    // Hedef masada oturuyorsa öncelikle kendi bardak altlığına koy
    let placedOnCoaster = false;
    if (target.isPhysicallySeated && target.seatIndex !== null) {
      const coasterId = `okey_coaster_${target.seatIndex}`;
      if (!this.isSlotOccupied(coasterId)) {
        glass.location = 'surface';
        glass.holderId = null;
        glass.surfaceSlotId = coasterId;
        placedOnCoaster = true;
      }
    }

    if (!placedOnCoaster) {
      if (target.heldItem === null) {
        glass.location = 'held';
        glass.holderId = target.playerId;
        glass.surfaceSlotId = null;
        target.heldItem = { kind: 'tea_glass', id: glass.id };
        if (!target.isPhysicallySeated) {
          target.actionState = 'holding_item';
          target.poseDirty = true;
        }
      } else {
        const nearbySlot = this.findFreeSlotNear(target.position, 2.2);
        if (!nearbySlot) {
          return { ok: false, error: `${target.displayName} oyuncusunun eli dolu!` };
        }
        glass.location = nearbySlot.surface === 'counter' ? 'counter' : 'surface';
        glass.holderId = null;
        glass.surfaceSlotId = nearbySlot.id;
      }
    }

    offerer.heldItem = null;
    if (!offerer.isPhysicallySeated && offerer.actionState === 'holding_item') {
      offerer.actionState = 'idle';
      offerer.poseDirty = true;
    }

    const pos = this.getGlassWorldPosition(glass);
    this.io.to(this.roomCode).emit('tea:offered', {
      fromPlayerId: offerer.playerId,
      fromName: offerer.displayName,
      toPlayerId: target.playerId,
      toName: target.displayName,
      glassId: glass.id,
      position: pos,
    });
    this.broadcastPropsState();
    this.broadcastRoomState();
    return { ok: true };
  }

  public slapPlayer(attackerId: string, targetPlayerId: string): BasicAck {
    const attacker = this.players.get(attackerId);
    const target = this.players.get(targetPlayerId);
    if (!attacker) return { ok: false, error: 'Oyuncu odada değil.' };
    if (!target || !target.connected) return { ok: false, error: 'Hedef oyuncu bulunamadı.' };
    if (attackerId === targetPlayerId) return { ok: false, error: 'Kendinize şaplak atamazsınız.' };

    const now = Date.now();
    const elapsed = now - attacker.lastSlapAtMs;
    if (elapsed < this.timing.slapCooldownMs) {
      const waitSec = Math.ceil((this.timing.slapCooldownMs - elapsed) / 1000);
      return { ok: false, error: `Biraz sakin ol! (${waitSec} sn bekle)` };
    }

    const dist = distXZ(attacker.position, target.position);
    if (dist > SOCIAL_CONSTANTS.slapMaxDistance + 0.45) {
      return { ok: false, error: 'Şaplak atmak için oyuncuya daha çok yaklaşmalısın (<= 1.8m).' };
    }

    attacker.lastSlapAtMs = now;
    const hitPos: [number, number, number] = [
      (attacker.position[0] + target.position[0]) * 0.5,
      target.position[1] + (target.isPhysicallySeated ? 1.05 : 1.5),
      (attacker.position[2] + target.position[2]) * 0.5,
    ];

    this.io.to(this.roomCode).emit('social:slapped', {
      attackerId: attacker.playerId,
      attackerName: attacker.displayName,
      targetId: target.playerId,
      targetName: target.displayName,
      position: hitPos,
      timestampMs: now,
    });
    return { ok: true };
  }

  public wave(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const now = Date.now();
    if (now - player.lastWaveAtMs < 500) {
      return { ok: false, error: 'Biraz yavaş ol!' };
    }
    player.lastWaveAtMs = now;

    this.io.to(this.roomCode).emit('social:emoted', {
      playerId: player.playerId,
      displayName: player.displayName,
      kind: 'wave',
      text: 'Selamünaleyküm! 👋',
      position: [player.position[0], player.position[1] + 1.5, player.position[2]],
      timestampMs: now,
    });
    return { ok: true };
  }

  public sendQuickEmote(playerId: string, emoteId: QuickEmoteId): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const now = Date.now();
    if (now - player.lastEmoteAtMs < 500) {
      return { ok: false, error: 'Biraz yavaş ol!' };
    }
    player.lastEmoteAtMs = now;

    const text = SOCIAL_CONSTANTS.quickEmotes[emoteId];
    if (!text) return { ok: false, error: 'Geçersiz reaksiyon.' };

    this.io.to(this.roomCode).emit('social:emoted', {
      playerId: player.playerId,
      displayName: player.displayName,
      kind: 'quick',
      emoteId,
      text,
      position: [player.position[0], player.position[1] + 1.5, player.position[2]],
      timestampMs: now,
    });
    return { ok: true };
  }

  /**
   * Gezen Çaycı Hüseyin Usta üzerinden sıcak içecek siparişi (Çay, Portakal/Kivi/Muz Oralet, Kuşburnu, Ihlamur).
   */
  public orderBeverage(playerId: string, beverage: BeverageType): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const meta = BEVERAGE_CATALOG[beverage];
    if (!meta) return { ok: false, error: 'Geçersiz içecek seçimi.' };

    let targetGlass: TeaCupState | undefined;
    let targetSlotId: string | null = null;

    if (player.isPhysicallySeated && player.seatIndex !== null) {
      targetSlotId = `okey_coaster_${player.seatIndex}`;
      targetGlass = this.props.glasses.find(
        (g) => g.location === 'surface' && g.surfaceSlotId === targetSlotId
      );
    } else if (player.tavlaSeat !== null) {
      targetSlotId = 'side_north_0';
      targetGlass = this.props.glasses.find(
        (g) => g.location === 'surface' && g.surfaceSlotId === targetSlotId
      );
    } else if (player.heldItem?.kind === 'tea_glass') {
      targetGlass = this.props.glasses.find((g) => g.id === player.heldItem?.id);
    }

    if (!targetGlass) {
      targetGlass =
        this.props.glasses.find((g) => g.location !== 'held' && g.fillLevel <= 0.05) ??
        this.props.glasses.find((g) => g.location === 'counter') ??
        this.props.glasses.find((g) => g.location !== 'held');
    }

    if (!targetGlass) {
      return { ok: false, error: 'Şu an boş bardak kalmadı — lütfen bir bardağı bırakın.' };
    }

    targetGlass.beverage = beverage;
    targetGlass.fillLevel = 1;
    targetGlass.temperature = 92;

    if (targetSlotId) {
      // Eski konumunu hedef bardak altlığına taşı
      targetGlass.location = 'surface';
      targetGlass.holderId = null;
      targetGlass.surfaceSlotId = targetSlotId;
    } else if (player.heldItem === null) {
      targetGlass.location = 'held';
      targetGlass.holderId = player.playerId;
      targetGlass.surfaceSlotId = null;
      player.heldItem = { kind: 'tea_glass', id: targetGlass.id };
      if (!player.isPhysicallySeated && player.tavlaSeat === null) {
        player.actionState = 'holding_item';
        player.poseDirty = true;
      }
    } else if (targetGlass.location !== 'held') {
      const slot = this.findFreeSlotNear(player.position, 20);
      if (slot) {
        targetGlass.location = slot.surface === 'counter' ? 'counter' : 'surface';
        targetGlass.surfaceSlotId = slot.id;
      }
    }

    const pos = this.getGlassWorldPosition(targetGlass);
    this.io.to(this.roomCode).emit('tea:waiter_served', {
      targetPlayerId: player.playerId,
      targetName: player.displayName,
      beverage,
      glassId: targetGlass.id,
      position: pos,
    });
    this.io.to(this.roomCode).emit('chat:message', {
      id: `waiter_${crypto.randomUUID().slice(0, 8)}`,
      senderId: 'npc_waiter',
      senderName: 'Çaycı Hüseyin Usta',
      text: `${meta.emoji} Buyur ${player.displayName} abim, sıcacık ${meta.label} geldi! Afiyet olsun.`,
      kind: 'waiter',
      timestampMs: Date.now(),
    });
    this.broadcastPropsState();
    this.broadcastRoomState();
    return { ok: true };
  }

  /**
   * Oda içi canlı sohbet mesajı yayını (spam önlemeli).
   */
  public sendChatMessage(playerId: string, text: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const clean = text.trim();
    if (!clean) return { ok: false, error: 'Boş mesaj gönderilemez.' };

    const now = Date.now();
    if (now - player.lastChatAtMs < 600) {
      return { ok: false, error: 'Çok hızlı mesaj gönderiyorsunuz.' };
    }
    player.lastChatAtMs = now;

    this.io.to(this.roomCode).emit('chat:message', {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      senderId: player.playerId,
      senderName: player.displayName,
      text: clean,
      kind: 'player',
      timestampMs: now,
    });
    return { ok: true };
  }

  // === BÖLÜM B: ÇAY OCAĞI ORALET/KAHVE, IŞIK/VANTİLATÖR, TV, SOBA/KESTANE & TESPİH ===

  public prepareBeverageAtCounter(playerId: string, beverage: BeverageType): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (!BEVERAGE_CATALOG[beverage]) return { ok: false, error: 'Geçersiz içecek.' };

    if (distXZ(player.position, CAFE_PROPS.teaCounter) > 3.8) {
      return { ok: false, error: 'Hazırlamak için çay ocağı tezgâhına yaklaşın.' };
    }

    let targetGlass: TeaCupState | undefined;
    if (player.heldItem?.kind === 'tea_glass') {
      targetGlass = this.props.glasses.find((g) => g.id === player.heldItem?.id);
    } else if (player.heldItem === null) {
      targetGlass =
        this.props.glasses.find((g) => g.location === 'counter' && g.fillLevel <= 0.05) ??
        this.props.glasses.find((g) => g.location === 'counter') ??
        this.props.glasses.find((g) => g.location !== 'held');
      if (targetGlass) {
        targetGlass.location = 'held';
        targetGlass.holderId = playerId;
        targetGlass.surfaceSlotId = null;
        player.heldItem = { kind: 'tea_glass', id: targetGlass.id };
        if (!player.isPhysicallySeated) {
          player.actionState = 'holding_item';
          player.poseDirty = true;
        }
      }
    } else {
      return {
        ok: false,
        error: 'Elinizde başka bir nesne varken yeni içecek alamazsınız.',
      };
    }

    if (!targetGlass) {
      return { ok: false, error: 'Tezgâhta boş bardak/fincan kalmadı.' };
    }

    targetGlass.beverage = beverage;
    targetGlass.fillLevel = 1;
    targetGlass.temperature = 88;

    this.io.to(this.roomCode).emit('tea:poured', {
      actorId: player.playerId,
      glassId: targetGlass.id,
      position: this.getGlassWorldPosition(targetGlass),
      durationMs: SOCIAL_CONSTANTS.pourDurationMs,
    });
    this.broadcastPropsState();
    this.broadcastRoomState();
    return { ok: true };
  }

  public toggleLights(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    this.env.lightsOn = !this.env.lightsOn;
    this.broadcastEnvState();
    this.emitEnvEffect({
      kind: 'lights_toggled',
      actorId: player.playerId,
      actorName: player.displayName,
      position: [...CAFE_PROPS.lightSwitch],
      detail: this.env.lightsOn ? 'on' : 'off',
    });
    this.broadcastRoomState();
    return { ok: true };
  }

  public cycleFan(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    this.env.fanSpeed = this.env.fanSpeed === 0 ? 1 : this.env.fanSpeed === 1 ? 2 : 0;
    this.broadcastEnvState();
    this.emitEnvEffect({
      kind: 'fan_changed',
      actorId: player.playerId,
      actorName: player.displayName,
      position: [...CAFE_PROPS.fanSwitch],
      detail: String(this.env.fanSpeed),
    });
    this.broadcastRoomState();
    return { ok: true };
  }

  public cycleTvChannel(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const order: Array<CafeEnvironmentState['tvChannel']> = ['off', 'match', 'static', 'weather'];
    const idx = order.indexOf(this.env.tvChannel);
    this.env.tvChannel = order[(idx + 1) % order.length]!;
    this.broadcastEnvState();
    this.emitEnvEffect({
      kind: 'tv_changed',
      actorId: player.playerId,
      actorName: player.displayName,
      position: [...CAFE_PROPS.crtTv],
      detail: this.env.tvChannel,
    });
    this.broadcastRoomState();
    return { ok: true };
  }

  public slapTv(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (this.env.tvChannel === 'off') {
      return { ok: false, error: 'Televizyon kapalı — önce [E] ile aç.' };
    }

    this.env.tvHitNonce += 1;
    const fixedStatic = this.env.tvChannel === 'static';
    if (fixedStatic) {
      this.env.tvChannel = 'match';
    }
    this.broadcastEnvState();
    this.emitEnvEffect({
      kind: 'tv_slapped',
      actorId: player.playerId,
      actorName: player.displayName,
      position: [...CAFE_PROPS.crtTv],
      detail: fixedStatic ? 'fixed' : 'hit',
    });
    this.broadcastRoomState();
    return { ok: true };
  }

  public addFirewoodToStove(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (player.heldItem?.kind !== 'firewood') {
      return { ok: false, error: 'Önce sobanın yanındaki kovadan odun al.' };
    }
    if (distXZ(player.position, CAFE_PROPS.woodStove) > 3.8) {
      return { ok: false, error: 'Odun sobasına biraz daha yaklaşın.' };
    }

    const now = Date.now();
    player.heldItem = null;
    if (!player.isPhysicallySeated && player.actionState === 'holding_item') {
      player.actionState = 'idle';
      player.poseDirty = true;
    }

    this.env.stoveFireBoostUntilMs = now + this.timing.stoveFireBoostMs;
    this.env.stoveDoorOpenUntilMs = now + 1400;
    this.broadcastEnvState();
    this.emitEnvEffect({
      kind: 'firewood_added',
      actorId: player.playerId,
      actorName: player.displayName,
      position: [...CAFE_PROPS.woodStove],
    });
    this.broadcastRoomState();
    return { ok: true };
  }

  public interactChestnuts(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (distXZ(player.position, CAFE_PROPS.stoveChestnuts) > 3.8) {
      return { ok: false, error: 'Sobaya biraz daha yaklaşın.' };
    }

    const ch = this.env.chestnuts;
    if (ch.count === 0) {
      this.env.chestnuts = { count: 5, cookProgress: 0, isCooked: false };
      this.broadcastEnvState();
      this.emitEnvEffect({
        kind: 'chestnuts_placed',
        actorId: player.playerId,
        actorName: player.displayName,
        position: [...CAFE_PROPS.stoveChestnuts],
      });
      this.broadcastRoomState();
      return { ok: true };
    }

    if (!ch.isCooked) {
      return { ok: false, error: `Kestaneler pişiyor (%${Math.round(ch.cookProgress)})!` };
    }

    const remaining = Math.max(0, ch.count - 1);
    this.env.chestnuts =
      remaining === 0
        ? { count: 0, cookProgress: 0, isCooked: false }
        : { ...ch, count: remaining };
    this.broadcastEnvState();
    this.emitEnvEffect({
      kind: 'chestnut_eaten',
      actorId: player.playerId,
      actorName: player.displayName,
      position: [...CAFE_PROPS.stoveChestnuts],
      detail: String(remaining),
    });
    this.broadcastRoomState();
    return { ok: true };
  }

  public clickTespih(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (player.heldItem?.kind !== 'tespih') {
      return { ok: false, error: 'Elinde tespih yok.' };
    }
    const now = Date.now();
    if (now - player.lastTespihAtMs < 160) {
      return { ok: false, error: 'Çok hızlı!' };
    }
    player.lastTespihAtMs = now;

    this.emitEnvEffect({
      kind: 'tespih_clicked',
      actorId: player.playerId,
      actorName: player.displayName,
      position: [player.position[0], player.position[1] + 1.2, player.position[2]],
    });
    return { ok: true };
  }

  // === YAN MASA: AUTHORITATIVE TÜRK TAVLASI ===

  public getTavlaPublicState(): TavlaPublicState | null {
    const whiteId = this.tavlaSeats.white;
    const blackId = this.tavlaSeats.black;
    const whiteName = whiteId ? this.players.get(whiteId)?.displayName ?? 'Beyaz' : null;
    const blackName = blackId
      ? this.players.get(blackId)?.displayName ?? 'Siyah'
      : this.tavlaState?.vsBot
        ? this.tavlaState.blackName
        : null;

    if (!this.tavlaState) {
      if (!whiteId && !blackId) return null;
      return {
        phase: 'WAITING',
        turn: 'white',
        dice: null,
        remainingDice: [],
        points: createInitialTavlaState().points,
        bar: { white: 0, black: 0 },
        borneOff: { white: 0, black: 0 },
        winner: null,
        winPoints: 0,
        score: { white: 0, black: 0 },
        whiteName: whiteName ?? 'Beyaz Bekleniyor...',
        blackName: blackName ?? 'Rakip / Bot Bekleniyor...',
        vsBot: false,
        lastLog: 'İkinci oyuncu veya "Bot ile Başla" bekleniyor...',
        seats: { ...this.tavlaSeats },
        seatNames: { white: whiteName, black: blackName },
        legalMoves: [],
      };
    }

    return {
      ...this.tavlaState,
      seats: { ...this.tavlaSeats },
      seatNames: { white: whiteName, black: blackName },
      legalMoves: getLegalTavlaMoves(this.tavlaState),
    };
  }

  private releaseTavlaSeat(player: RoomPlayerRecord): void {
    let changed = false;
    if (this.tavlaSeats.white === player.playerId) {
      this.tavlaSeats.white = null;
      changed = true;
    }
    if (this.tavlaSeats.black === player.playerId) {
      this.tavlaSeats.black = null;
      changed = true;
    }
    if (player.tavlaSeat !== null) {
      player.tavlaSeat = null;
      changed = true;
    }
    if (!this.tavlaSeats.white && !this.tavlaSeats.black) {
      if (this.tavlaBotTimer) {
        clearTimeout(this.tavlaBotTimer);
        this.tavlaBotTimer = null;
      }
      this.tavlaState = null;
    }
    if (changed) {
      this.broadcastTavlaState();
    }
  }

  public tavlaSit(playerId: string, seatIndex: 0 | 1): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };

    const color: TavlaColor = seatIndex === 0 ? 'white' : 'black';
    const currentOwner = this.tavlaSeats[color];
    if (currentOwner && currentOwner !== playerId) {
      return { ok: false, error: 'Bu tavla sandalyesi dolu.' };
    }

    if (player.isPhysicallySeated) {
      player.isPhysicallySeated = false;
      player.posture = 'STANDING';
    }

    // Diğer tavla koltuğundaysa bırak
    if (color === 'white' && this.tavlaSeats.black === playerId) {
      this.tavlaSeats.black = null;
    }
    if (color === 'black' && this.tavlaSeats.white === playerId) {
      this.tavlaSeats.white = null;
    }

    this.tavlaSeats[color] = playerId;
    player.tavlaSeat = seatIndex;
    const tSpec = TAVLA_SEATS[seatIndex]!;
    player.position = [tSpec.chairPosition[0], 0.5, tSpec.chairPosition[2]];
    player.posture = 'SEATED';
    player.actionState = 'sitting';
    player.poseDirty = true;

    // İki gerçek oyuncu oturduysa oyunu hemen başlat
    if (this.tavlaSeats.white && this.tavlaSeats.black && !this.tavlaState) {
      const wName = this.players.get(this.tavlaSeats.white)?.displayName ?? 'Beyaz';
      const bName = this.players.get(this.tavlaSeats.black)?.displayName ?? 'Siyah';
      this.tavlaState = createInitialTavlaState(wName, bName, false);
    }

    this.broadcastRoomState();
    this.broadcastTavlaState();
    return { ok: true };
  }

  public tavlaStand(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Oyuncu odada değil.' };
    if (player.tavlaSeat !== null) {
      const tSpec = TAVLA_SEATS[player.tavlaSeat]!;
      player.position = [tSpec.standUpPosition[0], 0, tSpec.standUpPosition[2]];
      player.posture = 'STANDING';
      player.actionState = player.heldItem ? 'holding_item' : 'idle';
      player.poseDirty = true;
    }
    this.releaseTavlaSeat(player);
    this.broadcastRoomState();
    return { ok: true };
  }

  public tavlaStartVsBot(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player || player.tavlaSeat === null) {
      return { ok: false, error: 'Önce tavla masasına oturmalısınız.' };
    }
    if (this.tavlaSeats.white && this.tavlaSeats.black) {
      return { ok: false, error: 'Masada zaten iki gerçek oyuncu var.' };
    }
    const isWhiteHuman = player.tavlaSeat === 0;
    this.tavlaState = createInitialTavlaState(
      isWhiteHuman ? player.displayName : 'Tavla Ustası Bot',
      isWhiteHuman ? 'Tavla Ustası Bot' : player.displayName,
      true
    );
    this.broadcastTavlaState();
    this.scheduleTavlaBotIfNeeded();
    return { ok: true };
  }

  public tavlaRollDice(playerId: string): BasicAck {
    if (!this.tavlaState || this.tavlaState.phase !== 'ROLLING') {
      return { ok: false, error: 'Şu an zar atılamaz.' };
    }
    const expectedId = this.tavlaSeats[this.tavlaState.turn];
    if (expectedId !== playerId) {
      return { ok: false, error: 'Zar sırası sizde değil.' };
    }

    const pos: [number, number, number] = [TAVLA_TABLE_POS[0], 0.85, TAVLA_TABLE_POS[2]];
    this.tavlaState = rollTavlaDice(this.tavlaState);
    this.io.to(this.roomCode).emit('chat:message', {
      id: `tavla_${crypto.randomUUID().slice(0, 8)}`,
      senderId: 'system',
      senderName: 'Tavla Masası',
      text: `🎲 ${this.tavlaState.lastLog}`,
      kind: 'system',
      timestampMs: pos ? Date.now() : Date.now(),
    });
    this.broadcastTavlaState();
    this.scheduleTavlaBotIfNeeded();
    return { ok: true };
  }

  public tavlaMove(playerId: string, move: TavlaMove): BasicAck {
    if (!this.tavlaState || this.tavlaState.phase !== 'MOVING') {
      return { ok: false, error: 'Önce zar atmalısınız.' };
    }
    const expectedId = this.tavlaSeats[this.tavlaState.turn];
    if (expectedId !== playerId) {
      return { ok: false, error: 'Hamle sırası sizde değil.' };
    }

    const res = applyTavlaMove(this.tavlaState, move);
    if (!res.ok) return { ok: false, error: res.error };

    this.tavlaState = res.state;
    this.broadcastTavlaState();
    this.scheduleTavlaBotIfNeeded();
    return { ok: true };
  }

  public tavlaNewGame(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player || player.tavlaSeat === null) {
      return { ok: false, error: 'Önce tavla masasına oturmalısınız.' };
    }
    const prevScore = this.tavlaState?.score ?? { white: 0, black: 0 };
    const bothHumans = Boolean(this.tavlaSeats.white && this.tavlaSeats.black);
    const wName = this.tavlaSeats.white
      ? this.players.get(this.tavlaSeats.white)?.displayName ?? 'Beyaz'
      : 'Tavla Ustası Bot';
    const bName = this.tavlaSeats.black
      ? this.players.get(this.tavlaSeats.black)?.displayName ?? 'Siyah'
      : 'Tavla Ustası Bot';

    this.tavlaState = createInitialTavlaState(wName, bName, !bothHumans, prevScore);
    this.broadcastTavlaState();
    this.scheduleTavlaBotIfNeeded();
    return { ok: true };
  }

  private scheduleTavlaBotIfNeeded(): void {
    if (this.tavlaBotTimer) {
      clearTimeout(this.tavlaBotTimer);
      this.tavlaBotTimer = null;
    }
    if (this.destroyed || !this.tavlaState || !this.tavlaState.vsBot) return;
    if (this.tavlaState.phase === 'GAME_END' || this.tavlaState.phase === 'WAITING') return;

    const currentSeatOwner = this.tavlaSeats[this.tavlaState.turn];
    if (currentSeatOwner !== null) return; // Sıra insanda

    this.tavlaBotTimer = setTimeout(() => {
      this.tavlaBotTimer = null;
      if (this.destroyed || !this.tavlaState || !this.tavlaState.vsBot) return;
      if (this.tavlaSeats[this.tavlaState.turn] !== null) return;

      if (this.tavlaState.phase === 'ROLLING') {
        this.tavlaState = rollTavlaDice(this.tavlaState);
        this.broadcastTavlaState();
        this.scheduleTavlaBotIfNeeded();
        return;
      }

      if (this.tavlaState.phase === 'MOVING') {
        const aiMove = chooseTavlaAiMove(this.tavlaState);
        if (aiMove) {
          const res = applyTavlaMove(this.tavlaState, aiMove);
          if (res.ok) {
            this.tavlaState = res.state;
            this.broadcastTavlaState();
            this.scheduleTavlaBotIfNeeded();
          }
        }
      }
    }, this.timing.tavlaBotStepMs);
  }

  public broadcastTavlaState(): void {
    if (this.destroyed) return;
    this.io.to(this.roomCode).emit('tavla:state', this.getTavlaPublicState());
  }

  private tickTeaSimulation(): void {
    if (this.destroyed) return;
    const now = Date.now();
    const dtSec = this.timing.brewTickMs / 1000;
    const pot = this.props.teapot;
    let changed = false;

    if (pot.pouringUntilMs !== null && now >= pot.pouringUntilMs) {
      pot.pouringUntilMs = null;
      changed = true;
    }

    if (pot.location === 'stove' && pot.waterLevel >= 15) {
      const progressPerSec = 100 / Math.max(0.1, this.timing.brewDurationMs / 1000);
      const nextProgress = Math.min(100, Number((pot.brewProgress + progressPerSec * dtSec).toFixed(2)));
      const nextTemp = Math.min(99, Number((pot.temperature + 5.2 * dtSec).toFixed(1)));
      const nextBrewed = nextProgress >= 100;
      const nextStatus = computeBrewStatus('stove', nextProgress, pot.waterLevel, nextTemp);

      if (
        nextProgress !== pot.brewProgress ||
        nextTemp !== pot.temperature ||
        nextBrewed !== pot.isBrewed ||
        nextStatus !== pot.brewStatus
      ) {
        pot.brewProgress = nextProgress;
        pot.temperature = nextTemp;
        pot.isBrewed = nextBrewed;
        pot.brewStatus = nextStatus;
        changed = true;
      }
    } else if (pot.temperature > 24) {
      const nextTemp = Math.max(24, Number((pot.temperature - 0.35 * dtSec).toFixed(1)));
      const nextStatus = computeBrewStatus(pot.location, pot.brewProgress, pot.waterLevel, nextTemp);
      if (nextTemp !== pot.temperature || nextStatus !== pot.brewStatus) {
        pot.temperature = nextTemp;
        pot.brewStatus = nextStatus;
        changed = true;
      }
    }

    for (const glass of this.props.glasses) {
      if (glass.fillLevel > 0 && glass.temperature > 26) {
        const nextGlassTemp = Math.max(26, Number((glass.temperature - 0.25 * dtSec).toFixed(1)));
        if (nextGlassTemp !== glass.temperature) {
          glass.temperature = nextGlassTemp;
          changed = true;
        }
      }
    }

    if (changed) {
      this.broadcastPropsState();
    }

    // Kestane pişirme & soba ateşi / kapağı süre takibi
    let envChanged = false;
    if (this.env.stoveFireBoostUntilMs !== null && now >= this.env.stoveFireBoostUntilMs) {
      this.env.stoveFireBoostUntilMs = null;
      envChanged = true;
    }
    if (this.env.stoveDoorOpenUntilMs !== null && now >= this.env.stoveDoorOpenUntilMs) {
      this.env.stoveDoorOpenUntilMs = null;
      envChanged = true;
    }
    if (this.env.chestnuts.count > 0 && !this.env.chestnuts.isCooked) {
      const ratePerSec = 100 / Math.max(0.1, this.timing.chestnutCookDurationMs / 1000);
      const nextCook = Math.min(
        100,
        Number((this.env.chestnuts.cookProgress + ratePerSec * dtSec).toFixed(2))
      );
      const cooked = nextCook >= 100;
      if (nextCook !== this.env.chestnuts.cookProgress || cooked !== this.env.chestnuts.isCooked) {
        this.env.chestnuts = {
          ...this.env.chestnuts,
          cookProgress: nextCook,
          isCooked: cooked,
        };
        envChanged = true;
      }
    }

    if (envChanged) {
      this.broadcastEnvState();
    }
  }

  public broadcastEnvState(): void {
    if (this.destroyed) return;
    this.io.to(this.roomCode).emit('env:state', this.cloneEnvState());
  }

  private emitEnvEffect(payload: EnvEffectPayload): void {
    if (this.destroyed) return;
    this.io.to(this.roomCode).emit('env:effect', payload);
  }

  public broadcastPropsState(): void {
    if (this.destroyed) return;
    this.io.to(this.roomCode).emit('props:state', this.clonePropsState());
  }

  public updateVoiceState(playerId: string, speaking: boolean, muted: boolean): void {
    const player = this.players.get(playerId);
    if (!player) return;
    player.speaking = speaking && !muted;
    player.muted = muted;

    this.io.to(this.roomCode).emit('rtc:voice_state', {
      playerId,
      speaking: player.speaking,
      muted: player.muted,
    });
  }

  public startWithBots(requesterId: string): BasicAck {
    if (requesterId !== this.hostPlayerId) {
      return { ok: false, error: 'Yalnızca oda kurucusu oyunu botlarla başlatabilir.' };
    }
    if (this.gameState && this.gameState.phase !== 'LOBBY') {
      return { ok: false, error: 'Oyun zaten devam ediyor.' };
    }

    // Oda kurucusu henüz oturmadıysa ilk boş koltuğa oturt
    const host = this.players.get(requesterId);
    if (host && host.seatIndex === null) {
      const firstEmpty = ([0, 1, 2, 3] as PlayerSeatIndex[]).find(
        (s) => this.seatOwners[s] === null
      );
      if (firstEmpty === undefined) {
        return { ok: false, error: 'Boş sandalye kalmadı.' };
      }
      this.sit(requesterId, firstEmpty);
    }

    this.startMatchInternal();
    return { ok: true };
  }

  private startMatchInternal(): void {
    this.clearGameTimers();

    // Önceki maçtan kalıcı olarak ayrılmış hayalet oyuncuları ve koltuklarını temizle
    for (const [pid, rec] of this.players.entries()) {
      if (rec.leftPermanently && !rec.connected) {
        if (rec.seatIndex !== null && this.seatOwners[rec.seatIndex] === pid) {
          this.seatOwners[rec.seatIndex] = null;
        }
        this.players.delete(pid);
      }
    }

    let botIdx = 0;
    const seeds = ([0, 1, 2, 3] as PlayerSeatIndex[]).map((seat): PlayerSeatSeed => {
      const ownerId = this.seatOwners[seat];
      const human = ownerId ? this.players.get(ownerId) : undefined;
      if (human) {
        return {
          seat,
          playerId: human.playerId,
          displayName: human.displayName,
          isBot: false,
        };
      }
      const botName = BOT_NAMES[botIdx] ?? `Bot ${botIdx + 1}`;
      botIdx += 1;
      return {
        seat,
        playerId: `bot_${seat}_${botIdx}`,
        displayName: botName,
        isBot: true,
      };
    }) as [PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed, PlayerSeatSeed];

    const initial = createInitialGameState(seeds, {
      mode: 'classic',
      totalRounds: 5,
      enableBots: true,
    });
    const started = applyAction(initial, {
      type: 'START_MATCH',
      seed: makeSeededRandom(),
      nowMs: Date.now(),
    });
    if (!started.ok) return;

    this.gameState = started.state;
    this.diceRolling = false;
    this.turnDeadlineMs = null;
    this.lastActionLog = 'El başlıyor — zar atmak için [SPACE] veya zarlara tıkla.';

    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();
  }

  public rollDice(requesterId: string): BasicAck {
    if (!this.gameState || this.gameState.phase !== 'ROLLING_DICE') {
      return { ok: false, error: 'Şu anda zar atma aşamasında değiliz.' };
    }
    if (this.diceRolling) {
      return { ok: false, error: 'Zarlar zaten yuvarlanıyor.' };
    }

    const player = this.players.get(requesterId);
    if (!player) {
      return { ok: false, error: 'Oyuncu bulunamadı.' };
    }

    const d1 = crypto.randomInt(1, 7);
    const d2 = crypto.randomInt(1, 7);
    this.diceRolling = true;
    this.diceNonce += 1;
    const expectedNonce = this.diceNonce;
    const expectedRound = this.gameState.roundIndex;

    if (this.diceTimer) {
      clearTimeout(this.diceTimer);
      this.diceTimer = null;
    }

    this.io.to(this.roomCode).emit('okey:dice_rolled', {
      dice: [d1, d2],
      rolledByName: player.displayName,
      nonce: expectedNonce,
    });

    this.diceTimer = setTimeout(() => {
      this.diceTimer = null;
      if (
        this.destroyed ||
        !this.gameState ||
        this.gameState.phase !== 'ROLLING_DICE' ||
        this.diceNonce !== expectedNonce ||
        this.gameState.roundIndex !== expectedRound
      ) {
        return;
      }
      this.finalizeDiceRoll(d1, d2);
    }, this.timing.diceSettleMs);

    return { ok: true };
  }

  private finalizeDiceRoll(d1: number, d2: number): void {
    if (!this.gameState || this.gameState.phase !== 'ROLLING_DICE') return;

    const r1 = applyAction(this.gameState, {
      type: 'RESOLVE_DICE',
      dice: [d1, d2],
      nowMs: Date.now(),
    });
    if (!r1.ok) {
      this.diceRolling = false;
      return;
    }

    const r2 = applyAction(r1.state, {
      type: 'FINISH_DEALING',
      nowMs: Date.now(),
    });
    if (!r2.ok) {
      this.diceRolling = false;
      return;
    }

    this.gameState = r2.state;
    this.diceRolling = false;
    const starterName = r2.state.players[r2.state.startingSeat].displayName;
    this.lastActionLog = `Zar: ${d1} + ${d2} (${d1 + d2}) — ${starterName} 22 taşla başlıyor!`;

    this.scheduleTurnOrBot();
    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();
  }

  public handleOkeyAction(requesterId: string, action: GameAction): BasicAck {
    if (!this.gameState) {
      return { ok: false, error: 'Aktif oyun yok.' };
    }
    const player = this.players.get(requesterId);
    if (!player || player.seatIndex === null) {
      return { ok: false, error: 'Masada bir koltuğunuz yok.' };
    }

    if ('seat' in action && action.seat !== player.seatIndex) {
      return { ok: false, error: 'Başka bir oyuncunun koltuğu adına hamle yapamazsınız.' };
    }

    const serverAction: GameAction =
      action.type === 'DISCARD_TILE' ? { ...action, nowMs: Date.now() } : action;

    const res = applyAction(this.gameState, serverAction);
    if (!res.ok) {
      return { ok: false, error: res.message };
    }

    this.gameState = res.state;
    this.lastActionLog = formatEventLog(res.events, res.state) ?? this.lastActionLog;
    this.emitPenaltyNotices(res.events);

    this.scheduleTurnOrBot();
    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();
    return { ok: true };
  }

  private emitPenaltyNotices(events: readonly DomainEvent[]): void {
    if (!this.gameState) return;
    for (const ev of events) {
      if (ev.type === 'PENALTY_APPLIED') {
        const offender = this.gameState.players[ev.record.seat];
        const msg =
          ev.record.reason === 'DISCARD_OKEY'
            ? `${offender.displayName} Okey attığı için +101 ceza aldı!`
            : ev.record.reason === 'DISCARD_PLAYABLE_TILE'
              ? `${offender.displayName} işlek taş attığı için +101 ceza aldı!`
              : `${offender.displayName} yandan aldığı taşı geri bıraktığı için +101 ceza aldı!`;
        this.io.to(this.roomCode).emit('okey:penalty_notice', {
          seat: ev.record.seat,
          message: msg,
        });
      }
    }
  }

  public nextRound(requesterId: string): BasicAck {
    if (!this.gameState || this.gameState.phase !== 'ROUND_END') {
      return { ok: false, error: 'Sonraki tura yalnızca el sonunda geçilebilir.' };
    }
    const player = this.players.get(requesterId);
    if (!player) return { ok: false, error: 'Oyuncu bulunamadı.' };

    const res = applyAction(this.gameState, {
      type: 'NEXT_ROUND',
      seed: makeSeededRandom(),
      nowMs: Date.now(),
    });
    if (!res.ok) return { ok: false, error: res.message };

    this.gameState = res.state;
    this.diceRolling = false;
    this.turnDeadlineMs = null;
    this.lastActionLog = `El ${res.state.roundIndex} başlıyor — zarlar atılıyor...`;
    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();

    // 2. tur ve sonrası otomatik zar atışı
    this.diceTimer = setTimeout(() => {
      this.diceTimer = null;
      if (!this.destroyed && this.gameState?.phase === 'ROLLING_DICE' && !this.diceRolling) {
        this.rollDice(this.hostPlayerId);
      }
    }, 650);

    return { ok: true };
  }

  public newMatch(requesterId: string): BasicAck {
    if (requesterId !== this.hostPlayerId) {
      return { ok: false, error: 'Yeni maçı yalnızca oda kurucusu başlatabilir.' };
    }
    this.startMatchInternal();
    return { ok: true };
  }

  private clearGameTimers(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.turnWarningTimer) {
      clearInterval(this.turnWarningTimer);
      this.turnWarningTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.diceTimer) {
      clearTimeout(this.diceTimer);
      this.diceTimer = null;
    }
    this.turnOverdueSinceMs = null;
  }

  private scheduleTurnOrBot(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.turnWarningTimer) {
      clearInterval(this.turnWarningTimer);
      this.turnWarningTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.turnOverdueSinceMs = null;

    if (this.destroyed || !this.gameState || this.gameState.phase !== 'PLAYING' || !this.gameState.turn) {
      this.turnDeadlineMs = null;
      return;
    }

    const activeSeat = this.gameState.turn.activeSeat;
    const activePlayer = this.gameState.players[activeSeat];

    if (activePlayer.isBot) {
      this.turnDeadlineMs = null;
      const delay =
        this.gameState.turn.subPhase === 'AWAITING_DRAW'
          ? Math.max(40, Math.floor(this.timing.botStepMs * 0.65))
          : this.timing.botStepMs;
      this.botTimer = setTimeout(() => {
        this.botTimer = null;
        this.executeBotStep(activeSeat);
      }, delay);
      return;
    }

    const ownerRecord = this.players.get(activePlayer.playerId);
    const timeoutMs =
      ownerRecord && ownerRecord.connected
        ? this.timing.turnTimeoutMs
        : this.timing.disconnectedTurnTimeoutMs;

    this.turnDeadlineMs = Date.now() + timeoutMs;

    this.turnTimer = setTimeout(() => {
      this.turnTimer = null;
      this.executeHumanTurnTimeout(activeSeat);
    }, timeoutMs);
  }

  private executeBotStep(seat: PlayerSeatIndex): void {
    if (this.destroyed || !this.gameState || this.gameState.phase !== 'PLAYING' || !this.gameState.turn) {
      return;
    }
    if (this.gameState.turn.activeSeat !== seat) return;

    const action = decideBotAction(this.gameState, seat, 'FULL_BOT', Date.now());
    if (!action) return;

    const res = applyAction(this.gameState, action);
    if (!res.ok) return;

    this.gameState = res.state;
    this.lastActionLog = formatEventLog(res.events, res.state) ?? this.lastActionLog;
    this.emitPenaltyNotices(res.events);
    this.scheduleTurnOrBot();
    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();
  }

  /**
   * Süresi dolan bağlı oyuncunun hamlesini otomatik atlamak yerine onun oynamasını bekler ve
   * uyarı sesi (`okey:turn_warning`) gönderir; bağlantısız/odadan çıkmış koltuklarda ise
   * oyunun kilitlenmemesi için SAFE_FALLBACK ile güvenli hamle uygular.
   */
  private executeHumanTurnTimeout(seat: PlayerSeatIndex): void {
    if (this.destroyed || !this.gameState || this.gameState.phase !== 'PLAYING' || !this.gameState.turn) {
      return;
    }
    if (this.gameState.turn.activeSeat !== seat) return;

    const activePlayer = this.gameState.players[seat];
    const ownerRecord = this.players.get(activePlayer.playerId);

    if (ownerRecord && ownerRecord.connected && !ownerRecord.leftPermanently) {
      this.turnOverdueSinceMs = Date.now();
      this.lastActionLog = `⏰ ${activePlayer.displayName} süresi doldu — oynaması bekleniyor!`;
      this.io.to(this.roomCode).emit('okey:turn_warning', {
        seat,
        playerName: activePlayer.displayName,
        overdueSec: 0,
      });
      this.broadcastRoomState();
      this.broadcastSanitizedOkeySnapshots();

      if (this.turnWarningTimer) {
        clearInterval(this.turnWarningTimer);
      }
      this.turnWarningTimer = setInterval(() => {
        if (
          this.destroyed ||
          !this.gameState ||
          this.gameState.phase !== 'PLAYING' ||
          this.gameState.turn?.activeSeat !== seat
        ) {
          if (this.turnWarningTimer) {
            clearInterval(this.turnWarningTimer);
            this.turnWarningTimer = null;
          }
          return;
        }
        const overdueSec = this.turnOverdueSinceMs
          ? Math.max(1, Math.round((Date.now() - this.turnOverdueSinceMs) / 1000))
          : 0;
        this.io.to(this.roomCode).emit('okey:turn_warning', {
          seat,
          playerName: activePlayer.displayName,
          overdueSec,
        });
      }, this.timing.turnWarningRepeatMs);
      return;
    }

    let current = this.gameState;
    const eventsAcc: DomainEvent[] = [];

    // Bağlantısız koltuk için 2 adımda güvenli hamleyle oyunu kilitlenmekten kurtar
    for (let step = 0; step < 3; step += 1) {
      if (current.phase !== 'PLAYING' || current.turn?.activeSeat !== seat) break;
      const action = decideBotAction(current, seat, 'SAFE_FALLBACK', Date.now());
      if (!action) break;
      const res = applyAction(current, action);
      if (!res.ok) break;
      current = res.state;
      eventsAcc.push(...res.events);
    }

    this.gameState = current;
    const playerName = current.players[seat].displayName;
    this.lastActionLog = `${playerName} bağlantısı kesik — otomatik hamle yapıldı.`;
    this.emitPenaltyNotices(eventsAcc);

    this.scheduleTurnOrBot();
    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();
  }

  private flushPosesSnapshot(): void {
    if (this.destroyed) return;
    const poses: RemotePoseEntry[] = [];
    for (const p of this.players.values()) {
      if (!p.connected || !p.poseDirty) continue;
      p.poseDirty = false;
      poses.push({
        playerId: p.playerId,
        position: [...p.position],
        yaw: p.yaw,
        pitch: p.pitch,
        actionState: p.actionState,
      });
    }
    if (poses.length === 0) return;

    this.io.to(this.roomCode).volatile.emit('world:poses_snapshot', {
      serverTimeMs: Date.now(),
      poses,
    });
  }

  public broadcastRoomState(): void {
    if (this.destroyed) return;
    this.io.to(this.roomCode).emit('room:state', this.getPublicState());
  }

  public broadcastSanitizedOkeySnapshots(): void {
    if (this.destroyed || !this.gameState) return;
    for (const p of this.players.values()) {
      if (!p.connected || !p.socketId) continue;
      const sanitized = getSanitizedStateForPlayer(this.gameState, p.playerId);
      this.io.to(p.socketId).emit('okey:snapshot', {
        state: sanitized,
        actionLog: this.lastActionLog,
        turnDeadlineMs: this.turnDeadlineMs,
      });
    }
  }

  public getRadioState(): RadioSyncState {
    return this.radioManager.getState();
  }

  public toggleRadio(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player || player.leftPermanently) {
      return { ok: false, error: 'Oyuncu odada değil.' };
    }
    const now = Date.now();
    if (now - player.lastRadioActionAtMs < 250) {
      return { ok: false, error: 'Çok hızlı radyo kontrolü yapıyorsun.' };
    }
    player.lastRadioActionAtMs = now;
    this.radioManager.toggle();
    this.broadcastRoomState();
    return { ok: true };
  }

  public nextRadioTrack(playerId: string): BasicAck {
    const player = this.players.get(playerId);
    if (!player || player.leftPermanently) {
      return { ok: false, error: 'Oyuncu odada değil.' };
    }
    const now = Date.now();
    if (now - player.lastRadioActionAtMs < 250) {
      return { ok: false, error: 'Çok hızlı kanal değiştiriyorsun.' };
    }
    player.lastRadioActionAtMs = now;
    this.radioManager.nextTrack('skip');
    this.broadcastRoomState();
    return { ok: true };
  }

  private broadcastRadioSync(state: RadioSyncState): void {
    if (this.destroyed) return;
    this.io.to(this.roomCode).emit('radio:sync', state);
  }

  public destroy(): void {
    this.destroyed = true;
    this.radioManager.destroy();
    if (this.poseTimer) {
      clearInterval(this.poseTimer);
      this.poseTimer = null;
    }
    if (this.teaTimer) {
      clearInterval(this.teaTimer);
      this.teaTimer = null;
    }
    if (this.tavlaBotTimer) {
      clearTimeout(this.tavlaBotTimer);
      this.tavlaBotTimer = null;
    }
    this.clearGameTimers();
  }
}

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
  CAFE_PROPS,
  OKEY_SEATS,
  type BasicAck,
  type ClientToServerEvents,
  type PlayerActionState,
  type PlayerPosePacket,
  type PlayerPosture,
  type RemotePlayerInfo,
  type RemotePoseEntry,
  type RoomPublicState,
  type ServerToClientEvents,
} from '@kafe101/shared';

export interface GameRoomTimingOptions {
  turnTimeoutMs?: number;
  disconnectedTurnTimeoutMs?: number;
  botStepMs?: number;
  diceSettleMs?: number;
  poseBroadcastMs?: number;
}

interface RoomPlayerRecord {
  readonly playerId: string;
  readonly reconnectToken: string;
  socketId: string | null;
  displayName: string;
  connected: boolean;
  seatIndex: PlayerSeatIndex | null;
  isPhysicallySeated: boolean;
  posture: PlayerPosture;
  actionState: PlayerActionState;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  speaking: boolean;
  muted: boolean;
  avatarStyleIndex: number;
  poseDirty: boolean;
}

const BOT_NAMES = ['Osman Abi', 'Kemal Usta', 'Hasan Dayı', 'Rıza Emmi'] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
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
  private readonly timing: Required<GameRoomTimingOptions>;

  private hostPlayerId: string;
  private readonly players = new Map<string, RoomPlayerRecord>();
  private readonly seatOwners: Record<PlayerSeatIndex, string | null> = {
    0: null,
    1: null,
    2: null,
    3: null,
  };
  private doorOpen = false;
  private gameState: GameState | null = null;
  private diceRolling = false;
  private diceNonce = 0;
  private turnDeadlineMs: number | null = null;
  private lastActionLog: string | undefined;

  private poseTimer: ReturnType<typeof setInterval> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private diceTimer: ReturnType<typeof setTimeout> | null = null;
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
      disconnectedTurnTimeoutMs: timing?.disconnectedTurnTimeoutMs ?? 15_000,
      botStepMs: timing?.botStepMs ?? 650,
      diceSettleMs: timing?.diceSettleMs ?? 1100,
      poseBroadcastMs: timing?.poseBroadcastMs ?? 50,
    };

    const hostRecord = this.createHumanRecord(hostName, hostSocketId);
    this.hostPlayerId = hostRecord.playerId;
    this.players.set(hostRecord.playerId, hostRecord);

    this.poseTimer = setInterval(() => {
      this.flushPosesSnapshot();
    }, this.timing.poseBroadcastMs);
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
      seatIndex: null,
      isPhysicallySeated: false,
      posture: 'STANDING',
      actionState: 'idle',
      position: [CAFE_PROPS.spawnPoint[0] + spawnOffset, 0, CAFE_PROPS.spawnPoint[2]],
      yaw: 0,
      pitch: 0,
      speaking: false,
      muted: true,
      avatarStyleIndex: idx % 4,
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

  public joinOrReconnect(
    playerName: string,
    socketId: string,
    reconnectToken?: string
  ):
    | { ok: true; player: RoomPlayerRecord; reconnected: boolean }
    | { ok: false; error: string } {
    // 1) reconnectToken ile doğrudan eşleşme
    if (reconnectToken) {
      for (const existing of this.players.values()) {
        if (existing.reconnectToken === reconnectToken) {
          existing.socketId = socketId;
          existing.connected = true;
          existing.displayName = playerName.trim() || existing.displayName;
          existing.poseDirty = true;
          this.broadcastRoomState();
          return { ok: true, player: existing, reconnected: true };
        }
      }
    }

    // 2) Bağlantısı kopmuş aynı isimli oyuncuya geri bağlanma (oda koduyla dönme)
    const normalizedName = playerName.trim().toLowerCase();
    for (const existing of this.players.values()) {
      if (!existing.connected && existing.displayName.trim().toLowerCase() === normalizedName) {
        existing.socketId = socketId;
        existing.connected = true;
        existing.poseDirty = true;
        this.broadcastRoomState();
        return { ok: true, player: existing, reconnected: true };
      }
    }

    // 3) Yeni oyuncu girişi (en fazla 4 insan)
    if (this.players.size >= 4) {
      return { ok: false, error: 'Oda dolu (en fazla 4 oyuncu katılabilir).' };
    }
    if (this.gameState && this.gameState.phase !== 'LOBBY') {
      return { ok: false, error: 'Bu odada aktif bir oyun devam ediyor.' };
    }

    const created = this.createHumanRecord(playerName, socketId);
    this.players.set(created.playerId, created);
    this.broadcastRoomState();
    return { ok: true, player: created, reconnected: false };
  }

  public handleDisconnect(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) return;
    player.connected = false;
    player.socketId = null;
    player.speaking = false;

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

    if (!this.gameState && player.seatIndex !== null) {
      this.seatOwners[player.seatIndex] = null;
    }

    if (!this.gameState) {
      this.players.delete(playerId);
    } else {
      // Aktif oyunda ayrılan koltuk bağlantısız kalır (timeout sonrası otomatik bot devralır)
      player.connected = false;
      player.socketId = null;
      player.speaking = false;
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

    player.position = [
      clamp(pose.position[0], -5.85, 5.85),
      clamp(pose.position[1], 0, 3.4),
      clamp(pose.position[2], -4.85, 7.2),
    ];
    player.yaw = pose.yaw;
    player.pitch = clamp(pose.pitch, -1.45, 1.45);
    player.actionState = player.isPhysicallySeated ? 'sitting' : pose.actionState;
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
    player.actionState = 'idle';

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

  public toggleDoor(): BasicAck {
    this.doorOpen = !this.doorOpen;
    this.broadcastRoomState();
    return { ok: true };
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

    this.io.to(this.roomCode).emit('okey:dice_rolled', {
      dice: [d1, d2],
      rolledByName: player.displayName,
      nonce: this.diceNonce,
    });

    this.diceTimer = setTimeout(() => {
      this.diceTimer = null;
      if (this.destroyed || !this.gameState || this.gameState.phase !== 'ROLLING_DICE') return;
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

    const res = applyAction(this.gameState, action);
    if (!res.ok) {
      return { ok: false, error: res.message };
    }

    this.gameState = res.state;
    this.lastActionLog = formatEventLog(res.events, res.state) ?? this.lastActionLog;

    for (const ev of res.events) {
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

    this.scheduleTurnOrBot();
    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();
    return { ok: true };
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
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.diceTimer) {
      clearTimeout(this.diceTimer);
      this.diceTimer = null;
    }
  }

  private scheduleTurnOrBot(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }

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
    this.scheduleTurnOrBot();
    this.broadcastRoomState();
    this.broadcastSanitizedOkeySnapshots();
  }

  /**
   * Masa başından ayrılan veya bağlantısı kesilen oyuncunun süresini doldurması halinde
   * oyunun kilitlenmemesi için SAFE_FALLBACK ile güvenli taş çekip atar.
   */
  private executeHumanTurnTimeout(seat: PlayerSeatIndex): void {
    if (this.destroyed || !this.gameState || this.gameState.phase !== 'PLAYING' || !this.gameState.turn) {
      return;
    }
    if (this.gameState.turn.activeSeat !== seat) return;

    let current = this.gameState;
    const eventsAcc: DomainEvent[] = [];

    // 2 adımda turu tamamla (gerekiyorsa ortadan çek / geri bırak, ardından en güvenli taşı at)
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
    this.lastActionLog = `${playerName} süresi doldu — otomatik hamle yapıldı.`;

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

  public destroy(): void {
    this.destroyed = true;
    if (this.poseTimer) {
      clearInterval(this.poseTimer);
      this.poseTimer = null;
    }
    this.clearGameTimers();
  }
}

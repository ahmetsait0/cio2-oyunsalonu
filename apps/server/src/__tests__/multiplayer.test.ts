import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import {
  applyTavlaMove,
  createInitialTavlaState,
  getLegalTavlaMoves,
  rollTavlaDice,
  type ClientToServerEvents,
  type EmoteEventPayload,
  type RoomPublicState,
  type ServerToClientEvents,
  type SlapEventPayload,
  type TavlaPublicState,
  type TeaOfferEventPayload,
  type WorldPropsState,
} from '@kafe101/shared';
import type { PlayerSeatIndex, SanitizedGameState } from '@kafe101/okey-engine';
import { createKafeServer, type KafeServerInstance } from '../server';

type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function connectClient(port: number): Promise<TypedClientSocket> {
  return new Promise((resolve, reject) => {
    const client: TypedClientSocket = createClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      forceNew: true,
    });
    client.once('connect', () => resolve(client));
    client.once('connect_error', reject);
  });
}

function waitForEvent<T>(
  socket: TypedClientSocket,
  event: keyof ServerToClientEvents,
  predicate?: (data: T) => boolean,
  timeoutMs = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler as never);
      reject(new Error(`Timeout waiting for ${String(event)}`));
    }, timeoutMs);

    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler as never);
        resolve(data);
      }
    };
    socket.on(event, handler as never);
  });
}

describe('Authoritative Multiplayer Server & Spatial Signaling', () => {
  const servers: KafeServerInstance[] = [];
  const clients: TypedClientSocket[] = [];

  afterEach(async () => {
    for (const c of clients) {
      c.disconnect();
    }
    clients.length = 0;

    for (const s of servers) {
      await s.close();
    }
    servers.length = 0;
  });

  async function bootTestServer(timing?: NonNullable<Parameters<typeof createKafeServer>[0]>['timing']) {
    const server = createKafeServer({ port: 0, timing });
    servers.push(server);
    const port = await server.listen(0);
    return { server, port };
  }

  it('creates 6-char room code, joins second player, and enforces server-side chair lock', async () => {
    const { port } = await bootTestServer();
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    expect(createRes.roomCode).toMatch(/^[A-Z0-9]{6}$/);

    const joinRes = await c2.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Mehmet',
    });
    expect(joinRes.ok).toBe(true);
    if (!joinRes.ok) return;
    expect(joinRes.room.players).toHaveLength(2);

    // Koltuk 0'a Ahmet oturur
    const sit1 = await c1.emitWithAck('world:sit', { seatIndex: 0 });
    expect(sit1.ok).toBe(true);

    // Aynı koltuğa Mehmet oturamaz!
    const sitConflict = await c2.emitWithAck('world:sit', { seatIndex: 0 });
    expect(sitConflict.ok).toBe(false);

    // Farklı koltuğa oturabilir
    const sit2 = await c2.emitWithAck('world:sit', { seatIndex: 1 });
    expect(sit2.ok).toBe(true);
  });

  it('starts with bots, rolls authoritative dice, and masks private hands per player (anti-cheat)', async () => {
    const { port } = await bootTestServer({ diceSettleMs: 50, botStepMs: 80 });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);

    const joinRes = await c2.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Mehmet',
    });
    if (!joinRes.ok) throw new Error(joinRes.error);

    await c1.emitWithAck('world:sit', { seatIndex: 0 });
    await c2.emitWithAck('world:sit', { seatIndex: 1 });

    const rollingPromise1 = waitForEvent<{ state: SanitizedGameState }>(
      c1,
      'okey:snapshot',
      (p) => p.state.phase === 'ROLLING_DICE'
    );
    const rollingPromise2 = waitForEvent<{ state: SanitizedGameState }>(
      c2,
      'okey:snapshot',
      (p) => p.state.phase === 'ROLLING_DICE'
    );

    const startRes = await c1.emitWithAck('room:start_with_bots');
    expect(startRes.ok).toBe(true);
    await Promise.all([rollingPromise1, rollingPromise2]);

    const dealtPromise1 = waitForEvent<{ state: SanitizedGameState }>(
      c1,
      'okey:snapshot',
      (p) => p.state.phase === 'PLAYING'
    );
    const dealtPromise2 = waitForEvent<{ state: SanitizedGameState }>(
      c2,
      'okey:snapshot',
      (p) => p.state.phase === 'PLAYING'
    );

    const rollRes = await c1.emitWithAck('okey:roll_dice');
    expect(rollRes.ok).toBe(true);

    const [snap1, snap2] = await Promise.all([dealtPromise1, dealtPromise2]);

    // Ahmet (Seat 0) yalnızca kendi elini görür, Mehmet (Seat 1) ve botları GÖREMEZ
    expect(snap1.state.viewerSeat).toBe(0);
    expect(snap1.state.players[0].hand?.length).toBeGreaterThanOrEqual(21);
    expect(snap1.state.players[1].hand).toBeUndefined();
    expect(snap1.state.players[2].hand).toBeUndefined();
    expect(snap1.state.players[3].hand).toBeUndefined();
    expect('drawPile' in snap1.state).toBe(false);

    // Mehmet (Seat 1) yalnızca kendi elini görür
    expect(snap2.state.viewerSeat).toBe(1);
    expect(snap2.state.players[1].hand?.length).toBeGreaterThanOrEqual(21);
    expect(snap2.state.players[0].hand).toBeUndefined();
  });

  it('rejects out-of-turn actions and lets the active player draw/discard authoritatively', async () => {
    const { port } = await bootTestServer({ diceSettleMs: 30, botStepMs: 60 });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    await c2.emitWithAck('room:join', { roomCode: createRes.roomCode, playerName: 'Mehmet' });

    await c1.emitWithAck('world:sit', { seatIndex: 0 });
    await c2.emitWithAck('world:sit', { seatIndex: 1 });
    await c1.emitWithAck('room:start_with_bots');

    const latestSnaps: { c1: SanitizedGameState | null; c2: SanitizedGameState | null } = {
      c1: null,
      c2: null,
    };
    c1.on('okey:snapshot', (p: { state: SanitizedGameState }) => {
      latestSnaps.c1 = p.state;
    });
    c2.on('okey:snapshot', (p: { state: SanitizedGameState }) => {
      latestSnaps.c2 = p.state;
    });

    const playingHumanPromise = waitForEvent<{ state: SanitizedGameState }>(
      c1,
      'okey:snapshot',
      (p) =>
        p.state.phase === 'PLAYING' &&
        (p.state.turn?.activeSeat === 0 || p.state.turn?.activeSeat === 1)
    );
    await c1.emitWithAck('okey:roll_dice');
    const snapAtHuman = await playingHumanPromise;
    const activeSeat = snapAtHuman.state.turn!.activeSeat as 0 | 1;
    const idleSeat = activeSeat === 0 ? 1 : 0;
    const activeClient = activeSeat === 0 ? c1 : c2;
    const idleClient = activeSeat === 0 ? c2 : c1;

    // Sıra aktif koltuktayken diğer oyuncu hamle yapamaz (impersonation veya sıra dışı aksiyon reddi)
    const illegal = await idleClient.emitWithAck('okey:action', {
      type: 'DRAW_FROM_DECK',
      seat: idleSeat,
    });
    expect(illegal.ok).toBe(false);

    const fakeSeat = await idleClient.emitWithAck('okey:action', {
      type: 'DISCARD_TILE',
      seat: activeSeat,
      tileId: 'x',
    });
    expect(fakeSeat.ok).toBe(false);

    // Aktif oyuncu gerekirse kart çeker (başlangıç oyuncusu 22 taşla zaten AWAITING_ACTION_OR_DISCARD olur)
    let activeStateOnOwnSocket: SanitizedGameState | null =
      activeSeat === 0 ? latestSnaps.c1 : latestSnaps.c2;
    if (snapAtHuman.state.turn?.subPhase === 'AWAITING_DRAW') {
      const actionReadyPromise = waitForEvent<{ state: SanitizedGameState }>(
        activeClient,
        'okey:snapshot',
        (p) =>
          p.state.turn?.activeSeat === activeSeat &&
          p.state.turn?.subPhase === 'AWAITING_ACTION_OR_DISCARD'
      );
      const drawOk = await activeClient.emitWithAck('okey:action', {
        type: 'DRAW_FROM_DECK',
        seat: activeSeat,
      });
      expect(drawOk.ok).toBe(true);
      activeStateOnOwnSocket = (await actionReadyPromise).state;
    } else if (!activeStateOnOwnSocket || (activeStateOnOwnSocket.players[activeSeat].hand?.length ?? 0) === 0) {
      activeStateOnOwnSocket = (
        await waitForEvent<{ state: SanitizedGameState }>(
          activeClient,
          'okey:snapshot',
          (p) => (p.state.players[activeSeat].hand?.length ?? 0) > 0
        )
      ).state;
    }

    const tileToDiscard = activeStateOnOwnSocket!.players[activeSeat].hand![0]!;

    const discOk = await activeClient.emitWithAck('okey:action', {
      type: 'DISCARD_TILE',
      seat: activeSeat,
      tileId: tileToDiscard.id,
    });
    expect(discOk.ok).toBe(true);
  });

  it('preserves seat and private hand across disconnect and restores them on reconnect', async () => {
    const { port } = await bootTestServer({ diceSettleMs: 30, botStepMs: 120, turnTimeoutMs: 20_000 });
    const c1 = await connectClient(port);
    clients.push(c1);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);

    await c1.emitWithAck('world:sit', { seatIndex: 0 });
    await c1.emitWithAck('room:start_with_bots');

    const dealtPromise = waitForEvent<{ state: SanitizedGameState }>(
      c1,
      'okey:snapshot',
      (p) => p.state.phase === 'PLAYING' && (p.state.players[0].hand?.length ?? 0) >= 21
    );
    await c1.emitWithAck('okey:roll_dice');
    const dealt = await dealtPromise;
    const originalHandIds = dealt.state.players[0].hand!.map((t) => t.id);

    // Bağlantıyı kopar
    c1.disconnect();
    await new Promise((r) => setTimeout(r, 60));

    // Aynı oda kodu ve reconnectToken ile yeni soketle bağlan
    const c1Reconnected = await connectClient(port);
    clients.push(c1Reconnected);

    const rejoinRes = await c1Reconnected.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Ahmet',
      reconnectToken: createRes.reconnectToken,
    });
    expect(rejoinRes.ok).toBe(true);
    if (!rejoinRes.ok) return;

    expect(rejoinRes.playerId).toBe(createRes.playerId);
    expect(rejoinRes.gameState?.viewerSeat).toBe(0);
    expect(rejoinRes.gameState?.players[0].hand?.map((t) => t.id)).toEqual(originalHandIds);
  });

  it('waits and emits turn_warning for connected overdue player, and auto-plays only when disconnected', async () => {
    const { port } = await bootTestServer({
      diceSettleMs: 25,
      botStepMs: 40,
      turnTimeoutMs: 140,
      turnWarningRepeatMs: 90,
      disconnectedTurnTimeoutMs: 120,
    });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    await c2.emitWithAck('room:join', { roomCode: createRes.roomCode, playerName: 'Mehmet' });

    await c1.emitWithAck('world:sit', { seatIndex: 0 });
    await c2.emitWithAck('world:sit', { seatIndex: 1 });
    await c1.emitWithAck('room:start_with_bots');

    let latestSnap: SanitizedGameState | null = null;
    c2.on('okey:snapshot', (p: { state: SanitizedGameState }) => {
      latestSnap = p.state;
    });

    const seat0TurnPromise = waitForEvent<{ state: SanitizedGameState }>(
      c1,
      'okey:snapshot',
      (p) => p.state.phase === 'PLAYING' && p.state.turn?.activeSeat === 0
    );
    await c1.emitWithAck('okey:roll_dice');
    await seat0TurnPromise;

    // Bağlı oyuncu süresi dolduğunda otomatik hamle yapılmaz; oynaması beklenir ve uyarı sesi gönderilir
    const warningPromise = waitForEvent<{ seat: number; playerName: string }>(
      c2,
      'okey:turn_warning',
      undefined,
      3000
    );
    const warning = await warningPromise;
    expect(warning.seat).toBe(0);
    expect(warning.playerName).toBe('Ahmet');

    // Sıra hâlâ koltuk 0'da bekleniyor olmalı
    await new Promise((r) => setTimeout(r, 120));
    expect((latestSnap as SanitizedGameState | null)?.turn?.activeSeat).toBe(0);

    // Ahmet bağlantısını koparırsa oyun kilitlenmemeli ve SAFE_FALLBACK devralmalı
    const nextAfterDisconnect = waitForEvent<{ state: SanitizedGameState }>(
      c2,
      'okey:snapshot',
      (p) => p.state.phase === 'PLAYING' && p.state.turn?.activeSeat !== 0,
      3000
    );
    c1.disconnect();
    const afterSnap = await nextAfterDisconnect;
    expect(afterSnap.state.turn?.activeSeat).not.toBe(0);
  });

  it('broadcasts 20Hz pose snapshots and relays WebRTC signaling inside the room', async () => {
    const { port } = await bootTestServer({ poseBroadcastMs: 30 });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    const joinRes = await c2.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Mehmet',
    });
    if (!joinRes.ok) throw new Error(joinRes.error);

    const posePromise = waitForEvent<{
      serverTimeMs: number;
      poses: { playerId: string; position: [number, number, number]; actionState: string }[];
    }>(c2, 'world:poses_snapshot', (snap) =>
      snap.poses.some((p) => p.playerId === createRes.playerId && p.actionState === 'running')
    );

    c1.emit('world:pose', {
      position: [1.5, 0, 2.2],
      yaw: 0.7,
      pitch: -0.1,
      actionState: 'running',
    });

    const poseSnap = await posePromise;
    const ahmetPose = poseSnap.poses.find((p) => p.playerId === createRes.playerId);
    expect(ahmetPose?.position).toEqual([1.5, 0, 2.2]);

    // WebRTC Offer & Voice State Relay
    const offerPromise = waitForEvent<{ fromPlayerId: string; sdp: { type: string; sdp?: string } }>(
      c2,
      'rtc:offer'
    );
    c1.emit('rtc:offer', {
      toPlayerId: joinRes.playerId,
      sdp: { type: 'offer', sdp: 'v=0-fake-sdp' },
    });
    const receivedOffer = await offerPromise;
    expect(receivedOffer.fromPlayerId).toBe(createRes.playerId);
    expect(receivedOffer.sdp.sdp).toBe('v=0-fake-sdp');

    const voicePromise = waitForEvent<{ playerId: string; speaking: boolean; muted: boolean }>(
      c2,
      'rtc:voice_state'
    );
    c1.emit('rtc:voice_state', { speaking: true, muted: false });
    const voiceState = await voicePromise;
    expect(voiceState).toEqual({
      playerId: createRes.playerId,
      speaking: true,
      muted: false,
    });

    // Kapı senkronizasyonu kontrolü
    const doorPromise = waitForEvent<RoomPublicState>(c2, 'room:state', (r) => r.doorOpen === true);
    await c1.emitWithAck('world:toggle_door');
    const roomAfterDoor = await doorPromise;
    expect(roomAfterDoor.doorOpen).toBe(true);
  });

  it('synchronizes full tea brewing cycle, single held-item rule, pouring, sipping, and offering', async () => {
    const { port } = await bootTestServer({ brewDurationMs: 140, brewTickMs: 35 });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    const joinRes = await c2.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Mehmet',
    });
    if (!joinRes.ok) throw new Error(joinRes.error);

    // Ahmet çay ocağına yaklaşır
    c1.emit('world:pose', {
      position: [-4.1, 0, 1.1],
      yaw: 0,
      pitch: 0,
      actionState: 'idle',
    });
    await new Promise((r) => setTimeout(r, 30));

    // 1) Çaydanlığı al
    const pickupPot = await c1.emitWithAck('prop:pickup', {
      kind: 'teapot',
      id: 'main_teapot',
    });
    expect(pickupPot.ok).toBe(true);

    // Aynı anda ikinci nesne (bardak) alamaz
    const secondPickup = await c1.emitWithAck('prop:pickup', {
      kind: 'tea_glass',
      id: 'glass_0',
    });
    expect(secondPickup.ok).toBe(false);

    // 2) Odun sobasına yaklaş ve çaydanlığı sobaya koy
    c1.emit('world:pose', {
      position: [-3.9, 0, -3.1],
      yaw: 0,
      pitch: 0,
      actionState: 'holding_item',
    });
    await new Promise((r) => setTimeout(r, 30));

    const brewedPromise = waitForEvent<WorldPropsState>(
      c2,
      'props:state',
      (p) => p.teapot.isBrewed && p.teapot.brewStatus === 'brewed',
      2500
    );
    const placeStove = await c1.emitWithAck('prop:place', { targetSurface: 'stove' });
    expect(placeStove.ok).toBe(true);

    // 3) Demlenme tamamlanana kadar bekle (diğer oyuncu da senkronize alır)
    const brewedState = await brewedPromise;
    expect(brewedState.teapot.isBrewed).toBe(true);

    // 4) Tezgâhtan boş ince belli bardak al ve sobadaki demli çaydanlıktan doldur
    c1.emit('world:pose', {
      position: [-4.1, 0, 1.2],
      yaw: 0,
      pitch: 0,
      actionState: 'idle',
    });
    await new Promise((r) => setTimeout(r, 30));
    const pickupGlass = await c1.emitWithAck('prop:pickup', {
      kind: 'tea_glass',
      id: 'glass_0',
    });
    expect(pickupGlass.ok).toBe(true);

    c1.emit('world:pose', {
      position: [-4.0, 0, -3.1],
      yaw: 0,
      pitch: 0,
      actionState: 'holding_item',
    });
    await new Promise((r) => setTimeout(r, 30));
    const pourRes = await c1.emitWithAck('tea:pour', { glassId: 'glass_0' });
    expect(pourRes.ok).toBe(true);

    // 5) Bir yudum al (1.0 -> 0.75)
    const sipPromise = waitForEvent<{ glassId: string; fillLevel: number }>(c2, 'tea:sipped');
    const sipRes = await c1.emitWithAck('tea:sip', { glassId: 'glass_0' });
    expect(sipRes.ok).toBe(true);
    const sipEv = await sipPromise;
    expect(sipEv.fillLevel).toBe(0.75);

    // 6) Mehmet'e yaklaşıp çay ikram et
    c1.emit('world:pose', {
      position: [0.0, 0, 2.8],
      yaw: 0,
      pitch: 0,
      actionState: 'holding_item',
    });
    c2.emit('world:pose', {
      position: [0.6, 0, 2.8],
      yaw: 0,
      pitch: 0,
      actionState: 'idle',
    });
    await new Promise((r) => setTimeout(r, 30));

    const offerPromise = waitForEvent<TeaOfferEventPayload>(c2, 'tea:offered');
    const offerRes = await c1.emitWithAck('tea:offer', { targetPlayerId: joinRes.playerId });
    expect(offerRes.ok).toBe(true);
    const offerEv = await offerPromise;
    expect(offerEv.toPlayerId).toBe(joinRes.playerId);
    expect(offerEv.glassId).toBe('glass_0');
  });

  it('enforces slap distance & cooldown and broadcasts wave and quick emotes', async () => {
    const { port } = await bootTestServer({ slapCooldownMs: 300 });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    const joinRes = await c2.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Mehmet',
    });
    if (!joinRes.ok) throw new Error(joinRes.error);

    // Uzak mesafeden şaplak reddedilmeli
    c1.emit('world:pose', { position: [-4, 0, 0], yaw: 0, pitch: 0, actionState: 'idle' });
    c2.emit('world:pose', { position: [4, 0, 0], yaw: 0, pitch: 0, actionState: 'idle' });
    await new Promise((r) => setTimeout(r, 30));
    const farSlap = await c1.emitWithAck('social:slap', { targetPlayerId: joinRes.playerId });
    expect(farSlap.ok).toBe(false);

    // Yakın mesafeden (1.0m) şaplak başarılı olmalı
    c1.emit('world:pose', { position: [0, 0, 2], yaw: 0, pitch: 0, actionState: 'idle' });
    c2.emit('world:pose', { position: [1.0, 0, 2], yaw: 0, pitch: 0, actionState: 'idle' });
    await new Promise((r) => setTimeout(r, 30));

    const slapPromise = waitForEvent<SlapEventPayload>(c2, 'social:slapped');
    const nearSlap = await c1.emitWithAck('social:slap', { targetPlayerId: joinRes.playerId });
    expect(nearSlap.ok).toBe(true);
    const slapEv = await slapPromise;
    expect(slapEv.attackerId).toBe(createRes.playerId);
    expect(slapEv.targetId).toBe(joinRes.playerId);

    // Cooldown içinde tekrar şaplak reddedilmeli
    const spamSlap = await c1.emitWithAck('social:slap', { targetPlayerId: joinRes.playerId });
    expect(spamSlap.ok).toBe(false);

    // Selam (wave) ve Hızlı Reaksiyon (1-4)
    const wavePromise = waitForEvent<EmoteEventPayload>(
      c2,
      'social:emoted',
      (e) => e.kind === 'wave'
    );
    const waveAck = await c1.emitWithAck('social:wave');
    expect(waveAck.ok).toBe(true);
    expect((await wavePromise).text).toContain('Selam');

    const quickPromise = waitForEvent<EmoteEventPayload>(
      c2,
      'social:emoted',
      (e) => e.kind === 'quick' && e.emoteId === 1
    );
    const quickAck = await c1.emitWithAck('social:emote', { emoteId: 1 });
    expect(quickAck.ok).toBe(true);
    expect((await quickPromise).text).toBe('Çaylar benden!');
  });

  it('survives non-function ack DoS, blocks seat hijack by displayName, deduplicates room:join, and cleans up empty active rooms', async () => {
    const { server, port } = await bootTestServer({
      diceSettleMs: 30,
      botStepMs: 60,
      emptyRoomTtlMs: 120,
    });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    // CRITICAL-04: Fonksiyon olmayan ack parametresi sunucuyu çökertmemeli
    (c1 as unknown as { emit: (ev: string, p: unknown, badAck: unknown) => void }).emit(
      'room:create',
      { playerName: 'TestDoS' },
      'not-a-function'
    );
    await new Promise((r) => setTimeout(r, 40));

    // Sunucu hâlâ ayakta ve normal oda oluşturabiliyor olmalı
    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    // HIGH-01: Aynı soketten tekrar room:join hayalet ikinci kayıt oluşturmamalı
    const dupJoin = await c1.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Ahmet',
    });
    expect(dupJoin.ok).toBe(true);
    if (dupJoin.ok) {
      expect(dupJoin.room.players).toHaveLength(1);
    }

    await c1.emitWithAck('world:sit', { seatIndex: 0 });
    await c1.emitWithAck('room:start_with_bots');

    const snapPromise = waitForEvent<{ state: SanitizedGameState }>(
      c1,
      'okey:snapshot',
      (p) => p.state.phase === 'PLAYING'
    );
    await c1.emitWithAck('okey:roll_dice');
    const snap = await snapPromise;
    expect('rngSeed' in snap.state).toBe(false);

    // Ahmet bağlantısını koparsın
    c1.disconnect();
    await new Promise((r) => setTimeout(r, 40));

    // CRITICAL-05: Saldırgan c2 yalnızca "Ahmet" adıyla (reconnectToken olmadan) koltuğu ele geçirememeli!
    const hijackRes = await c2.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Ahmet',
    });
    expect(hijackRes.ok).toBe(false);

    // CRITICAL-05: Boş kalan aktif oda TTL sonunda bellekten ve zamanlayıcılardan temizlenmeli
    await new Promise((r) => setTimeout(r, 200));
    expect(server.roomManager.getRoomCount()).toBe(0);
  });

  it('serves beverages via waiter, broadcasts room chat, and runs authoritative Turkish Tavla', async () => {
    // 1) Saf Tavla motoru kural kontrolü
    const tavla = createInitialTavlaState('Ahmet', 'Bot', true);
    const rolled = rollTavlaDice(tavla, 3, 1);
    const legal = getLegalTavlaMoves(rolled);
    expect(legal.length).toBeGreaterThan(0);
    const m1 = legal.find((m) => m.from === 7 && m.to === 4 && m.die === 3);
    expect(m1).toBeDefined();
    const afterM1 = applyTavlaMove(rolled, m1!);
    expect(afterM1.ok).toBe(true);
    if (afterM1.ok) {
      expect(afterM1.state.points[4]).toBe(1);
    }

    // 2) Multiplayer çaycı sipariş, canlı sohbet ve Tavla akışı
    const { port } = await bootTestServer({ tavlaBotStepMs: 40 });
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    await c2.emitWithAck('room:join', { roomCode: createRes.roomCode, playerName: 'Mehmet' });

    // Sohbet testi
    const chatPromise = waitForEvent<{ senderName: string; text: string; kind: string }>(
      c2,
      'chat:message',
      (m) => m.kind === 'player'
    );
    const chatAck = await c1.emitWithAck('chat:send', { text: 'Selam beyler, iki oralet gelsin!' });
    expect(chatAck.ok).toBe(true);
    const receivedChat = await chatPromise;
    expect(receivedChat.senderName).toBe('Ahmet');
    expect(receivedChat.text).toBe('Selam beyler, iki oralet gelsin!');

    // Çaycıdan oralet siparişi
    const servedPromise = waitForEvent<{ beverage: string; targetName: string }>(
      c2,
      'tea:waiter_served'
    );
    const orderAck = await c1.emitWithAck('tea:order_beverage', { beverage: 'oralet_banana' });
    expect(orderAck.ok).toBe(true);
    const served = await servedPromise;
    expect(served.beverage).toBe('oralet_banana');
    expect(served.targetName).toBe('Ahmet');

    // Tavla masasına otur + botla başlat + zar at + hamle yap
    const tavlaSitAck = await c1.emitWithAck('tavla:sit', { seatIndex: 0 });
    expect(tavlaSitAck.ok).toBe(true);

    const botStatePromise = waitForEvent<TavlaPublicState | null>(
      c1,
      'tavla:state',
      (s) => Boolean(s && s.phase === 'ROLLING' && s.vsBot)
    );
    const startBotAck = await c1.emitWithAck('tavla:start_vs_bot');
    expect(startBotAck.ok).toBe(true);
    await botStatePromise;

    const movingPromise = waitForEvent<TavlaPublicState | null>(
      c1,
      'tavla:state',
      (s) => Boolean(s && s.phase === 'MOVING' && s.turn === 'white' && s.legalMoves.length > 0)
    );
    const rollAck = await c1.emitWithAck('tavla:roll_dice');
    expect(rollAck.ok).toBe(true);
    const movingState = await movingPromise;

    const moveAck = await c1.emitWithAck('tavla:move', movingState!.legalMoves[0]!);
    expect(moveAck.ok).toBe(true);
  });
});

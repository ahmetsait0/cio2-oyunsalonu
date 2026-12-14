import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import {
  CAFE_PROPS,
  type CafeEnvironmentState,
  type ClientToServerEvents,
  type EnvEffectPayload,
  type RoomPublicState,
  type ServerToClientEvents,
  type WorldPropsState,
} from '@kafe101/shared';
import { createKafeServer, type KafeServerInstance } from '../server.js';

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

describe('Kahvehane Environment & Social Props Synchronization', () => {
  const servers: KafeServerInstance[] = [];
  const clients: TypedClientSocket[] = [];

  afterEach(async () => {
    for (const c of clients.splice(0)) {
      c.disconnect();
    }
    for (const s of servers.splice(0)) {
      await s.close();
    }
  });

  async function bootServer(timing?: {
    chestnutCookDurationMs?: number;
    stoveFireBoostMs?: number;
    brewTickMs?: number;
  }) {
    const server = createKafeServer({
      timing: {
        brewTickMs: timing?.brewTickMs ?? 40,
        chestnutCookDurationMs: timing?.chestnutCookDurationMs ?? 120,
        stoveFireBoostMs: timing?.stoveFireBoostMs ?? 2000,
      },
    });
    servers.push(server);
    const port = await server.listen(0);
    return { server, port };
  }

  it('syncs lights, fan speed, TV slap-fix, and late-joiner environment state', async () => {
    const { port } = await bootServer();
    const host = await connectClient(port);
    clients.push(host);

    const createRes = await host.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    expect(createRes.room.env.lightsOn).toBe(true);
    expect(createRes.room.env.tvChannel).toBe('match');

    // Işıkları kapat + vantilatörü hızlandır + TV'yi karıncaya getirip tokatla
    const toggleLightsAck = await host.emitWithAck('env:toggle_lights');
    expect(toggleLightsAck.ok).toBe(true);

    const cycleFanAck = await host.emitWithAck('env:cycle_fan');
    expect(cycleFanAck.ok).toBe(true);

    // match -> static
    const staticEnvPromise = waitForEvent<CafeEnvironmentState>(
      host,
      'env:state',
      (e) => e.tvChannel === 'static'
    );
    await host.emitWithAck('env:tv_cycle');
    const staticEnv = await staticEnvPromise;
    expect(staticEnv.tvChannel).toBe('static');
    expect(staticEnv.lightsOn).toBe(false);
    expect(staticEnv.fanSpeed).toBe(2);

    // Karıncalı ekrana [R] vurarak maç yayınına döndür
    const slapEffectPromise = waitForEvent<EnvEffectPayload>(
      host,
      'env:effect',
      (fx) => fx.kind === 'tv_slapped'
    );
    const slapEnvPromise = waitForEvent<CafeEnvironmentState>(
      host,
      'env:state',
      (e) => e.tvChannel === 'match' && e.tvHitNonce === 1
    );
    const slapAck = await host.emitWithAck('env:tv_slap');
    expect(slapAck.ok).toBe(true);
    const [slapFx, fixedEnv] = await Promise.all([slapEffectPromise, slapEnvPromise]);
    expect(slapFx.detail).toBe('fixed');
    expect(fixedEnv.tvChannel).toBe('match');

    // Sonradan odaya katılan oyuncu tüm güncel ortam durumunu görmeli
    const guest = await connectClient(port);
    clients.push(guest);
    const guestEnvPromise = waitForEvent<CafeEnvironmentState>(guest, 'env:state');
    const joinRes = await guest.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Mehmet',
    });
    expect(joinRes.ok).toBe(true);
    const guestEnv = await guestEnvPromise;
    expect(guestEnv.lightsOn).toBe(false);
    expect(guestEnv.fanSpeed).toBe(2);
    expect(guestEnv.tvChannel).toBe('match');
    expect(guestEnv.tvHitNonce).toBe(1);
  });

  it('handles firewood boost, chestnut roasting/eating, and tea counter Oralet/Turkish coffee preparation', async () => {
    const { port } = await bootServer({
      brewTickMs: 35,
      chestnutCookDurationMs: 110,
      stoveFireBoostMs: 1500,
    });
    const host = await connectClient(port);
    clients.push(host);

    const createRes = await host.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);

    // 1) Odun kovasına yaklaş -> odun al -> sobaya at
    host.emit('world:pose', {
      position: [CAFE_PROPS.firewoodBucket[0], 0, CAFE_PROPS.firewoodBucket[2]],
      yaw: 0,
      pitch: 0,
      actionState: 'idle',
    });
    await new Promise((r) => setTimeout(r, 30));

    const pickWoodAck = await host.emitWithAck('prop:pickup', {
      kind: 'firewood',
      id: 'firewood_log',
    });
    expect(pickWoodAck.ok).toBe(true);

    const boostPromise = waitForEvent<CafeEnvironmentState>(
      host,
      'env:state',
      (e) => e.stoveFireBoostUntilMs !== null && e.stoveDoorOpenUntilMs !== null
    );
    const tossAck = await host.emitWithAck('env:stove_add_wood');
    expect(tossAck.ok).toBe(true);
    const boostedEnv = await boostPromise;
    expect(boostedEnv.stoveFireBoostUntilMs).toBeGreaterThan(Date.now());

    // 2) Sobanın üstüne kestane koy -> pişmesini bekle -> 5 kere ye
    const placeChestnutAck = await host.emitWithAck('env:stove_chestnuts');
    expect(placeChestnutAck.ok).toBe(true);

    // Henüz pişmeden yemeye çalışırsa reddedilmeli
    const earlyEat = await host.emitWithAck('env:stove_chestnuts');
    expect(earlyEat.ok).toBe(false);

    const cookedEnv = await waitForEvent<CafeEnvironmentState>(
      host,
      'env:state',
      (e) => e.chestnuts.isCooked && e.chestnuts.count === 5
    );
    expect(cookedEnv.chestnuts.cookProgress).toBe(100);

    for (let left = 4; left >= 0; left -= 1) {
      const eatAck = await host.emitWithAck('env:stove_chestnuts');
      expect(eatAck.ok).toBe(true);
    }

    // 3) Çay ocağında Portakal Oralet, Kivi Oralet ve Türk Kahvesi hazırla
    host.emit('world:pose', {
      position: [CAFE_PROPS.teaCounter[0] + 0.9, 0, CAFE_PROPS.teaCounter[2]],
      yaw: 0,
      pitch: 0,
      actionState: 'idle',
    });
    await new Promise((r) => setTimeout(r, 30));

    for (const bev of ['oralet_orange', 'oralet_kiwi', 'turkish_coffee'] as const) {
      const propsPromise = waitForEvent<WorldPropsState>(host, 'props:state', (p) =>
        p.glasses.some((g) => g.beverage === bev && g.fillLevel === 1)
      );
      const prepAck = await host.emitWithAck('beverage:prepare', { beverage: bev });
      expect(prepAck.ok).toBe(true);
      const updatedProps = await propsPromise;
      expect(updatedProps.glasses.some((g) => g.beverage === bev && g.fillLevel === 1)).toBe(true);
    }
  });

  it('handles tespih pickup, rhythmic click broadcast, and release on disconnect', async () => {
    const { port } = await bootServer();
    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await c1.emitWithAck('room:create', { playerName: 'Ahmet' });
    if (!createRes.ok) throw new Error(createRes.error);
    const joinRes = await c2.emitWithAck('room:join', {
      roomCode: createRes.roomCode,
      playerName: 'Mehmet',
    });
    expect(joinRes.ok).toBe(true);

    c1.emit('world:pose', {
      position: [CAFE_PROPS.zigonSehpa[0], 0, CAFE_PROPS.zigonSehpa[2]],
      yaw: 0,
      pitch: 0,
      actionState: 'idle',
    });
    await new Promise((r) => setTimeout(r, 30));

    const pickTespihAck = await c1.emitWithAck('prop:pickup', {
      kind: 'tespih',
      id: 'main_tespih',
    });
    expect(pickTespihAck.ok).toBe(true);

    const tespihClickPromise = waitForEvent<EnvEffectPayload>(
      c2,
      'env:effect',
      (fx) => fx.kind === 'tespih_clicked' && fx.actorId === createRes.playerId
    );
    const clickAck = await c1.emitWithAck('social:tespih_click');
    expect(clickAck.ok).toBe(true);
    await tespihClickPromise;

    // c1 koparsa veya ayrılırsa tespih sehpaya otomatik bırakılmalı
    const releasedEnvPromise = waitForEvent<CafeEnvironmentState>(
      c2,
      'env:state',
      (e) => e.tespihHolderId === null
    );
    const roomSyncPromise = waitForEvent<RoomPublicState>(
      c2,
      'room:state',
      (r) => r.env.tespihHolderId === null
    );
    await c1.emitWithAck('room:leave');
    await Promise.all([releasedEnvPromise, roomSyncPromise]);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import {
  computeRadioElapsedSec,
  FALLBACK_RADIO_TRACKS,
  shuffleTracksNoImmediateRepeat,
  type ClientToServerEvents,
  type RadioSyncState,
  type RadioTrack,
  type ServerToClientEvents,
} from '@kafe101/shared';
import { loadRadioTrackCatalog, RadioManager } from '../radio/radio-manager.js';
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

const SAMPLE_TRACKS: readonly RadioTrack[] = [
  { id: 't1', title: 'Birinci Plak', file: 't1.mp3', url: '/audio/radio/t1.mp3', durationSec: 0.14 },
  { id: 't2', title: 'İkinci Plak', file: 't2.mp3', url: '/audio/radio/t2.mp3', durationSec: 0.14 },
  { id: 't3', title: 'Üçüncü Plak', file: 't3.mp3', url: '/audio/radio/t3.mp3', durationSec: 0.14 },
];

describe('Synchronized Kahvehane Radio (RadioManager & Socket.IO)', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('shuffles via Fisher-Yates without repeating the last played track at cycle boundaries', () => {
    let lastId: string | null = null;
    for (let cycle = 0; cycle < 25; cycle += 1) {
      const shuffled: RadioTrack[] = shuffleTracksNoImmediateRepeat(SAMPLE_TRACKS, lastId);
      expect(shuffled).toHaveLength(SAMPLE_TRACKS.length);
      if (lastId) {
        expect(shuffled[0]!.id).not.toBe(lastId);
      }
      lastId = shuffled[shuffled.length - 1]!.id;
    }
  });

  it('falls back safely to built-in nostalgia channels when catalog is empty or missing', () => {
    const tracks = loadRadioTrackCatalog('C:/nonexistent/path/tracks.json', []);
    expect(tracks.length).toBe(FALLBACK_RADIO_TRACKS.length);
    expect(tracks.every((t) => t.isFallback && t.url === null && t.durationSec > 0)).toBe(true);
  });

  it('automatically advances to the next shuffled track and preserves paused elapsed offset on toggle', async () => {
    let clockMs = 1_000_000;
    const syncs: RadioSyncState[] = [];
    const manager = new RadioManager({
      tracks: [
        { id: 'a', title: 'A', file: null, url: null, durationSec: 0.08, isFallback: true },
        { id: 'b', title: 'B', file: null, url: null, durationSec: 0.08, isFallback: true },
        { id: 'c', title: 'C', file: null, url: null, durationSec: 0.08, isFallback: true },
      ],
      now: () => clockMs,
      onSync: (s) => syncs.push(s),
    });
    cleanups.push(() => manager.destroy());

    const firstState = manager.getState();
    expect(firstState.isPlaying).toBe(true);

    // Pause 35ms into track -> elapsed should stay ~0.035s on resume
    clockMs += 35;
    const paused = manager.toggle();
    expect(paused.isPlaying).toBe(false);
    expect(paused.changeReason).toBe('toggle');

    clockMs += 5000; // wall clock advances while paused; elapsed stays frozen
    const resumed = manager.toggle();
    expect(resumed.isPlaying).toBe(true);
    const elapsedAfterResume = computeRadioElapsedSec(resumed, clockMs);
    expect(elapsedAfterResume).toBeCloseTo(0.035, 2);

    // Wait for natural auto-advance
    await new Promise((r) => setTimeout(r, 150));
    const autoSync = syncs.find((s) => s.changeReason === 'auto_next');
    expect(autoSync).toBeDefined();
    expect(autoSync!.currentTrackId).not.toBe(firstState.currentTrackId);
  });

  it('synchronizes late joiners to mid-track elapsed seconds and broadcasts radio:toggle / radio:next to all players', async () => {
    let server: KafeServerInstance | null = createKafeServer({
      timing: {
        radioTracks: [
          {
            id: 'long_1',
            title: 'Kadıköy Tramvayı',
            file: 'kadikoy.mp3',
            url: '/audio/radio/kadikoy.mp3',
            durationSec: 60,
          },
          {
            id: 'long_2',
            title: 'Üsküdar Sabahı',
            file: 'uskudar.mp3',
            url: '/audio/radio/uskudar.mp3',
            durationSec: 60,
          },
        ],
      },
    });
    const port = await server.listen(0);
    cleanups.push(async () => {
      if (server) {
        await server.close();
        server = null;
      }
    });

    const host = await connectClient(port);
    cleanups.push(() => {
      host.disconnect();
    });

    const createAck = await new Promise<{
      ok: boolean;
      roomCode?: string;
      room?: { radio: RadioSyncState };
    }>((resolve) => {
      host.emit('room:create', { playerName: 'Ahmet' }, (res) => resolve(res as never));
    });
    expect(createAck.ok).toBe(true);
    const roomCode = createAck.roomCode!;
    const initialTrackId = createAck.room!.radio.currentTrackId;

    // Wait ~180ms so the track progresses before 2nd player joins
    await new Promise((r) => setTimeout(r, 180));

    const guest = await connectClient(port);
    cleanups.push(() => {
      guest.disconnect();
    });

    const guestSyncPromise = waitForEvent<RadioSyncState>(guest, 'radio:sync');
    const joinAck = await new Promise<{ ok: boolean }>((resolve) => {
      guest.emit('room:join', { roomCode, playerName: 'Mehmet' }, (res) => resolve(res));
    });
    expect(joinAck.ok).toBe(true);

    const guestSync = await guestSyncPromise;
    expect(guestSync.currentTrackId).toBe(initialTrackId);
    const guestElapsed = (guestSync.serverTimeMs - guestSync.trackStartedAt) / 1000;
    expect(guestElapsed).toBeGreaterThanOrEqual(0.14);

    // Host presses [R] (radio:next) -> both clients receive synchronized next track
    const hostNextPromise = waitForEvent<RadioSyncState>(
      host,
      'radio:sync',
      (s) => s.changeReason === 'skip'
    );
    const guestNextPromise = waitForEvent<RadioSyncState>(
      guest,
      'radio:sync',
      (s) => s.changeReason === 'skip'
    );
    const nextAck = await new Promise<{ ok: boolean }>((resolve) => {
      host.emit('radio:next', (res) => resolve(res));
    });
    expect(nextAck.ok).toBe(true);

    const [hostNext, guestNext] = await Promise.all([hostNextPromise, guestNextPromise]);
    expect(hostNext.currentTrackId).not.toBe(initialTrackId);
    expect(guestNext.currentTrackId).toBe(hostNext.currentTrackId);

    // Guest presses [E] (radio:toggle) -> pauses for everyone
    const hostPausePromise = waitForEvent<RadioSyncState>(
      host,
      'radio:sync',
      (s) => s.changeReason === 'toggle' && !s.isPlaying
    );
    const toggleAck = await new Promise<{ ok: boolean }>((resolve) => {
      guest.emit('radio:toggle', (res) => resolve(res));
    });
    expect(toggleAck.ok).toBe(true);
    const pausedSync = await hostPausePromise;
    expect(pausedSync.isPlaying).toBe(false);
  });
});

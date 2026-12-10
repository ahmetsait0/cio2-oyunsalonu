# KAFE 101 — Sistem ve Teknik Mimari (`ARCHITECTURE.md`)

> **Proje:** KAFE 101 — 3D First-Person Türk Kahvehanesi Sosyal Simülasyonu & Tam Kurallı 101 Okey  
> **Durum:** Tasarım Spesifikasyonu (Uygulama Öncesi Tek Doğruluk Kaynağı)  
> **İlgili Dokümanlar:** [`OKEY_101_RULES.md`](./OKEY_101_RULES.md) · [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md)

---

## 1. Üst Düzey Sistem Topolojisi

**KAFE 101**, tarayıcı tabanlı, 4 oyunculu, **sunucu-yetkili (server-authoritative)** bir çok oyunculu 3D uygulamadır. İstemci uygulaması Vercel üzerinde yayınlanırken, gerçek zamanlı oyun ve fizik doğrulaması yapan Node.js + Socket.io sunucusu geliştiricinin yerel makinesinde (`localhost:3001`) çalışır ve **Cloudflare Tunnel** aracılığıyla güvenli `wss://` bağlantısı sunar.

```mermaid
flowchart LR
    subgraph Clients["Oyuncu Tarayicilari (Next.js App Router on Vercel)"]
        Lobby["Giris Ekrani & Dinamik Sunucu Ayari"]
        Scene["Three.js / R3F + Drei + Rapier FPS"]
        Stores["Zustand (Reactive UI + Transient 60fps)"]
        Audio["Web Audio API (HRTF PannerNode)"]
        RTC["WebRTC Mesh (P2P Sesli Sohbet)"]
        SockClient["Socket.io Client"]
    end

    Tunnel["Cloudflare Tunnel (https / wss)"]

    subgraph LocalServer["Yerel Authoritative Sunucu (apps/server :3001)"]
        Express["Express HTTP (/health, CORS)"]
        SocketIO["Socket.io Server + Zod Validator"]
        RoomMgr["RoomManager & ReconnectManager"]
        OkeyEngine["@kafe101/okey-engine (Saf TS)"]
        BotAgent["OkeyBotAgent (Bos Koltuk / Devralma)"]
        DiceSim["DicePhysicsService (Headless Rapier3D)"]
        WorldMgr["WorldStateManager (Poz, Cay, Sosyal)"]
        Signal["SignalingService (WebRTC SDP/ICE)"]
    end

    SockClient <-->|"WSS (Socket.io)"| Tunnel
    Tunnel <-->|"WS (localhost:3001)"| SocketIO
    Lobby -.->|"GET /health (Gecikme Testi)"| Tunnel
    Tunnel -.-> Express

    SocketIO --> RoomMgr
    SocketIO --> WorldMgr
    SocketIO --> Signal
    RoomMgr --> OkeyEngine
    RoomMgr --> BotAgent
    RoomMgr --> DiceSim
    RTC <-->|"P2P Audio (STUN/TURN)"| RTC
    RTC --> Audio
```

### Temel Mimari İlkeler

1. **Tek Doğruluk Kaynağı (Server-Authoritative):** 101 Okey kuralları, taş dağıtımı, gizli eller, ceza tespiti, fiziksel zar sonucu, çaydanlık/bardak sahipliği ve şaplak cooldown kontrolleri yalnızca sunucuda kesinleşir.
2. **Sıfır-Bağımlılık Kural Motoru:** `packages/okey-engine` hiçbir tarayıcı, Node.js, Socket.io veya Three.js bağımlılığı içermez; hem sunucu tarafından çalıştırılır hem de Vitest ile milisaniyeler içinde deterministik olarak test edilir.
3. **60 FPS Transient Döngüsü:** 20 Hz ağ pozisyon paketleri React state'ini tetiklemez; Zustand transient store'a yazılır ve R3F `useFrame` döngüsünde interpolasyonla uygulanır.
4. **Prosedürel-İlk, `.glb`-Hazır 3D Katman:** Tüm mobilya, taş, çay takımı ve avatarlar başlangıçta prosedürel Three.js geometrisiyle eksiksiz çalışır; `AssetRegistry` üzerinden tek satırla `.glb` modellere geçirilebilir.

---

## 2. Monorepo Klasör Şeması ve Paket Yapısı

Ek araç zorunluluğu olmadan kök dizinde `npm install` ve `npm run dev:server` çalışabilmesi için **npm workspaces** kullanılır (`Node.js >= 22`, `npm >= 10`).

```text
cio2-oyunsalonu/
├── package.json                        # Root workspaces: ["apps/*", "packages/*"] + tek komut scriptleri
├── tsconfig.base.json                  # Ortak strict TypeScript ayarları
├── .gitignore
├── docs/
│   ├── ARCHITECTURE.md                 # Bu doküman
│   ├── OKEY_101_RULES.md               # 101 Okey kuralları, FSM, veri modelleri, Bot & test matrisi
│   └── IMPLEMENTATION_PLAN.md          # Faz 0 - Faz 8 aşamalı geliştirme planı
│
├── packages/
│   ├── okey-engine/                    # @kafe101/okey-engine (Saf TypeScript, 0 runtime dep)
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vitest.config.ts
│   │   └── src/
│   │       ├── index.ts                # Genel dışa aktarımlar
│   │       ├── types.ts                # Tile, Meld, MatchConfig, GameState, GameAction tipleri
│   │       ├── constants.ts            # Renkler, sayılar, varsayılan kurallar ve cezalar
│   │       ├── rng.ts                  # Deterministik Mulberry32 PRNG (test edilebilir karıştırma)
│   │       ├── deck.ts                 # 106 taş üretimi, gösterge/okey çözümleme, dağıtım
│   │       ├── validator.ts            # Seri, grup, çift doğrulama, wildcard slot çözümü, işlek tespiti
│   │       ├── sorter.ts               # Otomatik sıralama (sortByRun, sortByPairs) + açma önizleme
│   │       ├── scorer.ts               # Ceza ve tur sonu/maç sonu puanlama motoru
│   │       ├── engine.ts               # Saf durum makinesi reducer (applyAction, projectStateForSeat)
│   │       ├── bot.ts                  # OkeyBotAgent (boş koltuk & bağlantı kopması devralma)
│   │       └── __tests__/              # Kapsamlı Vitest birim ve tam maç simülasyon testleri
│   │
│   └── shared/                         # @kafe101/shared (Ağ kontratları, Zod şemaları, 3D sabitler)
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── world-types.ts          # Transform3D, PlayerPosture, TeapotState, TeaCupState, EmoteType
│           ├── protocol.ts             # ClientToServerEvents, ServerToClientEvents, DiceTrajectoryFrame
│           ├── schemas.ts              # Gelen tüm istemci paketleri için Zod runtime şemaları
│           └── cafe-layout.ts          # Oda ölçüleri, koltuk koordinatları, masa ve soba sabitleri
│
└── apps/
    ├── server/                         # @kafe101/server (Node.js + TS + Express + Socket.io)
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── .env.example
    │   └── src/
    │       ├── index.ts                # HTTP + Socket.io giriş noktası, CORS, zarif kapanış
    │       ├── config.ts               # PORT, ALLOWED_ORIGINS, zamanlayıcı ve oda ayarları
    │       ├── cors.ts                 # localhost + *.vercel.app dinamik CORS doğrulayıcı
    │       ├── rooms/
    │       │   ├── room-manager.ts     # Oda oluşturma/katılma, koltuk ve bot yönetimi
    │       │   ├── game-session.ts     # Okey engine sarmalayıcı, tur zamanlayıcı, maskeli yayın
    │       │   └── reconnect-manager.ts# ReconnectToken, 90s grace timer, 20s bot devralma koruması
    │       ├── physics/
    │       │   └── dice-physics.ts     # Headless @dimforge/rapier3d-compat 2 zar simülatörü
    │       ├── world/
    │       │   ├── world-state.ts      # 20 Hz oyuncu pozları, oturma/kalkma, çay durumu, şaplak
    │       │   └── tea-simulation.ts   # Soba üzeri demlenme tick döngüsü (1 Hz)
    │       └── rtc/
    │           └── signaling.ts        # WebRTC mesh SDP offer/answer & ICE aracısı
    │
    └── web/                            # @kafe101/web (Next.js App Router — Vercel dağıtımı)
        ├── package.json
        ├── next.config.ts              # transpilePackages: ['@kafe101/okey-engine', '@kafe101/shared']
        ├── tailwind.config.ts
        ├── tsconfig.json
        ├── .env.example                # NEXT_PUBLIC_WS_URL
        ├── public/
        │   └── assets/
        │       ├── models/             # İleride eklenecek .glb modelleri (AssetRegistry ile)
        │       └── audio/              # Opsiyonel .ogg/.mp3 efektler (yoksa Web Audio sentez yedeği)
        └── src/
            ├── app/
            │   ├── layout.tsx
            │   ├── page.tsx            # Giriş/Lobi & dinamik sunucu ayarı + 3D sahneye geçiş
            │   └── globals.css
            ├── lib/
            │   ├── server-connection.ts# ?server= -> localStorage -> NEXT_PUBLIC_WS_URL çözümleyici
            │   ├── socket-client.ts    # Tipli Socket.io sarmalayıcı + reconnectToken yönetimi
            │   ├── spatial-audio.ts    # Web Audio API 3D PannerNode + prosedürel ses sentezleyici
            │   └── webrtc-mesh.ts      # 4 oyunculu P2P sesli sohbet + PannerNode bağlantısı
            ├── stores/
            │   ├── use-game-store.ts   # SanitizedGameState, skor tablosu, oda/lobi durumu
            │   ├── use-world-store.ts  # Çay, etkileşim prompt'u, yerel duruş, oturum durumu
            │   ├── use-transient-store.ts # React dışı 20Hz->60fps pozisyon/rotasyon/zar tamponları
            │   └── use-ui-store.ts     # Menü, ayarlar, bildirim toast'ları, ses durumu
            ├── interaction/
            │   ├── types.ts            # IInteractable, InteractionContext, InteractionPrompt
            │   └── registry.ts         # Raycast hedef çözümleyici & E/G etkileşim yöneticisi
            ├── assets/
            │   ├── registry.ts         # AssetRegistry (procedural <-> gltf eşleme ve soketler)
            │   └── ModelSlot.tsx       # ErrorBoundary + Suspense destekli model yükleyici bileşen
            ├── scene/
            │   ├── CafeCanvas.tsx      # Dynamic client-only R3F <Canvas> + <Physics> kökü
            │   ├── environment/        # Kahvehane duvarlar, zemin, soba, çay ocağı, masa, saat, ışıklar
            │   ├── player/             # FpsController, SeatedCameraRig, RemoteAvatar, FirstPersonHand
            │   ├── okey/               # OkeyTable3D, TileRack3D, TileMesh, DragController, DicePlayback
            │   └── props/              # Teapot3D, TeaGlass3D, TeaTray3D, SlapEffectController
            └── components/
                ├── lobby/              # LobbyOverlay, ServerConfigPopover, RoomSettingsPanel
                └── hud/                # Crosshair, InteractionPromptHUD, OkeyActionBar, ScoreboardModal,
                                        # VoiceControls, DisconnectBanner, PauseMenu
```

### Paket Bağımlılık Akışı

```mermaid
flowchart TD
    Engine["@kafe101/okey-engine (0 runtime deps)"]
    Shared["@kafe101/shared (zod + engine types)"]
    Server["@kafe101/server (express, socket.io, rapier3d-compat)"]
    Web["@kafe101/web (next, r3f, drei, rapier, zustand, socket.io-client)"]

    Shared --> Engine
    Server --> Shared
    Server --> Engine
    Web --> Shared
    Web --> Engine
```

---

## 3. Bağlantı, CORS ve Dağıtım Mimarisi (Vercel + Cloudflare Tunnel)

### 3.1 Tek Komutla Sunucu Başlatma

Kök `package.json` dosyasında aşağıdaki scriptler tanımlanır:

```json
{
  "name": "kafe-101",
  "private": true,
  "workspaces": ["apps/*", "packages/*"],
  "scripts": {
    "dev:server": "npm --workspace=@kafe101/server run dev",
    "dev:web": "npm --workspace=@kafe101/web run dev",
    "dev": "concurrently -n SERVER,WEB -c yellow,cyan \"npm run dev:server\" \"npm run dev:web\"",
    "build": "npm --workspace=@kafe101/okey-engine run build && npm --workspace=@kafe101/shared run build && npm --workspace=@kafe101/server run build && npm --workspace=@kafe101/web run build",
    "typecheck": "npm --workspaces --if-present run typecheck",
    "test": "npm --workspace=@kafe101/okey-engine run test && npm --workspace=@kafe101/server run test"
  }
}
```

`npm run dev:server` çalıştığında sunucu `0.0.0.0:3001` üzerinde ayağa kalkar ve konsola hem yerel adresi hem de Cloudflare Tunnel için tek satırlık yardımcı komutu yazdırır:

```text
[KAFE 101 Server] Dinleniyor: http://localhost:3001
[KAFE 101 Server] Sağlık kontrolü: http://localhost:3001/health
[KAFE 101 Server] Cloudflare Tunnel: cloudflared tunnel --url http://localhost:3001
```

### 3.2 Sunucu CORS Politikası (`apps/server/src/cors.ts`)

Hem Express (`/health`) hem Socket.io sunucusu aynı köken doğrulayıcısını kullanır:

- `http://localhost:<port>` ve `http://127.0.0.1:<port>` (herhangi bir yerel port)
- `https://<herhangi-bir-alt-alan>.vercel.app` (üretim ve preview dağıtımları)
- `process.env.ALLOWED_ORIGINS` ortam değişkeninde virgülle tanımlanan özel alan adları (örn. özel domain)
- Origin başlığı olmayan sağlık kontrolü / CLI isteklerine izin verilir (`!origin => allow`).
- `credentials: true` etkindir; Socket.io taşımaları `transports: ['websocket', 'polling']` olarak yapılandırılır (Cloudflare Tunnel üzerinden ilk el sıkışma ve doğrudan WebSocket yükseltmesi sorunsuz çalışır).

### 3.3 İstemci Dinamik Sunucu Çözümleyici (`apps/web/src/lib/server-connection.ts`)

Frontend, bağlanacağı sunucu adresini **tam olarak şu öncelik sırasıyla** belirler:

| Öncelik | Kaynak | Açıklama |
| :---: | :--- | :--- |
| **1** | URL Parametresi (`?server=...`) | Örn. `https://kafe101.vercel.app/?server=wss://abc-xyz.trycloudflare.com`. Geçerli URL ise bağlantı kurulurken `localStorage`'a da kaydedilebilir ("Bu sunucuyu hatırla" seçeneğiyle). |
| **2** | `localStorage` (`kafe101_server_url`) | Kullanıcının giriş ekranındaki küçük sunucu ayarından kaydettiği adres. |
| **3** | Ortam Değişkeni (`NEXT_PUBLIC_WS_URL`) | Vercel ortam değişkenlerinde tanımlı varsayılan tünel/sunucu adresi. |
| **4** | Yerel Geliştirme Yedeği | Yalnızca `window.location.hostname === 'localhost'` veya `127.0.0.1` iken `http://localhost:3001`. |

**Normalizasyon Kuralları:**
- Kullanıcı `https://foo.trycloudflare.com` veya `wss://foo.trycloudflare.com` yazsa bile çözümleyici her ikisini de kabul eder:
  - Socket.io bağlantısı için `wss://` -> `https://` veya `ws://` -> `http://` taban URL'i (veya doğrudan `wss://`) normalize edilir; sondaki `/` temizlenir.
  - Sağlık/ping testi için aynı host'a `GET <http(s)://host>/health` isteği atılarak canlı durum ve gecikme (`ms`) gösterilir.
- **Gizli / Kompakt Ayar Alanı:** Giriş ekranının sağ üst veya alt köşesinde sade bir `Sunucu` göstergesi (yeşil/kırmızı durum noktası + ⚙️ ikonu) bulunur. Tıklandığında açılan küçük popover'da sunucu adresi tek tıkla güncellenebilir, test edilebilir veya varsayılana sıfırlanabilir.

---

## 4. Ağ Senkronizasyon Protokolü

Ağ trafiği iki ayrı kanala bölünür: **Olay Tabanlı Güvenilir RPC'ler** (101 Okey, çay, şaplak, oda, WebRTC) ve **Yüksek Frekanslı Dünya Poz Akışı** (20 Hz). Tüm istemci paketleri sunucuda **Zod** ile doğrulanır; şemaya uymayan paketler reddedilir ve hata kodu döndürülür.

### 4.1 Socket.io Olay Kontratları (`packages/shared/src/protocol.ts`)

```ts
export interface ClientToServerEvents {
  // Oda ve Bağlantı
  'room:create': (
    payload: { playerName: string; config?: Partial<MatchConfig> },
    ack: (res: RoomJoinAck) => void
  ) => void;
  'room:join': (
    payload: { roomCode: string; playerName: string; reconnectToken?: string },
    ack: (res: RoomJoinAck) => void
  ) => void;
  'room:add_bot': (payload: { seatIndex: PlayerSeatIndex }, ack: (res: BasicAck) => void) => void;
  'room:remove_bot': (payload: { seatIndex: PlayerSeatIndex }, ack: (res: BasicAck) => void) => void;
  'room:update_config': (payload: Partial<MatchConfig>, ack: (res: BasicAck) => void) => void;
  'room:start_match': (ack: (res: BasicAck) => void) => void;
  'room:next_round_ready': () => void;

  // 101 Okey Aksiyonları (Sunucu Yetkili)
  'okey:action': (payload: GameAction, ack: (res: ActionAck) => void) => void;
  'okey:roll_dice': (ack: (res: BasicAck) => void) => void;
  'okey:request_snapshot': () => void;

  // 3D Dünya Pozisyonu (20 Hz, volatile)
  'world:pose': (payload: PlayerPosePacket) => void;

  // Modüler Etkileşim & Çay
  'world:interact': (
    payload: { targetId: string; secondary?: boolean },
    ack: (res: InteractAck) => void
  ) => void;
  'world:stand_up': (ack: (res: BasicAck) => void) => void;
  'world:sip_tea': (ack: (res: BasicAck) => void) => void;
  'world:drop_held_item': (payload: { targetSlotId?: string }, ack: (res: BasicAck) => void) => void;

  // Sosyal Etkileşimler
  'social:slap': (payload: { targetPlayerId: string }, ack: (res: BasicAck) => void) => void;
  'social:emote': (payload: { emote: EmoteType }) => void;
  'social:chat': (payload: { text: string }) => void;

  // WebRTC Signaling (Mesh Sesli Sohbet)
  'rtc:offer': (payload: { toPlayerId: string; sdp: RTCSessionDescriptionInit }) => void;
  'rtc:answer': (payload: { toPlayerId: string; sdp: RTCSessionDescriptionInit }) => void;
  'rtc:ice': (payload: { toPlayerId: string; candidate: RTCIceCandidateInit }) => void;
  'rtc:voice_state': (payload: { speaking: boolean; muted: boolean }) => void;
}

export interface ServerToClientEvents {
  // Oda & Bağlantı
  'room:state': (payload: RoomPublicState) => void;
  'room:player_connection': (payload: {
    playerId: string;
    status: 'CONNECTED' | 'RECONNECTING' | 'BOT_TAKEOVER';
    graceDeadlineMs?: number;
  }) => void;

  // 101 Okey (Kişiye Özel Maskelenmiş Snapshot + Olaylar)
  'okey:snapshot': (payload: SanitizedGameState) => void;
  'okey:events': (payload: { seq: number; events: DomainEvent[] }) => void;
  'okey:dice_trajectory': (payload: DiceRollBroadcast) => void;

  // 3D Dünya Senkronizasyonu
  'world:snapshot': (payload: WorldStateSnapshot) => void;
  'world:poses_snapshot': (payload: { serverTimeMs: number; poses: RemotePoseEntry[] }) => void;
  'world:tea_update': (payload: { teapot: TeapotState; cups: TeaCupState[] }) => void;
  'world:posture_update': (payload: { playerId: string; posture: PlayerPosture; seatIndex: PlayerSeatIndex | null }) => void;

  // Sosyal Olaylar
  'social:slapped': (payload: {
    attackerId: string;
    targetId: string;
    direction: [number, number, number];
    serverTimeMs: number;
  }) => void;
  'social:emote': (payload: { playerId: string; emote: EmoteType; serverTimeMs: number }) => void;
  'social:chat': (payload: { playerId: string; senderName: string; text: string; serverTimeMs: number }) => void;

  // WebRTC Signaling
  'rtc:offer': (payload: { fromPlayerId: string; sdp: RTCSessionDescriptionInit }) => void;
  'rtc:answer': (payload: { fromPlayerId: string; sdp: RTCSessionDescriptionInit }) => void;
  'rtc:ice': (payload: { fromPlayerId: string; candidate: RTCIceCandidateInit }) => void;
  'rtc:voice_state': (payload: { playerId: string; speaking: boolean; muted: boolean }) => void;
}
```

### 4.2 Oyun ve Yeniden Bağlanma Akışı

```mermaid
sequenceDiagram
    participant C as Istemci (Seat 0)
    participant S as Sunucu (apps/server)
    participant E as okey-engine
    participant D as Rapier3D Dice

    C->>S: room:join { roomCode, playerName }
    S-->>C: ack { playerId, reconnectToken, seatIndex: 0 }
    S-->>C: room:state + world:snapshot + okey:snapshot

    Note over C,S: 4 koltuk doldu (Oyuncu/Bot) -> Mac Baslar
    C->>S: okey:roll_dice
    S->>D: simulateTwoDice(seed) (~2ms)
    D-->>S: frames[90], die1, die2
    S->>E: applyAction(RESOLVE_DICE)
    S-->>C: okey:dice_trajectory (4 istemciye yayin)
    S-->>C: okey:snapshot (DEALING -> PLAYING, kisiye ozel maskeli)

    Note over C,S: Oyuncu baglantisi kopar!
    C--xS: Socket Disconnect
    S-->>S: ReconnectManager (90s grace + 20s turn guard)
    C->>S: room:join { roomCode, reconnectToken }
    S-->>C: okey:snapshot + world:snapshot (kesintisiz devam)
```

### 4.3 Pozisyon İnterpolasyonu ve Transient Zustand

- **Gönderim (İstemci -> Sunucu):** `20 Hz` (`50 ms` aralık), yalnızca pozisyon `> 0.005 m` veya bakış açısı `> 0.01 rad` değiştiğinde (ya da `1 sn` heartbeat ile) `socket.volatile.emit('world:pose', ...)` gönderilir.
- **Doğrulama (Sunucu):** Sunucu gelen pozisyonun kahvehane sınırları (`X: [-5.7, 5.7]`, `Y: [0, 3.4]`, `Z: [-4.7, 4.7]`) içinde olduğunu ve hızın sprint üst sınırını aşmadığını doğrular; tüm oda üyelerine `20 Hz` toplu `world:poses_snapshot` yayınlar.
- **İnterpolasyon (İstemci `useFrame`):**
  - Gelen poz paketleri `useTransientStore.getState().pushPoseSnapshot(...)` ile **React yeniden render'ı olmadan** her uzak oyuncu için 8 elemanlı bir zaman damgalı ring buffer'a yazılır.
  - Render zamanı `renderTime = estimatedServerTime - 100ms` (100 ms interpolasyon gecikmesi) olarak alınır.
  - `t0 <= renderTime <= t1` aralığındaki iki paket arasında `position` için `Vector3.lerp`, `yaw/pitch` için en kısa açı interpolasyonu (`lerpAngle`) uygulanır.
  - Ağ gecikmesi `100 ms`'yi aşarsa en fazla `150 ms` doğrusal ekstrapolasyon yapılır, ardından poz sabitlenerek ışınlanma (rubber-banding) engellenir.

### 4.4 Anti-Cheat Durum Maskeleme (`projectStateForSeat`)

Sunucu her `okey:snapshot` gönderiminde her soket için ayrı bir `SanitizedGameState` üretir:
- İlgili oyuncunun kendi `hand: Tile[]` dizisi eksiksiz gönderilir.
- Diğer 3 oyuncunun el taşları **asla** gönderilmez; yalnızca `handCount: number`, `openedType`, `roundPenalty`, `totalScore` gönderilir.
- Orta destedeki kapalı taş dizisi **asla** gönderilmez; yalnızca `deckRemainingCount: number` gönderilir.
- Yalnızca `ROUND_END` aşamasında şeffaflık ve skor doğrulaması için tüm oyuncuların elleri açılır (`revealedHands`).

---

## 5. Bağlantı Kopma Koruması (`ReconnectManager`)

4 oyunculu uzun bir 101 Okey maçında bir oyuncunun internetinin kesilmesi masayı kilitlememelidir:

1. **Oturum Kimliği:** Odaya katılan her istemciye benzersiz bir `reconnectToken` verilir ve tarayıcıda `sessionStorage` (`kafe101_session_<roomCode>`) içinde saklanır.
2. **Bağlantı Koptuğunda:**
   - Oyuncunun koltuk sahipliği, ıstakasındaki taşlar ve puanı sunucuda **tamamen korunur**.
   - Durum `RECONNECTING` olarak güncellenir ve `90 saniyelik` geri dönüş penceresi başlar; diğer oyunculara HUD'da geri sayım gösterilir.
3. **Sıra Kilitlenmesi Koruması (`Turn-Deadlock Guard`):**
   - Sıra kopan oyuncudaysa (veya kopukken ona gelirse) `20 saniyelik` acil dönüş sayacı başlar.
   - `20 sn` içinde dönmezse sunucudaki `OkeyBotAgent` geçici olarak **güvenli minimal hamle** (ortadan çek -> işlek olmayan, Gerçek Okey olmayan en yüksek değerli taşı at; açma/riskli hamle yapma) gerçekleştirerek sırayı ilerletir.
4. **Yeniden Bağlanma:**
   - Oyuncu `90 sn` içinde sayfayı yenileyip veya yeniden bağlanıp aynı `reconnectToken` ile `room:join` gönderirse soket anında koltuğuna bağlanır, tam `okey:snapshot` + `world:snapshot` gönderilir ve kaldığı yerden devam eder.
5. **Süre Dolumu (`> 90 sn`):**
   - Koltuk `BOT_TAKEOVER` moduna geçer (sunucu botu tam 101 stratejisiyle maçı sürdürür) ve oda sahibine aynı koltuğu yeni bir oyuncuya devretme veya botla devam etme seçeneği sunulur.

---

## 6. Yaşayan 3D Türk Kahvehanesi, Fizik ve Zar Sistemi

### 6.1 Mekân Koordinat Haritası (`1 birim = 1 metre`)

Kahvehane iç mekânı: **`12.0 m` (X: `-6..+6`) × `3.8 m` (Y: `0..3.8`) × `10.0 m` (Z: `-5..+5`)**.

| Nesne | Konum `(x, y, z)` | Boyut / Yön | Notlar |
| :--- | :---: | :---: | :--- |
| **Ana 101 Okey Masası** | `(0, 0, 0)` | `1.45 × 0.76 × 1.45 m` | Yeşil çuha yüzey, ahşap kenarlık, 4 bardak altlığı yuvası |
| **Koltuk 0 (Güney)** | `(0, 0, +1.15)` | Kuzeye (`-Z`) bakar | Saat yönü tersi akış: Solu Batı (Seat 3), Sağı Doğu (Seat 1) |
| **Koltuk 1 (Doğu)** | `(+1.15, 0, 0)` | Batıya (`-X`) bakar | Solu Güney (Seat 0), Sağı Kuzey (Seat 2) |
| **Koltuk 2 (Kuzey)** | `(0, 0, -1.15)` | Güneye (`+Z`) bakar | Solu Doğu (Seat 1), Sağı Batı (Seat 3) |
| **Koltuk 3 (Batı)** | `(-1.15, 0, 0)` | Doğuya (`+X`) bakar | Solu Kuzey (Seat 2), Sağı Güney (Seat 0) |
| **Odun Sobası** | `(-4.6, 0, -3.6)` | `0.65 × 0.95 × 0.65 m` | Üstünde `stove_tea_slot`, kor ışığı + duman parçacığı + boru |
| **Çay Ocağı Tezgâhı** | `(-5.1, 0, +1.4)` | `1.0 × 0.92 × 3.4 m` | Çaydanlık, ince belli bardak rafı, tabaklar, tepsi, bakır kazan |
| **Yan Masa 1 (Tavla)** | `(+3.9, 0, -3.1)` | Ø `0.95 m`, `H: 0.75 m` | Dekoratif tavla takımı + 2 ahşap sandalye |
| **Yan Masa 2 (Gazete)** | `(+3.9, 0, +2.8)` | Ø `0.95 m`, `H: 0.75 m` | Gazete, kül tablası, 2 ahşap sandalye |
| **Giriş Kapısı** | `(0, 0, +4.95)` | `1.3 × 2.3 m` | Buzlu camlı ahşap kahvehane kapısı ("KAFE 101" yazısı) |
| **Pencereler (Doğu/Güney)** | `x = +5.95` & `z = +4.95` | `1.8 × 2.0 m` | Ahşap kayıtlı, tül perde, akşamüstü sıcak güneş huzmesi |
| **Duvar Saati** | `(0, 2.55, -4.92)` | Ø `0.42 m` | Sunucu saatine bağlı çalışan akrep/yelkovan + tiktak sesi |
| **Duvar Tabloları** | Kuzey / Batı / Doğu duvarlar | 4 adet çerçeve | Prosedürel CanvasTexture vintage kahvehane & İstanbul illüstrasyonları |

> **Koltuk Sıra Yönü (Kritik 3D Eşleme):** Türk 101 Okey'de oyun **saat yönünün tersine (sağa doğru)** ilerler: `nextSeat = (seat + 1) % 4`. Güneyde oturan Seat 0, taşını **sağına** (Seat 1 yönüne) atar ve **solundan** (Seat 3'ün attığı yığından) yandan taş alabilir. Bu yönlendirme hem 3D masa atış bölgelerinde hem de `okey-engine` indekslemesinde birebir eşleştirilmiştir.

### 6.2 Aydınlatma ve Atmosfer

- **Genel Atmosfer:** Sıcak akşamüstü/akşam Türk kahvehanesi paleti (`#2b1e16` koyu ceviz ahşap lambri, `#e8d8be` sıcak sıva duvar, `#1e5c3a` okey masası çuhası).
- **Işık Bütçesi (Maksimum 4 dinamik ışık):**
  1. `hemisphereLight`: Sıcak tavan (`#ffe6c2`, `0.55`) / koyu zemin (`#3b2a1e`).
  2. Ana Okey masası üzerindeki sarkıt lamba: `spotLight` / `pointLight` (`#ffcf8b`, gölge haritası yalnızca bu ana ışıkta `1024×1024` — performans dostu).
  3. Odun sobası kor ışığı: `pointLight` (`#ff6a1a`, `useFrame`'de düşük frekanslı sinüs+noise titreşimi, gölgesiz).
  4. Pencerelerden süzülen akşamüstü dolgu ışığı: `directionalLight` (`#ffb36b`, düşük yoğunluk).
- **Tavan Lambaları & Pencere Camları:** Ek gerçek ışık yerine emissive materyal + hafif bloom/halo sprite ile ucuz ve sinematik görünüm.

### 6.3 Sunucu-Yetkili Fiziksel Zar Mimarisi (`DicePhysicsService`)

Fiziksel zarların hem gerçekçi yuvarlanması hem de 4 oyuncuda hilesiz biçimde birebir aynı sonucu vermesi için **Sunucu-Taraflı Headless Rapier3D** yaklaşımı kullanılır:

1. Sunucu (`apps/server/src/physics/dice-physics.ts`), başlangıçta tek bir hafif `@dimforge/rapier3d-compat` dünyası oluşturur: masa üstü düzlem collider'ı (`1.25 × 1.25 m`) + 4 düşük kenarlık duvarı + 2 adet küp zar rigid body'si (`0.022 m` kenar).
2. `okey:roll_dice` geldiğinde iki zara rastgele (kriptografik tohumlu) başlangıç pozisyonu, doğrusal itki (`impulse`) ve açısal hız (`angvel`) verilir.
3. Sunucu senkron olarak en fazla `180` fizik adımı (`60 Hz` = `3.0 sn`, zarlar durduğunda erken çıkış) koşturur — Node.js WASM'da bu işlem **~1.5–2.5 ms** sürer.
4. Zarlar durduğunda her zarın son quaternion'u ile 6 yerel yüzey normalinin (`±X, ±Y, ±Z`) dünya `+Y` vektörüyle iç çarpımı alınarak kesin üst yüz değeri `(die1: 1..6, die2: 1..6)` okunur.
5. Yörünge `30 Hz` anahtar kareler (`DiceTrajectoryFrame`: `{ t, d1Pos, d1Quat, d2Pos, d2Quat, impactStrength }`) olarak 4 istemciye yayınlanır.
6. İstemciler `useFrame` içinde bu anahtar kareleri interpole ederek 3D zarları pürüzsüz oynatır ve `impactStrength > threshold` karelerinde 3D uzamsal zar çarpma sesi çalar.

---

## 7. FPS Kontrolcü, Kamera Geçişi ve 3D Okey Etkileşimi

### 7.1 Oyuncu Duruş ve Kamera Durum Makinesi

```mermaid
stateDiagram-v2
    [*] --> STANDING: Odaya Giris (Pointer Lock)
    STANDING --> TRANSITIONING_TO_SEAT: "E - Otur (Bos/Kendi Koltugun)"
    TRANSITIONING_TO_SEAT --> SEATED: "0.45s cubic-out SLERP tamamlanir (Imlec serbest)"
    SEATED --> TRANSITIONING_TO_STAND: "F veya HUD 'Kalk' dugmesi"
    TRANSITIONING_TO_STAND --> STANDING: "0.35s kamera gecisi + Pointer Lock"
```

| Durum | Kontroller | İmleç & Kamera | Fizik |
| :--- | :--- | :--- | :--- |
| **`STANDING` (FPS)** | `WASD` yürü (`3.2 m/s`), `Shift` koş (`5.2 m/s`), `Space` zıpla, `E` etkileşim, `H` el sallama, `ESC` menü | Pointer Lock aktif; ekran ortası nişangâh + etkileşim etiketi | Rapier dinamik kapsül (`r=0.32m, h=1.72m`, kilitli rotasyon) |
| **`SEATED` (Masada)** | Sol tık/sürükle (taş, deste, zar, çay), **Sağ tık basılı tut** (etrafa bak: `yaw ±110°`, `pitch -55°..+45°`), `R` (ıstakaya odakla), `F` (kalk), `1/2` (seri/çift oto-sırala) | İmleç serbest; sağ tık bırakılınca kamera bakış açısını korur veya `R` ile ıstakaya yumuşakça döner | Kapsül kinematik olarak koltuk soketine sabitlenir |

### 7.2 Koltuk Sahipliği (`SeatOwnership`) ve Masadan Kalkma Garantisi

- Bir oyuncu bir koltuğa oturduğunda o maç boyunca `seatOwner[seatIndex] = playerId` olarak atanır.
- Oyuncu oyun ortasında `F` ile masadan kalkıp sobada çay demleyebilir, başka oyuncuya çay ikram edebilir veya şaplak atabilir.
- Bu sırada:
  - Okey eli, ıstakası ve sıra hakkı **hiçbir şekilde bozulmaz**.
  - Başka bir oyuncu onun koltuğuna oturamaz (`"Bu koltuk [OyuncuAdı] tarafından tutuluyor"`).
  - Sıra ayaktaki oyuncuya geldiğinde ekranın üstünde beliren yumuşak bir bildirim + masa yönünden gelen uzamsal zil sesi (`"Sıra Sende! (45s) — Masaya dönüp otur"`) uyarı verir.

### 7.3 3D Istaka ve Taş Sürükle-Bırak Mimarisi

- Her koltuğun önünde 2 sıralı ahşap 3D ıstaka (`2 satır × 14 yuva = 28 yuva`) bulunur.
- **Taş Görselleştirme:** 106 taş için tek paylaşılan yuvarlatılmış dikdörtgen geometri + 4 renk × 13 sayı + Sahte Okey için önbelleklenmiş yüksek çözünürlüklü `CanvasTexture` atlası (draw-call patlamasını önler).
- **Sürükle-Bırak Mekaniği (`TileDragController`):**
  1. Istakadaki bir taşa sol tıklanıp sürüklendiğinde taş kamera yönüne hafifçe kaldırılır (`+0.04 m`) ve ıstaka eğik düzlemi ile masa üstü düzlemine raycast edilir.
  2. **Istaka İçi:** En yakın yuva vurgulanır; bırakıldığında taş o yuvaya geçer (doluysa kaydırma/yer değiştirme).
  3. **Masa Ortasına Sürükleme (Açma / İşleme):** Oyuncu bir taş grubunu (per) veya tek taşı (işleme) masa üzerindeki per bölgesine sürüklediğinde canlı geçerlilik önizlemesi (yeşil = geçerli per/işleme, kırmızı = geçersiz) gösterilir; bırakılınca `okey:action` sunucuya gönderilir.
  4. **Sağ Atma Alanına Sürükleme:** Masa sağ köşesindeki atma yuvasına bırakılan taş için `DISCARD_TILE` gönderilir (işlek/Okey uyarısı varsa 1 saniyelik görsel uyarı çerçevesi gösterilebilir).
  5. **Hızlı Tıklama Kısayolları:** Çift tıklama veya butonla `Seri Sırala`, `Çift Sırala`, `El Aç (101+)`, `Çift Aç (5+)`, `Ortadan Çek`, `Yandan Al` aksiyonları desteklenir.

---

## 8. Modüler `IInteractable` Mimarisi, Çay Sistemi ve Sosyal Etkileşimler

### 8.1 Ortak `IInteractable` Arayüzü (`apps/web/src/interaction/types.ts`)

Kahvehanedeki tüm etkileşimli nesneler tek bir kontratı uygular; FPS kamerasından `2.4 m` ileriye atılan raycast bu kayıt defterini sorgular:

```ts
export type InteractableKind =
  | 'chair'
  | 'stove_burner'
  | 'teapot'
  | 'tea_glass'
  | 'tea_tray'
  | 'coaster_slot'
  | 'okey_deck'
  | 'discard_pile'
  | 'player_avatar'
  | 'door';

export interface InteractionContext {
  localPlayerId: string;
  posture: PlayerPosture;
  heldItem: HeldItemRef | null;     // { kind: 'teapot' | 'tea_glass' | 'tea_tray', id: string }
  distance: number;
  world: WorldStateSnapshot;
  game: SanitizedGameState | null;
}

export interface InteractionPrompt {
  primaryKey: string;               // Varsayılan: 'E'
  primaryLabel: string;             // Örn: 'Otur', 'Çaydanlığı Al', 'Çay Doldur', 'Şaplak At'
  secondaryKey?: string;            // Örn: 'G'
  secondaryLabel?: string;          // Örn: 'Çay İkram Et'
  disabledReason?: string;          // Örn: 'Çay henüz demlenmedi (%45)'
}

export interface IInteractable {
  readonly id: string;
  readonly kind: InteractableKind;
  readonly maxDistance: number;
  getPrompt(ctx: InteractionContext): InteractionPrompt | null;
  canInteract(ctx: InteractionContext, secondary?: boolean): boolean;
  onInteract(ctx: InteractionContext, secondary?: boolean): void;
}
```

### 8.2 Çay Demleme, Doldurma, İçme ve İkram Yaşam Döngüsü

Tüm çay nesnelerinin durumu sunucuda `WorldStateManager` + `TeaSimulation` (1 Hz tick) tarafından yönetilir:

```ts
export interface TeapotState {
  id: 'main_teapot';
  location: 'counter' | 'stove' | 'held';
  holderId: string | null;
  waterLevel: number;               // 0..100 (her bardak dolumu -15)
  brewProgress: number;             // 0..100 (soba üzerindeyken +6.7/sn -> ~15 sn'de demlenir)
  temperature: number;              // 22..100 °C
  isBrewed: boolean;                // brewProgress >= 100 && waterLevel >= 15
}

export interface TeaCupState {
  id: string;                       // 'cup_0' .. 'cup_5'
  location: 'counter' | 'held' | 'coaster';
  holderId: string | null;
  coasterSlotId: string | null;     // 'seat_0_coaster' .. 'seat_3_coaster' | 'side_table_...'
  fillLevel: number;                // 0.0 .. 1.0 (her yudum -0.25)
  temperature: number;              // 22..95 °C (duman efekti > 65 °C)
}
```

**Etkileşim Akışı:**
1. **Çaydanlığı Al:** Çay ocağındaki çaydanlığa bak -> `[E] Çaydanlığı Al` (birinci şahıs sağ elde görünür).
2. **Sobada Demle:** Odun sobasının üst gözüne bak -> `[E] Sobaya Koy`. Sunucuda `brewProgress` artar; 3D sahnede çaydanlık ağzından buhar parçacıkları çıkar ve soba konumundan kısık kaynama uzamsal sesi çalar.
3. **Çay Doldur:** Demlenmiş çaydanlık eldeyken boş bir ince belli bardağa bak -> `[E] Çay Doldur`. Çaydanlık eğilme animasyonu, bardağın içinde kehribar rengi sıvı seviyesinin yükselişi (`fillLevel: 0 -> 1`) ve çay dökülme sesi (`pour_tea`) tetiklenir.
4. **Taşı, Masaya Koy, İç, İkram Et:**
   - Dolu bardağa bak -> `[E] Bardağı Al`.
   - Boş masa altlığına (`coaster_slot`) bak -> `[E] Masaya Bırak`.
   - Elde dolu bardak varken Sol Tık / `Q` -> **Çay İç** (yudum animasyonu, yudum sesi, `fillLevel -= 0.25`, boşalınca `Boş Bardak`).
   - Başka bir oyuncuya yakınken (`<= 2.2 m`) -> `[E] Çay İkram Et`: Hedef oyuncunun koltuğundaki boş altlığa (oturuyorsa) veya eline (ayaktaysa ve eli boşsa) çay bırakılır + bardak şıkırtısı & ikram bildirimi gider.

### 8.3 Sosyal Etkileşimler (Şaplak ve El Sallama)

- **Şaplak Atma (`social:slap`):**
  - El boşken başka bir oyuncuya `<= 1.8 m` mesafeden bakıldığında nişangâhta `[E] Şaplak At` çıkar.
  - Sunucu doğrulaması: `distance(attacker, target) <= 2.2 m` (ağ gecikmesi payı) ve oyuncu başına `3.0 sn` bekleme süresi (cooldown).
  - Görsel/İşitsel Geri Bildirim:
    - Saldıran: Birinci şahıs el savurma animasyonu.
    - Hedef: `0.35 sn` sönümlü trauma kamera sarsıntısı + hafif yana savrulma + kenarlarda anlık kırmızı flaş.
    - Tüm oyuncular: 3D avatar kol savurma + hedef avatar kafa/gövde geri tepme animasyonu + tam vuruş noktasından gelen 3D uzamsal şaplak sesi.
- **El Sallama (`social:emote`):** `H` tuşuyla `wave` (ayrıca `cheers`, `clap`) emotesi gönderilir; avatar sağ kolunu 1.4 sn sallar.

---

## 9. Modüler 3D `AssetRegistry` Mimarisi

Prosedürel mesh'lerle hızlı ve hafif başlangıç yapıp, ileride Blender'dan dışa aktarılan `.glb` dosyalarına sıfır kod değişikliğiyle geçmek için merkezi `AssetRegistry` kullanılır (`apps/web/src/assets/registry.ts`):

```ts
export type AssetId =
  | 'furniture.okey_table'
  | 'furniture.chair'
  | 'furniture.side_table'
  | 'furniture.tea_counter'
  | 'prop.wood_stove'
  | 'prop.teapot'
  | 'prop.tea_glass'
  | 'prop.tea_saucer'
  | 'prop.tea_tray'
  | 'prop.wall_clock'
  | 'okey.rack'
  | 'okey.tile'
  | 'okey.die'
  | 'character.patron';

export interface ColliderSpec {
  shape: 'cuboid' | 'cylinder' | 'capsule' | 'none';
  args: number[];
  offset?: [number, number, number];
}

export interface AssetDefinition {
  id: AssetId;
  mode: 'procedural' | 'gltf';
  gltfUrl?: string;                            // Örn: '/assets/models/teapot.glb'
  ProceduralComponent: React.FC<AssetRenderProps>;
  transformOffset: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  };
  sockets?: Record<string, [number, number, number]>; // Örn: { spout: [0.14, 0.12, 0] }
  collider: ColliderSpec;                      // Görselden bağımsız sabit fizik sınırı
}
```

**`<ModelSlot assetId="prop.teapot" />` Çalışma Şekli:**
1. `mode === 'procedural'` ise doğrudan `ProceduralComponent` render edilir.
2. `mode === 'gltf'` ve `gltfUrl` tanımlıysa `<Suspense>` + `<AssetErrorBoundary>` içinde `useGLTF(gltfUrl)` ile sahne klonlanıp `transformOffset` uygulanarak render edilir.
3. `.glb` yüklenemezse veya ağ hatası olursa uygulama çökmeden otomatik olarak `ProceduralComponent` yedeğine düşer.
4. Fizik collider'ları ve etkileşim soketleri (`seatAnchor`, `coaster`, `spout`) `AssetDefinition` üzerinde sabit tanımlandığı için görsel model değiştiğinde çarpışma ve animasyon hizası bozulmaz.

---

## 10. 3D Uzamsal Ses (Web Audio API) ve WebRTC Sesli Sohbet

### 10.1 Web Audio 3D Uzamsal Motor (`apps/web/src/lib/spatial-audio.ts`)

- Tekil `AudioContext` ilk kullanıcı etkileşiminde (lobi "Katıl" tıklaması) başlatılır (`resume()`).
- R3F `useFrame` döngüsünde `AudioListener` pozisyonu (`positionX/Y/Z`) ve bakış vektörü (`forwardX/Y/Z`, `upX/Y/Z`) aktif FPS/oturma kamerasından her karede güncellenir.
- Her 3D ses kaynağı bir `PannerNode` (`panningModel: 'HRTF'`, `distanceModel: 'inverse'`, `refDistance: 1.2`, `maxDistance: 14`, `rolloffFactor: 1.4`) üzerinden ana kazanç düğümüne bağlanır.
- **Ses Kaynakları (Dosya + Prosedürel Sentez Yedeği):**
  - *Sürekli Ortam:* Odun sobası çıtırtısı `(-4.6, 0.4, -3.6)`, çaydanlık kaynaması (dinamik çaydanlık konumu), duvar saati tiktakı `(0, 2.55, -4.92)`.
  - *Tek Seferlik Olaylar:* Taş tıklaması/çekme/atma, zar yuvarlanması, çay dökülmesi, yudumlama, şaplak, sıra zili, ceza uyarısı.
  - Harici `.ogg/.mp3` dosyaları opsiyoneldir; ilk sürümden itibaren Web Audio osilatör + filtrelenmiş gürültü sentezleyicileriyle tüm sesler çalışır.

### 10.2 4 Oyunculu WebRTC Mesh Konumsal Sesli Sohbet (`apps/web/src/lib/webrtc-mesh.ts`)

- En fazla 4 oyuncu olduğu için **Full Mesh** topolojisi (istemci başına en fazla 3 `RTCPeerConnection`, toplam en fazla 6 P2P ses kanalı) düşük gecikmeli ve sunucu bant genişliği maliyetsizdir.
- **Signaling:** Mevcut Socket.io bağlantısı üzerinden `rtc:offer`, `rtc:answer`, `rtc:ice` paketleri taşınır. Glare (eşzamanlı offer çakışması) önlemek için `playerId` alfabetik karşılaştırmasıyla "polite peer" kuralı uygulanır.
- **ICE Sunucuları:** Varsayılan public STUN (`stun:stun.l.google.com:19302`) + gerektiğinde `NEXT_PUBLIC_TURN_URL` / kimlik bilgileriyle opsiyonel TURN desteği.
- **Konumsal Bağlantı ve Chromium Workaround:**
  - Uzak oyuncunun `MediaStream`'i `ctx.createMediaStreamSource(stream)` -> `PannerNode` -> `GainNode` -> `ctx.destination` zincirine bağlanır.
  - **Kritik Tarayıcı Notu (Chrome/Chromium Bug #933677):** Chromium tabanlı tarayıcılarda uzak WebRTC `MediaStream` bir `<audio>` elementine bağlanmadığı sürece Web Audio `MediaStreamAudioSourceNode` sessiz kalır. Bu nedenle her uzak akış için gizli, **`muted = true`** bir `new Audio()` elementi oluşturularak `srcObject = stream` atanır; gerçek ses çıkışı yalnızca `PannerNode` üzerinden verilir (çift ses/eko oluşmaz).
  - Her uzak `PannerNode` konumu `useFrame` içinde ilgili avatarın baş pozisyonundan güncellenir.
- **Kullanıcı Kontrolleri:** Bas-Konuş (`V`), Mikrofon Aç/Kapa (`M`), ses seviyesi eşiği (konuşan avatarın üzerinde ses dalgası ikonu).

---

## 11. Performans Bütçesi ve Güvenlik

| Alan | Hedef / Kural | Uygulama Yöntemi |
| :--- | :--- | :--- |
| **Kare Hızı** | Masaüstü `60 FPS`, entegre GPU `>= 30 FPS` | Transient Zustand (`useFrame`), React state yalnızca düşük frekanslı olaylarda güncellenir |
| **Draw Call Bütçesi** | `< 120` draw call / kare | Statik kahvehane geometrilerini birleştirme, 106 taş için paylaşılan geometri + `CanvasTexture` atlası, maksimum 1 gölge üreten ışık |
| **Ağ Bant Genişliği** | İstemci başı `< 25 KB/sn` (ses hariç) | Poz paketleri 20 Hz + deadband filtresi + sayısal dizi sıkıştırması (`[x,y,z]`) |
| **Girdi Güvenliği** | Sıfır güven (Zero Trust) | Tüm Socket.io olaylarında sunucu-taraflı Zod doğrulaması + olay bazlı rate limiter (şaplak, sohbet, poz) |
| **Oyun Bütünlüğü** | Hileye kapalı | Gizli eller ve deste yalnızca sunucuda; istemciye maskeli snapshot; zar sonucu sunucu Rapier3D'de |

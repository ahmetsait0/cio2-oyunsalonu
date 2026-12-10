# KAFE 101 — Tam Kurallı 101 Okey Spesifikasyonu ve Motor Tasarımı (`OKEY_101_RULES.md`)

> **Kapsam:** `packages/okey-engine` (`@kafe101/okey-engine`) saf TypeScript kural motoru, veri modelleri, durum makinesi, varyantlar, ceza/puanlama matrisi, otomatik ıstaka sıralama, sunucu-taraflı Bot stratejisi ve Vitest test senaryoları.  
> **İlgili Dokümanlar:** [`ARCHITECTURE.md`](./ARCHITECTURE.md) · [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md)

---

## 1. Taş Seti, Gösterge ve Dağıtım Matematiği

### 1.1 106 Taşın Yapısı

- **4 Renk:** Kırmızı (`red`), Sarı (`yellow`), Mavi (`blue`), Siyah (`black`).
- **13 Sayı:** `1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13`.
- **2 Kopya:** Her `(renk, sayı)` çiftinden tam 2 adet (`4 × 13 × 2 = 104` numaralı taş).
- **2 Sahte Okey (False Joker):** `isFalseJoker: true` olan 2 özel taş (`FJ_0`, `FJ_1`).
- **Toplam:** `104 + 2 = 106` taş.

### 1.2 Gösterge ve Gerçek Okey Belirleme

1. Her tur başında 106 taş deterministik/kriptografik PRNG (`Mulberry32` + sunucu seed'i) ile Fisher-Yates algoritmasıyla karıştırılır.
2. **Gösterge (`indicatorTile`):** Karıştırılmış havuzdaki numaralı taşlardan (`isFalseJoker === false`) 1 adet taş seçilerek masa ortasına yüzü açık konur. Gösterge taşı oyun içinde çekilmez.
3. **Gerçek Okey (`okeySpec`):** Göstergenin aynı renginden bir üst sayısıdır:
   - `okeyColor = indicatorTile.color`
   - `okeyNumber = (indicatorTile.number % 13) + 1` *(Örn. Gösterge Kırmızı 13 ise Gerçek Okey Kırmızı 1'dir.)*
4. **Taş Rolleri:**
   - **Gerçek Okey (Wildcard):** `isFalseJoker === false && color === okeyColor && number === okeyNumber` koşulunu sağlayan **2 taş** joker/wildcard olur; herhangi bir renk ve sayının yerine geçebilir.
   - **Sahte Okey:** `isFalseJoker === true` olan **2 taş**, wildcard **DEĞİLDİR**; tüm kural ve puanlama hesaplarında doğrudan `{ color: okeyColor, number: okeyNumber }` değerine sahip normal taş gibi davranır.

### 1.3 Dağıtım ve Tur Yönü

- **İlk Tur Başlangıç Oyuncusu:** `ROLLING_DICE` aşamasında atılan 2 fiziksel zarın toplamı (`(die1 + die2 - 1) % 4`) veya oda sahibinin başlattığı zar sonucuyla `startingSeat` belirlenir. Sonraki turlarda `startingSeat = (previousStartingSeat + 1) % 4` (saat yönünün tersine bir sonraki oyuncu).
- **Taş Dağılımı:**
  - `startingSeat`: **22 taş** (ilk turda taş çekmeden doğrudan açma/işleme/atma aşamasında başlar).
  - Diğer 3 koltuk: **21 × 3 = 63 taş**.
  - Açık gösterge: **1 taş**.
  - Orta deste (`drawPile`): **20 kapalı taş** (`22 + 63 + 1 + 20 = 106`).
- **Tur Akışı (Saat Yönünün Tersi):** `0 -> 1 -> 2 -> 3 -> 0`. Her oyuncu solundaki oyuncunun (`(seat + 3) % 4`) attığı son taşı yandan alabilir ve kendi attığı taşı sağına (bir sonraki oyuncunun soluna) bırakır.

---

## 2. Oyun Aşamaları ve Sonlu Durum Makinesi (State Machine)

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> ROLLING_DICE: "START_MATCH (4 koltuk dolu: Oyuncu/Bot)"
    ROLLING_DICE --> DEALING: "RESOLVE_DICE (Sunucu Rapier3D zar sonucu)"
    DEALING --> PLAYING: "FINISH_DEALING (22/21/21/21 + Gosterge acik)"

    state PLAYING {
        [*] --> AWAITING_ACTION_OR_DISCARD: "Turun 1. hamlesi (22 tasli oyuncu)"
        AWAITING_DRAW --> AWAITING_ACTION_OR_DISCARD: "DRAW_FROM_DECK veya TAKE_DISCARD"
        AWAITING_ACTION_OR_DISCARD --> AWAITING_DRAW: "RETURN_TAKEN_DISCARD (+101 ceza)"
        AWAITING_ACTION_OR_DISCARD --> AWAITING_ACTION_OR_DISCARD: "DECLARE_INDICATOR / OPEN / MELD / LAYOFF / STEAL_OKEY"
        AWAITING_ACTION_OR_DISCARD --> AWAITING_DRAW: "DISCARD_TILE (oyuncu bitmedi & deste > 0)"
    }

    PLAYING --> ROUND_END: "Oyuncu 0 tasa iner VEYA deste tukenir"
    ROUND_END --> ROLLING_DICE: "NEXT_ROUND (roundIndex < totalRounds)"
    ROUND_END --> MATCH_END: "Son tur tamamlandi"
    MATCH_END --> LOBBY: "RESET_TO_LOBBY"
```

### Durum Geçiş İnvariantları

- `LOBBY -> ROLLING_DICE`: 4 koltuğun tamamı gerçek oyuncu veya Bot ile dolu olmalıdır.
- `PLAYING / AWAITING_DRAW`: Aktif oyuncunun elinde `handCount` taş vardır; yalnızca `DRAW_FROM_DECK` veya (sol atış yığını boş değilse) `TAKE_DISCARD` kabul edilir.
- `PLAYING / AWAITING_ACTION_OR_DISCARD`:
  - Oyuncu `TAKE_DISCARD` yaptıysa `turn.mustUseTileId` doludur; bu taş masaya inilmeden (`OPEN_HAND_*`, `PLACE_MELD` veya `LAYOFF_TILE`) `DISCARD_TILE` **reddedilir**. Oyuncu açamaz/işleyemezse `RETURN_TAKEN_DISCARD` ile `+101` ceza alarak taşı geri koyup ortadan çekebilir.
  - Bir oyuncunun elindeki taş sayısı bir `OPEN_HAND_*`, `PLACE_MELD` veya `LAYOFF_TILE` aksiyonu sonrasında doğrudan `0` olursa, atış yapmasına gerek kalmadan tur o anda **bitiş** (`ROUND_END`) ile sonuçlanır.

---

## 3. TypeScript Veri Modelleri (`packages/okey-engine/src/types.ts`)

```ts
export type TileColor = 'red' | 'yellow' | 'blue' | 'black';
export type TileNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export type PlayerSeatIndex = 0 | 1 | 2 | 3;

export interface Tile {
  readonly id: string;            // Örn: 'red_7_0', 'black_13_1', 'FJ_0'
  readonly color: TileColor | null;       // Sahte Okey için null
  readonly number: TileNumber | null;     // Sahte Okey için null
  readonly copy: 0 | 1;
  readonly isFalseJoker: boolean;
}

export interface TileSpec {
  readonly color: TileColor;
  readonly number: TileNumber;
}

export type GamePhase =
  | 'LOBBY'
  | 'ROLLING_DICE'
  | 'DEALING'
  | 'PLAYING'
  | 'ROUND_END'
  | 'MATCH_END';

export type TurnSubPhase = 'AWAITING_DRAW' | 'AWAITING_ACTION_OR_DISCARD';
export type GameMode = 'classic' | 'folding'; // classic = Katlamasız, folding = Katlamalı
export type OpenedType = 'runs' | 'pairs' | null;
export type MeldKind = 'run' | 'set' | 'pair';

export interface MatchConfig {
  mode: GameMode;                 // Varsayılan: 'classic' (Katlamasız)
  totalRounds: 3 | 5 | 7 | 9 | 11;// Varsayılan: 5
  enableIndicatorBonus: boolean;  // Varsayılan: false (Gösterge -101 opsiyonu)
  pairOpenerCanLayoff: boolean;   // Varsayılan: true
  turnTimeoutSec: number;         // Varsayılan: 60
  reconnectGraceSec: number;      // Varsayılan: 90
  enableBots: boolean;            // Varsayılan: true
}

export interface ResolvedMeldSlot {
  readonly tileId: string;
  readonly tile: Tile;
  readonly resolvedColor: TileColor;
  readonly resolvedNumber: TileNumber;
  readonly isWildcard: boolean;
}

export interface TableMeld {
  readonly id: string;            // Örn: 'meld_1'
  readonly ownerSeat: PlayerSeatIndex;
  readonly kind: MeldKind;
  readonly slots: ResolvedMeldSlot[]; // Sıralı! Seride soldan sağa artan
  readonly scoreValue: number;        // Açma anındaki puan değeri
}

export type PenaltyReason =
  | 'DISCARD_PLAYABLE_TILE'       // İşlek taş atma (+101)
  | 'DISCARD_OKEY'                // Bitiş dışı Gerçek Okey atma (+101)
  | 'RETURN_TAKEN_DISCARD';       // Yandan alınan taşı kullanamayıp geri koyma (+101)

export interface PenaltyRecord {
  readonly seat: PlayerSeatIndex;
  readonly reason: PenaltyReason;
  readonly points: 101;
  readonly tileId: string;
  readonly turnNumber: number;
}

export interface PlayerGameState {
  readonly seat: PlayerSeatIndex;
  readonly playerId: string;
  readonly displayName: string;
  readonly isBot: boolean;
  hand: Tile[];                   // Yalnızca sunucuda tam tutulur!
  openedType: OpenedType;         // 'runs' | 'pairs' | null
  openedOnTurn: number | null;    // Elden bitme kontrolü için
  indicatorDeclared: boolean;
  roundPenalty: number;           // Tur içi cezalar toplamı (+101'ler)
  roundBonus: number;             // Örn. Gösterge -101
  totalScore: number;             // Tüm turların birikimli skoru
  roundHistory: number[];
}

export interface TurnState {
  turnNumber: number;
  activeSeat: PlayerSeatIndex;
  subPhase: TurnSubPhase;
  drewFrom: 'none' | 'deck' | 'discard';
  mustUseTileId: string | null;   // Yandan alınan ve bu turda inilmesi zorunlu taş
  takenDiscardSnapshot: Tile | null;
  hasReturnedDiscardThisTurn: boolean; // Aynı turda tekrar yandan almayı engeller
  turnStartedAtMs: number;
}

export type RoundFinishType =
  | 'NORMAL'                      // Daha önce açmış oyuncu normal taşla bitti
  | 'HAND_FINISH'                 // Elden bitme (hiç açmadan tek turda bitiş)
  | 'PAIR_FINISH'                 // Çift açarak/çiftle bitme
  | 'OKEY_FINISH'                 // Son taşı Gerçek Okey atarak bitme
  | 'HAND_AND_OKEY_FINISH'        // Elden + Okey atarak bitme
  | 'PAIR_AND_OKEY_FINISH'        // Çift + Okey atarak bitme
  | 'HAND_AND_PAIR_FINISH'        // Elden çift bitme
  | 'DECK_EXHAUSTED';             // Orta deste tükendi (kazanan yok)

export interface RoundScoreEntry {
  seat: PlayerSeatIndex;
  openedType: OpenedType;
  remainingHandSum: number;
  remainingOkeyCount: number;
  finishBonus: number;            // Kazanan için negatif (-101 / -202 / -404)
  handPenalty: number;            // Kaybeden için pozitif
  midRoundPenalties: number;
  indicatorBonus: number;
  netRoundScore: number;
  newTotalScore: number;
}

export interface RoundResult {
  roundIndex: number;
  winnerSeat: PlayerSeatIndex | null;
  finishType: RoundFinishType;
  entries: RoundScoreEntry[];
  revealedHands: Record<PlayerSeatIndex, Tile[]>;
}

export interface GameState {
  phase: GamePhase;
  config: MatchConfig;
  roundIndex: number;             // 1..config.totalRounds
  startingSeat: PlayerSeatIndex;
  rngSeed: number;
  dice: [number, number] | null;
  indicatorTile: Tile | null;
  okeySpec: TileSpec | null;
  drawPile: Tile[];
  discardPiles: Record<PlayerSeatIndex, Tile[]>; // Her koltuğun sağına attığı yığın
  tableMelds: TableMeld[];
  runOpeningThreshold: number;    // Başlangıç 101 (Katlamalıda yükselir)
  pairOpeningThreshold: number;   // Başlangıç 5 (Katlamalıda yükselir)
  players: Record<PlayerSeatIndex, PlayerGameState>;
  turn: TurnState | null;
  penalties: PenaltyRecord[];
  lastRoundResult: RoundResult | null;
  winnerSeats: PlayerSeatIndex[]; // MATCH_END aşamasında en düşük puanlı(lar)
  nextMeldSeq: number;
}

// İstemciye gönderilen anti-cheat maskeli durum
export interface SanitizedPlayerState extends Omit<PlayerGameState, 'hand'> {
  handCount: number;
  hand?: Tile[];                  // Yalnızca kendi koltuğu için dolu
}

export interface SanitizedGameState extends Omit<GameState, 'drawPile' | 'players'> {
  viewerSeat: PlayerSeatIndex | null;
  deckRemainingCount: number;
  players: Record<PlayerSeatIndex, SanitizedPlayerState>;
}
```

### 3.1 `GameAction` Birleşim Tipi (Discriminated Union)

```ts
export type GameAction =
  | { type: 'START_MATCH'; seed: number; nowMs: number }
  | { type: 'RESOLVE_DICE'; dice: [number, number]; nowMs: number }
  | { type: 'FINISH_DEALING'; nowMs: number }
  | { type: 'DECLARE_INDICATOR'; seat: PlayerSeatIndex }
  | { type: 'DRAW_FROM_DECK'; seat: PlayerSeatIndex }
  | { type: 'TAKE_DISCARD'; seat: PlayerSeatIndex }
  | { type: 'RETURN_TAKEN_DISCARD'; seat: PlayerSeatIndex }
  | { type: 'OPEN_HAND_RUNS'; seat: PlayerSeatIndex; groups: string[][] } // Sıralı tileId grupları
  | { type: 'OPEN_HAND_PAIRS'; seat: PlayerSeatIndex; pairs: [string, string][] }
  | { type: 'PLACE_MELD'; seat: PlayerSeatIndex; tileIds: string[]; kind: MeldKind }
  | { type: 'LAYOFF_TILE'; seat: PlayerSeatIndex; tileId: string; targetMeldId: string; position: 'start' | 'end' }
  | { type: 'STEAL_OKEY'; seat: PlayerSeatIndex; targetMeldId: string; slotIndex: number; replacementTileId: string }
  | { type: 'DISCARD_TILE'; seat: PlayerSeatIndex; tileId: string; nowMs: number }
  | { type: 'NEXT_ROUND'; seed: number; nowMs: number }
  | { type: 'RESET_TO_LOBBY' };
```

---

## 4. Per, Seri ve Çift Doğrulama Kuralları (`validator.ts`)

### 4.1 Efektif Değer Çözümleme

Her taş için `resolveEffectiveTile(tile, okeySpec)` şu sonucu döndürür:
- `tile.isFalseJoker === true`: `{ isWildcard: false, color: okeySpec.color, number: okeySpec.number }`.
- `tile.color === okeySpec.color && tile.number === okeySpec.number`: `{ isWildcard: true, color: null, number: null }`.
- Diğer tüm taşlar: `{ isWildcard: false, color: tile.color, number: tile.number }`.

### 4.2 Seri (Run) Doğrulaması

Bir sıralı taş dizisinin `run` olabilmesi için:
1. Uzunluk: `3 <= tiles.length <= 13`.
2. Wildcard olmayan en az 1 taş bulunmalı (aksi halde tek başına 2 Okey'le 3'lü seri kurulamaz).
3. Wildcard olmayan tüm taşlar **aynı efektif renge** sahip olmalıdır.
4. **Döngüsel Seri Yasağı:** `12 - 13 - 1` (veya `13 - 1 - 2`) 101 Okey'de **KESİNLİKLE GEÇERSİZDİR**. Tüm çözümlenmiş sayılar `[1..13]` aralığında kesintisiz ardışık olmalıdır.
5. **Deterministik Wildcard Slot Çözümü (Kullanıcı Sırası Esaslı):**
   - İstemci taşları ıstakadaki soldan sağa sırasıyla (`tileIds`) gönderir.
   - Wildcard olmayan ilk taşın dizideki indeksi `i` ve sayısı `n` olsun. Dizinin başlangıç sayısı `startNum = n - i` olarak hesaplanır.
   - Her `k ∈ [0..length-1]` indeksi için beklenen sayı `expected = startNum + k` olmalıdır:
     - `1 <= expected <= 13` koşulu sağlanmalıdır.
     - `tiles[k]` wildcard değilse `effectiveNumber === expected` ve `effectiveColor === runColor` olmalıdır.
     - `tiles[k]` wildcard ise `{ resolvedColor: runColor, resolvedNumber: expected, isWildcard: true }` atanır.
   - *Örnek:* `[OKEY, R5, R6]` gönderildiğinde `startNum = 5 - 1 = 4` -> Okey `R4` olur (`4+5+6 = 15` puan). `[R5, R6, OKEY]` gönderildiğinde `startNum = 5 - 0 = 5` -> Okey `R7` olur (`5+6+7 = 18` puan). Bu sayede belirsizlik sıfırlanır ve 3D ıstaka düzeni birebir kurala yansır.

### 4.3 Grup / Renk Peri (Set) Doğrulaması

Bir taş grubunun `set` olabilmesi için:
1. Uzunluk: `3` veya `4`.
2. Wildcard olmayan en az 1 taş bulunmalı; tüm wildcard dışı taşlar **aynı efektif sayıya** (`N`) ve **birbirinden tamamen farklı renklere** sahip olmalıdır.
3. Wildcard sayısı, eksik renk sayısından fazla olamaz.
4. Her wildcard'a kalan eksik renklerden biri deterministik sırada (`red -> yellow -> blue -> black`) atanır; sayı değeri `N` olur.
5. Puan değeri: `N × tiles.length`.

### 4.4 Çift (Pair) Doğrulaması

Bir `[t1, t2]` ikilisinin `pair` olabilmesi için:
1. İki taş da wildcard değilse: `t1.effectiveColor === t2.effectiveColor && t1.effectiveNumber === t2.effectiveNumber`. *(Not: İki Sahte Okey aynı efektif renk ve sayıya sahip olduğundan geçerli bir çift oluşturur!)*
2. Biri wildcard, diğeri normal/Sahte Okey ise: geçerlidir; wildcard diğer taşın efektif değerini alır.
3. İkisi de Gerçek Okey ise: geçerlidir (`okeySpec` değeriyle işaretlenir).

---

## 5. Açma, İşleme, Yandan Alma ve Okey Çalma Kuralları

### 5.1 El Açma Barajları (Katlamasız vs Katlamalı)

| Kural | Standart Katlamasız (`classic` — Varsayılan) | Katlamalı (`folding` — Lobi Opsiyonu) |
| :--- | :--- | :--- |
| **Seri/Grup Açma Barajı** | Her oyuncu için sabit **`101` puan** | İlk açan `>= 101` (örn. `107`), sonraki seri açacak oyuncu `>= 108` (`önceki + 1`) |
| **Çift Açma Barajı** | Her oyuncu için sabit **`5` çift** | İlk çift açan `>= 5` (örn. `6`), sonraki çift açacak oyuncu `>= 7` (`önceki + 1`) |
| **Barajların Bağımsızlığı** | Seri ve çift açma birbirinden bağımsız | Seri açma yalnızca `runOpeningThreshold`'u, çift açma yalnızca `pairOpeningThreshold`'u artırır |

- **Önemli:** Bir oyuncu aynı turda hem seri hem çift açamaz; `openedType` tur boyunca `'runs'` veya `'pairs'` olarak kilitlenir.
- Açma işleminde sunucu gönderilen tüm perlerin/çiftlerin geçerli olduğunu, hiçbir `tileId`'nin iki kez kullanılmadığını, toplamın barajı geçtiğini ve varsa `mustUseTileId`'nin bu grupların içinde yer aldığını tek atomik işlemde doğrular.

### 5.2 Yandan Taş Alma ve İşleme Zorunluluğu (`TAKE_DISCARD`)

1. Sol oyuncunun (`(seat + 3) % 4`) atış yığınında en az 1 taş varsa ve oyuncu o turda daha önce `RETURN_TAKEN_DISCARD` yapmadıysa `TAKE_DISCARD` çağrılabilir.
2. Alınan taş `turn.mustUseTileId` olarak işaretlenir.
3. **Kural Zorunluluğu:**
   - Oyuncu henüz açmadıysa, o tur içinde elini açmalı (`OPEN_HAND_RUNS` veya `OPEN_HAND_PAIRS`) VE `mustUseTileId` açılan per/çiftlerden birinde bulunmalıdır.
   - Oyuncu daha önce açtıysa, o tur içinde `mustUseTileId`'yi masadaki bir pere işlemeli (`LAYOFF_TILE`) veya yeni bir per/çift içinde masaya indirmelidir (`PLACE_MELD`).
   - `mustUseTileId` hâlâ eldeyken `DISCARD_TILE` reddedilir (`ERROR_MUST_USE_TAKEN_DISCARD`).
4. **Kilitlenme Önleme (`RETURN_TAKEN_DISCARD`):** Oyuncu yandan aldığı taşı kullanamayacağını fark ederse (ve o turda henüz açma/işleme yapmadıysa) `RETURN_TAKEN_DISCARD` ile taşı sol atış yığınına geri koyar, **`+101` ceza** alır ve `AWAITING_DRAW` aşamasına dönerek ortadan taş çeker.

### 5.3 Taş İşleme (`LAYOFF_TILE`)

- Yalnızca elini açmış (`openedType !== null`) oyuncular işleme yapabilir (`openedType === 'pairs'` iken `config.pairOpenerCanLayoff` varsayılan `true`'dur).
- **Seriye (`run`) İşleme:**
  - `position === 'start'`: İlk slotun sayısı `> 1` olmalı; gelen taş wildcard veya `(runColor, firstNumber - 1)` olmalıdır.
  - `position === 'end'`: Son slotun sayısı `< 13` olmalı; gelen taş wildcard veya `(runColor, lastNumber + 1)` olmalıdır.
- **Gruba (`set`) İşleme:**
  - Grup uzunluğu `3` olmalı; gelen taş wildcard veya aynı sayıda ve grupta bulunmayan 4. renk olmalıdır.
- **Çifte (`pair`) İşleme:** Çiftlere ekleme yapılamaz. Çift açmış oyuncu elindeki yeni çiftleri `PLACE_MELD (kind: 'pair')` ile masaya indirebilir.

### 5.4 Masadan Gerçek Okey Çalma (`STEAL_OKEY`)

- Yalnızca elini açmış oyuncular masadaki bir perden/çiftten Gerçek Okey çalabilir.
- **Seri (`run`) ve Çift (`pair`):** Hedef `slotIndex`'teki taş wildcard ise ve oyuncunun verdiği `replacementTileId` (normal taş veya Sahte Okey) o slotun `{ resolvedColor, resolvedNumber }` değeriyle birebir eşleşiyorsa takas gerçekleşir; Gerçek Okey oyuncunun eline geçer.
- **Grup (`set`):**
  - 4'lü grupta 1 wildcard varsa eksik tek renk kesinleşmiştir -> eşleşen taşla anında çalınır.
  - 3'lü grupta 1 wildcard varsa (iki eksik renk mevcuttur): Önce iki eksik renkten biri `LAYOFF_TILE` ile gruba eklenerek grup 4'lü yapılır, ardından kalan eksik renkle `STEAL_OKEY` uygulanır. (3'lü grupta 2 wildcard varsa aynı kural geçerlidir: önce 3. ve 4. renkler işlenebilir veya tek tek değiştirilir.)

### 5.5 Gösterge Bonusu (`DECLARE_INDICATOR`, Opsiyonel)

- Yalnızca `config.enableIndicatorBonus === true` ise geçerlidir.
- Oyuncu yalnızca kendi **ilk turunda** (`turnNumber <= 4`), henüz atış yapmadan ve daha önce beyan etmediyse, elinde `indicatorTile` ile aynı `(color, number)` değerine sahip ikiz taş varsa `DECLARE_INDICATOR` çağırabilir -> `roundBonus -= 101` (masaya görsel olarak gösterilir, taş elde kalır).

---

## 6. Ceza Sistemi ve Puanlama Matrisi (`scorer.ts`)

### 6.1 Otomatik Tur İçi Cezalar (`+101`)

Tüm cezalar sunucu tarafından otomatik algılanıp `player.roundPenalty += 101` olarak işlenir:

| Ceza Kodu | Tetiklenme Koşulu | Puan |
| :--- | :--- | :---: |
| `DISCARD_OKEY` | Oyuncu bitiş yapmadan (atış sonrası elinde `>= 1` taş kalırken) elinden bir **Gerçek Okey** atarsa | **`+101`** |
| `DISCARD_PLAYABLE_TILE` | Oyuncu bitiş yapmadan normal/Sahte Okey bir taş attığında ve bu taş masadaki mevcut herhangi bir açık pere (`run` / `set`) `LAYOFF_TILE` ile eklenebiliyor **veya** bir wildcard'ın yerine `STEAL_OKEY` ile geçebiliyorsa | **`+101`** |
| `RETURN_TAKEN_DISCARD` | Oyuncu yandan aldığı taşı kullanamayıp geri bırakırsa | **`+101`** |

> **Önemli İstisna:** Oyuncu son taşını atarak oyunu bitiriyorsa (`hand.length === 0` oluyorsa), o son taş işlek olsa veya Gerçek Okey olsa bile **asla ceza almaz** (Gerçek Okey ise tam tersine `OKEY_FINISH` bonusu kazanır!).

### 6.2 Tur Sonu Puanlama Formülleri

Bitiş türünü belirleyen 3 bağımsız bayrak vardır:
- `isHandFinish`: Kazanan bu turdan önce elini hiç açmamış (`openedOnTurn === null || openedOnTurn === turnNumber`).
- `isPairFinish`: Kazanan elini `'pairs'` olarak açmış/bitirmiş.
- `isOkeyFinish`: Kazananın son attığı taş bir Gerçek Okey.

**Özel Bitiş Çarpanları:**
- `specialCount = Number(isHandFinish) + Number(isPairFinish) + Number(isOkeyFinish)`
- **Kazanan Bonusu (`finishBonus`):**
  - `DECK_EXHAUSTED` (deste bitti, kazanan yok): `0`
  - `specialCount === 0` (Normal bitiş): **`-101`**
  - `specialCount === 1` (Elden / Çift / Okey atarak): **`-202`**
  - `specialCount >= 2` (Örn. Elden + Okey atarak, Çift + Okey atarak): **`-404`** *(tavan değer)*
- **Kaybedenler İçin Tur Çarpanı (`roundFinishMult`):**
  - `DECK_EXHAUSTED` veya `specialCount === 0`: **`1`**
  - `specialCount >= 1` (Elden, Çift veya Okey atarak bitiş): **`2`**

**Kaybeden Her Oyuncu İçin Tur Skoru:**

1. **Hiç Açmamış Oyuncu (`openedType === null`):**
   $$\text{handPenalty} = 202 \times \text{roundFinishMult}$$
   *(Normal bitişte `202`, elden/çift/okey bitişte `404`. Eldeki taşların toplamı sayılmaz.)*

2. **Elini Açmış Oyuncu (`openedType === 'runs' | 'pairs'`):**
   - Elde kalan her normal taş ve Sahte Okey = efektif sayı değeri (`1..13`).
   - Elde kalan her **Gerçek Okey** = **`101`** puan.
   - `personalMult = (openedType === 'pairs') ? 2 : 1`
   $$\text{handPenalty} = \text{remainingHandSum} \times \text{personalMult} \times \text{roundFinishMult}$$

3. **Net Tur Skoru (Tüm Oyuncular İçin):**
   $$\text{netRoundScore} = \text{finishBonus} + \text{handPenalty} + \text{midRoundPenalties} + \text{indicatorBonus}$$
   $$\text{newTotalScore} = \text{totalScore} + \text{netRoundScore}$$

### 6.3 Maç Sonu Kazananı

`roundIndex === config.totalRounds` tamamlandığında aşama `MATCH_END` olur. **En düşük `totalScore`** değerine sahip oyuncu (eşitlikte ortak kazananlar) maçı kazanır.

---

## 7. Otomatik Istaka Sıralama (`sorter.ts`)

Oyuncuya 3D ıstakada tek tıkla destek sağlamak için iki saf yardımcı fonksiyon sunulur (sunucu durumunu değiştirmez, yalnızca istemcinin 28 yuvalı `RackLayout` dizilimini düzenler ve canlı baraj önizlemesi üretir):

1. **`sortByRun(hand, okeySpec)`:**
   - Önce en yüksek toplam puanı veren çakışmasız geçerli seri (`run`) ve grup (`set`) kombinasyonunu bulur (22 taş için küçük boyutlu backtracking / dal-sınır arama `< 1 ms` sürer).
   - Bulunan geçerli perleri ıstakanın üst sırasından başlayarak aralarına 1 boş yuva bırakarak yerleştirir; kalan taşları alt sıraya renk ve sayıya göre sıralar.
   - Çıktı: `{ orderedSlots: (string | null)[], candidateMelds: string[][], totalCandidateScore: number }`.
2. **`sortByPairs(hand, okeySpec)`:**
   - Efektif `(color, number)` eşleşen tüm çiftleri üst sıradan başlayarak 1'er boşluklu gruplar; varsa kalan Gerçek Okey'leri en yüksek tekli taşlarla eşleştirerek potansiyel çift sayısını hesaplar.
   - Çıktı: `{ orderedSlots: (string | null)[], candidatePairs: [string, string][], pairCount: number }`.

---

## 8. Sunucu-Taraflı 101 Bot Karar Motoru (`bot.ts`)

`OkeyBotAgent` iki modda çalışır:
- **`FULL_BOT`:** Lobide boş koltuklara eklenen botlar veya `90 sn` sonra devralınan koltuklar.
- **`SAFE_FALLBACK`:** Bağlantısı kopan gerçek oyuncunun sırası `20 sn` dolduğunda masayı kilitlememek için çalıştırılan güvenli mod (oyuncunun elini bozmaz: yalnızca ortadan çeker ve en güvenli işlek olmayan taşı atar).

### `FULL_BOT` Tur Karar Akışı

1. **Çekme Aşaması (`AWAITING_DRAW`):**
   - Sol atış yığınındaki taş incelenir: Bot henüz açmadıysa ve bu taşla birlikte `sortByRun >= runOpeningThreshold` veya `sortByPairs >= pairOpeningThreshold` sağlanıyorsa (ve o taş kullanılan gruplardaysa) -> `TAKE_DISCARD`.
   - Bot zaten açtıysa ve sol taş anında masaya işlenebiliyorsa veya elindeki taşlarla yeni bir per yapıyorsa -> `TAKE_DISCARD`.
   - Aksi halde -> `DRAW_FROM_DECK`.
2. **Aksiyon Aşaması (`AWAITING_ACTION_OR_DISCARD`):**
   - `enableIndicatorBonus` açıksa ve ilk turdaysa gösterge ikizi kontrolü -> `DECLARE_INDICATOR`.
   - Henüz açmadıysa `sortByRun` / `sortByPairs` baraj kontrolü -> açabiliyorsa `OPEN_HAND_RUNS` veya `OPEN_HAND_PAIRS`.
   - Açtıysa: önce masadan çalınabilecek Gerçek Okey var mı kontrol et (`STEAL_OKEY`), ardından elindeki tüm işlenebilir taşları işle (`LAYOFF_TILE`) ve yeni geçerli per/çiftleri indir (`PLACE_MELD`).
3. **Atma Aşaması (`DISCARD_TILE`):**
   - El 1 taşa indiyse (Gerçek Okey dahil!) o son taşı atıp turu bitir.
   - Değilse eldeki her taşa bir "tutma değeri" puanı ver:
     - Gerçek Okey'e `+1000` (asla bitiş dışı atma).
     - Masaya işlek taşa (`isPlayableOnTable`) `+500` (ceza yememek için atma).
     - Mevcut kısmi per/çift adayı taşlara bağlantı bonusu.
     - En düşük tutma değerine sahip (eşitlikte en yüksek sayısal değerdeki) taşı `DISCARD_TILE` ile at.

---

## 9. Vitest Doğrulama ve Test Matrisi

`packages/okey-engine/src/__tests__/` altında aşağıdaki tüm senaryolar otomatik testle doğrulanacaktır:

1. **Deste & Gösterge:** 106 taş benzersizlik, `Red 13` gösterge -> `Red 1` Okey döngüsü, Sahte Okey'in gerçek Okey değerini alması, `22/21/21/21 + 1 + 20 = 106` dağıtım toplamı.
2. **Per Doğrulama:** Geçerli seriler (`1-2-3`, `11-12-13`), **`12-13-1` kesin reddi**, 1 ve 2 Gerçek Okey içeren seriler, uçtaki Okey'in sıralamaya göre puan farkı (`[OKEY, 5, 6] = 15` vs `[5, 6, OKEY] = 18`), 3'lü ve 4'lü renk grupları, aynı renk tekrarlı grup reddi, 2 Sahte Okey çifti.
3. **Açma Barajları:** `100` puanla açma reddi, `101` puanla açma onayı, `4` çift reddi, `5` çift onayı; **Katlamalı modda** `107` açıldıktan sonra `107` reddi ve `108` onayı; `6` çift sonrası `7` çift barajı.
4. **Yandan Taş Alma:** Yandan alıp kullanmadan atmaya çalışınca red; yandan alıp açılan perin içinde kullanınca onay; yandan alıp kullanamayınca `RETURN_TAKEN_DISCARD` (+101 ceza + tekrar yandan alma yasağı).
5. **İşleme & Okey Çalma:** Seri başına/sonuna işleme, 3'lü gruba 4. renk işleme, `1`'in soluna ve `13`'ün sağına işleme reddi; seriden Okey çalma, 3'lü grupta 4. rengi ekleyip sonra Okey çalma, açmamış oyuncunun işleme/Okey çalma reddi.
6. **Cezalar:** Bitiş dışı Gerçek Okey atma `+101`, işlek taş atma `+101` (hem uç işleme hem masadaki Okey'in slotu), son taş olarak Okey/işlek taş atarak bitişte ceza **olmaması**.
7. **Puanlama:** Normal bitiş (`-101` / açmayan `+202`), Elden bitiş (`-202` / açmayan `+404` / açan `2x`), Çift açan kaybeden (`2x` kişisel + `2x` özel bitiş = `4x`), Okey atarak bitiş, Elden + Okey atarak bitiş (`-404`), elde Gerçek Okey kalması (`+101` × çarpan), orta deste tükenmesi, Gösterge `-101` bonusu, 5 turluk maç sonu en düşük skor kazananı.
8. **Anti-Cheat Maskeleme:** `projectStateForSeat(state, 0)` çıktısında koltuk 1, 2, 3'ün `hand` alanının `undefined` olduğu ve `drawPile`'ın sızmadığı doğrulaması.
9. **Deterministik 4-Bot Tam Maç Simülasyonu:** Farklı sabit seed'lerle 20 tam 5-turluk maçın hatasız, kilitlenmeden (`0` sonsuz döngü, `0` kural ihlali) `MATCH_END` durumuna ulaştığı stres testi.

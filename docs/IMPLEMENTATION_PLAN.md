# KAFE 101 — Aşamalı Geliştirme ve Doğrulama Planı (`IMPLEMENTATION_PLAN.md`)

> **Strateji:** Çekirdek kural motorundan başlayıp ağ katmanı, 3D kahvehane, FPS etkileşimi, 3D 101 Okey, çay/sosyal simülasyon ve uzamsal ses/WebRTC katmanlarına doğru ilerleyen, her fazı kendi doğrulama kapısıyla (verification gate) mühürlenen **9 aşamalı (Faz 0 – Faz 8)** geliştirme planı.  
> **İlgili Dokümanlar:** [`ARCHITECTURE.md`](./ARCHITECTURE.md) · [`OKEY_101_RULES.md`](./OKEY_101_RULES.md)

---

## 1. Faz Bağımlılık Haritası

```mermaid
flowchart LR
    P0["Faz 0: Monorepo & Baglanti"] --> P1["Faz 1: okey-engine + Vitest"]
    P0 --> P3["Faz 3: 3D Kahvehane & AssetRegistry"]
    P1 --> P2["Faz 2: Authoritative Sunucu & Zar"]
    P3 --> P4["Faz 4: FPS, Kamera & Avatarlar"]
    P2 --> P4
    P4 --> P5["Faz 5: 3D Istaka, Taslar & Zar"]
    P4 --> P6["Faz 6: IInteractable, Cay & Saplak"]
    P4 --> P7["Faz 7: 3D Ses & WebRTC Sohbet"]
    P5 --> P8["Faz 8: E2E, Performans & Dagitim"]
    P6 --> P8
    P7 --> P8
```

---

## 2. Aşamalı Geliştirme Fazları

### Faz 0 — Monorepo İskeleti, Dinamik Sunucu Bağlantısı ve CORS

**Amaç:** Kök dizinde tek komutla (`npm run dev:server`) ayağa kalkan sunucu, Vercel'e hazır Next.js istemcisi, çalışma zamanı bağımlılıkları ve `?server=` -> `localStorage` -> `NEXT_PUBLIC_WS_URL` bağlantı zincirinin ilk günden çalışır hale getirilmesi.

**Oluşturulacak Çıktılar:**
- Kök `package.json` (`workspaces: ["apps/*", "packages/*"]`, `dev:server`, `dev:web`, `dev`, `test`, `typecheck`, `build`), `tsconfig.base.json`, `.gitignore`.
- `packages/okey-engine` ve `packages/shared` temel paket iskeletleri.
- `apps/server`: Express (`/health` JSON endpoint), dinamik CORS (`localhost:*`, `127.0.0.1:*`, `*.vercel.app`, `ALLOWED_ORIGINS`), temel Socket.io el sıkışması, `tsx watch` dev scripti.
- `apps/web`: Next.js (App Router) + TypeScript + Tailwind CSS, `next.config.ts` (`transpilePackages`), `src/lib/server-connection.ts`, giriş ekranı ve köşede kompakt Sunucu Ayarı popover'ı (tek tıkla değiştir/kaydet/test et/sıfırla).

**Doğrulama Kapısı (Gate 0):**
- [ ] Kök dizinde `npm run dev:server` komutu sunucuyu `:3001` üzerinde hatasız başlatır; `GET /health` `200 OK` döner.
- [ ] `npm run dev:web` ile açılan giriş ekranı `?server=http://localhost:3001`, `localStorage` ve `NEXT_PUBLIC_WS_URL` öncelik sırasını doğru uygular; ayar popover'ından adres değiştirilince canlı bağlantı ve ping ölçümü çalışır.
- [ ] `npm run typecheck` sıfır hatayla geçer.

---

### Faz 1 — `packages/okey-engine` Tam Kurallı Motor, Bot ve Vitest Paketi

**Amaç:** `docs/OKEY_101_RULES.md` içinde tanımlanan tüm 101 Okey kurallarının, ceza/puanlama sisteminin, otomatik ıstaka sıralamanın ve Bot ajanının sıfır bağımlılıkla kodlanıp testlerle kanıtlanması.

**Oluşturulacak Çıktılar:**
- `src/types.ts`, `src/constants.ts`, `src/rng.ts`, `src/deck.ts` (106 taş, gösterge, Gerçek/Sahte Okey, 22/21/21/21 dağıtım).
- `src/validator.ts` (Seri [`12-13-1` yasaklı], Grup, Çift, kullanıcı sırasına göre deterministik wildcard slot çözümü, `isPlayableOnTable` işlek dedektörü, Okey çalma doğrulaması).
- `src/sorter.ts` (`sortByRun` + açma puan önizlemesi, `sortByPairs` + çift sayacı).
- `src/scorer.ts` (Tur içi `+101` cezalar, Normal/Elden/Çift/Okey bitiş bonusları, açmayan/açan/çift açan çarpanları, elde Okey `101`, deste tükenmesi, çok turlu maç sonu).
- `src/engine.ts` (`LOBBY -> ROLLING_DICE -> DEALING -> PLAYING -> ROUND_END -> MATCH_END`, Katlamasız/Katlamalı ve Gösterge `-101` desteği, `projectStateForSeat` anti-cheat maskeleme).
- `src/bot.ts` (`OkeyBotAgent`: `FULL_BOT` ve `SAFE_FALLBACK` modları).
- `src/__tests__/*.test.ts` (Birim testleri + 20 deterministik 4-Bot tam maç simülasyonu).

**Doğrulama Kapısı (Gate 1):**
- [ ] `npm --workspace=@kafe101/okey-engine run test` altındaki tüm testler (tüm kural/ceza/puanlama/maskeleme/bot uç durumları) `%100` geçer.
- [ ] `okey-engine` paketinde sıfır çalışma zamanı dış bağımlılığı olduğu doğrulanır.

---

### Faz 2 — `packages/shared` + `apps/server` Authoritative Sunucu ve Zar Fiziği

**Amaç:** Oda yönetimi, tam tipli Socket.io + Zod protokolü, sunucu-taraflı headless Rapier3D zar simülasyonu, 20 Hz dünya poz senkronizasyonu ve bağlantı kopma korumasının kurulması.

**Oluşturulacak Çıktılar:**
- `packages/shared/src/{world-types,protocol,schemas,cafe-layout}.ts`.
- `apps/server/src/rooms/room-manager.ts` (4 koltuklu oda oluşturma/katılma, oda kodu, lobi ayarları, boş koltuğa bot ekleme/çıkarma).
- `apps/server/src/rooms/game-session.ts` (`okey-engine` köprüsü, tur zamanlayıcısı, koltuk bazlı maskeli `okey:snapshot` yayını, bot hamle zamanlayıcısı).
- `apps/server/src/rooms/reconnect-manager.ts` (`reconnectToken`, `90s` koltuk koruma, `20s` sıra kilitlenme koruması ile `SAFE_FALLBACK` bot hamlesi).
- `apps/server/src/physics/dice-physics.ts` (Headless `@dimforge/rapier3d-compat` ile 2 zar fiziksel simülasyonu + `30 Hz` `DiceTrajectoryFrame[]` üretimi).
- `apps/server/src/world/{world-state,tea-simulation}.ts` (20 Hz oyuncu poz yayını, oturma/kalkma koltuk kilitleri, çay demlenme tick'i, şaplak mesafe/cooldown doğrulaması).
- `apps/server/src/rtc/signaling.ts` (WebRTC mesh signaling aracısı).
- Sunucu entegrasyon testleri (`socket.io-client` ile çoklu istemci bağlantı, maskeleme, zar ve kopma/geri bağlanma testleri).

**Doğrulama Kapısı (Gate 2):**
- [ ] Entegrasyon testlerinde 4 istemci (veya 1 istemci + 3 Bot) odaya girip zar atarak tam 1 turu sunucu-yetkili tamamlar.
- [ ] İstemcilerden birinin bağlantısı kesildiğinde `20 sn` (testte hızlandırılmış) sonra masa kilitlenmeden devam eder; aynı `reconnectToken` ile geri dönünce koltuğunu ve elini eksiksiz devralır.
- [ ] Zar simülasyonu her seferinde geçerli `[1..6, 1..6]` sonucu ve `< 10 ms` hesaplama süresiyle çalışır.

---

### Faz 3 — 3D Türk Kahvehanesi Sahnesi, `AssetRegistry` ve Rapier Fizik

**Amaç:** Sıcak, karakterli, 60 FPS çalışan prosedürel 3D Türk kahvehanesi sahnesinin ve `.glb`'ye hazır `AssetRegistry` altyapısının oluşturulması.

**Oluşturulacak Çıktılar:**
- `apps/web/src/assets/{registry.ts,ModelSlot.tsx}` (Prosedürel <-> `.glb` geçiş katmanı, soket haritası, sabit collider tanımları).
- `apps/web/src/scene/CafeCanvas.tsx` (SSR dışı dinamik yükleme, R3F `<Canvas>`, Rapier `<Physics>`, ACES Filmic tone mapping).
- `apps/web/src/scene/environment/`:
  - Mimari kabuk (ahşap lambri + sıcak sıva duvarlar, zemin, kapı, kayıtlı pencereler, akşamüstü ışık huzmesi).
  - Ortada 4 sandalyeli yeşil çuhalı ana 101 Okey masası (`cafe-layout.ts` koordinatlarına birebir uyumlu).
  - Odun sobası (boru, titreşimli kor ışığı, ısı/duman parçacıkları, üst çay gözü).
  - Çay ocağı tezgâhı (bakır kazan, çaydanlık, ince belli bardaklar, kırmızı kenarlı tabaklar, tepsi).
  - 2 yan masa (dekoratif tavla ve gazete), çalışan analog duvar saati, prosedürel vintage tablolar, sarkıt lambalar.
- Tüm mobilya ve duvarlar için Rapier `RigidBody (type="fixed")` çarpışma katmanı.

**Doğrulama Kapısı (Gate 3):**
- [ ] Next.js sahnesi hatasız render edilir; konsolda WebGL/Three.js hatası yoktur.
- [ ] Draw call sayısı `< 100` ve masaüstü tarayıcıda akıcı `60 FPS` gözlenir.
- [ ] `AssetRegistry` üzerinde bir nesnenin sahte/eksik `.glb` yoluna çevrilmesi halinde otomatik olarak prosedürel yedeğe güvenli düştüğü doğrulanır.

---

### Faz 4 — FPS Hareket, Pürüzsüz Kamera Geçişi ve İnterpolasyonlu 3D Avatarlar

**Amaç:** Birinci şahıs serbest dolaşım, masaya oturma/kalkma kamera geçişi, otururken sağ tıkla etrafa bakma ve çoklu oyuncu avatar senkronizasyonu.

**Oluşturulacak Çıktılar:**
- `apps/web/src/stores/use-transient-store.ts` (React re-render tetiklemeyen pozisyon/rotasyon ring buffer deposu).
- `apps/web/src/scene/player/FpsController.tsx` (Pointer Lock, `WASD`, `Shift` koşma, `Space` zıplama, Rapier dinamik kapsül, `ESC` menü).
- `apps/web/src/scene/player/SeatedCameraRig.tsx` (`0.45s` cubic-out oturma/kalkma geçişi, serbest imleç, **sağ tık basılı tutarak** etrafa bakma `yaw ±110° / pitch -55°..+45°`, `R` ile ıstakaya odaklama).
- `apps/web/src/scene/player/RemoteAvatar.tsx` (Prosedürel stilize kahvehane müşterisi avatarı, ayakta/oturan duruş, `100 ms` tamponlu interpolasyon, kafa yönü senkronizasyonu, oyuncu isim etiketi).
- `apps/web/src/components/hud/{Crosshair.tsx,PauseMenu.tsx}`.

**Doğrulama Kapısı (Gate 4):**
- [ ] İki ayrı tarayıcı sekmesinde oyuncular kahvehanede yürüyüp zıplayabilir, duvar ve mobilyalardan geçmez, birbirlerini akıcı interpolasyonla görür.
- [ ] Sandalyeye `E` ile oturunca kamera yumuşakça ıstakaya odaklanır, imleç serbest kalır, sağ tık basılı tutulunca etrafa bakılır ve karşı oyuncunun kafasının döndüğü diğer sekmeden görülür.
- [ ] `F` ile kalkınca FPS kontrolüne sorunsuz dönülür; koltuk sahipliği korunur.

---

### Faz 5 — 3D 101 Okey Etkileşimi (Istaka, Taş Sürükle-Bırak, Fiziksel Zar & Skor HUD)

**Amaç:** `okey-engine` ve sunucu oturumunun 3D masa, 28 yuvalı ıstaka, taş sürükle-bırak ve fiziksel zar oynatıcısıyla uçtan uca bağlanması.

**Oluşturulacak Çıktılar:**
- `apps/web/src/scene/okey/TileTextureAtlas.ts` (4 renk × 13 sayı + Sahte Okey + taş arkası yüksek çözünürlüklü `CanvasTexture` önbelleği).
- `apps/web/src/scene/okey/TileRack3D.tsx` (28 yuvalı 2×14 ahşap ıstaka, taşların 3D yerleşimi, gerçek Okey üzerinde ince parlak işaretleyici).
- `apps/web/src/scene/okey/TileDragController.tsx` (Istaka içi sürükle-bırak sıralama, per gruplama, masaya sürükleyerek açma/işleme/Okey çalma, sağ atma yuvasına bırakma).
- `apps/web/src/scene/okey/OkeyTable3D.tsx` (Orta deste, açık gösterge, 4 atış yığını, açılmış masa perlerinin dinamik yerleşimi).
- `apps/web/src/scene/okey/DicePlayback3D.tsx` (Sunucudan gelen `DiceTrajectoryFrame[]` paketlerini masada fiziksel olarak oynatma + zar sonucu bildirimi).
- `apps/web/src/components/hud/{OkeyActionBar.tsx,ScoreboardModal.tsx,TurnBanner.tsx}` (Seri/Çift oto-sırala, canlı 101 puan/çift sayacı, el aç, yandan al/geri bırak, çok turlu skor tablosu, ayaktayken "Sıra sende!" uyarısı).

**Doğrulama Kapısı (Gate 5):**
- [ ] 1 gerçek oyuncu + 3 Bot (veya 4 sekme) ile zar atışından başlayıp dağıtım, seri/çift sıralama, 101+ el açma, taş işleme, yandan taş alma, ceza tetikleme, el bitirme ve tur sonu skor tablosuna kadar tam bir maç 3D masada hatasız oynanır.
- [ ] Oyuncu oyun ortasında masadan kalkıp gezdiğinde oyunun ve sıranın bozulmadan devam ettiği, tekrar oturunca eline kaldığı yerden devam ettiği doğrulanır.

---

### Faz 6 — Modüler `IInteractable`, Çay Sistemi ve Sosyal Etkileşimler

**Amaç:** Birleşik etkileşim çatısı üzerinden sobada çay demleme, bardağa doldurma, taşıma/içme/ikram etme ve yakın mesafe şaplak/el sallama mekaniklerinin eklenmesi.

**Oluşturulacak Çıktılar:**
- `apps/web/src/interaction/{types.ts,registry.ts}` + `InteractionPromptHUD.tsx` (Ekran ortasında bağlama duyarlı `"E - Otur"`, `"E - Çaydanlığı Al"`, `"E - Sobaya Koy"`, `"E - Çay Doldur"`, `"E - Çay İkram Et"`, `"E - Şaplak At"`).
- `apps/web/src/scene/props/{Teapot3D.tsx,TeaGlass3D.tsx,TeaTray3D.tsx,SteamParticles.tsx}` (İnce belli bardakta yükselen kehribar sıvı shader'ı/mesh'i, çaydanlık eğilme animasyonu, buhar parçacıkları).
- `apps/web/src/scene/player/FirstPersonHand.tsx` (Elde çaydanlık/bardak taşıma, yudumlama ve şaplak savurma birinci şahıs animasyonları).
- `apps/web/src/scene/props/SlapEffectController.tsx` (Hedef oyuncuda trauma kamera sarsıntısı, kısa kırmızı kenar flaşı, 3D avatar kafa/gövde geri tepme ve el sallama animasyonu).

**Doğrulama Kapısı (Gate 6):**
- [ ] Bir oyuncu çaydanlığı alıp sobaya koyar, demlenme %100 olunca bardağa doldurur (sıvı yükselişi görünür), bardağı masadaki başka bir oyuncuya ikram eder ve hedef oyuncu çayı yudumlayarak bitirir — tüm durumlar iki sekmede senkron görünür.
- [ ] Yakın mesafeden şaplak atıldığında hedefte ekran sarsıntısı + tepki animasyonu tetiklenir; uzak mesafede (`> 2.2 m`) veya `3s` cooldown içinde sunucu isteği reddeder.

---

### Faz 7 — Web Audio 3D Uzamsal Ses ve WebRTC Sesli Sohbet

**Amaç:** Kahvehaneye gerçek mekân hissi veren 3D konumsal sesler ve oyuncular arası düşük gecikmeli konumsal sesli sohbet.

**Oluşturulacak Çıktılar:**
- `apps/web/src/lib/spatial-audio.ts` (`AudioListener` kamera senkronizasyonu, `HRTF PannerNode`, ortam döngüleri [soba, kaynayan çaydanlık, duvar saati] ve olay efektleri [taş, zar, çay dökme, yudum, şaplak, sıra zili] — harici dosya yoksa prosedürel Web Audio sentez yedeği).
- `apps/web/src/lib/webrtc-mesh.ts` (4 oyunculu Full Mesh `RTCPeerConnection`, polite peer çakışma koruması, `PannerNode` konumsal ses çıkışı + Chromium sessiz `<audio>` çözümü).
- `apps/web/src/components/hud/VoiceControls.tsx` (Bas-konuş `V`, sessize al `M`, ses giriş seviyesi göstergesi, avatar üstü konuşma ikonu).

**Doğrulama Kapısı (Gate 7):**
- [ ] Oyuncu odun sobasına veya duvar saatine yaklaştıkça/başını çevirdikçe sesin yön ve şiddetinin 3D olarak değiştiği doğrulanır.
- [ ] İki tarayıcı arasında WebRTC sesli sohbet kurulur; uzak oyuncunun sesi 3D konumuna göre sağ/sol kulaktan gelir ve mesafe arttıkça azalır.

---

### Faz 8 — Sertleştirme, Performans, Cloudflare Tunnel & Vercel Dağıtımı

**Amaç:** Uçtan uca çoklu oyuncu kararlılığı, bağlantı kopma stres testi, performans optimizasyonu ve tek sayfalık canlı çalıştırma/dağıtım kılavuzu.

**Oluşturulacak Çıktılar:**
- Render optimizasyonları (statik mesh birleştirme, `CanvasTexture` bellek temizliği, gölge ve parçacık kalite ayarı: Düşük/Orta/Yüksek).
- `apps/web/vercel.json` (gerekirse) ve kök `README.md` (yerel başlatma, Cloudflare Tunnel kurulumu, Vercel ortam değişkenleri ve `?server=` paylaşım linki kılavuzu).
- Tam regresyon doğrulama turu.

**Doğrulama Kapısı (Gate 8 — Yayın Hazırlığı):**
- [ ] `npm run typecheck`, `npm test` ve `npm run build` (Next.js production build dahil) sıfır hatayla tamamlanır.
- [ ] `npm run dev:server` + `cloudflared tunnel --url http://localhost:3001` üzerinden Vercel'deki (veya üretim build'indeki) istemciye `wss://` ile bağlanılıp 4 koltukla tam oyun, çay ikramı, şaplak, sesli sohbet ve bağlantı kopma/geri bağlanma senaryoları başarıyla geçer.

---

## 3. Teknik Risk Kaydı ve Azaltma Stratejileri

| Risk | Etki | Azaltma Stratejisi |
| :--- | :---: | :--- |
| **React re-render kaynaklı FPS düşüşü** | Yüksek | 20 Hz pozlar, zar kareleri ve çay buharı yalnızca `useTransientStore` + `useFrame` üzerinden güncellenir; React state'i yalnızca ayrık olaylarda değişir. |
| **Cloudflare Tunnel idle WebSocket kopması** | Yüksek | Socket.io `pingInterval: 15000`, `pingTimeout: 10000` ayarlarıyla tünel sıcak tutulur; kopmada `ReconnectManager` otomatik kesintisiz oturum geri yükler. |
| **Chromium WebRTC + Web Audio sessizlik hatası** | Orta | Her uzak `MediaStream` için gizli `muted = true` `<audio>` elementi oluşturulur; ses çıkışı yalnızca `PannerNode` üzerinden verilir. |
| **3D taş sürükle-bırak hassasiyeti** | Orta | Sürükleme sırasında sabit eğik ıstaka/masa düzlemi raycast'i + geniş manyetik yuva yakalama (snap) + çift tıklama ve HUD kısayol alternatifleri sunulur. |
| **106 taş draw-call maliyeti** | Orta | Tek paylaşılan taş geometrisi, tek `CanvasTexture` atlası (UV offset veya önbellekli materyal havuzu) ve yalnızca 1 adet gölge üreten ana lamba kullanılır. |
| **101 Okey kural uç durumları (Okey/Sahte Okey/İşlek)** | Yüksek | `okey-engine` sıfır UI bağımlılığıyla izole edilir ve 3D'ye geçmeden önce Faz 1'de kapsamlı Vitest paketi + 20 tam 4-Bot simülasyonuyla doğrulanır. |

---

## 4. Hedef Geliştirme ve Canlı Çalıştırma Akışı (Referans)

Faz 0 tamamlandığında yerel geliştirme ve canlı test akışı şu şekilde işleyecektir:

```bash
# 1. Bağımlılıkları kur (tek sefer)
npm install

# 2. Yerel authoritative sunucuyu başlat (localhost:3001)
npm run dev:server

# 3. (İkinci terminal) Cloudflare Tunnel ile wss:// tüneli aç
cloudflared tunnel --url http://localhost:3001
# Çıktı örneği: https://kafe-demo.trycloudflare.com

# 4. Vercel'deki frontend'e doğrudan bağlan (veya giriş ekranı ⚙️ ayarından gir):
# https://<proje>.vercel.app/?server=wss://kafe-demo.trycloudflare.com

# 5. Kural motoru ve sunucu testlerini çalıştır:
npm test
```

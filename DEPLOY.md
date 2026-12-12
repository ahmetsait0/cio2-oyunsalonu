# KAFE 101 — Canlı Yayın ve Deploy Rehberi (`DEPLOY.md`)

Bu rehber, **KAFE 101** projesinin iki parçasını canlı yayına almayı adım adım açıklar:

1. **Multiplayer Sunucusu (`apps/server`)** — Express + Socket.io + Authoritative 101 Okey & Çay/Sosyal sunucusu (Render.com, Fly.io veya Cloudflare Tunnel).
2. **Web İstemcisi (`apps/web`)** — Next.js App Router + Three.js / R3F 3D sahnesi (**Vercel**).

> **Mimari Not (CORS):** `apps/server/src/cors.ts` varsayılan olarak tüm `https://*.vercel.app` üretim/preview adreslerine ve `http://localhost:*` adreslerine izin verir. Özel bir alan adı (custom domain) bağlarsanız sunucuda `ALLOWED_ORIGINS=https://kafe101.ornek.com` ortam değişkenini eklemeniz yeterlidir.

---

## 1. Adım: Multiplayer Sunucusunu (`apps/server`) Yayına Alma

Önce gerçek zamanlı WebSocket sunucusunu ayağa kaldırın ki elinizde canlı bir `https://...` / `wss://...` adresi olsun.

### Seçenek A: Render.com (En Kolay — Blueprint ile Tek Tık)

Kök dizinde hazır [`render.yaml`](./render.yaml) dosyası bulunur.

1. [Render Dashboard](https://dashboard.render.com/) üzerinden **New + → Blueprint** seçin.
2. GitHub reponuzu (`ahmetsait0/cio2-oyunsalonu`) bağlayın (`main` branch).
3. Render, `render.yaml` içindeki `kafe101-server` servisini otomatik algılayacaktır:
   - **Build Command:** `npm install --include=dev && npm --workspace=@kafe101/okey-engine run build && npm --workspace=@kafe101/shared run build && npm --workspace=@kafe101/server run build`
   - **Start Command:** `npm --workspace=@kafe101/server run start`
   - **Health Check Path:** `/health`
4. Özel domain kullanacaksanız `ALLOWED_ORIGINS` değişkenini ekleyin (`*.vercel.app` için zorunlu değildir).
5. **Apply** deyip kurulum bitince `https://kafe101-server.onrender.com/health` adresine girin; aşağıdaki JSON çıktısını görüyorsanız sunucu hazırdır:
   ```json
   { "ok": true, "service": "kafe-101-server", "uptimeSec": 12 }
   ```

---

### Seçenek B: Fly.io (Düşük Gecikme & Sürekli Açık Container)

Kök dizin yapısına uygun çok aşamalı [`apps/server/Dockerfile`](./apps/server/Dockerfile) hazırdır.

1. [Fly CLI](https://fly.io/docs/flyctl/install/) kurun ve giriş yapın:
   ```bash
   fly auth login
   ```
2. Proje kök dizininde yeni uygulama oluşturun (örnek bölge: Frankfurt `fra`):
   ```bash
   fly launch --dockerfile apps/server/Dockerfile --name kafe101-server --region fra --no-deploy
   ```
3. Oluşan `fly.toml` dosyasında iç portun `3001` ve sağlık kontrolünün `/health` olduğundan emin olun:
   ```toml
   [http_service]
     internal_port = 3001
     force_https = true
     auto_stop_machines = "off"
     auto_start_machines = true
     min_machines_running = 1

     [[http_service.checks]]
       path = "/health"
       interval = "15s"
       timeout = "5s"
   ```
4. Yayınlayın ve doğrulayın:
   ```bash
   fly deploy --dockerfile apps/server/Dockerfile
   curl https://kafe101-server.fly.dev/health
   ```

---

### Seçenek C: Kendi Bilgisayarınız + Cloudflare Tunnel (Hızlı Arkadaş Testi)

Sunucuyu buluta yüklemeden doğrudan kendi bilgisayarınızda çalıştırıp Vercel'deki istemciye bağlayabilirsiniz:

```bash
# Terminal 1: Yerel sunucuyu başlat (:3001)
npm run dev:server

# Terminal 2: Geçici güvenli tünel aç
cloudflared tunnel --url http://localhost:3001
```

Cloudflare'in verdiği adresi (`https://xxxx.trycloudflare.com`) doğrudan Vercel URL'inin sonuna ekleyerek arkadaşlarınızla paylaşabilirsiniz:
`https://<vercel-projeniz>.vercel.app/?server=wss://xxxx.trycloudflare.com`

---

### PartyKit Hakkında Mimari Not

Mevcut sunucu (`apps/server`) Node.js + Express + Socket.io kullanır; bu nedenle kalıcı bellekli odalar için Render.com veya Fly.io doğrudan sıfır kod değişikliğiyle çalışır. İleride **PartyKit** (Cloudflare Durable Objects) altyapısına geçmek isterseniz, `@kafe101/okey-engine` paketi **sıfır çalışma zamanı bağımlılığı** ile saf TypeScript olduğundan `applyAction` / `getSanitizedStateForPlayer` / `decideBotAction` doğrudan bir `Party.Server` sınıfının içine taşınabilir.

---

## 2. Adım: Web İstemcisini (`apps/web`) Vercel'de Yayına Alma

`apps/web/vercel.json` monorepo derleme komutlarını ve WebRTC mikrofon izin başlıklarını (`Permissions-Policy: microphone=(self)`) otomatik tanımlar.

### Vercel Dashboard Üzerinden Kurulum

1. [Vercel Dashboard](https://vercel.com/new) → **Import Git Repository** → `ahmetsait0/cio2-oyunsalonu` reposunu seçin.
2. **Root Directory** alanını **`apps/web`** olarak seçin *(çok önemli — `apps/web/vercel.json` buradan okunur)*.
3. **Environment Variables** bölümüne 1. Adım'da elde ettiğiniz sunucu adresini ekleyin:
   | Değişken Adı | Örnek Değer |
   | :--- | :--- |
   | `NEXT_PUBLIC_WS_URL` | `https://kafe101-server.onrender.com` *(veya `wss://kafe101-server.fly.dev`)* |
   *(İstemci gerekirse `VITE_WS_URL` yedek değişkenini de tanır; `https://` veya `wss://` formatlarının ikisi de otomatik normalize edilir.)*
4. **Deploy** butonuna tıklayın.

### Vercel CLI ile Hızlı Deploy (Alternatif)

```bash
cd apps/web
npx vercel login
npx vercel link
npx vercel env add NEXT_PUBLIC_WS_URL production
npx vercel --prod
```

---

## 3. Adım: Canlı Bağlantıyı Test Etme ve Sunucu Değiştirme

Uygulama açıldığında sunucu adresi aşağıdaki öncelik sırasıyla çözülür:

1. **URL Parametresi:** `https://<site>.vercel.app/?server=wss://<sunucu>`
2. **Giriş Ekranı Sağ Üst `Sunucu ⚙` Ayarı:** `localStorage` içine kaydedilir, **"Test Et"** butonu `/health` uç noktasından canlı ping (`ms`) ölçer.
3. **Ortam Değişkeni:** `NEXT_PUBLIC_WS_URL` (veya `VITE_WS_URL`).
4. **Yerel Geliştirme:** Yalnızca `localhost` üzerinde `http://localhost:3001`.

---

## 4. Yayın Öncesi Doğrulama Kontrol Listesi

```bash
# 1. Tüm paketlerde TypeScript tip kontrolü (0 hata)
npm run typecheck

# 2. 101 Okey kural motoru + Multiplayer & Faz 5 sunucu testleri
npm test

# 3. Tam monorepo üretim derlemesi (okey-engine -> shared -> server -> web)
npm run build
```

- [ ] `https://<sunucu>/health` `200 OK` ve `ok: true` döndürüyor.
- [ ] Vercel URL'si HTTPS üzerinden açılıyor (WebRTC sesli sohbet ve Pointer Lock için HTTPS zorunludur).
- [ ] İki ayrı tarayıcı sekmesinde 6 haneli oda koduyla aynı odaya katılıp yürüyüş, oturma, zar atma, 101 Okey, sobada çay demleme/ikram, şaplak ve sesli sohbet test edildi.

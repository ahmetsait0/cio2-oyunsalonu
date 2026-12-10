# KAFE 101

Tarayıcı tabanlı, 4 oyunculu, 3D First-Person (FPS) Türk Kahvehanesi sosyal simülasyonu, çay demleme & şakalaşma mekanikleri, 3D uzamsal ses/WebRTC sesli sohbet ve sunucu-yetkili tam kurallı 101 Okey oyunu.

## Dokümantasyon

- [Canlı Yayın ve Deploy Rehberi (`DEPLOY.md`)](./DEPLOY.md) — **Vercel + Render.com / Fly.io / Cloudflare Tunnel**
- [Teknik Mimari (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)
- [101 Okey Kuralları & Motor Tasarımı (`docs/OKEY_101_RULES.md`)](./docs/OKEY_101_RULES.md)
- [Aşamalı Geliştirme Planı (`docs/IMPLEMENTATION_PLAN.md`)](./docs/IMPLEMENTATION_PLAN.md)

## Hızlı Başlangıç

```bash
# Bağımlılıkları kur
npm install

# İstemci (Next.js :3000) ve Sunucu (Socket.io :3001) birlikte başlat
npm run dev

# Yalnızca yerel Socket.io sunucusunu başlat
npm run dev:server

# Testler, tip kontrolü ve üretim derlemesi
npm test
npm run typecheck
npm run build
```

## Kontroller

- **W A S D / Shift / Space**: Yürüme, koşma ve zıplama
- **E**: Etkileşim (Kapı, sandalyeye oturma, çaydanlık/bardak/tepsi alma, sobaya koyma, çay doldurma, çay ikramı)
- **G / Q**: Eldeki nesneyi uygun yüzeye (soba, tezgâh, masa) bırakma
- **F**: Masadan kalkma / ayaktayken eldeki çayı yudumlama (**T**: masada otururken bardak altlığındaki çayı yudumlama)
- **R**: Ayaktayken yakın oyuncuya (`<= 1.8m`) şaplak atma / otururken kamerayı masaya odaklama
- **Sağ Tık (Basılı Tut)**: Masada otururken etrafa bakma
- **H / 1–4**: Selam (el sallama) ve hızlı kahvehane reaksiyonları
- **M / V**: Mikrofon aç/kapa ve bas-konuş (WebRTC konumsal sesli sohbet)
- **TAB**: Kahvehane Adisyon / Yazboz skor kağıdını aç/kapa
- **ESC**: Grafik kalitesi, ses seviyeleri, fare hassasiyeti, tuş rehberi ve odadan ayrılma menüsü

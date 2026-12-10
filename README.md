# KAFE 101

Tarayıcı tabanlı, 4 oyunculu, 3D First-Person (FPS) Türk Kahvehanesi sosyal simülasyonu ve sunucu-yetkili tam kurallı 101 Okey oyunu.

## Dokümantasyon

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

## Cloudflare Tunnel + Vercel Bağlantısı

1. Yerel sunucuyu başlatın: `npm run dev:server`
2. Cloudflare Tunnel açın: `cloudflared tunnel --url http://localhost:3001`
3. Vercel üzerinde `apps/web` dizinini yayınlayın ve aşağıdaki öncelik sırasıyla sunucuya bağlanın:
   - URL parametresi: `https://<proje>.vercel.app/?server=wss://<tunel-adresi>.trycloudflare.com`
   - Giriş ekranı sağ üst köşedeki **Sunucu ⚙** ayarı (`localStorage`)
   - `NEXT_PUBLIC_WS_URL` ortam değişkeni

## Kontroller (Faz 1)

- **W A S D**: Yürüme
- **Shift**: Koşma
- **Space**: Zıplama
- **E**: Etkileşim (Kapıyı aç/kapat, Okey masası sandalyelerine otur)
- **Sağ Tık (Basılı Tut)**: Masada otururken etrafa bakma
- **R**: Masada otururken kamerayı tekrar masaya odaklama
- **F**: Masadan ayağa kalkma
- **ESC**: Duraklatma menüsü

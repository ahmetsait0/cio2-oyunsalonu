KAFE 101 — Nostaljik Kahvehane Radyosu Müzik Klasörü

1. Çalınmasını istediğin .mp3 (veya .wav / .ogg) dosyalarını bu klasöre kopyala:
   apps/web/public/audio/radio/

2. Proje ana dizininde şu komutu çalıştır:
   npm run scan:radio

3. Betik tüm parçaların başlıklarını ve sürelerini otomatik okuyup
   `tracks.json` ve `@kafe101/shared` manifestini günceller.
   Ardından `npm run build` veya `npm run dev` ile sunucu + istemci yeni parçaları çalmaya başlar.

Not: Klasör boşken oyun çökmez; yerleşik Web Audio nostalji kanalları devreye girer.

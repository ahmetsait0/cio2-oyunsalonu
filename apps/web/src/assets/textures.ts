import * as THREE from 'three';

const textureCache = new Map<string, THREE.Texture>();

function createCachedCanvasTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  options?: {
    repeatX?: number;
    repeatY?: number;
    srgb?: boolean;
  }
): THREE.CanvasTexture {
  const existing = textureCache.get(key);
  if (existing instanceof THREE.CanvasTexture) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  if (options?.srgb !== false) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (options?.repeatX || options?.repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

/** Deterministik pseudo-random (görsel tutarlılık için) */
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getWoodFloorTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture(
    'wood_floor',
    512,
    512,
    (ctx, w, h) => {
      const rand = seededRand(1011);
      ctx.fillStyle = '#4c321e';
      ctx.fillRect(0, 0, w, h);

      const plankRows = 8;
      const plankH = h / plankRows;

      for (let row = 0; row < plankRows; row += 1) {
        const y = row * plankH;
        const offset = (row % 2) * 140 + Math.floor(rand() * 40);
        const joints = [offset % w, (offset + 256) % w].sort((a, b) => a - b);

        // Tahta taban tonu
        const shade = Math.floor((rand() - 0.5) * 20);
        ctx.fillStyle = `rgb(${84 + shade}, ${54 + Math.floor(shade * 0.7)}, ${32 + Math.floor(shade * 0.4)})`;
        ctx.fillRect(0, y, w, plankH);

        // Ahşap damar çizgileri
        for (let g = 0; g < 26; g += 1) {
          const gy = y + rand() * plankH;
          ctx.strokeStyle =
            rand() > 0.5 ? 'rgba(38, 22, 10, 0.22)' : 'rgba(132, 92, 54, 0.16)';
          ctx.lineWidth = 1 + rand() * 1.8;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(
            w * 0.33,
            gy + (rand() - 0.5) * 6,
            w * 0.66,
            gy + (rand() - 0.5) * 6,
            w,
            gy
          );
          ctx.stroke();
        }

        // Tahta arası yatay derz
        ctx.fillStyle = 'rgba(20, 11, 5, 0.72)';
        ctx.fillRect(0, y, w, 2);

        // Dikey tahta birleşim çizgileri
        for (const jx of joints) {
          ctx.fillRect(jx, y, 2, plankH);
        }
      }
    },
    { repeatX: 5, repeatY: 4 }
  );
}

export function getWainscotingTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture(
    'wainscoting',
    512,
    256,
    (ctx, w, h) => {
      const rand = seededRand(2022);
      ctx.fillStyle = '#3f2616';
      ctx.fillRect(0, 0, w, h);

      const slats = 12;
      const slatW = w / slats;
      for (let i = 0; i < slats; i += 1) {
        const x = i * slatW;
        const delta = Math.floor((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${70 + delta}, ${43 + Math.floor(delta * 0.7)}, ${25 + Math.floor(delta * 0.4)})`;
        ctx.fillRect(x + 2, 8, slatW - 4, h - 16);

        // Dikey oluk gölgesi
        ctx.fillStyle = 'rgba(18, 9, 4, 0.65)';
        ctx.fillRect(x, 0, 2, h);
        ctx.fillStyle = 'rgba(145, 98, 58, 0.16)';
        ctx.fillRect(x + 2, 8, 2, h - 16);
      }

      // Üst ve alt pervaz bandı
      ctx.fillStyle = '#2d1a0e';
      ctx.fillRect(0, 0, w, 12);
      ctx.fillRect(0, h - 14, w, 14);
    },
    { repeatX: 6, repeatY: 1 }
  );
}

export function getPlasterTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture(
    'warm_plaster',
    512,
    512,
    (ctx, w, h) => {
      const rand = seededRand(3033);
      ctx.fillStyle = '#dfc8a3';
      ctx.fillRect(0, 0, w, h);

      // Sıcak nostaljik sıva lekeleri
      for (let i = 0; i < 420; i += 1) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 10 + rand() * 38;
        ctx.fillStyle =
          rand() > 0.45 ? 'rgba(186, 152, 108, 0.08)' : 'rgba(248, 236, 210, 0.08)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeatX: 4, repeatY: 2 }
  );
}

export function getGreenFeltTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture('green_felt', 512, 512, (ctx, w, h) => {
    const rand = seededRand(4044);
    ctx.fillStyle = '#1b5c39';
    ctx.fillRect(0, 0, w, h);

    // İnce çuha dokusu
    for (let i = 0; i < 9000; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(42, 120, 74, 0.18)' : 'rgba(12, 46, 28, 0.2)';
      ctx.fillRect(x, y, 2, 2);
    }

    // Hafif kenar vinyeti + zarif altın çerçeve çizgisi
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.18, w / 2, h / 2, w * 0.72);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
    grad.addColorStop(1, 'rgba(6, 26, 15, 0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(218, 185, 104, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, w - 52, h - 52);
  });
}

export function getMarbleTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture('marmara_marble', 256, 256, (ctx, w, h) => {
    const rand = seededRand(5055);
    ctx.fillStyle = '#e8e2d7';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 24; i += 1) {
      ctx.strokeStyle =
        rand() > 0.5 ? 'rgba(145, 138, 128, 0.22)' : 'rgba(182, 174, 162, 0.26)';
      ctx.lineWidth = 1 + rand() * 3;
      ctx.beginPath();
      const sy = rand() * h;
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(
        w * 0.3,
        sy + (rand() - 0.5) * 65,
        w * 0.7,
        sy + (rand() - 0.5) * 65,
        w,
        sy + (rand() - 0.5) * 40
      );
      ctx.stroke();
    }
  });
}

export function getDoorGlassTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture('door_glass', 512, 512, (ctx, w, h) => {
    // Buzlu sıcak cam tabanı
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#f3dec0');
    grad.addColorStop(1, '#d8b78b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Klasik kahvehane altın şerit çerçevesi
    ctx.strokeStyle = '#6f4219';
    ctx.lineWidth = 8;
    ctx.strokeRect(28, 28, w - 56, h - 56);
    ctx.strokeStyle = '#c89232';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, w - 84, h - 84);

    // Başlık
    ctx.fillStyle = '#3b1d0b';
    ctx.textAlign = 'center';
    ctx.font = 'bold 78px Georgia, serif';
    ctx.fillText('KAFE 101', w / 2, h * 0.44);

    ctx.strokeStyle = '#9c6422';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, h * 0.51);
    ctx.lineTo(w * 0.8, h * 0.51);
    ctx.stroke();

    ctx.fillStyle = '#5a2d12';
    ctx.font = '600 32px Georgia, serif';
    ctx.fillText('KIRAATHANE', w / 2, h * 0.62);

    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillStyle = '#73421c';
    ctx.fillText('Çay · Okey · Sohbet', w / 2, h * 0.73);
  });
}

export function getWallClockTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture('wall_clock', 512, 512, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const r = w * 0.46;

    ctx.fillStyle = '#f5ead4';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#3c2515';
    ctx.lineWidth = 8;
    ctx.stroke();

    // Dakika çizgileri
    for (let i = 0; i < 60; i += 1) {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const isHour = i % 5 === 0;
      const inner = r * (isHour ? 0.83 : 0.9);
      const outer = r * 0.95;
      ctx.strokeStyle = '#2c1b0e';
      ctx.lineWidth = isHour ? 5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }

    // Saat rakamları
    ctx.fillStyle = '#24140a';
    ctx.font = 'bold 38px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let hNum = 1; hNum <= 12; hNum += 1) {
      const a = (hNum / 12) * Math.PI * 2 - Math.PI / 2;
      const nr = r * 0.7;
      ctx.fillText(String(hNum), cx + Math.cos(a) * nr, cy + Math.sin(a) * nr);
    }

    ctx.font = '600 20px Georgia, serif';
    ctx.fillStyle = '#6b4523';
    ctx.fillText('KAFE 101', cx, cy - r * 0.3);
  });
}

export type PaintingVariant = 'bosphorus' | 'tea_poster' | 'tram' | 'calligraphy';

const REAL_PAINTING_URLS: Record<PaintingVariant, string> = {
  bosphorus: '/paintings/bosphorus.jpg',
  tea_poster: '/paintings/tea_poster.jpg',
  tram: '/paintings/tram.jpg',
  calligraphy: '/paintings/cafe_nostalgia.jpg',
};

let sharedTextureLoader: THREE.TextureLoader | null = null;

/**
 * Duvar tabloları için `public/paintings/*.jpg` altındaki gerçek yağlıboya tabloları yükler.
 * Yüklenememe veya SSR durumunda prosedürel CanvasTexture yedeğine düşer.
 */
export function getRealPaintingTexture(variant: PaintingVariant): THREE.Texture {
  const cacheKey = `real_painting_${variant}`;
  const cached = textureCache.get(cacheKey);
  if (cached) return cached;

  if (typeof window === 'undefined') {
    return getPaintingTexture(variant);
  }

  if (!sharedTextureLoader) {
    sharedTextureLoader = new THREE.TextureLoader();
  }

  const url = REAL_PAINTING_URLS[variant] ?? REAL_PAINTING_URLS.bosphorus;
  const tex = sharedTextureLoader.load(
    url,
    (loaded) => {
      loaded.needsUpdate = true;
    },
    undefined,
    () => {
      // Gerçek resim yüklenemezse prosedürel doku zaten yedektir
    }
  );
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(cacheKey, tex);
  return tex;
}

export function getPaintingTexture(variant: PaintingVariant): THREE.CanvasTexture {
  return createCachedCanvasTexture(`painting_${variant}`, 512, 384, (ctx, w, h) => {
    if (variant === 'bosphorus') {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.68);
      sky.addColorStop(0, '#3a2449');
      sky.addColorStop(0.55, '#b64b34');
      sky.addColorStop(1, '#f3b256');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h * 0.68);

      // Güneş
      ctx.fillStyle = '#ffe59c';
      ctx.beginPath();
      ctx.arc(w * 0.68, h * 0.54, 42, 0, Math.PI * 2);
      ctx.fill();

      // Deniz
      const sea = ctx.createLinearGradient(0, h * 0.68, 0, h);
      sea.addColorStop(0, '#31233f');
      sea.addColorStop(1, '#181426');
      ctx.fillStyle = sea;
      ctx.fillRect(0, h * 0.68, w, h * 0.32);

      // Su parıltıları
      ctx.fillStyle = 'rgba(255, 200, 110, 0.45)';
      for (let i = 0; i < 14; i += 1) {
        ctx.fillRect(w * 0.56 + (i % 3) * 14, h * 0.71 + i * 7, 92 - i * 4, 3);
      }

      // İstanbul silüeti (Galata & kubbeler)
      ctx.fillStyle = '#1b111d';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.68);
      ctx.lineTo(w * 0.14, h * 0.58);
      ctx.arc(w * 0.26, h * 0.62, 42, Math.PI, 0);
      ctx.lineTo(w * 0.42, h * 0.62);
      ctx.lineTo(w * 0.5, h * 0.68);
      ctx.lineTo(0, h * 0.68);
      ctx.fill();

      // Minareler & Galata Kulesi
      ctx.fillRect(w * 0.15, h * 0.36, 7, h * 0.28);
      ctx.fillRect(w * 0.38, h * 0.39, 7, h * 0.26);
      ctx.fillRect(w * 0.78, h * 0.34, 34, h * 0.34);
      ctx.beginPath();
      ctx.moveTo(w * 0.77, h * 0.34);
      ctx.lineTo(w * 0.78 + 17, h * 0.22);
      ctx.lineTo(w * 0.78 + 38, h * 0.34);
      ctx.fill();
      return;
    }

    if (variant === 'tea_poster') {
      ctx.fillStyle = '#efe0c1';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#8b2e1b';
      ctx.lineWidth = 10;
      ctx.strokeRect(20, 20, w - 40, h - 40);

      // İnce belli çay bardağı silüeti
      ctx.fillStyle = '#9c2214';
      ctx.beginPath();
      ctx.moveTo(w * 0.42, h * 0.34);
      ctx.quadraticCurveTo(w * 0.46, h * 0.54, w * 0.4, h * 0.74);
      ctx.lineTo(w * 0.6, h * 0.74);
      ctx.quadraticCurveTo(w * 0.54, h * 0.54, w * 0.58, h * 0.34);
      ctx.closePath();
      ctx.fill();

      // Tabak
      ctx.fillStyle = '#c83e2b';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.76, 72, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Buhar çizgileri
      ctx.strokeStyle = 'rgba(120, 72, 42, 0.55)';
      ctx.lineWidth = 5;
      for (const ox of [-20, 0, 20]) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + ox, h * 0.29);
        ctx.quadraticCurveTo(w * 0.5 + ox - 14, h * 0.22, w * 0.5 + ox + 6, h * 0.15);
        ctx.stroke();
      }

      ctx.fillStyle = '#3c1e10';
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText('TAZE DEMLİ ÇAY', w / 2, h * 0.89);
      return;
    }

    if (variant === 'tram') {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#d99b52');
      bg.addColorStop(1, '#5d3420');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Cadde binaları
      ctx.fillStyle = '#382017';
      ctx.fillRect(0, 40, 120, h);
      ctx.fillRect(w - 130, 25, 130, h);

      // Nostaljik kırmızı tramvay
      ctx.fillStyle = '#b42318';
      ctx.fillRect(w * 0.31, h * 0.34, w * 0.38, h * 0.44);
      ctx.fillStyle = '#f5dfb2';
      ctx.fillRect(w * 0.34, h * 0.4, w * 0.32, h * 0.17);
      ctx.fillStyle = '#24140d';
      ctx.fillRect(w * 0.31, h * 0.78, w * 0.38, 16);

      // Far ışığı
      ctx.fillStyle = '#fff1b0';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.69, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f6e4c1';
      ctx.textAlign = 'center';
      ctx.font = 'italic 26px Georgia, serif';
      ctx.fillText('İstiklal Caddesi · 1968', w / 2, h * 0.92);
      return;
    }

    // calligraphy plaque
    ctx.fillStyle = '#183c2c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d9ac52';
    ctx.lineWidth = 8;
    ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, w - 72, h - 72);

    ctx.fillStyle = '#f2d38a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText('HOŞ GELDİNİZ', w / 2, h * 0.34);

    ctx.font = 'italic 26px Georgia, serif';
    ctx.fillStyle = '#f7ebd1';
    ctx.fillText('Gönül ne çay ister ne kahvehane,', w / 2, h * 0.55);
    ctx.fillText('gönül sohbet ister çay bahane.', w / 2, h * 0.68);
  });
}

export function getTavlaTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture('tavla_board', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d8bc8b';
    ctx.fillRect(0, 0, w, h);

    // Ahşap dış çerçeve & orta bar
    ctx.strokeStyle = '#472512';
    ctx.lineWidth = 24;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = '#472512';
    ctx.fillRect(w / 2 - 14, 0, 28, h);

    const drawHalf = (startX: number, halfW: number) => {
      const triW = halfW / 6;
      for (let i = 0; i < 6; i += 1) {
        const x0 = startX + i * triW;
        // Üst üçgenler
        ctx.fillStyle = i % 2 === 0 ? '#5c2314' : '#261812';
        ctx.beginPath();
        ctx.moveTo(x0, 24);
        ctx.lineTo(x0 + triW, 24);
        ctx.lineTo(x0 + triW / 2, h * 0.43);
        ctx.closePath();
        ctx.fill();

        // Alt üçgenler
        ctx.fillStyle = i % 2 === 0 ? '#261812' : '#5c2314';
        ctx.beginPath();
        ctx.moveTo(x0, h - 24);
        ctx.lineTo(x0 + triW, h - 24);
        ctx.lineTo(x0 + triW / 2, h * 0.57);
        ctx.closePath();
        ctx.fill();
      }
    };

    drawHalf(24, w / 2 - 38);
    drawHalf(w / 2 + 14, w / 2 - 38);
  });
}

export function getNewspaperTexture(): THREE.CanvasTexture {
  return createCachedCanvasTexture('newspaper', 256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#e6d8bd';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#25201a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('KAFE POSTASI', w / 2, 34);
    ctx.fillRect(16, 44, w - 32, 3);
    ctx.fillRect(16, 51, w - 32, 1);

    ctx.fillStyle = '#3a3229';
    ctx.fillRect(18, 64, w - 36, 54);
    ctx.fillStyle = '#c4b192';
    ctx.fillRect(24, 70, w - 48, 42);

    ctx.fillStyle = '#4f463b';
    for (let col = 0; col < 2; col += 1) {
      const cx = 18 + col * 114;
      for (let line = 0; line < 16; line += 1) {
        ctx.fillRect(cx, 132 + line * 10, 102, 4);
      }
    }
  });
}

/**
 * Önbelleğe alınmış tüm prosedürel CanvasTexture GPU kaynaklarını serbest bırakır.
 */
export function disposeCachedTextures(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}

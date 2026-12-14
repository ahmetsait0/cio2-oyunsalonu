'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getNewspaperTexture, getWainscotingTexture } from '../textures';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useOkeyStore } from '@/stores/use-okey-store';
import { useSocialStore } from '@/stores/use-social-store';
import { GRAPHICS_PRESETS, useSettingsStore } from '@/stores/use-settings-store';
import type { AssetRenderProps } from '../registry';

const lifeTextureCache = new Map<string, THREE.CanvasTexture>();

function getOrCreateLifeTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const existing = lifeTextureCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  lifeTextureCache.set(key, tex);
  return tex;
}

export function disposeCafeLifeResources(): void {
  for (const tex of lifeTextureCache.values()) {
    tex.dispose();
  }
  lifeTextureCache.clear();
}

// =========================================================================
// 1. TÜPLÜ TELEVİZYON (CRT TV + UYDU ALICISI + KANAL & VURMA ANİMASYONU)
// =========================================================================

function drawMatchScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#1b5e20';
  ctx.fillRect(0, 0, w, h);
  // Saha çizgileri
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 22, w - 36, h - 44);
  ctx.beginPath();
  ctx.moveTo(w / 2, 22);
  ctx.lineTo(w / 2, h - 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
  ctx.stroke();

  // Alt skor tabelası
  ctx.fillStyle = 'rgba(10, 14, 18, 0.88)';
  ctx.fillRect(16, 12, w - 32, 34);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CANLI · 78’', 24, 34);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 15px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('KIRAATHANE 2 - 1 MİSAFİR', w - 24, 34);

  // Minik top & oyuncular
  const dots: Array<[number, number, string]> = [
    [95, 110, '#ef4444'],
    [130, 138, '#ef4444'],
    [172, 92, '#3b82f6'],
    [210, 128, '#3b82f6'],
    [156, 114, '#ffffff'],
  ];
  dots.forEach(([x, y, c]) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, c === '#ffffff' ? 4 : 6, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawWeatherScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0f294a');
  grad.addColorStop(1, '#1e4e7a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = '#1b1108';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('TRT HAVA DURUMU · AKŞAM', w / 2, 23);

  const cities = [
    ['İSTANBUL', '14°C · Parçalı Bulutlu'],
    ['ANKARA', '9°C · Açık Ayaz'],
    ['İZMİR', '18°C · Ilık Meltem'],
  ] as const;
  ctx.textAlign = 'left';
  cities.forEach(([city, desc], idx) => {
    const y = 68 + idx * 38;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(16, y - 20, w - 32, 30);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(city, 26, y);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '13px sans-serif';
    ctx.fillText(desc, 120, y);
  });
}

function drawStaticNoise(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 6) {
    for (let x = 0; x < w; x += 8) {
      const v = Math.floor(35 + Math.random() * 195);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 7, 5);
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.68)';
  ctx.fillRect(28, h / 2 - 22, w - 56, 42);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SİNYAL YOK · [R] VUR!', w / 2, h / 2 + 4);
}

/**
 * Köşedeki Metal Brakete Monteli Nostaljik Gri Tüplü TV + Uydu Alıcısı.
 */
export const CrtTvProcedural = memo(function CrtTvProcedural(_props: AssetRenderProps) {
  const tvChannel = useSocialStore((s) => s.env.tvChannel);
  const tvHitNonce = useSocialStore((s) => s.env.tvHitNonce);

  const bodyRef = useRef<THREE.Group>(null);
  const shakeImpulseRef = useRef(0);
  const prevHitRef = useRef(tvHitNonce);
  const staticAccumRef = useRef(0);

  const matchTex = useMemo(() => getOrCreateLifeTexture('tv_match', 256, 192, drawMatchScreen), []);
  const weatherTex = useMemo(
    () => getOrCreateLifeTexture('tv_weather', 256, 192, drawWeatherScreen),
    []
  );
  const staticTex = useMemo(
    () => getOrCreateLifeTexture('tv_static', 192, 144, drawStaticNoise),
    []
  );

  useEffect(() => {
    if (tvHitNonce !== prevHitRef.current) {
      prevHitRef.current = tvHitNonce;
      shakeImpulseRef.current = 1;
    }
  }, [tvHitNonce]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (shakeImpulseRef.current > 0.001 && bodyRef.current) {
      shakeImpulseRef.current = Math.max(0, shakeImpulseRef.current - dt * 2.8);
      const t = clock.getElapsedTime();
      bodyRef.current.rotation.z = Math.sin(t * 48) * 0.08 * shakeImpulseRef.current;
      bodyRef.current.rotation.x = Math.cos(t * 40) * 0.05 * shakeImpulseRef.current;
    } else if (bodyRef.current) {
      bodyRef.current.rotation.z = THREE.MathUtils.lerp(bodyRef.current.rotation.z, 0, 1 - Math.exp(-12 * dt));
      bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0, 1 - Math.exp(-12 * dt));
    }

    // Yalnızca karıncalı kanaldayken ~10Hz hafif karıncalanma güncellemesi (60 FPS dostu)
    if (tvChannel === 'static') {
      staticAccumRef.current += dt;
      if (staticAccumRef.current >= 0.095) {
        staticAccumRef.current = 0;
        const img = staticTex.image as HTMLCanvasElement | undefined;
        const ctx = img?.getContext('2d');
        if (ctx && img) {
          drawStaticNoise(ctx, img.width, img.height);
          staticTex.needsUpdate = true;
        }
      }
    }
  });

  const activeMap =
    tvChannel === 'match' ? matchTex : tvChannel === 'weather' ? weatherTex : tvChannel === 'static' ? staticTex : null;
  const isOn = tvChannel !== 'off';

  return (
    <group name="crt_tv_procedural">
      {/* Tavan/Duvar Metal Braket Kolu */}
      <mesh position={[0, 0.44, -0.14]}>
        <cylinderGeometry args={[0.025, 0.025, 0.56, 10]} />
        <meshStandardMaterial color="#1f2024" roughness={0.45} metalness={0.82} />
      </mesh>
      <mesh position={[0, 0.16, -0.06]}>
        <boxGeometry args={[0.38, 0.024, 0.34]} />
        <meshStandardMaterial color="#232429" roughness={0.45} metalness={0.8} />
      </mesh>

      {/* TV Ana Gövdesi (Sarsılma Efektli) */}
      <group ref={bodyRef} position={[0, -0.04, 0.02]} rotation={[0.14, 0, 0]}>
        {/* Ön Gri Kasa */}
        <mesh castShadow>
          <boxGeometry args={[0.68, 0.52, 0.24]} />
          <meshStandardMaterial color="#7d8085" roughness={0.48} metalness={0.18} />
        </mesh>
        {/* Arka Konik CRT Tüp Kutusu */}
        <mesh position={[0, 0, -0.19]}>
          <boxGeometry args={[0.46, 0.36, 0.2]} />
          <meshStandardMaterial color="#585a5e" roughness={0.55} metalness={0.15} />
        </mesh>

        {/* Ekran Çerçeve Girintisi */}
        <mesh position={[0, 0.02, 0.122]}>
          <boxGeometry args={[0.56, 0.4, 0.012]} />
          <meshStandardMaterial color="#1a1b1e" roughness={0.5} />
        </mesh>

        {/* Tüplü Ekran Camı */}
        <mesh position={[0, 0.02, 0.13]}>
          <planeGeometry args={[0.51, 0.35]} />
          {isOn && activeMap ? (
            <meshStandardMaterial
              map={activeMap}
              emissive="#ffffff"
              emissiveMap={activeMap}
              emissiveIntensity={tvChannel === 'static' ? 0.72 : 0.92}
              roughness={0.16}
            />
          ) : (
            <meshStandardMaterial color="#16181c" roughness={0.12} metalness={0.25} />
          )}
        </mesh>

        {/* Alt Kontrol Düğmeleri & Güç LED'i */}
        <mesh position={[-0.22, -0.21, 0.126]}>
          <sphereGeometry args={[0.008, 8, 8]} />
          <meshStandardMaterial
            color={isOn ? '#22c55e' : '#ef4444'}
            emissive={isOn ? '#22c55e' : '#7f1d1d'}
            emissiveIntensity={1.6}
          />
        </mesh>
        {[-0.1, -0.04, 0.02, 0.08].map((xOff, idx) => (
          <mesh key={idx} position={[xOff, -0.21, 0.125]}>
            <boxGeometry args={[0.028, 0.016, 0.012]} />
            <meshStandardMaterial color="#383a40" roughness={0.4} />
          </mesh>
        ))}

        {/* Üstteki Küçük Siyah Uydu Alıcısı */}
        <group position={[0.04, 0.29, -0.02]}>
          <mesh>
            <boxGeometry args={[0.28, 0.055, 0.16]} />
            <meshStandardMaterial color="#1b1c20" roughness={0.42} metalness={0.55} />
          </mesh>
          <mesh position={[-0.08, 0, 0.082]}>
            <boxGeometry args={[0.06, 0.02, 0.006]} />
            <meshStandardMaterial color="#0f172a" emissive="#22c55e" emissiveIntensity={1.2} />
          </mesh>
        </group>
      </group>
    </group>
  );
});

// =========================================================================
// 2. AHŞAP KANATLI TAVAN VANTİLATÖRÜ
// =========================================================================

export const CeilingFanProcedural = memo(function CeilingFanProcedural(_props: AssetRenderProps) {
  const rotorRef = useRef<THREE.Group>(null);
  const currentVelRef = useRef(2.4);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const fanSpeed = useSocialStore.getState().env.fanSpeed;
    const targetVel = fanSpeed === 0 ? 0 : fanSpeed === 1 ? 2.4 : 6.8;
    currentVelRef.current = THREE.MathUtils.lerp(
      currentVelRef.current,
      targetVel,
      1 - Math.exp(-3.5 * dt)
    );
    if (rotorRef.current) {
      rotorRef.current.rotation.y += currentVelRef.current * dt;
    }
  });

  return (
    <group name="ceiling_fan_procedural">
      {/* Tavan Rozeti */}
      <mesh position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.08, 0.065, 0.06, 14]} />
        <meshStandardMaterial color="#b48a3e" roughness={0.32} metalness={0.82} />
      </mesh>
      {/* Askı Çubuğu */}
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 0.3, 10]} />
        <meshStandardMaterial color="#3b2214" roughness={0.48} metalness={0.4} />
      </mesh>

      {/* Dönen Motor & 4 Ahşap Kanat */}
      <group ref={rotorRef} position={[0, -0.14, 0]}>
        <mesh>
          <cylinderGeometry args={[0.13, 0.15, 0.11, 18]} />
          <meshStandardMaterial color="#b48a3e" roughness={0.3} metalness={0.84} />
        </mesh>
        <mesh position={[0, -0.07, 0]}>
          <sphereGeometry args={[0.08, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color="#3c2212" roughness={0.46} />
        </mesh>

        {[0, 1, 2, 3].map((idx) => (
          <group key={idx} rotation={[0, (idx * Math.PI) / 2, 0]}>
            {/* Pirinç Kanat Kolu */}
            <mesh position={[0.2, 0, 0]}>
              <boxGeometry args={[0.16, 0.014, 0.045]} />
              <meshStandardMaterial color="#c49540" roughness={0.32} metalness={0.82} />
            </mesh>
            {/* Ahşap Kanat (hafif açılı) */}
            <mesh position={[0.56, 0.005, 0]} rotation={[0.16, 0, 0]}>
              <boxGeometry args={[0.62, 0.016, 0.15]} />
              <meshStandardMaterial color="#59321b" roughness={0.44} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
});

// =========================================================================
// 3. KLASİK BEYAZ ELEKTRİK / VANTİLATÖR ANAHTARI
// =========================================================================

export const WallSwitchProcedural = memo(function WallSwitchProcedural({ variant }: AssetRenderProps) {
  const lightsOn = useSocialStore((s) => s.env.lightsOn);
  const fanSpeed = useSocialStore((s) => s.env.fanSpeed);
  const isFan = variant === 'fan';

  return (
    <group name={`wall_switch_${isFan ? 'fan' : 'light'}`}>
      <mesh>
        <boxGeometry args={[0.095, 0.115, 0.02]} />
        <meshStandardMaterial color="#ede8dd" roughness={0.38} />
      </mesh>
      {isFan ? (
        <mesh position={[0, 0, 0.016]} rotation={[Math.PI / 2, 0, -fanSpeed * 0.9 + 0.9]}>
          <cylinderGeometry args={[0.022, 0.026, 0.018, 12]} />
          <meshStandardMaterial color="#d9d1c3" roughness={0.35} />
        </mesh>
      ) : (
        <mesh position={[0, 0, 0.014]} rotation={[lightsOn ? -0.22 : 0.22, 0, 0]}>
          <boxGeometry args={[0.04, 0.056, 0.014]} />
          <meshStandardMaterial color="#f5f1e8" roughness={0.32} />
        </mesh>
      )}
    </group>
  );
});

// =========================================================================
// 4. İKONİK KAHVEHANE DUVAR TABELALARI (CanvasTexture)
// =========================================================================

export type SignVariant = 'veresiye' | 'sirketten' | 'tas_calan';

const SIGN_TEXTS: Record<SignVariant, { title: string; line1: string; line2: string; accent: string }> = {
  veresiye: {
    title: 'PEŞİN SATIŞ',
    line1: 'VERESİYE TEKLİF',
    line2: 'ETMEYİNİZ!',
    accent: '#991b1b',
  },
  sirketten: {
    title: 'DUYURU',
    line1: 'ÇAYLAR ŞİRKETTEN',
    line2: 'DEĞİL!',
    accent: '#14532d',
  },
  tas_calan: {
    title: 'MASA KURALI',
    line1: 'OKEYDE TAŞ ÇALANIN',
    line2: 'ÇAYI SOĞUSUN!',
    accent: '#7c2d12',
  },
};

export const CafeSignProcedural = memo(function CafeSignProcedural({ variant }: AssetRenderProps) {
  const key = (variant as SignVariant | undefined) ?? 'veresiye';
  const cfg = SIGN_TEXTS[key] ?? SIGN_TEXTS.veresiye;

  const signTex = useMemo(
    () =>
      getOrCreateLifeTexture(`sign_${key}`, 512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#f5e7cb';
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = cfg.accent;
        ctx.lineWidth = 8;
        ctx.strokeRect(16, 16, w - 32, h - 32);

        ctx.fillStyle = cfg.accent;
        ctx.fillRect(16, 16, w - 32, 46);

        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 24px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText(cfg.title, w / 2, 47);

        ctx.fillStyle = '#24140a';
        ctx.font = 'bold 34px Georgia, serif';
        ctx.fillText(cfg.line1, w / 2, 134);
        ctx.font = 'bold 38px Georgia, serif';
        ctx.fillStyle = cfg.accent;
        ctx.fillText(cfg.line2, w / 2, 194);
      }),
    [cfg.accent, cfg.line1, cfg.line2, cfg.title, key]
  );

  return (
    <group name={`cafe_sign_${key}`}>
      <mesh>
        <boxGeometry args={[0.84, 0.44, 0.032]} />
        <meshStandardMaterial color="#3c2212" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, 0.018]}>
        <planeGeometry args={[0.76, 0.36]} />
        <meshStandardMaterial map={signTex} roughness={0.68} />
      </mesh>
    </group>
  );
});

// =========================================================================
// 5. SAATLİ MAARİF TAKVİMİ (SİSTEM SAATİNDEN GÜNÜN TARİHİ)
// =========================================================================

const TR_MONTHS = [
  'OCAK',
  'ŞUBAT',
  'MART',
  'NİSAN',
  'MAYIS',
  'HAZİRAN',
  'TEMMUZ',
  'AĞUSTOS',
  'EYLÜL',
  'EKİM',
  'KASIM',
  'ARALIK',
] as const;

const TR_DAYS = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
] as const;

export const MaarifCalendarProcedural = memo(function MaarifCalendarProcedural(
  _props: AssetRenderProps
) {
  const calendarTex = useMemo(() => {
    const now = new Date();
    const day = now.getDate();
    const month = TR_MONTHS[now.getMonth()] ?? 'OCAK';
    const year = now.getFullYear();
    const weekday = TR_DAYS[now.getDay()] ?? 'Gün';
    const key = `maarif_${year}_${now.getMonth()}_${day}`;

    return getOrCreateLifeTexture(key, 256, 360, (ctx, w, h) => {
      // Kağıt taban
      ctx.fillStyle = '#f8f1e2';
      ctx.fillRect(0, 0, w, h);

      // Üst kırmızı karton başlık
      ctx.fillStyle = '#9e1b18';
      ctx.fillRect(0, 0, w, 92);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 20px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('SAATLİ MAARİF', w / 2, 38);
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('TAKVİMİ · KAFE 101', w / 2, 68);

      // Ay / Yıl bandı
      ctx.fillStyle = '#24150c';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.fillText(`${month} ${year}`, w / 2, 134);

      // Büyük Gün Rakamı
      ctx.fillStyle = '#9e1b18';
      ctx.font = 'bold 116px Georgia, serif';
      ctx.fillText(String(day), w / 2, 248);

      // Haftanın günü
      ctx.fillStyle = '#24150c';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.fillText(weekday, w / 2, 294);

      ctx.strokeStyle = '#c4a87a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(28, 314);
      ctx.lineTo(w - 28, 314);
      ctx.stroke();

      ctx.fillStyle = '#6b4523';
      ctx.font = 'italic 15px Georgia, serif';
      ctx.fillText('“Bir fincan kahvenin kırk yıl...”', w / 2, 340);
    });
  }, []);

  return (
    <group name="maarif_calendar_procedural">
      <mesh>
        <boxGeometry args={[0.28, 0.4, 0.022]} />
        <meshStandardMaterial color="#4e2e19" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0, 0.013]}>
        <planeGeometry args={[0.25, 0.36]} />
        <meshStandardMaterial map={calendarTex} roughness={0.75} />
      </mesh>
    </group>
  );
});

// =========================================================================
// 6. AHŞAP PALTO / ŞAPKA ASKILIĞI
// =========================================================================

export const CoatRackProcedural = memo(function CoatRackProcedural(_props: AssetRenderProps) {
  const woodTex = useMemo(() => getWainscotingTexture(), []);

  return (
    <group name="coat_rack_procedural">
      {/* Üçayaklı Kaide */}
      {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, idx) => (
        <mesh
          key={idx}
          position={[Math.cos(angle) * 0.14, 0.08, Math.sin(angle) * 0.14]}
          rotation={[Math.sin(angle) * 0.55, 0, -Math.cos(angle) * 0.55]}
          castShadow
        >
          <cylinderGeometry args={[0.022, 0.018, 0.34, 8]} />
          <meshStandardMaterial map={woodTex} roughness={0.55} />
        </mesh>
      ))}
      {/* Ana Torna Direk */}
      <mesh position={[0, 0.92, 0]} castShadow>
        <cylinderGeometry args={[0.026, 0.038, 1.72, 12]} />
        <meshStandardMaterial map={woodTex} roughness={0.52} />
      </mesh>
      {/* Üst Pirinç Tepelik */}
      <mesh position={[0, 1.81, 0]}>
        <sphereGeometry args={[0.036, 12, 10]} />
        <meshStandardMaterial color="#c49440" roughness={0.3} metalness={0.85} />
      </mesh>
      {/* 4 Üst Kanca */}
      {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((angle, idx) => (
        <mesh
          key={idx}
          position={[Math.cos(angle) * 0.09, 1.66, Math.sin(angle) * 0.09]}
          rotation={[Math.sin(angle) * 0.7, 0, -Math.cos(angle) * 0.7]}
        >
          <cylinderGeometry args={[0.008, 0.01, 0.18, 8]} />
          <meshStandardMaterial color="#c49440" roughness={0.28} metalness={0.86} />
        </mesh>
      ))}
      {/* Asılı Kahvehane Kasketi (Şapka) */}
      <group position={[0.13, 1.72, 0.04]} rotation={[0.25, 0.4, -0.45]}>
        <mesh>
          <sphereGeometry args={[0.105, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color="#4a3f38" roughness={0.92} />
        </mesh>
        <mesh position={[0, 0, 0.095]} rotation={[0.15, 0, 0]}>
          <cylinderGeometry args={[0.08, 0.09, 0.012, 12, 1, false, -Math.PI * 0.4, Math.PI * 0.8]} />
          <meshStandardMaterial color="#2f2824" roughness={0.88} />
        </mesh>
      </group>
      {/* Asılı Yün Ceket / Palto */}
      <group position={[-0.11, 1.34, 0.02]} rotation={[0, -0.3, 0.08]}>
        <mesh castShadow>
          <boxGeometry args={[0.28, 0.64, 0.12]} />
          <meshStandardMaterial color="#2d3b4e" roughness={0.88} />
        </mesh>
      </group>
    </group>
  );
});

// =========================================================================
// 7. GİRİŞ KAPISI PİRİNÇ ÇINGIRAĞI (KAPI AÇILINCA SALLANIR & ÇALAR)
// =========================================================================

export const DoorBellProcedural = memo(function DoorBellProcedural(_props: AssetRenderProps) {
  const doorOpen = useCafeStore((s) => s.doorOpen);
  const bellRef = useRef<THREE.Group>(null);
  const prevOpenRef = useRef(doorOpen);
  const swingImpulseRef = useRef(0);

  useEffect(() => {
    if (doorOpen !== prevOpenRef.current) {
      prevOpenRef.current = doorOpen;
      swingImpulseRef.current = 1;
      if (useCafeStore.getState().hasEnteredCafe && doorOpen) {
        soundManager.play('door_bell', [0, 2.25, 4.82], 0.92);
      }
    }
  }, [doorOpen]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (swingImpulseRef.current > 0.001) {
      swingImpulseRef.current = Math.max(0, swingImpulseRef.current - dt * 0.55);
      if (bellRef.current) {
        bellRef.current.rotation.z =
          Math.sin(clock.getElapsedTime() * 14) * 0.42 * swingImpulseRef.current;
      }
    } else if (bellRef.current) {
      bellRef.current.rotation.z = THREE.MathUtils.lerp(bellRef.current.rotation.z, 0, 1 - Math.exp(-8 * dt));
    }
  });

  return (
    <group name="door_bell_procedural">
      {/* Kıvrımlı Pirinç Duvar Braketi */}
      <mesh position={[0, 0.05, -0.05]} rotation={[0.45, 0, 0]}>
        <cylinderGeometry args={[0.008, 0.01, 0.14, 8]} />
        <meshStandardMaterial color="#c99b42" roughness={0.28} metalness={0.86} />
      </mesh>
      <group ref={bellRef} position={[0, 0.02, 0.01]}>
        <mesh position={[0, -0.02, 0]}>
          <cylinderGeometry args={[0.004, 0.004, 0.04, 8]} />
          <meshStandardMaterial color="#c99b42" roughness={0.3} metalness={0.86} />
        </mesh>
        <mesh position={[0, -0.065, 0]}>
          <cylinderGeometry args={[0.02, 0.048, 0.068, 16, 1, true]} />
          <meshStandardMaterial color="#d4a64a" roughness={0.24} metalness={0.9} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.095, 0]}>
          <sphereGeometry args={[0.01, 8, 8]} />
          <meshStandardMaterial color="#8f6a24" roughness={0.35} metalness={0.85} />
        </mesh>
      </group>
    </group>
  );
});

// =========================================================================
// 8. ZİGON SEHPA + KÜLLÜK, TESPİH, GAZETE, ODUN KÜTÜĞÜ & KESTANE
// =========================================================================

export const ZigonSehpaProcedural = memo(function ZigonSehpaProcedural(_props: AssetRenderProps) {
  const woodTex = useMemo(() => getWainscotingTexture(), []);

  return (
    <group name="zigon_sehpa_procedural">
      {/* 4 İnce Ahşap Ayak */}
      {(
        [
          [-0.2, -0.15],
          [0.2, -0.15],
          [-0.2, 0.15],
          [0.2, 0.15],
        ] as const
      ).map(([lx, lz], idx) => (
        <mesh key={idx} position={[lx, 0.25, lz]} castShadow>
          <boxGeometry args={[0.036, 0.5, 0.036]} />
          <meshStandardMaterial map={woodTex} roughness={0.55} />
        </mesh>
      ))}
      {/* Üst Tabla (y = 0.52m) */}
      <mesh position={[0, 0.505, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.52, 0.03, 0.4]} />
        <meshStandardMaterial map={woodTex} roughness={0.48} />
      </mesh>
      {/* Klasik Cam Küllük */}
      <group position={[0.14, 0.532, -0.08]}>
        <mesh>
          <cylinderGeometry args={[0.052, 0.044, 0.026, 14]} />
          <meshStandardMaterial color="#8ca49d" roughness={0.16} transparent opacity={0.78} />
        </mesh>
      </group>
    </group>
  );
});

const TESPIH_BEAD_COUNT = 16;

export const TespihProcedural = memo(function TespihProcedural({ variant }: AssetRenderProps) {
  const isHanging = variant === 'hand';
  const beads = useMemo(() => {
    const arr: Array<[number, number, number]> = [];
    for (let i = 0; i < TESPIH_BEAD_COUNT; i += 1) {
      const a = (i / TESPIH_BEAD_COUNT) * Math.PI * 2;
      if (isHanging) {
        arr.push([Math.sin(a) * 0.028, -0.045 + Math.cos(a) * 0.045, 0]);
      } else {
        arr.push([Math.cos(a) * 0.045, 0.008, Math.sin(a) * 0.038]);
      }
    }
    return arr;
  }, [isHanging]);

  return (
    <group name="tespih_procedural">
      {beads.map((pos, idx) => (
        <mesh key={idx} position={pos}>
          <sphereGeometry args={[0.008, 8, 8]} />
          <meshStandardMaterial color="#c97118" roughness={0.22} metalness={0.12} />
        </mesh>
      ))}
      {/* İmame */}
      <mesh position={isHanging ? [0, 0.012, 0] : [0.056, 0.008, 0]} rotation={[0, 0, isHanging ? 0 : Math.PI / 2]}>
        <cylinderGeometry args={[0.006, 0.009, 0.028, 8]} />
        <meshStandardMaterial color="#9e4d0a" roughness={0.25} />
      </mesh>
      {/* Püskül */}
      <mesh position={isHanging ? [0, 0.036, 0] : [0.08, 0.008, 0]} rotation={[0, 0, isHanging ? 0 : Math.PI / 2]}>
        <cylinderGeometry args={[0.009, 0.004, 0.026, 8]} />
        <meshStandardMaterial color="#d4af37" roughness={0.45} metalness={0.6} />
      </mesh>
    </group>
  );
});

export const NewspaperProcedural = memo(function NewspaperProcedural(_props: AssetRenderProps) {
  const newsTex = useMemo(() => getNewspaperTexture(), []);
  return (
    <group name="newspaper_procedural">
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.24, 0.01, 0.31]} />
        <meshStandardMaterial map={newsTex} roughness={0.88} />
      </mesh>
    </group>
  );
});

export const FirewoodLogProcedural = memo(function FirewoodLogProcedural(_props: AssetRenderProps) {
  return (
    <group name="firewood_log_procedural">
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.044, 0.048, 0.34, 8]} />
        <meshStandardMaterial color="#5c381f" roughness={0.92} />
      </mesh>
    </group>
  );
});

export function ChestnutBatchProcedural({
  count,
  cookProgress,
  isCooked,
}: {
  count: number;
  cookProgress: number;
  isCooked: boolean;
}) {
  const steamRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!steamRef.current) return;
    const steamAllowed = GRAPHICS_PRESETS[useSettingsStore.getState().graphicsQuality].steamEnabled;
    const active = steamAllowed && count > 0 && (cookProgress > 10 || isCooked);
    steamRef.current.visible = active;
    if (!active) return;

    const t = clock.getElapsedTime();
    steamRef.current.children.forEach((child, idx) => {
      const p = (t * 0.65 + idx * 0.33) % 1;
      child.position.y = p * 0.18;
      child.position.x = Math.sin(t * 2.5 + idx * 1.7) * 0.014;
      child.scale.setScalar(0.5 + p * 0.9);
      const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(p * Math.PI) * 0.22;
    });
  });

  const offsets: Array<[number, number, number]> = [
    [-0.04, 0.012, -0.02],
    [0.03, 0.012, -0.03],
    [0.0, 0.012, 0.025],
    [-0.05, 0.012, 0.035],
    [0.045, 0.012, 0.03],
  ];

  const shellColor = isCooked ? '#381d10' : cookProgress > 40 ? '#572f1a' : '#744225';

  return (
    <group name="chestnuts_on_stove">
      {/* Küçük Emaye Tepsi Altlığı */}
      <mesh position={[0, 0.004, 0]}>
        <cylinderGeometry args={[0.105, 0.095, 0.008, 16]} />
        <meshStandardMaterial color="#302b2a" roughness={0.45} metalness={0.75} />
      </mesh>
      {offsets.slice(0, count).map((pos, idx) => (
        <mesh key={idx} position={pos} scale={[1.15, 0.8, 0.95]}>
          <sphereGeometry args={[0.019, 10, 8]} />
          <meshStandardMaterial color={shellColor} roughness={isCooked ? 0.42 : 0.72} />
        </mesh>
      ))}
      <group ref={steamRef} position={[0, 0.04, 0]}>
        {[0, 1, 2].map((idx) => (
          <mesh key={idx} userData={{ ignoreRaycast: true }}>
            <sphereGeometry args={[0.016, 6, 6]} />
            <meshBasicMaterial color="#fff8ef" transparent opacity={0.18} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// =========================================================================
// 9. CANLI 3D YAZBOZ (SKOR TAHTASI — KARA TAHTA + CanvasTexture)
// =========================================================================

export const LiveYazbozProcedural = memo(function LiveYazbozProcedural(_props: AssetRenderProps) {
  const gameState = useOkeyStore((s) => s.gameState);

  const canvasTex = useMemo(() => {
    const tex = getOrCreateLifeTexture('live_yazboz_board', 512, 384, (ctx, w, h) => {
      ctx.fillStyle = '#14261c';
      ctx.fillRect(0, 0, w, h);
    });
    return tex;
  }, []);

  useEffect(() => {
    const canvas = canvasTex.image as HTMLCanvasElement | undefined;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;
    const w = canvas.width;
    const h = canvas.height;

    // Kara tahta arka planı + hafif tebeşir tozu
    ctx.fillStyle = '#14261c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.textAlign = 'center';
    const header = gameState
      ? `KAFE 101 YAZBOZ · EL ${gameState.roundIndex}/${gameState.config.totalRounds}`
      : 'KAFE 101 YAZBOZ · BEKLENİYOR';
    ctx.fillText(header, w / 2, 52);

    ctx.strokeStyle = 'rgba(253, 230, 138, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(28, 70);
    ctx.lineTo(w - 28, 70);
    ctx.stroke();

    if (!gameState) {
      ctx.fillStyle = '#e5e7eb';
      ctx.font = '20px sans-serif';
      ctx.fillText('Okey masasına oturup zar atıldığında', w / 2, 165);
      ctx.fillText('canlı skorlar ve cezalar buraya yazılır.', w / 2, 200);
    } else {
      const colW = (w - 56) / 4;
      ([0, 1, 2, 3] as const).forEach((seatIdx, idx) => {
        const p = gameState.players[seatIdx];
        const cx = 28 + colW * idx + colW / 2;
        if (idx > 0) {
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.beginPath();
          ctx.moveTo(28 + colW * idx, 82);
          ctx.lineTo(28 + colW * idx, h - 30);
          ctx.stroke();
        }

        const isActive = gameState.turn?.activeSeat === p.seat;
        ctx.fillStyle = isActive ? '#86efac' : '#f8fafc';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(p.displayName.slice(0, 10), cx, 108);

        ctx.fillStyle = p.openedType ? '#fbbf24' : 'rgba(255,255,255,0.45)';
        ctx.font = '13px sans-serif';
        ctx.fillText(
          p.openedType === 'runs' ? 'Seri Açtı' : p.openedType === 'pairs' ? 'Çift Açtı' : 'Kapalı',
          cx,
          134
        );

        // Toplam Puan
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 42px monospace';
        ctx.fillText(String(p.totalScore), cx, 202);

        // Ceza Puanı
        const penalty = p.roundPenalty;
        ctx.fillStyle = penalty > 0 ? '#fda4af' : 'rgba(255,255,255,0.5)';
        ctx.font = '14px sans-serif';
        ctx.fillText(penalty > 0 ? `Ceza: +${penalty}` : 'Ceza Yok', cx, 244);

        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.font = '13px sans-serif';
        ctx.fillText(`${p.handCount} taş`, cx, 282);
      });
    }

    canvasTex.needsUpdate = true;
  }, [canvasTex, gameState]);

  return (
    <group name="live_yazboz_procedural">
      {/* Ahşap Dış Çerçeve */}
      <mesh>
        <boxGeometry args={[1.36, 0.98, 0.04]} />
        <meshStandardMaterial color="#4a2b17" roughness={0.55} />
      </mesh>
      {/* Tebeşir Rafı */}
      <mesh position={[0, -0.47, 0.04]}>
        <boxGeometry args={[1.34, 0.035, 0.06]} />
        <meshStandardMaterial color="#3c2212" roughness={0.55} />
      </mesh>
      {/* İki Küçük Tebeşir */}
      <mesh position={[-0.25, -0.445, 0.05]} rotation={[0, 0.2, Math.PI / 2]}>
        <cylinderGeometry args={[0.008, 0.008, 0.06, 6]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.95} />
      </mesh>
      <mesh position={[0.18, -0.445, 0.05]} rotation={[0, -0.15, Math.PI / 2]}>
        <cylinderGeometry args={[0.008, 0.008, 0.05, 6]} />
        <meshStandardMaterial color="#fde047" roughness={0.95} />
      </mesh>
      {/* Canlı Yazboz Yüzeyi */}
      <mesh position={[0, 0, 0.022]}>
        <planeGeometry args={[1.26, 0.88]} />
        <meshStandardMaterial map={canvasTex} roughness={0.86} />
      </mesh>
    </group>
  );
});

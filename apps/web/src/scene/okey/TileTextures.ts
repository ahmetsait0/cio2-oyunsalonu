import * as THREE from 'three';
import type { TileColor, TileNumber } from '@kafe101/okey-engine';
import { OKEY_RACK_LAYOUT } from '@kafe101/shared';

const TILE_INK: Record<TileColor, string> = {
  red: '#c61f1f',
  blue: '#1656ad',
  black: '#1c1c20',
  yellow: '#d98000',
};

const faceMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
const dieMaterialCache = new Map<number, THREE.MeshStandardMaterial>();

let sharedTileBackMat: THREE.MeshStandardMaterial | null = null;
let sharedTileSideMat: THREE.MeshStandardMaterial | null = null;
let sharedTileGeometry: THREE.BoxGeometry | null = null;
let sharedDieGeometry: THREE.BoxGeometry | null = null;

export function getSharedOkeyTileGeometry(): THREE.BoxGeometry {
  if (!sharedTileGeometry) {
    sharedTileGeometry = new THREE.BoxGeometry(
      OKEY_RACK_LAYOUT.tileWidth,
      OKEY_RACK_LAYOUT.tileHeight,
      OKEY_RACK_LAYOUT.tileDepth
    );
  }
  return sharedTileGeometry;
}

export function getSharedDieGeometry(): THREE.BoxGeometry {
  if (!sharedDieGeometry) {
    sharedDieGeometry = new THREE.BoxGeometry(0.028, 0.028, 0.028);
  }
  return sharedDieGeometry;
}

export function getOkeyTileSideMaterial(): THREE.MeshStandardMaterial {
  if (!sharedTileSideMat) {
    sharedTileSideMat = new THREE.MeshStandardMaterial({
      color: '#dfd3bc',
      roughness: 0.34,
      metalness: 0.04,
    });
  }
  return sharedTileSideMat;
}

export function getOkeyTileBackMaterial(): THREE.MeshStandardMaterial {
  if (!sharedTileBackMat) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 176;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#efe4cc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#d3c2a1';
      ctx.lineWidth = 6;
      ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
      // Hafif orta kabartma çemberi
      ctx.strokeStyle = 'rgba(175, 152, 118, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2, 22, 0, Math.PI * 2);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    sharedTileBackMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.36,
      metalness: 0.04,
    });
  }
  return sharedTileBackMat;
}

export function getOkeyTileFaceMaterial(
  color: TileColor | null,
  number: TileNumber | null,
  isFalseJoker: boolean
): THREE.MeshStandardMaterial {
  const key = isFalseJoker ? 'FJ' : `${color ?? 'none'}_${number ?? 0}`;
  const cached = faceMaterialCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;

    // Fildişi melamin taş tabanı
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#fcf7ec');
    bgGrad.addColorStop(1, '#ede1cb');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // İnce dış pah çerçevesi
    ctx.strokeStyle = '#d2c0a1';
    ctx.lineWidth = 6;
    ctx.strokeRect(7, 7, w - 14, h - 14);

    if (isFalseJoker) {
      // Geleneksel Sahte Okey yonca / yıldız amblemi
      ctx.strokeStyle = '#b98324';
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 18, w - 36, h - 36);

      const cx = w / 2;
      const cy = h * 0.44;
      ctx.fillStyle = '#b91c1c';
      for (const [ox, oy] of [
        [0, -24],
        [-22, 10],
        [22, 10],
      ] as [number, number][]) {
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, 20, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(cx, cy + 2, 14, 0, Math.PI * 2);
      ctx.fill();

      // Sap
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(cx - 5, cy + 24, 10, 26);

      ctx.fillStyle = '#78350f';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('OKEY', w / 2, h * 0.84);
    } else if (color !== null && number !== null) {
      const ink = TILE_INK[color];

      // Ana rakam (yüksek kontrastlı net tipografi)
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = number >= 10 ? '900 104px Arial, sans-serif' : '900 116px Arial, sans-serif';
      ctx.fillText(String(number), w / 2, h * 0.41);

      // Sayı altındaki oyuk renkli küçük çukur (dimple) detayı
      const pipX = w / 2;
      const pipY = h * 0.77;
      const pipR = 17;

      const rimGrad = ctx.createRadialGradient(pipX - 3, pipY - 3, 2, pipX, pipY, pipR);
      rimGrad.addColorStop(0, ink);
      rimGrad.addColorStop(0.7, ink);
      rimGrad.addColorStop(1, '#3b2e22');

      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(pipX, pipY, pipR, 0, Math.PI * 2);
      ctx.fill();

      // Çukur üst kenar ışık yansıması (içbükey derinlik hissi)
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pipX, pipY, pipR + 1, 0.25, Math.PI - 0.25);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.28,
    metalness: 0.04,
  });
  faceMaterialCache.set(key, mat);
  return mat;
}

/**
 * BoxGeometry yüz sırası için zar dokusu:
 * [+X -> 3, -X -> 4, +Y -> 1, -Y -> 6, +Z -> 2, -Z -> 5]
 */
function getDieFaceMaterial(pips: number): THREE.MeshStandardMaterial {
  const cached = dieMaterialCache.get(pips);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#faf5e8';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#d8ccb2';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 120, 120);

    const coords: Record<number, [number, number][]> = {
      1: [[64, 64]],
      2: [
        [34, 34],
        [94, 94],
      ],
      3: [
        [32, 32],
        [64, 64],
        [96, 96],
      ],
      4: [
        [34, 34],
        [94, 34],
        [34, 94],
        [94, 94],
      ],
      5: [
        [32, 32],
        [96, 32],
        [64, 64],
        [32, 96],
        [96, 96],
      ],
      6: [
        [34, 28],
        [94, 28],
        [34, 64],
        [94, 64],
        [34, 100],
        [94, 100],
      ],
    };

    ctx.fillStyle = pips === 1 ? '#b91c1c' : '#18181b';
    const r = pips === 1 ? 15 : 10.5;
    for (const [px, py] of coords[pips] ?? []) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.3,
    metalness: 0.05,
  });
  dieMaterialCache.set(pips, mat);
  return mat;
}

let cachedDieMaterials: THREE.MeshStandardMaterial[] | null = null;

/** [+X:3, -X:4, +Y:1, -Y:6, +Z:2, -Z:5] */
export function getDieMaterials(): THREE.MeshStandardMaterial[] {
  if (!cachedDieMaterials) {
    cachedDieMaterials = [
      getDieFaceMaterial(3),
      getDieFaceMaterial(4),
      getDieFaceMaterial(1),
      getDieFaceMaterial(6),
      getDieFaceMaterial(2),
      getDieFaceMaterial(5),
    ];
  }
  return cachedDieMaterials;
}

/**
 * Tüm paylaşılan Okey taşı ve zar geometrilerini, materyallerini ve CanvasTexture'larını GPU'dan temizler.
 */
export function disposeTileResources(): void {
  for (const mat of faceMaterialCache.values()) {
    mat.map?.dispose();
    mat.dispose();
  }
  faceMaterialCache.clear();

  for (const mat of dieMaterialCache.values()) {
    mat.map?.dispose();
    mat.dispose();
  }
  dieMaterialCache.clear();
  cachedDieMaterials = null;

  if (sharedTileBackMat) {
    sharedTileBackMat.map?.dispose();
    sharedTileBackMat.dispose();
    sharedTileBackMat = null;
  }
  if (sharedTileSideMat) {
    sharedTileSideMat.dispose();
    sharedTileSideMat = null;
  }
  if (sharedTileGeometry) {
    sharedTileGeometry.dispose();
    sharedTileGeometry = null;
  }
  if (sharedDieGeometry) {
    sharedDieGeometry.dispose();
    sharedDieGeometry = null;
  }
}

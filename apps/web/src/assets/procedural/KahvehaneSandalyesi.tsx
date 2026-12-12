'use client';

import React, { useMemo } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import * as THREE from 'three';

export type SandalyeVaryanti = 'vernikli' | 'eskitme' | 'ceviz' | 'boyali_yesil';

export interface KahvehaneSandalyesiProps
  extends Omit<ThreeElements['group'], 'castShadow' | 'receiveShadow'> {
  /** Ahşap kaplama / boya stili */
  variant?: SandalyeVaryanti;
  /** Klasik kumaş kahvehane minderi ekler */
  hasCushion?: boolean;
  /** Minder kumaş rengi (hex) */
  cushionColor?: string;
  /** Gölge oluşturma ve alma */
  castShadow?: boolean;
  receiveShadow?: boolean;
}

interface VariantPalette {
  base: string;
  grain: string;
  highlight: string;
  roughness: number;
  metalness: number;
  wear: number;
}

const VARIANT_PALETTES: Record<SandalyeVaryanti, VariantPalette> = {
  vernikli: {
    base: '#9b6434',
    grain: '#693d18',
    highlight: '#bd854d',
    roughness: 0.36,
    metalness: 0.04,
    wear: 0.15,
  },
  eskitme: {
    base: '#876243',
    grain: '#573c25',
    highlight: '#b49272',
    roughness: 0.72,
    metalness: 0.02,
    wear: 0.65,
  },
  ceviz: {
    base: '#543521',
    grain: '#2f1b0e',
    highlight: '#734b30',
    roughness: 0.44,
    metalness: 0.04,
    wear: 0.2,
  },
  boyali_yesil: {
    base: '#2b5241',
    grain: '#1e3b2e',
    highlight: '#7c5d41', // Boya dökülen yerlerden çıkan ham ahşap
    roughness: 0.52,
    metalness: 0.03,
    wear: 0.45,
  },
};

// Arka dikmenin yüksekliğe (Y) göre Z merkezini hesaplar
function getBackPostZ(y: number): number {
  if (y <= 0.43) {
    return -0.205 + (y / 0.43) * 0.03;
  }
  return -0.175 - ((y - 0.43) / 0.44) * 0.09;
}

// --- PROSEDÜREL DOKU VE MATERYAL ÖNBELLEĞİ ---

const materialCache = new Map<
  string,
  { main: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial }
>();
const fabricMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
let rubberMaterialCache: THREE.MeshStandardMaterial | null = null;

function createWoodTextures(variant: SandalyeVaryanti): {
  map: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
} {
  if (typeof document === 'undefined') return { map: null, bumpMap: null };

  const palette = VARIANT_PALETTES[variant];
  const size = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (!ctx || !bCtx) return { map: null, bumpMap: null };

  // Taban renk
  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Deterministik pseudo-random (her yüklemede aynı doku)
  let seed = variant.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 17);
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Ahşap damar çizgileri
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const width = 1 + rand() * 3.5;
    const waveAmp = 2 + rand() * 7;
    const waveFreq = 0.008 + rand() * 0.015;
    const phase = rand() * Math.PI * 2;

    ctx.strokeStyle = rand() > 0.25 ? palette.grain : palette.highlight;
    ctx.globalAlpha = 0.08 + rand() * 0.22;
    ctx.lineWidth = width;

    bCtx.strokeStyle = rand() > 0.5 ? '#666666' : '#9c9c9c';
    bCtx.globalAlpha = 0.16;
    bCtx.lineWidth = width;

    ctx.beginPath();
    bCtx.beginPath();
    for (let y = 0; y <= size; y += 16) {
      const dx = Math.sin(y * waveFreq + phase) * waveAmp;
      if (y === 0) {
        ctx.moveTo(x + dx, y);
        bCtx.moveTo(x + dx, y);
      } else {
        ctx.lineTo(x + dx, y);
        bCtx.lineTo(x + dx, y);
      }
    }
    ctx.stroke();
    bCtx.stroke();
  }

  // Küçük budak detayları
  for (let k = 0; k < 3; k++) {
    const kx = 60 + rand() * (size - 120);
    const ky = 60 + rand() * (size - 120);
    const rx = 6 + rand() * 10;
    const ry = 18 + rand() * 28;
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = palette.grain;
    ctx.beginPath();
    ctx.ellipse(kx, ky, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Kullanım aşınması / çizikler (eskitme & boyalı yeşil için belirgin)
  if (palette.wear > 0.2) {
    const scratchCount = Math.floor(palette.wear * 80);
    for (let s = 0; s < scratchCount; s++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const len = 8 + rand() * 35;
      const angle = (rand() - 0.5) * 0.6;
      ctx.globalAlpha = 0.12 + palette.wear * 0.28;
      ctx.strokeStyle = palette.highlight;
      ctx.lineWidth = 0.8 + rand() * 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(angle) * len, sy + Math.sin(angle) * len);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 1.5);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 1.5);

  return { map, bumpMap };
}

function getWoodMaterials(variant: SandalyeVaryanti) {
  const cached = materialCache.get(variant);
  if (cached) return cached;

  const palette = VARIANT_PALETTES[variant];
  const { map, bumpMap } = createWoodTextures(variant);

  const main = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map,
    bumpMap,
    bumpScale: 0.003,
    roughness: palette.roughness,
    metalness: palette.metalness,
  });

  // Ahşap kavelalar (çiviler) ve gölgeli iç birleşimler için hafif koyu ton
  const dark = new THREE.MeshStandardMaterial({
    color: '#ccb9a8',
    map,
    bumpMap,
    bumpScale: 0.004,
    roughness: Math.min(1, palette.roughness + 0.14),
    metalness: palette.metalness,
  });

  const pair = { main, dark };
  materialCache.set(variant, pair);
  return pair;
}

function getFabricMaterial(colorHex: string): THREE.MeshStandardMaterial {
  const cached = fabricMaterialCache.get(colorHex);
  if (cached) return cached;

  let bumpMap: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 4) {
        for (let x = 0; x < 128; x += 4) {
          ctx.fillStyle = (x + y) % 8 === 0 ? '#a4a4a4' : '#5e5e5e';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      bumpMap = new THREE.CanvasTexture(c);
      bumpMap.wrapS = THREE.RepeatWrapping;
      bumpMap.wrapT = THREE.RepeatWrapping;
      bumpMap.repeat.set(8, 8);
    }
  }

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    bumpMap,
    bumpScale: 0.004,
    roughness: 0.9,
    metalness: 0.0,
  });
  fabricMaterialCache.set(colorHex, mat);
  return mat;
}

function getRubberMaterial(): THREE.MeshStandardMaterial {
  if (!rubberMaterialCache) {
    rubberMaterialCache = new THREE.MeshStandardMaterial({
      color: '#22201f',
      roughness: 0.85,
      metalness: 0.05,
    });
  }
  return rubberMaterialCache;
}

// --- PAYLAŞILAN GEOMETRİ HAVUZU ---

interface ChairGeometries {
  frontLeg: THREE.LatheGeometry;
  frontLegTopBlock: THREE.BoxGeometry;
  backPost: THREE.ExtrudeGeometry;
  topCrestSlat: THREE.ExtrudeGeometry;
  midBackSlat: THREE.ExtrudeGeometry;
  lowBackSlat: THREE.ExtrudeGeometry;
  rungUnit: THREE.LatheGeometry;
  dowelPeg: THREE.CylinderGeometry;
  footGlide: THREE.CylinderGeometry;
  cornerBrace: THREE.BoxGeometry;
  seatPlank1: THREE.ExtrudeGeometry;
  seatPlank2: THREE.ExtrudeGeometry;
  seatPlank3: THREE.ExtrudeGeometry;
  seatPlank4: THREE.ExtrudeGeometry;
  seatRearFill: THREE.ExtrudeGeometry;
  cushionBody: THREE.ExtrudeGeometry;
  cushionButton: THREE.CylinderGeometry;
  cushionTie: THREE.BoxGeometry;
}

let sharedGeometries: ChairGeometries | null = null;

/**
 * Sahne unmount edildiğinde paylaşılan sandalye geometrilerini, dokularını ve materyallerini temizler.
 */
export function disposeKahvehaneSandalyesiResources(): void {
  if (sharedGeometries) {
    Object.values(sharedGeometries).forEach((geo: THREE.BufferGeometry) => geo.dispose());
    sharedGeometries = null;
  }

  for (const { main, dark } of materialCache.values()) {
    main.map?.dispose();
    main.bumpMap?.dispose();
    main.dispose();
    dark.dispose();
  }
  materialCache.clear();

  for (const mat of fabricMaterialCache.values()) {
    mat.bumpMap?.dispose();
    mat.dispose();
  }
  fabricMaterialCache.clear();

  if (rubberMaterialCache) {
    rubberMaterialCache.dispose();
    rubberMaterialCache = null;
  }
}

function createBeveledPlank(
  width: number,
  height: number,
  depth: number,
  bevel = 0.003
): THREE.ExtrudeGeometry {
  const hw = width / 2 - bevel;
  const hd = depth / 2 - bevel;
  const r = Math.min(0.008, hw * 0.2, hd * 0.35);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });

  geo.translate(0, 0, -(height - bevel * 2) / 2);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createCurvedBackSlat(
  width: number,
  height: number,
  thickness: number,
  bow: number
): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const ht = thickness / 2;
  const bevel = 0.002;

  // shape.x -> Dünya X, shape.y -> -Dünya Z (sırtın arkaya doğru kavislenmesi)
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -ht);
  shape.quadraticCurveTo(0, 2 * bow - ht, hw, -ht);
  shape.lineTo(hw, ht);
  shape.quadraticCurveTo(0, 2 * bow + ht, -hw, ht);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 14,
  });

  geo.translate(0, 0, -(height - bevel * 2) / 2);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createBackPostGeometry(): THREE.ExtrudeGeometry {
  // Yan profil (shape.x = Dünya Z, shape.y = Dünya Y)
  const shape = new THREE.Shape();
  shape.moveTo(-0.189, 0.004);
  shape.lineTo(-0.157, 0.43);
  shape.lineTo(-0.25, 0.862);
  shape.quadraticCurveTo(-0.265, 0.876, -0.28, 0.862);
  shape.lineTo(-0.193, 0.43);
  shape.lineTo(-0.221, 0.004);
  shape.closePath();

  const extrudeDepth = 0.028;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 8,
  });

  geo.translate(0, 0, -extrudeDepth / 2);
  geo.rotateY(-Math.PI / 2); // local +X -> +Z, kalınlık X eksenine oturur
  geo.computeVertexNormals();
  return geo;
}

function getSharedGeometries(): ChairGeometries {
  if (sharedGeometries) return sharedGeometries;

  // Torna işçilikli ön ayak profili
  const frontLegProfile = [
    new THREE.Vector2(0.001, 0.005),
    new THREE.Vector2(0.0135, 0.005),
    new THREE.Vector2(0.0145, 0.025),
    new THREE.Vector2(0.016, 0.095),
    new THREE.Vector2(0.014, 0.108), // Alt boğum
    new THREE.Vector2(0.0168, 0.12),
    new THREE.Vector2(0.0175, 0.22),
    new THREE.Vector2(0.0185, 0.315),
    new THREE.Vector2(0.0155, 0.33), // Üst torna oluğu
    new THREE.Vector2(0.0195, 0.345),
    new THREE.Vector2(0.019, 0.375),
    new THREE.Vector2(0.001, 0.375),
  ];

  // Ortası hafif bombeli torna kayıt (birim uzunluk = 1m, scale.y ile uzatılır)
  const rungProfile = [
    new THREE.Vector2(0.0085, -0.5),
    new THREE.Vector2(0.0095, -0.35),
    new THREE.Vector2(0.0115, 0.0),
    new THREE.Vector2(0.0095, 0.35),
    new THREE.Vector2(0.0085, 0.5),
  ];

  sharedGeometries = {
    frontLeg: new THREE.LatheGeometry(frontLegProfile, 12),
    frontLegTopBlock: new THREE.BoxGeometry(0.037, 0.068, 0.037),
    backPost: createBackPostGeometry(),
    topCrestSlat: createCurvedBackSlat(0.34, 0.082, 0.016, 0.028),
    midBackSlat: createCurvedBackSlat(0.34, 0.044, 0.013, 0.024),
    lowBackSlat: createCurvedBackSlat(0.34, 0.044, 0.013, 0.02),
    rungUnit: new THREE.LatheGeometry(rungProfile, 10),
    dowelPeg: new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 8),
    footGlide: new THREE.CylinderGeometry(0.014, 0.0145, 0.006, 10),
    cornerBrace: new THREE.BoxGeometry(0.068, 0.034, 0.018),
    // 4 parçalı pahlı oturak tahtaları + arka dikme arası dolgu
    seatPlank1: createBeveledPlank(0.426, 0.023, 0.102, 0.004),
    seatPlank2: createBeveledPlank(0.42, 0.023, 0.096, 0.003),
    seatPlank3: createBeveledPlank(0.414, 0.023, 0.096, 0.003),
    seatPlank4: createBeveledPlank(0.408, 0.023, 0.058, 0.003),
    seatRearFill: createBeveledPlank(0.304, 0.023, 0.038, 0.003),
    // Minder geometrileri
    cushionBody: createBeveledPlank(0.382, 0.038, 0.365, 0.011),
    cushionButton: new THREE.CylinderGeometry(0.012, 0.012, 0.007, 12),
    cushionTie: new THREE.BoxGeometry(0.014, 0.005, 0.058),
  };

  return sharedGeometries;
}

// İki 3B nokta arasına kusursuz şekilde ayak kaydı yerleştiren yardımcı bileşen
interface RungProps {
  from: [number, number, number];
  to: [number, number, number];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
}

const WoodRung: React.FC<RungProps> = ({
  from,
  to,
  geometry,
  material,
  castShadow,
  receiveShadow,
}) => {
  const { position, quaternion, length } = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
    return { position: mid, quaternion: quat, length: len };
  }, [from, to]);

  return (
    <mesh
      geometry={geometry}
      material={material}
      position={position}
      quaternion={quaternion}
      scale={[1, length, 1]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  );
};

// --- ANA BİLEŞEN ---

export const KahvehaneSandalyesi: React.FC<KahvehaneSandalyesiProps> = ({
  variant = 'vernikli',
  hasCushion = false,
  cushionColor = '#8f2424',
  castShadow = true,
  receiveShadow = true,
  ...groupProps
}) => {
  const geo = useMemo(() => getSharedGeometries(), []);
  const wood = useMemo(() => getWoodMaterials(variant), [variant]);
  const rubberMat = useMemo(() => getRubberMaterial(), []);
  const cushionMat = useMemo(
    () => (hasCushion ? getFabricMaterial(cushionColor) : null),
    [hasCushion, cushionColor]
  );

  // Sırt eğim açısı (atan2(0.09, 0.44))
  const backReclineX = -0.2018;

  const backSlats = [
    { y: 0.815, geometry: geo.topCrestSlat },
    { y: 0.7, geometry: geo.midBackSlat },
    { y: 0.605, geometry: geo.lowBackSlat },
  ];

  // Ayak kayıtlarının (çift yan + ön + arka) bağlantı koordinatları
  const rungs: Array<{ from: [number, number, number]; to: [number, number, number] }> = [
    // Ön kayıt
    { from: [-0.175, 0.165, 0.165], to: [0.175, 0.165, 0.165] },
    // Arka kayıt
    { from: [-0.17, 0.155, getBackPostZ(0.155)], to: [0.17, 0.155, getBackPostZ(0.155)] },
    // Sol alt & üst yan kayıtlar
    { from: [-0.17, 0.115, getBackPostZ(0.115)], to: [-0.175, 0.115, 0.165] },
    { from: [-0.17, 0.215, getBackPostZ(0.215)], to: [-0.175, 0.215, 0.165] },
    // Sağ alt & üst yan kayıtlar
    { from: [0.17, 0.115, getBackPostZ(0.115)], to: [0.175, 0.115, 0.165] },
    { from: [0.17, 0.215, getBackPostZ(0.215)], to: [0.175, 0.215, 0.165] },
  ];

  return (
    <group name="kahvehane_sandalyesi" {...groupProps}>
      {/* ÖN AYAKLAR (Torna profilli + üst geçme bloğu + pabuç) */}
      {([-0.175, 0.175] as const).map((x) => (
        <group key={`front-leg-${x}`} position={[x, 0, 0.165]}>
          <mesh
            geometry={geo.frontLeg}
            material={wood.main}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
          />
          <mesh
            geometry={geo.frontLegTopBlock}
            material={wood.main}
            position={[0, 0.402, 0]}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
          />
          <mesh
            geometry={geo.footGlide}
            material={rubberMat}
            position={[0, 0.003, 0]}
            receiveShadow={receiveShadow}
          />
        </group>
      ))}

      {/* ARKA DİKMELER (Tek parça kavisli arka ayak + sırt direği) */}
      {([-0.17, 0.17] as const).map((x) => {
        const sideSign = Math.sign(x);
        return (
          <group key={`back-post-${x}`}>
            <mesh
              geometry={geo.backPost}
              material={wood.main}
              position={[x, 0, 0]}
              castShadow={castShadow}
              receiveShadow={receiveShadow}
            />
            <mesh
              geometry={geo.footGlide}
              material={rubberMat}
              position={[x, 0.003, -0.205]}
              receiveShadow={receiveShadow}
            />
            {/* Yan yüzlerdeki ahşap kavela (çivi) başları */}
            {backSlats.map((slat) => (
              <mesh
                key={`peg-${x}-${slat.y}`}
                geometry={geo.dowelPeg}
                material={wood.dark}
                position={[x + sideSign * 0.017, slat.y, getBackPostZ(slat.y)]}
                rotation={[0, 0, Math.PI / 2]}
              />
            ))}
          </group>
        );
      })}

      {/* SIRTLIK ÇITALARI (Kavisli üst taç + 2 ergonomik çıta) */}
      {backSlats.map((slat) => (
        <mesh
          key={`slat-${slat.y}`}
          geometry={slat.geometry}
          material={wood.main}
          position={[0, slat.y, getBackPostZ(slat.y)]}
          rotation={[backReclineX, 0, 0]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}

      {/* OTURAK ALTI ÇERÇEVE (Apron) VE KÖŞE TAKOZLARI */}
      <group position={[0, 0.406, 0]}>
        {/* Ön ve arka kuşak */}
        <mesh
          material={wood.main}
          position={[0, 0, 0.165]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        >
          <boxGeometry args={[0.34, 0.052, 0.02]} />
        </mesh>
        <mesh
          material={wood.main}
          position={[0, 0, -0.176]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        >
          <boxGeometry args={[0.33, 0.052, 0.02]} />
        </mesh>

        {/* Sol ve sağ yan kuşak */}
        <mesh
          material={wood.main}
          position={[-0.1725, 0, -0.005]}
          rotation={[0, 0.0146, 0]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        >
          <boxGeometry args={[0.02, 0.052, 0.34]} />
        </mesh>
        <mesh
          material={wood.main}
          position={[0.1725, 0, -0.005]}
          rotation={[0, -0.0146, 0]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        >
          <boxGeometry args={[0.02, 0.052, 0.34]} />
        </mesh>

        {/* İç köşe destek takozları */}
        <mesh
          geometry={geo.cornerBrace}
          material={wood.dark}
          position={[-0.135, 0.004, 0.125]}
          rotation={[0, Math.PI / 4, 0]}
        />
        <mesh
          geometry={geo.cornerBrace}
          material={wood.dark}
          position={[0.135, 0.004, 0.125]}
          rotation={[0, -Math.PI / 4, 0]}
        />
        <mesh
          geometry={geo.cornerBrace}
          material={wood.dark}
          position={[-0.13, 0.004, -0.135]}
          rotation={[0, -Math.PI / 4, 0]}
        />
        <mesh
          geometry={geo.cornerBrace}
          material={wood.dark}
          position={[0.13, 0.004, -0.135]}
          rotation={[0, Math.PI / 4, 0]}
        />
      </group>

      {/* ALT AYAK KAYITLARI */}
      {rungs.map((r, idx) => (
        <WoodRung
          key={`rung-${idx}`}
          from={r.from}
          to={r.to}
          geometry={geo.rungUnit}
          material={wood.main}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}

      {/* OTURAK TAHTALARI (Pahlı 4 parça + arka dikme arası dolgu) */}
      <group position={[0, 0.443, 0]}>
        <mesh
          geometry={geo.seatPlank1}
          material={wood.main}
          position={[0, 0, 0.156]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
        <mesh
          geometry={geo.seatPlank2}
          material={wood.main}
          position={[0, 0, 0.054]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
        <mesh
          geometry={geo.seatPlank3}
          material={wood.main}
          position={[0, 0, -0.046]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
        <mesh
          geometry={geo.seatPlank4}
          material={wood.main}
          position={[0, 0, -0.126]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
        <mesh
          geometry={geo.seatRearFill}
          material={wood.main}
          position={[0, 0, -0.175]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      </group>

      {/* OPSİYONEL KAHVEHANE MİNDERİ */}
      {hasCushion && cushionMat && (
        <group name="sandalye_minderi" position={[0, 0.472, 0.01]}>
          <mesh
            geometry={geo.cushionBody}
            material={cushionMat}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
          />
          {/* Ortadaki kapitone düğme */}
          <mesh geometry={geo.cushionButton} material={wood.dark} position={[0, 0.017, 0]} />
          {/* Arka dikmelere bağlanan kumaş bağcıklar */}
          <mesh
            geometry={geo.cushionTie}
            material={cushionMat}
            position={[-0.168, -0.008, -0.185]}
            rotation={[0, 0.18, 0]}
          />
          <mesh
            geometry={geo.cushionTie}
            material={cushionMat}
            position={[0.168, -0.008, -0.185]}
            rotation={[0, -0.18, 0]}
          />
        </group>
      )}
    </group>
  );
};

export default KahvehaneSandalyesi;

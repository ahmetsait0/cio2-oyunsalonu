'use client';

import { useMemo } from 'react';
import { getGreenFeltTexture } from '../textures';
import type { AssetRenderProps } from '../registry';

/**
 * Ortadaki 4 kişilik yeşil çuhalı ahşap 101 Okey masası + 4 adet ahşap ıstaka.
 */
export function OkeyTableProcedural(_props: AssetRenderProps) {
  const feltTexture = useMemo(() => getGreenFeltTexture(), []);

  const legOffsets: [number, number][] = [
    [-0.63, -0.63],
    [0.63, -0.63],
    [-0.63, 0.63],
    [0.63, 0.63],
  ];

  // Her koltuğun sağ ön köşesinde bardak altlığı yuvası
  const coasterOffsets: [number, number][] = [
    [0.58, 0.58],
    [0.58, -0.58],
    [-0.58, -0.58],
    [-0.58, 0.58],
  ];

  return (
    <group name="okey_table_procedural">
      {/* 4 Ahşap Masa Ayağı + Pirinç Pabuç */}
      {legOffsets.map(([lx, lz], idx) => (
        <group key={idx} position={[lx, 0, lz]}>
          <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.075, 0.72, 0.075]} />
            <meshStandardMaterial color="#4a2b17" roughness={0.62} metalness={0.05} />
          </mesh>
          <mesh position={[0, 0.03, 0]} castShadow>
            <boxGeometry args={[0.082, 0.06, 0.082]} />
            <meshStandardMaterial color="#a98038" roughness={0.35} metalness={0.72} />
          </mesh>
        </group>
      ))}

      {/* Alt Ahşap Etek / Çerçeve */}
      <mesh position={[0, 0.69, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.34, 0.1, 1.34]} />
        <meshStandardMaterial color="#402412" roughness={0.65} metalness={0.05} />
      </mesh>

      {/* Masa Ana Ahşap Tablası */}
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.48, 0.045, 1.48]} />
        <meshStandardMaterial color="#58341c" roughness={0.5} metalness={0.06} />
      </mesh>

      {/* Yeşil Çuha Yüzey (üst yüzey y = 0.768) */}
      <mesh position={[0, 0.764, 0]} receiveShadow>
        <boxGeometry args={[1.32, 0.008, 1.32]} />
        <meshStandardMaterial map={feltTexture} roughness={0.92} metalness={0.0} />
      </mesh>

      {/* 4 Yükseltilmiş Ahşap Masa Kenarlığı */}
      <mesh position={[0, 0.775, 0.7]} castShadow receiveShadow>
        <boxGeometry args={[1.48, 0.032, 0.08]} />
        <meshStandardMaterial color="#5d361d" roughness={0.46} metalness={0.06} />
      </mesh>
      <mesh position={[0, 0.775, -0.7]} castShadow receiveShadow>
        <boxGeometry args={[1.48, 0.032, 0.08]} />
        <meshStandardMaterial color="#5d361d" roughness={0.46} metalness={0.06} />
      </mesh>
      <mesh position={[0.7, 0.775, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.08, 0.032, 1.32]} />
        <meshStandardMaterial color="#5d361d" roughness={0.46} metalness={0.06} />
      </mesh>
      <mesh position={[-0.7, 0.775, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.08, 0.032, 1.32]} />
        <meshStandardMaterial color="#5d361d" roughness={0.46} metalness={0.06} />
      </mesh>

      {/* 4 Köşe Bardak Altlığı Yuvası */}
      {coasterOffsets.map(([cx, cz], idx) => (
        <mesh key={idx} position={[cx, 0.77, cz]} receiveShadow>
          <cylinderGeometry args={[0.052, 0.055, 0.006, 20]} />
          <meshStandardMaterial color="#b3873b" roughness={0.38} metalness={0.68} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Klasik Türk kahvehanesi ahşap sandalyesi.
 * Yerel koordinatta -Z yönüne bakar (sırtlık +Z tarafındadır).
 */
export function ChairProcedural({ variant }: AssetRenderProps) {
  const cushionColor = variant === 'side' ? '#633824' : '#6c2420';
  const woodColor = variant === 'side' ? '#51311c' : '#5b361e';

  const legs: [number, number][] = [
    [-0.19, -0.19],
    [0.19, -0.19],
    [-0.19, 0.19],
    [0.19, 0.19],
  ];

  return (
    <group name="chair_procedural">
      {/* 4 Sandalye Ayağı */}
      {legs.map(([lx, lz], idx) => (
        <mesh key={idx} position={[lx, 0.225, lz]} castShadow receiveShadow>
          <cylinderGeometry args={[0.02, 0.016, 0.45, 10]} />
          <meshStandardMaterial color={woodColor} roughness={0.55} />
        </mesh>
      ))}

      {/* Alt Destek Çıtaları */}
      <mesh position={[0, 0.14, 0.19]} castShadow>
        <boxGeometry args={[0.38, 0.024, 0.024]} />
        <meshStandardMaterial color={woodColor} roughness={0.58} />
      </mesh>
      <mesh position={[0, 0.14, -0.19]} castShadow>
        <boxGeometry args={[0.38, 0.024, 0.024]} />
        <meshStandardMaterial color={woodColor} roughness={0.58} />
      </mesh>
      <mesh position={[-0.19, 0.16, 0]} castShadow>
        <boxGeometry args={[0.024, 0.024, 0.38]} />
        <meshStandardMaterial color={woodColor} roughness={0.58} />
      </mesh>
      <mesh position={[0.19, 0.16, 0]} castShadow>
        <boxGeometry args={[0.024, 0.024, 0.38]} />
        <meshStandardMaterial color={woodColor} roughness={0.58} />
      </mesh>

      {/* Oturma Tablası */}
      <mesh position={[0, 0.455, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.45, 0.036, 0.45]} />
        <meshStandardMaterial color={woodColor} roughness={0.48} />
      </mesh>

      {/* Bordo Kadife / Suni Deri Minder */}
      <mesh position={[0, 0.482, -0.005]} castShadow receiveShadow>
        <boxGeometry args={[0.39, 0.028, 0.39]} />
        <meshStandardMaterial color={cushionColor} roughness={0.82} />
      </mesh>

      {/* Sırtlık Yan Dikmeleri (+Z tarafında) */}
      <mesh position={[-0.19, 0.71, 0.21]} rotation={[0.08, 0, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.022, 0.5, 10]} />
        <meshStandardMaterial color={woodColor} roughness={0.52} />
      </mesh>
      <mesh position={[0.19, 0.71, 0.21]} rotation={[0.08, 0, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.022, 0.5, 10]} />
        <meshStandardMaterial color={woodColor} roughness={0.52} />
      </mesh>

      {/* Üst Sırtlık Kirişi */}
      <mesh position={[0, 0.93, 0.23]} rotation={[0.08, 0, 0]} castShadow>
        <boxGeometry args={[0.43, 0.085, 0.028]} />
        <meshStandardMaterial color={woodColor} roughness={0.46} />
      </mesh>

      {/* Dikey Sırt Çıtaları */}
      {[-0.1, 0, 0.1].map((sx, idx) => (
        <mesh key={idx} position={[sx, 0.7, 0.215]} rotation={[0.08, 0, 0]} castShadow>
          <boxGeometry args={[0.036, 0.38, 0.018]} />
          <meshStandardMaterial color={woodColor} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

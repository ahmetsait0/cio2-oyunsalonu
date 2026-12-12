'use client';

import { useMemo } from 'react';
import { getGreenFeltTexture } from '../textures';
import type { AssetRenderProps } from '../registry';
import { KahvehaneSandalyesi } from './KahvehaneSandalyesi';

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
 * Klasik Türk kahvehanesi ahşap sandalyesi (`KahvehaneSandalyesi`).
 * Yerel koordinatta -Z yönüne bakar (sırtlık +Z tarafındadır; bu nedenle +Y ekseninde Math.PI döndürülür).
 */
export function ChairProcedural({ variant }: AssetRenderProps) {
  const isSide = variant === 'side';

  return (
    <KahvehaneSandalyesi
      rotation={[0, Math.PI, 0]}
      variant={isSide ? 'ceviz' : 'vernikli'}
      hasCushion
      cushionColor={isSide ? '#633824' : '#6c2420'}
    />
  );
}

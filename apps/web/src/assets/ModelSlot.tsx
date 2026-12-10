'use client';

import React, { Suspense, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { ASSET_REGISTRY, type AssetId } from './registry';

interface ModelSlotProps {
  assetId: AssetId;
  variant?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  interactableId?: string;
}

class AssetErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function GltfModelInstance({ url }: { url: string }) {
  const gltf = useGLTF(url);
  const clonedScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  return <primitive object={clonedScene} />;
}

/**
 * AssetRegistry'den ilgili 3D varlığı yükler.
 * mode === 'gltf' seçildiğinde .glb'yi yükler; dosya yoksa veya yüklenemezse
 * prosedürel bileşene hatasız geri düşer.
 */
export function ModelSlot({
  assetId,
  variant,
  position,
  rotation,
  scale,
  interactableId,
}: ModelSlotProps) {
  const def = ASSET_REGISTRY[assetId];
  const Procedural = def.ProceduralComponent;
  const fallback = <Procedural variant={variant} />;

  return (
    <group
      position={position}
      rotation={rotation}
      scale={scale}
      userData={interactableId ? { interactableId } : undefined}
    >
      <group
        position={def.transformOffset.position}
        rotation={def.transformOffset.rotation}
        scale={def.transformOffset.scale}
      >
        {def.mode === 'gltf' && def.gltfUrl ? (
          <AssetErrorBoundary fallback={fallback}>
            <Suspense fallback={fallback}>
              <GltfModelInstance url={def.gltfUrl} />
            </Suspense>
          </AssetErrorBoundary>
        ) : (
          fallback
        )}
      </group>
    </group>
  );
}

import { Clone, useGLTF } from '@react-three/drei';
import { Component, Suspense, type ReactNode } from 'react';
import { useModelOverride, type OverrideKey } from './AssetRegistry';

// Membungkus mesh prosedural: jika manifest mendaftarkan .glb untuk assetKey,
// model tersebut dipakai; jika gagal dimuat, kembali ke mesh prosedural.

class ModelErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const GlbModel = ({ url }: { url: string }) => {
  const gltf = useGLTF(url);
  return <Clone object={gltf.scene} castShadow receiveShadow />;
};

export const ModelSlot = ({ assetKey, children }: { assetKey: OverrideKey; children: ReactNode }) => {
  const url = useModelOverride(assetKey);
  if (!url) return <>{children}</>;
  return (
    <ModelErrorBoundary fallback={children}>
      <Suspense fallback={children}>
        <GlbModel url={url} />
      </Suspense>
    </ModelErrorBoundary>
  );
};

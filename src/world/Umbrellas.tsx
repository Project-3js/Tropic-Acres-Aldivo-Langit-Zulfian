import { useRef } from 'react';
import * as THREE from 'three';
import { useFrameTask } from '../systems/FrameBus';
import { NO_RAYCAST, getUmbrellaGeometry, vertexMaterial } from './AssetRegistry';

// ============================================================================
// Payung warga — SATU InstancedMesh (1 draw call) untuk semua pelanggan, warga kota,
// pekerja kebun & tokoh distrik. Tiap frame:
//   order 1  : reset hitungan
//   order 5–7: NPC / pekerja memanggil pushUmbrella() dari frame task masing-masing
//   order 9  : flush ke GPU
// Tanpa setState — hanya matriks instance.
// ============================================================================
const MAX = 28;
const tmp = new THREE.Object3D();
let mesh: THREE.InstancedMesh | null = null;
let count = 0;

export const umbrellaRuntime = {
  /** gerimis / hujan → warga memakai payung (diisi SceneEnvironment) */
  on: false,
};

/** Pasang payung di atas karakter. facing = arah hadap karakter (rad), s = skala karakter. */
export const pushUmbrella = (x: number, y: number, z: number, facing: number, s = 1, sway = 0): void => {
  if (!umbrellaRuntime.on || !mesh || count >= MAX) return;
  // dipegang tangan kanan: sedikit ke samping & condong ke belakang
  const side = facing - Math.PI / 2;
  tmp.position.set(x + Math.sin(side) * 0.16 * s, y, z + Math.cos(side) * 0.16 * s);
  tmp.rotation.set(-0.12 + sway * 0.05, facing, 0.08 + sway * 0.06);
  tmp.scale.setScalar(s);
  tmp.updateMatrix();
  mesh.setMatrixAt(count++, tmp.matrix);
};

export const Umbrellas = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useFrameTask(() => {
    mesh = ref.current;
    count = 0;
  }, 1);
  useFrameTask(() => {
    const m = ref.current;
    if (!m) return;
    m.count = count;
    m.visible = count > 0;
    if (count > 0) m.instanceMatrix.needsUpdate = true;
  }, 9);
  return (
    <instancedMesh
      ref={ref}
      args={[getUmbrellaGeometry(), vertexMaterial(false), MAX]}
      frustumCulled={false}
      castShadow={false}
      receiveShadow={false}
      raycast={NO_RAYCAST}
      visible={false}
    />
  );
};

import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrameTask } from '../systems/FrameBus';
import { cameraRuntime } from '../systems/runtime';
import { weatherRuntime } from '../systems/Weather';
import { NO_RAYCAST } from './AssetRegistry';

// ============================================================================
// Hujan 3D — SATU InstancedMesh pra-alokasi (320 tetes, 1 draw call).
// Tetesan miring berjatuhan di sekitar fokus kamera. Rotasi & skala tetap, jadi per frame
// hanya 3 angka translasi per tetes yang ditulis langsung ke instanceMatrix (sangat murah).
// Jumlah aktif = weatherRuntime.drops (dihaluskan): gerimis 80 · hujan 180 · deras 320.
// ============================================================================
const MAX_DROPS = 320;
const HALF = 17; // setengah lebar area hujan (unit dunia)
const TOP = 13;
const FALL = 17; // unit/dtk
const WIND_X = 0.22;
const WIND_Z = 0.12;

const DROP_GEO = new THREE.BoxGeometry(0.05, 0.7, 0.05);
const DROP_MAT = new THREE.MeshBasicMaterial({ color: '#D6E8F8', transparent: true, opacity: 0.6, depthWrite: false, fog: false });

export const WeatherEffects3D = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const drops = useMemo(() => {
    const arr = new Float32Array(MAX_DROPS * 4); // x, y, z, kecepatan
    for (let i = 0; i < MAX_DROPS; i++) {
      arr[i * 4] = (Math.random() * 2 - 1) * HALF;
      arr[i * 4 + 1] = Math.random() * TOP;
      arr[i * 4 + 2] = (Math.random() * 2 - 1) * HALF;
      arr[i * 4 + 3] = FALL * (0.85 + Math.random() * 0.3);
    }
    return arr;
  }, []);
  const inited = useRef(false);

  useFrameTask((_, rawDt) => {
    const m = ref.current;
    if (!m) return;
    const n = Math.min(MAX_DROPS, Math.round(weatherRuntime.drops));
    if (n < 4) {
      if (m.visible) m.visible = false;
      return;
    }
    const arr = m.instanceMatrix.array as Float32Array;
    if (!inited.current) {
      // matriks dasar (miring searah angin) untuk semua instance, sekali saja
      inited.current = true;
      const o = new THREE.Object3D();
      o.rotation.set(WIND_Z * 1.2, 0, -WIND_X * 1.2);
      o.updateMatrix();
      for (let i = 0; i < MAX_DROPS; i++) m.setMatrixAt(i, o.matrix);
    }
    m.visible = true;
    const dt = Math.min(rawDt, 0.05);
    const fx = cameraRuntime.pan.x;
    const fz = cameraRuntime.pan.z;
    for (let i = 0; i < n; i++) {
      const b = i * 4;
      const v = drops[b + 3];
      drops[b + 1] -= v * dt;
      drops[b] += v * WIND_X * dt;
      drops[b + 2] += v * WIND_Z * dt;
      if (drops[b + 1] < 0) {
        drops[b] = (Math.random() * 2 - 1) * HALF;
        drops[b + 1] = TOP * (0.85 + Math.random() * 0.15);
        drops[b + 2] = (Math.random() * 2 - 1) * HALF;
      }
      const o = i * 16;
      arr[o + 12] = fx + drops[b];
      arr[o + 13] = drops[b + 1] + 0.3;
      arr[o + 14] = fz + drops[b + 2];
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    DROP_MAT.opacity = weatherRuntime.heavy ? 0.7 : 0.58;
  }, 12);

  return (
    <instancedMesh
      ref={ref}
      args={[DROP_GEO, DROP_MAT, MAX_DROPS]}
      frustumCulled={false}
      castShadow={false}
      receiveShadow={false}
      raycast={NO_RAYCAST}
      visible={false}
      renderOrder={4}
    />
  );
};

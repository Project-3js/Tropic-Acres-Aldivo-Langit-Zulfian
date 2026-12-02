import * as THREE from 'three';

// Kamera & ukuran kanvas dicatat sekali oleh komponen kecil di dalam Canvas.
// Teks mengambang diproyeksikan SEKALI saat muncul, lalu dianimasikan CSS (tanpa per-frame tracking).
export const screenProjector = { camera: null as THREE.Camera | null, width: 0, height: 0 };
const v = new THREE.Vector3();

export const projectToScreen = (x: number, y: number, z: number): { x: number; y: number } => {
  const cam = screenProjector.camera;
  if (!cam || screenProjector.width === 0) return { x: window.innerWidth / 2, y: window.innerHeight * 0.4 };
  v.set(x, y, z).project(cam);
  return { x: (v.x * 0.5 + 0.5) * screenProjector.width, y: (-v.y * 0.5 + 0.5) * screenProjector.height };
};

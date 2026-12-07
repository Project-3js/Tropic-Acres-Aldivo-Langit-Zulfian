import { useFrameTask } from '../systems/FrameBus';

import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { particleQueue, type ParticleKind } from '../systems/runtime';
import { NO_RAYCAST } from './AssetRegistry';

// Particle Pool statis: 1 InstancedMesh pra-alokasi, tanpa mount/unmount React.
// Hanya partikel hidup (atau yang baru mati) yang matriksnya ditulis.
const MAX = 128;

interface Particle {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  spin: number;
  r: number;
  g: number;
  b: number;
}

const KIND_STYLE: Record<ParticleKind, { colors: string[]; up: [number, number]; out: number; gravity: number; life: [number, number]; size: [number, number] }> = {
  water: { colors: ['#3EC5E8', '#7FDBF5', '#B9EEFB'], up: [2.2, 3.4], out: 1.5, gravity: 9, life: [0.4, 0.7], size: [0.05, 0.09] },
  dirt: { colors: ['#8A5A33', '#B98352', '#6B4423'], up: [1.6, 2.8], out: 1.4, gravity: 9, life: [0.35, 0.55], size: [0.05, 0.09] },
  leaf: { colors: ['#6CC551', '#4CAF50', '#9BD770'], up: [1.8, 3.0], out: 1.5, gravity: 4, life: [0.6, 0.9], size: [0.06, 0.1] },
  coin: { colors: ['#FFC83D', '#FFD95A', '#F2A900'], up: [2.6, 3.6], out: 1.0, gravity: 6, life: [0.6, 0.9], size: [0.08, 0.12] },
  sparkle: { colors: ['#FFF6B0', '#FFFFFF', '#FFE066'], up: [0.8, 1.6], out: 0.8, gravity: -0.5, life: [0.6, 1.0], size: [0.04, 0.08] },
  debris: { colors: ['#8E9095', '#A3A5AA', '#6D7075'], up: [2.4, 3.8], out: 2.0, gravity: 11, life: [0.5, 0.8], size: [0.08, 0.14] },
  wood: { colors: ['#8B5A2B', '#A66A38', '#6B4A2E'], up: [2.4, 3.8], out: 1.9, gravity: 11, life: [0.5, 0.8], size: [0.07, 0.12] },
  heart: { colors: ['#FF5C8A', '#FF8FAB', '#E63946'], up: [1.0, 1.7], out: 0.6, gravity: -0.4, life: [0.9, 1.2], size: [0.09, 0.13] },
  dust: { colors: ['#E8D3B0', '#F3E6CC', '#D9C29A'], up: [0.5, 1.2], out: 1.0, gravity: 1.5, life: [0.35, 0.55], size: [0.06, 0.11] },
  // v1.9 — kilau Panen Emas & taburan pupuk
  gold: { colors: ['#FFD54F', '#FFC107', '#FFF3B0'], up: [0.6, 1.3], out: 0.55, gravity: -0.6, life: [0.7, 1.1], size: [0.05, 0.09] },
  fert: { colors: ['#7BC96F', '#A5D6A7', '#5D8C3E'], up: [1.2, 2.2], out: 0.9, gravity: 6, life: [0.4, 0.7], size: [0.04, 0.07] },
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const GEO = new THREE.OctahedronGeometry(1, 0); // 8 segitiga (sebelumnya ikosahedron 20)
const MAT = new THREE.MeshBasicMaterial();

export const ParticleSystem = () => {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const pool = useMemo<Particle[]>(
    () => Array.from({ length: MAX }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0.1, gravity: 9, spin: 0, r: 1, g: 1, b: 1 })),
    [],
  );
  const cursor = useRef(0);
  const aliveCount = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useFrameTask((_, rawDt) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dt = Math.min(rawDt, 0.05);
    while (particleQueue.length > 0) {
      const e = particleQueue.shift();
      if (!e) break;
      const st = KIND_STYLE[e.kind];
      for (let i = 0; i < e.count; i++) {
        const p = pool[cursor.current];
        cursor.current = (cursor.current + 1) % MAX;
        if (!p.alive) aliveCount.current += 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * e.spread;
        p.alive = true;
        p.x = e.x + Math.cos(a) * r;
        p.y = e.y + Math.random() * 0.1;
        p.z = e.z + Math.sin(a) * r;
        const out = st.out * (0.4 + Math.random() * 0.6);
        p.vx = Math.cos(a) * out;
        p.vz = Math.sin(a) * out;
        p.vy = rand(st.up[0], st.up[1]);
        p.maxLife = rand(st.life[0], st.life[1]);
        p.life = p.maxLife;
        p.size = rand(st.size[0], st.size[1]);
        p.gravity = st.gravity;
        p.spin = rand(-6, 6);
        color.set(st.colors[Math.floor(Math.random() * st.colors.length)]);
        p.r = color.r;
        p.g = color.g;
        p.b = color.b;
      }
    }
    if (aliveCount.current === 0) {
      if (mesh.visible) mesh.visible = false;
      return;
    }
    // Partikel hidup dipadatkan ke slot awal → GPU hanya menggambar yang hidup
    let n = 0;
    for (let i = 0; i < MAX; i++) {
      const p = pool[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        aliveCount.current -= 1;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.03) {
        p.y = 0.03;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const k = p.life / p.maxLife;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.spin * k, p.spin * 0.7 * k, 0);
      dummy.scale.setScalar(p.size * (0.4 + 0.6 * Math.min(1, k * 2)));
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      color.setRGB(p.r, p.g, p.b);
      mesh.setColorAt(n, color);
      n += 1;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, 80);

  return (
    <instancedMesh
      ref={(m) => {
        meshRef.current = m;
        if (m) {
          m.count = 0;
          m.visible = false;
        }
      }}
      args={[GEO, MAT, MAX]}
      frustumCulled={false}
      matrixAutoUpdate={false}
      raycast={NO_RAYCAST}
    >
      <instancedBufferAttribute attach="instanceColor" args={[new Float32Array(MAX * 3).fill(1), 3]} />
    </instancedMesh>
  );
};

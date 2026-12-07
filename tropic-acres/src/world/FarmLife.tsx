import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { COOP_RECT, KIOSK_CLOSE, DAY_START, isMarketDay } from '../data/catalog';
import { selectActiveFarm, useGameStore } from '../store/useGameStore';
import { useFrameTask } from '../systems/FrameBus';
import { envRuntime } from '../systems/runtime';
import { weatherRuntime } from '../systems/Weather';
import type { BuildingTier } from '../types/game';
import {
  NO_RAYCAST,
  buntingMaterial,
  buntingUniforms,
  getBuntingGeometry,
  getChickenGeometry,
  getLabelMaterial,
  roundRect,
  vertexMaterial,
} from './AssetRegistry';
import { drawCropIcon } from './cropIconCanvas';

// ============================================================================
// v1.9 — Kehidupan kebun: ayam di Kandang, indikator telur, bendera Pasar Raya (hewan → FarmPet.tsx).
// SEMUA animasi lewat ref di frame task (0 setState di render loop), castShadow={false},
// raycast dinonaktifkan. Draw call: ayam 1 · telur 1 (bila ada) · hewan 2 · bendera 1 (Hari Pasar Raya).
// ============================================================================

const tmpObj = new THREE.Object3D();
const tmpColor = new THREE.Color();

/** posisi ayam di modul (dibaca BlobShadows) */
export const chickenRuntime = {
  list: [] as Array<{ x: number; z: number }>,
};
const BOTTOM_CENTER = new THREE.Vector2(0.5, 0);

// Pusat kandang (dunia) & area umbaran tempat ayam berkeliaran (koordinat dunia)
const CX = (COOP_RECT.minX + COOP_RECT.maxX + 1) / 2; // 20
const CZ = (COOP_RECT.minZ + COOP_RECT.maxZ + 1) / 2; // 24
const RUN = { minX: CX - 0.68, maxX: CX + 0.68, minZ: CZ - 0.3, maxZ: CZ + 1.66 };
const UNDER = { minX: CX - 0.6, maxX: CX + 0.6, minZ: CZ - 1.7, maxZ: CZ - 0.85 };
const CHICKEN_TINTS = ['#FFFFFF', '#D08A4A', '#FFFFFF'];

interface Hen {
  x: number;
  z: number;
  facing: number;
  tx: number;
  tz: number;
  state: 0 | 1 | 2; // 0 jalan, 1 mematuk, 2 diam
  until: number;
  phase: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

// ----------------------------------------------------------------------------
// Ayam (2–3 ekor) — 1 InstancedMesh
// ----------------------------------------------------------------------------
const Chickens = memo(() => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const hens = useRef<Hen[]>(
    [0, 1, 2].map((i) => ({
      x: CX - 0.4 + i * 0.4,
      z: CZ + 0.4 + (i % 2) * 0.6,
      facing: i * 2,
      tx: CX,
      tz: CZ + 0.8,
      state: 2,
      until: 0,
      phase: i * 1.7,
    })),
  );
  const tinted = useRef(false);
  useEffect(
    () => () => {
      chickenRuntime.list.length = 0;
    },
    [],
  );
  useFrameTask((state, rawDt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    if (!tinted.current) {
      CHICKEN_TINTS.forEach((c, i) => mesh.setColorAt(i, tmpColor.set(c)));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      tinted.current = true;
    }
    // malam / hujan deras → berteduh di kolong rumah ayam
    const m = Math.floor(envRuntime.clock) % 1440;
    const shelter = weatherRuntime.heavy || m >= KIOSK_CLOSE || m < DAY_START;
    const area = shelter ? UNDER : RUN;
    const list = chickenRuntime.list;
    list.length = 0;
    hens.current.forEach((h, i) => {
      const outside = h.x < area.minX - 0.05 || h.x > area.maxX + 0.05 || h.z < area.minZ - 0.05 || h.z > area.maxZ + 0.05;
      if (t > h.until || (outside && h.state !== 0)) {
        // pilih kegiatan berikutnya
        const r = Math.random();
        if (outside || r < 0.45) {
          h.state = 0;
          h.tx = rand(area.minX, area.maxX);
          h.tz = rand(area.minZ, area.maxZ);
          h.until = t + 6;
        } else if (!shelter && r < 0.85) {
          h.state = 1;
          h.until = t + rand(1.2, 2.4);
        } else {
          h.state = 2;
          h.until = t + rand(0.8, 2.0);
        }
      }
      let pitch = 0;
      let hop = 0;
      if (h.state === 0) {
        const dx = h.tx - h.x;
        const dz = h.tz - h.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.05) {
          h.state = 2;
          h.until = t + rand(0.4, 1.2);
        } else {
          const sp = 0.55 * dt;
          h.x += (dx / d) * Math.min(sp, d);
          h.z += (dz / d) * Math.min(sp, d);
          const want = Math.atan2(dx, dz);
          let diff = want - h.facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          h.facing += diff * Math.min(1, dt * 10);
          hop = Math.abs(Math.sin(t * 14 + h.phase)) * 0.03;
          pitch = 0.08;
        }
      } else if (h.state === 1) {
        pitch = 0.55 + Math.max(0, Math.sin(t * 13 + h.phase)) * 0.35;
      } else {
        pitch = Math.sin(t * 2 + h.phase) * 0.05;
      }
      tmpObj.position.set(h.x, hop, h.z);
      tmpObj.rotation.set(pitch, h.facing, 0, 'YXZ');
      tmpObj.scale.setScalar(i === 1 ? 1.08 : 1);
      tmpObj.updateMatrix();
      mesh.setMatrixAt(i, tmpObj.matrix);
      list.push({ x: h.x, z: h.z });
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, 40);
  return (
    <instancedMesh
      ref={ref}
      args={[getChickenGeometry(), vertexMaterial(true), 3]}
      frustumCulled={false}
      castShadow={false}
      receiveShadow={false}
      raycast={NO_RAYCAST}
      name="ayam-kandang"
    />
  );
});
Chickens.displayName = 'Chickens';

// ----------------------------------------------------------------------------
// Indikator telur melayang (sprite CanvasTexture ikon telur + jumlah) — hanya kebun sendiri
// ----------------------------------------------------------------------------
const eggMaterial = (n: number) =>
  getLabelMaterial(`egg9:${n}`, 192, 128, (ctx) => {
    roundRect(ctx, 6, 6, 180, 92, 40);
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#B7791F';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(80, 96);
    ctx.lineTo(96, 122);
    ctx.lineTo(112, 96);
    ctx.closePath();
    ctx.fillStyle = '#B7791F';
    ctx.fill();
    drawCropIcon(ctx, 'telur', 14, 10, 84);
    ctx.fillStyle = '#7C4A21';
    ctx.font = '900 50px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`×${n}`, 98, 54);
  });

const EggIndicator = memo(({ eggs }: { eggs: number }) => {
  const ref = useRef<THREE.Sprite>(null);
  useFrameTask((state) => {
    const s = ref.current;
    if (!s) return;
    const t = state.clock.elapsedTime;
    s.position.y = 2.05 + Math.sin(t * 2.4) * 0.09;
  }, 41);
  return (
    <sprite
      ref={ref}
      position={[CX + 0.15, 2.05, CZ - 0.9]}
      material={eggMaterial(Math.min(eggs, 99))}
      scale={[0.9, 0.6, 1]}
      center={BOTTOM_CENTER}
      renderOrder={20}
      raycast={NO_RAYCAST}
    />
  );
});
EggIndicator.displayName = 'EggIndicator';

export const CoopLife = memo(() => {
  const built = useGameStore((s) => selectActiveFarm(s).coopBuilt);
  const eggs = useGameStore((s) => (s.screen === 'PLAYING' && s.mode !== 'visit' && s.location === 'farm' ? s.progress.coop.eggs : 0));
  if (!built) return null;
  return (
    <group>
      <Chickens />
      {eggs > 0 && <EggIndicator eggs={eggs} />}
    </group>
  );
});
CoopLife.displayName = 'CoopLife';

// ----------------------------------------------------------------------------
// Bendera Hari Pasar Raya di kios & gerbang — 1 mesh gabungan, berkibar via uniform waktu
// ----------------------------------------------------------------------------
const Bunting = memo(({ tier }: { tier: BuildingTier }) => {
  useFrameTask((state) => {
    buntingUniforms.uTime.value = state.clock.elapsedTime;
  }, 42);
  return (
    <mesh
      name="bendera-pasar-raya"
      geometry={getBuntingGeometry(tier)}
      material={buntingMaterial}
      castShadow={false}
      receiveShadow={false}
      raycast={NO_RAYCAST}
      matrixAutoUpdate={false}
      frustumCulled={false}
    />
  );
});
Bunting.displayName = 'Bunting';

export const MarketDayBunting = memo(() => {
  const on = useGameStore((s) => s.screen === 'PLAYING' && s.mode !== 'visit' && isMarketDay(s.progress.dayCount));
  const tier = useGameStore((s) => s.farm.kioskTier);
  if (!on) return null;
  return <Bunting tier={tier} />;
});
MarketDayBunting.displayName = 'MarketDayBunting';

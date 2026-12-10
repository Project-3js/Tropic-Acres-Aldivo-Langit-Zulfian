import { type ThreeEvent } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DISTRICT_CANDIDATE_SPOTS, DISTRICT_MOTOR,
  DISTRICT_MOTOR_HEADING, DISTRICT_PAKTANI } from '../data/catalog';
import { WORKERS, WORKER_ORDER, workerUnlocked } from '../data/workers';
import { useGameStore } from '../store/useGameStore';
import { useFrameTask } from '../systems/FrameBus';
import { cameraRuntime, playerRuntime } from '../systems/runtime';
import { hash3 } from '../systems/Wilderness';
import type { WorkerRole } from '../types/game';
import {
  DISTRICT_WINDMILL_HUB,
  NO_RAYCAST,
  getDistrictLampGlassGeometry,
  getDistrictSignAtlas,
  getDistrictStaticGeometry,
  getLabelMaterial,
  getPakTaniMergedGeometry,
  getWindmillBladesGeometry,
  getWorkerGeometry,
  lanternGlassMaterial,
  roundRect,
  vertexMaterial,
} from './AssetRegistry';
import { Motorbike } from './Motorbike';
import { DISTRICT_ROAD, DISTRICT_TRAFFIC, RoadTraffic } from './RoadTraffic';
import { pushUmbrella } from './Umbrellas';

// ============================================================================
// Distrik Pertanian Pak Tani (±26×20 unit) — di Canvas yang SAMA dengan kebun & kota.
// Draw call distrik: lantai (1) + properti statis panggang (1) + atlas papan nama (1)
// + kaca lentera (1) + bilah kincir (1) + Pak Tani (1) + ≤3 calon pekerja + label sprite.
// Semua gerak (kincir, Pak Tani, calon) lewat ref di frame task — tanpa setState.
// ============================================================================
const PX = 10;
const OX = -12;
const OZ = 0;
const W = 58;
const D = 36;
const FONT = '"Nunito", "Lilita One", system-ui, sans-serif';
const CENTER_BOTTOM = new THREE.Vector2(0.5, 0);

const buildDistrictTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = W * PX;
  c.height = D * PX;
  const g = c.getContext('2d');
  if (g) {
    const r = (x0: number, z0: number, x1: number, z1: number, col: string) => {
      g.fillStyle = col;
      g.fillRect((x0 - OX) * PX, (z0 - OZ) * PX, (x1 - x0) * PX, (z1 - z0) * PX);
    };
    // rumput dengan bercak
    r(OX, OZ, OX + W, OZ + D, '#74C35A');
    for (let z = OZ; z < OZ + D; z++)
      for (let x = OX; x < OX + W; x++) {
        const h = hash3(x + 50, z + 50, 23);
        if (h < 0.45) r(x, z, x + 1, z + 1, h < 0.2 ? '#6BBA51' : '#7DCB62');
      }
    // halaman tanah padat
    r(6, 12, 34, 26.6, '#D9C190');
    g.fillStyle = 'rgba(150,115,70,0.22)';
    for (let i = 0; i < 700; i++) {
      const x = 6 + hash3(i, 1, 5) * 28;
      const z = 12 + hash3(i, 2, 5) * 14.6;
      g.fillRect((x - OX) * PX, (z - OZ) * PX, 2 + hash3(i, 3, 5) * 3, 2);
    }
    // v1.26 — jalan TANAH desa alami (tanpa garis putih/marka apa pun — marka hanya di Distrik Pasar Kota):
    // bahu tanah terang di kedua tepi (pejalan kaki), bagian tengah lebih gelap & aus bekas lintasan motor
    // (kiri/kanan, TANPA mobil di area Pak Tani), alur ban samar bergelombang, tepi memudar ke halaman
    const R = DISTRICT_ROAD;
    r(OX, R.minZ, OX + W, R.maxZ, '#CDB283');
    r(OX, R.minZ + 0.55, OX + W, R.maxZ - 0.55, '#C9A26C');
    r(OX, R.minZ + 0.85, OX + W, R.maxZ - 0.85, '#C39963');
    g.fillStyle = 'rgba(150,104,62,0.16)';
    for (let i = 0; i < 90; i++) {
      const x = OX + hash3(i, 11, 7) * W;
      const z = R.minZ + 0.7 + hash3(i, 12, 7) * (R.maxZ - R.minZ - 1.4);
      g.beginPath();
      g.ellipse((x - OX) * PX, (z - OZ) * PX, PX * (0.4 + hash3(i, 13, 7) * 0.9), PX * (0.1 + hash3(i, 14, 7) * 0.12), 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(130,92,55,0.3)';
    for (let x = OX; x < OX + W; x += 0.25) {
      g.fillRect((x - OX) * PX, (28.0 + Math.sin(x * 0.9) * 0.06 - OZ) * PX, PX * 0.3, 2);
      g.fillRect((x - OX) * PX, (29.0 + Math.sin(x * 0.8 + 1.3) * 0.06 - OZ) * PX, PX * 0.3, 2);
    }
    r(6, 26.6, 34, R.minZ, '#CDB283');
    // parkir motor berkerikil + bingkai batu (bukan marka putih)
    r(7, 24.2, 10.4, 27, '#B9B2A4');
    g.fillStyle = '#9C9384';
    g.fillRect((7.1 - OX) * PX, (24.3 - OZ) * PX, PX * 3.2, 2);
    g.fillRect((7.1 - OX) * PX, (24.3 - OZ) * PX, 2, PX * 2.6);
    g.fillRect((10.3 - OX) * PX, (24.3 - OZ) * PX, 2, PX * 2.6);
    // jalan setapak batu ke Balai
    for (let z = 20.4; z < 26.6; z += 0.9) r(19.2, z, 20.8, z + 0.6, '#C8BCA8');
    // jerami berserakan
    g.fillStyle = 'rgba(233,196,106,0.55)';
    for (let i = 0; i < 80; i++) {
      const x = 26.6 + hash3(i, 7, 3) * 3.6;
      const z = 13.6 + hash3(i, 8, 3) * 3;
      g.fillRect((x - OX) * PX, (z - OZ) * PX, 4, 1.5);
    }
    // bedeng percontohan
    r(8.6, 13.6, 14.4, 19.4, '#A87B4F');
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

const DistrictGround = memo(() => {
  const tex = useMemo(() => buildDistrictTexture(), []);
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ map: tex }), [tex]);
  useEffect(
    () => () => {
      tex.dispose();
      mat.dispose();
    },
    [tex, mat],
  );
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const st = useGameStore.getState();
    if (st.location !== 'district' || st.screen !== 'PLAYING' || e.delta > 8) return;
    e.stopPropagation();
    st.tapGround(e.point.x, e.point.z);
  };
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[OX + W / 2, 0.015, OZ + D / 2]}
      material={mat}
      onClick={onClick}
      name="tanah-distrik"
      // baris piksel badan jalan di tekstur (untuk tes otomatis: tidak boleh ada marka putih)
      userData={{ roadRows: [Math.round((DISTRICT_ROAD.minZ - OZ) * PX), Math.round((DISTRICT_ROAD.maxZ - OZ) * PX)] }}
    >
      <planeGeometry args={[W, D]} />
    </mesh>
  );
});
DistrictGround.displayName = 'DistrictGround';

const DistrictStatic = memo(() => {
  const atlas = getDistrictSignAtlas();
  const signMat = useMemo(() => new THREE.MeshLambertMaterial({ map: atlas.texture }), [atlas.texture]);
  return (
    <group>
      <mesh geometry={getDistrictStaticGeometry()} material={vertexMaterial(true)} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      <mesh geometry={atlas.geometry} material={signMat} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      <mesh geometry={getDistrictLampGlassGeometry()} material={lanternGlassMaterial} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
    </group>
  );
});
DistrictStatic.displayName = 'DistrictStatic';

/** Bilah kincir angin berputar pelan (ref, tanpa setState) */
const WindmillBlades = () => {
  const ref = useRef<THREE.Mesh>(null);
  useFrameTask((_, dt) => {
    const m = ref.current;
    if (!m || useGameStore.getState().location !== 'district') return;
    m.rotation.z -= Math.min(dt, 0.05) * 0.9;
  }, 6);
  return (
    <mesh
      ref={ref}
      geometry={getWindmillBladesGeometry()}
      material={vertexMaterial(false)}
      position={[DISTRICT_WINDMILL_HUB.x, DISTRICT_WINDMILL_HUB.y, DISTRICT_WINDMILL_HUB.z]}
      raycast={NO_RAYCAST}
    />
  );
};

const lerpAngle = (a: number, b: number, k: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

const nameTag = (key: string, title: string, sub: string, accent: string) =>
  getLabelMaterial(`dtag2:${key}`, 300, 136, (ctx) => {
    roundRect(ctx, 6, 6, 288, 112, 26);
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(134, 116);
    ctx.lineTo(150, 134);
    ctx.lineTo(166, 116);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5C3A1C';
    ctx.font = `900 48px ${FONT}`;
    ctx.fillText(title, 150, 46);
    ctx.fillStyle = accent;
    let size = 30;
    ctx.font = `900 ${size}px ${FONT}`;
    while (ctx.measureText(sub).width > 268 && size > 18) {
      size -= 2;
      ctx.font = `900 ${size}px ${FONT}`;
    }
    ctx.fillText(sub, 150, 90);
  });
const TAG_ASPECT = 300 / 136;

/** Pak Tani di depan Balai — menoleh ke pemain saat didekati */
const DistrictPakTani = () => {
  const ref = useRef<THREE.Mesh>(null);
  const facing = useRef(0);
  useFrameTask((state, rawDt) => {
    const m = ref.current;
    if (!m || useGameStore.getState().location !== 'district') return;
    const dt = Math.min(rawDt, 0.05);
    const dx = playerRuntime.pos.x - DISTRICT_PAKTANI.x;
    const dz = playerRuntime.pos.z - DISTRICT_PAKTANI.z;
    const near = Math.hypot(dx, dz) < 7;
    facing.current = lerpAngle(facing.current, near ? Math.atan2(dx, dz) : 0.2, 1 - Math.exp(-dt * 4));
    const t = state.clock.elapsedTime;
    m.position.set(DISTRICT_PAKTANI.x, Math.abs(Math.sin(t * 2.2)) * 0.03, DISTRICT_PAKTANI.z);
    m.rotation.set(0, facing.current, Math.sin(t * 1.4) * 0.04);
    pushUmbrella(DISTRICT_PAKTANI.x, m.position.y, DISTRICT_PAKTANI.z, facing.current, 1);
  }, 6);
  return (
    <group>
      <mesh ref={ref} geometry={getPakTaniMergedGeometry()} material={vertexMaterial(false)} raycast={NO_RAYCAST} />
      <sprite
        position={[DISTRICT_PAKTANI.x, 1.95, DISTRICT_PAKTANI.z]}
        material={nameTag('paktani', 'Pak Tani', 'Ketua Balai Tani', '#7C4A21')}
        scale={[0.72 * TAG_ASPECT, 0.72, 1]}
        center={CENTER_BOTTOM}
        renderOrder={20}
        raycast={NO_RAYCAST}
      />
    </group>
  );
};

/** Calon pekerja di samping papan rekrutmen — hilang setelah direkrut (Rina: label 🔒 sampai Lv. 7) */
const Candidate = memo(({ role, index }: { role: WorkerRole; index: number }) => {
  const hired = useGameStore((s) => s.progress.workers[role].hired);
  const unlocked = useGameStore((s) => workerUnlocked(role, s.progress.level));
  const ref = useRef<THREE.Mesh>(null);
  const tagRef = useRef<THREE.Sprite>(null);
  const spot = DISTRICT_CANDIDATE_SPOTS[index];
  const def = WORKERS[role];
  useFrameTask((state) => {
    const m = ref.current;
    if (!m || useGameStore.getState().location !== 'district') return;
    const t = state.clock.elapsedTime + index * 1.7;
    // berdiri bergoyang & sesekali melompat kecil menyapa
    const hop = Math.max(0, Math.sin(t * 1.3)) > 0.97 ? Math.abs(Math.sin(t * 9)) * 0.12 : 0;
    m.position.set(spot.x, hop + Math.abs(Math.sin(t * 2)) * 0.02, spot.z);
    m.rotation.set(0, Math.sin(t * 0.6) * 0.35, Math.sin(t * 1.6) * 0.04);
    pushUmbrella(spot.x, m.position.y, spot.z, m.rotation.y, 0.9);
    // label bertingkat sesuai sudut kamera (yang lebih jauh di layar dinaikkan) → tak saling tutup
    const tag = tagRef.current;
    if (tag) {
      const fx = -Math.sin(cameraRuntime.azimuth);
      const fz = -Math.cos(cameraRuntime.azimuth);
      const workers = useGameStore.getState().progress.workers;
      const depth = spot.x * fx + spot.z * fz;
      let rank = 0;
      WORKER_ORDER.forEach((r, i) => {
        if (i === index || workers[r].hired) return;
        const o = DISTRICT_CANDIDATE_SPOTS[i];
        if (o.x * fx + o.z * fz < depth - 0.05) rank += 1;
      });
      const y = 1.8 + rank * 0.42;
      tag.position.y += (y - tag.position.y) * 0.2;
    }
  }, 6);
  if (hired) return null;
  return (
    <group>
      <mesh ref={ref} geometry={getWorkerGeometry(role, def.look)} material={vertexMaterial(false)} scale={0.9} raycast={NO_RAYCAST} />
      <sprite
        ref={tagRef}
        position={[spot.x, 1.8, spot.z]}
        material={unlocked ? nameTag(role, def.name, def.title, def.accent) : nameTag(`${role}:lock`, def.name, `Terbuka di Lv. ${def.unlockLevel}`, '#8A7D68')}
        scale={[0.6 * TAG_ASPECT, 0.6, 1]}
        center={CENTER_BOTTOM}
        renderOrder={20}
        raycast={NO_RAYCAST}
      />
    </group>
  );
});
Candidate.displayName = 'Candidate';

export const PakTaniDistrictScene = memo(() => (
  <group>
    <DistrictGround />
    <DistrictStatic />
    <WindmillBlades />
    <DistrictPakTani />
    {WORKER_ORDER.map((role, i) => (
      <Candidate key={role} role={role} index={i} />
    ))}
    <Motorbike scene="district" x={DISTRICT_MOTOR.x} z={DISTRICT_MOTOR.z} heading={DISTRICT_MOTOR_HEADING} />
    <RoadTraffic cfg={DISTRICT_TRAFFIC} />
  </group>
));
PakTaniDistrictScene.displayName = 'PakTaniDistrictScene';

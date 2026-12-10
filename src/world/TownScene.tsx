import { useFrameTask } from '../systems/FrameBus';
import { type ThreeEvent } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { TOWN_MOTOR,
  TOWN_MOTOR_HEADING, TOWN_SHOPS } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { hash3 } from '../systems/Wilderness';
import type { NpcLook } from '../types/game';
import {
  NO_RAYCAST,
  getFountainGeometry,
  getNpcMergedGeometry,
  getTownLampGlassGeometry,
  getTownSignAtlas,
  getTownStaticGeometry,
  lanternGlassMaterial,
  vertexMaterial,
  waterMaterial,
} from './AssetRegistry';
import { Motorbike } from './Motorbike';
import { RoadTraffic, TOWN_ROAD, TOWN_TRAFFIC } from './RoadTraffic';
import { pushUmbrella } from './Umbrellas';
import { weatherRuntime } from '../systems/Weather';

// ============================================================================
// Distrik Pasar Kota — lantai 1 tekstur, semua properti statis dipanggang ke 1 mesh,
// papan nama 6 toko dalam 1 atlas, kaca lampu 1 mesh, 7 warga @1 mesh gabungan.
// ============================================================================
const PX = 12;
const OX = -6;
const OZ = 6;
const W = 52;
const D = 28;

const buildTownTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = W * PX;
  c.height = D * PX;
  const g = c.getContext('2d');
  if (g) {
    const r = (x0: number, z0: number, x1: number, z1: number, col: string) => {
      g.fillStyle = col;
      g.fillRect((x0 - OX) * PX, (z0 - OZ) * PX, (x1 - x0) * PX, (z1 - z0) * PX);
    };
    r(OX, OZ, OX + W, OZ + D, '#7CC960');
    r(2.5, 12.5, 37.5, 31.5, '#E9DCC2');
    g.strokeStyle = 'rgba(160,135,100,0.28)';
    g.lineWidth = 1;
    for (let x = 3; x <= 37; x++) {
      g.beginPath();
      g.moveTo((x - OX) * PX, (12.5 - OZ) * PX);
      g.lineTo((x - OX) * PX, (31.5 - OZ) * PX);
      g.stroke();
    }
    for (let z = 13; z <= 31; z++) {
      g.beginPath();
      g.moveTo((2.5 - OX) * PX, (z - OZ) * PX);
      g.lineTo((37.5 - OX) * PX, (z - OZ) * PX);
      g.stroke();
    }
    // v1.25 — jalan utama kota diperlebar jadi 2 lajur jelas (barat z 24,75 · timur z 26,55) + marka:
    // garis tepi putih, garis tengah putus-putus kuning, zebra cross; trotoar/kerb di kedua sisi
    const R = TOWN_ROAD;
    r(OX, R.minZ - 0.25, OX + W, R.maxZ + 0.25, '#C9BFAE');
    r(OX, R.minZ, OX + W, R.maxZ, '#5F6B78');
    g.fillStyle = '#F5F0E1';
    g.fillRect(0, (R.minZ + 0.12 - OZ) * PX, W * PX, 2);
    g.fillRect(0, (R.maxZ - 0.12 - OZ) * PX - 2, W * PX, 2);
    g.fillStyle = '#F2C94C';
    const mid = (R.minZ + R.maxZ) / 2;
    for (let x = OX; x < OX + W; x += 2) g.fillRect((x - OX) * PX, (mid - 0.06 - OZ) * PX, PX * 1.1, PX * 0.12);
    for (let i = 0; i < 6; i++) r(19 + i * 0.4, R.minZ + 0.2, 19.2 + i * 0.4, R.maxZ - 0.2, '#F5F0E1');
    r(3.4, 19.8, 7.6, R.minZ - 0.25, '#8A96A3');
    g.fillStyle = '#FFFFFF';
    for (let x = 3.6; x <= 7.6; x += 1.3) g.fillRect((x - OX) * PX, (19.9 - OZ) * PX, PX * 0.1, PX * 3.6);
    r(2.5, 18.8, 37.5, 19.0, '#C2B59B');
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

const TownGround = memo(() => {
  const tex = useMemo(() => buildTownTexture(), []);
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
    if (st.location !== 'town' || st.screen !== 'PLAYING' || e.delta > 8) return;
    e.stopPropagation();
    st.tapGround(e.point.x, e.point.z);
  };
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[OX + W / 2, 0.015, OZ + D / 2]}
      material={mat}
      onClick={onClick}
      name="tanah-kota"
      userData={{ roadRows: [Math.round((TOWN_ROAD.minZ - OZ) * PX), Math.round((TOWN_ROAD.maxZ - OZ) * PX)] }}
    >
      <planeGeometry args={[W, D]} />
    </mesh>
  );
});
TownGround.displayName = 'TownGround';

const TownStatic = memo(() => {
  const atlas = getTownSignAtlas();
  const signMat = useMemo(() => new THREE.MeshLambertMaterial({ map: atlas.texture }), [atlas.texture]);
  return (
    <group>
      <mesh geometry={getTownStaticGeometry()} material={vertexMaterial(true)} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      <mesh geometry={atlas.geometry} material={signMat} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      <mesh geometry={getTownLampGlassGeometry()} material={lanternGlassMaterial} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      <mesh geometry={getFountainGeometry().water} material={waterMaterial} position={[20, 0, 29]} raycast={NO_RAYCAST} />
    </group>
  );
});
TownStatic.displayName = 'TownStatic';

// ----------------------------------------------------------------------------
// 7 warga: 1 mesh gabungan per warga, SATU useFrame, jalur waypoint trotoar + lerp
// ----------------------------------------------------------------------------
// v1.25: lajur 28,2 lama menembus air mancur (x 19–21) → dipindah ke plaza selatan (30,4 / 31,0);
// trotoar utara z 22,5–23,0 kini dipakai warga yang sekadar melintas (RoadTraffic), lajur pembeli 22,2 → 21,95
const LANES = [19.7, 20.5, 21.5, 21.95, 30.4, 31.0];
const STOPS = TOWN_SHOPS.map((s) => (s.minX + s.maxX + 1) / 2);
const LOOKS: NpcLook[] = [
  { shirt: '#FF6B6B', pants: '#264653', skin: '#F2C9A0', hair: '#2B1B10', hat: 'cap', hatColor: '#2A9D8F', gender: 'male', hairStyle: 'short' },
  { shirt: '#4ECDC4', pants: '#3D405B', skin: '#C68642', hair: '#111111', hat: 'none', hatColor: '#FFFFFF', gender: 'female', hairStyle: 'ponytail' },
  { shirt: '#FFD93D', pants: '#6D597A', skin: '#E0A87E', hair: '#4A2C17', hat: 'scarf', hatColor: '#F4A6B8', gender: 'female', hairStyle: 'ponytail' },
  { shirt: '#6A4C93', pants: '#2B2D42', skin: '#8D5524', hair: '#111111', hat: 'peci', hatColor: '#1C1C1C', gender: 'male', hairStyle: 'short' },
  { shirt: '#F4A261', pants: '#5E503F', skin: '#F1D3B3', hair: '#C9A66B', hat: 'straw', hatColor: '#E8C25A', gender: 'male', hairStyle: 'short' },
  { shirt: '#90BE6D', pants: '#264653', skin: '#E0A87E', hair: '#2B1B10', hat: 'scarf', hatColor: '#CDB4DB', gender: 'female', hairStyle: 'ponytail' },
  { shirt: '#577590', pants: '#3D405B', skin: '#F2C9A0', hair: '#7B4B2A', hat: 'none', hatColor: '#FFFFFF', gender: 'female', hairStyle: 'bob' },
];

export interface TownWalker {
  x: number;
  z: number;
  tx: number;
  speed: number;
  wait: number;
  facing: number;
  phase: number;
}

/** Status warga di module scope — dibaca juga oleh BlobShadows (tanpa React) */
export const townWalkers: TownWalker[] = LOOKS.map((_, i) => {
  const x = 6 + hash3(i, 3, 17) * 28;
  return { x, z: LANES[i % LANES.length], tx: x, speed: 1.0 + hash3(i, 5, 9) * 0.6, wait: hash3(i, 7, 1) * 2, facing: 0, phase: i };
});

export const TownAmbientNPCs = memo(() => {
  const meshes = useRef<Array<THREE.Mesh | null>>([]);
  useFrameTask((state, rawDt) => {
    if (useGameStore.getState().location !== 'town') return;
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    // Hujan deras: warga berteduh di rumah — jalanan kosong
    const hide = weatherRuntime.heavy;
    townWalkers.forEach((w, i) => {
      const m = meshes.current[i];
      if (!m) return;
      m.visible = !hide;
      if (hide) return;
      let moving = false;
      if (w.wait > 0) {
        w.wait -= dt;
        const look = w.z < 23 ? Math.PI : 0;
        w.facing += (look - w.facing) * Math.min(1, dt * 4);
      } else {
        const dx = w.tx - w.x;
        if (Math.abs(dx) < 0.05) {
          w.wait = 1.4 + Math.random() * 2.6;
          const goShop = w.z < 23 && Math.random() < 0.65;
          w.tx = goShop ? STOPS[Math.floor(Math.random() * STOPS.length)] + (Math.random() - 0.5) : 5.5 + Math.random() * 29;
        } else {
          w.x += Math.sign(dx) * Math.min(Math.abs(dx), w.speed * dt);
          moving = true;
          const target = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
          let d = target - w.facing;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          w.facing += d * Math.min(1, dt * 9);
        }
      }
      if (moving) w.phase += dt * 9;
      const sw = moving ? Math.sin(w.phase) : 0;
      m.position.set(w.x, moving ? Math.abs(sw) * 0.05 : Math.sin(t * 1.6 + i) * 0.01, w.z);
      m.rotation.set(0, w.facing, sw * 0.09);
      pushUmbrella(w.x, m.position.y, w.z, w.facing, 0.9, sw);
    });
  }, 5);
  const mat = vertexMaterial(false);
  return (
    <group>
      {LOOKS.map((look, i) => (
        <mesh
          key={i}
          ref={(m) => {
            meshes.current[i] = m;
          }}
          geometry={getNpcMergedGeometry(look)}
          material={mat}
          scale={0.9}
          raycast={NO_RAYCAST}
        />
      ))}
    </group>
  );
});
TownAmbientNPCs.displayName = 'TownAmbientNPCs';

export const TownScene = memo(() => (
  <group>
    <TownGround />
    <TownStatic />
    <Motorbike scene="town" x={TOWN_MOTOR.x} z={TOWN_MOTOR.z} heading={TOWN_MOTOR_HEADING} />
    <TownAmbientNPCs />
    <RoadTraffic cfg={TOWN_TRAFFIC} />
  </group>
));
TownScene.displayName = 'TownScene';

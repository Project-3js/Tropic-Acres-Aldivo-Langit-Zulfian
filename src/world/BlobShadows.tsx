import { useFrameTask } from '../systems/FrameBus';

import { useRef } from 'react';
import * as THREE from 'three';
import { DISTRICT_CANDIDATE_SPOTS, DISTRICT_MOTOR, DISTRICT_MOTOR_HEADING, DISTRICT_PAKTANI, FARM_MOTOR, FARM_MOTOR_HEADING, PAK_TANI_SPOT, TOWN_MOTOR, TOWN_MOTOR_HEADING } from '../data/catalog';
import { WORKER_ORDER } from '../data/workers';
import { weatherRuntime } from '../systems/Weather';
import { workerRuntime } from '../systems/WorkerRuntime';
import type { GameLocation } from '../types/game';
import { useGameStore } from '../store/useGameStore';
import { objectMapOf } from '../systems/FarmIndex';
import { npcPose, type NpcPose } from '../systems/NpcPaths';
import { playerRuntime } from '../systems/runtime';
import { makeTravelPose, travelPose, travelRuntime } from '../systems/Travel';
import { BLOB_GEO, BLOB_MAT, NO_RAYCAST } from './AssetRegistry';
import { townWalkers } from './TownScene';
import { chickenRuntime } from './FarmLife';
import { petRuntime } from '../systems/PetRuntime';

// Semua bayangan blob dinamis & bangunan dalam 1 InstancedMesh (1 draw call), pengganti shadow map.
const MAX = 32;
const tmp = new THREE.Object3D();

let blobMesh: THREE.InstancedMesh | null = null;
let blobN = 0;
const ride = makeTravelPose();
const pose: NpcPose = { x: 0, z: 0, dirX: 0, dirZ: 1, moving: false, jump: 0, appear: 1 };
const put = (x: number, y: number, z: number, sx: number, sz: number, ry = 0) => {
  const mesh = blobMesh;
  if (!mesh || blobN >= MAX) return;
  tmp.position.set(x, y, z);
  tmp.rotation.set(0, ry, 0);
  tmp.scale.set(sx, 1, sz);
  tmp.updateMatrix();
  mesh.setMatrixAt(blobN++, tmp.matrix);
};
const motor = (scene: GameLocation, px: number, pz: number, heading: number) => {
  if (travelRuntime.active && travelRuntime.scene === scene) {
    travelPose(performance.now(), ride);
    put(ride.x, 0.05, ride.z, 0.8, 1.6, ride.heading);
  } else put(px, 0.05, pz, 0.8, 1.6, heading);
};

export const BlobShadows = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useFrameTask(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const st = useGameStore.getState();
    const town = st.screen === 'PLAYING' && st.location === 'town';
    const district = st.screen === 'PLAYING' && st.location === 'district';
    const away = town || district;
    blobMesh = mesh;
    blobN = 0;
    if (!travelRuntime.active && !(st.sleeping && !away)) {
      const p = playerRuntime.pos;
      let y = 0.05;
      if (!away) {
        if (playerRuntime.insideHouse) y = 0.14;
        else {
          const farm = st.mode === 'visit' && st.visitFarm ? st.visitFarm : st.farm;
          if (objectMapOf(farm.gridObjects).get(Math.floor(p.z) * 40 + Math.floor(p.x))?.type === 'soil') y = 0.14;
        }
      }
      put(p.x, y, p.z, 0.9, 0.9);
    }
    if (district) {
      motor('district', DISTRICT_MOTOR.x, DISTRICT_MOTOR.z, DISTRICT_MOTOR_HEADING);
      put(DISTRICT_PAKTANI.x, 0.04, DISTRICT_PAKTANI.z, 0.85, 0.85);
      for (let i = 0; i < WORKER_ORDER.length; i++) {
        if (st.progress.workers[WORKER_ORDER[i]].hired) continue;
        put(DISTRICT_CANDIDATE_SPOTS[i].x, 0.04, DISTRICT_CANDIDATE_SPOTS[i].z, 0.72, 0.72);
      }
    } else if (!town) {
      // bayangan rumah & kios ikut membesar sesuai tier bangunan (v1.8)
      const af = st.screen === 'MAIN_MENU' ? st.menuFarm : st.mode === 'visit' && st.visitFarm ? st.visitFarm : st.farm;
      put(17, 0.03, 24.4, af.houseTier === 3 ? 6.4 : af.houseTier === 2 ? 6.0 : 5.6, af.houseTier === 1 ? 5.4 : 6.0);
      put(23.5, 0.05, 35.1, af.kioskTier === 1 ? 3.6 : 4.2, af.kioskTier === 1 ? 2.6 : 2.9);
      motor('farm', FARM_MOTOR.x, FARM_MOTOR.z, FARM_MOTOR_HEADING);
      // v1.9: Kandang Ayam, ayam & hewan peliharaan
      if (af.coopBuilt) {
        put(20, 0.03, 22.75, 2.0, 1.6);
        const hens = chickenRuntime.list;
        for (let i = 0; i < hens.length; i++) put(hens[i].x, 0.035, hens[i].z, 0.34, 0.34);
      }
      if (petRuntime.active) put(petRuntime.x, 0.04, petRuntime.z, 0.46, 0.66, petRuntime.facing);
      if (petRuntime.guestVisible) put(18.35, 0.04, 27.15, 0.5, 0.6, 0);
      const now = Date.now();
      const npcs = st.npcs;
      for (let i = 0; i < npcs.length; i++) {
        npcPose(npcs[i], now, pose);
        put(pose.x, 0.05, pose.z, 0.75 * pose.appear, 0.75 * pose.appear);
      }
      if (st.screen === 'PLAYING' && st.mode === 'play' && st.tutorial.active) put(PAK_TANI_SPOT.x, 0.05, PAK_TANI_SPOT.z, 0.85, 0.85);
      if (st.screen === 'PLAYING' && st.mode !== 'visit' && !st.sleeping) {
        for (let i = 0; i < WORKER_ORDER.length; i++) {
          if (!st.progress.workers[WORKER_ORDER[i]].hired) continue;
          const w = workerRuntime[WORKER_ORDER[i]];
          put(w.x, 0.05, w.z, 0.72, 0.72);
        }
      }
    } else {
      motor('town', TOWN_MOTOR.x, TOWN_MOTOR.z, TOWN_MOTOR_HEADING);
      if (!weatherRuntime.heavy) for (let i = 0; i < townWalkers.length; i++) put(townWalkers[i].x, 0.04, townWalkers[i].z, 0.75, 0.75);
    }
    mesh.count = blobN;
    mesh.instanceMatrix.needsUpdate = true;
    blobMesh = null;
  }, 70);
  return <instancedMesh ref={ref} args={[BLOB_GEO, BLOB_MAT, MAX]} frustumCulled={false} renderOrder={1} raycast={NO_RAYCAST} />;
};

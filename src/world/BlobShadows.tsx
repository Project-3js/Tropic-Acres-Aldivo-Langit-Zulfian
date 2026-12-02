import { useFrameTask } from '../systems/FrameBus';

import { useRef } from 'react';
import * as THREE from 'three';
import { FARM_MOTOR, FARM_MOTOR_HEADING, PAK_TANI_SPOT, TOWN_MOTOR } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { objectMapOf } from '../systems/FarmIndex';
import { npcPose, type NpcPose } from '../systems/NpcPaths';
import { playerRuntime } from '../systems/runtime';
import { travelPose, travelRuntime, type TravelPose } from '../systems/Travel';
import { BLOB_GEO, BLOB_MAT, NO_RAYCAST } from './AssetRegistry';
import { townWalkers } from './TownScene';

// Semua bayangan blob dinamis & bangunan dalam 1 InstancedMesh (1 draw call), pengganti shadow map.
const MAX = 32;
const tmp = new THREE.Object3D();

let blobMesh: THREE.InstancedMesh | null = null;
let blobN = 0;
const ride: TravelPose = { x: 0, z: 0, heading: 0, t: 0, hop: 0 };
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
const motor = (scene: 'farm' | 'town', px: number, pz: number, heading: number) => {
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
    blobMesh = mesh;
    blobN = 0;
    if (!travelRuntime.active && !(st.sleeping && !town)) {
      const p = playerRuntime.pos;
      let y = 0.05;
      if (!town) {
        if (playerRuntime.insideHouse) y = 0.14;
        else {
          const farm = st.mode === 'visit' && st.visitFarm ? st.visitFarm : st.farm;
          if (objectMapOf(farm.gridObjects).get(Math.floor(p.z) * 40 + Math.floor(p.x))?.type === 'soil') y = 0.14;
        }
      }
      put(p.x, y, p.z, 0.9, 0.9);
    }
    if (!town) {
      put(17, 0.03, 24.2, 5.6, 5.4);
      put(23.5, 0.05, 35.1, 3.6, 2.6);
      motor('farm', FARM_MOTOR.x, FARM_MOTOR.z, FARM_MOTOR_HEADING);
      const now = Date.now();
      const npcs = st.npcs;
      for (let i = 0; i < npcs.length; i++) {
        npcPose(npcs[i], now, pose);
        put(pose.x, 0.05, pose.z, 0.75 * pose.appear, 0.75 * pose.appear);
      }
      if (st.screen === 'PLAYING' && st.mode === 'play' && st.tutorial.active) put(PAK_TANI_SPOT.x, 0.05, PAK_TANI_SPOT.z, 0.85, 0.85);
    } else {
      motor('town', TOWN_MOTOR.x, TOWN_MOTOR.z, Math.PI);
      for (let i = 0; i < townWalkers.length; i++) put(townWalkers[i].x, 0.04, townWalkers[i].z, 0.75, 0.75);
    }
    mesh.count = blobN;
    mesh.instanceMatrix.needsUpdate = true;
    blobMesh = null;
  }, 70);
  return <instancedMesh ref={ref} args={[BLOB_GEO, BLOB_MAT, MAX]} frustumCulled={false} renderOrder={1} raycast={NO_RAYCAST} />;
};

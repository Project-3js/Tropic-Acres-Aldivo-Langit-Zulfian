import { useFrameTask } from '../systems/FrameBus';

import { memo, useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { NPC_SPEED, npcPose, type NpcPose } from '../systems/NpcPaths';
import { NO_RAYCAST, getNpcMergedGeometry, vertexMaterial } from './AssetRegistry';
import { pushUmbrella } from './Umbrellas';

// Pelanggan kios: 1 mesh gabungan per NPC (1 draw call) + SATU useFrame untuk semua.
// Animasi: jalan bergoyang (waddle), lompat senang saat dilayani.
const STEP_RATE = 10 * (NPC_SPEED / 2.1);

export const MarketNPCs = memo(() => {
  const npcs = useGameStore((s) => s.npcs);
  const meshes = useRef(new Map<string, THREE.Mesh>());
  const facing = useRef(new Map<string, number>());
  const phase = useRef(new Map<string, number>());
  const npcsRef = useRef(npcs);
  npcsRef.current = npcs;
  const pose = useMemo<NpcPose>(() => ({ x: 0, z: 0, dirX: 1, dirZ: 0, moving: false, jump: 0, appear: 1 }), []);
  useFrameTask((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = Date.now();
    const t = state.clock.elapsedTime;
    const onFarm = useGameStore.getState().location === 'farm';
    for (const n of npcsRef.current) {
      const m = meshes.current.get(n.id);
      if (!m) continue;
      npcPose(n, now, pose);
      const target = Math.atan2(pose.dirX, pose.dirZ);
      let f = facing.current.get(n.id) ?? target;
      let d = target - f;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      f += d * (1 - Math.exp(-dt * 10));
      facing.current.set(n.id, f);
      let ph = phase.current.get(n.id) ?? Math.random() * 10;
      // irama langkah sebanding laju jalan (v1.26: 1,55 u/dtk → ±2,4 langkah/dtk, tidak terlihat meluncur)
      if (pose.moving) ph += dt * STEP_RATE;
      phase.current.set(n.id, ph);
      const sw = pose.moving ? Math.sin(ph) : 0;
      m.position.set(pose.x, pose.jump + (pose.moving ? Math.abs(sw) * 0.05 : Math.sin(t * 2 + ph) * 0.01), pose.z);
      m.rotation.set(0, f, sw * 0.09);
      m.scale.setScalar(0.92 * Math.max(0.01, pose.appear));
      if (onFarm && pose.appear > 0.35) pushUmbrella(pose.x, m.position.y, pose.z, f, 0.92 * pose.appear, sw);
    }
  }, 5);
  return (
    <group>
      {npcs.map((n) => (
        <mesh
          key={n.id}
          ref={(m) => {
            if (m) meshes.current.set(n.id, m);
            else meshes.current.delete(n.id);
          }}
          geometry={getNpcMergedGeometry(n.look)}
          material={vertexMaterial(false)}
          raycast={NO_RAYCAST}
        />
      ))}
    </group>
  );
});
MarketNPCs.displayName = 'MarketNPCs';

import { useFrameTask } from '../systems/FrameBus';

import { memo, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { emitParticles } from '../systems/runtime';
import { travelPose, travelRuntime, type TravelPose } from '../systems/Travel';
import type { GameLocation } from '../types/game';
import { NO_RAYCAST, getMotorMergedGeometry, vertexMaterial } from './AssetRegistry';

/** Motor skuter kebun: terparkir, atau melaju mengikuti travelRuntime (tanpa setState) */
export const Motorbike = memo(({ scene, x, z, heading }: { scene: GameLocation; x: number; z: number; heading: number }) => {
  const ref = useRef<THREE.Mesh>(null);
  const pose = useMemo<TravelPose>(() => ({ x, z, heading, t: 0, hop: 0 }), [x, z, heading]);
  const lastPuff = useRef(0);
  useFrameTask((state) => {
    const g = ref.current;
    if (!g) return;
    if (travelRuntime.active && travelRuntime.scene === scene) {
      const now = performance.now();
      travelPose(now, pose);
      g.position.set(pose.x, 0, pose.z);
      g.rotation.set(0, pose.heading, pose.t > 0 && pose.t < 1 ? Math.sin(pose.t * Math.PI) * 0.06 : 0);
      if (pose.t >= 0 && pose.t < 1) {
        if (now - lastPuff.current > 70) {
          lastPuff.current = now;
          emitParticles('dust', pose.x - Math.sin(pose.heading) * 0.7, 0.32, pose.z - Math.cos(pose.heading) * 0.7, 2, 0.06);
        }
      } else if (pose.t < 0) {
        g.position.y = Math.sin(state.clock.elapsedTime * 40) * 0.01;
      }
    } else {
      g.position.set(x, 0, z);
      g.rotation.set(0, heading, 0);
    }
  }, 6);
  return (
    <mesh ref={ref} geometry={getMotorMergedGeometry()} material={vertexMaterial(true)} position={[x, 0, z]} rotation={[0, heading, 0]} castShadow raycast={NO_RAYCAST} />
  );
});
Motorbike.displayName = 'Motorbike';

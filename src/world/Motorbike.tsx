import { useFrameTask } from '../systems/FrameBus';

import { memo, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { emitParticles } from '../systems/runtime';
import { makeTravelPose, motorLean, travelPose, travelRuntime } from '../systems/Travel';
import type { GameLocation } from '../types/game';
import { MOTOR_STEER_Z, MOTOR_WHEEL_RADIUS, MOTOR_WHEEL_Z, NO_RAYCAST, getMotorGeometry, getMotorMergedGeometry, vertexMaterial } from './AssetRegistry';

/** jarak sumbu roda depan–belakang (unit) */
const WHEELBASE = MOTOR_WHEEL_Z * 2;

/**
 * Motor skuter kebun: terparkir, atau melaju mengikuti travelRuntime (tanpa setState).
 * v1.26 — hadap mesh = arah lintasan (konvensi atan2(dx, dz) yang sama dengan jalan kaki); kedua roda berputar
 * sesuai jarak tempuh (mundur = berputar balik), setang + roda depan berbelok mengikuti kelengkungan jalan,
 * badan miring di tikungan. Hanya ref yang ditulis per frame.
 */
export const Motorbike = memo(({ scene, x, z, heading }: { scene: GameLocation; x: number; z: number; heading: number }) => {
  const ref = useRef<THREE.Group>(null);
  // terparkir = 1 mesh gabungan (1 draw call) · melaju = rangka + setang + 2 roda terpisah (roda berputar, setang berbelok)
  const parkedRef = useRef<THREE.Mesh>(null);
  const rigRef = useRef<THREE.Group>(null);
  const steerRef = useRef<THREE.Group>(null);
  const frontRef = useRef<THREE.Mesh>(null);
  const backRef = useRef<THREE.Mesh>(null);
  const pose = useMemo(() => makeTravelPose(x, z, heading), [x, z, heading]);
  const lastPuff = useRef(0);
  const spin = useRef({ odo: 0, angle: 0, steer: 0, live: false });
  const geo = getMotorGeometry();
  useFrameTask((state, rawDt) => {
    const g = ref.current;
    const st = steerRef.current;
    const fw = frontRef.current;
    const bw = backRef.current;
    const pk = parkedRef.current;
    const rig = rigRef.current;
    if (!g || !st || !fw || !bw || !pk || !rig) return;
    const riding = travelRuntime.active && travelRuntime.scene === scene;
    pk.visible = !riding;
    rig.visible = riding;
    const sp = spin.current;
    const dt = Math.min(0.05, rawDt);
    if (riding) {
      const now = performance.now();
      travelPose(now, pose);
      // roda: sudut = jarak tempuh / jari-jari (mundur → berputar ke belakang)
      if (!sp.live) {
        sp.live = true;
        sp.odo = pose.odo;
      }
      const ds = pose.odo - sp.odo;
      sp.odo = pose.odo;
      sp.angle += ((pose.rev ? -1 : 1) * ds) / MOTOR_WHEEL_RADIUS;
      // setang & roda depan: sudut belok = atan(jarak sumbu × kelengkungan); saat mundur arahnya terbalik
      const target = pose.t >= 0 && pose.t < 1 ? Math.max(-0.5, Math.min(0.5, Math.atan((pose.rev ? -1 : 1) * pose.curv * WHEELBASE))) : 0;
      sp.steer += (target - sp.steer) * (1 - Math.exp(-dt * 12));
      g.position.set(pose.x, 0, pose.z);
      g.rotation.set(0, pose.heading, motorLean(pose));
      if (pose.t >= 0 && pose.t < 1) {
        if (!pose.rev && pose.speed > 2 && now - lastPuff.current > 70) {
          lastPuff.current = now;
          emitParticles('dust', pose.x - Math.sin(pose.heading) * 0.7, 0.32, pose.z - Math.cos(pose.heading) * 0.7, 2, 0.06);
        }
      } else if (pose.t < 0) {
        // mesin menyala: getar halus saat pengendara naik
        g.position.y = Math.sin(state.clock.elapsedTime * 40) * 0.01;
      }
    } else {
      sp.live = false;
      sp.steer += (0 - sp.steer) * (1 - Math.exp(-dt * 8));
      g.position.set(x, 0, z);
      g.rotation.set(0, heading, 0);
    }
    st.rotation.y = sp.steer;
    fw.rotation.x = sp.angle;
    bw.rotation.x = sp.angle;
  }, 6);
  const mat = vertexMaterial(true);
  return (
    <group ref={ref} position={[x, 0, z]} rotation={[0, heading, 0]} name={`motor-${scene}`}>
      <mesh ref={parkedRef} geometry={getMotorMergedGeometry()} material={mat} castShadow raycast={NO_RAYCAST} name="motor-parkir" />
      <group ref={rigRef} visible={false} name="motor-melaju">
        <mesh geometry={geo.frame} material={mat} castShadow raycast={NO_RAYCAST} />
        <group ref={steerRef} position={[0, 0, MOTOR_STEER_Z]} name="motor-setang">
          <mesh geometry={geo.steer} material={mat} castShadow raycast={NO_RAYCAST} />
          <mesh ref={frontRef} geometry={geo.wheel} material={mat} position={[0, MOTOR_WHEEL_RADIUS, MOTOR_WHEEL_Z - MOTOR_STEER_Z]} raycast={NO_RAYCAST} name="motor-roda-depan" />
        </group>
        <mesh ref={backRef} geometry={geo.wheel} material={mat} position={[0, MOTOR_WHEEL_RADIUS, -MOTOR_WHEEL_Z]} raycast={NO_RAYCAST} name="motor-roda-belakang" />
      </group>
    </group>
  );
});
Motorbike.displayName = 'Motorbike';

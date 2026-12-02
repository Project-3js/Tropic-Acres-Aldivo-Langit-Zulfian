import { memo, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { FENCE_LEVELS, FRONT_FENCE_Z } from '../data/catalog';
import { useFrameTask } from '../systems/FrameBus';
import type { FarmData } from '../types/game';
import { NO_RAYCAST, getRailGeometry, getUnitBoxGeometry, vertexMaterial } from './AssetRegistry';

// Pagar dinamis: tiang (kotak tanpa alas, 10 segitiga) + rel (6 segitiga) = 2 InstancedMesh = 2 draw call.
// Gerbang & papan Perluas Lahan ikut dipanggang di properti statis kebun (FarmStructures).
const MAX_POSTS = 240;
const MAX_RAILS = 480;
const GATE_LEFT = 18.5;
const GATE_RIGHT = 21.5;
const FRONT = FRONT_FENCE_Z + 0.5;
const tmpObj = new THREE.Object3D();

interface AnimBounds {
  minX: number;
  maxX: number;
  minZ: number;
}

let postN = 0;
let railN = 0;
let postMesh: THREE.InstancedMesh | null = null;
let railMesh: THREE.InstancedMesh | null = null;
const putPost = (x: number, z: number) => {
  if (!postMesh || postN >= MAX_POSTS) return;
  tmpObj.position.set(x, 0.45, z);
  tmpObj.rotation.set(0, 0, 0);
  tmpObj.scale.set(0.15, 0.9, 0.15);
  tmpObj.updateMatrix();
  postMesh.setMatrixAt(postN++, tmpObj.matrix);
};
const putRail = (x: number, y: number, z: number, len: number, ry: number) => {
  if (!railMesh || railN >= MAX_RAILS) return;
  tmpObj.position.set(x, y, z);
  tmpObj.rotation.set(0, ry, 0);
  tmpObj.scale.set(len, 0.08, 0.05);
  tmpObj.updateMatrix();
  railMesh.setMatrixAt(railN++, tmpObj.matrix);
};
const line = (ax: number, az: number, bx: number, bz: number) => {
  const segs = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az)));
  let px = ax;
  let pz = az;
  for (let i = 0; i <= segs; i++) {
    const x = ax + ((bx - ax) * i) / segs;
    const z = az + ((bz - az) * i) / segs;
    putPost(x, z);
    if (i > 0) {
      const seg = Math.hypot(x - px, z - pz);
      const ang = Math.atan2(-(z - pz), x - px);
      putRail((x + px) / 2, 0.34, (z + pz) / 2, seg, ang);
      putRail((x + px) / 2, 0.64, (z + pz) / 2, seg, ang);
    }
    px = x;
    pz = z;
  }
};
const layoutFence = (b: AnimBounds, posts: THREE.InstancedMesh, rails: THREE.InstancedMesh): void => {
  postN = 0;
  railN = 0;
  postMesh = posts;
  railMesh = rails;
  const L = b.minX + 0.5;
  const R = b.maxX + 0.5;
  const B = b.minZ + 0.5;
  line(L, B, R, B);
  line(L, B, L, FRONT);
  line(R, B, R, FRONT);
  line(L, FRONT, GATE_LEFT, FRONT);
  line(GATE_RIGHT, FRONT, R, FRONT);
  posts.count = postN;
  rails.count = railN;
  posts.instanceMatrix.needsUpdate = true;
  rails.instanceMatrix.needsUpdate = true;
  posts.computeBoundingSphere();
  rails.computeBoundingSphere();
  postMesh = null;
  railMesh = null;
};
const step = (cur: number, to: number, dt: number) => {
  const d = to - cur;
  if (Math.abs(d) < 0.01) return to;
  return cur + Math.sign(d) * Math.min(Math.abs(d), Math.max(0.6, Math.abs(d) * 2.2) * dt * 2.2);
};

export const ShiftingFence = memo(({ fenceLevel, farmId }: { fenceLevel: FarmData['fenceLevel']; farmId: string }) => {
  const postsRef = useRef<THREE.InstancedMesh>(null);
  const railsRef = useRef<THREE.InstancedMesh>(null);
  const target = FENCE_LEVELS[fenceLevel].bounds;
  const anim = useRef<AnimBounds>({ minX: target.minX, maxX: target.maxX, minZ: target.minZ });
  const lastFarmId = useRef(farmId);
  const dirty = useRef(true);

  useLayoutEffect(() => {
    if (lastFarmId.current !== farmId) {
      anim.current = { minX: target.minX, maxX: target.maxX, minZ: target.minZ };
      lastFarmId.current = farmId;
    }
    dirty.current = true;
  }, [farmId, target.minX, target.maxX, target.minZ]);

  useFrameTask((_, rawDt) => {
    const posts = postsRef.current;
    const rails = railsRef.current;
    if (!posts || !rails) return;
    const a = anim.current;
    const dt = Math.min(rawDt, 0.05);
    const nx = step(a.minX, target.minX, dt);
    const mx = step(a.maxX, target.maxX, dt);
    const nz = step(a.minZ, target.minZ, dt);
    if (nx !== a.minX || mx !== a.maxX || nz !== a.minZ || dirty.current) {
      a.minX = nx;
      a.maxX = mx;
      a.minZ = nz;
      layoutFence(a, posts, rails);
      dirty.current = false;
    }
  }, 12);

  return (
    <>
      <instancedMesh ref={postsRef} args={[getUnitBoxGeometry('#A66A38'), vertexMaterial(true), MAX_POSTS]} matrixAutoUpdate={false} raycast={NO_RAYCAST} />
      <instancedMesh ref={railsRef} args={[getRailGeometry(), vertexMaterial(true), MAX_RAILS]} matrixAutoUpdate={false} raycast={NO_RAYCAST} />
    </>
  );
});
ShiftingFence.displayName = 'ShiftingFence';

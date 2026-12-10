import { useFrameTask } from '../systems/FrameBus';

import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BED_WORLD, CROPS, CROP_ORDER, HOUSE_RECT, HOUSE_TIERS, PAK_TANI_SPOT, upgradeValue } from '../data/catalog';
import { PET_BUFF_SPEED } from '../data/pets';
import { useGameStore } from '../store/useGameStore';
import { gridOccupancy } from '../systems/GridOccupancy';
import { cameraRuntime, holdRuntime, inputRuntime, playerRuntime, type ActionAnim } from '../systems/runtime';
import { SoundEngine } from '../systems/SoundEngine';
import { makeTravelPose, motorLean, travelPose, travelRuntime } from '../systems/Travel';
import { NO_RAYCAST, PLAYER_PALETTE, getFarmerGeometry, getFarmerUpperGeometry, getPakTaniMergedGeometry, vertexMaterial, type FarmerPalette } from './AssetRegistry';

// ============================================================================
// Model petani stylized: kepala membulat, mata ekspresif, topi jerami lebar,
// overall biru, tangan & kaki terpisah, keranjang punggung berisi hasil panen.
// ============================================================================
export interface FarmerRig {
  root: THREE.Group | null;
  body: THREE.Group | null;
  /** Tulang animasi (Object3D tak dirender) — matriksnya disalin ke InstancedMesh oleh sync() */
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  can: THREE.Object3D;
  basket: THREE.Object3D;
  sync: () => void;
}

interface FarmerModelProps {
  palette: FarmerPalette;
  fruitColors?: string[];
  showBasket?: boolean;
}

const FRUIT_SLOTS: Array<[number, number, number]> = [
  [-0.08, 0.17, 0.05],
  [0.08, 0.17, 0.04],
  [0.0, 0.18, -0.08],
  [-0.06, 0.25, -0.02],
  [0.07, 0.25, -0.05],
  [0.0, 0.3, 0.02],
];
const fruitGeo = new THREE.IcosahedronGeometry(0.075, 1);
const FRUIT_MAT = new THREE.MeshLambertMaterial();
const fruitTmp = new THREE.Object3D();
const fruitColor = new THREE.Color();

/** Buah di keranjang punggung: 1 InstancedMesh (≤6 buah) = 1 draw call, tersembunyi bila kosong */
const FruitInstances = ({ colors, meshRef }: { colors: string[]; meshRef: { current: THREE.InstancedMesh | null } }) => {
  const ref = meshRef;
  const colorArray = useMemo(() => new Float32Array(FRUIT_SLOTS.length * 3).fill(1), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const list = colors.slice(0, FRUIT_SLOTS.length);
    list.forEach((hex, i) => {
      fruitTmp.position.set(...FRUIT_SLOTS[i]);
      fruitTmp.updateMatrix();
      m.setMatrixAt(i, fruitTmp.matrix);
      m.setColorAt(i, fruitColor.set(hex));
    });
    m.count = list.length;
    m.visible = list.length > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [colors, ref]);
  return (
    <instancedMesh
      ref={(m) => {
        ref.current = m;
      }}
      args={[fruitGeo, FRUIT_MAT, FRUIT_SLOTS.length]}
      position={[0, 0.3, -0.27]}
      rotation={[-0.12, 0, 0]}
      frustumCulled={false}
      raycast={NO_RAYCAST}
    >
      <instancedBufferAttribute attach="instanceColor" args={[colorArray, 3]} />
    </instancedMesh>
  );
};

const bone = (x: number, y: number, z: number, rz = 0): THREE.Object3D => {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  o.rotation.set(0, 0, rz);
  return o;
};

/**
 * Petani: badan+kepala(+keranjang) 1 mesh, 2 kaki 1 InstancedMesh, 2 tangan 1 InstancedMesh,
 * gembor hanya tampil saat menyiram, buah keranjang hanya tampil bila ada panen → 3–5 draw call.
 */
export const FarmerModel = forwardRef<FarmerRig, FarmerModelProps>(({ palette, fruitColors = [], showBasket = true }, ref) => {
  const geo = getFarmerGeometry(palette);
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const legs = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const canMesh = useRef<THREE.Mesh>(null);
  const upperA = useRef<THREE.Mesh>(null);
  const upperB = useRef<THREE.Mesh>(null);
  const fruit = useRef<THREE.InstancedMesh | null>(null);
  const bones = useMemo(() => {
    const can = bone(0, -0.38, 0.08);
    can.visible = false;
    const basket = new THREE.Object3D();
    basket.visible = showBasket;
    return {
      head: bone(0, 0.74, 0),
      armL: bone(-0.25, 0.4, 0, 0.08),
      armR: bone(0.25, 0.4, 0, -0.08),
      legL: bone(-0.1, 0.315, 0),
      legR: bone(0.1, 0.315, 0),
      can,
      basket,
    };
  }, [showBasket]);
  useImperativeHandle(
    ref,
    () => ({
      get root() {
        return root.current;
      },
      get body() {
        return body.current;
      },
      ...bones,
      sync: () => {
        const l = legs.current;
        const a = arms.current;
        if (l) {
          bones.legL.updateMatrix();
          bones.legR.updateMatrix();
          l.setMatrixAt(0, bones.legL.matrix);
          l.setMatrixAt(1, bones.legR.matrix);
          l.instanceMatrix.needsUpdate = true;
        }
        if (a) {
          bones.armL.updateMatrix();
          bones.armR.updateMatrix();
          a.setMatrixAt(0, bones.armL.matrix);
          a.setMatrixAt(1, bones.armR.matrix);
          a.instanceMatrix.needsUpdate = true;
        }
        const c = canMesh.current;
        if (c) {
          c.visible = bones.can.visible;
          if (c.visible) {
            bones.can.updateMatrix();
            c.matrix.multiplyMatrices(bones.armR.matrix, bones.can.matrix);
          }
        }
        const withBasket = showBasket && bones.basket.visible;
        if (upperA.current) upperA.current.visible = withBasket;
        if (upperB.current) upperB.current.visible = !withBasket;
        const f = fruit.current;
        if (f) f.visible = withBasket && f.count > 0;
      },
    }),
    [bones, showBasket],
  );
  const mat = vertexMaterial(false);
  return (
    <group ref={root} name="petani">
      <instancedMesh ref={legs} args={[geo.leg, mat, 2]} frustumCulled={false} castShadow raycast={NO_RAYCAST} />
      <group ref={body} position={[0, 0.3, 0]}>
        <mesh ref={upperA} geometry={getFarmerUpperGeometry(palette, true)} material={mat} castShadow raycast={NO_RAYCAST} visible={showBasket} />
        <mesh ref={upperB} geometry={getFarmerUpperGeometry(palette, false)} material={mat} castShadow raycast={NO_RAYCAST} visible={!showBasket} />
        <instancedMesh ref={arms} args={[geo.arm, mat, 2]} frustumCulled={false} castShadow raycast={NO_RAYCAST} />
        {geo.can && <mesh ref={canMesh} geometry={geo.can} material={mat} matrixAutoUpdate={false} visible={false} raycast={NO_RAYCAST} />}
        {showBasket && <FruitInstances colors={fruitColors} meshRef={fruit} />}
      </group>
    </group>
  );
});
FarmerModel.displayName = 'FarmerModel';

/** Animasi Idle / Walk / Interact berbasis Math.sin */
export const animateFarmer = (rig: FarmerRig, t: number, walkPhase: number, moving: boolean, action: ActionAnim, actionK: number): void => {
  const { body, head, armL, armR, legL, legR, can } = rig;
  if (!body) return;
  const swing = moving ? Math.sin(walkPhase) : 0;
  legL.rotation.x = swing * 0.7;
  legR.rotation.x = -swing * 0.7;
  armL.rotation.set(-swing * 0.6, 0, 0.1);
  armR.rotation.set(swing * 0.6, 0, -0.1);
  body.position.y = 0.3 + (moving ? Math.abs(Math.sin(walkPhase)) * 0.05 : Math.sin(t * 2.2) * 0.012);
  body.rotation.set(moving ? 0.07 : 0, 0, moving ? Math.sin(walkPhase) * 0.04 : 0);
  head.rotation.set(0, moving ? 0 : Math.sin(t * 0.7) * 0.18, moving ? 0 : Math.sin(t * 1.1) * 0.04);
  can.visible = action === 'water';
  if (action === 'none') return;
  const arc = Math.sin(Math.min(1, actionK) * Math.PI);
  switch (action) {
    case 'water':
      armR.rotation.set(-1.25, 0, -0.1);
      can.rotation.x = 0.55 + Math.sin(t * 18) * 0.06;
      body.rotation.x = 0.16;
      break;
    case 'plant':
    case 'harvest':
      body.rotation.x = 0.5 * arc;
      armL.rotation.set(-1.2 * arc, 0, 0.15);
      armR.rotation.set(-1.2 * arc, 0, -0.15);
      head.rotation.x = 0.2 * arc;
      break;
    case 'chop': {
      const k = Math.min(1, actionK);
      armR.rotation.set(k < 0.45 ? -2.7 * (k / 0.45) : -2.7 + ((k - 0.45) / 0.55) * 3.2, 0, -0.15);
      armL.rotation.set(k < 0.45 ? -2.4 * (k / 0.45) : -2.4 + ((k - 0.45) / 0.55) * 2.9, 0, 0.15);
      body.rotation.x = k < 0.45 ? -0.1 : 0.3;
      break;
    }
    case 'fetch':
      armL.rotation.set(-2.3 * arc, 0, 0.2);
      armR.rotation.set(-2.3 * arc, 0, -0.2);
      break;
    case 'serve':
      armR.rotation.set(-2.6, 0, -0.3 + Math.sin(t * 14) * 0.35);
      break;
    default:
      break;
  }
};

const lerpAngle = (a: number, b: number, k: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

const insideHouse = (x: number, z: number): boolean =>
  x >= HOUSE_RECT.minX && x <= HOUSE_RECT.maxX + 1 && z >= HOUSE_RECT.minZ && z <= HOUSE_RECT.maxZ + 1;

const tryMove = (dx: number, dz: number): void => {
  const pos = playerRuntime.pos;
  const R = 0.26;
  if (dx !== 0) {
    const nx = pos.x + dx;
    const cx = Math.floor(pos.x);
    const cz = Math.floor(pos.z);
    const px = Math.floor(nx + Math.sign(dx) * R);
    if (px === cx || (gridOccupancy.walkable(px, cz) && !gridOccupancy.isEdgeBlocked(cx, cz, px, cz))) pos.x = nx;
  }
  if (dz !== 0) {
    const nz = pos.z + dz;
    const cx = Math.floor(pos.x);
    const cz = Math.floor(pos.z);
    const pz = Math.floor(nz + Math.sign(dz) * R);
    if (pz === cz || (gridOccupancy.walkable(cx, pz) && !gridOccupancy.isEdgeBlocked(cx, cz, cx, pz))) pos.z = nz;
  }
  pos.x = Math.min(39.7, Math.max(0.3, pos.x));
  pos.z = Math.min(38.7, Math.max(0.3, pos.z));
};

// ============================================================================
// Pemain
// ============================================================================
export const PlayerCharacter = () => {
  const rigRef = useRef<FarmerRig>(null);
  const harvest = useGameStore((s) => s.progress.harvest);
  const fruitColors = useMemo(() => {
    const arr: string[] = [];
    for (const c of CROP_ORDER) {
      for (let i = 0; i < harvest[c] && arr.length < 6; i++) arr.push(CROPS[c].color);
    }
    return arr;
  }, [harvest]);
  const walkPhase = useRef(0);
  const yRef = useRef(0);
  const stuck = useRef(0);
  const ride = useMemo(() => makeTravelPose(), []);

  useFrameTask((state, rawDt) => {
    const rig = rigRef.current;
    const root = rig?.root;
    if (!rig || !root) return;
    const dt = Math.min(rawDt, 0.05);
    const st = useGameStore.getState();
    const rt = playerRuntime;
    const nowP = performance.now();
    const m = st.modals;
    const modalOpen = m.pause || m.settings || m.visit || m.howToPlay || m.newGame || m.research || m.seedShop || m.upgradeShop || m.kioskCounter;

    // Naik motor: duduk di jok, kamera mengikuti motor
    if (travelRuntime.active) {
      travelPose(nowP, ride);
      const h = ride.heading;
      rt.pos.set(ride.x, 0, ride.z);
      rt.facing = h;
      // duduk di jok (sedikit di belakang titik tengah motor) & ikut miring bersama motor di tikungan
      const roll = motorLean(ride);
      root.position.set(ride.x - Math.sin(h) * 0.18 - Math.cos(h) * Math.sin(roll) * 0.42, 0.42 + ride.hop, ride.z - Math.cos(h) * 0.18 + Math.sin(h) * Math.sin(roll) * 0.42);
      root.rotation.set(0, h, roll);
      rig.basket.visible = true;
      animateFarmer(rig, state.clock.elapsedTime, 0, false, 'none', 0);
      rig.legL.rotation.set(-1.25, 0, 0.12);
      rig.legR.rotation.set(-1.25, 0, -0.12);
      rig.armL.rotation.set(-1.15, 0, 0.18);
      rig.armR.rotation.set(-1.15, 0, -0.18);
      rig.sync();
      rt.insideHouse = false;
      return;
    }
    const frozen =
      st.sleeping || st.traveling || st.plantGesture !== null || holdRuntime.active || nowP < rt.frozenUntil || st.mode === 'decor' || modalOpen;

    let dirX = 0;
    let dirZ = 0;
    let mag = 0;
    let followingPath = false;
    if (!frozen) {
      let ix = 0;
      let iy = 0;
      if (st.screen === 'PLAYING') {
        if (st.settings.controlMode !== 'tap') {
          ix += inputRuntime.joyX;
          iy += inputRuntime.joyY;
        }
        const k = inputRuntime.keys;
        if (k.has('KeyW') || k.has('ArrowUp')) iy += 1;
        if (k.has('KeyS') || k.has('ArrowDown')) iy -= 1;
        if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
        if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
      }
      const len = Math.hypot(ix, iy);
      if (len > 0.12) {
        mag = Math.min(1, len);
        ix /= len;
        iy /= len;
        const az = cameraRuntime.azimuth;
        dirX = Math.cos(az) * ix - Math.sin(az) * iy;
        dirZ = -Math.sin(az) * ix - Math.cos(az) * iy;
        rt.path = [];
      } else if (rt.path.length > 0) {
        const wp = rt.path[0];
        const dx = wp.x - rt.pos.x;
        const dz = wp.z - rt.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.12) {
          rt.path.shift();
          stuck.current = 0;
        } else {
          dirX = dx / d;
          dirZ = dz / d;
          mag = rt.path.length === 1 ? Math.min(1, d * 2.5 + 0.3) : 1;
          followingPath = true;
        }
      }
    } else if (st.mode === 'decor' || modalOpen) {
      rt.path = [];
    }

    // v1.8: Vila Tropis (Rumah Tier 3) → langkah +20% di sekitar rumah (radius ±6 petak, kebun sendiri)
    const comfort =
      st.screen === 'PLAYING' && st.location === 'farm' && st.mode === 'play' && Math.hypot(rt.pos.x - 17, rt.pos.z - 24.5) < 6
        ? HOUSE_TIERS[st.farm.houseTier].comfortSpeed
        : 1;
    // v1.9: buff "Elus hewan" → langkah +10% selama 2 menit (playerRuntime.buffUntil, tanpa setState)
    const petBuff = st.screen === 'PLAYING' && performance.now() < rt.buffUntil ? PET_BUFF_SPEED : 1;
    const speed = (st.screen === 'MAIN_MENU' ? 1.8 : upgradeValue('walkSpeed', st.progress.upgrades.walkSpeed) * comfort * petBuff) * mag;
    let moved = 0;
    if (mag > 0) {
      const ox = rt.pos.x;
      const oz = rt.pos.z;
      tryMove(dirX * speed * dt, dirZ * speed * dt);
      moved = Math.hypot(rt.pos.x - ox, rt.pos.z - oz);
      rt.traveled += moved;
      rt.facing = lerpAngle(rt.facing, Math.atan2(dirX, dirZ), 1 - Math.exp(-dt * 14));
      if (followingPath && moved < speed * dt * 0.2) {
        stuck.current += dt;
        if (stuck.current > 0.45) {
          rt.path = [];
          stuck.current = 0;
        }
      }
    }
    rt.speed = moved / Math.max(dt, 1e-4);
    const wasInside = rt.insideHouse;
    rt.insideHouse = (st.screen !== 'PLAYING' || st.location === 'farm') && insideHouse(rt.pos.x, rt.pos.z);
    // v1.15: masuk/keluar rumah cukup berjalan lewat pintu → bunyi pintu saat melintas (tanpa setState)
    if (wasInside !== rt.insideHouse && st.screen === 'PLAYING' && !st.sleeping && !travelRuntime.active) SoundEngine.play('door');

    const t = state.clock.elapsedTime;
    const moving = rt.speed > 0.3;
    walkPhase.current += dt * (moving ? 11 * Math.min(1.2, rt.speed / 3) : 0);

    if (st.sleeping && st.screen === 'PLAYING' && st.location === 'farm') {
      root.position.set(BED_WORLD.x, 0.5, 23.75);
      root.rotation.set(-Math.PI / 2, 0, 0);
      rig.basket.visible = false;
      animateFarmer(rig, t * 0.3, 0, false, 'none', 0);
      rig.sync();
      return;
    }
    rig.basket.visible = true;
    const cx = Math.floor(rt.pos.x);
    const cz = Math.floor(rt.pos.z);
    const floorY = rt.insideHouse ? 0.12 : st.location === 'farm' && (cx === 16 || cx === 17) && cz === 26 ? 0.1 : 0;
    yRef.current += (floorY - yRef.current) * (1 - Math.exp(-dt * 12));
    root.position.set(rt.pos.x, yRef.current, rt.pos.z);
    root.rotation.set(0, rt.facing, 0);
    const actionActive = nowP < rt.actionUntil;
    const actionK = actionActive ? 1 - (rt.actionUntil - nowP) / 700 : 0;
    animateFarmer(rig, t, walkPhase.current, moving, actionActive ? rt.action : 'none', actionK);
    rig.sync();
  }, 0);

  return <FarmerModel ref={rigRef} palette={PLAYER_PALETTE} fruitColors={fruitColors} />;
};

// ============================================================================
// Pak Tani — pemandu tutorial di depan gerbang
// ============================================================================
export const PakTani = () => {
  const ref = useRef<THREE.Mesh>(null);
  const facing = useRef(Math.PI * 0.75);
  useFrameTask((state, rawDt) => {
    const m = ref.current;
    if (!m) return;
    const dt = Math.min(rawDt, 0.05);
    const dx = playerRuntime.pos.x - PAK_TANI_SPOT.x;
    const dz = playerRuntime.pos.z - PAK_TANI_SPOT.z;
    const near = Math.hypot(dx, dz) < 7;
    facing.current = lerpAngle(facing.current, near ? Math.atan2(dx, dz) : Math.PI * 0.85, 1 - Math.exp(-dt * 4));
    const t = state.clock.elapsedTime;
    m.position.set(PAK_TANI_SPOT.x, Math.abs(Math.sin(t * 2.2)) * 0.03, PAK_TANI_SPOT.z);
    m.rotation.set(0, facing.current, Math.sin(t * 1.4) * 0.04);
  }, 0);
  return <mesh ref={ref} geometry={getPakTaniMergedGeometry()} material={vertexMaterial(false)} castShadow raycast={NO_RAYCAST} />;
};

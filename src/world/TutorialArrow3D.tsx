import { useFrameTask } from '../systems/FrameBus';

import { useRef } from 'react';
import * as THREE from 'three';
import { BED_WORLD, CROP_ORDER, DISTRICT_MOTOR, DISTRICT_PAKTANI, FARM_MOTOR, HOUSE_DOOR_WORLD, TOWN_MOTOR, TOWN_SHOPS, TOWN_SHOP_FRONT_Z, isKioskHours } from '../data/catalog';
import { tutorialFreeFarm, useGameStore, type GameStore } from '../store/useGameStore';
import { cropProgress } from '../systems/CropMath';
import { playerRuntime } from '../systems/runtime';
import { guideRuntime, useGuideWorldActive } from '../systems/FeatureGuides';
import { petRuntime } from '../systems/PetRuntime';
import { NO_RAYCAST, colorMaterial, getArrowGeometry, getCompassArrowGeometry } from './AssetRegistry';

export interface TutorialTarget {
  x: number;
  y: number;
  z: number;
}

/** Target tutorial aktif, dihitung tiap 0,1 dtk dan dibagikan ke panah 3D & panah kompas (tanpa React) */
export const tutorialTargetRuntime = { has: false, x: 0, y: 0, z: 0 };

const RING_GEO = new THREE.RingGeometry(0.45, 0.55, 28).rotateX(-Math.PI / 2);
const RING_MAT = new THREE.MeshBasicMaterial({ color: '#FFC83D', transparent: true, opacity: 0.6, depthWrite: false });
const SEED_SHOP = TOWN_SHOPS[0];

export const computeTutorialTarget = (st: GameStore): TutorialTarget | null => {
  if (st.screen !== 'PLAYING' || st.mode !== 'play' || st.traveling || st.sleeping || st.recap) return null;
  // Mini-tutorial Distrik Pak Tani: panah memantul di atas kepala Pak Tani
  if (st.location === 'district') {
    if (st.workerTut === 'talk') return { x: DISTRICT_PAKTANI.x, y: 2.75, z: DISTRICT_PAKTANI.z };
    if (st.tutorial.active && st.tutorial.step !== 'FINISH_GUIDE' && !tutorialFreeFarm(st)) return { x: DISTRICT_MOTOR.x, y: 1.6, z: DISTRICT_MOTOR.z };
    return null;
  }
  const t = st.tutorial;
  if (!t.active || t.step === 'FINISH_GUIDE') return null;
  // v1.14: fase "Lanjut Berkebun (sampai 19:00)" → panah 3D tutorial disembunyikan
  if (tutorialFreeFarm(st)) return null;
  const now = Date.now();
  const inTown = st.location === 'town';
  const soils = inTown ? [] : st.farm.gridObjects.filter((o) => o.type === 'soil');
  // v1.23: 12 petak → panah menunjuk petak yang cocok TERDEKAT dengan pemain (bukan petak pertama di daftar)
  const px = playerRuntime.pos.x;
  const pz = playerRuntime.pos.z;
  const nearest = (ok: (o: (typeof soils)[number]) => boolean) => {
    let best: (typeof soils)[number] | null = null;
    let bd = Infinity;
    for (const o of soils) {
      if (!ok(o)) continue;
      const d = (o.x + 0.5 - px) ** 2 + (o.z + 0.5 - pz) ** 2;
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  };
  switch (t.step) {
    case 'GO_TO_MOTORBIKE':
      return inTown ? null : { x: FARM_MOTOR.x, y: 1.6, z: FARM_MOTOR.z };
    case 'BUY_SEED_IN_TOWN':
      return inTown ? { x: (SEED_SHOP.minX + SEED_SHOP.maxX + 1) / 2, y: 1.2, z: TOWN_SHOP_FRONT_Z + 2.2 } : { x: FARM_MOTOR.x, y: 1.6, z: FARM_MOTOR.z };
    case 'RETURN_HOME_MOTORBIKE':
      return inTown ? { x: TOWN_MOTOR.x, y: 1.6, z: TOWN_MOTOR.z } : null;
    case 'INTERACTIVE_PLANT': {
      if (inTown) return { x: TOWN_MOTOR.x, y: 1.6, z: TOWN_MOTOR.z };
      if (st.plantGesture) return null;
      const empty = nearest((o) => !o.crop);
      return empty ? { x: empty.x + 0.5, y: 0.7, z: empty.z + 0.5 } : null;
    }
    case 'INTERACTIVE_WATER': {
      if (inTown) return { x: TOWN_MOTOR.x, y: 1.6, z: TOWN_MOTOR.z };
      if (st.progress.water <= 0) return { x: 21.7, y: 2.3, z: 22.7 };
      const c = nearest((o) => !!o.crop && !o.crop.isWatered && cropProgress(o.crop, now) < 1);
      return c ? { x: c.x + 0.5, y: 1.0, z: c.z + 0.5 } : null;
    }
    case 'HARVEST_CROPS': {
      if (inTown) return { x: TOWN_MOTOR.x, y: 1.6, z: TOWN_MOTOR.z };
      const ripe = nearest((o) => !!o.crop && cropProgress(o.crop, now) >= 1) ?? nearest((o) => !!o.crop);
      return ripe ? { x: ripe.x + 0.5, y: 1.0, z: ripe.z + 0.5 } : null;
    }
    case 'HARVEST_AND_SELL': {
      if (inTown) return { x: TOWN_MOTOR.x, y: 1.6, z: TOWN_MOTOR.z };
      const ripe = nearest((o) => !!o.crop && cropProgress(o.crop, now) >= 1);
      if (ripe) return { x: ripe.x + 0.5, y: 1.0, z: ripe.z + 0.5 };
      const hasStock = CROP_ORDER.some((c) => st.progress.harvest[c] > 0);
      if (hasStock && !isKioskHours(st.clockMinutes)) {
        return playerRuntime.insideHouse ? { x: BED_WORLD.x, y: 1.0, z: BED_WORLD.z } : { x: HOUSE_DOOR_WORLD.x, y: 1.9, z: HOUSE_DOOR_WORLD.z - 0.2 };
      }
      if (hasStock) return { x: 21.5, y: 1.0, z: 35.0 };
      const growing = nearest((o) => !!o.crop);
      return growing ? { x: growing.x + 0.5, y: 1.0, z: growing.z + 0.5 } : null;
    }
    case 'SLEEP_NEXT_DAY':
      if (inTown) return { x: TOWN_MOTOR.x, y: 1.6, z: TOWN_MOTOR.z };
      return playerRuntime.insideHouse ? { x: BED_WORLD.x, y: 1.0, z: BED_WORLD.z } : { x: HOUSE_DOOR_WORLD.x, y: 1.9, z: HOUSE_DOOR_WORLD.z - 0.2 };
    default:
      return null;
  }
};

let lastCompute = -1;
const refreshTarget = (time: number): void => {
  if (time - lastCompute < 0.1) return;
  lastCompute = time;
  const tgt = computeTutorialTarget(useGameStore.getState());
  if (tgt) {
    tutorialTargetRuntime.has = true;
    tutorialTargetRuntime.x = tgt.x;
    tutorialTargetRuntime.y = tgt.y;
    tutorialTargetRuntime.z = tgt.z;
    return;
  }
  // v1.11: panduan fitur (Bengkel, Pak Tani, kandang, hewan, VIP, Tanaman Emas…) memakai panah yang sama
  tutorialTargetRuntime.has = guideRuntime.has;
  if (guideRuntime.has) {
    tutorialTargetRuntime.x = guideRuntime.x;
    tutorialTargetRuntime.y = guideRuntime.y;
    tutorialTargetRuntime.z = guideRuntime.z;
  }
};

/** target panduan yang mengikuti hewan peliharaan: posisi dibaca tiap frame (tanpa React) */
const followPet = (): void => {
  if (!guideRuntime.pet || !guideRuntime.has || !tutorialTargetRuntime.has) return;
  tutorialTargetRuntime.x = petRuntime.x;
  tutorialTargetRuntime.z = petRuntime.z;
};

const useTutorialVisible = () => {
  const tut = useGameStore(
    (s) =>
      s.screen === 'PLAYING' &&
      ((s.tutorial.active && s.tutorial.step !== 'FINISH_GUIDE' && !tutorialFreeFarm(s)) || (s.location === 'district' && s.workerTut === 'talk')),
  );
  const guide = useGuideWorldActive();
  return tut || guide;
};

/** Lapis 1: panah memantul di atas target + cincin cahaya di tanah */
export const TutorialArrow3D = () => {
  const active = useTutorialVisible();
  const groupRef = useRef<THREE.Group>(null);
  const arrowRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  useFrameTask((state) => {
    const g = groupRef.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    refreshTarget(t);
    followPet();
    if (!tutorialTargetRuntime.has) {
      g.visible = false;
      return;
    }
    g.visible = true;
    g.position.set(tutorialTargetRuntime.x, 0, tutorialTargetRuntime.z);
    const a = arrowRef.current;
    if (a) {
      a.position.y = tutorialTargetRuntime.y + 0.45 + Math.abs(Math.sin(t * 3.2)) * 0.4;
      a.rotation.y = t * 2;
    }
    const r = ringRef.current;
    if (r) {
      const k = (t * 1.2) % 1;
      r.scale.setScalar(0.8 + k * 0.6);
      RING_MAT.opacity = 0.7 * (1 - k);
    }
  }, 20);
  if (!active) return null;
  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={arrowRef} geometry={getArrowGeometry()} material={colorMaterial('#FFC83D', { emissive: '#B86A00' })} raycast={NO_RAYCAST} />
      <mesh ref={ringRef} geometry={RING_GEO} material={RING_MAT} position={[0, 0.06, 0]} raycast={NO_RAYCAST} />
    </group>
  );
};

/** Lapis 2: panah kompas yang mengorbit di kaki petani dan menunjuk lurus ke target (bahkan di luar layar) */
export const TutorialCompassArrow = () => {
  const active = useTutorialVisible();
  const ref = useRef<THREE.Mesh>(null);
  useFrameTask((state) => {
    const m = ref.current;
    if (!m) return;
    const t = state.clock.elapsedTime;
    refreshTarget(t);
    followPet();
    const st = useGameStore.getState();
    if (!tutorialTargetRuntime.has || st.traveling || st.sleeping) {
      m.visible = false;
      return;
    }
    const px = playerRuntime.pos.x;
    const pz = playerRuntime.pos.z;
    const dx = tutorialTargetRuntime.x - px;
    const dz = tutorialTargetRuntime.z - pz;
    if (Math.hypot(dx, dz) <= 2.5) {
      m.visible = false;
      return;
    }
    const ang = Math.atan2(dx, dz);
    const pulse = 0.08 * Math.sin(t * 6);
    m.visible = true;
    m.position.set(px + Math.sin(ang) * (1.1 + pulse), 0.16 + (playerRuntime.insideHouse ? 0.12 : 0), pz + Math.cos(ang) * (1.1 + pulse));
    m.rotation.set(0, ang, 0);
  }, 20);
  if (!active) return null;
  return (
    <mesh
      ref={ref}
      geometry={getCompassArrowGeometry()}
      material={colorMaterial('#FFB020', { emissive: '#B85A00' })}
      castShadow={false}
      raycast={NO_RAYCAST}
      renderOrder={5}
      visible={false}
    />
  );
};

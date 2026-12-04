import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { PETS } from '../data/pets';
import { useGameStore } from '../store/useGameStore';
import { useFrameTask } from '../systems/FrameBus';
import { petRuntime } from '../systems/PetRuntime';
import { playerRuntime } from '../systems/runtime';
import { travelRuntime } from '../systems/Travel';
import { weatherRuntime } from '../systems/Weather';
import type { PetKind } from '../types/game';
import { NO_RAYCAST, getPetGeometry, getPetTailGeometry, vertexMaterial } from './AssetRegistry';

// ============================================================================
// v1.9 — Hewan peliharaan (Kucing Oren / Anjing Shiba Tropis), low-poly gabungan.
// Semua gerak lewat ref di frame task (0 setState), castShadow={false}, raycast dinonaktifkan.
// Draw call: badan (berdiri ATAU duduk) 1 + ekor 1. Posisi dibagikan via petRuntime.
// ============================================================================

// ----------------------------------------------------------------------------
// Hewan peliharaan: mengikuti pemain 2–3 petak, duduk saat pemain diam,
// berteduh di teras saat hujan deras, menunggu di teras saat pemain di dalam rumah.
// ----------------------------------------------------------------------------
const PET_SHELTER = { x: 18.15, z: 26.9 };
const PET_PORCH = { x: 18.3, z: 27.15 };

const PetModel = memo(({ kind }: { kind: PetKind }) => {
  const def = PETS[kind];
  const k = kind === 'shiba' ? 1.15 : 1;
  const geos = useMemo(
    () => ({
      stand: getPetGeometry(kind, 'stand', def.colors.main, def.colors.belly, def.colors.accent),
      sit: getPetGeometry(kind, 'sit', def.colors.main, def.colors.belly, def.colors.accent),
      tail: getPetTailGeometry(kind, def.colors.main, def.colors.belly),
    }),
    [kind, def],
  );
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const standRef = useRef<THREE.Mesh>(null);
  const sitRef = useRef<THREE.Mesh>(null);
  const tailRef = useRef<THREE.Group>(null);
  const local = useRef({ chasing: false, still: 0, walk: 0, lastX: 0, lastZ: 0 });

  useFrameTask((state, rawDt) => {
    const g = root.current;
    if (!g) return;
    const st = useGameStore.getState();
    const active = st.screen === 'PLAYING' && st.location === 'farm' && st.mode !== 'visit' && !travelRuntime.active;
    petRuntime.active = active;
    g.visible = active;
    if (!active) return;
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const pr = petRuntime;
    const p = playerRuntime.pos;
    const L = local.current;
    if (!pr.placed || Math.hypot(p.x - pr.x, p.z - pr.z) > 14) {
      // muncul di belakang pemain (sesudah adopsi / pulang dari kota)
      pr.x = p.x - Math.sin(playerRuntime.facing) * 1.6;
      pr.z = p.z - Math.cos(playerRuntime.facing) * 1.6;
      pr.facing = playerRuntime.facing;
      pr.placed = true;
      L.chasing = false;
    }
    let tx = pr.x;
    let tz = pr.z;
    let move = false;
    let speed = 2.6;
    if (weatherRuntime.heavy) {
      tx = PET_SHELTER.x;
      tz = PET_SHELTER.z;
      move = Math.hypot(tx - pr.x, tz - pr.z) > 0.08;
      speed = 3.2;
    } else if (playerRuntime.insideHouse || st.sleeping) {
      tx = PET_PORCH.x;
      tz = PET_PORCH.z;
      move = Math.hypot(tx - pr.x, tz - pr.z) > 0.08;
    } else {
      const d = Math.hypot(p.x - pr.x, p.z - pr.z);
      if (d > 3.0) L.chasing = true;
      else if (d < 2.15) L.chasing = false;
      if (L.chasing && d > 0.01) {
        tx = p.x + ((pr.x - p.x) / d) * 2.2;
        tz = p.z + ((pr.z - p.z) / d) * 2.2;
        move = true;
        // susul lebih cepat bila tertinggal jauh
        speed = Math.max(2.6, playerRuntime.speed * 1.08, d > 5 ? 5 : 0);
      }
    }
    if (move) {
      const dx = tx - pr.x;
      const dz = tz - pr.z;
      const d = Math.hypot(dx, dz);
      const step = Math.min(d, speed * dt);
      if (d > 1e-4) {
        pr.x += (dx / d) * step;
        pr.z += (dz / d) * step;
        const want = Math.atan2(dx, dz);
        let diff = want - pr.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        pr.facing += diff * Math.min(1, dt * 9);
      }
    } else if (!playerRuntime.insideHouse && !weatherRuntime.heavy) {
      // diam: perlahan menoleh ke arah pemain
      const want = Math.atan2(p.x - pr.x, p.z - pr.z);
      let diff = want - pr.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      pr.facing += diff * Math.min(1, dt * 2.5);
    }
    const movedNow = Math.hypot(pr.x - L.lastX, pr.z - L.lastZ) > 0.002;
    L.lastX = pr.x;
    L.lastZ = pr.z;
    L.still = movedNow ? 0 : L.still + dt;
    pr.idle = L.still;
    pr.sitting = L.still > 0.6;
    if (movedNow) L.walk += dt * 13;
    const happy = performance.now() < pr.happyUntil;
    const hop = happy ? Math.abs(Math.sin(t * 9)) * 0.12 : movedNow ? Math.abs(Math.sin(L.walk)) * 0.045 : 0;
    g.position.set(pr.x, 0, pr.z);
    g.rotation.y = pr.facing;
    if (body.current) {
      body.current.position.y = hop;
      body.current.rotation.x = movedNow ? Math.sin(L.walk * 2) * 0.04 : 0;
    }
    const sit = pr.sitting && !happy;
    if (standRef.current) standRef.current.visible = !sit;
    if (sitRef.current) sitRef.current.visible = sit;
    const tail = tailRef.current;
    if (tail) {
      const wagSpeed = happy ? 20 : movedNow ? 11 : sit ? 3 : 6;
      const amp = happy ? 0.75 : movedNow ? 0.45 : 0.3;
      if (kind === 'shiba') {
        tail.position.set(0, (sit ? 0.32 : 0.36) * k, (sit ? -0.24 : -0.25) * k);
        tail.rotation.set(sit ? -0.45 : 0, Math.sin(t * wagSpeed) * amp * 0.6, 0);
      } else {
        tail.position.set(0, (sit ? 0.06 : 0.33) * k, (sit ? -0.2 : -0.26) * k);
        tail.rotation.set(sit ? 1.15 : 0, Math.sin(t * wagSpeed) * amp, 0);
      }
    }
  }, 36);

  return (
    <group ref={root} name="hewan-peliharaan" visible={false}>
      <group ref={body}>
        <mesh ref={standRef} geometry={geos.stand} material={vertexMaterial(true)} castShadow={false} raycast={NO_RAYCAST} />
        <mesh ref={sitRef} geometry={geos.sit} material={vertexMaterial(true)} castShadow={false} raycast={NO_RAYCAST} visible={false} />
        <group ref={tailRef}>
          <mesh geometry={geos.tail} material={vertexMaterial(true)} castShadow={false} raycast={NO_RAYCAST} />
        </group>
      </group>
    </group>
  );
});
PetModel.displayName = 'PetModel';

/** v1.10 — hewan milik kebun teman (snapshot online): duduk santai di teras sambil mengibaskan ekor */
const GUEST_SPOT = { x: 18.35, z: 27.2 };
const VisitPet = memo(({ kind }: { kind: PetKind }) => {
  const def = PETS[kind];
  const k = kind === 'shiba' ? 1.15 : 1;
  const geos = useMemo(
    () => ({
      sit: getPetGeometry(kind, 'sit', def.colors.main, def.colors.belly, def.colors.accent),
      tail: getPetTailGeometry(kind, def.colors.main, def.colors.belly),
    }),
    [kind, def],
  );
  const root = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  useEffect(
    () => () => {
      petRuntime.guestVisible = false;
    },
    [],
  );
  useFrameTask((state) => {
    const g = root.current;
    if (!g) return;
    const st = useGameStore.getState();
    const on = st.screen === 'PLAYING' && st.mode === 'visit' && st.location === 'farm' && !travelRuntime.active;
    g.visible = on;
    petRuntime.guestVisible = on;
    if (!on) return;
    const t = state.clock.elapsedTime;
    // menoleh pelan ke arah pengunjung
    const p = playerRuntime.pos;
    g.rotation.y = Math.atan2(p.x - GUEST_SPOT.x, p.z - GUEST_SPOT.z) * 0.6;
    const tail = tailRef.current;
    if (tail) {
      if (kind === 'shiba') {
        tail.position.set(0, 0.32 * k, -0.24 * k);
        tail.rotation.set(-0.45, Math.sin(t * 5) * 0.25, 0);
      } else {
        tail.position.set(0, 0.06 * k, -0.2 * k);
        tail.rotation.set(1.15, Math.sin(t * 3) * 0.35, 0);
      }
    }
  }, 37);
  return (
    <group ref={root} position={[GUEST_SPOT.x, 0, GUEST_SPOT.z]} name="hewan-tamu" visible={false}>
      <mesh geometry={geos.sit} material={vertexMaterial(true)} castShadow={false} raycast={NO_RAYCAST} />
      <group ref={tailRef}>
        <mesh geometry={geos.tail} material={vertexMaterial(true)} castShadow={false} raycast={NO_RAYCAST} />
      </group>
    </group>
  );
});
VisitPet.displayName = 'VisitPet';

export const FarmPet = memo(() => {
  const kind = useGameStore((s) => s.progress.pet?.kind ?? null);
  const guest = useGameStore((s) => (s.mode === 'visit' ? (s.visitPet?.kind ?? null) : null));
  useEffect(() => {
    if (!kind) petRuntime.active = false;
  }, [kind]);
  return (
    <>
      {kind && <PetModel key={kind} kind={kind} />}
      {guest && <VisitPet key={`tamu_${guest}`} kind={guest} />}
    </>
  );
});
FarmPet.displayName = 'FarmPet';

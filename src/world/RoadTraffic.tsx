import { memo, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { useFrameTask } from '../systems/FrameBus';
import { lampLevel } from '../systems/KioskEnv';
import { envRuntime, playerRuntime } from '../systems/runtime';
import { weatherRuntime } from '../systems/Weather';
import type { NpcLook } from '../types/game';
import {
  CAR_LAMPS,
  CAR_WHEELS,
  CAR_WHEEL_R,
  MOTOR_LAMPS,
  MOTOR_WHEELS,
  MOTOR_WHEEL_R,
  NO_RAYCAST,
  getNpcMergedGeometry,
  getTrafficCarGeometry,
  getTrafficLampGeometry,
  getTrafficMotorGeometry,
  getTrafficWheelGeometry,
  vertexMaterial,
} from './AssetRegistry';
import { pushUmbrella } from './Umbrellas';

// ============================================================================
// v1.25 — Lalu lintas jalan per zona + warga yang sekadar melintas.
//   • Kebun Kita & Area Pak Tani : pejalan kaki + motor (TANPA mobil)
//   • Distrik Pasar Kota          : mobil + motor + pejalan kaki, dua lajur berlawanan arah
// Pool kecil (maks. 5 entitas aktif per zona), posisi ditulis langsung ke ref/instance di frame task
// (TANPA setState). Jaga jarak aman per lajur (tidak saling menembus) & berhenti bila pemain di depannya.
// ============================================================================
export type TrafficZone = 'farm' | 'district' | 'town';
type Kind = 'motor' | 'car' | 'walker';

export interface TrafficLane {
  z: number;
  /** +1 = melaju ke +X, −1 = ke −X */
  dir: 1 | -1;
  kinds: Kind[];
}
export interface TrafficConfig {
  zone: TrafficZone;
  /** muncul / hilang di luar ujung jalan */
  xMin: number;
  xMax: number;
  lanes: TrafficLane[];
  pool: Record<Kind, number>;
  /** total entitas aktif maksimum di zona ini */
  cap: number;
  looks: NpcLook[];
  /** v1.26 — laju & jeda kemunculan khusus zona (mis. motor santai & jarang di jalan tanah desa) */
  speed?: Partial<Record<Kind, [number, number]>>;
  gap?: Partial<Record<Kind, [number, number]>>;
}

/** panjang badan per jenis (untuk jarak aman) */
const LEN: Record<Kind, number> = { motor: 1.2, car: 2.0, walker: 0.5 };
const SPEED: Record<Kind, [number, number]> = { motor: [3.6, 5.2], car: [3.2, 4.4], walker: [0.95, 1.35] };
const GAP_MS: Record<Kind, [number, number]> = { motor: [2600, 6000], car: [3800, 8000], walker: [2600, 6500] };

export interface TrafficEntity {
  kind: Kind;
  slot: number;
  active: boolean;
  lane: number;
  x: number;
  z: number;
  dir: 1 | -1;
  speed: number;
  cur: number;
  roll: number;
  phase: number;
}
export interface TrafficState {
  cfg: TrafficConfig;
  ents: TrafficEntity[];
  next: Record<Kind, number>;
  /** lampu depan kendaraan menyala (sore/malam/langit gelap) — dibaca tes otomatis */
  lights: boolean;
}

/** status lalu lintas di module scope (dibaca tes otomatis lewat window.__TA.traffic) */
export const trafficRuntime: Partial<Record<TrafficZone, TrafficState>> = {};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

const makeState = (cfg: TrafficConfig): TrafficState => {
  const ents: TrafficEntity[] = [];
  (['motor', 'car', 'walker'] as Kind[]).forEach((kind) => {
    for (let i = 0; i < cfg.pool[kind]; i++) ents.push({ kind, slot: i, active: false, lane: 0, x: 0, z: 0, dir: 1, speed: 0, cur: 0, roll: 0, phase: Math.random() * 6 });
  });
  const now = performance.now();
  return { cfg, ents, next: { motor: now + 900, car: now + 1600, walker: now + 400 }, lights: false };
};

const trySpawn = (st: TrafficState, kind: Kind, now: number, heavy: boolean): void => {
  if (now < st.next[kind]) return;
  const gap = st.cfg.gap?.[kind] ?? GAP_MS[kind];
  st.next[kind] = now + rnd(gap[0], gap[1]);
  if (kind === 'walker' && heavy) return; // hujan deras: warga berteduh di rumah
  if (st.ents.filter((e) => e.active).length >= st.cfg.cap) return;
  const free = st.ents.find((e) => e.kind === kind && !e.active);
  if (!free) return;
  const lanes = st.cfg.lanes.map((l, i) => [l, i] as const).filter(([l]) => l.kinds.includes(kind));
  if (lanes.length === 0) return;
  const [lane, li] = lanes[Math.floor(Math.random() * lanes.length)];
  const x = lane.dir > 0 ? st.cfg.xMin : st.cfg.xMax;
  // pintu masuk lajur harus lega (tidak muncul menumpuk di atas kendaraan lain)
  const clear = st.ents.every((e) => !e.active || e.lane !== li || Math.abs(e.x - x) > (LEN[e.kind] + LEN[kind]) / 2 + 1.6);
  if (!clear) {
    st.next[kind] = now + 700;
    return;
  }
  free.active = true;
  free.lane = li;
  free.dir = lane.dir;
  free.x = x;
  free.z = lane.z;
  const sp = st.cfg.speed?.[kind] ?? SPEED[kind];
  free.speed = rnd(sp[0], sp[1]);
  free.cur = free.speed;
};

const tmp = new THREE.Object3D();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const lampMaterial = new THREE.MeshBasicMaterial({ color: '#FFF1A8', toneMapped: false });

export const RoadTraffic = memo(({ cfg }: { cfg: TrafficConfig }) => {
  const state = useMemo(() => {
    const s = makeState(cfg);
    trafficRuntime[cfg.zone] = s;
    return s;
  }, [cfg]);
  const bodies = useRef<Array<THREE.Mesh | null>>([]);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const wheelCount = cfg.pool.motor * MOTOR_WHEELS.length + cfg.pool.car * CAR_WHEELS.length;
  const lampCount = cfg.pool.motor * MOTOR_LAMPS.length + cfg.pool.car * CAR_LAMPS.length;
  useFrameTask((root, rawDt) => {
    const g = useGameStore.getState();
    const here = g.screen === 'PLAYING' ? g.location === cfg.zone : cfg.zone === 'farm';
    if (!here) return;
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now();
    const heavy = weatherRuntime.heavy;
    (['walker', 'motor', 'car'] as Kind[]).forEach((k) => cfg.pool[k] > 0 && trySpawn(state, k, now, heavy));
    const px = playerRuntime.pos.x;
    const pz = playerRuntime.pos.z;
    const yieldPlayer = g.screen === 'PLAYING' && !g.traveling;
    const lightsOn = lampLevel(Math.round(envRuntime.clock) % 1440) !== 'off' || weatherRuntime.dim > 0.55;
    state.lights = lightsOn;
    let wi = 0;
    let li = 0;
    const t = root.clock.elapsedTime;
    for (let i = 0; i < state.ents.length; i++) {
      const e = state.ents[i];
      const mesh = bodies.current[i];
      if (e.active && e.kind === 'walker' && heavy) e.active = false;
      if (!e.active) {
        if (mesh) mesh.visible = false;
        continue;
      }
      // jarak aman dengan entitas di depan pada lajur yang sama (tidak saling menembus)
      let desired = e.speed;
      for (const o of state.ents) {
        if (o === e || !o.active || o.lane !== e.lane) continue;
        const gap = (o.x - e.x) * e.dir;
        if (gap <= 0) continue;
        const len = (LEN[e.kind] + LEN[o.kind]) / 2;
        const minGap = len + 0.25;
        const safe = len + (e.kind === 'walker' ? 0.7 : 1.6);
        if (gap < safe) desired = Math.min(desired, Math.max(0, o.cur * ((gap - minGap) / (safe - minGap))));
      }
      // berhenti bila pemain berdiri di lajur tepat di depannya
      if (yieldPlayer && Math.abs(pz - e.z) < 0.75) {
        const ahead = (px - e.x) * e.dir;
        if (ahead > 0 && ahead < LEN[e.kind] / 2 + 1.5) desired = 0;
      }
      e.cur += (desired - e.cur) * Math.min(1, dt * (desired < e.cur ? 7 : 2.2));
      e.x += e.dir * e.cur * dt;
      if (e.x < cfg.xMin - 0.5 || e.x > cfg.xMax + 0.5) {
        e.active = false;
        if (mesh) mesh.visible = false;
        continue;
      }
      if (!mesh) continue;
      mesh.visible = true;
      if (e.kind === 'walker') {
        const moving = e.cur > 0.05;
        if (moving) e.phase += dt * 9 * (e.cur / 1.2);
        const sw = moving ? Math.sin(e.phase) : 0;
        const face = e.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        mesh.position.set(e.x, moving ? Math.abs(sw) * 0.05 : Math.sin(t * 1.7 + i) * 0.01, e.z);
        mesh.rotation.set(0, face, sw * 0.09);
        pushUmbrella(e.x, mesh.position.y, e.z, face, 0.9, sw);
        continue;
      }
      // kendaraan: bodi sedikit bergetar halus, roda berguling sesuai kecepatan
      const heading = e.dir > 0 ? 0 : Math.PI;
      const bob = Math.sin(t * 18 + i) * 0.006 * Math.min(1, e.cur);
      mesh.position.set(e.x, bob, e.z);
      mesh.rotation.set(0, heading, e.kind === 'motor' ? Math.sin(t * 2 + i) * 0.015 : 0);
      const r = e.kind === 'motor' ? MOTOR_WHEEL_R : CAR_WHEEL_R;
      e.roll += (e.cur * dt) / r;
      const pts = e.kind === 'motor' ? MOTOR_WHEELS : CAR_WHEELS;
      const wm = wheels.current;
      if (wm) {
        for (const [lx, ly, lz] of pts) {
          tmp.position.set(e.x + lx * e.dir, ly + bob, e.z + lz * e.dir);
          tmp.rotation.set(0, heading, -e.roll);
          tmp.scale.set(r, r, 1);
          tmp.updateMatrix();
          wm.setMatrixAt(wi++, tmp.matrix);
        }
      }
      const lm = lamps.current;
      if (lm && lightsOn) {
        for (const [lx, ly, lz] of e.kind === 'motor' ? MOTOR_LAMPS : CAR_LAMPS) {
          tmp.position.set(e.x + (lx + 0.03) * e.dir, ly + bob, e.z + lz * e.dir);
          tmp.rotation.set(0, 0, 0);
          tmp.scale.setScalar(1);
          tmp.updateMatrix();
          lm.setMatrixAt(li++, tmp.matrix);
        }
      }
    }
    const wm = wheels.current;
    if (wm) {
      for (let k = wi; k < wheelCount; k++) wm.setMatrixAt(k, HIDE);
      wm.instanceMatrix.needsUpdate = true;
      wm.visible = wi > 0;
    }
    const lm = lamps.current;
    if (lm) {
      for (let k = li; k < lampCount; k++) lm.setMatrixAt(k, HIDE);
      lm.instanceMatrix.needsUpdate = true;
      lm.visible = li > 0;
    }
  }, 5);
  const mat = vertexMaterial(false);
  return (
    <group name={`lalu-lintas-${cfg.zone}`}>
      {state.ents.map((e, i) => (
        <mesh
          key={`${e.kind}-${e.slot}`}
          ref={(m) => {
            bodies.current[i] = m;
          }}
          name={`lalu-lintas-${e.kind}`}
          geometry={e.kind === 'motor' ? getTrafficMotorGeometry(e.slot) : e.kind === 'car' ? getTrafficCarGeometry(e.slot) : getNpcMergedGeometry(cfg.looks[e.slot % cfg.looks.length])}
          material={mat}
          scale={e.kind === 'walker' ? 0.9 : 1}
          visible={false}
          raycast={NO_RAYCAST}
        />
      ))}
      {wheelCount > 0 && (
        <instancedMesh ref={wheels} name="lalu-lintas-roda" args={[getTrafficWheelGeometry(), mat, wheelCount]} frustumCulled={false} raycast={NO_RAYCAST} visible={false} />
      )}
      {lampCount > 0 && (
        <instancedMesh ref={lamps} name="lalu-lintas-lampu" args={[getTrafficLampGeometry(), lampMaterial, lampCount]} frustumCulled={false} raycast={NO_RAYCAST} visible={false} />
      )}
    </group>
  );
});
RoadTraffic.displayName = 'RoadTraffic';

// ----------------------------------------------------------------------------
// Konfigurasi per zona (koordinat jalan = tekstur jalan di SceneEnvironment / TownScene / PakTaniDistrictScene)
// ----------------------------------------------------------------------------
const L = (look: Omit<NpcLook, 'hatColor'> & { hatColor?: string }): NpcLook => ({ hatColor: '#FFFFFF', ...look });

/** Kebun Kita — jalan desa z 35–40,45: tepi utara = antrean & jalur pembeli (z 36,6 / 37,7), 2 lajur motor, trotoar tanah selatan */
export const FARM_ROAD = { minZ: 35, maxZ: 40.45 };
export const FARM_TRAFFIC: TrafficConfig = {
  zone: 'farm',
  xMin: -8,
  xMax: 48,
  lanes: [
    { z: 38.3, dir: 1, kinds: ['motor'] },
    { z: 39.2, dir: -1, kinds: ['motor'] },
    { z: 39.7, dir: 1, kinds: ['walker'] },
    { z: 40.25, dir: -1, kinds: ['walker'] },
  ],
  pool: { motor: 2, car: 0, walker: 3 },
  cap: 5,
  // v1.26: jalan tanah desa — hanya motor, sesekali (tidak rapat) & santai di lajur kiri/kanan
  speed: { motor: [2.6, 3.4] },
  gap: { motor: [7000, 14000] },
  looks: [
    L({ shirt: '#F4A261', pants: '#3D405B', skin: '#C68642', hair: '#3B2416', hat: 'straw', hatColor: '#E9C46A', gender: 'male', hairStyle: 'short' }),
    L({ shirt: '#90BE6D', pants: '#264653', skin: '#E0A87E', hair: '#2B1B10', hat: 'scarf', hatColor: '#F4A6B8', gender: 'female', hairStyle: 'ponytail' }),
    L({ shirt: '#FF6B9A', pants: '#3D405B', skin: '#F1C27D', hair: '#5A3825', hat: 'none', gender: 'female', hairStyle: 'ponytail' }),
  ],
};

/** Area Pak Tani — jalan desa z 26,9–30,1 (diperpanjang ke ujung timur): 2 lajur motor + pejalan kaki di kedua tepi */
export const DISTRICT_ROAD = { minZ: 26.9, maxZ: 30.1 };
export const DISTRICT_TRAFFIC: TrafficConfig = {
  zone: 'district',
  xMin: -11,
  xMax: 47,
  lanes: [
    { z: 27.3, dir: -1, kinds: ['walker'] },
    { z: 28.0, dir: 1, kinds: ['motor'] },
    { z: 29.0, dir: -1, kinds: ['motor'] },
    { z: 29.7, dir: 1, kinds: ['walker'] },
  ],
  pool: { motor: 2, car: 0, walker: 3 },
  cap: 5,
  // v1.26: jalan tanah desa — hanya motor, sesekali (tidak rapat) & santai di lajur kiri/kanan
  speed: { motor: [2.6, 3.4] },
  gap: { motor: [7000, 14000] },
  looks: [
    L({ shirt: '#6A4C93', pants: '#2B2D42', skin: '#8D5524', hair: '#111111', hat: 'peci', hatColor: '#1C1C1C', gender: 'male', hairStyle: 'short' }),
    L({ shirt: '#E9C46A', pants: '#5E503F', skin: '#E0A87E', hair: '#2B1B10', hat: 'scarf', hatColor: '#A8DADC', gender: 'female', hairStyle: 'ponytail' }),
    L({ shirt: '#2EC4B6', pants: '#264653', skin: '#C68642', hair: '#3B2416', hat: 'cap', hatColor: '#E76F51', gender: 'male', hairStyle: 'short' }),
  ],
};

/** Distrik Pasar Kota — jalan aspal z 23,85–27,45: lajur barat (z 24,75) & timur (z 26,55) + marka; pejalan kaki di trotoar utara */
export const TOWN_ROAD = { minZ: 23.85, maxZ: 27.45 };
export const TOWN_TRAFFIC: TrafficConfig = {
  zone: 'town',
  xMin: -7,
  xMax: 47,
  lanes: [
    { z: 22.5, dir: 1, kinds: ['walker'] },
    { z: 23.0, dir: -1, kinds: ['walker'] },
    // lajur kiri (lalu lintas Indonesia): arah timur di sisi utara, arah barat di sisi selatan
    { z: 24.75, dir: 1, kinds: ['car', 'motor'] },
    { z: 26.55, dir: -1, kinds: ['car', 'motor'] },
  ],
  pool: { motor: 2, car: 2, walker: 3 },
  cap: 5,
  looks: [
    L({ shirt: '#577590', pants: '#3D405B', skin: '#F2C9A0', hair: '#7B4B2A', hat: 'none', gender: 'female', hairStyle: 'bob' }),
    L({ shirt: '#E76F51', pants: '#264653', skin: '#8D5524', hair: '#111111', hat: 'cap', hatColor: '#264653', gender: 'male', hairStyle: 'short' }),
    L({ shirt: '#CDB4DB', pants: '#3D405B', skin: '#C68642', hair: '#2B1B10', hat: 'scarf', hatColor: '#2A9D8F', gender: 'female', hairStyle: 'ponytail' }),
  ],
};

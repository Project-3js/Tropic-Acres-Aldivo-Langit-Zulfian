import {
  CROPS,
  CROP_ORDER,
  FENCE_LEVELS,
  WELL_RECT,
  WORKER_HOME_SPOTS,
  WORKER_KIOSK_APPROACH,
  WORKER_SELLER_REST,
  WORKER_SHELTER_SPOTS,
  cellIndex,
  cellX,
  cellZ,
  isInsideFence,
  isKioskHours,
} from '../data/catalog';
import { useGameStore, type GameStore } from '../store/useGameStore';
import type { CropId, WorkerRole } from '../types/game';
import { cropProgress } from './CropMath';
import { gridOccupancy } from './GridOccupancy';
import { workerRuntime, type WorkerIcon, type WorkerRt } from './WorkerRuntime';

// ============================================================================
// Otak pekerja kebun permanen — interval 250 ms (BUKAN useFrame), jadi aman memanggil aksi store.
// Semua jeda memakai akumulator detik di workerRuntime (dikurangi delta tiap frame), bukan jam.
//   Budi (planter): tanam benih inventori ke petak kosong, ±2,7 dtk/petak — TETAP bekerja saat
//                   gerimis & hujan (berpayung). Hanya berteduh saat hujan deras.
//   Siti (waterer): siram tanaman kering, ±2 dtk/tanaman. Saat gerimis/hujan kebun sudah tersiram
//                   otomatis → ia berpatroli santai di dekat sumur & langsung menyiram lagi saat cerah.
//   Joko (seller) : jaga kios 06:00–18:59 (juga saat gerimis/hujan), membuka kios tiap pagi bila ada
//                   stok, melayani 1 pelanggan tiap ±2,5 dtk. Hanya berteduh saat hujan deras.
// Target sementara di-reset saat hari berganti, cuaca berubah, atau pemain pindah peta.
// ============================================================================
const PLANT_GAP_S = 2.7;
const WATER_GAP_S = 2.0;
const SERVE_GAP_S = 2.5;
const WORK_S = 0.85;
/** perkiraan waktu jalan + kerja; jeda antaraksi = GAP − ini */
const TRAVEL_BUDGET_S = 1.4;
const REST_RECHECK_S = 1.5;

/** Kebun sendiri sedang tampil → pekerja berjalan. (Sama persis dengan syarat tampil di FarmWorkers.) */
export const workersVisible = (s: Pick<GameStore, 'screen' | 'location' | 'mode' | 'traveling' | 'sleeping'>): boolean =>
  s.screen === 'PLAYING' && s.location === 'farm' && s.mode !== 'visit' && !s.traveling && !s.sleeping;

const pickSeed = (s: GameStore): CropId | null => {
  const pref = s.progress.workerSeedPref;
  if (pref !== 'auto') return s.progress.seeds[pref] > 0 ? pref : null;
  const owned = CROP_ORDER.filter((c) => s.progress.seeds[c] > 0);
  if (owned.length === 0) return null;
  // Otomatis: prioritaskan tren pasar hari ini/besok, lalu benih yang paling banyak
  const trend = owned.filter((c) => s.progress.marketTrend.today.includes(c) || s.progress.marketTrend.tomorrow.includes(c));
  const pool = trend.length > 0 ? trend : owned;
  return pool.reduce((a, b) => (s.progress.seeds[b] > s.progress.seeds[a] ? b : a));
};

const nearest = (w: WorkerRt, cells: number[]): number => {
  let best = -1;
  let bd = Infinity;
  for (const c of cells) {
    const d = Math.hypot(cellX(c) + 0.5 - w.x, cellZ(c) + 0.5 - w.z);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
};

const NEIGHBORS: Array<[number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];
const teleport = (w: WorkerRt, x: number, z: number): void => {
  w.x = x;
  w.z = z;
  w.path = [];
  w.arrived = true;
};
/** Berjalan ke (x, z). Kebun tidak tampil (pemain pergi/tidur) → langsung pindah. */
const goTo = (w: WorkerRt, x: number, z: number, visible: boolean, via?: { x: number; z: number }): void => {
  if (!visible || gridOccupancy.mode !== 'farm') {
    teleport(w, x, z);
    return;
  }
  const sx = Math.floor(w.x);
  const sz = Math.floor(w.z);
  const gx = via ?? { x, z };
  const tx = Math.floor(gx.x);
  const tz = Math.floor(gx.z);
  let path = sx === tx && sz === tz ? [] : gridOccupancy.findPath(sx, sz, tx, tz);
  // sel tujuan terblokir (mis. balik kios) → dekati lewat sel tetangga yang bisa dilalui
  for (let i = 0; !path && i < NEIGHBORS.length; i++) path = gridOccupancy.findPath(sx, sz, tx + NEIGHBORS[i][0], tz + NEIGHBORS[i][1]);
  if (!path) {
    if (Math.hypot(w.x - x, w.z - z) < 2.5) {
      w.path = [{ x, z }];
      w.arrived = false;
    } else teleport(w, x, z);
    return;
  }
  w.path = path.map((p) => ({ x: p.x, z: p.z }));
  if (via) w.path.push({ x, z });
  else if (w.path.length > 0) {
    const last = w.path[w.path.length - 1];
    last.x = x;
    last.z = z;
  } else w.path.push({ x, z });
  w.arrived = false;
};

const setStatus = (w: WorkerRt, status: string, icon: WorkerIcon) => {
  w.status = status;
  w.icon = icon;
};

const rest = (w: WorkerRt, role: WorkerRole, status: string, icon: WorkerIcon, visible: boolean) => {
  setStatus(w, status, icon);
  w.targetCell = -1;
  if (w.activity !== 'rest') {
    const home = WORKER_HOME_SPOTS[role];
    if (Math.hypot(w.x - home.x, w.z - home.z) > 0.6) goTo(w, home.x, home.z, visible);
    w.activity = 'rest';
  }
  w.cooldown = REST_RECHECK_S;
};

const targetValid = (s: GameStore, role: WorkerRole, cell: number, now: number): boolean => {
  const o = s.farm.gridObjects.find((g) => cellIndex(g.x, g.z) === cell);
  if (!o || o.type !== 'soil') return false;
  if (role === 'planter') return !o.crop && s.plantGesture?.cell !== cell && s.seedTargetCell !== cell;
  return !!o.crop && !o.crop.isWatered && cropProgress(o.crop, now) < 1;
};

const WELL_X = (WELL_RECT.minX + WELL_RECT.maxX + 1) / 2;
const WELL_Z = (WELL_RECT.minZ + WELL_RECT.maxZ + 1) / 2;
/** Titik patroli santai Siti di sekitar sumur (hanya sel yang bisa dilalui) */
const patrolPoint = (w: WorkerRt): { x: number; z: number } | null => {
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.8 + Math.random() * 1.6;
    const cx = Math.floor(WELL_X + Math.cos(a) * r);
    const cz = Math.floor(WELL_Z + Math.sin(a) * r);
    if (!gridOccupancy.walkable(cx, cz)) continue;
    if (Math.hypot(cx + 0.5 - w.x, cz + 0.5 - w.z) < 0.8) continue;
    return { x: cx + 0.5, z: cz + 0.5 };
  }
  return null;
};

const fieldTick = (s: GameStore, role: 'planter' | 'waterer', w: WorkerRt, now: number, visible: boolean): void => {
  const weather = s.progress.weather.current;
  // HANYA hujan deras yang membuat pekerja berhenti & berteduh di teras rumah
  if (weather === 'hujan_deras') {
    if (w.activity !== 'shelter') {
      const spot = WORKER_SHELTER_SPOTS[role === 'planter' ? 0 : 1];
      goTo(w, spot.x, spot.z, visible);
      w.activity = 'shelter';
      w.targetCell = -1;
    }
    w.idleFacing = Math.PI * 0.1;
    setStatus(w, '⛈️ Berteduh (Hujan Deras)', 'storm');
    return;
  }
  // Gerimis / hujan: kebun tersiram otomatis → Siti berpatroli santai di dekat sumur (Budi tetap menanam)
  if (role === 'waterer' && (weather === 'gerimis' || weather === 'hujan')) {
    setStatus(w, '☔ Istirahat (Hujan otomatis menyiram kebun)', 'rain');
    w.targetCell = -1;
    if (w.activity !== 'patrol') {
      w.activity = 'patrol';
      w.cooldown = 0;
    }
    if (w.path.length > 0 || w.cooldown > 0) return;
    const p = patrolPoint(w);
    if (p) goTo(w, p.x, p.z, visible);
    w.idleFacing = Number.NaN;
    w.cooldown = 2.5 + Math.random() * 2.5;
    return;
  }
  if (w.activity === 'walk') {
    if (!targetValid(s, role, w.targetCell, now)) {
      w.activity = 'idle';
      w.path = [];
      w.cooldown = 0.2;
    } else if (w.arrived) {
      w.activity = 'work';
      w.workLeft = WORK_S;
      w.animLeft = WORK_S;
    }
    return;
  }
  if (w.activity === 'work') {
    if (w.workLeft > 0) return;
    const ok = role === 'planter' ? w.cropId !== null && s.workerPlant(w.targetCell, w.cropId) : s.workerWater(w.targetCell);
    if (ok) w.sinceAct = 0;
    w.activity = 'idle';
    w.cooldown = Math.max(0.25, (role === 'planter' ? PLANT_GAP_S : WATER_GAP_S) - TRAVEL_BUDGET_S);
    return;
  }
  if (w.cooldown > 0) return;
  w.idleFacing = Number.NaN;
  const bounds = FENCE_LEVELS[s.farm.fenceLevel].bounds;
  if (role === 'planter') {
    const seed = pickSeed(s);
    if (!seed) {
      rest(w, role, '⏸️ Menunggu stok benih (habis)', 'seed', visible);
      return;
    }
    const cells = s.farm.gridObjects
      .filter((o) => o.type === 'soil' && !o.crop && isInsideFence(bounds, o.x, o.z))
      .map((o) => cellIndex(o.x, o.z))
      .filter((c) => targetValid(s, role, c, now));
    const cell = nearest(w, cells);
    if (cell < 0) {
      rest(w, role, '⏸️ Tidak ada petak kosong (panen dulu / tambah petak)', 'full', visible);
      return;
    }
    goTo(w, cellX(cell) + 0.5, cellZ(cell) + 0.5, visible);
    w.targetCell = cell;
    w.cropId = seed;
    w.activity = 'walk';
    setStatus(w, `🌱 Sedang menanam ${CROPS[seed].name}`, 'none');
    return;
  }
  const dry = s.farm.gridObjects
    .filter((o) => o.crop && !o.crop.isWatered && cropProgress(o.crop, now) < 1)
    .map((o) => cellIndex(o.x, o.z));
  const cell = nearest(w, dry);
  if (cell < 0) {
    rest(w, role, '✅ Semua tanaman sudah basah', 'zzz', visible);
    return;
  }
  goTo(w, cellX(cell) + 0.5, cellZ(cell) + 0.5, visible);
  w.targetCell = cell;
  w.activity = 'walk';
  setStatus(w, '💧 Sedang menyiram', 'none');
};

const sellerTick = (s: GameStore, w: WorkerRt, visible: boolean): void => {
  const heavy = s.progress.weather.current === 'hujan_deras';
  const hours = isKioskHours(s.clockMinutes);
  // gerimis & hujan biasa: Joko TETAP berjaga (di bawah tenda kios)
  const onDuty = hours && !heavy;
  const kiosk = WORKER_HOME_SPOTS.seller;
  const spot = onDuty ? kiosk : heavy ? WORKER_SHELTER_SPOTS[2] : WORKER_SELLER_REST;
  if (w.activity === 'walk') {
    if (!w.arrived) return;
    w.activity = 'idle';
  }
  if (Math.hypot(w.x - spot.x, w.z - spot.z) > 0.35) {
    const fromKiosk = Math.hypot(w.x - kiosk.x, w.z - kiosk.z) < 0.5;
    if (fromKiosk && !onDuty) {
      // keluar dari balik kios dulu
      w.path = [{ x: WORKER_KIOSK_APPROACH.x, z: WORKER_KIOSK_APPROACH.z }];
      w.arrived = false;
      if (!visible) teleport(w, spot.x, spot.z);
    } else goTo(w, spot.x, spot.z, visible, onDuty ? WORKER_KIOSK_APPROACH : undefined);
    w.activity = 'walk';
    w.idleFacing = Number.NaN;
    if (onDuty) setStatus(w, '🚶 Berangkat menjaga Kios', 'none');
    else if (heavy) setStatus(w, '⛈️ Berteduh (Hujan Deras)', 'none');
    else setStatus(w, '🌙 Kios tutup (Buka 06:00)', 'none');
    return;
  }
  w.idleFacing = onDuty ? 0 : Math.PI * 0.15; // di kios: menghadap jalan & antrean pelanggan
  if (heavy) {
    setStatus(w, '⛈️ Berteduh (Hujan Deras)', 'storm');
    return;
  }
  if (!hours) {
    setStatus(w, '🌙 Kios tutup (Buka 06:00)', 'moon');
    return;
  }
  const stock = CROP_ORDER.some((c) => s.progress.harvest[c] > 0);
  if (!stock) {
    setStatus(w, '⏸️ Menunggu stok panen', 'stock');
    return;
  }
  // Pastikan kios BUKA selama jam operasional (tiap pagi 06:00 kios mulai tertutup),
  // kecuali pemain sendiri yang menutupnya hari ini.
  if (!s.progress.kioskOpen && workerRuntime.sellerHoldDay !== s.progress.dayCount) s.workerOpenKiosk();
  if (!useGameStore.getState().progress.kioskOpen) {
    setStatus(w, '⏸️ Kios ditutup pemilik hari ini', 'pause');
    return;
  }
  if (w.cooldown > 0) return;
  if (useGameStore.getState().workerServe()) {
    w.sinceAct = 0;
    w.cooldown = SERVE_GAP_S;
    w.animLeft = 0.7;
    setStatus(w, '🛒 Melayani pelanggan di Kios', 'none');
  } else {
    w.cooldown = 0.5;
    setStatus(w, '🛒 Menunggu pelanggan di Kios', 'none');
  }
};

const ROLES: WorkerRole[] = ['planter', 'waterer', 'seller'];

export const workerBrainTick = (): void => {
  const s = useGameStore.getState();
  if (s.screen !== 'PLAYING') return;
  const now = Date.now(); // hanya untuk progres tumbuh tanaman (sama dengan pemain), bukan jeda pekerja
  const visible = workersVisible(s);
  // Hari berganti (tidur / 06:00), cuaca berubah, atau pindah peta → lupakan target sementara
  const rt = workerRuntime;
  const day = s.progress.dayCount;
  const weather = s.progress.weather.current;
  if (rt.lastDay !== day || rt.lastWeather !== weather || rt.lastLocation !== s.location) {
    if (rt.lastDay !== -1) rt.resetTargets();
    rt.lastDay = day;
    rt.lastWeather = weather;
    rt.lastLocation = s.location;
  }
  for (const role of ROLES) {
    const st = s.progress.workers[role];
    if (!st.hired) continue;
    const w = rt[role];
    if (!w.placed) rt.place(role, WORKER_HOME_SPOTS[role].x, WORKER_HOME_SPOTS[role].z);
    // Kebun tidak tampil → sisa jalur diselesaikan seketika agar pekerja tidak "macet"
    if (!visible && w.path.length > 0) {
      const last = w.path[w.path.length - 1];
      teleport(w, last.x, last.z);
    }
    if (!st.active) {
      w.path = [];
      w.activity = 'rest';
      setStatus(w, '⏸️ Diistirahatkan olehmu', 'pause');
      continue;
    }
    if (s.tutorial.active) {
      w.path = [];
      w.activity = 'idle';
      setStatus(w, '⏸️ Menunggu tutorialmu selesai', 'tutorial');
      continue;
    }
    if (role === 'seller') sellerTick(useGameStore.getState(), w, visible);
    else fieldTick(useGameStore.getState(), role, w, now, visible);
  }
};

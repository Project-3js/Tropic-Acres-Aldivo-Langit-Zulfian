import {
  BED_WORLD,
  CROPS,
  FARM_MOTOR,
  FENCE_LEVELS,
  INTERACT_RADIUS,
  KIOSK_RECT,
  OBSTACLES,
  RESEARCH_BOARD_CELL,
  TOWN_MOTOR,
  TOWN_SHOPS,
  DISTRICT_MOTOR,
  DISTRICT_PAKTANI,
  DISTRICT_BOARD,
  TOWN_SHOP_FRONT_Z,
  WELL_RECT,
  CROP_ORDER,
  COOP_RECT,
  basketCapacity,
  cellIndex,
  inMap,
  isInsideFence,
  isKioskHours,
} from '../data/catalog';
import type { FarmData, GameLocation, GameMode, Interaction, InteractionKind, InteractionScope, NpcState, PlayerProgress, Screen } from '../types/game';
import { cropProgress } from './CropMath';
import { objectMapOf, rectDistance } from './FarmIndex';
import { petRuntime } from './PetRuntime';
import { playerRuntime } from './runtime';
import { getActiveObstacles } from './Wilderness';

export interface InteractionContext {
  screen: Screen;
  mode: GameMode;
  sleeping: boolean;
  traveling: boolean;
  location: GameLocation;
  clockMinutes: number;
  farm: FarmData;
  visitFarm: FarmData | null;
  progress: PlayerProgress;
  npcs: NpcState[];
  /** v1.18 — tutorial utama berjalan (Joko belum ikut jaga) */
  tutorial?: { active: boolean; step?: string };
}

type Candidate = Omit<Interaction, 'scope' | 'key'>;

const make = (kind: InteractionKind, label: string, enabled: boolean, x: number, z: number, cell: number, cost?: number): Candidate => ({
  kind,
  label,
  enabled,
  x,
  z,
  cell,
  cost,
});

/** Label, ikon, mode tombol, dan eksekusi semuanya membaca objek ini; kunci memuat peta asalnya */
const finalize = (c: Candidate | null, scope: InteractionScope): Interaction | null =>
  c ? { ...c, scope, key: `${scope}:${c.kind}:${c.cell}:${c.label}:${c.enabled ? 1 : 0}` } : null;

/** Distrik Pasar Kota: motor pulang, toko benih, bengkel, dan toko suasana */
const resolveTown = (px: number, pz: number): Candidate | null => {
  const R = INTERACT_RADIUS;
  const cands: Array<{ d: number; it: Candidate }> = [];
  const dMotor = Math.hypot(px - TOWN_MOTOR.x, pz - TOWN_MOTOR.z);
  // Motor di kota membuka pilihan tujuan (Kebun / Distrik Pertanian), bukan langsung pulang
  if (dMotor <= R + 0.2) cands.push({ d: dMotor, it: make('ride_home', 'Naik Motor', true, TOWN_MOTOR.x, TOWN_MOTOR.z, -30) });
  TOWN_SHOPS.forEach((shop, i) => {
    const d = rectDistance({ minX: shop.minX, maxX: shop.maxX, minZ: TOWN_SHOP_FRONT_Z, maxZ: TOWN_SHOP_FRONT_Z }, px, pz);
    if (d > R) return;
    const cx = (shop.minX + shop.maxX + 1) / 2;
    const cz = TOWN_SHOP_FRONT_Z + 1.4;
    if (shop.kind === 'seed') cands.push({ d, it: make('seed_shop', 'Toko Benih', true, cx, cz, -10) });
    else if (shop.kind === 'upgrade') cands.push({ d, it: make('upgrade_shop', 'Bengkel & Latihan', true, cx, cz, -11) });
    else cands.push({ d: d + 0.05, it: make('town_chat', 'Ngobrol', true, cx, cz, -20 - i) });
  });
  if (cands.length === 0) return null;
  cands.sort((a, b) => a.d - b.d);
  return cands[0].it;
};

/** Distrik Pertanian Pak Tani: motor pulang, Pak Tani, papan rekrutmen */
const resolveDistrict = (px: number, pz: number): Candidate | null => {
  const R = INTERACT_RADIUS;
  const cands: Array<{ d: number; it: Candidate }> = [];
  const dMotor = Math.hypot(px - DISTRICT_MOTOR.x, pz - DISTRICT_MOTOR.z);
  if (dMotor <= R + 0.2) cands.push({ d: dMotor, it: make('ride_home', 'Naik Motor', true, DISTRICT_MOTOR.x, DISTRICT_MOTOR.z, -30) });
  const dPak = Math.hypot(px - DISTRICT_PAKTANI.x, pz - DISTRICT_PAKTANI.z);
  if (dPak <= R + 0.3) cands.push({ d: dPak, it: make('talk_paktani', 'Bicara dengan Pak Tani', true, DISTRICT_PAKTANI.x, DISTRICT_PAKTANI.z, -40) });
  const dBoard = Math.hypot(px - (DISTRICT_BOARD.x + 2.2), pz - (DISTRICT_BOARD.z + 0.6));
  if (dBoard <= R + 0.9) cands.push({ d: dBoard + 0.1, it: make('talk_paktani', 'Rekrut Pekerja', true, DISTRICT_BOARD.x, DISTRICT_BOARD.z, -41) });
  if (cands.length === 0) return null;
  cands.sort((a, b) => a.d - b.d);
  return cands[0].it;
};

/**
 * resolveNearbyAction — penentu Tombol Aksi Kontekstual yang deterministik.
 * 1) Cek peta aktif DULU: di kota hanya toko & motor pulang; di kebun hanya objek kebun.
 * 2) Hitung ulang dari nol tiap panggilan; tidak ada target valid dalam radius → null (tombol netral).
 * Dipanggil dari interval (bukan useFrame) agar update React tetap di luar render loop.
 */
export const resolveInteraction = (ctx: InteractionContext): Interaction | null => {
  if (ctx.screen !== 'PLAYING' || ctx.sleeping || ctx.traveling || ctx.mode === 'decor') return null;
  const px = playerRuntime.pos.x;
  const pz = playerRuntime.pos.z;
  if (ctx.location === 'town') return finalize(resolveTown(px, pz), 'town');
  if (ctx.location === 'district') return finalize(resolveDistrict(px, pz), 'district');
  const isVisit = ctx.mode === 'visit';
  return finalize(resolveFarm(ctx, px, pz), isVisit ? 'visit' : 'farm');
};
export const resolveNearbyAction = resolveInteraction;

/** Hanya objek milik kebun (petak, sumur, rumah/kasur, papan perluas, kios, motor berangkat, rintangan) */
const resolveFarm = (ctx: InteractionContext, px: number, pz: number): Candidate | null => {
  const farm = ctx.mode === 'visit' ? ctx.visitFarm : ctx.farm;
  if (!farm) return null;
  const isVisit = ctx.mode === 'visit';
  const R = INTERACT_RADIUS;

  // Di dalam rumah: hanya kasur (v1.15 — masuk/keluar rumah cukup berjalan lewat pintu, tanpa tombol)
  if (playerRuntime.insideHouse) {
    const dBed = Math.hypot(px - BED_WORLD.x, pz - BED_WORLD.z);
    if (dBed <= R) {
      return isVisit
        ? make('sleep', 'Kasur Tetangga', false, BED_WORLD.x, BED_WORLD.z, -2)
        : make('sleep', 'Tidur', true, BED_WORLD.x, BED_WORLD.z, -2);
    }
    return null;
  }

  // Tier 0: bangunan & titik penting
  const tier0: Array<{ d: number; it: Candidate }> = [];

  if (!isVisit) {
    const dWell = rectDistance(WELL_RECT, px, pz);
    if (dWell <= R) {
      // Air penuh → tombol NONAKTIF ("Air Penuh · Siap siram"); aktif lagi begitu air terpakai
      const full = ctx.progress.water >= ctx.progress.waterMax;
      tier0.push({ d: dWell, it: make('fetch_water', full ? 'Air Penuh' : 'Ambil Air', !full, 22, 23, -5) });
    }
    const dMotor = Math.hypot(px - FARM_MOTOR.x, pz - FARM_MOTOR.z);
    if (dMotor <= R + 0.2) tier0.push({ d: dMotor, it: make('ride_motor', 'Naik Motor', true, FARM_MOTOR.x, FARM_MOTOR.z, -8) });
    const dKiosk = rectDistance(KIOSK_RECT, px, pz);
    if (dKiosk <= R) {
      // v1.18 — satu tombol "Jaga Kios" (atau "Bantu Jaga" bila Joko aktif) membuka Mode Etalase Kios.
      // Label = "<judul> · <sub-teks>" (sub-teks: jumlah pelanggan antre / status kios)
      const night = !isKioskHours(ctx.clockMinutes);
      const open = ctx.progress.kioskOpen && !night;
      const waiting = ctx.npcs.filter((n) => n.phase === 'WAITING').length;
      const seller = ctx.progress.workers.seller;
      const title = seller.hired && seller.active && !ctx.tutorial?.active ? 'Bantu Jaga' : 'Jaga Kios';
      const sub = waiting > 0 ? `${waiting} pelanggan menunggu` : night ? 'Tutup · buka 06:00' : open ? 'Menunggu pelanggan' : 'Kios tutup';
      tier0.push({ d: dKiosk, it: make('kiosk_counter', `${title} · ${sub}`, true, 23.5, 35, -6) });
    }
    // v1.9: Kandang Ayam — ambil telur
    if (farm.coopBuilt) {
      const dCoop = rectDistance(COOP_RECT, px, pz);
      const eggs = ctx.progress.coop.eggs;
      const ccx = (COOP_RECT.minX + COOP_RECT.maxX + 1) / 2;
      const ccz = COOP_RECT.maxZ + 1;
      if (eggs > 0 && dCoop <= R) {
        const total = CROP_ORDER.reduce((a, c) => a + ctx.progress.harvest[c], 0) + ctx.progress.eggs;
        const full = total >= basketCapacity(ctx.progress.level, ctx.farm.houseTier);
        tier0.push({ d: dCoop, it: full ? make('eggs', 'Keranjang Penuh', false, ccx, ccz, -13) : make('eggs', `Ambil Telur (${eggs})`, true, ccx, ccz, -13) });
      } else if (dCoop <= 0.75) {
        tier0.push({ d: dCoop + 0.3, it: make('eggs', 'Telur muncul tiap pagi', false, ccx, ccz, -13) });
      }
    }
    const [rx, rz] = RESEARCH_BOARD_CELL;
    const dBoard = rectDistance({ minX: rx, maxX: rx, minZ: rz, maxZ: rz }, px, pz);
    if (dBoard <= R - 0.3) tier0.push({ d: dBoard + 0.2, it: make('research_board', 'Riset Pasar', true, rx + 0.5, rz + 0.5, -12) });
    // v1.15: papan "Perluas Lahan" hanya penunjuk — perluasan pagar kini di Mode Dekor → tab Kebun & Air
  }
  if (tier0.length > 0) {
    tier0.sort((a, b) => a.d - b.d);
    return tier0[0].it;
  }

  // Tier 1: petak tanah & rintangan
  const now = Date.now();
  // v1.8: keranjang berkapasitas → tombol Panen nonaktif (label jelas) saat penuh
  const basketFull =
    !isVisit && CROP_ORDER.reduce((a, c) => a + ctx.progress.harvest[c], 0) + ctx.progress.eggs >= basketCapacity(ctx.progress.level, ctx.farm.houseTier);
  const objMap = objectMapOf(farm.gridObjects);
  const obstacles = isVisit ? null : getActiveObstacles(farm.wilderness);
  const bounds = FENCE_LEVELS[farm.fenceLevel].bounds;
  const fx = Math.sin(playerRuntime.facing);
  const fz = Math.cos(playerRuntime.facing);
  const cx = Math.floor(px);
  const cz = Math.floor(pz);
  let best: Candidate | null = null;
  let bestScore = Infinity;
  // v1.9: Elus hewan peliharaan (bersaing dengan petak terdekat; sedikit diutamakan bila sedang dihadap)
  const pet = ctx.progress.pet;
  if (!isVisit && pet && petRuntime.active) {
    const d = Math.hypot(petRuntime.x - px, petRuntime.z - pz);
    if (d <= R - 0.2) {
      const dot = d > 0.01 ? ((petRuntime.x - px) * fx + (petRuntime.z - pz) * fz) / d : 1;
      best = make('pet', `Elus ${pet.name}`, true, petRuntime.x, petRuntime.z, -14);
      bestScore = d - dot * 0.35 - 0.25;
    }
  }
  // v1.24: tutorial langkah Siram belum 12/12 → tanaman KERING di dekat pemain diutamakan di atas Panen
  // (tanaman yang keburu matang tidak "terpanen tak sengaja" sebelum petak lain sempat disiram)
  const waterFirst = !isVisit && !!ctx.tutorial?.active && ctx.tutorial.step === 'INTERACTIVE_WATER';
  let bestWater: Candidate | null = null;
  let bestWaterScore = Infinity;
  for (let z = cz - 2; z <= cz + 2; z++) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      if (!inMap(x, z)) continue;
      const wx = x + 0.5;
      const wz = z + 0.5;
      const d = Math.hypot(wx - px, wz - pz);
      if (d > R) continue;
      const dot = d > 0.01 ? ((wx - px) * fx + (wz - pz) * fz) / d : 1;
      const score = d - dot * 0.35;
      if (waterFirst && score < bestWaterScore) {
        const o = objMap.get(cellIndex(x, z));
        if (o && o.type === 'soil' && o.crop && !o.crop.isWatered && cropProgress(o.crop, now) < 1) {
          bestWater = make('water', `Tahan Siram (${ctx.progress.water})`, ctx.progress.water > 0, wx, wz, cellIndex(x, z));
          bestWaterScore = score;
        }
      }
      if (score >= bestScore) continue;
      const idx = cellIndex(x, z);
      const obj = objMap.get(idx);
      let cand: Candidate | null = null;
      if (obj && obj.type === 'soil') {
        const crop = obj.crop;
        if (!crop) {
          if (!isVisit) cand = make('plant', 'Tanam', true, wx, wz, idx);
        } else {
          const p = cropProgress(crop, now);
          if (p >= 1) {
            if (!isVisit) cand = basketFull ? make('harvest', 'Keranjang Penuh', false, wx, wz, idx) : make('harvest', `Panen ${CROPS[crop.cropId].name}`, true, wx, wz, idx);
          } else if (!crop.isWatered) {
            cand = isVisit
              ? make('help_water', 'Bantu Siram', true, wx, wz, idx)
              : make('water', `Tahan Siram (${ctx.progress.water})`, ctx.progress.water > 0, wx, wz, idx);
          } else if (!isVisit) {
            cand = make('growing', `Tumbuh cepat ${Math.floor(p * 10) * 10}%`, false, wx, wz, idx);
          }
        }
      } else if (obstacles && !obj) {
        const kind = obstacles.get(idx);
        if (kind && isInsideFence(bounds, x, z)) {
          const cost = OBSTACLES[kind].clearCost;
          // Selalu aktif: membuka panel Bersihkan Lahan (paket 1 objek s.d. semua, diskon borongan)
          cand = make('clear', 'Bersihkan Lahan', true, wx, wz, idx, cost);
        }
      }
      if (cand) {
        best = cand;
        bestScore = score;
      }
    }
  }
  return waterFirst && bestWater ? bestWater : best;
};

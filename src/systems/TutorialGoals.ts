// ============================================================================
// v1.23 — Target hitungan tutorial praktik (murni, tanpa state):
//   Beli 6 Wortel + 6 Tomat → Tanam 12 → Siram 12 → Panen 12 → Jual di kios.
// Dipakai store (kapan langkah selesai), balon Pak Tani & Toko Benih (progres X/6 · X/12), panah 3D.
// ============================================================================
import { CROPS, TUT_PLOT_GOAL, TUT_SEED_GOAL } from '../data/catalog';
import type { FarmData, PlayerProgress, TutorialState } from '../types/game';
import { cropProgress } from './CropMath';

export type TutSeed = 'wortel' | 'tomat';
export const TUT_SEEDS: TutSeed[] = ['wortel', 'tomat'];

export interface SeedGoal {
  wortel: number;
  tomat: number;
  done: boolean;
}
/** benih yang dimiliki (maks. 6 per jenis untuk tampilan) */
export const seedGoal = (p: Pick<PlayerProgress, 'seeds'>): SeedGoal => {
  const wortel = Math.min(TUT_SEED_GOAL, p.seeds.wortel);
  const tomat = Math.min(TUT_SEED_GOAL, p.seeds.tomat);
  return { wortel, tomat, done: wortel >= TUT_SEED_GOAL && tomat >= TUT_SEED_GOAL };
};
/** Koin yang masih dibutuhkan untuk melengkapi 6 + 6 benih */
export const seedCostMissing = (p: Pick<PlayerProgress, 'seeds'>): number =>
  TUT_SEEDS.reduce((a, c) => a + Math.max(0, TUT_SEED_GOAL - p.seeds[c]) * CROPS[c].seedPrice, 0);

export interface PlotStats {
  /** jumlah petak tanah */
  soils: number;
  /** petak yang sedang ditanami */
  planted: number;
  /** tanaman yang belum disiram & belum matang */
  dry: number;
  ripe: number;
  growing: number;
  /** target praktik (12, atau semua petak bila kebun lebih kecil) */
  goal: number;
}
export const plotStats = (farm: Pick<FarmData, 'gridObjects'>, now: number): PlotStats => {
  let soils = 0;
  let planted = 0;
  let dry = 0;
  let ripe = 0;
  for (const o of farm.gridObjects) {
    if (o.type !== 'soil') continue;
    soils += 1;
    if (!o.crop) continue;
    planted += 1;
    const p = cropProgress(o.crop, now);
    if (p >= 1) ripe += 1;
    else if (!o.crop.isWatered) dry += 1;
  }
  return { soils, planted, dry, ripe, growing: planted - ripe, goal: Math.max(1, Math.min(TUT_PLOT_GOAL, soils)) };
};

const seedsLeft = (p: Pick<PlayerProgress, 'seeds'>): number => Object.values(p.seeds).reduce((a, b) => a + b, 0);

/** progres langkah tanam: petak tertanam + yang sudah sempat dipanen (tanaman cepat matang tidak membuat macet) */
export const plantCount = (st: PlotStats, t: Pick<TutorialState, 'harvested'>): number => Math.min(st.goal, st.planted + t.harvested);
export const plantDone = (st: PlotStats, t: Pick<TutorialState, 'harvested'>, p: Pick<PlayerProgress, 'seeds'>): boolean =>
  plantCount(st, t) >= st.goal || (st.planted > 0 && seedsLeft(p) <= 0);

/**
 * v1.24 — progres langkah siram = angka yang SAMA dengan UI "Disiram: X/12":
 * hitungan siram kumulatif selama langkah ini, atau (bila lebih besar) jumlah petak yang sudah tidak kering lagi
 * — tanaman yang keburu matang sendiri / sudah dipanen tidak pernah membuat hitungan macet di bawah 12.
 */
export const waterCount = (st: PlotStats, t: Pick<TutorialState, 'watered'>): number => Math.max(0, Math.min(st.goal, Math.max(t.watered, st.goal - st.dry)));
/** selesai bila Disiram ≥ 12 ATAU tidak ada lagi petak kering yang perlu disiram (fallback anti-macet) */
export const waterDone = (st: PlotStats, t: Pick<TutorialState, 'watered'>): boolean => waterCount(st, t) >= st.goal || st.dry === 0;

/**
 * v1.24 — progres langkah panen gabungan: panen yang tercatat selama praktik, petak yang sudah kosong
 * (= sudah dipanen ke keranjang), dan kebun yang sudah kosong sama sekali.
 */
export const harvestCount = (st: PlotStats, t: Pick<TutorialState, 'harvested'>): number =>
  st.planted === 0 ? st.goal : Math.max(0, Math.min(st.goal, Math.max(t.harvested, st.goal - st.planted)));
/** selesai bila Dipanen ≥ 12, ATAU tidak ada tanaman tersisa di lahan (hasilnya sudah di keranjang, mis. 31/50) */
export const harvestDone = (st: PlotStats, t: Pick<TutorialState, 'harvested'>): boolean => harvestCount(st, t) >= st.goal || st.planted === 0;

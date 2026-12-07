import { CROP_ORDER } from './catalog';
import type { AchievementId, DecorItemId, FarmData, PlayerProgress } from '../types/game';

// ============================================================================
// v1.9 — Pencapaian jangka panjang (tab "Pencapaian" di modal Tugas 📋)
// Progres dihitung langsung dari statistik seumur permainan → tidak perlu flag "selesai".
// Hadiah (koin + dekorasi eksklusif) diklaim manual; badge di tombol Tugas.
// ============================================================================
export interface AchievementDef {
  id: AchievementId;
  name: string;
  description: string;
  reward: number;
  decor?: DecorItemId;
  /** progres saat ini & target */
  progress: (p: PlayerProgress, f: FarmData) => { cur: number; target: number };
}

const hiredCount = (p: PlayerProgress) => Object.values(p.workers).filter((w) => w.hired).length;

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'petani_pemula', name: 'Petani Pemula', description: 'Panen 25 kali.', reward: 150, progress: (p) => ({ cur: p.stats.harvestTimes, target: 25 }) },
  {
    id: 'tangan_emas',
    name: 'Tangan Emas',
    description: 'Dapatkan Panen Emas pertama.',
    reward: 250,
    decor: 'trophy_gold',
    progress: (p) => ({ cur: Math.min(1, p.stats.goldenTotal), target: 1 }),
  },
  { id: 'pengusaha_kios', name: 'Pengusaha Kios', description: 'Layani 30 pelanggan.', reward: 300, progress: (p) => ({ cur: p.totalSales, target: 30 }) },
  {
    id: 'favorit_vip',
    name: 'Favorit VIP',
    description: 'Layani 5 Pelanggan VIP.',
    reward: 500,
    decor: 'golden_statue',
    progress: (p) => ({ cur: p.stats.vipServed, target: 5 }),
  },
  { id: 'bos_pertanian', name: 'Bos Pertanian', description: 'Rekrut ke-4 pekerja permanen.', reward: 600, progress: (p) => ({ cur: hiredCount(p), target: 4 }) },
  {
    id: 'arsitek_kebun',
    name: 'Arsitek Kebun',
    description: 'Upgrade Rumah & Kios ke Tier 3.',
    reward: 1000,
    decor: 'mini_fountain',
    progress: (_p, f) => ({ cur: (f.houseTier === 3 ? 1 : 0) + (f.kioskTier === 3 ? 1 : 0), target: 2 }),
  },
  {
    id: 'sultan_tropis',
    name: 'Sultan Tropis',
    description: 'Kumpulkan total 10.000 Koin.',
    reward: 800,
    progress: (p) => ({ cur: Math.max(p.stats.coinsEarned, p.coins), target: 10000 }),
  },
  {
    id: 'penakluk_pasar_raya',
    name: 'Penakluk Pasar Raya',
    description: 'Selesaikan penjualan di Hari Pasar Raya.',
    reward: 300,
    progress: (p) => ({ cur: Math.min(1, p.stats.marketDaySales), target: 1 }),
  },
  {
    id: 'kolektor_buah',
    name: 'Kolektor Buah',
    description: 'Buka & panen seluruh 9 jenis tanaman.',
    reward: 1000,
    progress: (p) => ({ cur: CROP_ORDER.filter((c) => p.stats.harvested[c] > 0).length, target: CROP_ORDER.length }),
  },
  {
    id: 'sahabat_hewan',
    name: 'Sahabat Hewan',
    description: 'Adopsi hewan peliharaan & bangun Kandang Ayam.',
    reward: 300,
    progress: (p, f) => ({ cur: (p.pet ? 1 : 0) + (f.coopBuilt ? 1 : 0), target: 2 }),
  },
];
export const ACHIEVEMENT_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

export const achievementDone = (a: AchievementDef, p: PlayerProgress, f: FarmData): boolean => {
  const { cur, target } = a.progress(p, f);
  return cur >= target;
};
/** jumlah pencapaian selesai yang hadiahnya belum diklaim (badge tombol Tugas) */
export const achievementsClaimable = (p: PlayerProgress, f: FarmData): number =>
  ACHIEVEMENTS.filter((a) => !p.achClaimed.includes(a.id) && achievementDone(a, p, f)).length;

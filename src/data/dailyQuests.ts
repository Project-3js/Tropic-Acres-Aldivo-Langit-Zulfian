import type { CropId, DailyQuest, MailItem, QuestBoard, QuestKind } from '../types/game';
import { CROPS, CROP_ORDER } from './catalog';

// ============================================================================
// 3 Daily Quest dari Pak Tani — disesuaikan level & hanya memakai tanaman yang sudah terbuka
// ============================================================================
/** v1.12: bonus 3/3 tugas — koin tetap menguntungkan, EXP ditekan (+15) */
export const QUEST_BONUS = { coins: 100, exp: 15 } as const;
/** v1.12: EXP per tugas harian 8–20 (tipis bertambah dengan level; tugas Bersihkan/Layani +2) */
const QUEST_EXP_BY_LEVEL = [8, 8, 9, 11, 13, 15, 16, 17, 18];
export const questExp = (level: number, kind: QuestKind): number =>
  Math.min(20, QUEST_EXP_BY_LEVEL[Math.min(QUEST_EXP_BY_LEVEL.length - 1, Math.max(1, level))] + (kind === 'clear' || kind === 'serve' ? 2 : 0));

const mulberry = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const unlocked = (level: number): CropId[] => CROP_ORDER.filter((c) => CROPS[c].unlockLevel <= level);

export interface QuestGenInput {
  day: number;
  level: number;
  /** jumlah rintangan tersisa di dalam pagar (quest 'clear' hanya bila > 0) */
  obstaclesInside: number;
  /** komoditas tren hari ini (diprioritaskan agar quest terasa relevan) */
  trend: CropId[];
}

export const generateDailyQuests = ({ day, level, obstaclesInside, trend }: QuestGenInput): QuestBoard => {
  const rnd = mulberry(day * 7919 + level * 104729 + 17);
  const crops = unlocked(level);
  const pickCrop = (): CropId => {
    const hot = trend.filter((c) => crops.includes(c));
    if (hot.length > 0 && rnd() < 0.5) return hot[Math.floor(rnd() * hot.length)];
    return crops[Math.floor(rnd() * crops.length)];
  };
  const pool: QuestKind[] = ['plant', 'water', 'harvest', 'serve', 'earn'];
  if (obstaclesInside > 0) pool.push('clear');
  // acak urutan, ambil 3 jenis berbeda
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const kinds = pool.slice(0, 3);
  const list: DailyQuest[] = kinds.map((kind, i) => {
    let cropId: CropId | null = null;
    let target = 3;
    switch (kind) {
      case 'plant':
        if (rnd() < 0.55) {
          cropId = pickCrop();
          target = 2 + Math.floor(level / 2) + Math.floor(rnd() * 2);
        } else target = 3 + level + Math.floor(rnd() * 2);
        break;
      case 'water':
        target = 3 + level + Math.floor(rnd() * 3);
        break;
      case 'harvest': {
        cropId = pickCrop();
        const y = CROPS[cropId].harvestYield;
        target = Math.round(((y.min + y.max) / 2) * (1 + Math.floor(level / 2) + Math.floor(rnd() * 2)));
        break;
      }
      case 'serve':
        target = 2 + Math.floor(level * 0.8) + Math.floor(rnd() * 2);
        break;
      case 'earn':
        target = Math.round((60 + level * 70 + rnd() * 60) / 10) * 10;
        break;
      case 'clear':
        target = Math.max(1, Math.min(obstaclesInside, 2 + Math.floor(level / 2) + Math.floor(rnd() * 2)));
        break;
    }
    const weight = kind === 'earn' ? 4 : kind === 'clear' ? 5 : kind === 'serve' ? 6 : kind === 'harvest' ? 3 : 4;
    return {
      id: `q${day}_${i}_${kind}`,
      kind,
      cropId,
      target,
      progress: 0,
      rewardCoins: Math.round((25 + level * 10 + (kind === 'earn' ? target * 0.15 : target * weight)) / 5) * 5,
      rewardExp: questExp(level, kind),
      claimed: false,
    };
  });
  return { day, accepted: false, list, bonusClaimed: false };
};

export const questText = (q: DailyQuest): string => {
  const crop = q.cropId ? CROPS[q.cropId].name : null;
  switch (q.kind) {
    case 'plant':
      return crop ? `Tanam ${q.target} ${crop}` : `Tanam ${q.target} tanaman apa saja`;
    case 'water':
      return `Siram ${q.target} tanaman`;
    case 'harvest':
      return crop ? `Panen ${q.target} buah ${crop}` : `Panen ${q.target} hasil kebun`;
    case 'serve':
      return `Layani ${q.target} pelanggan di Kios`;
    case 'earn':
      return `Kumpulkan ${q.target.toLocaleString('id-ID')} Koin dari penjualan`;
    case 'clear':
      return `Bersihkan ${q.target} rintangan lahan`;
    default:
      return 'Tugas kebun';
  }
};

export const questDone = (q: DailyQuest): boolean => q.progress >= q.target;

export const claimableCount = (b: QuestBoard | null): number => {
  if (!b || !b.accepted) return 0;
  const n = b.list.filter((q) => questDone(q) && !q.claimed).length;
  const bonus = b.list.every((q) => q.claimed) && !b.bonusClaimed ? 1 : 0;
  return n + bonus;
};

const GREETINGS = [
  'Selamat pagi, petani hebat! Matahari sudah menyapa kebunmu.',
  'Pagi yang segar! Semoga panenmu melimpah hari ini.',
  'Halo! Pak Tani mampir lewat surat. Ayo semangat bertani!',
  'Kokok ayam sudah terdengar — waktunya berkebun!',
];

export const makeDailyMail = (day: number, board: QuestBoard): MailItem => ({
  id: `mail_daily_${day}`,
  kind: 'daily',
  title: `Tugas Kebun Hari ke-${day}`,
  body: `${GREETINGS[day % GREETINGS.length]}\n\nIni 3 tugas untukmu hari ini:\n${board.list.map((q, i) => `${i + 1}. ${questText(q)}`).join('\n')}\n\nSelesaikan semuanya untuk bonus +${QUEST_BONUS.coins} Koin & +${QUEST_BONUS.exp} EXP!\n\n— Pak Tani`,
  day,
  read: false,
  createdAt: Date.now(),
});

export const makeInviteMail = (day: number): MailItem => ({
  id: 'mail_invite_district',
  kind: 'invite',
  guide: 'guide_workers_lv5',
  title: 'Undangan: Rekrut Pekerja Kebun!',
  body: 'Selamat, kamu sudah mencapai Level 5! Kebunmu berkembang pesat dan aku bangga sekali.\n\nSekarang saatnya kamu punya pekerja kebun permanen. Naik motor dan pilih tujuan "Distrik Pertanian Pak Tani" — aku menunggumu di Balai Tani (tab "Rekrut"). Ada Budi si Penanam, Siti si Penyiram, dan Joko si Penjual yang siap membantu!\n\n— Pak Tani',
  day,
  read: false,
  createdAt: Date.now(),
});

/** v1.8 — surat pemberitahuan Rina si Pekerja Pemanen (Lv. 7, juga untuk save lama Lv. 7+) */
export const makeHarvesterMail = (day: number): MailItem => ({
  id: 'mail_invite_harvester',
  kind: 'invite',
  guide: 'guide_harvester_and_speed_lv7',
  title: 'Pekerja Baru: Rina si Pemanen!',
  body: 'Hebat, kamu sudah mencapai Level 7! Ada kabar gembira dari Balai Tani.\n\nRina si Pekerja Pemanen kini siap direkrut. Ia berkeliling kebun memanen tanaman yang sudah matang dan langsung memasukkannya ke keranjangmu — hasilnya juga dihitung untuk Tugas Harian. Saat gerimis atau hujan biasa ia tetap bekerja sambil berpayung.\n\nBiayanya 950 Koin, sekali bayar tanpa gaji harian. Naik motor ke "Distrik Pertanian Pak Tani" dan bicara denganku, ya!\n\nOh ya, di Balai Tani sekarang juga ada "Latih Pekerja" untuk membuat semua pekerjamu lebih cepat.\n\n— Pak Tani',
  day,
  read: false,
  createdAt: Date.now(),
});

/** v1.9 — Balai Tani buka di Lv. 3: Toko Pupuk, adopsi hewan & Kandang Ayam */
export const makeBalaiMail = (day: number): MailItem => ({
  id: 'mail_balai_shop',
  kind: 'info',
  title: 'Balai Tani Punya Toko Baru!',
  body: 'Halo! Distrik Pertanian Pak Tani kini bisa kamu kunjungi dengan motor (pilih tujuan "Distrik Pertanian Pak Tani").\n\nDi Balai Tani sekarang ada:\n• Toko Pupuk — Pupuk Subur (35 Koin) mempercepat tumbuh +45%, Pupuk Emas (80 Koin) +25% dan peluang Panen Emas 45%.\n• Adopsi hewan peliharaan (mulai Lv. 3) — Kucing Oren atau Anjing Shiba Tropis yang setia menemanimu.\n• Kandang Ayam (mulai Lv. 4) — ayam bertelur 2–4 butir tiap pagi; telurnya laku 45 Koin sebutir!\n\nPekerja kebun permanen bisa direkrut mulai Lv. 5.\n\n— Pak Tani',
  day,
  read: false,
  createdAt: Date.now(),
});

/** v1.9 — Hari Pasar Raya (setiap kelipatan 7 hari) */
export const makeMarketDayMail = (day: number): MailItem => ({
  id: `mail_market_${day}`,
  kind: 'event',
  guide: 'highlight_grand_market',
  title: '🎪 Hari Pasar Raya Tiba!',
  body: `Hari ke-${day} adalah Hari Pasar Raya! Bendera warna-warni sudah dipasang di kios dan gerbangmu.\n\nSeharian ini:\n• Pelanggan datang 40% lebih sering.\n• Pelanggan VIP lebih sering mampir (peluang 35%).\n• Semua penjualan di kios mendapat bonus harga +25% (bertumpuk dengan tren Riset Pasar & upgrade Kios).\n\nBuka kiosmu pagi-pagi dan siapkan stok sebanyak mungkin!\n\n— Pak Tani`,
  day,
  read: false,
  createdAt: Date.now(),
});

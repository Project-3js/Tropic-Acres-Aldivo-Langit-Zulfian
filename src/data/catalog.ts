import { freshOnlineIdentity } from '../services/onlineIdentity';
import type {
  BuildingKind,
  BuildingTier,
  CanopyColorDef,
  DailyStats,
  MarketTrend,
  UpgradeLevels,
  UpgradeStat,
  CropCounter,
  CropDef,
  CropId,
  DecorDef,
  DecorItemId,
  FarmData,
  FenceBounds,
  FenceLevel,
  FenceLevelDef,
  GridObject,
  ObstacleDef,
  ObstacleKind,
  PlayerProgress,
  Rotation,
  FertilizerKind,
  ProduceCounter,
  ProduceId,
  NpcOrder,
} from '../types/game';

// ============================================================================
// Ukuran peta & utilitas sel
// ============================================================================
export const GRID_SIZE = 40;
export const cellIndex = (x: number, z: number): number => z * GRID_SIZE + x;
export const cellX = (idx: number): number => idx % GRID_SIZE;
export const cellZ = (idx: number): number => Math.floor(idx / GRID_SIZE);
export const inMap = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < GRID_SIZE && z < GRID_SIZE;

// ============================================================================
// 7 Komoditas
// ============================================================================
// Harga jual = harga PER 1 buah/sayur. Total 1 kali panen ≈ hasil × harga satuan.
export const CROPS: Record<CropId, CropDef> = {
  wortel: { id: 'wortel', name: 'Wortel', category: 'Sayur', seedPrice: 10, sellPrice: 9, growthSec: 30, color: '#FF8A1F', unlockLevel: 1, harvestYield: { min: 2, max: 3 } },
  tomat: { id: 'tomat', name: 'Tomat', category: 'Sayur', seedPrice: 15, sellPrice: 12, growthSec: 45, color: '#E8372C', unlockLevel: 1, harvestYield: { min: 2, max: 4 } },
  kubis: { id: 'kubis', name: 'Kubis', category: 'Sayur', seedPrice: 20, sellPrice: 32, growthSec: 60, color: '#9BD770', unlockLevel: 2, harvestYield: { min: 1, max: 2 } },
  jeruk: { id: 'jeruk', name: 'Jeruk', category: 'Buah', seedPrice: 35, sellPrice: 22, growthSec: 75, color: '#FF9800', unlockLevel: 2, harvestYield: { min: 3, max: 4 } },
  semangka: { id: 'semangka', name: 'Semangka', category: 'Buah', seedPrice: 30, sellPrice: 50, growthSec: 90, color: '#2F8F4E', unlockLevel: 3, harvestYield: { min: 1, max: 2 } },
  apel: { id: 'apel', name: 'Apel', category: 'Buah', seedPrice: 45, sellPrice: 28, growthSec: 105, color: '#E53935', unlockLevel: 3, harvestYield: { min: 3, max: 4 } },
  buah_naga: { id: 'buah_naga', name: 'Buah Naga', category: 'Buah', seedPrice: 55, sellPrice: 34, growthSec: 120, color: '#E91E63', unlockLevel: 4, harvestYield: { min: 3, max: 4 } },
  mangga: { id: 'mangga', name: 'Mangga', category: 'Buah', seedPrice: 70, sellPrice: 46, growthSec: 150, color: '#FFB300', unlockLevel: 4, harvestYield: { min: 3, max: 4 } },
  kelapa: { id: 'kelapa', name: 'Kelapa', category: 'Buah', seedPrice: 90, sellPrice: 60, growthSec: 180, color: '#7A5A2E', unlockLevel: 5, harvestYield: { min: 3, max: 4 } },
};

/** Acak jumlah hasil panen dalam rentang [min, max] */
export const rollYield = (crop: CropId): number => {
  const y = CROPS[crop].harvestYield;
  return y.min + Math.floor(Math.random() * (y.max - y.min + 1));
};
export const yieldLabel = (crop: CropId): string => {
  const y = CROPS[crop].harvestYield;
  return y.min === y.max ? `${y.min}` : `${y.min}–${y.max}`;
};

export const CROP_ORDER: CropId[] = ['wortel', 'tomat', 'kubis', 'jeruk', 'semangka', 'apel', 'buah_naga', 'mangga', 'kelapa'];
/** Pohon buah — satu-satunya tanaman yang memancarkan bayangan (hemat GPU) */
export const TREE_CROPS: ReadonlySet<CropId> = new Set<CropId>(['jeruk', 'apel', 'mangga', 'kelapa']);
export const unlockedCrops = (level: number): CropId[] => CROP_ORDER.filter((c) => CROPS[c].unlockLevel <= level);
export const cropsUnlockedAt = (level: number): CropId[] => CROP_ORDER.filter((c) => CROPS[c].unlockLevel === level);

// ============================================================================
// Level, EXP, upgrade, jam, tren pasar
// ============================================================================
/** v1.8: batas level naik dari 5 → 8 (Tier 3 bangunan & Rina terbuka di Lv. 7) */
export const MAX_LEVEL = 8;
/**
 * v1.12 — kurva level baru (pacing: Lv. 2–3 di Hari ke-2–3, Lv. 4 di Hari ke-4–5, Lv. 5 di Hari ke-6–7,
 * Lv. 7 di Hari ke-10–13). EXP yang dibutuhkan untuk naik dari level i ke i+1.
 * Lv. 8+ (bila MAX_LEVEL kelak dinaikkan) bertambah progresif +380 … +500 per level.
 */
export const expToNextLevel = (level: number): number => {
  const table = [0, 120, 220, 360, 540, 760, 1020, 1350];
  if (level < table.length) return table[Math.max(1, level)];
  let need = table[table.length - 1];
  for (let lv = table.length; lv <= level; lv++) need += Math.min(500, 380 + (lv - table.length) * 40);
  return need;
};
/** EXP kumulatif yang dibutuhkan untuk MENCAPAI level i (dibangun dari expToNextLevel) */
export const LEVEL_EXP: number[] = (() => {
  const out = [0, 0];
  for (let lv = 2; lv <= 8; lv++) out[lv] = out[lv - 1] + expToNextLevel(lv - 1);
  return out;
})();
/** kurva lama (v1.0–v1.11) — hanya untuk migrasi save: posisi EXP di dalam level dipertahankan proporsional */
export const LEGACY_LEVEL_EXP = [0, 0, 100, 260, 520, 900, 1400, 2000, 2800];
/** versi kurva EXP di save (PlayerProgress.expVersion) */
export const EXP_CURVE_VERSION = 2;
export const LEVEL_COIN_REWARD: Record<number, number> = { 2: 150, 3: 300, 4: 500, 5: 800, 6: 1000, 7: 1400, 8: 2000 };
export const levelForExp = (exp: number): number => {
  let lv = 1;
  for (let i = 2; i <= MAX_LEVEL; i++) if (exp >= LEVEL_EXP[i]) lv = i;
  return lv;
};
export const levelProgress = (level: number, exp: number): number => {
  if (level >= MAX_LEVEL) return 1;
  const a = LEVEL_EXP[level];
  const b = LEVEL_EXP[level + 1];
  return Math.min(1, Math.max(0, (exp - a) / (b - a)));
};

/**
 * v1.12 — EXP aksi rutin (koin TIDAK berubah, hanya EXP yang ditekan).
 * Tanam 1–2 & panen 2–4 bergantung tier benih (lihat plantExp / harvestExp), Panen Emas +3.
 */
export const EXP_REWARD = { plant: 1, water: 1, harvest: 2, serve: 3, serveTrend: 5, clear: 2, golden: 3 } as const;
/** tier benih: Lv. 1 (Wortel, Tomat) = 1 · Lv. 2–3 = 2 · Lv. 4+ = 3 */
const seedTier = (cropId: CropId): number => (CROPS[cropId].unlockLevel >= 4 ? 3 : CROPS[cropId].unlockLevel >= 2 ? 2 : 1);
/** Menanam: 1 EXP (benih Lv. 1–2) atau 2 EXP (benih Lv. 3+) per petak */
export const plantExp = (cropId: CropId): number => (CROPS[cropId].unlockLevel >= 3 ? 2 : 1);
/** Memanen (pemain / Rina): 2–4 EXP per tanaman sesuai tier benih, Panen Emas +3 */
export const harvestExp = (cropId: CropId, golden: boolean): number => 1 + seedTier(cropId) + (golden ? EXP_REWARD.golden : 0);
/** Bonus EXP rekap harian (dulu 25 + koin/20): kecil & dibatasi agar tidur tidak melompatkan level */
export const recapBonusExp = (coinsToday: number): number => Math.min(30, 5 + Math.floor(Math.max(0, coinsToday) / 80));

export interface UpgradeDef {
  stat: UpgradeStat;
  name: string;
  description: string;
  values: number[];
  format: (v: number) => string;
}
export const UPGRADE_ORDER: UpgradeStat[] = ['walkSpeed', 'plantSpeed', 'waterSpeed', 'waterMax'];
export const UPGRADES: Record<UpgradeStat, UpgradeDef> = {
  walkSpeed: { stat: 'walkSpeed', name: 'Kecepatan Jalan', description: 'Langkah petani makin lincah.', values: [3.0, 3.5, 4.0, 4.6, 5.3], format: (v) => `${v.toFixed(1)} m/dtk` },
  plantSpeed: { stat: 'plantSpeed', name: 'Kecepatan Tanam', description: 'Geseran tanam makin sedikit.', values: [3, 2.3, 1.7, 1.3, 1], format: (v) => `${v.toLocaleString('id-ID')}× geser` },
  waterSpeed: { stat: 'waterSpeed', name: 'Kecepatan Siram', description: 'Tahan tombol siram lebih singkat.', values: [1.6, 1.2, 0.85, 0.6, 0.35], format: (v) => `${v.toLocaleString('id-ID')} dtk` },
  waterMax: { stat: 'waterMax', name: 'Kapasitas Gembor', description: 'Ember menampung lebih banyak air.', values: [6, 10, 15, 22, 30], format: (v) => `${v} air` },
};
/** biaya untuk MENCAPAI level upgrade i (syarat level pemain = i) */
export const UPGRADE_COST = [0, 0, 120, 280, 600, 1100];
export const upgradeValue = (stat: UpgradeStat, lv: number): number => UPGRADES[stat].values[Math.min(4, Math.max(0, lv - 1))];
export const defaultUpgrades = (): UpgradeLevels => ({ walkSpeed: 1, plantSpeed: 1, waterSpeed: 1, waterMax: 1 });

export const DAY_START = 360; // 06:00
export const KIOSK_CLOSE = 1140; // 19:00
export const NIGHT_REST = 1200; // 20:00
/** 10 menit in-game = 3,75 dtk nyata → 1 menit ≈ 0,375 dtk, 1 jam ≈ 22,5 dtk */
export const CLOCK_MS_PER_10MIN = 3750;
/** 1 menit in-game = 0,45 detik pertumbuhan (dipakai saat waktu dipercepat oleh tidur) */
export const MINUTE_GROWTH_SEC = CLOCK_MS_PER_10MIN / 10 / 1000;
/** Kios hanya beroperasi 06:00 – 18:59 */
export const isKioskHours = (min: number): boolean => min >= DAY_START && min < KIOSK_CLOSE;
export const TREND_MULTIPLIER = 1.5;
export const formatClock = (min: number): string => {
  const m = Math.floor(min);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const trendPrice = (crop: CropId, trend: MarketTrend): number =>
  trend.today.includes(crop) ? Math.round(CROPS[crop].sellPrice * TREND_MULTIPLIER) : CROPS[crop].sellPrice;

export const generateTrends = (level: number, avoid: CropId[] = []): CropId[] => {
  const pool = unlockedCrops(level);
  if (pool.length <= 2) return [...pool];
  const fresh = pool.filter((c) => !avoid.includes(c));
  const source = fresh.length >= 2 ? fresh : pool;
  const picked: CropId[] = [];
  // pastikan minimal 1 komoditas dari level tertinggi yang sudah terbuka ikut tampil sesekali
  const newest = source.filter((c) => CROPS[c].unlockLevel === level);
  if (newest.length > 0 && Math.random() < 0.5) picked.push(newest[Math.floor(Math.random() * newest.length)]);
  while (picked.length < 2) {
    const c = source[Math.floor(Math.random() * source.length)];
    if (!picked.includes(c)) picked.push(c);
  }
  return picked;
};

// ============================================================================
// v1.8 — Upgrade Bangunan (Bengkel Pasar Kota): Rumah & Kios Tier 1 → 3
// ============================================================================
export interface BuildingTierDef {
  tier: BuildingTier;
  name: string;
  /** biaya untuk MENCAPAI tier ini (Tier 1 = bawaan) */
  cost: number;
  /** syarat Level Pemain */
  level: number;
  /** ringkasan model 3D */
  look: string;
  /** daftar bonus singkat untuk kartu UI */
  perks: string[];
}
export const HOUSE_TIERS: Record<BuildingTier, BuildingTierDef & { basketBonus: number; wakeExp: number; comfortSpeed: number }> = {
  1: { tier: 1, name: 'Rumah Kebun', cost: 0, level: 1, basketBonus: 0, wakeExp: 0, comfortSpeed: 1, look: 'Rumah kayu sederhana beratap genteng.', perks: ['Tempat tidur & ganti hari'] },
  2: {
    tier: 2,
    name: 'Rumah Asri',
    cost: 1200,
    level: 4,
    basketBonus: 20,
    wakeExp: 8,
    comfortSpeed: 1,
    look: 'Atap rapi bercerobong, teras kayu lebih luas, jendela berbingkai & pot bunga.',
    perks: ['Keranjang Panen +20', '+8 EXP tiap bangun tidur'],
  },
  3: {
    tier: 3,
    name: 'Vila Tropis',
    cost: 3000,
    level: 7,
    basketBonus: 50,
    wakeExp: 18,
    comfortSpeed: 1.2,
    look: 'Atap tropis bertingkat, beranda berpagar, aksen batu alam & lampu teras hangat.',
    perks: ['Keranjang Panen +50', '+18 EXP tiap bangun tidur', 'Gerak +20% di sekitar rumah'],
  },
};
export const KIOSK_TIERS: Record<BuildingTier, BuildingTierDef & { slots: number; priceBonus: number }> = {
  1: { tier: 1, name: 'Kios Kayu', cost: 0, level: 1, slots: 3, priceBonus: 0, look: 'Kios kayu standar bertenda garis.', perks: ['3 slot antrean pelanggan'] },
  2: {
    tier: 2,
    name: 'Kios Buah Lebar',
    cost: 1500,
    level: 4,
    slots: 4,
    priceBonus: 0.1,
    look: 'Lebih lebar, meja peti buah lebih penuh, papan nama berbingkai & lampu kios.',
    perks: ['4 slot antrean pelanggan', '+10% harga jual permanen'],
  },
  3: {
    tier: 3,
    name: 'Pasar Mini Tropis',
    cost: 3500,
    level: 7,
    slots: 5,
    priceBonus: 0.25,
    look: 'Tenda ganda berhias (ikut warna tema), rak bertingkat & lampu gantung malam.',
    perks: ['5 slot antrean pelanggan', '+25% harga jual permanen'],
  },
};
export const BUILDING_INFO: Record<BuildingKind, { label: string; tiers: Record<BuildingTier, BuildingTierDef> }> = {
  house: { label: 'Rumah', tiers: HOUSE_TIERS },
  kiosk: { label: 'Kios', tiers: KIOSK_TIERS },
};
export const clampTier = (v: number): BuildingTier => (v >= 3 ? 3 : v <= 1 ? 1 : 2);

/** Kapasitas Keranjang Panen: 40 + 10 × Level Pemain + bonus Rumah (Tier 2 +20 · Tier 3 +50) */
export const BASKET_BASE = 40;
export const BASKET_PER_LEVEL = 10;
export const basketCapacity = (level: number, houseTier: BuildingTier): number => BASKET_BASE + BASKET_PER_LEVEL * level + HOUSE_TIERS[houseTier].basketBonus;
export const kioskSlotCount = (tier: BuildingTier): number => KIOSK_TIERS[tier].slots;
export const kioskPriceMult = (tier: BuildingTier): number => 1 + KIOSK_TIERS[tier].priceBonus;
/** Harga jual efektif di kios sendiri (tren × bonus kios) */
export const kioskPrice = (crop: CropId, trend: MarketTrend, tier: BuildingTier): number => Math.round(trendPrice(crop, trend) * kioskPriceMult(tier));

// ============================================================================
// v1.9 — Produk (9 komoditas + Telur), Panen Emas, Pupuk, Hari Pasar Raya, VIP
// ============================================================================
export const EGG_PRICE = 45;
export const EGG_COLOR = '#F3E2C3';
export const PRODUCE_ORDER: ProduceId[] = ['wortel', 'tomat', 'kubis', 'jeruk', 'semangka', 'apel', 'buah_naga', 'mangga', 'kelapa', 'telur'];
export const produceName = (id: ProduceId): string => (id === 'telur' ? 'Telur Segar' : CROPS[id].name);
/** nama pendek untuk balon pesanan & daftar ringkas */
export const produceShortName = (id: ProduceId): string => (id === 'telur' ? 'Telur' : CROPS[id].name);
export const produceBasePrice = (id: ProduceId): number => (id === 'telur' ? EGG_PRICE : CROPS[id].sellPrice);
export const produceColor = (id: ProduceId): string => (id === 'telur' ? '#E9C46A' : CROPS[id].color);
export const emptyProduceCounter = (): ProduceCounter => ({ ...emptyCropCounter(), telur: 0 });
/** stok siap jual (emas sudah termasuk di dalam harvest[c]) */
export const stockOf = (p: Pick<PlayerProgress, 'harvest' | 'eggs'>, id: ProduceId): number => (id === 'telur' ? p.eggs : p.harvest[id]);
export const orderLines = (o: NpcOrder): Array<{ cropId: ProduceId; qty: number }> => (o.extra ? [{ cropId: o.cropId, qty: o.qty }, o.extra] : [{ cropId: o.cropId, qty: o.qty }]);
/** Pesanan (biasa / VIP borongan) bisa dipenuhi dari keranjang */
export const orderFulfillable = (p: Pick<PlayerProgress, 'harvest' | 'eggs'>, o: NpcOrder): boolean => orderLines(o).every((l) => stockOf(p, l.cropId) >= l.qty);

/** Panen Emas: peluang alami 10%, 45% dengan Pupuk Emas; dijual 2,5× */
export const GOLD_CHANCE = 0.1;
export const GOLD_CHANCE_FERT = 0.45;
export const GOLD_PRICE_MULT = 2.5;

export interface FertilizerDef {
  kind: FertilizerKind;
  name: string;
  price: number;
  /** percepatan tumbuh (0,45 = +45%) */
  boost: number;
  description: string;
  color: string;
}
export const FERTILIZERS: Record<FertilizerKind, FertilizerDef> = {
  subur: { kind: 'subur', name: 'Pupuk Subur', price: 35, boost: 0.45, description: 'Tanaman tumbuh +45% lebih cepat.', color: '#43A047' },
  emas: { kind: 'emas', name: 'Pupuk Emas', price: 80, boost: 0.25, description: 'Tumbuh +25% lebih cepat & peluang Panen Emas naik ke 45%.', color: '#F59E0B' },
};
export const FERTILIZER_ORDER: FertilizerKind[] = ['subur', 'emas'];

/** Hari Pasar Raya: setiap kelipatan 7 hari */
export const isMarketDay = (day: number): boolean => day > 0 && day % 7 === 0;
export const MARKET_DAY_PRICE_BONUS = 0.25;
export const MARKET_DAY_SPAWN_FACTOR = 1.4;
export const VIP_START_DAY = 3;
export const VIP_CHANCE = 0.2;
export const VIP_CHANCE_MARKET = 0.35;
export const VIP_PAY_MULT = 1.8;
/** v1.12: pelanggan VIP total 10–12 EXP (layani 3/5 + bonus 7) */
export const VIP_BONUS_EXP = 7;

/** Kandang Ayam (Lv. 4, 500 Koin) — 2×4 petak di samping kanan rumah (antara rumah & sumur) */
export const COOP_RECT = { minX: 19, maxX: 20, minZ: 22, maxZ: 25 };
export const COOP_COST = 500;
export const COOP_UNLOCK_LEVEL = 4;
export const COOP_EGGS_MAX = 12;
/** titik berdiri untuk "Ambil Telur" (depan kandang) */
export const COOP_FRONT = { x: 20, z: 26.4 };
export const inCoopRect = (x: number, z: number): boolean => x >= COOP_RECT.minX && x <= COOP_RECT.maxX && z >= COOP_RECT.minZ && z <= COOP_RECT.maxZ;

export const emptyDailyStats = (): DailyStats => ({ coins: 0, harvested: 0, customers: 0, exp: 0, sales: {} });

export const emptyCropCounter = (): CropCounter => ({
  wortel: 0,
  tomat: 0,
  kubis: 0,
  jeruk: 0,
  semangka: 0,
  apel: 0,
  buah_naga: 0,
  mangga: 0,
  kelapa: 0,
});

// ============================================================================
// Katalog Dekorasi (Mode Dekor UGC)
// ============================================================================
export const DECOR_ITEMS: Record<DecorItemId, DecorDef> = {
  trophy_gold: {
    id: 'trophy_gold',
    name: 'Piala Panen Emas',
    tab: 'decor',
    price: 0,
    blocksMovement: true,
    description: 'Hadiah Pencapaian "Tangan Emas"',
    exclusive: 'tangan_emas',
  },
  golden_statue: {
    id: 'golden_statue',
    name: 'Patung Nanas Emas',
    tab: 'decor',
    price: 0,
    blocksMovement: true,
    description: 'Hadiah Pencapaian "Favorit VIP"',
    exclusive: 'favorit_vip',
  },
  mini_fountain: {
    id: 'mini_fountain',
    name: 'Air Mancur Mini Tropis',
    tab: 'decor',
    price: 0,
    blocksMovement: true,
    description: 'Hadiah Pencapaian "Arsitek Kebun"',
    exclusive: 'arsitek_kebun',
  },
  soil: { id: 'soil', name: 'Petak Tanah', tab: 'garden', price: 15, blocksMovement: false, description: 'Lahan siap tanam' },
  sprinkler: { id: 'sprinkler', name: 'Sprinkler Otomatis', tab: 'garden', price: 180, blocksMovement: true, description: 'Menyiram 8 petak di sekitarnya tiap 4 detik' },
  path_wood: { id: 'path_wood', name: 'Jalan Setapak Kayu', tab: 'decor', price: 10, blocksMovement: false, description: 'Papan kayu hangat' },
  path_stone: { id: 'path_stone', name: 'Jalan Batu', tab: 'decor', price: 15, blocksMovement: false, description: 'Batu pijakan alami' },
  bamboo_fence: { id: 'bamboo_fence', name: 'Pagar Bambu', tab: 'decor', price: 15, blocksMovement: true, description: 'Sekat bambu khas desa' },
  lantern: { id: 'lantern', name: 'Lentera Taman', tab: 'decor', price: 45, blocksMovement: true, description: 'Menyala hangat saat malam' },
  bench: { id: 'bench', name: 'Bangku Piknik', tab: 'decor', price: 60, blocksMovement: true, description: 'Tempat santai keluarga' },
  mini_pond: { id: 'mini_pond', name: 'Kolam Mini', tab: 'decor', price: 90, blocksMovement: true, description: 'Kolam teratai berkilau' },
  fruit_rack: { id: 'fruit_rack', name: 'Rak Peti Buah', tab: 'decor', price: 50, blocksMovement: true, description: 'Peti panen warna-warni' },
  coconut_cart: { id: 'coconut_cart', name: 'Gerobak Kelapa', tab: 'decor', price: 120, blocksMovement: true, description: 'Gerobak es kelapa muda' },
};

/**
 * v1.16 — dekorasi yang sudah DIHAPUS dari game (id lama → koin dikembalikan per buah).
 * Objek bertipe ini di save lokal / kode offline TA1 / snapshot online / kebun NPC dibuang saat dimuat
 * (sanitizeFarm hanya menerima id yang ada di DECOR_ITEMS), dan save pemain mendapat refund harga belinya.
 */
export const REMOVED_DECOR_REFUND: Readonly<Record<string, number>> = {
  pipe: 25, // "Saluran Air" (v1.0–v1.15)
};

export const DECOR_ORDER: Record<'garden' | 'decor', DecorItemId[]> = {
  garden: ['soil', 'sprinkler'],
  decor: ['path_wood', 'path_stone', 'bamboo_fence', 'lantern', 'bench', 'mini_pond', 'fruit_rack', 'coconut_cart', 'trophy_gold', 'golden_statue', 'mini_fountain'],
};

export const CANOPY_COLORS: CanopyColorDef[] = [
  { hex: '#E63946', secondary: '#FFFFFF', name: 'Merah-Putih' },
  { hex: '#F77F00', secondary: '#FFF1D6', name: 'Oranye-Krem' },
  { hex: '#2A9D8F', secondary: '#FFFFFF', name: 'Toska-Putih' },
  { hex: '#8338EC', secondary: '#FFFFFF', name: 'Ungu-Putih' },
  { hex: '#E9C46A', secondary: '#4FAE4A', name: 'Kuning-Hijau' },
];

export const canopySecondary = (hex: string): string =>
  CANOPY_COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.secondary ?? '#FFFFFF';

// ============================================================================
// Rintangan hutan liar
// ============================================================================
export const OBSTACLES: Record<ObstacleKind, ObstacleDef> = {
  tree_a: { kind: 'tree_a', name: 'Pohon Rimba', clearCost: 40 },
  tree_b: { kind: 'tree_b', name: 'Pohon Cemara Liar', clearCost: 45 },
  tree_c: { kind: 'tree_c', name: 'Pohon Hutan Tropis', clearCost: 50 },
  rock: { kind: 'rock', name: 'Batu Berlumut', clearCost: 50 },
  bush: { kind: 'bush', name: 'Semak Belukar', clearCost: 30 },
};
export const OBSTACLE_KINDS: ObstacleKind[] = ['tree_a', 'tree_b', 'tree_c', 'rock', 'bush'];

// ============================================================================
// Pagar bergeser — 4 level
// ============================================================================
export const FENCE_LEVELS: Record<FenceLevel, FenceLevelDef> = {
  1: { level: 1, bounds: { minX: 14, maxX: 25, minZ: 21, maxZ: 33 }, upgradeCost: 300, sizeLabel: '12×12' },
  2: { level: 2, bounds: { minX: 10, maxX: 29, minZ: 13, maxZ: 33 }, upgradeCost: 750, sizeLabel: '20×20' },
  3: { level: 3, bounds: { minX: 6, maxX: 33, minZ: 7, maxZ: 33 }, upgradeCost: 1500, sizeLabel: '28×26' },
  4: { level: 4, bounds: { minX: 2, maxX: 37, minZ: 2, maxZ: 33 }, upgradeCost: null, sizeLabel: '36×31' },
};

export const FRONT_FENCE_Z = 33;
export const GATE_XS = [19, 20];

/** Sel bagian dalam pagar (tanpa garis pagar) */
export const isInsideFence = (b: FenceBounds, x: number, z: number): boolean =>
  x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;

export const isFenceLineCell = (b: FenceBounds, x: number, z: number): boolean => {
  const onX = (x === b.minX || x === b.maxX) && z >= b.minZ && z <= b.maxZ;
  const onZ = (z === b.minZ || z === b.maxZ) && x >= b.minX && x <= b.maxX;
  return onX || onZ;
};

// ============================================================================
// Tata letak tetap peta 40×40
// ============================================================================
export interface CellRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const HOUSE_RECT: CellRect = { minX: 15, maxX: 18, minZ: 22, maxZ: 25 };
export const HOUSE_DOOR_CELLS: Array<[number, number]> = [
  [16, 26],
  [17, 26],
];
export const BED_CELLS: Array<[number, number]> = [
  [15, 22],
  [15, 23],
];
export const TABLE_CELL: [number, number] = [18, 22];
export const BED_WORLD = { x: 15.55, z: 23.0 };
export const HOUSE_INSIDE_SPOT = { x: 16.9, z: 24.4 };
export const HOUSE_DOOR_WORLD = { x: 17.0, z: 26.4 };

export const WELL_RECT: CellRect = { minX: 21, maxX: 22, minZ: 22, maxZ: 23 };
export const KIOSK_RECT: CellRect = { minX: 22, maxX: 24, minZ: 34, maxZ: 35 };
export const EXPAND_SIGN_CELL: [number, number] = [17, 32];
export const FIXED_LANTERN_CELLS: Array<[number, number]> = [
  [18, 32],
  [21, 32],
];

export const FIXED_PATH_CELLS: Array<[number, number]> = (() => {
  const cells: Array<[number, number]> = [];
  for (let z = 27; z <= 32; z++) {
    cells.push([19, z], [20, z]);
  }
  cells.push([16, 27], [17, 27], [18, 27]);
  return cells;
})();

/**
 * v1.23 — 12 petak awal (4×3) rapi di kiri jalan setapak utama (x15–18 · z28–30).
 * Tanah bisa dilalui → semua petak terjangkau dari jalan (16–18, 27), jalan utama (x19) & lorong z31.
 */
export const STARTER_SOIL_CELLS: Array<[number, number]> = (() => {
  const cells: Array<[number, number]> = [];
  for (let z = 28; z <= 30; z++) for (let x = 15; x <= 18; x++) cells.push([x, z]);
  return cells;
})();
/** v1.23 — target praktik tutorial: beli 6 Wortel + 6 Tomat → tanam, siram & panen 12 petak */
export const TUT_SEED_GOAL = 6;
export const TUT_PLOT_GOAL = 12;

export const ROAD = { minZ: 35, maxZ: 38 };
/**
 * Slot antrean dibuat lega (±1,9 unit) agar balon pesanan tidak saling menumpuk.
 * Slot 0–2 di depan kios (Tier 1), slot 3–4 berjajar lurus ke kanan (Kios Tier 2 & 3).
 */
export const QUEUE_SLOTS: Array<{ x: number; z: number }> = [
  { x: 21.6, z: 36.6 },
  { x: 23.5, z: 36.6 },
  { x: 25.4, z: 36.6 },
  { x: 27.3, z: 36.6 },
  { x: 29.2, z: 36.6 },
];
/**
 * Tinggi balon pesanan: stagger per slot. Karena antrean tampil DIAGONAL di kamera isometrik,
 * stagger dihitung per sudut kamera (balon yang lebih "belakang" di layar dinaikkan bertahap)
 * sehingga tiga balon besar tidak pernah saling menutupi di keempat sudut putar kamera.
 */
export const QUEUE_BALLOON_BASE_Y = 2.0;
export const QUEUE_BALLOON_STEP = 0.24;
export const NPC_LANE_Z = 37.7;
/** v1.25 — calon pembeli muncul di ujung jalan desa (tepi kiri/kanan peta), lalu berjalan pelan ke antrean */
export const NPC_SPAWN_XS = [0.5, 39.5];

export const PLAYER_SPAWN_HOME = { x: 19.5, z: 29.5 };
export const PLAYER_SPAWN_VISIT = { x: 19.5, z: 34.5 };
export const PAK_TANI_SPOT = { x: 13.4, z: 34.5 };
export const RESEARCH_BOARD_CELL: [number, number] = [25, 34];

// ============================================================================
// Motor Fast Travel & Distrik Pasar Kota
// ============================================================================
export const FARM_MOTOR = { x: 16, z: 34.5 };
export const FARM_MOTOR_CELLS: Array<[number, number]> = [
  [15, 34],
  [16, 34],
];
export const FARM_DISMOUNT = { x: 17.6, z: 34.6 };
export const TOWN_MOTOR = { x: 5.5, z: 22.3 };
export const TOWN_DISMOUNT = { x: 6.9, z: 22.6 };
/** area jalan kaki kota (sel inklusif) */
export const TOWN_WALK: CellRect = { minX: 4, maxX: 35, minZ: 19, maxZ: 30 };
export const TOWN_SHOP_FRONT_Z = 18;
export type TownShopKind = 'seed' | 'upgrade' | 'fish' | 'toy' | 'boutique' | 'bakery';
export interface TownShopDef {
  kind: TownShopKind;
  name: string;
  keeper: string;
  minX: number;
  maxX: number;
  lines: string[];
}
export const TOWN_SHOPS: TownShopDef[] = [
  { kind: 'seed', name: 'Toko Benih Buah & Sayur', keeper: 'Bu Ningsih', minX: 8, maxX: 12, lines: [] },
  { kind: 'upgrade', name: 'Bengkel & Pelatihan Tani', keeper: 'Mas Joko', minX: 13, maxX: 17, lines: [] },
  {
    kind: 'fish',
    name: 'Toko Ikan Segar',
    keeper: 'Pak Bahar',
    minX: 18,
    maxX: 21,
    lines: ['Ikan kakap baru turun dari kapal pagi ini!', 'Kalau panen melimpah, mampir beli ikan buat lauk, ya!', 'Esnya kubuat dari air sumur kebun lho, segar!'],
  },
  {
    kind: 'toy',
    name: 'Toko Mainan Ceria',
    keeper: 'Kak Dewi',
    minX: 22,
    maxX: 25,
    lines: ['Bebek karet ini paling laris minggu ini!', 'Anak-anak suka balok warna-warni. Mirip petak kebunmu!', 'Mampir lagi kalau sudah panen besar, ya!'],
  },
  {
    kind: 'boutique',
    name: 'Butik Baju Ceria',
    keeper: 'Tante Mira',
    minX: 26,
    maxX: 29,
    lines: ['Topi jerami kamu keren sekali!', 'Koleksi kemeja pantai baru saja datang.', 'Warna tenda kiosmu bisa jadi inspirasi baju musim depan!'],
  },
  {
    kind: 'bakery',
    name: 'Kedai Roti & Kopi',
    keeper: 'Pak Darto',
    minX: 30,
    maxX: 34,
    lines: ['Roti pisang hangat, baru keluar oven!', 'Kopi tubruk biar semangat bertani seharian.', 'Selai jeruk kami pakai jeruk dari petani sekitar lho.'],
  },
];
export const TOWN_BLOCKED_CELLS: Array<[number, number]> = [
  [5, 22],
  [19, 28],
  [20, 28],
  [19, 29],
  [20, 29],
  [14, 29],
  [26, 29],
  [10, 29],
  [30, 29],
  [31, 20],
  [33, 20],
];
export type TravelPath = Array<[number, number]>;
/** v1.26 — kurva laju per leg: 'in' melaju dari diam · 'out' melambat sampai berhenti · 'inOut' · 'trap' (naik–rata–turun, untuk mundur pelan) */
export type TravelLegEase = 'in' | 'out' | 'inOut' | 'trap';
/** v1.26 — satu potong rute motor: polyline (tikungan dibulatkan radius r), maju/mundur, porsi waktu & kurva laju */
export interface TravelLeg {
  pts: TravelPath;
  rev?: boolean;
  frac: number;
  ease: TravelLegEase;
  r?: number;
}
export type TravelRoute = TravelLeg[];
/*
 * Geografi tetap: Distrik Pasar Kota & Distrik Pak Tani ada di sebelah KIRI (-X) kebun.
 *  Berangkat : motor dimundurkan pelan keluar parkiran sambil ekornya diayun ke kanan (+X) → berhenti →
 *              melaju maju ke kiri (-X) dengan belokan halus ke lajur kiri jalan (lajur arah barat).
 *  Tiba      : masuk dari ujung kiri jalan (-X) di lajur arah timur, belok halus masuk parkiran, berhenti.
 * Arah hadap selalu = singgung lintasan (mundur: + π), konvensi atan2(dx, dz) yang sama dengan jalan kaki.
 */
/** durasi mundur keluar parkiran & melaju (ms) — total tetap 2,1 dtk seperti sebelumnya (jadwal layar transisi tidak berubah) */
export const TRAVEL_BACKOUT_MS = 900;
export const TRAVEL_DRIVE_MS = 1200;
const BACKOUT_FRAC = TRAVEL_BACKOUT_MS / (TRAVEL_BACKOUT_MS + TRAVEL_DRIVE_MS);
/** arah gerak (heading) motor di akhir ayunan mundur: ekor ke kanan (+X) → setelah berhenti, hadap ke barat sedikit ke selatan */
const BACKOUT_END_MOTION = Math.atan2(1, -0.17);
const departRoute = (park: { x: number; z: number }, parkHeading: number, pre: number, radius: number, laneZ: number, exitX: number): TravelRoute => {
  // mundur: lurus sejauh `pre` (berlawanan arah hadap), lalu busur berjari-jari `radius` — ekor motor berayun ke +X
  // sampai arah geraknya = BACKOUT_END_MOTION (belokan halus, bukan sudut tajam)
  const rev: TravelPath = [[park.x, park.z]];
  let a = parkHeading + Math.PI;
  let x = park.x;
  let z = park.z;
  const step = 0.1;
  for (let d = step; d <= pre + 1e-6; d += step) {
    x += Math.sin(a) * step;
    z += Math.cos(a) * step;
    rev.push([x, z]);
  }
  let turn = BACKOUT_END_MOTION - a;
  while (turn < 0) turn += Math.PI * 2;
  while (turn > Math.PI * 2) turn -= Math.PI * 2;
  const n = Math.max(4, Math.ceil((turn * radius) / step));
  for (let i = 0; i < n; i++) {
    a += turn / n;
    x += Math.sin(a) * ((turn * radius) / n);
    z += Math.cos(a) * ((turn * radius) / n);
    rev.push([x, z]);
  }
  // maju tepat ke arah hadap saat berhenti (= kebalikan arah mundur terakhir) → tanpa lompatan sudut
  const fx = -Math.sin(a);
  const fz = -Math.cos(a);
  const p2: [number, number] = [x + fx * 3.2, z + fz * 3.2];
  return [
    { pts: rev, rev: true, frac: BACKOUT_FRAC, ease: 'trap', r: 0.05 },
    { pts: [[x, z], p2, [p2[0] - 3.4, laneZ], [exitX, laneZ]], frac: 1 - BACKOUT_FRAC, ease: 'in', r: 1.4 },
  ];
};
const arriveRoute = (pts: TravelPath): TravelRoute => [{ pts, frac: 1, ease: 'out', r: 1.45 }];
/** Arah motor terparkir di kebun = arah segmen terakhir jalur tiba (tanpa lompatan saat berhenti) */
export const FARM_MOTOR_HEADING = Math.atan2(16 - 15.4, 34.5 - 37.4);
export const TOWN_MOTOR_HEADING = Math.PI;
export const DISTRICT_MOTOR_HEADING = Math.PI;
// Jalur motor dipendekkan ke bagian jalan yang terlihat kamera; layar transisi menutup sisanya.
// lintasan maju dipendekkan ke bagian jalan yang terlihat (layar transisi menutup sisanya) → laju tetap santai ±8 u/dtk
export const FARM_DEPART_PATH: TravelRoute = departRoute(FARM_MOTOR, FARM_MOTOR_HEADING, 0.25, 1.0, 37.4, 7);
export const FARM_ARRIVE_PATH: TravelRoute = arriveRoute([
  [1, 37.4],
  [15.4, 37.4],
  [16, 34.5],
]);
// kota: mundur lurus melewati deretan tiang lampu trotoar (z 23,4) dulu, baru berayun
export const TOWN_DEPART_PATH: TravelRoute = departRoute(TOWN_MOTOR, TOWN_MOTOR_HEADING, 0.8, 0.85, 26.2, -2);
export const TOWN_ARRIVE_PATH: TravelRoute = arriveRoute([
  [-6, 25.0],
  [5.5, 25.0],
  [5.5, 22.3],
]);

// ============================================================================
// Distrik Pertanian Pak Tani (terbuka di Lv. 3; rekrut pekerja Lv. 5) — dipasang di ruang dunia yang sama
// dengan kebun/kota; hanya visibilitas grupnya yang ditukar (Canvas tidak di-unmount).
// Sama seperti Pasar Kota, distrik ini ada di sebelah KIRI kebun: tiba dari ujung kiri jalan.
// ============================================================================
export const DISTRICT_MOTOR = { x: 8.5, z: 25.6 };
export const DISTRICT_DISMOUNT = { x: 9.9, z: 25.8 };
export const DISTRICT_PAKTANI = { x: 20, z: 20.6 };
export const DISTRICT_BOARD = { x: 23.2, z: 20.4 };
export const DISTRICT_CANDIDATE_SPOTS: Array<{ x: number; z: number }> = [
  { x: 24.6, z: 21.2 },
  { x: 25.7, z: 20.8 },
  { x: 26.8, z: 21.2 },
  { x: 27.9, z: 20.8 }, // v1.8 — Rina si Pemanen
];
export const DISTRICT_HALL: CellRect = { minX: 16, maxX: 23, minZ: 12, maxZ: 19 };
export const DISTRICT_WALK: CellRect = { minX: 6, maxX: 33, minZ: 12, maxZ: 29 };
export const DISTRICT_BLOCKED_RECTS: CellRect[] = [
  DISTRICT_HALL,
  { minX: 9, maxX: 13, minZ: 14, maxZ: 18 }, // petak percontohan
  { minX: 27, maxX: 29, minZ: 14, maxZ: 15 }, // tumpukan jerami
  { minX: 30, maxX: 31, minZ: 16, maxZ: 17 }, // kincir angin
  { minX: 20, maxX: 20, minZ: 20, maxZ: 20 }, // Pak Tani
  { minX: 22, maxX: 27, minZ: 20, maxZ: 21 }, // papan rekrutmen & calon pekerja
  { minX: 8, maxX: 8, minZ: 25, maxZ: 25 }, // motor
];
export const DISTRICT_ARRIVE_PATH: TravelRoute = arriveRoute([
  [-6, 28.0],
  [8.5, 28.0],
  [8.5, 25.6],
]);
export const DISTRICT_DEPART_PATH: TravelRoute = departRoute(DISTRICT_MOTOR, DISTRICT_MOTOR_HEADING, 0.3, 1.0, 29.0, 0);

// Titik kerja pekerja di kebun pemain
export const WORKER_HOME_SPOTS = {
  planter: { x: 14.6, z: 27.4 },
  waterer: { x: 19.4, z: 27.4 },
  seller: { x: 23.5, z: 34.15 },
  harvester: { x: 23.4, z: 27.5 },
} as const;
/** Teras rumah untuk berteduh saat hujan deras (Budi, Siti, Joko, Rina) */
export const WORKER_SHELTER_SPOTS = [
  { x: 16.4, z: 26.5 },
  { x: 17.6, z: 26.5 },
  { x: 18.7, z: 26.6 },
  { x: 15.4, z: 26.55 },
];
/** Joko beristirahat di sini di luar jam kios (dekat rumah) */
export const WORKER_SELLER_REST = { x: 21.2, z: 27.2 };
/** Titik masuk ke balik kios (sel kios sendiri terblokir untuk pathfinding) */
export const WORKER_KIOSK_APPROACH = { x: 23.5, z: 33.5 };

export const rectContains = (r: CellRect, x: number, z: number): boolean =>
  x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

/** Sel yang tidak boleh ditempati dekorasi/rintangan (bangunan tetap & jalur) */
export const RESERVED_CELLS: Set<number> = (() => {
  const s = new Set<number>();
  const addRect = (r: CellRect) => {
    for (let x = r.minX; x <= r.maxX; x++) for (let z = r.minZ; z <= r.maxZ; z++) s.add(cellIndex(x, z));
  };
  addRect(HOUSE_RECT);
  addRect(WELL_RECT);
  addRect(KIOSK_RECT);
  HOUSE_DOOR_CELLS.forEach(([x, z]) => s.add(cellIndex(x, z)));
  FIXED_PATH_CELLS.forEach(([x, z]) => s.add(cellIndex(x, z)));
  FIXED_LANTERN_CELLS.forEach(([x, z]) => s.add(cellIndex(x, z)));
  s.add(cellIndex(EXPAND_SIGN_CELL[0], EXPAND_SIGN_CELL[1]));
  GATE_XS.forEach((x) => s.add(cellIndex(x, FRONT_FENCE_Z)));
  FARM_MOTOR_CELLS.forEach(([x, z]) => s.add(cellIndex(x, z)));
  s.add(cellIndex(RESEARCH_BOARD_CELL[0], RESEARCH_BOARD_CELL[1]));
  // akses depan sumur selalu terbuka
  s.add(cellIndex(21, 24));
  s.add(cellIndex(22, 24));
  return s;
})();

// ============================================================================
// Ekonomi awal
// ============================================================================
/**
 * v1.23 — modal awal cukup untuk 6 benih Wortel (6×10) + 6 benih Tomat (6×15) = 150 Koin
 * + cadangan 50 Koin (tidak pernah terkunci walau salah beli 1–2 benih).
 */
export const START_COINS = 200;
export const WATER_MAX = 6;
export const SPRINKLER_INTERVAL_MS = 4000;
export const INTERACT_RADIUS = 1.8;
export const TUTORIAL_REWARD = 100;
/** v1.12: hadiah tutorial utama 25 EXP (di bawah syarat Lv. 2 = 120 → tidak langsung naik level) */
export const TUTORIAL_EXP = 25;

export const createStarterProgress = (): PlayerProgress => {
  // v1.23: tanpa benih awal — tutorial praktik membeli sendiri 6 Wortel + 6 Tomat di Distrik Pasar Kota
  const seeds = emptyCropCounter();
  return {
    coins: START_COINS,
    seeds,
    harvest: emptyCropCounter(),
    water: 0,
    waterMax: WATER_MAX,
    dayCount: 1,
    tutorialCompleted: false,
    likedFarmIds: [],
    totalSales: 0,
    level: 1,
    exp: 0,
    upgrades: defaultUpgrades(),
    marketTrend: { today: generateTrends(1), tomorrow: generateTrends(1) },
    kioskOpen: false,
    today: emptyDailyStats(),
    // Hari ke-1 selalu cerah (tutorial menyiram manual tidak terganggu hujan)
    weather: { current: 'cerah', day: 1, changeAt: -1, next: null, lastHeavyDay: -99 },
    mail: [],
    quests: null,
    workers: {
      planter: { hired: false, active: true, speedLevel: 1 },
      waterer: { hired: false, active: true, speedLevel: 1 },
      seller: { hired: false, active: true, speedLevel: 1 },
      harvester: { hired: false, active: true, speedLevel: 1 },
    },
    workerSeedPref: 'auto',
    flags: { inviteSent: false, workerTutorialDone: false, districtVisited: false, harvesterInviteSent: false, balaiMailSent: false, hasSeenKioskCounterTutorial: false },
    goldenHarvest: emptyCropCounter(),
    eggs: 0,
    fertilizer: { subur: 0, emas: 0 },
    pet: null,
    coop: { eggs: 0, lastEggDay: 0 },
    stats: { harvestTimes: 0, harvested: emptyProduceCounter(), goldenEver: [], goldenTotal: 0, vipServed: 0, coinsEarned: 0, marketDaySales: 0 },
    achClaimed: [],
    decorUnlocked: [],
    // v1.10: kebun baru langsung punya kode pendek TA-XXXX & token pemilik
    online: freshOnlineIdentity(),
    seenFeatureGuides: {},
    guideVersion: 1,
    expVersion: EXP_CURVE_VERSION,
  };
};

export const makeId = (prefix: string): string =>
  `${prefix}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e9).toString(36)}`;

export const createStarterFarm = (farmName: string): FarmData => {
  const now = Date.now();
  const gridObjects: GridObject[] = STARTER_SOIL_CELLS.map(([x, z], i) => ({
    id: `soil_start_${i}`,
    type: 'soil',
    x,
    z,
    rot: 0,
    crop: null,
  }));
  return {
    schemaVersion: 1,
    farmId: makeId('farm'),
    farmName: farmName.trim() || 'Kebun Ceria',
    ownerName: 'Kamu',
    fenceLevel: 1,
    houseTier: 1,
    kioskTier: 1,
    coopBuilt: false,
    marketZone: { canopyColorHex: CANOPY_COLORS[1].hex },
    wilderness: { seed: (now % 100000) + 1337, clearedCells: [] },
    gridObjects,
    likes: 0,
    createdAt: now,
    updatedAt: now,
  };
};

// ============================================================================
// 3 Kebun Komunitas preset (tertata rapi). Rintangan di dalam pagar dibersihkan
// oleh FarmApiService (clearInteriorObstacles) saat dimuat.
// ============================================================================
interface PresetBuilder {
  farmId: string;
  farmName: string;
  ownerName: string;
  level: FenceLevel;
  /** v1.8 — pamer bangunan ter-upgrade di kebun komunitas */
  houseTier: BuildingTier;
  kioskTier: BuildingTier;
  coopBuilt?: boolean;
  canopyColorHex: string;
  seed: number;
  likes: number;
  description: string;
  highlights: CropId[];
  build: (put: PresetPut) => void;
}

type PresetPut = (type: DecorItemId, x: number, z: number, opts?: { crop?: CropId; rot?: Rotation; watered?: boolean }) => void;

const presetRand = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export const COMMUNITY_PRESETS: PresetBuilder[] = [
  {
    farmId: 'community_nusantara',
    farmName: 'Kebun Nusantara',
    ownerName: 'Bu Sari',
    level: 2,
    houseTier: 2,
    kioskTier: 2,
    canopyColorHex: '#E63946',
    seed: 4242,
    likes: 128,
    description: 'Rapi penuh pohon mangga, sayur segar, dan lentera hangat.',
    highlights: ['mangga', 'tomat', 'wortel', 'kubis'],
    build: (put) => {
      // Barisan pohon mangga di belakang
      for (let x = 11; x <= 28; x += 2) put('soil', x, 14, { crop: 'mangga' });
      for (let x = 12; x <= 27; x += 3) put('path_stone', x, 16);
      // Blok sayur kiri dengan sprinkler di tengah
      const veg: CropId[] = ['tomat', 'wortel', 'kubis'];
      put('sprinkler', 12, 30);
      for (let z = 28; z <= 31; z++) for (let x = 11; x <= 14; x++) put('soil', x, z, { crop: veg[(x + z) % 3], watered: (x + z) % 2 === 0 });
      // Blok sayur kanan
      for (let z = 27; z <= 30; z++) for (let x = 24; x <= 27; x++) put('soil', x, z, { crop: veg[(x * 2 + z) % 3] });
      // Jalan batu & lentera
      for (let z = 18; z <= 26; z++) put('path_stone', 20, z);
      for (let z = 18; z <= 26; z += 4) put('lantern', 23, z);
      put('lantern', 13, 26);
      put('lantern', 26, 25);
      put('bench', 25, 22);
      put('fruit_rack', 27, 22);
      for (let x = 11; x <= 14; x++) put('bamboo_fence', x, 26, { rot: 0 });
      // Mangga tambahan
      for (let z = 18; z <= 20; z++) put('soil', 12, z, { crop: 'mangga' });
      for (let z = 18; z <= 20; z++) put('soil', 27, z, { crop: 'mangga' });
    },
  },
  {
    farmId: 'community_kelapa_bali',
    farmName: 'Taman Kelapa Bali',
    ownerName: 'Pak Made',
    level: 3,
    houseTier: 3,
    kioskTier: 3,
    coopBuilt: true,
    canopyColorHex: '#2A9D8F',
    seed: 9001,
    likes: 245,
    description: 'Hutan kelapa teduh, kolam mini, dan sprinkler berputar.',
    highlights: ['kelapa', 'semangka', 'buah_naga'],
    build: (put) => {
      // Hutan kelapa di kiri
      for (let z = 9; z <= 21; z += 2) for (let x = 7; x <= 12; x += 2) put('soil', x + (z % 4 === 1 ? 1 : 0), z, { crop: 'kelapa' });
      // Kelapa kanan belakang
      for (let x = 24; x <= 32; x += 2) put('soil', x, 9, { crop: 'kelapa' });
      // Kolam mini
      put('mini_pond', 14, 12);
      put('mini_pond', 15, 12);
      put('mini_pond', 30, 14);
      put('mini_pond', 9, 25);
      // Ladang semangka + sprinkler
      for (let z = 27; z <= 31; z++) for (let x = 25; x <= 31; x++) {
        if (x === 28 && z === 29) put('sprinkler', x, z);
        else put('soil', x, z, { crop: 'semangka', watered: true });
      }
      for (let z = 15; z <= 19; z++) for (let x = 25; x <= 29; x++) {
        if (x === 27 && z === 17) put('sprinkler', x, z);
        else put('soil', x, z, { crop: (x + z) % 2 === 0 ? 'semangka' : 'buah_naga', watered: true });
      }
      // Jalan kayu
      for (let z = 12; z <= 26; z++) put('path_wood', 20, z);
      for (let x = 13; x <= 30; x++) put('path_wood', x, 12);
      put('coconut_cart', 23, 30);
      put('bench', 9, 28);
      put('bench', 11, 28);
      put('lantern', 21, 13);
      put('lantern', 19, 21);
      // v1.16: bekas Saluran Air (dihapus dari game) → jalan batu
      put('path_stone', 13, 25, { rot: 1 });
      put('path_stone', 13, 26, { rot: 1 });
      put('path_stone', 13, 27, { rot: 1 });
    },
  },
  {
    farmId: 'community_naga_jaya',
    farmName: 'Pasar Naga Jaya',
    ownerName: 'Koh Ahong',
    level: 2,
    houseTier: 1,
    kioskTier: 3,
    canopyColorHex: '#8338EC',
    seed: 777,
    likes: 87,
    description: 'Deretan tiang buah naga magenta, semangka, dan bangku taman.',
    highlights: ['buah_naga', 'semangka', 'kubis'],
    build: (put) => {
      for (let z = 15; z <= 21; z += 2) for (let x = 22; x <= 28; x++) put('soil', x, z, { crop: 'buah_naga', watered: x % 2 === 0 });
      for (let z = 14; z <= 21; z += 2) for (let x = 22; x <= 28; x += 3) put('path_wood', x, z);
      for (let z = 27; z <= 31; z++) for (let x = 11; x <= 14; x++) put('soil', x, z, { crop: z % 2 === 0 ? 'semangka' : 'kubis' });
      for (let x = 11; x <= 17; x++) put('soil', x, 15, { crop: 'semangka' });
      for (let x = 11; x <= 17; x++) put('bamboo_fence', x, 17, { rot: 0 });
      put('bench', 24, 25);
      put('bench', 26, 25);
      put('bench', 12, 20);
      put('lantern', 23, 27);
      put('lantern', 27, 27);
      put('fruit_rack', 25, 30);
      put('fruit_rack', 26, 30);
      put('coconut_cart', 14, 22);
      for (let z = 22; z <= 26; z++) put('path_stone', 20, z);
    },
  },
];

export const buildPresetFarm = (p: PresetBuilder, now: number): FarmData => {
  const bounds = FENCE_LEVELS[p.level].bounds;
  const taken = new Set<number>();
  const objects: GridObject[] = [];
  let counter = 0;
  const put: PresetPut = (type, x, z, opts) => {
    if (!isInsideFence(bounds, x, z)) return;
    if (p.coopBuilt && inCoopRect(x, z)) return; // area Kandang Ayam
    const idx = cellIndex(x, z);
    if (RESERVED_CELLS.has(idx) || taken.has(idx)) return;
    taken.add(idx);
    counter += 1;
    let crop: GridObject['crop'] = null;
    if (type === 'soil' && opts?.crop) {
      const def = CROPS[opts.crop];
      const frac = 0.35 + presetRand(counter + p.seed) * 0.95;
      crop = {
        cropId: opts.crop,
        plantedAt: now - frac * def.growthSec * 1000,
        bonusSec: 0,
        isWatered: Boolean(opts.watered),
        wateredAt: now,
      };
    }
    objects.push({ id: `${p.farmId}_${counter}`, type, x, z, rot: opts?.rot ?? 0, crop });
  };
  // Petak awal standar
  STARTER_SOIL_CELLS.forEach(([x, z], i) => put('soil', x, z, { crop: (['wortel', 'tomat', 'kubis'] as CropId[])[i % 3] }));
  p.build(put);
  return {
    schemaVersion: 1,
    farmId: p.farmId,
    farmName: p.farmName,
    ownerName: p.ownerName,
    fenceLevel: p.level,
    houseTier: p.houseTier,
    kioskTier: p.kioskTier,
    coopBuilt: Boolean(p.coopBuilt),
    marketZone: { canopyColorHex: p.canopyColorHex },
    wilderness: { seed: p.seed, clearedCells: [] },
    gridObjects: objects,
    likes: p.likes,
    createdAt: now,
    updatedAt: now,
  };
};

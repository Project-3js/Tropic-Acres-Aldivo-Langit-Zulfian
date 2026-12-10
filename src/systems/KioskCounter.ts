import {
  CROPS,
  EGG_PRICE,
  GOLD_PRICE_MULT,
  MARKET_DAY_PRICE_BONUS,
  PRODUCE_ORDER,
  VIP_PAY_MULT,
  isMarketDay,
  kioskPriceMult,
  orderLines,
  produceShortName,
  stockOf,
  trendPrice,
  unlockedCrops,
} from '../data/catalog';
import { npcName } from '../data/npcProfiles';
import { rainTip } from './KioskEnv';
import type { BuildingTier, FarmData, KioskCounterState, NpcOrder, NpcState, PlayerProgress, ProduceId } from '../types/game';

// ============================================================================
// v1.18 — Mode Etalase Kios: logika murni (tanpa store / React) agar bisa dipakai store, UI & tes.
// ============================================================================

/**
 * v1.26 — langkah santai pelanggan di layar etalase: masuk dari luar layar (±125%) 2,8 dtk berkecepatan tetap
 * SETELAH pelanggan benar-benar tiba di antrean 3D (tanpa jalan pintas), dan berjalan pergi 2,5 dtk setelah menerima kantong.
 * Saat etalase baru dibuka, panggung jalan kebun tampil tenang dulu, lalu pelanggan yang sudah mengantre ikut berjalan masuk
 * satu per satu (tidak ada lagi yang "langsung berdiri" di depan meja).
 */
export const COUNTER_WALK_MS = 2800;
export const COUNTER_LEAVE_WALK_MS = 2500;
/** jeda panggung tenang saat etalase dibuka + jarak antar-pelanggan yang berjalan masuk */
export const COUNTER_OPEN_CALM_MS = 600;
export const COUNTER_OPEN_STAGGER_MS = 700;

export const emptyCounter = (): KioskCounterState => ({ activeId: null, bag: false, packed: {}, superIds: [], jokoFx: null, jokoCount: 0, lastSale: null });

// ---------------------------------------------------------------------------
// v1.23 — Combo Layanan Kilat · Kualitas Super
// ---------------------------------------------------------------------------
/** BUNGKUS saat kesabaran pelanggan ≥ 50% → combo +1 */
export const COMBO_PATIENCE = 0.5;
export const COMBO_STEP_PCT = 5;
export const COMBO_MAX_PCT = 25;
/** bonus Koin (%) untuk tingkat combo ke-N: 2x = +5% … 6x+ = +25% (maks.) */
export const comboBonusPct = (streak: number): number => (streak >= 2 ? Math.min(COMBO_MAX_PCT, (streak - 1) * COMBO_STEP_PCT) : 0);
/** sisa kesabaran 0..1 (dibekukan penuh selama tutorial) */
export const patienceLeft = (n: Pick<NpcState, 'phaseStartedAt'>, now: number, patienceMs: number, frozen: boolean): number =>
  frozen ? 1 : Math.max(0, 1 - Math.max(0, now - n.phaseStartedAt) / patienceMs);

/** peluang muncul 1 item ✨ Super di keranjang yang dipesan (deterministik per pelanggan & komoditas) */
export const SUPER_CHANCE = 0.28;
export const SUPER_BONUS = 0.2;
export const superOffered = (npcId: string, id: ProduceId): boolean => hash(`${npcId}:${id}:super`) % 1000 < SUPER_CHANCE * 1000;

/** pilihan bonus saat BUNGKUS dari etalase */
export interface SaleExtras {
  comboPct?: number;
  superIds?: ProduceId[];
}

/** Joko membantu mengisi kemasan tiap … ms sesuai level latihnya (Lv. 1–3) */
export const JOKO_PACK_MS: Record<1 | 2 | 3, number> = { 1: 2200, 2: 1600, 3: 1100 };

/** Harga & pendapatan 1 transaksi — SATU-SATUNYA rumus (dipakai penjualan resmi & tombol SERAHKAN) */
export interface SaleQuote {
  lines: Array<{ cropId: ProduceId; qty: number }>;
  lineRaw: number[];
  mult: number;
  earn: number;
  trending: boolean;
  goldenUsed: number;
  market: boolean;
  /** stok emas setelah transaksi */
  golden: PlayerProgress['goldenHarvest'];
  /** v1.22 — pendapatan sebelum tip & Bonus Tip Hujan +15% (gerimis / hujan ringan) */
  base: number;
  tip: number;
  /** v1.23 — Combo Layanan Kilat (+5% … +25% dari harga dasar) & Bonus Panen Super (+20% harga item ✨) */
  comboPct: number;
  combo: number;
  superBonus: number;
}

/**
 * Harga per unit: tren ×1,5 (pelanggan biasa) · hasil Panen Emas ×2,5 (dipakai lebih dulu, otomatis).
 * Total: ×1,8 bila VIP (dari harga dasar) · ×bonus Kios Tier 2/3 · ×1,25 di Hari Pasar Raya.
 * v1.22: + Tip Hujan 15% dari total saat gerimis / hujan ringan (kios tetap buka saat hujan).
 */
export const saleQuote = (p: PlayerProgress, kioskTier: BuildingTier, order: NpcOrder, vip: boolean, extras?: SaleExtras): SaleQuote => {
  const market = isMarketDay(p.dayCount);
  const golden = { ...p.goldenHarvest };
  let trending = false;
  let goldenUsed = 0;
  const lines = orderLines(order);
  const lineRaw: number[] = [];
  const unitRaw: number[] = [];
  for (const l of lines) {
    let unit: number;
    let g = 0;
    if (l.cropId === 'telur') unit = EGG_PRICE;
    else {
      const c = l.cropId;
      if (!vip && p.marketTrend.today.includes(c)) trending = true;
      unit = vip ? CROPS[c].sellPrice : trendPrice(c, p.marketTrend);
      g = Math.min(golden[c], l.qty);
      golden[c] -= g;
      goldenUsed += g;
    }
    unitRaw.push(unit);
    lineRaw.push(unit * (l.qty - g) + unit * GOLD_PRICE_MULT * g);
  }
  const mult = (vip ? VIP_PAY_MULT : 1) * kioskPriceMult(kioskTier) * (market ? 1 + MARKET_DAY_PRICE_BONUS : 1);
  const base = Math.round(lineRaw.reduce((a, b) => a + b, 0) * mult);
  const tip = rainTip(p.weather.current, base);
  const comboPct = Math.max(0, Math.min(COMBO_MAX_PCT, extras?.comboPct ?? 0));
  const combo = Math.round((base * comboPct) / 100);
  const supers = new Set(extras?.superIds ?? []);
  const superBonus = lines.reduce((a, l, i) => a + (supers.has(l.cropId) ? Math.max(1, Math.round(unitRaw[i] * mult * SUPER_BONUS)) : 0), 0);
  return { lines, lineRaw, mult, earn: base + tip + combo + superBonus, base, tip, comboPct, combo, superBonus, trending, goldenUsed, market, golden };
};

/** Harga jual satuan di rak etalase (tren ×1,5 + bonus Tier Kios + Hari Pasar Raya) */
export const shelfUnitPrice = (p: PlayerProgress, kioskTier: BuildingTier, id: ProduceId): number => {
  const base = id === 'telur' ? EGG_PRICE : trendPrice(id, p.marketTrend);
  const market = isMarketDay(p.dayCount);
  return Math.round(base * kioskPriceMult(kioskTier) * (market ? 1 + MARKET_DAY_PRICE_BONUS : 1));
};

/** Komoditas di rak: yang sudah terbuka (level) atau ada stoknya + Telur bila punya kandang / stok telur */
export const shelfItems = (p: PlayerProgress, farm: FarmData): ProduceId[] => {
  const open = new Set<ProduceId>(unlockedCrops(p.level));
  return PRODUCE_ORDER.filter((id) => (id === 'telur' ? farm.coopBuilt || p.eggs > 0 : open.has(id) || stockOf(p, id) > 0));
};

/** Stok tersisa di rak = stok keranjang − yang sedang ada di meja kemasan */
export const shelfAvailable = (p: PlayerProgress, packed: KioskCounterState['packed'], id: ProduceId): number => Math.max(0, stockOf(p, id) - (packed[id] ?? 0));

/** Antrean etalase: #1 = pelanggan yang paling dulu menunggu; lalu yang masih berjalan menuju kios */
export const counterQueue = (npcs: NpcState[]): { waiting: NpcState[]; arriving: NpcState[] } => {
  const byTime = (a: NpcState, b: NpcState) => a.phaseStartedAt - b.phaseStartedAt || a.slot - b.slot;
  return {
    waiting: npcs.filter((n) => n.phase === 'WAITING').sort(byTime),
    arriving: npcs.filter((n) => n.phase === 'SPAWNING' || n.phase === 'WALKING_TO_SLOT').sort(byTime),
  };
};

export const orderQty = (order: NpcOrder, id: ProduceId): number => orderLines(order).reduce((a, l) => a + (l.cropId === id ? l.qty : 0), 0);

/** isi meja kemasan disesuaikan dengan pesanan baru (kelebihan & yang tidak dipesan dikembalikan ke rak) */
export const fitPacked = (packed: KioskCounterState['packed'], order: NpcOrder | null): KioskCounterState['packed'] => {
  if (!order) return {};
  const next: KioskCounterState['packed'] = {};
  for (const l of orderLines(order)) {
    const n = Math.min(packed[l.cropId] ?? 0, l.qty);
    if (n > 0) next[l.cropId] = n;
  }
  return next;
};

export const packedTotal = (packed: KioskCounterState['packed']): number => Object.values(packed).reduce<number>((a, b) => a + (b ?? 0), 0);

export const orderTotal = (order: NpcOrder): number => orderLines(order).reduce((a, l) => a + l.qty, 0);

/** isi kemasan 100% cocok dengan pesanan */
export const packedComplete = (packed: KioskCounterState['packed'], order: NpcOrder): boolean =>
  orderLines(order).every((l) => (packed[l.cropId] ?? 0) === l.qty) && packedTotal(packed) === orderTotal(order);

/** item pesanan berikutnya yang masih kurang & stoknya ada (dipakai Joko & panah tutorial) */
export const nextNeeded = (p: PlayerProgress, packed: KioskCounterState['packed'], order: NpcOrder): ProduceId | null => {
  for (const l of orderLines(order)) {
    if ((packed[l.cropId] ?? 0) < l.qty && shelfAvailable(p, packed, l.cropId) > 0) return l.cropId;
  }
  return null;
};

// ---------------------------------------------------------------------------
// nama & kalimat pesanan (deterministik dari id pelanggan)
// ---------------------------------------------------------------------------
const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** v1.21: nama dari profil NPC terpusat (gender nama = gender penampilan 3D & 2D) */
export const customerName = (n: Pick<NpcState, 'id' | 'vip' | 'look' | 'name'>): string => npcName(n);

/** "3 Jeruk dan 2 Tomat" */
export const orderPhrase = (order: NpcOrder): string => {
  const parts = orderLines(order).map((l) => `${l.qty} ${produceShortName(l.cropId)}`);
  return parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} dan ${parts[parts.length - 1]}`;
};

export const orderSpeech = (n: Pick<NpcState, 'id' | 'vip' | 'order'>): string => {
  const list = orderPhrase(n.order);
  if (n.vip === 'chef') return `Untuk dapur restoran saya: ${list}. Kualitas terbaik, ya!`;
  if (n.vip === 'tourist') return `Wah, segar sekali! Saya borong ${list}!`;
  // v1.19: gaya warung — "Bungkusin 3 Jeruk sama 2 Tomat segar, Bang!"
  const casual = orderLines(n.order).map((l) => `${l.qty} ${produceShortName(l.cropId)}`).join(' sama ');
  const t = hash(`${n.id}:s`) % 4;
  if (t === 0) return `Bungkusin ${casual} segar, Bang!`;
  if (t === 1) return `Kak, saya mau ${casual}, ya!`;
  if (t === 2) return `Minta ${casual}, yang paling segar!`;
  return `Ada ${casual}? Saya beli, Bang!`;
};

/** v1.19 — posisi antrean di etalase: pelanggan aktif di depan konter, lalu sisanya sesuai urutan tiket */
export const stageOrder = (npcs: NpcState[], activeId: string | null): NpcState[] => {
  const { waiting, arriving } = counterQueue(npcs);
  const all = [...waiting, ...arriving];
  const i = all.findIndex((n) => n.id === activeId);
  if (i > 0) all.unshift(all.splice(i, 1)[0]);
  return all;
};

/**
 * v1.23 — Panduan Restock: komoditas yang dipesan pelanggan yang sedang menunggu tetapi stok keranjangnya 0
 * (pesanan tidak bisa dipenuhi) → banner "Stok panen habis! Naik motor ke Distrik Pasar Kota …".
 */
export const restockNeeds = (p: PlayerProgress, npcs: NpcState[]): ProduceId[] => {
  const out: ProduceId[] = [];
  for (const n of npcs) {
    if (n.phase !== 'WAITING') continue;
    for (const l of orderLines(n.order)) if (stockOf(p, l.cropId) <= 0 && !out.includes(l.cropId)) out.push(l.cropId);
  }
  return out;
};

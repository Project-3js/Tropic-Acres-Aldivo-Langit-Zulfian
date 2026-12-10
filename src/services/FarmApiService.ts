import {
  COMMUNITY_PRESETS,
  CROPS,
  DAY_START,
  DECOR_ITEMS,
  REMOVED_DECOR_REFUND,
  GRID_SIZE,
  MAX_LEVEL,
  buildPresetFarm,
  cellIndex,
  clampTier,
  emptyProduceCounter,
  defaultUpgrades,
  emptyCropCounter,
  generateTrends,
  levelForExp,
  unlockedCrops,
  upgradeValue,
} from '../data/catalog';
import { clearInteriorObstacles } from '../systems/Wilderness';
import { WEATHER_ORDER } from '../systems/Weather';
import { freshOnlineIdentity, isFarmCode } from './onlineIdentity';
import { isGuideId, type GuideId } from '../data/featureGuides';
import type {
  AchievementId,
  OnlineIdentity,
  DecorItemId,
  LifetimeStats,
  PetState,
  DailyQuest,
  GameFlags,
  MailItem,
  QuestBoard,
  QuestKind,
  WeatherState,
  WeatherType,
  WorkerRole,
  WorkerSpeedLevel,
  WorkerState,
  CommunityFarmSummary,
  CropCounter,
  CropId,
  DailyStats,
  FarmData,
  MarketTrend,
  UpgradeStat,
  FenceLevel,
  GameSettings,
  GridObject,
  PlayerProgress,
  Rotation,
  SaveGame,
  TutorialState,
  TutorialStep,
} from '../types/game';

// ============================================================================
// FarmApiService — abstraksi async storage.
// Implementasi default: localStorage. Untuk Supabase/Laravel, cukup ganti
// `backend` dengan objek yang memenuhi interface KeyValueBackend (mis. fetch ke
// endpoint REST /api/farms) — seluruh pemanggil sudah memakai Promise.
// ============================================================================

export interface KeyValueBackend {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const memoryFallback = new Map<string, string>();

const localBackend: KeyValueBackend = {
  async get(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryFallback.get(key) ?? null;
    }
  },
  async set(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      memoryFallback.set(key, value);
    }
  },
  async remove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      memoryFallback.delete(key);
    }
  },
};

let backend: KeyValueBackend = localBackend;

const KEYS = {
  save: 'tropic-acres:save:v1',
  settings: 'tropic-acres:settings:v1',
  likes: 'tropic-acres:community-likes:v1',
  help: 'tropic-acres:visit-help:v1',
};

const CODE_PREFIX = 'TA1:';

export const DEFAULT_SETTINGS: GameSettings = {
  bgmVolume: 0.55,
  sfxVolume: 0.8,
  muted: false,
  quality: 'medium',
  controlMode: 'both',
  showPerf: true,
};

// ---------------------------------------------------------------------------
// Validasi & sanitasi data (dipakai untuk save lokal & kode teman)
// ---------------------------------------------------------------------------
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback: string, max = 40): string =>
  typeof v === 'string' && v.trim().length > 0 ? v.trim().slice(0, max) : fallback;
const isCropId = (v: unknown): v is CropId => typeof v === 'string' && v in CROPS;
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

const sanitizeCounter = (raw: unknown): CropCounter => {
  const out = emptyCropCounter();
  if (isObj(raw)) {
    (Object.keys(out) as CropId[]).forEach((k) => {
      out[k] = Math.max(0, Math.floor(num(raw[k], 0)));
    });
  }
  return out;
};

/**
 * v1.16 — hitung dekorasi yang sudah dihapus dari game (mis. "Saluran Air" / pipe) di data kebun mentah.
 * sanitizeFarm sendiri sudah membuang tipe yang tidak dikenal; fungsi ini hanya untuk pengembalian koin.
 */
export const countRemovedDecor = (rawFarm: unknown): { count: number; coins: number } => {
  if (!isObj(rawFarm) || !Array.isArray(rawFarm.gridObjects)) return { count: 0, coins: 0 };
  let count = 0;
  let coins = 0;
  for (const o of rawFarm.gridObjects) {
    if (!isObj(o) || typeof o.type !== 'string') continue;
    const refund = REMOVED_DECOR_REFUND[o.type];
    if (refund === undefined || o.type in DECOR_ITEMS) continue;
    count += 1;
    coins += refund;
  }
  return { count, coins };
};

export const sanitizeFarm = (raw: unknown): FarmData => {
  if (!isObj(raw)) throw new Error('Data kebun tidak valid.');
  const levelRaw = Math.floor(num(raw.fenceLevel, 1));
  const fenceLevel = Math.min(4, Math.max(1, levelRaw)) as FenceLevel;
  const wildRaw = isObj(raw.wilderness) ? raw.wilderness : {};
  const cleared = Array.isArray(wildRaw.clearedCells)
    ? wildRaw.clearedCells.filter((c): c is number => typeof c === 'number' && c >= 0 && c < GRID_SIZE * GRID_SIZE)
    : [];
  const market = isObj(raw.marketZone) ? raw.marketZone : {};
  const objectsRaw = Array.isArray(raw.gridObjects) ? raw.gridObjects : [];
  const seen = new Set<number>();
  const gridObjects: GridObject[] = [];
  for (const o of objectsRaw.slice(0, GRID_SIZE * GRID_SIZE)) {
    if (!isObj(o)) continue;
    const type = o.type;
    if (typeof type !== 'string' || !(type in DECOR_ITEMS)) continue;
    const x = Math.floor(num(o.x, -1));
    const z = Math.floor(num(o.z, -1));
    if (x < 0 || z < 0 || x >= GRID_SIZE || z >= GRID_SIZE) continue;
    const idx = cellIndex(x, z);
    if (seen.has(idx)) continue;
    seen.add(idx);
    let crop: GridObject['crop'] = null;
    if (type === 'soil' && isObj(o.crop) && isCropId(o.crop.cropId)) {
      crop = {
        cropId: o.crop.cropId,
        plantedAt: num(o.crop.plantedAt, Date.now()),
        bonusSec: Math.max(0, num(o.crop.bonusSec, 0)),
        isWatered: Boolean(o.crop.isWatered),
        wateredAt: num(o.crop.wateredAt, Date.now()),
        // v1.9 — save lama tanpa goldRoll → diturunkan dari waktu tanam (CropMath), tanpa pupuk
        goldRoll: typeof o.crop.goldRoll === 'number' ? Math.min(0.9999, Math.max(0, o.crop.goldRoll)) : undefined,
        fert: o.crop.fert === 'subur' || o.crop.fert === 'emas' ? o.crop.fert : null,
        fertAt: typeof o.crop.fertAt === 'number' ? o.crop.fertAt : undefined,
      };
    }
    const rot = (Math.floor(num(o.rot, 0)) & 3) as Rotation;
    gridObjects.push({ id: str(o.id, `obj_${idx}`, 60), type: type as GridObject['type'], x, z, rot, crop });
  }
  return {
    schemaVersion: 1,
    farmId: str(raw.farmId, `farm_${Date.now().toString(36)}`, 60),
    farmName: str(raw.farmName, 'Kebun Teman', 24),
    ownerName: str(raw.ownerName, 'Teman', 24),
    fenceLevel,
    // v1.8 — save/kode lama tanpa tier → Tier 1 (rumah & kios bawaan)
    houseTier: clampTier(Math.floor(num(raw.houseTier, 1))),
    kioskTier: clampTier(Math.floor(num(raw.kioskTier, 1))),
    coopBuilt: Boolean(raw.coopBuilt),
    marketZone: { canopyColorHex: isHex(market.canopyColorHex) ? market.canopyColorHex : '#F77F00' },
    wilderness: { seed: Math.floor(num(wildRaw.seed, 1337)), clearedCells: cleared },
    gridObjects,
    likes: Math.max(0, Math.floor(num(raw.likes, 0))),
    createdAt: num(raw.createdAt, Date.now()),
    updatedAt: num(raw.updatedAt, Date.now()),
  };
};

const TUTORIAL_STEPS: TutorialStep[] = [
  'TOUR_INFO',
  'TOUR_RESOURCES',
  'TOUR_MAIL_QUEST',
  'TOUR_RESEARCH',
  'TOUR_MODES',
  'TOUR_CAMERA',
  'TOUR_CONTROLS',
  'MOVE',
  'READ_MAIL',
  'OPEN_RESEARCH',
  'GO_TO_MOTORBIKE',
  'BUY_SEED_IN_TOWN',
  'RETURN_HOME_MOTORBIKE',
  'INTERACTIVE_PLANT',
  'INTERACTIVE_WATER',
  'HARVEST_CROPS',
  'HARVEST_AND_SELL',
  'CHECK_QUESTS',
  'KIOSK_CHOICE',
  'SLEEP_NEXT_DAY',
  'FINISH_GUIDE',
];
/** Langkah tutorial versi lama (v1.0 & v1.1) → versi baru */
const LEGACY_STEPS: Record<string, TutorialStep> = {
  PLANT: 'INTERACTIVE_PLANT',
  WATER: 'INTERACTIVE_WATER',
  SLEEP: 'SLEEP_NEXT_DAY',
  DECOR_AND_FINISH: 'FINISH_GUIDE',
  VISIT_TOWN_SHOP: 'GO_TO_MOTORBIKE',
  SLEEP_AND_RECAP: 'SLEEP_NEXT_DAY',
  HARVEST_OPEN_KIOSK_SELL: 'HARVEST_AND_SELL',
  // langkah Surat & Riset versi lama → langkah Surat (v1.26: Surat & Riset kembali di awal praktik)
  OPEN_MAIL_QUEST: 'READ_MAIL',
  MARKET_RESEARCH: 'OPEN_RESEARCH',
};

const sanitizeTrend = (raw: unknown, level: number): MarketTrend => {
  const r = isObj(raw) ? raw : {};
  const allowed = unlockedCrops(level);
  const pickList = (v: unknown): CropId[] =>
    Array.isArray(v) ? v.filter((c): c is CropId => isCropId(c) && allowed.includes(c)).slice(0, 2) : [];
  const today = pickList(r.today);
  const tomorrow = pickList(r.tomorrow);
  return {
    today: today.length > 0 ? today : generateTrends(level),
    tomorrow: tomorrow.length > 0 ? tomorrow : generateTrends(level),
  };
};

// ---------------------------------------------------------------------------
// v1.6 — cuaca, surat, quest, pekerja (save lama: field belum ada → nilai aman)
// ---------------------------------------------------------------------------
const isWeather = (v: unknown): v is WeatherType => typeof v === 'string' && (WEATHER_ORDER as string[]).includes(v);
const QUEST_KINDS: QuestKind[] = ['plant', 'water', 'harvest', 'serve', 'earn', 'clear'];

const sanitizeWeather = (raw: unknown, day: number): WeatherState => {
  const r = isObj(raw) ? raw : {};
  if (!isWeather(r.current)) return { current: 'cerah', day: -1, changeAt: -1, next: null, lastHeavyDay: -99 }; // -1 → diundi ulang saat dimuat
  return {
    current: r.current,
    day: Math.floor(num(r.day, day)),
    changeAt: Math.floor(num(r.changeAt, -1)),
    next: isWeather(r.next) ? r.next : null,
    lastHeavyDay: Math.floor(num(r.lastHeavyDay, -99)),
  };
};

const legacyMailGuide = (id: string, kind: unknown): GuideId | null => {
  if (id === 'mail_invite_district') return 'guide_workers_lv5';
  if (id === 'mail_invite_harvester') return 'guide_harvester_and_speed_lv7';
  if (id.startsWith('mail_market_')) return 'highlight_grand_market';
  if (kind === 'visit') return 'highlight_friend_visit_mail';
  return null;
};

const sanitizeMail = (raw: unknown): MailItem[] =>
  Array.isArray(raw)
    ? raw
        .filter(isObj)
        .map((m) => ({
          id: str(m.id, `mail_${Math.random().toString(36).slice(2)}`, 60),
          kind: (m.kind === 'invite' || m.kind === 'info' || m.kind === 'event' || m.kind === 'visit' ? m.kind : 'daily') as MailItem['kind'],
          title: str(m.title, 'Surat dari Pak Tani', 80),
          body: str(m.body, '', 1200),
          day: Math.max(1, Math.floor(num(m.day, 1))),
          read: Boolean(m.read),
          createdAt: num(m.createdAt, Date.now()),
          // v1.11: surat fitur → panduan terkait (surat lama dipetakan dari id/jenisnya)
          ...(() => {
            const g = isGuideId(m.guide) ? m.guide : legacyMailGuide(str(m.id, '', 60), m.kind);
            return g ? { guide: g } : {};
          })(),
        }))
        .slice(0, 20)
    : [];

const sanitizeQuests = (raw: unknown): QuestBoard | null => {
  if (!isObj(raw) || !Array.isArray(raw.list)) return null;
  const list: DailyQuest[] = raw.list
    .filter(isObj)
    .filter((q) => typeof q.kind === 'string' && (QUEST_KINDS as string[]).includes(q.kind))
    .map((q) => {
      const target = Math.max(1, Math.floor(num(q.target, 1)));
      return {
        id: str(q.id, `q_${Math.random().toString(36).slice(2)}`, 60),
        kind: q.kind as QuestKind,
        cropId: isCropId(q.cropId) ? q.cropId : null,
        target,
        progress: Math.max(0, Math.min(target, Math.floor(num(q.progress, 0)))),
        rewardCoins: Math.max(0, Math.floor(num(q.rewardCoins, 30))),
        rewardExp: Math.max(0, Math.floor(num(q.rewardExp, 10))),
        claimed: Boolean(q.claimed),
      };
    })
    .slice(0, 3);
  if (list.length === 0) return null;
  return { day: Math.floor(num(raw.day, 0)), accepted: Boolean(raw.accepted), list, bonusClaimed: Boolean(raw.bonusClaimed) };
};

const sanitizeWorkers = (raw: unknown): Record<WorkerRole, WorkerState> => {
  const r = isObj(raw) ? raw : {};
  // v1.8 — speedLevel baru (save lama → Lv. 1), Rina (harvester) belum direkrut
  const one = (v: unknown): WorkerState =>
    isObj(v)
      ? { hired: Boolean(v.hired), active: v.active !== false, speedLevel: Math.min(3, Math.max(1, Math.floor(num(v.speedLevel, 1)))) as WorkerSpeedLevel }
      : { hired: false, active: true, speedLevel: 1 };
  return { planter: one(r.planter), waterer: one(r.waterer), seller: one(r.seller), harvester: one(r.harvester) };
};

const sanitizeFlags = (raw: unknown): GameFlags => {
  const r = isObj(raw) ? raw : {};
  return {
    inviteSent: Boolean(r.inviteSent),
    workerTutorialDone: Boolean(r.workerTutorialDone),
    districtVisited: Boolean(r.districtVisited),
    // save lama Lv. 7+ → false → surat Rina dikirim otomatis saat dimuat
    harvesterInviteSent: Boolean(r.harvesterInviteSent),
    // v1.9 — save lama Lv. 3+ → surat Toko Pupuk, Hewan & Kandang dikirim saat dimuat
    balaiMailSent: Boolean(r.balaiMailSent),
    // v1.23 — save lama: false → panduan 3 langkah di etalase tampil sekali untuk pemain lama juga
    hasSeenKioskCounterTutorial: Boolean(r.hasSeenKioskCounterTutorial),
  };
};

const sanitizeProgress = (raw: unknown): PlayerProgress => {
  const r = isObj(raw) ? raw : {};
  const legacy = !isObj(r.upgrades);
  const totalSales = Math.max(0, Math.floor(num(r.totalSales, 0)));
  const dayCount = Math.max(1, Math.floor(num(r.dayCount, 1)));
  // Save lama: EXP awal diperkirakan dari riwayat penjualan & hari bermain
  const exp = Math.max(0, Math.floor(num(r.exp, legacy ? totalSales * 12 + (dayCount - 1) * 25 : 0)));
  const level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(num(r.level, levelForExp(exp)))));
  const upRaw = isObj(r.upgrades) ? r.upgrades : {};
  const upgrades = defaultUpgrades();
  (Object.keys(upgrades) as UpgradeStat[]).forEach((k) => {
    upgrades[k] = Math.min(5, Math.max(1, Math.floor(num(upRaw[k], 1))));
  });
  // pemain lama sudah punya ember 10 — jangan dikurangi
  if (legacy) upgrades.waterMax = Math.max(upgrades.waterMax, 2);
  const waterMax = upgradeValue('waterMax', upgrades.waterMax);
  const todayRaw = isObj(r.today) ? r.today : {};
  const salesRaw = isObj(todayRaw.sales) ? todayRaw.sales : {};
  const sales: DailyStats['sales'] = {};
  Object.keys(salesRaw).forEach((k) => {
    const v = salesRaw[k];
    if ((isCropId(k) || k === 'telur') && isObj(v)) sales[k] = { qty: Math.max(0, num(v.qty, 0)), coins: Math.max(0, num(v.coins, 0)) };
  });
  return {
    coins: Math.max(0, Math.floor(num(r.coins, 150))),
    seeds: sanitizeCounter(r.seeds),
    harvest: sanitizeCounter(r.harvest),
    water: Math.max(0, Math.min(waterMax, Math.floor(num(r.water, 0)))),
    waterMax,
    dayCount,
    tutorialCompleted: Boolean(r.tutorialCompleted),
    likedFarmIds: Array.isArray(r.likedFarmIds) ? r.likedFarmIds.filter((x): x is string => typeof x === 'string') : [],
    totalSales,
    level,
    exp,
    upgrades,
    marketTrend: sanitizeTrend(r.marketTrend, level),
    kioskOpen: legacy ? true : Boolean(r.kioskOpen),
    today: {
      coins: Math.max(0, num(todayRaw.coins, 0)),
      harvested: Math.max(0, num(todayRaw.harvested, 0)),
      customers: Math.max(0, num(todayRaw.customers, 0)),
      exp: Math.max(0, num(todayRaw.exp, 0)),
      sales,
    },
    weather: sanitizeWeather(r.weather, dayCount),
    mail: sanitizeMail(r.mail),
    quests: sanitizeQuests(r.quests),
    workers: sanitizeWorkers(r.workers),
    workerSeedPref: isCropId(r.workerSeedPref) ? r.workerSeedPref : 'auto',
    // Save lama Lv. 5+: inviteSent=false → surat undangan dikirim otomatis saat dimuat
    flags: sanitizeFlags(r.flags),
    ...sanitizeWave2(r, sanitizeCounter(r.harvest), Math.max(0, Math.floor(num(r.coins, 150)))),
  };
};

// ---------------------------------------------------------------------------
// v1.9 — Panen Emas, Telur, Pupuk, Pet, Kandang, statistik & pencapaian (save lama → nilai aman)
// ---------------------------------------------------------------------------
const ACH_IDS: AchievementId[] = [
  'petani_pemula',
  'tangan_emas',
  'pengusaha_kios',
  'favorit_vip',
  'bos_pertanian',
  'arsitek_kebun',
  'sultan_tropis',
  'penakluk_pasar_raya',
  'kolektor_buah',
  'sahabat_hewan',
];
const dayKeyMap = (raw: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!isObj(raw)) return out;
  // simpan hanya entri valid & yang masih relevan (≤ 60 kebun terakhir)
  (Object.entries(raw).filter(([k, v]) => isFarmCode(k) && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) as Array<[string, string]>)
    .sort((a, b) => (a[1] < b[1] ? 1 : -1))
    .slice(0, 60)
    .forEach(([k, v]) => {
      out[k] = v;
    });
  return out;
};

const sanitizeOnline = (raw: unknown): OnlineIdentity => {
  if (!isObj(raw) || !isFarmCode(raw.farmCode) || typeof raw.ownerToken !== 'string' || raw.ownerToken.length < 16) return freshOnlineIdentity();
  return {
    farmCode: raw.farmCode,
    ownerToken: raw.ownerToken.slice(0, 64),
    codeConfirmed: Boolean(raw.codeConfirmed),
    lastSyncAt: Math.max(0, num(raw.lastSyncAt, 0)),
    syncedHash: typeof raw.syncedHash === 'string' ? raw.syncedHash.slice(0, 40) : '',
    lastClaimAt: Math.max(0, num(raw.lastClaimAt, 0)),
    likedOn: dayKeyMap(raw.likedOn),
    wateredOn: dayKeyMap(raw.wateredOn),
  };
};

const sanitizeWave2 = (r: Record<string, unknown>, harvest: CropCounter, coins: number) => {
  const golden = sanitizeCounter(r.goldenHarvest);
  (Object.keys(golden) as CropId[]).forEach((k) => {
    golden[k] = Math.min(golden[k], harvest[k]); // emas selalu bagian dari stok panen
  });
  const fRaw = isObj(r.fertilizer) ? r.fertilizer : {};
  const petRaw = isObj(r.pet) ? r.pet : null;
  const pet: PetState | null =
    petRaw && (petRaw.kind === 'kucing' || petRaw.kind === 'shiba')
      ? { kind: petRaw.kind, name: str(petRaw.name, petRaw.kind === 'kucing' ? 'Oyen' : 'Shiro', 14), lastPetDay: Math.floor(num(petRaw.lastPetDay, 0)) }
      : null;
  const coopRaw = isObj(r.coop) ? r.coop : {};
  const st = isObj(r.stats) ? r.stats : {};
  const harvested = emptyProduceCounter();
  const hRaw = isObj(st.harvested) ? st.harvested : {};
  (Object.keys(harvested) as Array<keyof typeof harvested>).forEach((k) => {
    harvested[k] = Math.max(0, Math.floor(num(hRaw[k], 0)));
  });
  const goldenEver = Array.isArray(st.goldenEver) ? st.goldenEver.filter(isCropId) : [];
  return {
    goldenHarvest: golden,
    eggs: Math.max(0, Math.floor(num(r.eggs, 0))),
    fertilizer: { subur: Math.max(0, Math.floor(num(fRaw.subur, 0))), emas: Math.max(0, Math.floor(num(fRaw.emas, 0))) },
    pet,
    coop: { eggs: Math.max(0, Math.min(12, Math.floor(num(isObj(coopRaw) ? coopRaw.eggs : 0, 0)))), lastEggDay: Math.floor(num(isObj(coopRaw) ? coopRaw.lastEggDay : 0, 0)) },
    stats: {
      harvestTimes: Math.max(0, Math.floor(num(st.harvestTimes, 0))),
      harvested,
      goldenEver,
      goldenTotal: Math.max(0, Math.floor(num(st.goldenTotal, 0))),
      vipServed: Math.max(0, Math.floor(num(st.vipServed, 0))),
      // save lama: belum tercatat → mulai dari koin yang sedang dimiliki
      coinsEarned: Math.max(0, Math.floor(num(st.coinsEarned, coins))),
      marketDaySales: Math.max(0, Math.floor(num(st.marketDaySales, 0))),
    } as LifetimeStats,
    achClaimed: Array.isArray(r.achClaimed) ? r.achClaimed.filter((x): x is AchievementId => typeof x === 'string' && (ACH_IDS as string[]).includes(x)) : [],
    decorUnlocked: Array.isArray(r.decorUnlocked) ? r.decorUnlocked.filter((x): x is DecorItemId => typeof x === 'string' && x in DECOR_ITEMS) : [],
    // v1.10 — save lama tanpa identitas online → dibuatkan kode TA-XXXX & token baru
    online: sanitizeOnline(r.online),
    // v1.11 — panduan fitur; save lama (guideVersion 0) diturunkan dari progres saat dimuat
    seenFeatureGuides: isObj(r.seenFeatureGuides)
      ? (Object.fromEntries(Object.entries(r.seenFeatureGuides).filter(([k, v]) => isGuideId(k) && v === true)) as Record<string, boolean>)
      : {},
    guideVersion: Math.max(0, Math.floor(num(r.guideVersion, 0))),
    // v1.12 — save lama tanpa expVersion memakai kurva EXP lama → dipetakan ulang saat dimuat (level tak pernah turun)
    expVersion: Math.max(1, Math.floor(num(r.expVersion, 1))),
  };
};

const sanitizeTutorial = (raw: unknown): TutorialState => {
  const r = isObj(raw) ? raw : {};
  const rawStep = typeof r.step === 'string' ? r.step : 'MOVE';
  let step = TUTORIAL_STEPS.includes(rawStep as TutorialStep) ? (rawStep as TutorialStep) : (LEGACY_STEPS[rawStep] ?? 'MOVE');
  // v1.26 — save v1.25 yang berhenti di "Buka Surat" SETELAH penjualan pertama (sudah menyiram/memanen di tutorial):
  // langkah Surat kini ada di awal → lanjutkan ke Cek Tugas Harian, bukan mengulang dari langkah 2
  if (step === 'READ_MAIL' && (num(r.harvested, 0) > 0 || num(r.watered, 0) > 0)) step = 'CHECK_QUESTS';
  return {
    active: Boolean(r.active),
    step: r.awaitingReward === true ? 'FINISH_GUIDE' : step,
    boughtInTown: Boolean(r.boughtInTown),
    // v1.14 — fase bebas berkebun sampai 19:00 (save lama: false)
    freeFarm: r.freeFarm === true,
    freeFarmPrompt: r.freeFarmPrompt === true,
    harvested: Math.max(0, Math.min(99, Math.floor(num(r.harvested, 0)))),
    // v1.24 — save lama tanpa hitungan siram: 0 → progres dihitung ulang dari petak (tidak ada petak kering = selesai)
    watered: Math.max(0, Math.min(99, Math.floor(num(r.watered, 0)))),
  };
};

/** Jam: field baru clockMinutes, atau konversi dari timeOfDay (0..1) milik save lama */
const sanitizeClock = (raw: Record<string, unknown>): number => {
  const legacy = typeof raw.timeOfDay === 'number' ? raw.timeOfDay * 1440 : DAY_START;
  const v = Math.floor(num(raw.clockMinutes, legacy));
  return ((v % 1440) + 1440) % 1440;
};

// ---------------------------------------------------------------------------
// Base64 aman-Unicode
// ---------------------------------------------------------------------------
const toBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
};

const fromBase64 = (b64: string): string => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
};

const readJson = async <T>(key: string, fallback: T): Promise<T> => {
  const raw = await backend.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

// ---------------------------------------------------------------------------
// API publik
// ---------------------------------------------------------------------------
export const FarmApiService = {
  /** Ganti backend (Supabase / Laravel REST) tanpa mengubah pemanggil */
  useBackend(next: KeyValueBackend): void {
    backend = next;
  },

  hasSaveSync(): boolean {
    try {
      return window.localStorage.getItem(KEYS.save) !== null;
    } catch {
      return memoryFallback.has(KEYS.save);
    }
  },

  async saveFarm(save: SaveGame): Promise<void> {
    const payload: SaveGame = { ...save, savedAt: Date.now(), farm: { ...save.farm, updatedAt: Date.now() } };
    await backend.set(KEYS.save, JSON.stringify(payload));
  },

  async loadMyFarm(): Promise<SaveGame | null> {
    const raw = await readJson<unknown>(KEYS.save, null);
    if (!isObj(raw)) return null;
    try {
      // v1.16: dekorasi yang dihapus dari game (Saluran Air) dibuang oleh sanitizeFarm → kembalikan koinnya
      const removed = countRemovedDecor(raw.farm);
      return {
        saveVersion: 1,
        farm: sanitizeFarm(raw.farm),
        progress: sanitizeProgress(raw.progress),
        tutorial: sanitizeTutorial(raw.tutorial),
        clockMinutes: sanitizeClock(raw),
        savedAt: num(raw.savedAt, Date.now()),
        ...(removed.count > 0 ? { legacyRefund: removed } : {}),
      };
    } catch {
      return null;
    }
  },

  async peekSaveSummary(): Promise<{ farmName: string; dayCount: number } | null> {
    const raw = await readJson<unknown>(KEYS.save, null);
    if (!isObj(raw) || !isObj(raw.farm)) return null;
    const p = isObj(raw.progress) ? raw.progress : {};
    return { farmName: str(raw.farm.farmName, 'Kebunku', 24), dayCount: Math.max(1, Math.floor(num(p.dayCount, 1))) };
  },

  async deleteSave(): Promise<void> {
    await backend.remove(KEYS.save);
  },

  loadSettings(): GameSettings {
    try {
      const raw = window.localStorage.getItem(KEYS.settings);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const p = JSON.parse(raw) as Partial<GameSettings>;
      return {
        bgmVolume: Math.min(1, Math.max(0, num(p.bgmVolume, DEFAULT_SETTINGS.bgmVolume))),
        sfxVolume: Math.min(1, Math.max(0, num(p.sfxVolume, DEFAULT_SETTINGS.sfxVolume))),
        muted: Boolean(p.muted),
        quality: p.quality === 'low' || p.quality === 'high' || p.quality === 'medium' ? p.quality : DEFAULT_SETTINGS.quality,
        controlMode:
          p.controlMode === 'joystick' || p.controlMode === 'tap' || p.controlMode === 'both' ? p.controlMode : 'both',
        showPerf: typeof p.showPerf === 'boolean' ? p.showPerf : true,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  },

  saveSettings(s: GameSettings): void {
    try {
      window.localStorage.setItem(KEYS.settings, JSON.stringify(s));
    } catch {
      // abaikan (mode privat)
    }
  },

  async getCommunityFarms(): Promise<Array<{ summary: CommunityFarmSummary; farm: FarmData }>> {
    const likes = await readJson<Record<string, number>>(KEYS.likes, {});
    const now = Date.now();
    return COMMUNITY_PRESETS.map((p) => {
      const farm = clearInteriorObstacles(buildPresetFarm(p, now));
      const total = p.likes + (likes[p.farmId] ?? 0);
      return {
        farm: { ...farm, likes: total },
        summary: {
          farmId: p.farmId,
          farmName: p.farmName,
          ownerName: p.ownerName,
          level: p.level,
          canopyColorHex: p.canopyColorHex,
          likes: total,
          description: p.description,
          highlights: p.highlights,
        },
      };
    });
  },

  /** Kebun preset untuk diorama Main Menu (sinkron, tanpa likes) */
  getDioramaFarm(): FarmData {
    return clearInteriorObstacles(buildPresetFarm(COMMUNITY_PRESETS[0], Date.now()));
  },

  async toggleLike(farmId: string, like: boolean): Promise<number> {
    const likes = await readJson<Record<string, number>>(KEYS.likes, {});
    const cur = likes[farmId] ?? 0;
    likes[farmId] = Math.max(0, cur + (like ? 1 : -1));
    await backend.set(KEYS.likes, JSON.stringify(likes));
    return likes[farmId];
  },

  async recordVisitWaterHelp(farmId: string): Promise<number> {
    const help = await readJson<Record<string, number>>(KEYS.help, {});
    help[farmId] = (help[farmId] ?? 0) + 1;
    await backend.set(KEYS.help, JSON.stringify(help));
    return help[farmId];
  },

  exportFarmCode(farm: FarmData): string {
    const compact = { ...farm, gridObjects: farm.gridObjects.map((o) => (o.crop ? o : { ...o, crop: null })) };
    return CODE_PREFIX + toBase64(JSON.stringify(compact));
  },

  importFarmCode(code: string): FarmData {
    const trimmed = code.trim();
    if (!trimmed) throw new Error('Kode kebun masih kosong.');
    let json: string;
    try {
      if (trimmed.startsWith('{')) json = trimmed;
      else json = fromBase64(trimmed.startsWith(CODE_PREFIX) ? trimmed.slice(CODE_PREFIX.length) : trimmed);
    } catch {
      throw new Error('Kode tidak bisa dibaca. Pastikan disalin utuh.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error('Isi kode bukan data kebun yang valid.');
    }
    return sanitizeFarm(parsed);
  },
};

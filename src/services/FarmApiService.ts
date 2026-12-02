import {
  COMMUNITY_PRESETS,
  CROPS,
  DAY_START,
  DECOR_ITEMS,
  GRID_SIZE,
  MAX_LEVEL,
  buildPresetFarm,
  cellIndex,
  defaultUpgrades,
  emptyCropCounter,
  generateTrends,
  levelForExp,
  unlockedCrops,
  upgradeValue,
} from '../data/catalog';
import { clearInteriorObstacles } from '../systems/Wilderness';
import { WEATHER_ORDER } from '../systems/Weather';
import type {
  DailyQuest,
  GameFlags,
  MailItem,
  QuestBoard,
  QuestKind,
  WeatherState,
  WeatherType,
  WorkerRole,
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
  'OPEN_MAIL_QUEST',
  'MARKET_RESEARCH',
  'GO_TO_MOTORBIKE',
  'BUY_SEED_IN_TOWN',
  'RETURN_HOME_MOTORBIKE',
  'INTERACTIVE_PLANT',
  'INTERACTIVE_WATER',
  'HARVEST_AND_SELL',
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

const sanitizeMail = (raw: unknown): MailItem[] =>
  Array.isArray(raw)
    ? raw
        .filter(isObj)
        .map((m) => ({
          id: str(m.id, `mail_${Math.random().toString(36).slice(2)}`, 60),
          kind: (m.kind === 'invite' || m.kind === 'info' ? m.kind : 'daily') as MailItem['kind'],
          title: str(m.title, 'Surat dari Pak Tani', 80),
          body: str(m.body, '', 1200),
          day: Math.max(1, Math.floor(num(m.day, 1))),
          read: Boolean(m.read),
          createdAt: num(m.createdAt, Date.now()),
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
  const one = (v: unknown): WorkerState => (isObj(v) ? { hired: Boolean(v.hired), active: v.active !== false } : { hired: false, active: true });
  return { planter: one(r.planter), waterer: one(r.waterer), seller: one(r.seller) };
};

const sanitizeFlags = (raw: unknown): GameFlags => {
  const r = isObj(raw) ? raw : {};
  return { inviteSent: Boolean(r.inviteSent), workerTutorialDone: Boolean(r.workerTutorialDone), districtVisited: Boolean(r.districtVisited) };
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
    if (isCropId(k) && isObj(v)) sales[k] = { qty: Math.max(0, num(v.qty, 0)), coins: Math.max(0, num(v.coins, 0)) };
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
  };
};

const sanitizeTutorial = (raw: unknown): TutorialState => {
  const r = isObj(raw) ? raw : {};
  const rawStep = typeof r.step === 'string' ? r.step : 'MOVE';
  const step = TUTORIAL_STEPS.includes(rawStep as TutorialStep) ? (rawStep as TutorialStep) : (LEGACY_STEPS[rawStep] ?? 'MOVE');
  return { active: Boolean(r.active), step: r.awaitingReward === true ? 'FINISH_GUIDE' : step, boughtInTown: Boolean(r.boughtInTown) };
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
      return {
        saveVersion: 1,
        farm: sanitizeFarm(raw.farm),
        progress: sanitizeProgress(raw.progress),
        tutorial: sanitizeTutorial(raw.tutorial),
        clockMinutes: sanitizeClock(raw),
        savedAt: num(raw.savedAt, Date.now()),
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

import { create } from 'zustand';
import {
  CANOPY_COLORS,
  CROPS,
  CROP_ORDER,
  DAY_START,
  DECOR_ITEMS,
  EXP_REWARD,
  FARM_ARRIVE_PATH,
  FARM_DEPART_PATH,
  FARM_DISMOUNT,
  FENCE_LEVELS,
  GATE_XS,
  HOUSE_INSIDE_SPOT,
  KIOSK_CLOSE,
  KIOSK_RECT,
  LEVEL_COIN_REWARD,
  LEVEL_EXP,
  MAX_LEVEL,
  CLOCK_MS_PER_10MIN,
  NPC_LANE_Z,
  NPC_SPAWN_XS,
  OBSTACLES,
  PLAYER_SPAWN_HOME,
  PLAYER_SPAWN_VISIT,
  QUEUE_SLOTS,
  RESERVED_CELLS,
  TOWN_ARRIVE_PATH,
  TOWN_DEPART_PATH,
  TOWN_DISMOUNT,
  TOWN_SHOPS,
  TUTORIAL_EXP,
  TUTORIAL_REWARD,
  UPGRADES,
  UPGRADE_COST,
  cellIndex,
  cellX,
  cellZ,
  createStarterFarm,
  createStarterProgress,
  cropsUnlockedAt,
  emptyDailyStats,
  generateTrends,
  isInsideFence,
  makeId,
  trendPrice,
  unlockedCrops,
  upgradeValue,
  isKioskHours,
  rollYield,
  MINUTE_GROWTH_SEC,
  DISTRICT_ARRIVE_PATH,
  DISTRICT_DEPART_PATH,
  DISTRICT_DISMOUNT,
  WORKER_HOME_SPOTS,
} from '../data/catalog';
import { QUEST_BONUS, claimableCount, generateDailyQuests, makeDailyMail, makeInviteMail, questDone, questText } from '../data/dailyQuests';
import { DISTRICT_UNLOCK_LEVEL, WORKERS, WORKER_ORDER } from '../data/workers';
import { computeClearOptions, describeCounts, obstaclesInsideFence, type ClearOptionId } from '../systems/BulkClear';
import { WEATHER_INFO, isRainy, planDayWeather } from '../systems/Weather';
import { workerRuntime } from '../systems/WorkerRuntime';
import { FarmApiService } from '../services/FarmApiService';
import { cropProgress, secondsLeft } from '../systems/CropMath';
import { objectMapOf, rectDistance } from '../systems/FarmIndex';
import { CELL_BLOCKED, gridOccupancy } from '../systems/GridOccupancy';
import { resolveInteraction } from '../systems/Interactions';
import { stopWaterHold } from '../systems/Gestures';
import { NPC_PATIENCE_MS, NPC_SERVED_MS, NPC_SPAWN_MS, arriveDurationMs, leaveDurationMs } from '../systems/NpcPaths';
import {
  cameraRuntime,
  emitParticles,
  envRuntime,
  holdRuntime,
  playActionAnim,
  playerRuntime,
  setPlayerPath,
  startSkyTransition,
  teleportPlayer,
} from '../systems/runtime';
import { SoundEngine } from '../systems/SoundEngine';
import { beginTravel, travelRuntime } from '../systems/Travel';
import { projectToScreen } from '../systems/ScreenProject';
import { npcPose, type NpcPose } from '../systems/NpcPaths';
import { getActiveObstacles } from '../systems/Wilderness';
import type {
  ChatLine,
  CommunityFarmSummary,
  CropId,
  MailItem,
  QuestBoard,
  QuestKind,
  WorkerRole,
  GameLocation,
  RecapData,
  UpgradeStat,
  DecorItemId,
  DecorTab,
  DecorUIState,
  FarmData,
  FloatingText,
  GameMode,
  GameSettings,
  GridObject,
  Interaction,
  ModalId,
  NpcLook,
  NpcOrder,
  NpcState,
  PlayerProgress,
  Rotation,
  SaveGame,
  Screen,
  Toast,
  ToastTone,
  TutorialEvent,
  TutorialState,
  TutorialStep,
} from '../types/game';

// ============================================================================
// Tipe store
// ============================================================================
export interface CommunityEntry {
  summary: CommunityFarmSummary;
  farm: FarmData;
}

export interface GameStore {
  screen: Screen;
  mode: GameMode;
  hasSave: boolean;
  saveSummary: { farmName: string; dayCount: number } | null;

  farm: FarmData;
  progress: PlayerProgress;
  tutorial: TutorialState;
  settings: GameSettings;
  menuFarm: FarmData;
  visitFarm: FarmData | null;
  visitHelps: number;
  community: CommunityEntry[];

  npcs: NpcState[];
  lastNpcSpawnAt: number;
  interaction: Interaction | null;
  selectedObstacle: number | null;
  sleeping: boolean;

  location: GameLocation;
  clockMinutes: number;
  traveling: boolean;
  travelOverlay: boolean;
  /** tujuan perjalanan motor yang sedang berlangsung (untuk teks layar transisi) */
  travelTo: GameLocation | null;
  /** antrean pelanggan kebun sendiri yang disimpan selama berkunjung ke kebun tetangga */
  homeNpcs: NpcState[] | null;
  plantGesture: { cell: number; cropId: CropId } | null;
  recap: RecapData | null;
  levelUps: number[];
  chat: ChatLine | null;

  modals: Record<ModalId, boolean>;
  seedTargetCell: number | null;
  /** rintangan acuan untuk panel Bersihkan Lahan */
  bulkClearCell: number | null;
  /** surat yang sedang dibaca di Kotak Surat */
  mailOpenId: string | null;
  /** mini-tutorial rekrut pekerja (kunjungan pertama ke Distrik Pak Tani) */
  workerTut: WorkerTutStep;
  /** mini-tutorial panel rekrut: 0 Penanam · 1 Penyiram · 2 Penjual · 3 rekrut/tutup */
  workerTutCard: number;
  /** popover info HUD yang terbuka (ketuk pill Level / Jam-Cuaca) */
  hudPop: 'level' | 'weather' | null;
  /** hari terakhir Riset Pasar dibuka (badge oranye di tombol Riset) */
  researchSeenDay: number;
  decor: DecorUIState;
  toasts: Toast[];
  floatingTexts: FloatingText[];

  // --- meta / menu
  bootstrap: () => void;
  startNewGame: (farmName: string) => void;
  continueGame: () => Promise<void>;
  returnToMenu: () => void;
  saveNow: (silent?: boolean) => Promise<void>;
  openModal: (id: ModalId) => void;
  closeModal: (id: ModalId) => void;
  updateSettings: (patch: Partial<GameSettings>) => void;

  // --- gameplay
  refreshInteraction: () => void;
  /** Jalankan aksi kontekstual. expectedKey = kunci aksi yang tertera di tombol saat ditekan (validasi ganda). */
  performInteraction: (expectedKey?: string) => void;
  /** Kosongkan aksi kontekstual, hentikan tahan-siram, tutup panel geser-tanam, lepas semua kunci interaksi */
  resetInteractionState: () => void;
  openSeedPicker: (cell: number | null) => void;
  buySeed: (cropId: CropId, qty: number) => void;
  plantCrop: (cell: number, cropId: CropId) => void;
  waterCell: (cell: number) => void;
  harvestCell: (cell: number) => void;
  fetchWater: () => void;
  enterHouse: () => void;
  exitHouse: () => void;
  sleep: () => void;
  clearObstacle: (cell: number) => void;
  expandFence: () => void;
  serveCustomer: (npcId?: string) => void;
  sprinklerTick: () => void;
  tickNpcs: () => void;
  tapGround: (x: number, z: number, dirX?: number, dirZ?: number) => void;
  tapObstacle: (cell: number) => void;
  tapNpc: (npcId: string) => void;

  // --- dekor
  setMode: (mode: GameMode) => void;
  setDecorTab: (tab: DecorTab) => void;
  selectDecorItem: (id: DecorItemId | null) => void;
  rotateDecor: () => void;
  toggleErase: () => void;
  placeDecorAt: (x: number, z: number) => void;
  eraseAt: (x: number, z: number) => void;
  setCanopyColor: (hex: string) => void;
  setFarmName: (name: string) => void;

  // --- visit
  loadCommunity: () => Promise<void>;
  startVisit: (farm: FarmData) => void;
  visitRandom: () => Promise<void>;
  visitByCode: (code: string) => boolean;
  goHome: () => void;
  toggleLike: () => void;
  helpWater: (cell: number) => void;
  exportMyFarmCode: () => string;

  // --- jam, ekonomi, progresi
  clockTick: (dtMs: number) => void;
  gainExp: (amount: number, x?: number, z?: number) => void;
  toggleKiosk: () => void;
  openResearch: () => void;
  buyUpgrade: (stat: UpgradeStat) => void;
  startPlantGesture: (cell: number, cropId: CropId) => void;
  cancelPlantGesture: () => void;
  finishRecap: () => void;
  startNewDay: (reason: 'sleep' | 'natural', skippedMinutes: number) => void;
  dismissLevelUp: () => void;
  /** Tombol "Naik Motor": di kebun membuka pilihan tujuan, di kota/distrik langsung pulang */
  rideMotor: () => void;
  /** Berangkat naik motor ke tujuan tertentu */
  departTo: (dest: GameLocation) => void;
  talkToShop: (index: number) => void;

  // --- v1.6: cuaca, surat & quest, bersih massal, pekerja
  weatherTick: () => void;
  openMailbox: () => void;
  readMail: (id: string) => void;
  acceptDailyQuests: () => void;
  claimQuest: (id: string) => void;
  claimQuestBonus: () => void;
  openBulkClear: (cell: number) => void;
  executeBulkClear: (id: ClearOptionId) => void;
  talkToPakTani: () => void;
  setWorkerTut: (step: WorkerTutStep) => void;
  nextWorkerTutCard: () => void;
  setHudPop: (pop: 'level' | 'weather' | null) => void;
  hireWorker: (role: WorkerRole) => void;
  setWorkerActive: (role: WorkerRole, active: boolean) => void;
  setWorkerSeedPref: (pref: CropId | 'auto') => void;
  workerPlant: (cell: number, cropId: CropId) => boolean;
  workerWater: (cell: number) => boolean;
  workerServe: () => boolean;
  workerOpenKiosk: () => void;

  // --- tutorial
  tutorialEvent: (evt: TutorialEvent) => void;
  /** tombol "Lanjut" pada tur tombol HUD */
  tutorialNext: () => void;
  claimTutorialReward: () => void;
  skipTutorial: () => void;
  restartTutorial: () => void;

  // --- notifikasi
  pushToast: (text: string, tone?: ToastTone) => void;
  addFloatingText: (text: string, x: number, z: number, color?: string, y?: number) => void;
}

// ============================================================================
// Helper murni
// ============================================================================
export const TUTORIAL_ORDER: TutorialStep[] = [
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
/** Langkah tur HUD: maju dengan tombol "Lanjut" */
export const TOUR_STEPS: TutorialStep[] = ['TOUR_INFO', 'TOUR_RESOURCES', 'TOUR_MAIL_QUEST', 'TOUR_RESEARCH', 'TOUR_MODES', 'TOUR_CAMERA', 'TOUR_CONTROLS'];
const TUTORIAL_EVENT_FOR: Partial<Record<TutorialStep, TutorialEvent>> = {
  TOUR_INFO: 'tour_next',
  TOUR_RESOURCES: 'tour_next',
  TOUR_MAIL_QUEST: 'tour_next',
  TOUR_RESEARCH: 'tour_next',
  TOUR_MODES: 'tour_next',
  TOUR_CAMERA: 'tour_next',
  TOUR_CONTROLS: 'tour_next',
  MOVE: 'moved',
  OPEN_MAIL_QUEST: 'quests_opened',
  MARKET_RESEARCH: 'research_opened',
  GO_TO_MOTORBIKE: 'arrived_town',
  BUY_SEED_IN_TOWN: 'seed_bought',
  RETURN_HOME_MOTORBIKE: 'returned_home',
  INTERACTIVE_PLANT: 'planted',
  INTERACTIVE_WATER: 'watered',
  HARVEST_AND_SELL: 'sold',
  SLEEP_NEXT_DAY: 'slept',
};
const freshTutorial = (active: boolean): TutorialState => ({ active, step: 'TOUR_INFO', boughtInTown: false });

// Lini masa perjalanan motor (ms sejak tombol Berangkat ditekan)
const TRAVEL_MOUNT_MS = 350;
const TRAVEL_DEPART_MS = 2100;
const TRAVEL_OVERLAY_AT = TRAVEL_MOUNT_MS + Math.round(TRAVEL_DEPART_MS * 0.8);
const TRAVEL_SWITCH_AT = TRAVEL_OVERLAY_AT + 400;
const TRAVEL_ARRIVE_DELAY_MS = 450;
const TRAVEL_ARRIVE_MS = 2300;
export const TRAVEL_DONE_AT = TRAVEL_SWITCH_AT + TRAVEL_ARRIVE_DELAY_MS + TRAVEL_ARRIVE_MS + 250;

/** Mini-tutorial rekrut pekerja: sambutan → bicara dengan Pak Tani → pilih pekerja → selesai */
export type WorkerTutStep = 'off' | 'welcome' | 'talk' | 'hire' | 'hired';

/** Tambah progres quest harian (murni). Hanya tercatat setelah surat harian dibaca/diterima. */
const bumpQuests = (board: QuestBoard | null, kind: QuestKind, amount: number, crop: CropId | null = null): QuestBoard | null => {
  if (!board || !board.accepted || amount <= 0) return board;
  let changed = false;
  const list = board.list.map((q) => {
    if (q.kind !== kind || q.claimed || q.progress >= q.target) return q;
    if (q.cropId && q.cropId !== crop) return q;
    changed = true;
    return { ...q, progress: Math.min(q.target, q.progress + amount) };
  });
  return changed ? { ...board, list } : board;
};

/** Surat harian + 3 quest untuk hari `day` (surat lama >3 hari dibuang, maks. 20 surat) */
const deliverDaily = (progress: PlayerProgress, farm: FarmData, day: number): Pick<PlayerProgress, 'quests' | 'mail'> => {
  const board = generateDailyQuests({ day, level: progress.level, obstaclesInside: obstaclesInsideFence(farm).size, trend: progress.marketTrend.today });
  const mail: MailItem[] = [makeDailyMail(day, board), ...progress.mail.filter((m) => m.id !== `mail_daily_${day}` && (m.kind !== 'daily' || day - m.day < 3))].slice(0, 20);
  return { quests: board, mail };
};

export const unreadMailCount = (p: PlayerProgress): number => p.mail.filter((m) => !m.read).length;
export const questClaimable = (p: PlayerProgress): number => claimableCount(p.quests);
export const hiredWorkers = (p: PlayerProgress): WorkerRole[] => (Object.keys(p.workers) as WorkerRole[]).filter((r) => p.workers[r].hired);
export const districtUnlocked = (p: PlayerProgress): boolean => p.level >= DISTRICT_UNLOCK_LEVEL;

/** Kios efektif buka: sakelar BUKA + jam operasional 06:00–18:59 */
export const kioskIsOpen = (s: Pick<GameStore, 'progress' | 'clockMinutes'>): boolean => s.progress.kioskOpen && isKioskHours(s.clockMinutes);

const totalHarvest = (p: PlayerProgress): number => CROP_ORDER.reduce((a, c) => a + p.harvest[c], 0);

/** Modal besar yang menutupi layar: tutorial disembunyikan & aksi kontekstual dibekukan selama terbuka */
const BIG_MODALS: ModalId[] = [
  'settings',
  'howToPlay',
  'pause',
  'visit',
  'newGame',
  'research',
  'seedShop',
  'upgradeShop',
  'mail',
  'quests',
  'bulkClear',
  'fastTravel',
  'hireWorker',
  'workers',
];
export const bigModalOpen = (s: Pick<GameStore, 'modals' | 'recap' | 'levelUps'>): boolean =>
  s.recap !== null || s.levelUps.length > 0 || BIG_MODALS.some((id) => s.modals[id]);

/**
 * Pelanggan yang ditinggal (ke kota / berkunjung) tetap menunggu di antrean:
 * yang masih berjalan dianggap sudah tiba, kesabarannya dihitung ulang dari sekarang.
 */
const resumeQueue = (npcs: NpcState[], now: number): NpcState[] =>
  npcs
    .filter((n) => n.phase === 'SPAWNING' || n.phase === 'WALKING_TO_SLOT' || n.phase === 'WAITING')
    .map((n) => ({ ...n, phase: 'WAITING' as const, phaseStartedAt: now }));

const closedModals = (): Record<ModalId, boolean> => ({
  settings: false,
  howToPlay: false,
  pause: false,
  visit: false,
  newGame: false,
  seedPicker: false,
  inventory: false,
  research: false,
  seedShop: false,
  upgradeShop: false,
  mail: false,
  quests: false,
  bulkClear: false,
  fastTravel: false,
  hireWorker: false,
  workers: false,
});

export const selectActiveFarm = (s: Pick<GameStore, 'screen' | 'mode' | 'farm' | 'visitFarm' | 'menuFarm'>): FarmData => {
  if (s.screen === 'MAIN_MENU') return s.menuFarm;
  if (s.mode === 'visit' && s.visitFarm) return s.visitFarm;
  return s.farm;
};

const replaceObject = (farm: FarmData, cell: number, fn: (o: GridObject) => GridObject | null): FarmData => {
  const x = cellX(cell);
  const z = cellZ(cell);
  const next: GridObject[] = [];
  for (const o of farm.gridObjects) {
    if (o.x === x && o.z === z) {
      const r = fn(o);
      if (r) next.push(r);
    } else next.push(o);
  }
  return { ...farm, gridObjects: next, updatedAt: Date.now() };
};

const hashStr = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

const NPC_SHIRTS = ['#FF6B6B', '#4ECDC4', '#FFD93D', '#6A4C93', '#F4A261', '#2A9D8F', '#E76F51', '#90BE6D', '#577590'];
const NPC_PANTS = ['#264653', '#3D405B', '#6D597A', '#5E503F', '#2B2D42'];
const NPC_SKIN = ['#F2C9A0', '#E0A87E', '#C68642', '#8D5524', '#F1D3B3'];
const NPC_HAIR = ['#2B1B10', '#4A2C17', '#111111', '#7B4B2A', '#C9A66B'];
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

const randomLook = (): NpcLook => {
  const r = Math.random();
  return {
    shirt: pick(NPC_SHIRTS),
    pants: pick(NPC_PANTS),
    skin: pick(NPC_SKIN),
    hair: pick(NPC_HAIR),
    hat: r < 0.3 ? 'cap' : r < 0.55 ? 'straw' : r < 0.72 ? 'scarf' : 'none',
    hatColor: pick(['#E63946', '#2A9D8F', '#F4A261', '#FFFFFF', '#8338EC', '#E9C46A']),
  };
};

const generateOrder = (s: GameStore, ambient: boolean): NpcOrder => {
  if (ambient) {
    const c = pick(CROP_ORDER);
    return { cropId: c, qty: 1 + Math.floor(Math.random() * 3) };
  }
  const owned = CROP_ORDER.filter((c) => s.progress.harvest[c] > 0);
  if (s.tutorial.active && owned.length > 0) return { cropId: owned[0], qty: 1 };
  const allowed = unlockedCrops(s.progress.level);
  const trends = s.progress.marketTrend.today;
  const ownedTrend = owned.filter((c) => trends.includes(c));
  let cropId: CropId;
  const r = Math.random();
  if (ownedTrend.length > 0 && r < 0.55) cropId = pick(ownedTrend);
  else if (owned.length > 0 && r < 0.85) cropId = pick(owned);
  else if (trends.length > 0 && r < 0.93) cropId = pick(trends);
  else cropId = pick(allowed.length > 0 ? allowed : (['wortel'] as CropId[]));
  // panen kini menghasilkan beberapa buah sekaligus → pesanan 1–4 buah
  const have = s.progress.harvest[cropId];
  const qty = have > 0 ? 1 + Math.floor(Math.random() * Math.min(4, have)) : 1 + Math.floor(Math.random() * 2);
  return { cropId, qty };
};

const buildSave = (s: GameStore): SaveGame => ({
  saveVersion: 1,
  farm: s.farm,
  progress: s.progress,
  tutorial: s.tutorial,
  clockMinutes: Math.round(envRuntime.clock),
  savedAt: Date.now(),
});

const freePlacementCell = (farm: FarmData): number | null => {
  const bounds = FENCE_LEVELS[farm.fenceLevel].bounds;
  const objMap = objectMapOf(farm.gridObjects);
  const obstacles = getActiveObstacles(farm.wilderness);
  const candidates: Array<[number, number]> = [];
  for (let z = 28; z <= bounds.maxZ - 1; z++) for (let x = bounds.minX + 1; x <= bounds.maxX - 1; x++) candidates.push([x, z]);
  for (let z = bounds.minZ + 1; z < 28; z++) for (let x = bounds.minX + 1; x <= bounds.maxX - 1; x++) candidates.push([x, z]);
  for (const [x, z] of candidates) {
    const idx = cellIndex(x, z);
    if (RESERVED_CELLS.has(idx) || objMap.has(idx) || obstacles.has(idx)) continue;
    return idx;
  }
  return null;
};

export type PlacementCheck = { ok: true } | { ok: false; reason: string };

/** Validasi cepat (dipakai ghost preview tiap frame) */
export const checkPlacementQuick = (farm: FarmData, x: number, z: number): PlacementCheck => {
  const bounds = FENCE_LEVELS[farm.fenceLevel].bounds;
  if (!isInsideFence(bounds, x, z)) return { ok: false, reason: 'Harus di dalam pagar' };
  const idx = cellIndex(x, z);
  if (RESERVED_CELLS.has(idx)) return { ok: false, reason: 'Area ini dipakai bangunan atau jalan utama' };
  if (objectMapOf(farm.gridObjects).has(idx)) return { ok: false, reason: 'Petak sudah terisi' };
  if (getActiveObstacles(farm.wilderness).has(idx)) return { ok: false, reason: 'Bersihkan rintangan dulu' };
  return { ok: true };
};

type SetFn = (partial: Partial<GameStore>) => void;

/** Kirim Surat Undangan Distrik Pak Tani bila sudah Lv. 5+ dan belum pernah dikirim (juga untuk save lama) */
const sendInviteIfEligible = (get: () => GameStore, set: SetFn, toastDelayMs = 0): void => {
  const s = get();
  if (s.progress.level < DISTRICT_UNLOCK_LEVEL || s.progress.flags.inviteSent) return;
  const mail = makeInviteMail(s.progress.dayCount);
  set({
    progress: {
      ...s.progress,
      mail: [mail, ...s.progress.mail.filter((m) => m.id !== mail.id)].slice(0, 20),
      flags: { ...s.progress.flags, inviteSent: true },
    },
  });
  const show = () => {
    get().pushToast('✉️ Surat baru dari Pak Tani! Distrik Pertanian Pak Tani kini terbuka!', 'success');
    SoundEngine.play('pop');
  };
  if (toastDelayMs > 0) window.setTimeout(show, toastDelayMs);
  else show();
};

/** Penjualan ke 1 pelanggan (dipakai pemain & Joko si Penjual) — mengembalikan patch state */
const applySale = (s: GameStore, target: NpcState, now: number) => {
  const crop = target.order.cropId;
  const trending = s.progress.marketTrend.today.includes(crop);
  const earn = trendPrice(crop, s.progress.marketTrend) * target.order.qty;
  const prevSale = s.progress.today.sales[crop] ?? { qty: 0, coins: 0 };
  const progress: PlayerProgress = {
    ...s.progress,
    coins: s.progress.coins + earn,
    totalSales: s.progress.totalSales + 1,
    harvest: { ...s.progress.harvest, [crop]: s.progress.harvest[crop] - target.order.qty },
    today: {
      ...s.progress.today,
      coins: s.progress.today.coins + earn,
      customers: s.progress.today.customers + 1,
      sales: { ...s.progress.today.sales, [crop]: { qty: prevSale.qty + target.order.qty, coins: prevSale.coins + earn } },
    },
    quests: bumpQuests(bumpQuests(s.progress.quests, 'serve', 1), 'earn', earn),
  };
  const npcs = s.npcs.map((n) => (n.id === target.id ? { ...n, phase: 'SERVED' as const, phaseStartedAt: now } : n));
  return { progress, npcs, earn, trending };
};

/** Joko si Penjual sedang menjaga kios (kios tetap berjalan walau pemain pergi ke kota/distrik) */
const sellerOnDuty = (s: Pick<GameStore, 'progress' | 'tutorial'>): boolean =>
  s.progress.workers.seller.hired && s.progress.workers.seller.active && !s.tutorial.active;

const WEATHER_TOAST: Record<string, string> = {
  cerah: '☀️ Langit kembali cerah! Jangan lupa menyiram tanaman.',
  mendung: '⛅ Awan mendung datang. Sebentar lagi mungkin hujan.',
  gerimis: '🌦️ Gerimis turun — seluruh tanamanmu tersiram otomatis!',
  hujan: '🌧️ Hujan turun! Seluruh kebunmu tersiram otomatis.',
  hujan_deras: '⛈️ Hujan deras! Warga berteduh di rumah, tapi seluruh kebunmu tersiram otomatis!',
};

// ============================================================================
// Store
// ============================================================================
const initialSettings = FarmApiService.loadSettings();
const dioramaFarm = FarmApiService.getDioramaFarm();

let toastTimer = 0;
const tapPose: NpcPose = { x: 0, z: 0, dirX: 0, dirZ: 1, moving: false, jump: 0, appear: 1 };

export const useGameStore = create<GameStore>()((set, get) => ({
  screen: 'MAIN_MENU',
  mode: 'play',
  hasSave: false,
  saveSummary: null,

  farm: createStarterFarm('Kebun Ceria'),
  progress: createStarterProgress(),
  tutorial: freshTutorial(false),
  settings: initialSettings,
  menuFarm: dioramaFarm,
  visitFarm: null,
  visitHelps: 0,
  community: [],

  npcs: [],
  lastNpcSpawnAt: 0,
  interaction: null,
  selectedObstacle: null,
  sleeping: false,

  location: 'farm',
  clockMinutes: DAY_START,
  traveling: false,
  travelOverlay: false,
  travelTo: null,
  homeNpcs: null,
  plantGesture: null,
  recap: null,
  levelUps: [],
  chat: null,

  modals: closedModals(),
  seedTargetCell: null,
  bulkClearCell: null,
  mailOpenId: null,
  workerTut: 'off',
  workerTutCard: 0,
  hudPop: null,
  researchSeenDay: 0,
  decor: { tab: 'garden', selectedItem: null, rotation: 0, erase: false },
  toasts: [],
  floatingTexts: [],

  // ==========================================================================
  // Meta
  // ==========================================================================
  bootstrap: () => {
    const s = get().settings;
    SoundEngine.setVolumes(s.bgmVolume, s.sfxVolume, s.muted);
    const hasSave = FarmApiService.hasSaveSync();
    set({ hasSave });
    if (hasSave) {
      void FarmApiService.peekSaveSummary().then((summary) => set({ saveSummary: summary }));
    }
    envRuntime.timeOfDay = 0.58;
    teleportPlayer(PLAYER_SPAWN_HOME.x, PLAYER_SPAWN_HOME.z);
  },

  startNewGame: (farmName) => {
    const farm = createStarterFarm(farmName);
    const base = createStarterProgress();
    const progress: PlayerProgress = { ...base, ...deliverDaily(base, farm, 1) };
    workerRuntime.reset();
    teleportPlayer(PLAYER_SPAWN_HOME.x, PLAYER_SPAWN_HOME.z);
    playerRuntime.traveled = 0;
    playerRuntime.facing = Math.PI;
    envRuntime.clock = DAY_START;
    envRuntime.sleep.active = false;
    cameraRuntime.freeLook = false;
    cameraRuntime.targetZoom = 46;
    travelRuntime.active = false;
    set({
      farm,
      progress,
      tutorial: freshTutorial(true),
      location: 'farm',
      clockMinutes: DAY_START,
      traveling: false,
      travelOverlay: false,
      travelTo: null,
      homeNpcs: null,
      plantGesture: null,
      recap: null,
      levelUps: [],
      screen: 'PLAYING',
      mode: 'play',
      visitFarm: null,
      npcs: [],
      lastNpcSpawnAt: 0,
      modals: closedModals(),
      interaction: null,
      selectedObstacle: null,
      sleeping: false,
      bulkClearCell: null,
      mailOpenId: null,
      workerTut: 'off',
      hasSave: true,
      saveSummary: { farmName: farm.farmName, dayCount: 1 },
    });
    // hari baru: pekerja memindai ulang pekerjaan (timer berbasis delta, bukan jam → tak pernah "menunggu selamanya")
    workerRuntime.resetTargets();
    SoundEngine.play('morning');
    void get().saveNow(true);
  },

  continueGame: async () => {
    const save = await FarmApiService.loadMyFarm();
    if (!save) {
      get().pushToast('Simpanan tidak ditemukan. Mulai permainan baru, yuk!', 'warning');
      set({ hasSave: false, saveSummary: null });
      return;
    }
    teleportPlayer(PLAYER_SPAWN_HOME.x, PLAYER_SPAWN_HOME.z);
    playerRuntime.traveled = 0;
    envRuntime.clock = save.clockMinutes;
    envRuntime.sleep.active = false;
    travelRuntime.active = false;
    workerRuntime.reset();
    // Migrasi aman: surat & quest hari ini, cuaca hari ini (save lama belum punya)
    let progress = save.progress;
    const day = progress.dayCount;
    if (!progress.quests || progress.quests.day !== day) progress = { ...progress, ...deliverDaily(progress, save.farm, day) };
    if (progress.weather.day !== day) progress = { ...progress, weather: planDayWeather(day, progress.weather) };
    set({
      farm: save.farm,
      progress,
      tutorial: save.tutorial,
      location: 'farm',
      clockMinutes: Math.floor(save.clockMinutes / 10) * 10,
      traveling: false,
      travelOverlay: false,
      travelTo: null,
      homeNpcs: null,
      plantGesture: null,
      recap: null,
      levelUps: [],
      screen: 'PLAYING',
      mode: 'play',
      visitFarm: null,
      npcs: [],
      lastNpcSpawnAt: 0,
      modals: closedModals(),
      interaction: null,
      selectedObstacle: null,
      sleeping: false,
      bulkClearCell: null,
      mailOpenId: null,
      workerTut: 'off',
    });
    get().pushToast(`Selamat datang kembali di ${save.farm.farmName}!`, 'success');
    // Save lama yang sudah Lv. 5+ tapi belum menerima undangan → kirim sekarang
    sendInviteIfEligible(get, set, 1800);
  },

  returnToMenu: () => {
    const s = get();
    if (s.screen === 'PLAYING') void s.saveNow(true);
    envRuntime.timeOfDay = 0.58;
    envRuntime.sleep.active = false;
    travelRuntime.active = false;
    teleportPlayer(PLAYER_SPAWN_HOME.x, PLAYER_SPAWN_HOME.z);
    set({
      screen: 'MAIN_MENU',
      mode: 'play',
      location: 'farm',
      traveling: false,
      travelOverlay: false,
      travelTo: null,
      homeNpcs: null,
      plantGesture: null,
      recap: null,
      sleeping: false,
      visitFarm: null,
      npcs: [],
      modals: closedModals(),
      interaction: null,
      workerTut: 'off',
      menuFarm: FarmApiService.getDioramaFarm(),
      saveSummary: { farmName: s.farm.farmName, dayCount: s.progress.dayCount },
      hasSave: true,
    });
  },

  saveNow: async (silent = false) => {
    const s = get();
    if (s.screen !== 'PLAYING' && !silent) return;
    await FarmApiService.saveFarm(buildSave(s));
    set({ hasSave: true });
    if (!silent) {
      get().pushToast('Permainan tersimpan!', 'success');
      SoundEngine.play('pop');
    }
  },

  openModal: (id) => {
    SoundEngine.play('click');
    if (get().hudPop) set({ hudPop: null });
    if (BIG_MODALS.includes(id)) get().resetInteractionState();
    set((s) => ({ modals: { ...s.modals, [id]: true } }));
    if (id === 'visit') void get().loadCommunity();
    if (id === 'quests') get().tutorialEvent('quests_opened');
  },

  closeModal: (id) => {
    set((s) => ({ modals: { ...s.modals, [id]: false }, seedTargetCell: id === 'seedPicker' ? null : s.seedTargetCell }));
    if (BIG_MODALS.includes(id)) get().resetInteractionState();
    // Panel rekrut ditutup tanpa merekrut saat mini-tutorial → tandai selesai (koin mungkin belum cukup)
    if (id === 'hireWorker' && get().workerTut === 'hire') {
      const cur = get();
      const cheapest = WORKER_ORDER.filter((r) => !cur.progress.workers[r].hired).reduce((m, r) => Math.min(m, WORKERS[r].cost), Infinity);
      get().setWorkerTut('off');
      if (cur.progress.coins < cheapest) get().pushToast('Kumpulkan koin dulu, lalu kembali ke Balai Tani untuk merekrut pekerja!', 'info');
      else get().pushToast('Tutorial selesai. Bicara dengan Pak Tani kapan saja untuk merekrut pekerja.', 'info');
    }
  },

  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    SoundEngine.setVolumes(next.bgmVolume, next.sfxVolume, next.muted);
    FarmApiService.saveSettings(next);
    set({ settings: next });
  },

  // ==========================================================================
  // Gameplay
  // ==========================================================================
  refreshInteraction: () => {
    const s = get();
    // Modal besar / panel geser-tanam terbuka → tombol aksi netral (tak ada aksi basi yang tersisa)
    const next = bigModalOpen(s) || s.plantGesture ? null : resolveInteraction(s);
    const prev = s.interaction;
    if ((prev?.key ?? null) !== (next?.key ?? null)) set({ interaction: next });
  },

  resetInteractionState: () => {
    stopWaterHold();
    holdRuntime.active = false;
    holdRuntime.cell = -1;
    holdRuntime.progress = 0;
    const s = get();
    if (s.interaction !== null || s.plantGesture !== null || s.selectedObstacle !== null) {
      set({ interaction: null, plantGesture: null, selectedObstacle: null });
    }
  },

  performInteraction: (expectedKey) => {
    const s = get();
    if (s.sleeping || s.traveling || s.screen !== 'PLAYING' || bigModalOpen(s)) return;
    // Validasi ganda: hitung ulang dari nol; tolak bila target/peta sudah berbeda dari label yang ditekan
    const it = resolveInteraction(s);
    if (!it || (expectedKey !== undefined && it.key !== expectedKey)) {
      set({ interaction: it });
      return;
    }
    const activeMap = s.mode === 'visit' ? 'visit' : s.location;
    // (scope 'district' = Distrik Pertanian Pak Tani)
    if (it.scope !== activeMap) {
      set({ interaction: null });
      return;
    }
    switch (it.kind) {
      case 'plant':
        s.openSeedPicker(it.cell);
        break;
      case 'water':
        // siram kini interaktif (tekan & tahan) — ditangani Gestures.ts
        break;
      case 'harvest':
        s.harvestCell(it.cell);
        break;
      case 'growing': {
        const obj = objectMapOf(s.farm.gridObjects).get(it.cell);
        if (obj?.crop) s.pushToast(`Sabar ya, ${CROPS[obj.crop.cropId].name} siap dalam ±${secondsLeft(obj.crop, Date.now())} detik.`);
        SoundEngine.play('click');
        break;
      }
      case 'fetch_water':
        s.fetchWater();
        break;
      case 'enter_house':
        s.enterHouse();
        break;
      case 'exit_house':
        s.exitHouse();
        break;
      case 'sleep':
        if (it.enabled) s.sleep();
        else {
          s.pushToast('Ini kasur tuan rumah. Tidur di rumahmu sendiri, ya!', 'warning');
          SoundEngine.play('error');
        }
        break;
      case 'clear':
        // Panel Bersihkan Lahan (1 objek / 3×3 / baris / semua) — bukan langsung hapus 1 objek
        s.openBulkClear(it.cell);
        break;
      case 'expand':
        if (FENCE_LEVELS[s.farm.fenceLevel].upgradeCost === null) {
          s.pushToast('Lahanmu sudah seluas-luasnya!', 'info');
          SoundEngine.play('click');
        } else s.expandFence();
        break;
      case 'serve':
        s.serveCustomer();
        break;
      case 'help_water':
        s.helpWater(it.cell);
        break;
      case 'ride_motor':
      case 'ride_home':
        s.rideMotor();
        break;
      case 'talk_paktani':
        s.talkToPakTani();
        break;
      case 'kiosk_toggle':
        s.toggleKiosk();
        break;
      case 'research_board':
        s.openResearch();
        break;
      case 'seed_shop':
        s.openModal('seedShop');
        break;
      case 'upgrade_shop':
        s.openModal('upgradeShop');
        break;
      case 'town_chat':
        s.talkToShop(-it.cell - 20);
        break;
      default:
        break;
    }
    get().refreshInteraction();
  },

  openSeedPicker: (cell) => {
    SoundEngine.play('click');
    set((st) => ({ seedTargetCell: cell, modals: { ...st.modals, seedPicker: true, inventory: false } }));
  },

  buySeed: (cropId, qty) => {
    const s = get();
    const def = CROPS[cropId];
    if (def.unlockLevel > s.progress.level) {
      s.pushToast(`Benih ${def.name} terbuka di Lv. ${def.unlockLevel}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const cost = def.seedPrice * qty;
    if (s.progress.coins < cost) {
      s.pushToast(`Koin kurang! Butuh ${cost} koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const seeds = { ...s.progress.seeds, [cropId]: s.progress.seeds[cropId] + qty };
    set({ progress: { ...s.progress, coins: s.progress.coins - cost, seeds } });
    SoundEngine.play('shop');
    s.pushToast(`Membeli ${qty} benih ${def.name}.`, 'success');
    if (s.location === 'town') get().tutorialEvent('seed_bought');
  },

  startPlantGesture: (cell, cropId) => {
    const s = get();
    if (s.progress.seeds[cropId] <= 0) {
      s.pushToast(`Benih ${CROPS[cropId].name} habis. Beli di Toko Benih Pasar Kota, ya!`, 'warning');
      SoundEngine.play('error');
      return;
    }
    playerRuntime.path = [];
    set({ plantGesture: { cell, cropId }, seedTargetCell: null, modals: { ...s.modals, seedPicker: false } });
    SoundEngine.play('pop');
  },

  cancelPlantGesture: () => set({ plantGesture: null }),

  plantCrop: (cell, cropId) => {
    const s = get();
    const obj = objectMapOf(s.farm.gridObjects).get(cell);
    if (!obj || obj.type !== 'soil' || obj.crop) {
      set({ plantGesture: null });
      return;
    }
    if (s.progress.seeds[cropId] <= 0) {
      set({ plantGesture: null });
      return;
    }
    const now = Date.now();
    const raining = isRainy(s.progress.weather.current);
    const farm = replaceObject(s.farm, cell, (o) => ({
      ...o,
      crop: { cropId, plantedAt: now, bonusSec: 0, isWatered: raining, wateredAt: now },
    }));
    set({
      farm,
      progress: {
        ...s.progress,
        seeds: { ...s.progress.seeds, [cropId]: s.progress.seeds[cropId] - 1 },
        quests: bumpQuests(s.progress.quests, 'plant', 1, cropId),
      },
      seedTargetCell: null,
      plantGesture: null,
      modals: { ...s.modals, seedPicker: false },
    });
    const wx = obj.x + 0.5;
    const wz = obj.z + 0.5;
    playActionAnim('plant');
    emitParticles('dirt', wx, 0.2, wz, 12, 0.35);
    emitParticles('leaf', wx, 0.3, wz, 5, 0.25);
    SoundEngine.play('plant');
    get().gainExp(EXP_REWARD.plant, wx, wz);
    get().tutorialEvent('planted');
  },

  waterCell: (cell) => {
    const s = get();
    const obj = objectMapOf(s.farm.gridObjects).get(cell);
    if (!obj?.crop) return;
    const now = Date.now();
    if (cropProgress(obj.crop, now) >= 1) return;
    if (obj.crop.isWatered) {
      s.pushToast('Tanaman ini sudah basah segar.');
      return;
    }
    if (s.progress.water <= 0) {
      s.pushToast('Ember kosong! Ambil air di Sumur dulu.', 'warning');
      SoundEngine.play('error');
      return;
    }
    // Tutorial: tanaman yang disiram matang ±5 detik (15 detik-tumbuh × kecepatan 3×)
    const boost = s.tutorial.active && s.tutorial.step === 'INTERACTIVE_WATER';
    const elapsed = (now - obj.crop.plantedAt) / 1000;
    const growth = CROPS[obj.crop.cropId].growthSec;
    const farm = replaceObject(s.farm, cell, (o) =>
      o.crop
        ? { ...o, crop: { ...o.crop, isWatered: true, wateredAt: now, bonusSec: boost ? Math.max(o.crop.bonusSec, growth - elapsed - 15) : o.crop.bonusSec } }
        : o,
    );
    set({ farm, progress: { ...s.progress, water: s.progress.water - 1, quests: bumpQuests(s.progress.quests, 'water', 1) } });
    const wx = obj.x + 0.5;
    const wz = obj.z + 0.5;
    playActionAnim('water', 500);
    emitParticles('water', wx, 0.7, wz, 14, 0.35);
    SoundEngine.play('water');
    get().addFloatingText('Segar! Tumbuh 3× lebih cepat', wx, wz, '#1E88C8');
    get().gainExp(EXP_REWARD.water, wx, wz);
    get().tutorialEvent('watered');
  },

  harvestCell: (cell) => {
    const s = get();
    const obj = objectMapOf(s.farm.gridObjects).get(cell);
    if (!obj?.crop) return;
    if (cropProgress(obj.crop, Date.now()) < 1) return;
    const cropId = obj.crop.cropId;
    const amount = rollYield(cropId);
    const farm = replaceObject(s.farm, cell, (o) => ({ ...o, crop: null }));
    set({
      farm,
      progress: {
        ...s.progress,
        harvest: { ...s.progress.harvest, [cropId]: s.progress.harvest[cropId] + amount },
        today: { ...s.progress.today, harvested: s.progress.today.harvested + amount },
        quests: bumpQuests(s.progress.quests, 'harvest', amount, cropId),
      },
    });
    const wx = obj.x + 0.5;
    const wz = obj.z + 0.5;
    playActionAnim('harvest');
    emitParticles('leaf', wx, 0.5, wz, 8, 0.4);
    emitParticles('sparkle', wx, 0.8, wz, 4 + amount * 3, 0.35);
    emitParticles('coin', wx, 0.7, wz, amount * 2, 0.3);
    SoundEngine.play('harvest');
    get().addFloatingText(`+${amount} ${CROPS[cropId].name}!`, wx, wz, CROPS[cropId].color, 1.7);
    get().gainExp(EXP_REWARD.harvest, wx, wz);
  },

  fetchWater: () => {
    const s = get();
    if (s.progress.water >= s.progress.waterMax) {
      s.pushToast(`Ember sudah penuh (${s.progress.waterMax}/${s.progress.waterMax}).`);
      SoundEngine.play('click');
      return;
    }
    set({ progress: { ...s.progress, water: s.progress.waterMax } });
    playActionAnim('fetch', 800);
    emitParticles('water', 21.8, 0.9, 22.8, 18, 0.3);
    SoundEngine.play('fetch');
    get().addFloatingText(`Air ${s.progress.waterMax}/${s.progress.waterMax}`, 21.8, 22.8, '#1E88C8', 1.8);
  },

  enterHouse: () => {
    const cx = Math.floor(playerRuntime.pos.x);
    const cz = Math.floor(playerRuntime.pos.z);
    const path = gridOccupancy.findPath(cx, cz, Math.floor(HOUSE_INSIDE_SPOT.x), Math.floor(HOUSE_INSIDE_SPOT.z));
    if (path) setPlayerPath(path);
    SoundEngine.play('door');
  },

  exitHouse: () => {
    const cx = Math.floor(playerRuntime.pos.x);
    const cz = Math.floor(playerRuntime.pos.z);
    const path = gridOccupancy.findPath(cx, cz, 17, 27);
    if (path) setPlayerPath(path);
    SoundEngine.play('door');
  },

  /** Tidur = mengakhiri hari: waktu dipercepat ke 06:00 esok hari, lalu Rekap Harian tampil */
  sleep: () => {
    const s = get();
    if (s.sleeping || s.mode !== 'play' || s.recap) return;
    get().resetInteractionState();
    set({ sleeping: true, interaction: null, plantGesture: null, modals: { ...s.modals, seedPicker: false, inventory: false } });
    const t = envRuntime.clock / 1440;
    const to = t < 0.25 ? 0.25 : 1.25;
    const skipped = Math.max(0, Math.round((to - t) * 1440));
    envRuntime.timeOfDay = t;
    startSkyTransition(to, 2600);
    playerRuntime.path = [];
    SoundEngine.play('sleep');
    window.setTimeout(() => {
      if (!get().sleeping) return;
      envRuntime.sleep.active = false;
      get().startNewDay('sleep', skipped);
    }, 2650);
  },

  startNewDay: (reason, skippedMinutes) => {
    const st = get();
    const t = st.progress.today;
    const sales = (Object.keys(t.sales) as CropId[]).map((c) => ({ cropId: c, qty: t.sales[c]?.qty ?? 0, coins: t.sales[c]?.coins ?? 0 }));
    // Malam yang dilewati saat tidur tetap dihitung wajar (1 menit in-game = 0,45 dtk tumbuh).
    // Tanah kembali kering di pagi hari.
    const gain = skippedMinutes * MINUTE_GROWTH_SEC;
    const now = Date.now();
    const farm: FarmData =
      gain > 0
        ? {
            ...st.farm,
            updatedAt: now,
            gridObjects: st.farm.gridObjects.map((o) => {
              if (!o.crop) return o;
              const c = o.crop;
              const wetFold = c.isWatered ? (Math.max(0, now - c.wateredAt) / 1000) * 2 : 0;
              return { ...o, crop: { ...c, bonusSec: c.bonusSec + wetFold + gain * (c.isWatered ? 3 : 1), isWatered: false, wateredAt: now } };
            }),
          }
        : st.farm;
    envRuntime.clock = DAY_START;
    const dayCount = st.progress.dayCount + 1;
    const trend = st.progress.marketTrend;
    const today = trend.tomorrow.filter((c) => CROPS[c].unlockLevel <= st.progress.level);
    const todayTrend = today.length > 0 ? today : generateTrends(st.progress.level);
    const base: PlayerProgress = {
      ...st.progress,
      dayCount,
      kioskOpen: false,
      today: emptyDailyStats(),
      marketTrend: { today: todayTrend, tomorrow: generateTrends(st.progress.level, todayTrend) },
      // cuaca hari baru (hujan deras: tidak di Hari ke-1, tidak 2 hari berturut-turut)
      weather: planDayWeather(dayCount, st.progress.weather),
    };
    set({
      farm,
      progress: { ...base, ...deliverDaily(base, farm, dayCount) },
      clockMinutes: DAY_START,
      sleeping: false,
      recap: {
        day: st.progress.dayCount,
        coins: t.coins,
        harvested: t.harvested,
        customers: t.customers,
        sales,
        bonusExp: 25 + Math.floor(t.coins / 20),
        levelBefore: st.progress.level,
        expBefore: st.progress.exp,
        reason,
      },
    });
    // hari baru: pekerja memindai ulang pekerjaan (timer berbasis delta, bukan jam → tak pernah "menunggu selamanya")
    workerRuntime.resetTargets();
    SoundEngine.play('morning');
    void get().saveNow(true);
  },

  finishRecap: () => {
    const s = get();
    const recap = s.recap;
    if (!recap) return;
    set({ recap: null });
    get().resetInteractionState();
    s.gainExp(recap.bonusExp);
    const w = get().progress.weather.current;
    if (w === 'hujan_deras' || isRainy(w)) get().pushToast(WEATHER_TOAST[w], w === 'hujan_deras' ? 'warning' : 'info');
    else get().pushToast(`Selamat pagi! Hari ke-${get().progress.dayCount} dimulai. ✉️ Surat tugas dari Pak Tani sudah tiba.`, 'success');
    if (recap.reason === 'sleep') get().tutorialEvent('slept');
  },

  clearObstacle: (cell) => {
    const s = get();
    if (s.mode !== 'play') return;
    const kind = getActiveObstacles(s.farm.wilderness).get(cell);
    if (!kind) return;
    const bounds = FENCE_LEVELS[s.farm.fenceLevel].bounds;
    const x = cellX(cell);
    const z = cellZ(cell);
    if (!isInsideFence(bounds, x, z)) {
      s.pushToast('Perluas lahan dulu untuk menjangkau area ini.', 'warning');
      return;
    }
    const cost = OBSTACLES[kind].clearCost;
    if (s.progress.coins < cost) {
      s.pushToast(`Koin kurang! Membersihkan ${OBSTACLES[kind].name} butuh ${cost} koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const farm: FarmData = {
      ...s.farm,
      updatedAt: Date.now(),
      wilderness: { ...s.farm.wilderness, clearedCells: [...s.farm.wilderness.clearedCells, cell] },
    };
    set({ farm, progress: { ...s.progress, coins: s.progress.coins - cost, quests: bumpQuests(s.progress.quests, 'clear', 1) }, selectedObstacle: null });
    const wx = x + 0.5;
    const wz = z + 0.5;
    playActionAnim('chop', 700);
    const isRock = kind === 'rock';
    emitParticles(isRock ? 'debris' : 'wood', wx, 0.6, wz, 18, 0.5);
    emitParticles(isRock ? 'dust' : 'leaf', wx, 0.9, wz, 14, 0.6);
    SoundEngine.play('break');
    cameraRuntime.shake = 0.25;
    get().addFloatingText(`-${cost} Koin · Lahan bersih!`, wx, wz, '#B5651D');
    get().gainExp(EXP_REWARD.clear, wx, wz);
  },

  expandFence: () => {
    const s = get();
    const cur = FENCE_LEVELS[s.farm.fenceLevel];
    if (cur.upgradeCost === null) return;
    if (s.progress.coins < cur.upgradeCost) {
      s.pushToast(`Butuh ${cur.upgradeCost} koin untuk memperluas lahan.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const nextLevel = (s.farm.fenceLevel + 1) as FarmData['fenceLevel'];
    set({
      farm: { ...s.farm, fenceLevel: nextLevel, updatedAt: Date.now() },
      progress: { ...s.progress, coins: s.progress.coins - cur.upgradeCost },
    });
    SoundEngine.play('upgrade');
    cameraRuntime.shake = 0.35;
    cameraRuntime.targetZoom = Math.max(26, cameraRuntime.targetZoom * 0.82);
    emitParticles('sparkle', 17.5, 1.4, 32.5, 24, 0.8);
    get().pushToast(
      `Lahan diperluas ke ${FENCE_LEVELS[nextLevel].sizeLabel}! Bersihkan pohon & batu liar di area baru.`,
      'success',
    );
    void get().saveNow(true);
  },

  serveCustomer: (npcId) => {
    const s = get();
    if (s.mode !== 'play') return;
    const waiting = s.npcs.filter((n) => n.phase === 'WAITING');
    if (waiting.length === 0) {
      s.pushToast('Belum ada pelanggan yang menunggu di kios.');
      SoundEngine.play('click');
      return;
    }
    const can = (n: NpcState) => s.progress.harvest[n.order.cropId] >= n.order.qty;
    const target = npcId ? waiting.find((n) => n.id === npcId) : waiting.find(can);
    if (!target) {
      const w = waiting[0];
      s.pushToast(`Stok belum cukup. Pelanggan ingin ${w.order.qty}× ${CROPS[w.order.cropId].name}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (!can(target)) {
      s.pushToast(`Butuh ${target.order.qty}× ${CROPS[target.order.cropId].name} untuk pesanan ini.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const sale = applySale(s, target, Date.now());
    const { earn, trending } = sale;
    set({ progress: sale.progress, npcs: sale.npcs });
    const slot = QUEUE_SLOTS[target.slot];
    playActionAnim('serve', 600);
    emitParticles('coin', slot.x, 1.6, slot.z, 16, 0.4);
    emitParticles('heart', slot.x, 2.0, slot.z, 4, 0.3);
    SoundEngine.play('coin');
    get().addFloatingText(trending ? `+${earn} Koin · Tren!` : `+${earn} Koin`, slot.x, slot.z, '#E0A100', 2.3);
    get().gainExp(trending ? EXP_REWARD.serveTrend : EXP_REWARD.serve, slot.x, slot.z);
    get().tutorialEvent('sold');
  },

  sprinklerTick: () => {
    const s = get();
    if (s.screen === 'MAIN_MENU') return;
    const isVisit = s.mode === 'visit';
    const farm = isVisit ? s.visitFarm : s.farm;
    if (!farm) return;
    const sprinklers = farm.gridObjects.filter((o) => o.type === 'sprinkler');
    if (sprinklers.length === 0) return;
    const now = Date.now();
    const objMap = objectMapOf(farm.gridObjects);
    const toWater = new Set<number>();
    for (const sp of sprinklers) {
      emitParticles('water', sp.x + 0.5, 0.95, sp.z + 0.5, 26, 1.25);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const idx = cellIndex(sp.x + dx, sp.z + dz);
          const o = objMap.get(idx);
          if (o?.crop && !o.crop.isWatered && cropProgress(o.crop, now) < 1) toWater.add(idx);
        }
    }
    if (toWater.size === 0) return;
    const next: FarmData = {
      ...farm,
      gridObjects: farm.gridObjects.map((o) =>
        o.crop && toWater.has(cellIndex(o.x, o.z)) ? { ...o, crop: { ...o.crop, isWatered: true, wateredAt: now } } : o,
      ),
    };
    if (isVisit) set({ visitFarm: next });
    else set({ farm: next });
  },

  tickNpcs: () => {
    const s = get();
    const now = Date.now();
    const ambient = s.screen === 'MAIN_MENU' || s.mode === 'visit';
    const away = s.location !== 'farm' || s.traveling;
    const seller = sellerOnDuty(s);
    if (!ambient && away && !seller) {
      // Pemain di kota/distrik tanpa Joko: antrean di kios kebun disimpan apa adanya.
      return;
    }
    // Hujan deras (langka): warga tidak keluar rumah — antrean pulang & tak ada pelanggan baru
    const heavy = !ambient && s.progress.weather.current === 'hujan_deras';
    const kioskOpen = ambient || (kioskIsOpen(s) && !heavy);
    const canSpawn = ambient || (kioskOpen && totalHarvest(s.progress) > 0);
    let changed = false;
    const next: NpcState[] = [];
    for (const n of s.npcs) {
      if (!kioskOpen && n.phase === 'SPAWNING') {
        changed = true;
        continue;
      }
      // Hujan deras: yang masih berjalan di jalan langsung berbalik pulang berteduh
      if (heavy && n.phase === 'WALKING_TO_SLOT') {
        npcPose(n, now, tapPose);
        if (Math.abs(tapPose.z - NPC_LANE_Z) < 0.05) {
          next.push({ ...n, phase: 'LEAVING', phaseStartedAt: now, exitX: n.spawnX, turnX: tapPose.x });
          changed = true;
          continue;
        }
      }
      if (!kioskOpen && n.phase === 'WAITING') {
        next.push({ ...n, phase: 'LEAVING', phaseStartedAt: now });
        changed = true;
        continue;
      }
      const el = now - n.phaseStartedAt;
      let cur = n;
      if (cur.phase === 'SPAWNING' && el >= NPC_SPAWN_MS) {
        cur = { ...cur, phase: 'WALKING_TO_SLOT', phaseStartedAt: n.phaseStartedAt + NPC_SPAWN_MS };
      }
      if (cur.phase === 'WALKING_TO_SLOT' && now - cur.phaseStartedAt >= arriveDurationMs(cur)) {
        cur = kioskOpen ? { ...cur, phase: 'WAITING', phaseStartedAt: now } : { ...cur, phase: 'LEAVING', phaseStartedAt: now };
      }
      if (cur.phase === 'WAITING') {
        const waited = now - cur.phaseStartedAt;
        if (ambient) {
          const wait = 3500 + (hashStr(cur.id) % 5000);
          if (waited > wait) {
            cur = { ...cur, phase: 'SERVED', phaseStartedAt: now };
            const slot = QUEUE_SLOTS[cur.slot];
            emitParticles('coin', slot.x, 1.6, slot.z, 10, 0.35);
          }
        } else {
          const protectedByTutorial = s.tutorial.active;
          if (!protectedByTutorial && waited > NPC_PATIENCE_MS) {
            cur = { ...cur, phase: 'LEAVING', phaseStartedAt: now, unhappy: true };
            if (!away) get().pushToast('Seorang pelanggan pergi karena menunggu terlalu lama.', 'warning');
          }
        }
      }
      if (cur.phase === 'SERVED' && now - cur.phaseStartedAt >= NPC_SERVED_MS) {
        cur = { ...cur, phase: 'LEAVING', phaseStartedAt: now };
      }
      if (cur.phase === 'LEAVING' && now - cur.phaseStartedAt >= leaveDurationMs(cur)) {
        changed = true;
        continue; // despawn
      }
      if (cur !== n) changed = true;
      next.push(cur);
    }
    // Spawn pelanggan baru ke slot kosong
    let lastSpawn = s.lastNpcSpawnAt;
    const usedSlots = new Set(next.filter((n) => n.phase !== 'LEAVING').map((n) => n.slot));
    if (canSpawn && usedSlots.size < 3 && now - lastSpawn > (ambient ? 1800 : 3200)) {
      const free = ([0, 1, 2] as const).filter((sl) => !usedSlots.has(sl));
      if (free.length > 0) {
        const slot = free[0];
        const fromLeft = Math.random() < 0.5;
        const npc: NpcState = {
          id: makeId('npc'),
          slot,
          phase: 'SPAWNING',
          phaseStartedAt: now,
          spawnX: fromLeft ? NPC_SPAWN_XS[0] : NPC_SPAWN_XS[1],
          exitX: Math.random() < 0.5 ? -2 : 42,
          order: generateOrder(s, ambient),
          look: randomLook(),
          unhappy: false,
        };
        next.push(npc);
        lastSpawn = now;
        changed = true;
      }
    }
    if (changed) set({ npcs: next, lastNpcSpawnAt: lastSpawn });
  },

  tapGround: (x, z, dirX = 0, dirZ = 0) => {
    const s = get();
    if (s.screen !== 'PLAYING' || s.sleeping || s.traveling || s.plantGesture || holdRuntime.active) return;
    // Raycast hanya ke 1 bidang tanah; objek tinggi (pohon, NPC) dicari mundur ke arah kamera
    if (s.mode === 'play' && s.location === 'farm') {
      const now = Date.now();
      const len = Math.hypot(dirX, dirZ) || 1;
      const ux = dirX / len;
      const uz = dirZ / len;
      for (const n of s.npcs) {
        if (n.phase !== 'WAITING' && n.phase !== 'SERVED') continue;
        npcPose(n, now, tapPose);
        for (let k = 0; k <= 2.0; k += 0.5) {
          if (Math.hypot(x - ux * k - tapPose.x, z - uz * k - tapPose.z) < 0.55) {
            s.tapNpc(n.id);
            return;
          }
        }
      }
      const obstacles = getActiveObstacles(s.farm.wilderness);
      for (let k = 0; k <= 2.2; k += 0.45) {
        const cell = cellIndex(Math.floor(x - ux * k), Math.floor(z - uz * k));
        if (obstacles.has(cell)) {
          s.tapObstacle(cell);
          return;
        }
      }
    }
    if (s.mode === 'decor') {
      const cx = Math.floor(x);
      const cz = Math.floor(z);
      if (s.decor.erase) s.eraseAt(cx, cz);
      else if (s.decor.selectedItem) s.placeDecorAt(cx, cz);
      return;
    }
    if (s.settings.controlMode === 'joystick') return;
    const sx = Math.floor(playerRuntime.pos.x);
    const sz = Math.floor(playerRuntime.pos.z);
    const path = gridOccupancy.findPath(sx, sz, Math.floor(x), Math.floor(z));
    if (path && path.length > 0) {
      setPlayerPath(path);
      const last = path[path.length - 1];
      emitParticles('dust', last.x, 0.1, last.z, 6, 0.2);
    }
    if (s.selectedObstacle !== null) set({ selectedObstacle: null });
  },

  tapObstacle: (cell) => {
    const s = get();
    if (s.screen !== 'PLAYING' || s.mode !== 'play' || s.sleeping) return;
    const bounds = FENCE_LEVELS[s.farm.fenceLevel].bounds;
    const x = cellX(cell);
    const z = cellZ(cell);
    if (!isInsideFence(bounds, x, z)) {
      s.pushToast('Area hutan ini di luar pagar. Perluas lahan dulu lewat papan di dekat gerbang.', 'info');
      SoundEngine.play('click');
      return;
    }
    // Ketuk rintangan di dalam pagar → panel Bersihkan Lahan (paket 1 objek s.d. semua)
    set({ selectedObstacle: cell });
    s.openBulkClear(cell);
  },

  tapNpc: (npcId) => {
    const s = get();
    if (s.screen !== 'PLAYING' || s.mode !== 'play' || s.location !== 'farm') return;
    const d = rectDistance(KIOSK_RECT, playerRuntime.pos.x, playerRuntime.pos.z);
    if (d <= 2.4) {
      s.serveCustomer(npcId);
      return;
    }
    s.pushToast('Dekati kios dulu untuk melayani pelanggan.');
    if (s.settings.controlMode !== 'joystick') {
      const path = gridOccupancy.findPath(Math.floor(playerRuntime.pos.x), Math.floor(playerRuntime.pos.z), 21, 35);
      if (path) setPlayerPath(path);
    }
  },

  // ==========================================================================
  // Mode Dekor
  // ==========================================================================
  setMode: (mode) => {
    const s = get();
    if (s.mode === mode) return;
    if (s.location === 'town' && mode !== 'play') {
      s.pushToast('Naik motor pulang ke kebun dulu untuk mendekor atau berkunjung.', 'info');
      return;
    }
    SoundEngine.play('click');
    get().resetInteractionState();
    if (mode === 'visit') {
      s.openModal('visit');
      return;
    }
    if (s.mode === 'visit' && mode === 'play') {
      s.goHome();
      return;
    }
    if (mode === 'decor') {
      cameraRuntime.pan.set(playerRuntime.pos.x, 0, playerRuntime.pos.z - 2);
      cameraRuntime.targetZoom = Math.max(24, cameraRuntime.targetZoom * 0.8);
      playerRuntime.path = [];
      set({
        mode: 'decor',
        modals: { ...s.modals, seedPicker: false, inventory: false },
        decor: { ...s.decor, erase: false },
        interaction: null,
      });
    } else {
      cameraRuntime.targetZoom = Math.min(80, cameraRuntime.targetZoom / 0.8);
      set({ mode: 'play', decor: { ...s.decor, selectedItem: null, erase: false } });
    }
  },

  setDecorTab: (tab) => {
    SoundEngine.play('click');
    set((s) => ({ decor: { ...s.decor, tab, erase: false } }));
  },

  selectDecorItem: (id) => {
    SoundEngine.play('click');
    set((s) => ({ decor: { ...s.decor, selectedItem: id, erase: false } }));
  },

  rotateDecor: () => {
    SoundEngine.play('click');
    set((s) => ({ decor: { ...s.decor, rotation: (((s.decor.rotation + 1) % 4) as Rotation) } }));
  },

  toggleErase: () => {
    SoundEngine.play('click');
    set((s) => ({ decor: { ...s.decor, erase: !s.decor.erase, selectedItem: s.decor.erase ? s.decor.selectedItem : null } }));
  },

  placeDecorAt: (x, z) => {
    const s = get();
    const item = s.decor.selectedItem;
    if (!item) return;
    const quick = checkPlacementQuick(s.farm, x, z);
    if (!quick.ok) {
      s.pushToast(quick.reason, 'warning');
      SoundEngine.play('error');
      return;
    }
    const def = DECOR_ITEMS[item];
    if (s.progress.coins < def.price) {
      s.pushToast(`Koin kurang! ${def.name} seharga ${def.price} koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (def.blocksMovement) {
      const pcx = Math.floor(playerRuntime.pos.x);
      const pcz = Math.floor(playerRuntime.pos.z);
      if (pcx === x && pcz === z) {
        s.pushToast('Petani sedang berdiri di situ.', 'warning');
        SoundEngine.play('error');
        return;
      }
      // Pastikan pemain tidak terkurung
      const idx = cellIndex(x, z);
      const prev = gridOccupancy.data[idx];
      gridOccupancy.data[idx] = CELL_BLOCKED;
      const reach = gridOccupancy.findPath(pcx, pcz, GATE_XS[0], 34);
      gridOccupancy.data[idx] = prev;
      if (!reach) {
        s.pushToast('Jalan petani menuju gerbang akan tertutup.', 'warning');
        SoundEngine.play('error');
        return;
      }
    }
    const obj: GridObject = { id: makeId(item), type: item, x, z, rot: s.decor.rotation, crop: null };
    set({
      farm: { ...s.farm, gridObjects: [...s.farm.gridObjects, obj], updatedAt: Date.now() },
      progress: { ...s.progress, coins: s.progress.coins - def.price },
    });
    emitParticles('dust', x + 0.5, 0.2, z + 0.5, 10, 0.4);
    emitParticles('sparkle', x + 0.5, 0.6, z + 0.5, 6, 0.3);
    SoundEngine.play('place');
    get().addFloatingText(`-${def.price} Koin`, x + 0.5, z + 0.5, '#B5651D', 1.2);
  },

  eraseAt: (x, z) => {
    const s = get();
    const idx = cellIndex(x, z);
    const obj = objectMapOf(s.farm.gridObjects).get(idx);
    if (!obj) {
      SoundEngine.play('click');
      return;
    }
    if (obj.crop) {
      s.pushToast('Panen tanamannya dulu sebelum menghapus petak.', 'warning');
      SoundEngine.play('error');
      return;
    }
    const refund = Math.floor(DECOR_ITEMS[obj.type].price * 0.5);
    set({
      farm: replaceObject(s.farm, idx, () => null),
      progress: { ...s.progress, coins: s.progress.coins + refund },
    });
    emitParticles('dust', x + 0.5, 0.3, z + 0.5, 12, 0.4);
    SoundEngine.play('pop');
    get().addFloatingText(`+${refund} Koin (50%)`, x + 0.5, z + 0.5, '#E0A100', 1.2);
  },

  setCanopyColor: (hex) => {
    const s = get();
    if (s.farm.marketZone.canopyColorHex === hex) return;
    set({ farm: { ...s.farm, marketZone: { canopyColorHex: hex }, updatedAt: Date.now() } });
    SoundEngine.play('pop');
    const name = CANOPY_COLORS.find((c) => c.hex === hex)?.name ?? 'baru';
    s.pushToast(`Tenda kios kini berwarna ${name}!`, 'success');
  },

  setFarmName: (name) => {
    const s = get();
    const clean = name.trim().slice(0, 24);
    if (!clean || clean === s.farm.farmName) return;
    set({ farm: { ...s.farm, farmName: clean, updatedAt: Date.now() } });
    SoundEngine.play('pop');
    s.pushToast(`Nama kebun diganti menjadi "${clean}".`, 'success');
  },

  // ==========================================================================
  // Visit & Like
  // ==========================================================================
  loadCommunity: async () => {
    const list = await FarmApiService.getCommunityFarms();
    set({ community: list });
  },

  startVisit: (farm) => {
    const s = get();
    void s.saveNow(true);
    teleportPlayer(PLAYER_SPAWN_VISIT.x, PLAYER_SPAWN_VISIT.z);
    playerRuntime.facing = Math.PI;
    get().resetInteractionState();
    set({
      visitFarm: { ...farm, gridObjects: farm.gridObjects.map((o) => ({ ...o })) },
      mode: 'visit',
      location: 'farm',
      visitHelps: 0,
      homeNpcs: s.mode === 'visit' ? s.homeNpcs : s.npcs,
      npcs: [],
      lastNpcSpawnAt: 0,
      modals: closedModals(),
      interaction: null,
      selectedObstacle: null,
    });
    SoundEngine.play('pop');
    get().pushToast(`Selamat datang di ${farm.farmName} milik ${farm.ownerName}!`, 'success');
  },

  visitRandom: async () => {
    let list = get().community;
    if (list.length === 0) {
      await get().loadCommunity();
      list = get().community;
    }
    if (list.length === 0) return;
    const currentId = get().visitFarm?.farmId;
    const pool = list.filter((c) => c.farm.farmId !== currentId);
    const choice = pick(pool.length > 0 ? pool : list);
    get().startVisit(choice.farm);
  },

  visitByCode: (code) => {
    try {
      const farm = FarmApiService.importFarmCode(code);
      const s = get();
      const same = farm.farmId === s.farm.farmId;
      get().startVisit(same ? { ...farm, farmId: `${farm.farmId}_salinan` } : farm);
      if (same) get().pushToast('Itu kode kebunmu sendiri — kamu melihat salinannya.', 'info');
      return true;
    } catch (err) {
      get().pushToast(err instanceof Error ? err.message : 'Kode tidak valid.', 'warning');
      SoundEngine.play('error');
      return false;
    }
  },

  goHome: () => {
    teleportPlayer(PLAYER_SPAWN_VISIT.x, PLAYER_SPAWN_VISIT.z);
    playerRuntime.facing = Math.PI;
    get().resetInteractionState();
    const home = get().homeNpcs;
    set({ mode: 'play', visitFarm: null, npcs: home ? resumeQueue(home, Date.now()) : [], homeNpcs: null, interaction: null, modals: closedModals() });
    SoundEngine.play('door');
    get().pushToast('Pulang ke kebunmu. Selamat bertani lagi!', 'info');
  },

  toggleLike: () => {
    const s = get();
    const vf = s.visitFarm;
    if (!vf) return;
    const liked = s.progress.likedFarmIds.includes(vf.farmId);
    const likedFarmIds = liked ? s.progress.likedFarmIds.filter((id) => id !== vf.farmId) : [...s.progress.likedFarmIds, vf.farmId];
    set({
      progress: { ...s.progress, likedFarmIds },
      visitFarm: { ...vf, likes: Math.max(0, vf.likes + (liked ? -1 : 1)) },
      community: s.community.map((c) =>
        c.farm.farmId === vf.farmId
          ? {
              ...c,
              summary: { ...c.summary, likes: c.summary.likes + (liked ? -1 : 1) },
              farm: { ...c.farm, likes: c.farm.likes + (liked ? -1 : 1) },
            }
          : c,
      ),
    });
    void FarmApiService.toggleLike(vf.farmId, !liked);
    if (!liked) {
      SoundEngine.play('like');
      emitParticles('heart', playerRuntime.pos.x, 1.6, playerRuntime.pos.z, 10, 0.5);
      get().pushToast(`Kamu menyukai ${vf.farmName}! ❤`, 'success');
    } else {
      SoundEngine.play('click');
    }
  },

  helpWater: (cell) => {
    const s = get();
    const vf = s.visitFarm;
    if (!vf) return;
    const obj = objectMapOf(vf.gridObjects).get(cell);
    if (!obj?.crop || obj.crop.isWatered) return;
    const now = Date.now();
    const next = replaceObject(vf, cell, (o) => (o.crop ? { ...o, crop: { ...o.crop, isWatered: true, wateredAt: now } } : o));
    const helps = s.visitHelps + 1;
    const reward = helps <= 5 ? 3 : 0;
    set({ visitFarm: next, visitHelps: helps, progress: { ...s.progress, coins: s.progress.coins + reward } });
    const wx = obj.x + 0.5;
    const wz = obj.z + 0.5;
    playActionAnim('water', 900);
    emitParticles('water', wx, 0.7, wz, 22, 0.35);
    emitParticles('heart', wx, 1.2, wz, 3, 0.3);
    SoundEngine.play('water');
    get().addFloatingText(reward > 0 ? `Terima kasih! +${reward} Koin` : 'Terima kasih!', wx, wz, '#1E88C8');
    if (helps === 1 || helps === 5) get().pushToast(`${vf.ownerName} senang kebunnya dibantu siram!`, 'success');
    void FarmApiService.recordVisitWaterHelp(vf.farmId);
  },

  exportMyFarmCode: () => FarmApiService.exportFarmCode(get().farm),

  // ==========================================================================
  // Tutorial
  // ==========================================================================
  tutorialEvent: (evt) => {
    const s = get();
    const t = s.tutorial;
    if (!t.active || t.step === 'FINISH_GUIDE') return;
    if (TUTORIAL_EVENT_FOR[t.step] !== evt) return;
    const nextStep = TUTORIAL_ORDER[TUTORIAL_ORDER.indexOf(t.step) + 1];
    // langkah "Ayo jalan" dimulai dari nol (jarak yang ditempuh selama tur tidak dihitung)
    if (nextStep === 'MOVE') playerRuntime.traveled = 0;
    set({ tutorial: { ...t, step: nextStep } });
    SoundEngine.play(nextStep === 'FINISH_GUIDE' ? 'harvest' : 'pop');
  },

  tutorialNext: () => {
    if (!TOUR_STEPS.includes(get().tutorial.step)) return;
    get().tutorialEvent('tour_next');
  },

  claimTutorialReward: () => {
    const s = get();
    set({
      tutorial: freshTutorial(false),
      progress: { ...s.progress, coins: s.progress.coins + TUTORIAL_REWARD, tutorialCompleted: true },
    });
    emitParticles('coin', playerRuntime.pos.x, 1.8, playerRuntime.pos.z, 20, 0.6);
    SoundEngine.play('coin');
    get().gainExp(TUTORIAL_EXP);
    get().pushToast(`Tutorial selesai! +${TUTORIAL_REWARD} Koin & +${TUTORIAL_EXP} EXP. Selamat bertani!`, 'success');
    void get().saveNow(true);
  },

  skipTutorial: () => {
    const s = get();
    set({ tutorial: freshTutorial(false), progress: { ...s.progress, tutorialCompleted: true } });
    SoundEngine.play('click');
    s.pushToast('Tutorial dilewati. Kamu bisa mengulanginya dari menu Jeda.', 'info');
  },

  restartTutorial: () => {
    const s = get();
    if (s.screen !== 'PLAYING') return;
    let farm = s.farm;
    const hasEmptySoil = farm.gridObjects.some((o) => o.type === 'soil' && !o.crop);
    if (!hasEmptySoil) {
      const free = freePlacementCell(farm);
      if (free !== null) {
        farm = {
          ...farm,
          gridObjects: [...farm.gridObjects, { id: makeId('soil'), type: 'soil', x: cellX(free), z: cellZ(free), rot: 0, crop: null }],
        };
      }
    }
    playerRuntime.traveled = 0;
    if (s.mode === 'visit') get().goHome();
    set({
      farm,
      progress: { ...s.progress, coins: Math.max(40, s.progress.coins) },
      tutorial: freshTutorial(true),
      mode: 'play',
      modals: closedModals(),
    });
    SoundEngine.play('pop');
  },

  // ==========================================================================
  // Jam 24 jam, ekonomi, progresi
  // ==========================================================================
  /**
   * Jam berjalan kontinu 24 jam (06:00 → 19:00 → 00:00 → 06:00 …), di kebun maupun di kota,
   * terlepas dari status kios — TERMASUK selama tutorial. Hanya berhenti di Main Menu,
   * menu Jeda, Panel Rekap Harian, dan modal Naik Level.
   */
  clockTick: (dtMs) => {
    const s = get();
    // Jam HANYA berhenti di Main Menu, menu Jeda, Panel Rekap Harian, dan modal Naik Level.
    // (sleeping = transisi tidur yang mempercepat waktu ke 06:00 — bukan jeda)
    const running = s.screen === 'PLAYING' && !s.sleeping && !s.modals.pause && s.recap === null && s.levelUps.length === 0;
    if (!running) return;
    const prev = envRuntime.clock;
    let next = prev + (dtMs / CLOCK_MS_PER_10MIN) * 10;
    let wrapped = false;
    if (next >= 1440) {
      next -= 1440;
      wrapped = true;
    }
    envRuntime.clock = next;
    const crossed = (m: number) => !wrapped && prev < m && next >= m;
    const q = Math.floor(next / 10) * 10;
    if (q !== s.clockMinutes) set({ clockMinutes: q });
    if (crossed(KIOSK_CLOSE)) {
      const cur = get();
      if (cur.progress.kioskOpen) set({ progress: { ...cur.progress, kioskOpen: false } });
      get().pushToast('Pukul 19:00 — Kios TUTUP. Pelanggan pulang, malam pun tiba.', 'info');
      SoundEngine.play('kiosk');
    }
    const wNow = get().progress.weather;
    if (wNow.changeAt >= 0 && wNow.next && crossed(wNow.changeAt)) {
      const cur = get();
      const nextW = wNow.next;
      set({ progress: { ...cur.progress, weather: { ...wNow, current: nextW, changeAt: -1, next: null } } });
      workerRuntime.resetTargets();
      get().pushToast(WEATHER_TOAST[nextW], 'info');
    }
    if (wrapped) get().pushToast('Tengah malam! Tidur di rumah untuk menutup hari, atau begadang sampai pagi.', 'info');
    if (crossed(DAY_START)) get().startNewDay('natural', 0);
  },

  gainExp: (amount, x, z) => {
    const s = get();
    if (amount <= 0) return;
    let { level, coins } = s.progress;
    const exp = s.progress.exp + amount;
    const seeds = { ...s.progress.seeds };
    const ups: number[] = [];
    while (level < MAX_LEVEL && exp >= LEVEL_EXP[level + 1]) {
      level += 1;
      coins += LEVEL_COIN_REWARD[level] ?? 0;
      cropsUnlockedAt(level).forEach((c) => {
        seeds[c] += 2;
      });
      ups.push(level);
    }
    let marketTrend = s.progress.marketTrend;
    if (ups.length > 0) marketTrend = { today: marketTrend.today, tomorrow: generateTrends(level, marketTrend.today) };
    set({
      progress: { ...s.progress, exp, level, coins, seeds, marketTrend, today: { ...s.progress.today, exp: s.progress.today.exp + amount } },
      levelUps: ups.length > 0 ? [...s.levelUps, ...ups] : s.levelUps,
    });
    if (x !== undefined && z !== undefined) get().addFloatingText(`+${amount} XP`, x + 0.35, z, '#7B3FE4', 1.05);
    if (ups.length > 0) {
      SoundEngine.play('levelup');
      emitParticles('sparkle', playerRuntime.pos.x, 1.6, playerRuntime.pos.z, 24, 0.7);
      sendInviteIfEligible(get, set, 700);
    }
  },

  dismissLevelUp: () => {
    set((s) => ({ levelUps: s.levelUps.slice(1) }));
    get().resetInteractionState();
  },

  toggleKiosk: () => {
    const s = get();
    if (!isKioskHours(s.clockMinutes)) {
      s.pushToast('Kios buka pukul 06:00.', 'info');
      SoundEngine.play('click');
      return;
    }
    const open = !s.progress.kioskOpen;
    set({ progress: { ...s.progress, kioskOpen: open } });
    // Pemain menutup kios sendiri → Joko tidak membukanya lagi sampai esok pagi
    workerRuntime.sellerHoldDay = open ? -1 : s.progress.dayCount;
    SoundEngine.play('kiosk');
    if (open) {
      s.pushToast(
        totalHarvest(s.progress) > 0 ? 'Kios BUKA! Pelanggan segera berdatangan.' : 'Kios BUKA. Pelanggan datang setelah kamu punya hasil panen.',
        'success',
      );
    } else s.pushToast('Kios TUTUP.', 'info');
  },

  openResearch: () => {
    set({ researchSeenDay: get().progress.dayCount });
    get().openModal('research');
    get().tutorialEvent('research_opened');
  },

  buyUpgrade: (stat) => {
    const s = get();
    const cur = s.progress.upgrades[stat];
    if (cur >= 5) return;
    const next = cur + 1;
    const cost = UPGRADE_COST[next];
    if (s.progress.level < next) {
      s.pushToast(`Butuh Level Pemain ${next} untuk upgrade ini.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (s.progress.coins < cost) {
      s.pushToast(`Koin kurang! Upgrade ini seharga ${cost} koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const upgrades = { ...s.progress.upgrades, [stat]: next };
    const waterMax = upgradeValue('waterMax', upgrades.waterMax);
    set({ progress: { ...s.progress, coins: s.progress.coins - cost, upgrades, waterMax, water: stat === 'waterMax' ? waterMax : s.progress.water } });
    SoundEngine.play('levelup');
    emitParticles('sparkle', playerRuntime.pos.x, 1.5, playerRuntime.pos.z, 16, 0.5);
    s.pushToast(`${UPGRADES[stat].name} naik ke Lv. ${next}!`, 'success');
  },

  rideMotor: () => {
    const s = get();
    if (s.traveling || s.mode !== 'play' || s.sleeping) return;
    // Di kebun: pilih tujuan (Pasar Kota / Distrik Pak Tani). Di kota/distrik: langsung pulang.
    if (s.location === 'farm') {
      s.openModal('fastTravel');
      return;
    }
    s.departTo('farm');
  },

  departTo: (to) => {
    const s = get();
    if (s.traveling || s.mode !== 'play' || s.sleeping) return;
    const from = s.location;
    if (from === to || (from !== 'farm' && to !== 'farm')) return;
    if (to === 'district' && !districtUnlocked(s.progress)) {
      s.pushToast(`Distrik Pertanian Pak Tani terbuka di Lv. ${DISTRICT_UNLOCK_LEVEL}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    get().resetInteractionState();
    playerRuntime.path = [];
    set({ traveling: true, travelTo: to, interaction: null, plantGesture: null, modals: closedModals(), workerTut: 'off' });
    SoundEngine.play('motor');
    // Semua tujuan ada di sebelah KIRI kebun: berangkat ke -X, pulang masuk dari -X
    const depart = from === 'farm' ? FARM_DEPART_PATH : from === 'town' ? TOWN_DEPART_PATH : DISTRICT_DEPART_PATH;
    const arrive = to === 'farm' ? FARM_ARRIVE_PATH : to === 'town' ? TOWN_ARRIVE_PATH : DISTRICT_ARRIVE_PATH;
    // Motor santai: naik (0,35 dtk) → melaju pelan lalu stabil (ease-in, 2,1 dtk) → layar transisi
    // → di tujuan meluncur masuk & melambat halus (ease-out, 2,3 dtk) sampai berhenti di parkiran → turun.
    beginTravel(from, depart, TRAVEL_MOUNT_MS, TRAVEL_DEPART_MS, 'in');
    window.setTimeout(() => set({ travelOverlay: true }), TRAVEL_OVERLAY_AT);
    window.setTimeout(() => {
      // Antrean pelanggan kios TIDAK dihapus saat pergi; saat pulang (tanpa Joko) yang masih berjalan dianggap sudah antre.
      const cur = get();
      set({
        location: to,
        npcs: to === 'farm' && !sellerOnDuty(cur) ? resumeQueue(cur.npcs, Date.now()) : cur.npcs,
        selectedObstacle: null,
      });
      teleportPlayer(arrive[0][0], arrive[0][1]);
      cameraRuntime.snap = true;
      beginTravel(to, arrive, TRAVEL_ARRIVE_DELAY_MS, TRAVEL_ARRIVE_MS, 'out');
      travelRuntime.mountAt = performance.now() + TRAVEL_ARRIVE_DELAY_MS;
    }, TRAVEL_SWITCH_AT);
    window.setTimeout(() => set({ travelOverlay: false }), TRAVEL_SWITCH_AT + TRAVEL_ARRIVE_DELAY_MS);
    window.setTimeout(() => {
      travelRuntime.active = false;
      const spot = to === 'town' ? TOWN_DISMOUNT : to === 'district' ? DISTRICT_DISMOUNT : FARM_DISMOUNT;
      teleportPlayer(spot.x, spot.z);
      // turun menghadap tujuan: kebun / deretan toko / Balai Tani (semuanya di utara, -Z)
      playerRuntime.facing = Math.PI;
      set({ traveling: false, travelTo: null });
      get().resetInteractionState();
      SoundEngine.play('pop');
      if (to === 'town') {
        get().pushToast('Selamat datang di Distrik Pasar Kota! Toko Benih ada di ujung kiri.', 'success');
        get().tutorialEvent('arrived_town');
      } else if (to === 'district') {
        const cur = get();
        const first = !cur.progress.flags.workerTutorialDone;
        set({ progress: { ...cur.progress, flags: { ...cur.progress.flags, districtVisited: true } }, workerTut: first ? 'welcome' : 'off' });
        get().pushToast(first ? 'Selamat datang di Distrik Pertanian Pak Tani!' : 'Kembali ke Balai Tani Pak Tani. Bicara dengannya untuk merekrut pekerja.', 'success');
      } else {
        // pulang ke kebun: pekerja memindai ulang pekerjaan dari nol (tidak ada target/timer sisa)
        workerRuntime.resetTargets();
        get().pushToast('Sampai di kebun. Selamat bertani!', 'info');
        get().tutorialEvent('returned_home');
      }
    }, TRAVEL_DONE_AT);
  },

  talkToShop: (index) => {
    const shop = TOWN_SHOPS[index];
    if (!shop || shop.lines.length === 0) return;
    const text = pick(shop.lines);
    const id = Date.now();
    set({ chat: { id, name: `${shop.keeper} · ${shop.name}`, text } });
    SoundEngine.play('pop');
    window.setTimeout(() => {
      if (get().chat?.id === id) set({ chat: null });
    }, 4200);
  },

  // ==========================================================================
  // v1.6 — Cuaca
  // ==========================================================================
  /** Hujan (gerimis/hujan/hujan deras): SELURUH tanaman kebun otomatis tersiram */
  weatherTick: () => {
    const s = get();
    if (s.screen !== 'PLAYING' || !isRainy(s.progress.weather.current)) return;
    const now = Date.now();
    let changed = 0;
    const gridObjects = s.farm.gridObjects.map((o) => {
      if (!o.crop || o.crop.isWatered || cropProgress(o.crop, now) >= 1) return o;
      changed += 1;
      return { ...o, crop: { ...o.crop, isWatered: true, wateredAt: now } };
    });
    if (changed === 0) return;
    set({ farm: { ...s.farm, gridObjects, updatedAt: now } });
    if (s.tutorial.active && s.tutorial.step === 'INTERACTIVE_WATER') {
      get().pushToast('Hujan menyiram tanamanmu! Langkah siram selesai.', 'success');
      get().tutorialEvent('watered');
    }
  },

  // ==========================================================================
  // v1.6 — Kotak Surat & Daily Quest
  // ==========================================================================
  openMailbox: () => {
    const s = get();
    const first = s.progress.mail.find((m) => !m.read) ?? s.progress.mail[0] ?? null;
    set({ mailOpenId: first?.id ?? null });
    s.openModal('mail');
    if (first) get().readMail(first.id);
  },

  readMail: (id) => {
    const s = get();
    const m = s.progress.mail.find((x) => x.id === id);
    if (!m) return;
    const progress = m.read ? s.progress : { ...s.progress, mail: s.progress.mail.map((x) => (x.id === id ? { ...x, read: true } : x)) };
    set({ mailOpenId: id, progress });
    // Membaca surat harian = menerima 3 tugas hari ini
    if (m.kind === 'daily' && progress.quests && progress.quests.day === m.day && !progress.quests.accepted) get().acceptDailyQuests();
  },

  acceptDailyQuests: () => {
    const s = get();
    const q = s.progress.quests;
    if (!q || q.accepted) return;
    set({ progress: { ...s.progress, quests: { ...q, accepted: true } } });
    SoundEngine.play('pop');
    get().pushToast('📋 3 tugas hari ini tercatat di Papan Tugas. Semangat!', 'success');
  },

  claimQuest: (id) => {
    const s = get();
    const q = s.progress.quests;
    const item = q?.list.find((x) => x.id === id);
    if (!q || !item || item.claimed || !questDone(item)) return;
    set({
      progress: { ...s.progress, coins: s.progress.coins + item.rewardCoins, quests: { ...q, list: q.list.map((x) => (x.id === id ? { ...x, claimed: true } : x)) } },
    });
    SoundEngine.play('coin');
    emitParticles('coin', playerRuntime.pos.x, 1.8, playerRuntime.pos.z, 12, 0.5);
    get().gainExp(item.rewardExp);
    get().pushToast(`Hadiah tugas: +${item.rewardCoins} Koin & +${item.rewardExp} EXP!`, 'success');
  },

  claimQuestBonus: () => {
    const s = get();
    const q = s.progress.quests;
    if (!q || q.bonusClaimed || !q.list.every((x) => x.claimed)) return;
    set({ progress: { ...s.progress, coins: s.progress.coins + QUEST_BONUS.coins, quests: { ...q, bonusClaimed: true } } });
    SoundEngine.play('levelup');
    emitParticles('sparkle', playerRuntime.pos.x, 1.8, playerRuntime.pos.z, 24, 0.7);
    get().gainExp(QUEST_BONUS.exp);
    get().pushToast(`Semua tugas hari ini beres! Bonus +${QUEST_BONUS.coins} Koin & +${QUEST_BONUS.exp} EXP 🎉`, 'success');
  },

  // ==========================================================================
  // v1.6 — Bersihkan Lahan Massal (diskon borongan)
  // ==========================================================================
  openBulkClear: (cell) => {
    const s = get();
    if (s.screen !== 'PLAYING' || s.mode !== 'play' || s.location !== 'farm' || s.sleeping) return;
    set({ bulkClearCell: cell });
    s.openModal('bulkClear');
  },

  executeBulkClear: (id) => {
    const s = get();
    if (s.mode !== 'play' || s.location !== 'farm') return;
    const opt = computeClearOptions(s.farm, s.bulkClearCell ?? -1, playerRuntime.pos.x, playerRuntime.pos.z).find((o) => o.id === id);
    const inside = obstaclesInsideFence(s.farm);
    const cells = opt ? opt.cells.filter((c) => inside.has(c)) : [];
    if (!opt || cells.length === 0) {
      s.pushToast('Tidak ada rintangan untuk paket ini.', 'info');
      SoundEngine.play('click');
      return;
    }
    if (s.progress.coins < opt.price) {
      s.pushToast(`Koin kurang! Paket ini butuh ${opt.price.toLocaleString('id-ID')} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const now = Date.now();
    // 1 batch: koin, wilderness, quest → GridOccupancy & mesh rintangan dibangun ulang SEKALI
    set({
      farm: { ...s.farm, updatedAt: now, wilderness: { ...s.farm.wilderness, clearedCells: [...s.farm.wilderness.clearedCells, ...cells] } },
      progress: { ...s.progress, coins: s.progress.coins - opt.price, quests: bumpQuests(s.progress.quests, 'clear', cells.length) },
      selectedObstacle: null,
      bulkClearCell: null,
      modals: { ...s.modals, bulkClear: false },
    });
    get().resetInteractionState();
    const step = Math.max(1, Math.ceil(cells.length / 14));
    const kinds = getActiveObstacles(s.farm.wilderness);
    for (let i = 0; i < cells.length; i += step) {
      const c = cells[i];
      const rock = kinds.get(c) === 'rock';
      emitParticles(rock ? 'debris' : 'wood', cellX(c) + 0.5, 0.6, cellZ(c) + 0.5, cells.length > 6 ? 8 : 16, 0.5);
      emitParticles(rock ? 'dust' : 'leaf', cellX(c) + 0.5, 0.9, cellZ(c) + 0.5, cells.length > 6 ? 5 : 12, 0.6);
    }
    playActionAnim('chop', 700);
    SoundEngine.play('break');
    cameraRuntime.shake = Math.min(0.55, 0.25 + cells.length * 0.01);
    const px = playerRuntime.pos.x;
    const pz = playerRuntime.pos.z;
    get().addFloatingText(`-${opt.price.toLocaleString('id-ID')} Koin · ${cells.length} rintangan bersih!`, px, pz, '#B5651D', 1.9);
    get().gainExp(Math.max(EXP_REWARD.clear, Math.round(EXP_REWARD.clear * cells.length * (1 - opt.discount))), px, pz);
    get().pushToast(
      `Lahan bersih! ${describeCounts(opt.counts)} disingkirkan${opt.base > opt.price ? ` — hemat ${(opt.base - opt.price).toLocaleString('id-ID')} Koin` : ''}.`,
      'success',
    );
  },

  // ==========================================================================
  // v1.6 — Distrik Pak Tani & Pekerja Permanen
  // ==========================================================================
  talkToPakTani: () => {
    const s = get();
    if (s.location !== 'district') return;
    SoundEngine.play('pop');
    if (s.workerTut === 'welcome' || s.workerTut === 'talk') set({ workerTut: 'hire', workerTutCard: 0 });
    s.openModal('hireWorker');
  },

  setWorkerTut: (step) => {
    const s = get();
    if (step === 'off') {
      // Lewati / selesai → tidak muncul lagi di kunjungan berikutnya
      set({
        workerTut: 'off',
        workerTutCard: 0,
        progress: s.progress.flags.workerTutorialDone ? s.progress : { ...s.progress, flags: { ...s.progress.flags, workerTutorialDone: true } },
      });
      return;
    }
    set({ workerTut: step, workerTutCard: 0 });
  },

  setHudPop: (pop) => {
    if (get().hudPop === pop) return;
    set({ hudPop: pop });
    if (pop) SoundEngine.play('click');
  },

  nextWorkerTutCard: () => {
    const s = get();
    if (s.workerTut !== 'hire') return;
    SoundEngine.play('click');
    set({ workerTutCard: Math.min(3, s.workerTutCard + 1) });
  },

  hireWorker: (role) => {
    const s = get();
    const def = WORKERS[role];
    if (s.progress.workers[role].hired || !districtUnlocked(s.progress)) return;
    if (s.progress.coins < def.cost) {
      s.pushToast(`Koin kurang! Merekrut ${def.name} butuh ${def.cost.toLocaleString('id-ID')} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    set({
      progress: {
        ...s.progress,
        coins: s.progress.coins - def.cost,
        workers: { ...s.progress.workers, [role]: { hired: true, active: true } },
        flags: { ...s.progress.flags, workerTutorialDone: true },
      },
      workerTut: s.workerTut === 'off' ? 'off' : 'hired',
      workerTutCard: 0,
      // saat mini-tutorial: tutup panel agar pesan Pak Tani tampil
      modals: s.workerTut === 'off' ? s.modals : { ...s.modals, hireWorker: false },
    });
    workerRuntime.place(role, WORKER_HOME_SPOTS[role].x, WORKER_HOME_SPOTS[role].z);
    SoundEngine.play('levelup');
    emitParticles('sparkle', playerRuntime.pos.x, 1.8, playerRuntime.pos.z, 20, 0.6);
    s.pushToast(`${def.name} si ${def.title} resmi bergabung! Ia langsung menuju kebunmu.`, 'success');
    void get().saveNow(true);
  },

  setWorkerActive: (role, active) => {
    const s = get();
    if (!s.progress.workers[role].hired) return;
    set({ progress: { ...s.progress, workers: { ...s.progress.workers, [role]: { ...s.progress.workers[role], active } } } });
    SoundEngine.play('click');
  },

  setWorkerSeedPref: (pref) => {
    const s = get();
    set({ progress: { ...s.progress, workerSeedPref: pref } });
    SoundEngine.play('click');
  },

  workerPlant: (cell, cropId) => {
    const s = get();
    const obj = objectMapOf(s.farm.gridObjects).get(cell);
    if (!obj || obj.type !== 'soil' || obj.crop || s.progress.seeds[cropId] <= 0) return false;
    if (!isInsideFence(FENCE_LEVELS[s.farm.fenceLevel].bounds, obj.x, obj.z)) return false;
    const now = Date.now();
    const raining = isRainy(s.progress.weather.current);
    set({
      farm: replaceObject(s.farm, cell, (o) => ({ ...o, crop: { cropId, plantedAt: now, bonusSec: 0, isWatered: raining, wateredAt: now } })),
      progress: { ...s.progress, seeds: { ...s.progress.seeds, [cropId]: s.progress.seeds[cropId] - 1 } },
    });
    if (s.location === 'farm' && s.mode !== 'visit') {
      emitParticles('dirt', obj.x + 0.5, 0.2, obj.z + 0.5, 8, 0.3);
      emitParticles('leaf', obj.x + 0.5, 0.3, obj.z + 0.5, 3, 0.25);
    }
    return true;
  },

  workerWater: (cell) => {
    const s = get();
    const obj = objectMapOf(s.farm.gridObjects).get(cell);
    const now = Date.now();
    if (!obj?.crop || obj.crop.isWatered || cropProgress(obj.crop, now) >= 1) return false;
    set({ farm: replaceObject(s.farm, cell, (o) => (o.crop ? { ...o, crop: { ...o.crop, isWatered: true, wateredAt: now } } : o)) });
    if (s.location === 'farm' && s.mode !== 'visit') emitParticles('water', obj.x + 0.5, 0.7, obj.z + 0.5, 12, 0.35);
    return true;
  },

  workerServe: () => {
    const s = get();
    const target = s.npcs.find((n) => n.phase === 'WAITING' && s.progress.harvest[n.order.cropId] >= n.order.qty);
    if (!target) return false;
    const sale = applySale(s, target, Date.now());
    set({ progress: sale.progress, npcs: sale.npcs });
    const slot = QUEUE_SLOTS[target.slot];
    const here = s.location === 'farm' && s.mode !== 'visit';
    if (here) {
      emitParticles('coin', slot.x, 1.6, slot.z, 12, 0.4);
      SoundEngine.play('coin');
      get().addFloatingText(`Joko: +${sale.earn} Koin${sale.trending ? ' · Tren!' : ''}`, slot.x, slot.z, '#E0A100', 2.3);
    }
    get().gainExp(sale.trending ? EXP_REWARD.serveTrend : EXP_REWARD.serve);
    return true;
  },

  workerOpenKiosk: () => {
    const s = get();
    if (s.progress.kioskOpen || !isKioskHours(s.clockMinutes)) return;
    set({ progress: { ...s.progress, kioskOpen: true } });
    if (s.location === 'farm' && s.mode !== 'visit') {
      SoundEngine.play('kiosk');
      get().pushToast('Joko membuka kios. Pelanggan segera berdatangan!', 'success');
    }
  },

  // ==========================================================================
  // Notifikasi
  // ==========================================================================
  pushToast: (text, tone = 'info') => {
    toastTimer += 1;
    const id = `t${toastTimer}`;
    // Satu pill saja: toast baru menggantikan yang lama agar tidak menumpuk di atas kartu/tutorial
    set({ toasts: [{ id, text, tone }] });
    window.setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3000);
  },

  addFloatingText: (text, x, z, color = '#7C4A21', y = 1.5) => {
    toastTimer += 1;
    const id = `f${toastTimer}`;
    const p = projectToScreen(x, y, z);
    set((s) => ({ floatingTexts: [...s.floatingTexts.slice(-5), { id, text, sx: p.x, sy: p.y, color }] }));
    window.setTimeout(() => set((s) => ({ floatingTexts: s.floatingTexts.filter((t) => t.id !== id) })), 1500);
  },
}));

// ============================================================================
// Rekonstruksi matriks collision setiap kali kebun aktif berubah
// (pagar melebar, rintangan dibersihkan, dekorasi berubah, pindah mode)
// ============================================================================
let lastGridFarm: FarmData | null = null;
let lastGridLocation: GameLocation = 'farm';
const syncGrid = (s: GameStore) => {
  const loc: GameLocation = s.screen === 'PLAYING' ? s.location : 'farm';
  if (loc === 'town' || loc === 'district') {
    if (lastGridLocation !== loc) {
      lastGridLocation = loc;
      lastGridFarm = null;
      if (loc === 'town') gridOccupancy.rebuildTown();
      else gridOccupancy.rebuildDistrict();
    }
    return;
  }
  const f = selectActiveFarm(s);
  if (f === lastGridFarm && lastGridLocation === 'farm') return;
  lastGridLocation = 'farm';
  lastGridFarm = f;
  gridOccupancy.rebuild({ fenceLevel: f.fenceLevel, obstacles: getActiveObstacles(f.wilderness), objects: f.gridObjects });
};
syncGrid(useGameStore.getState());
useGameStore.subscribe(syncGrid);

// ============================================================================
// Auto-save debounced (hanya data kebun milik sendiri saat bermain)
// ============================================================================
let saveTimer: number | undefined;
useGameStore.subscribe((s, prev) => {
  if (s.screen !== 'PLAYING') return;
  if (s.farm === prev.farm && s.progress === prev.progress && s.tutorial === prev.tutorial) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const cur = useGameStore.getState();
    if (cur.screen === 'PLAYING') void FarmApiService.saveFarm(buildSave(cur));
  }, 1500);
});

// ============================================================================
// Quest selesai → toast ajakan klaim (satu tempat untuk semua sumber progres)
// ============================================================================
useGameStore.subscribe((s, prev) => {
  const q = s.progress.quests;
  const pq = prev.progress.quests;
  if (!q || !pq || q === pq || q.day !== pq.day || s.screen !== 'PLAYING') return;
  for (const item of q.list) {
    const before = pq.list.find((x) => x.id === item.id);
    if (before && !questDone(before) && questDone(item)) {
      SoundEngine.play('pop');
      s.pushToast(`📋 Tugas selesai: ${questText(item)}! Klaim hadiahnya di Papan Tugas.`, 'success');
    }
  }
});

/** dipakai UI untuk menampilkan nama cuaca */
export const weatherLabel = (s: Pick<GameStore, 'progress'>): string => WEATHER_INFO[s.progress.weather.current].label;


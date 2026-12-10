import { create } from 'zustand';
import {
  CANOPY_COLORS,
  CROPS,
  CROP_ORDER,
  DAY_START,
  DECOR_ITEMS,
  EXP_REWARD,
  EXP_CURVE_VERSION,
  LEGACY_LEVEL_EXP,
  harvestExp,
  plantExp,
  recapBonusExp,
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
  STARTER_SOIL_CELLS,
  TUT_PLOT_GOAL,
  TOWN_ARRIVE_PATH,
  TOWN_DEPART_PATH,
  TRAVEL_BACKOUT_MS,
  TRAVEL_DRIVE_MS,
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
  unlockedCrops,
  upgradeValue,
  isKioskHours,
  rollYield,
  MINUTE_GROWTH_SEC,
  DISTRICT_ARRIVE_PATH,
  DISTRICT_DEPART_PATH,
  DISTRICT_DISMOUNT,
  WORKER_HOME_SPOTS,
  BUILDING_INFO,
  HOUSE_TIERS,
  basketCapacity,
  kioskSlotCount,
  levelForExp,
  COOP_COST,
  COOP_EGGS_MAX,
  COOP_RECT,
  COOP_UNLOCK_LEVEL,
  FERTILIZERS,
  MARKET_DAY_SPAWN_FACTOR,
  VIP_BONUS_EXP,
  VIP_CHANCE,
  VIP_CHANCE_MARKET,
  VIP_START_DAY,
  inCoopRect,
  isMarketDay,
  orderFulfillable,
  orderLines,
  produceShortName,
  stockOf,
} from '../data/catalog';
import { ACHIEVEMENTS, ACHIEVEMENT_BY_ID, achievementDone, achievementsClaimable } from '../data/achievements';
import { PETS, PET_BUFF_MS, PET_EXP, PET_NAME_MAX, PET_UNLOCK_LEVEL } from '../data/pets';
import { petRuntime } from '../systems/PetRuntime';
import { OnlineFarmService, buildSnapshot, isDeviceOnline, onlineConfigured, snapshotHash, ONLINE_ERROR_TEXT, type OnlineVisitItem } from '../services/onlineFarmService';
import { generateFarmCode, localDayKey, normalizeFarmCode } from '../services/onlineIdentity';
import { useOnlineStore } from './useOnlineStore';
import { deriveSeenGuides, type GuideId } from '../data/featureGuides';
import {
  QUEST_BONUS,
  questExp,
  claimableCount,
  generateDailyQuests,
  makeDailyMail,
  makeHarvesterMail,
  makeInviteMail,
  makeMarketDayMail,
  questDone,
  questText,
} from '../data/dailyQuests';
import { BASIC_WORKERS, DISTRICT_OPEN_LEVEL, DISTRICT_UNLOCK_LEVEL, HARVESTER_UNLOCK_LEVEL, WORKERS, WORKER_SPEED, workerUnlocked } from '../data/workers';
import { computeClearOptions, describeCounts, obstaclesInsideFence, type ClearOptionId } from '../systems/BulkClear';
import { WEATHER_INFO, isRainy, planDayWeather } from '../systems/Weather';
import { workerRuntime } from '../systems/WorkerRuntime';
import { FarmApiService } from '../services/FarmApiService';
import { cropProgress, fertBoost, fertilizerBonusSec, isGoldenCandidate, secondsLeft } from '../systems/CropMath';
import { objectMapOf, rectDistance } from '../systems/FarmIndex';
import { CELL_BLOCKED, gridOccupancy } from '../systems/GridOccupancy';
import { resolveInteraction } from '../systems/Interactions';
import { stopWaterHold } from '../systems/Gestures';
import { NPC_PATIENCE_MS, NPC_SERVED_MS, NPC_SPAWN_MS, leaveDurationMs } from '../systems/NpcPaths';
import {
  COMBO_PATIENCE,
  comboBonusPct,
  counterQueue,
  customerName,
  emptyCounter,
  fitPacked,
  nextNeeded,
  orderQty,
  packedComplete,
  packedTotal,
  patienceLeft,
  saleQuote,
  shelfAvailable,
  superOffered,
  type SaleExtras,
} from '../systems/KioskCounter';
import { kioskSfx } from '../audio/kioskSfx';
import { makeCustomer } from '../data/npcProfiles';
import { harvestDone, plantDone, plotStats, seedCostMissing, seedGoal, waterDone } from '../systems/TutorialGoals';
import { CLOSURE_TEXT, applyBorong, borongExtra, customerSpawnGap } from '../systems/KioskEnv';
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
import { emitGuideEvent } from '../systems/guideEvents';
import { beginTravel, travelRuntime } from '../systems/Travel';
import { projectToScreen } from '../systems/ScreenProject';
import { npcPose, npcReachedQueue, type NpcPose } from '../systems/NpcPaths';
import { getActiveObstacles } from '../systems/Wilderness';
import type {
  AchievementId,
  FertilizerKind,
  PetKind,
  ProduceId,
  BuildingKind,
  BuildingTier,
  WorkerSpeedLevel,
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
  NpcOrder,
  NpcState,
  PlayerProgress,
  Rotation,
  SaveGame,
  Screen,
  Toast,
  ToastTone,
  ReminderBanner,
  ReminderKind,
  KioskCounterState,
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
  /** v1.11: panduan fitur yang sedang berjalan (1 sekaligus) + antrean berikutnya */
  activeFeatureGuide: ActiveFeatureGuide | null;
  featureGuideQueue: GuideId[];
  /** tab aktif di modal yang dipandu (dibaca Spotlight untuk menentukan langkah) */
  uiTabs: UiTabs;
  setUiTab: <K extends keyof UiTabs>(key: K, value: UiTabs[K]) => void;
  /** v1.10: kunjungan ke kebun pemain online (null = kebun contoh NPC / kode TA1) */
  visitOnline: { code: string } | null;
  /** hewan peliharaan milik kebun yang dikunjungi (dari snapshot online) */
  visitPet: { kind: PetKind; name: string } | null;
  community: CommunityEntry[];

  npcs: NpcState[];
  lastNpcSpawnAt: number;
  interaction: Interaction | null;
  selectedObstacle: number | null;
  /** v1.15 — dialog konfirmasi "Perluas Lahan" di Mode Dekor (tab Kebun & Air) */
  expandConfirm: boolean;
  setExpandConfirm: (open: boolean) => void;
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
  /** v1.17 — banner pengingat 8 detik (Langsung Praktik / Lewati Semua) */
  reminder: ReminderBanner | null;
  /** v1.18 — Mode Etalase Kios (isi meja kemasan & pelanggan aktif; terbuka = modals.kioskCounter) */
  counter: KioskCounterState;
  /** v1.23 — Combo Layanan Kilat: BUNGKUS beruntun saat kesabaran ≥ 50% (bonus +5% … +25%) */
  kioskComboStreak: number;
  /** pelanggan yang kesabarannya sudah turun < 50% (combo sudah diputus karenanya) */
  kioskComboLapsed: string[];
  /** v1.23 — banner Panduan Restock yang ditutup pemain (kunci = komoditas yang habis) */
  restockHidden: string | null;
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
  serveCustomer: (npcId?: string, extras?: SaleExtras) => void;
  /** v1.23 — Panduan Kios 3 langkah selesai / dilewati ("Lewati Panduan") */
  finishKioskCoach: () => void;
  dismissRestock: (key: string) => void;
  // --- v1.18 Mode Etalase Kios
  openKioskCounter: () => void;
  closeKioskCounter: () => void;
  /** pilih tiket pelanggan (isi meja kemasan disesuaikan dengan aman) */
  counterSelect: (npcId: string) => void;
  /** v1.19 — ambil Kantong Plastik ke Meja Bungkus (wajib sebelum memasukkan item) */
  counterTakeBag: (by?: 'player' | 'joko') => boolean;
  /** ketuk keranjang di atas meja: +1 item ke kantong plastik (Joko juga memakai ini) */
  counterAdd: (id: ProduceId, by?: 'player' | 'joko') => 'ok' | 'none' | 'noBag' | 'notNeeded' | 'full' | 'noStock';
  /** ketuk item di meja kemasan: kembalikan 1 ke rak */
  counterRemove: (id: ProduceId) => void;
  /** tombol ULANG */
  counterReset: () => void;
  /** tombol BUNGKUS / SERAHKAN — memakai penjualan resmi serveCustomer */
  counterServe: () => boolean;
  /** Joko (Pekerja Penjual) memasukkan 1 item yang dibutuhkan */
  counterJokoTick: () => boolean;
  /** pelanggan aktif pergi / dilayani → pilih #1 berikutnya */
  counterSync: () => void;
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

  // --- v1.10 Kunjungan Online (Supabase; fallback offline otomatis)
  /** unggah snapshot kebun sendiri. manual = tombol "Sinkronkan Online" (tanpa throttle 20 dtk) */
  syncOnline: (manual?: boolean) => Promise<void>;
  /** jadwalkan auto-sync (throttle min. 20 detik, lewati bila snapshot tidak berubah) */
  requestAutoSync: (reason: string) => void;
  /** cek kunjungan teman (Like / Bantu Siram) yang belum diklaim → surat + siram otomatis */
  claimOnlineVisits: () => Promise<void>;
  loadOnlineFarms: (query?: string) => Promise<void>;
  visitOnlineFarm: (code: string) => Promise<boolean>;
  /** tombol "Bantu Siram 💧" saat berkunjung ke kebun online (1× per hari per kebun) */
  helpWaterOnline: () => Promise<void>;

  // --- jam, ekonomi, progresi
  clockTick: (dtMs: number) => void;
  gainExp: (amount: number, x?: number, z?: number) => void;
  toggleKiosk: () => void;
  /** v1.14 — ubah status kios (toast, Joko, tutorial). Tanpa cek jam — pemanggil yang memeriksa. */
  setKioskOpen: (open: boolean) => void;
  /** v1.14 — pilihan di langkah tutorial KIOSK_CHOICE */
  tutorialKioskChoice: (choice: 'close' | 'free') => void;
  /** v1.14 — kios ditutup saat fase bebas: 'sleep' = pandu ke Tidur sekarang, 'stay' = tetap bebas sampai 19:00 */
  tutorialFreeFarmPrompt: (choice: 'sleep' | 'stay') => void;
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

  // --- v1.8: upgrade bangunan, Rina si Pemanen, latih pekerja
  /** Bengkel Pasar Kota → Upgrade Bangunan (Rumah / Kios ke tier berikutnya) */
  buyBuildingUpgrade: (kind: BuildingKind) => void;
  /** Balai Pak Tani → Latih Pekerja (kecepatan Lv. 1 → 2 → 3) */
  trainWorker: (role: WorkerRole) => void;
  /** Rina memanen 1 petak matang (false = gagal / keranjang penuh) */
  workerHarvest: (cell: number) => boolean;

  // --- v1.9: pupuk, hewan peliharaan, kandang ayam, pencapaian
  buyFertilizer: (kind: FertilizerKind, qty: number) => void;
  /** taburkan pupuk ke tanaman tumbuh terdekat (1 tap) */
  applyFertilizer: (kind: FertilizerKind) => void;
  adoptPet: (kind: PetKind, name: string) => void;
  renamePet: (name: string) => void;
  petPet: () => void;
  buildCoop: () => void;
  collectEggs: () => void;
  claimAchievement: (id: AchievementId) => void;

  // --- tutorial
  tutorialEvent: (evt: TutorialEvent) => void;
  /** tombol "Lanjut" pada tur tombol HUD */
  tutorialNext: () => void;
  claimTutorialReward: () => void;
  /** v1.17 — "Lewati Semua" (Tahap 2): akhiri seluruh tutorial + banner pengingat 8 detik */
  skipTutorial: () => void;
  /** v1.17 — "Langsung Praktik" (Tahap 1): lewati pengenalan tombol → langkah pertama praktik (MOVE) */
  skipTutorialTour: () => void;
  restartTutorial: () => void;
  /** v1.23 — langkah panen tutorial: tombol "Percepat" di balon Pak Tani → semua tanaman langsung matang */
  tutorialRushGrowth: () => void;
  /**
   * v1.24 — pengaman anti-macet: periksa ulang target langkah hitungan (benih 6+6 · tanam/siram/panen 12) tanpa
   * menunggu aksi pemain. Dipanggil berkala (GameLoops), setelah panen & saat save dimuat — mis. tanaman yang
   * keburu matang sendiri membuat "Disiram: 12/12 ✓" tanpa siraman terakhir.
   */
  tutorialCheck: () => void;

  // --- notifikasi
  /** durationMs opsional (default 3 detik) */
  pushToast: (text: string, tone?: ToastTone, durationMs?: number) => void;
  /** v1.17 — banner pengingat di bawah Top Bar (default 8.000 ms), tidak tertimpa toast biasa */
  showReminder: (kind: ReminderKind, durationMs?: number) => void;
  dismissReminder: () => void;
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
  // v1.26: langsung setelah bergerak → buka Surat dari Pak Tani → tekan tombol Riset → baru naik motor ke Pasar Kota
  'READ_MAIL',
  'OPEN_RESEARCH',
  // motor ke Pasar Kota → beli 6 Wortel + 6 Tomat → pulang → tanam 12 → siram 12 → panen → jual
  'GO_TO_MOTORBIKE',
  'BUY_SEED_IN_TOWN',
  'RETURN_HOME_MOTORBIKE',
  'INTERACTIVE_PLANT',
  'INTERACTIVE_WATER',
  'HARVEST_CROPS',
  'HARVEST_AND_SELL',
  // v1.26: setelah penjualan pertama → cek Tugas Harian, lalu Buka/Tutup Kios & Tidur
  'CHECK_QUESTS',
  'KIOSK_CHOICE',
  'SLEEP_NEXT_DAY',
  'FINISH_GUIDE',
];
/** Tahap 1 — Pengenalan Tombol & UI: maju dengan tombol "Lanjut", dilewati dengan "Langsung Praktik" */
export const TOUR_STEPS: TutorialStep[] = ['TOUR_INFO', 'TOUR_RESOURCES', 'TOUR_MAIL_QUEST', 'TOUR_RESEARCH', 'TOUR_MODES', 'TOUR_CAMERA', 'TOUR_CONTROLS'];
/** Tahap 2 — Praktik Gameplay (gerak → surat → riset → motor & beli benih → pulang → tanam → siram → panen → jual → tugas → buka/tutup kios → tidur) */
export const PRACTICE_STEPS: TutorialStep[] = TUTORIAL_ORDER.filter((st) => !TOUR_STEPS.includes(st) && st !== 'FINISH_GUIDE');
/**
 * v1.26 — 11 langkah praktik yang dilihat pemain (titik progres 1/11 … 11/11):
 *  1 Gerak · 2 Surat · 3 Riset · 4 ke Pasar Kota · 5 Beli 6+6 benih & pulang · 6 Tanam · 7 Siram · 8 Panen ·
 *  9 Jaga Kios · 10 Tugas Harian · 11 Istirahat (pilih tutup kios / lanjut sampai malam, lalu Tidur)
 */
export const PRACTICE_GROUPS: TutorialStep[][] = [
  ['MOVE'],
  ['READ_MAIL'],
  ['OPEN_RESEARCH'],
  ['GO_TO_MOTORBIKE'],
  ['BUY_SEED_IN_TOWN', 'RETURN_HOME_MOTORBIKE'],
  ['INTERACTIVE_PLANT'],
  ['INTERACTIVE_WATER'],
  ['HARVEST_CROPS'],
  ['HARVEST_AND_SELL'],
  ['CHECK_QUESTS'],
  ['KIOSK_CHOICE', 'SLEEP_NEXT_DAY'],
];
/** nomor langkah praktik (1-based) yang ditampilkan untuk sebuah langkah internal */
export const practiceIndex = (step: TutorialStep): number => PRACTICE_GROUPS.findIndex((g) => g.includes(step)) + 1;
/** v1.17 — durasi banner pengingat (Langsung Praktik / Lewati Semua) */
export const REMINDER_MS = 8000;
const TUTORIAL_EVENT_FOR: Partial<Record<TutorialStep, TutorialEvent>> = {
  TOUR_INFO: 'tour_next',
  TOUR_RESOURCES: 'tour_next',
  TOUR_MAIL_QUEST: 'tour_next',
  TOUR_RESEARCH: 'tour_next',
  TOUR_MODES: 'tour_next',
  TOUR_CAMERA: 'tour_next',
  TOUR_CONTROLS: 'tour_next',
  MOVE: 'moved',
  READ_MAIL: 'mail_opened',
  OPEN_RESEARCH: 'research_opened',
  GO_TO_MOTORBIKE: 'arrived_town',
  BUY_SEED_IN_TOWN: 'seed_bought',
  RETURN_HOME_MOTORBIKE: 'returned_home',
  INTERACTIVE_PLANT: 'planted',
  INTERACTIVE_WATER: 'watered',
  HARVEST_CROPS: 'harvested',
  HARVEST_AND_SELL: 'sold',
  CHECK_QUESTS: 'quests_opened',
  KIOSK_CHOICE: 'kiosk_closed',
  SLEEP_NEXT_DAY: 'slept',
};
const freshTutorial = (active: boolean): TutorialState => ({ active, step: 'TOUR_INFO', boughtInTown: false, freeFarm: false, freeFarmPrompt: false, harvested: 0, watered: 0 });

/** v1.23 — langkah praktik berbasis hitungan: selesai hanya bila targetnya terpenuhi (6+6 benih · 12 petak) */
const tutorialGoalMet = (s: GameStore, step: TutorialStep): boolean => {
  switch (step) {
    case 'BUY_SEED_IN_TOWN':
      return seedGoal(s.progress).done;
    case 'INTERACTIVE_PLANT':
      return plantDone(plotStats(s.farm, Date.now()), s.tutorial, s.progress);
    case 'INTERACTIVE_WATER':
      return waterDone(plotStats(s.farm, Date.now()), s.tutorial);
    case 'HARVEST_CROPS':
      return harvestDone(plotStats(s.farm, Date.now()), s.tutorial);
    default:
      return true;
  }
};
const COUNT_STEPS: TutorialStep[] = ['BUY_SEED_IN_TOWN', 'INTERACTIVE_PLANT', 'INTERACTIVE_WATER', 'HARVEST_CROPS'];

/**
 * v1.14 — fase "Lanjut Berkebun (sampai 19:00)": selama jam kios (06:00–19:00) seluruh UI tutorial
 * (balon, kartu, panah UI & 3D) disembunyikan; pukul 19:00 tutorial kembali di langkah Tidur.
 */
export const tutorialFreeFarm = (s: Pick<GameStore, 'tutorial' | 'clockMinutes'>): boolean =>
  s.tutorial.active && s.tutorial.freeFarm && isKioskHours(s.clockMinutes);
/** v1.14 — UI tutorial disembunyikan total (fase bebas tanpa kartu tawaran tidur) */
export const tutorialHidden = (s: Pick<GameStore, 'tutorial' | 'clockMinutes'>): boolean => tutorialFreeFarm(s) && !s.tutorial.freeFarmPrompt;
const KIOSK_GUIDE_ID = 'highlight_kiosk_toggle' as const;

// Lini masa perjalanan motor (ms sejak tombol Berangkat ditekan)
const TRAVEL_MOUNT_MS = 350;
// v1.26: mundur pelan keluar parkiran (0,9 dtk) lalu melaju (1,2 dtk) — total & jadwal layar transisi sama seperti sebelumnya
const TRAVEL_DEPART_MS = TRAVEL_BACKOUT_MS + TRAVEL_DRIVE_MS;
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
  // v1.9: Hari Pasar Raya (kelipatan 7) → surat pengumuman ikut tiba pagi itu
  const market = isMarketDay(day) ? [makeMarketDayMail(day)] : [];
  const keep = progress.mail.filter(
    (m) => m.id !== `mail_daily_${day}` && m.id !== `mail_market_${day}` && ((m.kind !== 'daily' && m.kind !== 'event') || day - m.day < 3),
  );
  const mail: MailItem[] = [makeDailyMail(day, board), ...market, ...keep].slice(0, 20);
  return { quests: board, mail };
};

export const unreadMailCount = (p: PlayerProgress): number => p.mail.filter((m) => !m.read).length;
export const questClaimable = (p: PlayerProgress): number => claimableCount(p.quests);
export const hiredWorkers = (p: PlayerProgress): WorkerRole[] => (Object.keys(p.workers) as WorkerRole[]).filter((r) => p.workers[r].hired);
/** v1.9: distrik bisa dikunjungi mulai Lv. 3 (rekrut pekerja tetap Lv. 5) */
export const districtUnlocked = (p: PlayerProgress): boolean => p.level >= DISTRICT_OPEN_LEVEL;
/** badge tombol Tugas 📋 = hadiah tugas harian + pencapaian yang siap diklaim */
export const questBadgeCount = (s: Pick<GameStore, 'progress' | 'farm'>): number => claimableCount(s.progress.quests) + achievementsClaimable(s.progress, s.farm);

/** Kios efektif buka: sakelar BUKA + jam operasional 06:00–18:59 */
export const kioskIsOpen = (s: Pick<GameStore, 'progress' | 'clockMinutes'>): boolean => s.progress.kioskOpen && isKioskHours(s.clockMinutes);

/** isi keranjang: semua hasil panen (termasuk emas) + telur */
const totalHarvest = (p: PlayerProgress): number => CROP_ORDER.reduce((a, c) => a + p.harvest[c], 0) + p.eggs;

// ----------------------------------------------------------------------------
// v1.8 — Keranjang Panen berkapasitas (40 + 10×Level + bonus Rumah Tier 2/3)
// ----------------------------------------------------------------------------
export const basketTotal = totalHarvest;
export const basketCap = (s: Pick<GameStore, 'progress' | 'farm'>): number => basketCapacity(s.progress.level, s.farm.houseTier);
/** Penuh = isi ≥ kapasitas. (Panen terakhir boleh sedikit melebihi kapasitas agar hasil tidak terbuang.) */
export const basketFull = (s: Pick<GameStore, 'progress' | 'farm'>): boolean => totalHarvest(s.progress) >= basketCap(s);
/** Jumlah slot antrean kios di kebun yang sedang tampil (kebun sendiri / tetangga / diorama menu) */
export const queueSlotsFor = (s: Pick<GameStore, 'screen' | 'mode' | 'farm' | 'visitFarm' | 'menuFarm'>): number => kioskSlotCount(selectActiveFarm(s).kioskTier);

/** Modal besar yang menutupi layar: tutorial disembunyikan & aksi kontekstual dibekukan selama terbuka */
const BIG_MODALS: ModalId[] = [
  'featureGuides',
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
  'kioskCounter',
];
export interface ActiveFeatureGuide {
  id: GuideId;
  step: number;
  startedAt: number;
  /** diputar ulang dari Panduan Fitur */
  replay: boolean;
  /** cuplikan progres saat mulai (deteksi "sudah dicoba": upgrade, rekrut, pupuk, dll.) */
  snap: Record<string, number>;
  /** surat fitur yang memicu Mail-First Spotlight (null = tanpa surat) */
  mailId: string | null;
}
export interface UiTabs {
  quests: 'daily' | 'book' | 'ach';
  balai: 'hire' | 'train' | 'fert' | 'pets';
  shop: 'char' | 'building';
  visit: 'online' | 'npc';
}

export const bigModalOpen = (s: Pick<GameStore, 'modals' | 'recap' | 'levelUps'>): boolean =>
  s.recap !== null || s.levelUps.length > 0 || BIG_MODALS.some((id) => s.modals[id]);

/**
 * Pelanggan yang ditinggal (ke kota / berkunjung) tetap menunggu di antrean:
 * yang masih berjalan dianggap sudah tiba, kesabarannya dihitung ulang dari sekarang.
 */
// v1.26: TANPA teleport — yang sedang berjalan melanjutkan langkahnya dari titik saat pemain pergi
// (waktu fase digeser sepanjang lama pemain pergi); yang sudah mengantre tetap mengantre dengan kesabaran baru.
const queueFreeze = { at: 0 };
const freezeQueue = (): void => {
  queueFreeze.at = Date.now();
};
const resumeQueue = (npcs: NpcState[], now: number): NpcState[] => {
  const away = queueFreeze.at > 0 ? Math.max(0, now - queueFreeze.at) : 0;
  queueFreeze.at = 0;
  return npcs
    .filter((n) => n.phase === 'SPAWNING' || n.phase === 'WALKING_TO_SLOT' || n.phase === 'WAITING')
    .map((n) => (n.phase === 'WAITING' ? { ...n, phaseStartedAt: now } : { ...n, phaseStartedAt: n.phaseStartedAt + away }));
};

const closedModals = (): Record<ModalId, boolean> => ({
  featureGuides: false,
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
  kioskCounter: false,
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

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

/** barang yang boleh dipesan pelanggan: komoditas terbuka + telur (bila punya kandang) */
const orderPool = (s: GameStore): ProduceId[] => [...unlockedCrops(s.progress.level), ...(s.farm.coopBuilt || s.progress.eggs > 0 ? (['telur'] as ProduceId[]) : [])];

const generateOrder = (s: GameStore, ambient: boolean): NpcOrder => {
  if (ambient) {
    const c = pick(CROP_ORDER);
    return { cropId: c, qty: 1 + Math.floor(Math.random() * 3) };
  }
  const owned = orderPool(s).filter((c) => stockOf(s.progress, c) > 0);
  // v1.23: hari pertama / tutorial → pesanan acak bervariasi: hanya Wortel, hanya Tomat, atau Wortel + Tomat
  // (hari ke-1 di luar tutorial: hanya bila stok di keranjang memang baru Wortel/Tomat — pemain yang sudah lebih maju tetap pesanan biasa)
  const starter = owned.filter((c) => c === 'wortel' || c === 'tomat');
  const firstDay = s.progress.dayCount <= 1 && owned.length === starter.length;
  if ((s.tutorial.active || firstDay) && starter.length > 0) {
    // mendung berangin tetap boleh memborong (+1–2), kecuali saat tutorial (pesanan pertama dibuat ringan)
    const small = (c: ProduceId) => {
      const have = stockOf(s.progress, c);
      const q = 1 + Math.floor(Math.random() * Math.min(2, have));
      return s.tutorial.active ? q : applyBorong(q, borongExtra(s.progress.weather.current), have);
    };
    const kind = starter.length === 2 ? pick<'wortel' | 'tomat' | 'combo'>(['wortel', 'tomat', 'combo']) : starter[0];
    if (kind === 'combo') return { cropId: 'wortel', qty: small('wortel'), extra: { cropId: 'tomat', qty: small('tomat') } };
    return { cropId: kind, qty: small(kind) };
  }
  if (s.tutorial.active && owned.length > 0) return { cropId: owned[0], qty: 1 };
  const allowed = orderPool(s);
  const trends = s.progress.marketTrend.today;
  const ownedTrend = owned.filter((c) => c !== 'telur' && trends.includes(c));
  let cropId: ProduceId;
  const r = Math.random();
  if (ownedTrend.length > 0 && r < 0.55) cropId = pick(ownedTrend);
  else if (owned.length > 0 && r < 0.85) cropId = pick(owned);
  else if (trends.length > 0 && r < 0.93) cropId = pick(trends);
  else cropId = pick(allowed.length > 0 ? allowed : (['wortel'] as ProduceId[]));
  // panen kini menghasilkan beberapa buah sekaligus → pesanan 1–4 buah
  const have = stockOf(s.progress, cropId);
  const qty = have > 0 ? 1 + Math.floor(Math.random() * Math.min(4, have)) : 1 + Math.floor(Math.random() * 2);
  // v1.22: mendung berangin → pelanggan cenderung memborong +1–2 item (tidak melebihi stok)
  return { cropId, qty: applyBorong(qty, borongExtra(s.progress.weather.current), have) };
};

/** v1.9 — pesanan borongan VIP: 2 jenis berbeda (diutamakan yang ada di keranjang) */
const generateVipOrder = (s: GameStore): NpcOrder => {
  const pool = orderPool(s);
  const owned = pool.filter((c) => stockOf(s.progress, c) > 0);
  const first: ProduceId = owned.length > 0 && Math.random() < 0.75 ? pick(owned) : pick(pool);
  const rest = pool.filter((c) => c !== first);
  const restOwned = rest.filter((c) => stockOf(s.progress, c) > 0);
  const second: ProduceId = restOwned.length > 0 && Math.random() < 0.7 ? pick(restOwned) : pick(rest.length > 0 ? rest : (['tomat'] as ProduceId[]));
  const q1 = 2 + Math.floor(Math.random() * 3);
  return { cropId: first, qty: applyBorong(q1, borongExtra(s.progress.weather.current), stockOf(s.progress, first)), extra: { cropId: second, qty: 1 + Math.floor(Math.random() * 3) } };
};

/** "3× Mangga + 2× Tomat" */
export const describeOrder = (o: NpcOrder): string => orderLines(o).map((l) => `${l.qty}× ${produceShortName(l.cropId)}`).join(' + ');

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
  if (farm.coopBuilt && inCoopRect(x, z)) return { ok: false, reason: 'Area ini dipakai Kandang Ayam' };
  if (objectMapOf(farm.gridObjects).has(idx)) return { ok: false, reason: 'Petak sudah terisi' };
  if (getActiveObstacles(farm.wilderness).has(idx)) return { ok: false, reason: 'Bersihkan rintangan dulu' };
  return { ok: true };
};

type SetFn = (partial: Partial<GameStore>) => void;

/**
 * Surat otomatis dari Pak Tani (juga untuk save lama):
 *  - Lv. 5+ : undangan Distrik Pertanian Pak Tani (rekrut pekerja)
 *  - Lv. 7+ : pemberitahuan Rina si Pekerja Pemanen siap direkrut
 */
const sendInviteIfEligible = (get: () => GameStore, set: SetFn, toastDelayMs = 0): void => {
  const s = get();
  const flags = s.progress.flags;
  const wantDistrict = s.progress.level >= DISTRICT_UNLOCK_LEVEL && !flags.inviteSent;
  const wantHarvester = s.progress.level >= HARVESTER_UNLOCK_LEVEL && !flags.harvesterInviteSent;
  // v1.11: surat "Balai Tani Punya Toko Baru!" (v1.9, Lv. 3) digantikan surat panduan "Adopsi Sahabat Kebun!"
  // yang dikirim Feature Guide Director lengkap dengan Mail-First Spotlight → flag balaiMailSent cukup ditandai.
  const markBalai = s.progress.level >= DISTRICT_OPEN_LEVEL && !flags.balaiMailSent;
  if (!wantDistrict && !wantHarvester && !markBalai) return;
  const fresh: MailItem[] = [];
  if (wantHarvester) fresh.push(makeHarvesterMail(s.progress.dayCount));
  if (wantDistrict) fresh.push(makeInviteMail(s.progress.dayCount));
  set({
    progress: {
      ...s.progress,
      mail: [...fresh, ...s.progress.mail.filter((m) => !fresh.some((f) => f.id === m.id))].slice(0, 20),
      flags: {
        ...flags,
        inviteSent: flags.inviteSent || wantDistrict,
        harvesterInviteSent: flags.harvesterInviteSent || wantHarvester,
        balaiMailSent: flags.balaiMailSent || markBalai,
      },
    },
  });
  if (!wantDistrict && !wantHarvester) return;
  const show = () => {
    get().pushToast(
      wantHarvester
        ? '✉️ Surat dari Pak Tani: Rina si Pekerja Pemanen siap direkrut di Balai Tani!'
        : '✉️ Surat baru dari Pak Tani! Rekrut pekerja kebun di Balai Tani kini terbuka!',
      'success',
    );
    SoundEngine.play('pop');
  };
  if (toastDelayMs > 0) window.setTimeout(show, toastDelayMs);
  else show();
};

/** level menurut kurva EXP lama (v1.0–v1.11) */
const legacyLevelForExp = (exp: number): number => {
  let lv = 1;
  for (let i = 2; i <= MAX_LEVEL; i++) if (exp >= LEGACY_LEVEL_EXP[i]) lv = i;
  return lv;
};

/**
 * v1.12 — migrasi save ke kurva EXP baru:
 *  • level TIDAK pernah diturunkan; naik level lama yang tertunda (EXP lama sudah cukup) tetap dihormati
 *    lewat applyPendingLevelUps (lengkap dengan hadiah koin).
 *  • posisi di dalam level dipertahankan proporsional → bar EXP tetap sama persentasenya, dan EXP selalu berada
 *    di rentang valid LEVEL_EXP[level] ≤ exp < LEVEL_EXP[level + 1].
 *  • hadiah EXP tugas harian yang belum diklaim disesuaikan ke nilai baru.
 */
export const migrateExpCurve = (p: PlayerProgress): PlayerProgress => {
  if (p.expVersion >= EXP_CURVE_VERSION) return p;
  const lv = Math.min(MAX_LEVEL, Math.max(1, p.level, legacyLevelForExp(p.exp)));
  let exp: number;
  if (lv >= MAX_LEVEL) exp = LEVEL_EXP[MAX_LEVEL] + Math.max(0, p.exp - LEGACY_LEVEL_EXP[MAX_LEVEL]);
  else {
    const a = LEGACY_LEVEL_EXP[lv];
    const b = LEGACY_LEVEL_EXP[lv + 1];
    const frac = Math.min(0.999, Math.max(0, (p.exp - a) / (b - a)));
    const na = LEVEL_EXP[lv];
    const nb = LEVEL_EXP[lv + 1];
    exp = Math.min(nb - 1, Math.round(na + frac * (nb - na)));
  }
  const quests = p.quests
    ? { ...p.quests, list: p.quests.list.map((q) => (q.claimed ? q : { ...q, rewardExp: questExp(p.level, q.kind) })) }
    : p.quests;
  return { ...p, exp, quests, expVersion: EXP_CURVE_VERSION };
};

/**
 * Naik level yang "tertunda": save lama tertahan di batas Lv. 5 (v1.7) padahal EXP-nya sudah cukup
 * untuk Lv. 6–8 → naikkan sekarang lengkap dengan hadiah koin & modal Naik Level.
 */
const applyPendingLevelUps = (get: () => GameStore, set: SetFn): number[] => {
  const s = get();
  let { level, coins } = s.progress;
  const target = Math.min(MAX_LEVEL, levelForExp(s.progress.exp));
  if (target <= level) return [];
  const seeds = { ...s.progress.seeds };
  const ups: number[] = [];
  let earned = 0;
  while (level < target) {
    level += 1;
    coins += LEVEL_COIN_REWARD[level] ?? 0;
    earned += LEVEL_COIN_REWARD[level] ?? 0;
    cropsUnlockedAt(level).forEach((c) => {
      seeds[c] += 2;
    });
    ups.push(level);
  }
  set({ progress: { ...s.progress, level, coins, seeds, stats: { ...s.progress.stats, coinsEarned: s.progress.stats.coinsEarned + earned } }, levelUps: [...s.levelUps, ...ups] });
  return ups;
};

/**
 * Penjualan ke 1 pelanggan (dipakai pemain & Joko si Penjual) — mengembalikan patch state.
 * Harga per unit: tren ×1,5 (pelanggan biasa) · hasil Panen Emas ×2,5 (dipakai lebih dulu, otomatis).
 * Total: ×1,8 bila VIP (dari harga dasar) · ×bonus Kios Tier 2/3 · ×1,25 di Hari Pasar Raya.
 */
const applySale = (s: GameStore, target: NpcState, now: number, extras?: SaleExtras) => {
  const p = s.progress;
  const vip = Boolean(target.vip);
  // v1.18: rumus harga & pendapatan dibagi dengan Mode Etalase Kios (tombol SERAHKAN menampilkan angka yang sama)
  // v1.23: + Combo Layanan Kilat & Bonus Panen Super (hanya dari BUNGKUS di etalase)
  const q = saleQuote(p, s.farm.kioskTier, target.order, vip, extras);
  const { lines, lineRaw, mult, earn, trending, goldenUsed, market } = q;
  const harvest = { ...p.harvest };
  const golden = q.golden;
  let eggs = p.eggs;
  for (const l of lines) {
    if (l.cropId === 'telur') eggs -= l.qty;
    else harvest[l.cropId] -= l.qty;
  }
  const sales = { ...p.today.sales };
  lines.forEach((l, i) => {
    const prev = sales[l.cropId] ?? { qty: 0, coins: 0 };
    sales[l.cropId] = { qty: prev.qty + l.qty, coins: prev.coins + Math.round(lineRaw[i] * mult) };
  });
  const progress: PlayerProgress = {
    ...p,
    coins: p.coins + earn,
    totalSales: p.totalSales + 1,
    harvest,
    goldenHarvest: golden,
    eggs,
    today: { ...p.today, coins: p.today.coins + earn, customers: p.today.customers + 1, sales },
    quests: bumpQuests(bumpQuests(p.quests, 'serve', 1), 'earn', earn),
    stats: {
      ...p.stats,
      vipServed: p.stats.vipServed + (vip ? 1 : 0),
      coinsEarned: p.stats.coinsEarned + earn,
      marketDaySales: p.stats.marketDaySales + (market ? 1 : 0),
    },
  };
  const npcs = s.npcs.map((n) => (n.id === target.id ? { ...n, phase: 'SERVED' as const, phaseStartedAt: now } : n));
  return { progress, npcs, earn, tip: q.tip, combo: q.combo, superBonus: q.superBonus, trending, vip, goldenUsed, market };
};

/** catat 1 aksi panen ke statistik seumur permainan */
const recordHarvest = (p: PlayerProgress, crop: CropId, amount: number, golden: boolean): PlayerProgress['stats'] => ({
  ...p.stats,
  harvestTimes: p.stats.harvestTimes + 1,
  harvested: { ...p.stats.harvested, [crop]: p.stats.harvested[crop] + amount },
  goldenEver: golden && !p.stats.goldenEver.includes(crop) ? [...p.stats.goldenEver, crop] : p.stats.goldenEver,
  goldenTotal: p.stats.goldenTotal + (golden ? amount : 0),
});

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

// ============================================================================
// v1.10 — Kunjungan Online: helper modul (timer & flag di luar state React)
// ============================================================================
const AUTO_SYNC_GAP_MS = 20000; // throttle auto-sync (hemat kuota Supabase)
const MANUAL_SYNC_GAP_MS = 6000; // > rem 5 dtk di server (upsert_farm)
const ONLINE_WATER_COINS = 20;
const ONLINE_WATER_EXP = 5;
let lastSyncAttempt = 0;
let autoSyncTimer: number | null = null;
let syncInFlight = false;
let claimInFlight = false;
let helpInFlight = false;
let likeInFlight = false;

/** saat game dibuka / dimulai: klaim kunjungan teman lalu auto-sync (ditunda sedikit agar tidak membebani frame awal) */
const onlineBoot = (get: () => GameStore, loaded: boolean) => {
  if (!onlineConfigured()) {
    useOnlineStore.getState().set({ status: 'disabled', message: ONLINE_ERROR_TEXT.disabled });
    return;
  }
  useOnlineStore.getState().set({ status: isDeviceOnline() ? 'idle' : 'offline', message: '' });
  window.setTimeout(() => {
    const st = get();
    if (st.screen !== 'PLAYING') return;
    void st.claimOnlineVisits().finally(() => {
      // kebun baru (tutorial aktif) baru diunggah setelah tidur pertama / tombol Sinkronkan
      if (loaded || !get().tutorial.active) get().requestAutoSync('buka-game');
    });
  }, 2500);
};

/** "💌 Kunjungan Teman!" — satu surat per pengecekan, dikelompokkan per teman */
const makeVisitMail = (items: OnlineVisitItem[], watered: number, likes: number, day: number): MailItem => {
  const groups = new Map<string, { name: string; like: boolean; water: boolean }>();
  items.forEach((it) => {
    const key = it.visitorCode ?? it.visitorName;
    const g = groups.get(key) ?? { name: it.visitorCode ? `${it.visitorName} (${it.visitorCode})` : it.visitorName, like: false, water: false };
    if (it.action === 'like') g.like = true;
    else g.water = true;
    groups.set(key, g);
  });
  const all = [...groups.values()];
  const lines = all.slice(0, 8).map((g) =>
    g.like && g.water
      ? `• ${g.name} mampir ke kebunmu, memberi ❤️ Like, dan membantu menyiram tanamanmu!`
      : g.like
        ? `• ${g.name} mampir ke kebunmu dan memberi ❤️ Like!`
        : `• ${g.name} mampir ke kebunmu dan membantu menyiram tanamanmu! 💧`,
  );
  if (all.length > 8) lines.push(`• …dan ${all.length - 8} teman lainnya.`);
  const first = all[0];
  const lead =
    all.length === 1 && first
      ? `${first.name} mampir ke kebunmu${first.like ? ', memberi ❤️ Like' : ''}${first.water ? `${first.like ? ',' : ''} dan membantu menyiram tanamanmu` : ''}!`
      : `${all.length} teman mampir ke kebunmu saat kamu pergi:`;
  const extra = [
    watered > 0 ? `💧 ${watered} tanaman keringmu sudah disiram berkat bantuan teman.` : '',
    `❤️ Total Like kebunmu sekarang: ${likes.toLocaleString('id-ID')}.`,
    'Balas kebaikan mereka: buka Kunjungi Kebun › Kebun Pemain Online, lalu cari kode mereka!',
  ].filter(Boolean);
  return {
    id: `mail_visit_${Date.now().toString(36)}`,
    kind: 'visit',
    guide: 'highlight_friend_visit_mail',
    title: '💌 Kunjungan Teman!',
    body: [all.length === 1 ? lead : `${lead}\n${lines.join('\n')}`, '', ...extra].join('\n'),
    day,
    read: false,
    createdAt: Date.now(),
  };
};

/** Like kebun online: 1× per hari per kebun (dicatat lokal & dicek ulang di server) */
const likeOnlineFarm = async (get: () => GameStore, set: (p: Partial<GameStore>) => void) => {
  const s = get();
  const vf = s.visitFarm;
  const target = s.visitOnline;
  if (!vf || !target || likeInFlight) return;
  const today = localDayKey();
  if (s.progress.online.likedOn[target.code] === today) {
    s.pushToast(`Kamu sudah memberi ❤️ Like untuk ${vf.farmName} hari ini. Datang lagi besok!`, 'info');
    SoundEngine.play('click');
    return;
  }
  likeInFlight = true;
  // optimistis: hati langsung terisi
  set({
    visitFarm: { ...vf, likes: vf.likes + 1 },
    progress: { ...s.progress, online: { ...s.progress.online, likedOn: { ...s.progress.online.likedOn, [target.code]: today } } },
  });
  SoundEngine.play('like');
  emitParticles('heart', playerRuntime.pos.x, 1.6, playerRuntime.pos.z, 10, 0.5);
  try {
    const res = await OnlineFarmService.sendInteraction(target.code, s.farm.farmName, s.progress.online.farmCode, 'like');
    const cur = get();
    if (!res.ok) {
      // gagal tercatat → kembalikan seperti semula
      const likedOn = { ...cur.progress.online.likedOn };
      delete likedOn[target.code];
      set({
        visitFarm: cur.visitFarm && cur.visitOnline?.code === target.code ? { ...cur.visitFarm, likes: Math.max(0, cur.visitFarm.likes - 1) } : cur.visitFarm,
        progress: { ...cur.progress, online: { ...cur.progress.online, likedOn } },
      });
      cur.pushToast(`Like belum terkirim: ${res.message}`, 'warning');
      return;
    }
    if (cur.visitFarm && cur.visitOnline?.code === target.code) set({ visitFarm: { ...cur.visitFarm, likes: res.data.likes } });
    useOnlineStore.getState().set({ list: useOnlineStore.getState().list.map((r) => (r.code === target.code ? { ...r, likes: res.data.likes } : r)) });
    cur.pushToast(res.data.accepted ? `Kamu menyukai ${vf.farmName}! ❤ Pemiliknya akan menerima suratmu.` : `Kamu sudah memberi Like untuk ${vf.farmName} hari ini.`, 'success');
  } finally {
    likeInFlight = false;
  }
};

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
  visitOnline: null,
  visitPet: null,
  activeFeatureGuide: null,
  featureGuideQueue: [],
  uiTabs: { quests: 'daily', balai: 'hire', shop: 'char', visit: 'online' },
  setUiTab: (key, value) => set((s) => ({ uiTabs: { ...s.uiTabs, [key]: value } })),

  setExpandConfirm: (open) => {
    const s = get();
    if (open && FENCE_LEVELS[s.farm.fenceLevel].upgradeCost === null) {
      s.pushToast('Lahanmu sudah seluas-luasnya!', 'info');
      SoundEngine.play('click');
      return;
    }
    if (open === s.expandConfirm) return;
    SoundEngine.play(open ? 'pop' : 'click');
    set({ expandConfirm: open });
  },
  community: [],

  npcs: [],
  lastNpcSpawnAt: 0,
  interaction: null,
  selectedObstacle: null,
  expandConfirm: false,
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
  reminder: null,
  counter: emptyCounter(),
  kioskComboStreak: 0,
  kioskComboLapsed: [],
  restockHidden: null,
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
      reminder: null,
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
      visitOnline: null,
      visitPet: null,
      npcs: [],
      lastNpcSpawnAt: 0,
      kioskComboStreak: 0,
      kioskComboLapsed: [],
      restockHidden: null,
      modals: closedModals(),
      interaction: null,
      selectedObstacle: null,
      sleeping: false,
      bulkClearCell: null,
      mailOpenId: null,
      workerTut: 'off',
      activeFeatureGuide: null,
      featureGuideQueue: [],
      hasSave: true,
      saveSummary: { farmName: farm.farmName, dayCount: 1 },
    });
    // hari baru: pekerja memindai ulang pekerjaan (timer berbasis delta, bukan jam → tak pernah "menunggu selamanya")
    workerRuntime.resetTargets();
    SoundEngine.play('morning');
    void get().saveNow(true);
    onlineBoot(get, false);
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
    // v1.11: save lama → fitur yang sudah jelas dipakai ditandai selesai; sisanya dipandu satu per satu
    if (progress.guideVersion < 1) progress = { ...progress, seenFeatureGuides: { ...deriveSeenGuides(progress, save.farm), ...progress.seenFeatureGuides }, guideVersion: 1 };
    // v1.12: kurva EXP baru → posisi EXP di dalam level dipetakan proporsional (level TIDAK pernah turun)
    progress = migrateExpCurve(progress);
    // v1.16: "Saluran Air" dihapus dari game → objeknya sudah dibuang saat dimuat; harga belinya dikembalikan
    const refund = save.legacyRefund;
    if (refund && refund.coins > 0) progress = { ...progress, coins: progress.coins + refund.coins };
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
      visitOnline: null,
      visitPet: null,
      npcs: [],
      lastNpcSpawnAt: 0,
      modals: closedModals(),
      interaction: null,
      selectedObstacle: null,
      sleeping: false,
      bulkClearCell: null,
      mailOpenId: null,
      workerTut: 'off',
      activeFeatureGuide: null,
      featureGuideQueue: [],
    });
    get().pushToast(`Selamat datang kembali di ${save.farm.farmName}!`, 'success');
    // v1.24: save yang tertahan di langkah hitungan (mis. "Disiram: 12/12 ✓") langsung lanjut saat dimuat
    get().tutorialCheck();
    if (refund && refund.count > 0) {
      // simpan segera agar kebun tanpa Saluran Air & koin pengembalian tercatat (tidak dikembalikan dua kali)
      void get().saveNow(true);
      window.setTimeout(() => {
        get().pushToast(`Saluran Air sudah dihapus dari game — ${refund.count} buah di kebunmu dikembalikan jadi +${refund.coins} Koin.`, 'info');
      }, 3100);
    }
    // v1.8: batas level kini Lv. 8 → save lama yang EXP-nya sudah cukup langsung naik (dengan hadiah)
    if (applyPendingLevelUps(get, set).length > 0) SoundEngine.play('levelup');
    // Save lama Lv. 5+/7+ yang belum menerima surat undangan → kirim sekarang
    sendInviteIfEligible(get, set, 1800);
    // v1.10: cek kunjungan teman & sinkronkan kebun ke cloud (asinkron, aman bila offline)
    onlineBoot(get, true);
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
      reminder: null,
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
      visitOnline: null,
      visitPet: null,
      npcs: [],
      modals: closedModals(),
      interaction: null,
      workerTut: 'off',
      activeFeatureGuide: null,
      featureGuideQueue: [],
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
    if (id === 'mail') get().tutorialEvent('mail_opened');
  },

  closeModal: (id) => {
    set((s) => ({
      modals: { ...s.modals, [id]: false },
      seedTargetCell: id === 'seedPicker' ? null : s.seedTargetCell,
      // v1.18: etalase ditutup → isi meja kemasan kembali ke rak (hanya reservasi), Joko lanjut jualan otomatis
      ...(id === 'kioskCounter' ? { counter: emptyCounter() } : {}),
    }));
    if (BIG_MODALS.includes(id)) get().resetInteractionState();
    // Panel rekrut ditutup tanpa merekrut saat mini-tutorial → tandai selesai (koin mungkin belum cukup)
    if (id === 'hireWorker' && get().workerTut === 'hire') {
      const cur = get();
      const cheapest = BASIC_WORKERS.filter((r) => !cur.progress.workers[r].hired).reduce((m, r) => Math.min(m, WORKERS[r].cost), Infinity);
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
        // ember penuh → tombol nonaktif: tidak ada aksi, toast, maupun suara
        if (it.enabled) s.fetchWater();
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
      case 'serve':
        s.serveCustomer();
        break;
      case 'kiosk_counter':
        s.openKioskCounter();
        return;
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
      case 'pet':
        s.petPet();
        break;
      case 'eggs':
        s.collectEggs();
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
    let coins = s.progress.coins - cost;
    // v1.23: tutorial tidak pernah terkunci — bila sisa Koin kurang untuk melengkapi 6 Wortel + 6 Tomat, Pak Tani menambah modal
    const tutBuy = s.tutorial.active && s.tutorial.step === 'BUY_SEED_IN_TOWN';
    const missing = tutBuy ? seedCostMissing({ seeds }) : 0;
    const gift = tutBuy && coins < missing ? missing - coins : 0;
    coins += gift;
    set({ progress: { ...s.progress, coins, seeds } });
    SoundEngine.play('shop');
    s.pushToast(`Membeli ${qty} benih ${def.name}.`, 'success');
    if (gift > 0) get().pushToast(`🎁 Pak Tani menambah ${gift} Koin agar benih Wortel & Tomat-mu cukup.`, 'success');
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
      crop: { cropId, plantedAt: now, bonusSec: 0, isWatered: raining, wateredAt: now, goldRoll: Math.random(), fert: null },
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
    get().gainExp(plantExp(cropId), wx, wz);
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
    set({
      farm,
      progress: { ...s.progress, water: s.progress.water - 1, quests: bumpQuests(s.progress.quests, 'water', 1) },
      // v1.24: hitungan kumulatif "Disiram: X/12" (sama persis dengan angka di balon Pak Tani)
      ...(boost ? { tutorial: { ...s.tutorial, watered: s.tutorial.watered + 1 } } : {}),
    });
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
    if (basketFull(s)) {
      s.pushToast(`Keranjang penuh (${totalHarvest(s.progress)}/${basketCap(s)})! Jual dulu di kios, atau upgrade Rumah di Bengkel Pasar Kota.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const cropId = obj.crop.cropId;
    const amount = rollYield(cropId);
    const golden = isGoldenCandidate(obj.crop);
    const farm = replaceObject(s.farm, cell, (o) => ({ ...o, crop: null }));
    set({
      farm,
      progress: {
        ...s.progress,
        harvest: { ...s.progress.harvest, [cropId]: s.progress.harvest[cropId] + amount },
        goldenHarvest: golden ? { ...s.progress.goldenHarvest, [cropId]: s.progress.goldenHarvest[cropId] + amount } : s.progress.goldenHarvest,
        today: { ...s.progress.today, harvested: s.progress.today.harvested + amount },
        quests: bumpQuests(s.progress.quests, 'harvest', amount, cropId),
        stats: recordHarvest(s.progress, cropId, amount, golden),
      },
    });
    const wx = obj.x + 0.5;
    const wz = obj.z + 0.5;
    playActionAnim('harvest');
    emitParticles('leaf', wx, 0.5, wz, 8, 0.4);
    emitParticles('sparkle', wx, 0.8, wz, 4 + amount * 3, 0.35);
    emitParticles('coin', wx, 0.7, wz, amount * 2, 0.3);
    if (golden) emitParticles('gold', wx, 0.9, wz, 18, 0.45);
    SoundEngine.play(golden ? 'golden' : 'harvest');
    get().addFloatingText(golden ? `+${amount} ${CROPS[cropId].name} Emas ✨` : `+${amount} ${CROPS[cropId].name}!`, wx, wz, golden ? '#D97706' : CROPS[cropId].color, 1.7);
    if (golden) get().pushToast(`✨ Panen Emas! ${amount} ${CROPS[cropId].name} Emas laku 2,5× lipat di kios.`, 'success');
    // v1.23: hitungan "Dipanen: X/12" (termasuk tanaman cepat matang yang sempat dipanen saat langkah tanam/siram)
    const tu = get().tutorial;
    if (tu.active && (tu.step === 'INTERACTIVE_PLANT' || tu.step === 'INTERACTIVE_WATER' || tu.step === 'HARVEST_CROPS')) {
      set({ tutorial: { ...tu, harvested: tu.harvested + 1 } });
    }
    get().gainExp(harvestExp(cropId, golden), wx, wz);
    get().tutorialEvent('harvested');
    // v1.24: panen saat langkah Siram (tanaman keburu matang) → cek ulang target langkah yang sedang aktif
    get().tutorialCheck();
    // v1.12: momen Panen Emas langsung diumumkan ke Panduan Fitur (event-driven, bukan menunggu hari berganti)
    if (golden) emitGuideEvent('highlight_first_golden_crop');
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
    const sales = (Object.keys(t.sales) as ProduceId[]).map((c) => ({ cropId: c, qty: t.sales[c]?.qty ?? 0, coins: t.sales[c]?.coins ?? 0 }));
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
              // v1.9: bonus pupuk dilipat ke bonusSec lalu dihitung ulang dari pagi (tanah kering lagi)
              const fertFold = fertilizerBonusSec(c, now);
              return {
                ...o,
                crop: {
                  ...c,
                  bonusSec: c.bonusSec + wetFold + fertFold + gain * (c.isWatered ? 3 : 1) * (1 + fertBoost(c)),
                  isWatered: false,
                  wateredAt: now,
                  fertAt: c.fert ? now : c.fertAt,
                },
              };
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
      // v1.9: Kandang Ayam bertelur 2–4 butir tiap pagi (menumpuk sampai 12 bila belum diambil)
      coop: farm.coopBuilt
        ? { eggs: Math.min(COOP_EGGS_MAX, st.progress.coop.eggs + 2 + Math.floor(Math.random() * 3)), lastEggDay: dayCount }
        : st.progress.coop,
    };
    set({
      farm,
      progress: { ...base, ...deliverDaily(base, farm, dayCount) },
      clockMinutes: DAY_START,
      sleeping: false,
      // v1.14: fase bebas berkebun tidak pernah terbawa ke hari baru
      ...(st.tutorial.freeFarm || st.tutorial.freeFarmPrompt ? { tutorial: { ...st.tutorial, freeFarm: false, freeFarmPrompt: false } } : {}),
      recap: {
        day: st.progress.dayCount,
        coins: t.coins,
        harvested: t.harvested,
        customers: t.customers,
        sales,
        bonusExp: recapBonusExp(t.coins),
        // v1.8: Rumah Tier 2/3 → bonus EXP tiap bangun tidur (bukan saat begadang)
        houseExp: reason === 'sleep' ? HOUSE_TIERS[st.farm.houseTier].wakeExp : 0,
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
    s.gainExp(recap.bonusExp + (recap.houseExp ?? 0));
    const w = get().progress.weather.current;
    const pr = get().progress;
    if (isMarketDay(pr.dayCount)) {
      SoundEngine.play('fanfare');
      get().pushToast('🎪 Hari Pasar Raya! Pelanggan lebih ramai, VIP lebih sering & harga jual +25% seharian.', 'success');
    } else if (w === 'hujan_deras' || isRainy(w)) get().pushToast(WEATHER_TOAST[w], w === 'hujan_deras' ? 'warning' : 'info');
    else get().pushToast(`Selamat pagi! Hari ke-${get().progress.dayCount} dimulai. ✉️ Surat tugas dari Pak Tani sudah tiba.`, 'success');
    if (recap.reason === 'sleep') get().tutorialEvent('slept');
    // v1.10: pagi baru → klaim kunjungan teman (siram otomatis sesudah tanah kering lagi) lalu auto-sync
    void get()
      .claimOnlineVisits()
      .finally(() => get().requestAutoSync('hari-baru'));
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
      expandConfirm: false,
    });
    SoundEngine.play('upgrade');
    emitGuideEvent('highlight_bulk_clear');
    cameraRuntime.shake = 0.35;
    cameraRuntime.targetZoom = Math.max(26, cameraRuntime.targetZoom * 0.82);
    emitParticles('sparkle', 17.5, 1.4, 32.5, 24, 0.8);
    get().pushToast(
      `Lahan diperluas ke ${FENCE_LEVELS[nextLevel].sizeLabel}! Bersihkan pohon & batu liar di area baru.`,
      'success',
    );
    void get().saveNow(true);
  },

  serveCustomer: (npcId, extras) => {
    const s = get();
    if (s.mode !== 'play') return;
    const waiting = s.npcs.filter((n) => n.phase === 'WAITING');
    if (waiting.length === 0) {
      s.pushToast('Belum ada pelanggan yang menunggu di kios.');
      SoundEngine.play('click');
      return;
    }
    const can = (n: NpcState) => orderFulfillable(s.progress, n.order);
    const target = npcId ? waiting.find((n) => n.id === npcId) : waiting.find(can);
    if (!target) {
      const w = waiting[0];
      s.pushToast(`Stok belum cukup. Pelanggan ingin ${describeOrder(w.order)}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (!can(target)) {
      s.pushToast(`Butuh ${describeOrder(target.order)} untuk pesanan ${target.vip ? 'VIP ' : ''}ini.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const sale = applySale(s, target, Date.now(), extras);
    const { earn, trending } = sale;
    set({ progress: sale.progress, npcs: sale.npcs });
    const slot = QUEUE_SLOTS[target.slot];
    playActionAnim('serve', 600);
    emitParticles('coin', slot.x, 1.6, slot.z, sale.vip ? 28 : 16, 0.4);
    emitParticles('heart', slot.x, 2.0, slot.z, 4, 0.3);
    if (sale.vip || sale.goldenUsed > 0) emitParticles('gold', slot.x, 2.2, slot.z, 22, 0.6);
    // v1.23: di etalase bunyi ikat & koin dari kioskSfx (counterServe) — tidak dobel
    const atCounter = s.modals.kioskCounter;
    if (!atCounter) SoundEngine.play(sale.vip ? 'fanfare' : 'coin');
    const tag = (sale.vip ? ' · VIP ⭐' : sale.goldenUsed > 0 ? ' · Emas ✨' : trending ? ' · Tren!' : '') + (sale.tip > 0 ? ' · Tip Hujan ☔' : '');
    // v1.18: di Mode Etalase Kios, animasi koin terbang ditampilkan etalase sendiri (teks melayang 3D tertutup overlay)
    if (!atCounter) get().addFloatingText(`+${earn} Koin${tag}${sale.market ? ' 🎪' : ''}`, slot.x, slot.z, '#E0A100', 2.3);
    const serveExp = (trending ? EXP_REWARD.serveTrend : EXP_REWARD.serve) + (sale.vip ? VIP_BONUS_EXP : 0);
    get().gainExp(serveExp, atCounter ? undefined : slot.x, atCounter ? undefined : slot.z);
    // v1.19: di etalase, info Koin/EXP tampil di animasi serah terima (toast tidak menutupi balon pelanggan berikutnya)
    if (sale.vip && !atCounter) get().pushToast(`⭐ Pelanggan VIP puas! +${earn} Koin & +${serveExp} EXP.`, 'success');
    get().tutorialEvent('sold');
  },

  // ==========================================================================
  // v1.18 — Mode Etalase Kios
  // ==========================================================================
  openKioskCounter: () => {
    const s = get();
    if (s.screen !== 'PLAYING' || s.mode !== 'play' || s.location !== 'farm' || s.traveling || s.sleeping) return;
    const first = counterQueue(s.npcs).waiting[0] ?? null;
    get().resetInteractionState();
    set((st) => ({ counter: { ...emptyCounter(), activeId: first ? first.id : null }, modals: { ...st.modals, kioskCounter: true }, hudPop: null }));
    SoundEngine.play('kiosk');
  },

  closeKioskCounter: () => {
    if (!get().modals.kioskCounter) return;
    SoundEngine.play('click');
    get().closeModal('kioskCounter');
  },

  counterSelect: (npcId) => {
    const s = get();
    const n = s.npcs.find((x) => x.id === npcId && x.phase === 'WAITING');
    if (!n || s.counter.activeId === npcId) return;
    // pindah tiket: isi meja disesuaikan dengan pesanan baru (sisanya kembali ke rak; item ✨ Super milik pelanggan sebelumnya jadi biasa)
    set({ counter: { ...s.counter, activeId: npcId, packed: fitPacked(s.counter.packed, n.order), superIds: [] } });
    SoundEngine.play('click');
  },

  counterTakeBag: (by = 'player') => {
    const s = get();
    if (!s.modals.kioskCounter || s.counter.bag) return false;
    const joko = by === 'joko';
    set({ counter: { ...s.counter, bag: true, ...(joko ? { jokoFx: { id: 'bag' as const, at: Date.now() }, jokoCount: s.counter.jokoCount + 1 } : {}) } });
    kioskSfx.bag();
    return true;
  },

  counterAdd: (id, by = 'player') => {
    const s = get();
    const n = s.npcs.find((x) => x.id === s.counter.activeId && x.phase === 'WAITING');
    if (!n) return 'none';
    // v1.19: ambil Kantong Plastik dulu sebelum memasukkan buah/sayur
    if (!s.counter.bag) return 'noBag';
    const want = orderQty(n.order, id);
    if (want <= 0) return 'notNeeded';
    const have = s.counter.packed[id] ?? 0;
    if (have >= want) return 'full';
    if (shelfAvailable(s.progress, s.counter.packed, id) <= 0) return 'noStock';
    const packed = { ...s.counter.packed, [id]: have + 1 };
    const joko = by === 'joko';
    // v1.23: ✨ Super aktif di keranjang ini → item emas itulah yang masuk kantong (+20% harga item)
    const isSuper = superOffered(n.id, id) && !s.counter.superIds.includes(id);
    const superIds = isSuper ? [...s.counter.superIds, id] : s.counter.superIds;
    set({ counter: { ...s.counter, packed, superIds, ...(joko ? { jokoFx: { id, at: Date.now() }, jokoCount: s.counter.jokoCount + 1 } : {}) } });
    kioskSfx.pop(packedTotal(packed));
    if (isSuper) kioskSfx.superItem();
    return 'ok';
  },

  counterRemove: (id) => {
    const s = get();
    const have = s.counter.packed[id] ?? 0;
    if (have <= 0) return;
    const packed = { ...s.counter.packed };
    if (have <= 1) delete packed[id];
    else packed[id] = have - 1;
    // item emas kembali ke keranjang bila jenis itu dikosongkan → ✨ Super bisa diambil lagi
    const superIds = have <= 1 ? s.counter.superIds.filter((x) => x !== id) : s.counter.superIds;
    set({ counter: { ...s.counter, packed, superIds } });
    SoundEngine.play('click');
  },

  counterReset: () => {
    const s = get();
    if (Object.keys(s.counter.packed).length === 0) return;
    // v1.23: ULANG memutus Combo Layanan Kilat
    set({ counter: { ...s.counter, packed: {}, superIds: [] }, kioskComboStreak: 0 });
    SoundEngine.play('click');
  },

  counterServe: () => {
    const s = get();
    const n = s.npcs.find((x) => x.id === s.counter.activeId && x.phase === 'WAITING');
    if (!n || !s.counter.bag || !packedComplete(s.counter.packed, n.order)) {
      SoundEngine.play('error');
      return false;
    }
    // v1.23: Combo Layanan Kilat — BUNGKUS saat kesabaran ≥ 50% → combo +1 (bonus mulai 2x: +5% … maks. +25%)
    const now = Date.now();
    const quick = patienceLeft(n, now, NPC_PATIENCE_MS, s.tutorial.active) >= COMBO_PATIENCE;
    const streak = quick ? s.kioskComboStreak + 1 : 0;
    const extras: SaleExtras = { comboPct: comboBonusPct(streak), superIds: [...s.counter.superIds] };
    const quote = saleQuote(s.progress, s.farm.kioskTier, n.order, Boolean(n.vip), extras);
    const step0 = s.tutorial.step;
    const exp0 = s.progress.exp;
    // penjualan resmi: Koin, EXP, Tugas Harian, statistik/pencapaian, bonus VIP & langkah tutorial
    get().serveCustomer(n.id, extras);
    const after = get();
    if (after.npcs.find((x) => x.id === n.id)?.phase !== 'SERVED') return false;
    const next = counterQueue(after.npcs).waiting[0] ?? null;
    set({
      counter: {
        ...after.counter,
        activeId: next ? next.id : null,
        // kantong diikat & diserahkan → pelanggan berikutnya butuh kantong baru
        bag: false,
        packed: {},
        superIds: [],
        jokoFx: null,
        lastSale: {
          earn: quote.earn,
          tip: quote.tip,
          exp: Math.max(0, after.progress.exp - exp0),
          at: Date.now(),
          name: customerName(n),
          vip: Boolean(n.vip),
          npcId: n.id,
          items: { ...s.counter.packed },
          streak,
          comboPct: quote.comboPct,
          combo: quote.combo,
          superBonus: quote.superBonus,
          superIds: [...s.counter.superIds],
        },
      },
      kioskComboStreak: streak,
      // penjualan pertama di etalase → Panduan Kios 3 langkah selesai (tersimpan, tidak muncul lagi)
      ...(after.progress.flags.hasSeenKioskCounterTutorial
        ? {}
        : { progress: { ...after.progress, flags: { ...after.progress.flags, hasSeenKioskCounterTutorial: true } } }),
    });
    kioskSfx.serve(streak, Boolean(n.vip));
    // Tutorial: penjualan pertama selesai → etalase menutup sendiri (setelah kantong diikat & diserahkan)
    const t = get().tutorial;
    if (t.active && t.step !== step0) {
      window.setTimeout(() => {
        const cur = get();
        if (cur.modals.kioskCounter && cur.tutorial.active) cur.closeModal('kioskCounter');
        // v1.26: tunggu pelanggan menerima kantong (0,98 dtk), berbalik & berjalan pelan keluar layar (0,32 + 2,5 dtk)
      }, 3950);
    }
    return true;
  },

  counterJokoTick: () => {
    const s = get();
    if (!s.modals.kioskCounter || !sellerOnDuty(s)) return false;
    const n = s.npcs.find((x) => x.id === s.counter.activeId && x.phase === 'WAITING');
    if (!n) return false;
    const id = nextNeeded(s.progress, s.counter.packed, n.order);
    if (!id) return false;
    // v1.19: meja belum ada plastiknya → Joko mengambilkan Kantong Plastik dulu
    if (!s.counter.bag) return get().counterTakeBag('joko');
    return get().counterAdd(id, 'joko') === 'ok';
  },

  counterSync: () => {
    const s = get();
    if (!s.modals.kioskCounter) return;
    const cur = s.npcs.find((x) => x.id === s.counter.activeId && x.phase === 'WAITING');
    if (cur) return;
    const next = counterQueue(s.npcs).waiting[0] ?? null;
    const activeId = next ? next.id : null;
    if (activeId === s.counter.activeId) return;
    set({ counter: { ...s.counter, activeId, packed: fitPacked(s.counter.packed, next ? next.order : null), superIds: [] } });
  },

  finishKioskCoach: () => {
    const s = get();
    if (s.progress.flags.hasSeenKioskCounterTutorial) return;
    set({ progress: { ...s.progress, flags: { ...s.progress.flags, hasSeenKioskCounterTutorial: true } } });
    SoundEngine.play('click');
  },

  dismissRestock: (key) => {
    if (get().restockHidden === key) return;
    set({ restockHidden: key });
    SoundEngine.play('click');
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
    const counterOpen = !ambient && s.modals.kioskCounter;
    let changed = false;
    // v1.23: Combo Layanan Kilat putus bila kesabaran pelanggan < 50% sebelum dilayani / pelanggan pergi kecewa
    let comboBreak = false;
    let vipBell = false;
    const lapsed: string[] = [];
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
      // v1.25/1.26: TANPA jalan pintas — pelanggan selalu berjalan kaki dari ujung jalan tanah (±1,55 unit/dtk) dan baru
      // masuk antrean aktif (WAITING, memesan) setelah jaraknya ke titik antrean depan kios < 0,35 unit, juga saat etalase terbuka.
      if (cur.phase === 'SPAWNING' && el >= NPC_SPAWN_MS) {
        cur = { ...cur, phase: 'WALKING_TO_SLOT', phaseStartedAt: n.phaseStartedAt + NPC_SPAWN_MS };
      }
      if (cur.phase === 'WALKING_TO_SLOT' && npcReachedQueue(cur, now)) {
        cur = kioskOpen ? { ...cur, phase: 'WAITING', phaseStartedAt: now } : { ...cur, phase: 'LEAVING', phaseStartedAt: now };
        // v1.12: pelanggan VIP tiba di antrean kios → sorotan VIP saat itu juga
        if (cur.phase === 'WAITING' && cur.vip) {
          emitGuideEvent('highlight_vip_customer');
          vipBell = counterOpen;
        }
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
            comboBreak = true;
            if (!away) get().pushToast('Seorang pelanggan pergi karena menunggu terlalu lama.', 'warning');
          } else if (!protectedByTutorial && waited > NPC_PATIENCE_MS * (1 - COMBO_PATIENCE)) {
            lapsed.push(cur.id);
            if (!s.kioskComboLapsed.includes(cur.id)) comboBreak = true;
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
    // v1.8: Kios Tier 1 = 3 slot · Tier 2 = 4 · Tier 3 = 5
    const slotCount = queueSlotsFor(s);
    // v1.9: Hari Pasar Raya → pelanggan datang 40% lebih sering
    const market = !ambient && isMarketDay(s.progress.dayCount);
    // v1.22: Jam Ramai Sore (cerah 15:00–18:59) +25% lebih cepat · hujan ringan −25% lebih jarang
    const spawnGap = ambient ? 1800 : customerSpawnGap(market ? 3200 / MARKET_DAY_SPAWN_FACTOR : 3200, s.progress.weather.current, s.clockMinutes);
    if (canSpawn && usedSlots.size < slotCount && now - lastSpawn > spawnGap) {
      const free: number[] = [];
      for (let sl = 0; sl < slotCount; sl++) if (!usedSlots.has(sl)) free.push(sl);
      if (free.length > 0) {
        const slot = free[0];
        const fromLeft = Math.random() < 0.5;
        // Pelanggan VIP: mulai Hari ke-3, peluang 20% (35% di Hari Pasar Raya), maks. 1 VIP sekaligus
        const vipOn =
          !ambient &&
          !s.tutorial.active &&
          !heavy &&
          s.progress.dayCount >= VIP_START_DAY &&
          !next.some((n) => n.vip && n.phase !== 'LEAVING') &&
          Math.random() < (market ? VIP_CHANCE_MARKET : VIP_CHANCE);
        const vipKind: 'chef' | 'tourist' = Math.random() < 0.5 ? 'chef' : 'tourist';
        // v1.21: profil terpusat → nama cocok dengan gender & penampilan (3D = 2D)
        const who = makeCustomer(vipOn ? vipKind : null, next.filter((n) => n.phase !== 'LEAVING' && n.name).map((n) => n.name as string));
        const npc: NpcState = {
          id: makeId(vipOn ? 'vip' : 'npc'),
          slot,
          phase: 'SPAWNING',
          phaseStartedAt: now,
          spawnX: fromLeft ? NPC_SPAWN_XS[0] : NPC_SPAWN_XS[1],
          exitX: Math.random() < 0.5 ? -2 : 42,
          order: vipOn ? generateVipOrder(s) : generateOrder(s, ambient),
          look: who.look,
          name: who.name,
          entrySide: fromLeft ? 'left' : 'right',
          unhappy: false,
          ...(vipOn ? { vip: vipKind } : {}),
        };
        next.push(npc);
        lastSpawn = now;
        changed = true;
      }
    }
    if (changed) {
      set({ npcs: next, lastNpcSpawnAt: lastSpawn });
      // v1.18: pelanggan aktif di etalase pergi / pelanggan pertama tiba → pilih #1 otomatis
      if (get().modals.kioskCounter) get().counterSync();
    }
    if (!ambient) {
      const cur = get();
      const lapsedChanged = lapsed.length !== cur.kioskComboLapsed.length || lapsed.some((id, i) => cur.kioskComboLapsed[i] !== id);
      if (lapsedChanged || (comboBreak && cur.kioskComboStreak > 0)) {
        if (comboBreak && cur.kioskComboStreak >= 2 && counterOpen) cur.pushToast('⚡ Combo putus — ada pelanggan yang mulai tidak sabar.', 'warning');
        set({ kioskComboLapsed: lapsed, ...(comboBreak ? { kioskComboStreak: 0 } : {}) });
      }
    }
    if (vipBell && counterOpen) kioskSfx.vipBell();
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
      s.pushToast('Area hutan ini di luar pagar. Perluas lahan dulu di Mode Dekor → tab Kebun & Air.', 'info');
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
        expandConfirm: false,
      });
      // v1.15: pertama kali membuka Mode Dekor → sorotan Petak Tanah & Sprinkler (antrean panduan)
      emitGuideEvent('highlight_decor_farm_tools');
    } else {
      cameraRuntime.targetZoom = Math.min(80, cameraRuntime.targetZoom / 0.8);
      set({ mode: 'play', decor: { ...s.decor, selectedItem: null, erase: false }, expandConfirm: false });
      // v1.10: keluar Mode Dekor → unggah tata letak terbaru (dilewati bila tidak ada perubahan)
      if (s.mode === 'decor') get().requestAutoSync('dekor');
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
    if (def.exclusive && !s.progress.decorUnlocked.includes(item)) {
      const ach = ACHIEVEMENT_BY_ID.get(def.exclusive);
      s.pushToast(`${def.name} terbuka lewat Pencapaian "${ach?.name ?? ''}" (Papan Tugas › Pencapaian).`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (def.exclusive && s.farm.gridObjects.some((o) => o.type === item)) {
      s.pushToast(`${def.name} sudah terpasang. Hapus dulu bila ingin memindahkannya.`, 'info');
      SoundEngine.play('error');
      return;
    }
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
    get().addFloatingText(def.price > 0 ? `-${def.price} Koin` : `${def.name} terpasang!`, x + 0.5, z + 0.5, def.price > 0 ? '#B5651D' : '#D97706', 1.2);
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
    const refund = Math.floor((DECOR_ITEMS[obj.type]?.price ?? 0) * 0.5);
    set({
      farm: replaceObject(s.farm, idx, () => null),
      progress: { ...s.progress, coins: s.progress.coins + refund },
    });
    emitParticles('dust', x + 0.5, 0.3, z + 0.5, 12, 0.4);
    SoundEngine.play('pop');
    get().addFloatingText(DECOR_ITEMS[obj.type]?.exclusive ? 'Disimpan ke Mode Dekor' : `+${refund} Koin (50%)`, x + 0.5, z + 0.5, '#E0A100', 1.2);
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
      visitOnline: null,
      visitPet: null,
      mode: 'visit',
      location: 'farm',
      visitHelps: 0,
      homeNpcs: s.mode === 'visit' ? s.homeNpcs : (freezeQueue(), s.npcs),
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
    set({ mode: 'play', visitFarm: null, visitOnline: null, visitPet: null, npcs: home ? resumeQueue(home, Date.now()) : [], homeNpcs: null, interaction: null, modals: closedModals() });
    SoundEngine.play('door');
    get().pushToast('Pulang ke kebunmu. Selamat bertani lagi!', 'info');
  },

  toggleLike: () => {
    const s = get();
    const vf = s.visitFarm;
    if (!vf) return;
    if (s.visitOnline) {
      void likeOnlineFarm(get, set);
      return;
    }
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
    // kebun online: hadiah +20 Koin & +5 EXP diberikan lewat helpWaterOnline (1× per hari, tercatat di server)
    const reward = s.visitOnline ? 0 : helps <= 5 ? 3 : 0;
    set({ visitFarm: next, visitHelps: helps, progress: { ...s.progress, coins: s.progress.coins + reward } });
    if (s.visitOnline) {
      const wx0 = obj.x + 0.5;
      const wz0 = obj.z + 0.5;
      playActionAnim('water', 900);
      emitParticles('water', wx0, 0.7, wz0, 22, 0.35);
      SoundEngine.play('water');
      const today = localDayKey();
      if (s.progress.online.wateredOn[s.visitOnline.code] !== today) void get().helpWaterOnline();
      else get().addFloatingText('Terima kasih!', wx0, wz0, '#1E88C8');
      return;
    }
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
  // v1.10 — Kunjungan Online (Supabase). Semua async, di luar render loop.
  // ==========================================================================
  syncOnline: async (manual = false) => {
    const ui = useOnlineStore.getState();
    if (!onlineConfigured()) {
      ui.set({ status: 'disabled', message: ONLINE_ERROR_TEXT.disabled });
      if (manual) get().pushToast('Mode offline: server online belum dikonfigurasi. Pakai Kebun Contoh atau kode TA1.', 'info');
      return;
    }
    const s0 = get();
    if (s0.screen !== 'PLAYING') return;
    if (!isDeviceOnline()) {
      ui.set({ status: 'offline', message: ONLINE_ERROR_TEXT.offline });
      if (manual) get().pushToast('Perangkat sedang offline. Coba sinkronkan lagi nanti.', 'warning');
      return;
    }
    if (syncInFlight) return;
    const now = Date.now();
    if (manual && now - lastSyncAttempt < MANUAL_SYNC_GAP_MS) {
      get().pushToast('Baru saja disinkronkan — tunggu beberapa detik lagi.', 'info');
      return;
    }
    const farmId = s0.farm.farmId;
    let identity = s0.progress.online;
    const snap = buildSnapshot(s0.farm, s0.progress, identity.farmCode);
    const hash = snapshotHash(snap);
    lastSyncAttempt = now;
    if (!manual && identity.codeConfirmed && hash === identity.syncedHash) {
      ui.set({ status: 'ok', message: '' });
      return;
    }
    syncInFlight = true;
    ui.set({ status: 'syncing', message: '' });
    try {
      let res = await OnlineFarmService.uploadFarm(identity, snap);
      // kode bentrok dengan pemain lain (belum pernah terdaftar) → buat kode baru, coba sekali lagi
      for (let tries = 0; !res.ok && res.error === 'code_taken' && !identity.codeConfirmed && tries < 3; tries++) {
        identity = { ...identity, farmCode: generateFarmCode() };
        res = await OnlineFarmService.uploadFarm(identity, buildSnapshot(s0.farm, s0.progress, identity.farmCode));
      }
      const cur = get();
      if (cur.farm.farmId !== farmId) return; // permainan diganti saat menunggu → abaikan
      if (!res.ok) {
        ui.set({ status: res.error === 'offline' ? 'offline' : 'error', message: res.message });
        if (manual) get().pushToast(res.message, 'warning');
        return;
      }
      const t = Date.now();
      if (res.data.skipped) {
        // server menahan unggahan terlalu rapat → anggap baru saja tersinkron, ulangi otomatis nanti
        set({ farm: { ...cur.farm, likes: res.data.likes } });
        ui.set({ status: 'ok', message: '' });
        window.setTimeout(() => get().requestAutoSync('ulang'), 0);
        return;
      }
      set({
        farm: { ...cur.farm, likes: res.data.likes },
        progress: {
          ...cur.progress,
          online: {
            ...cur.progress.online,
            farmCode: identity.farmCode,
            codeConfirmed: true,
            lastSyncAt: t,
            syncedHash: identity.farmCode === s0.progress.online.farmCode ? hash : snapshotHash(buildSnapshot(s0.farm, s0.progress, identity.farmCode)),
          },
        },
      });
      ui.set({ status: 'ok', message: '' });
      if (manual) {
        SoundEngine.play('pop');
        get().pushToast(`Kebunmu tersinkron online! Bagikan kode ${identity.farmCode} ke teman.`, 'success');
      }
      void get().saveNow(true);
    } finally {
      syncInFlight = false;
    }
  },

  requestAutoSync: (reason) => {
    void reason;
    if (!onlineConfigured()) {
      useOnlineStore.getState().set({ status: 'disabled', message: ONLINE_ERROR_TEXT.disabled });
      return;
    }
    const wait = lastSyncAttempt + AUTO_SYNC_GAP_MS - Date.now();
    if (wait <= 0) {
      void get().syncOnline(false);
      return;
    }
    if (autoSyncTimer !== null) return; // sudah terjadwal
    autoSyncTimer = window.setTimeout(() => {
      autoSyncTimer = null;
      void get().syncOnline(false);
    }, wait + 50);
  },

  claimOnlineVisits: async () => {
    const s0 = get();
    if (!onlineConfigured() || !isDeviceOnline() || s0.screen !== 'PLAYING' || claimInFlight) return;
    // kebun yang belum pernah terunggah belum bisa dikunjungi siapa pun
    if (!s0.progress.online.codeConfirmed) return;
    claimInFlight = true;
    try {
      const farmId = s0.farm.farmId;
      const res = await OnlineFarmService.claimInteractions(s0.progress.online);
      const cur = get();
      if (!res.ok || cur.farm.farmId !== farmId || cur.screen !== 'PLAYING') return;
      const { likes, items } = res.data;
      const now = Date.now();
      if (items.length === 0) {
        set({ farm: { ...cur.farm, likes }, progress: { ...cur.progress, online: { ...cur.progress.online, lastClaimAt: now } } });
        return;
      }
      // Bantu Siram teman → siram otomatis tanaman kering (3 per bantuan, maks. 9)
      const waterHelps = items.filter((i) => i.action === 'water').length;
      let budget = Math.min(9, waterHelps * 3);
      let watered = 0;
      const gridObjects = cur.farm.gridObjects.map((o) => {
        if (budget <= 0 || !o.crop || o.crop.isWatered || cropProgress(o.crop, now) >= 1) return o;
        budget--;
        watered++;
        return { ...o, crop: { ...o.crop, isWatered: true, wateredAt: now } };
      });
      const mail = makeVisitMail(items, watered, likes, cur.progress.dayCount);
      set({
        farm: { ...cur.farm, likes, gridObjects, updatedAt: now },
        progress: {
          ...cur.progress,
          mail: [mail, ...cur.progress.mail].slice(0, 20),
          online: { ...cur.progress.online, lastClaimAt: now },
        },
      });
      if (watered > 0 && cur.location === 'farm' && cur.mode !== 'visit') {
        gridObjects.forEach((o, i) => {
          if (o !== cur.farm.gridObjects[i]) emitParticles('water', o.x + 0.5, 0.7, o.z + 0.5, 10, 0.3);
        });
      }
      SoundEngine.play('like');
      const names = new Set(items.map((i) => i.visitorCode ?? i.visitorName));
      get().pushToast(`💌 ${names.size} teman mampir ke kebunmu! Cek Kotak Surat ✉️.`, 'success');
      void get().saveNow(true);
    } finally {
      claimInFlight = false;
    }
  },

  loadOnlineFarms: async (query = '') => {
    const ui = useOnlineStore.getState();
    if (!onlineConfigured()) {
      ui.set({ status: 'disabled', list: [], listError: ONLINE_ERROR_TEXT.disabled, listLoading: false });
      return;
    }
    if (!isDeviceOnline()) {
      ui.set({ listError: ONLINE_ERROR_TEXT.offline, listLoading: false });
      return;
    }
    ui.set({ listLoading: true, listError: '' });
    const res = await OnlineFarmService.listFarms(query);
    if (!res.ok) {
      useOnlineStore.getState().set({ listLoading: false, listError: res.message });
      return;
    }
    useOnlineStore.getState().set({ listLoading: false, listError: '', list: res.data, listLoadedAt: Date.now() });
  },

  visitOnlineFarm: async (raw) => {
    const code = normalizeFarmCode(raw);
    if (!code) {
      get().pushToast('Kode kebun online berbentuk TA-XXXX (4 huruf/angka).', 'warning');
      SoundEngine.play('error');
      return false;
    }
    const s = get();
    if (code === s.progress.online.farmCode) {
      get().pushToast('Itu kode kebunmu sendiri! Bagikan ke teman agar mereka bisa mampir.', 'info');
      return false;
    }
    if (!onlineConfigured() || !isDeviceOnline()) {
      get().pushToast(onlineConfigured() ? ONLINE_ERROR_TEXT.offline : ONLINE_ERROR_TEXT.disabled, 'warning');
      return false;
    }
    const ui = useOnlineStore.getState();
    if (ui.loadingCode) return false;
    ui.set({ loadingCode: code });
    const res = await OnlineFarmService.fetchFarm(code);
    useOnlineStore.getState().set({ loadingCode: null });
    if (!res.ok) {
      get().pushToast(res.error === 'not_found' ? `Kebun ${code} tidak ditemukan.` : res.message, 'warning');
      SoundEngine.play('error');
      return false;
    }
    if (get().screen !== 'PLAYING') return false;
    get().startVisit(res.data.farm);
    set({ visitOnline: { code }, visitPet: res.data.pet });
    return true;
  },

  helpWaterOnline: async () => {
    const s = get();
    const vf = s.visitFarm;
    const target = s.visitOnline;
    if (!vf || !target) return;
    const today = localDayKey();
    if (s.progress.online.wateredOn[target.code] === today) {
      get().pushToast(`Kamu sudah membantu menyiram ${vf.farmName} hari ini. Datang lagi besok!`, 'info');
      return;
    }
    if (helpInFlight) return;
    helpInFlight = true;
    try {
      // siram (visual) tanaman kering yang terlihat — maks. 6
      const now = Date.now();
      let n = 0;
      const next = vf.gridObjects.map((o) => {
        if (n >= 6 || !o.crop || o.crop.isWatered || cropProgress(o.crop, now) >= 1) return o;
        n++;
        emitParticles('water', o.x + 0.5, 0.7, o.z + 0.5, 14, 0.35);
        return { ...o, crop: { ...o.crop, isWatered: true, wateredAt: now } };
      });
      if (n > 0) set({ visitFarm: { ...vf, gridObjects: next } });
      else emitParticles('water', playerRuntime.pos.x, 1.2, playerRuntime.pos.z, 16, 0.5);
      playActionAnim('water', 900);
      SoundEngine.play('water');
      const res = await OnlineFarmService.sendInteraction(target.code, s.farm.farmName, s.progress.online.farmCode, 'water');
      const cur = get();
      if (!res.ok) {
        get().pushToast(`Bantu Siram belum tercatat: ${res.message}`, 'warning');
        return;
      }
      set({ progress: { ...cur.progress, online: { ...cur.progress.online, wateredOn: { ...cur.progress.online.wateredOn, [target.code]: today } } } });
      if (!res.data.accepted) {
        get().pushToast(`Kamu sudah membantu menyiram ${vf.farmName} hari ini.`, 'info');
        return;
      }
      // hadiah ucapan terima kasih: +20 Koin & +5 EXP
      const c2 = get();
      set({ progress: { ...c2.progress, coins: c2.progress.coins + ONLINE_WATER_COINS, stats: { ...c2.progress.stats, coinsEarned: c2.progress.stats.coinsEarned + ONLINE_WATER_COINS } } });
      emitParticles('heart', playerRuntime.pos.x, 1.6, playerRuntime.pos.z, 8, 0.4);
      get().addFloatingText(`Terima kasih! +${ONLINE_WATER_COINS} Koin`, playerRuntime.pos.x, playerRuntime.pos.z, '#1E88C8', 1.8);
      get().gainExp(ONLINE_WATER_EXP, playerRuntime.pos.x, playerRuntime.pos.z);
      get().pushToast(`💧 Kamu membantu menyiram ${vf.farmName}! Pemiliknya akan menerima suratmu. +${ONLINE_WATER_COINS} Koin & +${ONLINE_WATER_EXP} EXP`, 'success');
    } finally {
      helpInFlight = false;
    }
  },

  // ==========================================================================
  // Tutorial
  // ==========================================================================
  tutorialEvent: (evt) => {
    const s = get();
    const t = s.tutorial;
    if (!t.active || t.step === 'FINISH_GUIDE') return;
    if (TUTORIAL_EVENT_FOR[t.step] !== evt) return;
    // v1.23: langkah hitungan (6+6 benih · tanam/siram/panen 12 petak) baru lanjut saat targetnya terpenuhi
    if (!tutorialGoalMet(s, t.step)) return;
    let nextStep = TUTORIAL_ORDER[TUTORIAL_ORDER.indexOf(t.step) + 1];
    // target langkah berikutnya sudah terpenuhi (mis. ulang tutorial dengan benih / tanaman yang sudah ada) → lewati
    while (COUNT_STEPS.includes(nextStep) && tutorialGoalMet({ ...s, tutorial: { ...t, step: nextStep } }, nextStep)) {
      nextStep = TUTORIAL_ORDER[TUTORIAL_ORDER.indexOf(nextStep) + 1];
    }
    // v1.14: penjualan pertama tepat menjelang 19:00 → pilihan buka/tutup tidak relevan, langsung ke Tidur
    if (nextStep === 'KIOSK_CHOICE' && !isKioskHours(s.clockMinutes)) nextStep = 'SLEEP_NEXT_DAY';
    // langkah "Ayo jalan" dimulai dari nol (jarak yang ditempuh selama tur tidak dihitung)
    if (nextStep === 'MOVE') playerRuntime.traveled = 0;
    // tombol BUKA/TUTUP sudah diperkenalkan → tandai di Panduan Fitur
    const seenKiosk = nextStep === 'SLEEP_NEXT_DAY' && !s.progress.seenFeatureGuides[KIOSK_GUIDE_ID];
    set({
      tutorial: { ...t, step: nextStep, freeFarm: false, freeFarmPrompt: false },
      ...(seenKiosk ? { progress: { ...s.progress, seenFeatureGuides: { ...s.progress.seenFeatureGuides, [KIOSK_GUIDE_ID]: true } } } : {}),
    });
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
    if (!s.tutorial.active) return;
    // tutorial ditandai selesai seperti biasa → sutradara Panduan Fitur melanjutkan antreannya sendiri
    set({ tutorial: freshTutorial(false), progress: { ...s.progress, tutorialCompleted: true }, toasts: [] });
    SoundEngine.play('click');
    get().showReminder('all');
  },

  skipTutorialTour: () => {
    const s = get();
    const t = s.tutorial;
    if (!t.active || !TOUR_STEPS.includes(t.step)) return;
    // Tahap 1 tidak memberi item/modal apa pun & kontrol gerak sudah aktif sejak awal →
    // cukup lompat ke langkah pertama Tahap 2 (jarak tempuh dihitung dari nol, seperti setelah "Lanjut" terakhir)
    playerRuntime.traveled = 0;
    set({ tutorial: { ...t, step: 'MOVE', freeFarm: false, freeFarmPrompt: false }, toasts: [] });
    SoundEngine.play('pop');
    get().showReminder('tour');
  },

  tutorialCheck: () => {
    const t = get().tutorial;
    if (!t.active || !COUNT_STEPS.includes(t.step)) return;
    const evt = TUTORIAL_EVENT_FOR[t.step];
    // tutorialEvent hanya memajukan langkah bila targetnya memang sudah terpenuhi
    if (evt) get().tutorialEvent(evt);
  },

  tutorialRushGrowth: () => {
    const s = get();
    if (!s.tutorial.active || s.tutorial.step !== 'HARVEST_CROPS' || s.location !== 'farm') return;
    const now = Date.now();
    let n = 0;
    const gridObjects = s.farm.gridObjects.map((o) => {
      if (o.type !== 'soil' || !o.crop || cropProgress(o.crop, now) >= 1) return o;
      n += 1;
      emitParticles('sparkle', o.x + 0.5, 0.8, o.z + 0.5, 6, 0.3);
      return { ...o, crop: { ...o.crop, bonusSec: o.crop.bonusSec + CROPS[o.crop.cropId].growthSec } };
    });
    if (n === 0) return;
    set({ farm: { ...s.farm, gridObjects, updatedAt: now } });
    SoundEngine.play('fertilize');
    get().pushToast(`⏩ ${n} tanaman langsung matang — ayo panen semuanya!`, 'success');
  },

  restartTutorial: () => {
    const s = get();
    if (s.screen !== 'PLAYING') return;
    let farm = s.farm;
    // v1.23: praktik butuh 12 petak — lengkapi petak awal 4×3 yang kosong, lalu sisa tempat bebas di dalam pagar
    const soilCount = () => farm.gridObjects.filter((o) => o.type === 'soil').length;
    const addSoil = (x: number, z: number) => {
      farm = { ...farm, gridObjects: [...farm.gridObjects, { id: makeId('soil'), type: 'soil', x, z, rot: 0, crop: null }] };
    };
    const obstacles = getActiveObstacles(farm.wilderness);
    for (const [x, z] of STARTER_SOIL_CELLS) {
      if (soilCount() >= TUT_PLOT_GOAL) break;
      const idx = cellIndex(x, z);
      if (!objectMapOf(farm.gridObjects).has(idx) && !obstacles.has(idx) && !RESERVED_CELLS.has(idx)) addSoil(x, z);
    }
    while (soilCount() < TUT_PLOT_GOAL) {
      const free = freePlacementCell(farm);
      if (free === null) break;
      addSoil(cellX(free), cellZ(free));
    }
    if (!farm.gridObjects.some((o) => o.type === 'soil' && !o.crop)) {
      const free = freePlacementCell(farm);
      if (free !== null) addSoil(cellX(free), cellZ(free));
    }
    playerRuntime.traveled = 0;
    if (s.mode === 'visit') get().goHome();
    set({
      farm,
      // modal cukup untuk melengkapi 6 Wortel + 6 Tomat (+ cadangan kecil) → tidak pernah terkunci
      progress: { ...s.progress, coins: Math.max(s.progress.coins, seedCostMissing(s.progress) + 30, 40) },
      tutorial: freshTutorial(true),
      reminder: null,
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
      // v1.14 — fase bebas berkebun / pilihan kios selesai pukul 19:00 → tutorial kembali di langkah Tidur
      const t = get().tutorial;
      if (t.active && (t.freeFarm || t.step === 'KIOSK_CHOICE')) {
        const p = get().progress;
        set({
          tutorial: { ...t, step: t.step === 'KIOSK_CHOICE' ? 'SLEEP_NEXT_DAY' : t.step, freeFarm: false, freeFarmPrompt: false },
          progress: { ...p, seenFeatureGuides: { ...p.seenFeatureGuides, [KIOSK_GUIDE_ID]: true } },
        });
        get().pushToast('Pukul 19:00 — Kios TUTUP. Pak Tani kembali: saatnya istirahat & tidur di rumah!', 'info');
        SoundEngine.play('pop');
      } else get().pushToast('Pukul 19:00 — Kios TUTUP. Pelanggan pulang, malam pun tiba.', 'info');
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
    const levelCoins = coins - s.progress.coins;
    set({
      progress: {
        ...s.progress,
        exp,
        level,
        coins,
        seeds,
        marketTrend,
        today: { ...s.progress.today, exp: s.progress.today.exp + amount },
        stats: levelCoins > 0 ? { ...s.progress.stats, coinsEarned: s.progress.stats.coinsEarned + levelCoins } : s.progress.stats,
      },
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
    if (s.mode === 'visit') return;
    const deny = (text: string) => {
      s.pushToast(text, 'info');
      SoundEngine.play('click');
    };
    // v1.14 — tombol BUKA/TUTUP di jam: hanya men-toggle pada jam operasional & bukan hujan deras
    if (s.location !== 'farm') return deny('Kios ada di kebunmu — buka atau tutup kios saat kamu di kebun.');
    if (!isKioskHours(s.clockMinutes)) return deny('Sudah malam, kios tutup otomatis sampai jam 06:00.');
    if (s.progress.weather.current === 'hujan_deras') return deny(CLOSURE_TEXT.hujan_deras);
    get().setKioskOpen(!s.progress.kioskOpen);
  },

  setKioskOpen: (open) => {
    const s = get();
    if (s.progress.kioskOpen === open) return;
    const day = s.progress.dayCount;
    // dibuka lagi setelah ditutup manual hari ini?
    const reopened = open && workerRuntime.sellerHoldDay === day;
    set({ progress: { ...s.progress, kioskOpen: open } });
    // Pemain menutup kios sendiri → Joko tidak membukanya lagi sampai esok pagi (06:00 = hari baru, otomatis ter-reset)
    workerRuntime.sellerHoldDay = open ? -1 : day;
    SoundEngine.play('kiosk');
    const t = get().tutorial;
    if (open) {
      if (t.active && t.freeFarmPrompt) set({ tutorial: { ...t, freeFarmPrompt: false } });
      s.pushToast(
        reopened
          ? 'Kios dibuka kembali! Pelanggan mulai berdatangan.'
          : totalHarvest(s.progress) > 0
            ? 'Kios BUKA! Pelanggan segera berdatangan.'
            : 'Kios BUKA. Pelanggan datang setelah kamu punya hasil panen.',
        'success',
      );
      return;
    }
    // Tutorial: menutup kios di langkah pilihan = "Tutup Kios Sekarang" → langsung ke langkah Tidur
    if (t.active && t.step === 'KIOSK_CHOICE') {
      s.pushToast('Kios ditutup — pelanggan baru tidak datang. Yuk masuk rumah & tidur untuk menutup hari lebih awal!', 'info');
      get().tutorialEvent('kiosk_closed');
      return;
    }
    // Fase bebas berkebun: berubah pikiran → tawarkan tidur sekarang atau tetap bebas sampai 19:00
    if (t.active && t.freeFarm && isKioskHours(s.clockMinutes)) set({ tutorial: { ...t, freeFarmPrompt: true } });
    s.pushToast('Kios ditutup — pelanggan baru tidak datang. Ketuk lagi untuk buka.', 'info');
  },

  tutorialKioskChoice: (choice) => {
    const s = get();
    const t = s.tutorial;
    if (!t.active || t.step !== 'KIOSK_CHOICE') return;
    if (choice === 'close') {
      if (s.progress.kioskOpen) get().setKioskOpen(false);
      else {
        SoundEngine.play('kiosk');
        s.pushToast('Kios sudah tutup. Yuk masuk rumah & tidur untuk menutup hari lebih awal!', 'info');
        get().tutorialEvent('kiosk_closed');
      }
      return;
    }
    // "Lanjut Berkebun (sampai 19:00)": tutorial menghilang; kembali otomatis pukul 19:00 di langkah Tidur
    set({
      tutorial: { ...t, step: 'SLEEP_NEXT_DAY', freeFarm: true, freeFarmPrompt: false },
      progress: { ...s.progress, seenFeatureGuides: { ...s.progress.seenFeatureGuides, [KIOSK_GUIDE_ID]: true } },
    });
    SoundEngine.play('pop');
    s.pushToast('Selamat berkebun bebas! Pak Tani kembali pukul 19:00 untuk mengenalkan fitur Tidur.', 'success');
  },

  tutorialFreeFarmPrompt: (choice) => {
    const t = get().tutorial;
    if (!t.active || !t.freeFarm) return;
    SoundEngine.play(choice === 'sleep' ? 'pop' : 'click');
    set({ tutorial: choice === 'sleep' ? { ...t, freeFarm: false, freeFarmPrompt: false } : { ...t, freeFarmPrompt: false } });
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
    // Di SEMUA lokasi: buka pilihan tujuan (Kebun · Distrik Pasar Kota · Distrik Pertanian Pak Tani).
    // Tidak pernah memaksa pulang — rute langsung kota ↔ distrik tersedia.
    s.openModal('fastTravel');
  },

  departTo: (to) => {
    const s = get();
    if (s.traveling || s.mode !== 'play' || s.sleeping) return;
    const from = s.location;
    // semua pasangan rute valid: kebun ↔ kota, kebun ↔ distrik, kota ↔ distrik (langsung)
    if (from === to) return;
    if (to === 'district' && !districtUnlocked(s.progress)) {
      s.pushToast(`Distrik Pertanian Pak Tani terbuka di Lv. ${DISTRICT_OPEN_LEVEL}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    get().resetInteractionState();
    playerRuntime.path = [];
    set({ traveling: true, travelTo: to, interaction: null, plantGesture: null, modals: closedModals(), workerTut: 'off' });
    // antrean kios dibekukan saat meninggalkan kebun (tanpa Joko) → saat pulang, yang berjalan melanjutkan langkahnya
    if (from === 'farm') freezeQueue();
    SoundEngine.play('motor');
    // Semua tujuan ada di sebelah KIRI kebun: berangkat ke -X, pulang masuk dari -X
    const depart = from === 'farm' ? FARM_DEPART_PATH : from === 'town' ? TOWN_DEPART_PATH : DISTRICT_DEPART_PATH;
    const arrive = to === 'farm' ? FARM_ARRIVE_PATH : to === 'town' ? TOWN_ARRIVE_PATH : DISTRICT_ARRIVE_PATH;
    // Motor santai: naik (0,35 dtk) → mundur pelan keluar parkiran sambil berbelok (0,9 dtk) → berhenti → melaju
    // maju (ease-in, 1,2 dtk) → layar transisi → di tujuan masuk dari kiri, belok halus & melambat (2,3 dtk) → turun.
    beginTravel(from, depart, TRAVEL_MOUNT_MS, TRAVEL_DEPART_MS);
    window.setTimeout(() => set({ travelOverlay: true }), TRAVEL_OVERLAY_AT);
    window.setTimeout(() => {
      // Antrean pelanggan kios TIDAK dihapus saat pergi; saat pulang (tanpa Joko) yang masih berjalan dianggap sudah antre.
      const cur = get();
      set({
        location: to,
        npcs: to === 'farm' && !sellerOnDuty(cur) ? resumeQueue(cur.npcs, Date.now()) : cur.npcs,
        selectedObstacle: null,
      });
      teleportPlayer(arrive[0].pts[0][0], arrive[0].pts[0][1]);
      cameraRuntime.snap = true;
      beginTravel(to, arrive, TRAVEL_ARRIVE_DELAY_MS, TRAVEL_ARRIVE_MS);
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
        // mini-tutorial rekrut hanya saat pekerja sudah bisa direkrut (Lv. 5)
        const canHire = cur.progress.level >= DISTRICT_UNLOCK_LEVEL;
        const first = !cur.progress.flags.workerTutorialDone && canHire;
        set({ progress: { ...cur.progress, flags: { ...cur.progress.flags, districtVisited: true } }, workerTut: first ? 'welcome' : 'off' });
        get().pushToast(
          first
            ? 'Selamat datang di Distrik Pertanian Pak Tani!'
            : canHire
              ? 'Kembali ke Balai Tani. Bicara dengan Pak Tani: rekrut & latih pekerja, pupuk, hewan & kandang.'
              : `Selamat datang di Balai Tani! Bicara dengan Pak Tani: Toko Pupuk & hewan peliharaan. Pekerja terbuka di Lv. ${DISTRICT_UNLOCK_LEVEL}.`,
          'success',
        );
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
    const tutWater = s.tutorial.active && s.tutorial.step === 'INTERACTIVE_WATER';
    set({ farm: { ...s.farm, gridObjects, updatedAt: now }, ...(tutWater ? { tutorial: { ...s.tutorial, watered: s.tutorial.watered + changed } } : {}) });
    if (tutWater) {
      get().tutorialEvent('watered');
      if (get().tutorial.step !== 'INTERACTIVE_WATER') get().pushToast('Hujan menyiram seluruh tanamanmu! Langkah siram selesai.', 'success');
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
      progress: {
        ...s.progress,
        coins: s.progress.coins + item.rewardCoins,
        quests: { ...q, list: q.list.map((x) => (x.id === id ? { ...x, claimed: true } : x)) },
        stats: { ...s.progress.stats, coinsEarned: s.progress.stats.coinsEarned + item.rewardCoins },
      },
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
    set({
      progress: {
        ...s.progress,
        coins: s.progress.coins + QUEST_BONUS.coins,
        quests: { ...q, bonusClaimed: true },
        stats: { ...s.progress.stats, coinsEarned: s.progress.stats.coinsEarned + QUEST_BONUS.coins },
      },
    });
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
    // v1.12: 2 EXP per rintangan (diskon borongan hanya untuk koin)
    get().gainExp(EXP_REWARD.clear * cells.length, px, pz);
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
    if (!workerUnlocked(role, s.progress.level)) {
      s.pushToast(`${def.name} si ${def.title} terbuka di Lv. ${def.unlockLevel}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (s.progress.coins < def.cost) {
      s.pushToast(`Koin kurang! Merekrut ${def.name} butuh ${def.cost.toLocaleString('id-ID')} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    set({
      progress: {
        ...s.progress,
        coins: s.progress.coins - def.cost,
        workers: { ...s.progress.workers, [role]: { ...s.progress.workers[role], hired: true, active: true } },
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
      farm: replaceObject(s.farm, cell, (o) => ({ ...o, crop: { cropId, plantedAt: now, bonusSec: 0, isWatered: raining, wateredAt: now, goldRoll: Math.random(), fert: null } })),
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
    // Joko juga melayani VIP bila kedua stok tersedia
    const target = s.npcs.find((n) => n.phase === 'WAITING' && orderFulfillable(s.progress, n.order));
    if (!target) return false;
    const sale = applySale(s, target, Date.now());
    set({ progress: sale.progress, npcs: sale.npcs });
    const slot = QUEUE_SLOTS[target.slot];
    const here = s.location === 'farm' && s.mode !== 'visit';
    if (here) {
      emitParticles('coin', slot.x, 1.6, slot.z, sale.vip ? 20 : 12, 0.4);
      if (sale.vip || sale.goldenUsed > 0) emitParticles('gold', slot.x, 2.2, slot.z, 16, 0.5);
      SoundEngine.play(sale.vip ? 'fanfare' : 'coin');
      const tag = sale.vip ? ' · VIP ⭐' : sale.goldenUsed > 0 ? ' · Emas ✨' : sale.trending ? ' · Tren!' : '';
      get().addFloatingText(`Joko: +${sale.earn} Koin${tag}`, slot.x, slot.z, '#E0A100', 2.3);
    }
    get().gainExp((sale.trending ? EXP_REWARD.serveTrend : EXP_REWARD.serve) + (sale.vip ? VIP_BONUS_EXP : 0));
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
  // v1.8 — Rina si Pemanen, Latih Pekerja, Upgrade Bangunan
  // ==========================================================================
  workerHarvest: (cell) => {
    const s = get();
    const obj = objectMapOf(s.farm.gridObjects).get(cell);
    if (!obj?.crop || obj.type !== 'soil') return false;
    if (cropProgress(obj.crop, Date.now()) < 1 || basketFull(s)) return false;
    if (!isInsideFence(FENCE_LEVELS[s.farm.fenceLevel].bounds, obj.x, obj.z)) return false;
    const cropId = obj.crop.cropId;
    const amount = rollYield(cropId);
    const golden = isGoldenCandidate(obj.crop);
    set({
      farm: replaceObject(s.farm, cell, (o) => ({ ...o, crop: null })),
      progress: {
        ...s.progress,
        harvest: { ...s.progress.harvest, [cropId]: s.progress.harvest[cropId] + amount },
        goldenHarvest: golden ? { ...s.progress.goldenHarvest, [cropId]: s.progress.goldenHarvest[cropId] + amount } : s.progress.goldenHarvest,
        today: { ...s.progress.today, harvested: s.progress.today.harvested + amount },
        // hasil Rina tetap dihitung untuk Tugas Harian panen
        quests: bumpQuests(s.progress.quests, 'harvest', amount, cropId),
        stats: recordHarvest(s.progress, cropId, amount, golden),
      },
    });
    const wx = obj.x + 0.5;
    const wz = obj.z + 0.5;
    if (s.location === 'farm' && s.mode !== 'visit' && !s.traveling && !s.sleeping) {
      emitParticles('leaf', wx, 0.5, wz, 6, 0.35);
      emitParticles('sparkle', wx, 0.8, wz, 3 + amount * 2, 0.3);
      if (golden) emitParticles('gold', wx, 0.9, wz, 14, 0.4);
      SoundEngine.play(golden ? 'golden' : 'harvest_soft');
      get().addFloatingText(golden ? `Rina: +${amount} Emas ✨` : `Rina: +${amount} ${CROPS[cropId].name}`, wx, wz, golden ? '#D97706' : CROPS[cropId].color, 1.7);
    }
    get().gainExp(harvestExp(cropId, golden));
    if (golden) emitGuideEvent('highlight_first_golden_crop');
    return true;
  },

  trainWorker: (role) => {
    const s = get();
    const st = s.progress.workers[role];
    const def = WORKERS[role];
    if (!st.hired) {
      s.pushToast(`Rekrut ${def.name} dulu sebelum melatihnya.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (st.speedLevel >= 3) return;
    const next = (st.speedLevel + 1) as WorkerSpeedLevel;
    const cost = WORKER_SPEED[next].cost;
    if (s.progress.coins < cost) {
      s.pushToast(`Koin kurang! Latihan ${def.name} ke Lv. ${next} butuh ${cost.toLocaleString('id-ID')} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    set({
      progress: {
        ...s.progress,
        coins: s.progress.coins - cost,
        workers: { ...s.progress.workers, [role]: { ...st, speedLevel: next } },
      },
    });
    SoundEngine.play('upgrade');
    emitParticles('sparkle', playerRuntime.pos.x, 1.6, playerRuntime.pos.z, 18, 0.5);
    s.pushToast(`${def.name} kini Lv. ${next} — gerak & aksi ${WORKER_SPEED[next].label}!`, 'success');
    void get().saveNow(true);
  },

  buyBuildingUpgrade: (kind) => {
    const s = get();
    const cur: BuildingTier = kind === 'house' ? s.farm.houseTier : s.farm.kioskTier;
    const info = BUILDING_INFO[kind];
    if (cur >= 3) {
      s.pushToast(`${info.label} sudah di tingkat tertinggi!`, 'info');
      return;
    }
    const next = (cur + 1) as BuildingTier;
    const def = info.tiers[next];
    if (s.progress.level < def.level) {
      s.pushToast(`${def.name} butuh Level Pemain ${def.level}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (s.progress.coins < def.cost) {
      s.pushToast(`Koin kurang! ${def.name} seharga ${def.cost.toLocaleString('id-ID')} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    set({
      farm: { ...s.farm, ...(kind === 'house' ? { houseTier: next } : { kioskTier: next }), updatedAt: Date.now() },
      progress: { ...s.progress, coins: s.progress.coins - def.cost },
    });
    SoundEngine.play('upgrade');
    emitParticles('sparkle', playerRuntime.pos.x, 1.6, playerRuntime.pos.z, 22, 0.6);
    // efek di kebun (terlihat saat pulang)
    if (kind === 'house') emitParticles('sparkle', 17, 2.6, 24, 30, 1.6);
    else emitParticles('sparkle', 23.5, 2.4, 35, 30, 1.4);
    s.pushToast(`${info.label} di-upgrade ke Tier ${next}: ${def.name}! ${def.perks.join(' · ')}.`, 'success');
    void get().saveNow(true);
  },

  // ==========================================================================
  // v1.9 — Pupuk, Hewan Peliharaan, Kandang Ayam, Pencapaian
  // ==========================================================================
  buyFertilizer: (kind, qty) => {
    const s = get();
    const def = FERTILIZERS[kind];
    const cost = def.price * qty;
    if (s.progress.coins < cost) {
      s.pushToast(`Koin kurang! ${qty}× ${def.name} butuh ${cost.toLocaleString('id-ID')} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    set({ progress: { ...s.progress, coins: s.progress.coins - cost, fertilizer: { ...s.progress.fertilizer, [kind]: s.progress.fertilizer[kind] + qty } } });
    SoundEngine.play('shop');
    emitGuideEvent('guide_fertilizer_followup');
    s.pushToast(`Membeli ${qty}× ${def.name}. Taburkan lewat tombol Pupuk di samping tombol Benih.`, 'success');
  },

  applyFertilizer: (kind) => {
    const s = get();
    if (s.screen !== 'PLAYING' || s.mode !== 'play' || s.location !== 'farm' || s.sleeping || s.traveling) return;
    const def = FERTILIZERS[kind];
    if (s.progress.fertilizer[kind] <= 0) {
      s.pushToast(`${def.name} habis. Beli di Toko Pupuk Balai Tani.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const now = Date.now();
    const objMap = objectMapOf(s.farm.gridObjects);
    const growing = (cell: number) => {
      const o = objMap.get(cell);
      return !!o?.crop && cropProgress(o.crop, now) < 1;
    };
    // target: petak yang sedang ditunjuk tombol aksi, kalau tidak → tanaman tumbuh terdekat (≤ 2 petak)
    let target = -1;
    const it = s.interaction;
    if (it && (it.kind === 'water' || it.kind === 'growing') && growing(it.cell)) target = it.cell;
    if (target < 0) {
      let best = Infinity;
      const px = playerRuntime.pos.x;
      const pz = playerRuntime.pos.z;
      for (let dz = -2; dz <= 2; dz++)
        for (let dx = -2; dx <= 2; dx++) {
          const cx = Math.floor(px) + dx;
          const cz = Math.floor(pz) + dz;
          const cell = cellIndex(cx, cz);
          if (!growing(cell)) continue;
          const d = Math.hypot(cx + 0.5 - px, cz + 0.5 - pz);
          const o = objMap.get(cell);
          if (d < best && d <= 2.2 && o?.crop && !o.crop.fert) {
            best = d;
            target = cell;
          }
        }
    }
    if (target < 0) {
      s.pushToast('Dekati tanaman yang sedang tumbuh (belum matang) untuk menabur pupuk.', 'info');
      SoundEngine.play('click');
      return;
    }
    const obj = objMap.get(target);
    if (!obj?.crop) return;
    if (obj.crop.fert) {
      s.pushToast(`Tanaman ini sudah diberi ${FERTILIZERS[obj.crop.fert].name}.`, 'info');
      SoundEngine.play('click');
      return;
    }
    set({
      farm: replaceObject(s.farm, target, (o) => (o.crop ? { ...o, crop: { ...o.crop, fert: kind, fertAt: now } } : o)),
      progress: { ...s.progress, fertilizer: { ...s.progress.fertilizer, [kind]: s.progress.fertilizer[kind] - 1 } },
    });
    const wx = obj.x + 0.5;
    const wz = obj.z + 0.5;
    playActionAnim('water', 450);
    emitParticles(kind === 'emas' ? 'gold' : 'fert', wx, 0.6, wz, 18, 0.35);
    emitParticles('sparkle', wx, 0.7, wz, 5, 0.3);
    SoundEngine.play('fertilize');
    get().addFloatingText(kind === 'emas' ? 'Pupuk Emas ✨ +25% · Emas 45%' : 'Pupuk Subur! Tumbuh +45%', wx, wz, kind === 'emas' ? '#D97706' : '#2F7D2B', 1.4);
  },

  adoptPet: (kind, name) => {
    const s = get();
    const def = PETS[kind];
    if (s.progress.pet) {
      s.pushToast('Kamu sudah punya sahabat hewan.', 'info');
      return;
    }
    if (s.progress.level < PET_UNLOCK_LEVEL) {
      s.pushToast(`Adopsi hewan terbuka di Lv. ${PET_UNLOCK_LEVEL}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (s.progress.coins < def.cost) {
      s.pushToast(`Koin kurang! Adopsi ${def.label} butuh ${def.cost} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const clean = name.trim().slice(0, PET_NAME_MAX) || def.defaultName;
    set({ progress: { ...s.progress, coins: s.progress.coins - def.cost, pet: { kind, name: clean, lastPetDay: 0 } } });
    petRuntime.placed = false;
    SoundEngine.play('pet');
    emitGuideEvent('guide_pet_followup');
    emitParticles('heart', playerRuntime.pos.x, 1.6, playerRuntime.pos.z, 14, 0.5);
    s.pushToast(`${clean} si ${def.label} kini sahabatmu! Ia menunggumu di kebun.`, 'success');
    void get().saveNow(true);
  },

  renamePet: (name) => {
    const s = get();
    const pet = s.progress.pet;
    const clean = name.trim().slice(0, PET_NAME_MAX);
    if (!pet || !clean || clean === pet.name) return;
    set({ progress: { ...s.progress, pet: { ...pet, name: clean } } });
    SoundEngine.play('pop');
    s.pushToast(`Nama sahabatmu kini "${clean}".`, 'success');
  },

  petPet: () => {
    const s = get();
    const pet = s.progress.pet;
    if (!pet || s.location !== 'farm' || s.mode !== 'play') return;
    const first = pet.lastPetDay !== s.progress.dayCount;
    set({ progress: { ...s.progress, pet: { ...pet, lastPetDay: s.progress.dayCount } } });
    playerRuntime.buffUntil = performance.now() + PET_BUFF_MS;
    petRuntime.happyUntil = performance.now() + 1600;
    emitParticles('heart', petRuntime.x, 0.9, petRuntime.z, 12, 0.35);
    SoundEngine.play('pet');
    get().addFloatingText(first ? `❤️ ${pet.name} senang! +${PET_EXP} EXP` : `❤️ ${pet.name} senang!`, petRuntime.x, petRuntime.z, '#E63946', 1.2);
    s.pushToast(`${pet.name} dielus! Langkahmu +10% selama 2 menit.${first ? '' : ' (EXP elus hanya 1× sehari)'}`, 'success');
    if (first) get().gainExp(PET_EXP);
    get().refreshInteraction();
  },

  buildCoop: () => {
    const s = get();
    if (s.farm.coopBuilt) return;
    if (s.progress.level < COOP_UNLOCK_LEVEL) {
      s.pushToast(`Kandang Ayam terbuka di Lv. ${COOP_UNLOCK_LEVEL}.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    if (s.progress.coins < COOP_COST) {
      s.pushToast(`Koin kurang! Kandang Ayam butuh ${COOP_COST} Koin.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    const inside = s.farm.gridObjects.filter((o) => inCoopRect(o.x, o.z));
    if (inside.some((o) => o.crop)) {
      s.pushToast('Panen dulu tanaman di samping kanan rumah — area itu untuk Kandang Ayam.', 'warning');
      SoundEngine.play('error');
      return;
    }
    // dekorasi/petak kosong di area kandang dipindah ke kantong (koin dikembalikan penuh)
    const refund = inside.reduce((a, o) => a + (DECOR_ITEMS[o.type]?.price ?? 0), 0);
    set({
      farm: { ...s.farm, coopBuilt: true, gridObjects: s.farm.gridObjects.filter((o) => !inCoopRect(o.x, o.z)), updatedAt: Date.now() },
      progress: { ...s.progress, coins: s.progress.coins - COOP_COST + refund, coop: { eggs: 0, lastEggDay: s.progress.dayCount } },
    });
    SoundEngine.play('upgrade');
    emitGuideEvent('guide_chicken_coop_followup');
    emitParticles('sparkle', (COOP_RECT.minX + COOP_RECT.maxX + 1) / 2, 1.4, (COOP_RECT.minZ + COOP_RECT.maxZ + 1) / 2, 26, 1.0);
    s.pushToast(
      `Kandang Ayam berdiri di samping kanan rumah! Ayam bertelur 2–4 butir tiap pagi.${refund > 0 ? ` Dekorasi di area itu dipindah (+${refund} Koin).` : ''}`,
      'success',
    );
    void get().saveNow(true);
  },

  collectEggs: () => {
    const s = get();
    const n = s.progress.coop.eggs;
    if (!s.farm.coopBuilt || n <= 0) {
      s.pushToast('Belum ada telur. Ayam bertelur setiap pagi.', 'info');
      return;
    }
    if (basketFull(s)) {
      s.pushToast(`Keranjang penuh (${totalHarvest(s.progress)}/${basketCap(s)})! Jual dulu di kios.`, 'warning');
      SoundEngine.play('error');
      return;
    }
    set({
      progress: {
        ...s.progress,
        eggs: s.progress.eggs + n,
        coop: { ...s.progress.coop, eggs: 0 },
        stats: { ...s.progress.stats, harvested: { ...s.progress.stats.harvested, telur: s.progress.stats.harvested.telur + n } },
      },
    });
    const cx = (COOP_RECT.minX + COOP_RECT.maxX + 1) / 2;
    const cz = COOP_RECT.maxZ + 0.6;
    playActionAnim('harvest');
    emitParticles('sparkle', cx, 0.9, cz, 10, 0.4);
    SoundEngine.play('egg');
    get().addFloatingText(`+${n} Telur Segar!`, cx, cz, '#B7791F', 1.5);
  },

  claimAchievement: (id) => {
    const s = get();
    const def = ACHIEVEMENT_BY_ID.get(id);
    if (!def || s.progress.achClaimed.includes(id) || !achievementDone(def, s.progress, s.farm)) return;
    set({
      progress: {
        ...s.progress,
        coins: s.progress.coins + def.reward,
        achClaimed: [...s.progress.achClaimed, id],
        decorUnlocked: def.decor && !s.progress.decorUnlocked.includes(def.decor) ? [...s.progress.decorUnlocked, def.decor] : s.progress.decorUnlocked,
        stats: { ...s.progress.stats, coinsEarned: s.progress.stats.coinsEarned + def.reward },
      },
    });
    SoundEngine.play('levelup');
    emitParticles('coin', playerRuntime.pos.x, 1.8, playerRuntime.pos.z, 18, 0.6);
    emitParticles('gold', playerRuntime.pos.x, 2.0, playerRuntime.pos.z, 16, 0.6);
    s.pushToast(
      `🏆 ${def.name}: +${def.reward.toLocaleString('id-ID')} Koin${def.decor ? ` & dekorasi ${DECOR_ITEMS[def.decor].name} (pasang gratis di Mode Dekor)` : ''}!`,
      'success',
    );
    void get().saveNow(true);
  },

  // ==========================================================================
  // Notifikasi
  // ==========================================================================
  pushToast: (text, tone = 'info', durationMs = 3000) => {
    toastTimer += 1;
    const id = `t${toastTimer}`;
    // Satu pill saja: toast baru menggantikan yang lama agar tidak menumpuk di atas kartu/tutorial
    set({ toasts: [{ id, text, tone }] });
    window.setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), Math.max(800, durationMs));
  },

  showReminder: (kind, durationMs = REMINDER_MS) => {
    toastTimer += 1;
    const id = `r${toastTimer}`;
    set({ reminder: { id, kind, durationMs, until: Date.now() + durationMs } });
    window.setTimeout(() => {
      if (get().reminder?.id === id) set({ reminder: null });
    }, durationMs);
  },

  dismissReminder: () => {
    if (get().reminder) set({ reminder: null });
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
  gridOccupancy.rebuild({ fenceLevel: f.fenceLevel, obstacles: getActiveObstacles(f.wilderness), objects: f.gridObjects, coop: f.coopBuilt });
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

// ============================================================================
// v1.9 — Pencapaian baru selesai → toast ajakan klaim (sekali per pencapaian per sesi)
// ============================================================================
let achSeenFarm = '';
const achSeen = new Set<AchievementId>();
useGameStore.subscribe((s, prev) => {
  if (s.screen !== 'PLAYING') return;
  if (s.progress === prev.progress && s.farm === prev.farm && achSeenFarm === s.farm.farmId) return;
  const done = ACHIEVEMENTS.filter((a) => achievementDone(a, s.progress, s.farm)).map((a) => a.id);
  if (achSeenFarm !== s.farm.farmId) {
    // kebun baru dimuat → catat yang sudah selesai tanpa toast
    achSeenFarm = s.farm.farmId;
    achSeen.clear();
    done.forEach((id) => achSeen.add(id));
    return;
  }
  for (const id of done) {
    if (achSeen.has(id)) continue;
    achSeen.add(id);
    if (s.progress.achClaimed.includes(id)) continue;
    const def = ACHIEVEMENT_BY_ID.get(id);
    if (!def) continue;
    // hanya 1 pill toast di layar → tunggu sampai toast lain (mis. sapaan pagi / Hari Pasar Raya) selesai
    const show = (tries: number) => {
      const cur = useGameStore.getState();
      if (cur.progress.achClaimed.includes(id)) return;
      if (cur.toasts.length > 0 && tries < 4) {
        window.setTimeout(() => show(tries + 1), 1600);
        return;
      }
      SoundEngine.play('levelup');
      cur.pushToast(`🏆 Pencapaian selesai: ${def.name}! Klaim hadiahnya di Papan Tugas › Pencapaian.`, 'success');
    };
    window.setTimeout(() => show(0), 600);
  }
});

/** dipakai UI untuk menampilkan nama cuaca */
export const weatherLabel = (s: Pick<GameStore, 'progress'>): string => WEATHER_INFO[s.progress.weather.current].label;


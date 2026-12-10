// ============================================================================
// Tropic Acres — kontrak TypeScript utama (Sparse JSON, Crop, NPC, Tutorial, Settings)
// ============================================================================

export type CropId = 'wortel' | 'tomat' | 'kubis' | 'jeruk' | 'semangka' | 'apel' | 'buah_naga' | 'mangga' | 'kelapa';
export type CropCategory = 'Sayur' | 'Buah';
/** v1.9 — semua barang yang bisa dipesan/dijual: 9 komoditas kebun + Telur Segar dari kandang */
export type ProduceId = CropId | 'telur';
export type ProduceCounter = Record<ProduceId, number>;
/** v1.9 — pupuk: Subur (tumbuh +45%) · Emas (tumbuh +25% & peluang Panen Emas 45%) */
export type FertilizerKind = 'subur' | 'emas';

export interface CropDef {
  id: CropId;
  name: string;
  category: CropCategory;
  seedPrice: number;
  sellPrice: number;
  growthSec: number;
  /** warna utama buah/sayur untuk UI & keranjang punggung */
  color: string;
  /** level pemain saat benih ini terbuka di Toko Benih */
  unlockLevel: number;
  /** jumlah hasil per sekali panen */
  harvestYield: { min: number; max: number };
}

export type CropStage = 0 | 1 | 2;

export type DecorItemId =
  // v1.9 — dekorasi eksklusif hadiah Pencapaian (gratis dipasang)
  | 'trophy_gold'
  | 'golden_statue'
  | 'mini_fountain'
  | 'soil'
  | 'sprinkler'
  // v1.16: 'pipe' (Saluran Air) dihapus — save/snapshot lama difilter (lihat REMOVED_DECOR_REFUND)
  | 'path_wood'
  | 'path_stone'
  | 'bamboo_fence'
  | 'lantern'
  | 'bench'
  | 'mini_pond'
  | 'fruit_rack'
  | 'coconut_cart';

export type DecorTab = 'garden' | 'decor' | 'kiosk';

export interface DecorDef {
  id: DecorItemId;
  name: string;
  tab: Exclude<DecorTab, 'kiosk'>;
  price: number;
  blocksMovement: boolean;
  description: string;
  /** v1.9 — dekorasi eksklusif: terbuka lewat hadiah Pencapaian ini */
  exclusive?: AchievementId;
}

export type ObstacleKind = 'tree_a' | 'tree_b' | 'tree_c' | 'rock' | 'bush';

export interface ObstacleDef {
  kind: ObstacleKind;
  name: string;
  clearCost: number;
}

export type Rotation = 0 | 1 | 2 | 3;

export interface CropState {
  cropId: CropId;
  /** Date.now() saat ditanam */
  plantedAt: number;
  /** detik bonus pertumbuhan yang sudah "dikunci" */
  bonusSec: number;
  isWatered: boolean;
  /** Date.now() saat terakhir disiram — selama isWatered, tiap detik nyata = +2 detik bonus */
  wateredAt: number;
  /** v1.9 — angka acak 0..1 saat ditanam: < peluang (10% / 45% dgn Pupuk Emas) → matang jadi Tanaman Emas */
  goldRoll?: number;
  /** v1.9 — pupuk yang ditaburkan (1 per tanaman) */
  fert?: FertilizerKind | null;
  /** v1.9 — Date.now() saat pupuk ditaburkan (percepatan dihitung sejak titik ini) */
  fertAt?: number;
}

/** Objek aktif di grid (Sparse JSON — hanya sel yang terisi yang disimpan) */
export interface GridObject {
  id: string;
  type: DecorItemId;
  x: number;
  z: number;
  rot: Rotation;
  /** hanya untuk type === 'soil' */
  crop: CropState | null;
}

export interface FenceBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type FenceLevel = 1 | 2 | 3 | 4;

export interface FenceLevelDef {
  level: FenceLevel;
  bounds: FenceBounds;
  /** biaya upgrade ke level berikutnya, null = maksimal */
  upgradeCost: number | null;
  sizeLabel: string;
}

export interface MarketZone {
  canopyColorHex: string;
}

/** Hutan liar dibangkitkan deterministik dari seed — hanya sel yang sudah dibersihkan disimpan */
export interface WildernessData {
  seed: number;
  clearedCells: number[];
}

/** v1.8 — tingkat bangunan Rumah & Kios (1 = bawaan) */
export type BuildingTier = 1 | 2 | 3;
export type BuildingKind = 'house' | 'kiosk';

export interface FarmData {
  schemaVersion: 1;
  farmId: string;
  farmName: string;
  ownerName: string;
  fenceLevel: FenceLevel;
  /** v1.8 — Rumah Tier 1–3 (ikut kode kebun → teman melihat rumahmu yang sudah di-upgrade) */
  houseTier: BuildingTier;
  /** v1.8 — Kios Tier 1–3 */
  kioskTier: BuildingTier;
  /** v1.9 — Kandang Ayam sudah dibangun (di samping kanan rumah) */
  coopBuilt: boolean;
  marketZone: MarketZone;
  wilderness: WildernessData;
  gridObjects: GridObject[];
  likes: number;
  createdAt: number;
  updatedAt: number;
}

export type CropCounter = Record<CropId, number>;

export type UpgradeStat = 'walkSpeed' | 'plantSpeed' | 'waterSpeed' | 'waterMax';
export type UpgradeLevels = Record<UpgradeStat, number>;

export interface MarketTrend {
  /** komoditas paling dicari hari ini (bonus harga 1.5x) */
  today: CropId[];
  /** prediksi komoditas paling dicari besok */
  tomorrow: CropId[];
}

export interface DailyStats {
  coins: number;
  harvested: number;
  customers: number;
  exp: number;
  sales: Partial<Record<ProduceId, { qty: number; coins: number }>>;
}

// ---------------------------------------------------------------------------
// v1.6 — cuaca, surat, daily quest, pekerja
// ---------------------------------------------------------------------------
export type WeatherType = 'cerah' | 'mendung' | 'gerimis' | 'hujan' | 'hujan_deras';

export interface WeatherState {
  /** cuaca yang sedang berlangsung */
  current: WeatherType;
  /** hari tempat cuaca ini diundi */
  day: number;
  /** menit jam (0–1439) saat cuaca berubah sekali di tengah hari; -1 = tidak berubah */
  changeAt: number;
  next: WeatherType | null;
  /** hari terakhir terjadi hujan deras (−99 = belum pernah) */
  lastHeavyDay: number;
}

export type MailKind = 'daily' | 'invite' | 'info' | 'event' | 'visit';
/** v1.10 — identitas kebun online (Supabase, tanpa login). ownerToken TIDAK pernah ikut snapshot publik. */
export interface OnlineIdentity {
  /** kode pendek publik "TA-XXXX" */
  farmCode: string;
  /** UUID rahasia pembukti kepemilikan saat upsert & klaim kunjungan */
  ownerToken: string;
  /** true setelah upload pertama sukses (kode sudah terdaftar atas token ini) */
  codeConfirmed: boolean;
  lastSyncAt: number;
  /** hash snapshot terakhir yang sukses diunggah (lewati upload bila tidak berubah) */
  syncedHash: string;
  lastClaimAt: number;
  /** kode kebun teman → tanggal lokal (YYYY-MM-DD) terakhir diberi Like / dibantu siram */
  likedOn: Record<string, string>;
  wateredOn: Record<string, string>;
}

export interface MailItem {
  id: string;
  kind: MailKind;
  title: string;
  body: string;
  day: number;
  read: boolean;
  createdAt: number;
  /** v1.11: surat fitur baru → memicu Mail-First Spotlight & tombol "Tunjukkan Caranya" */
  guide?: string;
}

export type QuestKind = 'plant' | 'water' | 'harvest' | 'serve' | 'earn' | 'clear';
export interface DailyQuest {
  id: string;
  kind: QuestKind;
  /** null = komoditas apa saja */
  cropId: CropId | null;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardExp: number;
  claimed: boolean;
}
export interface QuestBoard {
  day: number;
  /** surat harian sudah dibaca / tugas diterima → progres mulai tercatat */
  accepted: boolean;
  list: DailyQuest[];
  bonusClaimed: boolean;
}

export type WorkerRole = 'planter' | 'waterer' | 'seller' | 'harvester';
/** v1.8 — level latihan kecepatan pekerja (Balai Pak Tani) */
export type WorkerSpeedLevel = 1 | 2 | 3;
export interface WorkerState {
  hired: boolean;
  /** false = sedang diistirahatkan pemain */
  active: boolean;
  /** v1.8 — Lv. 1 normal · Lv. 2 +35% · Lv. 3 +75% gerak & aksi */
  speedLevel: WorkerSpeedLevel;
}
export interface GameFlags {
  /** surat undangan Distrik Pertanian Pak Tani sudah dikirim */
  inviteSent: boolean;
  workerTutorialDone: boolean;
  districtVisited: boolean;
  /** v1.8 — surat Rina si Pekerja Pemanen (Lv. 7) sudah dikirim */
  harvesterInviteSent: boolean;
  /** v1.9 — surat "Balai Tani: Toko Pupuk, Hewan & Kandang" (Lv. 3) sudah dikirim */
  balaiMailSent: boolean;
  /** v1.23 — panduan interaktif 3 langkah di Mode Etalase Kios sudah selesai / dilewati */
  hasSeenKioskCounterTutorial: boolean;
}

// ---------------------------------------------------------------------------
// v1.9 — Pet, Kandang Ayam, statistik seumur permainan, Pencapaian
// ---------------------------------------------------------------------------
export type PetKind = 'kucing' | 'shiba';
export interface PetState {
  kind: PetKind;
  name: string;
  /** hari terakhir dielus (EXP hanya 1× sehari) */
  lastPetDay: number;
}
export interface CoopState {
  /** telur menunggu diambil di kandang */
  eggs: number;
  /** hari terakhir kandang bertelur */
  lastEggDay: number;
}
export interface LifetimeStats {
  /** jumlah aksi panen (pemain + Rina) */
  harvestTimes: number;
  /** total hasil per komoditas sepanjang permainan */
  harvested: ProduceCounter;
  /** komoditas yang pernah dipanen emas */
  goldenEver: CropId[];
  goldenTotal: number;
  vipServed: number;
  /** total koin yang pernah didapat (penjualan, tugas, hadiah) */
  coinsEarned: number;
  marketDaySales: number;
}
export type AchievementId =
  | 'petani_pemula'
  | 'tangan_emas'
  | 'pengusaha_kios'
  | 'favorit_vip'
  | 'bos_pertanian'
  | 'arsitek_kebun'
  | 'sultan_tropis'
  | 'penakluk_pasar_raya'
  | 'kolektor_buah'
  | 'sahabat_hewan';

export interface PlayerProgress {
  coins: number;
  seeds: CropCounter;
  harvest: CropCounter;
  water: number;
  waterMax: number;
  dayCount: number;
  tutorialCompleted: boolean;
  likedFarmIds: string[];
  totalSales: number;
  level: number;
  /** EXP kumulatif */
  exp: number;
  upgrades: UpgradeLevels;
  marketTrend: MarketTrend;
  kioskOpen: boolean;
  today: DailyStats;
  weather: WeatherState;
  mail: MailItem[];
  quests: QuestBoard | null;
  workers: Record<WorkerRole, WorkerState>;
  /** preferensi benih untuk Budi si Penanam */
  workerSeedPref: CropId | 'auto';
  flags: GameFlags;
  // --- v1.9
  /** bagian dari `harvest` yang berupa hasil Panen Emas (dijual 2,5×) */
  goldenHarvest: CropCounter;
  /** Telur Segar di keranjang */
  eggs: number;
  fertilizer: Record<FertilizerKind, number>;
  pet: PetState | null;
  coop: CoopState;
  stats: LifetimeStats;
  /** pencapaian yang hadiahnya sudah diklaim */
  achClaimed: AchievementId[];
  /** dekorasi eksklusif yang sudah terbuka */
  decorUnlocked: DecorItemId[];
  /** v1.10 — identitas Kunjungan Online (kode TA-XXXX + token pemilik) */
  online: OnlineIdentity;
  /** v1.11 — panduan fitur yang sudah selesai / dilewati (guideId → true) */
  seenFeatureGuides: Record<string, boolean>;
  /** v1.11 — versi migrasi panduan (0 = save lama, belum diturunkan dari progres) */
  guideVersion: number;
  /** v1.12 — versi kurva EXP (1 = kurva lama v1.0–v1.11, 2 = kurva seimbang v1.12) */
  expVersion: number;
}

export type TutorialStep =
  // tur singkat seluruh tombol HUD (tombol "Lanjut")
  | 'TOUR_INFO'
  | 'TOUR_RESOURCES'
  | 'TOUR_MAIL_QUEST'
  | 'TOUR_RESEARCH'
  | 'TOUR_MODES'
  | 'TOUR_CAMERA'
  | 'TOUR_CONTROLS'
  // praktik gameplay interaktif
  | 'MOVE'
  // v1.26 — langsung setelah bergerak: buka Surat dari Pak Tani → tekan tombol Riset → baru naik motor ke Pasar Kota
  | 'READ_MAIL'
  | 'OPEN_RESEARCH'
  // (langkah lama — hanya untuk save lama, dipetakan ulang saat dimuat)
  | 'OPEN_MAIL_QUEST'
  | 'MARKET_RESEARCH'
  | 'GO_TO_MOTORBIKE'
  | 'BUY_SEED_IN_TOWN'
  | 'RETURN_HOME_MOTORBIKE'
  | 'INTERACTIVE_PLANT'
  | 'INTERACTIVE_WATER'
  // v1.23 — panen semua petak dulu, baru buka kios & layani pelanggan pertama (HARVEST_AND_SELL)
  | 'HARVEST_CROPS'
  | 'HARVEST_AND_SELL'
  // v1.25/1.26 — setelah penjualan pertama: cek Tugas Harian (sebelum Buka/Tutup Kios & Tidur)
  | 'CHECK_QUESTS'
  // v1.14 — sorot tombol BUKA/TUTUP di jam: tutup kios sekarang ATAU lanjut berkebun bebas sampai 19:00
  | 'KIOSK_CHOICE'
  | 'SLEEP_NEXT_DAY'
  | 'FINISH_GUIDE';

export interface TutorialState {
  active: boolean;
  step: TutorialStep;
  /** sudah membeli benih di Toko Benih kota pada langkah VISIT_TOWN_SHOP */
  boughtInTown: boolean;
  /**
   * v1.14 — "Lanjut Berkebun (sampai 19:00)": seluruh UI tutorial disembunyikan selama jam kios (06:00–19:00);
   * pukul 19:00 tutorial muncul kembali di langkah Tidur.
   */
  freeFarm: boolean;
  /** v1.14 — kios ditutup manual saat fase bebas → tawarkan tidur sekarang / tetap bebas sampai 19:00 */
  freeFarmPrompt: boolean;
  /** v1.23 — hitungan petak yang sudah dipanen di langkah HARVEST_CROPS (Dipanen: X/12) */
  harvested: number;
  /** v1.24 — hitungan KUMULATIF siraman di langkah Siram (Disiram: X/12) — sama dengan angka di UI */
  watered: number;
}

export type TutorialEvent =
  | 'tour_next'
  | 'quests_opened'
  | 'mail_opened'
  | 'moved'
  | 'research_opened'
  | 'arrived_town'
  | 'seed_bought'
  | 'returned_home'
  | 'planted'
  | 'watered'
  | 'harvested'
  | 'sold'
  | 'kiosk_closed'
  | 'slept';

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ControlMode = 'both' | 'joystick' | 'tap';

export interface GameSettings {
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
  quality: GraphicsQuality;
  controlMode: ControlMode;
  /** overlay FPS & draw calls untuk pengujian performa */
  showPerf: boolean;
}

export interface SaveGame {
  saveVersion: 1;
  farm: FarmData;
  progress: PlayerProgress;
  tutorial: TutorialState;
  /** menit dalam hari (360 = 06:00) */
  clockMinutes: number;
  savedAt: number;
  /** v1.16 — hanya saat memuat: dekorasi lama yang dihapus dari game (mis. Saluran Air) & koin pengembaliannya */
  legacyRefund?: { count: number; coins: number };
}

/** farm = kebun sendiri · town = Distrik Pasar Kota · district = Distrik Pertanian Pak Tani (Lv. 3) */
export type GameLocation = 'farm' | 'town' | 'district';

export interface RecapData {
  day: number;
  coins: number;
  harvested: number;
  customers: number;
  sales: Array<{ cropId: ProduceId; qty: number; coins: number }>;
  bonusExp: number;
  /** v1.8 — bonus EXP bangun tidur dari Rumah Tier 2/3 (0 bila begadang / Tier 1) */
  houseExp: number;
  levelBefore: number;
  expBefore: number;
  /** 'sleep' = tidur di rumah, 'natural' = begadang sampai 06:00 */
  reason: 'sleep' | 'natural';
}

export interface ChatLine {
  id: number;
  name: string;
  text: string;
}

export type Screen = 'MAIN_MENU' | 'PLAYING';
export type GameMode = 'play' | 'decor' | 'visit';

export type NpcPhase = 'SPAWNING' | 'WALKING_TO_SLOT' | 'WAITING' | 'SERVED' | 'LEAVING';

export interface NpcOrder {
  cropId: ProduceId;
  qty: number;
  /** v1.9 — pesanan borongan VIP: jenis kedua */
  extra?: { cropId: ProduceId; qty: number };
}

export type NpcGender = 'male' | 'female';
/** v1.21 — gaya rambut (terlihat bila tanpa topi/kerudung): laki-laki pendek rapi · perempuan kuncir kuda / sebahu / cepol */
export type NpcHairStyle = 'short' | 'ponytail' | 'bob' | 'bun';

export interface NpcLook {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  /** scarf = kerudung/hijab (perempuan) · peci = peci hitam (v1.21, laki-laki) */
  hat: 'none' | 'cap' | 'straw' | 'scarf' | 'chef' | 'sunhat' | 'peci';
  hatColor: string;
  /** v1.21 — jenis kelamin (sinkron dengan nama: Pak/Mas/Bang ↔ laki-laki · Bu/Mbak/Kak ↔ perempuan) */
  gender?: NpcGender;
  /** v1.21 — gaya rambut */
  hairStyle?: NpcHairStyle;
  /** v1.9 — kacamata hitam (Turis Tropis VIP) */
  glasses?: boolean;
  /** v1.9 — motif kemeja bunga (Turis Tropis VIP) / celemek koki (Chef) */
  outfit?: 'flowers' | 'apron';
}

export interface NpcState {
  id: string;
  /** indeks slot antrean 0–4 (Kios Tier 1: 3 slot · Tier 2: 4 · Tier 3: 5) */
  slot: number;
  phase: NpcPhase;
  phaseStartedAt: number;
  spawnX: number;
  exitX: number;
  order: NpcOrder;
  look: NpcLook;
  /** true jika pergi tanpa membeli (kesabaran habis) */
  unhappy: boolean;
  /** v1.6: berbalik pulang dari titik x ini di jalur (mis. hujan deras saat masih berjalan) */
  turnX?: number;
  /** v1.9 — Pelanggan VIP (pesanan borongan 2 jenis, bayar 1,8×) */
  vip?: 'chef' | 'tourist';
  /** v1.21 — nama tetap pelanggan (gender sesuai `look.gender`) */
  name?: string;
  /** v1.21 — sisi datang di etalase (= sisi jalan tempat muncul di dunia 3D) */
  entrySide?: 'left' | 'right';
}

export type InteractionKind =
  | 'plant'
  | 'water'
  | 'harvest'
  | 'growing'
  | 'fetch_water'
  // v1.15: tombol "Masuk/Keluar Rumah" & "Perluas Lahan" di kebun dihapus (jalan langsung masuk rumah;
  // Perluas Lahan pindah ke Mode Dekor → tab Kebun & Air)
  | 'sleep'
  | 'clear'
  | 'serve'
  | 'help_water'
  | 'ride_motor'
  | 'ride_home'
  | 'kiosk_toggle'
  | 'research_board'
  | 'seed_shop'
  | 'upgrade_shop'
  | 'town_chat'
  | 'talk_paktani'
  | 'pet'
  | 'eggs'
  // v1.18 — "Jaga Kios" / "Bantu Jaga": membuka Mode Etalase Kios (menggantikan Layani/Buka Kios di dekat kios)
  | 'kiosk_counter';

/** Peta tempat sebuah aksi kontekstual berlaku */
export type InteractionScope = 'farm' | 'town' | 'visit' | 'district';

export interface Interaction {
  kind: InteractionKind;
  /** peta asal aksi — divalidasi ulang sebelum dieksekusi */
  scope: InteractionScope;
  label: string;
  enabled: boolean;
  /** kunci unik target (untuk perbandingan perubahan) */
  key: string;
  x: number;
  z: number;
  cell: number;
  cost?: number;
}

export interface CommunityFarmSummary {
  farmId: string;
  farmName: string;
  ownerName: string;
  level: FenceLevel;
  canopyColorHex: string;
  likes: number;
  description: string;
  highlights: CropId[];
}

export interface FloatingText {
  id: string;
  text: string;
  /** posisi layar (px) dihitung sekali saat muncul */
  sx: number;
  sy: number;
  color: string;
}

export type ToastTone = 'info' | 'success' | 'warning';

export interface Toast {
  id: string;
  text: string;
  tone: ToastTone;
}

/**
 * v1.17 — banner pengingat berdurasi panjang (default 8 detik) di bawah Top Bar.
 * Terpisah dari toast biasa → tidak pernah tertimpa toast baru; bisa ditutup manual lewat ×.
 *  • 'tour' : "Langsung Praktik" (pengenalan tombol Tahap 1 dilewati)
 *  • 'all'  : "Lewati Semua" (seluruh tutorial dilewati)
 */
export type ReminderKind = 'tour' | 'all';
export interface ReminderBanner {
  id: string;
  kind: ReminderKind;
  durationMs: number;
  /** Date.now() saat banner berakhir (bilah waktu tetap akurat bila banner sempat tertutup modal) */
  until: number;
}

export type ModalId =
  | 'featureGuides'
  | 'settings'
  | 'howToPlay'
  | 'pause'
  | 'visit'
  | 'newGame'
  | 'seedPicker'
  | 'inventory'
  | 'research'
  | 'seedShop'
  | 'upgradeShop'
  | 'mail'
  | 'quests'
  | 'bulkClear'
  | 'fastTravel'
  | 'hireWorker'
  | 'workers'
  // v1.18 — Mode Etalase Kios (overlay layar penuh di atas dunia 3D)
  | 'kioskCounter';

/**
 * v1.18 — Mode Etalase Kios: isi meja kemasan hanya "reservasi" (stok keranjang baru berkurang saat diserahkan
 * lewat penjualan resmi `serveCustomer`). Tidak disimpan ke save.
 */
export interface KioskCounterState {
  /** pelanggan aktif (id NPC berstatus WAITING) */
  activeId: string | null;
  /** v1.19 — Kantong Plastik sudah ditaruh di Meja Bungkus (wajib sebelum memasukkan item) */
  bag: boolean;
  /** isi meja kemasan untuk pelanggan aktif */
  packed: Partial<Record<ProduceId, number>>;
  /** item terakhir yang dimasukkan Joko (efek kilau) — 'bag' = Joko mengambilkan Kantong Plastik */
  jokoFx: { id: ProduceId | 'bag'; at: number } | null;
  /** jumlah item yang sudah dibantu Joko sejak etalase dibuka */
  jokoCount: number;
  /** v1.23 — item ✨ Super (emas) di kantong: maks. 1 per komoditas, +20% harga item tersebut */
  superIds: ProduceId[];
  /** penjualan terakhir dari etalase (animasi koin terbang) */
  /** v1.21 `items` = isi kantong yang diserahkan (untuk animasi ikat & serah) */
  lastSale: {
    earn: number;
    tip: number;
    exp: number;
    at: number;
    name: string;
    vip: boolean;
    npcId: string;
    items: Partial<Record<ProduceId, number>>;
    /** v1.23 — Combo Layanan Kilat (streak & bonus Koin) + Bonus Panen Super */
    streak: number;
    comboPct: number;
    combo: number;
    superBonus: number;
    superIds: ProduceId[];
  } | null;
}

export interface DecorUIState {
  tab: DecorTab;
  selectedItem: DecorItemId | null;
  rotation: Rotation;
  erase: boolean;
}

export interface CanopyColorDef {
  hex: string;
  secondary: string;
  name: string;
}

// ============================================================================
// Tropic Acres — kontrak TypeScript utama (Sparse JSON, Crop, NPC, Tutorial, Settings)
// ============================================================================

export type CropId = 'wortel' | 'tomat' | 'kubis' | 'jeruk' | 'semangka' | 'apel' | 'buah_naga' | 'mangga' | 'kelapa';
export type CropCategory = 'Sayur' | 'Buah';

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
  | 'soil'
  | 'sprinkler'
  | 'pipe'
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

export interface FarmData {
  schemaVersion: 1;
  farmId: string;
  farmName: string;
  ownerName: string;
  fenceLevel: FenceLevel;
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
  sales: Partial<Record<CropId, { qty: number; coins: number }>>;
}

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
}

export type TutorialStep =
  | 'MOVE'
  | 'MARKET_RESEARCH'
  | 'GO_TO_MOTORBIKE'
  | 'BUY_SEED_IN_TOWN'
  | 'RETURN_HOME_MOTORBIKE'
  | 'INTERACTIVE_PLANT'
  | 'INTERACTIVE_WATER'
  | 'HARVEST_AND_SELL'
  | 'SLEEP_NEXT_DAY'
  | 'FINISH_GUIDE';

export interface TutorialState {
  active: boolean;
  step: TutorialStep;
  /** sudah membeli benih di Toko Benih kota pada langkah VISIT_TOWN_SHOP */
  boughtInTown: boolean;
}

export type TutorialEvent = 'moved' | 'research_opened' | 'arrived_town' | 'seed_bought' | 'returned_home' | 'planted' | 'watered' | 'sold' | 'slept';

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
}

export type GameLocation = 'farm' | 'town';

export interface RecapData {
  day: number;
  coins: number;
  harvested: number;
  customers: number;
  sales: Array<{ cropId: CropId; qty: number; coins: number }>;
  bonusExp: number;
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
  cropId: CropId;
  qty: number;
}

export interface NpcLook {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  hat: 'none' | 'cap' | 'straw' | 'scarf';
  hatColor: string;
}

export interface NpcState {
  id: string;
  slot: 0 | 1 | 2;
  phase: NpcPhase;
  phaseStartedAt: number;
  spawnX: number;
  exitX: number;
  order: NpcOrder;
  look: NpcLook;
  /** true jika pergi tanpa membeli (kesabaran habis) */
  unhappy: boolean;
}

export type InteractionKind =
  | 'plant'
  | 'water'
  | 'harvest'
  | 'growing'
  | 'fetch_water'
  | 'enter_house'
  | 'exit_house'
  | 'sleep'
  | 'clear'
  | 'expand'
  | 'serve'
  | 'help_water'
  | 'ride_motor'
  | 'ride_home'
  | 'kiosk_toggle'
  | 'research_board'
  | 'seed_shop'
  | 'upgrade_shop'
  | 'town_chat';

/** Peta tempat sebuah aksi kontekstual berlaku */
export type InteractionScope = 'farm' | 'town' | 'visit';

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

export type ModalId =
  | 'settings'
  | 'howToPlay'
  | 'pause'
  | 'visit'
  | 'newGame'
  | 'seedPicker'
  | 'inventory'
  | 'research'
  | 'seedShop'
  | 'upgradeShop';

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

import { useSyncExternalStore } from 'react';
import {
  COOP_RECT,
  DISTRICT_MOTOR,
  DISTRICT_PAKTANI,
  FARM_MOTOR,
  FENCE_LEVELS,
  QUEUE_SLOTS,
  TOWN_MOTOR,
  TOWN_SHOPS,
  TOWN_SHOP_FRONT_Z,
  VIP_START_DAY,
  cellIndex,
  cellX,
  cellZ,
  isMarketDay,
} from '../data/catalog';
import { achievementsClaimable } from '../data/achievements';
import { makeHarvesterMail, makeInviteMail, makeMarketDayMail } from '../data/dailyQuests';
import { GUIDES, GUIDE_ORDER, type GuideId } from '../data/featureGuides';
import { PET_UNLOCK_LEVEL } from '../data/pets';
import { DISTRICT_OPEN_LEVEL, DISTRICT_UNLOCK_LEVEL, HARVESTER_UNLOCK_LEVEL } from '../data/workers';
import { onlineConfigured } from '../services/onlineFarmService';
import { useGameStore, type ActiveFeatureGuide, type GameStore, type UiTabs } from '../store/useGameStore';
import type { GameLocation, MailItem, ModalId } from '../types/game';
import { obstaclesInsideFence } from './BulkClear';
import { isGoldenRipe } from './CropMath';
import { petRuntime } from './PetRuntime';
import { onGuideEvent } from './guideEvents';
import { playerRuntime } from './runtime';
import { SoundEngine } from './SoundEngine';

// ============================================================================
// v1.11 — Feature Guide Director ("FeatureGuideManager")
//  • Antrean pintar: SATU panduan aktif, sisanya menunggu di featureGuideQueue (urut GUIDE_ORDER)
//  • Aktif hanya bila: tutorial utama selesai, layar PLAYING, tidak naik motor/tidur/rekap/naik level,
//    mini-tutorial Distrik tidak berjalan, dan tidak ada modal lain (kecuali langkah itu memang di dalam modal tsb.)
//  • Mail-First Spotlight: panduan bersurat mengirim surat Pak Tani lalu menyorot tombol Kotak Surat ✉️
//  • Berjalan dengan setInterval (0,5 dtk) + store.subscribe — TIDAK pernah di dalam useFrame.
//    Target 3D dibagikan lewat `guideRuntime` (dibaca panah 3D tiap frame tanpa React).
// ============================================================================

type S = GameStore;
type G = ActiveFeatureGuide;
type Dest = 'town' | 'district';

export interface GuideWorld {
  x: number;
  y: number;
  z: number;
  /** ikuti posisi hewan peliharaan (petRuntime) tiap frame */
  pet?: boolean;
}

/** Hasil tampilan satu langkah (null = sembunyi sementara, panduan tetap aktif) */
export interface GuideView {
  key: string;
  guideId: GuideId;
  emoji: string;
  title: string;
  text: string;
  /** kandidat data-guide-id (yang pertama terlihat dipakai) */
  targets: string[];
  /** cincin tambahan (tanpa label) */
  extra: string[];
  /** label panah ('' = cincin saja) */
  label: string;
  world: GuideWorld | null;
  primary: { kind: 'next' | 'finish'; text: string } | null;
  /** tampilkan kartu info (false = hanya cincin + panah, mis. tombol di dalam surat) */
  card: boolean;
  /** gaya banner emas (VIP / Panen Emas) */
  banner: boolean;
  /** redupkan layar di luar cincin (Mail-First Spotlight) */
  dim: boolean;
  /** langkah berada di dalam modal → kartu ringkas */
  inModal: boolean;
  /** v1.15 — tampilkan "Lewati" walau tombol utama "Mengerti" */
  showSkip: boolean;
  stepNo: number;
  stepCount: number;
  tutorial: boolean;
}

type ViewPart = Partial<Omit<GuideView, 'key' | 'guideId' | 'stepNo' | 'stepCount' | 'tutorial' | 'inModal'>> & { title: string; text: string };

interface StepDef {
  view: (s: S, g: G) => ViewPart | null;
  done?: (s: S, g: G) => boolean;
  /** langkah ini berada di dalam modal tsb. (modal tertutup → mundur ke langkah pembukanya) */
  modal?: ModalId;
  /** harus berada di lokasi ini; pindah lokasi → mundur ke langkah navigasi tujuan tsb. */
  need?: GameLocation;
  /** penanda awal navigasi ke tujuan */
  nav?: Dest;
  /** langkah surat (Mail-First Spotlight) */
  mail?: true;
  /** langkah lanjutan di kebun: dari peta lain → arahkan naik motor & pilih "Kebun" (juga di dalam menu motor) */
  farmFollow?: true;
  /** v1.15 — langkah di dalam Mode Dekor (keluar Mode Dekor → mundur ke langkah pembukanya) */
  decor?: true;
}

interface GuideDef {
  /** syarat masuk antrean */
  trigger: (s: S) => boolean;
  /** syarat boleh mulai tampil (selain aturan global) */
  canStart?: (s: S) => boolean;
  /** pemicu sesaat: bila saat giliran tiba pemicunya sudah tidak berlaku → keluar antrean (dicoba lagi lain waktu) */
  transient?: boolean;
  /** v1.12 — banner momen live non-blokir: tetap tampil saat pemain menanam (geser benih) / berjalan */
  liveBanner?: true;
  /** fitur sudah dipakai sebelum panduan sempat tampil → tandai selesai tanpa ditampilkan */
  used?: (s: S) => boolean;
  /** selesai otomatis saat pemain mencoba fiturnya */
  finish?: (s: S, g: G) => boolean;
  mailId?: (s: S) => string | null;
  makeMail?: (s: S) => MailItem | null;
  /** label panah di tombol Kotak Surat */
  mailLabel?: string;
  steps: StepDef[];
  /** "Lihat Petunjuk": fitur sudah dipakai → putar panduan lanjutannya */
  replayAlt?: (s: S) => GuideId | null;
  /** v1.15 — boleh mulai & tampil saat Mode Dekor (panduan Perluas Lahan / Petak Tanah & Sprinkler) */
  decorOk?: true;
}

// ---------------------------------------------------------------------------
// util kondisi
// ---------------------------------------------------------------------------
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const upgradeSum = (s: S) => sum(Object.values(s.progress.upgrades));
const hiredCount = (s: S) => Object.values(s.progress.workers).filter((w) => w.hired).length;
const speedSum = (s: S) => sum(Object.values(s.progress.workers).map((w) => w.speedLevel));
const fertStock = (s: S) => s.progress.fertilizer.subur + s.progress.fertilizer.emas;
const atFarm = (s: S) => s.location === 'farm';
/** jumlah hasil panen emas yang masih ada di keranjang */
const goldenStock = (s: S): number => sum(Object.values(s.progress.goldenHarvest));
const vipWaiting = (s: S) => s.npcs.find((n) => !!n.vip && n.phase === 'WAITING') ?? null;

let goldCache: { farm: unknown; t: number; cell: number } = { farm: null, t: 0, cell: -1 };
/** petak Tanaman Emas matang (−1 bila tidak ada) — di-cache per objek farm / 1 dtk */
const goldenCell = (s: S): number => {
  const now = Date.now();
  if (goldCache.farm === s.farm && now - goldCache.t < 400) return goldCache.cell;
  const o = s.farm.gridObjects.find((x) => x.crop && isGoldenRipe(x.crop, now));
  goldCache = { farm: s.farm, t: now, cell: o ? cellIndex(o.x, o.z) : -1 };
  return goldCache.cell;
};

let obstacleCache: { farm: unknown; cells: number[] } = { farm: null, cells: [] };
const obstacleCells = (s: S): number[] => {
  if (obstacleCache.farm !== s.farm) obstacleCache = { farm: s.farm, cells: [...obstaclesInsideFence(s.farm).keys()] };
  return obstacleCache.cells;
};
const nearestObstacle = (s: S): GuideWorld | null => {
  const cells = obstacleCells(s);
  if (cells.length === 0) return null;
  const px = playerRuntime.pos.x;
  const pz = playerRuntime.pos.z;
  let best = cells[0];
  let bd = Infinity;
  for (const c of cells) {
    const d = (cellX(c) + 0.5 - px) ** 2 + (cellZ(c) + 0.5 - pz) ** 2;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return { x: cellX(best) + 0.5, y: 1.9, z: cellZ(best) + 0.5 };
};

const snapOf = (s: S): Record<string, number> => ({
  up: upgradeSum(s),
  tiers: s.farm.houseTier + s.farm.kioskTier,
  hired: hiredCount(s),
  speed: speedSum(s),
  fert: fertStock(s),
  eggs: s.progress.stats.harvested.telur,
  vip: vipWaiting(s) ? 1 : 0,
  gold: s.progress.stats.goldenTotal,
  fence: s.farm.fenceLevel,
});

// ---------------------------------------------------------------------------
// koordinat target 3D (diaudit dari catalog.ts)
// ---------------------------------------------------------------------------
const WORKSHOP = TOWN_SHOPS.find((t) => t.kind === 'upgrade') ?? TOWN_SHOPS[1];
const WORKSHOP_WORLD: GuideWorld = { x: (WORKSHOP.minX + WORKSHOP.maxX + 1) / 2, y: 1.3, z: TOWN_SHOP_FRONT_Z + 2.2 };
const PAKTANI_WORLD: GuideWorld = { x: DISTRICT_PAKTANI.x, y: 2.75, z: DISTRICT_PAKTANI.z };
/** v1.18 — Kios di kebun (Mode Etalase Kios) */
const KIOSK_WORLD: GuideWorld = { x: 23.5, y: 2.7, z: 34.4 };
const COOP_WORLD: GuideWorld = { x: (COOP_RECT.minX + COOP_RECT.maxX + 1) / 2, y: 2.3, z: COOP_RECT.maxZ + 0.6 };
const MOTOR_OF: Record<GameLocation, { x: number; z: number }> = { farm: FARM_MOTOR, town: TOWN_MOTOR, district: DISTRICT_MOTOR };
const DEST_NAME: Record<Dest, string> = { town: 'Distrik Pasar Kota', district: 'Distrik Pertanian Pak Tani' };
const BALAI_TAB_NAME: Record<UiTabs['balai'], string> = { hire: 'Rekrut', train: 'Latih', fert: 'Toko Pupuk', pets: 'Hewan & Kandang' };

const motorWorld = (loc: GameLocation): GuideWorld => ({ x: MOTOR_OF[loc].x, y: 1.6, z: MOTOR_OF[loc].z });
const actionIf = (s: S, kind: string): string[] => (s.interaction?.kind === kind && s.interaction.enabled ? ['action'] : []);

// ---------------------------------------------------------------------------
// pabrik langkah
// ---------------------------------------------------------------------------
const MENGERTI = { kind: 'finish' as const, text: 'Mengerti' };
const LANJUT = { kind: 'next' as const, text: 'Lanjut' };

/** Mail-First Spotlight: sorot ✉️ → saat surat terbuka, sorot tombol "Tunjukkan Caranya"/"Siap, Mengerti!" */
const mailStep = (): StepDef => ({
  mail: true,
  modal: 'mail',
  view: (s, g) => {
    const def = DEFS[g.id];
    const meta = GUIDES[g.id];
    if (s.modals.mail) {
      if (s.mailOpenId === g.mailId)
        return { title: '', text: '', targets: ['mail-guide-btn'], label: meta.kind === 'tutorial' ? 'Tunjukkan Caranya!' : 'Siap, Mengerti!', card: false };
      return { title: '', text: '', targets: [`mail-${g.mailId}`], label: 'Baca surat ini', card: false };
    }
    return {
      title: meta.id === 'highlight_friend_visit_mail' ? 'Surat dari Teman!' : 'Surat Fitur Baru!',
      text:
        meta.id === 'highlight_friend_visit_mail'
          ? 'Teman online mampir ke kebunmu. Ketuk Kotak Surat untuk membaca kabarnya.'
          : `Pak Tani mengirim surat tentang ${meta.name}. Ketuk Kotak Surat untuk membacanya.`,
      emoji: meta.id === 'highlight_friend_visit_mail' ? '💌' : '📩',
      targets: ['mail-btn'],
      label: def.mailLabel ?? '📩 Surat Fitur Baru dari Pak Tani! Ketuk untuk baca',
      dim: true,
    };
  },
  done: (s, g) => {
    const m = g.mailId ? s.progress.mail.find((x) => x.id === g.mailId) : null;
    return !m || (m.read && !s.modals.mail);
  },
});

/** Naik motor (dari lokasi mana pun — rute langsung antar-distrik) → pilih tujuan */
const goSteps = (dest: Dest, why: string): StepDef[] => [
  {
    nav: dest,
    view: (s) => {
      if (s.location !== 'farm' && s.location !== dest)
        return {
          title: `Menuju ${DEST_NAME[dest]}`,
          text: `${why} Naik motor di parkiran, lalu pilih “${DEST_NAME[dest]}” — bisa langsung tanpa pulang dulu.`,
          targets: actionIf(s, 'ride_home'),
          label: 'Naik motor!',
          world: motorWorld(s.location),
        };
      return {
        title: `Menuju ${DEST_NAME[dest]}`,
        text: `${why} Jalan ke motor di luar gerbang kebun, lalu tekan Naik Motor.`,
        targets: actionIf(s, 'ride_motor'),
        label: 'Naik motor!',
        world: motorWorld('farm'),
      };
    },
    done: (s) => s.location === dest || s.modals.fastTravel || (s.traveling && s.travelTo === dest),
  },
  {
    modal: 'fastTravel',
    view: () => ({ title: 'Pilih tujuan', text: `Ketuk “${DEST_NAME[dest]}”.`, targets: [`travel-${dest}`], label: 'Pilih ini!' }),
    done: (s) => s.location === dest || (s.traveling && s.travelTo === dest),
  },
];

const walkWorkshop = (): StepDef => ({
  need: 'town',
  view: (s) => ({
    title: 'Masuk ke Bengkel',
    text: 'Bengkel & Pelatihan Tani ada di deretan toko, kedua dari kiri. Dekati lalu tekan tombol aksi.',
    targets: actionIf(s, 'upgrade_shop'),
    label: 'Masuk Bengkel!',
    world: WORKSHOP_WORLD,
  }),
  done: (s) => s.modals.upgradeShop,
});

const talkPakTani = (): StepDef => ({
  need: 'district',
  view: (s) => ({
    title: 'Bicara dengan Pak Tani',
    text: 'Pak Tani menunggu di depan Balai Tani. Dekati lalu tekan tombol Bicara.',
    targets: actionIf(s, 'talk_paktani'),
    label: 'Bicara!',
    world: PAKTANI_WORLD,
  }),
  done: (s) => s.modals.hireWorker,
});

/** langkah di dalam Balai Tani: ketuk tab dulu, lalu sorot bagian yang dijelaskan */
const balaiStep = (
  tab: UiTabs['balai'],
  target: string[],
  title: string,
  text: string,
  primary: ViewPart['primary'] = MENGERTI,
  done?: StepDef['done'],
): StepDef => ({
  need: 'district',
  modal: 'hireWorker',
  view: (s) =>
    s.uiTabs.balai !== tab
      ? { title, text: `Ketuk tab “${BALAI_TAB_NAME[tab]}”.`, targets: [`balai-tab-${tab}`], label: 'Ketuk tab ini!', primary: null }
      : { title, text, targets: target, label: '', primary },
  done,
});

const shopStep = (tab: UiTabs['shop'], target: string, title: string, text: string): StepDef => ({
  need: 'town',
  modal: 'upgradeShop',
  view: (s) =>
    s.uiTabs.shop !== tab
      ? { title, text: `Ketuk tab “${tab === 'char' ? 'Upgrade Karakter' : 'Upgrade Bangunan'}”.`, targets: [`shop-tab-${tab}`], label: 'Ketuk tab ini!', primary: null }
      : { title, text, targets: [target], label: '', primary: MENGERTI },
});

/** panduan lanjutan di kebun: bila sedang di peta lain → arahkan naik motor & pilih "Kebun" */
const homeFirst = (s: S, what: string): ViewPart | null =>
  s.location === 'farm'
    ? null
    : {
        title: 'Pulang ke kebun',
        text: `Naik motor di parkiran, lalu pilih “Kebun” untuk ${what}.`,
        targets: actionIf(s, 'ride_home'),
        label: 'Naik motor!',
        world: motorWorld(s.location),
      };

const guideMail = (id: GuideId) => (s: S): MailItem | null => {
  const m = GUIDES[id].mail;
  if (!m || !m.title) return null;
  return { id: m.id, kind: 'info', guide: id, title: m.title, body: m.body, day: s.progress.dayCount, read: false, createdAt: Date.now() };
};

// ---------------------------------------------------------------------------
// DEFINISI PANDUAN
// ---------------------------------------------------------------------------
const DEFS: Record<GuideId, GuideDef> = {
  // ---------------- Tier 1: Mini-Tutorial ----------------
  guide_char_upgrade: {
    trigger: (s) => s.progress.level >= 2,
    used: (s) => Object.values(s.progress.upgrades).some((lv) => lv > 1),
    finish: (s, g) => upgradeSum(s) > g.snap.up,
    mailId: () => 'mail_guide_char_upgrade',
    makeMail: guideMail('guide_char_upgrade'),
    steps: [
      mailStep(),
      ...goSteps('town', 'Bengkel & Pelatihan Tani ada di Distrik Pasar Kota.'),
      walkWorkshop(),
      shopStep(
        'char',
        'upgrade-char-list',
        'Upgrade Karakter',
        'Di sini kamu bisa tingkatkan lari lebih cepat, tanam & siram lebih singkat, serta tangki air lebih besar!',
      ),
    ],
  },
  guide_building_upgrade: {
    trigger: (s) => s.progress.level >= 4,
    used: (s) => s.farm.houseTier > 1 || s.farm.kioskTier > 1,
    finish: (s, g) => s.farm.houseTier + s.farm.kioskTier > g.snap.tiers,
    mailId: () => 'mail_guide_building_upgrade',
    makeMail: guideMail('guide_building_upgrade'),
    steps: [
      mailStep(),
      ...goSteps('town', 'Renovasi bangunan ada di Bengkel Distrik Pasar Kota.'),
      walkWorkshop(),
      shopStep(
        'building',
        'building-list',
        'Upgrade Rumah & Kios',
        'Rumah: tampilan megah, Keranjang lebih besar & bonus EXP bangun tidur. Kios: slot antrean hingga 5 & bonus harga jual permanen +10% / +25%!',
      ),
    ],
  },
  guide_pet: {
    trigger: (s) => s.progress.level >= PET_UNLOCK_LEVEL,
    used: (s) => s.progress.pet !== null,
    finish: (s) => s.progress.pet !== null,
    mailId: () => 'mail_guide_pet',
    makeMail: guideMail('guide_pet'),
    replayAlt: (s) => (s.progress.pet ? 'guide_pet_followup' : null),
    steps: [
      mailStep(),
      ...goSteps('district', 'Adopsi hewan ada di Balai Tani.'),
      talkPakTani(),
      balaiStep(
        'pets',
        ['pet-adopt'],
        'Adopsi Sahabat Kebun',
        'Pilih Kucing Oren atau Anjing Shiba Tropis, beri nama, lalu tekan Adopsi. Ia akan menemanimu di kebun!',
      ),
    ],
  },
  guide_pet_followup: {
    trigger: (s) => s.progress.pet !== null && s.progress.pet.lastPetDay !== s.progress.dayCount,
    canStart: (s) => atFarm(s) && petRuntime.active,
    steps: [
      {
        farmFollow: true,
        view: (s) =>
          homeFirst(s, 'mengelus hewanmu') ?? {
            title: `Elus ${s.progress.pet?.name ?? 'hewanmu'}`,
            text: 'Dekati & tekan Elus sekali sehari untuk dapat +EXP dan buff lari +10%!',
            emoji: '❤️',
            targets: actionIf(s, 'pet'),
            label: 'Elus!',
            world: { x: 0, y: 1.25, z: 0, pet: true },
            primary: MENGERTI,
          },
        done: (s, g) => !g.replay && !!s.progress.pet && s.progress.pet.lastPetDay === s.progress.dayCount,
      },
    ],
  },
  guide_fertilizer_golden: {
    trigger: (s) => s.progress.level >= DISTRICT_OPEN_LEVEL && ((s.location === 'district' && s.modals.hireWorker) || !!s.progress.seenFeatureGuides.guide_pet),
    finish: (s, g) => fertStock(s) > g.snap.fert,
    replayAlt: (s) => (fertStock(s) > 0 ? 'guide_fertilizer_followup' : null),
    steps: [
      {
        view: () => ({
          title: 'Toko Pupuk Sudah Buka!',
          emoji: '✨',
          text: 'Pupuk Subur mempercepat tumbuh; Pupuk Emas memberi peluang 45% Panen Emas bernilai 2,5× harga. Mau kuantar ke Balai Tani?',
          primary: { kind: 'next', text: 'Antar Aku' },
        }),
        done: (s) => s.location === 'district',
      },
      ...goSteps('district', 'Toko Pupuk ada di Balai Tani.'),
      talkPakTani(),
      balaiStep(
        'fert',
        ['fert-cards'],
        'Toko Pupuk',
        'Pupuk Subur: tumbuh lebih cepat. Pupuk Emas: peluang 45% Panen Emas bernilai 2,5× harga!',
      ),
    ],
  },
  guide_fertilizer_followup: {
    trigger: (s) => fertStock(s) > 0,
    canStart: (s) => atFarm(s),
    finish: (s, g) => !g.replay && fertStock(s) < g.snap.fert,
    steps: [
      {
        farmFollow: true,
        view: (s) =>
          homeFirst(s, 'menabur pupuk') ?? {
            title: 'Tabur Pupuk',
            emoji: '🌱',
            text: 'Dekati tanaman yang sedang tumbuh, lalu tekan tombol Pupuk ini untuk menaburkannya.',
            targets: ['fert-btn'],
            label: 'Tabur pupuk!',
            primary: MENGERTI,
          },
      },
    ],
  },
  guide_chicken_coop: {
    trigger: (s) => s.progress.level >= 4,
    used: (s) => s.farm.coopBuilt,
    finish: (s) => s.farm.coopBuilt,
    mailId: () => 'mail_guide_chicken_coop',
    makeMail: guideMail('guide_chicken_coop'),
    replayAlt: (s) => (s.farm.coopBuilt ? 'guide_chicken_coop_followup' : null),
    steps: [
      mailStep(),
      ...goSteps('district', 'Kandang Ayam dijual di Balai Tani.'),
      talkPakTani(),
      balaiStep('pets', ['coop-card'], 'Kandang Ayam', 'Beli Kandang Ayam (500 Koin): berdiri otomatis di samping rumah & ayam bertelur tiap pagi!'),
    ],
  },
  guide_chicken_coop_followup: {
    trigger: (s) => s.farm.coopBuilt,
    canStart: (s) => atFarm(s),
    finish: (s, g) => !g.replay && s.progress.stats.harvested.telur > g.snap.eggs,
    steps: [
      {
        farmFollow: true,
        view: (s) =>
          homeFirst(s, 'mengambil telur') ?? {
            title: 'Ambil Telur',
            emoji: '🥚',
            text:
              s.progress.coop.eggs > 0
                ? 'Setiap pagi ayam bertelur! Tekan Ambil Telur lalu jual di Kios untuk tambahan koin!'
                : 'Setiap pagi ayam bertelur! Datang ke kandang, tekan Ambil Telur lalu jual di Kios untuk tambahan koin!',
            targets: actionIf(s, 'eggs'),
            label: 'Ambil Telur!',
            world: COOP_WORLD,
            primary: MENGERTI,
          },
      },
    ],
  },
  guide_workers_lv5: {
    trigger: (s) => s.progress.level >= DISTRICT_UNLOCK_LEVEL,
    used: (s) => hiredCount(s) > 0,
    finish: (s, g) => hiredCount(s) > g.snap.hired,
    mailId: () => 'mail_invite_district',
    makeMail: (s) => makeInviteMail(s.progress.dayCount),
    replayAlt: (s) => (hiredCount(s) > 0 ? 'guide_workers_followup' : null),
    steps: [
      mailStep(),
      ...goSteps('district', 'Pekerja permanen direkrut di Balai Tani.'),
      talkPakTani(),
      balaiStep(
        'hire',
        ['hire-grid'],
        'Rekrut Pekerja',
        'Budi menanam, Siti menyiram & Joko menjaga kios. Sekali bayar, bekerja selamanya — tekan Rekrut!',
      ),
    ],
  },
  guide_workers_followup: {
    trigger: (s) => hiredCount(s) > 0,
    canStart: (s) => atFarm(s),
    steps: [
      {
        farmFollow: true,
        view: (s) =>
          homeFirst(s, 'mengatur pekerja') ?? {
            title: 'Kelola Pekerja',
            emoji: '🧰',
            text: 'Buka panel Kelola Pekerja untuk mengatur Aktif/Istirahat & prioritas benih Budi.',
            targets: ['workers-btn'],
            label: 'Kelola Pekerja',
            primary: MENGERTI,
          },
        done: (s) => s.modals.workers,
      },
      {
        modal: 'workers',
        view: (s) => ({
          title: 'Kelola Pekerja',
          text: s.progress.workers.planter.hired
            ? 'Pilih benih yang ditanam Budi (atau Otomatis), dan ketuk Aktif/Istirahat untuk tiap pekerja.'
            : 'Ketuk Aktif/Istirahat untuk tiap pekerja. Rekrut Budi untuk mengatur prioritas benih.',
          targets: ['workers-seedpref', 'workers-panel'],
          label: '',
          primary: MENGERTI,
        }),
      },
    ],
  },
  guide_harvester_and_speed_lv7: {
    trigger: (s) => s.progress.level >= HARVESTER_UNLOCK_LEVEL,
    used: (s) => s.progress.workers.harvester.hired || Object.values(s.progress.workers).some((w) => w.speedLevel > 1),
    finish: (s, g) => speedSum(s) > g.snap.speed,
    mailId: () => 'mail_invite_harvester',
    makeMail: (s) => makeHarvesterMail(s.progress.dayCount),
    steps: [
      mailStep(),
      ...goSteps('district', 'Rina & Latih Pekerja ada di Balai Tani.'),
      talkPakTani(),
      balaiStep(
        'hire',
        ['hire-harvester'],
        'Rina si Pemanen',
        'Rina memanen tanaman matang otomatis ke keranjangmu (950 Koin, sekali bayar).',
        LANJUT,
        (s, g) => s.progress.workers.harvester.hired && hiredCount(s) > g.snap.hired,
      ),
      balaiStep('train', ['train-list'], 'Latih Kecepatan', 'Latih pekerja ke Lv. 2 (+35%) dan Lv. 3 (+75%) agar semua pekerjaan lebih cepat!'),
    ],
  },
  // ---------------- Tier 2: Quick Highlight ----------------
  highlight_online_visit: {
    trigger: (s) => s.progress.level >= 2 || s.modals.visit,
    canStart: (s) => atFarm(s),
    steps: [
      {
        farmFollow: true,
        view: (s) =>
          homeFirst(s, 'membuka menu Kunjungi') ?? {
            title: 'Kunjungi Kebun Online',
            emoji: '🌐',
            text: 'Bagikan kode kebunmu atau kunjungi kebun teman secara online! Bantu siram & beri ❤️ Like untuk masuk ke Kotak Surat mereka.',
            targets: ['mode-visit'],
            label: 'Kunjungi',
            primary: MENGERTI,
          },
        done: (s) => s.modals.visit,
      },
      {
        modal: 'visit',
        view: () => {
          const on = onlineConfigured();
          return {
            title: on ? 'Kode Kebunmu' : 'Kunjungi Kebun',
            text: on
              ? 'Ini kode pendek TA-XXXX milikmu. Bagikan ke teman agar mereka bisa mampir, menyiram & memberi ❤️ Like!'
              : 'Server online belum aktif di versi ini — kunjungi Kebun Contoh dulu, bantu siram & beri ❤️ Like!',
            targets: on ? ['my-farm-code'] : ['visit-tab-npc'],
            label: '',
            primary: MENGERTI,
          };
        },
      },
    ],
  },
  // v1.15 — Mini-tutorial Perluas Lahan (pindah ke Mode Dekor → tab Kebun & Air)
  guide_expand_land: {
    // tutorial utama selesai & syarat perluasan pertama terpenuhi (kode: hanya koin) — atau mulai Hari ke-2
    trigger: (s) =>
      atFarm(s) && s.farm.fenceLevel === 1 && (s.progress.coins >= (FENCE_LEVELS[1].upgradeCost ?? Infinity) || s.progress.dayCount >= 2),
    used: (s) => s.farm.fenceLevel > 1,
    canStart: (s) => atFarm(s),
    decorOk: true,
    finish: (s, g) => s.expandConfirm || s.farm.fenceLevel > (g.snap.fence ?? 1),
    replayAlt: () => null,
    steps: [
      {
        view: (s) =>
          s.location !== 'farm'
            ? null
            : {
                title: 'Perluas Lahan',
                emoji: '🌳',
                text: 'Ingin kebun lebih luas? Buka Mode Dekor untuk memperluas batas pagar kebunmu!',
                targets: ['hud-decor-btn'],
                label: 'Mode Dekor',
                primary: null,
              },
        done: (s) => s.mode === 'decor',
      },
      {
        decor: true,
        view: (s) =>
          s.decor.tab !== 'garden'
            ? { title: 'Perluas Lahan', text: 'Buka tab Kebun & Air dulu.', targets: ['decor-tab-farm'], label: 'Kebun & Air', primary: null }
            : {
                title: 'Perluas Lahan',
                text: 'Ketuk Perluas Lahan di sini untuk melebarkan area kebunmu. Aman dari salah pencet saat berkebun!',
                targets: ['decor-expand-land'],
                label: 'Perluas Lahan',
                primary: MENGERTI,
                showSkip: true,
              },
      },
    ],
  },
  // v1.15 — sorotan Petak Tanah & Sprinkler Otomatis di Mode Dekor
  highlight_decor_farm_tools: {
    trigger: (s) => atFarm(s) && (s.mode === 'decor' || s.progress.dayCount >= 2),
    used: (s) => s.farm.gridObjects.some((o) => o.type === 'sprinkler'),
    canStart: (s) => atFarm(s),
    decorOk: true,
    steps: [
      {
        view: (s) =>
          s.location !== 'farm'
            ? null
            : {
                title: 'Petak Tanah & Sprinkler',
                emoji: '🚿',
                text: 'Tahukah kamu? Di Mode Dekor kamu bisa menambah Petak Tanah baru dan memasang Sprinkler Otomatis!',
                targets: ['hud-decor-btn'],
                label: 'Mode Dekor',
                primary: MENGERTI,
                showSkip: true,
              },
        done: (s) => s.mode === 'decor',
      },
      {
        decor: true,
        view: (s) =>
          s.decor.tab !== 'garden'
            ? { title: 'Petak Tanah & Sprinkler', text: 'Buka tab Kebun & Air.', targets: ['decor-tab-farm'], label: 'Kebun & Air', primary: MENGERTI, showSkip: true }
            : {
                title: 'Petak Tanah & Sprinkler',
                emoji: '🚿',
                text: 'Pilih Petak Tanah untuk menambah tempat menanam, dan pasang Sprinkler Otomatis agar 8 petak di sekitarnya tersiram otomatis!',
                targets: ['decor-item-plot'],
                extra: ['decor-item-sprinkler'],
                label: 'Petak Tanah',
                primary: MENGERTI,
                showSkip: true,
              },
      },
    ],
  },
  // v1.14 — tombol BUKA/TUTUP kios di jam Top Bar (diperkenalkan di Tutorial Utama; di sini hanya putar ulang)
  highlight_kiosk_toggle: {
    trigger: () => false,
    steps: [
      {
        view: (s) => ({
          title: 'Tombol Buka / Tutup Kios',
          emoji: '🏪',
          text:
            s.location === 'farm'
              ? 'Ketuk BUKA / TUTUP di jam ini kapan saja (06:00–19:00) untuk membuka atau menutup kios. Tutup lebih awal kalau ingin langsung tidur & menyudahi hari!'
              : 'Tombol BUKA / TUTUP di jam ini membuka atau menutup kios kebunmu (06:00–19:00). Pakai saat kamu berada di kebun.',
          targets: ['hud-kiosk-toggle'],
          label: 'Buka / Tutup',
          primary: MENGERTI,
        }),
      },
    ],
  },
  // v1.18 — Mode Etalase Kios: dipicu saat etalase pertama kali dibuka (setelah tutorial utama)
  highlight_kiosk_counter: {
    // v1.23: menunggu Panduan Kios 3 langkah (di dalam etalase) selesai / dilewati — tidak menumpuk
    trigger: (s) => atFarm(s) && s.modals.kioskCounter && s.progress.flags.hasSeenKioskCounterTutorial,
    canStart: (s) => atFarm(s),
    steps: [
      {
        // "Lihat Petunjuk" dari Panduan Fitur saat etalase belum terbuka → arahkan ke Kios
        view: (s) =>
          s.location !== 'farm'
            ? null
            : {
                title: 'Mode Etalase Kios',
                emoji: '🧺',
                text: 'Dekati Kios di luar gerbang, lalu tekan Jaga Kios untuk membuka Mode Etalase.',
                targets: actionIf(s, 'kiosk_counter'),
                world: actionIf(s, 'kiosk_counter').length > 0 ? null : KIOSK_WORLD,
                label: 'Jaga Kios',
                primary: null,
              },
        done: (s) => s.modals.kioskCounter,
      },
      {
        modal: 'kioskCounter',
        view: () => ({
          title: 'Tiket Pesanan',
          emoji: '🎫',
          text: 'Tiket menggantung di kanopi. #1 menunggu di seberang meja — ketuk tiket lain untuk ganti. Bar = kesabaran.',
          targets: ['counter-tickets'],
          label: '',
          primary: LANJUT,
        }),
      },
      {
        modal: 'kioskCounter',
        view: () => ({
          title: 'Kantong Plastik & Bungkus',
          emoji: '🛍️',
          text: 'Ambil Kantong Plastik, ketuk keranjang yang dipesan, lalu tekan BUNGKUS begitu isinya pas!',
          targets: ['counter-bag-btn'],
          extra: ['counter-serve'],
          label: '',
          primary: LANJUT,
        }),
      },
      {
        modal: 'kioskCounter',
        view: (s) => {
          const joko = s.progress.workers.seller.hired && s.progress.workers.seller.active;
          return {
            title: 'Kios Ikut Tier',
            emoji: '🏪',
            text:
              'Tier Kios: Kayu 3 tiket → Buah Lebar 4 (+10%) → Pasar Mini Tropis 5 (+25%). ' + (joko ? 'Joko aktif ikut membungkus!' : 'Joko (Lv. 5) bisa bantu bungkus!'),
            targets: ['counter-tier'],
            extra: joko ? ['counter-joko'] : [],
            label: '',
            primary: MENGERTI,
          };
        },
      },
    ],
  },
  highlight_almanac_achievements: {
    trigger: (s) => s.progress.dayCount >= 2 || achievementsClaimable(s.progress, s.farm) > 0,
    used: (s) => s.progress.achClaimed.length > 0,
    steps: [
      {
        view: () => ({
          title: 'Buku Panen & Pencapaian',
          emoji: '🏆',
          text: 'Buka Papan Tugas 📋 — sekarang ada Buku Panen & Pencapaian berhadiah!',
          targets: ['quest-btn'],
          label: 'Buka Tugas',
          primary: MENGERTI,
        }),
        done: (s) => s.modals.quests,
      },
      {
        modal: 'quests',
        view: () => ({
          title: 'Buku Panen & Pencapaian',
          text: 'Lacak rekor panen emasmu di Buku Panen & klaim hadiah koin serta Piala Dekorasi Eksklusif di tab Pencapaian (bisa dipajang di Mode Dekor)!',
          targets: ['quest-tab-book'],
          extra: ['quest-tab-ach'],
          label: '',
          primary: MENGERTI,
        }),
      },
    ],
  },
  highlight_grand_market: {
    trigger: (s) => isMarketDay(s.progress.dayCount),
    transient: true,
    used: (s) => s.progress.stats.marketDaySales > 0,
    mailId: (s) => `mail_market_${s.progress.dayCount}`,
    makeMail: (s) => makeMarketDayMail(s.progress.dayCount),
    mailLabel: '🎪 Surat Hari Pasar Raya! Ketuk untuk baca',
    steps: [
      mailStep(),
      {
        view: (s) => ({
          title: 'Hari Pasar Raya!',
          emoji: '🎪',
          text: isMarketDay(s.progress.dayCount)
            ? 'Hari Pasar Raya hadir tiap 7 hari! Pelanggan lebih ramai & semua harga jual +25% hari ini!'
            : 'Hari Pasar Raya hadir tiap 7 hari! Pelanggan lebih ramai & semua harga jual +25% — lencananya muncul di Top Bar.',
          targets: ['market-badge'],
          label: 'Pasar Raya',
          primary: MENGERTI,
          banner: true,
        }),
      },
    ],
  },
  highlight_bulk_clear: {
    trigger: (s) =>
      // pertama kali memperluas pagar (level awal = 1) ATAU mendekati pohon/batu di dalam pagar setelah Hari ke-2
      atFarm(s) && obstacleCells(s).length > 0 && (s.farm.fenceLevel > 1 || (s.progress.dayCount >= 2 && (s.interaction?.kind === 'clear' || s.modals.bulkClear))),
    transient: true,
    canStart: (s) => atFarm(s),
    steps: [
      {
        view: (s) => {
          const near = s.interaction?.kind === 'clear';
          return {
            title: 'Bersihkan Lahan Massal',
            emoji: '🪓',
            text: near
              ? 'Malas bersihkan satu per satu? Ketuk tombol ini: bersihkan 1–2 baris atau seluruh lahan sekaligus dengan diskon borongan hingga 35%!'
              : 'Malas bersihkan satu per satu? Dekati pohon/batu di dalam pagar — kamu bisa bersihkan 1–2 baris atau seluruh lahan sekaligus dengan diskon hingga 35%!',
            targets: near ? ['action'] : [],
            label: near ? 'Bersihkan!' : '',
            world: near ? null : nearestObstacle(s),
            primary: MENGERTI,
          };
        },
        done: (s) => s.modals.bulkClear,
      },
      {
        modal: 'bulkClear',
        view: () => ({
          title: 'Paket Borongan',
          text: 'Pilih 3×3, 1–2 baris, atau seluruh lahan. Makin banyak makin hemat — diskon hingga 35%!',
          targets: ['bulk-grid'],
          label: '',
          primary: MENGERTI,
        }),
      },
    ],
  },
  highlight_vip_customer: {
    trigger: (s) => atFarm(s) && s.progress.dayCount >= VIP_START_DAY && vipWaiting(s) !== null,
    transient: true,
    liveBanner: true,
    canStart: (s) => atFarm(s),
    used: (s) => s.progress.stats.vipServed > 0,
    steps: [
      {
        view: (s) => {
          const v = vipWaiting(s);
          const slot = v ? QUEUE_SLOTS[v.slot] : null;
          return {
            title: 'Pelanggan VIP datang!',
            emoji: '⭐',
            text: 'Layani pesanan campurannya untuk bayaran 1,8× lipat & bonus EXP!',
            world: slot ? { x: slot.x, y: 3.3, z: slot.z } : null,
            banner: true,
            primary: MENGERTI,
          };
        },
        done: (s, g) => g.snap.vip === 1 && vipWaiting(s) === null,
      },
    ],
  },
  highlight_first_golden_crop: {
    // v1.12 stale guard: hanya relevan selama ada Tanaman Emas matang di kebun ATAU hasil emas di keranjang
    trigger: (s) => goldenStock(s) > 0 || (atFarm(s) && goldenCell(s) >= 0),
    transient: true,
    liveBanner: true,
    canStart: (s) => atFarm(s),
    steps: [
      {
        view: (s) => {
          const c = atFarm(s) ? goldenCell(s) : -1;
          return {
            title: 'Panen Emas!',
            emoji: '✨',
            text:
              goldenStock(s) > 0
                ? 'Selamat! Kamu mendapat Panen Emas! Hasil panen berkilau ini bernilai 2,5× lipat saat dijual di Kios.'
                : 'Tanaman Emas muncul di kebunmu! Panen hasil berkilau ini — nilainya 2,5× lipat saat dijual di Kios.',
            targets: ['basket-pill'],
            label: '',
            world: c >= 0 ? { x: cellX(c) + 0.5, y: 1.4, z: cellZ(c) + 0.5 } : null,
            banner: true,
            primary: MENGERTI,
          };
        },
      },
    ],
  },
  highlight_friend_visit_mail: {
    trigger: (s) => s.progress.mail.some((m) => m.kind === 'visit' && !m.read),
    transient: true,
    used: (s) => s.progress.mail.some((m) => m.kind === 'visit' && m.read),
    mailId: (s) => s.progress.mail.find((m) => m.kind === 'visit' && !m.read)?.id ?? null,
    mailLabel: '💌 Surat Kunjungan Teman! Ketuk untuk baca',
    steps: [mailStep()],
  },
};

// ---------------------------------------------------------------------------
// Mesin langkah
// ---------------------------------------------------------------------------
const OTHER_MODALS: ModalId[] = [
  'featureGuides',
  'settings',
  'howToPlay',
  'pause',
  'visit',
  'newGame',
  'seedPicker',
  'inventory',
  'research',
  'seedShop',
  'upgradeShop',
  'mail',
  'quests',
  'bulkClear',
  'fastTravel',
  'hireWorker',
  'workers',
  // v1.18 — Mode Etalase Kios (panduan lain menunggu; langkah panduan etalase boleh di dalamnya)
  'kioskCounter',
];

/** penghalang keras: panduan apa pun disembunyikan (antrean & langkah tetap berjalan).
 *  v1.15: `decorOk` → Mode Dekor bukan penghalang (panduan Perluas Lahan / Petak Tanah & Sprinkler).
 *  v1.17: banner pengingat Lewati Semua ikut menahan (tidak menumpuk), antrean tetap utuh. */
const hardHidden = (s: S, decorOk = false): boolean =>
  s.screen !== 'PLAYING' ||
  s.tutorial.active ||
  // v1.17: banner pengingat 8 detik (Lewati Semua) dibaca dulu → antrean menunggu, lalu lanjut otomatis
  s.reminder !== null ||
  (s.mode !== 'play' && !(decorOk && s.mode === 'decor')) ||
  s.traveling ||
  s.travelOverlay ||
  s.sleeping ||
  s.recap !== null ||
  s.levelUps.length > 0 ||
  s.workerTut !== 'off';
/** kondisi global: panduan disembunyikan — banner momen live (Panen Emas, VIP) tetap boleh saat geser-tanam */
const globallyHidden = (s: S, liveBanner = false, decorOk = false): boolean => hardHidden(s, decorOk) || (!liveBanner && s.plantGesture !== null);

const modalBlocks = (s: S, allowed?: ModalId): boolean => OTHER_MODALS.some((id) => id !== allowed && s.modals[id]);

/** Telusuri langkah: maju bila selesai, mundur bila keluar modal / pindah lokasi */
const resolveStep = (def: GuideDef, s: S, g: G): number => {
  let step = g.step;
  for (let i = 0; i < 10; i++) {
    if (step >= def.steps.length) return step;
    const st = def.steps[step];
    const cur = step === g.step ? g : { ...g, step };
    if (st.done?.(s, cur)) {
      step += 1;
      continue;
    }
    if (!s.traveling && st.need && s.location !== st.need) {
      const nav = def.steps.findIndex((x) => x.nav === st.need);
      if (nav >= 0 && nav < step) {
        step = nav;
        continue;
      }
    }
    // v1.15: langkah Mode Dekor tetapi pemain sudah keluar Mode Dekor → kembali ke langkah "buka Mode Dekor"
    if (st.decor && s.mode !== 'decor') {
      let k = step - 1;
      while (k >= 0 && def.steps[k].decor) k -= 1;
      if (k >= 0) {
        step = k;
        continue;
      }
    }
    if (!s.traveling && st.modal && !st.mail && !s.modals[st.modal]) {
      let k = step - 1;
      while (k >= 0 && def.steps[k].modal && !def.steps[k].mail) k -= 1;
      if (k >= 0 && !def.steps[k].mail) {
        step = k;
        continue;
      }
    }
    return step;
  }
  return step;
};

const firstStep = (def: GuideDef, s: S, replay: boolean, mailId: string | null): number => {
  if (!def.steps[0]?.mail) return 0;
  if (replay || !mailId) return 1;
  const m = s.progress.mail.find((x) => x.id === mailId);
  return m && m.read ? 1 : 0;
};

const buildView = (s: S, g: G): GuideView | null => {
  const def = DEFS[g.id];
  const st = def.steps[g.step];
  if (!st || globallyHidden(s, !!def.liveBanner, !!def.decorOk)) return null;
  if (modalBlocks(s, st.modal ?? (st.farmFollow ? 'fastTravel' : undefined))) return null;
  let part = st.view(s, g);
  // lanjutan di kebun & menu motor terbuka: dari peta lain tunjuk "Kebun"; di kebun sendiri sembunyikan
  if (st.farmFollow && s.modals.fastTravel) {
    part = s.location === 'farm' ? null : { title: 'Pulang ke kebun', text: 'Pilih “Kebun” untuk kembali.', targets: ['travel-farm'], label: 'Pilih Kebun!' };
  }
  if (!part) return null;
  const meta = GUIDES[g.id];
  const tutorial = meta.kind === 'tutorial';
  const inModal = (!!st.modal && !!s.modals[st.modal]) || (!!st.farmFollow && s.modals.fastTravel);
  const counted = def.steps.filter((x) => !x.mail).length;
  const no = st.mail ? 0 : def.steps.slice(0, g.step + 1).filter((x) => !x.mail).length;
  const v: Omit<GuideView, 'key'> = {
    guideId: g.id,
    emoji: part.emoji ?? meta.emoji,
    title: part.title,
    text: part.text,
    targets: part.targets ?? [],
    extra: part.extra ?? [],
    label: part.label ?? '',
    world: part.world ?? null,
    primary: part.primary === undefined ? null : part.primary,
    card: part.card ?? true,
    banner: part.banner ?? false,
    dim: part.dim ?? false,
    showSkip: part.showSkip ?? false,
    inModal,
    stepNo: no,
    stepCount: counted,
    tutorial,
  };
  const w = v.world;
  const key = [
    g.id,
    g.step,
    v.title,
    v.text,
    v.targets.join(','),
    v.extra.join(','),
    v.label,
    v.primary ? `${v.primary.kind}:${v.primary.text}` : '-',
    v.card ? 1 : 0,
    v.banner ? 1 : 0,
    v.dim ? 1 : 0,
    v.showSkip ? 1 : 0,
    inModal ? 1 : 0,
    w ? (w.pet ? 'pet' : `${w.x.toFixed(1)},${w.z.toFixed(1)}`) : '-',
  ].join('|');
  return { ...v, key };
};

// ---------------------------------------------------------------------------
// Runtime & langganan (React membaca lewat useSyncExternalStore; 3D lewat guideRuntime)
// ---------------------------------------------------------------------------
/** Target panah 3D panduan fitur (dibaca TutorialArrow3D tiap frame — tanpa React) */
export const guideRuntime = { has: false, x: 0, y: 0, z: 0, pet: false };

let currentView: GuideView | null = null;
let worldOn = false;
const listeners = new Set<() => void>();
const publish = (v: GuideView | null) => {
  const w = v?.world ?? null;
  guideRuntime.has = !!w;
  if (w) {
    guideRuntime.pet = !!w.pet;
    guideRuntime.x = w.pet ? petRuntime.x : w.x;
    guideRuntime.y = w.y;
    guideRuntime.z = w.pet ? petRuntime.z : w.z;
  } else guideRuntime.pet = false;
  const changed = (currentView?.key ?? '') !== (v?.key ?? '') || worldOn !== !!w;
  if (!changed) return;
  currentView = v;
  worldOn = !!w;
  listeners.forEach((l) => l());
};
const subscribeView = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useGuideView = (): GuideView | null => useSyncExternalStore(subscribeView, () => currentView, () => null);
/** dipakai panah 3D: true selama langkah aktif menunjuk objek di dunia */
export const useGuideWorldActive = (): boolean => useSyncExternalStore(subscribeView, () => worldOn, () => false);

// ---------------------------------------------------------------------------
// Aksi
// ---------------------------------------------------------------------------
const get = () => useGameStore.getState();
const set = (p: Partial<GameStore>) => useGameStore.setState(p);

// v1.12 — antrean prioritas & pemrosesan cepat
//  • urgent (momen live di layar) selalu di DEPAN antrean dan boleh menyela panduan normal yang sedang
//    berjalan (panduan normal disimpan lalu dilanjutkan tepat di langkah yang sama setelahnya).
//  • antrean diproses ±300–500 ms setelah penghalang selesai (modal ditutup, motor tiba, tutorial selesai).
export type GuidePriority = 'urgent' | 'normal';
const URGENT_ORDER: GuideId[] = [
  'highlight_first_golden_crop',
  'highlight_vip_customer',
  'highlight_grand_market',
  'highlight_bulk_clear',
  'guide_pet_followup',
  'guide_chicken_coop_followup',
  'guide_fertilizer_followup',
];
export const guidePriority = (id: GuideId): GuidePriority => (URGENT_ORDER.includes(id) ? 'urgent' : 'normal');

const TICK_MS = 200;
/** jeda sebelum panduan NORMAL berikutnya (panduan level/surat tetap tidak beruntun) */
const GAP_MS = 2000;
/** jeda sebelum momen URGENT (Panen Emas, VIP, …) — hampir seketika */
const URGENT_GAP_MS = 350;
/** jeda melanjutkan panduan normal yang tadi disela */
const RESUME_GAP_MS = 700;
const LOAD_GAP_MS = 1500;
/** penghalang (modal, motor, tidur, tutorial…) harus sudah selesai selama ini → total respons ±300–500 ms */
const CLEAR_GAP_MS = 300;
let lastEndAt = 0;
let playingSince = 0;
let clearSince = 0;
let saveTimer = 0;
/** panduan normal yang disela momen urgent → dilanjutkan di langkah yang sama */
const suspended = new Map<GuideId, G>();

const sortQueue = (ids: GuideId[]): GuideId[] => {
  const set_ = new Set(ids);
  const urgent = URGENT_ORDER.filter((id) => set_.has(id));
  const resumed = GUIDE_ORDER.filter((id) => set_.has(id) && !URGENT_ORDER.includes(id) && suspended.has(id));
  const normal = GUIDE_ORDER.filter((id) => set_.has(id) && !URGENT_ORDER.includes(id) && !suspended.has(id));
  return [...urgent, ...resumed, ...normal];
};
const gapFor = (id: GuideId): number => (guidePriority(id) === 'urgent' ? URGENT_GAP_MS : suspended.has(id) ? RESUME_GAP_MS : GAP_MS);

const queueSave = () => {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const s = get();
    if (s.screen === 'PLAYING') void s.saveNow(true);
  }, 600);
};

const markSeen = (ids: GuideId[]) => {
  if (ids.length === 0) return;
  const s = get();
  const seen = { ...s.progress.seenFeatureGuides };
  ids.forEach((id) => {
    seen[id] = true;
    suspended.delete(id);
  });
  set({ progress: { ...s.progress, seenFeatureGuides: seen }, featureGuideQueue: s.featureGuideQueue.filter((x) => !ids.includes(x)) });
};

/** selesai / dilewati → tandai sudah dilihat & beri jeda sebelum panduan berikutnya */
const endGuide = (id: GuideId) => {
  const s = get();
  const g = s.activeFeatureGuide;
  if (!g || g.id !== id) return;
  suspended.delete(id);
  set({
    activeFeatureGuide: null,
    featureGuideQueue: s.featureGuideQueue.filter((x) => x !== id),
    progress: { ...s.progress, seenFeatureGuides: { ...s.progress.seenFeatureGuides, [id]: true } },
  });
  lastEndAt = Date.now();
  publish(null);
  queueSave();
};

/** toast surat fitur: bila toast lain sedang tampil (HUD hanya 1), tunggu sebentar agar tidak menimpanya */
const deliverMailToast = (text: string, tries = 0) => {
  const s = get();
  if (s.toasts.length > 0 && tries < 5) {
    window.setTimeout(() => deliverMailToast(text, tries + 1), 1200);
    return;
  }
  SoundEngine.play('pop');
  s.pushToast(text, 'success');
};

const activate = (id: GuideId, replay: boolean) => {
  const s = get();
  const def = DEFS[id];
  // lanjutkan panduan normal yang tadi disela momen urgent (langkah, cuplikan & surat dipertahankan)
  const resume = suspended.get(id);
  if (resume && !replay) {
    suspended.delete(id);
    set({ activeFeatureGuide: { ...resume }, featureGuideQueue: s.featureGuideQueue.filter((x) => x !== id) });
    evaluate();
    return;
  }
  suspended.delete(id);
  let mailId = def.mailId?.(s) ?? null;
  let progress = s.progress;
  let delivered = false;
  if (mailId && !replay) {
    const existing = progress.mail.find((m) => m.id === mailId);
    if (!existing) {
      const mk = def.makeMail?.(s) ?? null;
      if (mk) {
        progress = { ...progress, mail: [mk, ...progress.mail.filter((m) => m.id !== mk.id)].slice(0, 20) };
        delivered = true;
      } else mailId = null;
    } else if (existing.guide !== id) {
      progress = { ...progress, mail: progress.mail.map((m) => (m.id === mailId ? { ...m, guide: id } : m)) };
    }
  }
  const g: G = { id, step: firstStep(def, { ...s, progress }, replay, mailId), startedAt: Date.now(), replay, snap: snapOf(s), mailId };
  set({ activeFeatureGuide: g, featureGuideQueue: s.featureGuideQueue.filter((x) => x !== id), progress });
  if (delivered) deliverMailToast(`✉️ Surat fitur baru dari Pak Tani: ${GUIDES[id].mail?.title ?? GUIDES[id].name}`);
  evaluate();
};

/** bisa mulai tampil sekarang? (masih relevan & langkah awalnya tidak terhalang modal lain) */
const startable = (id: GuideId, s: S): boolean => {
  const def = DEFS[id];
  if (globallyHidden(s, !!def.liveBanner, !!def.decorOk)) return false;
  if (def.transient && !def.trigger(s)) return false;
  if (def.canStart && !def.canStart(s)) return false;
  const resume = suspended.get(id);
  if (resume) {
    const k = resolveStep(def, s, resume);
    if (k >= def.steps.length) return true;
    const st = def.steps[k];
    return !modalBlocks(s, st.modal ?? (st.farmFollow ? 'fastTravel' : undefined));
  }
  const mailId = def.mailId?.(s) ?? null;
  const step0 = firstStep(def, s, false, mailId);
  if (def.steps[step0]?.mail) return !modalBlocks(s, 'mail');
  const g: G = { id, step: step0, startedAt: 0, replay: false, snap: snapOf(s), mailId };
  const k = resolveStep(def, s, g);
  if (k >= def.steps.length) return true; // langsung selesai (tandai)
  const st = def.steps[k];
  return !modalBlocks(s, st.modal ?? (st.farmFollow ? 'fastTravel' : undefined)) && st.view(s, { ...g, step: k }) !== null;
};

/** panduan normal sedang di tengah langkah di dalam modal/surat → jangan disela (tunggu modal ditutup) */
const activeBusy = (s: S, g: G): boolean => {
  const st = DEFS[g.id]?.steps[g.step];
  if (!st) return false;
  if (st.mail) return s.modals.mail;
  return !!st.modal && !!s.modals[st.modal];
};

let evaluating = false;
let again = false;
let prevMailOpen = false;

const evaluate = () => {
  if (evaluating) {
    again = true;
    return;
  }
  evaluating = true;
  try {
    for (let n = 0; n < 4; n++) {
      again = false;
      evaluateOnce();
      if (!again) break;
    }
  } finally {
    evaluating = false;
  }
};

const evaluateOnce = () => {
  const s = get();
  const g = s.activeFeatureGuide;
  // Mail-First: kotak surat dibuka saat langkah surat → langsung tampilkan surat fitur tsb.
  const mailOpen = s.modals.mail;
  if (mailOpen && !prevMailOpen && g?.mailId && DEFS[g.id].steps[g.step]?.mail && s.mailOpenId !== g.mailId) {
    prevMailOpen = mailOpen;
    s.readMail(g.mailId);
    again = true;
    return;
  }
  prevMailOpen = mailOpen;
  if (!g) {
    publish(null);
    return;
  }
  const def = DEFS[g.id];
  if (!def) {
    set({ activeFeatureGuide: null });
    publish(null);
    return;
  }
  if (def.finish?.(s, g)) {
    endGuide(g.id);
    return;
  }
  const step = resolveStep(def, s, g);
  if (step >= def.steps.length) {
    endGuide(g.id);
    return;
  }
  if (step !== g.step) {
    const ng = { ...g, step };
    set({ activeFeatureGuide: ng });
    publish(buildView(get(), ng));
    return;
  }
  publish(buildView(s, g));
};

/** tambahkan panduan yang baru terpicu ke antrean prioritas; buang yang sudah dipakai pemain */
const refreshQueue = (s: S) => {
  const seen = s.progress.seenFeatureGuides;
  const active = s.activeFeatureGuide;
  const used: GuideId[] = [];
  let queue = s.featureGuideQueue;
  let changed = false;
  for (const id of GUIDE_ORDER) {
    if (seen[id] || active?.id === id) continue;
    const def = DEFS[id];
    if (!suspended.has(id) && def.used?.(s)) {
      used.push(id);
      continue;
    }
    if (!queue.includes(id) && (suspended.has(id) || def.trigger(s))) {
      queue = [...queue, id];
      changed = true;
    }
  }
  if (used.length > 0) {
    queue = queue.filter((x) => !used.includes(x));
    markSeen(used);
    changed = true;
  }
  const sorted = sortQueue(queue);
  if (changed || sorted.join() !== get().featureGuideQueue.join()) set({ featureGuideQueue: sorted });
};

/** hanya untuk uji otomatis lama di mode dev: antrean tetap terisi tetapi tidak ada panduan yang ditampilkan */
const guidesPausedForTests = (): boolean =>
  import.meta.env.DEV && typeof window !== 'undefined' && (window as unknown as { __TA_GUIDES_OFF?: boolean }).__TA_GUIDES_OFF === true;

/** pilih & tampilkan panduan berikutnya (atau sela panduan normal dengan momen urgent) */
const processQueue = (now: number) => {
  if (guidesPausedForTests()) return;
  const cur = get();
  if (cur.featureGuideQueue.length === 0) {
    clearSince = 0;
    return;
  }
  // penghalang keras (motor, tidur, rekap, naik level, mode lain…) → tunggu; mulai hitung saat selesai
  // (Mode Dekor tidak dihitung di sini: panduan biasa tetap tertahan lewat `startable`, panduan dekor boleh mulai)
  if (hardHidden(cur, true)) {
    clearSince = 0;
    return;
  }
  if (!clearSince) clearSince = now;
  if (now - clearSince < CLEAR_GAP_MS || now - playingSince < LOAD_GAP_MS) return;
  const active = cur.activeFeatureGuide;
  const dropped: GuideId[] = [];
  let pickId: GuideId | null = null;
  for (const id of cur.featureGuideQueue) {
    const def = DEFS[id];
    // stale guard: momen sesaat yang sudah tidak relevan (VIP sudah pulang, emas sudah habis) → keluar antrean
    if (def.transient && !def.trigger(cur)) {
      dropped.push(id);
      continue;
    }
    if (active) {
      // hanya momen urgent yang boleh menyela panduan normal yang sedang berjalan
      if (guidePriority(id) !== 'urgent' || guidePriority(active.id) === 'urgent' || activeBusy(cur, active)) continue;
    } else if (now - lastEndAt < gapFor(id)) continue;
    if (startable(id, cur)) {
      pickId = id;
      break;
    }
  }
  if (dropped.length) set({ featureGuideQueue: get().featureGuideQueue.filter((x) => !dropped.includes(x)) });
  if (!pickId) return;
  if (active) {
    // sela: simpan panduan normal (langkahnya) lalu kembalikan ke antrean untuk dilanjutkan sesudahnya
    suspended.set(active.id, { ...active });
    set({ activeFeatureGuide: null, featureGuideQueue: sortQueue([...get().featureGuideQueue, active.id]) });
    publish(null);
  }
  activate(pickId, false);
};

const tick = () => {
  const s = get();
  const now = Date.now();
  if (s.screen !== 'PLAYING') {
    playingSince = 0;
    clearSince = 0;
    suspended.clear();
    publish(null);
    return;
  }
  if (!playingSince) playingSince = now;
  if (!s.tutorial.active) {
    refreshQueue(s);
    processQueue(now);
  } else clearSince = 0;
  evaluate();
};

/** v1.12 — peristiwa langsung dari store (Panen Emas, VIP tiba, pagar diperluas, adopsi, kandang, pupuk) */
const onEvent = (raw: string) => {
  const s = get();
  if (s.screen !== 'PLAYING' || s.tutorial.active) return;
  const id = raw as GuideId;
  if (!DEFS[id] || s.progress.seenFeatureGuides[id]) return;
  refreshQueue(s);
  processQueue(Date.now());
  evaluate();
};

/** Mulai sutradara panduan (sekali, dari App). Mengembalikan fungsi pembersih. */
export const startFeatureGuideDirector = (): (() => void) => {
  const iv = window.setInterval(tick, TICK_MS);
  const offEvent = onGuideEvent(onEvent);
  let kick = 0;
  const unsub = useGameStore.subscribe((s, prev) => {
    if (s.screen !== prev.screen && s.screen === 'PLAYING') {
      playingSince = Date.now();
      lastEndAt = 0;
      suspended.clear();
    }
    // penghalang keras baru saja selesai (motor tiba, tidur/rekap, naik level, tutorial utama…) →
    // proses antrean tepat CLEAR_GAP_MS kemudian (±300–350 ms), tidak menunggu tick berikutnya
    if (hardHidden(prev) && !hardHidden(s)) {
      clearSince = Date.now();
      window.clearTimeout(kick);
      kick = window.setTimeout(() => {
        const cur = get();
        if (cur.screen === 'PLAYING' && !cur.tutorial.active) {
          refreshQueue(cur);
          processQueue(Date.now());
        }
      }, CLEAR_GAP_MS + 5);
    }
    // modal ditutup → coba langsung (modal bukan penghalang keras, tak perlu jeda)
    if (s.modals !== prev.modals && !Object.values(s.modals).some(Boolean) && Object.values(prev.modals).some(Boolean)) {
      queueMicrotask(() => {
        const cur = get();
        if (cur.screen === 'PLAYING' && !cur.tutorial.active) processQueue(Date.now());
      });
    }
    evaluate();
  });
  return () => {
    window.clearInterval(iv);
    window.clearTimeout(kick);
    offEvent();
    unsub();
  };
};

/** tombol "Lewati" di kartu */
export const skipActiveGuide = () => {
  const g = get().activeFeatureGuide;
  if (!g) return;
  SoundEngine.play('click');
  endGuide(g.id);
};

/** tombol utama kartu ("Mengerti" = selesai, "Lanjut" = langkah berikutnya) */
export const guidePrimary = () => {
  const s = get();
  const g = s.activeFeatureGuide;
  if (!g) return;
  SoundEngine.play('click');
  const v = currentView;
  if (!v?.primary || v.primary.kind === 'finish') {
    endGuide(g.id);
    return;
  }
  const def = DEFS[g.id];
  if (g.step + 1 >= def.steps.length) endGuide(g.id);
  else {
    set({ activeFeatureGuide: { ...g, step: g.step + 1 } });
    evaluate();
  }
};

/** tombol di bawah surat fitur: "Tunjukkan Caranya" / "Siap, Mengerti!" */
export const guideMailAction = (guide: GuideId) => {
  const s = get();
  const g = s.activeFeatureGuide;
  SoundEngine.play('click');
  if (g && g.id === guide) {
    const def = DEFS[guide];
    if (def.steps[g.step]?.mail) {
      if (g.step + 1 >= def.steps.length) {
        get().closeModal('mail');
        endGuide(guide);
        return;
      }
      set({ activeFeatureGuide: { ...g, step: g.step + 1 } });
    }
    get().closeModal('mail');
    evaluate();
    return;
  }
  get().closeModal('mail');
  if (GUIDES[guide].kind === 'tutorial') startGuideReplay(guide);
};

/** label tombol surat fitur */
export const guideMailButtonText = (guide: GuideId): string => (GUIDES[guide].kind === 'tutorial' ? 'Tunjukkan Caranya' : 'Siap, Mengerti!');

/** apakah fitur sudah terbuka (Panduan Fitur) */
export const guideUnlocked = (id: GuideId, level: number, day: number): boolean => {
  if (id === 'highlight_vip_customer') return day >= VIP_START_DAY;
  if (id === 'highlight_grand_market') return day >= 7;
  return level >= GUIDES[id].level;
};

/** "Lihat Petunjuk" dari Panduan Fitur: putar ulang (fitur sudah dipakai → panduan lanjutannya) */
export const startGuideReplay = (id: GuideId) => {
  const s = get();
  if (s.screen !== 'PLAYING') return;
  (['featureGuides', 'pause', 'howToPlay', 'settings'] as ModalId[]).forEach((m) => {
    if (get().modals[m]) get().closeModal(m);
  });
  const cur = get().activeFeatureGuide;
  if (cur) {
    // panduan yang sedang berjalan dikembalikan ke antrean (belum ditandai selesai)
    set({
      activeFeatureGuide: null,
      featureGuideQueue: cur.replay || get().progress.seenFeatureGuides[cur.id] ? get().featureGuideQueue : sortQueue([...get().featureGuideQueue, cur.id]),
    });
  }
  const alt = DEFS[id].replayAlt?.(get()) ?? null;
  activate(alt ?? id, true);
};

export const GUIDE_DEFS_FOR_TEST = DEFS;

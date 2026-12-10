import type { NpcLook, WorkerRole, WorkerSpeedLevel, WorkerState } from '../types/game';

// ============================================================================
// Pekerja kebun permanen (rekrut sekali bayar, tanpa gaji harian)
// ============================================================================
export interface WorkerDef {
  role: WorkerRole;
  name: string;
  title: string;
  cost: number;
  description: string;
  look: NpcLook;
  /** warna aksen kartu UI */
  accent: string;
  /** Level Pemain minimal untuk merekrut */
  unlockLevel: number;
}

/** Urutan tampil: 3 pekerja dasar (Lv. 5) lalu Rina si Pemanen (Lv. 7) */
export const WORKER_ORDER: WorkerRole[] = ['planter', 'waterer', 'seller', 'harvester'];
/** Pekerja yang dijelaskan di mini-tutorial rekrut (kunjungan pertama, Lv. 5) */
export const BASIC_WORKERS: WorkerRole[] = ['planter', 'waterer', 'seller'];

/** Level yang membuka REKRUT pekerja di Distrik Pertanian Pak Tani */
export const DISTRICT_UNLOCK_LEVEL = 5;
/** v1.9 — Distrik Pertanian bisa dikunjungi mulai Lv. 3 (Toko Pupuk, Hewan, Kandang Ayam) */
export const DISTRICT_OPEN_LEVEL = 3;
/** Level yang membuka Rina si Pekerja Pemanen */
export const HARVESTER_UNLOCK_LEVEL = 7;

export const WORKERS: Record<WorkerRole, WorkerDef> = {
  planter: {
    role: 'planter',
    name: 'Budi',
    title: 'Pekerja Penanam',
    cost: 600,
    description: 'Menanam benih dari inventorimu ke petak kosong, ±1 petak tiap 3 detik.',
    look: { shirt: '#43A047', pants: '#5D4037', skin: '#C68642', hair: '#2B1B10', hat: 'straw', hatColor: '#E9C46A', gender: 'male', hairStyle: 'short' },
    accent: '#43A047',
    unlockLevel: DISTRICT_UNLOCK_LEVEL,
  },
  waterer: {
    role: 'waterer',
    name: 'Siti',
    title: 'Pekerja Penyiram',
    cost: 550,
    description: 'Menyiram tanaman yang masih kering, ±1 tanaman tiap 2 detik. Istirahat saat hujan.',
    look: { shirt: '#2F80ED', pants: '#3D405B', skin: '#E0A87E', hair: '#111111', hat: 'scarf', hatColor: '#90CAF9', gender: 'female', hairStyle: 'ponytail' },
    accent: '#2F80ED',
    unlockLevel: DISTRICT_UNLOCK_LEVEL,
  },
  seller: {
    role: 'seller',
    name: 'Joko',
    title: 'Pekerja Penjual',
    cost: 700,
    description: 'Berjaga di kios 06:00–18:59: membuka kios & melayani pelanggan tiap ±2,5 detik.',
    look: { shirt: '#F4F1EA', pants: '#264653', skin: '#8D5524', hair: '#111111', hat: 'cap', hatColor: '#E76F51', gender: 'male', hairStyle: 'short' },
    accent: '#F4A261',
    unlockLevel: DISTRICT_UNLOCK_LEVEL,
  },
  harvester: {
    role: 'harvester',
    name: 'Rina',
    title: 'Pekerja Pemanen',
    cost: 950,
    description: 'Memanen tanaman matang ±1 tiap 2,2 detik, langsung masuk keranjangmu. Tetap bekerja saat gerimis & hujan (berpayung).',
    look: { shirt: '#FFC83D', pants: '#C62828', skin: '#E0A87E', hair: '#3B2314', hat: 'scarf', hatColor: '#E53935', gender: 'female', hairStyle: 'ponytail' },
    accent: '#E4572E',
    unlockLevel: HARVESTER_UNLOCK_LEVEL,
  },
};

export const workerUnlocked = (role: WorkerRole, level: number): boolean => level >= WORKERS[role].unlockLevel;

// ----------------------------------------------------------------------------
// Latih Pekerja (Upgrade Kecepatan) — Balai Pak Tani
// ----------------------------------------------------------------------------
export interface WorkerSpeedDef {
  level: WorkerSpeedLevel;
  /** biaya untuk MENCAPAI level ini (Lv. 1 = bawaan) */
  cost: number;
  /** pengali kecepatan gerak & aksi */
  mult: number;
  label: string;
}
export const WORKER_SPEED: Record<WorkerSpeedLevel, WorkerSpeedDef> = {
  1: { level: 1, cost: 0, mult: 1, label: 'Normal' },
  2: { level: 2, cost: 600, mult: 1.35, label: '+35% lebih cepat' },
  3: { level: 3, cost: 1400, mult: 1.75, label: '+75% lebih cepat' },
};
export const workerSpeedMult = (lv: WorkerSpeedLevel): number => WORKER_SPEED[lv].mult;

export const freshWorkers = (): Record<WorkerRole, WorkerState> => ({
  planter: { hired: false, active: true, speedLevel: 1 },
  waterer: { hired: false, active: true, speedLevel: 1 },
  seller: { hired: false, active: true, speedLevel: 1 },
  harvester: { hired: false, active: true, speedLevel: 1 },
});

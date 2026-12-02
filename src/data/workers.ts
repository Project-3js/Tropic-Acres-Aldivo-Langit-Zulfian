import type { NpcLook, WorkerRole, WorkerState } from '../types/game';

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
}

export const WORKER_ORDER: WorkerRole[] = ['planter', 'waterer', 'seller'];

export const WORKERS: Record<WorkerRole, WorkerDef> = {
  planter: {
    role: 'planter',
    name: 'Budi',
    title: 'Pekerja Penanam',
    cost: 600,
    description: 'Menanam benih dari inventorimu ke petak kosong, ±1 petak tiap 3 detik.',
    look: { shirt: '#43A047', pants: '#5D4037', skin: '#C68642', hair: '#2B1B10', hat: 'straw', hatColor: '#E9C46A' },
    accent: '#43A047',
  },
  waterer: {
    role: 'waterer',
    name: 'Siti',
    title: 'Pekerja Penyiram',
    cost: 550,
    description: 'Menyiram tanaman yang masih kering, ±1 tanaman tiap 2 detik. Istirahat saat hujan.',
    look: { shirt: '#2F80ED', pants: '#3D405B', skin: '#E0A87E', hair: '#111111', hat: 'scarf', hatColor: '#90CAF9' },
    accent: '#2F80ED',
  },
  seller: {
    role: 'seller',
    name: 'Joko',
    title: 'Pekerja Penjual',
    cost: 700,
    description: 'Berjaga di kios 06:00–18:59: membuka kios & melayani pelanggan tiap ±2,5 detik.',
    look: { shirt: '#F4F1EA', pants: '#264653', skin: '#8D5524', hair: '#111111', hat: 'cap', hatColor: '#E76F51' },
    accent: '#F4A261',
  },
};

export const freshWorkers = (): Record<WorkerRole, WorkerState> => ({
  planter: { hired: false, active: true },
  waterer: { hired: false, active: true },
  seller: { hired: false, active: true },
});

/** Level yang membuka Distrik Pertanian Pak Tani */
export const DISTRICT_UNLOCK_LEVEL = 5;

import type { PetKind } from '../types/game';

// ============================================================================
// v1.9 — Hewan peliharaan (adopsi permanen di Balai Pak Tani, Lv. 3)
// ============================================================================
export interface PetDef {
  kind: PetKind;
  label: string;
  cost: number;
  defaultName: string;
  description: string;
  /** warna utama / perut / aksen (model 3D & avatar UI) */
  colors: { main: string; belly: string; accent: string };
}
export const PET_UNLOCK_LEVEL = 3;
export const PET_ORDER: PetKind[] = ['kucing', 'shiba'];
export const PETS: Record<PetKind, PetDef> = {
  kucing: {
    kind: 'kucing',
    label: 'Kucing Oren',
    cost: 350,
    defaultName: 'Oyen',
    description: 'Manja & lincah. Suka mengikutimu keliling kebun lalu duduk menunggu.',
    colors: { main: '#F28C28', belly: '#FFF1DD', accent: '#C0611B' },
  },
  shiba: {
    kind: 'shiba',
    label: 'Anjing Shiba Tropis',
    cost: 450,
    defaultName: 'Shiro',
    description: 'Setia & ceria. Ekornya melingkar dan selalu dikibaskan saat senang.',
    colors: { main: '#E0A15A', belly: '#FFF6E8', accent: '#8B5A2B' },
  },
};
/** Elus: +10 EXP (1× sehari) & langkah +10% selama 2 menit */
export const PET_EXP = 10;
export const PET_BUFF_MS = 120000;
export const PET_BUFF_SPEED = 1.1;
export const PET_NAME_MAX = 14;

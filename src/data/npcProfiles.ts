import type { NpcGender, NpcHairStyle, NpcLook, NpcState } from '../types/game';

// ============================================================================
// v1.21 — Profil NPC pelanggan TERPUSAT (dipakai model 3D di kebun & ilustrasi 2D di etalase)
//  • nama ↔ gender WAJIB cocok: Pak/Mas/Bang/Tuan/Chef Arif = laki-laki · Bu/Mbak/Kak/Nyonya = perempuan
//  • perempuan: berkerudung (hijab) · rambut kuncir kuda / sebahu / cepol · topi kebun
//  • laki-laki: rambut pendek rapi · peci · topi cap · caping petani · topi koki (VIP)
//  • warna baju/celana/kerudung/topi disimpan di `look` → sama persis di 3D & 2D
// ============================================================================

export interface NpcProfile {
  id: string;
  name: string;
  gender: NpcGender;
  hasHijab: boolean;
  skinTone: string;
  outfitColor: string;
  bottomColor: string;
  hatType: NpcLook['hat'];
  hairStyle: NpcHairStyle;
  isVip: boolean;
}

export const MALE_NAMES = ['Pak Budi', 'Mas Dimas', 'Bang Riko', 'Pak Darto', 'Mas Andi', 'Pak Herman', 'Mas Bayu', 'Bang Jaka', 'Pak Slamet', 'Mas Fajar'];
export const FEMALE_NAMES = ['Bu Sari', 'Mbak Rina', 'Bu Wati', 'Mbak Dewi', 'Kak Nisa', 'Bu Ani', 'Mbak Yuni', 'Kak Laras', 'Bu Ratna', 'Mbak Intan'];
/** nama VIP: Chef Restoran selalu laki-laki · Turis Tropis bisa laki-laki / perempuan */
export const VIP_NAMES = {
  chef: { male: 'Chef Arif' },
  tourist: { male: 'Tuan Lukas', female: 'Nyonya Clara' },
} as const;

const MALE_PREFIX = ['Pak ', 'Mas ', 'Bang ', 'Tuan ', 'Om '];
const FEMALE_PREFIX = ['Bu ', 'Mbak ', 'Kak ', 'Nyonya ', 'Tante '];

/** gender yang WAJIB dimiliki pemilik nama ini (null = nama netral / tak dikenal) */
export const nameGender = (name: string): NpcGender | null => {
  if (MALE_PREFIX.some((p) => name.startsWith(p)) || name === VIP_NAMES.chef.male) return 'male';
  if (FEMALE_PREFIX.some((p) => name.startsWith(p))) return 'female';
  return null;
};

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

const SHIRTS = ['#FF6B6B', '#4ECDC4', '#FFD93D', '#6A4C93', '#F4A261', '#2A9D8F', '#E76F51', '#90BE6D', '#577590', '#F28482'];
const PANTS = ['#264653', '#3D405B', '#6D597A', '#5E503F', '#2B2D42'];
const SKINS = ['#F2C9A0', '#E0A87E', '#C68642', '#8D5524', '#F1D3B3'];
const HAIRS = ['#2B1B10', '#4A2C17', '#111111', '#7B4B2A', '#3B2416'];
/** kerudung: pastel & hangat */
const HIJABS = ['#F4A6B8', '#A8DADC', '#F6D58E', '#CDB4DB', '#E9C46A', '#F28482', '#84A59D', '#B5838D', '#FFFFFF', '#2A9D8F'];
const CAPS = ['#E63946', '#2A9D8F', '#F4A261', '#264653', '#8338EC', '#577590'];
const GARDEN_HATS = ['#E9C46A', '#F6D58E', '#D9B26F'];

/**
 * Lengkapi `look` lama (tanpa gender/gaya rambut) secara DETERMINISTIK dari isinya saja, sehingga 3D & 2D
 * selalu sepakat: kerudung/topi pantai → perempuan · koki/cap/peci/caping → laki-laki · tanpa topi → perempuan bercepol.
 */
export const resolveLook = (look: NpcLook): NpcLook & { gender: NpcGender; hairStyle: NpcHairStyle } => {
  if (look.gender && look.hairStyle) return look as NpcLook & { gender: NpcGender; hairStyle: NpcHairStyle };
  const gender: NpcGender =
    look.gender ?? (look.hat === 'scarf' || look.hat === 'sunhat' || (look.hat === 'none' && look.hairStyle !== 'short') ? 'female' : 'male');
  const hairStyle: NpcHairStyle = look.hairStyle ?? (gender === 'male' ? 'short' : look.hat === 'none' ? 'bun' : 'ponytail');
  return { ...look, gender, hairStyle };
};

/** nama pelanggan: tersimpan saat muncul; data lama → dipilih dari daftar sesuai gender (deterministik dari id) */
export const npcName = (n: Pick<NpcState, 'id' | 'vip' | 'look' | 'name'>): string => {
  const { gender } = resolveLook(n.look);
  if (n.name && nameGender(n.name) === gender) return n.name;
  if (n.vip === 'chef') return VIP_NAMES.chef.male;
  if (n.vip === 'tourist') return gender === 'female' ? VIP_NAMES.tourist.female : VIP_NAMES.tourist.male;
  const list = gender === 'female' ? FEMALE_NAMES : MALE_NAMES;
  return list[hash(n.id) % list.length];
};

export const npcProfile = (n: Pick<NpcState, 'id' | 'vip' | 'look' | 'name'>): NpcProfile => {
  const look = resolveLook(n.look);
  return {
    id: n.id,
    name: npcName(n),
    gender: look.gender,
    hasHijab: look.hat === 'scarf',
    skinTone: look.skin,
    outfitColor: look.shirt,
    bottomColor: look.pants,
    hatType: look.hat,
    hairStyle: look.hairStyle,
    isVip: Boolean(n.vip),
  };
};

/** validasi ketat: nama harus cocok dengan gender, kerudung hanya untuk perempuan */
export const profileValid = (p: NpcProfile): boolean => nameGender(p.name) === p.gender && (!p.hasHijab || p.gender === 'female');

/** sisi datang di etalase: dari titik muncul di jalan (kiri jalan ↔ kiri layar) */
export const entrySideOf = (n: Pick<NpcState, 'entrySide' | 'spawnX'>): 'left' | 'right' => n.entrySide ?? (n.spawnX < 20 ? 'left' : 'right');
/** sisi pergi: ke arah ujung jalan yang dituju */
export const exitSideOf = (n: Pick<NpcState, 'exitX'>): 'left' | 'right' => (n.exitX < 20 ? 'left' : 'right');

// ----------------------------------------------------------------------------
// Generator pelanggan baru (dipakai store saat spawn)
// ----------------------------------------------------------------------------
type Rand = () => number;
const pickR = <T,>(arr: readonly T[], r: Rand): T => arr[Math.floor(r() * arr.length) % arr.length];

const lookFor = (gender: NpcGender, r: Rand): NpcLook => {
  const base = { shirt: pickR(SHIRTS, r), pants: pickR(PANTS, r), skin: pickR(SKINS, r), hair: pickR(HAIRS, r), gender };
  const x = r();
  if (gender === 'male') {
    // rambut pendek rapi 35% · cap 25% · peci 20% · caping petani 20%
    if (x < 0.35) return { ...base, hat: 'none', hatColor: '#FFFFFF', hairStyle: 'short' };
    if (x < 0.6) return { ...base, hat: 'cap', hatColor: pickR(CAPS, r), hairStyle: 'short' };
    if (x < 0.8) return { ...base, hat: 'peci', hatColor: '#1C1C1C', hairStyle: 'short' };
    return { ...base, hat: 'straw', hatColor: '#E8C25A', hairStyle: 'short' };
  }
  // berkerudung 45% · rambut (kuncir kuda / sebahu / cepol) 40% · topi kebun 15%
  if (x < 0.45) return { ...base, hat: 'scarf', hatColor: pickR(HIJABS, r), hairStyle: 'ponytail' };
  if (x < 0.85) return { ...base, hat: 'none', hatColor: '#FFFFFF', hairStyle: pickR(['ponytail', 'bob', 'bun'] as const, r) };
  return { ...base, hat: 'sunhat', hatColor: pickR(GARDEN_HATS, r), hairStyle: 'ponytail' };
};

export const vipLookFor = (kind: 'chef' | 'tourist', gender: NpcGender, r: Rand): NpcLook =>
  kind === 'chef'
    ? { shirt: '#FFFFFF', pants: '#2B2D42', skin: pickR(SKINS, r), hair: pickR(HAIRS, r), hat: 'chef', hatColor: '#FFFFFF', outfit: 'apron', gender: 'male', hairStyle: 'short' }
    : {
        shirt: pickR(['#FF6B9A', '#2EC4B6', '#FF9F1C'], r),
        pants: '#F4D35E',
        skin: pickR(SKINS, r),
        hair: pickR(['#5A3825', '#C9A66B', '#7B4B2A'], r),
        hat: 'sunhat',
        hatColor: '#F6D58E',
        glasses: true,
        outfit: 'flowers',
        gender,
        hairStyle: gender === 'female' ? 'ponytail' : 'short',
      };

/** profil pelanggan baru: gender acak → tampilan & nama yang cocok (nama tidak kembar dengan antrean saat ini) */
export const makeCustomer = (vip: 'chef' | 'tourist' | null, usedNames: readonly string[], r: Rand = Math.random): { name: string; look: NpcLook } => {
  if (vip === 'chef') return { name: VIP_NAMES.chef.male, look: vipLookFor('chef', 'male', r) };
  const gender: NpcGender = r() < 0.5 ? 'female' : 'male';
  if (vip === 'tourist') return { name: VIP_NAMES.tourist[gender], look: vipLookFor('tourist', gender, r) };
  const list = gender === 'female' ? FEMALE_NAMES : MALE_NAMES;
  const free = list.filter((nm) => !usedNames.includes(nm));
  return { name: pickR(free.length > 0 ? free : list, r), look: lookFor(gender, r) };
};

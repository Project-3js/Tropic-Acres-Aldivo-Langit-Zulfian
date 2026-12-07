import type { OnlineIdentity } from '../types/game';

// ============================================================================
// Identitas kebun online (tanpa login): kode pendek publik "TA-XXXX" + ownerToken rahasia.
// Huruf/angka ambigu (O/0/I/1) tidak dipakai agar mudah dibacakan ke teman.
// Modul ini TIDAK mengimpor Supabase → aman dipakai di data starter & migrasi save.
// ============================================================================
export const FARM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const FARM_CODE_RE = /^TA-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;

const randomInt = (n: number): number => {
  try {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  } catch {
    return Math.floor(Math.random() * n);
  }
};

export const generateFarmCode = (): string => {
  let s = 'TA-';
  for (let i = 0; i < 4; i++) s += FARM_CODE_ALPHABET[randomInt(FARM_CODE_ALPHABET.length)];
  return s;
};

export const generateOwnerToken = (): string => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // jatuh ke cara manual di bawah
  }
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else out += hex[randomInt(16)];
  }
  return out;
};

export const isFarmCode = (v: unknown): v is string => typeof v === 'string' && FARM_CODE_RE.test(v);

/** "ta 4b2k" / "TA4B2K" / "4b2k" → "TA-4B2K" (null bila bukan kode pendek yang valid) */
export const normalizeFarmCode = (raw: string): string | null => {
  const s = raw
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/^TA/, '');
  if (s.length !== 4) return null;
  const code = `TA-${s}`;
  return FARM_CODE_RE.test(code) ? code : null;
};

export const freshOnlineIdentity = (): OnlineIdentity => ({
  farmCode: generateFarmCode(),
  ownerToken: generateOwnerToken(),
  codeConfirmed: false,
  lastSyncAt: 0,
  syncedHash: '',
  lastClaimAt: 0,
  likedOn: {},
  wateredOn: {},
});

/** tanggal lokal "YYYY-MM-DD" — batas "1× per hari" untuk Like & Bantu Siram kebun online */
export const localDayKey = (t = Date.now()): string => {
  const d = new Date(t);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

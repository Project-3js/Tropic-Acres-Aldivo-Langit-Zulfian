import type { SupabaseClient } from '@supabase/supabase-js';
import { CROP_ORDER } from '../data/catalog';
import type { CropId, FarmData, OnlineIdentity, PetKind, PlayerProgress } from '../types/game';
import { sanitizeFarm } from './FarmApiService';
import { isFarmCode } from './onlineIdentity';

// ============================================================================
// Kunjungan Online (Supabase) — tanpa login.
//
// • Semua panggilan jaringan ASINKRON & di luar render loop 3D (dipanggil dari aksi store / UI).
// • TIDAK PERNAH melempar error ke pemanggil: setiap fungsi mengembalikan { ok, ... }.
// • Bila VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY kosong, atau perangkat offline,
//   semua fungsi langsung mengembalikan { ok: false, error: 'disabled' | 'offline' } → game
//   tetap berjalan normal dengan 3 kebun NPC + kode offline TA1:...
// • Library @supabase/supabase-js dimuat secara lazy (dynamic import) hanya bila env terisi.
// ============================================================================

const ENV_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const ENV_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const REQUEST_TIMEOUT_MS = 10000;

/** env Supabase terisi & berbentuk URL http(s) */
export const onlineConfigured = (): boolean => /^https?:\/\/\S+$/i.test(ENV_URL) && ENV_KEY.length > 10;

export const isDeviceOnline = (): boolean => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

export type OnlineErrorKind = 'disabled' | 'offline' | 'network' | 'not_setup' | 'code_taken' | 'not_owner' | 'not_found' | 'rejected' | 'unknown';
export type OnlineResult<T> = { ok: true; data: T } | { ok: false; error: OnlineErrorKind; message: string };

export const ONLINE_ERROR_TEXT: Record<OnlineErrorKind, string> = {
  disabled: 'Server online belum dikonfigurasi — gunakan Kebun Contoh atau kode TA1.',
  offline: 'Perangkat sedang offline. Kebun online akan tersinkron saat tersambung lagi.',
  network: 'Tidak bisa terhubung ke server online. Coba lagi sebentar lagi.',
  not_setup: 'Database online belum disiapkan (jalankan supabase/schema.sql di Supabase).',
  code_taken: 'Kode kebun sudah dipakai pemain lain.',
  not_owner: 'Kode kebun ini terdaftar atas perangkat lain.',
  not_found: 'Kebun dengan kode itu tidak ditemukan.',
  rejected: 'Permintaan ditolak server (data tidak valid atau terlalu sering).',
  unknown: 'Terjadi gangguan pada server online.',
};

const fail = <T,>(error: OnlineErrorKind, message?: string): OnlineResult<T> => ({ ok: false, error, message: message ?? ONLINE_ERROR_TEXT[error] });

// ----------------------------------------------------------------------------
// Klien Supabase (lazy, sekali buat)
// ----------------------------------------------------------------------------
const fetchWithTimeout: typeof fetch = (input, init) => {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => window.clearTimeout(timer));
};

let clientPromise: Promise<SupabaseClient | null> | null = null;

const getClient = (): Promise<SupabaseClient | null> => {
  if (!onlineConfigured()) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) =>
        createClient(ENV_URL, ENV_KEY, {
          // tanpa login: tidak ada sesi yang disimpan / di-refresh, tidak membaca URL
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          global: { fetch: fetchWithTimeout, headers: { 'x-client-info': 'tropic-acres/1.10' } },
        }),
      )
      .catch(() => {
        clientPromise = null;
        return null;
      });
  }
  return clientPromise;
};

interface PgError {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
  status?: number;
}

const mapError = (err: unknown, status?: number): OnlineErrorKind => {
  if (!isDeviceOnline()) return 'offline';
  const e = (err ?? {}) as PgError;
  const msg = `${e.message ?? ''} ${e.details ?? ''} ${e.hint ?? ''}`.toLowerCase();
  if (msg.includes('farm_code_taken')) return 'code_taken';
  if (msg.includes('not_owner')) return 'not_owner';
  if (msg.includes('farm_not_found')) return 'not_found';
  if (msg.includes('invalid_') || msg.includes('too_many') || msg.includes('self_visit')) return 'rejected';
  if (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42883' || status === 404) return 'not_setup';
  if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('abort') || msg.includes('load failed') || status === 0) return 'network';
  return 'unknown';
};

/** jalankan 1 permintaan: cek env & koneksi dulu, tangkap semua error */
const run = async <T,>(fn: (c: SupabaseClient) => Promise<OnlineResult<T>>): Promise<OnlineResult<T>> => {
  if (!onlineConfigured()) return fail('disabled');
  if (!isDeviceOnline()) return fail('offline');
  try {
    const client = await getClient();
    if (!client) return fail('network');
    return await fn(client);
  } catch (err) {
    return fail(mapError(err));
  }
};

// ----------------------------------------------------------------------------
// Snapshot publik kebun (TANPA ownerToken)
// ----------------------------------------------------------------------------
export interface OnlineSnapshot {
  v: 1;
  farm: Pick<FarmData, 'farmName' | 'ownerName' | 'fenceLevel' | 'houseTier' | 'kioskTier' | 'coopBuilt' | 'marketZone' | 'wilderness'> & {
    gridObjects: Array<Record<string, unknown>>;
  };
  pet: { kind: PetKind; name: string } | null;
  /** buah unggulan (maks. 3) untuk ikon di daftar */
  featured: CropId[];
  level: number;
  day: number;
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** komoditas unggulan: paling banyak dipanen seumur permainan → tanaman di petak → wortel */
export const featuredCrops = (farm: FarmData, progress: PlayerProgress): CropId[] => {
  const byHarvest = [...CROP_ORDER].filter((c) => progress.stats.harvested[c] > 0).sort((a, b) => progress.stats.harvested[b] - progress.stats.harvested[a]);
  if (byHarvest.length >= 3) return byHarvest.slice(0, 3);
  const planted = new Map<CropId, number>();
  farm.gridObjects.forEach((o) => {
    if (o.crop) planted.set(o.crop.cropId, (planted.get(o.crop.cropId) ?? 0) + 1);
  });
  const extra = [...planted.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const out: CropId[] = [];
  [...byHarvest, ...extra, 'wortel' as CropId].forEach((c) => {
    if (!out.includes(c) && out.length < 3) out.push(c);
  });
  return out;
};

export const buildSnapshot = (farm: FarmData, progress: PlayerProgress, code: string): OnlineSnapshot => ({
  v: 1,
  farm: {
    farmName: farm.farmName,
    ownerName: farm.ownerName && farm.ownerName !== 'Kamu' ? farm.ownerName : `Petani ${code}`,
    fenceLevel: farm.fenceLevel,
    houseTier: farm.houseTier,
    kioskTier: farm.kioskTier,
    coopBuilt: farm.coopBuilt,
    marketZone: { canopyColorHex: farm.marketZone.canopyColorHex },
    wilderness: { seed: farm.wilderness.seed, clearedCells: [...farm.wilderness.clearedCells] },
    // petak & dekorasi (termasuk piala/patung eksklusif) — id tidak perlu, dibuat ulang saat dimuat
    gridObjects: farm.gridObjects.map((o) => ({
      type: o.type,
      x: o.x,
      z: o.z,
      rot: o.rot,
      crop: o.crop
        ? {
            cropId: o.crop.cropId,
            plantedAt: Math.round(o.crop.plantedAt),
            bonusSec: round(o.crop.bonusSec, 1),
            isWatered: o.crop.isWatered,
            wateredAt: Math.round(o.crop.wateredAt),
            goldRoll: typeof o.crop.goldRoll === 'number' ? round(o.crop.goldRoll, 4) : undefined,
            fert: o.crop.fert ?? null,
            fertAt: o.crop.fertAt,
          }
        : null,
    })),
  },
  pet: progress.pet ? { kind: progress.pet.kind, name: progress.pet.name } : null,
  featured: featuredCrops(farm, progress),
  level: progress.level,
  day: progress.dayCount,
});

/** hash FNV-1a singkat — lewati upload bila snapshot tidak berubah sejak sinkron terakhir */
export const snapshotHash = (snap: OnlineSnapshot): string => {
  const str = JSON.stringify(snap);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}:${str.length.toString(36)}`;
};

// ----------------------------------------------------------------------------
// Baris kebun online (dari view publik farms_public — tidak memuat owner_token)
// ----------------------------------------------------------------------------
export interface OnlineFarmRow {
  code: string;
  farmName: string;
  level: number;
  day: number;
  likes: number;
  featured: CropId[];
  updatedAt: number;
}

const isCrop = (c: unknown): c is CropId => typeof c === 'string' && (CROP_ORDER as string[]).includes(c);

const toRow = (r: Record<string, unknown>): OnlineFarmRow | null => {
  if (!isFarmCode(r.farm_code)) return null;
  const featured = Array.isArray(r.featured) ? r.featured.filter(isCrop).slice(0, 3) : [];
  const t = Date.parse(String(r.updated_at ?? ''));
  return {
    code: r.farm_code,
    farmName: String(r.farm_name ?? 'Kebun Teman').slice(0, 40),
    level: Math.max(1, Math.floor(Number(r.level) || 1)),
    day: Math.max(1, Math.floor(Number(r.day) || 1)),
    likes: Math.max(0, Math.floor(Number(r.likes_count) || 0)),
    featured,
    updatedAt: Number.isFinite(t) ? t : 0,
  };
};

const LIST_COLUMNS = 'farm_code,farm_name,level,day,likes_count,featured,updated_at';
export const ONLINE_LIST_LIMIT = 24;

/** teks cari aman untuk filter PostgREST (huruf, angka, spasi, tanda hubung) */
export const cleanQuery = (q: string): string =>
  q
    .replace(/[^0-9A-Za-zÀ-ɏ \-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);

// ----------------------------------------------------------------------------
// API
// ----------------------------------------------------------------------------
export const OnlineFarmService = {
  /** unggah / perbarui kebun sendiri lewat RPC upsert_farm (memverifikasi owner_token di server) */
  uploadFarm(identity: OnlineIdentity, snap: OnlineSnapshot): Promise<OnlineResult<{ likes: number; skipped: boolean }>> {
    return run(async (c) => {
      const { data, error, status } = await c.rpc('upsert_farm', {
        p_farm_code: identity.farmCode,
        p_owner_token: identity.ownerToken,
        p_farm_name: snap.farm.farmName,
        p_level: snap.level,
        p_day: snap.day,
        p_snapshot: snap,
      });
      if (error) return fail(mapError(error, status));
      const d = (data ?? {}) as { likes_count?: number; skipped?: boolean };
      const likes = Math.max(0, Math.floor(Number(d.likes_count ?? 0)));
      // skipped = server menahan unggahan beruntun (< 5 dtk) → klien mencoba lagi lewat auto-sync
      return { ok: true, data: { likes, skipped: d.skipped === true } };
    });
  },

  /** daftar kebun pemain (terbaru dulu), opsional cari nama / kode */
  listFarms(query = ''): Promise<OnlineResult<OnlineFarmRow[]>> {
    return run(async (c) => {
      let req = c.from('farms_public').select(LIST_COLUMNS).order('updated_at', { ascending: false }).limit(ONLINE_LIST_LIMIT);
      const q = cleanQuery(query);
      if (q) {
        const code = /^TA-?[0-9A-Z]{4}$/i.test(q.replace(/\s/g, '')) ? `TA-${q.replace(/\s/g, '').replace(/^TA-?/i, '').toUpperCase()}` : null;
        req = code ? req.eq('farm_code', code) : req.or(`farm_name.ilike.*${q}*,farm_code.ilike.*${q}*`);
      }
      const { data, error, status } = await req;
      if (error) return fail(mapError(error, status));
      const rows = (Array.isArray(data) ? data : []).map((r) => toRow(r as Record<string, unknown>)).filter((r): r is OnlineFarmRow => r !== null);
      return { ok: true, data: rows };
    });
  },

  /** muat versi TERBARU satu kebun (untuk dikunjungi) */
  fetchFarm(code: string): Promise<OnlineResult<{ row: OnlineFarmRow; farm: FarmData; pet: OnlineSnapshot['pet'] }>> {
    return run(async (c) => {
      const { data, error, status } = await c.from('farms_public').select(`${LIST_COLUMNS},snapshot`).eq('farm_code', code).limit(1);
      if (error) return fail(mapError(error, status));
      const raw = (Array.isArray(data) ? data[0] : null) as Record<string, unknown> | null;
      const row = raw ? toRow(raw) : null;
      if (!raw || !row) return fail('not_found');
      const snap = (raw.snapshot ?? {}) as Partial<OnlineSnapshot>;
      let farm: FarmData;
      try {
        farm = sanitizeFarm({ ...(snap.farm ?? {}), farmId: `online_${row.code}`, farmName: row.farmName, likes: row.likes });
      } catch {
        return fail('rejected', 'Data kebun online rusak atau tidak dikenali.');
      }
      const petRaw = snap.pet as { kind?: unknown; name?: unknown } | null | undefined;
      const pet =
        petRaw && (petRaw.kind === 'kucing' || petRaw.kind === 'shiba') ? { kind: petRaw.kind as PetKind, name: String(petRaw.name ?? '').slice(0, 14) || 'Sahabat' } : null;
      return { ok: true, data: { row, farm, pet } };
    });
  },

  /** kirim Like / Bantu Siram ke kebun teman (RPC send_farm_interaction: anti-dobel 20 jam di server) */
  sendInteraction(targetCode: string, visitorName: string, visitorCode: string, action: 'like' | 'water'): Promise<OnlineResult<{ accepted: boolean; likes: number }>> {
    return run(async (c) => {
      const { data, error, status } = await c.rpc('send_farm_interaction', {
        p_target_code: targetCode,
        p_visitor_name: visitorName.slice(0, 40),
        p_visitor_farm_code: visitorCode,
        p_action: action,
      });
      if (error) return fail(mapError(error, status));
      const d = (data ?? {}) as { accepted?: boolean; likes_count?: number };
      return { ok: true, data: { accepted: d.accepted !== false, likes: Math.max(0, Math.floor(Number(d.likes_count ?? 0))) } };
    });
  },

  /** ambil kunjungan yang belum diklaim untuk kebun sendiri (sekaligus menandai claimed = true) */
  claimInteractions(identity: OnlineIdentity): Promise<OnlineResult<{ likes: number; items: OnlineVisitItem[] }>> {
    return run(async (c) => {
      const { data, error, status } = await c.rpc('claim_farm_interactions', { p_farm_code: identity.farmCode, p_owner_token: identity.ownerToken });
      if (error) return fail(mapError(error, status));
      const d = (data ?? {}) as { likes_count?: number; items?: unknown };
      const items = (Array.isArray(d.items) ? d.items : [])
        .map((x) => x as Record<string, unknown>)
        .filter((x) => x.action_type === 'like' || x.action_type === 'water')
        .map((x) => ({
          visitorName: String(x.visitor_name ?? 'Teman').slice(0, 40),
          visitorCode: isFarmCode(x.visitor_farm_code) ? x.visitor_farm_code : null,
          action: x.action_type as 'like' | 'water',
          at: Date.parse(String(x.created_at ?? '')) || Date.now(),
        }));
      return { ok: true, data: { likes: Math.max(0, Math.floor(Number(d.likes_count ?? 0))), items } };
    });
  },
};

export interface OnlineVisitItem {
  visitorName: string;
  visitorCode: string | null;
  action: 'like' | 'water';
  at: number;
}

/** "baru saja" · "5 menit lalu" · "3 jam lalu" · "2 hari lalu" */
export const timeAgo = (t: number, now = Date.now()): string => {
  if (!t) return 'belum pernah';
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return 'baru saja';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} menit lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d} hari lalu` : 'lebih dari sebulan lalu';
};

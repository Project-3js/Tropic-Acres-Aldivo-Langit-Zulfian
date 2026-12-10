import { KIOSK_CLOSE, isKioskHours } from '../data/catalog';
import type { WeatherType } from '../types/game';

// ============================================================================
// v1.22 — Waktu (Pagi–Malam) & Cuaca di Mode Etalase Kios: visual + efek gameplay NYATA.
// Logika murni (tanpa store / React) agar dipakai store (spawn, pesanan, harga), UI & tes.
//  • Cerah      : normal · Jam Ramai Sore 15:00–18:59 → pelanggan datang 25% lebih cepat
//  • Mendung    : berangin · pelanggan cenderung memborong (+1–2 item)
//  • Gerimis / Hujan (hujan ringan): pelanggan −25% lebih jarang · tiap pesanan +15% Tip Hujan
//  • Hujan Deras & malam 19:00–05:59: kios otomatis TUTUP, tanpa pelanggan baru
// ============================================================================

export type DayPhase = 'pagi' | 'siang' | 'sore' | 'malam';
export const PHASE_LABEL: Record<DayPhase, string> = { pagi: 'Pagi', siang: 'Siang', sore: 'Sore', malam: 'Malam' };

const norm = (min: number): number => ((Math.floor(min) % 1440) + 1440) % 1440;

/** Pagi 06:00–10:59 · Siang 11:00–14:59 · Sore 15:00–18:59 · Malam 19:00–05:59 */
export const dayPhase = (min: number): DayPhase => {
  const m = norm(min);
  if (m >= 360 && m < 660) return 'pagi';
  if (m >= 660 && m < 900) return 'siang';
  if (m >= 900 && m < KIOSK_CLOSE) return 'sore';
  return 'malam';
};

/** lampu/lentera kios: mati · temaram (mulai 17:30) · terang (malam) */
export type LampLevel = 'off' | 'dim' | 'on';
export const LAMP_DIM_AT = 1050; // 17:30
export const lampLevel = (min: number): LampLevel => {
  const m = norm(min);
  if (m >= KIOSK_CLOSE || m < 360) return 'on';
  if (m >= LAMP_DIM_AT) return 'dim';
  return 'off';
};

/** posisi matahari di langit (persen lebar/tinggi panggung): terbit kiri 06:00 → puncak siang → terbenam kanan 19:00 */
export const sunPos = (min: number): { x: number; y: number } => {
  const t = Math.max(0, Math.min(1, (norm(min) - 360) / (KIOSK_CLOSE - 360)));
  return { x: Math.round(8 + t * 84), y: Math.round(74 - Math.sin(Math.PI * t) * 60) };
};

// ---------------------------------------------------------------------------
// Efek gameplay cuaca
// ---------------------------------------------------------------------------
export const RAIN_TIP_RATE = 0.15;
export const RUSH_SPAWN_BOOST = 1.25;
export const RAIN_SPAWN_FACTOR = 0.75;
/** peluang pelanggan memborong saat mendung berangin */
export const BORONG_CHANCE = 0.75;
export const RUSH_START = 900; // 15:00

/** hujan ringan (gerimis / hujan) → Bonus Tip Hujan +15% */
export const isTipWeather = (w: WeatherType): boolean => w === 'gerimis' || w === 'hujan';
/** Jam Ramai Sore: cerah, 15:00–18:59 */
export const isRushHour = (w: WeatherType, min: number): boolean => w === 'cerah' && norm(min) >= RUSH_START && norm(min) < KIOSK_CLOSE;
/** mendung = berangin (dedaunan, papan & lentera bergoyang) */
export const isWindy = (w: WeatherType): boolean => w === 'mendung';

/** pengali laju kedatangan pelanggan kios (1,25 = 25% lebih cepat · 0,75 = 25% lebih jarang) */
export const kioskSpawnRate = (w: WeatherType, min: number): number => (isRushHour(w, min) ? RUSH_SPAWN_BOOST : isTipWeather(w) ? RAIN_SPAWN_FACTOR : 1);
/** jarak antar-kedatangan (ms) dari jarak dasar */
export const customerSpawnGap = (baseGap: number, w: WeatherType, min: number): number => baseGap / kioskSpawnRate(w, min);

/** item tambahan yang diborong (0 · 1 · 2) — hanya saat mendung berangin */
export const borongExtra = (w: WeatherType, rnd: () => number = Math.random): number => {
  if (!isWindy(w) || rnd() >= BORONG_CHANCE) return 0;
  return rnd() < 0.5 ? 1 : 2;
};
/** jumlah pesanan setelah borongan (tidak melebihi stok yang ada, bila ada stok) */
export const applyBorong = (qty: number, extra: number, stock: number): number => (extra <= 0 ? qty : Math.max(qty, stock > 0 ? Math.min(stock, qty + extra) : qty + extra));

/** tip hujan untuk 1 transaksi (dari pendapatan dasar) */
export const rainTip = (w: WeatherType, base: number): number => (isTipWeather(w) ? Math.round(base * RAIN_TIP_RATE) : 0);

// ---------------------------------------------------------------------------
// Status kios & teks
// ---------------------------------------------------------------------------
export type Closure = 'malam' | 'hujan_deras' | 'manual' | null;
export const kioskClosure = (kioskOpen: boolean, w: WeatherType, min: number): Closure =>
  !isKioskHours(norm(min)) ? 'malam' : w === 'hujan_deras' ? 'hujan_deras' : !kioskOpen ? 'manual' : null;
export const CLOSURE_TEXT: Record<Exclude<Closure, null>, string> = {
  malam: 'Kios tutup malam — buka lagi pukul 06:00 🌙',
  hujan_deras: 'Hujan deras — kios tutup sementara sampai reda ⛈️',
  manual: 'Kios sedang tutup — tekan BUKA untuk menerima pelanggan',
};

export const KIOSK_WEATHER_LABEL: Record<WeatherType, string> = {
  cerah: 'Cerah',
  mendung: 'Mendung',
  gerimis: 'Gerimis',
  hujan: 'Hujan Ringan',
  hujan_deras: 'Hujan Deras',
};
export const weatherEmoji = (w: WeatherType, phase: DayPhase): string =>
  w === 'cerah' ? (phase === 'malam' ? '🌙' : '☀️') : w === 'mendung' ? (phase === 'malam' ? '☁️' : '⛅') : w === 'gerimis' ? '🌦️' : w === 'hujan' ? '🌧️' : '⛈️';

/** Pill Status Waktu & Cuaca: "☀️ Cerah • Pagi" · "⛅ Mendung • Sore" · "🌧️ Hujan Ringan • +15% Tip" */
export const envPillText = (w: WeatherType, min: number): string => {
  const ph = dayPhase(min);
  const suffix = !isKioskHours(norm(min))
    ? PHASE_LABEL.malam
    : isTipWeather(w)
      ? '+15% Tip'
      : w === 'hujan_deras'
        ? 'Kios Tutup'
        : isRushHour(w, min)
          ? 'Sore Ramai'
          : PHASE_LABEL[ph];
  return `${weatherEmoji(w, ph)} ${KIOSK_WEATHER_LABEL[w]} • ${suffix}`;
};

export type EnvEffect = 'rush' | 'borong' | 'tip' | 'heavy' | 'night' | 'normal';
export const envEffect = (w: WeatherType, min: number): EnvEffect =>
  !isKioskHours(norm(min)) ? 'night' : w === 'hujan_deras' ? 'heavy' : isTipWeather(w) ? 'tip' : isWindy(w) ? 'borong' : isRushHour(w, min) ? 'rush' : 'normal';
export const EFFECT_HINT: Record<EnvEffect, string> = {
  rush: '🔥 Jam Ramai Sore — pelanggan datang 25% lebih cepat!',
  borong: '🌬️ Mendung berangin — pelanggan cenderung memborong +1–2 item sebelum hujan!',
  tip: '☔ Hujan ringan — pelanggan lebih jarang, tapi tiap pesanan memberi Tip Hujan +15% Koin!',
  heavy: CLOSURE_TEXT.hujan_deras,
  night: CLOSURE_TEXT.malam,
  normal: 'Cuaca bersahabat — pelanggan datang seperti biasa.',
};

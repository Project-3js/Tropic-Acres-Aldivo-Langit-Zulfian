import type { WeatherState, WeatherType } from '../types/game';

// ============================================================================
// Cuaca dinamis — diundi tiap pergantian hari (+ maksimal 1 perubahan alami di tengah hari).
// Probabilitas: cerah 42% · mendung 22% · gerimis 16% · hujan 12% · hujan deras 8% (langka).
// Hujan deras: tidak pernah di Hari ke-1, tidak 2 hari berturut-turut, minimal 3 hari sekali.
// ============================================================================
export interface WeatherInfo {
  label: string;
  /** sedang hujan (menyiram otomatis seluruh tanaman) */
  rainy: boolean;
  /** jumlah tetesan hujan 3D */
  drops: number;
  /** redupnya langit & cahaya (0 = cerah) */
  dim: number;
  /** warga memakai payung */
  umbrella: boolean;
  /** volume suara hujan 0..1 */
  rainVolume: number;
}

export const WEATHER_INFO: Record<WeatherType, WeatherInfo> = {
  cerah: { label: 'Cerah', rainy: false, drops: 0, dim: 0, umbrella: false, rainVolume: 0 },
  mendung: { label: 'Mendung', rainy: false, drops: 0, dim: 0.28, umbrella: false, rainVolume: 0 },
  gerimis: { label: 'Gerimis', rainy: true, drops: 80, dim: 0.38, umbrella: true, rainVolume: 0.35 },
  hujan: { label: 'Hujan', rainy: true, drops: 180, dim: 0.52, umbrella: true, rainVolume: 0.65 },
  hujan_deras: { label: 'Hujan Deras', rainy: true, drops: 320, dim: 0.7, umbrella: false, rainVolume: 1 },
};

export const WEATHER_ORDER: WeatherType[] = ['cerah', 'mendung', 'gerimis', 'hujan', 'hujan_deras'];
const WEIGHTS: Record<WeatherType, number> = { cerah: 42, mendung: 22, gerimis: 16, hujan: 12, hujan_deras: 8 };
export const HEAVY_MIN_GAP_DAYS = 3;

export const isRainy = (w: WeatherType): boolean => WEATHER_INFO[w].rainy;

export const heavyAllowed = (day: number, lastHeavyDay: number): boolean => day > 1 && day - lastHeavyDay >= HEAVY_MIN_GAP_DAYS;

/** Undi cuaca satu hari sesuai bobot dan aturan hujan deras */
export const rollWeather = (day: number, lastHeavyDay: number, rnd: () => number = Math.random): WeatherType => {
  let r = rnd() * 100;
  let pick: WeatherType = 'cerah';
  for (const w of WEATHER_ORDER) {
    r -= WEIGHTS[w];
    if (r < 0) {
      pick = w;
      break;
    }
  }
  if (pick === 'hujan_deras' && !heavyAllowed(day, lastHeavyDay)) pick = 'hujan';
  return pick;
};

/** Perubahan alami di tengah hari: bergeser ke tetangga terdekat (hujan deras tidak pernah muncul mendadak) */
const MIDDAY_NEXT: Record<WeatherType, WeatherType[]> = {
  cerah: ['mendung'],
  mendung: ['cerah', 'gerimis'],
  gerimis: ['mendung', 'hujan'],
  hujan: ['gerimis', 'mendung'],
  hujan_deras: ['hujan'],
};

export const planDayWeather = (day: number, prev: WeatherState, rnd: () => number = Math.random): WeatherState => {
  const current = rollWeather(day, prev.lastHeavyDay, rnd);
  const lastHeavyDay = current === 'hujan_deras' ? day : prev.lastHeavyDay;
  const changes = rnd() < 0.55;
  const opts = MIDDAY_NEXT[current];
  return {
    current,
    day,
    changeAt: changes ? 600 + Math.floor(rnd() * 300) : -1, // 10:00–14:59
    next: changes ? opts[Math.floor(rnd() * opts.length)] : null,
    lastHeavyDay,
  };
};

export const freshWeather = (): WeatherState => ({ current: 'cerah', day: 1, changeAt: -1, next: null, lastHeavyDay: -99 });

/** Nilai visual cuaca yang dihaluskan per frame (dibaca 3D tanpa setState) */
export const weatherRuntime = {
  /** 0..1 redup langit (dihaluskan) */
  dim: 0,
  /** jumlah tetesan saat ini (dihaluskan) */
  drops: 0,
  umbrella: false,
  heavy: false,
  /** 0..1 intensitas kilat yang sedang memudar */
  flash: 0,
  nextFlashAt: 0,
};

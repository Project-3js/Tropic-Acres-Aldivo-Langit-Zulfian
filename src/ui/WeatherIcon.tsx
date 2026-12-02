import { Cloud, CloudDrizzle, CloudLightning, CloudRain } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { WEATHER_INFO } from '../systems/Weather';
import type { WeatherType } from '../types/game';

// Ikon cuaca ringkas di pill jam. Cerah → ikon matahari/senja/bulan bawaan jam tetap tampil.
const COLORS: Record<Exclude<WeatherType, 'cerah'>, string> = {
  mendung: '#7A8794',
  gerimis: '#3E8ED0',
  hujan: '#2F6FB8',
  hujan_deras: '#5B4BC4',
};

export const WEATHER_HINT: Record<WeatherType, string> = {
  cerah: 'Cerah — siram tanaman secara manual',
  mendung: 'Mendung — belum hujan, tanaman tetap perlu disiram',
  gerimis: 'Gerimis — semua tanaman tersiram otomatis, warga berpayung',
  hujan: 'Hujan — semua tanaman tersiram otomatis, warga berpayung',
  hujan_deras: 'Hujan deras — kebun tersiram otomatis, warga berteduh di rumah',
};

export const WeatherGlyph = ({ weather, size = 17 }: { weather: WeatherType; size?: number }) => {
  if (weather === 'cerah') return null;
  const color = COLORS[weather];
  const props = { size, color, strokeWidth: 2.6 };
  if (weather === 'mendung') return <Cloud {...props} fill="#E3E8EE" />;
  if (weather === 'gerimis') return <CloudDrizzle {...props} />;
  if (weather === 'hujan') return <CloudRain {...props} />;
  return <CloudLightning {...props} fill="#E6E1FF" />;
};

/** Ikon cuaca saat ini (null bila cerah, agar ikon waktu bawaan jam yang tampil) */
export const WeatherBadge = () => {
  const weather = useGameStore((s) => s.progress.weather.current);
  if (weather === 'cerah') return null;
  return (
    <span className="weather-badge inline-flex" title={`Cuaca: ${WEATHER_INFO[weather].label}`} aria-label={`Cuaca: ${WEATHER_INFO[weather].label}`}>
      <WeatherGlyph weather={weather} />
    </span>
  );
};

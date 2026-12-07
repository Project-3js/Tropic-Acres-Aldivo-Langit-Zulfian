import { CalendarDays, Flame, TrendingUp } from 'lucide-react';
import { CROPS, KIOSK_TIERS, TREND_MULTIPLIER, kioskPriceMult, trendPrice, yieldLabel } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import type { CropId } from '../types/game';
import { CropIcon } from './CropIcon';
import { ModalShell, WoodButton } from './ModalShell';

const TrendRow = ({ crop, today }: { crop: CropId; today: boolean }) => {
  const def = CROPS[crop];
  const trend = useGameStore((s) => s.progress.marketTrend);
  const owned = useGameStore((s) => s.progress.harvest[crop]);
  const seeds = useGameStore((s) => s.progress.seeds[crop]);
  // v1.8: harga di kios sendiri sudah termasuk bonus Kios Tier 2/3
  const mult = useGameStore((s) => kioskPriceMult(s.farm.kioskTier));
  const boosted = Math.round(def.sellPrice * TREND_MULTIPLIER * mult);
  return (
    <li className="trend-row">
      <CropIcon crop={crop} size={40} />
      <div className="min-w-0 flex-1">
        <p className="trend-row__name font-display text-lg leading-none text-wood">{def.name}</p>
        <p className="trend-row__meta text-xs font-extrabold text-[#8a5a33]">
          {today ? `Siap jual: ${owned}` : `Benih: ${seeds}`} · panen {yieldLabel(crop)} buah · {def.growthSec} dtk
        </p>
      </div>
      <div className="text-right">
        <span className="trend-badge">
          <Flame size={13} /> {today ? 'Lagi Ramai!' : 'Ramai Besok'}
        </span>
        <p className="trend-row__price text-sm font-black">
          <s className="opacity-50">{def.sellPrice}</s> → <span className="text-[#2F7D2B]">{today ? Math.round(trendPrice(crop, trend) * mult) : boosted}</span>
          <span className="text-[11px] font-extrabold opacity-70">/buah</span>
        </p>
      </div>
    </li>
  );
};

export const MarketResearchModal = () => {
  const open = useGameStore((s) => s.modals.research);
  const close = useGameStore((s) => s.closeModal);
  const trend = useGameStore((s) => s.progress.marketTrend);
  const day = useGameStore((s) => s.progress.dayCount);
  const kioskTier = useGameStore((s) => s.farm.kioskTier);
  const bonus = Math.round(KIOSK_TIERS[kioskTier].priceBonus * 100);
  return (
    <ModalShell
      open={open}
      onClose={() => close('research')}
      title="Riset Pasar 📊"
      width="max-w-2xl"
      z={80}
      cardClass="research-modal"
      footer={
        <div className="flex justify-end">
          <WoodButton variant="primary" onClick={() => close('research')} dataTarget="research-close">
            Siap, Mengerti!
          </WoodButton>
        </div>
      }
    >
      {bonus > 0 && (
        <p className="kiosk-bonus-note" data-tutorial-target="research-kiosk-bonus">
          🏪 {KIOSK_TIERS[kioskTier].name}: semua harga jual di kiosmu <b>+{bonus}%</b> (sudah termasuk di harga bawah).
        </p>
      )}
      <div className="trend-grid grid gap-3 sm:grid-cols-2">
        <section className="trend-card trend-card--today">
          <h3 className="trend-card__title">
            <TrendingUp size={18} /> Tren Hari Ini (Hari ke-{day})
          </h3>
          <ul className="space-y-1.5">
            {trend.today.map((c) => (
              <TrendRow key={c} crop={c} today />
            ))}
          </ul>
          <p className="trend-card__hint">Pelanggan paling sering memesan ini hari ini. Harga jual ×1,5 per buah!</p>
        </section>
        <section className="trend-card trend-card--tomorrow">
          <h3 className="trend-card__title">
            <CalendarDays size={18} /> Prediksi Pasar Besok (Hari ke-{day + 1})
          </h3>
          <ul className="space-y-1.5">
            {trend.tomorrow.map((c) => (
              <TrendRow key={c} crop={c} today={false} />
            ))}
          </ul>
          <p className="trend-card__hint">Tips: beli benihnya lebih awal di Pasar Kota, tanam & siram supaya cepat matang — saat trennya tiba, hasil panenmu langsung laku mahal!</p>
        </section>
      </div>
    </ModalShell>
  );
};

import { Flame, Lock, Star } from 'lucide-react';
import { CROPS, CROP_ORDER, UPGRADES, UPGRADE_COST, UPGRADE_ORDER, upgradeValue, yieldLabel } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import type { CropId, UpgradeStat } from '../types/game';
import { CoinIcon, CropIcon } from './CropIcon';
import { ModalShell } from './ModalShell';

const SeedShopCard = ({ crop }: { crop: CropId }) => {
  const def = CROPS[crop];
  const level = useGameStore((s) => s.progress.level);
  const coins = useGameStore((s) => s.progress.coins);
  const owned = useGameStore((s) => s.progress.seeds[crop]);
  const trend = useGameStore((s) => s.progress.marketTrend);
  const buy = useGameStore((s) => s.buySeed);
  const pulse = useGameStore((s) => s.tutorial.active && s.tutorial.step === 'BUY_SEED_IN_TOWN' && def.unlockLevel === 1);
  const locked = def.unlockLevel > level;
  return (
    <div className={`shop-card ${locked ? 'shop-card--locked' : ''} ${pulse ? 'tutorial-pulse' : ''}`}>
      {trend.tomorrow.includes(crop) && !locked && (
        <span className="shop-card__ribbon">
          <Flame size={11} /> Tren Besok
        </span>
      )}
      {trend.today.includes(crop) && !locked && !trend.tomorrow.includes(crop) && (
        <span className="shop-card__ribbon shop-card__ribbon--today">
          <Flame size={11} /> Ramai Hari Ini
        </span>
      )}
      <div className="flex items-center gap-2">
        <CropIcon crop={crop} size={40} />
        <div className="min-w-0">
          <p className="font-display text-lg leading-none text-wood">{def.name}</p>
          <p className="text-[11px] font-extrabold text-[#8a5a33]">
            {def.category} · {def.growthSec} dtk · jual {def.sellPrice}/buah
          </p>
        </div>
      </div>
      <p className="shop-card__yield">Panen: {yieldLabel(crop)} buah sekali panen</p>
      {locked ? (
        <p className="shop-card__lock">
          <Lock size={14} /> Terbuka di Lv. {def.unlockLevel}
        </p>
      ) : (
        <div className="mt-1.5 flex items-center gap-1.5">
          <span className="text-xs font-black">Punya {owned}</span>
          <button
            type="button"
            className="mini-btn ml-auto"
            disabled={coins < def.seedPrice}
            onClick={() => buy(crop, 1)}
            data-tutorial-target={def.unlockLevel === 1 ? 'buy-seed' : undefined}
          >
            +1 · <CoinIcon size={13} /> {def.seedPrice}
          </button>
          <button type="button" className="mini-btn mini-btn--go" disabled={coins < def.seedPrice * 5} onClick={() => buy(crop, 5)}>
            +5 · {def.seedPrice * 5}
          </button>
        </div>
      )}
    </div>
  );
};

export const SeedShopModal = () => {
  const open = useGameStore((s) => s.modals.seedShop);
  const close = useGameStore((s) => s.closeModal);
  const coins = useGameStore((s) => s.progress.coins);
  return (
    <ModalShell open={open} onClose={() => close('seedShop')} title="Toko Benih Buah & Sayur" width="max-w-3xl" z={80} closeTarget="seedshop-close">
      <p className="mb-2 text-sm font-extrabold text-[#8a5a33]">
        Bu Ningsih: “Benih segar, tumbuh subur! Yang berlencana 🔥 lagi dicari pasar.” · Koinmu: {coins.toLocaleString('id-ID')}
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {CROP_ORDER.map((c) => (
          <SeedShopCard key={c} crop={c} />
        ))}
      </div>
    </ModalShell>
  );
};

const UpgradeCard = ({ stat }: { stat: UpgradeStat }) => {
  const def = UPGRADES[stat];
  const lv = useGameStore((s) => s.progress.upgrades[stat]);
  const level = useGameStore((s) => s.progress.level);
  const coins = useGameStore((s) => s.progress.coins);
  const buy = useGameStore((s) => s.buyUpgrade);
  const maxed = lv >= 5;
  const next = lv + 1;
  const cost = maxed ? 0 : UPGRADE_COST[next];
  const needLevel = !maxed && level < next;
  return (
    <div className="upgrade-card">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg leading-none text-wood">{def.name}</p>
        <span className="upgrade-stars" aria-label={`Lv. ${lv} dari 5`}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Star key={i} size={14} fill={i <= lv ? '#FFC83D' : 'none'} strokeWidth={2.4} />
          ))}
        </span>
      </div>
      <p className="text-xs font-extrabold text-[#8a5a33]">{def.description}</p>
      <p className="mt-1 text-sm font-black">
        Lv. {lv}: {def.format(upgradeValue(stat, lv))}
        {!maxed && (
          <span className="text-[#2F7D2B]">
            {' '}
            → Lv. {next}: {def.format(upgradeValue(stat, next))}
          </span>
        )}
      </p>
      <button
        type="button"
        className="mini-btn mini-btn--go mt-1.5 w-full justify-center"
        disabled={maxed || needLevel || coins < cost}
        onClick={() => buy(stat)}
      >
        {maxed ? 'Sudah Maksimal' : needLevel ? `Butuh Level Pemain ${next}` : `Upgrade · ${cost} Koin`}
      </button>
    </div>
  );
};

export const UpgradeShopModal = () => {
  const open = useGameStore((s) => s.modals.upgradeShop);
  const close = useGameStore((s) => s.closeModal);
  const level = useGameStore((s) => s.progress.level);
  return (
    <ModalShell open={open} onClose={() => close('upgradeShop')} title="Bengkel & Pelatihan Tani" width="max-w-2xl" z={80} closeTarget="upgradeshop-close">
      <p className="mb-2 text-sm font-extrabold text-[#8a5a33]">
        Mas Joko: “Latih tenaga, rawat alat, panen makin cepat!” · Level Pemain: {level}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {UPGRADE_ORDER.map((s) => (
          <UpgradeCard key={s} stat={s} />
        ))}
      </div>
    </ModalShell>
  );
};

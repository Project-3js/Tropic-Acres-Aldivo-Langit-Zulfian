import { Check, Flame, Hammer, Home, Lock, Star, Store, UserRound } from 'lucide-react';
import { useEffect } from 'react';
import { BUILDING_INFO, CROPS, CROP_ORDER, TUT_SEED_GOAL, UPGRADES, UPGRADE_COST, UPGRADE_ORDER, basketCapacity, upgradeValue, yieldLabel } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import type { BuildingKind, BuildingTier, CropId, UpgradeStat } from '../types/game';
import { CoinIcon, CropIcon } from './CropIcon';
import { ModalShell } from './ModalShell';
import { TutGoals } from './TutorialOverlay';

const SeedShopCard = ({ crop }: { crop: CropId }) => {
  const def = CROPS[crop];
  const level = useGameStore((s) => s.progress.level);
  const coins = useGameStore((s) => s.progress.coins);
  const owned = useGameStore((s) => s.progress.seeds[crop]);
  const trend = useGameStore((s) => s.progress.marketTrend);
  const buy = useGameStore((s) => s.buySeed);
  // v1.23: tutorial beli 6 Wortel + 6 Tomat → kartu yang masih kurang berdenyut
  const pulse = useGameStore((s) => s.tutorial.active && s.tutorial.step === 'BUY_SEED_IN_TOWN' && (crop === 'wortel' || crop === 'tomat') && s.progress.seeds[crop] < TUT_SEED_GOAL);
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
      <div className="shop-card__head flex items-center gap-2">
        <CropIcon crop={crop} size={40} />
        <div className="min-w-0">
          <p className="shop-card__name font-display text-lg leading-none text-wood">{def.name}</p>
          <p className="shop-card__meta text-[11px] font-extrabold text-[#8a5a33]">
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
        <div className="shop-card__buy mt-1.5 flex items-center gap-1.5">
          <span className="text-xs font-black">Punya {owned}</span>
          <button
            type="button"
            className="mini-btn ml-auto"
            disabled={coins < def.seedPrice}
            onClick={() => buy(crop, 1)}
            data-tutorial-target={`buy-seed-${crop}-1`}
          >
            +1 · <CoinIcon size={13} /> {def.seedPrice}
          </button>
          <button type="button" className="mini-btn mini-btn--go" disabled={coins < def.seedPrice * 5} onClick={() => buy(crop, 5)} data-tutorial-target={`buy-seed-${crop}-5`}>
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
  const tutBuy = useGameStore((s) => s.tutorial.active && s.tutorial.step === 'BUY_SEED_IN_TOWN');
  return (
    <ModalShell open={open} onClose={() => close('seedShop')} title="Toko Benih Buah & Sayur" width="max-w-3xl" z={80} closeTarget="seedshop-close" cardClass="seedshop-modal">
      <p className="shop-intro mb-2 text-sm font-extrabold text-[#8a5a33]">
        Bu Ningsih: “Benih segar, tumbuh subur! Yang berlencana 🔥 lagi dicari pasar.” · Koinmu: {coins.toLocaleString('id-ID')}
      </p>
      {tutBuy && (
        <div className="shop-tutgoal" data-shop-tutgoal="1">
          <span>Belanja tutorial:</span>
          <TutGoals step="BUY_SEED_IN_TOWN" compact />
        </div>
      )}
      <div className="seed-grid grid grid-cols-1 gap-2 sm:grid-cols-3">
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
        <p className="upgrade-card__name font-display text-lg leading-none text-wood">{def.name}</p>
        <span className="upgrade-stars" aria-label={`Lv. ${lv} dari 5`}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Star key={i} size={14} fill={i <= lv ? '#FFC83D' : 'none'} strokeWidth={2.4} />
          ))}
        </span>
      </div>
      <p className="upgrade-card__desc text-xs font-extrabold text-[#8a5a33]">{def.description}</p>
      <p className="upgrade-card__lv mt-1 text-sm font-black">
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

// ----------------------------------------------------------------------------
// v1.8 — Upgrade Bangunan: Rumah & Kios Tier 1 → 2 → 3
// ----------------------------------------------------------------------------
const BuildingCard = ({ kind }: { kind: BuildingKind }) => {
  const info = BUILDING_INFO[kind];
  const tier = useGameStore((s) => (kind === 'house' ? s.farm.houseTier : s.farm.kioskTier));
  const level = useGameStore((s) => s.progress.level);
  const coins = useGameStore((s) => s.progress.coins);
  const buy = useGameStore((s) => s.buyBuildingUpgrade);
  const cur = info.tiers[tier];
  const maxed = tier >= 3;
  const next = info.tiers[(maxed ? 3 : tier + 1) as BuildingTier];
  const needLevel = !maxed && level < next.level;
  const short = !maxed && coins < next.cost;
  return (
    <div className={`building-card building-card--${kind}`} data-tutorial-target={`building-${kind}`}>
      <div className="building-card__head">
        <span className="building-card__icon">{kind === 'house' ? <Home size={22} strokeWidth={2.6} /> : <Store size={22} strokeWidth={2.6} />}</span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg leading-none text-wood">{info.label}</p>
          <p className="building-card__now">
            Sekarang: <b>Tier {tier} · {cur.name}</b>
          </p>
        </div>
      </div>
      <ol className="tier-track" aria-label={`${info.label} Tier ${tier} dari 3`}>
        {([1, 2, 3] as BuildingTier[]).map((t) => (
          <li key={t} className={`tier-step ${t <= tier ? 'tier-step--on' : ''} ${t === tier + 1 ? 'tier-step--next' : ''}`}>
            <span className="tier-step__dot">{t <= tier ? <Check size={12} strokeWidth={3.4} /> : t}</span>
            <span className="tier-step__name">{info.tiers[t].name}</span>
          </li>
        ))}
      </ol>
      <ul className="building-card__perks">
        {cur.perks.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {!maxed && (
        <div className="building-card__next">
          <p className="building-card__next-title">
            Tier {next.tier} · {next.name}
          </p>
          <p className="building-card__look">{next.look}</p>
          <ul className="building-card__perks building-card__perks--next">
            {next.perks.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <button
        type="button"
        className="mini-btn mini-btn--go mt-1.5 w-full justify-center"
        disabled={maxed || needLevel || short}
        onClick={() => buy(kind)}
        data-tutorial-target={`building-buy-${kind}`}
      >
        {maxed ? (
          'Sudah Tier Tertinggi'
        ) : needLevel ? (
          <>
            <Lock size={13} /> Butuh Level Pemain {next.level}
          </>
        ) : (
          <>
            <Hammer size={14} /> Upgrade ke Tier {next.tier} · <CoinIcon size={13} /> {next.cost.toLocaleString('id-ID')}
          </>
        )}
      </button>
    </div>
  );
};

const BuildingTab = () => {
  const level = useGameStore((s) => s.progress.level);
  const houseTier = useGameStore((s) => s.farm.houseTier);
  return (
    <>
      <p className="shop-intro mb-2 text-sm font-extrabold text-[#8a5a33]">
        Mas Joko: “Rumah & kios yang lebih bagus = keranjang lebih lega & dagangan lebih laku!” · Kapasitas keranjangmu: <b>{basketCapacity(level, houseTier)}</b>
      </p>
      <div className="grid gap-2 sm:grid-cols-2" data-guide-id="building-list">
        <BuildingCard kind="house" />
        <BuildingCard kind="kiosk" />
      </div>
    </>
  );
};

export const UpgradeShopModal = () => {
  const open = useGameStore((s) => s.modals.upgradeShop);
  const close = useGameStore((s) => s.closeModal);
  const level = useGameStore((s) => s.progress.level);
  const tab = useGameStore((s) => s.uiTabs.shop);
  const setUiTab = useGameStore((s) => s.setUiTab);
  const setTab = (t: 'char' | 'building') => setUiTab('shop', t);
  useEffect(() => {
    if (open) useGameStore.getState().setUiTab('shop', 'char');
  }, [open]);
  return (
    <ModalShell
      open={open}
      onClose={() => close('upgradeShop')}
      title="Bengkel & Pelatihan Tani"
      width="max-w-2xl"
      z={80}
      closeTarget="upgradeshop-close"
      cardClass={`upgrade-modal upgrade-modal--${tab}`}
      tabs={
        <div className="modal-tabs" role="tablist" aria-label="Menu Bengkel">
          <button type="button" role="tab" aria-selected={tab === 'char'} className={`modal-tab ${tab === 'char' ? 'modal-tab--on' : ''}`} onClick={() => setTab('char')} data-guide-id="shop-tab-char">
            <UserRound size={15} /> Upgrade Karakter
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'building'}
            className={`modal-tab ${tab === 'building' ? 'modal-tab--on' : ''}`}
            onClick={() => setTab('building')}
            data-tutorial-target="tab-building"
            data-guide-id="shop-tab-building"
          >
            <Home size={15} /> Upgrade Bangunan
          </button>
        </div>
      }
    >
      {tab === 'building' ? (
        <BuildingTab />
      ) : (
        <>
          <p className="shop-intro mb-2 text-sm font-extrabold text-[#8a5a33]">
            Mas Joko: “Latih tenaga, rawat alat, panen makin cepat!” · Level Pemain: {level}
          </p>
          <div className="grid gap-2 sm:grid-cols-2" data-guide-id="upgrade-char-list">
            {UPGRADE_ORDER.map((s) => (
              <UpgradeCard key={s} stat={s} />
            ))}
          </div>
        </>
      )}
    </ModalShell>
  );
};

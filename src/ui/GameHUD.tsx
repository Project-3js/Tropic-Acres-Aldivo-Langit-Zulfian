import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Axe,
  BarChart3,
  BedDouble,
  Bike,
  Footprints,
  LocateFixed,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  Moon,
  Sunset,
  Wrench,
  Droplets,
  Egg,
  PawPrint,
  Sparkles,
  HeartHandshake,
  Heart,
  Info,
  Home,
  Hourglass,
  Map as MapIcon,
  Paintbrush,
  Pause,
  ShoppingBasket,
  Smartphone,
  Sprout,
  Store,
  Sun,
  Waves,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CropIcon } from './CropIcon';
import {
  CROPS,
  CROP_ORDER,
  DAY_START,
  EXP_REWARD,
  HOUSE_TIERS,
  KIOSK_CLOSE,
  KIOSK_TIERS,
  LEVEL_EXP,
  UPGRADES,
  UPGRADE_ORDER,
  basketCapacity,
  cropsUnlockedAt,
  formatClock,
  levelProgress,
  upgradeValue,
  MAX_LEVEL,
  yieldLabel,
  COOP_UNLOCK_LEVEL,
  EGG_PRICE,
  FERTILIZERS,
  FERTILIZER_ORDER,
  isMarketDay,
} from '../data/catalog';
import type { FertilizerKind } from '../types/game';
import { cropProgress, secondsLeft } from '../systems/CropMath';
import { objectMapOf } from '../systems/FarmIndex';
import { RestockBanner } from './RestockBanner';
import { bigModalOpen, kioskIsOpen, tutorialHidden, useGameStore } from '../store/useGameStore';
import { registerHoldRing, startWaterHold, stopWaterHold } from '../systems/Gestures';
import { cameraRuntime, emitParticles, envRuntime, focusOnPlayer, holdRuntime, inputRuntime, playActionAnim } from '../systems/runtime';
import { SoundEngine } from '../systems/SoundEngine';
import type { CropId, InteractionKind, ReminderKind, TutorialStep } from '../types/game';
import { CoinIcon, DropIcon } from './CropIcon';
import { DecorPanel } from './DecorPanel';
import { DISTRICT_OPEN_LEVEL, DISTRICT_UNLOCK_LEVEL, HARVESTER_UNLOCK_LEVEL } from '../data/workers';
import { localDayKey } from '../services/onlineIdentity';
import { SideRail } from './SideRail';
import { WEATHER_HINT, WeatherBadge, WeatherGlyph } from './WeatherIcon';
import { WEATHER_INFO } from '../systems/Weather';
import { FullscreenToggle } from './FullscreenToggle';

const ACTION_ICONS: Record<InteractionKind, ReactNode> = {
  plant: <Sprout size={34} strokeWidth={2.6} />,
  water: <Droplets size={34} strokeWidth={2.6} />,
  harvest: <ShoppingBasket size={34} strokeWidth={2.6} />,
  growing: <Hourglass size={32} strokeWidth={2.6} />,
  fetch_water: <Waves size={34} strokeWidth={2.6} />,
  sleep: <BedDouble size={34} strokeWidth={2.6} />,
  clear: <Axe size={34} strokeWidth={2.6} />,
  serve: <Store size={34} strokeWidth={2.6} />,
  help_water: <HeartHandshake size={34} strokeWidth={2.6} />,
  ride_motor: <Bike size={34} strokeWidth={2.6} />,
  ride_home: <Bike size={34} strokeWidth={2.6} />,
  kiosk_toggle: <Store size={32} strokeWidth={2.6} />,
  research_board: <BarChart3 size={32} strokeWidth={2.6} />,
  seed_shop: <Sprout size={34} strokeWidth={2.6} />,
  upgrade_shop: <Wrench size={32} strokeWidth={2.6} />,
  town_chat: <MessageCircle size={32} strokeWidth={2.6} />,
  talk_paktani: <MessageCircle size={32} strokeWidth={2.6} />,
  pet: <PawPrint size={34} strokeWidth={2.6} />,
  eggs: <Egg size={34} strokeWidth={2.6} />,
  kiosk_counter: <Store size={32} strokeWidth={2.6} />,
};

/** Sub-teks instruksi mikro di bawah label tombol Aksi */
const ACTION_HINT: Record<InteractionKind, string> = {
  plant: 'Geser',
  water: 'Tahan',
  harvest: 'Ketuk',
  growing: 'Tunggu',
  fetch_water: 'Isi ember',
  sleep: 'Ganti hari',
  clear: 'Pilih paket',
  serve: 'Layani',
  help_water: 'Bantu',
  ride_motor: 'Pergi',
  ride_home: 'Pilih Tujuan',
  kiosk_toggle: 'Buka / Layani',
  research_board: 'Lihat tren',
  seed_shop: 'Belanja',
  upgrade_shop: 'Upgrade',
  town_chat: 'Ngobrol',
  talk_paktani: 'Bicara',
  pet: 'Ketuk · +10% jalan',
  eggs: 'Ke keranjang',
  kiosk_counter: 'Etalase',
};

const actionText = (it: { kind: InteractionKind; label: string; enabled: boolean }): { title: string; hint: string } => {
  switch (it.kind) {
    case 'water':
      return { title: it.label.replace('Tahan ', ''), hint: it.enabled ? 'Tahan' : 'Ember kosong' };
    case 'ride_motor':
    case 'ride_home':
      return { title: 'Naik Motor', hint: 'Pilih Tujuan' };
    case 'fetch_water':
      return it.enabled ? { title: 'Ambil Air', hint: 'Isi ember' } : { title: 'Air Penuh', hint: 'Siap siram' };
    case 'kiosk_toggle':
      if (!it.enabled) return { title: 'Kios', hint: 'Buka 06:00' };
      return it.label.startsWith('Tutup') ? { title: 'Kios', hint: 'Tutup' } : { title: 'Kios', hint: 'Buka / Layani' };
    case 'serve':
      return { title: 'Kios', hint: it.enabled ? 'Layani' : 'Stok kurang' };
    case 'kiosk_counter': {
      // v1.18: "Jaga Kios · 2 pelanggan menunggu"
      const [title, hint] = it.label.split(' · ');
      return { title, hint: hint ?? 'Etalase' };
    }
    case 'harvest':
      return it.enabled ? { title: it.label, hint: 'Ketuk' } : { title: 'Keranjang', hint: 'Penuh · jual dulu' };
    case 'eggs':
      if (it.enabled) return { title: it.label, hint: 'Ke keranjang' };
      return it.label === 'Keranjang Penuh' ? { title: 'Keranjang', hint: 'Penuh · jual dulu' } : { title: 'Kandang Ayam', hint: 'Telur tiap pagi' };
    default:
      return { title: it.label, hint: ACTION_HINT[it.kind] };
  }
};

const ACTION_STEPS: TutorialStep[] = ['GO_TO_MOTORBIKE', 'BUY_SEED_IN_TOWN', 'RETURN_HOME_MOTORBIKE', 'INTERACTIVE_PLANT', 'INTERACTIVE_WATER', 'HARVEST_CROPS', 'HARVEST_AND_SELL', 'SLEEP_NEXT_DAY'];

// ----------------------------------------------------------------------------
// Bar atas
// ----------------------------------------------------------------------------
const CoinPill = () => {
  const coins = useGameStore((s) => s.progress.coins);
  return (
    <div className="hud-pill" title="Koin — untuk benih, upgrade, perluas lahan & pekerja" data-tutorial-target="coin-pill">
      <CoinIcon size={22} />
      <motion.span key={coins} initial={{ scale: 1.35, color: '#C77C00' }} animate={{ scale: 1, color: '#5C3A1C' }} className="hud-pill__value">
        {coins.toLocaleString('id-ID')}
      </motion.span>
    </div>
  );
};

const WaterPill = () => {
  const water = useGameStore((s) => s.progress.water);
  const max = useGameStore((s) => s.progress.waterMax);
  return (
    <div className="hud-pill" title="Air di ember — isi di Sumur, dipakai untuk menyiram" data-tutorial-target="water-pill">
      <DropIcon size={20} fill={water > 0 ? '#3EC5E8' : '#B9C7CC'} />
      <span className="hud-pill__value">
        {water}/{max}
      </span>
      <span className="water-bar" aria-hidden="true">
        <span className="water-bar__fill" style={{ width: `${(water / max) * 100}%` }} />
      </span>
    </div>
  );
};

const BasketPill = () => {
  const harvest = useGameStore((s) => s.progress.harvest);
  const open = useGameStore((s) => s.modals.inventory);
  // v1.8: kapasitas keranjang (40 + 10×Level + bonus Rumah) — kebun yang dikunjungi tidak memengaruhi
  const cap = useGameStore((s) => basketCapacity(s.progress.level, s.farm.houseTier));
  const eggs = useGameStore((s) => s.progress.eggs);
  const golden = useGameStore((s) => CROP_ORDER.reduce((a, c) => a + s.progress.goldenHarvest[c], 0));
  const total = CROP_ORDER.reduce((a, c) => a + harvest[c], 0) + eggs;
  const full = total >= cap;
  const near = !full && total >= cap * 0.85;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      className={`hud-pill hud-pill--button ${open ? 'hud-pill--active' : ''} ${full ? 'hud-pill--full' : near ? 'hud-pill--near' : ''}`}
      onClick={() => {
        const st = useGameStore.getState();
        SoundEngine.unlock();
        if (open) st.closeModal('inventory');
        else st.openModal('inventory');
      }}
      title={`Keranjang panen ${total}/${cap}${full ? ' — PENUH, jual dulu di kios' : ''} — ketuk untuk melihat hasil panen & stok benih`}
      aria-label={`Keranjang panen ${total} dari ${cap}${full ? ', penuh' : ''}`}
      data-tutorial-target="basket-pill"
      data-guide-id="basket-pill"
    >
      <ShoppingBasket size={20} className="text-wood" />
      <span className="hud-pill__value">
        {total}
        <span className="hud-pill__cap">/{cap}</span>
      </span>
      {golden > 0 && (
        <span className="basket-gold-dot" title={`${golden} hasil Panen Emas ✨`} aria-hidden="true">
          ✨
        </span>
      )}
    </motion.button>
  );
};

const ModeSwitcher = () => {
  const mode = useGameStore((s) => s.mode);
  const setMode = useGameStore((s) => s.setMode);
  const pulseDecor = false;
  const items: Array<{ id: 'play' | 'decor' | 'visit'; label: string; icon: ReactNode }> = [
    { id: 'play', label: 'Main', icon: <Sprout size={17} /> },
    { id: 'decor', label: 'Dekor', icon: <Paintbrush size={17} /> },
    { id: 'visit', label: 'Kunjungi', icon: <MapIcon size={17} /> },
  ];
  return (
    <div className="mode-switch" role="tablist" data-tutorial-target="mode-switch">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="tab"
          aria-selected={mode === it.id}
          className={`mode-switch__item ${mode === it.id ? 'mode-switch__item--on' : ''} ${it.id === 'decor' && pulseDecor ? 'tutorial-pulse' : ''}`}
          data-tutorial-target={`mode-${it.id}`}
          data-guide-id={it.id === 'decor' ? 'hud-decor-btn' : `mode-${it.id}`}
          onClick={() => {
            SoundEngine.unlock();
            setMode(it.id);
          }}
        >
          {it.icon}
          <span className="mode-switch__label">{it.label}</span>
        </button>
      ))}
    </div>
  );
};

const VisitControls = () => {
  const visitFarm = useGameStore((s) => s.visitFarm);
  const online = useGameStore((s) => s.visitOnline);
  // kebun online: Like 1× per hari (tidak bisa dibatalkan); kebun contoh: suka/batal suka
  const liked = useGameStore((s) =>
    s.visitFarm ? (s.visitOnline ? s.progress.online.likedOn[s.visitOnline.code] === localDayKey() : s.progress.likedFarmIds.includes(s.visitFarm.farmId)) : false,
  );
  const watered = useGameStore((s) => (s.visitOnline ? s.progress.online.wateredOn[s.visitOnline.code] === localDayKey() : false));
  const toggleLike = useGameStore((s) => s.toggleLike);
  const helpWaterOnline = useGameStore((s) => s.helpWaterOnline);
  const goHome = useGameStore((s) => s.goHome);
  if (!visitFarm) return null;
  return (
    <div className="flex items-center gap-2">
      {online && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.85 }}
          className={`like-btn water-help-btn ${watered ? 'water-help-btn--done' : ''}`}
          onClick={() => {
            SoundEngine.unlock();
            void helpWaterOnline();
          }}
          aria-label={watered ? 'Sudah membantu menyiram hari ini' : 'Bantu Siram kebun teman'}
          title={watered ? 'Sudah membantu menyiram hari ini' : 'Bantu Siram 💧 (+20 Koin & +5 EXP, 1× per hari)'}
          data-help-water-online
        >
          <Droplets size={19} strokeWidth={2.6} />
          <span className="visit-label">{watered ? 'Tersiram' : 'Bantu Siram'}</span>
        </motion.button>
      )}
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        className={`like-btn ${liked ? 'like-btn--on' : ''}`}
        onClick={() => {
          SoundEngine.unlock();
          toggleLike();
        }}
        aria-pressed={liked}
        aria-label={liked ? (online ? 'Sudah memberi Like hari ini' : 'Batal suka') : 'Beri Like kebun ini'}
        title={liked ? (online ? 'Sudah memberi Like hari ini' : 'Batal suka') : online ? 'Beri Like ❤️ (1× per hari)' : 'Suka kebun ini'}
        data-like-btn
      >
        <Heart size={20} fill={liked ? 'currentColor' : 'none'} strokeWidth={2.6} />
        <span>{visitFarm.likes}</span>
      </motion.button>
      <motion.button type="button" whileTap={{ scale: 0.92 }} className="btn-wood btn-green btn-compact" onClick={() => goHome()}>
        <Home size={18} /> <span className={online ? 'visit-label' : 'hide-xs'}>Pulang{online ? '' : ' ke Kebunku'}</span>
      </motion.button>
    </div>
  );
};

const LevelBadge = () => {
  const level = useGameStore((s) => s.progress.level);
  const exp = useGameStore((s) => s.progress.exp);
  const open = useGameStore((s) => s.hudPop === 'level');
  const setHudPop = useGameStore((s) => s.setHudPop);
  const pct = levelProgress(level, exp) * 100;
  return (
    <button
      type="button"
      className={`lv-row lv-row--btn ${open ? 'lv-row--on' : ''}`}
      title="Ketuk untuk melihat progres level & upgrade"
      aria-label={`Level ${level}, ketuk untuk detail`}
      aria-expanded={open}
      onClick={() => {
        SoundEngine.unlock();
        setHudPop(open ? null : 'level');
      }}
    >
      <span className="lv-badge">Lv. {level}</span>
      <span className="exp-bar" aria-hidden="true">
        <span className="exp-bar__fill" style={{ width: `${pct}%` }} />
      </span>
    </button>
  );
};

/** Pop-up ringkas: progres EXP, yang terbuka di level berikutnya, & stat upgrade karakter */
const LevelPopover = () => {
  const open = useGameStore((s) => s.hudPop === 'level');
  const level = useGameStore((s) => s.progress.level);
  const exp = useGameStore((s) => s.progress.exp);
  const upgrades = useGameStore((s) => s.progress.upgrades);
  const houseTier = useGameStore((s) => s.farm.houseTier);
  const kioskTier = useGameStore((s) => s.farm.kioskTier);
  const setHudPop = useGameStore((s) => s.setHudPop);
  const maxed = level >= MAX_LEVEL;
  const need = maxed ? 0 : LEVEL_EXP[level + 1] - exp;
  const nextCrops = maxed ? [] : cropsUnlockedAt(level + 1);
  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="hud-pop-catcher" onPointerDown={() => setHudPop(null)} />
          <motion.div className="hud-pop hud-pop--level" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} role="dialog" aria-label="Progres level">
            <div className="hud-pop__head">
              <span className="lv-badge">Lv. {level}</span>
              <b>{maxed ? 'Level tertinggi!' : `${exp.toLocaleString('id-ID')} / ${LEVEL_EXP[level + 1].toLocaleString('id-ID')} EXP`}</b>
              <button type="button" className="icon-btn icon-btn--sm ml-auto" onClick={() => setHudPop(null)} aria-label="Tutup">
                <X size={14} strokeWidth={3} />
              </button>
            </div>
            <span className="hud-pop__bar">
              <span style={{ width: `${levelProgress(level, exp) * 100}%` }} />
            </span>
            {!maxed && (
              <p className="hud-pop__line">
                Butuh <b>{need.toLocaleString('id-ID')} EXP</b> lagi. Dapatkan EXP: tanam +1–2, siram +{EXP_REWARD.water}, panen +2–4 (Emas +{EXP_REWARD.golden}), layani +
                {EXP_REWARD.serve}–{EXP_REWARD.serveTrend} (VIP +10–12), tugas harian & elus hewan.
              </p>
            )}
            {!maxed && (
              <div className="hud-pop__line hud-pop__unlock">
                <span>Terbuka di Lv. {level + 1}:</span>
                {nextCrops.map((c) => (
                  <span key={c} className="hud-pop__chip">
                    <CropIcon crop={c} size={18} /> {CROPS[c].name}
                  </span>
                ))}
                {level + 1 === DISTRICT_OPEN_LEVEL && <span className="hud-pop__chip">Balai Tani · Pupuk & Hewan</span>}
                {level + 1 === COOP_UNLOCK_LEVEL && <span className="hud-pop__chip">Kandang Ayam</span>}
                {level + 1 === DISTRICT_UNLOCK_LEVEL && <span className="hud-pop__chip">Rekrut Pekerja</span>}
                {level + 1 === HOUSE_TIERS[2].level && <span className="hud-pop__chip">Rumah & Kios Tier 2</span>}
                {level + 1 === HARVESTER_UNLOCK_LEVEL && <span className="hud-pop__chip">Rina si Pemanen · Tier 3</span>}
                {level + 1 <= 5 && <span className="hud-pop__chip">Upgrade Lv. {level + 1}</span>}
                <span className="hud-pop__chip">Keranjang +10</span>
              </div>
            )}
            <p className="hud-pop__sub">Bangunan (Bengkel Pasar Kota → Upgrade Bangunan):</p>
            <ul className="hud-pop__stats" data-tutorial-target="pop-buildings">
              <li>
                <span>Rumah Tier {houseTier}</span>
                <b>
                  {HOUSE_TIERS[houseTier].name} · Keranjang {basketCapacity(level, houseTier)}
                  {HOUSE_TIERS[houseTier].wakeExp > 0 ? ` · +${HOUSE_TIERS[houseTier].wakeExp} EXP bangun` : ''}
                </b>
              </li>
              <li>
                <span>Kios Tier {kioskTier}</span>
                <b>
                  {KIOSK_TIERS[kioskTier].name} · {KIOSK_TIERS[kioskTier].slots} antrean
                  {KIOSK_TIERS[kioskTier].priceBonus > 0 ? ` · +${Math.round(KIOSK_TIERS[kioskTier].priceBonus * 100)}% harga` : ''}
                </b>
              </li>
            </ul>
            <p className="hud-pop__sub">Upgrade karakter (Bengkel Pasar Kota):</p>
            <ul className="hud-pop__stats">
              {UPGRADE_ORDER.map((u) => (
                <li key={u}>
                  <span>{UPGRADES[u].name}</span>
                  <b>
                    Lv. {upgrades[u]} · {UPGRADES[u].format(upgradeValue(u, upgrades[u]))}
                  </b>
                </li>
              ))}
            </ul>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

/** <html data-hudpop> saat popover HUD terbuka → toast naik ke tepi atas (tidak menimpa popover) */
const HudPopFlag = () => {
  const open = useGameStore((s) => s.hudPop !== null);
  useEffect(() => {
    const root = document.documentElement;
    if (open) root.dataset.hudpop = '1';
    else delete root.dataset.hudpop;
    return () => {
      delete root.dataset.hudpop;
    };
  }, [open]);
  return null;
};

/** Tooltip 1 baris saat pill Jam/Cuaca diketuk */
const WeatherTip = () => {
  const open = useGameStore((s) => s.hudPop === 'weather');
  const weather = useGameStore((s) => s.progress.weather.current);
  const market = useGameStore((s) => isMarketDay(s.progress.dayCount));
  const setHudPop = useGameStore((s) => s.setHudPop);
  useEffect(() => {
    if (!open) return undefined;
    const t = window.setTimeout(() => useGameStore.getState().setHudPop(null), 5000);
    return () => window.clearTimeout(t);
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="hud-pop-catcher" onPointerDown={() => setHudPop(null)} />
          <motion.div className="hud-pop hud-pop--weather" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status">
            <span className="hud-pop__wx">{weather === 'cerah' ? <Sun size={16} color="#E0A100" /> : <WeatherGlyph weather={weather} size={16} />}</span>
            <span>
              <b>{WEATHER_INFO[weather].label}:</b> {WEATHER_HINT[weather].split(' — ')[1] ?? WEATHER_HINT[weather]}. Kios buka 06:00–18:59.
              {market && (
                <span className="hud-pop__market" data-market-tip>
                  <b>🎪 Hari Pasar Raya:</b> pelanggan +40% lebih sering, VIP 35%, semua penjualan kios +25%!
                </span>
              )}
            </span>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

/**
 * Jam HUD: dibaca dari envRuntime.clock (menit kontinu) tiap 250 ms dan ditulis langsung ke DOM
 * via ref. Resolusi 1 menit (06:00, 06:01, …) tanpa me-render ulang komponen React atau Canvas.
 */
const ClockPill = () => {
  const visit = useGameStore((s) => s.mode === 'visit');
  const open = useGameStore((s) => kioskIsOpen(s));
  const toggleKiosk = useGameStore((s) => s.toggleKiosk);
  // v1.14: langkah tutorial "Buka / Tutup Kios" → lencana berdenyut lembut
  const kioskHi = useGameStore((s) => s.tutorial.active && s.tutorial.step === 'KIOSK_CHOICE');
  const weather = useGameStore((s) => s.progress.weather.current);
  const market = useGameStore((s) => isMarketDay(s.progress.dayCount));
  const pillRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const sunRef = useRef<HTMLSpanElement>(null);
  const sunsetRef = useRef<HTMLSpanElement>(null);
  const moonRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const apply = (m: number) => {
      if (timeRef.current) timeRef.current.textContent = formatClock(m);
      const night = m >= KIOSK_CLOSE || m < DAY_START;
      pillRef.current?.classList.toggle('clock-pill--night', night);
      if (sunRef.current) sunRef.current.hidden = night || m >= 960;
      if (sunsetRef.current) sunsetRef.current.hidden = night || m < 960;
      if (moonRef.current) moonRef.current.hidden = !night;
    };
    let last = -1;
    const tick = () => {
      const m = Math.floor(envRuntime.clock) % 1440;
      if (m === last) return;
      last = m;
      apply(m);
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div
      ref={pillRef}
      className={`hud-pill clock-pill clock-pill--tap ${weather !== 'cerah' ? 'clock-pill--wx' : ''}`}
      title={`Jam in-game · Cuaca: ${WEATHER_INFO[weather].label}. ${WEATHER_HINT[weather]}${market ? ' · 🎪 Hari Pasar Raya!' : ''}`}
      data-weather={weather}
      data-tutorial-target="clock-pill"
      role="button"
      tabIndex={0}
      aria-label={`Jam dan cuaca ${WEATHER_INFO[weather].label}, ketuk untuk info`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('.kiosk-chip')) return;
        SoundEngine.unlock();
        const st = useGameStore.getState();
        st.setHudPop(st.hudPop === 'weather' ? null : 'weather');
      }}
    >
      <WeatherBadge />
      <span ref={sunRef} className="inline-flex tod-icon">
        <Sun size={17} />
      </span>
      <span ref={sunsetRef} className="inline-flex tod-icon" hidden>
        <Sunset size={17} />
      </span>
      <span ref={moonRef} className="inline-flex tod-icon" hidden>
        <Moon size={17} />
      </span>
      <span ref={timeRef} className="hud-pill__value">
        06:00
      </span>
      {weather !== 'cerah' && <span className="weather-label">{WEATHER_INFO[weather].label}</span>}
      {market && (
        <span className="market-chip" title="Hari Pasar Raya! Ketuk untuk info" data-market-badge data-guide-id="market-badge">
          🎪<span className="market-chip__text"> Pasar Raya</span>
        </span>
      )}
      {/* v1.14 — tombol BUKA/TUTUP kios: affordance jelas + area sentuh lebih luas (::before) */}
      <button
        type="button"
        className={`kiosk-chip ${open ? 'kiosk-chip--open' : ''} ${kioskHi ? 'kiosk-chip--hi' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          SoundEngine.unlock();
          toggleKiosk();
        }}
        disabled={visit}
        aria-pressed={open}
        title={open ? 'Kios BUKA — ketuk untuk menutup kios' : 'Kios TUTUP — ketuk untuk membuka kios'}
        aria-label={open ? 'Kios buka, ketuk untuk menutup' : 'Kios tutup, ketuk untuk membuka'}
        data-guide-id="hud-kiosk-toggle"
        data-tutorial-target="hud-kiosk-toggle"
      >
        <Store size={11} strokeWidth={3} aria-hidden="true" />
        <span className="kiosk-chip__text">{open ? 'BUKA' : 'TUTUP'}</span>
      </button>
    </div>
  );
};

/** Teks mengambang (+Koin, +XP): 1 layer HUD 2D; posisi layar dihitung sekali saat muncul */
export const FloatingTextLayer = () => {
  const items = useGameStore((s) => s.floatingTexts);
  return (
    <div className="float-layer" aria-hidden="true">
      {items.map((f) => (
        <div key={f.id} className="float-anchor" style={{ left: f.sx, top: f.sy }}>
          <div className="float-text" style={{ color: f.color }}>
            {f.text}
          </div>
        </div>
      ))}
    </div>
  );
};

const ResearchButton = () => {
  const openResearch = useGameStore((s) => s.openResearch);
  const fresh = useGameStore((s) => s.researchSeenDay !== s.progress.dayCount);
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.88 }}
      className="labeled-btn research-btn"
      data-tutorial-target="research"
      onClick={() => {
        SoundEngine.unlock();
        openResearch();
      }}
      title={fresh ? 'Riset Pasar — tren baru hari ini!' : 'Riset Pasar'}
      aria-label={fresh ? 'Riset Pasar, tren baru hari ini' : 'Riset Pasar'}
    >
      <BarChart3 size={17} strokeWidth={2.8} />
      <span className="labeled-btn__text">Riset</span>
      {fresh && <span className="side-badge side-badge--dot side-badge--orange" aria-hidden="true" />}
    </motion.button>
  );
};

const TopBar = () => {
  const mode = useGameStore((s) => s.mode);
  const location = useGameStore((s) => s.location);
  const farmName = useGameStore((s) => s.farm.farmName);
  const day = useGameStore((s) => s.progress.dayCount);
  const visitFarm = useGameStore((s) => s.visitFarm);
  const openModal = useGameStore((s) => s.openModal);
  const isVisit = mode === 'visit' && visitFarm;
  // SATU baris padat (flex-nowrap): kiri = papan nama + jam/kios + koin + air + keranjang; kanan = riset, mode, jeda, layar penuh
  return (
    <div className="top-bar">
      <div className="top-bar__left">
        <div className="hud-plate" title={isVisit ? `${visitFarm.farmName} milik ${visitFarm.ownerName}` : undefined} data-tutorial-target="hud-plate">
          {isVisit ? (
            <>
              <span className="hud-plate__eyebrow">Berkunjung</span>
              <span className="hud-plate__name">{visitFarm.farmName}</span>
            </>
          ) : (
            <>
              <span className="hud-plate__name">{location === 'town' ? 'Pasar Kota' : location === 'district' ? 'Balai Tani' : farmName}</span>
              <LevelBadge />
              <span className="hud-plate__meta">Hari ke-{day}</span>
              {mode === 'decor' && <span className="decor-badge">Dekor</span>}
            </>
          )}
        </div>
        <ClockPill />
        <CoinPill />
        <WaterPill />
        <BasketPill />
      </div>
      <div className="top-bar__right">
        {!isVisit && <ResearchButton />}
        {isVisit ? <VisitControls /> : location === 'farm' ? <ModeSwitcher /> : null}
        <motion.button type="button" whileTap={{ scale: 0.88 }} className="round-btn" onClick={() => openModal('pause')} title="Jeda" aria-label="Jeda" data-tutorial-target="pause-btn">
          <Pause size={18} fill="currentColor" />
        </motion.button>
        <FullscreenToggle />
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// Kamera
// ----------------------------------------------------------------------------
const CameraControls = () => {
  const btn = (icon: ReactNode, label: string, title: string, target: string, fn: () => void, text?: string) => (
    <motion.button
      type="button"
      whileTap={{ scale: 0.85 }}
      className={`cam-btn ${text ? 'cam-btn--labeled' : ''}`}
      aria-label={title}
      title={title}
      data-tutorial-target={target}
      onClick={() => {
        SoundEngine.unlock();
        SoundEngine.play('click');
        fn();
      }}
    >
      {icon}
      {text && <span className="labeled-btn__text">{text}</span>}
      <span className="sr-only">{label}</span>
    </motion.button>
  );
  // Kamera terkunci di sudut isometrik: tanpa tombol putar. Geser layar untuk melihat peta.
  return (
    <div className="cam-controls">
      {btn(<Plus size={18} strokeWidth={3} />, 'Perbesar', 'Perbesar (zoom in)', 'cam-zoom-in', () => {
        cameraRuntime.targetZoom = Math.min(90, cameraRuntime.targetZoom * 1.18);
      })}
      {btn(<Minus size={18} strokeWidth={3} />, 'Perkecil', 'Perkecil (zoom out)', 'cam-zoom-out', () => {
        cameraRuntime.targetZoom = Math.max(20, cameraRuntime.targetZoom / 1.18);
      })}
      {btn(<LocateFixed size={17} strokeWidth={2.6} />, 'Fokus', 'Fokus ke karakter (C)', 'cam-focus', focusOnPlayer, 'Fokus')}
    </div>
  );
};

// ----------------------------------------------------------------------------
// Virtual Joystick (multi-touch aman: pointer capture per elemen)
// ----------------------------------------------------------------------------
const Joystick = ({ pulse }: { pulse: boolean }) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);
  const R = 46;

  const reset = () => {
    active.current = null;
    inputRuntime.joyX = 0;
    inputRuntime.joyY = 0;
    if (knobRef.current) knobRef.current.style.transform = 'translate(-50%, -50%)';
    baseRef.current?.classList.remove('joystick--active');
  };
  useEffect(() => reset, []);

  const update = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    let dx = clientX - (rect.left + rect.width / 2);
    let dy = clientY - (rect.top + rect.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    inputRuntime.joyX = dx / R;
    inputRuntime.joyY = -dy / R;
    if (knobRef.current) knobRef.current.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  };

  return (
    <div
      ref={baseRef}
      className={`joystick ${pulse ? 'tutorial-pulse' : ''}`}
      data-tutorial-target="joystick"
      onPointerDown={(e) => {
        e.preventDefault();
        SoundEngine.unlock();
        if (active.current !== null) return;
        active.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        baseRef.current?.classList.add('joystick--active');
        update(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === active.current) update(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.pointerId === active.current) reset();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId === active.current) reset();
      }}
      aria-label="Joystick gerak"
      role="application"
    >
      <div ref={knobRef} className="joystick__knob" />
    </div>
  );
};

// ----------------------------------------------------------------------------
// v1.9 — Tombol kecil "Pupuk" di atas tombol Benih (hanya bila punya stok).
// Ketuk = taburkan pupuk terpilih ke tanaman tumbuh terdekat. Chip ⇄ untuk ganti jenis bila punya keduanya.
// ----------------------------------------------------------------------------
const FertilizerButton = ({ stock }: { stock: Record<FertilizerKind, number> }) => {
  const apply = useGameStore((s) => s.applyFertilizer);
  const [pick, setPick] = useState<FertilizerKind>('subur');
  const kind: FertilizerKind = stock[pick] > 0 ? pick : FERTILIZER_ORDER.find((k) => stock[k] > 0) ?? 'subur';
  const both = stock.subur > 0 && stock.emas > 0;
  const def = FERTILIZERS[kind];
  return (
    <div className="fert-wrap">
      <motion.button
        type="button"
        whileTap={{ scale: 0.86 }}
        className={`fert-btn fert-btn--${kind}`}
        onClick={() => {
          SoundEngine.unlock();
          apply(kind);
        }}
        title={`${def.name} (${stock[kind]}) — ketuk dekat tanaman yang sedang tumbuh`}
        aria-label={`Taburkan ${def.name}, sisa ${stock[kind]}`}
        data-tutorial-target="fert-btn"
        data-guide-id="fert-btn"
        data-fert-kind={kind}
      >
        {kind === 'emas' ? <Sparkles size={17} strokeWidth={2.6} /> : <Sprout size={17} strokeWidth={2.6} />}
        <span>Pupuk</span>
        <span className="fert-btn__count">{stock[kind]}</span>
      </motion.button>
      {both && (
        <button
          type="button"
          className="fert-swap"
          onClick={() => {
            SoundEngine.play('click');
            setPick(kind === 'subur' ? 'emas' : 'subur');
          }}
          title={`Ganti ke ${FERTILIZERS[kind === 'subur' ? 'emas' : 'subur'].name}`}
          aria-label={`Ganti ke ${FERTILIZERS[kind === 'subur' ? 'emas' : 'subur'].name}`}
          data-fert-swap
        >
          <ArrowLeftRight size={11} strokeWidth={3} />
        </button>
      )}
    </div>
  );
};

// ----------------------------------------------------------------------------
// Tombol aksi kontekstual + tas benih
// ----------------------------------------------------------------------------
const ActionCluster = () => {
  const interaction = useGameStore((s) => s.interaction);
  const mode = useGameStore((s) => s.mode);
  const location = useGameStore((s) => s.location);
  const tutorial = useGameStore((s) => s.tutorial);
  const perform = useGameStore((s) => s.performInteraction);
  const openSeedPicker = useGameStore((s) => s.openSeedPicker);
  // Sumur saat ember penuh: tombol benar-benar nonaktif (tanpa aksi/suara), gaya "selesai"
  const waterFull = interaction?.kind === 'fetch_water' && !interaction.enabled;
  // v1.14: fase "Lanjut Berkebun (sampai 19:00)" → tanpa denyut tutorial
  const freeFarm = useGameStore(tutorialHidden);
  const pulse = tutorial.active && !freeFarm && ACTION_STEPS.includes(tutorial.step) && interaction !== null && interaction.enabled;
  const isWater = interaction?.kind === 'water';
  const fert = useGameStore((s) => s.progress.fertilizer);
  const endHold = () => {
    if (holdRuntime.active) stopWaterHold();
  };
  return (
    <div className="action-cluster">
      {mode === 'play' && location === 'farm' && (
        <div className="seed-stack">
          {(fert.subur > 0 || fert.emas > 0) && <FertilizerButton stock={fert} />}
        <motion.button
          type="button"
          whileTap={{ scale: 0.88 }}
          className="seed-btn"
          onClick={() => {
            SoundEngine.unlock();
            openSeedPicker(null);
          }}
          title="Pilih benih untuk ditanam"
          data-tutorial-target="seed-btn"
        >
          <Sprout size={22} />
          <span>Benih</span>
        </motion.button>
        </div>
      )}
      <motion.button
        type="button"
        className={`action-btn ${interaction ? (interaction.enabled ? '' : 'action-btn--muted') : 'action-btn--idle'} ${waterFull ? 'action-btn--done' : ''} ${isWater ? 'action-btn--hold' : ''} ${pulse ? 'tutorial-pulse' : ''}`}
        disabled={waterFull}
        aria-disabled={waterFull || undefined}
        data-tutorial-target="action"
          data-guide-id="action"
        whileTap={interaction && !waterFull ? { scale: 0.9 } : undefined}
        onPointerDown={(e) => {
          SoundEngine.unlock();
          // Validasi ganda: baca ulang aksi dari store (bukan nilai render lama) sebelum mulai menahan
          const cur = useGameStore.getState().interaction;
          if (cur?.kind === 'water' && cur.enabled && cur.key === interaction?.key) {
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // pointer sudah lepas (mis. notifikasi menyela) — tahan tetap dimulai, dibatalkan oleh pointerup/blur
            }
            startWaterHold(cur.cell);
          }
        }}
        onPointerUp={endHold}
        onPointerCancel={endHold}
        onLostPointerCapture={endHold}
        onPointerLeave={endHold}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          const st = useGameStore.getState();
          const cur = st.interaction;
          // Tombol menampilkan aksi lama? Tolak & segarkan — jangan pernah mengeksekusi label basi
          if (!interaction || !cur || cur.key !== interaction.key) {
            st.refreshInteraction();
            return;
          }
          if (interaction.kind === 'water') {
            if (!interaction.enabled) {
              st.pushToast('Ember kosong! Ambil air di Sumur dulu.', 'warning');
              SoundEngine.play('error');
            }
            return;
          }
          if (!interaction.enabled && interaction.kind !== 'growing' && interaction.kind !== 'sleep') {
            if (interaction.cost !== undefined) st.pushToast(`Koin kurang! Butuh ${interaction.cost} koin.`, 'warning');
            else if (interaction.kind === 'harvest') {
              st.harvestCell(interaction.cell); // menampilkan pesan "Keranjang penuh (x/y)"
              return;
            } else if (interaction.kind === 'serve') st.serveCustomer();
            else if (interaction.kind === 'kiosk_toggle') st.toggleKiosk();
            else if (interaction.kind === 'eggs') {
              st.collectEggs(); // pesan keranjang penuh / belum ada telur
              return;
            }
            SoundEngine.play('error');
            return;
          }
          perform(interaction.key);
        }}
        aria-label={interaction ? `${interaction.label} — ${actionText(interaction).hint}` : 'Dekati objek untuk beraksi'}
      >
        <svg className="hold-ring" viewBox="0 0 100 100" aria-hidden="true" style={{ opacity: isWater ? 1 : 0 }}>
          <circle cx="50" cy="50" r="47" className="hold-ring__track" />
          <circle cx="50" cy="50" r="47" className="hold-ring__fill" ref={registerHoldRing} />
        </svg>
        {/* Tanpa AnimatePresence mode="wait": label selalu = aksi terkini, tak pernah tertahan animasi keluar */}
        <motion.span
          key={interaction?.key ?? 'idle'}
          className="action-btn__inner"
          initial={{ scale: 0.7, opacity: 0.4 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 26 }}
        >
          {interaction ? ACTION_ICONS[interaction.kind] : <Footprints size={28} strokeWidth={2.2} />}
          <span className="action-btn__label">{interaction ? actionText(interaction).title : 'Dekati Objek'}</span>
          <span className={`action-btn__hint${interaction?.kind === 'kiosk_counter' ? ' action-btn__hint--wrap' : ''}`}>
            {interaction ? actionText(interaction).hint : 'untuk beraksi'}
          </span>
        </motion.span>
      </motion.button>
    </div>
  );
};

// ----------------------------------------------------------------------------
// Status tumbuh petak terdekat — diperbarui via ref DOM tiap 200 ms (tanpa re-render)
// ----------------------------------------------------------------------------
const GrowthStatus = () => {
  const cell = useGameStore((s) => {
    const it = s.interaction;
    return it && s.location === 'farm' && (it.kind === 'water' || it.kind === 'growing' || it.kind === 'harvest') ? it.cell : null;
  });
  const cardRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const infoRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (cell === null) return undefined;
    const tick = () => {
      const obj = objectMapOf(useGameStore.getState().farm.gridObjects).get(cell);
      const card = cardRef.current;
      if (!obj?.crop || !card) return;
      const now = Date.now();
      const p = cropProgress(obj.crop, now);
      const id = obj.crop.cropId;
      const state = p >= 1 ? 'ready' : obj.crop.isWatered ? 'wet' : 'dry';
      card.dataset.state = state;
      if (nameRef.current) nameRef.current.textContent = CROPS[id].name;
      if (barRef.current) barRef.current.style.transform = `scaleX(${p.toFixed(3)})`;
      if (infoRef.current)
        infoRef.current.textContent =
          state === 'ready'
            ? `Siap panen · hasil ${yieldLabel(id)}`
            : state === 'wet'
              ? `💧 Tumbuh cepat ×3 · ±${secondsLeft(obj.crop, now)} dtk`
              : `Kering · siram agar 3× lebih cepat (±${secondsLeft(obj.crop, now)} dtk)`;
    };
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [cell]);
  if (cell === null) return null;
  return (
    <div ref={cardRef} className="growth-card">
      <span ref={nameRef} className="growth-card__name" />
      <span className="growth-bar">
        <span ref={barRef} className="growth-bar__fill" />
      </span>
      <span ref={infoRef} className="growth-card__info" />
    </div>
  );
};

// ----------------------------------------------------------------------------
// Tanam interaktif: geser bolak-balik (Pointer Events — sentuh & mouse)
// ----------------------------------------------------------------------------
const PlantGestureOverlay = () => {
  const gesture = useGameStore((s) => s.plantGesture);
  const swipes = useGameStore((s) => upgradeValue('plantSpeed', s.progress.upgrades.plantSpeed));
  const padRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const progress = useRef(0);
  const last = useRef<{ x: number; y: number } | null>(null);
  const travel = useRef(0);
  const lastSfx = useRef(0);

  useEffect(() => {
    progress.current = 0;
    travel.current = 0;
    if (barRef.current) barRef.current.style.width = '0%';
  }, [gesture]);

  const advance = (dist: number) => {
    const st = useGameStore.getState();
    const g = st.plantGesture;
    if (!g) return;
    const pad = padRef.current;
    const width = pad ? pad.clientWidth * 0.8 : 200;
    progress.current = Math.min(1, progress.current + dist / (width * swipes));
    travel.current += dist;
    if (barRef.current) barRef.current.style.width = `${progress.current * 100}%`;
    if (travel.current > 70) {
      travel.current = 0;
      const x = (g.cell % 40) + 0.5;
      const z = Math.floor(g.cell / 40) + 0.5;
      emitParticles('dirt', x, 0.2, z, 4, 0.3);
      playActionAnim('plant', 320);
      const now = performance.now();
      if (now - lastSfx.current > 140) {
        lastSfx.current = now;
        SoundEngine.play('swipe');
      }
    }
    if (progress.current >= 1) {
      progress.current = 0;
      last.current = null;
      st.plantCrop(g.cell, g.cropId);
    }
  };

  useEffect(() => {
    if (!gesture) return undefined;
    const release = () => {
      last.current = null;
    };
    window.addEventListener('blur', release);
    return () => window.removeEventListener('blur', release);
  }, [gesture]);

  useEffect(() => {
    if (!gesture) return undefined;
    let dir = 0;
    const onKey = (e: KeyboardEvent) => {
      const d = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : 0;
      if (d !== 0 && d !== dir) {
        dir = d;
        const pad = padRef.current;
        advance((pad ? pad.clientWidth * 0.8 : 200) * 0.5);
      }
      if (e.code === 'Escape') useGameStore.getState().cancelPlantGesture();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gesture, swipes]);

  return (
    <AnimatePresence>
      {gesture && (
        <motion.div className="gesture-panel" initial={{ y: 140, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 140, opacity: 0 }}>
          <div className="gesture-panel__head">
            <CropIcon crop={gesture.cropId} size={30} />
            <div className="flex-1">
              <p className="gesture-panel__title font-display leading-none text-wood">Geser untuk Menanam 🌱</p>
              <p className="gesture-panel__hint font-extrabold text-[#8a5a33]">
                Geser bolak-balik ±{swipes.toLocaleString('id-ID')}×<span className="kb-hint"> sampai bar penuh · keyboard: ← → bergantian</span>
              </p>
            </div>
            <button type="button" className="mini-btn" onClick={() => useGameStore.getState().cancelPlantGesture()}>
              Batal
            </button>
          </div>
          <div
            ref={padRef}
            className="swipe-pad"
            data-tutorial-target="swipe-pad"
            onPointerDown={(e) => {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // abaikan: tetap bisa digeser tanpa capture
              }
              last.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              if (knobRef.current && padRef.current) {
                const r = padRef.current.getBoundingClientRect();
                knobRef.current.style.left = `${Math.min(r.width - 24, Math.max(24, e.clientX - r.left))}px`;
              }
              if (!last.current) return;
              const dx = e.clientX - last.current.x;
              const dy = e.clientY - last.current.y;
              last.current = { x: e.clientX, y: e.clientY };
              advance(Math.hypot(dx, dy * 0.5));
            }}
            onPointerUp={() => {
              last.current = null;
            }}
            onPointerCancel={() => {
              last.current = null;
            }}
            onLostPointerCapture={() => {
              last.current = null;
            }}
            onPointerLeave={() => {
              last.current = null;
            }}
          >
            <ArrowLeftRight className="swipe-pad__arrows" size={42} />
            <span ref={knobRef} className="swipe-pad__knob" />
          </div>
          <span className="gesture-bar">
            <span ref={barRef} className="gesture-bar__fill" />
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

// ----------------------------------------------------------------------------
// Seed Picker Carousel
// ----------------------------------------------------------------------------
const SeedCard = ({ crop, target }: { crop: CropId; target: number | null }) => {
  const def = CROPS[crop];
  const owned = useGameStore((s) => s.progress.seeds[crop]);
  const startGesture = useGameStore((s) => s.startPlantGesture);
  const tutorialPick = useGameStore((s) => s.tutorial.active && s.tutorial.step === 'INTERACTIVE_PLANT');
  return (
    <div className={`seed-card ${tutorialPick && target !== null && owned > 0 ? 'tutorial-pulse' : ''}`}>
      <div className="seed-card__top">
        <CropIcon crop={crop} size={42} />
        <span className={`seed-card__tag ${def.category === 'Buah' ? 'seed-card__tag--fruit' : ''}`}>{def.category}</span>
      </div>
      <p className="seed-card__name">{def.name}</p>
      <p className="seed-card__meta">
        Tumbuh {def.growthSec} dtk · Panen {yieldLabel(crop)} · {def.sellPrice}/buah
      </p>
      <p className="seed-card__owned">Punya {owned} benih</p>
      <div className="seed-card__actions">
        {target !== null && (
          <button
            type="button"
            className="mini-btn mini-btn--go"
            disabled={owned <= 0}
            onClick={() => startGesture(target, crop)}
            data-tutorial-target={owned > 0 ? 'plant-seed' : undefined}
          >
            {owned > 0 ? 'Tanam' : 'Beli di Pasar'}
          </button>
        )}
      </div>
    </div>
  );
};

const SeedPicker = () => {
  const open = useGameStore((s) => s.modals.seedPicker);
  const target = useGameStore((s) => s.seedTargetCell);
  const level = useGameStore((s) => s.progress.level);
  const seeds = useGameStore((s) => s.progress.seeds);
  const close = useGameStore((s) => s.closeModal);
  const crops = CROP_ORDER.filter((c) => CROPS[c].unlockLevel <= level || seeds[c] > 0);
  const locked = CROP_ORDER.length - crops.length;
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="bottom-sheet"
          initial={{ y: '110%' }}
          animate={{ y: 0 }}
          exit={{ y: '110%' }}
          transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        >
          <div className="bottom-sheet__head">
            <h3 className="font-display text-xl text-wood">{target !== null ? 'Pilih benih untuk ditanam' : 'Kantong Benih'}</h3>
            <button type="button" className="icon-btn" onClick={() => close('seedPicker')} aria-label="Tutup">
              <X size={18} strokeWidth={3} />
            </button>
          </div>
          <div className="seed-row">
            {crops.map((c) => (
              <SeedCard key={c} crop={c} target={target} />
            ))}
            {locked > 0 && (
              <div className="seed-card seed-card--locked">
                <Lock size={28} />
                <p className="seed-card__name">{locked} benih terkunci</p>
                <p className="seed-card__meta">Naik level untuk membukanya. Beli benih di Toko Benih Pasar Kota (naik motor).</p>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

// ----------------------------------------------------------------------------
// Keranjang panen
// ----------------------------------------------------------------------------
const InventoryPopover = () => {
  const open = useGameStore((s) => s.modals.inventory);
  const harvest = useGameStore((s) => s.progress.harvest);
  const golden = useGameStore((s) => s.progress.goldenHarvest);
  const eggs = useGameStore((s) => s.progress.eggs);
  const coopBuilt = useGameStore((s) => s.farm.coopBuilt);
  const fert = useGameStore((s) => s.progress.fertilizer);
  const seeds = useGameStore((s) => s.progress.seeds);
  const cap = useGameStore((s) => basketCapacity(s.progress.level, s.farm.houseTier));
  const close = useGameStore((s) => s.closeModal);
  const total = CROP_ORDER.reduce((a, c) => a + harvest[c], 0) + eggs;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="inventory-pop" initial={{ opacity: 0, y: -12, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-display text-lg text-wood">
              Keranjang{' '}
              <span className={`inventory-cap ${total >= cap ? 'inventory-cap--full' : ''}`}>
                {total}/{cap}
                {total >= cap ? ' · Penuh' : ''}
              </span>
            </h3>
            <button type="button" className="icon-btn icon-btn--sm" onClick={() => close('inventory')} aria-label="Tutup">
              <X size={16} strokeWidth={3} />
            </button>
          </div>
          <div className="inventory-head" aria-hidden="true">
            <span className="flex-1">Komoditas</span>
            <span>Panen</span>
            <span>Benih</span>
          </div>
          <ul className="inventory-list">
            {CROP_ORDER.map((c) => (
              <li key={c} className={harvest[c] === 0 ? 'opacity-50' : ''}>
                <CropIcon crop={c} size={26} />
                <span className="flex-1 font-extrabold">
                  {CROPS[c].name}
                  {golden[c] > 0 && (
                    <span className="gold-badge" title={`${golden[c]} hasil Panen Emas — laku 2,5× lipat, otomatis dipakai saat melayani`} data-gold-badge={c}>
                      ✨{golden[c]}
                    </span>
                  )}
                </span>
                <span className="inventory-count">{harvest[c]}</span>
                <span className="inventory-seed" title="Benih">
                  <Sprout size={12} /> {seeds[c]}
                </span>
              </li>
            ))}
            {(coopBuilt || eggs > 0) && (
              <li className={eggs === 0 ? 'opacity-50' : ''} data-inventory-eggs>
                <CropIcon crop="telur" size={26} />
                <span className="flex-1 font-extrabold">Telur Segar</span>
                <span className="inventory-count">{eggs}</span>
                <span className="inventory-seed" title="Harga jual">
                  {EGG_PRICE}🪙
                </span>
              </li>
            )}
          </ul>
          {(fert.subur > 0 || fert.emas > 0) && (
            <p className="inventory-fert">
              Pupuk: <b>Subur ×{fert.subur}</b> · <b>Emas ×{fert.emas}</b> — taburkan lewat tombol Pupuk.
            </p>
          )}
          <p className="mt-2 text-xs font-bold text-[#8a5a33]">
            Jual hasil panen di Kios luar gerbang · benih dibeli di Toko Benih Pasar Kota. ✨ = hasil Panen Emas (laku 2,5×). Kapasitas keranjang naik tiap level & dengan upgrade Rumah.
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

// ----------------------------------------------------------------------------
// Overlay tidur
// ----------------------------------------------------------------------------
const SleepOverlay = () => {
  const sleeping = useGameStore((s) => s.sleeping && s.recap === null);
  return (
    <AnimatePresence>
      {sleeping && (
        <motion.div className="sleep-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
          <div className="sleep-overlay__z">
            {['Z', 'z', 'z'].map((z, i) => (
              <motion.span
                key={i}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: [0, 1, 0], y: [10, -30, -60] }}
                transition={{ duration: 2.2, repeat: Infinity, delay: i * 0.5 }}
                style={{ fontSize: 56 - i * 12 }}
              >
                {z}
              </motion.span>
            ))}
          </div>
          <p className="sleep-overlay__text">Tidur nyenyak…</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const TRAVEL_TEXT = {
  town: 'Menuju Distrik Pasar Kota...',
  district: 'Menuju Distrik Pertanian Pak Tani...',
  farm: 'Pulang ke Kebun...',
} as const;

const TravelOverlay = () => {
  const show = useGameStore((s) => s.travelOverlay);
  // Berdasarkan TUJUAN perjalanan (bukan lokasi saat ini yang berganti di tengah transisi)
  const dest = useGameStore((s) => s.travelTo ?? 'farm');
  const away = dest !== 'farm';
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="travel-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          {/* Kota & Distrik Pak Tani ada di sebelah kiri kebun: berangkat melaju ke kiri, pulang melaju ke kanan */}
          <motion.div initial={{ x: away ? 120 : -120 }} animate={{ x: away ? -120 : 120 }} transition={{ duration: 0.6, ease: 'easeInOut' }}>
            <Bike size={64} strokeWidth={2.2} style={{ transform: away ? 'scaleX(-1)' : undefined }} />
          </motion.div>
          <p className="font-display text-2xl">{TRAVEL_TEXT[dest]}</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const ChatBubble = () => {
  const chat = useGameStore((s) => s.chat);
  return (
    <AnimatePresence>
      {chat && (
        <motion.div key={chat.id} className="chat-bubble" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }}>
          <span className="chat-bubble__name">{chat.name}</span>
          <span>{chat.text}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

// ----------------------------------------------------------------------------
// Toast & petunjuk orientasi (dipakai juga di Main Menu)
// ----------------------------------------------------------------------------
// v1.17 — banner pengingat 8 detik (Langsung Praktik / Lewati Semua)
const REMINDER_COPY: Record<ReminderKind, { lead: string; rest: string; label: string }> = {
  tour: {
    lead: 'Pengenalan tombol dilewati.',
    rest: 'Kamu bisa membaca panduan lengkap kapan saja di',
    label: 'Pengenalan tombol dilewati. Kamu bisa membaca panduan lengkap kapan saja di Menu Jeda.',
  },
  all: {
    lead: 'Tutorial dilewati.',
    rest: 'Panduan lengkap & cara bermain bisa dibuka kapan saja di',
    label: 'Tutorial dilewati. Panduan lengkap & cara bermain bisa dibuka kapan saja di Menu Jeda.',
  },
};
const PAUSE_PULSE_MS = 3600;

/**
 * Banner pengingat di bawah Top Bar — anak `.toast-layer` sehingga ikut aturan penghindar yang sama
 * (di kanan balon tutorial, menyingkir dari kartu Panduan). Tidak memblokir gameplay (pointer-events: none
 * kecuali tombol ×), tidak tertimpa toast biasa (toast digeser ke bawah banner lewat --reminder-h).
 * Tombol Jeda di Top Bar berdenyut lembut ±3,5 detik (animasi CSS, tanpa setState per frame).
 */
const ReminderBannerView = () => {
  const reminder = useGameStore((s) => s.reminder);
  const visible = useGameStore(
    (s) => s.reminder !== null && s.screen === 'PLAYING' && !s.traveling && !s.travelOverlay && !s.sleeping && s.recap === null && s.levelUps.length === 0 && !bigModalOpen(s),
  );
  const pauseOpen = useGameStore((s) => s.modals.pause);
  const dismiss = useGameStore((s) => s.dismissReminder);
  const ref = useRef<HTMLDivElement>(null);
  const id = reminder?.id ?? null;
  // tombol Jeda berdenyut sebentar setiap kali pengingat baru muncul
  useEffect(() => {
    if (!id) return undefined;
    const root = document.documentElement;
    root.dataset.pausePulse = '1';
    const t = window.setTimeout(() => delete root.dataset.pausePulse, PAUSE_PULSE_MS);
    return () => {
      window.clearTimeout(t);
      delete root.dataset.pausePulse;
    };
  }, [id]);
  // pemain membuka Menu Jeda (sesuai saran banner) → pengingat sudah tersampaikan
  useEffect(() => {
    if (pauseOpen) dismiss();
  }, [pauseOpen, dismiss]);
  // tinggi banner → toast biasa digeser tepat di bawahnya (tidak menumpuk / menimpa)
  const shown = visible && id !== null;
  useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!shown || !el) {
      delete root.dataset.reminder;
      return undefined;
    }
    // maks. 2 baris: bila celah di kanan balon tutorial terlalu sempit (HP kecil / font perangkat lebar),
    // banner dipindah ke tengah-bawah (data-reminder-low). Diukur saat tampil & saat ukurannya berubah saja.
    const apply = () => {
      const text = el.querySelector<HTMLElement>('.reminder-banner__text');
      if (text) {
        const lh = parseFloat(getComputedStyle(text).lineHeight) || 14;
        const lines = Math.round(text.offsetHeight / lh);
        if (!root.dataset.reminderLow && lines > 2 && root.dataset.tutBubble) root.dataset.reminderLow = '1';
        else if (root.dataset.reminderLow && !root.dataset.tutBubble) delete root.dataset.reminderLow;
      }
      root.style.setProperty('--reminder-h', `${Math.ceil(el.offsetHeight)}px`);
    };
    const onResize = () => {
      delete root.dataset.reminderLow;
      apply();
    };
    apply();
    root.dataset.reminder = '1';
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    window.addEventListener('resize', onResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      delete root.dataset.reminder;
      delete root.dataset.reminderLow;
    };
  }, [shown, id]);
  if (!shown || !reminder) return null;
  const copy = REMINDER_COPY[reminder.kind];
  // sisa durasi (banner bisa sempat disembunyikan modal) → bilah waktu mulai dari sisa yang benar
  const left = Math.max(0, reminder.until - Date.now());
  const frac = Math.min(1, left / reminder.durationMs);
  return (
    <div
      ref={ref}
      key={reminder.id}
      className={`reminder-banner reminder-banner--${reminder.kind}`}
      role="status"
      aria-label={copy.label}
      data-reminder-kind={reminder.kind}
    >
      <span className="reminder-banner__icon" aria-hidden="true">
        <Info size={14} strokeWidth={3} />
      </span>
      <p className="reminder-banner__text">
        <b>{copy.lead}</b> {copy.rest}{' '}
        <b className="reminder-banner__where">
          Menu Jeda (
          <span className="reminder-banner__pause" aria-hidden="true">
            <Pause size={9} fill="currentColor" strokeWidth={2.5} />
          </span>
          )
        </b>
        .
      </p>
      <button type="button" className="reminder-banner__close" onClick={dismiss} aria-label="Tutup pengingat" title="Tutup" data-reminder-close="1">
        <X size={14} strokeWidth={3.2} />
      </button>
      <span className="reminder-banner__timer" aria-hidden="true" style={{ animationDuration: `${Math.round(left)}ms`, ['--rem-start' as string]: frac.toFixed(3) }} />
    </div>
  );
};

export const ToastLayer = () => {
  const toasts = useGameStore((s) => s.toasts);
  return (
    <div className="toast-layer" aria-live="polite">
      <ReminderBannerView />
      <RestockBanner />
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            className={`toast toast--${t.tone}`}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

export const RotateHint = () => {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(orientation: portrait) and (pointer: coarse)');
    const on = () => setPortrait(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  if (!portrait) return null;
  return (
    <div className="rotate-hint">
      <motion.div animate={{ rotate: [0, -90, -90, 0] }} transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.35, 0.75, 1] }}>
        <Smartphone size={64} strokeWidth={2} />
      </motion.div>
      <p className="font-display text-2xl">Putar perangkatmu</p>
      <p className="max-w-[16rem] text-center font-bold">Tropic Acres paling nyaman dimainkan dalam mode landscape.</p>
    </div>
  );
};

// ----------------------------------------------------------------------------
// HUD utama
// ----------------------------------------------------------------------------
export const GameHUD = () => {
  const mode = useGameStore((s) => s.mode);
  const controlMode = useGameStore((s) => s.settings.controlMode);
  const tutorialMove = useGameStore((s) => s.tutorial.active && s.tutorial.step === 'MOVE');
  const showJoystick = mode !== 'decor' && controlMode !== 'tap';
  return (
    <div className="hud-layer safe-pad">
      <SleepOverlay />
      <TravelOverlay />
      <TopBar />
      <LevelPopover />
      <WeatherTip />
      <HudPopFlag />
      <SideRail />
      <CameraControls />
      {showJoystick && <Joystick pulse={tutorialMove} />}
      {mode !== 'decor' && controlMode === 'tap' && <p className="tap-hint">Ketuk tanah untuk berjalan</p>}
      {mode !== 'decor' && <ActionCluster />}
      {mode === 'play' && <GrowthStatus />}
      {mode === 'decor' && <DecorPanel />}
      <SeedPicker />
      <PlantGestureOverlay />
      <InventoryPopover />
      <ChatBubble />
    </div>
  );
};

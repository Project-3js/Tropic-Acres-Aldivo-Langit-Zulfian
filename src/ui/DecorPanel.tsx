import { motion } from 'framer-motion';
import { Check, Eraser, Lock, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CANOPY_COLORS, DECOR_ITEMS, DECOR_ORDER, FENCE_LEVELS } from '../data/catalog';
import { ACHIEVEMENT_BY_ID } from '../data/achievements';
import { useGameStore } from '../store/useGameStore';
import { SoundEngine } from '../systems/SoundEngine';
import type { DecorItemId, DecorTab, FenceLevel } from '../types/game';
import { CoinIcon, DecorIcon } from './CropIcon';
import { SmartTextInput } from './SmartTextInput';

const TABS: Array<{ id: DecorTab; label: string }> = [
  { id: 'garden', label: 'Kebun & Air' },
  { id: 'decor', label: 'Dekorasi' },
  { id: 'kiosk', label: 'Kios & Nama' },
];

/** v1.15 — keterangan fungsi 1 baris di kartu tab "Kebun & Air" */
const GARDEN_SUB: Partial<Record<DecorItemId, string>> = {
  soil: 'Lahan tanam baru',
  sprinkler: 'Siram area 3×3',
  pipe: 'Hiasan parit air',
};
/** v1.15 — target Spotlight Panduan Fitur */
const ITEM_GUIDE_ID: Partial<Record<DecorItemId, string>> = {
  soil: 'decor-item-plot',
  sprinkler: 'decor-item-sprinkler',
};

const ExpandLandIcon = ({ size = 38 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" data-expand-icon>
    <rect x="3" y="31" width="38" height="12" rx="3" fill="#9CCC65" stroke="#4E7A2B" strokeWidth="2" />
    <path d="M9 21v18M17 21v18M25 21v18M33 21v18" stroke="#7C4A21" strokeWidth="3" strokeLinecap="round" />
    <path d="M6 26h31M6 33h31" stroke="#B9824C" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M32 5h11v11M43 5 31 17" stroke="#2F7D2B" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * v1.15 — kartu "Perluas Lahan" (pindahan dari papan di pinggir kebun): ukuran sekarang → berikutnya,
 * biaya koin, atau lencana "✓ Lahan Maksimal". Mengetuknya membuka dialog konfirmasi ringkas.
 * (Perluasan tidak punya syarat level di kode — hanya koin.)
 */
const ExpandCard = () => {
  const fenceLevel = useGameStore((s) => s.farm.fenceLevel);
  const coins = useGameStore((s) => s.progress.coins);
  const confirmOpen = useGameStore((s) => s.expandConfirm);
  const setConfirm = useGameStore((s) => s.setExpandConfirm);
  const pushToast = useGameStore((s) => s.pushToast);
  const cur = FENCE_LEVELS[fenceLevel];
  const cost = cur.upgradeCost;
  const next = cost === null ? null : FENCE_LEVELS[(fenceLevel + 1) as FenceLevel];
  const afford = cost !== null && coins >= cost;
  return (
    <motion.button
      type="button"
      whileTap={cost === null ? undefined : { scale: 0.93 }}
      className={`decor-item decor-item--expand ${cost === null ? 'decor-item--max' : ''} ${cost !== null && !afford ? 'decor-item--poor' : ''} ${confirmOpen ? 'decor-item--on' : ''}`}
      disabled={cost === null}
      onClick={() => {
        SoundEngine.unlock();
        if (cost === null) return;
        if (!afford) {
          SoundEngine.play('error');
          pushToast(`Butuh ${cost} Koin untuk memperluas lahan (koinmu ${coins.toLocaleString('id-ID')}).`, 'warning');
          return;
        }
        setConfirm(!confirmOpen);
      }}
      title={next ? `Perluas pagar ${cur.sizeLabel} → ${next.sizeLabel} · ${cost} Koin` : `Lahan sudah maksimal (${cur.sizeLabel})`}
      data-guide-id="decor-expand-land"
      data-decor-expand
    >
      <ExpandLandIcon />
      <span className="decor-item__text">
        <span className="decor-item__name">Perluas Lahan</span>
        <span className="decor-item__sub">Perlebar pagar</span>
        {next ? (
          <span className="decor-item__price" data-expand-info>
            {cur.sizeLabel} → {next.sizeLabel} · <CoinIcon size={13} /> {cost}
          </span>
        ) : (
          <span className="decor-item__badge" data-expand-max>
            ✓ Lahan Maksimal
          </span>
        )}
      </span>
    </motion.button>
  );
};

/** v1.15 — dialog konfirmasi ringkas di atas panel dekor (muat di HP landscape) */
const ExpandConfirm = () => {
  const open = useGameStore((s) => s.expandConfirm);
  const fenceLevel = useGameStore((s) => s.farm.fenceLevel);
  const coins = useGameStore((s) => s.progress.coins);
  const setConfirm = useGameStore((s) => s.setExpandConfirm);
  const expand = useGameStore((s) => s.expandFence);
  const cur = FENCE_LEVELS[fenceLevel];
  if (!open || cur.upgradeCost === null) return null;
  const next = FENCE_LEVELS[(fenceLevel + 1) as FenceLevel];
  const cost = cur.upgradeCost;
  return (
    <motion.div
      className="expand-confirm"
      role="dialog"
      aria-label="Perluas Lahan"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      data-expand-confirm
    >
      <div className="expand-confirm__head">
        <ExpandLandIcon size={32} />
        <div className="min-w-0 flex-1">
          <p className="expand-confirm__title">Perluas Lahan?</p>
          <p className="expand-confirm__size">
            {cur.sizeLabel} → <b>{next.sizeLabel}</b> · Koinmu {coins.toLocaleString('id-ID')}
          </p>
        </div>
      </div>
      <p className="expand-confirm__text">Pagar kebun dilebarkan. Pohon & batu liar di area baru bisa dibersihkan untuk petak tanam baru.</p>
      <div className="expand-confirm__actions">
        <button type="button" className="tool-btn" onClick={() => setConfirm(false)} data-expand-cancel>
          Batal
        </button>
        <button type="button" className="tool-btn tool-btn--done" onClick={expand} disabled={coins < cost} data-expand-go>
          <Check size={16} strokeWidth={3} /> Perluas · <CoinIcon size={13} /> {cost}
        </button>
      </div>
    </motion.div>
  );
};

const KioskTab = () => {
  const farmName = useGameStore((s) => s.farm.farmName);
  const color = useGameStore((s) => s.farm.marketZone.canopyColorHex);
  const setCanopyColor = useGameStore((s) => s.setCanopyColor);
  const setFarmName = useGameStore((s) => s.setFarmName);
  const tutorialPulse = false;
  const [name, setName] = useState(farmName);
  useEffect(() => setName(farmName), [farmName]);
  return (
    <div className="kiosk-tab">
      <div className="kiosk-tab__name">
        <label htmlFor="decor-farm-name" className="text-xs font-extrabold text-[#8a5a33]">
          Nama kebun
        </label>
        <div className="flex gap-1.5">
          <SmartTextInput
            id="decor-farm-name"
            label="Ganti Nama Kebun"
            className="wood-input wood-input--sm"
            value={name}
            maxLength={24}
            onChange={setName}
            onSubmit={() => setFarmName(name)}
            okLabel="Simpan"
            target="rename-farm"
          />
          <button type="button" className="mini-btn mini-btn--go" onClick={() => setFarmName(name)} disabled={!name.trim() || name.trim() === farmName}>
            Simpan
          </button>
        </div>
      </div>
      <div className="kiosk-tab__colors" role="radiogroup" aria-label="Warna tenda kios">
        {CANOPY_COLORS.map((c) => (
          <button
            key={c.hex}
            type="button"
            role="radio"
            aria-checked={color === c.hex}
            className={`swatch ${color === c.hex ? 'swatch--on' : ''} ${tutorialPulse && color !== c.hex ? 'tutorial-pulse' : ''}`}
            onClick={() => {
              SoundEngine.unlock();
              setCanopyColor(c.hex);
            }}
          >
            <span className="swatch__chip" style={{ background: `repeating-linear-gradient(90deg, ${c.hex} 0 8px, ${c.secondary} 8px 16px)` }} />
            <span className="swatch__name">{c.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export const DecorPanel = () => {
  const decor = useGameStore((s) => s.decor);
  const coins = useGameStore((s) => s.progress.coins);
  const decorUnlocked = useGameStore((s) => s.progress.decorUnlocked);
  const placed = useGameStore((s) => s.farm.gridObjects);
  const pushToast = useGameStore((s) => s.pushToast);
  const setTab = useGameStore((s) => s.setDecorTab);
  const select = useGameStore((s) => s.selectDecorItem);
  const rotate = useGameStore((s) => s.rotateDecor);
  const toggleErase = useGameStore((s) => s.toggleErase);
  const setMode = useGameStore((s) => s.setMode);
  const tutorialPulse = false;

  const hint = decor.erase
    ? 'Ketuk dekorasi untuk menghapus (koin kembali 50%).'
    : decor.tab === 'kiosk'
      ? 'Warna tenda langsung berubah di kios luar gerbang.'
      : decor.selectedItem
        ? 'Ketuk petak hijau untuk memasang. Geser layar untuk melihat sekeliling.'
        : 'Pilih barang, lalu ketuk petak di dalam pagar.';

  return (
    <motion.div className="decor-panel" initial={{ y: 220 }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
      <ExpandConfirm />
      <div className="decor-panel__bar">
        <div className="decor-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={decor.tab === t.id}
              className={`decor-tab ${decor.tab === t.id ? 'decor-tab--on' : ''} ${tutorialPulse && t.id === 'kiosk' && decor.tab !== 'kiosk' ? 'tutorial-pulse' : ''}`}
              onClick={() => setTab(t.id)}
              data-guide-id={t.id === 'garden' ? 'decor-tab-farm' : `decor-tab-${t.id}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className="tool-btn" onClick={rotate} title="Putar 90°" aria-label="Putar 90 derajat">
            <RotateCw size={18} /> <span className="hide-xs">{decor.rotation * 90}°</span>
          </button>
          <button type="button" className={`tool-btn ${decor.erase ? 'tool-btn--danger' : ''}`} onClick={toggleErase} aria-pressed={decor.erase} title="Mode hapus">
            <Eraser size={18} /> <span className="hide-xs">Hapus</span>
          </button>
          <button type="button" className="tool-btn tool-btn--done" onClick={() => setMode('play')} title="Selesai mendekor">
            <Check size={18} strokeWidth={3} /> Selesai
          </button>
        </div>
      </div>
      {decor.tab === 'kiosk' ? (
        <KioskTab />
      ) : (
        <div className="decor-items">
          {decor.tab === 'garden' && <ExpandCard />}
          {DECOR_ORDER[decor.tab].map((id) => {
            const def = DECOR_ITEMS[id];
            const on = decor.selectedItem === id && !decor.erase;
            const afford = coins >= def.price;
            // v1.9: dekorasi eksklusif — terkunci sampai Pencapaian diklaim, lalu gratis (1 buah)
            const ach = def.exclusive ? ACHIEVEMENT_BY_ID.get(def.exclusive) : undefined;
            const locked = !!def.exclusive && !decorUnlocked.includes(id);
            const used = !!def.exclusive && placed.some((o) => o.type === id);
            return (
              <motion.button
                key={id}
                type="button"
                whileTap={{ scale: 0.93 }}
                className={`decor-item ${on ? 'decor-item--on' : ''} ${afford ? '' : 'decor-item--poor'} ${def.exclusive ? 'decor-item--exclusive' : ''} ${locked ? 'decor-item--locked' : ''}`}
                onClick={() => {
                  if (locked) {
                    SoundEngine.play('error');
                    pushToast(`${def.name}: hadiah Pencapaian “${ach?.name ?? ''}” (Papan Tugas › Pencapaian).`, 'info');
                    return;
                  }
                  select(on ? null : id);
                }}
                title={locked ? `Terkunci — hadiah Pencapaian “${ach?.name ?? ''}”` : def.description}
                data-decor-item={id}
                data-guide-id={ITEM_GUIDE_ID[id]}
              >
                <DecorIcon item={id} size={38} />
                <span className="decor-item__text">
                  <span className="decor-item__name">{def.name}</span>
                  {GARDEN_SUB[id] && <span className="decor-item__sub">{GARDEN_SUB[id]}</span>}
                  {def.exclusive ? (
                    <span className={`decor-item__price ${locked ? 'decor-item__price--lock' : 'decor-item__price--free'}`}>
                      {locked ? (
                        <>
                          <Lock size={11} strokeWidth={3} /> {ach?.name}
                        </>
                      ) : used ? (
                        'Terpasang'
                      ) : (
                        '✨ Gratis'
                      )}
                    </span>
                  ) : (
                    <span className="decor-item__price">
                      <CoinIcon size={13} /> {def.price}
                    </span>
                  )}
                </span>
              </motion.button>
            );
          })}
        </div>
      )}
      <p className="decor-hint" title={hint}>
        {hint}
      </p>
    </motion.div>
  );
};

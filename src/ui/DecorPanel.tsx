import { motion } from 'framer-motion';
import { Check, Eraser, Lock, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CANOPY_COLORS, DECOR_ITEMS, DECOR_ORDER } from '../data/catalog';
import { ACHIEVEMENT_BY_ID } from '../data/achievements';
import { useGameStore } from '../store/useGameStore';
import { SoundEngine } from '../systems/SoundEngine';
import type { DecorTab } from '../types/game';
import { CoinIcon, DecorIcon } from './CropIcon';
import { SmartTextInput } from './SmartTextInput';

const TABS: Array<{ id: DecorTab; label: string }> = [
  { id: 'garden', label: 'Kebun & Air' },
  { id: 'decor', label: 'Dekorasi' },
  { id: 'kiosk', label: 'Kios & Nama' },
];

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
              >
                <DecorIcon item={id} size={38} />
                <span className="decor-item__name">{def.name}</span>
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
              </motion.button>
            );
          })}
        </div>
      )}
      <p className="decor-hint">{hint}</p>
    </motion.div>
  );
};

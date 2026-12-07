import { Axe, Grid3x3, Rows2, Rows3, Trees } from 'lucide-react';
import type { ReactNode } from 'react';
import { useGameStore } from '../store/useGameStore';
import { computeClearOptions, describeCounts, type ClearOptionId } from '../systems/BulkClear';
import { playerRuntime } from '../systems/runtime';
import { CoinIcon } from './CropIcon';
import { ModalShell } from './ModalShell';

// ============================================================================
// Panel "Bersihkan Lahan": 5 paket borongan dihitung real-time dari rintangan di dalam pagar.
// Kartu menampilkan jumlah ("12 pohon & batu"), harga asli dicoret vs harga diskon, tombol konfirmasi.
// ============================================================================
const OPTION_ICON: Record<ClearOptionId, ReactNode> = {
  single: <Axe size={22} strokeWidth={2.6} />,
  area: <Grid3x3 size={22} strokeWidth={2.6} />,
  row1: <Rows2 size={22} strokeWidth={2.6} />,
  row2: <Rows3 size={22} strokeWidth={2.6} />,
  all: <Trees size={22} strokeWidth={2.6} />,
};

export const BulkClearModal = () => {
  const open = useGameStore((s) => s.modals.bulkClear);
  const farm = useGameStore((s) => s.farm);
  const cell = useGameStore((s) => s.bulkClearCell);
  const coins = useGameStore((s) => s.progress.coins);
  const close = useGameStore((s) => s.closeModal);
  const execute = useGameStore((s) => s.executeBulkClear);
  // dihitung ulang tiap render (farm/koin berubah) — murah: ≤ ±250 sel di dalam pagar
  const options = open ? computeClearOptions(farm, cell ?? -1, playerRuntime.pos.x, playerRuntime.pos.z) : [];
  return (
    <ModalShell open={open} onClose={() => close('bulkClear')} title="Bersihkan Lahan" width="max-w-3xl" z={70} closeTarget="bulkclear-close">
      <p className="bulk-intro">
        Makin banyak yang dibersihkan sekaligus, makin hemat! Koinmu: <CoinIcon size={14} /> <b>{coins.toLocaleString('id-ID')}</b>
      </p>
      <div className="bulk-grid" data-guide-id="bulk-grid">
        {options.map((o) => {
          const count = o.counts.tree + o.counts.rock + o.counts.bush;
          const empty = count === 0;
          const short = !empty && coins < o.price;
          return (
            <div key={o.id} className={`bulk-card ${empty ? 'bulk-card--empty' : ''} ${o.id === 'all' && !empty ? 'bulk-card--best' : ''}`}>
              {o.discount > 0 && <span className="bulk-card__off">-{Math.round(o.discount * 100)}%</span>}
              <div className="bulk-card__head">
                <span className="bulk-card__icon">{OPTION_ICON[o.id]}</span>
                <div className="min-w-0">
                  <p className="bulk-card__title">{o.title}</p>
                  <p className="bulk-card__count">{empty ? 'Tidak ada rintangan' : describeCounts(o.counts)}</p>
                </div>
              </div>
              <p className="bulk-card__hint">{o.hint}</p>
              <div className="bulk-card__price">
                {o.discount > 0 && !empty && <s className="bulk-card__base">{o.base.toLocaleString('id-ID')}</s>}
                <span className={`bulk-card__now ${short ? 'bulk-card__now--short' : ''}`}>
                  <CoinIcon size={15} /> {empty ? '—' : o.price.toLocaleString('id-ID')}
                </span>
              </div>
              <button
                type="button"
                className="bulk-card__go"
                disabled={empty || short}
                onClick={() => execute(o.id)}
                title={empty ? 'Tidak ada rintangan untuk paket ini' : short ? 'Koin belum cukup' : undefined}
              >
                {empty ? 'Kosong' : short ? 'Koin kurang' : `Bersihkan ${count}`}
              </button>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
};

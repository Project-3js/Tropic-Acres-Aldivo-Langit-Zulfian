import { Bike, PackageOpen, X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { produceShortName } from '../data/catalog';
import { restockNeeds } from '../systems/KioskCounter';
import { kioskClosure } from '../systems/KioskEnv';
import { SoundEngine } from '../systems/SoundEngine';
import { bigModalOpen, useGameStore, type GameStore } from '../store/useGameStore';
import type { ProduceId } from '../types/game';

// ============================================================================
// v1.23 — Panduan Restock: kios buka / sedang dijaga, tetapi stok komoditas yang dipesan = 0
// sehingga pesanan tidak bisa dipenuhi → banner kontekstual bergaya pengingat + tombol cepat
// "Naik Motor ke Pasar Kota". Dipakai di kebun (lapisan toast) & di dalam Mode Etalase Kios.
// ============================================================================

const STARTER = new Set<ProduceId>(['wortel', 'tomat']);

/** komoditas yang habis (urutan stabil) → kunci banner; '' = tidak perlu restock */
const needsKey = (s: GameStore): string => {
  if (s.screen !== 'PLAYING' || s.mode !== 'play' || s.location !== 'farm' || s.tutorial.active) return '';
  if (kioskClosure(s.progress.kioskOpen, s.progress.weather.current, s.clockMinutes) !== null) return '';
  return restockNeeds(s.progress, s.npcs).join(',');
};

const Names = ({ names }: { names: string[] }) => (
  <>
    {names.map((n, i) => (
      <span key={n}>
        {i > 0 && (i === names.length - 1 ? ' atau ' : ', ')}
        <b>{n}</b>
      </span>
    ))}
  </>
);

/** isi pesan: Wortel/Tomat (komoditas awal) → teks baku; lainnya → nama komoditas yang habis; telur → kandang */
const RestockText = ({ needs }: { needs: ProduceId[] }) => {
  const crops = needs.filter((c) => c !== 'telur');
  if (crops.length === 0) {
    return (
      <>
        <b>Stok telur habis!</b> Telur baru muncul di <b>Kandang Ayam</b> tiap pagi — layani pesanan lain dulu, ya.
      </>
    );
  }
  const names = crops.every((c) => STARTER.has(c)) ? ['Wortel', 'Tomat'] : crops.map(produceShortName);
  return (
    <>
      <b>Stok panen habis!</b> Naik motor ke <b>Distrik Pasar Kota</b> untuk membeli benih <Names names={names} /> lagi, lalu tanam ulang di kebun.
    </>
  );
};

const useRestock = () => {
  const key = useGameStore(needsKey);
  const hidden = useGameStore((s) => s.restockHidden);
  const dismiss = useGameStore((s) => s.dismissRestock);
  const depart = useGameStore((s) => s.departTo);
  const needs = key ? (key.split(',') as ProduceId[]) : [];
  const travel = needs.some((c) => c !== 'telur');
  const go = () => {
    SoundEngine.unlock();
    depart('town');
  };
  return { key, shown: key !== '' && hidden !== key, needs, travel, dismiss: () => dismiss(key), go };
};

const Body = ({ r, compact }: { r: ReturnType<typeof useRestock>; compact: boolean }) => (
  <>
    <span className="restock__icon" aria-hidden="true">
      <PackageOpen size={compact ? 13 : 14} strokeWidth={2.8} />
    </span>
    <div className="restock__main">
      <p className="restock__text">
        <RestockText needs={r.needs} />
      </p>
      {r.travel && (
        <button type="button" className="restock__go" onClick={r.go} data-restock-go="1">
          <Bike size={13} strokeWidth={2.8} /> Naik Motor ke Pasar Kota
        </button>
      )}
    </div>
    <button type="button" className="restock__close" onClick={r.dismiss} aria-label="Tutup panduan restock" title="Tutup" data-restock-close="1">
      <X size={13} strokeWidth={3.2} />
    </button>
  </>
);

/** di kebun: anak `.toast-layer` (seperti banner pengingat) — toast biasa digeser ke bawahnya */
export const RestockBanner = () => {
  const r = useRestock();
  const visible = useGameStore(
    (s) => !s.traveling && !s.travelOverlay && !s.sleeping && s.recap === null && s.levelUps.length === 0 && !bigModalOpen(s) && s.reminder === null,
  );
  const ref = useRef<HTMLDivElement>(null);
  const shown = r.shown && visible;
  useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!shown || !el) {
      delete root.dataset.restock;
      return undefined;
    }
    const apply = () => root.style.setProperty('--restock-h', `${Math.ceil(el.offsetHeight)}px`);
    apply();
    root.dataset.restock = '1';
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      delete root.dataset.restock;
    };
  }, [shown, r.key]);
  if (!shown) return null;
  return (
    <div ref={ref} key={r.key} className="restock restock--banner" role="status" data-restock={r.key}>
      <Body r={r} compact={false} />
    </div>
  );
};

/** di Mode Etalase Kios: kartu di langit kanan panggung (tidak menutupi balon pesanan #1, keranjang & tombol) */
export const RestockNote = ({ style }: { style: CSSProperties }) => {
  const r = useRestock();
  if (!r.shown) return null;
  return (
    <div key={r.key} className="kc-note restock restock--note" style={style} role="status" data-restock={r.key}>
      <Body r={r} compact />
    </div>
  );
};

/** dipakai Panduan Kios: kartu restock sedang tampil → panduan 3 langkah menunggu */
export const restockShown = (s: GameStore): boolean => {
  const k = needsKey(s);
  return k !== '' && s.restockHidden !== k;
};

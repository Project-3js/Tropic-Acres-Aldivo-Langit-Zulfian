import { AnimatePresence, motion, type MotionStyle } from 'framer-motion';
import { ArrowLeft, Moon, RotateCcw, Sun } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { KIOSK_TIERS, canopySecondary, isKioskHours, kioskSlotCount, orderLines, produceShortName } from '../data/catalog';
import { CropIcon } from '../data/cropIcons';
import { entrySideOf, exitSideOf, makeCustomer } from '../data/npcProfiles';
import { NPC_PATIENCE_MS } from '../systems/NpcPaths';
import { CLOSURE_TEXT, EFFECT_HINT, dayPhase, envEffect, envPillText, isTipWeather, isWindy, kioskClosure, lampLevel, sunPos } from '../systems/KioskEnv';
import {
  COMBO_PATIENCE,
  COUNTER_LEAVE_WALK_MS,
  COUNTER_OPEN_CALM_MS,
  COUNTER_OPEN_STAGGER_MS,
  COUNTER_WALK_MS,
  JOKO_PACK_MS,
  comboBonusPct,
  counterQueue,
  customerName,
  nextNeeded,
  orderSpeech,
  orderTotal,
  packedComplete,
  packedTotal,
  patienceLeft,
  saleQuote,
  shelfAvailable,
  shelfItems,
  shelfUnitPrice,
  stageOrder,
  superOffered,
} from '../systems/KioskCounter';
import { RestockNote, restockShown } from './RestockBanner';
import { useGameStore, type GameStore } from '../store/useGameStore';
import type { BuildingTier, NpcLook, NpcState, ProduceId } from '../types/game';
import { CoinIcon } from './CropIcon';
import { BagStack, BrassScale, Bulb, CounterScenery, HangingSign, Lantern, MiniPlant, ProduceBasket, ShoppingBag, SvgScooterRider, bagSlots } from './KioskArt';
import { KioskCustomerSprite, SPRITE_RATIO, SPRITE_VB, hatTopOf } from './KioskCustomerSprite';

// ============================================================================
// v1.20/1.21 — Mode Etalase Kios: SUDUT PANDANG PENJUAL (First-Person POV dari balik meja kios)
// Satu adegan menyatu dari belakang ke depan (bukan kotak dashboard terpisah):
//  1. Atap kanopi + tiang kios kiri/kanan + papan tanda gantung (tiang kanan) + tiket pesanan menggantung
//  2. Seberang meja: latar jalan/pasar + pelanggan DEWASA setengah badan (profil NPC = model 3D) — #1 di depan meja
//     menunjuk keranjang yang dipesan, #2… = 0,86× tetap; jalan santai masuk dari kiri/kanan, maju, menerima
//     kantong lalu berbalik pergi
//  3. Deretan keranjang anyaman di atas meja (isi mengikuti stok) — stok, harga & 🔥 menempel di tepi depan keranjang
//  4. Meja bungkus depan: Kantong Plastik (terbentang) → isi (melesat masuk) → BUNGKUS (ikat & serah); Joko di sudut meja
// Overlay di atas <Canvas> (dunia 3D tetap terpasang) · tanpa blur latar · tanpa setState per frame
// ============================================================================

const pad2 = (n: number) => String(n).padStart(2, '0');
const clockText = (m: number) => `${pad2(Math.floor(m / 60) % 24)}:${pad2(m % 60)}`;
const activeNpc = (s: GameStore): NpcState | null => s.npcs.find((n) => n.id === s.counter.activeId && n.phase === 'WAITING') ?? null;
const jokoHelping = (s: GameStore): boolean => s.progress.workers.seller.hired && s.progress.workers.seller.active && !s.tutorial.active;
const BAG_NAME: Record<BuildingTier, string> = { 1: 'Plastik Pasar', 2: 'Plastik Segar', 3: 'Kantong Premium' };
/** v1.26 — langkah santai 2,8 dtk (rentang 2,6–3,2 dtk) dari luar layar, kecepatan tetap (linear) + animasi langkah kaki & ayunan tangan */
const WALK_MS = COUNTER_WALK_MS;
const EASE = 'linear';
/** kantong diikat (±0,42 dtk) → diangkat → diserahkan ke tangan #1 (±0,95 dtk), baru pelanggan berbalik pergi */
const GIVE_MS = 840;
const RECEIVE_MS = 980;
/** v1.26 — status `leaving`: berbalik badan (tampak belakang, 0,32 dtk) lalu berjalan santai 2,5 dtk keluar layar, baru dihapus dari DOM */
const TURN_MS = 320;
const LEAVE_WALK_MS = COUNTER_LEAVE_WALK_MS;
const LEAVE_MS = TURN_MS + LEAVE_WALK_MS;
/** #2 mulai maju saat #1 (sudah memegang kantong) berbalik badan */
const ADVANCE_DELAY = RECEIVE_MS + 120;
/** skala tetap: #1 = 1 · semua antrean di belakang = 0,86 (tidak menyusut bertahap) */
const BACK_SCALE = 0.86;
/** bibir papan meja di dalam baris keranjang (px dari atas baris; sama dengan latar .kc-crates di CSS) */
const COUNTER_LIP = 16;

/** ukuran ikon tumpukan di keranjang mengikuti tinggi layar (dibaca saat buka / ubah ukuran, bukan per frame) */
const useIconSize = (): number => {
  const pick = () => (window.innerHeight <= 372 ? 17 : window.innerHeight <= 430 ? 19 : 24);
  const [s, setS] = useState(pick);
  useEffect(() => {
    const on = () => setS(pick());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return s;
};

// ----------------------------------------------------------------------------
// Bar kesabaran (hijau → kuning → merah) — animasi CSS, dihitung sekali saat tiket muncul
// ----------------------------------------------------------------------------
const Patience = ({ npc, frozen }: { npc: NpcState; frozen: boolean }) => {
  const [style] = useState<CSSProperties>(() => {
    const elapsed = Math.max(0, Date.now() - npc.phaseStartedAt);
    return frozen ? {} : { animationDuration: `${NPC_PATIENCE_MS}ms`, animationDelay: `-${Math.min(elapsed, NPC_PATIENCE_MS)}ms` };
  });
  return (
    <span className="kc-patience" aria-hidden="true">
      <span className={`kc-patience__fill${frozen ? ' is-frozen' : ''}`} style={style} />
    </span>
  );
};

// ----------------------------------------------------------------------------
// Lapisan atas: Mini-HUD (Koin · Jam + BUKA/TUTUP · Tier + bonus harga · Kembali ke Kebun)
// ----------------------------------------------------------------------------
const CounterHud = () => {
  const coins = useGameStore((s) => s.progress.coins);
  const minutes = useGameStore((s) => s.clockMinutes);
  // v1.22: hujan deras / malam → otomatis TUTUP (pilihan pemain tetap tersimpan, buka lagi sendiri saat reda)
  const open = useGameStore((s) => kioskClosure(s.progress.kioskOpen, s.progress.weather.current, s.clockMinutes) === null);
  const env = useGameStore((s) => envPillText(s.progress.weather.current, s.clockMinutes));
  const envKey = useGameStore((s) => `${s.progress.weather.current}|${dayPhase(s.clockMinutes)}|${envEffect(s.progress.weather.current, s.clockMinutes)}`);
  const tier = useGameStore((s) => s.farm.kioskTier);
  const toggle = useGameStore((s) => s.toggleKiosk);
  const close = useGameStore((s) => s.closeKioskCounter);
  const night = !isKioskHours(minutes);
  const bonus = Math.round(KIOSK_TIERS[tier].priceBonus * 100);
  return (
    <div className="kc-hud">
      <div className="kc-hud__group">
        <div className="kc-pill" data-counter-coin="1" title="Koin">
          <CoinIcon size={18} />
          <motion.b key={coins} initial={{ scale: 1.3, color: '#C77C00' }} animate={{ scale: 1, color: '#5C3A1C' }}>
            {coins.toLocaleString('id-ID')}
          </motion.b>
        </div>
        <div className="kc-pill kc-pill--clock">
          {night ? <Moon size={14} strokeWidth={2.6} /> : <Sun size={14} strokeWidth={2.6} />}
          <b>{clockText(minutes)}</b>
          <button
            type="button"
            className={`kc-toggle ${open ? 'is-open' : 'is-closed'}`}
            onClick={toggle}
            title={night ? 'Kios tutup malam — buka lagi pukul 06:00' : open ? 'Ketuk untuk menutup kios' : 'Ketuk untuk membuka kios'}
            data-tutorial-target="counter-kiosk-toggle"
            data-guide-id="counter-kiosk-toggle"
          >
            {open ? 'BUKA' : 'TUTUP'}
          </button>
        </div>
        <span className="kc-pill kc-env" data-env={envKey} title={EFFECT_HINT[envKey.split('|')[2] as keyof typeof EFFECT_HINT]}>
          {env}
        </span>
      </div>
      <div className="kc-hud__group kc-hud__mid" data-guide-id="counter-tier">
        <span className="kc-tier">
          Tier {tier} • {KIOSK_TIERS[tier].name}
        </span>
        <span className={`kc-bonus${bonus === 0 ? ' is-zero' : ''}`} data-bonus={bonus}>
          +{bonus}% Harga Jual
        </span>
      </div>
      <button type="button" className="kc-back" onClick={close} data-tutorial-target="counter-close" data-guide-id="counter-close" aria-label="Kembali ke Kebun">
        <ArrowLeft size={16} strokeWidth={3} />
        <span>Kembali ke Kebun</span>
      </button>
    </div>
  );
};

const Facade = ({ tier }: { tier: BuildingTier }) => (
  <div className={`kc-facade kc-facade--t${tier}`} aria-hidden="true" data-facade={tier}>
    <span className="kc-facade__cloth" />
    <span className="kc-facade__beam" />
    {tier === 1 && (
      <>
        <span className="kc-facade__lantern kc-facade__lantern--l kc-facade__bulb">
          <Bulb />
        </span>
        <span className="kc-facade__lantern kc-facade__lantern--r kc-facade__bulb">
          <Bulb />
        </span>
      </>
    )}
    {tier === 2 && <span className="kc-facade__lights" />}
    {tier === 3 && (
      <>
        <span className="kc-facade__lantern kc-facade__lantern--l">
          <Lantern />
        </span>
        <span className="kc-facade__lantern kc-facade__lantern--r">
          <Lantern />
        </span>
      </>
    )}
  </div>
);

// ----------------------------------------------------------------------------
// Atas: tiket pesanan menggantung (#1 … #N sesuai Tier Kios)
// ----------------------------------------------------------------------------
const TicketRow = () => {
  const npcs = useGameStore((s) => s.npcs);
  const activeId = useGameStore((s) => s.counter.activeId);
  const packed = useGameStore((s) => s.counter.packed);
  const tier = useGameStore((s) => s.farm.kioskTier);
  const frozen = useGameStore((s) => s.tutorial.active);
  const select = useGameStore((s) => s.counterSelect);
  const status = useGameStore((s): string => {
    // alasan lengkap tampil di papan TUTUP di tengah panggung — di baris tiket cukup ringkas
    const closed = kioskClosure(s.progress.kioskOpen, s.progress.weather.current, s.clockMinutes);
    if (closed === 'malam') return '🌙 Kios TUTUP — malam hari';
    if (closed === 'hujan_deras') return '⛈️ Kios TUTUP sementara — hujan deras';
    if (closed) return CLOSURE_TEXT[closed];
    const stock = s.progress.eggs + Object.values(s.progress.harvest).reduce((a, b) => a + b, 0);
    if (stock <= 0) return 'Belum ada hasil panen untuk dijual — panen dulu, ya!';
    return 'Menunggu pelanggan mampir...';
  });
  const slots = kioskSlotCount(tier);
  const { waiting, arriving } = counterQueue(npcs);
  const list = [...waiting, ...arriving].slice(0, slots);
  const empty = waiting.length === 0 && arriving.length === 0;
  return (
    <div className="kc-tickets" style={{ '--kc-slots': slots } as CSSProperties} data-guide-id="counter-tickets" data-tutorial-target="counter-tickets" data-slots={slots}>
      {Array.from({ length: slots }, (_, i) => {
        const n = list[i];
        const tilt = i % 2 === 0 ? 'is-tilt-l' : 'is-tilt-r';
        if (!n) {
          return (
            <div key={`empty-${i}`} className={`kc-ticket is-empty ${tilt}`} data-ticket-slot={i + 1}>
              <b>#{i + 1}</b>
              {!empty && <span>Kosong</span>}
            </div>
          );
        }
        if (n.phase !== 'WAITING') {
          return (
            <div key={n.id} className={`kc-ticket is-arriving ${tilt}`} data-ticket-slot={i + 1}>
              <b>#{i + 1}</b>
              <span>🚶 Sedang datang…</span>
            </div>
          );
        }
        const active = n.id === activeId;
        return (
          <button
            key={n.id}
            type="button"
            className={`kc-ticket ${tilt}${active ? ' is-active' : ''}${n.vip ? ' is-vip' : ''}`}
            onClick={() => select(n.id)}
            aria-pressed={active}
            data-ticket-slot={i + 1}
            data-ticket-npc={n.id}
          >
            <span className="kc-ticket__head">
              <b>#{i + 1}</b>
              {n.vip && <span className="kc-vip">👑 VIP</span>}
            </span>
            <span className="kc-ticket__items">
              {orderLines(n.order).map((l) => {
                const done = active && (packed[l.cropId] ?? 0) >= l.qty;
                return (
                  <span key={l.cropId} className={`kc-ticket__item${done ? ' is-done' : ''}`} data-ticket-item={l.cropId}>
                    <CropIcon crop={l.cropId} size={16} />×{l.qty}
                    {done && <i className="kc-tick">✓</i>}
                  </span>
                );
              })}
            </span>
            <Patience npc={n} frozen={frozen} />
          </button>
        );
      })}
      {empty && (
        <div className="kc-tickets__status" role="status">
          <span>{status}</span>
        </div>
      )}
    </div>
  );
};

// ----------------------------------------------------------------------------
// Lapisan tengah: deretan keranjang anyaman di atas meja (stok, harga & 🔥 menempel di tepi depan keranjang)
// ----------------------------------------------------------------------------
type TapResult = ReturnType<GameStore['counterAdd']>;
const CrateRow = ({ onTap }: { onTap: (id: ProduceId, r: TapResult) => void }) => {
  const progress = useGameStore((s) => s.progress);
  const farm = useGameStore((s) => s.farm);
  const packed = useGameStore((s) => s.counter.packed);
  const jokoFx = useGameStore((s) => s.counter.jokoFx);
  const order = useGameStore((s) => activeNpc(s)?.order ?? null);
  const activeId = useGameStore((s) => s.counter.activeId);
  const superIds = useGameStore((s) => s.counter.superIds);
  const bag = useGameStore((s) => s.counter.bag);
  const add = useGameStore((s) => s.counterAdd);
  const size = Math.round(useIconSize() * 1.15);
  const [pop, setPop] = useState<{ id: ProduceId; k: number; ok: boolean } | null>(null);
  const items = shelfItems(progress, farm);
  const tier = farm.kioskTier;
  return (
    <div className={`kc-crates kc-crates--t${tier}`} style={{ '--kc-n': items.length } as CSSProperties} data-guide-id="counter-shelf" data-items={items.length}>
      {tier === 3 && <span className="kc-crates__spots" aria-hidden="true" />}
      {items.map((id) => {
        const avail = shelfAvailable(progress, packed, id);
        const trend = id !== 'telur' && progress.marketTrend.today.includes(id);
        const need = order ? orderLines(order).find((l) => l.cropId === id) : undefined;
        const wanted = bag && !!need && (packed[id] ?? 0) < need.qty;
        const fx = pop?.id === id ? (pop.ok ? ' is-pop' : ' is-shake') : '';
        const joko = jokoFx?.id === id;
        // v1.23: ✨ Super — 1 item emas di keranjang yang dipesan (stok ≥ 1, belum diambil, pesanan masih kurang)
        const sup = !!activeId && !!need && avail >= 1 && (packed[id] ?? 0) < need.qty && !superIds.includes(id) && superOffered(activeId, id);
        return (
          <button
            key={`${id}-${pop?.id === id ? pop.k : 0}-${joko ? jokoFx?.at : 0}`}
            type="button"
            className={`kc-item${avail <= 0 ? ' is-empty' : ''}${wanted ? ' is-wanted' : ''}${fx}${joko ? ' is-joko' : ''}${sup ? ' has-super' : ''}`}
            aria-disabled={avail <= 0 || undefined}
            onClick={() => {
              const r = add(id, 'player');
              setPop((p) => ({ id, k: (p?.k ?? 0) + 1, ok: r === 'ok' }));
              onTap(id, r);
            }}
            data-tutorial-target={`counter-item-${id}`}
            data-counter-item={id}
            aria-label={`${produceShortName(id)} — stok ${avail}, ${shelfUnitPrice(progress, tier, id)} Koin`}
          >
            <ProduceBasket id={id} stock={avail} tier={tier} size={size} />
            {sup && (
              <span className="kc-super" data-super={id} aria-label={`${produceShortName(id)} kualitas Super`}>
                <span className="kc-super__item">
                  <CropIcon crop={id} size={Math.round(size * 0.86)} />
                </span>
                <b className="kc-super__tag">✨ Super</b>
              </span>
            )}
            <span className="kc-item__stock" data-stock={avail}>
              {avail}
            </span>
            {trend && <span className="kc-item__hot">🔥 Ramai</span>}
            <span className="kc-item__plate">
              <span className="kc-item__name">{produceShortName(id)}</span>
              <span className="kc-item__price">
                <CoinIcon size={10} />
                {shelfUnitPrice(progress, tier, id)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
};

// ----------------------------------------------------------------------------
// v1.23 — Panduan Kios interaktif 3 langkah (sekali saja; flag hasSeenKioskCounterTutorial di save)
//   1. sorot Kantong Plastik → 2. sorot keranjang yang dipesan → 3. sorot BUNGKUS · selesai di penjualan pertama
// ----------------------------------------------------------------------------
type CoachStep = 0 | 1 | 2 | 3;
const coachStep = (s: GameStore): CoachStep => {
  if (s.progress.flags.hasSeenKioskCounterTutorial) return 0;
  if (kioskClosure(s.progress.kioskOpen, s.progress.weather.current, s.clockMinutes) !== null) return 0;
  const n = activeNpc(s);
  if (!n) return 0;
  if (!s.counter.bag) return 1;
  return packedComplete(s.counter.packed, n.order) ? 3 : 2;
};
/** elemen yang disorot cincin panduan */
const coachTarget = (s: GameStore): string | null => {
  const st = coachStep(s);
  if (st === 0 || restockShown(s)) return null;
  if (st === 1) return '[data-tutorial-target="counter-bag-btn"]';
  if (st === 3) return '[data-tutorial-target="counter-serve"]';
  const n = activeNpc(s);
  if (!n) return null;
  const id = nextNeeded(s.progress, s.counter.packed, n.order) ?? orderLines(n.order)[0].cropId;
  return `[data-counter-item="${id}"]`;
};

const CoachNote = ({ style }: { style: CSSProperties }) => {
  const step = useGameStore(coachStep);
  const names = useGameStore((s) => {
    const n = activeNpc(s);
    return n ? orderLines(n.order).map((l) => produceShortName(l.cropId)).join(' / ') : '';
  });
  const finish = useGameStore((s) => s.finishKioskCoach);
  if (step === 0) return null;
  return (
    <div className="kc-note kc-note--coach" style={style} role="status" data-kc-coach={step}>
      <div className="kc-note__head">
        <span className="kc-note__badge">Panduan Kios · {step}/3</span>
        <button type="button" className="kc-note__skip" onClick={finish} data-kc-coach-skip="1" title="Tutup panduan etalase (tidak muncul lagi)">
          Lewati Panduan
        </button>
      </div>
      <p className="kc-note__text">
        {step === 1 ? (
          <>
            Ketuk <b>Kantong Plastik</b> dulu untuk menyiapkan bungkus di meja.
          </>
        ) : step === 2 ? (
          <>
            Ketuk keranjang <b>{names}</b> sesuai pesanan pelanggan.
          </>
        ) : (
          <>
            Pesanan lengkap! Tekan <b>BUNGKUS</b> untuk mengikat plastik & serahkan ke pelanggan.
          </>
        )}
      </p>
      <span className="kc-note__dots" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <i key={i} className={i < step ? 'is-done' : i === step ? 'is-now' : ''} />
        ))}
      </span>
    </div>
  );
};

/** cincin sorot bercahaya di target panduan — posisi ditulis langsung ke DOM (tanpa setState per frame) */
const CoachRing = () => {
  const sel = useGameStore(coachTarget);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = ref.current;
    if (!sel || !w) return undefined;
    let el: HTMLElement | null = null;
    let raf = 0;
    let key = '';
    const loop = () => {
      if (!el || !el.isConnected) el = document.querySelector<HTMLElement>(sel);
      const r = el?.getBoundingClientRect();
      const k = r && r.width > 0 ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}` : 'none';
      if (k !== key) {
        key = k;
        if (!r || k === 'none') w.style.visibility = 'hidden';
        else {
          w.style.visibility = 'visible';
          w.style.transform = `translate3d(${Math.round(r.left + r.width / 2)}px,${Math.round(r.top + r.height / 2)}px,0)`;
          w.style.setProperty('--tw', `${r.width}px`);
          w.style.setProperty('--th', `${r.height}px`);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [sel]);
  if (!sel) return null;
  return (
    <div ref={ref} className="tut-pointer tut-pointer--extra kc-coach-ring" style={{ visibility: 'hidden' }} aria-hidden="true" data-kc-coach-ring={sel}>
      <span className="tut-pointer__ring" />
    </div>
  );
};

// ----------------------------------------------------------------------------
// Lapisan seberang meja: latar + pelanggan dewasa setengah badan
// (jalan masuk dari kiri/kanan · maju antrean · menerima kantong · berbalik pergi)
// ----------------------------------------------------------------------------
interface Leaver {
  key: string;
  npc: NpcState;
  from: number;
  scale: number;
  happy: boolean;
  side: 'left' | 'right';
  /** happy: berdiri menerima kantong dulu (ms) */
  delay: number;
  items: ProduceId[];
}
interface StageBox {
  w: number;
  h: number;
  /** tepi bawah baris tiket & tepi atas baris keranjang — dari BARIS GRID tetap (bukan isi tiket) */
  tixBottom: number;
  crateTop: number;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const slotScale = (i: number) => (i === 0 ? 1 : BACK_SCALE);

/**
 * v1.21 — ukuran KANONIK: tinggi sprite #1 hanya bergantung pada ukuran layar (baris grid), tidak pada isi tiket
 * atau urutan transaksi → pelanggan pertama & berikutnya selalu sama besar. #2… = 0,86× tetap.
 */
const layoutOf = (b: StageBox, slots: number) => {
  const bubbleW = Math.round(clamp(b.w * 0.29, 176, 250));
  const waistY = b.crateTop + COUNTER_LIP + 6;
  const headTopY = b.tixBottom + 8;
  const frac = (SPRITE_VB.waist - SPRITE_VB.headTop) / SPRITE_VB.h;
  const H = Math.round(clamp((waistY - headTopY) / frac, 100, 172));
  const W1 = H * SPRITE_RATIO;
  const W2 = W1 * BACK_SCALE;
  const x1 = 8 + bubbleW + 10;
  const after1 = x1 + W1 * 0.86;
  const others = Math.max(1, slots - 1);
  const room = b.w - 116 - 8 - after1 - W2;
  const step = others <= 1 ? 0 : clamp(room / (others - 1), 30, 76);
  const slotX = (i: number) => Math.round(i === 0 ? x1 : after1 + (i - 1) * step);
  // jarak dasar svg ke garis pinggang (pinggang selalu tersembunyi di balik papan meja)
  const below = ((SPRITE_VB.h + SPRITE_VB.y - SPRITE_VB.waist) / SPRITE_VB.h) * H;
  const bottom = (scale: number) => Math.round(b.h - waistY - below * scale);
  // v1.23: mulai/selesai di luar layar: −120% (kiri) / +120% (kanan) lebar sprite dari tepi panggung
  // v1.26: titik mulai/akhir di luar layar = −125% / +125% lebar sprite (tidak pernah terlihat di frame pertama)
  return { bubbleW, H, W1, slotX, bottom, waistY, offL: Math.round(-W1 * 1.25), offR: Math.round(b.w + W1 * 0.25) };
};

/** baris grid etalase → kotak panggung (dibaca saat buka/ubah ukuran layar saja) */
const measureStage = (el: HTMLElement): StageBox => {
  const r = el.getBoundingClientRect();
  const kc = el.closest('.kc') as HTMLElement | null;
  const cs = kc ? getComputedStyle(kc) : null;
  const rows = cs ? cs.gridTemplateRows.split(' ').map((v) => parseFloat(v)) : [];
  const gap = cs ? parseFloat(cs.rowGap) || 0 : 0;
  const tix = rows.length >= 5 && Number.isFinite(rows[1]) ? rows[1] : 50;
  const mid = rows.length >= 5 && Number.isFinite(rows[2]) ? rows[2] : r.height - 130;
  return { w: Math.round(r.width), h: Math.round(r.height), tixBottom: Math.round(tix), crateTop: Math.round(tix + gap + mid + gap) };
};

/** item kantong (urutan masuk) */
const bagList = (packed: Partial<Record<ProduceId, number>>): ProduceId[] => {
  const out: ProduceId[] = [];
  (Object.keys(packed) as ProduceId[]).forEach((id) => {
    for (let i = 0; i < (packed[id] ?? 0); i++) out.push(id);
  });
  return out;
};

// ----------------------------------------------------------------------------
// v1.25 — warga yang SEKADAR MELINTAS di jalan desa belakang antrean (tidak berhenti membeli):
// tiap 6–11 dtk muncul pejalan kaki setengah badan (lebih kecil = lebih jauh) atau pengendara motor pelan.
// Gerak = animasi CSS transform (tanpa setState per frame); elemen dihapus saat animasinya selesai.
// ----------------------------------------------------------------------------
/** opsi kait uji: arah, tampilan, atau durasi tertentu */
interface PasserOpts {
  dir?: 'l2r' | 'r2l';
  look?: NpcLook;
  dur?: number;
}
interface Passer {
  key: number;
  kind: 'walk' | 'motor';
  dir: 'l2r' | 'r2l';
  dur: number;
  look: NpcLook;
}
/** v1.27 — skala perspektif warga melintas: ±0,70× ukuran pelanggan di depan meja */
const PASS_SCALE = 0.7;
/** durasi menyeberangi layar dari luar tepi ke luar tepi seberang (ms) */
export const PASS_WALK_MS: readonly [number, number] = [6500, 9000];
const PASS_MOTOR_MS: readonly [number, number] = [4600, 5600];
/** jalan tanah di balik pagar (koordinat lanskap 640×200): pinggang warga ±tinggi palang pagar bawah, roda motor di tengah lintasan */
const PASS_WAIST_LAND_Y = 141;
const PASS_WHEEL_LAND_Y = 133;
const MOTO_PAL = [
  { body: '#E63946', helmet: '#FFFFFF', shirt: '#2A9D8F', skin: '#E0A87E' },
  { body: '#1D6FB8', helmet: '#FFD93D', shirt: '#F4A261', skin: '#C68642' },
  { body: '#2B2D42', helmet: '#E76F51', shirt: '#90BE6D', skin: '#8D5524' },
];
const rndRange = (a: number, b: number) => a + Math.random() * (b - a);
/** kait uji/debug: munculkan warga melintas sekarang (dipasang selama etalase terbuka) */
export const kioskPasserHook: { spawn: ((kind?: 'walk' | 'motor', opts?: PasserOpts) => void) | null } = { spawn: null };

/** titik-y panggung dari koordinat lanskap (svg 640×200, preserveAspectRatio xMidYMax slice) */
const landY = (box: StageBox, y: number): number => box.h - (200 - y) * Math.max(box.w / 640, box.h / 200);

/**
 * v1.25/v1.27 — warga yang SEKADAR MELINTAS di jalan tanah di balik pagar kebun (tidak berhenti membeli).
 * Dirender DI DALAM lanskap etalase: di depan bukit & jalan belakang, di belakang semak + pagar + jalan depan,
 * jadi pinggang ke bawah tertutup pagar. Tampak SAMPING menghadap arah jalan (dibalik untuk arah kiri) dengan
 * siklus jalan penuh. Gerak lintasan = animasi CSS transform; irama langkah disesuaikan kecepatan lintasan.
 */
const BackgroundPassers = memo(({ H, box, umbrella, active }: { H: number; box: StageBox; umbrella: boolean; active: boolean }) => {
  const [list, setList] = useState<Passer[]>([]);
  const seq = useRef(0);
  const spawn = useCallback((kind?: 'walk' | 'motor', opts?: PasserOpts) => {
    const k = kind ?? (Math.random() < 0.3 ? 'motor' : 'walk');
    seq.current += 1;
    const range = k === 'motor' ? PASS_MOTOR_MS : PASS_WALK_MS;
    const p: Passer = {
      key: seq.current,
      kind: k,
      dir: opts?.dir ?? (Math.random() < 0.5 ? 'l2r' : 'r2l'),
      dur: opts?.dur ?? rndRange(range[0], range[1]),
      look: opts?.look ?? makeCustomer(null, []).look,
    };
    setList((ls) => [...ls.slice(-2), p]);
  }, []);
  useEffect(() => {
    if (!active) return undefined;
    kioskPasserHook.spawn = spawn;
    let t = 0;
    const tick = () => {
      spawn();
      t = window.setTimeout(tick, rndRange(6000, 11000));
    };
    t = window.setTimeout(tick, rndRange(3000, 5000));
    return () => {
      window.clearTimeout(t);
      if (kioskPasserHook.spawn === spawn) kioskPasserHook.spawn = null;
    };
  }, [active, spawn]);
  const h = Math.round(H * PASS_SCALE);
  const w = Math.round(h * SPRITE_RATIO);
  const motoH = Math.round(H * 0.5);
  const motoW = Math.round(motoH * 1.2);
  // pinggang di belakang palang pagar; kepala tidak boleh menembus baris tiket
  const headSpan = ((SPRITE_VB.waist - SPRITE_VB.headTop) / SPRITE_VB.h) * h;
  const below = ((SPRITE_VB.h + SPRITE_VB.y - SPRITE_VB.waist) / SPRITE_VB.h) * h;
  const waist = Math.max(landY(box, PASS_WAIST_LAND_Y), box.tixBottom - 6 + headSpan);
  const walkBottom = Math.round(box.h - waist - below);
  const motoBottom = Math.round(box.h - Math.max(landY(box, PASS_WHEEL_LAND_Y), box.tixBottom - 6 + motoH * 0.92) - motoH * 0.03);
  // panjang satu langkah ±0,55× tinggi sprite → irama langkah mengikuti kecepatan (tidak "meluncur");
  // 6,5–9 dtk menyeberang ⇒ satu siklus (dua langkah) ±0,85–1,2 dtk, seperti orang berjalan santai
  const stepPx = h * 0.55;
  return (
    <div className="kc-passers" aria-hidden="true" data-passers={list.length} data-pass-waist={Math.round(waist)}>
      {list.map((p) => {
        const isMoto = p.kind === 'motor';
        const pw = isMoto ? motoW : w;
        const from = p.dir === 'l2r' ? -pw - 10 : box.w + 10;
        const to = p.dir === 'l2r' ? box.w + 10 : -pw - 10;
        const speed = Math.abs(to - from) / (p.dur / 1000);
        const stride = Math.min(1.25, Math.max(0.8, (2 * stepPx) / speed));
        const pal = MOTO_PAL[p.key % MOTO_PAL.length];
        return (
          <div
            key={p.key}
            className={`kc-passer kc-passer--${p.kind}`}
            style={
              {
                '--px0': `${from}px`,
                '--px1': `${to}px`,
                '--kc-stride': `${stride.toFixed(2)}s`,
                animationDuration: `${Math.round(p.dur)}ms`,
                bottom: isMoto ? motoBottom : walkBottom,
              } as CSSProperties
            }
            data-passer={p.kind}
            data-dir={p.dir}
            data-stride={stride.toFixed(2)}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) setList((ls) => ls.filter((x) => x.key !== p.key));
            }}
          >
            {isMoto ? (
              <span style={{ display: 'block', width: motoW, height: motoH }}>
                <SvgScooterRider body={pal.body} helmet={pal.helmet} shirt={pal.shirt} skin={pal.skin} dir={p.dir} />
              </span>
            ) : (
              // menghadap arah langkah: profil menghadap kanan, dibalik horizontal saat berjalan ke kiri
              <span className={`kc-passer__face kc-passer__face--${p.dir === 'l2r' ? 'right' : 'left'}`} data-face-dir={p.dir === 'l2r' ? 'right' : 'left'}>
                <KioskCustomerSprite look={p.look} vip={false} height={h} umbrella={umbrella} facing="side" walking />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
});
BackgroundPassers.displayName = 'BackgroundPassers';

// ----------------------------------------------------------------------------
// v1.26 — pelanggan #1 yang SUDAH sampai di depan meja (selesai berjalan masuk). BUNGKUS baru bisa diserahkan
// setelah ia berdiri di depan meja & balon pesanannya terbuka. Penyimpan kecil di luar React state global
// (ditulis sekali per kedatangan, bukan per frame).
// ----------------------------------------------------------------------------
const frontArrival = { id: null as string | null, subs: new Set<() => void>() };
const setFrontArrived = (id: string | null): void => {
  if (frontArrival.id === id) return;
  frontArrival.id = id;
  frontArrival.subs.forEach((f) => f());
};
const subscribeFront = (f: () => void) => {
  frontArrival.subs.add(f);
  return () => {
    frontArrival.subs.delete(f);
  };
};
const useFrontArrived = (): string | null => useSyncExternalStore(subscribeFront, () => frontArrival.id);
/** kait uji: tes lama (fitur lain) boleh melewati jalan-masuk saat etalase dibuka */
const fastOpen = (): boolean => typeof window !== 'undefined' && (window as unknown as { __TA_FAST_COUNTER?: boolean }).__TA_FAST_COUNTER === true;

const PovStage = () => {
  const npcs = useGameStore((s) => s.npcs);
  const activeId = useGameStore((s) => s.counter.activeId);
  const tier = useGameStore((s) => s.farm.kioskTier);
  const packed = useGameStore((s) => s.counter.packed);
  const farmName = useGameStore((s) => s.farm.farmName);
  const progress = useGameStore((s) => s.progress);
  // v1.22: waktu & cuaca real-time (berubah hanya per fase / per 30 menit untuk posisi matahari)
  const weather = useGameStore((s) => s.progress.weather.current);
  const phase = useGameStore((s) => dayPhase(s.clockMinutes));
  const sunStep = useGameStore((s) => Math.floor(s.clockMinutes / 30) * 30);
  const closure = useGameStore((s) => kioskClosure(s.progress.kioskOpen, s.progress.weather.current, s.clockMinutes));
  const umbrella = isTipWeather(weather);
  const restock = useGameStore(restockShown);
  const sun = sunPos(sunStep);
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<StageBox>({ w: 760, h: 230, tixBottom: 50, crateTop: 150 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const apply = () => {
      const next = measureStage(el);
      setBox((b) => (b.w === next.w && b.h === next.h && b.crateTop === next.crateTop && b.tixBottom === next.tixBottom ? b : next));
    };
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const slots = kioskSlotCount(tier);
  const L = layoutOf(box, slots);
  const noteStyle: CSSProperties = {
    top: box.tixBottom + 5,
    width: Math.round(clamp(box.w * 0.35, 214, 300)),
    maxHeight: Math.max(64, box.crateTop - box.tixBottom - 8),
  };
  // v1.25: di seberang meja hanya pelanggan yang SUDAH tiba di antrean 3D (yang masih berjalan di jalan desa
  // cukup tampil sebagai tiket "Sedang datang…") → begitu tiba, ia berjalan masuk dari luar layar lalu memesan
  const order = stageOrder(npcs, activeId).filter((n) => n.phase === 'WAITING');
  const ids = order.map((n) => n.id);
  const idKey = ids.join(',');
  const q = counterQueue(npcs);
  const ticketNo = new Map([...q.waiting, ...q.arriving].map((n, i) => [n.id, i + 1]));
  // v1.26: TIDAK ada lagi yang langsung berdiri di depan meja — saat etalase dibuka, panggung jalan kebun tampil tenang
  // dulu (0,6 dtk), lalu pelanggan yang sudah mengantre berjalan masuk dari pinggir layar satu per satu (selang 0,7 dtk)
  const [placed, setPlaced] = useState<Set<string>>(() => (fastOpen() ? new Set(ids) : new Set()));
  const [leavers, setLeavers] = useState<Leaver[]>([]);
  const [, setTick] = useState(0);
  const prevIdx = useRef<Map<string, number>>(new Map(ids.map((id, i) => [id, i])));
  // jadwal jalan dihitung SINKRON saat urutan berubah, agar jeda "#2 maju setelah #1 berbalik" ikut di frame yang sama
  const layoutPrev = useRef<Map<string, number>>(new Map(ids.map((id, i) => [id, i])));
  const walkPlan = useRef<Map<string, { until: number; delay: number }> | null>(null);
  if (walkPlan.current === null) {
    const now = Date.now();
    const instant = fastOpen();
    walkPlan.current = new Map(
      (instant ? [] : ids).map((id, i) => {
        const delay = COUNTER_OPEN_CALM_MS + i * COUNTER_OPEN_STAGGER_MS;
        return [id, { until: now + delay + WALK_MS + 140, delay }];
      }),
    );
  }
  const plans = walkPlan.current;
  const planKey = useRef(idKey);
  if (planKey.current !== idKey) {
    const prev = layoutPrev.current;
    const sale = useGameStore.getState().counter.lastSale;
    const frontServed = !!sale && prev.get(sale.npcId) === 0 && !ids.includes(sale.npcId) && Date.now() - sale.at < 1500;
    const now = Date.now();
    ids.forEach((id, i) => {
      if (!prev.has(id)) {
        if (!placed.has(id)) plans.set(id, { until: now + WALK_MS + 140, delay: 0 });
      } else if (prev.get(id) !== i) {
        const d = frontServed ? ADVANCE_DELAY : 0;
        plans.set(id, { until: now + d + WALK_MS + 60, delay: d });
      }
    });
    layoutPrev.current = new Map(ids.map((id, i) => [id, i]));
    planKey.current = idKey;
  }
  const nowMs = Date.now();
  const walkOf = (id: string) => {
    const w = plans.get(id);
    return w && w.until > nowMs ? w : null;
  };
  const known = useRef<Map<string, NpcState>>(new Map());
  order.forEach((n) => known.current.set(n.id, n));
  const lastPacked = useRef<ProduceId[]>([]);
  if (Object.keys(packed).length > 0) lastPacked.current = bagList(packed);
  const timers = useRef<number[]>([]);
  const rafs = useRef<number[]>([]);
  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      rafs.current.forEach((r) => cancelAnimationFrame(r));
    },
    [],
  );
  useEffect(() => {
    const prev = prevIdx.current;
    const gone = [...prev.keys()].filter((id) => !ids.includes(id));
    const st = useGameStore.getState();
    if (gone.length > 0) {
      const add: Leaver[] = gone.map((id) => {
        const live = st.npcs.find((n) => n.id === id);
        const npc = live ?? known.current.get(id)!;
        const i = prev.get(id) ?? 0;
        const sale = st.counter.lastSale?.npcId === id ? st.counter.lastSale : null;
        const happy = !!sale || live?.phase === 'SERVED' || (!!live && live.phase === 'LEAVING' && !live.unhappy);
        return {
          key: `${id}-${Date.now()}`,
          npc,
          from: L.slotX(i),
          scale: slotScale(i),
          happy,
          side: exitSideOf(npc),
          delay: happy && i === 0 ? RECEIVE_MS : 0,
          items: sale ? bagList(sale.items) : lastPacked.current,
        };
      });
      setLeavers((ls) => [...ls, ...add]);
      // tetap di DOM selama status leaving (terima kantong → berbalik → jalan keluar layar), baru dihapus
      const longest = Math.max(...add.map((l) => l.delay)) + LEAVE_MS + 150;
      timers.current.push(window.setTimeout(() => setLeavers((ls) => ls.filter((l) => !add.includes(l))), longest));
    }
    const fresh = ids.filter((id) => !placed.has(id));
    if (fresh.length > 0) {
      // frame pertama di luar layar (kiri/kanan sesuai sisi datang) → frame berikutnya ke slot (transisi = berjalan)
      // mount dua tahap: frame 1 dilukis di luar layar → baca tata letak (paksa reflow) → baru pindah ke slot,
      // sehingga browser tidak pernah melewati transisi (pelanggan tidak "muncul seketika" di tengah)
      rafs.current.push(
        requestAnimationFrame(() => {
          rafs.current.push(
            requestAnimationFrame(() => {
              fresh.forEach((id) => ref.current?.querySelector(`[data-walker="${id}"]`)?.getBoundingClientRect());
              setPlaced((p) => new Set([...p, ...fresh]));
            }),
          );
        }),
      );
    }
    // render ulang tiap kali seorang pelanggan selesai melangkah (status jalan → berdiri; balon #1 muncul begitu #1 sampai)
    const ends = [...new Set([...plans.values()].map((w) => w.until - Date.now()).filter((ms) => ms > 0))];
    ends.forEach((ms) => timers.current.push(window.setTimeout(() => setTick((t) => t + 1), ms + 20)));
    prevIdx.current = new Map(ids.map((id, i) => [id, i]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey]);
  const front = order[0] && order[0].phase === 'WAITING' && order[0].id === activeId ? order[0] : null;
  // balon pesanan muncul begitu #1 SAMPAI di depan meja (tanpa menunggu pelanggan lain)
  const arrived = !!front && placed.has(front.id) && !walkOf(front.id);
  useEffect(() => {
    setFrontArrived(arrived && front ? front.id : null);
  }, [arrived, front?.id]);
  useEffect(() => () => setFrontArrived(null), []);
  // tangan menunjuk ke keranjang yang dipesan (dihitung saat item tujuan berubah, bukan per frame)
  const target = front ? (nextNeeded(progress, packed, front.order) ?? orderLines(front.order)[0].cropId) : null;
  const [aim, setAim] = useState<{ side: 'l' | 'r'; deg: number }>({ side: 'l', deg: 0 });
  useLayoutEffect(() => {
    if (!front || !target || !arrived) return;
    const crate = document.querySelector(`[data-counter-item="${target}"]`)?.getBoundingClientRect();
    const fr = ref.current?.querySelector(`[data-walker="${front.id}"] svg.ks`)?.getBoundingClientRect();
    if (!crate || !fr) return;
    const cx = crate.left + crate.width / 2;
    const side: 'l' | 'r' = cx < fr.left + fr.width / 2 ? 'l' : 'r';
    const sx = fr.left + ((side === 'l' ? 30 : 70) / SPRITE_VB.w) * fr.width;
    const sy = fr.top + ((69 - SPRITE_VB.y) / SPRITE_VB.h) * fr.height;
    const ang = (Math.atan2(Math.abs(cx - sx), Math.max(10, crate.top + 18 - sy)) * 180) / Math.PI;
    const deg = Math.round(clamp(ang - 34.5, -32, 38));
    setAim((a) => (a.side === side && a.deg === deg ? a : { side, deg }));
  }, [front?.id, target, arrived, box.w, box.h]);
  // v1.27: warga melintas dirender di dalam lanskap (di balik pagar) — elemen stabil agar lanskap tetap ter-memo
  const passActive = phase !== 'malam' && weather !== 'hujan_deras';
  const passers = useMemo(() => <BackgroundPassers H={L.H} box={box} umbrella={umbrella} active={passActive} />, [L.H, box, umbrella, passActive]);
  return (
    <div className={`kc-stage kc-stage--t${tier}`} ref={ref} data-guide-id="counter-customer" data-stage-count={order.length} data-sprite-h={L.H}>
      <CounterScenery tier={tier} phase={phase} weather={weather} sunX={sun.x} sunY={sun.y}>
        {passers}
      </CounterScenery>
      {order.map((n, i) => {
        const sc = slotScale(i);
        const side = entrySideOf(n);
        const x = placed.has(n.id) ? L.slotX(i) : side === 'left' ? L.offL : L.offR;
        const isFront = i === 0 && n.phase === 'WAITING';
        const plan = walkOf(n.id);
        const wait = plan ? plan.delay : 0;
        const walkingNow = !!plan || !placed.has(n.id);
        const prevX = prevIdx.current.has(n.id) ? L.slotX(prevIdx.current.get(n.id) ?? i) : side === 'left' ? L.offL : L.offR;
        const dir = !placed.has(n.id) ? (side === 'left' ? 'r' : 'l') : x <= prevX ? 'l' : 'r';
        const hatTop = hatTopOf(n.look);
        return (
          <div
            key={n.id}
            className={`kc-walker${walkingNow ? ' is-walking' : ''}${isFront ? ' is-front' : ''}`}
            style={
              {
                transform: `translate3d(${x}px, 0, 0)`,
                zIndex: 20 - i,
                bottom: L.bottom(sc),
                // belum dipasang = berdiri di luar layar tanpa transisi (ukuran panggung yang baru terukur tidak boleh
                // memicu "jalan" dari posisi sementara) → transisi baru aktif saat ia mulai melangkah masuk
                transitionProperty: placed.has(n.id) ? 'transform, bottom' : 'none',
                transitionDuration: `${WALK_MS}ms`,
                transitionTimingFunction: EASE,
                transitionDelay: wait ? `${wait}ms` : '0ms',
                '--kc-walk-delay': `${wait ?? 0}ms`,
              } as CSSProperties
            }
            data-walker={n.id}
            data-slot={i}
            data-entry={side}
            data-dir={dir}
            data-scale={sc}
          >
            {!isFront && (
              <span
                className="kc-walker__no"
                style={{
                  left: Math.round(L.W1 / 2),
                  // di atas topi, tapi tidak pernah tersembunyi di balik tiket menggantung
                  bottom: Math.round(Math.min(((SPRITE_VB.h + SPRITE_VB.y - hatTop) / SPRITE_VB.h) * L.H * sc + 2, box.h - box.tixBottom - 22 - L.bottom(sc))),
                }}
              >
                #{ticketNo.get(n.id) ?? i + 1}
              </span>
            )}
            <div className="kc-walker__scale" style={{ transform: `scale(${sc})`, transitionDuration: `${WALK_MS}ms`, transitionTimingFunction: EASE, transitionDelay: wait ? `${wait}ms` : '0ms' }}>
              <KioskCustomerSprite
                look={n.look}
                vip={!!n.vip}
                height={L.H}
                pose={isFront && arrived ? 'point' : 'idle'}
                pointSide={aim.side}
                aim={aim.deg}
                umbrella={umbrella}
              />
            </div>
          </div>
        );
      })}
      {leavers.map((l) => (
        <div
          key={l.key}
          className={`kc-walker is-walking is-leaving${l.delay > 0 ? ' is-receive' : ''}`}
          style={
            {
              '--from': `${l.from}px`,
              '--to': `${l.side === 'left' ? L.offL : L.offR}px`,
              '--kc-walk-delay': `${l.delay + TURN_MS}ms`,
              '--kc-give': `${GIVE_MS}ms`,
              '--kc-turn-at': `${l.delay}ms`,
              '--kc-turn': `${TURN_MS / 2}ms`,
              animationDuration: `${LEAVE_WALK_MS}ms`,
              animationDelay: `${l.delay + TURN_MS}ms`,
              animationTimingFunction: 'linear',
              zIndex: 30,
              bottom: L.bottom(l.scale),
            } as CSSProperties
          }
          data-leaver={l.npc.id}
          data-state="leaving"
          data-leave-ms={LEAVE_MS}
          data-happy={l.happy ? 1 : 0}
          data-exit={l.side}
          data-dir={l.side === 'left' ? 'l' : 'r'}
        >
          <div className="kc-walker__scale" style={{ transform: `scale(${l.scale})` }}>
            {/* berbalik badan: tampak depan (menerima kantong, senang) → tampak belakang (menenteng kantong, berjalan pergi) */}
            <div className="kc-turn">
              <span className="kc-turn__front">
                <KioskCustomerSprite look={l.npc.look} vip={!!l.npc.vip} height={L.H} mood={l.happy ? 'happy' : 'sad'} carry={l.happy ? tier : null} carryItems={l.items} umbrella={umbrella} />
              </span>
              <span className="kc-turn__back">
                <KioskCustomerSprite look={l.npc.look} vip={!!l.npc.vip} height={L.H} carry={l.happy ? tier : null} carryItems={l.items} umbrella={umbrella} facing="back" />
              </span>
            </div>
          </div>
        </div>
      ))}
      {front && arrived ? (
        <div className={`kc-bubble${front.vip ? ' is-vip' : ''}`} style={{ width: L.bubbleW, top: box.tixBottom + 5 }} data-bubble={front.id}>
          <p className="kc-bubble__text">
            <b className="kc-bubble__name">
              {front.vip && <span className="kc-vip">👑 VIP</span>} {customerName(front)}:
            </b>{' '}
            “{orderSpeech(front)}”
          </p>
          <div className="kc-checklist">
            {orderLines(front.order).map((l) => {
              const have = packed[l.cropId] ?? 0;
              const done = have >= l.qty;
              return (
                <span key={l.cropId} className={`kc-check${done ? ' is-done' : ''}`} data-check={l.cropId}>
                  <CropIcon crop={l.cropId} size={14} />
                  {have}/{l.qty}
                  {done && <span aria-hidden="true">✓</span>}
                </span>
              );
            })}
          </div>
        </div>
      ) : closure && order.length === 0 ? (
        // kios tutup (malam / hujan deras / ditutup) → papan TUTUP + alasannya di tengah panggung
        <div className="kc-closed" style={{ top: box.tixBottom + Math.max(6, (box.crateTop - box.tixBottom) / 2 - 30) }} data-closure={closure} role="status">
          <b className="kc-closed__board">TUTUP</b>
          <span className="kc-closed__text">{CLOSURE_TEXT[closure]}</span>
        </div>
      ) : (
        order.length === 0 && (
          <p className="kc-stage__empty" style={{ top: box.tixBottom + Math.max(8, (box.crateTop - box.tixBottom) / 2 - 14) }} data-stage-empty={q.arriving.length > 0 ? 'arriving' : 'none'}>
            {q.arriving.length > 0 ? '🚶 Pelanggan sedang berjalan ke kios…' : 'Belum ada pelanggan di seberang meja.'}
          </p>
        )
      )}
      {/* hujan miring di latar jalan & kebun (di belakang kanopi: meja & keranjang tetap kering) */}
      {(weather === 'gerimis' || weather === 'hujan' || weather === 'hujan_deras') && (
        <span className={`kc-rain kc-rain--${weather}`} aria-hidden="true" data-rain={weather}>
          <i className="kc-rain__sheet" />
          <i className="kc-rain__sheet kc-rain__sheet--b" />
        </span>
      )}
      {weather === 'hujan_deras' && <span className="kc-flash" aria-hidden="true" />}
      <div className="kc-signhang" style={{ top: box.tixBottom + 2 }}>
        <HangingSign tier={tier} farmName={farmName} bonus={Math.round(KIOSK_TIERS[tier].priceBonus * 100)} />
      </div>
      {/* v1.23: kartu di langit kanan panggung — Panduan Restock (prioritas) atau Panduan Kios 3 langkah */}
      {restock ? <RestockNote style={{ ...noteStyle, width: Math.round(clamp(box.w * 0.43, 250, 350)) }} /> : <CoachNote style={noteStyle} />}
    </div>
  );
};

// ----------------------------------------------------------------------------
// Lapisan depan bawah: Meja Bungkus (Joko di sudut · kantong di tengah · kontrol di kanan)
// ----------------------------------------------------------------------------
const JokoCorner = () => {
  const helping = useGameStore(jokoHelping);
  const hired = useGameStore((s) => s.progress.workers.seller.hired);
  const level = useGameStore((s) => s.progress.workers.seller.speedLevel) as 1 | 2 | 3;
  const busy = useGameStore((s) => {
    const n = activeNpc(s);
    return !!n && !packedComplete(s.counter.packed, n.order) && nextNeeded(s.progress, s.counter.packed, n.order) !== null;
  });
  const bag = useGameStore((s) => s.counter.bag);
  const tick = useGameStore((s) => s.counterJokoTick);
  const ms = JOKO_PACK_MS[level] ?? JOKO_PACK_MS[1];
  useEffect(() => {
    if (!helping) return undefined;
    const iv = window.setInterval(() => tick(), ms);
    return () => window.clearInterval(iv);
  }, [helping, ms, tick]);
  if (!hired) return null;
  if (!helping) {
    return (
      <div className="kc-joko is-off" data-guide-id="counter-joko">
        <span>👨‍🌾 Joko</span>
        <span>diistirahatkan · bungkus manual</span>
      </div>
    );
  }
  return (
    <div className={`kc-joko${busy ? ' is-busy' : ''}`} data-guide-id="counter-joko" data-joko-ms={ms}>
      <span>👨‍🌾 Joko Lv. {level}</span>
      <span>{busy ? (bag ? 'Membantu Bungkus' : 'Mengambil Plastik') : 'Siap Membantu'}</span>
      <span className="kc-joko__bar" aria-hidden="true">
        <i key={`${ms}-${helping}`} style={{ animationDuration: `${ms}ms` }} />
      </span>
    </div>
  );
};

/** posisi rect kantong saat BUNGKUS ditekan (titik awal animasi ikat & serah) */
const handoffFrom: { rect: DOMRect | null } = { rect: null };

/** isi kantong di meja: tiap item baru melesat dari keranjangnya ke mulut plastik, ukuran normal & jelas */
const BagContents = ({ list, iconPx, supers = [] }: { list: ProduceId[]; iconPx: number; supers?: ProduceId[] }) => {
  const seen = useRef<Map<string, true>>(new Map());
  const wrap = useRef<HTMLSpanElement>(null);
  const slots = bagSlots(list.length, 24);
  useLayoutEffect(() => {
    const host = wrap.current;
    if (!host) return;
    host.querySelectorAll<HTMLElement>('[data-bag-item]').forEach((el) => {
      const k = el.dataset.bagItem as string;
      if (seen.current.has(k)) return;
      seen.current.set(k, true);
      const id = el.dataset.crop as string;
      const from = document.querySelector(`[data-counter-item="${id}"] .kc-basket`)?.getBoundingClientRect();
      const to = el.getBoundingClientRect();
      if (!from) return;
      el.style.setProperty('--fx', `${Math.round(from.left + from.width / 2 - (to.left + to.width / 2))}px`);
      el.style.setProperty('--fy', `${Math.round(from.top + from.height * 0.3 - (to.top + to.height / 2))}px`);
      el.classList.add('is-new');
    });
    // item yang dikembalikan → lupakan kuncinya
    const live = new Set(list.map((id, i) => `${id}-${i}`));
    [...seen.current.keys()].forEach((k) => {
      if (!live.has(k)) seen.current.delete(k);
    });
  });
  return (
    <span className="kc-bag__items" ref={wrap}>
      {list.slice(0, 9).map((id, i) => (
        <span
          key={`${id}-${i}`}
          className={`kc-bag__item${supers.includes(id) && list.indexOf(id) === i ? ' is-super' : ''}`}
          data-bag-item={`${id}-${i}`}
          data-crop={id}
          style={{ left: `${(slots[i][0] / 120) * 100}%`, top: `${(slots[i][1] / 110) * 100}%`, width: iconPx, height: iconPx, marginLeft: -iconPx / 2, marginTop: -iconPx / 2, zIndex: 10 - Math.floor(i / 3) }}
        >
          <span className="kc-bag__glyph" style={{ transform: `rotate(${((i * 37) % 24) - 12}deg)` }}>
            <CropIcon crop={id} size={iconPx} />
          </span>
        </span>
      ))}
    </span>
  );
};

const WorkTable = ({ hint, bounceBag }: { hint: string | null; bounceBag: number }) => {
  const tier = useGameStore((s) => s.farm.kioskTier);
  const bag = useGameStore((s) => s.counter.bag);
  const packed = useGameStore((s) => s.counter.packed);
  const jokoFx = useGameStore((s) => s.counter.jokoFx);
  const npc = useGameStore(activeNpc);
  const remove = useGameStore((s) => s.counterRemove);
  const saleAt = useGameStore((s) => s.counter.lastSale?.at ?? 0);
  const superIds = useGameStore((s) => s.counter.superIds);
  const iconPx = Math.round(useIconSize() * 1.18);
  const lines = npc ? orderLines(npc.order) : [];
  const vip = !!npc?.vip;
  const ids = (Object.keys(packed) as ProduceId[]).filter((id) => (packed[id] ?? 0) > 0);
  const list = bagList(packed);
  const total = list.length;
  return (
    <div className={`kc-table kc-table--t${tier}`} data-guide-id="counter-pack">
      <span className="kc-table__label">Meja Bungkus</span>
      <ComboBadge />
      {hint && (
        <span className="kc-table__hint" role="status">
          {hint}
        </span>
      )}
      <div className="kc-table__corner">
        {tier === 2 && <BrassScale />}
        {tier === 3 && <MiniPlant />}
        <JokoCorner />
      </div>
      <div className="kc-table__work">
        <div className={`kc-bag${bag ? ' is-on' : ''}${jokoFx?.id === 'bag' ? ' is-joko' : ''}`} key={bag ? `bag-${jokoFx?.id === 'bag' ? jokoFx.at : 0}` : 'nobag'} data-bag-on={bag ? 1 : 0} data-bag-count={total}>
          {bag ? (
            <span className="kc-bag__wobble" style={{ animationName: total === 0 ? 'none' : total % 2 === 0 ? 'kc-wobble-a' : 'kc-wobble-b' }}>
              <ShoppingBag tier={tier} vip={vip} state="open">
                <BagContents list={list} iconPx={iconPx} supers={superIds} />
              </ShoppingBag>
            </span>
          ) : (
            <span className={`kc-bag__empty${Date.now() - saleAt < 1200 ? ' is-after-sale' : ''}`}>Ambil Kantong Plastik dulu</span>
          )}
        </div>
        {bag && ids.length > 0 && (
          <div className="kc-table__chips">
            {ids.map((id) => {
              const want = lines.find((l) => l.cropId === id)?.qty ?? 0;
              return (
                <button
                  key={`${id}-${jokoFx?.id === id ? jokoFx.at : 0}`}
                  type="button"
                  className={`kc-chip${jokoFx?.id === id ? ' is-joko' : ''}`}
                  onClick={() => remove(id)}
                  title={`Ketuk untuk mengembalikan 1 ${produceShortName(id)} ke keranjang`}
                  aria-label={`${produceShortName(id)} ${packed[id]} dari ${want}`}
                  data-packed={id}
                >
                  <CropIcon crop={id} size={16} />
                  <span>
                    {packed[id]}
                    {want > 0 ? `/${want}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <Actions bounceBag={bounceBag} />
    </div>
  );
};

/** v1.23 — lencana Combo Layanan Kilat (mulai 2x): "⚡ Combo 3x • +10% Tip" */
const ComboBadge = () => {
  const streak = useGameStore((s) => s.kioskComboStreak);
  if (streak < 2) return null;
  return (
    <span key={streak} className={`kc-combo${streak >= 6 ? ' is-max' : ''}`} data-combo={streak} role="status">
      ⚡ Combo {streak}x • +{comboBonusPct(streak)}% Tip
    </span>
  );
};

/** combo yang AKAN berlaku bila BUNGKUS ditekan sekarang (kesabaran pelanggan aktif ≥ 50%) */
const nextComboPct = (s: GameStore): number => {
  const n = activeNpc(s);
  if (!n) return 0;
  const quick = patienceLeft(n, Date.now(), NPC_PATIENCE_MS, s.tutorial.active) >= COMBO_PATIENCE;
  return quick ? comboBonusPct(s.kioskComboStreak + 1) : 0;
};

const Actions = ({ bounceBag }: { bounceBag: number }) => {
  const npc = useGameStore(activeNpc);
  const tier = useGameStore((s) => s.farm.kioskTier);
  const bag = useGameStore((s) => s.counter.bag);
  const packed = useGameStore((s) => s.counter.packed);
  const comboPct = useGameStore(nextComboPct);
  const hasSuper = useGameStore((s) => s.counter.superIds.length > 0);
  const earn = useGameStore((s) => {
    const n = activeNpc(s);
    return n ? saleQuote(s.progress, s.farm.kioskTier, n.order, Boolean(n.vip), { comboPct: nextComboPct(s), superIds: s.counter.superIds }).earn : 0;
  });
  const tipWeather = useGameStore((s) => isTipWeather(s.progress.weather.current));
  const takeBag = useGameStore((s) => s.counterTakeBag);
  const reset = useGameStore((s) => s.counterReset);
  const serve = useGameStore((s) => s.counterServe);
  // v1.26: pelanggan masih melangkah ke meja → kantong boleh diisi, tetapi baru bisa diserahkan setelah ia sampai
  const arrivedId = useFrontArrived();
  const here = !!npc && arrivedId === npc.id;
  const ready = here && bag && packedComplete(packed, npc.order);
  const have = packedTotal(packed);
  const blink = !bag && !!npc;
  return (
    <div className="kc-actions">
      <button
        key={`bagbtn-${bounceBag}`}
        type="button"
        className={`kc-btn kc-btn--bag${blink ? ' is-blink' : ''}${bounceBag > 0 ? ' is-bounce' : ''}${bag ? ' is-taken' : ''}`}
        onClick={() => takeBag('player')}
        aria-disabled={bag || undefined}
        data-tutorial-target="counter-bag-btn"
        data-guide-id="counter-bag-btn"
        title={BAG_NAME[tier]}
      >
        <BagStack tier={tier} />
        <span>Kantong Plastik</span>
      </button>
      <button type="button" className="kc-btn kc-btn--reset" onClick={reset} disabled={have === 0} data-counter-reset="1">
        <RotateCcw size={16} strokeWidth={3} />
        <span>ULANG</span>
      </button>
      <button
        type="button"
        className={`kc-btn kc-btn--serve${ready ? ' is-ready' : ''}`}
        onClick={() => {
          if (npc && !here) return;
          // posisi kantong di meja = titik awal animasi ikat & serah
          handoffFrom.rect = document.querySelector('.kc-bag.is-on .kc-sbag')?.getBoundingClientRect() ?? null;
          serve();
        }}
        aria-disabled={!ready}
        data-tutorial-target="counter-serve"
        data-guide-id="counter-serve"
      >
        {(tipWeather || comboPct > 0 || hasSuper) && (
          <span className="kc-btn__chips">
            {hasSuper && (
              <span className="kc-btn__chip kc-btn__chip--super" data-super-bonus="1">
                ✨ +Bonus Panen Super
              </span>
            )}
            {comboPct > 0 && (
              <span className="kc-btn__chip kc-btn__chip--combo" data-combo-next={comboPct}>
                ⚡ +{comboPct}%
              </span>
            )}
            {tipWeather && (
              <span className="kc-btn__tip" data-tip="15">
                ☔ +15% Tip Hujan
              </span>
            )}
          </span>
        )}
        <span className="kc-btn__main">{npc ? `BUNGKUS • ${customerName(npc)} • ${earn} Koin` : 'BUNGKUS'}</span>
        <span className="kc-btn__sub">
          {!npc
            ? 'Belum ada pesanan'
            : ready
              ? 'Isi pas — ketuk untuk menyerahkan!'
              : !bag
                ? 'Ambil Kantong Plastik dulu'
                : !here && packedComplete(packed, npc.order)
                  ? 'Tunggu pelanggan sampai di meja…'
                  : `Isi kantong: ${have}/${orderTotal(npc.order)}`}
        </span>
      </button>
    </div>
  );
};

// ----------------------------------------------------------------------------
// Animasi serah terima: gagang plastik ditarik & diikat simpul → kantong terangkat → diserahkan ke tangan #1
// (baru kemudian pelanggan berbalik pergi) · koin terbang ke pill Koin + "+145 Koin · +EXP"
// ----------------------------------------------------------------------------
interface FlyState {
  at: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  bag: { left: number; top: number; w: number; h: number; tx: number; ty: number; ts: number } | null;
  /** fase 2: kantong terikat terangkat & diserahkan ke tangan pelanggan */
  go: boolean;
  px: number;
  earn: number;
  tip: number;
  exp: number;
  vip: boolean;
  items: ProduceId[];
  /** v1.23 — Combo & Bonus Panen Super */
  streak: number;
  combo: number;
  superBonus: number;
  supers: ProduceId[];
}
const Handoff = () => {
  const sale = useGameStore((s) => s.counter.lastSale);
  const tier = useGameStore((s) => s.farm.kioskTier);
  const iconPx = Math.round(useIconSize() * 1.18);
  const [fly, setFly] = useState<FlyState | null>(null);
  useLayoutEffect(() => {
    if (!sale) return undefined;
    const from = document.querySelector('.kc-btn--serve')?.getBoundingClientRect();
    const to = document.querySelector('[data-counter-coin]')?.getBoundingClientRect();
    if (!from || !to) return undefined;
    const b = handoffFrom.rect ?? document.querySelector('.kc-table__work')?.getBoundingClientRect() ?? null;
    handoffFrom.rect = null;
    let bag: FlyState['bag'] = null;
    if (b && b.width > 0) {
      const w = Math.min(b.width, (b.height * 120) / 110);
      const h = (w * 110) / 120;
      bag = { left: b.left + (b.width - w) / 2, top: b.top + (b.height - h) / 2, w, h, tx: 0, ty: 0, ts: 1 };
    }
    const x = from.left + from.width / 2;
    const y = from.top + from.height / 2;
    const vw = window.innerWidth;
    setFly({
      at: sale.at,
      x,
      y,
      dx: to.left + 14 - x,
      dy: to.top + to.height / 2 - y,
      bag,
      go: false,
      // pil "+Koin · +EXP" (& pil bonus Combo/Super di bawahnya) tetap di dalam layar
      px: Math.min(Math.max(x, 200), vw - 200),
      earn: sale.earn,
      tip: sale.tip,
      exp: sale.exp,
      vip: sale.vip,
      items: bagList(sale.items),
      streak: sale.streak,
      combo: sale.combo,
      superBonus: sale.superBonus,
      supers: sale.superIds,
    });
    // fase 2 (setelah gagang terikat): simpul kantong mendarat tepat di tangan pelanggan yang menerima
    const g = window.setTimeout(() => {
      const cust = document.querySelector(`[data-leaver="${sale.npcId}"] svg.ks`)?.getBoundingClientRect();
      setFly((f) => {
        if (!f || !f.bag) return f;
        const knotX = f.bag.left + f.bag.w * 0.5;
        const knotY = f.bag.top + f.bag.h * (22 / 110);
        const handX = cust ? cust.left + cust.width * (63.5 / SPRITE_VB.w) : knotX;
        const handY = cust ? cust.top + cust.height * ((76.5 - SPRITE_VB.y) / SPRITE_VB.h) : knotY - 60;
        const ts = cust ? clamp((((120 * 0.3) / SPRITE_VB.w) * cust.width) / f.bag.w, 0.2, 1) : 0.5;
        return { ...f, go: true, bag: { ...f.bag, tx: handX - knotX, ty: handY - knotY, ts } };
      });
    }, 430);
    const t = window.setTimeout(() => setFly(null), 1500);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(g);
    };
  }, [sale]);
  if (!fly) return null;
  return (
    <div className="kc-fly" aria-hidden="true">
      {fly.bag && (
        <span
          className={`kc-fly__bag${fly.go ? ' is-go' : ''}`}
          data-handoff={fly.at}
          style={
            {
              left: fly.bag.left,
              top: fly.bag.top,
              width: fly.bag.w,
              height: fly.bag.h,
              '--tx': `${Math.round(fly.bag.tx)}px`,
              '--ty': `${Math.round(fly.bag.ty)}px`,
              '--ts': fly.bag.ts.toFixed(3),
            } as CSSProperties
          }
        >
          <ShoppingBag tier={tier} vip={fly.vip} state="cinch">
            <span className="kc-bag__items">
              {fly.items.slice(0, 9).map((id, i) => {
                const sl = bagSlots(fly.items.length, 24)[i];
                return (
                  <span
                    key={`${id}-${i}`}
                    className={`kc-bag__item${fly.supers.includes(id) && fly.items.indexOf(id) === i ? ' is-super' : ''}`}
                    style={{ left: `${(sl[0] / 120) * 100}%`, top: `${(sl[1] / 110) * 100}%`, width: iconPx, height: iconPx, marginLeft: -iconPx / 2, marginTop: -iconPx / 2 }}
                  >
                    <span className="kc-bag__glyph" style={{ transform: `rotate(${((i * 37) % 24) - 12}deg)` }}>
                      <CropIcon crop={id} size={iconPx} />
                    </span>
                  </span>
                );
              })}
            </span>
          </ShoppingBag>
        </span>
      )}
      {Array.from({ length: 7 }, (_, i) => (
        <span
          key={`${fly.at}-${i}`}
          className="kc-fly__coin"
          style={{ left: fly.x + (i - 3) * 9, top: fly.y, '--dx': `${fly.dx - (i - 3) * 9}px`, '--dy': `${fly.dy}px`, animationDelay: `${300 + i * 45}ms` } as CSSProperties}
        >
          <CoinIcon size={18} />
        </span>
      ))}
      <span className={`kc-fly__earn${fly.vip ? ' is-vip' : ''}`} style={{ left: fly.px, top: fly.y - 30 }}>
        {fly.vip ? '⭐ VIP puas! ' : ''}+{fly.earn} Koin{fly.tip > 0 ? ` (☔ Tip Hujan +${fly.tip})` : ''}{fly.exp > 0 ? ` · +${fly.exp} EXP` : ''}
      </span>
      {(fly.combo > 0 || fly.superBonus > 0) && (
        <span className="kc-fly__bonus" style={{ left: fly.px, top: fly.y - 6 }} data-fly-bonus="1">
          {[fly.combo > 0 ? `⚡ Combo ${fly.streak}x +${fly.combo}` : '', fly.superBonus > 0 ? `✨ Bonus Panen Super +${fly.superBonus}` : ''].filter(Boolean).join(' · ')}
        </span>
      )}
    </div>
  );
};

// ----------------------------------------------------------------------------
// Root
// ----------------------------------------------------------------------------
const HINTS: Partial<Record<TapResult, (name: string) => string>> = {
  none: () => 'Belum ada pelanggan aktif — tunggu pelanggan mampir.',
  noBag: () => 'Ambil Kantong Plastik dulu!',
  notNeeded: (name) => `Pelanggan tidak memesan ${name}.`,
  full: (name) => `${name} sudah cukup untuk pesanan ini.`,
  noStock: (name) => `Stok ${name} habis — panen lagi, ya!`,
};

const KioskCounter = memo(() => {
  const tier = useGameStore((s) => s.farm.kioskTier);
  const canopy = useGameStore((s) => s.farm.marketZone.canopyColorHex);
  const [hint, setHint] = useState<{ text: string; k: number } | null>(null);
  const [bounceBag, setBounceBag] = useState(0);
  const hintTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(hintTimer.current), []);
  // v1.22: suasana waktu & cuaca real-time (atribut data-* → CSS: langit, lampu, angin, hujan)
  const weather = useGameStore((s) => s.progress.weather.current);
  const phase = useGameStore((s) => dayPhase(s.clockMinutes));
  const lamp = useGameStore((s) => lampLevel(s.clockMinutes));
  const effect = useGameStore((s) => envEffect(s.progress.weather.current, s.clockMinutes));
  const tutorial = useGameStore((s) => s.tutorial.active);
  // v1.23: Panduan Kios 3 langkah belum selesai → pengumuman cuaca ditunda (kartu panduan tetap bersih)
  const coachOn = useGameStore((s) => !s.progress.flags.hasSeenKioskCounterTutorial);
  const pushToast = useGameStore((s) => s.pushToast);
  // efek gameplay cuaca diumumkan saat etalase dibuka & setiap kali berubah (mis. sore tiba / mulai gerimis)
  useEffect(() => {
    if (tutorial || coachOn || effect === 'normal' || effect === 'night' || effect === 'heavy') return;
    pushToast(EFFECT_HINT[effect], 'info');
  }, [effect, tutorial, coachOn, pushToast]);
  // <html data-counter> → toast pindah ke langit di atas pelanggan (tidak menutupi Mini-HUD / tiket / tombol)
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.counter = '1';
    return () => {
      delete root.dataset.counter;
    };
  }, []);
  const onTap = (id: ProduceId, r: TapResult) => {
    const f = HINTS[r];
    window.clearTimeout(hintTimer.current);
    if (r === 'noBag') setBounceBag((b) => b + 1);
    if (!f) {
      setHint(null);
      return;
    }
    setHint((h) => ({ text: f(produceShortName(id)), k: (h?.k ?? 0) + 1 }));
    hintTimer.current = window.setTimeout(() => setHint(null), 1800);
  };
  const style = { '--kc-canopy': canopy, '--kc-canopy2': canopySecondary(canopy) } as unknown as MotionStyle;
  return (
    <motion.div
      className={`kc kc--pov kc--t${tier}`}
      style={style}
      role="dialog"
      aria-modal="true"
      aria-label="Mode Etalase Kios"
      data-kc-tier={tier}
      data-phase={phase}
      data-weather={weather}
      data-lamp={lamp}
      data-effect={effect}
      data-windy={isWindy(weather) || weather === 'hujan' || weather === 'hujan_deras' ? 1 : 0}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 0.18 }}
    >
      <PovStage />
      <Facade tier={tier} />
      <CounterHud />
      <TicketRow />
      <CrateRow onTap={onTap} />
      <WorkTable hint={hint ? hint.text : null} bounceBag={bounceBag} />
      <Handoff />
      <CoachRing />
    </motion.div>
  );
});
KioskCounter.displayName = 'KioskCounter';

export const KioskCounterModal = () => {
  const open = useGameStore((s) => s.modals.kioskCounter && s.screen === 'PLAYING');
  return <AnimatePresence>{open && <KioskCounter key="kiosk-counter" />}</AnimatePresence>;
};

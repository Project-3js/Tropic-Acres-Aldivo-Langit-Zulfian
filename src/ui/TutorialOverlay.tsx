import { AnimatePresence, motion } from 'framer-motion';
import { ArrowBigDown, ChevronRight, ChevronsRight, FastForward, Gift, Moon, Sprout } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CROP_ORDER, TUTORIAL_EXP, TUTORIAL_REWARD, TUT_SEED_GOAL, isKioskHours, produceShortName } from '../data/catalog';
import { nextNeeded, packedComplete } from '../systems/KioskCounter';
import { harvestCount, plantCount, plotStats, seedGoal, waterCount, type TutSeed } from '../systems/TutorialGoals';
import { CropIcon } from './CropIcon';
import { PRACTICE_GROUPS, TOUR_STEPS, bigModalOpen, practiceIndex, tutorialFreeFarm, useGameStore, type GameStore } from '../store/useGameStore';
import type { TutorialStep } from '../types/game';
import { BASIC_WORKERS, WORKERS, WORKER_ORDER } from '../data/workers';
import { PakTaniAvatar } from './CropIcon';
import { WoodButton } from './ModalShell';

const isCoarse = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/**
 * v1.17 — tutorial awal dibagi 2 tahap tegas:
 *  • Tahap 1 — Kenalan Tombol (TOUR_*): tombol skip = "Langsung Praktik" → lompat ke langkah praktik pertama
 *  • Tahap 2 — Praktik (MOVE … SLEEP_NEXT_DAY): tombol kecil netral "Lewati Semua" → tutorial selesai
 */
// v1.26 — Tahap 2 dihitung per LANGKAH PEMAIN (11 grup): mis. "Beli benih & pulang" = 1 langkah, "Istirahat" = pilih buka/tutup + Tidur
const stageOf = (step: TutorialStep): { stage: 1 | 2; total: number; index: number; label: string } =>
  TOUR_STEPS.includes(step)
    ? { stage: 1, total: TOUR_STEPS.length, index: Math.max(1, TOUR_STEPS.indexOf(step) + 1), label: 'Tahap 1 · Kenalan Tombol' }
    : { stage: 2, total: PRACTICE_GROUPS.length, index: Math.max(1, practiceIndex(step)), label: 'Tahap 2 · Praktik' };
const stageLabel = (step: TutorialStep): string => {
  const st = stageOf(step);
  return `${st.label} · ${st.index}/${st.total}`;
};
const StageDots = ({ step }: { step: TutorialStep }) => {
  const { total, index } = stageOf(step);
  return (
    <div className="tutorial-dots" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i + 1 < index ? 'dot dot--done' : i + 1 === index ? 'dot dot--now' : 'dot'} />
      ))}
    </div>
  );
};
/** Tahap 2: tombol sekunder kecil & netral untuk pemain berpengalaman */
const SkipAllButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="tutorial-bubble__skip tutorial-bubble__skip--all" onClick={onClick} title="Akhiri seluruh tutorial & bebas main" data-tutorial-target="tutorial-skip-all">
    Lewati Semua
  </button>
);

// ----------------------------------------------------------------------------
// Lapis 3: panah UI 2D + cincin sorotan pada tombol yang harus ditekan.
// Target ditentukan dari store (berubah jarang); posisi ditulis via ref DOM per frame.
// ----------------------------------------------------------------------------
const HIRE_CARD_LABEL = ['Penanam: tanam otomatis', 'Penyiram: siram otomatis', 'Penjual: jaga kios'];

/** Tur HUD: "id1,id2,…|label" — semua id disorot, label & panah menunjuk id pertama */
const TOUR_TARGETS: Partial<Record<TutorialStep, string>> = {
  TOUR_INFO: 'hud-plate,clock-pill|Info kebun, level & jam',
  TOUR_RESOURCES: 'coin-pill,water-pill,basket-pill|Koin, air & keranjang',
  TOUR_MAIL_QUEST: 'mail-btn,quest-btn|Surat & Tugas',
  TOUR_RESEARCH: 'research|Riset Pasar',
  TOUR_MODES: 'mode-switch|Main · Dekor · Kunjungi',
  TOUR_CAMERA: 'cam-focus,cam-zoom-in,cam-zoom-out,pause-btn,fullscreen-btn|Kamera & menu',
  TOUR_CONTROLS: 'joystick,seed-btn,action|Gerak, Benih & Aksi',
};

/** Mini-tutorial Distrik Pak Tani (kunjungan pertama) */
const resolveWorkerPointer = (s: GameStore): string | null => {
  if (s.workerTut === 'talk') return !bigModalOpen(s) && s.interaction?.kind === 'talk_paktani' ? 'action|Bicara dengan Pak Tani!' : null;
  if (s.workerTut !== 'hire' || !s.modals.hireWorker) return null;
  const card = s.workerTutCard;
  if (card < 3) return `hire-${WORKER_ORDER[card]}|${HIRE_CARD_LABEL[card]}`;
  const affordable = BASIC_WORKERS.filter((r) => !s.progress.workers[r].hired && s.progress.coins >= WORKERS[r].cost).sort((a, b) => WORKERS[a].cost - WORKERS[b].cost)[0];
  return affordable ? `hire-btn-${affordable}|Rekrut di sini!` : 'hireworker-close|Koin kurang — tutup dulu';
};

/** v1.18 — Mode Etalase Kios saat tutorial: buka kios → ketuk komoditas pesanan → Serahkan */
const counterPointer = (s: GameStore): string | null => {
  const t = s.tutorial;
  if (t.step === 'CHECK_QUESTS' || t.step === 'KIOSK_CHOICE') return null; // penjualan pertama baru saja selesai — etalase menutup sendiri
  if (t.step !== 'HARVEST_AND_SELL') return 'counter-close|Kembali ke Kebun';
  if (!CROP_ORDER.some((c) => s.progress.harvest[c] > 0)) return 'counter-close|Panen dulu, ya!';
  if (!isKioskHours(s.clockMinutes)) return 'counter-close|Kios tutup malam';
  if (!s.progress.kioskOpen) return 'counter-kiosk-toggle|Buka kios dulu!';
  const n = s.npcs.find((x) => x.id === s.counter.activeId && x.phase === 'WAITING');
  if (!n) return 'counter-tickets|Tunggu pelanggan datang…';
  // v1.23: Panduan Kios 3 langkah (KioskCoach) yang menyorot Kantong Plastik → keranjang → BUNGKUS
  if (!s.progress.flags.hasSeenKioskCounterTutorial) return null;
  // v1.19–1.21: Kantong Plastik → keranjang yang dipesan → BUNGKUS
  if (!s.counter.bag) return 'counter-bag-btn|Ambil Kantong Plastik!';
  if (packedComplete(s.counter.packed, n.order)) return 'counter-serve|Bungkus!';
  const id = nextNeeded(s.progress, s.counter.packed, n.order);
  return id ? `counter-item-${id}|Ketuk ${produceShortName(id)}!` : null;
};

/** v1.25 — surat terbuka di langkah Tugas Harian: tombol "Terima / Lihat Papan Tugas" di surat harian, selain itu tutup surat */
const mailQuestPointer = (s: GameStore): string => {
  const cur = s.progress.mail.find((m) => m.id === s.mailOpenId) ?? s.progress.mail[0] ?? null;
  const q = s.progress.quests;
  const today = !!cur && cur.kind === 'daily' && !!q && q.day === cur.day;
  if (today && q) return q.accepted ? 'mail-quests|Lihat Tugas Harian!' : 'mail-accept|Terima tugas!';
  return 'mail-close|Tutup, lalu buka Tugas';
};

/** v1.23 — Toko Benih saat tutorial: +5 lalu +1 Wortel sampai 6, kemudian Tomat; lengkap → tutup toko & pulang */
const seedShopPointer = (s: GameStore): string => {
  for (const c of ['wortel', 'tomat'] as TutSeed[]) {
    const miss = TUT_SEED_GOAL - s.progress.seeds[c];
    if (miss <= 0) continue;
    const name = produceShortName(c);
    return miss >= 5 ? `buy-seed-${c}-5|Beli 5 ${name}!` : `buy-seed-${c}-1|+1 ${name} lagi!`;
  }
  return 'seedshop-close|Lengkap! Tutup toko';
};

const resolvePointer = (s: GameStore): string | null => {
  const t = s.tutorial;
  if (s.screen !== 'PLAYING' || s.traveling || s.sleeping) return null;
  if (s.location === 'district' && s.workerTut !== 'off') return resolveWorkerPointer(s);
  if (!t.active) return null;
  // v1.14: fase "Lanjut Berkebun (sampai 19:00)" → tanpa panah/cincin tutorial
  if (tutorialFreeFarm(s)) return null;
  if (s.recap) return 'recap-continue|Pencet untuk lanjut!';
  if (t.step === 'FINISH_GUIDE') return s.levelUps.length > 0 ? null : 'tutorial-claim|Ambil hadiahmu!';
  if (s.levelUps.length > 0 || s.modals.pause || s.modals.settings || s.modals.visit || s.modals.howToPlay) return null;
  if (s.modals.kioskCounter) return counterPointer(s);
  // Tur tombol HUD: sorot semua tombol yang dijelaskan (label di tombol pertama)
  const tour = TOUR_TARGETS[t.step];
  if (tour && !bigModalOpen(s)) return tour;
  if (s.modals.mail) return t.step === 'CHECK_QUESTS' ? mailQuestPointer(s) : t.step === 'OPEN_RESEARCH' ? 'mail-close|Tutup, lalu ketuk Riset' : 'mail-close|Tutup dulu';
  if (s.modals.quests) return 'quests-close|Tutup & lanjut!';
  if (s.modals.research) return t.step === 'GO_TO_MOTORBIKE' ? 'research-close|Tutup, lalu ke motor' : 'research-close|Tutup & lanjut!';
  if (s.modals.seedShop) return t.step === 'BUY_SEED_IN_TOWN' ? seedShopPointer(s) : t.step === 'RETURN_HOME_MOTORBIKE' ? 'seedshop-close|Lengkap! Tutup toko' : 'seedshop-close|Tutup tokonya';
  if (s.modals.upgradeShop) return 'upgradeshop-close|Tutup dulu';
  if (s.plantGesture) return 'swipe-pad|Geser bolak-balik!';
  if (s.modals.seedPicker) return s.seedTargetCell !== null ? 'plant-seed|Pilih benih ini!' : null;
  // Naik Motor membuka pilihan tujuan di semua lokasi:
  //  • belum ke kota untuk beli benih → tunjuk Distrik Pasar Kota
  //  • sedang di kota/distrik tetapi langkahnya di kebun (pulang, tanam, siram, …) → tunjuk Kebun
  if (s.modals.fastTravel) {
    if ((t.step === 'GO_TO_MOTORBIKE' || t.step === 'BUY_SEED_IN_TOWN') && s.location !== 'town') return 'travel-town|Pilih ini!';
    if (s.location !== 'farm' && !(t.step === 'BUY_SEED_IN_TOWN' && s.location === 'town')) return 'travel-farm|Pilih Kebun!';
    return 'fasttravel-close|Tutup dulu';
  }
  const it = s.interaction;
  switch (t.step) {
    case 'MOVE':
      return s.settings.controlMode === 'tap' ? null : 'joystick|Geser ini!';
    case 'GO_TO_MOTORBIKE':
      return it?.kind === 'ride_motor' ? 'action|Pencet ini!' : null;
    case 'BUY_SEED_IN_TOWN':
      return it?.kind === 'seed_shop' || it?.kind === 'ride_motor' ? 'action|Pencet ini!' : null;
    case 'RETURN_HOME_MOTORBIKE':
      return it?.kind === 'ride_home' ? 'action|Pencet ini!' : null;
    case 'INTERACTIVE_PLANT':
      return it?.kind === 'plant' ? 'action|Pencet ini!' : null;
    case 'INTERACTIVE_WATER':
      // ember penuh → tombol sumur nonaktif: panah pindah ke tombol Siram (dekat tanaman kering)
      if (it?.kind === 'fetch_water') return it.enabled ? 'action|Pencet ini!' : null;
      return it?.kind === 'water' && it.enabled ? 'action|Tahan tombol ini!' : null;
    case 'HARVEST_CROPS':
      return it?.kind === 'harvest' && it.enabled ? 'action|Panen!' : null;
    case 'HARVEST_AND_SELL':
      if (it?.kind === 'harvest') return 'action|Pencet ini!';
      if (!isKioskHours(s.clockMinutes) && CROP_ORDER.some((c) => s.progress.harvest[c] > 0)) {
        return it?.kind === 'sleep' ? 'action|Pencet ini!' : null;
      }
      // v1.18: di kios → "Jaga Kios" membuka Mode Etalase (buka kios, bungkus pesanan & Serahkan di sana)
      return it?.kind === 'kiosk_counter' && CROP_ORDER.some((c) => s.progress.harvest[c] > 0) ? 'action|Pencet ini!' : null;
    case 'READ_MAIL':
      return 'mail-btn|Buka Surat!';
    case 'OPEN_RESEARCH':
      return 'research|Ketuk Riset!';
    case 'CHECK_QUESTS':
      return 'quest-btn|Cek Tugas!';
    case 'KIOSK_CHOICE':
      // sorot lencana BUKA/TUTUP di pill jam (kartu pilihan berada di kanan, tidak menutupi target)
      return s.location === 'farm' ? 'hud-kiosk-toggle|Buka / Tutup di sini' : null;
    case 'SLEEP_NEXT_DAY':
      return it?.kind === 'sleep' ? 'action|Pencet ini!' : null;
    default:
      return null;
  }
};

/** Target yang sudah punya instruksi sendiri (panel geser) cukup diberi cincin sorot, tanpa label */
const RING_ONLY = new Set(['swipe-pad', 'hire-planter', 'hire-waterer', 'hire-seller']);
const LABEL_H = 64; // tinggi label + panah
/** Tombol di kanan kartu modal: label di KIRI tombol agar tak menutupi kartu di bawahnya */
const LEFT_LABEL = new Set(['travel-town', 'travel-farm', 'travel-district', 'cam-focus', 'cam-zoom-in']);
const EDGE = 8;

const TutorialPointer = () => {
  const target = useGameStore(resolvePointer);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const w = wrapRef.current;
    if (!target || !w) return undefined;
    const id = target.split('|')[0].split(',')[0];
    const closeBtn = id.endsWith('-close');
    // target baru: mulai tersembunyi sampai elemennya benar-benar ditemukan (cegah sisa tampilan target lama)
    w.style.visibility = 'hidden';
    // Elemen di-cache; tulis DOM hanya bila posisinya benar-benar berubah (tanpa layout thrash)
    let el: HTMLElement | null = null;
    let raf = 0;
    let lastX = NaN;
    let lastY = NaN;
    let lastW = -1;
    let lastH = -1;
    let lastDir = '';
    let lastSx = NaN;
    let shown = false;
    const loop = () => {
      if (!el || !el.isConnected) el = document.querySelector<HTMLElement>(`[data-tutorial-target="${id}"]`);
      const r = el?.getBoundingClientRect();
      const inModal = !!el?.closest('.modal-card__body, .kc-crates'); // v1.20: keranjang di atas meja → label di bawah (pelanggan & balon tetap terlihat)
      if (!r || r.width === 0 || r.height === 0) {
        if (shown) {
          w.style.visibility = 'hidden';
          shown = false;
        }
      } else {
        if (!shown) {
          w.style.visibility = 'visible';
          shown = true;
        }
        const x = Math.round(r.left + r.width / 2);
        const y = Math.round(r.top + r.height / 2);
        if (x !== lastX || y !== lastY) {
          lastX = x;
          lastY = y;
          w.style.transform = `translate3d(${x}px,${y}px,0)`;
        }
        if (r.width !== lastW || r.height !== lastH) {
          lastW = r.width;
          lastH = r.height;
          w.style.setProperty('--tw', `${r.width}px`);
          w.style.setProperty('--th', `${r.height}px`);
        }
        // Arah otomatis: label di sisi yang masih kosong.
        //  - tombol tutup modal (pojok kanan atas) → label di KIRI tombol (tak menimpa kartu/judul)
        //  - target dekat tepi atas → label di BAWAH target; selain itu di ATAS target
        //  - target di dalam kartu modal & masih ada ruang di bawah → label di BAWAH (tak menutup nama/harga kartu)
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const roomBelow = r.bottom + LABEL_H + 6 < vh;
        let dir: string;
        if ((closeBtn || LEFT_LABEL.has(id)) && r.left > 140) dir = 'left';
        else if (r.top < LABEL_H + 12) dir = 'up';
        else if (inModal && roomBelow) dir = 'up';
        else dir = 'down';
        if (dir !== lastDir) {
          lastDir = dir;
          w.dataset.dir = dir;
        }
        // Geser label secara horizontal agar tak keluar layar (panah tetap menunjuk target)
        const tip = tipRef.current;
        let sx = 0;
        if (tip && dir !== 'left') {
          const half = tip.offsetWidth / 2;
          if (x - half < EDGE) sx = EDGE - (x - half);
          else if (x + half > vw - EDGE) sx = vw - EDGE - (x + half);
        }
        if (sx !== lastSx) {
          lastSx = sx;
          w.style.setProperty('--sx', `${Math.round(sx)}px`);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!target) return null;
  const ids = target.split('|')[0].split(',');
  const id = ids[0];
  return (
    <>
      <div ref={wrapRef} className="tut-pointer" style={{ visibility: 'hidden' }} aria-hidden="true">
        <span className="tut-pointer__ring" />
        {!RING_ONLY.has(id) && (
          <span ref={tipRef} className="tut-pointer__tip">
            <span className="tut-pointer__label">{target.split('|')[1]}</span>
            <ArrowBigDown className="tut-pointer__arrow" size={34} strokeWidth={2.4} />
          </span>
        )}
      </div>
      {ids.slice(1).map((x) => (
        <ExtraRing key={x} id={x} />
      ))}
    </>
  );
};

/** Sorotan tambahan (tur HUD): cincin bercahaya di tombol lain yang ikut dijelaskan */
const ExtraRing = ({ id }: { id: string }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = ref.current;
    if (!w) return undefined;
    let el: HTMLElement | null = null;
    let raf = 0;
    let key = '';
    const loop = () => {
      if (!el || !el.isConnected) el = document.querySelector<HTMLElement>(`[data-tutorial-target="${id}"]`);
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
  }, [id]);
  return (
    <div ref={ref} className="tut-pointer tut-pointer--extra" style={{ visibility: 'hidden' }} aria-hidden="true">
      <span className="tut-pointer__ring" />
    </div>
  );
};

/** Tandai <html> saat balon Pak Tani tampil → toast bergeser ke kanan balon (tidak menumpuk) */
const useBubbleFlag = (shown: boolean) => {
  useEffect(() => {
    const root = document.documentElement;
    if (shown) root.dataset.tutBubble = '1';
    else delete root.dataset.tutBubble;
    return () => {
      delete root.dataset.tutBubble;
    };
  }, [shown]);
};

// ----------------------------------------------------------------------------
// v1.14 — kartu pilihan "Buka / Tutup Kios": di kanan-atas (zona aman kanan ≥ 72px, di bawah Top Bar),
// tidak pernah menutupi lencana BUKA/TUTUP yang disorot maupun label panahnya. Posisi dihitung saat
// muncul & saat ukuran layar berubah (bukan per frame). Toast menyingkir ke kiri kartu, di bawah label panah.
// ----------------------------------------------------------------------------
interface ChoiceButton {
  id: string;
  text: string;
  icon: ReactNode;
  tone: 'close' | 'free';
  onClick: () => void;
}

const ChoiceCard = ({ k, stepLabel, title, text, buttons, onSkip }: { k: string; stepLabel: string; title: string; text: ReactNode; buttons: ChoiceButton[]; onSkip: () => void }) => {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const rectOf = (sel: string): DOMRect | null => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      const hidden = el.closest<HTMLElement>('.tut-pointer');
      if (hidden && getComputedStyle(hidden).visibility === 'hidden') return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? r : null;
    };
    const overlapArea = (x: number, y: number, w: number, h: number, r: DOMRect | null, pad = 6): number => {
      if (!r) return 0;
      const ow = Math.min(x + w, r.right + pad) - Math.max(x, r.left - pad);
      const oh = Math.min(y + h, r.bottom + pad) - Math.max(y, r.top - pad);
      return ow > 0 && oh > 0 ? ow * oh : 0;
    };
    // pilih posisi pertama yang tidak menumpuk: kanan-atas → kanan di bawah label panah → bawah-tengah → tengah
    const place = () => {
      const card = ref.current;
      if (!card) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const short = vh <= 520;
      const cw = card.offsetWidth;
      const ch = card.offsetHeight;
      const bar = rectOf('.top-bar');
      const chip = rectOf('[data-guide-id="hud-kiosk-toggle"]');
      const tip = rectOf('.tut-pointer__tip');
      const cams = rectOf('.cam-controls');
      const obstacles = [chip, tip, cams, rectOf('.side-rail'), rectOf('.action-cluster'), rectOf('[data-tutorial-target="joystick"]')];
      const safeR = Math.max(cams ? vw - cams.left + 8 : 8, 72);
      const safeT = Math.max(bar ? bar.bottom + 8 : 0, short ? 52 : 62);
      const xR = vw - safeR - cw;
      const xC = Math.max(64, (vw - cw) / 2);
      const cands: Array<[number, number]> = [
        [xR, safeT],
        [xR, Math.max(safeT, tip ? tip.bottom + 6 : safeT)],
        [xC, Math.max(safeT, vh - ch - 10)],
        [xC, Math.max(safeT, (vh - ch) / 2)],
      ];
      let best = cands[0];
      let bestScore = Infinity;
      cands.forEach(([x, y], i) => {
        const yy = Math.min(y, vh - ch - 4);
        const score = obstacles.reduce((a, r) => a + overlapArea(x, yy, cw, ch, r), 0) + i;
        if (score < bestScore) {
          bestScore = score;
          best = [x, yy];
        }
      });
      card.style.left = `${Math.round(best[0])}px`;
      card.style.top = `${Math.round(best[1])}px`;
      card.style.right = 'auto';
      card.dataset.placed = '1';
      // toast: kartu di atas → menyingkir ke kiri kartu; selalu di bawah label panah lencana
      const high = best[1] < vh * 0.4;
      root.dataset.tutChoice = '1';
      root.style.setProperty('--tut-choice-toast-right', high ? `${Math.round(vw - best[0] + 8)}px` : '80px');
      root.style.setProperty('--tut-choice-ptr', `${Math.round(Math.max(tip ? tip.bottom : 0, safeT - 6))}px`);
    };
    let r1 = 0;
    let r2 = 0;
    r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(place);
    });
    const t1 = window.setTimeout(place, 350);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
      window.clearTimeout(t1);
      window.removeEventListener('resize', place);
      delete root.dataset.tutChoice;
    };
  }, [k]);
  return (
    <motion.aside
      ref={ref}
      key={k}
      className="tut-choice"
      role="dialog"
      aria-label={title}
      data-tut-choice-card={k}
      initial={{ opacity: 0, y: -10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 340, damping: 26 }}
    >
      <div className="tut-choice__head">
        <span className="tut-choice__avatar">
          <PakTaniAvatar size={30} />
        </span>
        <div className="min-w-0 flex-1">
          <span className="tutorial-bubble__step">{stepLabel}</span>
          <p className="tut-choice__title">{title}</p>
        </div>
        <SkipAllButton onClick={onSkip} />
      </div>
      <p className="tut-choice__text">{text}</p>
      <div className="tut-choice__actions">
        {buttons.map((b) => (
          <button key={b.id} type="button" className={`tut-choice__btn tut-choice__btn--${b.tone}`} onClick={b.onClick} data-tut-choice={b.id}>
            {b.icon}
            <span>{b.text}</span>
          </button>
        ))}
      </div>
    </motion.aside>
  );
};

// ----------------------------------------------------------------------------
// v1.23 — progres target praktik di balon Pak Tani (Benih X/6 · Tertanam/Disiram/Dipanen X/12)
// ----------------------------------------------------------------------------
const GoalChip = ({ id, icon, label, have, need }: { id: string; icon: ReactNode; label: string; have: number; need: number }) => (
  <span className={`tut-goal${have >= need ? ' is-done' : ''}`} data-tut-goal={id}>
    {icon}
    <span className="tut-goal__text">
      {label}: <b>{have}/{need}</b>
    </span>
    {have >= need && <span aria-hidden="true">✓</span>}
  </span>
);

export const TutGoals = ({ step, compact = false }: { step: TutorialStep; compact?: boolean }) => {
  const seeds = useGameStore((s) => s.progress.seeds);
  const farm = useGameStore((s) => s.farm);
  const tutorial = useGameStore((s) => s.tutorial);
  const water = useGameStore((s) => s.progress.water);
  const waterMax = useGameStore((s) => s.progress.waterMax);
  const rush = useGameStore((s) => s.tutorialRushGrowth);
  // matang/kering bergantung waktu → segarkan tiap 1 dtk HANYA di langkah siram & panen (bukan per frame)
  const timed = step === 'INTERACTIVE_WATER' || step === 'HARVEST_CROPS';
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!timed) return undefined;
    const iv = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(iv);
  }, [timed]);
  const icon = (c: TutSeed) => <CropIcon crop={c} size={compact ? 13 : 15} />;
  if (step === 'BUY_SEED_IN_TOWN' || step === 'RETURN_HOME_MOTORBIKE') {
    const g = seedGoal({ seeds });
    return (
      <div className="tut-goals" data-tut-goals={step}>
        <GoalChip id="seed-wortel" icon={icon('wortel')} label="Benih Wortel" have={g.wortel} need={TUT_SEED_GOAL} />
        <GoalChip id="seed-tomat" icon={icon('tomat')} label="Benih Tomat" have={g.tomat} need={TUT_SEED_GOAL} />
      </div>
    );
  }
  if (step !== 'INTERACTIVE_PLANT' && step !== 'INTERACTIVE_WATER' && step !== 'HARVEST_CROPS') return null;
  const st = plotStats(farm, Date.now());
  const plot = <span aria-hidden="true">🌱</span>;
  if (step === 'INTERACTIVE_PLANT') {
    return (
      <div className="tut-goals" data-tut-goals={step}>
        <GoalChip id="planted" icon={plot} label="Tertanam" have={plantCount(st, tutorial)} need={st.goal} />
        <span className="tut-goal tut-goal--info" data-tut-goal="seeds-left">
          {icon('wortel')} {seeds.wortel} · {icon('tomat')} {seeds.tomat}
        </span>
      </div>
    );
  }
  if (step === 'INTERACTIVE_WATER') {
    return (
      <div className="tut-goals" data-tut-goals={step}>
        <GoalChip id="watered" icon={<span aria-hidden="true">💧</span>} label="Disiram" have={waterCount(st, tutorial)} need={st.goal} />
        <span className={`tut-goal tut-goal--info${water <= 0 ? ' is-empty' : ''}`} data-tut-goal="bucket">
          🪣 Ember {water}/{waterMax}
        </span>
      </div>
    );
  }
  return (
    <div className="tut-goals" data-tut-goals={step}>
      <GoalChip id="harvested" icon={<span aria-hidden="true">🧺</span>} label="Dipanen" have={harvestCount(st, tutorial)} need={st.goal} />
      {st.growing > 0 && (
        <button type="button" className="tut-goal tut-goal--rush" onClick={rush} data-tut-rush="1" title="Semua tanaman langsung matang">
          <FastForward size={12} strokeWidth={3} /> Percepat
        </button>
      )}
    </div>
  );
};

// ----------------------------------------------------------------------------
// Balon Pak Tani + kartu hadiah akhir
// ----------------------------------------------------------------------------
export const TutorialOverlay = () => {
  const tutorial = useGameStore((s) => s.tutorial);
  const water = useGameStore((s) => s.progress.water);
  const waterMax = useGameStore((s) => s.progress.waterMax);
  const harvested = useGameStore((s) => CROP_ORDER.reduce((a, c) => a + s.progress.harvest[c], 0));
  const kioskOpen = useGameStore((s) => s.progress.kioskOpen);
  const kioskHours = useGameStore((s) => isKioskHours(s.clockMinutes));
  const location = useGameStore((s) => s.location);
  const controlMode = useGameStore((s) => s.settings.controlMode);
  const traveling = useGameStore((s) => s.traveling);
  const blocking = useGameStore((s) => s.recap !== null || s.levelUps.length > 0);
  // Modal besar (Toko Benih, Bengkel, Riset, Pengaturan, Kunjungi, Jeda…) → balon disembunyikan sementara
  const modalOpen = useGameStore(bigModalOpen);
  const skip = useGameStore((s) => s.skipTutorial);
  const skipTour = useGameStore((s) => s.skipTutorialTour);
  const claim = useGameStore((s) => s.claimTutorialReward);
  const next = useGameStore((s) => s.tutorialNext);
  const choose = useGameStore((s) => s.tutorialKioskChoice);
  const answerPrompt = useGameStore((s) => s.tutorialFreeFarmPrompt);
  const dayCount = useGameStore((s) => s.progress.dayCount);
  // v1.14: fase "Lanjut Berkebun (sampai 19:00)" → balon & panah disembunyikan (kecuali kartu tawaran tidur)
  const freeFarm = useGameStore(tutorialFreeFarm);
  const bubbleShown = tutorial.active && !blocking && !traveling && !modalOpen && tutorial.step !== 'FINISH_GUIDE' && !freeFarm;
  const choiceShown = bubbleShown && tutorial.step === 'KIOSK_CHOICE';
  const promptShown = tutorial.active && freeFarm && tutorial.freeFarmPrompt && !blocking && !traveling && !modalOpen;
  // kartu tur ada di tengah layar & kartu pilihan kios di kanan → toast tak perlu bergeser ke kanan balon
  useBubbleFlag(bubbleShown && !TOUR_STEPS.includes(tutorial.step) && tutorial.step !== 'KIOSK_CHOICE');

  // Penunjuk UI tetap dipasang untuk mini-tutorial Distrik Pak Tani walau tutorial utama selesai
  if (!tutorial.active) return <TutorialPointer />;

  let body: JSX.Element | null = null;
  if (tutorial.step === 'FINISH_GUIDE' && !blocking) {
    body = (
      <div className="modal-wrap fixed inset-0 z-[65] flex items-center justify-center bg-[#2b1a0c]/45 p-3 safe-pad">
        <motion.div
          className="panel-cream modal-card reward-card"
          initial={{ scale: 0.7, rotate: -4 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 14 }}
        >
          <div className="modal-card__body">
            <div className="flex items-start gap-3">
              <PakTaniAvatar size={72} />
              <div>
                <h2 className="font-display text-3xl leading-none text-wood">Selamat, petani hebat!</h2>
                <p className="mt-1.5 font-bold text-[#5c3a1c]">Hari pertamamu sukses. Ini hadiah dariku untuk bekal bertani!</p>
              </div>
            </div>
            <ul className="reward-list">
              <li>
                <b>Bersihkan Lahan Massal</b>: ketuk pohon/batu di dalam pagar, pilih paket 3×3, 1–2 baris, atau semua — makin banyak makin hemat (hingga −35%).
              </li>
              <li>
                <b>Perluas Lahan</b> kini ada di <b>Mode Dekor → tab Kebun & Air</b>: lebarkan pagar untuk petak baru (aman dari salah pencet saat berkebun).
              </li>
              <li>
                <b>Upgrade Karakter</b> di Bengkel Pasar Kota: jalan lebih cepat, tanam & siram kilat, ember lebih besar. Mulai Lv. 4 ada juga <b>Upgrade Bangunan</b> (Rumah & Kios Tier 2–3).
              </li>
              <li>
                Capai <b>Level 5</b> → Pak Tani mengirim undangan ke <b>Distrik Pertanian</b> untuk merekrut pekerja permanen (Penanam, Penyiram, Penjual; Pemanen di Lv. 7).
              </li>
              <li>
                Jangan lupa: surat <b>3 Tugas Harian</b> tiba tiap pagi, dan cek <b>Riset Pasar</b> untuk harga tren ×1,5.
              </li>
            </ul>
          </div>
          <footer className="modal-card__foot">
            <WoodButton variant="primary" className="w-full text-lg" onClick={claim} dataTarget="tutorial-claim">
              <Gift size={22} /> Ambil Hadiah +{TUTORIAL_REWARD} Koin & +{TUTORIAL_EXP} EXP
            </WoodButton>
          </footer>
        </motion.div>
      </div>
    );
  } else if (choiceShown) {
    body = (
      <ChoiceCard
        k="kiosk-choice"
        stepLabel={stageLabel(tutorial.step)}
        title="Tombol Buka / Tutup Kios"
        text={
          <>
            Kamu bisa menekan tombol <b>BUKA / TUTUP</b> ini kapan saja untuk membuka atau menutup kios. Mau lanjut berkebun dulu sampai jam 19:00, atau tutup kios
            sekarang?
          </>
        }
        onSkip={skip}
        buttons={[
          { id: 'close', tone: 'close', text: 'Tutup Kios Sekarang', icon: <Moon size={15} strokeWidth={2.8} />, onClick: () => choose('close') },
          { id: 'free', tone: 'free', text: 'Lanjut Berkebun (sampai 19:00)', icon: <Sprout size={15} strokeWidth={2.8} />, onClick: () => choose('free') },
        ]}
      />
    );
  } else if (promptShown) {
    body = (
      <ChoiceCard
        k="free-farm-prompt"
        stepLabel="Tahap 2 · Bebas berkebun sampai 19:00"
        title="Kios sudah tutup 🌙"
        text={
          <>
            Kamu bisa langsung <b>masuk rumah & tidur sekarang</b> untuk menutup hari lebih awal, atau tetap bebas berkebun sampai jam 19:00.
          </>
        }
        onSkip={skip}
        buttons={[
          { id: 'sleep', tone: 'close', text: 'Tidur Sekarang', icon: <Moon size={15} strokeWidth={2.8} />, onClick: () => answerPrompt('sleep') },
          { id: 'stay', tone: 'free', text: 'Tetap Bebas (sampai 19:00)', icon: <Sprout size={15} strokeWidth={2.8} />, onClick: () => answerPrompt('stay') },
        ]}
      />
    );
  } else if (bubbleShown) {
    const isTour = TOUR_STEPS.includes(tutorial.step);
    const coarse = isCoarse();
    let title = '';
    let text: ReactNode;
    switch (tutorial.step) {
      case 'TOUR_INFO':
        title = 'Info Kebun, Level, Jam & Cuaca';
        text = (
          <>
            Kiri atas ada <b>nama kebun</b>, <b>Lv. & bar EXP</b> (ketuk untuk detail), lalu <b>jam 24 jam</b> + status <b>Kios BUKA/TUTUP</b>. Ikon <b>cuaca</b>{' '}
            muncul di jam: hujan menyiram seluruh kebun otomatis, dan saat hujan deras warga berteduh di rumah.
          </>
        );
        break;
      case 'TOUR_RESOURCES':
        title = 'Sumber Daya';
        text = (
          <>
            <b>Koin</b> untuk beli benih, upgrade & perluas lahan. <b>Air</b> = isi ember (ambil di Sumur). <b>Keranjang</b> = hasil panen & stok benih — ketuk
            untuk melihat isinya.
          </>
        );
        break;
      case 'TOUR_MAIL_QUEST':
        title = 'Surat & Tugas Harian';
        text = (
          <>
            Tiap pagi Pak Tani mengirim <b>Surat</b> berisi <b>3 Tugas Harian</b> berhadiah Koin & EXP. Klaim hadiahnya di <b>Tugas</b>. Saat Level 5, datang
            juga surat undangan ke Distrik Pertanian.
          </>
        );
        break;
      case 'TOUR_RESEARCH':
        title = 'Riset Pasar';
        text = (
          <>
            Lihat buah & sayur yang <b>lagi tren hari ini</b> dan <b>besok</b>. Komoditas tren dijual <b>×1,5 harga</b> — tanam itu agar untung besar! Titik
            oranye = tren baru belum dilihat.
          </>
        );
        break;
      case 'TOUR_MODES':
        title = 'Mode Main · Dekor · Kunjungi';
        text = (
          <>
            <b>Main</b> = bertani seperti biasa. <b>Dekor</b> = pasang sprinkler, lentera, jalan setapak & ganti warna tenda. <b>Kunjungi</b> = mampir ke kebun
            tetangga, bantu siram & beri Like.
          </>
        );
        break;
      case 'TOUR_CAMERA':
        title = 'Kamera, Jeda & Layar Penuh';
        text = (
          <>
            <b>+ / −</b> untuk zoom, <b>Fokus</b> kembali ke karaktermu. {coarse ? 'Geser layar dengan 1 jari' : 'Klik-tahan lalu geser'} untuk melihat
            seluruh peta (cubit 2 jari untuk zoom). <b>⏸ Jeda</b> membuka menu & simpan, <b>⛶</b> = layar penuh.
          </>
        );
        break;
      case 'TOUR_CONTROLS':
        title = 'Gerak, Benih & Tombol Aksi';
        text = (
          <>
            {controlMode === 'tap' ? (
              <>
                <b>Ketuk tanah</b> untuk berjalan.{' '}
              </>
            ) : (
              <>
                <b>Joystick</b> kiri bawah (atau ketuk tanah) untuk berjalan.{' '}
              </>
            )}
            <b>Benih</b> membuka kantong benih. <b>Tombol Aksi</b> berubah sesuai benda terdekat — Tanam, Siram, Panen, Motor, Kios — lengkap dengan petunjuk
            kecil cara memakainya.
          </>
        );
        break;
      case 'MOVE':
        text =
          controlMode === 'tap'
            ? 'Sekarang praktik! Ketuk tanah di mana saja untuk menggerakkan karaktermu ke sekitar kebun.'
            : coarse
              ? 'Sekarang praktik! Geser joystick di kiri bawah untuk menggerakkan karaktermu ke sekitar kebun.'
              : 'Sekarang praktik! Gerakkan karaktermu pakai WASD, joystick, atau klik tanah.';
        break;
      case 'GO_TO_MOTORBIKE':
        text = (
          <>
            Yuk naik motor ke <b>Distrik Pasar Kota</b> untuk membeli benih! Ikuti panah oranye ke motor di luar gerbang, lalu pilih Pasar Kota.
          </>
        );
        break;
      case 'BUY_SEED_IN_TOWN':
        text =
          location === 'town' ? (
            <>
              Ini Distrik Pasar Kota! Masuk ke <b>Toko Benih Buah & Sayur</b>, lalu beli <b>6 benih Wortel</b> + <b>6 benih Tomat</b>.
            </>
          ) : (
            'Naik motor lagi ke Distrik Pasar Kota untuk membeli 6 benih Wortel + 6 benih Tomat, ya.'
          );
        break;
      case 'RETURN_HOME_MOTORBIKE':
        text = 'Benih lengkap! Kembali ke motor di parkiran, tekan Naik Motor, lalu pilih Kebun.';
        break;
      case 'INTERACTIVE_PLANT':
        text = (
          <>
            Tanam di <b>12 petak</b>! Dekati petak kosong, tekan <b>Tanam</b>, pilih benih Wortel/Tomat, lalu geser bolak-balik sampai bar penuh.
          </>
        );
        break;
      case 'INTERACTIVE_WATER':
        text =
          water <= 0 ? (
            <>
              Ambil air di <b>Sumur</b> sebelah rumah (1 ember = {waterMax} siraman), lalu siram ke-12 petak.
            </>
          ) : (
            <>
              Tahan tombol <b>Siram</b> di tiap petak sampai ke-12 tanaman basah! Ember habis? Isi lagi di Sumur.
            </>
          );
        break;
      case 'HARVEST_CROPS':
        text = (
          <>
            Tanaman yang disiram tumbuh kilat! Tekan <b>Panen</b> di tiap petak yang matang sampai semua masuk keranjang (tunggu sebentar atau tekan <b>Percepat</b>).
          </>
        );
        break;
      case 'HARVEST_AND_SELL':
        text =
          harvested === 0
            ? 'Panen dulu tanamanmu yang sudah matang — sekali panen bisa dapat beberapa hasil sekaligus!'
            : !kioskHours
              ? 'Sudah malam, kios tutup sampai pukul 06:00. Tidur dulu: berjalanlah masuk ke dalam rumah menuju kasur, lalu tekan Tidur! Besok pagi buka kios & layani pelanggan pertamamu.'
              : !kioskOpen
                ? 'Panen lengkap! Bawa ke Kios di luar gerbang, tekan Jaga Kios, lalu BUKA kios di etalase.'
                : 'Kios sudah BUKA! Tekan Jaga Kios & layani pelanggan pertamamu — pesanannya bisa Wortel, Tomat, atau keduanya!';
        break;
      case 'READ_MAIL':
        text = (
          <>
            Ada surat masuk dari Pak Tani! Ketuk tombol <b>Surat</b> untuk membacanya.
          </>
        );
        break;
      case 'OPEN_RESEARCH':
        text = (
          <>
            Ketuk tombol <b>Riset</b> untuk melihat riset perkembangan kebunmu!
          </>
        );
        break;
      case 'CHECK_QUESTS':
        text = (
          <>
            Cek <b>Tugas Harian</b> untuk mendapatkan hadiah koin & EXP tambahan! Ketuk tombol <b>Tugas</b> di kiri.
          </>
        );
        break;
      case 'SLEEP_NEXT_DAY':
      default:
        // v1.15: tidak ada lagi tombol "Masuk Rumah" — cukup berjalan masuk lewat pintu
        text = !kioskHours ? (
          <>
            Sudah malam — saatnya istirahat! Berjalanlah masuk ke dalam rumah menuju kasur, lalu tekan <b>Tidur</b> untuk melihat rekap & membuka Hari ke-
            {dayCount + 1}.
          </>
        ) : !kioskOpen ? (
          <>
            Kios sudah tutup. Berjalanlah masuk ke dalam rumah menuju kasur, lalu tekan <b>Tidur</b>! Hari ditutup lebih awal & rekap penghasilan tampil.
          </>
        ) : (
          <>
            Kalau hari sudah selesai atau malam tiba, berjalanlah masuk ke dalam rumah menuju kasur, lalu tekan <b>Tidur</b>! Rekap penghasilan tampil & esok pagi
            dimulai.
          </>
        );
        break;
    }
    const stepLabel = stageLabel(tutorial.step);
    body = isTour ? (
      // Tur tombol HUD: kartu di TENGAH layar → tidak pernah menutupi tombol tepi yang sedang disorot
      <div className="tour-card-wrap">
        <motion.aside
          key={tutorial.step}
          className="tutorial-bubble tutorial-bubble--center"
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 340, damping: 26 }}
          role="dialog"
          aria-label={title}
        >
          <div className="tutorial-bubble__avatar">
            <PakTaniAvatar size={46} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="tutorial-bubble__step">{stepLabel}</span>
              <button
                type="button"
                className="tutorial-bubble__practice"
                onClick={skipTour}
                title="Lewati pengenalan tombol & langsung mulai praktik di kebun"
                data-tutorial-target="tour-practice"
              >
                Langsung Praktik <ChevronsRight size={14} strokeWidth={3} />
              </button>
            </div>
            <p className="tutorial-bubble__title">{title}</p>
            <p className="tutorial-bubble__text">{text}</p>
            <div className="tutorial-bubble__foot">
              <StageDots step={tutorial.step} />
              <button type="button" className="tutorial-bubble__next" onClick={next} data-tutorial-target="tour-next">
                Lanjut <ChevronRight size={15} strokeWidth={3} />
              </button>
            </div>
          </div>
        </motion.aside>
      </div>
    ) : (
      <AnimatePresence>
        <motion.aside
          key={`${tutorial.step}_${location}`}
          className="tutorial-bubble"
          initial={{ opacity: 0, x: -30, scale: 0.95 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        >
          <div className="tutorial-bubble__avatar">
            <PakTaniAvatar size={46} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="tutorial-bubble__step">{stepLabel}</span>
              <SkipAllButton onClick={skip} />
            </div>
            <p className="tutorial-bubble__text">{text}</p>
            <TutGoals step={tutorial.step} />
            <StageDots step={tutorial.step} />
          </div>
        </motion.aside>
      </AnimatePresence>
    );
  }

  return (
    <>
      {body}
      <TutorialPointer />
    </>
  );
};

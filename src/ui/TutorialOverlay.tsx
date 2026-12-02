import { AnimatePresence, motion } from 'framer-motion';
import { ArrowBigDown, Gift } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { CROP_ORDER, TUTORIAL_EXP, TUTORIAL_REWARD, isKioskHours } from '../data/catalog';
import { TUTORIAL_ORDER, bigModalOpen, useGameStore, type GameStore } from '../store/useGameStore';
import { PakTaniAvatar } from './CropIcon';
import { WoodButton } from './ModalShell';

const isCoarse = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

// ----------------------------------------------------------------------------
// Lapis 3: panah UI 2D + cincin sorotan pada tombol yang harus ditekan.
// Target ditentukan dari store (berubah jarang); posisi ditulis via ref DOM per frame.
// ----------------------------------------------------------------------------
const resolvePointer = (s: GameStore): string | null => {
  const t = s.tutorial;
  if (!t.active || s.screen !== 'PLAYING' || s.traveling || s.sleeping) return null;
  if (s.recap) return 'recap-continue|Pencet untuk lanjut!';
  if (t.step === 'FINISH_GUIDE') return s.levelUps.length > 0 ? null : 'tutorial-claim|Ambil hadiahmu!';
  if (s.levelUps.length > 0 || s.modals.pause || s.modals.settings || s.modals.visit || s.modals.howToPlay) return null;
  if (s.modals.research) return 'research-close|Tutup & lanjut!';
  if (s.modals.seedShop) return t.step === 'BUY_SEED_IN_TOWN' ? 'buy-seed|Beli ini!' : 'seedshop-close|Tutup tokonya';
  if (s.modals.upgradeShop) return 'upgradeshop-close|Tutup dulu';
  if (s.plantGesture) return 'swipe-pad|Geser bolak-balik!';
  if (s.modals.seedPicker) return s.seedTargetCell !== null ? 'plant-seed|Pilih benih ini!' : null;
  const it = s.interaction;
  switch (t.step) {
    case 'MOVE':
      return s.settings.controlMode === 'tap' ? null : 'joystick|Geser ini!';
    case 'MARKET_RESEARCH':
      return 'research|Pencet ini!';
    case 'GO_TO_MOTORBIKE':
      return it?.kind === 'ride_motor' ? 'action|Pencet ini!' : null;
    case 'BUY_SEED_IN_TOWN':
      return it?.kind === 'seed_shop' || it?.kind === 'ride_motor' ? 'action|Pencet ini!' : null;
    case 'RETURN_HOME_MOTORBIKE':
      return it?.kind === 'ride_home' ? 'action|Pencet ini!' : null;
    case 'INTERACTIVE_PLANT':
      return it?.kind === 'plant' ? 'action|Pencet ini!' : null;
    case 'INTERACTIVE_WATER':
      if (it?.kind === 'fetch_water') return 'action|Pencet ini!';
      return it?.kind === 'water' && it.enabled ? 'action|Tahan tombol ini!' : null;
    case 'HARVEST_AND_SELL':
      if (it?.kind === 'harvest') return 'action|Pencet ini!';
      if (!isKioskHours(s.clockMinutes) && CROP_ORDER.some((c) => s.progress.harvest[c] > 0)) {
        return it?.kind === 'enter_house' || it?.kind === 'sleep' ? 'action|Pencet ini!' : null;
      }
      if (it?.kind === 'kiosk_toggle' && it.enabled && !s.progress.kioskOpen) return 'action|Pencet ini!';
      return it?.kind === 'serve' && it.enabled ? 'action|Pencet ini!' : null;
    case 'SLEEP_NEXT_DAY':
      return it?.kind === 'enter_house' || it?.kind === 'sleep' ? 'action|Pencet ini!' : null;
    default:
      return null;
  }
};

/** Target yang sudah punya instruksi sendiri (panel geser) cukup diberi cincin sorot, tanpa label */
const RING_ONLY = new Set(['swipe-pad']);
const LABEL_H = 64; // tinggi label + panah
const EDGE = 8;

const TutorialPointer = () => {
  const target = useGameStore(resolvePointer);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const w = wrapRef.current;
    if (!target || !w) return undefined;
    const id = target.split('|')[0];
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
      const inModal = !!el?.closest('.modal-card__body');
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
        if (closeBtn && r.left > 140) dir = 'left';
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
  const id = target.split('|')[0];
  return (
    <div ref={wrapRef} className="tut-pointer" style={{ visibility: 'hidden' }} aria-hidden="true">
      <span className="tut-pointer__ring" />
      {!RING_ONLY.has(id) && (
        <span ref={tipRef} className="tut-pointer__tip">
          <span className="tut-pointer__label">{target.split('|')[1]}</span>
          <ArrowBigDown className="tut-pointer__arrow" size={34} strokeWidth={2.4} />
        </span>
      )}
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
// Balon Pak Tani + kartu hadiah akhir
// ----------------------------------------------------------------------------
export const TutorialOverlay = () => {
  const tutorial = useGameStore((s) => s.tutorial);
  const water = useGameStore((s) => s.progress.water);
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
  const claim = useGameStore((s) => s.claimTutorialReward);
  const bubbleShown = tutorial.active && !blocking && !traveling && !modalOpen && tutorial.step !== 'FINISH_GUIDE';
  useBubbleFlag(bubbleShown);

  if (!tutorial.active) return null;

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
                <b>Upgrade Karakter</b> di Bengkel Pasar Kota: jalan lebih cepat, tanam & siram kilat, ember lebih besar.
              </li>
              <li>
                <b>Mode Dekor</b> untuk memasang sprinkler, lentera, jalan setapak, dan mengganti warna tenda kios.
              </li>
              <li>
                Papan <b>Perluas Lahan</b> di dekat gerbang membuka hutan sekitar — bersihkan pohon & batu satu per satu.
              </li>
              <li>
                Tombol <b>Kunjungi</b> membawamu ke kebun tetangga. Bantu siram dan beri Like!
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
  } else if (bubbleShown) {
    const idx = TUTORIAL_ORDER.indexOf(tutorial.step);
    let text: string;
    switch (tutorial.step) {
      case 'MOVE':
        text =
          controlMode === 'tap'
            ? 'Halo, aku Pak Tani! Ketuk tanah di mana saja untuk menggerakkan karaktermu ke sekitar kebun.'
            : isCoarse()
              ? 'Halo, aku Pak Tani! Geser joystick di kiri bawah untuk menggerakkan karaktermu ke sekitar kebun.'
              : 'Halo, aku Pak Tani! Gerakkan karaktermu ke sekitar kebun pakai WASD, joystick, atau klik tanah.';
        break;
      case 'MARKET_RESEARCH':
        text = 'Cek Riset Pasar dulu untuk tahu sayur & buah apa yang lagi banyak dicari hari ini!';
        break;
      case 'GO_TO_MOTORBIKE':
        text = 'Yuk ke Distrik Pasar Kota naik motor untuk beli benih! Ikuti panah oranye di kakimu ke motor di luar gerbang.';
        break;
      case 'BUY_SEED_IN_TOWN':
        text =
          location === 'town'
            ? 'Ini Distrik Pasar Kota! Jalan ke Toko Benih Buah & Sayur dan beli benih yang kamu butuhkan.'
            : 'Naik motor lagi ke Pasar Kota untuk membeli benih, ya.';
        break;
      case 'RETURN_HOME_MOTORBIKE':
        text = 'Benih sudah di tangan! Kembali ke motor di parkiran, lalu tekan Pulang ke Kebun.';
        break;
      case 'INTERACTIVE_PLANT':
        text = 'Dekati petak tanah kosong, tekan Tanam, pilih benih, lalu geser bolak-balik sampai bar penuh.';
        break;
      case 'INTERACTIVE_WATER':
        text = water <= 0 ? 'Ambil air dulu di Sumur sebelah rumah.' : 'Tahan tombol Siram sampai penuh! Air membuat tanaman tumbuh jauh lebih cepat.';
        break;
      case 'HARVEST_AND_SELL':
        text =
          harvested === 0
            ? 'Lihat, tanamanmu tumbuh cepat karena disiram! Begitu matang, tekan Panen — sekali panen bisa dapat beberapa hasil sekaligus!'
            : !kioskHours
              ? 'Sudah malam, kios tutup sampai pukul 06:00. Tidur dulu di rumah — besok pagi buka kios dan layani pelanggan pertamamu!'
              : !kioskOpen
                ? 'Keren! Bawa hasil panen ke Kios di luar gerbang, lalu tekan Buka Kios.'
                : 'Kios sudah BUKA! Tunggu pelanggan pertama datang, lalu tekan Layani Pelanggan.';
        break;
      case 'SLEEP_NEXT_DAY':
      default:
        text = 'Kalau hari sudah selesai atau malam tiba, tidurlah di rumah untuk melihat rekap penghasilan hari ini dan lanjut ke esok pagi!';
        break;
    }
    body = (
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
              <span className="tutorial-bubble__step">
                Langkah {idx + 1} dari {TUTORIAL_ORDER.length}
              </span>
              <button type="button" className="tutorial-bubble__skip" onClick={skip}>
                Lewati Tutorial
              </button>
            </div>
            <p className="tutorial-bubble__text">{text}</p>
            <div className="tutorial-dots" aria-hidden="true">
              {TUTORIAL_ORDER.map((s, i) => (
                <span key={s} className={i < idx ? 'dot dot--done' : i === idx ? 'dot dot--now' : 'dot'} />
              ))}
            </div>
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

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowBigDown, Bike, Check, ChevronRight, HardHat, Lock, Pause, Play, Sparkles, Store, Tractor } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { CROPS, CROP_ORDER } from '../data/catalog';
import { DISTRICT_UNLOCK_LEVEL, WORKERS, WORKER_ORDER } from '../data/workers';
import { bigModalOpen, districtUnlocked, hiredWorkers, useGameStore } from '../store/useGameStore';
import { SoundEngine } from '../systems/SoundEngine';
import { workerRuntime } from '../systems/WorkerRuntime';
import type { CropId, WorkerRole } from '../types/game';
import { CoinIcon, CropIcon, PakTaniAvatar } from './CropIcon';
import { ModalShell, WoodButton } from './ModalShell';

// ============================================================================
// v1.6 — Naik Motor (pilih tujuan), Rekrut Pekerja di Balai Tani, Kelola Pekerja,
// dan dialog mini-tutorial Pak Tani di distrik.
// ============================================================================

/** Avatar pekerja SVG (selaras warna model 3D-nya) */
export const WorkerAvatar = ({ role, size = 48 }: { role: WorkerRole; size?: number }) => {
  const look = WORKERS[role].look;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="#FFF3D9" />
      <path d="M12 62 C12 46 20 42 32 42 C44 42 52 46 52 62z" fill={look.shirt} stroke="#7C4A21" strokeWidth="2" />
      {role === 'seller' && <path d="M22 47 h20 v15 h-20z" fill="#FF8C1A" stroke="#C25E00" strokeWidth="1.5" />}
      <circle cx="32" cy="30" r="13" fill={look.skin} stroke="#7C4A21" strokeWidth="2" />
      <ellipse cx="27" cy="31" rx="1.8" ry="2.4" fill="#1E1E1E" />
      <ellipse cx="37" cy="31" rx="1.8" ry="2.4" fill="#1E1E1E" />
      <path d="M27.5 36.5 Q32 39.5 36.5 36.5" stroke="#8B3A3A" strokeWidth="2" fill="none" strokeLinecap="round" />
      {role === 'planter' && (
        <>
          <path d="M8 24 L32 9 L56 24z" fill="#E9C46A" stroke="#A9842A" strokeWidth="2" strokeLinejoin="round" />
          <path d="M20 21 L32 13 L44 21" stroke="#C9A44A" strokeWidth="1.5" fill="none" />
        </>
      )}
      {role === 'waterer' && (
        <>
          <path d="M18 27 C18 13 46 13 46 27 C42 21 22 21 18 27z" fill={look.hatColor} stroke="#3F7FBF" strokeWidth="2" />
          <path d="M44 50 h10 v8 h-10z" fill="#3FA7E0" stroke="#1C6FB8" strokeWidth="1.5" />
          <path d="M54 52 l6 -4" stroke="#1C6FB8" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {role === 'seller' && (
        <>
          <path d="M19 25 C19 14 45 14 45 25z" fill={look.hatColor} stroke="#B5462E" strokeWidth="2" />
          <path d="M40 24 h10 v3 h-10z" fill={look.hatColor} stroke="#B5462E" strokeWidth="1.5" />
        </>
      )}
    </svg>
  );
};

// ----------------------------------------------------------------------------
// Naik Motor: pilih tujuan
// ----------------------------------------------------------------------------
const TravelCard = ({
  title,
  desc,
  icon,
  locked,
  lockText,
  onGo,
  target,
}: {
  title: string;
  desc: string;
  icon: ReactNode;
  locked: boolean;
  lockText?: string;
  onGo: () => void;
  target: string;
}) => (
  <div className={`travel-card ${locked ? 'travel-card--locked' : ''}`}>
    <span className="travel-card__icon">{icon}</span>
    <div className="min-w-0 flex-1">
      <p className="travel-card__title">{title}</p>
      <p className="travel-card__desc">{desc}</p>
    </div>
    {locked ? (
      <span className="travel-card__lock">
        <Lock size={15} /> {lockText}
      </span>
    ) : (
      <button type="button" className="travel-card__go" onClick={onGo} data-tutorial-target={target}>
        <Bike size={17} /> Berangkat
      </button>
    )}
  </div>
);

export const FastTravelModal = () => {
  const open = useGameStore((s) => s.modals.fastTravel);
  const close = useGameStore((s) => s.closeModal);
  const departTo = useGameStore((s) => s.departTo);
  const unlocked = useGameStore((s) => districtUnlocked(s.progress));
  return (
    <ModalShell open={open} onClose={() => close('fastTravel')} title="Naik Motor — Mau ke mana?" width="max-w-lg" z={70} closeTarget="fasttravel-close">
      <div className="grid gap-2">
        <TravelCard
          title="Distrik Pasar Kota"
          desc="Toko Benih, Bengkel Upgrade & warga kota yang ramah."
          icon={<Store size={26} strokeWidth={2.4} />}
          locked={false}
          onGo={() => departTo('town')}
          target="travel-town"
        />
        <TravelCard
          title="Distrik Pertanian Pak Tani"
          desc="Balai Tani: rekrut pekerja kebun permanen (bayar sekali)."
          icon={<Tractor size={26} strokeWidth={2.4} />}
          locked={!unlocked}
          lockText={`Capai Lv. ${DISTRICT_UNLOCK_LEVEL}`}
          onGo={() => departTo('district')}
          target="travel-district"
        />
      </div>
    </ModalShell>
  );
};

// ----------------------------------------------------------------------------
// Rekrut Pekerja (Balai Tani)
// ----------------------------------------------------------------------------
const ROLE_LABEL: Record<WorkerRole, string> = { planter: 'Penanam', waterer: 'Penyiram', seller: 'Penjual' };
const TUT_CARD_TEXT = [
  'Budi si Penanam: menanam benih dari inventorimu ke petak kosong di dalam pagar, kira-kira 1 petak tiap 3 detik.',
  'Siti si Penyiram: menyiram tanaman yang masih kering, kira-kira 1 tanaman tiap 2 detik. Saat hujan ia santai.',
  'Joko si Penjual: menjaga Kios pukul 06:00–18:59 dan melayani pelanggan, bahkan saat kamu pergi ke kota.',
];

const cheapestAffordable = (coins: number, hired: Record<WorkerRole, { hired: boolean }>): WorkerRole | null => {
  const list = WORKER_ORDER.filter((r) => !hired[r].hired && coins >= WORKERS[r].cost).sort((a, b) => WORKERS[a].cost - WORKERS[b].cost);
  return list[0] ?? null;
};

export const HireWorkerModal = () => {
  const open = useGameStore((s) => s.modals.hireWorker);
  const close = useGameStore((s) => s.closeModal);
  const coins = useGameStore((s) => s.progress.coins);
  const workers = useGameStore((s) => s.progress.workers);
  const hire = useGameStore((s) => s.hireWorker);
  const tut = useGameStore((s) => s.workerTut === 'hire');
  const card = useGameStore((s) => s.workerTutCard);
  const nextCard = useGameStore((s) => s.nextWorkerTutCard);
  const skip = useGameStore((s) => s.setWorkerTut);
  const openModal = useGameStore((s) => s.openModal);
  const pick = cheapestAffordable(coins, workers);
  const allHired = WORKER_ORDER.every((r) => workers[r].hired);
  const anyHired = WORKER_ORDER.some((r) => workers[r].hired);
  return (
    <ModalShell
      open={open}
      onClose={() => close('hireWorker')}
      title="Balai Tani — Rekrut Pekerja"
      width="max-w-3xl"
      z={70}
      closeTarget="hireworker-close"
      footer={
        anyHired && !tut ? (
          <WoodButton
            variant="cream"
            className="w-full"
            onClick={() => {
              close('hireWorker');
              openModal('workers');
            }}
          >
            <HardHat size={18} /> Kelola Pekerja
          </WoodButton>
        ) : undefined
      }
    >
      {tut ? (
        <div className={`hire-tut ${card < 3 ? 'hire-tut--cards' : ''}`} role="status">
          <PakTaniAvatar size={34} />
          <p className="min-w-0 flex-1">
            {card < 3
              ? TUT_CARD_TEXT[card]
              : pick
                ? `Koinmu cukup! Tekan Rekrut pada ${WORKERS[pick].name} — sekali bayar, ia bekerja selamanya.`
                : 'Koinmu belum cukup untuk merekrut. Tutup panel ini, kumpulkan koin dari panen, lalu kembali lagi, ya!'}
          </p>
          {card < 3 && (
            // panah UI memantul di atas kartu yang sedang dijelaskan (Penanam → Penyiram → Penjual)
            <span className="hire-tut__arrow" style={{ left: `${((card * 2 + 1) / 6) * 100}%` }} data-role={ROLE_LABEL[WORKER_ORDER[card]]} aria-label={`Menunjuk kartu ${ROLE_LABEL[WORKER_ORDER[card]]}`}>
              <ArrowBigDown size={26} strokeWidth={2.4} />
            </span>
          )}
          {card < 3 ? (
            <button type="button" className="hire-tut__next" onClick={nextCard}>
              Lanjut <ChevronRight size={15} strokeWidth={3} />
            </button>
          ) : (
            <button type="button" className="hire-tut__skip" onClick={() => skip('off')}>
              Lewati
            </button>
          )}
        </div>
      ) : (
        <p className="hire-intro">
          Pak Tani: “Pekerja di sini rajin dan setia — cukup bayar sekali, tanpa gaji harian!” · Koinmu: <CoinIcon size={14} /> <b>{coins.toLocaleString('id-ID')}</b>
        </p>
      )}
      <div className="hire-grid">
        {WORKER_ORDER.map((role, i) => {
          const def = WORKERS[role];
          const hired = workers[role].hired;
          const short = !hired && coins < def.cost;
          const focus = tut && card === i;
          return (
            <div
              key={role}
              className={`hire-card ${hired ? 'hire-card--hired' : ''} ${focus ? 'hire-card--focus' : ''}`}
              style={{ ['--accent' as string]: def.accent }}
              data-tutorial-target={`hire-${role}`}
            >
              <span className="hire-card__role">{ROLE_LABEL[role]}</span>
              <div className="hire-card__head">
                <WorkerAvatar role={role} size={52} />
                <div className="min-w-0">
                  <p className="hire-card__name">{def.name}</p>
                  <p className="hire-card__title">{def.title}</p>
                </div>
              </div>
              <p className="hire-card__desc">{def.description}</p>
              {hired ? (
                <p className="hire-card__done">
                  <Check size={16} strokeWidth={3.2} /> Sudah bekerja di kebunmu
                </p>
              ) : (
                <button
                  type="button"
                  className="hire-card__go"
                  disabled={short || (tut && card < 3)}
                  onClick={() => hire(role)}
                  data-tutorial-target={`hire-btn-${role}`}
                >
                  {short ? (
                    <>
                      <Lock size={14} /> Butuh <CoinIcon size={13} /> {def.cost.toLocaleString('id-ID')}
                    </>
                  ) : (
                    <>
                      Rekrut · <CoinIcon size={13} /> {def.cost.toLocaleString('id-ID')}
                    </>
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {allHired && <p className="hire-intro mt-2">Semua pekerja sudah bergabung. Kebunmu kini berjalan otomatis!</p>}
    </ModalShell>
  );
};

// ----------------------------------------------------------------------------
// Kelola Pekerja
// ----------------------------------------------------------------------------
const useWorkerStatus = (open: boolean): Record<WorkerRole, string> => {
  const read = () => ({ planter: workerRuntime.planter.status, waterer: workerRuntime.waterer.status, seller: workerRuntime.seller.status });
  const [status, setStatus] = useState(read);
  useEffect(() => {
    if (!open) return undefined;
    setStatus(read());
    const t = window.setInterval(() => setStatus(read()), 600);
    return () => window.clearInterval(t);
  }, [open]);
  return status;
};

export const WorkersModal = () => {
  const open = useGameStore((s) => s.modals.workers);
  const close = useGameStore((s) => s.closeModal);
  const workers = useGameStore((s) => s.progress.workers);
  const pref = useGameStore((s) => s.progress.workerSeedPref);
  const seeds = useGameStore((s) => s.progress.seeds);
  const level = useGameStore((s) => s.progress.level);
  const setActive = useGameStore((s) => s.setWorkerActive);
  const setPref = useGameStore((s) => s.setWorkerSeedPref);
  const status = useWorkerStatus(open);
  const crops = CROP_ORDER.filter((c) => CROPS[c].unlockLevel <= level || seeds[c] > 0);
  return (
    <ModalShell open={open} onClose={() => close('workers')} title="Kelola Pekerja" width="max-w-2xl" z={72}>
      <ul className="worker-list">
        {WORKER_ORDER.map((role) => {
          const def = WORKERS[role];
          const st = workers[role];
          if (!st.hired) {
            return (
              <li key={role} className="worker-row worker-row--locked">
                <WorkerAvatar role={role} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="worker-row__name">
                    {def.name} · {def.title}
                  </p>
                  <p className="worker-row__status">
                    <Lock size={12} /> Rekrut di Balai Tani Pak Tani ({def.cost.toLocaleString('id-ID')} Koin, terbuka Lv. {DISTRICT_UNLOCK_LEVEL})
                  </p>
                </div>
              </li>
            );
          }
          return (
            <li key={role} className="worker-row" style={{ ['--accent' as string]: def.accent }}>
              <WorkerAvatar role={role} size={44} />
              <div className="min-w-0 flex-1">
                <p className="worker-row__name">
                  {def.name} · {def.title}
                </p>
                <p className="worker-row__status">
                  <span className={`worker-dot ${st.active ? 'worker-dot--on' : ''}`} /> {status[role]}
                </p>
                {role === 'planter' && (
                  <div className="seed-pref" role="radiogroup" aria-label="Benih yang ditanam Budi">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={pref === 'auto'}
                      className={`seed-chip ${pref === 'auto' ? 'seed-chip--on' : ''}`}
                      onClick={() => setPref('auto')}
                    >
                      <Sparkles size={14} /> Otomatis (Prioritas Tren Pasar)
                    </button>
                    {crops.map((c: CropId) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={pref === c}
                        className={`seed-chip ${pref === c ? 'seed-chip--on' : ''}`}
                        onClick={() => setPref(c)}
                        title={`${CROPS[c].name} — punya ${seeds[c]} benih`}
                      >
                        <CropIcon crop={c} size={18} /> {CROPS[c].name} <span className="seed-chip__n">{seeds[c]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                className={`worker-toggle ${st.active ? 'worker-toggle--on' : ''}`}
                aria-pressed={st.active}
                onClick={() => setActive(role, !st.active)}
                title={st.active ? 'Istirahatkan' : 'Aktifkan'}
              >
                {st.active ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
                {st.active ? 'Aktif' : 'Istirahat'}
              </button>
            </li>
          );
        })}
      </ul>
    </ModalShell>
  );
};

// ----------------------------------------------------------------------------
// Dialog mini-tutorial Pak Tani di distrik (kunjungan pertama)
// ----------------------------------------------------------------------------
export const DistrictGuide = () => {
  const step = useGameStore((s) => (s.screen === 'PLAYING' && s.location === 'district' && !s.traveling ? s.workerTut : 'off'));
  const blocked = useGameStore((s) => bigModalOpen(s));
  const hiredName = useGameStore((s) => {
    const list = hiredWorkers(s.progress);
    return list.length > 0 ? WORKERS[list[list.length - 1]].name : 'Pekerja barumu';
  });
  const setStep = useGameStore((s) => s.setWorkerTut);

  // balon "talk" memakai posisi balon tutorial → toast menyingkir (tak menumpuk)
  const bubble = step === 'talk' && !blocked;
  useEffect(() => {
    const root = document.documentElement;
    if (bubble) root.dataset.tutBubble = '1';
    else if (!useGameStore.getState().tutorial.active) delete root.dataset.tutBubble;
  }, [bubble]);

  const dialog = (step === 'welcome' || step === 'hired') && !blocked;
  return (
    <AnimatePresence>
      {dialog && (
        <motion.div key={step} className="modal-wrap fixed inset-0 z-[66] flex items-center justify-center bg-[#2b1a0c]/40 p-3 safe-pad" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="panel-cream modal-card guide-card" initial={{ scale: 0.85, y: 16 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 24 }}>
            <div className="modal-card__body">
              <div className="flex items-start gap-3">
                <PakTaniAvatar size={60} />
                <div className="min-w-0">
                  <h2 className="font-display text-2xl leading-none text-wood">{step === 'welcome' ? 'Selamat datang di Balai Tani!' : 'Mantap, petani hebat!'}</h2>
                  <p className="guide-card__text">
                    {step === 'welcome'
                      ? 'Aku Pak Tani. Di distrik ini kamu bisa merekrut pekerja kebun permanen — cukup bayar sekali, mereka membantu selamanya: menanam, menyiram, dan menjaga kios.'
                      : `${hiredName} sudah berangkat ke kebunmu dan langsung bekerja. Atur benih, jadwal, dan status Aktif/Istirahat kapan saja lewat tombol helm (Kelola Pekerja) di kiri layar.`}
                  </p>
                </div>
              </div>
            </div>
            <footer className="modal-card__foot flex gap-2">
              {step === 'welcome' ? (
                <>
                  <WoodButton variant="cream" className="flex-1" onClick={() => setStep('off')}>
                    Lewati
                  </WoodButton>
                  <WoodButton
                    variant="primary"
                    className="flex-[1.6]"
                    onClick={() => {
                      SoundEngine.play('pop');
                      setStep('talk');
                    }}
                  >
                    Lanjut <ChevronRight size={18} strokeWidth={3} />
                  </WoodButton>
                </>
              ) : (
                <WoodButton variant="green" className="w-full" onClick={() => setStep('off')}>
                  <HardHat size={18} /> Siap!
                </WoodButton>
              )}
            </footer>
          </motion.div>
        </motion.div>
      )}
      {bubble && (
        <motion.aside key="talk" className="tutorial-bubble" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          <div className="tutorial-bubble__avatar">
            <PakTaniAvatar size={46} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="tutorial-bubble__step">Rekrut Pekerja · 1 dari 2</span>
              <button type="button" className="tutorial-bubble__skip" onClick={() => setStep('off')}>
                Lewati
              </button>
            </div>
            <p className="tutorial-bubble__text">Ikuti panah oranye ke Pak Tani di depan Balai, lalu tekan “Bicara dengan Pak Tani”.</p>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};

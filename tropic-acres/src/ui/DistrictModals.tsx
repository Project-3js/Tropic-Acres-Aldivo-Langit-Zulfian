import { AnimatePresence, motion } from 'framer-motion';
import { ArrowBigDown, Bike, Check, ChevronRight, Dumbbell, Egg, HardHat, Heart, Home, Leaf, Lock, PawPrint, Pause, Play, Sparkles, Store, Tractor, Zap } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { COOP_COST, COOP_EGGS_MAX, COOP_UNLOCK_LEVEL, CROPS, CROP_ORDER, EGG_PRICE, FERTILIZERS, FERTILIZER_ORDER } from '../data/catalog';
import { PETS, PET_EXP, PET_NAME_MAX, PET_ORDER, PET_UNLOCK_LEVEL } from '../data/pets';
import { BASIC_WORKERS, DISTRICT_OPEN_LEVEL, DISTRICT_UNLOCK_LEVEL, WORKERS, WORKER_ORDER, WORKER_SPEED, workerUnlocked } from '../data/workers';
import { bigModalOpen, districtUnlocked, hiredWorkers, useGameStore } from '../store/useGameStore';
import { SoundEngine } from '../systems/SoundEngine';
import { workerRuntime } from '../systems/WorkerRuntime';
import type { CropId, FertilizerKind, PetKind, WorkerRole } from '../types/game';
import { CoinIcon, CropIcon, PakTaniAvatar } from './CropIcon';
import { ModalShell, WoodButton } from './ModalShell';
import { SmartTextInput } from './SmartTextInput';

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
      {role === 'harvester' && (
        <>
          {/* keranjang panen di punggung + selempang merah */}
          <path d="M42 36 h17 l-3 17 h-11z" fill="#B07A45" stroke="#7C4A21" strokeWidth="2" />
          <circle cx="47" cy="35" r="3.5" fill="#E8372C" />
          <circle cx="53" cy="34" r="3.5" fill="#FF8A1F" />
          <path d="M20 46 L42 60" stroke="#D32F2F" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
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
      {role === 'harvester' && <path d="M18 27 C18 13 46 13 46 27 C42 21 22 21 18 27z" fill={look.hatColor} stroke="#9E1E28" strokeWidth="2" />}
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
  current,
  onGo,
  target,
}: {
  title: string;
  desc: string;
  icon: ReactNode;
  locked: boolean;
  lockText?: string;
  /** lokasi pemain saat ini → ditandai "📍 Lokasi Saat Ini" & tombol berangkat nonaktif */
  current: boolean;
  onGo: () => void;
  target: string;
}) => (
  <div className={`travel-card ${locked ? 'travel-card--locked' : ''} ${current ? 'travel-card--here' : ''}`} data-travel-card={target}>
    <span className="travel-card__icon">{icon}</span>
    <div className="min-w-0 flex-1">
      <p className="travel-card__title">{title}</p>
      <p className="travel-card__desc">{desc}</p>
    </div>
    {current ? (
      <span className="travel-card__here" data-travel-here>
        📍 Lokasi Saat Ini
      </span>
    ) : locked ? (
      <span className="travel-card__lock">
        <Lock size={15} /> {lockText}
      </span>
    ) : (
      <button type="button" className="travel-card__go" onClick={onGo} data-tutorial-target={target} data-guide-id={target}>
        <Bike size={17} /> Berangkat
      </button>
    )}
  </div>
);

/**
 * Naik Motor di SEMUA lokasi (Kebun, Distrik Pasar Kota, Distrik Pertanian Pak Tani) membuka pilihan tujuan
 * yang sama — rute langsung antar-distrik tanpa harus pulang dulu. Lokasi sekarang ditandai & tidak bisa dipilih.
 */
export const FastTravelModal = () => {
  const open = useGameStore((s) => s.modals.fastTravel);
  const close = useGameStore((s) => s.closeModal);
  const departTo = useGameStore((s) => s.departTo);
  const unlocked = useGameStore((s) => districtUnlocked(s.progress));
  const here = useGameStore((s) => s.location);
  const farmName = useGameStore((s) => s.farm.farmName);
  const name = farmName.trim() || 'Kebunku';
  const farmTitle = /^kebun\b/i.test(name) ? name : `Kebun (${name})`;
  return (
    <ModalShell open={open} onClose={() => close('fastTravel')} title="Naik Motor — Mau ke mana?" width="max-w-lg" z={70} closeTarget="fasttravel-close">
      <div className="grid gap-2" data-travel-list>
        <TravelCard
          title={farmTitle}
          desc="Kembali ke kebun utama."
          icon={<Home size={26} strokeWidth={2.4} />}
          locked={false}
          current={here === 'farm'}
          onGo={() => departTo('farm')}
          target="travel-farm"
        />
        <TravelCard
          title="Distrik Pasar Kota"
          desc="Toko Benih, Upgrade Karakter & Bangunan."
          icon={<Store size={26} strokeWidth={2.4} />}
          locked={false}
          current={here === 'town'}
          onGo={() => departTo('town')}
          target="travel-town"
        />
        <TravelCard
          title="Distrik Pertanian Pak Tani"
          desc="Pekerja, Pupuk, Pet & Kandang Ayam."
          icon={<Tractor size={26} strokeWidth={2.4} />}
          locked={!unlocked}
          lockText={`Capai Lv. ${DISTRICT_OPEN_LEVEL}`}
          current={here === 'district'}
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
const ROLE_LABEL: Record<WorkerRole, string> = { planter: 'Penanam', waterer: 'Penyiram', seller: 'Penjual', harvester: 'Pemanen' };
const TUT_CARD_TEXT = [
  'Budi si Penanam: menanam benih dari inventorimu ke petak kosong di dalam pagar, kira-kira 1 petak tiap 3 detik.',
  'Siti si Penyiram: menyiram tanaman yang masih kering, kira-kira 1 tanaman tiap 2 detik. Saat hujan ia santai.',
  'Joko si Penjual: menjaga Kios pukul 06:00–18:59 dan melayani pelanggan, bahkan saat kamu pergi ke kota.',
];

const cheapestAffordable = (coins: number, hired: Record<WorkerRole, { hired: boolean }>): WorkerRole | null => {
  const list = BASIC_WORKERS.filter((r) => !hired[r].hired && coins >= WORKERS[r].cost).sort((a, b) => WORKERS[a].cost - WORKERS[b].cost);
  return list[0] ?? null;
};

/** Badge level latihan kecepatan (⚡ Lv. 1/2/3) */
export const SpeedBadge = ({ level }: { level: 1 | 2 | 3 }) => (
  <span className={`speed-badge speed-badge--${level}`} title={`Kecepatan Lv. ${level}: ${WORKER_SPEED[level].label}`}>
    <Zap size={11} strokeWidth={3} /> Lv. {level}
  </span>
);

/** Tab "Latih Pekerja (Upgrade Kecepatan)" di Balai Tani — hanya untuk pekerja yang sudah direkrut */
const TrainTab = () => {
  const workers = useGameStore((s) => s.progress.workers);
  const coins = useGameStore((s) => s.progress.coins);
  const train = useGameStore((s) => s.trainWorker);
  const hired = WORKER_ORDER.filter((r) => workers[r].hired);
  if (hired.length === 0) {
    return (
      <div className="empty-note">
        <Dumbbell size={30} />
        <p>Belum ada pekerja untuk dilatih. Rekrut pekerja dulu di tab “Rekrut Pekerja”.</p>
      </div>
    );
  }
  return (
    <>
      <p className="hire-intro">
        <span>
          Pak Tani: <span className="only-wide">“Latihan membuat pekerjamu berjalan & bekerja lebih cepat — sekali bayar, berlaku selamanya.”</span>
          <span className="only-compact">“Latihan = pekerja lebih cepat, sekali bayar.”</span> · Koinmu:
        </span>{' '}
        <CoinIcon size={14} />{' '}
        <b>{coins.toLocaleString('id-ID')}</b>
      </p>
      <ul className="train-list" data-guide-id="train-list">
        {hired.map((role) => {
          const def = WORKERS[role];
          const lv = workers[role].speedLevel;
          const max = lv >= 3;
          const next = (max ? 3 : lv + 1) as 1 | 2 | 3;
          const cost = WORKER_SPEED[next].cost;
          const short = !max && coins < cost;
          return (
            <li key={role} className="train-row" style={{ ['--accent' as string]: def.accent }} data-tutorial-target={`train-${role}`}>
              <WorkerAvatar role={role} size={40} />
              <div className="min-w-0 flex-1">
                <p className="worker-row__name">
                  {def.name} · {def.title} <SpeedBadge level={lv} />
                </p>
                <div className="train-pips" aria-label={`Kecepatan Lv. ${lv} dari 3`}>
                  {[1, 2, 3].map((i) => (
                    <span key={i} className={`train-pip ${i <= lv ? 'train-pip--on' : ''}`} />
                  ))}
                  <span className="train-now">{WORKER_SPEED[lv].label}</span>
                </div>
              </div>
              {max ? (
                <span className="train-max">
                  <Check size={15} strokeWidth={3.2} /> Maksimal
                </span>
              ) : (
                <button type="button" className="hire-card__go train-go" disabled={short} onClick={() => train(role)} data-tutorial-target={`train-btn-${role}`}>
                  {short ? <Lock size={13} /> : <Zap size={13} strokeWidth={3} />} Latih ke Lv. {next} ({WORKER_SPEED[next].label.replace(' lebih cepat', '')}) · <CoinIcon size={13} />{' '}
                  {cost.toLocaleString('id-ID')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
};

// ----------------------------------------------------------------------------
// v1.9 — Toko Pupuk (Balai Tani)
// ----------------------------------------------------------------------------
export const FertilizerIcon = ({ kind, size = 44 }: { kind: FertilizerKind; size?: number }) => {
  const gold = kind === 'emas';
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" data-fert-icon={kind}>
      <path d="M12 16 C11 10 16 8 18 11 L30 11 C32 8 37 10 36 16 L39 38 C39.5 42 36 44 32 44 L16 44 C12 44 8.5 42 9 38 Z" fill={gold ? '#FDE68A' : '#E8D3A6'} stroke="#7C4A21" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M16 15 L32 15" stroke="#7C4A21" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M14 8 C18 12 30 12 34 8" stroke={gold ? '#D97706' : '#5D8C3E'} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      {gold ? (
        <path d="M24 21 L26.6 27 L33 27.4 L28 31.4 L29.8 37.6 L24 34 L18.2 37.6 L20 31.4 L15 27.4 L21.4 27 Z" fill="#F59E0B" stroke="#B45309" strokeWidth="1.6" strokeLinejoin="round" />
      ) : (
        <>
          <path d="M24 37 C24 30 24 26 24 22" stroke="#2F7D2B" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M24 28 C18 28 15 24 15 20 C20 20 24 23 24 28 Z" fill="#43A047" stroke="#2F7D2B" strokeWidth="1.6" />
          <path d="M24 31 C30 31 33 27 33 23 C28 23 24 26 24 31 Z" fill="#66BB6A" stroke="#2F7D2B" strokeWidth="1.6" />
        </>
      )}
    </svg>
  );
};

const FertilizerTab = () => {
  const coins = useGameStore((s) => s.progress.coins);
  const stock = useGameStore((s) => s.progress.fertilizer);
  const buy = useGameStore((s) => s.buyFertilizer);
  return (
    <>
      <p className="hire-intro">
        <span>
          Pak Tani: <span className="only-wide">“Pupuk organik racikan Balai! Taburkan lewat tombol <b>Pupuk</b> di samping tombol Benih, dekat tanaman yang sedang tumbuh.”</span>
          <span className="only-compact">“Taburkan lewat tombol <b>Pupuk</b> (samping Benih) dekat tanaman yang tumbuh.”</span> · Koinmu:
        </span>{' '}
        <CoinIcon size={14} />{' '}
        <b>{coins.toLocaleString('id-ID')}</b>
      </p>
      <div className="balai-grid" data-guide-id="fert-cards">
        {FERTILIZER_ORDER.map((k) => {
          const def = FERTILIZERS[k];
          return (
            <div key={k} className={`balai-card ${k === 'emas' ? 'balai-card--gold' : ''}`} data-fert-card={k}>
              <div className="balai-card__head">
                <FertilizerIcon kind={k} />
                <div className="min-w-0">
                  <p className="balai-card__name">{def.name}</p>
                  <p className="balai-card__price">
                    <CoinIcon size={13} /> {def.price} / karung · Punya: <b data-fert-stock={k}>{stock[k]}</b>
                  </p>
                </div>
              </div>
              <p className="balai-card__desc">{def.description}</p>
              <div className="balai-card__actions">
                {[1, 5].map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="hire-card__go"
                    disabled={coins < def.price * q}
                    onClick={() => buy(k, q)}
                    data-fert-buy={`${k}-${q}`}
                  >
                    Beli {q} · <CoinIcon size={13} /> {(def.price * q).toLocaleString('id-ID')}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="balai-note">
        <Sparkles size={13} /> Peluang alami Panen Emas 10%. Dengan Pupuk Emas naik ke 45% — hasil emas laku 2,5× lipat di kios. Efek pupuk berlaku sampai tanaman dipanen.
      </p>
    </>
  );
};

// ----------------------------------------------------------------------------
// v1.9 — Hewan & Kandang (Balai Tani)
// ----------------------------------------------------------------------------
export const PetAvatar = ({ kind, size = 52 }: { kind: PetKind; size?: number }) => {
  const c = PETS[kind].colors;
  const dog = kind === 'shiba';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" data-pet-avatar={kind}>
      <circle cx="32" cy="32" r="31" fill={dog ? '#E8F6F3' : '#FFF3D9'} />
      <path d="M14 26 L18 8 L28 18 Z" fill={c.main} stroke="#7C4A21" strokeWidth="2" strokeLinejoin="round" />
      <path d="M50 26 L46 8 L36 18 Z" fill={c.main} stroke="#7C4A21" strokeWidth="2" strokeLinejoin="round" />
      <path d="M18 22 L19.5 13 L25 18 Z" fill={dog ? c.belly : '#F8BBD0'} />
      <path d="M46 22 L44.5 13 L39 18 Z" fill={dog ? c.belly : '#F8BBD0'} />
      <ellipse cx="32" cy="34" rx="19" ry="17" fill={c.main} stroke="#7C4A21" strokeWidth="2" />
      {dog ? (
        <path d="M18 38 C20 48 44 48 46 38 C42 42 22 42 18 38 Z M24 34 C24 44 40 44 40 34 C36 38 28 38 24 34 Z" fill={c.belly} />
      ) : (
        <>
          <path d="M26 18 l2 6 M32 17 v6 M38 18 l-2 6" stroke={c.accent} strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="32" cy="41" rx="9" ry="6" fill={c.belly} />
        </>
      )}
      <ellipse cx="25" cy="32" rx="2.4" ry="3" fill="#1E1E1E" />
      <ellipse cx="39" cy="32" rx="2.4" ry="3" fill="#1E1E1E" />
      <path d="M30 38 h4 l-2 2.4 z" fill={dog ? '#2B1B10' : '#E57399'} />
      <path d="M28 42 Q32 45 36 42" stroke="#7C4A21" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {!dog && <path d="M14 38 h8 M14 42 h8 M42 38 h8 M42 42 h8" stroke="#7C4A21" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />}
      <path d="M20 49 h24" stroke={dog ? '#E63946' : '#2EC4B6'} strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
};

const CoopIcon = ({ size = 52 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" data-coop-icon>
    <circle cx="32" cy="32" r="31" fill="#FFF3D9" />
    <path d="M10 30 L32 12 L54 30 Z" fill="#D9603B" stroke="#7C4A21" strokeWidth="2" strokeLinejoin="round" />
    <rect x="15" y="29" width="34" height="20" fill="#E9C79A" stroke="#7C4A21" strokeWidth="2" />
    <rect x="28" y="35" width="9" height="14" fill="#4A2E1A" />
    <path d="M17 49 v8 M47 49 v8" stroke="#7C4A21" strokeWidth="2.4" />
    <ellipse cx="22" cy="41" rx="3.4" ry="4.4" fill="#FBEBD0" stroke="#7C4A21" strokeWidth="1.4" />
    <ellipse cx="43" cy="41" rx="3.4" ry="4.4" fill="#FBEBD0" stroke="#7C4A21" strokeWidth="1.4" />
  </svg>
);

const PetCoopTab = () => {
  const coins = useGameStore((s) => s.progress.coins);
  const level = useGameStore((s) => s.progress.level);
  const pet = useGameStore((s) => s.progress.pet);
  const day = useGameStore((s) => s.progress.dayCount);
  const coopBuilt = useGameStore((s) => s.farm.coopBuilt);
  const eggs = useGameStore((s) => s.progress.coop.eggs);
  const adopt = useGameStore((s) => s.adoptPet);
  const rename = useGameStore((s) => s.renamePet);
  const buildCoop = useGameStore((s) => s.buildCoop);
  const [pick, setPick] = useState<PetKind>('kucing');
  const [name, setName] = useState(PETS.kucing.defaultName);
  const [rn, setRn] = useState(pet?.name ?? '');
  useEffect(() => {
    if (pet) setRn(pet.name);
  }, [pet]);
  const petLocked = level < PET_UNLOCK_LEVEL;
  const coopLocked = level < COOP_UNLOCK_LEVEL;
  return (
    <div className="pet-coop">
      <div className="pet-coop__col" data-guide-id="pet-adopt">
      <p className="balai-sub">
        <PawPrint size={15} /> Hewan Peliharaan
      </p>
      {pet ? (
        <div className="balai-card balai-card--pet" data-pet-owned={pet.kind}>
          <div className="balai-card__head">
            <PetAvatar kind={pet.kind} />
            <div className="min-w-0 flex-1">
              <p className="balai-card__name">
                {pet.name} <span className="balai-card__tag">{PETS[pet.kind].label}</span>
              </p>
              <p className="balai-card__desc">
                Mengikutimu di kebun. Dekati lalu ketuk <b>“Elus {pet.name}”</b>: +{PET_EXP} EXP (1× sehari) & langkah +10% selama 2 menit.
                {pet.lastPetDay === day ? ' Sudah dielus hari ini ❤️' : ''}
              </p>
            </div>
          </div>
          <div className="balai-rename">
            <SmartTextInput
              value={rn}
              onChange={(v) => setRn(v.slice(0, PET_NAME_MAX))}
              onSubmit={() => rename(rn)}
              label="Nama Hewan"
              maxLength={PET_NAME_MAX}
              placeholder={PETS[pet.kind].defaultName}
              className="balai-input"
              okLabel="Simpan"
              target="pet-rename"
            />
            <button type="button" className="hire-card__go" disabled={!rn.trim() || rn.trim() === pet.name} onClick={() => rename(rn)} data-pet-rename-save>
              <Check size={14} strokeWidth={3} /> Ganti Nama
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="balai-grid">
            {PET_ORDER.map((k) => {
              const def = PETS[k];
              const on = pick === k;
              return (
                <button
                  key={k}
                  type="button"
                  className={`balai-card balai-card--pick ${on ? 'balai-card--on' : ''}`}
                  onClick={() => {
                    SoundEngine.play('click');
                    setPick(k);
                    if (!name.trim() || PET_ORDER.some((o) => PETS[o].defaultName === name)) setName(def.defaultName);
                  }}
                  aria-pressed={on}
                  data-pet-pick={k}
                >
                  <div className="balai-card__head">
                    <PetAvatar kind={k} />
                    <div className="min-w-0 text-left">
                      <p className="balai-card__name">{def.label}</p>
                      <p className="balai-card__price">
                        <CoinIcon size={13} /> {def.cost.toLocaleString('id-ID')} Koin
                      </p>
                    </div>
                  </div>
                  <p className="balai-card__desc text-left">{def.description}</p>
                </button>
              );
            })}
          </div>
          <div className="balai-rename">
            <SmartTextInput
              value={name}
              onChange={(v) => setName(v.slice(0, PET_NAME_MAX))}
              label="Nama Hewan"
              maxLength={PET_NAME_MAX}
              placeholder={PETS[pick].defaultName}
              className="balai-input"
              submitFromBar={false}
              okLabel="Selesai / OK"
              target="pet-name"
            />
            <button
              type="button"
              className="hire-card__go"
              disabled={petLocked || coins < PETS[pick].cost}
              onClick={() => adopt(pick, name)}
              data-pet-adopt
            >
              {petLocked ? (
                <>
                  <Lock size={14} /> Lv. {PET_UNLOCK_LEVEL}
                </>
              ) : (
                <>
                  <Heart size={14} strokeWidth={3} /> Adopsi · <CoinIcon size={13} /> {PETS[pick].cost}
                </>
              )}
            </button>
          </div>
        </>
      )}
      </div>
      <div className="pet-coop__col">
      <p className="balai-sub pet-coop__sub2 mt-2">
        <Egg size={15} /> Kandang Ayam
      </p>
      <div className={`balai-card ${coopBuilt ? 'balai-card--pet' : ''}`} data-coop-card data-guide-id="coop-card">
        <div className="balai-card__head">
          <CoopIcon />
          <div className="min-w-0 flex-1">
            <p className="balai-card__name">
              Kandang Ayam {coopBuilt && <span className="balai-card__tag">Sudah dibangun</span>}
            </p>
            <p className="balai-card__desc">
              {coopBuilt
                ? `3 ayam bertelur 2–4 butir tiap pagi (menumpuk maks. ${COOP_EGGS_MAX}). Telur menunggu: ${eggs}. Ambil di depan kandang, jual ${EGG_PRICE} Koin/butir.`
                : `Dibangun otomatis di samping kanan rumah. 2–4 Telur Segar tiap pagi, laku ${EGG_PRICE} Koin/butir & bisa dipesan pelanggan/VIP.`}
            </p>
          </div>
        </div>
        {!coopBuilt && (
          <button type="button" className="hire-card__go" disabled={coopLocked || coins < COOP_COST} onClick={buildCoop} data-coop-build>
            {coopLocked ? (
              <>
                <Lock size={14} /> Terbuka di Lv. {COOP_UNLOCK_LEVEL} · <CoinIcon size={13} /> {COOP_COST}
              </>
            ) : (
              <>
                <Leaf size={14} /> Bangun Kandang · <CoinIcon size={13} /> {COOP_COST}
              </>
            )}
          </button>
        )}
      </div>
      </div>
    </div>
  );
};

type BalaiTab = 'hire' | 'train' | 'fert' | 'pets';
const BALAI_TITLE: Record<BalaiTab, string> = {
  hire: 'Balai Tani — Rekrut Pekerja',
  train: 'Balai Tani — Latih Pekerja',
  fert: 'Balai Tani — Toko Pupuk',
  pets: 'Balai Tani — Hewan & Kandang',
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
  const level = useGameStore((s) => s.progress.level);
  const tab = useGameStore((s) => s.uiTabs.balai);
  const setUiTab = useGameStore((s) => s.setUiTab);
  const setTab = (t: BalaiTab) => setUiTab('balai', t);
  useEffect(() => {
    // Lv. 3–4: pekerja masih terkunci → buka langsung Toko Pupuk
    if (open) useGameStore.getState().setUiTab('balai', useGameStore.getState().progress.level >= DISTRICT_UNLOCK_LEVEL ? 'hire' : 'fert');
  }, [open]);
  const pick = cheapestAffordable(coins, workers);
  const allHired = WORKER_ORDER.every((r) => workers[r].hired);
  const anyHired = WORKER_ORDER.some((r) => workers[r].hired);
  const showTab = tut ? 'hire' : tab;
  return (
    <ModalShell
      open={open}
      onClose={() => close('hireWorker')}
      title={BALAI_TITLE[showTab]}
      width="max-w-3xl"
      z={70}
      closeTarget="hireworker-close"
      cardClass={`balai-modal balai-modal--${showTab} ${tut ? 'balai-modal--tut' : ''}`}
      tabs={
        tut ? undefined : (
          <div className="modal-tabs" role="tablist" aria-label="Menu Balai Tani">
            <button type="button" role="tab" aria-selected={showTab === 'hire'} className={`modal-tab ${showTab === 'hire' ? 'modal-tab--on' : ''}`} onClick={() => setTab('hire')} data-balai-tab="hire" data-guide-id="balai-tab-hire">
              <HardHat size={15} /> <span className="modal-tab__label">Rekrut</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={showTab === 'train'}
              className={`modal-tab ${showTab === 'train' ? 'modal-tab--on' : ''}`}
              onClick={() => setTab('train')}
              data-tutorial-target="tab-train"
              data-guide-id="balai-tab-train"
              data-balai-tab="train"
            >
              <Dumbbell size={15} /> <span className="modal-tab__label">Latih</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={showTab === 'fert'}
              className={`modal-tab ${showTab === 'fert' ? 'modal-tab--on' : ''}`}
              onClick={() => setTab('fert')}
              data-guide-id="balai-tab-fert"
              data-balai-tab="fert"
            >
              <Sparkles size={15} /> <span className="modal-tab__label">Toko Pupuk</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={showTab === 'pets'}
              className={`modal-tab ${showTab === 'pets' ? 'modal-tab--on' : ''}`}
              onClick={() => setTab('pets')}
              data-guide-id="balai-tab-pets"
              data-balai-tab="pets"
            >
              <PawPrint size={15} /> <span className="modal-tab__label">Hewan & Kandang</span>
            </button>
          </div>
        )
      }
      footer={
        anyHired && !tut && (showTab === 'hire' || showTab === 'train') ? (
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
      {showTab === 'train' ? (
        <TrainTab />
      ) : showTab === 'fert' ? (
        <FertilizerTab />
      ) : showTab === 'pets' ? (
        <PetCoopTab />
      ) : (
      <>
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
            <span className="hire-tut__arrow" style={{ left: `${((card * 2 + 1) / (WORKER_ORDER.length * 2)) * 100}%` }} data-role={ROLE_LABEL[WORKER_ORDER[card]]} aria-label={`Menunjuk kartu ${ROLE_LABEL[WORKER_ORDER[card]]}`}>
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
          <span>
            Pak Tani: <span className="only-wide">“Pekerja di sini rajin dan setia — cukup bayar sekali, tanpa gaji harian!”</span>
            <span className="only-compact">“Cukup bayar sekali, tanpa gaji harian!”</span> · Koinmu:
          </span>{' '}
          <CoinIcon size={14} /> <b>{coins.toLocaleString('id-ID')}</b>
        </p>
      )}
      <div className="hire-grid hire-grid--4" data-guide-id="hire-grid">
        {WORKER_ORDER.map((role, i) => {
          const def = WORKERS[role];
          const hired = workers[role].hired;
          const locked = !workerUnlocked(role, level);
          const short = !hired && coins < def.cost;
          const focus = tut && card === i;
          return (
            <div
              key={role}
              className={`hire-card ${hired ? 'hire-card--hired' : ''} ${focus ? 'hire-card--focus' : ''} ${locked ? 'hire-card--locked' : ''}`}
              style={{ ['--accent' as string]: def.accent }}
              data-tutorial-target={`hire-${role}`}
              data-guide-id={`hire-${role}`}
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
                  <Check size={16} strokeWidth={3.2} /> Bekerja di kebunmu <SpeedBadge level={workers[role].speedLevel} />
                </p>
              ) : locked ? (
                <p className="hire-card__lock" data-tutorial-target={`hire-lock-${role}`}>
                  <Lock size={14} /> Terbuka di Lv. {def.unlockLevel} · <CoinIcon size={13} /> {def.cost.toLocaleString('id-ID')}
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
      {allHired && <p className="hire-intro mt-2">Semua pekerja sudah bergabung. Kebunmu kini berjalan otomatis! Latih mereka agar makin cepat.</p>}
      </>
      )}
    </ModalShell>
  );
};

// ----------------------------------------------------------------------------
// Kelola Pekerja
// ----------------------------------------------------------------------------
const useWorkerStatus = (open: boolean): Record<WorkerRole, string> => {
  const read = () => ({
    planter: workerRuntime.planter.status,
    waterer: workerRuntime.waterer.status,
    seller: workerRuntime.seller.status,
    harvester: workerRuntime.harvester.status,
  });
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
      <ul className="worker-list" data-guide-id="workers-panel">
        {WORKER_ORDER.map((role) => {
          const def = WORKERS[role];
          const st = workers[role];
          if (!st.hired) {
            const locked = level < def.unlockLevel;
            return (
              <li key={role} className="worker-row worker-row--locked">
                <WorkerAvatar role={role} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="worker-row__name">
                    {def.name} · {def.title}
                  </p>
                  <p className="worker-row__status">
                    <Lock size={12} />{' '}
                    {locked
                      ? `Terbuka di Lv. ${def.unlockLevel}, lalu rekrut di Balai Tani (${def.cost.toLocaleString('id-ID')} Koin)`
                      : `Rekrut di Balai Tani Pak Tani (${def.cost.toLocaleString('id-ID')} Koin)`}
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
                  {def.name} · {def.title} <SpeedBadge level={st.speedLevel} />
                </p>
                <p className="worker-row__status" data-worker-status={role}>
                  <span className={`worker-dot ${st.active ? 'worker-dot--on' : ''}`} /> {status[role]}
                </p>
                {role === 'planter' && (
                  <div className="seed-pref" role="radiogroup" aria-label="Benih yang ditanam Budi" data-guide-id="workers-seedpref">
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
                      ? 'Aku Pak Tani. Di distrik ini kamu bisa merekrut pekerja kebun permanen — cukup bayar sekali, mereka membantu selamanya: menanam, menyiram, dan menjaga kios. Di Balai juga ada Toko Pupuk, hewan peliharaan & Kandang Ayam.'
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

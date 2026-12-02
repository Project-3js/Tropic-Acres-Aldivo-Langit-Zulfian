import { AnimatePresence, motion } from 'framer-motion';
import { Coins, Gift, Moon, Sprout, Tractor, Trophy, Users, Wrench } from 'lucide-react';
import { CROPS, LEVEL_COIN_REWARD, LEVEL_EXP, MAX_LEVEL, cropsUnlockedAt, levelForExp, levelProgress } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { CropIcon } from './CropIcon';
import { DISTRICT_UNLOCK_LEVEL } from '../data/workers';
import { WoodButton } from './ModalShell';

export const DailyRecapModal = () => {
  const recap = useGameStore((s) => s.recap);
  const finish = useGameStore((s) => s.finishRecap);
  if (!recap) return null;
  const expAfter = recap.expBefore + recap.bonusExp;
  const lvAfter = Math.min(MAX_LEVEL, levelForExp(expAfter));
  const from = levelProgress(recap.levelBefore, recap.expBefore) * 100;
  const to = lvAfter > recap.levelBefore ? 100 : levelProgress(recap.levelBefore, expAfter) * 100;
  return (
    <div className="modal-wrap fixed inset-0 z-[88] flex items-center justify-center bg-[#0d1530]/55 p-3 safe-pad">
      <motion.div
        className="panel-cream modal-card recap-card"
        initial={{ scale: 0.8, y: 30 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 22 }}
      >
        <div className="modal-card__body progress-split">
          <div className="progress-split__aside">
            <h2 className="flex items-center gap-2 font-display text-3xl leading-none text-wood recap-card__title">
              <Moon size={26} /> Rekap Hari ke-{recap.day}
            </h2>
            <p className="mt-1 text-sm font-bold text-[#8a5a33] recap-card__sub">
              {recap.reason === 'sleep' ? 'Kamu tidur nyenyak sampai pagi.' : 'Matahari terbit — kamu begadang sampai pagi!'} Sekarang pukul 06:00, Hari ke-
              {recap.day + 1}.
            </p>
            <div className="recap-stats">
              <div>
                <Coins size={20} />
                <b>{recap.coins.toLocaleString('id-ID')}</b>
                <span>Koin didapat</span>
              </div>
              <div>
                <Sprout size={20} />
                <b>{recap.harvested}</b>
                <span>Hasil dipanen</span>
              </div>
              <div>
                <Users size={20} />
                <b>{recap.customers}</b>
                <span>Pelanggan dilayani</span>
              </div>
            </div>
          </div>
          <div className="progress-split__main">
            {recap.sales.length > 0 ? (
              <ul className="recap-sales">
                {recap.sales.map((s) => (
                  <li key={s.cropId}>
                    <CropIcon crop={s.cropId} size={24} />
                    <span className="flex-1 font-extrabold">
                      {CROPS[s.cropId].name} ×{s.qty}
                    </span>
                    <b>{s.coins.toLocaleString('id-ID')} Koin</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm font-bold text-[#8a5a33]">Belum ada penjualan hari ini. Buka kios besok dan layani pelanggan, ya!</p>
            )}
            <div className="recap-exp">
              <div className="flex items-center justify-between text-sm font-black">
                <span>Bonus EXP Harian</span>
                <span className="text-[#7B3FE4]">+{recap.bonusExp} EXP</span>
              </div>
              <span className="exp-bar exp-bar--big">
                <motion.span
                  className="exp-bar__fill"
                  initial={{ width: `${from}%` }}
                  animate={{ width: `${to}%` }}
                  transition={{ duration: 1.2, ease: 'easeOut', delay: 0.3 }}
                />
              </span>
              <p className="text-[11px] font-bold text-[#8a5a33]">
                25 EXP + 1 EXP per 20 koin pendapatan{lvAfter > recap.levelBefore ? ' · Kamu akan naik level!' : ''}
              </p>
            </div>
          </div>
        </div>
        <footer className="modal-card__foot">
          <WoodButton variant="primary" className="w-full text-lg" onClick={finish} dataTarget="recap-continue">
            Mulai Hari Berikutnya (Hari ke-{recap.day + 1})
          </WoodButton>
        </footer>
      </motion.div>
    </div>
  );
};

export const LevelUpModal = () => {
  const level = useGameStore((s) => s.levelUps[0]);
  const recapOpen = useGameStore((s) => s.recap !== null);
  const dismiss = useGameStore((s) => s.dismissLevelUp);
  const show = level !== undefined && !recapOpen;
  const crops = level !== undefined ? cropsUnlockedAt(level) : [];
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key={level}
          className="modal-wrap fixed inset-0 z-[92] flex items-center justify-center bg-[#2b1a0c]/55 p-3 safe-pad"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="panel-cream modal-card levelup-card"
            initial={{ scale: 0.5, rotate: -6 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 13 }}
          >
            <div className="modal-card__body progress-split">
              <div className="progress-split__aside levelup-card__hero">
                <Trophy size={52} className="levelup-card__trophy mx-auto text-[#E0A100]" />
                <h2 className="levelup-card__title">NAIK LEVEL!</h2>
                <p className="levelup-card__lv font-display text-2xl text-wood">Kamu sekarang Lv. {level}</p>
              </div>
              <div className="progress-split__main">
                <ul className="levelup-list">
                  <li>
                    <Coins size={18} /> Bonus <b>+{LEVEL_COIN_REWARD[level] ?? 0} Koin</b>
                  </li>
                  {crops.length > 0 && (
                    <li>
                      <Gift size={18} /> Benih baru terbuka:
                      {crops.map((c) => (
                        <span key={c} className="inline-flex items-center gap-1 font-black">
                          <CropIcon crop={c} size={22} /> {CROPS[c].name}
                        </span>
                      ))}
                      <span className="text-xs font-extrabold">(+2 benih gratis!)</span>
                    </li>
                  )}
                  <li>
                    <Wrench size={18} /> <span className="levelup-list__text">Upgrade karakter Lv. {level} kini tersedia di Bengkel Pasar Kota</span>
                  </li>
                  {level === DISTRICT_UNLOCK_LEVEL && (
                    <li>
                      <Tractor size={18} />{' '}
                      <span className="levelup-list__text">
                        <b>Distrik Pertanian Pak Tani</b> terbuka! Rekrut pekerja kebun permanen.
                      </span>
                    </li>
                  )}
                </ul>
                <p className="text-[11px] font-bold text-[#8a5a33]">
                  {level < MAX_LEVEL ? `Level berikutnya di ${LEVEL_EXP[level + 1]} EXP` : 'Kamu sudah mencapai level tertinggi!'}
                </p>
              </div>
            </div>
            <footer className="modal-card__foot">
              <WoodButton variant="primary" className="w-full text-lg" onClick={dismiss} dataTarget="levelup-claim">
                Hore! Klaim Hadiah
              </WoodButton>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

import { motion } from 'framer-motion';
import { BookOpen, Play, Settings, Sprout } from 'lucide-react';
import { useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { enterFullscreen, isMobileDevice } from '../systems/Fullscreen';
import { SoundEngine } from '../systems/SoundEngine';
import { FullscreenToggle } from './FullscreenToggle';
import { ModalShell, WoodButton } from './ModalShell';
import { SmartTextInput } from './SmartTextInput';

const NewGameModal = () => {
  const open = useGameStore((s) => s.modals.newGame);
  const close = useGameStore((s) => s.closeModal);
  const hasSave = useGameStore((s) => s.hasSave);
  const summary = useGameStore((s) => s.saveSummary);
  const startNewGame = useGameStore((s) => s.startNewGame);
  const [name, setName] = useState('Kebun Ceria');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const start = () => {
    if (isMobileDevice()) void enterFullscreen();
    if (hasSave && !confirmOverwrite) {
      setConfirmOverwrite(true);
      SoundEngine.play('error');
      return;
    }
    setConfirmOverwrite(false);
    startNewGame(name);
  };

  return (
    <ModalShell
      open={open}
      onClose={() => {
        setConfirmOverwrite(false);
        close('newGame');
      }}
      title="Permainan Baru"
      width="max-w-md"
      z={70}
      footer={
        <div className="flex justify-end gap-2">
          <WoodButton onClick={() => close('newGame')}>Batal</WoodButton>
          <WoodButton variant={confirmOverwrite ? 'danger' : 'primary'} onClick={start}>
            <Sprout size={20} /> {confirmOverwrite ? 'Ya, Timpa & Mulai' : 'Mulai Bertani'}
          </WoodButton>
        </div>
      }
    >
      <label className="block text-sm font-extrabold text-[#8a5a33]" htmlFor="farm-name">
        Beri nama kebunmu
      </label>
      <SmartTextInput
        id="farm-name"
        label="Nama Kebun"
        className="wood-input mt-1"
        value={name}
        maxLength={24}
        onChange={(v) => {
          setName(v);
          setConfirmOverwrite(false);
        }}
        // desktop: Enter langsung mulai · HP: Enter/OK cukup menutup keyboard, lalu tekan "Mulai Bertani"
        onSubmit={start}
        submitFromBar={false}
        placeholder="Kebun Ceria"
        target="new-farm-name"
      />
      <p className="mt-2 text-[13px] font-bold text-[#8a5a33]">Kamu mulai dengan 150 koin, 3 benih wortel, dan 2 benih tomat.</p>
      {hasSave && (
        <div className={`mt-3 rounded-xl border-2 p-2.5 text-[13px] font-extrabold ${confirmOverwrite ? 'border-[#E63946] bg-[#FDE4E4] text-[#9E1E28]' : 'border-[#E9C46A] bg-[#FFF3D1] text-[#7C4A21]'}`}>
          {confirmOverwrite
            ? `Yakin? ${summary?.farmName ?? 'Kebun lama'} (Hari ke-${summary?.dayCount ?? 1}) akan ditimpa. Tekan sekali lagi untuk memulai.`
            : `Simpanan ${summary?.farmName ?? 'lama'} akan diganti dengan kebun baru.`}
        </div>
      )}
    </ModalShell>
  );
};

const TITLE = 'Tropic Acres';

export const MainMenu = () => {
  const hasSave = useGameStore((s) => s.hasSave);
  const summary = useGameStore((s) => s.saveSummary);
  const continueGame = useGameStore((s) => s.continueGame);
  const openModal = useGameStore((s) => s.openModal);

  return (
    <motion.div
      className="menu-layer safe-pad"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
    >
      <div className="menu-column">
        <motion.div
          className="title-sign"
          initial={{ y: -160, rotate: -6 }}
          animate={{ y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 120, damping: 9, delay: 0.1 }}
        >
          <span className="title-sign__rope title-sign__rope--l" />
          <span className="title-sign__rope title-sign__rope--r" />
          <div className="title-sign__board">
            <h1 className="title-sign__text" aria-label={TITLE}>
              {TITLE.split('').map((ch, i) => (
                <motion.span
                  key={`${ch}${i}`}
                  className="inline-block"
                  initial={{ y: 18, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.45 + i * 0.04, type: 'spring', stiffness: 420, damping: 14 }}
                >
                  {ch === ' ' ? '\u00A0' : ch}
                </motion.span>
              ))}
            </h1>
            <p className="title-sign__sub">Kebun tropis kecilmu menunggu.</p>
          </div>
        </motion.div>

        <motion.nav
          className="menu-buttons"
          initial={{ x: -40, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ delay: 0.75, type: 'spring', stiffness: 200, damping: 20 }}
        >
          <WoodButton
            variant="primary"
            disabled={!hasSave}
            onClick={() => {
              if (isMobileDevice()) void enterFullscreen();
              void continueGame();
            }}
            className="menu-btn"
          >
            <Play size={22} fill="currentColor" />
            <span className="flex flex-col items-start leading-tight">
              Lanjutkan
              {hasSave && summary && (
                <small className="font-body text-xs font-extrabold opacity-80">
                  {summary.farmName} · Hari ke-{summary.dayCount}
                </small>
              )}
            </span>
          </WoodButton>
          <WoodButton
            variant="green"
            onClick={() => {
              if (isMobileDevice()) void enterFullscreen();
              openModal('newGame');
            }}
            className="menu-btn"
          >
            <Sprout size={22} /> Permainan Baru
          </WoodButton>
          <div className="grid grid-cols-2 gap-2">
            <WoodButton onClick={() => openModal('settings')} className="menu-btn menu-btn--small">
              <Settings size={20} /> Pengaturan
            </WoodButton>
            <WoodButton onClick={() => openModal('howToPlay')} className="menu-btn menu-btn--small">
              <BookOpen size={20} /> Cara Bermain
            </WoodButton>
          </div>
        </motion.nav>
        <p className="menu-footnote">Disimpan otomatis di perangkat ini · v1.11.2</p>
      </div>
      <FullscreenToggle className="fullscreen-toggle--menu" />
      <NewGameModal />
    </motion.div>
  );
};

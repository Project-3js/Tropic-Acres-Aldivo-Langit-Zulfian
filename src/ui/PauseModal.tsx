import { BookOpen, Compass, GraduationCap, HardHat, Home, Play, Save, Settings } from 'lucide-react';
import { hiredWorkers, useGameStore } from '../store/useGameStore';
import { ModalShell, WoodButton } from './ModalShell';

export const PauseModal = () => {
  const open = useGameStore((s) => s.modals.pause);
  const close = useGameStore((s) => s.closeModal);
  const openModal = useGameStore((s) => s.openModal);
  const saveNow = useGameStore((s) => s.saveNow);
  const restartTutorial = useGameStore((s) => s.restartTutorial);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const farmName = useGameStore((s) => s.farm.farmName);
  const day = useGameStore((s) => s.progress.dayCount);
  const anyHired = useGameStore((s) => hiredWorkers(s.progress).length > 0);
  const level = useGameStore((s) => s.progress.level);

  return (
    <ModalShell
      open={open}
      onClose={() => close('pause')}
      title="Jeda"
      width="max-w-md"
      z={70}
      cardClass="pause-card"
      titleExtra={`${farmName} · Hari ke-${day}`}
      footer={
        <WoodButton variant="primary" onClick={() => close('pause')} className="w-full">
          <Play size={20} /> Lanjutkan
        </WoodButton>
      }
    >
      <p className="pause-meta mb-2 text-sm font-extrabold text-[#8a5a33]">
        {farmName} · Hari ke-{day}
      </p>
      <div className="pause-grid grid gap-2">
        <WoodButton onClick={() => void saveNow()} className="justify-start">
          <Save size={20} /> Simpan Sekarang
        </WoodButton>
        <WoodButton onClick={() => openModal('settings')} className="justify-start">
          <Settings size={20} /> Pengaturan
        </WoodButton>
        {(anyHired || level >= 5) && (
          <WoodButton
            onClick={() => {
              close('pause');
              openModal('workers');
            }}
            className="justify-start"
          >
            <HardHat size={20} /> Kelola Pekerja
          </WoodButton>
        )}
        <WoodButton onClick={() => openModal('featureGuides')} className="justify-start" guideId="pause-feature-guides">
          <Compass size={20} /> Panduan Fitur
        </WoodButton>
        <WoodButton onClick={() => openModal('howToPlay')} className="justify-start">
          <BookOpen size={20} /> Panduan Tombol
        </WoodButton>
        <WoodButton onClick={() => restartTutorial()} className="justify-start">
          <GraduationCap size={20} /> Ulangi Tutorial
        </WoodButton>
        <WoodButton variant="danger" onClick={() => returnToMenu()} className="justify-start">
          <Home size={20} /> Kembali ke Menu Utama
        </WoodButton>
      </div>
    </ModalShell>
  );
};

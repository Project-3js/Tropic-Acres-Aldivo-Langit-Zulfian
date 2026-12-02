import { GraduationCap, Home, Play, Save, Settings } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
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

  return (
    <ModalShell
      open={open}
      onClose={() => close('pause')}
      title="Jeda"
      width="max-w-md"
      z={70}
      footer={
        <WoodButton variant="primary" onClick={() => close('pause')} className="w-full">
          <Play size={20} /> Lanjutkan
        </WoodButton>
      }
    >
      <p className="mb-2 text-sm font-extrabold text-[#8a5a33]">
        {farmName} · Hari ke-{day}
      </p>
      <div className="pause-grid grid gap-2">
        <WoodButton onClick={() => void saveNow()} className="justify-start">
          <Save size={20} /> Simpan Sekarang
        </WoodButton>
        <WoodButton onClick={() => openModal('settings')} className="justify-start">
          <Settings size={20} /> Pengaturan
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

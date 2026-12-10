import { AnimatePresence } from 'framer-motion';
import { useEffect } from 'react';
import { perfRuntime } from './systems/PerfStats';
import { bigModalOpen, useGameStore } from './store/useGameStore';
import { useGameLoops, useKeyboardControls } from './systems/GameLoops';
import { SoundEngine } from './systems/SoundEngine';
import { FloatingTextLayer, GameHUD, RotateHint, ToastLayer } from './ui/GameHUD';
import { HowToPlayModal } from './ui/HowToPlayModal';
import { MainMenu } from './ui/MainMenu';
import { PauseModal } from './ui/PauseModal';
import { SettingsModal } from './ui/SettingsModal';
import { TutorialOverlay } from './ui/TutorialOverlay';
import { VisitModal } from './ui/VisitModal';
import { loadModelManifest } from './world/AssetRegistry';
import { GameWorld } from './world/GameWorld';
import { MarketResearchModal } from './ui/MarketResearchModal';
import { DailyRecapModal, LevelUpModal } from './ui/ProgressModals';
import { SeedShopModal, UpgradeShopModal } from './ui/TownShopModals';
import { MailModal, QuestModal } from './ui/MailQuestModals';
import { BulkClearModal } from './ui/BulkClearModal';
import { DistrictGuide, FastTravelModal, HireWorkerModal, WorkersModal } from './ui/DistrictModals';
import { FeatureGuideModal } from './ui/FeatureGuideModal';
import { KioskCounterModal } from './ui/KioskCounterModal';
import { SpotlightOverlay } from './ui/SpotlightOverlay';
import { startFeatureGuideDirector } from './systems/FeatureGuides';

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const showPerf = useGameStore((s) => s.settings.showPerf);

  useEffect(() => {
    useGameStore.getState().bootstrap();
    void loadModelManifest();
  }, []);

  useGameLoops();
  useKeyboardControls();

  // v1.11: sutradara Panduan Fitur (antrean + Mail-First Spotlight) — interval & subscribe, bukan useFrame
  useEffect(() => startFeatureGuideDirector(), []);

  // <html data-modal> saat modal besar terbuka (CSS memindah toast ke tepi atas). Diubah via subscribe, tanpa render ulang.
  useEffect(() => {
    const root = document.documentElement;
    const apply = (open: boolean) => {
      if (open) root.dataset.modal = '1';
      else delete root.dataset.modal;
    };
    const isOpen = (s: ReturnType<typeof useGameStore.getState>) =>
      bigModalOpen(s) || (s.screen === 'PLAYING' && s.tutorial.active && s.tutorial.step === 'FINISH_GUIDE');
    let last = isOpen(useGameStore.getState());
    apply(last);
    root.dataset.screen = useGameStore.getState().screen;
    return useGameStore.subscribe((s) => {
      if (root.dataset.screen !== s.screen) root.dataset.screen = s.screen;
      const open = isOpen(s);
      if (open !== last) {
        last = open;
        apply(open);
      }
    });
  }, []);

  // Audio hanya boleh aktif setelah gesture pengguna (iOS Safari / Chrome Android)
  useEffect(() => {
    const unlock = () => {
      SoundEngine.unlock();
      SoundEngine.startBgm();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Cegah gesture zoom bawaan Safari & simpan saat aplikasi ke latar belakang
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      const st = useGameStore.getState();
      if (st.screen === 'PLAYING') void st.saveNow(true);
    };
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('contextmenu', prevent);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('gesturestart', prevent);
      document.removeEventListener('contextmenu', prevent);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  return (
    <div className="app-root">
      <div className="world-layer">
        <GameWorld />
      </div>
      <AnimatePresence>{screen === 'MAIN_MENU' && <MainMenu key="menu" />}</AnimatePresence>
      {screen === 'PLAYING' && <GameHUD />}
      <FloatingTextLayer />
      {screen === 'PLAYING' && <DistrictGuide />}
      {screen === 'PLAYING' && <TutorialOverlay />}
      {/* v1.18 — Mode Etalase Kios: overlay layar penuh di atas <Canvas> (dunia 3D tetap terpasang) */}
      <KioskCounterModal />
      <PauseModal />
      <SettingsModal />
      <HowToPlayModal />
      <VisitModal />
      <MarketResearchModal />
      <SeedShopModal />
      <UpgradeShopModal />
      <MailModal />
      <QuestModal />
      <BulkClearModal />
      <FastTravelModal />
      <HireWorkerModal />
      <WorkersModal />
      <FeatureGuideModal />
      <DailyRecapModal />
      <LevelUpModal />
      <ToastLayer />
      {screen === 'PLAYING' && <SpotlightOverlay />}
      <div
        className="perf-overlay"
        hidden={!showPerf}
        ref={(el) => {
          perfRuntime.el = el;
        }}
      >
        FPS: — | Calls: — | Tris: — | Clock: —
      </div>
      <RotateHint />
    </div>
  );
}

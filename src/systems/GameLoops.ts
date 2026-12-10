import { useEffect } from 'react';
import { FENCE_LEVELS, SPRINKLER_INTERVAL_MS } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { startWaterHold, stopWaterHold } from './Gestures';
import { workerBrainTick } from './WorkerBrain';
import { SoundEngine } from './SoundEngine';
import { WEATHER_INFO } from './Weather';
import { gridOccupancy } from './GridOccupancy';
import { cameraRuntime, focusOnPlayer, holdRuntime, inputRuntime, playerRuntime, setPlayerPath } from './runtime';

// ============================================================================
// Loop berbasis interval (di luar useFrame) — aman memicu update React.
// ============================================================================
export const useGameLoops = (): void => {
  useEffect(() => {
    let nextWander = 0;
    let tick = 0;
    const fast = window.setInterval(() => {
      const st = useGameStore.getState();
      tick += 1;
      if (st.screen === 'PLAYING') {
        st.refreshInteraction();
        // v1.24: tiap 0,5 dtk — target langkah hitungan bisa terpenuhi tanpa aksi (tanaman matang sendiri, hujan, …)
        if (tick % 5 === 0 && st.tutorial.active && !st.traveling) st.tutorialCheck();
        if (st.tutorial.active && st.tutorial.step === 'MOVE' && playerRuntime.traveled > 2) st.tutorialEvent('moved');
        if (st.tutorial.active && !st.traveling) {
          if (st.tutorial.step === 'GO_TO_MOTORBIKE' && st.location === 'town') st.tutorialEvent('arrived_town');
          if (st.tutorial.step === 'RETURN_HOME_MOTORBIKE' && st.location === 'farm') st.tutorialEvent('returned_home');
        }
        if (st.selectedObstacle !== null) {
          const x = (st.selectedObstacle % 40) + 0.5;
          const z = Math.floor(st.selectedObstacle / 40) + 0.5;
          if (Math.hypot(playerRuntime.pos.x - x, playerRuntime.pos.z - z) > 4.5 && playerRuntime.path.length === 0) {
            useGameStore.setState({ selectedObstacle: null });
          }
        }
      } else {
        if (st.interaction) useGameStore.setState({ interaction: null });
        // Petani berkeliling di diorama Main Menu
        const now = performance.now();
        if (playerRuntime.path.length === 0 && now > nextWander) {
          nextWander = now + 2500 + Math.random() * 3500;
          const b = FENCE_LEVELS[st.menuFarm.fenceLevel].bounds;
          for (let i = 0; i < 12; i++) {
            const tx = b.minX + 1 + Math.floor(Math.random() * (b.maxX - b.minX - 1));
            const tz = b.minZ + 1 + Math.floor(Math.random() * (b.maxZ - b.minZ + 3));
            if (!gridOccupancy.walkable(tx, tz)) continue;
            const path = gridOccupancy.findPath(Math.floor(playerRuntime.pos.x), Math.floor(playerRuntime.pos.z), tx, tz);
            if (path && path.length > 1 && path.length < 26) {
              setPlayerPath(path);
              break;
            }
          }
        }
      }
    }, 100);
    // Objek kebun / air / mode berubah (tanam, siram, panen, bersihkan…) → hitung ulang aksi seketika dari nol
    const unsubscribe = useGameStore.subscribe((s, p) => {
      if (s.screen !== 'PLAYING') return;
      if (
        s.farm.gridObjects !== p.farm.gridObjects ||
        s.visitFarm !== p.visitFarm ||
        s.progress.water !== p.progress.water ||
        s.progress.kioskOpen !== p.progress.kioskOpen ||
        s.npcs !== p.npcs ||
        s.location !== p.location ||
        s.mode !== p.mode
      ) {
        s.refreshInteraction();
      }
    });
    const npcLoop = window.setInterval(() => useGameStore.getState().tickNpcs(), 400);
    let lastClock = performance.now();
    const clock = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1000, now - lastClock);
      lastClock = now;
      useGameStore.getState().clockTick(dt);
    }, 200);
    const sprinkler = window.setInterval(() => useGameStore.getState().sprinklerTick(), SPRINKLER_INTERVAL_MS);
    // Hujan menyiram seluruh kebun (1 dtk) & otak pekerja kebun (250 ms) — di luar useFrame
    const weather = window.setInterval(() => {
      const st = useGameStore.getState();
      st.weatherTick();
      // Suara hujan sintetis mengikuti cuaca (lewat jalur SFX → ikut volume & bisu)
      const paused = st.modals.pause || st.modals.settings;
      SoundEngine.setRain(st.screen === 'PLAYING' && !paused ? WEATHER_INFO[st.progress.weather.current].rainVolume : 0);
    }, 1000);
    const workers = window.setInterval(workerBrainTick, 250);
    return () => {
      window.clearInterval(weather);
      window.clearInterval(workers);
      unsubscribe();
      window.clearInterval(fast);
      window.clearInterval(npcLoop);
      window.clearInterval(sprinkler);
      window.clearInterval(clock);
    };
  }, []);
};

const isTyping = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
};

/** Keyboard untuk pengujian desktop: WASD/Panah, Space/F aksi, C fokus karakter, +/- zoom, Esc jeda (tanpa putar kamera) */
export const useKeyboardControls = (): void => {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const st = useGameStore.getState();
      inputRuntime.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (st.screen !== 'PLAYING' || e.repeat) return;
      const m = st.modals;
      const blocking =
        m.pause || m.settings || m.visit || m.howToPlay || m.newGame || m.seedPicker || m.research || m.seedShop || m.upgradeShop ||
        m.mail || m.quests || m.bulkClear || m.fastTravel || m.hireWorker || m.workers || m.kioskCounter ||
        st.plantGesture !== null || st.recap !== null || st.levelUps.length > 0 || st.traveling;
      switch (e.code) {
        case 'Space':
        case 'KeyF':
        case 'Enter': {
          if (blocking || st.mode === 'decor') break;
          st.refreshInteraction();
          const it = useGameStore.getState().interaction;
          if (it && it.kind === 'water') startWaterHold(it.cell);
          else st.performInteraction();
          break;
        }
        case 'KeyC':
          // fokus kamera kembali ke karakter (pengganti putar kamera Q/E yang dihapus)
          focusOnPlayer();
          break;
        case 'Equal':
        case 'NumpadAdd':
          cameraRuntime.targetZoom = Math.min(90, cameraRuntime.targetZoom * 1.15);
          break;
        case 'Minus':
        case 'NumpadSubtract':
          cameraRuntime.targetZoom = Math.max(20, cameraRuntime.targetZoom / 1.15);
          break;
        case 'Escape':
          if (m.kioskCounter && !m.pause) st.closeKioskCounter();
          else if (m.seedPicker) st.closeModal('seedPicker');
          else if (m.mail) st.closeModal('mail');
          else if (m.quests) st.closeModal('quests');
          else if (m.bulkClear) st.closeModal('bulkClear');
          else if (m.fastTravel) st.closeModal('fastTravel');
          else if (m.hireWorker) st.closeModal('hireWorker');
          else if (m.workers) st.closeModal('workers');
          else if (m.settings) st.closeModal('settings');
          else if (m.visit) st.closeModal('visit');
          else if (m.howToPlay) st.closeModal('howToPlay');
          else if (m.pause) st.closeModal('pause');
          else if (st.mode === 'decor') st.setMode('play');
          else st.openModal('pause');
          break;
        default:
          break;
      }
    };
    const up = (e: KeyboardEvent) => {
      inputRuntime.keys.delete(e.code);
      if ((e.code === 'Space' || e.code === 'KeyF' || e.code === 'Enter') && holdRuntime.active) stopWaterHold();
    };
    const blur = () => inputRuntime.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
};

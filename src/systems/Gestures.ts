import { EXP_REWARD, upgradeValue } from '../data/catalog';
import { bigModalOpen, useGameStore } from '../store/useGameStore';
import { cropProgress } from './CropMath';
import { objectMapOf } from './FarmIndex';
import { holdRuntime, emitParticles, playerRuntime } from './runtime';
import { SoundEngine } from './SoundEngine';

// ============================================================================
// Siram interaktif (tekan & tahan). Loop requestAnimationFrame di luar React
// & di luar useFrame: progres, cincin, partikel, dan suara diperbarui via ref;
// store hanya disentuh sekali saat selesai.
// ============================================================================
let rafId = 0;
let last = 0;
let lastFx = 0;
let lastSfx = 0;
let ringEl: SVGCircleElement | null = null;
const RING_LEN = 2 * Math.PI * 47;

export const registerHoldRing = (el: SVGCircleElement | null): void => {
  ringEl = el;
  paintRing();
};

const paintRing = () => {
  if (ringEl) ringEl.style.strokeDashoffset = String(RING_LEN * (1 - holdRuntime.progress));
};

/** Target siram masih sah? (di kebun sendiri, tanaman ada & belum basah, tombol masih menunjuk petak yang sama) */
const holdStillValid = (): boolean => {
  const st = useGameStore.getState();
  if (st.screen !== 'PLAYING' || st.location !== 'farm' || st.mode !== 'play' || st.traveling || st.sleeping || bigModalOpen(st)) return false;
  const it = st.interaction;
  if (!it || it.kind !== 'water' || it.cell !== holdRuntime.cell || it.scope !== 'farm') return false;
  const obj = objectMapOf(st.farm.gridObjects).get(holdRuntime.cell);
  return !!obj?.crop && !obj.crop.isWatered && cropProgress(obj.crop, Date.now()) < 1 && st.progress.water > 0;
};

const tick = (now: number) => {
  if (!holdRuntime.active) return;
  if (!holdStillValid()) {
    stopWaterHold(true);
    return;
  }
  const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
  last = now;
  const st = useGameStore.getState();
  const holdSec = upgradeValue('waterSpeed', st.progress.upgrades.waterSpeed);
  holdRuntime.progress = Math.min(1, holdRuntime.progress + dt / holdSec);
  paintRing();
  playerRuntime.action = 'water';
  playerRuntime.actionUntil = performance.now() + 160;
  const x = (holdRuntime.cell % 40) + 0.5;
  const z = Math.floor(holdRuntime.cell / 40) + 0.5;
  if (now - lastFx > 90) {
    lastFx = now;
    emitParticles('water', x, 0.75, z, 6, 0.3);
  }
  if (now - lastSfx > 420) {
    lastSfx = now;
    SoundEngine.play('pour');
  }
  if (holdRuntime.progress >= 1) {
    const cell = holdRuntime.cell;
    stopWaterHold(true);
    st.waterCell(cell);
    return;
  }
  rafId = requestAnimationFrame(tick);
};

export const startWaterHold = (cell: number): void => {
  const st = useGameStore.getState();
  const it = st.interaction;
  if (!it || it.kind !== 'water' || it.cell !== cell || it.scope !== 'farm') return;
  if (st.progress.water <= 0) {
    st.pushToast('Ember kosong! Ambil air di Sumur dulu.', 'warning');
    SoundEngine.play('error');
    return;
  }
  if (holdRuntime.active) return;
  holdRuntime.active = true;
  holdRuntime.cell = cell;
  holdRuntime.progress = 0;
  last = performance.now();
  lastFx = 0;
  lastSfx = 0;
  SoundEngine.play('water');
  rafId = requestAnimationFrame(tick);
};

export const stopWaterHold = (completed = false): void => {
  if (!holdRuntime.active) return;
  holdRuntime.active = false;
  cancelAnimationFrame(rafId);
  if (!completed && holdRuntime.progress > 0.05) {
    useGameStore.getState().pushToast('Tahan terus sampai cincinnya penuh, ya!');
  }
  holdRuntime.progress = 0;
  holdRuntime.cell = -1;
  paintRing();
};

// Layar HP terganggu (notifikasi, pindah aplikasi, jari keluar layar) → batalkan tahan-siram seketika
if (typeof window !== 'undefined') {
  const cancel = () => {
    if (holdRuntime.active) stopWaterHold(true);
  };
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') cancel();
  });
}

export const WATER_EXP = EXP_REWARD.water;

// ============================================================================
// v1.23 — SFX Mode Etalase Kios: 100% sintetis (Web Audio API, tanpa file audio).
// Semua suara lewat jalur SFX SoundEngine → mengikuti slider Volume SFX & tombol Bisukan.
//   bag()       kresek plastik saat mengambil Kantong Plastik
//   pop(n)      "pop" lembut, nadanya naik tiap item ke-n yang masuk kantong
//   superItem() denting lonceng halus untuk item ✨ Super
//   serve(c)    ikat plastik + denting koin (+ akor naik saat Combo aktif)
//   vipBell()   bel konter kecil saat pelanggan VIP tiba
// Node dibuat per bunyi & berhenti sendiri (tanpa loop per frame) → aman untuk HP kelas bawah.
// ============================================================================
import { SoundEngine } from '../systems/SoundEngine';

export type KioskSfxName = 'bag' | 'pop' | 'super' | 'serve' | 'serve_combo' | 'vip_bell';

/** catatan 24 bunyi terakhir (dipakai tes otomatis & alat debug; bukan state React) */
export const kioskSfxLog: Array<{ name: KioskSfxName; at: number; arg?: number }> = [];
const log = (name: KioskSfxName, arg?: number) => {
  kioskSfxLog.push({ name, at: Date.now(), arg });
  if (kioskSfxLog.length > 24) kioskSfxLog.shift();
};

const midi = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

type Bus = NonNullable<ReturnType<typeof SoundEngine.sfxBus>>;

const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
};

const tone = (b: Bus, type: OscillatorType, f: number, t: number, peak: number, attack: number, decay: number, fEnd?: number, out: AudioNode = b.out) => {
  const o = b.ctx.createOscillator();
  const g = b.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (fEnd !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + attack + decay);
  env(g, t, peak, attack, decay);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
};

const hiss = (b: Bus, t: number, peak: number, attack: number, decay: number, type: BiquadFilterType, f: number, fEnd?: number, q = 1) => {
  const src = b.ctx.createBufferSource();
  src.buffer = b.noise;
  src.loop = true;
  const flt = b.ctx.createBiquadFilter();
  flt.type = type;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(f, t);
  if (fEnd !== undefined) flt.frequency.exponentialRampToValueAtTime(Math.max(30, fEnd), t + attack + decay);
  const g = b.ctx.createGain();
  env(g, t, peak, attack, decay);
  src.connect(flt);
  flt.connect(g);
  g.connect(b.out);
  src.start(t, Math.random() * 0.6);
  src.stop(t + attack + decay + 0.05);
};

/** jalankan bunyi hanya bila audio siap & tidak dibisukan (log tetap dicatat untuk tes) */
const play = (name: KioskSfxName, arg: number | undefined, fn: (b: Bus, t: number) => void) => {
  log(name, arg);
  if (SoundEngine.sfxSilent()) return;
  const b = SoundEngine.sfxBus();
  if (!b) return;
  try {
    fn(b, b.ctx.currentTime + 0.005);
  } catch {
    // audio gagal → game tetap berjalan tanpa suara
  }
};

export const kioskSfx = {
  /** kresek: 3 gesekan derau bandpass tinggi yang cepat & tidak beraturan */
  bag(): void {
    play('bag', undefined, (b, t) => {
      [0, 0.055, 0.13, 0.19].forEach((d, i) => hiss(b, t + d, i === 2 ? 0.2 : 0.14, 0.004, 0.05 + (i % 2) * 0.03, 'bandpass', 3800 + i * 900, 2400, 1.6));
      hiss(b, t + 0.02, 0.06, 0.01, 0.22, 'highpass', 6000);
    });
  },

  /** pop lembut — nada naik bertahap per item di kantong (item ke-1 … ke-9) */
  pop(index: number): void {
    const step = Math.max(0, Math.min(10, index - 1));
    play('pop', index, (b, t) => {
      const base = midi(72 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][step]);
      tone(b, 'sine', base * 0.82, t, 0.26, 0.003, 0.09, base * 1.18);
      tone(b, 'triangle', base * 2, t + 0.012, 0.05, 0.002, 0.05);
      hiss(b, t, 0.05, 0.002, 0.03, 'bandpass', 1800, undefined, 2);
    });
  },

  /** item ✨ Super: lonceng halus (parsial inharmonik) + kilau */
  superItem(): void {
    play('super', undefined, (b, t) => {
      const f = midi(88);
      tone(b, 'sine', f, t, 0.16, 0.003, 0.9);
      tone(b, 'sine', f * 2.76, t, 0.05, 0.002, 0.45);
      tone(b, 'sine', f * 5.4, t, 0.025, 0.002, 0.25);
      tone(b, 'triangle', midi(95), t + 0.09, 0.07, 0.003, 0.5);
      hiss(b, t + 0.04, 0.04, 0.01, 0.35, 'highpass', 8000);
    });
  },

  /** BUNGKUS: tarikan/ikatan plastik → denting koin; akor naik bila Combo aktif (≥ 2x) */
  serve(combo: number, vip = false): void {
    play(combo >= 2 ? 'serve_combo' : 'serve', combo, (b, t) => {
      // ikat: gesekan plastik turun cepat + "tik" simpul
      hiss(b, t, 0.22, 0.01, 0.16, 'bandpass', 5200, 1500, 1.2);
      hiss(b, t + 0.2, 0.18, 0.004, 0.08, 'bandpass', 3000, 1800, 2);
      tone(b, 'square', 1400, t + 0.24, 0.035, 0.002, 0.03, 900);
      // denting koin (2 koin beradu)
      const c = t + 0.42;
      tone(b, 'sine', midi(96), c, 0.15, 0.002, 0.32);
      tone(b, 'sine', midi(96) * 2.7, c, 0.05, 0.002, 0.16);
      tone(b, 'sine', midi(100), c + 0.07, 0.12, 0.002, 0.36);
      tone(b, 'sine', midi(100) * 2.7, c + 0.07, 0.04, 0.002, 0.18);
      if (combo >= 2 || vip) {
        // akor naik (I – III – V – oktaf), makin tinggi combo makin cerah
        const root = 72 + Math.min(5, Math.max(0, combo - 2));
        [0, 4, 7, 12].forEach((iv, i) => tone(b, 'triangle', midi(root + iv), c + 0.12 + i * 0.075, 0.1, 0.004, 0.42));
      }
    });
  },

  /** bel konter kecil "ting-ting" saat pelanggan VIP tiba */
  vipBell(): void {
    play('vip_bell', undefined, (b, t) => {
      [0, 0.16].forEach((d) => {
        tone(b, 'sine', 2093, t + d, 0.14, 0.002, 0.7);
        tone(b, 'sine', 2093 * 2.4, t + d, 0.04, 0.002, 0.3);
        tone(b, 'sine', 2093 * 0.5, t + d, 0.03, 0.004, 0.5);
      });
    });
  },
};

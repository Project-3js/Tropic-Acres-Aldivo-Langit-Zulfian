// ============================================================================
// SoundEngine — BGM tropis & SFX 100% sintetis via Web Audio API (tanpa file audio)
// ============================================================================

export type SfxName =
  | 'click'
  | 'pop'
  | 'plant'
  | 'water'
  | 'fetch'
  | 'harvest'
  | 'harvest_soft'
  | 'coin'
  | 'break'
  | 'upgrade'
  | 'sleep'
  | 'morning'
  | 'error'
  | 'like'
  | 'door'
  | 'place'
  | 'motor'
  | 'swipe'
  | 'pour'
  | 'levelup'
  | 'shop'
  | 'kiosk'
  // v1.9
  | 'golden'
  | 'fanfare'
  | 'fertilize'
  | 'pet'
  | 'egg';

const midiToFreq = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

// Progresi I – vi – IV – V (C mayor), pentatonik untuk melodi
const CHORDS: number[][] = [
  [60, 64, 67],
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
];
const BASS = [36, 33, 29, 31];
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];

class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private schedulerId: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private melodyIdx = 3;
  private bgmWanted = false;
  private volumes = { bgm: 0.6, sfx: 0.8, muted: false };
  // suara hujan: derau terfilter berulang → mengikuti volume SFX & Mute lewat sfxGain/master
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainLevel = 0;

  /** Wajib dipanggil dari gesture pengguna (iOS Safari / Chrome Android) */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.connect(ctx.destination);
        this.bgmGain = ctx.createGain();
        this.bgmGain.connect(this.master);
        this.sfxGain = ctx.createGain();
        this.sfxGain.connect(this.master);
        const len = ctx.sampleRate;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuffer = buf;
        this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      if (this.rainLevel > 0 && !this.rainSrc) this.setRain(this.rainLevel);
      if (this.bgmWanted && this.schedulerId === null) this.startScheduler();
    } catch {
      // Audio tidak tersedia — game tetap berjalan tanpa suara
    }
  }

  /**
   * v1.23 — jalur SFX untuk modul suara lain (kioskSfx): konteks + gain SFX (mengikuti volume SFX & Bisukan)
   * + buffer derau. null bila audio belum dibuka oleh gesture pengguna / tidak tersedia.
   */
  sfxBus(): { ctx: AudioContext; out: GainNode; noise: AudioBuffer } | null {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return null;
    if (ctx.state === 'suspended') void ctx.resume();
    return { ctx, out: this.sfxGain, noise: this.noiseBuffer };
  }

  /** sedang dibisukan / volume SFX 0 → modul lain bisa melewati penjadwalan node sama sekali */
  sfxSilent(): boolean {
    return this.volumes.muted || this.volumes.sfx <= 0;
  }

  setVolumes(bgm: number, sfx: number, muted: boolean): void {
    this.volumes = { bgm, sfx, muted };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.master || !this.bgmGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.muted ? 0 : 1, t, 0.05);
    this.bgmGain.gain.setTargetAtTime(this.volumes.bgm * 0.32, t, 0.1);
    this.sfxGain.gain.setTargetAtTime(this.volumes.sfx * 0.7, t, 0.03);
  }

  /** Hujan lembut 0..1 (0 = berhenti). Gerimis ±0,35 · hujan ±0,65 · hujan deras 1 */
  setRain(level: number): void {
    this.rainLevel = Math.max(0, Math.min(1, level));
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    if (!this.rainSrc && this.rainLevel > 0) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      src.start();
      this.rainSrc = src;
      this.rainGain = g;
    }
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(this.rainLevel * 0.16, ctx.currentTime, 0.8);
  }

  /** Gemuruh guntur lembut di kejauhan (menyertai kilat saat hujan deras) */
  thunder(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noiseBuffer || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.35;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 2.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + 2.5);
  }

  startBgm(): void {
    this.bgmWanted = true;
    if (this.ctx && this.schedulerId === null) this.startScheduler();
  }

  stopBgm(): void {
    this.bgmWanted = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private startScheduler(): void {
    if (!this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.schedulerId = window.setInterval(() => this.schedule(), 30);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const stepDur = 60 / 96 / 2;
    while (this.nextNoteTime < ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextNoteTime);
      this.nextNoteTime += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(step: number, t: number): void {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = CHORDS[bar];
    // Bass lembut di ketukan 1 & 3
    if (s === 0 || s === 8) this.bass(midiToFreq(BASS[bar]), t);
    if (s === 6 || s === 14) this.bass(midiToFreq(BASS[bar] + 7), t, 0.5);
    // Petikan ukulele off-beat ala reggae pantai
    if (s % 4 === 2) this.strum(chord, t, s === 10 ? 0.75 : 0.55);
    // Shaker
    this.shaker(t, s % 2 === 1 ? 0.55 : 0.25);
    // Melodi marimba generatif
    const density = s % 4 === 0 ? 0.85 : s % 2 === 0 ? 0.5 : 0.18;
    if (Math.random() < density) {
      const move = Math.random() < 0.5 ? -1 : 1;
      const jump = Math.random() < 0.2 ? 2 : 1;
      this.melodyIdx = Math.max(0, Math.min(PENTA.length - 1, this.melodyIdx + move * jump));
      let note = PENTA[this.melodyIdx];
      if (s === 0) {
        const tones = chord.map((c) => c + 12);
        note = tones[Math.floor(Math.random() * tones.length)] + (Math.random() < 0.4 ? 12 : 0);
      }
      this.marimba(midiToFreq(note), t, s % 4 === 0 ? 0.5 : 0.32);
    }
  }

  // --------------------------------------------------------------------------
  // Instrumen dasar
  // --------------------------------------------------------------------------
  private env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(
    out: AudioNode,
    type: OscillatorType,
    freq: number,
    t: number,
    peak: number,
    attack: number,
    decay: number,
    freqEnd?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + attack + decay);
    this.env(g, t, peak, attack, decay);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  private noise(
    out: AudioNode,
    t: number,
    peak: number,
    attack: number,
    decay: number,
    filterType: BiquadFilterType,
    freq: number,
    freqEnd?: number,
    q = 1,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + attack + decay);
    const g = ctx.createGain();
    this.env(g, t, peak, attack, decay);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + attack + decay + 0.05);
  }

  private marimba(freq: number, t: number, vel: number): void {
    if (!this.bgmGain) return;
    this.tone(this.bgmGain, 'sine', freq, t, vel * 0.5, 0.004, 0.55);
    this.tone(this.bgmGain, 'sine', freq * 4.01, t, vel * 0.08, 0.002, 0.12);
  }

  private strum(chord: number[], t: number, vel: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmGain) return;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1900;
    lp.connect(this.bgmGain);
    chord.forEach((n, i) => this.tone(lp, 'triangle', midiToFreq(n), t + i * 0.012, vel * 0.16, 0.004, 0.32));
  }

  private bass(freq: number, t: number, vel = 0.8): void {
    if (!this.bgmGain) return;
    this.tone(this.bgmGain, 'sine', freq, t, vel * 0.42, 0.01, 0.42);
  }

  private shaker(t: number, vel: number): void {
    if (!this.bgmGain) return;
    this.noise(this.bgmGain, t, vel * 0.06, 0.004, 0.05, 'bandpass', 7000, undefined, 1.4);
  }

  // --------------------------------------------------------------------------
  // SFX
  // --------------------------------------------------------------------------
  play(name: SfxName): void {
    const ctx = this.ctx;
    const out = this.sfxGain;
    if (!ctx || !out) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime + 0.005;
    switch (name) {
      case 'click':
        this.tone(out, 'sine', 880, t, 0.25, 0.003, 0.06, 1320);
        break;
      case 'pop':
        this.tone(out, 'sine', 520, t, 0.3, 0.004, 0.09, 980);
        break;
      case 'place':
        this.noise(out, t, 0.25, 0.003, 0.09, 'lowpass', 1200);
        this.tone(out, 'triangle', 330, t, 0.25, 0.004, 0.12, 440);
        break;
      case 'plant':
        this.noise(out, t, 0.4, 0.004, 0.16, 'lowpass', 700, 250);
        this.tone(out, 'sine', 190, t, 0.35, 0.005, 0.18, 90);
        this.tone(out, 'sine', 990, t + 0.12, 0.12, 0.004, 0.12, 1320);
        break;
      case 'water':
        this.noise(out, t, 0.35, 0.03, 0.45, 'bandpass', 2400, 700, 0.9);
        for (let i = 0; i < 5; i++) this.tone(out, 'sine', 1400 + Math.random() * 1200, t + 0.05 + i * 0.07, 0.08, 0.002, 0.07, 700);
        break;
      case 'fetch':
        this.tone(out, 'sine', 260, t, 0.4, 0.005, 0.18, 720);
        this.noise(out, t + 0.08, 0.28, 0.02, 0.35, 'bandpass', 1500, 500, 1.2);
        break;
      case 'harvest':
        this.tone(out, 'sine', 420, t, 0.35, 0.004, 0.08, 760);
        this.tone(out, 'triangle', midiToFreq(79), t + 0.07, 0.22, 0.004, 0.18);
        this.tone(out, 'triangle', midiToFreq(84), t + 0.15, 0.22, 0.004, 0.26);
        break;
      case 'harvest_soft':
        // panen Rina: versi lembut & singkat (tidak mengganggu walau berulang tiap ±2 dtk)
        this.tone(out, 'sine', 480, t, 0.12, 0.004, 0.07, 760);
        this.tone(out, 'triangle', midiToFreq(84), t + 0.06, 0.08, 0.004, 0.16);
        break;
      case 'coin':
        this.tone(out, 'square', midiToFreq(83), t, 0.12, 0.002, 0.07);
        this.tone(out, 'square', midiToFreq(88), t + 0.07, 0.12, 0.002, 0.3);
        this.tone(out, 'sine', midiToFreq(95), t + 0.07, 0.08, 0.002, 0.25);
        break;
      case 'break':
        this.noise(out, t, 0.6, 0.003, 0.32, 'lowpass', 1400, 200);
        this.noise(out, t, 0.25, 0.002, 0.06, 'highpass', 3000);
        this.tone(out, 'sine', 140, t, 0.5, 0.004, 0.3, 45);
        this.noise(out, t + 0.12, 0.2, 0.003, 0.2, 'bandpass', 900, 400, 2);
        break;
      case 'upgrade':
        [0, 0.12, 0.24].forEach((d) => this.noise(out, t + d, 0.35, 0.002, 0.07, 'bandpass', 900, 600, 3));
        [60, 64, 67, 72, 76].forEach((n, i) => this.tone(out, 'triangle', midiToFreq(n + 12), t + 0.32 + i * 0.08, 0.2, 0.004, 0.35));
        break;
      case 'sleep':
        [88, 84, 81, 76, 72].forEach((n, i) => this.tone(out, 'sine', midiToFreq(n), t + i * 0.32, 0.18, 0.02, 0.9));
        this.noise(out, t, 0.12, 0.6, 1.4, 'lowpass', 600, 200);
        break;
      case 'morning':
        [67, 72, 76, 79, 84].forEach((n, i) => this.tone(out, 'triangle', midiToFreq(n), t + i * 0.09, 0.18, 0.004, 0.4));
        break;
      case 'error':
        this.tone(out, 'square', 220, t, 0.09, 0.004, 0.09);
        this.tone(out, 'square', 180, t + 0.11, 0.09, 0.004, 0.12);
        break;
      case 'like':
        this.tone(out, 'sine', 660, t, 0.3, 0.004, 0.12, 990);
        this.tone(out, 'sine', 990, t + 0.1, 0.25, 0.004, 0.25, 1320);
        break;
      case 'door':
        this.noise(out, t, 0.3, 0.004, 0.12, 'bandpass', 500, 300, 2);
        this.tone(out, 'triangle', 300, t + 0.02, 0.15, 0.01, 0.2, 240);
        break;
      case 'motor': {
        const ctx2 = ctx;
        const o = ctx2.createOscillator();
        const f = ctx2.createBiquadFilter();
        const g = ctx2.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(55, t);
        o.frequency.exponentialRampToValueAtTime(95, t + 0.25);
        o.frequency.exponentialRampToValueAtTime(70, t + 0.4);
        o.frequency.exponentialRampToValueAtTime(150, t + 1.3);
        f.type = 'lowpass';
        f.frequency.value = 650;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.32, t + 0.08);
        g.gain.setValueAtTime(0.32, t + 1.0);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
        o.connect(f);
        f.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + 1.55);
        this.noise(out, t, 0.14, 0.05, 1.3, 'lowpass', 300, 500);
        this.tone(out, 'square', 880, t, 0.05, 0.004, 0.06);
        this.tone(out, 'square', 880, t + 0.1, 0.05, 0.004, 0.06);
        break;
      }
      case 'swipe':
        this.noise(out, t, 0.22, 0.01, 0.12, 'bandpass', 900, 1600, 1.4);
        break;
      case 'pour':
        this.noise(out, t, 0.18, 0.03, 0.28, 'bandpass', 2100, 1300, 1.1);
        this.tone(out, 'sine', 1500 + Math.random() * 900, t + 0.05, 0.05, 0.002, 0.06, 900);
        break;
      case 'levelup':
        [60, 64, 67, 72].forEach((n, i) => this.tone(out, 'triangle', midiToFreq(n + 12), t + i * 0.1, 0.2, 0.004, 0.25));
        [72, 76, 79, 84].forEach((n) => this.tone(out, 'triangle', midiToFreq(n), t + 0.45, 0.13, 0.01, 0.9));
        this.noise(out, t + 0.45, 0.06, 0.01, 0.5, 'highpass', 5000);
        break;
      case 'shop':
        this.tone(out, 'sine', 1568, t, 0.2, 0.002, 0.35);
        this.tone(out, 'sine', 2093, t + 0.09, 0.18, 0.002, 0.5);
        break;
      case 'kiosk':
        this.noise(out, t, 0.3, 0.003, 0.07, 'bandpass', 700, 500, 3);
        this.tone(out, 'triangle', midiToFreq(79), t + 0.06, 0.18, 0.004, 0.3);
        this.tone(out, 'triangle', midiToFreq(84), t + 0.16, 0.18, 0.004, 0.35);
        break;
      // ---------------- v1.9
      case 'golden':
        // panen emas: denting kristal naik + kilau
        [76, 79, 83, 88, 91].forEach((n, i) => this.tone(out, 'sine', midiToFreq(n + 12), t + i * 0.06, 0.16, 0.002, 0.4));
        this.tone(out, 'triangle', midiToFreq(84), t, 0.2, 0.004, 0.5);
        this.noise(out, t + 0.1, 0.07, 0.01, 0.6, 'highpass', 6500);
        break;
      case 'fanfare':
        // pelanggan VIP / Hari Pasar Raya: fanfare kecil terompet
        [67, 72, 76].forEach((n, i) => this.tone(out, 'square', midiToFreq(n), t + i * 0.09, 0.08, 0.004, 0.12));
        [72, 76, 79, 84].forEach((n) => this.tone(out, 'sawtooth', midiToFreq(n), t + 0.3, 0.035, 0.01, 0.55));
        this.tone(out, 'square', midiToFreq(95), t + 0.3, 0.06, 0.002, 0.4);
        this.noise(out, t + 0.3, 0.08, 0.01, 0.4, 'highpass', 5000);
        break;
      case 'fertilize':
        this.noise(out, t, 0.32, 0.01, 0.28, 'bandpass', 1800, 900, 0.8);
        this.tone(out, 'sine', midiToFreq(81), t + 0.12, 0.12, 0.004, 0.2, midiToFreq(88));
        break;
      case 'pet':
        // elus hewan: "purr" lembut + dua nada ceria
        this.tone(out, 'sine', 140, t, 0.18, 0.02, 0.32, 120);
        this.tone(out, 'triangle', midiToFreq(79), t + 0.08, 0.18, 0.004, 0.16);
        this.tone(out, 'triangle', midiToFreq(86), t + 0.2, 0.18, 0.004, 0.24);
        break;
      case 'egg':
        this.tone(out, 'sine', 700, t, 0.22, 0.003, 0.06, 1100);
        this.tone(out, 'sine', 900, t + 0.09, 0.2, 0.003, 0.08, 1400);
        this.tone(out, 'triangle', midiToFreq(84), t + 0.18, 0.15, 0.004, 0.22);
        break;
      default:
        break;
    }
  }
}

export const SoundEngine = new SoundEngineImpl();

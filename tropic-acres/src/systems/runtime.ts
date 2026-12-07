import * as THREE from 'three';

// ============================================================================
// State transien per-frame (BUKAN state React). Dibaca & ditulis di useFrame
// tanpa memicu re-render, sesuai invariant performa.
// ============================================================================

export interface PathPoint {
  x: number;
  z: number;
}

export type ActionAnim = 'none' | 'water' | 'plant' | 'harvest' | 'chop' | 'serve' | 'fetch';

export const playerRuntime = {
  pos: new THREE.Vector3(19.5, 0, 29.5),
  facing: 0,
  speed: 0,
  path: [] as PathPoint[],
  traveled: 0,
  insideHouse: false,
  action: 'none' as ActionAnim,
  actionUntil: 0,
  frozenUntil: 0,
  /** v1.9 — buff langkah +10% dari mengelus hewan peliharaan (performance.now) */
  buffUntil: 0,
};

export const inputRuntime = {
  joyX: 0,
  joyY: 0,
  keys: new Set<string>(),
};

/** Sudut isometrik TERKUNCI saat bermain (jalan utama kiri-atas → kanan-bawah, rumah di atas, kios di depan) */
export const CAMERA_AZIMUTH = Math.PI / 4;

export const cameraRuntime = {
  /** sudut aktual (hanya berputar di diorama Main Menu; saat bermain selalu kembali ke CAMERA_AZIMUTH) */
  azimuth: CAMERA_AZIMUTH,
  targetZoom: 44,
  /** titik fokus saat free-look (geser layar) & mode Dekor */
  pan: new THREE.Vector3(20, 0, 27),
  /** true = pemain sedang melihat-lihat (drag); kamera diam sampai karakter bergerak lagi */
  freeLook: false,
  shake: 0,
  /** lompat langsung ke pemain (pindah peta di balik layar loading / tombol Fokus) */
  snap: false,
};

/** Tombol 🎯 Fokus: kembali ke karakter seketika */
export const focusOnPlayer = (): void => {
  cameraRuntime.freeLook = false;
  cameraRuntime.snap = true;
};

export const envRuntime = {
  timeOfDay: 0.25,
  /** jam kontinu dalam menit (360 = 06:00) */
  clock: 360,
  sleep: { active: false, start: 0, from: 0.25, to: 0.97, duration: 2000 },
};

export const decorRuntime = {
  hoverX: -1,
  hoverZ: -1,
};

export const startSkyTransition = (to: number, duration: number): void => {
  envRuntime.sleep = { active: true, start: performance.now(), from: envRuntime.timeOfDay, to, duration };
};

export const setPlayerPath = (path: PathPoint[]): void => {
  playerRuntime.path = path;
};

export const teleportPlayer = (x: number, z: number): void => {
  playerRuntime.pos.set(x, 0, z);
  playerRuntime.path = [];
};

export const playActionAnim = (a: ActionAnim, ms = 650): void => {
  playerRuntime.action = a;
  playerRuntime.actionUntil = performance.now() + ms;
};

// ---------------------------------------------------------------------------
// Bus partikel: antrian emisi dibaca ParticleSystem di useFrame
// ---------------------------------------------------------------------------
export type ParticleKind = 'water' | 'dirt' | 'leaf' | 'coin' | 'sparkle' | 'debris' | 'heart' | 'dust' | 'wood' | 'gold' | 'fert';

export interface ParticleEmit {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  count: number;
  spread: number;
}

export const particleQueue: ParticleEmit[] = [];

/** Progres tahan-siram (dibaca SoilLayer untuk menggelapkan tanah secara halus) */
export const holdRuntime = { active: false, cell: -1, progress: 0 };

export const emitParticles = (kind: ParticleKind, x: number, y: number, z: number, count = 12, spread = 0.4): void => {
  if (particleQueue.length > 40) return;
  particleQueue.push({ kind, x, y, z, count, spread });
};

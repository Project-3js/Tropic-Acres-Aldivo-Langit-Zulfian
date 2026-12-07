import type { CropId, WeatherType, WorkerRole } from '../types/game';

// ============================================================================
// Status gerak pekerja kebun (Budi, Siti, Joko, Rina) di module scope.
// - "Otak" pekerja (WorkerBrain, interval 250 ms) memilih target & memanggil aksi store.
// - Komponen 3D (FarmWorkers) menggerakkan mesh lewat ref di frame task DAN menjalankan
//   semua timer pekerja sebagai AKUMULATOR DETIK berbasis delta (tick(dt)).
//   Tidak ada timestamp absolut (Date.now / jam in-game) → pergantian hari, reset jam 06:00,
//   tidur, atau perubahan jam perangkat tidak pernah membuat pekerja menunggu selamanya.
// Tidak ada setState di dalam useFrame.
// ============================================================================
export type WorkerActivity = 'idle' | 'walk' | 'work' | 'rest' | 'shelter' | 'patrol';
export type WorkerIcon = 'none' | 'zzz' | 'seed' | 'full' | 'rain' | 'storm' | 'moon' | 'stock' | 'pause' | 'tutorial' | 'basket' | 'ripe';

export interface WorkerRt {
  x: number;
  z: number;
  facing: number;
  /** sisa titik jalur (pusat sel) */
  path: Array<{ x: number; z: number }>;
  /** jalur selesai ditempuh (ditandai oleh frame task, dibaca otak) */
  arrived: boolean;
  activity: WorkerActivity;
  targetCell: number;
  cropId: CropId | null;
  /** detik sampai keputusan berikutnya boleh diambil (berkurang tiap frame) */
  cooldown: number;
  /** detik sisa pekerjaan di petak (menanam / menyiram) */
  workLeft: number;
  /** detik sisa animasi kerja (membungkuk, partikel) */
  animLeft: number;
  /** detik sejak aksi terakhir berhasil */
  sinceAct: number;
  status: string;
  icon: WorkerIcon;
  /** arah hadap saat diam (NaN = pertahankan) — ditulis otak, dibaca frame task */
  idleFacing: number;
  placed: boolean;
  /** v1.8 — pengali kecepatan latihan (1 · 1,35 · 1,75): gerak & semua timer aksi */
  speed: number;
}

const make = (): WorkerRt => ({
  x: 0,
  z: 0,
  facing: 0,
  path: [],
  arrived: true,
  activity: 'idle',
  targetCell: -1,
  cropId: null,
  cooldown: 0,
  workLeft: 0,
  animLeft: 0,
  sinceAct: 99,
  status: '⏳ Bersiap bekerja',
  icon: 'none',
  idleFacing: Number.NaN,
  placed: false,
  speed: 1,
});

const roles: WorkerRole[] = ['planter', 'waterer', 'seller', 'harvester'];

export const workerRuntime = {
  planter: make(),
  waterer: make(),
  seller: make(),
  harvester: make(),
  /** hari ketika PEMAIN menutup kios sendiri → Joko menghormatinya sampai esok pagi */
  sellerHoldDay: -1,
  /** deteksi perubahan (hari / cuaca / peta) → target sementara di-reset */
  lastDay: -1,
  lastWeather: 'cerah' as WeatherType,
  lastLocation: 'farm' as string,
  reset(): void {
    roles.forEach((r) => Object.assign(this[r], make()));
    this.sellerHoldDay = -1;
    this.lastDay = -1;
  },
  /** Lupakan target & timer sementara (posisi tetap) → pekerja langsung memindai ulang pekerjaan */
  resetTargets(): void {
    roles.forEach((r) => {
      const w = this[r];
      w.path = [];
      w.arrived = true;
      w.activity = 'idle';
      w.targetCell = -1;
      w.cropId = null;
      w.cooldown = 0;
      w.workLeft = 0;
      w.animLeft = 0;
      w.idleFacing = Number.NaN;
    });
  },
  /**
   * Akumulator waktu — dipanggil tiap frame dengan delta (dtk, sudah di-clamp).
   * Latihan kecepatan cukup mempercepat jam kerja pekerja itu: semua jeda & durasi aksi ×speed.
   */
  tick(dt: number): void {
    roles.forEach((r) => {
      const w = this[r];
      const d = dt * w.speed;
      if (w.cooldown > 0) w.cooldown = Math.max(0, w.cooldown - d);
      if (w.workLeft > 0) w.workLeft = Math.max(0, w.workLeft - d);
      if (w.animLeft > 0) w.animLeft = Math.max(0, w.animLeft - d);
      if (w.sinceAct < 99) w.sinceAct += dt;
    });
  },
  place(role: WorkerRole, x: number, z: number): void {
    const w = this[role];
    w.x = x;
    w.z = z;
    w.path = [];
    w.arrived = true;
    w.activity = 'idle';
    w.targetCell = -1;
    w.cooldown = 0;
    w.workLeft = 0;
    w.placed = true;
    w.facing = Math.PI * 0.15;
    w.idleFacing = Number.NaN;
  },
};

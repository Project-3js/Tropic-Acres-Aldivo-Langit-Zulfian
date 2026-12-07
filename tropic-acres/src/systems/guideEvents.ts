// ============================================================================
// v1.12 — Bus peristiwa Panduan Fitur (tanpa dependensi → store bisa memanggilnya tanpa impor melingkar).
// Store memancarkan momen "live" TEPAT di titik kejadian (Panen Emas, VIP tiba di antrean, pagar diperluas,
// adopsi hewan, kandang terpasang, beli pupuk); sutradara FeatureGuides langsung memasukkannya ke antrean
// prioritas & mencoba menampilkannya saat itu juga — tidak menunggu interval berikutnya atau ganti hari.
// ============================================================================
type Listener = (id: string) => void;
const listeners = new Set<Listener>();

export const onGuideEvent = (fn: Listener): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** dipanggil dari store; aman dipanggil di dalam aksi (eksekusi ditunda ke microtask agar state sudah tersimpan) */
export const emitGuideEvent = (id: string): void => {
  if (listeners.size === 0) return;
  queueMicrotask(() => listeners.forEach((fn) => fn(id)));
};

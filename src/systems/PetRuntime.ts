// ============================================================================
// v1.9 — posisi hewan peliharaan di module scope (ditulis frame task FarmPet, dibaca Interactions).
// Tanpa setState di useFrame.
// ============================================================================
export const petRuntime = {
  x: 18.5,
  z: 29.5,
  facing: 0,
  /** sedang tampil di kebun sendiri (bukan saat di kota/distrik/berkunjung) */
  active: false,
  sitting: false,
  /** detik sejak pemain terakhir bergerak */
  idle: 0,
  placed: false,
  /** waktu (performance.now) animasi senang saat dielus berakhir */
  happyUntil: 0,
  /** v1.10: hewan milik kebun teman sedang tampil di teras (saat berkunjung online) */
  guestVisible: false,
};

// Statistik render ringan: ditulis langsung ke DOM via ref (tanpa React re-render)
export const perfRuntime = {
  el: null as HTMLElement | null,
  fps: 0,
  calls: 0,
  triangles: 0,
  /** skala resolusi adaptif (1 = penuh) */
  scale: 1,
  gpu: '',
  software: false,
  gl: null as unknown,
  scene: null as unknown,
};

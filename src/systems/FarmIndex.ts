import { cellIndex } from '../data/catalog';
import type { CellRect } from '../data/catalog';
import type { GridObject } from '../types/game';

// Indeks sel → objek (cache per array immutable gridObjects)
const cache = new WeakMap<GridObject[], Map<number, GridObject>>();

export const objectMapOf = (objects: GridObject[]): Map<number, GridObject> => {
  const hit = cache.get(objects);
  if (hit) return hit;
  const m = new Map<number, GridObject>();
  for (const o of objects) m.set(cellIndex(o.x, o.z), o);
  cache.set(objects, m);
  return m;
};

/** Jarak titik dunia ke persegi sel (inklusif) dalam unit dunia */
export const rectDistance = (r: CellRect, px: number, pz: number): number => {
  const dx = Math.max(r.minX - px, 0, px - (r.maxX + 1));
  const dz = Math.max(r.minZ - pz, 0, pz - (r.maxZ + 1));
  return Math.hypot(dx, dz);
};

import { FENCE_LEVELS, OBSTACLES, cellIndex, cellX, cellZ, isInsideFence } from '../data/catalog';
import type { FarmData, ObstacleKind } from '../types/game';
import { getActiveObstacles } from './Wilderness';

// ============================================================================
// Pembersihan lahan massal — paket borongan dengan diskon, dihitung real-time
// dari rintangan yang tersisa di DALAM pagar saat ini.
// ============================================================================
export type ClearOptionId = 'single' | 'area' | 'row1' | 'row2' | 'all';

export interface ClearOption {
  id: ClearOptionId;
  title: string;
  hint: string;
  /** 0..1 */
  discount: number;
  cells: number[];
  counts: { tree: number; rock: number; bush: number };
  base: number;
  price: number;
}

const DISCOUNT: Record<ClearOptionId, number> = { single: 0, area: 0.15, row1: 0.25, row2: 0.3, all: 0.35 };

const kindGroup = (k: ObstacleKind): 'tree' | 'rock' | 'bush' => (k === 'rock' ? 'rock' : k === 'bush' ? 'bush' : 'tree');

export const describeCounts = (c: ClearOption['counts']): string => {
  const parts: string[] = [];
  if (c.tree > 0) parts.push(`${c.tree} pohon`);
  if (c.rock > 0) parts.push(`${c.rock} batu`);
  if (c.bush > 0) parts.push(`${c.bush} semak`);
  if (parts.length === 0) return 'Tidak ada rintangan';
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} & ${parts[parts.length - 1]}`;
};

/** Rintangan aktif yang berada di dalam pagar saat ini */
export const obstaclesInsideFence = (farm: FarmData): Map<number, ObstacleKind> => {
  const bounds = FENCE_LEVELS[farm.fenceLevel].bounds;
  const out = new Map<number, ObstacleKind>();
  getActiveObstacles(farm.wilderness).forEach((kind, idx) => {
    if (isInsideFence(bounds, cellX(idx), cellZ(idx))) out.set(idx, kind);
  });
  return out;
};

export const computeClearOptions = (farm: FarmData, anchorCell: number, px: number, pz: number): ClearOption[] => {
  const inside = obstaclesInsideFence(farm);
  const make = (id: ClearOptionId, title: string, hint: string, cells: number[]): ClearOption => {
    const counts = { tree: 0, rock: 0, bush: 0 };
    let base = 0;
    for (const c of cells) {
      const k = inside.get(c);
      if (!k) continue;
      counts[kindGroup(k)] += 1;
      base += OBSTACLES[k].clearCost;
    }
    return { id, title, hint, discount: DISCOUNT[id], cells, counts, base, price: Math.round(base * (1 - DISCOUNT[id])) };
  };

  // 1 objek terdekat: rintangan yang dituju, atau yang paling dekat dengan petani
  let anchor = inside.has(anchorCell) ? anchorCell : -1;
  if (anchor < 0) {
    let best = Infinity;
    inside.forEach((_k, idx) => {
      const d = Math.hypot(cellX(idx) + 0.5 - px, cellZ(idx) + 0.5 - pz);
      if (d < best) {
        best = d;
        anchor = idx;
      }
    });
  }
  const single = anchor >= 0 ? [anchor] : [];

  // area 3×3 di sekitar petani (+ rintangan yang dituju bila berada tepat di tepinya)
  const cx = Math.floor(px);
  const cz = Math.floor(pz);
  const area: number[] = [];
  for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) if (inside.has(cellIndex(x, z))) area.push(cellIndex(x, z));
  if (anchor >= 0 && !area.includes(anchor) && Math.abs(cellX(anchor) - cx) <= 2 && Math.abs(cellZ(anchor) - cz) <= 2) area.push(anchor);

  // baris = satu nilai z di dalam pagar
  const rows = new Map<number, number[]>();
  inside.forEach((_k, idx) => {
    const z = cellZ(idx);
    const list = rows.get(z) ?? [];
    list.push(idx);
    rows.set(z, list);
  });
  const rowZ = anchor >= 0 ? cellZ(anchor) : -1;
  const row1 = rowZ >= 0 ? rows.get(rowZ) ?? [] : [];
  let otherZ = -1;
  let bestScore = Infinity;
  rows.forEach((list, z) => {
    if (z === rowZ || list.length === 0) return;
    const score = Math.abs(z - rowZ) * 10 - list.length * 0.01;
    if (score < bestScore) {
      bestScore = score;
      otherZ = z;
    }
  });
  const row2 = otherZ >= 0 ? [...row1, ...(rows.get(otherZ) ?? [])] : row1;
  const all = [...inside.keys()];

  return [
    make('single', '1 Objek Terdekat', 'Harga satuan normal — sisakan pohon lain untuk hiasan.', single),
    make('area', 'Area 3×3 Sekitarmu', 'Semua rintangan di sekeliling petani.', area),
    make('row1', '1 Baris Penuh', 'Satu baris rintangan terdekat di dalam pagar.', row1),
    make('row2', '2 Baris Penuh', 'Dua baris rintangan sekaligus.', row2),
    make('all', 'Semua di Dalam Pagar', 'Lahan di dalam pagar langsung bersih total.', all),
  ];
};

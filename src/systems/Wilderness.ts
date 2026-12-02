import { FENCE_LEVELS, GRID_SIZE, cellIndex, isFenceLineCell, isInsideFence } from '../data/catalog';
import type { FarmData, FenceLevel, ObstacleKind, WildernessData } from '../types/game';

// ============================================================================
// Hutan liar deterministik: seluruh area x 1..38, z 1..32 di luar pagar Level 1
// dipenuhi pohon/batu/semak. Disimpan hanya sebagai seed + daftar sel yang dibersihkan.
// ============================================================================

export const hash3 = (x: number, z: number, seed: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

const smooth = (t: number): number => t * t * (3 - 2 * t);

const valueNoise = (x: number, z: number, seed: number): number => {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fz = smooth(z - z0);
  const a = hash3(x0, z0, seed);
  const b = hash3(x0 + 1, z0, seed);
  const c = hash3(x0, z0 + 1, seed);
  const d = hash3(x0 + 1, z0 + 1, seed);
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
};

const LEVELS: FenceLevel[] = [1, 2, 3, 4];
const onAnyFenceLine = (x: number, z: number): boolean =>
  LEVELS.some((l) => isFenceLineCell(FENCE_LEVELS[l].bounds, x, z));

const fieldCache = new Map<number, Map<number, ObstacleKind>>();

export const generateObstacleField = (seed: number): Map<number, ObstacleKind> => {
  const cached = fieldCache.get(seed);
  if (cached) return cached;
  const l1 = FENCE_LEVELS[1].bounds;
  const field = new Map<number, ObstacleKind>();
  for (let z = 1; z <= 32; z++) {
    for (let x = 1; x <= GRID_SIZE - 2; x++) {
      const inL1 = x >= l1.minX && x <= l1.maxX && z >= l1.minZ && z <= l1.maxZ;
      if (inL1 || onAnyFenceLine(x, z)) continue;
      const density = 0.46 + 0.42 * valueNoise(x / 5.5, z / 5.5, seed);
      if (hash3(x, z, seed) > density) continue;
      const r = hash3(x, z, seed + 7);
      const depth = z / 32; // belakang = lebih banyak pohon besar
      let kind: ObstacleKind;
      if (r < 0.16 + (1 - depth) * 0.08) kind = 'tree_a';
      else if (r < 0.3 + (1 - depth) * 0.1) kind = 'tree_b';
      else if (r < 0.44 + (1 - depth) * 0.08) kind = 'tree_c';
      else if (r < 0.7) kind = 'rock';
      else kind = 'bush';
      field.set(cellIndex(x, z), kind);
    }
  }
  fieldCache.set(seed, field);
  return field;
};

const activeCache = new WeakMap<WildernessData, Map<number, ObstacleKind>>();

/** Rintangan yang masih aktif (seed dikurangi sel yang sudah dibersihkan) */
export const getActiveObstacles = (w: WildernessData): Map<number, ObstacleKind> => {
  const cached = activeCache.get(w);
  if (cached) return cached;
  const base = generateObstacleField(w.seed);
  const result = new Map(base);
  for (const c of w.clearedCells) result.delete(c);
  activeCache.set(w, result);
  return result;
};

/** Untuk kebun komunitas yang sudah rapi: bersihkan semua rintangan di dalam pagar */
export const clearInteriorObstacles = (farm: FarmData): FarmData => {
  const bounds = FENCE_LEVELS[farm.fenceLevel].bounds;
  const base = generateObstacleField(farm.wilderness.seed);
  const cleared: number[] = [];
  base.forEach((_k, idx) => {
    const x = idx % GRID_SIZE;
    const z = Math.floor(idx / GRID_SIZE);
    if (isInsideFence(bounds, x, z)) cleared.push(idx);
  });
  return { ...farm, wilderness: { seed: farm.wilderness.seed, clearedCells: cleared } };
};

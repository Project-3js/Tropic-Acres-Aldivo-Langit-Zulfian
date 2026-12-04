import {
  DECOR_ITEMS,
  EXPAND_SIGN_CELL,
  FENCE_LEVELS,
  FIXED_LANTERN_CELLS,
  FRONT_FENCE_Z,
  GATE_XS,
  GRID_SIZE,
  HOUSE_DOOR_CELLS,
  HOUSE_RECT,
  KIOSK_RECT,
  BED_CELLS,
  FARM_MOTOR_CELLS,
  RESEARCH_BOARD_CELL,
  TABLE_CELL,
  TOWN_BLOCKED_CELLS,
  TOWN_WALK,
  DISTRICT_BLOCKED_RECTS,
  DISTRICT_WALK,
  WELL_RECT,
  COOP_RECT,
  cellIndex,
  inMap,
  rectContains,
} from '../data/catalog';
import type { FenceBounds, FenceLevel, GridObject, ObstacleKind } from '../types/game';
import type { PathPoint } from './runtime';

// ============================================================================
// Matriks collision O(1) tanpa physics engine.
//   0 = walkable, 1 = blocked, 2 = trigger pintu rumah,
//   3 = trigger zona kios, 4 = trigger papan perluas
// Dinding rumah dimodelkan sebagai "edge" yang diblokir agar interior bisa dimasuki.
// ============================================================================
export const CELL_WALKABLE = 0;
export const CELL_BLOCKED = 1;
export const CELL_DOOR = 2;
export const CELL_KIOSK = 3;
export const CELL_EXPAND = 4;

export interface GridBuildInput {
  fenceLevel: FenceLevel;
  obstacles: Map<number, ObstacleKind>;
  objects: GridObject[];
  /** v1.9: Kandang Ayam sudah dibangun (area COOP_RECT diblokir) */
  coop?: boolean;
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

class MinHeap {
  private items: number[] = [];
  private scores: number[] = [];
  get size(): number {
    return this.items.length;
  }
  clear(): void {
    this.items.length = 0;
    this.scores.length = 0;
  }
  push(item: number, score: number): void {
    this.items.push(item);
    this.scores.push(score);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.items[0];
    const lastItem = this.items.pop() as number;
    const lastScore = this.scores.pop() as number;
    if (this.items.length > 0) {
      this.items[0] = lastItem;
      this.scores[0] = lastScore;
      let i = 0;
      const n = this.items.length;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < n && this.scores[l] < this.scores[m]) m = l;
        if (r < n && this.scores[r] < this.scores[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    const ti = this.items[a];
    this.items[a] = this.items[b];
    this.items[b] = ti;
    const ts = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = ts;
  }
}

export class GridOccupancy {
  readonly data = new Uint8Array(GRID_SIZE * GRID_SIZE);
  bounds: FenceBounds = FENCE_LEVELS[1].bounds;
  version = 0;
  mode: 'farm' | 'town' | 'district' = 'farm';

  private readonly gScore = new Float32Array(GRID_SIZE * GRID_SIZE);
  private readonly cameFrom = new Int32Array(GRID_SIZE * GRID_SIZE);
  private readonly closed = new Uint8Array(GRID_SIZE * GRID_SIZE);
  private readonly heap = new MinHeap();

  rebuild(input: GridBuildInput): void {
    const d = this.data;
    d.fill(CELL_BLOCKED);
    this.mode = 'farm';
    const b = FENCE_LEVELS[input.fenceLevel].bounds;
    this.bounds = b;
    const set = (x: number, z: number, v: number) => {
      if (inMap(x, z)) d[cellIndex(x, z)] = v;
    };

    // Bagian dalam pagar
    for (let z = b.minZ + 1; z <= b.maxZ - 1; z++) for (let x = b.minX + 1; x <= b.maxX - 1; x++) set(x, z, CELL_WALKABLE);
    // Gerbang depan terbuka 2 petak
    GATE_XS.forEach((x) => set(x, FRONT_FENCE_Z, CELL_WALKABLE));
    // Zona luar pagar: jalan utama & area kios
    for (let z = 34; z <= 38; z++) for (let x = 0; x < GRID_SIZE; x++) set(x, z, CELL_WALKABLE);

    // Kios pasar
    for (let x = KIOSK_RECT.minX; x <= KIOSK_RECT.maxX; x++)
      for (let z = KIOSK_RECT.minZ; z <= KIOSK_RECT.maxZ; z++) set(x, z, CELL_BLOCKED);
    const kioskTriggers: Array<[number, number]> = [
      [21, 34],
      [21, 35],
      [25, 35],
      [22, 36],
      [23, 36],
      [24, 36],
    ];
    kioskTriggers.forEach(([x, z]) => {
      if (d[cellIndex(x, z)] === CELL_WALKABLE) set(x, z, CELL_KIOSK);
    });

    // Rumah: interior bisa dimasuki, perabot diblokir, pintu = trigger
    BED_CELLS.forEach(([x, z]) => set(x, z, CELL_BLOCKED));
    set(TABLE_CELL[0], TABLE_CELL[1], CELL_BLOCKED);
    HOUSE_DOOR_CELLS.forEach(([x, z]) => set(x, z, CELL_DOOR));

    // Sumur & kolam
    for (let x = WELL_RECT.minX; x <= WELL_RECT.maxX; x++)
      for (let z = WELL_RECT.minZ; z <= WELL_RECT.maxZ; z++) set(x, z, CELL_BLOCKED);

    // Kandang Ayam (v1.9)
    if (input.coop)
      for (let x = COOP_RECT.minX; x <= COOP_RECT.maxX; x++)
        for (let z = COOP_RECT.minZ; z <= COOP_RECT.maxZ; z++) set(x, z, CELL_BLOCKED);

    // Lentera gerbang & papan perluas lahan
    FIXED_LANTERN_CELLS.forEach(([x, z]) => set(x, z, CELL_BLOCKED));
    const [sx, sz] = EXPAND_SIGN_CELL;
    set(sx, sz, CELL_BLOCKED);
    const signTriggers: Array<[number, number]> = [
      [sx - 1, sz],
      [sx, sz - 1],
      [sx + 1, sz - 1],
      [sx - 1, sz - 1],
    ];
    signTriggers.forEach(([x, z]) => {
      if (inMap(x, z) && d[cellIndex(x, z)] === CELL_WALKABLE) set(x, z, CELL_EXPAND);
    });

    // Motor terparkir & papan riset pasar
    FARM_MOTOR_CELLS.forEach(([x, z]) => set(x, z, CELL_BLOCKED));
    set(RESEARCH_BOARD_CELL[0], RESEARCH_BOARD_CELL[1], CELL_BLOCKED);

    // Rintangan hutan liar
    input.obstacles.forEach((_kind, idx) => {
      d[idx] = CELL_BLOCKED;
    });

    // Dekorasi yang menghalangi
    for (const o of input.objects) {
      if (DECOR_ITEMS[o.type].blocksMovement) set(o.x, o.z, CELL_BLOCKED);
    }

    this.version += 1;
  }

  /** Distrik Pasar Kota: trotoar, jalan, dan plaza bisa dilalui; toko & properti menghalangi */
  rebuildTown(): void {
    const d = this.data;
    d.fill(CELL_BLOCKED);
    this.mode = 'town';
    for (let z = TOWN_WALK.minZ; z <= TOWN_WALK.maxZ; z++)
      for (let x = TOWN_WALK.minX; x <= TOWN_WALK.maxX; x++) d[cellIndex(x, z)] = CELL_WALKABLE;
    TOWN_BLOCKED_CELLS.forEach(([x, z]) => {
      d[cellIndex(x, z)] = CELL_BLOCKED;
    });
    this.version += 1;
  }

  /** Distrik Pertanian Pak Tani: halaman balai, tanpa dinding rumah */
  rebuildDistrict(): void {
    const d = this.data;
    d.fill(CELL_BLOCKED);
    this.mode = 'district';
    for (let z = DISTRICT_WALK.minZ; z <= DISTRICT_WALK.maxZ; z++)
      for (let x = DISTRICT_WALK.minX; x <= DISTRICT_WALK.maxX; x++) d[cellIndex(x, z)] = CELL_WALKABLE;
    DISTRICT_BLOCKED_RECTS.forEach((r) => {
      for (let z = r.minZ; z <= r.maxZ; z++) for (let x = r.minX; x <= r.maxX; x++) d[cellIndex(x, z)] = CELL_BLOCKED;
    });
    this.version += 1;
  }

  get(x: number, z: number): number {
    if (!inMap(x, z)) return CELL_BLOCKED;
    return this.data[cellIndex(x, z)];
  }

  walkable(x: number, z: number): boolean {
    return this.get(x, z) !== CELL_BLOCKED;
  }

  /** Dinding rumah sebagai sisi sel yang diblokir (kecuali bukaan pintu) */
  isEdgeBlocked(ax: number, az: number, bx: number, bz: number): boolean {
    if (this.mode !== 'farm') return false;
    const ia = rectContains(HOUSE_RECT, ax, az);
    const ib = rectContains(HOUSE_RECT, bx, bz);
    if (ia === ib) return false;
    if (ax === bx && Math.abs(az - bz) === 1) {
      const outerZ = Math.max(az, bz);
      if (outerZ === HOUSE_RECT.maxZ + 1 && HOUSE_DOOR_CELLS.some(([dx]) => dx === ax)) return false;
    }
    return true;
  }

  canStep(ax: number, az: number, bx: number, bz: number): boolean {
    if (!this.walkable(bx, bz)) return false;
    const dx = bx - ax;
    const dz = bz - az;
    if (dx !== 0 && dz !== 0) {
      if (!this.walkable(ax + dx, az) || !this.walkable(ax, az + dz)) return false;
      if (this.isEdgeBlocked(ax, az, ax + dx, az) || this.isEdgeBlocked(ax + dx, az, bx, bz)) return false;
      if (this.isEdgeBlocked(ax, az, ax, az + dz) || this.isEdgeBlocked(ax, az + dz, bx, bz)) return false;
      return true;
    }
    return !this.isEdgeBlocked(ax, az, bx, bz);
  }

  /** Sel walkable terdekat ke target (untuk tap pada objek yang menghalangi) */
  nearestWalkable(tx: number, tz: number, fromX: number, fromZ: number): { x: number; z: number } | null {
    if (this.walkable(tx, tz)) return { x: tx, z: tz };
    for (let r = 1; r <= 5; r++) {
      let best: { x: number; z: number } | null = null;
      let bestScore = Infinity;
      for (let z = tz - r; z <= tz + r; z++) {
        for (let x = tx - r; x <= tx + r; x++) {
          if (Math.max(Math.abs(x - tx), Math.abs(z - tz)) !== r) continue;
          if (!this.walkable(x, z)) continue;
          const score = Math.hypot(x - tx, z - tz) * 4 + Math.hypot(x - fromX, z - fromZ) * 0.25;
          if (score < bestScore) {
            bestScore = score;
            best = { x, z };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** A* ringan 8 arah tanpa memotong sudut; mengembalikan titik pusat sel */
  findPath(sx: number, sz: number, tx: number, tz: number): PathPoint[] | null {
    if (!inMap(sx, sz)) return null;
    const target = this.nearestWalkable(tx, tz, sx, sz);
    if (!target) return null;
    const start = cellIndex(sx, sz);
    const goal = cellIndex(target.x, target.z);
    if (start === goal) return [{ x: target.x + 0.5, z: target.z + 0.5 }];

    const g = this.gScore;
    const came = this.cameFrom;
    const closed = this.closed;
    g.fill(Infinity);
    came.fill(-1);
    closed.fill(0);
    const heap = this.heap;
    heap.clear();
    const h = (x: number, z: number) => {
      const dx = Math.abs(x - target.x);
      const dz = Math.abs(z - target.z);
      return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    g[start] = 0;
    heap.push(start, h(sx, sz));
    let iterations = 0;
    while (heap.size > 0 && iterations < 6000) {
      iterations += 1;
      const cur = heap.pop();
      if (cur === goal) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % GRID_SIZE;
      const cz = Math.floor(cur / GRID_SIZE);
      for (const [dx, dz, cost] of DIRS) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!inMap(nx, nz)) continue;
        const ni = cellIndex(nx, nz);
        if (closed[ni]) continue;
        if (!this.canStep(cx, cz, nx, nz)) continue;
        const ng = g[cur] + cost;
        if (ng < g[ni]) {
          g[ni] = ng;
          came[ni] = cur;
          heap.push(ni, ng + h(nx, nz));
        }
      }
    }
    if (came[goal] === -1) return null;
    const cells: number[] = [];
    let c = goal;
    while (c !== start && c !== -1) {
      cells.push(c);
      c = came[c];
    }
    cells.reverse();
    return cells.map((idx) => ({ x: (idx % GRID_SIZE) + 0.5, z: Math.floor(idx / GRID_SIZE) + 0.5 }));
  }
}

export const gridOccupancy = new GridOccupancy();

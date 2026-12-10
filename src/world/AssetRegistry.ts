import { useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingTier, CropId, CropStage, DecorItemId, NpcLook, ObstacleKind, WorkerRole } from '../types/game';
import { resolveLook } from '../data/npcProfiles';
// (impor data katalog untuk builder v1.2 berada di bawah file)

// ============================================================================
// AssetRegistry — Dual Pipeline
//  1) Override: file .glb di /public/models/ yang didaftarkan di manifest.json
//  2) Default: mesh prosedural stylized low-poly (digabung + vertex color →
//     1 draw call per objek, dibagikan & di-cache)
// ============================================================================

// ---------------------------------------------------------------------------
// Override .glb
// ---------------------------------------------------------------------------
export type OverrideKey =
  | 'house'
  | 'well'
  | 'kiosk'
  | 'sprinkler'
  | 'lantern'
  | 'bench'
  | 'mini_pond'
  | 'fruit_rack'
  | 'coconut_cart';

let overrides: Record<string, string> = {};
let manifestVersion = 0;
const manifestListeners = new Set<() => void>();

export const loadModelManifest = async (): Promise<void> => {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}models/manifest.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error('no manifest');
    const data = (await res.json()) as { overrides?: Record<string, string> };
    overrides = data && typeof data.overrides === 'object' && data.overrides ? data.overrides : {};
  } catch {
    overrides = {};
  }
  manifestVersion += 1;
  manifestListeners.forEach((l) => l());
};

export const getModelOverrideUrl = (key: OverrideKey): string | null => {
  const file = overrides[key];
  if (typeof file !== 'string' || !file.endsWith('.glb')) return null;
  return `${import.meta.env.BASE_URL}models/${file}`;
};

export const useModelOverride = (key: OverrideKey): string | null => {
  useSyncExternalStore(
    (cb) => {
      manifestListeners.add(cb);
      return () => manifestListeners.delete(cb);
    },
    () => manifestVersion,
  );
  return getModelOverrideUrl(key);
};

// ---------------------------------------------------------------------------
// Material bersama
// ---------------------------------------------------------------------------
const materialCache = new Map<string, THREE.Material>();

export const vertexMaterial = (flat = true): THREE.MeshLambertMaterial => {
  const key = `vertex:${flat}`;
  const hit = materialCache.get(key);
  if (hit) return hit as THREE.MeshLambertMaterial;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat });
  materialCache.set(key, m);
  return m;
};

export const colorMaterial = (hex: string, opts: { emissive?: string; flat?: boolean } = {}): THREE.MeshLambertMaterial => {
  const key = `color:${hex}:${opts.emissive ?? ''}:${opts.flat ?? true}`;
  const hit = materialCache.get(key);
  if (hit) return hit as THREE.MeshLambertMaterial;
  const m = new THREE.MeshLambertMaterial({
    color: hex,
    flatShading: opts.flat ?? true,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color('#000000'),
    emissiveIntensity: opts.emissive ? 1 : 0,
  });
  materialCache.set(key, m);
  return m;
};

/** Material bertekstur (papan nama) — Lambert, dibuat sekali per tekstur */
export const mapMaterial = (key: string, map: THREE.Texture): THREE.MeshLambertMaterial => {
  const k = `map:${key}`;
  const hit = materialCache.get(k);
  if (hit) return hit as THREE.MeshLambertMaterial;
  const m = new THREE.MeshLambertMaterial({ map });
  materialCache.set(k, m);
  return m;
};

/** Material air tropis bersama (dianimasikan berkilau di SceneEnvironment) */
export const waterMaterial = new THREE.MeshLambertMaterial({
  color: '#3EC5E8',
  transparent: true,
  opacity: 0.88,
  emissive: new THREE.Color('#7FE3F7'),
  emissiveIntensity: 0.15,
});

/** Kaca lentera bersama — emissive menyala saat malam (diatur SceneEnvironment) */
export const lanternGlassMaterial = new THREE.MeshLambertMaterial({
  color: '#FFE7A3',
  emissive: new THREE.Color('#FFB347'),
  emissiveIntensity: 0.05,
});

/** Untuk objek non-interaktif: lewati raycast sepenuhnya */
export const NO_RAYCAST = (): void => undefined;

// ---------------------------------------------------------------------------
// Builder geometri gabungan
// ---------------------------------------------------------------------------
type V3 = [number, number, number];

export interface Part {
  g: THREE.BufferGeometry;
  c: string;
  p?: V3;
  r?: V3;
  s?: V3 | number;
  /** true = pertahankan atribut warna per-vertex bawaan geometri */
  keepColor?: boolean;
}

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpColor = new THREE.Color();

export const P = (g: THREE.BufferGeometry, c: string, p?: V3, r?: V3, s?: V3 | number): Part => ({ g, c, p, r, s });

export const mergeParts = (parts: Part[]): THREE.BufferGeometry => {
  const geos = parts.map((part) => {
    const g = part.g.index ? part.g.toNonIndexed() : part.g.clone();
    part.g.dispose();
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    if (g.getAttribute('uv1')) g.deleteAttribute('uv1');
    tmpPos.set(...(part.p ?? [0, 0, 0]));
    tmpEuler.set(...(part.r ?? [0, 0, 0]));
    tmpQuat.setFromEuler(tmpEuler);
    const s = part.s ?? 1;
    if (typeof s === 'number') tmpScale.set(s, s, s);
    else tmpScale.set(...s);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    g.applyMatrix4(tmpMatrix);
    if (part.keepColor && g.getAttribute('color')) return g;
    tmpColor.set(part.c);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  const merged = mergeGeometries(geos, false) ?? new THREE.BufferGeometry();
  geos.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
};

/**
 * Buang segitiga yang tak pernah terlihat dari kamera isometrik (elevasi 38°, azimut bebas):
 * - menghadap ke bawah (normal.y < -0.85 → selalu membelakangi kamera, material FrontSide)
 * - seluruhnya di bawah tanah (y < 0.002) dan tidak menghadap ke atas.
 * Hanya untuk mesh statis yang hanya berputar pada sumbu Y.
 */
const _ea = new THREE.Vector3();
const _eb = new THREE.Vector3();
const _ec = new THREE.Vector3();
export const stripHidden = (src: THREE.BufferGeometry, minNy = -0.85): THREE.BufferGeometry => {
  const g = src.index ? src.toNonIndexed() : src;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const names = Object.keys(g.attributes);
  const keep: number[] = [];
  const triCount = pos.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i = t * 3;
    _ea.fromBufferAttribute(pos, i);
    _eb.fromBufferAttribute(pos, i + 1);
    _ec.fromBufferAttribute(pos, i + 2);
    const below = _ea.y < 0.002 && _eb.y < 0.002 && _ec.y < 0.002;
    _eb.sub(_ea);
    _ec.sub(_ea);
    _eb.cross(_ec);
    const len = _eb.length();
    if (len < 1e-9) continue; // segitiga degenerasi
    const ny = _eb.y / len;
    if (ny < minNy) continue;
    if (below && ny < 0.5) continue;
    keep.push(t);
  }
  if (keep.length === triCount) return g;
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const size = a.itemSize;
    const arr = new Float32Array(keep.length * 3 * size);
    let o = 0;
    for (const t of keep) {
      for (let k = 0; k < 3; k++) {
        const vi = t * 3 + k;
        for (let c = 0; c < size; c++) arr[o++] = a.array[vi * size + c] as number;
      }
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
};

/** Warnai tiap segitiga bergantian per sektor sudut di sekitar sumbu Z (belang semangka) — 0 segitiga tambahan */
const stripeFaces = (part: Part, sectors: number, colorB: string): Part => {
  const g = part.g.index ? part.g.toNonIndexed() : part.g;
  part.g = g;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const a = new THREE.Color(part.c);
  const b = new THREE.Color(colorB);
  const col = new Float32Array(pos.count * 3);
  for (let t = 0; t < pos.count; t += 3) {
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
    const cy = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
    const sec = Math.floor(((Math.atan2(cy, cx) + Math.PI) / (Math.PI * 2)) * sectors) % sectors;
    const c = sec % 2 ? b : a;
    for (let k = 0; k < 3; k++) {
      col[(t + k) * 3] = c.r;
      col[(t + k) * 3 + 1] = c.g;
      col[(t + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  part.keepColor = true;
  return part;
};

const geoCache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  const hit = geoCache.get(key);
  if (hit) return hit;
  const g = build();
  geoCache.set(key, g);
  return g;
};

// Primitif
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 6));
const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, Math.min(seg, 6));
const ico = (r: number, detail = 0) => new THREE.IcosahedronGeometry(r, detail);
const dodec = (r: number) => new THREE.DodecahedronGeometry(r, 0);
/** Bola maksimal 8×6 segmen; detail kecil memakai segmen lebih sedikit */
const sph = (r: number, w = 8, h = 6) =>
  r >= 0.2
    ? new THREE.SphereGeometry(r, Math.min(w, 8), Math.min(h, 6))
    : r >= 0.1
      ? new THREE.SphereGeometry(r, Math.min(w, 6), Math.min(h, 4))
      : new THREE.SphereGeometry(r, Math.min(w, 5), Math.min(h, 3));
const torus = (r: number, t: number, rs = 4, ts = 8, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, Math.min(rs, 4), Math.min(ts, 8), arc);
const openCyl = (rt: number, rb: number, h: number, seg = 4) => new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 6), 1, true);

/** Daun pipih: memanjang ke arah yaw, terangkat sebesar tilt */
const leaf = (c: string, len: number, width: number, y: number, yaw: number, tilt: number, off = 0): Part => {
  const reach = off + (len / 2) * Math.cos(tilt);
  return P(new THREE.OctahedronGeometry(0.5, 0), c, [Math.cos(yaw) * reach, y + (len / 2) * Math.sin(tilt), -Math.sin(yaw) * reach], [0, yaw, tilt], [
    len,
    width * 0.22,
    width,
  ]);
};

const seededRand = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
};

// ============================================================================
// TANAMAN — 3 fase per komoditas
// ============================================================================
const sproutParts = (c1: string, c2: string): Part[] => [
  P(openCyl(0.012, 0.016, 0.14, 3), c2, [0, 0.07, 0]),
  leaf(c1, 0.16, 0.09, 0.12, 0.3, 0.45),
  leaf(c1, 0.16, 0.09, 0.12, Math.PI + 0.3, 0.45),
  P(new THREE.OctahedronGeometry(0.05, 0), '#8A5A33', [0, 0.01, 0], [0, 0.4, 0], [1.4, 0.4, 1.4]),
];

const saplingParts = (): Part[] => [
  P(openCyl(0.02, 0.028, 0.32, 4), '#7B5434', [0, 0.16, 0]),
  leaf('#5CB85C', 0.2, 0.12, 0.28, 0.8, 0.35),
  leaf('#4CAE4C', 0.2, 0.12, 0.3, 2.9, 0.4),
  leaf('#6CC551', 0.18, 0.1, 0.32, 4.8, 0.5),
];

const carrotParts = (stage: CropStage): Part[] => {
  if (stage === 0) return sproutParts('#7BC96F', '#5E9E4E');
  const big = stage === 2;
  const parts: Part[] = [];
  const blades = big ? 7 : 4;
  const h = big ? 0.5 : 0.3;
  for (let i = 0; i < blades; i++) {
    const yaw = (i / blades) * Math.PI * 2;
    const lean = 0.22 + (i % 2) * 0.12;
    parts.push(P(cone(0.03, h, 4), i % 2 ? '#4CAF50' : '#66BB6A', [Math.cos(yaw) * 0.06, h / 2 + 0.06, -Math.sin(yaw) * 0.06], [0, yaw, -lean]));
    parts.push(P(new THREE.OctahedronGeometry(big ? 0.07 : 0.05, 0), '#7CD46B', [Math.cos(yaw) * (0.06 + h * Math.sin(lean)), h + 0.04, -Math.sin(yaw) * (0.06 + h * Math.sin(lean))]));
  }
  const r = big ? 0.12 : 0.07;
  parts.push(P(cone(r, big ? 0.36 : 0.2, 7), '#FF8A1F', [0, big ? 0.02 : 0.0, 0], [Math.PI, 0, 0]));
  parts.push(P(cyl(r * 1.02, r * 0.95, 0.04, 7), '#E8741A', [0, big ? 0.19 : 0.1, 0]));
  return parts;
};

const tomatoParts = (stage: CropStage): Part[] => {
  if (stage === 0) return sproutParts('#6FBF5F', '#4E8E3E');
  const big = stage === 2;
  const k = big ? 1 : 0.65;
  const parts: Part[] = [
    P(openCyl(0.018, 0.018, 0.75 * k, 3), '#9C6B3D', [0.1, 0.37 * k, -0.05]),
    P(ico(0.2 * k, 0), '#3E8E41', [0, 0.24 * k, 0]),
    P(ico(0.17 * k, 0), '#4CAF50', [0.1 * k, 0.4 * k, 0.05 * k]),
    P(ico(0.16 * k, 0), '#43A047', [-0.1 * k, 0.42 * k, -0.04 * k]),
    P(ico(0.13 * k, 0), '#5CBF60', [0, 0.56 * k, 0]),
  ];
  const fruits: V3[] = big
    ? [
        [0.17, 0.27, 0.12],
        [-0.16, 0.33, 0.1],
        [0.06, 0.45, 0.18],
        [-0.05, 0.22, -0.17],
        [0.15, 0.5, -0.08],
      ]
    : [[0.1, 0.22, 0.1]];
  fruits.forEach((f, i) => {
    parts.push(P(ico(big ? 0.08 : 0.05, 0), big ? '#E8372C' : '#9CCC65', f, [0.3, i, 0]));
    if (big && i % 2 === 0) parts.push(P(openCone(0.035, 0.03, 3), '#2E7D32', [f[0], f[1] + 0.075, f[2]]));
  });
  return parts;
};

const cabbageParts = (stage: CropStage): Part[] => {
  if (stage === 0) return sproutParts('#9BD770', '#6FA84D');
  const big = stage === 2;
  const k = big ? 1 : 0.6;
  const parts: Part[] = [];
  const outer = 6;
  for (let i = 0; i < outer; i++) {
    const yaw = (i / outer) * Math.PI * 2 + 0.2;
    parts.push(leaf(i % 2 ? '#5EA84A' : '#6DBB55', 0.34 * k, 0.26 * k, 0.03, yaw, 0.22, 0.04));
  }
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2;
    parts.push(leaf('#8ED46E', 0.24 * k, 0.24 * k, 0.1 * k, yaw, 0.85, 0.02));
  }
  parts.push(P(dodec(0.15 * k), '#C5E99B', [0, 0.17 * k, 0]));
  parts.push(P(ico(0.1 * k, 0), '#DDF5BF', [0, 0.25 * k, 0]));
  return parts;
};

const watermelonParts = (stage: CropStage): Part[] => {
  if (stage === 0) return sproutParts('#5FAF4F', '#3E7F35');
  const big = stage === 2;
  const parts: Part[] = [];
  const vines: Array<[number, number]> = [
    [0.2, 0.42],
    [2.4, 0.38],
    [4.3, 0.4],
  ];
  vines.forEach(([yaw, len]) => {
    parts.push(P(openCyl(0.015, 0.015, len, 3), '#3E8E41', [Math.cos(yaw) * len * 0.5, 0.03, -Math.sin(yaw) * len * 0.5], [0, yaw, Math.PI / 2]));
    parts.push(leaf('#4CAF50', 0.2, 0.16, 0.04, yaw + 0.6, 0.15, len * 0.6));
    parts.push(leaf('#43A047', 0.18, 0.14, 0.04, yaw - 0.5, 0.15, len * 0.85));
  });
  if (big) {
    // belang = warna per-muka bergantian (bukan bola tambahan)
    parts.push(stripeFaces(P(sph(0.24, 8, 5).rotateX(Math.PI / 2), '#2D6A4F', [0, 0.17, 0], [0, 0.5, 0], [1.0, 0.82, 1.28]), 8, '#5DAA7C'));
  } else {
    parts.push(P(sph(0.1, 8, 6), '#74C69D', [0.05, 0.08, 0.03], undefined, [1, 0.85, 1.2]));
  }
  return parts;
};

const dragonfruitParts = (stage: CropStage): Part[] => {
  if (stage === 0) return sproutParts('#66BB6A', '#43A047');
  const big = stage === 2;
  const parts: Part[] = [P(cyl(0.05, 0.06, big ? 1.1 : 0.85, 6), '#8B5A2B', [0, big ? 0.55 : 0.42, 0])];
  if (big) parts.push(P(torus(0.2, 0.045, 3, 8), '#555B61', [0, 1.08, 0], [Math.PI / 2, 0, 0]));
  // sulur memanjat tiang
  for (let i = 0; i < (big ? 4 : 3); i++) {
    const y = 0.2 + i * 0.22;
    parts.push(P(box(0.07, 0.3, 0.07), i % 2 ? '#4CAF50' : '#43A047', [Math.cos(i * 2.1) * 0.07, y, Math.sin(i * 2.1) * 0.07], [0.3, i * 2.1, 0.2]));
  }
  if (big) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const yaw = (i / n) * Math.PI * 2;
      const tip: V3 = [Math.cos(yaw) * 0.42, 0.88, -Math.sin(yaw) * 0.42];
      parts.push(P(openCyl(0.05, 0.05, 0.38, 3), i % 2 ? '#5BB85F' : '#4CAF50', [Math.cos(yaw) * 0.3, 1.0, -Math.sin(yaw) * 0.3], [0, yaw, -0.55 + Math.PI / 2]));
      parts.push(P(openCyl(0.045, 0.045, 0.3, 3), '#4CAF50', tip, [0, yaw, 0.15]));
      if (i % 2 === 0) {
        const fp: V3 = [tip[0] * 1.05, 0.7, tip[2] * 1.05];
        parts.push(P(ico(0.1, 0), '#E91E63', fp, [0.3, yaw, 0], [1, 1.25, 1]));
        parts.push(P(openCone(0.035, 0.08, 3), '#8BC34A', [fp[0], fp[1] + 0.12, fp[2]]));
        parts.push(P(openCone(0.03, 0.07, 3), '#8BC34A', [fp[0] + 0.07, fp[1] + 0.03, fp[2]], [0, 0, -1.2]));
      }
    }
  } else {
    parts.push(P(box(0.07, 0.25, 0.07), '#4CAF50', [0.12, 0.82, 0], [0, 0, -0.6]));
    parts.push(P(box(0.07, 0.25, 0.07), '#43A047', [-0.12, 0.8, 0], [0, 0, 0.6]));
  }
  return parts;
};

const mangoParts = (stage: CropStage): Part[] => {
  if (stage === 0) return saplingParts();
  const big = stage === 2;
  const k = big ? 1 : 0.6;
  const parts: Part[] = [
    P(openCyl(0.06 * k, 0.1 * k, 0.8 * k, 5), '#7A5230', [0, 0.4 * k, 0]),
    P(openCyl(0.035 * k, 0.05 * k, 0.45 * k, 3), '#7A5230', [0.14 * k, 0.82 * k, 0], [0, 0, -0.7]),
    P(openCyl(0.035 * k, 0.05 * k, 0.45 * k, 3), '#7A5230', [-0.12 * k, 0.85 * k, 0.06 * k], [0.2, 0, 0.7]),
  ];
  const canopy: Array<[V3, number, string]> = [
    [[0, 1.2, 0], 0.38, '#2E7D32'],
    [[0.28, 1.08, 0.1], 0.3, '#388E3C'],
    [[-0.27, 1.1, -0.08], 0.3, '#43A047'],
    [[0.05, 1.08, 0.3], 0.28, '#2F8B3A'],
    [[-0.05, 1.12, -0.3], 0.28, '#3C9443'],
    [[0.02, 1.45, 0.02], 0.25, '#4CAF50'],
  ];
  canopy.forEach(([p, r, c]) => parts.push(P(ico(r * k, 0), c, [p[0] * k, p[1] * k, p[2] * k])));
  if (big) {
    const rnd = seededRand(42);
    for (let i = 0; i < 4; i++) {
      const yaw = (i / 4) * Math.PI * 2 + 0.3 + rnd() * 0.3;
      const fp: V3 = [Math.cos(yaw) * 0.38, 0.86 + rnd() * 0.12, -Math.sin(yaw) * 0.38];
      parts.push(P(ico(0.1, 0), i % 3 === 0 ? '#FF8F00' : '#FFB300', fp, [0.3, yaw, 0.2], [0.85, 1.2, 0.8]));
      if (i % 2 === 0) parts.push(P(new THREE.OctahedronGeometry(0.05, 0), '#FF7043', [fp[0] * 1.08, fp[1] + 0.03, fp[2] * 1.08]));
    }
  }
  return parts;
};

const coconutParts = (stage: CropStage): Part[] => {
  if (stage === 0) return saplingParts();
  const big = stage === 2;
  const segs = big ? 6 : 3;
  const segLen = big ? 0.3 : 0.24;
  const parts: Part[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const ang = 0.05 + t * 0.32;
    const r0 = (big ? 0.1 : 0.07) - t * 0.03;
    parts.push(P(openCyl(r0 * 0.9, r0, segLen, 5), i % 2 ? '#A1887F' : '#8D6E4E', [x + Math.sin(ang) * segLen * 0.5, y + Math.cos(ang) * segLen * 0.5, 0], [0, 0, -ang]));
    parts.push(P(openCyl(r0 * 1.05, r0 * 1.05, 0.03, 4), '#6D4C33', [x + Math.sin(ang) * segLen, y + Math.cos(ang) * segLen, 0], [0, 0, -ang]));
    x += Math.sin(ang) * segLen;
    y += Math.cos(ang) * segLen;
  }
  const fronds = big ? 8 : 5;
  const fl = big ? 0.75 : 0.45;
  for (let i = 0; i < fronds; i++) {
    const yaw = (i / fronds) * Math.PI * 2 + 0.3;
    const cx = Math.cos(yaw);
    const cz = -Math.sin(yaw);
    parts.push(P(new THREE.OctahedronGeometry(0.5, 0), i % 2 ? '#43A047' : '#2E7D32', [x + cx * fl * 0.26, y + 0.05, cz * fl * 0.26], [0, yaw, 0.25], [fl * 0.62, 0.05, fl * 0.26]));
    parts.push(P(new THREE.OctahedronGeometry(0.5, 0), i % 2 ? '#4CAF50' : '#388E3C', [x + cx * fl * 0.68, y - 0.06, cz * fl * 0.68], [0, yaw, -0.55], [fl * 0.62, 0.05, fl * 0.22]));
  }
  parts.push(P(ico(0.09, 0), '#5B7F2B', [x, y + 0.02, 0]));
  if (big) {
    const nuts: V3[] = [
      [0.1, -0.1, 0.06],
      [-0.06, -0.12, 0.09],
      [0.02, -0.12, -0.1],
      [-0.09, -0.08, -0.03],
    ];
    nuts.forEach((n, i) => parts.push(P(new THREE.OctahedronGeometry(0.1, 0), i % 2 ? '#7A5A2E' : '#6D8B3A', [x + n[0], y + n[1], n[2]], [0.3, i * 0.8, 0.2], [1, 1.1, 1])));
  }
  return parts;
};

const fruitTreeParts =
  (fruit: string, blush: string, leafA: string, leafB: string, seed: number, elongated: boolean) =>
  (stage: CropStage): Part[] => {
    if (stage === 0) return saplingParts();
    const big = stage === 2;
    const k = big ? 1 : 0.58;
    const cy = 1.12 * k;
    const parts: Part[] = [
      P(openCyl(0.06 * k, 0.1 * k, 0.8 * k, 5), '#7A5230', [0, 0.4 * k, 0]),
      P(openCyl(0.03 * k, 0.045 * k, 0.4 * k, 3), '#7A5230', [0.12 * k, 0.78 * k, 0.04], [0.2, 0, -0.75]),
      P(dodec(0.44 * k), leafA, [0, cy, 0], [0.2, 0.3, 0], [1, 0.92, 1]),
      P(ico(0.28 * k, 0), leafB, [0.3 * k, cy - 0.06 * k, 0.12 * k]),
      P(ico(0.27 * k, 0), leafB, [-0.28 * k, cy - 0.02 * k, -0.14 * k]),
      P(ico(0.24 * k, 0), leafA, [0.02 * k, cy + 0.32 * k, 0.04 * k]),
    ];
    if (big) {
      const rnd = seededRand(seed);
      for (let i = 0; i < 4; i++) {
        const yaw = (i / 4) * Math.PI * 2 + 0.4 + rnd() * 0.3;
        const pitch = i % 2 === 0 ? -0.18 : 0.22;
        const r = 0.45;
        const fp: V3 = [Math.cos(yaw) * Math.cos(pitch) * r, cy + Math.sin(pitch) * r, -Math.sin(yaw) * Math.cos(pitch) * r];
        parts.push(P(ico(0.11, 0), i === 2 ? blush : fruit, fp, [0.4, yaw, 0], elongated ? [0.95, 1.08, 0.95] : [1, 0.94, 1]));
        if (i % 2 === 0) parts.push(P(box(0.05, 0.012, 0.025), '#3E9B3A', [fp[0], fp[1] + 0.085, fp[2]], [0, yaw, 0.3]));
      }
    }
    return parts;
  };

const CROP_BUILDERS: Record<CropId, (s: CropStage) => Part[]> = {
  wortel: carrotParts,
  tomat: tomatoParts,
  kubis: cabbageParts,
  jeruk: fruitTreeParts('#FF9800', '#FFB74D', '#2E8B3A', '#3FA24A', 77, false),
  apel: fruitTreeParts('#E53935', '#FF7043', '#3C9443', '#2F7D32', 91, true),
  semangka: watermelonParts,
  buah_naga: dragonfruitParts,
  mangga: mangoParts,
  kelapa: coconutParts,
};

export const getCropGeometry = (crop: CropId, stage: CropStage): THREE.BufferGeometry =>
  cached(`crop:${crop}:${stage}`, () => stripHidden(mergeParts(CROP_BUILDERS[crop](stage)), -0.9));

// ============================================================================
// RINTANGAN HUTAN LIAR
// ============================================================================
const OBSTACLE_BUILDERS: Record<ObstacleKind, () => Part[]> = {
  tree_a: () => [
    P(cyl(0.11, 0.17, 0.9, 6), '#6B4A2E', [0, 0.45, 0]),
    P(cyl(0.05, 0.07, 0.4, 5), '#6B4A2E', [0.15, 0.9, 0], [0, 0, -0.7]),
    P(ico(0.55, 0), '#2F7D3A', [0, 1.35, 0]),
    P(ico(0.42, 0), '#3A8F45', [0.32, 1.2, 0.15]),
    P(ico(0.4, 0), '#2B6E33', [-0.3, 1.25, -0.12]),
    P(ico(0.34, 0), '#47A050', [0.05, 1.75, 0.05]),
    P(ico(0.12, 0), '#4E8A3C', [0.25, 0.08, 0.2], undefined, [1.4, 0.5, 1.2]),
  ],
  tree_b: () => [
    P(cyl(0.09, 0.14, 0.6, 6), '#5D4030', [0, 0.3, 0]),
    P(cone(0.62, 0.85, 7), '#22663A', [0, 0.9, 0]),
    P(cone(0.5, 0.75, 7), '#2A7A45', [0, 1.38, 0]),
    P(cone(0.34, 0.6, 7), '#33904F', [0, 1.85, 0]),
  ],
  tree_c: () => [
    P(cyl(0.1, 0.16, 1.4, 6), '#7A5A3A', [0, 0.7, 0]),
    P(cyl(0.05, 0.06, 0.5, 5), '#7A5A3A', [-0.18, 1.2, 0], [0, 0, 0.8]),
    P(ico(0.62, 1), '#3F9B3A', [0, 1.75, 0], undefined, [1.15, 0.55, 1.05]),
    P(ico(0.42, 0), '#4CAF50', [0.35, 1.62, 0.2], undefined, [1, 0.6, 1]),
    P(ico(0.38, 0), '#2E8B3A', [-0.38, 1.6, -0.15], undefined, [1, 0.6, 1]),
    P(cyl(0.012, 0.012, 0.6, 3), '#5E8C31', [0.4, 1.25, 0.3]),
    P(cyl(0.012, 0.012, 0.45, 3), '#5E8C31', [-0.45, 1.3, -0.1]),
  ],
  rock: () => [
    P(dodec(0.42), '#8E9095', [0, 0.28, 0], [0.3, 0.6, 0.1], [1.15, 0.8, 1]),
    P(dodec(0.25), '#A3A5AA', [0.33, 0.16, 0.18], [0.5, 0.2, 0.3], [1, 0.75, 1]),
    P(dodec(0.16), '#7D8085', [-0.3, 0.1, -0.2], [0.1, 0.9, 0.4]),
    P(ico(0.22, 0), '#6A9F3A', [-0.05, 0.56, 0.02], undefined, [1.4, 0.32, 1.15]),
    P(ico(0.12, 0), '#7DB347', [0.3, 0.33, 0.15], undefined, [1.2, 0.35, 1]),
  ],
  bush: () => [
    P(ico(0.3, 0), '#3E8E3A', [0, 0.25, 0]),
    P(ico(0.24, 0), '#4FA247', [0.24, 0.2, 0.1]),
    P(ico(0.22, 0), '#357F33', [-0.22, 0.2, -0.08]),
    P(ico(0.2, 0), '#58B04F', [0.02, 0.42, 0.06]),
    P(sph(0.045, 6, 4), '#C62828', [0.18, 0.38, 0.2]),
    P(sph(0.045, 6, 4), '#7B1FA2', [-0.2, 0.3, 0.17]),
    P(sph(0.045, 6, 4), '#C62828', [0.05, 0.5, -0.18]),
  ],
};

export const getObstacleGeometry = (kind: ObstacleKind): THREE.BufferGeometry =>
  cached(`obstacle:${kind}`, () => mergeParts(OBSTACLE_BUILDERS[kind]()));

// ============================================================================
// TANAH, JALAN, PAGAR
// ============================================================================
/** Kotak tanpa alas & tanpa ujung ±X: atas + depan + belakang (6 segitiga) */
const ridgeBox = (w: number, h: number, d: number): THREE.BufferGeometry => {
  const g = box(w, h, d);
  const idx = g.getIndex();
  if (idx) {
    const arr = Array.from(idx.array as ArrayLike<number>);
    g.setIndex([...arr.slice(12, 18), ...arr.slice(24, 36)]);
  }
  return g;
};

export const getSoilGeometry = (): THREE.BufferGeometry =>
  cached('soil', () =>
    stripHidden(mergeParts([
      P(box(0.94, 0.1, 0.94), '#FFFFFF', [0, 0.05, 0]),
      P(ridgeBox(0.86, 0.05, 0.13), '#E2E2E2', [0, 0.115, -0.28]),
      P(ridgeBox(0.86, 0.05, 0.13), '#E2E2E2', [0, 0.115, 0]),
      P(ridgeBox(0.86, 0.05, 0.13), '#E2E2E2', [0, 0.115, 0.28]),
    ])),
  );

export const getPathDirtGeometry = (): THREE.BufferGeometry =>
  cached('path_dirt', () =>
    mergeParts([
      P(box(1.0, 0.03, 1.0), '#E3C08F', [0, 0.015, 0]),
      P(dodec(0.12), '#CDBFA8', [-0.22, 0.03, 0.18], [0, 0.4, 0], [1.3, 0.25, 1]),
      P(dodec(0.09), '#BFB29C', [0.25, 0.03, -0.2], [0, 1.2, 0], [1.2, 0.25, 1]),
    ]),
  );

export const getFencePostGeometry = (): THREE.BufferGeometry =>
  cached('fence_post', () =>
    mergeParts([P(box(0.15, 0.85, 0.15), '#A66A38', [0, 0.425, 0]), P(cone(0.12, 0.16, 4), '#8B5A2B', [0, 0.93, 0], [0, Math.PI / 4, 0])]),
  );

export const getFenceRailGeometry = (): THREE.BufferGeometry =>
  cached('fence_rail', () => mergeParts([P(box(1, 0.08, 0.05), '#B97A45')]));

// ============================================================================
// DEKORASI UGC
// ============================================================================
export interface DecorGeometrySet {
  base: THREE.BufferGeometry;
  /** bagian beranimasi/material khusus */
  extra?: THREE.BufferGeometry;
  extraKind?: 'sprinkler_head' | 'water' | 'glass';
}

const DECOR_BUILDERS: Record<DecorItemId, () => DecorGeometrySet> = {
  soil: () => ({ base: getSoilGeometry() }),
  sprinkler: () => ({
    base: mergeParts([
      P(cyl(0.2, 0.24, 0.06, 10), '#7E8A94', [0, 0.03, 0]),
      P(cyl(0.035, 0.035, 0.7, 6), '#B0BAC2', [0, 0.38, 0]),
      P(cyl(0.06, 0.06, 0.05, 8), '#5E6A73', [0, 0.72, 0]),
    ]),
    extra: mergeParts([
      P(cyl(0.07, 0.07, 0.1, 8), '#2F80ED', [0, 0, 0]),
      P(box(0.42, 0.035, 0.035), '#C9D3DA', [0, 0.02, 0]),
      P(box(0.035, 0.035, 0.42), '#C9D3DA', [0, 0.02, 0]),
      P(cone(0.035, 0.06, 5), '#2F80ED', [0.22, 0.02, 0], [0, 0, -Math.PI / 2]),
      P(cone(0.035, 0.06, 5), '#2F80ED', [-0.22, 0.02, 0], [0, 0, Math.PI / 2]),
      P(cone(0.035, 0.06, 5), '#2F80ED', [0, 0.02, 0.22], [Math.PI / 2, 0, 0]),
      P(cone(0.035, 0.06, 5), '#2F80ED', [0, 0.02, -0.22], [-Math.PI / 2, 0, 0]),
    ]),
    extraKind: 'sprinkler_head',
  }),
  path_wood: () => ({
    base: mergeParts([
      P(box(0.96, 0.05, 0.28), '#B07A45', [0, 0.025, -0.32]),
      P(box(0.96, 0.05, 0.28), '#C08850', [0, 0.025, 0]),
      P(box(0.96, 0.05, 0.28), '#A86F3D', [0, 0.025, 0.32]),
      P(box(0.04, 0.055, 0.9), '#7C4A21', [-0.38, 0.03, 0]),
      P(box(0.04, 0.055, 0.9), '#7C4A21', [0.38, 0.03, 0]),
    ]),
  }),
  path_stone: () => ({
    base: mergeParts([
      P(dodec(0.22), '#C4BBAD', [-0.2, 0.02, -0.2], [0, 0.3, 0], [1.1, 0.18, 1]),
      P(dodec(0.2), '#B8AE9F', [0.22, 0.02, -0.15], [0, 1.1, 0], [1, 0.18, 1.1]),
      P(dodec(0.21), '#CFC6B8', [-0.12, 0.02, 0.24], [0, 2.2, 0], [1.15, 0.18, 1]),
      P(dodec(0.16), '#BDB3A4', [0.25, 0.02, 0.25], [0, 0.7, 0], [1, 0.18, 1]),
    ]),
  }),
  bamboo_fence: () => {
    const parts: Part[] = [];
    [-0.36, -0.12, 0.12, 0.36].forEach((x, i) => {
      parts.push(P(cyl(0.05, 0.055, 0.8 + (i % 2) * 0.08, 6), i % 2 ? '#C8B560' : '#B5A64C', [x, 0.42, 0]));
      parts.push(P(openCyl(0.058, 0.058, 0.03, 6), '#8C7F35', [x, 0.3, 0]));
      parts.push(P(openCyl(0.058, 0.058, 0.03, 6), '#8C7F35', [x, 0.62, 0]));
    });
    parts.push(P(openCyl(0.03, 0.03, 0.98, 4), '#9DBF5A', [0, 0.32, 0.06], [Math.PI / 4, 0, Math.PI / 2]));
    parts.push(P(openCyl(0.03, 0.03, 0.98, 4), '#9DBF5A', [0, 0.62, 0.06], [Math.PI / 4, 0, Math.PI / 2]));
    return { base: mergeParts(parts) };
  },
  lantern: () => ({
    base: mergeParts([
      P(cyl(0.12, 0.16, 0.08, 6), '#6B6B6B', [0, 0.04, 0]),
      P(cyl(0.04, 0.05, 1.0, 6), '#5B3A22', [0, 0.55, 0]),
      P(box(0.26, 0.04, 0.26), '#3E2A1A', [0, 1.06, 0]),
      P(cone(0.22, 0.18, 4), '#3E2A1A', [0, 1.42, 0], [0, Math.PI / 4, 0]),
      P(box(0.03, 0.3, 0.03), '#3E2A1A', [0.12, 1.22, 0.12]),
      P(box(0.03, 0.3, 0.03), '#3E2A1A', [-0.12, 1.22, 0.12]),
      P(box(0.03, 0.3, 0.03), '#3E2A1A', [0.12, 1.22, -0.12]),
      P(box(0.03, 0.3, 0.03), '#3E2A1A', [-0.12, 1.22, -0.12]),
    ]),
    extra: mergeParts([P(box(0.2, 0.26, 0.2), '#FFFFFF', [0, 1.22, 0])]),
    extraKind: 'glass',
  }),
  bench: () => ({
    base: mergeParts([
      P(box(0.9, 0.06, 0.42), '#B97A45', [0, 0.52, 0]),
      P(box(0.06, 0.5, 0.06), '#7C4A21', [-0.36, 0.25, -0.15]),
      P(box(0.06, 0.5, 0.06), '#7C4A21', [0.36, 0.25, -0.15]),
      P(box(0.06, 0.5, 0.06), '#7C4A21', [-0.36, 0.25, 0.15]),
      P(box(0.06, 0.5, 0.06), '#7C4A21', [0.36, 0.25, 0.15]),
      P(box(0.9, 0.05, 0.16), '#A66A38', [0, 0.28, 0.36]),
      P(box(0.9, 0.05, 0.16), '#A66A38', [0, 0.28, -0.36]),
      P(box(0.05, 0.28, 0.05), '#7C4A21', [-0.38, 0.14, 0.36]),
      P(box(0.05, 0.28, 0.05), '#7C4A21', [0.38, 0.14, 0.36]),
      P(box(0.05, 0.28, 0.05), '#7C4A21', [-0.38, 0.14, -0.36]),
      P(box(0.05, 0.28, 0.05), '#7C4A21', [0.38, 0.14, -0.36]),
      P(box(0.6, 0.012, 0.3), '#E63946', [0, 0.556, 0]),
      P(box(0.6, 0.014, 0.06), '#FFFFFF', [0, 0.557, 0]),
      P(cyl(0.05, 0.04, 0.1, 8), '#FFB300', [0.2, 0.6, 0.05]),
    ]),
  }),
  mini_pond: () => {
    const parts: Part[] = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      parts.push(P(new THREE.OctahedronGeometry(0.12, 0), i % 2 ? '#9EA3A8' : '#B8BCC0', [Math.cos(a) * 0.4, 0.06, Math.sin(a) * 0.4], [0, a + 0.4, 0], [1.2, 0.7, 1]));
    }
    parts.push(P(cyl(0.38, 0.38, 0.04, 14), '#2C6E7F', [0, 0.01, 0]));
    parts.push(P(cyl(0.09, 0.09, 0.012, 10), '#4CAF50', [0.12, 0.085, 0.08]));
    parts.push(P(cyl(0.07, 0.07, 0.012, 10), '#66BB6A', [-0.14, 0.085, -0.06]));
    parts.push(P(ico(0.035, 0), '#F48FB1', [0.12, 0.11, 0.08]));
    parts.push(P(cyl(0.012, 0.012, 0.3, 3), '#6B8E23', [-0.3, 0.2, 0.25]));
    parts.push(P(cyl(0.012, 0.012, 0.36, 3), '#6B8E23', [-0.26, 0.22, 0.3]));
    return { base: mergeParts(parts), extra: mergeParts([P(cyl(0.34, 0.34, 0.02, 14), '#FFFFFF', [0, 0.075, 0])]), extraKind: 'water' };
  },
  fruit_rack: () => {
    const parts: Part[] = [
      P(box(0.06, 0.8, 0.06), '#7C4A21', [-0.4, 0.4, -0.25]),
      P(box(0.06, 0.8, 0.06), '#7C4A21', [0.4, 0.4, -0.25]),
      P(box(0.06, 0.45, 0.06), '#7C4A21', [-0.4, 0.22, 0.25]),
      P(box(0.06, 0.45, 0.06), '#7C4A21', [0.4, 0.22, 0.25]),
    ];
    const crates: Array<[number, number, number, string]> = [
      [-0.2, 0.25, 0.12, '#E8372C'],
      [0.2, 0.25, 0.12, '#FFB300'],
      [-0.2, 0.58, -0.12, '#9BD770'],
      [0.2, 0.58, -0.12, '#E91E63'],
    ];
    crates.forEach(([x, y, z, c]) => {
      parts.push(P(box(0.36, 0.16, 0.3), '#C08850', [x, y, z], [-0.25, 0, 0]));
      for (let i = 0; i < 4; i++) parts.push(P(new THREE.OctahedronGeometry(0.07, 0), c, [x - 0.09 + (i % 2) * 0.18, y + 0.1, z - 0.05 + Math.floor(i / 2) * 0.1], [0, i * 0.7, 0.3]));
    });
    return { base: mergeParts(parts) };
  },
  coconut_cart: () => {
    const parts: Part[] = [
      P(box(0.8, 0.32, 0.5), '#2A9D8F', [0, 0.42, 0]),
      P(box(0.84, 0.05, 0.54), '#F4E1C1', [0, 0.6, 0]),
      P(cyl(0.17, 0.17, 0.05, 10), '#4A3426', [-0.25, 0.17, 0.28], [Math.PI / 2, 0, 0]),
      P(cyl(0.17, 0.17, 0.05, 10), '#4A3426', [-0.25, 0.17, -0.28], [Math.PI / 2, 0, 0]),
      P(cyl(0.05, 0.05, 0.06, 6), '#C9A66B', [-0.25, 0.17, 0.31], [Math.PI / 2, 0, 0]),
      P(box(0.04, 0.04, 0.5), '#7C4A21', [0.48, 0.34, 0], [0, 0, 0.5]),
      P(box(0.04, 0.3, 0.04), '#7C4A21', [0.3, 0.13, 0.18]),
      P(cyl(0.02, 0.02, 0.9, 5), '#BDBDBD', [0.05, 1.05, 0]),
      P(cone(0.55, 0.28, 8), '#E63946', [0.05, 1.5, 0]),
      P(cone(0.56, 0.06, 8), '#FFFFFF', [0.05, 1.38, 0]),
    ];
    const nuts: V3[] = [
      [-0.2, 0.7, -0.1],
      [0.0, 0.7, 0.1],
      [0.2, 0.7, -0.08],
      [-0.08, 0.84, 0.0],
      [0.12, 0.83, 0.02],
    ];
    nuts.forEach((n, i) => parts.push(P(ico(0.1, 0), i % 2 ? '#6D8B3A' : '#7A5A2E', n, [0.3, i, 0])));
    return { base: mergeParts(parts) };
  },
  // ---------------- v1.9 — dekorasi eksklusif hadiah Pencapaian (gratis dipasang)
  trophy_gold: () => {
    const GOLD = '#F2B705';
    const GOLD_D = '#C98A00';
    const parts: Part[] = [
      // alas kayu berundak + plakat
      P(box(0.62, 0.14, 0.62), '#7C4A21', [0, 0.07, 0]),
      P(box(0.48, 0.16, 0.48), '#9A5F2E', [0, 0.22, 0]),
      P(box(0.3, 0.07, 0.012), '#FFE9A8', [0, 0.22, 0.246]),
      // kaki & leher piala
      P(cyl(0.16, 0.2, 0.08, 6), GOLD_D, [0, 0.34, 0]),
      P(cyl(0.05, 0.09, 0.22, 6), GOLD, [0, 0.49, 0]),
      P(sph(0.07, 6, 4), GOLD_D, [0, 0.6, 0]),
      // mangkuk piala
      P(cyl(0.27, 0.12, 0.34, 6), GOLD, [0, 0.79, 0]),
      P(openCyl(0.285, 0.285, 0.05, 6), GOLD_D, [0, 0.95, 0]),
      // pegangan kiri-kanan
      P(torus(0.12, 0.028, 4, 8, Math.PI * 1.15), GOLD_D, [0.3, 0.8, 0], [0, 0, -Math.PI * 0.58]),
      P(torus(0.12, 0.028, 4, 8, Math.PI * 1.15), GOLD_D, [-0.3, 0.8, 0], [0, Math.PI, -Math.PI * 0.58]),
      // pita hijau & bintang di depan mangkuk
      P(box(0.42, 0.06, 0.02), '#2E9E5B', [0, 0.74, 0.215], [0, 0, 0]),
      P(new THREE.OctahedronGeometry(0.075, 0), '#FFF3B0', [0, 0.84, 0.25], [0, 0, Math.PI / 4], [1, 1, 0.35]),
      // daun mini di atas (motif panen)
      P(new THREE.OctahedronGeometry(0.5, 0), '#3FA24A', [-0.06, 1.02, 0], [0, 0.4, 0.6], [0.16, 0.04, 0.07]),
      P(new THREE.OctahedronGeometry(0.5, 0), '#4CAF50', [0.07, 1.03, 0.02], [0, -0.5, -0.6], [0.16, 0.04, 0.07]),
    ];
    return { base: mergeParts(parts) };
  },
  golden_statue: () => {
    const GOLD = '#F2B705';
    const GOLD_L = '#FFD54F';
    const GOLD_D = '#C98A00';
    const parts: Part[] = [
      // umpak batu
      P(box(0.7, 0.12, 0.7), '#8E9095', [0, 0.06, 0]),
      P(cyl(0.3, 0.34, 0.32, 6), '#B8BCC0', [0, 0.28, 0]),
      P(openCyl(0.355, 0.355, 0.05, 6), '#9EA3A8', [0, 0.42, 0]),
      // buah nanas emas berpola sisik
      P(ico(0.24, 1), GOLD, [0, 0.72, 0], [0, 0.3, 0], [1, 1.32, 1]),
    ];
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + r * 0.6;
        const y = 0.6 + r * 0.13;
        const rad = r === 1 ? 0.235 : 0.21;
        parts.push(P(new THREE.OctahedronGeometry(0.045, 0), r % 2 ? GOLD_L : GOLD_D, [Math.cos(a) * rad, y, Math.sin(a) * rad], [0, -a, 0], [0.6, 1, 0.6]));
      }
    // mahkota daun emas-hijau
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.push(P(cone(0.05, 0.32, 4), i % 2 ? '#7CB342' : GOLD_L, [Math.cos(a) * 0.06, 1.12, Math.sin(a) * 0.06], [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45]));
    }
    parts.push(P(cone(0.05, 0.38, 4), '#8BC34A', [0, 1.16, 0]));
    return { base: mergeParts(parts) };
  },
  mini_fountain: () => {
    const parts: Part[] = [];
    // kolam bawah bertepi batu
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      parts.push(P(box(0.26, 0.2, 0.12), i % 2 ? '#C9C2B3' : '#B8AE9F', [Math.cos(a) * 0.42, 0.1, Math.sin(a) * 0.42], [0, -a + Math.PI / 2, 0]));
    }
    parts.push(P(cyl(0.42, 0.42, 0.04, 6), '#2C6E7F', [0, 0.02, 0]));
    // tiang tengah & mangkuk atas
    parts.push(P(cyl(0.07, 0.1, 0.55, 6), '#D9D2C3', [0, 0.32, 0]));
    parts.push(P(cyl(0.24, 0.1, 0.1, 6), '#CFC6B8', [0, 0.62, 0]));
    parts.push(P(cyl(0.05, 0.06, 0.18, 6), '#D9D2C3', [0, 0.75, 0]));
    // puncak: kuncup bunga tropis
    parts.push(P(ico(0.07, 0), '#FF7043', [0, 0.88, 0]));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      parts.push(P(new THREE.OctahedronGeometry(0.5, 0), '#43A047', [Math.cos(a) * 0.12, 0.84, Math.sin(a) * 0.12], [0, -a, 0.4], [0.18, 0.03, 0.07]));
    }
    // tanaman tropis kecil di tepi kolam
    parts.push(P(new THREE.OctahedronGeometry(0.5, 0), '#2E7D32', [0.36, 0.34, 0.3], [0, 0.6, 0.5], [0.3, 0.04, 0.1]));
    parts.push(P(new THREE.OctahedronGeometry(0.5, 0), '#43A047', [0.3, 0.36, 0.38], [0, -0.4, -0.5], [0.3, 0.04, 0.1]));
    parts.push(P(ico(0.04, 0), '#F48FB1', [-0.34, 0.24, -0.32]));
    return {
      base: mergeParts(parts),
      // permukaan air: kolam bawah + mangkuk atas + pancuran (material air bersama)
      extra: mergeParts([
        P(cyl(0.37, 0.37, 0.02, 6), '#FFFFFF', [0, 0.16, 0]),
        P(cyl(0.2, 0.2, 0.02, 6), '#FFFFFF', [0, 0.665, 0]),
        P(cone(0.08, 0.16, 5), '#FFFFFF', [0, 0.96, 0], [Math.PI, 0, 0]),
      ]),
      extraKind: 'water',
    };
  },
};

const decorCache = new Map<DecorItemId, DecorGeometrySet>();
const EMPTY_DECOR: DecorGeometrySet = { base: new THREE.BufferGeometry() };
export const getDecorGeometry = (id: DecorItemId): DecorGeometrySet => {
  const hit = decorCache.get(id);
  if (hit) return hit;
  // v1.16: id yang sudah dihapus (mis. Saluran Air) tidak pernah membuat render crash
  const build = DECOR_BUILDERS[id];
  if (!build) return EMPTY_DECOR;
  const set = build();
  decorCache.set(id, set);
  return set;
};

// ============================================================================
// RUMAH UTAMA 4×4 (origin = pusat tapak x 17, z 24)
// ============================================================================
export interface HouseGeometrySet {
  floor: THREE.BufferGeometry;
  interior: THREE.BufferGeometry;
  porch: THREE.BufferGeometry;
  door: THREE.BufferGeometry;
  walls: { back: THREE.BufferGeometry; front: THREE.BufferGeometry; left: THREE.BufferGeometry; right: THREE.BufferGeometry };
  roof: THREE.BufferGeometry;
  lampGlass: THREE.BufferGeometry;
}

const houseCache = new Map<BuildingTier, HouseGeometrySet>();

const windowParts = (cx: number, cy: number, cz: number, axis: 'x' | 'z', outward: number): Part[] => {
  // jendela pada dinding; axis = arah normal dinding
  const o = outward * 0.07;
  const along = (a: number, b: number): V3 => (axis === 'z' ? [cx + a, cy + b, cz + o] : [cx + o, cy + b, cz + a]);
  const sz = (w: number, h: number, d: number): V3 => (axis === 'z' ? [w, h, d] : [d, h, w]);
  return [
    P(box(1, 1, 1), '#A9DEF5', along(0, 0), undefined, sz(0.56, 0.46, 0.03)),
    P(box(1, 1, 1), '#7C4A21', along(0, 0.26), undefined, sz(0.68, 0.07, 0.06)),
    P(box(1, 1, 1), '#7C4A21', along(0, -0.26), undefined, sz(0.72, 0.08, 0.1)),
    P(box(1, 1, 1), '#7C4A21', along(-0.31, 0), undefined, sz(0.06, 0.52, 0.06)),
    P(box(1, 1, 1), '#7C4A21', along(0.31, 0), undefined, sz(0.06, 0.52, 0.06)),
    P(box(1, 1, 1), '#8B5A2B', along(0, 0), undefined, sz(0.04, 0.46, 0.05)),
    P(box(1, 1, 1), '#8B5A2B', along(0, 0), undefined, sz(0.56, 0.04, 0.05)),
    // kotak bunga
    P(box(1, 1, 1), '#A66A38', along(0, -0.38), undefined, sz(0.6, 0.12, 0.16)),
    P(ico(0.06, 0), '#E63946', along(-0.18, -0.29)),
    P(ico(0.06, 0), '#FFC83D', along(0, -0.28)),
    P(ico(0.06, 0), '#F06292', along(0.18, -0.29)),
  ];
};

/** Rumah Tier 1–3 (tapak 4×4 & posisi pintu sama → tabrakan, kasur & cutaway tidak berubah) */
export const getHouseGeometry = (tier: BuildingTier = 1): HouseGeometrySet => {
  const hit = houseCache.get(tier);
  if (hit) return hit;
  const set = tier === 1 ? buildHouseTier1() : buildHouseUpgraded(tier);
  houseCache.set(tier, set);
  return set;
};

const buildHouseTier1 = (): HouseGeometrySet => {
  const H = 1.7; // tinggi dinding
  const T = 0.12; // tebal dinding
  const FL = 0.12; // tinggi lantai
  const wallCol = '#F3E3C3';
  const trim = '#A66A38';

  const floorParts: Part[] = [P(box(4, FL, 4), '#B98352', [0, FL / 2, 0])];
  for (let i = 0; i < 8; i++) floorParts.push(P(box(3.9, 0.012, 0.47), i % 2 ? '#D49A62' : '#C98D55', [0, FL + 0.006, -1.75 + i * 0.5]));

  // Interior: kasur (x 15..16, z 22..24) → lokal x -2..-1, z -2..0
  const interior: Part[] = [
    // karpet
    P(cyl(0.9, 0.9, 0.02, 16), '#E76F51', [0.45, FL + 0.02, 0.35], undefined, [1, 1, 0.75]),
    P(cyl(0.65, 0.65, 0.022, 16), '#F4A261', [0.45, FL + 0.025, 0.35], undefined, [1, 1, 0.75]),
    P(cyl(0.35, 0.35, 0.024, 12), '#E9C46A', [0.45, FL + 0.03, 0.35], undefined, [1, 1, 0.75]),
    // rangka kasur
    P(box(0.92, 0.22, 1.9), '#8B5A2B', [-1.46, FL + 0.15, -1.0]),
    P(box(0.95, 0.6, 0.1), '#7C4A21', [-1.46, FL + 0.32, -1.95]),
    P(box(0.86, 0.14, 1.8), '#FFFFFF', [-1.46, FL + 0.32, -1.0]),
    P(box(0.6, 0.1, 0.32), '#FFF8E7', [-1.46, FL + 0.44, -1.72], [0.12, 0, 0]),
    P(box(0.9, 0.1, 1.15), '#4F9DDE', [-1.46, FL + 0.42, -0.62]),
    P(box(0.91, 0.105, 0.12), '#FFFFFF', [-1.46, FL + 0.42, -0.98]),
    P(box(0.91, 0.105, 0.12), '#FFC83D', [-1.46, FL + 0.42, -0.5]),
    P(box(0.91, 0.105, 0.12), '#FFFFFF', [-1.46, FL + 0.42, -0.22]),
    // meja & lampu (x 18, z 22) → lokal x 1.5, z -1.5
    P(box(0.6, 0.06, 0.6), '#A66A38', [1.5, FL + 0.55, -1.5]),
    P(box(0.06, 0.52, 0.06), '#7C4A21', [1.25, FL + 0.27, -1.25]),
    P(box(0.06, 0.52, 0.06), '#7C4A21', [1.75, FL + 0.27, -1.25]),
    P(box(0.06, 0.52, 0.06), '#7C4A21', [1.25, FL + 0.27, -1.75]),
    P(box(0.06, 0.52, 0.06), '#7C4A21', [1.75, FL + 0.27, -1.75]),
    P(cyl(0.06, 0.08, 0.05, 8), '#5D4037', [1.5, FL + 0.6, -1.5]),
    P(cyl(0.015, 0.015, 0.25, 5), '#5D4037', [1.5, FL + 0.72, -1.5]),
    P(cyl(0.05, 0.06, 0.08, 8), '#7CB342', [1.32, FL + 0.62, -1.62]),
    P(ico(0.07, 0), '#4CAF50', [1.32, FL + 0.72, -1.62]),
    // rak dinding belakang
    P(box(1.0, 0.05, 0.22), '#A66A38', [0.4, FL + 1.1, -1.82]),
    P(box(0.12, 0.2, 0.12), '#E63946', [0.1, FL + 1.23, -1.82]),
    P(box(0.12, 0.16, 0.12), '#2A9D8F', [0.3, FL + 1.21, -1.82]),
    P(sph(0.07, 8, 6), '#FFB300', [0.55, FL + 1.2, -1.82]),
    P(box(0.14, 0.22, 0.1), '#8338EC', [0.75, FL + 1.24, -1.82]),
    // kursi
    P(box(0.38, 0.05, 0.38), '#C08850', [0.9, FL + 0.38, -0.95]),
    P(box(0.38, 0.4, 0.05), '#A66A38', [0.9, FL + 0.6, -1.12]),
    P(box(0.04, 0.38, 0.04), '#7C4A21', [0.74, FL + 0.19, -0.8]),
    P(box(0.04, 0.38, 0.04), '#7C4A21', [1.06, FL + 0.19, -0.8]),
    // pot tanaman sudut
    P(cyl(0.14, 0.11, 0.24, 8), '#C1694F', [1.65, FL + 0.12, 1.55]),
    P(ico(0.2, 0), '#43A047', [1.65, FL + 0.38, 1.55]),
    P(ico(0.14, 0), '#66BB6A', [1.7, FL + 0.56, 1.5]),
  ];

  const wallBox = (w: number, h: number, d: number, p: V3, c = wallCol): Part => P(box(w, h, d), c, p);
  const corner = (x: number, z: number): Part => P(box(0.18, H, 0.18), trim, [x, FL + H / 2, z]);

  const back: Part[] = [wallBox(4, H, T, [0, FL + H / 2, -2 + T / 2]), corner(-1.94, -1.94), corner(1.94, -1.94), ...windowParts(0.9, FL + 1.0, -2 + T / 2, 'z', -1)];
  const left: Part[] = [wallBox(T, H, 4, [-2 + T / 2, FL + H / 2, 0]), ...windowParts(-2 + T / 2, FL + 1.0, 1.0, 'x', -1)];
  const right: Part[] = [wallBox(T, H, 4, [2 - T / 2, FL + H / 2, 0]), corner(1.94, 1.94), ...windowParts(2 - T / 2, FL + 1.0, 0.2, 'x', 1)];
  // dinding depan dengan bukaan pintu x lokal -1..1 (sel 16..17)
  const front: Part[] = [
    wallBox(1.0, H, T, [-1.5, FL + H / 2, 2 - T / 2]),
    wallBox(1.0, H, T, [1.5, FL + H / 2, 2 - T / 2]),
    wallBox(2.0, 0.42, T, [0, FL + H - 0.21, 2 - T / 2]),
    corner(-1.94, 1.94),
    P(box(0.12, H - 0.4, 0.2), trim, [-1.0, FL + (H - 0.4) / 2, 2 - T / 2]),
    P(box(0.12, H - 0.4, 0.2), trim, [1.0, FL + (H - 0.4) / 2, 2 - T / 2]),
    P(box(2.2, 0.12, 0.22), trim, [0, FL + H - 0.42, 2 - T / 2]),
    ...windowParts(-1.5, FL + 1.0, 2 - T / 2, 'z', 1).slice(0, 7),
    ...windowParts(1.5, FL + 1.0, 2 - T / 2, 'z', 1).slice(0, 7),
  ];

  // Atap pelana (bubungan sejajar sumbu x)
  const RH = 1.25; // tinggi atap
  const over = 0.35;
  const slope = Math.atan2(RH, 2);
  const slopeLen = Math.hypot(2, RH) + over;
  const roofTop = FL + H;
  const roof: Part[] = [];
  const roofColA = '#D35435';
  const roofColB = '#BF4A2E';
  for (const side of [-1, 1]) {
    const half = slopeLen / 2;
    const cz = side * half * Math.cos(slope);
    const cy = roofTop + RH - half * Math.sin(slope) + 0.06;
    roof.push(P(box(4 + over * 2, 0.12, slopeLen), side < 0 ? roofColB : roofColA, [0, cy, cz], [side * slope, 0, 0]));
    // garis genteng
    for (let i = 1; i < 6; i++) {
      const d = (i / 6) * slopeLen;
      roof.push(
        P(box(4 + over * 2, 0.05, 0.07), '#A63D25', [0, roofTop + RH - d * Math.sin(slope) + 0.13, side * d * Math.cos(slope)], [side * slope, 0, 0]),
      );
    }
  }
  roof.push(P(box(4 + over * 2 + 0.05, 0.14, 0.2), '#8E3420', [0, roofTop + RH + 0.04, 0]));
  // segitiga gable kiri & kanan
  const gableL = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-2, 0), new THREE.Vector2(2, 0), new THREE.Vector2(0, RH)]), {
    depth: T,
    bevelEnabled: false,
  });
  const gableR = gableL.clone();
  roof.push(P(gableL, wallCol, [-2 + 0.0, roofTop, 0], [0, Math.PI / 2, 0]));
  roof.push(P(gableR, wallCol, [2 - T, roofTop, 0], [0, Math.PI / 2, 0]));
  roof.push(P(cyl(0.08, 0.08, 0.1, 8), '#FFF8E7', [-2.04, roofTop + 0.5, 0], [0, 0, Math.PI / 2]));
  roof.push(P(cyl(0.08, 0.08, 0.1, 8), '#FFF8E7', [2.04, roofTop + 0.5, 0], [0, 0, Math.PI / 2]));
  // cerobong
  roof.push(P(box(0.36, 0.7, 0.36), '#9E5A3C', [1.2, roofTop + RH * 0.65, -0.7]));
  roof.push(P(box(0.44, 0.08, 0.44), '#7C3F2A', [1.2, roofTop + RH * 0.65 + 0.36, -0.7]));

  // Teras & tangga di depan pintu (sel z 26)
  const porch: Part[] = [
    P(box(2.4, 0.1, 0.8), '#A66A38', [0, 0.05, 2.4]),
    P(box(2.0, 0.06, 0.3), '#8B5A2B', [0, 0.03, 2.95]),
    P(box(0.1, 1.55, 0.1), '#7C4A21', [-1.15, 0.78, 2.72]),
    P(box(0.1, 1.55, 0.1), '#7C4A21', [1.15, 0.78, 2.72]),
    P(box(2.6, 0.08, 1.0), '#2A9D8F', [0, 1.6, 2.4], [-0.22, 0, 0]),
    P(box(2.62, 0.09, 0.14), '#FFFFFF', [0, 1.5, 2.86], [-0.22, 0, 0]),
    P(cyl(0.16, 0.12, 0.26, 8), '#C1694F', [-1.5, 0.13, 2.5]),
    P(ico(0.2, 0), '#E63946', [-1.5, 0.36, 2.5]),
    P(ico(0.16, 0), '#43A047', [-1.62, 0.3, 2.42]),
    P(cyl(0.16, 0.12, 0.26, 8), '#C1694F', [1.5, 0.13, 2.5]),
    P(ico(0.2, 0), '#FFC83D', [1.5, 0.36, 2.5]),
    P(ico(0.16, 0), '#43A047', [1.6, 0.3, 2.42]),
    // keset
    P(box(0.9, 0.012, 0.45), '#E9C46A', [0, 0.106, 2.35]),
  ];

  const door: Part[] = [
    P(box(0.9, 1.25, 0.06), '#8B5A2B', [0.45, 0.63, 0]),
    P(box(0.7, 0.04, 0.07), '#7C4A21', [0.45, 0.35, 0]),
    P(box(0.7, 0.04, 0.07), '#7C4A21', [0.45, 0.9, 0]),
    P(sph(0.045, 6, 5), '#FFC83D', [0.78, 0.65, 0.05]),
  ];

  return {
    floor: mergeParts(floorParts),
    interior: mergeParts(interior),
    porch: mergeParts(porch),
    door: mergeParts(door),
    walls: { back: mergeParts(back), front: mergeParts(front), left: mergeParts(left), right: mergeParts(right) },
    roof: mergeParts(roof),
    lampGlass: mergeParts([P(cone(0.14, 0.16, 8), '#FFFFFF', [1.5, FL + 0.88, -1.5])]),
  };
};

// ----------------------------------------------------------------------------
// v1.8 — Rumah Tier 2 (Rumah Asri) & Tier 3 (Vila Tropis)
// Lantai & interior sama dengan Tier 1 (kasur/meja di posisi tetap); dinding, atap & teras baru.
// Atap teras ikut grup "roof" → ikut memudar saat cutaway sehingga interior tetap terlihat.
// ----------------------------------------------------------------------------
/** Segitiga datar (untuk tenda/atap limas berwarna per sisi) — sisi depan menghadap menjauhi `inside` */
const triPart = (a: V3, b: V3, c: V3, color: string, inside: V3): Part => {
  const g = new THREE.BufferGeometry();
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const vc = new THREE.Vector3(...c);
  const n = new THREE.Vector3().subVectors(vb, va).cross(new THREE.Vector3().subVectors(vc, va));
  const centroid = new THREE.Vector3().add(va).add(vb).add(vc).multiplyScalar(1 / 3);
  const outward = new THREE.Vector3().subVectors(centroid, new THREE.Vector3(...inside));
  const pts = n.dot(outward) >= 0 ? [va, vb, vc] : [va, vc, vb];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flatMap((v) => [v.x, v.y, v.z])), 3));
  g.computeVertexNormals();
  return P(g, color);
};

const windowFramed = (cx: number, cy: number, cz: number, axis: 'x' | 'z', outward: number, frame: string, shutter: string, flowers: boolean, wide = 1, shutters = true): Part[] => {
  const o = outward * 0.07;
  const along = (a: number, b: number, extra = 0): V3 => (axis === 'z' ? [cx + a, cy + b, cz + o + outward * extra] : [cx + o + outward * extra, cy + b, cz + a]);
  const sz = (w: number, h: number, d: number): V3 => (axis === 'z' ? [w, h, d] : [d, h, w]);
  const w = 0.56 * wide;
  const parts: Part[] = [
    P(box(1, 1, 1), '#A9DEF5', along(0, 0), undefined, sz(w, 0.5, 0.03)),
    P(box(1, 1, 1), frame, along(0, 0.29), undefined, sz(w + 0.16, 0.08, 0.08)),
    P(box(1, 1, 1), frame, along(0, -0.29), undefined, sz(w + 0.22, 0.09, 0.12)),
    P(box(1, 1, 1), frame, along(-(w / 2 + 0.05), 0), undefined, sz(0.08, 0.58, 0.08)),
    P(box(1, 1, 1), frame, along(w / 2 + 0.05, 0), undefined, sz(0.08, 0.58, 0.08)),
    P(box(1, 1, 1), frame, along(0, 0), undefined, sz(0.04, 0.5, 0.05)),
    P(box(1, 1, 1), frame, along(0, 0.02), undefined, sz(w, 0.04, 0.05)),
  ];
  if (shutters) {
    // daun jendela (shutter) kiri-kanan
    parts.push(P(box(1, 1, 1), shutter, along(-(w / 2 + 0.2), 0, 0.02), undefined, sz(0.22, 0.54, 0.04)));
    parts.push(P(box(1, 1, 1), shutter, along(w / 2 + 0.2, 0, 0.02), undefined, sz(0.22, 0.54, 0.04)));
  }
  if (flowers) {
    parts.push(P(box(1, 1, 1), '#A66A38', along(0, -0.4, 0.05), undefined, sz(w + 0.1, 0.13, 0.18)));
    [-0.2, 0, 0.2].forEach((d, i) => parts.push(P(ico(0.065, 0), ['#E63946', '#FFC83D', '#F06292'][i], along(d * wide, -0.3, 0.06))));
    parts.push(P(ico(0.07, 0), '#43A047', along(-0.1 * wide, -0.31, 0.04)));
    parts.push(P(ico(0.07, 0), '#43A047', along(0.1 * wide, -0.31, 0.04)));
  }
  return parts;
};

/** Pot bunga / tanaman hias di lantai */
const flowerPot = (x: number, y: number, z: number, bloom: string, potColor = '#C1694F', big = 1): Part[] => [
  P(cyl(0.15 * big, 0.11 * big, 0.26 * big, 6), potColor, [x, y + 0.13 * big, z]),
  P(ico(0.19 * big, 0), '#43A047', [x, y + 0.36 * big, z]),
  P(ico(0.14 * big, 0), '#5DBB46', [x + 0.08 * big, y + 0.46 * big, z - 0.05 * big]),
  P(ico(0.08 * big, 0), bloom, [x - 0.07 * big, y + 0.5 * big, z + 0.06 * big]),
  P(ico(0.07 * big, 0), bloom, [x + 0.1 * big, y + 0.42 * big, z + 0.1 * big]),
];

/** Palem kecil dalam pot batu (Vila Tropis) */
const pottedPalm = (x: number, z: number, y = 0): Part[] => {
  const parts: Part[] = [
    P(cyl(0.2, 0.16, 0.34, 6), '#8E8A84', [x, y + 0.17, z]),
    P(cyl(0.21, 0.21, 0.04, 6), '#6F6B65', [x, y + 0.34, z]),
    P(cyl(0.035, 0.05, 0.8, 5), '#8B6A44', [x, y + 0.72, z]),
  ];
  for (let i = 0; i < 6; i++) {
    const l = leaf(i % 2 ? '#2E8B57' : '#3FA34D', 0.55, 0.2, 1.08, (i / 6) * Math.PI * 2 + 0.3, -0.35, 0.02);
    const p = l.p ?? [0, 0, 0];
    l.p = [p[0] + x, p[1] + y, p[2] + z];
    parts.push(l);
  }
  return parts;
};

const buildHouseUpgraded = (tier: BuildingTier): HouseGeometrySet => {
  const base = buildHouseTier1(); // lantai, interior & pintu dipakai ulang (posisi kasur tetap)
  const H = 1.7;
  const T = 0.12;
  const FL = 0.12;
  const villa = tier === 3;
  const wallCol = villa ? '#F5EBD5' : '#F7E6C4';
  const trim = villa ? '#5A3E2B' : '#8B5A2B';
  const frame = villa ? '#4A2F1F' : '#5D3A1A';
  const shutter = villa ? '#8B5A2B' : '#2A9D8F';
  const wallBox = (w: number, h: number, d: number, p: V3, c = wallCol): Part => P(box(w, h, d), c, p);
  /** pita bawah dinding: papan kayu (Tier 2) / batu alam (Tier 3) — ikut grup dinding (ikut memudar) */
  const band = (axis: 'x' | 'z', fixed: number, from: number, to: number, outward: number): Part[] => {
    const out: Part[] = [];
    const len = to - from;
    if (!villa) {
      const p: V3 = axis === 'z' ? [(from + to) / 2, FL + 0.3, fixed + outward * 0.075] : [fixed + outward * 0.075, FL + 0.3, (from + to) / 2];
      const sz: V3 = axis === 'z' ? [len, 0.56, 0.035] : [0.035, 0.56, len];
      out.push(P(box(1, 1, 1), '#C08850', p, undefined, sz));
      const cap: V3 = axis === 'z' ? [(from + to) / 2, FL + 0.6, fixed + outward * 0.09] : [fixed + outward * 0.09, FL + 0.6, (from + to) / 2];
      out.push(P(box(1, 1, 1), '#8B5A2B', cap, undefined, axis === 'z' ? [len + 0.02, 0.06, 0.06] : [0.06, 0.06, len + 0.02]));
      return out;
    }
    // batu alam: 2 baris balok batu berselang warna + balok kayu di atasnya
    const n = Math.max(1, Math.round(len / 0.5));
    const seg = len / n;
    const greys = ['#9E9A93', '#8A867F', '#B3AEA6', '#7F7B74'];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < n + (row % 2); i++) {
        const a = from + (row % 2 ? -seg / 2 : 0) + seg * i;
        const lo = Math.max(from, a);
        const hi = Math.min(to, a + seg);
        if (hi - lo < 0.05) continue;
        const c = greys[(i * 3 + row * 2) % greys.length];
        const y = FL + 0.14 + row * 0.27;
        const p: V3 = axis === 'z' ? [(lo + hi) / 2, y, fixed + outward * 0.09] : [fixed + outward * 0.09, y, (lo + hi) / 2];
        const sz: V3 = axis === 'z' ? [hi - lo - 0.03, 0.24, 0.09] : [0.09, 0.24, hi - lo - 0.03];
        out.push(P(box(1, 1, 1), c, p, undefined, sz));
      }
    }
    const beam: V3 = axis === 'z' ? [(from + to) / 2, FL + 0.62, fixed + outward * 0.1] : [fixed + outward * 0.1, FL + 0.62, (from + to) / 2];
    out.push(P(box(1, 1, 1), trim, beam, undefined, axis === 'z' ? [len + 0.04, 0.08, 0.1] : [0.1, 0.08, len + 0.04]));
    const top: V3 = axis === 'z' ? [(from + to) / 2, FL + H - 0.05, fixed + outward * 0.08] : [fixed + outward * 0.08, FL + H - 0.05, (from + to) / 2];
    out.push(P(box(1, 1, 1), trim, top, undefined, axis === 'z' ? [len + 0.04, 0.1, 0.08] : [0.08, 0.1, len + 0.04]));
    return out;
  };
  const corner = (x: number, z: number): Part =>
    villa ? P(box(0.26, H + 0.02, 0.26), '#8E8A84', [x, FL + H / 2, z]) : P(box(0.18, H, 0.18), trim, [x, FL + H / 2, z]);
  const win = (cx: number, cz: number, axis: 'x' | 'z', outward: number, flowers = true, wide = 1, shutters = true) =>
    windowFramed(cx, FL + 1.02, cz, axis, outward, frame, shutter, flowers, wide, shutters);

  const back: Part[] = [
    wallBox(4, H, T, [0, FL + H / 2, -2 + T / 2]),
    corner(-1.94, -1.94),
    corner(1.94, -1.94),
    ...band('z', -2, -1.95, 1.95, -1),
    ...win(0.9, -2 + T / 2, 'z', -1),
    ...win(-0.9, -2 + T / 2, 'z', -1, false),
  ];
  const left: Part[] = [wallBox(T, H, 4, [-2 + T / 2, FL + H / 2, 0]), ...band('x', -2, -1.95, 1.95, -1), ...win(-2 + T / 2, 0.6, 'x', -1, true, villa ? 1.4 : 1)];
  const right: Part[] = [
    wallBox(T, H, 4, [2 - T / 2, FL + H / 2, 0]),
    corner(1.94, 1.94),
    ...band('x', 2, -1.95, 1.95, 1),
    ...win(2 - T / 2, -0.2, 'x', 1, true, villa ? 1.4 : 1),
  ];
  const front: Part[] = [
    wallBox(1.0, H, T, [-1.5, FL + H / 2, 2 - T / 2]),
    wallBox(1.0, H, T, [1.5, FL + H / 2, 2 - T / 2]),
    wallBox(2.0, 0.42, T, [0, FL + H - 0.21, 2 - T / 2]),
    corner(-1.94, 1.94),
    ...band('z', 2, -1.95, -1.05, 1),
    ...band('z', 2, 1.05, 1.95, 1),
    P(box(0.14, H - 0.4, 0.22), trim, [-1.02, FL + (H - 0.4) / 2, 2 - T / 2]),
    P(box(0.14, H - 0.4, 0.22), trim, [1.02, FL + (H - 0.4) / 2, 2 - T / 2]),
    P(box(2.3, 0.14, 0.24), trim, [0, FL + H - 0.42, 2 - T / 2]),
    ...win(-1.5, 2 - T / 2, 'z', 1, true, 0.85, false),
    ...win(1.5, 2 - T / 2, 'z', 1, true, 0.85, false),
  ];
  // papan nomor/ukiran di atas pintu
  front.push(P(box(0.7, 0.2, 0.05), villa ? '#D4A017' : '#FFF8E7', [0, FL + H - 0.2, 2.03]));

  const roofTop = FL + H;
  const roof: Part[] = [];
  const porch: Part[] = [];
  if (!villa) {
    // ---------- Tier 2: atap pelana rapi berwarna toska + lis putih + cerobong bata
    const RH = 1.3;
    const over = 0.4;
    const slope = Math.atan2(RH, 2);
    const slopeLen = Math.hypot(2, RH) + over;
    for (const side of [-1, 1]) {
      const half = slopeLen / 2;
      const cz = side * half * Math.cos(slope);
      const cy = roofTop + RH - half * Math.sin(slope) + 0.06;
      roof.push(P(box(4 + over * 2, 0.13, slopeLen), side < 0 ? '#28695C' : '#2F7D6D', [0, cy, cz], [side * slope, 0, 0]));
      for (let i = 1; i < 8; i++) {
        const d = (i / 8) * slopeLen;
        roof.push(P(box(4 + over * 2, 0.04, 0.06), '#22584D', [0, roofTop + RH - d * Math.sin(slope) + 0.135, side * d * Math.cos(slope)], [side * slope, 0, 0]));
      }
      // lis putih di tepi atap (eave fascia)
      const ez = side * (slopeLen - 0.02) * Math.cos(slope);
      const ey = roofTop + RH - (slopeLen - 0.02) * Math.sin(slope) + 0.04;
      roof.push(P(box(4 + over * 2 + 0.04, 0.12, 0.08), '#FFF8E7', [0, ey, ez]));
    }
    roof.push(P(box(4 + over * 2 + 0.06, 0.16, 0.24), '#FFF8E7', [0, roofTop + RH + 0.05, 0]));
    const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-2, 0), new THREE.Vector2(2, 0), new THREE.Vector2(0, RH)]), { depth: T, bevelEnabled: false });
    roof.push(P(gable, wallCol, [-2, roofTop, 0], [0, Math.PI / 2, 0]));
    roof.push(P(gable.clone(), wallCol, [2 - T, roofTop, 0], [0, Math.PI / 2, 0]));
    // lubang angin bundar & papan lis (barge board) di gable
    for (const sx of [-1, 1]) {
      roof.push(P(cyl(0.13, 0.13, 0.06, 6), '#5D3A1A', [sx * 2.04, roofTop + 0.52, 0], [0, 0, Math.PI / 2]));
      roof.push(P(cyl(0.09, 0.09, 0.07, 6), '#2F7D6D', [sx * 2.05, roofTop + 0.52, 0], [0, 0, Math.PI / 2]));
    }
    // cerobong bata kecil dengan topi
    roof.push(P(box(0.42, 0.85, 0.42), '#A0522D', [-1.15, roofTop + RH * 0.62, -0.75]));
    for (let i = 0; i < 4; i++) roof.push(P(box(0.44, 0.03, 0.44), '#7C3F2A', [-1.15, roofTop + RH * 0.62 - 0.3 + i * 0.2, -0.75]));
    roof.push(P(box(0.52, 0.08, 0.52), '#5A2E1E', [-1.15, roofTop + RH * 0.62 + 0.45, -0.75]));
    roof.push(P(box(0.3, 0.12, 0.3), '#3B2A20', [-1.15, roofTop + RH * 0.62 + 0.55, -0.75]));
    // atap teras kayu (ikut memudar)
    roof.push(P(box(4.1, 0.1, 1.35), '#2F7D6D', [0, 1.72, 2.58], [-0.24, 0, 0]));
    roof.push(P(box(4.14, 0.1, 0.08), '#FFF8E7', [0, 1.58, 3.22], [-0.24, 0, 0]));
    // teras lebih luas
    porch.push(P(box(3.9, 0.14, 1.05), '#A66A38', [0, 0.07, 2.52]));
    for (let i = 0; i < 7; i++) porch.push(P(box(3.86, 0.012, 0.12), i % 2 ? '#B97A45' : '#C08850', [0, 0.146, 2.06 + i * 0.15]));
    porch.push(P(box(2.0, 0.07, 0.32), '#8B5A2B', [0, 0.035, 3.2]));
    porch.push(P(box(1.6, 0.04, 0.26), '#7C4A21', [0, 0.02, 3.45]));
    for (const x of [-1.85, -0.95, 0.95, 1.85]) porch.push(P(box(0.11, 1.62, 0.11), '#7C4A21', [x, 0.81, 3.0]));
    porch.push(P(box(0.9, 0.012, 0.45), '#E9C46A', [0, 0.156, 2.35]));
    // pot bunga di depan teras + pot gantung
    // (pot di sudut dek dekat dinding: teras tetap lega untuk pekerja yang berteduh)
    porch.push(...flowerPot(-1.75, 0.14, 2.15, '#E63946'));
    porch.push(...flowerPot(1.75, 0.14, 2.15, '#FFC83D'));
    for (const x of [-1.85, -0.95, 0.95, 1.85]) {
      porch.push(P(cyl(0.008, 0.008, 0.25, 3), '#5D4037', [x, 1.38, 2.98]));
      porch.push(P(cyl(0.12, 0.08, 0.12, 6), '#B5651D', [x, 1.22, 2.98]));
      porch.push(P(ico(0.11, 0), '#43A047', [x, 1.16, 2.98]));
      porch.push(P(ico(0.05, 0), '#F06292', [x + 0.05, 1.12, 3.06]));
    }
  } else {
    // ---------- Tier 3: atap tropis bertingkat (tumpang) cokelat tua + mustaka
    const R2 = Math.SQRT2;
    const LB = 2.55; // setengah lebar tepi atap bawah
    const LT = 1.5; // setengah lebar puncak tingkat bawah
    const LH = 0.95;
    roof.push(P(cyl(LT * R2, LB * R2, LH, 4), '#8A5A3A', [0, roofTop + LH / 2, 0], [0, Math.PI / 4, 0]));
    // garis sirap pada tingkat bawah
    for (let i = 1; i < 4; i++) {
      const k = i / 4;
      const hw = LB - (LB - LT) * k + 0.01;
      const y = roofTop + LH * k + 0.02;
      roof.push(P(box(hw * 2 + 0.02, 0.035, 0.05), '#6E4529', [0, y, hw]));
      roof.push(P(box(0.05, 0.035, hw * 2 + 0.02), '#6E4529', [hw, y, 0]));
      roof.push(P(box(hw * 2 + 0.02, 0.035, 0.05), '#6E4529', [0, y, -hw]));
      roof.push(P(box(0.05, 0.035, hw * 2 + 0.02), '#6E4529', [-hw, y, 0]));
    }
    // lis tepi atap (kayu gelap)
    for (const [x, z, w, d] of [
      [0, LB, LB * 2 + 0.06, 0.1],
      [0, -LB, LB * 2 + 0.06, 0.1],
      [LB, 0, 0.1, LB * 2 + 0.06],
      [-LB, 0, 0.1, LB * 2 + 0.06],
    ] as Array<[number, number, number, number]>)
      roof.push(P(box(w, 0.12, d), '#4A2F1F', [x, roofTop - 0.02, z]));
    // leher (dinding tingkat atas berjendela kecil) + limas atas
    const NY = roofTop + LH + 0.17;
    roof.push(P(box(2.3, 0.36, 2.3), '#5A3E2B', [0, NY, 0]));
    for (let i = 0; i < 3; i++) {
      roof.push(P(box(0.34, 0.18, 0.04), '#FFE7A3', [-0.7 + i * 0.7, NY, 1.16]));
      roof.push(P(box(0.04, 0.18, 0.34), '#FFE7A3', [1.16, NY, -0.7 + i * 0.7]));
    }
    const UB = 1.85;
    const UH = 1.1;
    roof.push(P(cone(UB * R2, UH, 4), '#9A6842', [0, NY + 0.18 + UH / 2, 0], [0, Math.PI / 4, 0]));
    roof.push(P(box(UB * 2 + 0.06, 0.1, 0.1), '#4A2F1F', [0, NY + 0.18, UB]));
    roof.push(P(box(UB * 2 + 0.06, 0.1, 0.1), '#4A2F1F', [0, NY + 0.18, -UB]));
    roof.push(P(box(0.1, 0.1, UB * 2 + 0.06), '#4A2F1F', [UB, NY + 0.18, 0]));
    roof.push(P(box(0.1, 0.1, UB * 2 + 0.06), '#4A2F1F', [-UB, NY + 0.18, 0]));
    // mustaka emas di puncak
    const TOP = NY + 0.18 + UH;
    roof.push(P(cyl(0.08, 0.12, 0.16, 6), '#B8860B', [0, TOP + 0.04, 0]));
    roof.push(P(ico(0.13, 0), '#D4A017', [0, TOP + 0.18, 0]));
    roof.push(P(cone(0.06, 0.24, 5), '#D4A017', [0, TOP + 0.38, 0]));
    // atap beranda tropis (ikut memudar)
    roof.push(P(box(4.7, 0.11, 1.5), '#8A5A3A', [0, 1.74, 2.7], [-0.26, 0, 0]));
    for (let i = 1; i < 4; i++) roof.push(P(box(4.7, 0.03, 0.05), '#6E4529', [0, 1.81 - i * 0.1, 2.0 + i * 0.36], [-0.26, 0, 0]));
    roof.push(P(box(4.74, 0.12, 0.1), '#4A2F1F', [0, 1.55, 3.42], [-0.26, 0, 0]));
    // beranda: dek kayu di atas alas batu alam
    porch.push(P(box(4.5, 0.12, 1.22), '#8E8A84', [0, 0.06, 2.62]));
    for (let i = 0; i < 9; i++) porch.push(P(box(0.46, 0.11, 0.05), i % 2 ? '#7F7B74' : '#A39F98', [-2.0 + i * 0.5, 0.06, 3.24]));
    porch.push(P(box(4.3, 0.03, 1.08), '#B07A45', [0, 0.125, 2.6]));
    for (let i = 0; i < 7; i++) porch.push(P(box(4.28, 0.012, 0.13), i % 2 ? '#9C6A3B' : '#C08850', [0, 0.146, 2.12 + i * 0.155]));
    // tangga batu
    porch.push(P(box(1.9, 0.07, 0.3), '#9E9A93', [0, 0.035, 3.38]));
    porch.push(P(box(1.7, 0.04, 0.26), '#B3AEA6', [0, 0.02, 3.62]));
    // tiang beranda + pagar beranda (sisi kiri/kanan & depan, tengah terbuka untuk tangga)
    for (const x of [-2.12, -1.12, 1.12, 2.12]) {
      porch.push(P(box(0.14, 1.48, 0.14), '#5A3E2B', [x, 0.88, 3.12]));
      porch.push(P(box(0.24, 0.12, 0.24), '#8E8A84', [x, 0.2, 3.12]));
    }
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ang = Math.atan2(x1 - x0, z1 - z0);
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      porch.push(P(box(0.07, 0.07, len), '#6D4C33', [mx, 0.7, mz], [0, ang, 0]));
      porch.push(P(box(0.05, 0.05, len), '#6D4C33', [mx, 0.38, mz], [0, ang, 0]));
      const n = Math.max(2, Math.round(len / 0.22));
      for (let i = 1; i < n; i++) {
        const t = i / n;
        porch.push(P(box(0.04, 0.52, 0.04), '#8B5A2B', [x0 + (x1 - x0) * t, 0.42, z0 + (z1 - z0) * t]));
      }
    };
    rail(-2.12, 2.08, -2.12, 3.12);
    rail(2.12, 2.08, 2.12, 3.12);
    rail(-2.12, 3.12, -1.12, 3.12);
    rail(1.12, 3.12, 2.12, 3.12);
    // lampu teras gantung (rangka; kaca menyala ada di geometri kaca kebun)
    for (const x of HOUSE_T3_LAMPS) {
      porch.push(P(cyl(0.008, 0.008, 0.28, 3), '#2B2B2B', [x, 1.5, 2.86]));
      porch.push(P(cyl(0.11, 0.07, 0.06, 6), '#2B2B2B', [x, 1.34, 2.86]));
      porch.push(P(cyl(0.06, 0.1, 0.05, 6), '#2B2B2B', [x, 1.08, 2.86]));
    }
    // palem dalam pot batu di sudut beranda (dekat dinding) + keset + pot bunga di tangga
    porch.push(...pottedPalm(-1.92, 2.22, 0.14));
    porch.push(...pottedPalm(1.92, 2.22, 0.14));
    porch.push(P(box(0.9, 0.012, 0.45), '#C9A66B', [0, 0.156, 2.35]));
    porch.push(...flowerPot(-0.85, 0.0, 3.5, '#E63946', '#8E8A84', 0.7));
    porch.push(...flowerPot(0.85, 0.0, 3.5, '#FFC83D', '#8E8A84', 0.7));
  }
  return {
    floor: base.floor,
    interior: base.interior,
    porch: mergeParts(porch),
    door: base.door,
    walls: { back: mergeParts(back), front: mergeParts(front), left: mergeParts(left), right: mergeParts(right) },
    roof: mergeParts(roof),
    lampGlass: base.lampGlass,
  };
};

/** posisi x lokal lampu teras Vila Tropis (kaca menyala malam) */
const HOUSE_T3_LAMPS = [-0.62, 0.62];
/** Kaca lampu teras (lokal rumah) — digabung ke geometri kaca kebun (1 draw call, menyala malam) */
const getHouseLampGlassLocal = (tier: BuildingTier): THREE.BufferGeometry | null =>
  tier === 3 ? cached('house_t3_glass', () => mergeParts(HOUSE_T3_LAMPS.map((x) => P(cyl(0.085, 0.07, 0.2, 6), '#FFFFFF', [x, 1.21, 2.86])))) : null;

// ============================================================================
// SUMUR & KOLAM (origin = pusat 2×2, x 22, z 23)
// ============================================================================
export interface WellGeometrySet {
  base: THREE.BufferGeometry;
  water: THREE.BufferGeometry;
  bucket: THREE.BufferGeometry;
}
let wellCache: WellGeometrySet | null = null;
export const getWellGeometry = (): WellGeometrySet => {
  if (wellCache) return wellCache;
  const parts: Part[] = [];
  const wx = -0.3;
  const wz = -0.3;
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + layer * 0.35;
      parts.push(
        P(new THREE.OctahedronGeometry(0.19, 0), (i + layer) % 3 === 0 ? '#9EA3A8' : (i + layer) % 3 === 1 ? '#B4B8BC' : '#8A8F94', [wx + Math.cos(a) * 0.52, 0.13 + layer * 0.24, wz + Math.sin(a) * 0.52], [a, a, 0], [1.3, 0.95, 1]),
      );
    }
  }
  parts.push(P(cyl(0.48, 0.48, 0.5, 14), '#3A3A3A', [wx, 0.2, wz]));
  // Atap pelana "/\" (seperti atap rumah): dua papan miring naik ke bubungan di tengah (z = wz).
  // Papan belakang (−z) diputar −ROOF_TILT dan papan depan (+z) +ROOF_TILT sehingga tepi dalamnya
  // NAIK dan bertemu rapat di puncak (sebelumnya tandanya terbalik → membentuk "\/").
  const ROOF_TILT = 0.6; // kemiringan papan (rad)
  const ROOF_HALF = 0.35; // setengah lebar papan (sumbu z lokal; box 0.7)
  const ROOF_T = 0.07; // tebal papan
  const ROOF_Z = 0.26; // jarak pusat papan dari bubungan
  const ROOF_Y = 1.655; // tinggi pusat papan
  const sinT = Math.sin(ROOF_TILT);
  const cosT = Math.cos(ROOF_TILT);
  const tanT = Math.tan(ROOF_TILT);
  // sisi BAWAH atap tepat di garis bubungan → puncak tiang (tidak melayang, tidak tembus ke atas)
  const roofUnder = ROOF_Y + (ROOF_HALF * sinT - (ROOF_T / 2) * cosT) - ((ROOF_T / 2) * sinT + ROOF_HALF * cosT - ROOF_Z) * tanT;
  // sisi ATAS atap di garis bubungan → balok bubungan duduk di puncak, menutup sambungan kedua papan
  const roofApex = ROOF_Y + ((ROOF_T / 2) * cosT + ROOF_HALF * sinT) - (ROOF_HALF * cosT - (ROOF_T / 2) * sinT - ROOF_Z) * tanT;
  // tiang (di bawah bubungan, x ±0.62) & engkol timba
  parts.push(P(box(0.09, roofUnder, 0.09), '#7C4A21', [wx - 0.62, roofUnder / 2, wz]));
  parts.push(P(box(0.09, roofUnder, 0.09), '#7C4A21', [wx + 0.62, roofUnder / 2, wz]));
  parts.push(P(cyl(0.05, 0.05, 1.3, 6), '#8B5A2B', [wx, 1.25, wz], [0, 0, Math.PI / 2]));
  parts.push(P(cyl(0.07, 0.07, 0.3, 8), '#C9A66B', [wx, 1.25, wz], [0, 0, Math.PI / 2]));
  parts.push(P(box(0.05, 0.2, 0.05), '#7C4A21', [wx + 0.72, 1.18, wz + 0.08]));
  parts.push(P(box(1.6, ROOF_T, ROOF_HALF * 2), '#C8553D', [wx, ROOF_Y, wz - ROOF_Z], [-ROOF_TILT, 0, 0]));
  parts.push(P(box(1.6, ROOF_T, ROOF_HALF * 2), '#D35435', [wx, ROOF_Y, wz + ROOF_Z], [ROOF_TILT, 0, 0]));
  parts.push(P(box(1.65, 0.08, 0.1), '#8E3420', [wx, roofApex + 0.005, wz]));
  // kolam kecil
  const px = 0.42;
  const pz = 0.45;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(P(new THREE.OctahedronGeometry(0.13, 0), i % 2 ? '#A7ABAF' : '#C3C6C9', [px + Math.cos(a) * 0.46, 0.05, pz + Math.sin(a) * 0.4], [0, a + 0.4, 0], [1.25, 0.6, 1]));
  }
  parts.push(P(cyl(0.44, 0.44, 0.04, 14), '#2C6E7F', [px, 0.01, pz], undefined, [1, 1, 0.88]));
  parts.push(P(cyl(0.08, 0.08, 0.01, 10), '#4CAF50', [px + 0.15, 0.075, pz - 0.05]));
  parts.push(P(ico(0.03, 0), '#F48FB1', [px + 0.15, 0.1, pz - 0.05]));
  parts.push(P(cyl(0.011, 0.011, 0.36, 3), '#6B8E23', [px - 0.38, 0.2, pz + 0.22]));
  parts.push(P(cyl(0.011, 0.011, 0.3, 3), '#6B8E23', [px - 0.34, 0.17, pz + 0.28]));
  parts.push(P(box(0.05, 0.12, 0.03), '#6D4C33', [px - 0.38, 0.4, pz + 0.22]));

  wellCache = {
    base: mergeParts(parts),
    water: mergeParts([
      P(cyl(0.42, 0.42, 0.02, 14), '#FFFFFF', [wx, 0.36, wz]),
      P(cyl(0.4, 0.4, 0.02, 14), '#FFFFFF', [px, 0.07, pz], undefined, [1, 1, 0.88]),
    ]),
    bucket: mergeParts([
      P(cyl(0.012, 0.012, 0.55, 3), '#C9A66B', [0, -0.28, 0]),
      P(cyl(0.11, 0.085, 0.16, 8), '#8D6E63', [0, -0.62, 0]),
      P(torus(0.1, 0.012, 4, 10), '#5D4037', [0, -0.54, 0], [Math.PI / 2, 0, 0]),
      P(cyl(0.09, 0.09, 0.01, 8), '#3EC5E8', [0, -0.56, 0]),
    ]),
  };
  return wellCache;
};

// ============================================================================
// KIOS PASAR 3×2 (origin = pusat tapak x 23.5, z 35), menghadap +z (jalan)
// ============================================================================
export interface KioskGeometrySet {
  base: THREE.BufferGeometry;
  stripesMain: THREE.BufferGeometry;
  stripesAlt: THREE.BufferGeometry;
  /** v1.8 — kaca lampu kios (lokal kios), null untuk Tier 1 */
  glass: THREE.BufferGeometry | null;
}
/**
 * Tata letak papan nama kios per tier (koordinat dunia) — dipakai atlas papan (FarmStructures)
 * dan bingkai papan di geometri statis agar selalu pas.
 */
export interface KioskSignLayout {
  signY: number;
  signZ: number;
  signTilt: number;
  statusX: number;
  statusY: number;
  statusZ: number;
}
export const KIOSK_SIGN: Record<BuildingTier, KioskSignLayout> = {
  1: { signY: 2.95, signZ: 35.595, signTilt: -0.12, statusX: 22.08, statusY: 1.55, statusZ: 36.05 },
  2: { signY: 3.12, signZ: 35.72, signTilt: -0.12, statusX: 21.84, statusY: 1.55, statusZ: 36.08 },
  3: { signY: 3.02, signZ: 36.47, signTilt: -0.1, statusX: 21.7, statusY: 1.5, statusZ: 36.24 },
};
const kioskCache = new Map<BuildingTier, KioskGeometrySet>();
export const getKioskGeometry = (tier: BuildingTier = 1): KioskGeometrySet => {
  const hit = kioskCache.get(tier);
  if (hit) return hit;
  const set = tier === 1 ? buildKioskTier1() : tier === 2 ? buildKioskTier2() : buildKioskTier3();
  kioskCache.set(tier, set);
  return set;
};

const buildKioskTier1 = (): KioskGeometrySet => {
  const parts: Part[] = [
    P(box(3.0, 0.12, 2.0), '#A66A38', [0, 0.06, 0]),
    P(box(2.9, 0.86, 0.5), '#B97A45', [0, 0.55, 0.62]),
    P(box(3.0, 0.08, 0.62), '#D9A066', [0, 1.0, 0.62]),
    P(box(2.92, 0.06, 0.06), '#7C4A21', [0, 0.35, 0.88]),
    P(box(2.92, 0.06, 0.06), '#7C4A21', [0, 0.75, 0.88]),
    // tiang
    P(box(0.12, 2.2, 0.12), '#7C4A21', [-1.42, 1.1, 0.92]),
    P(box(0.12, 2.2, 0.12), '#7C4A21', [1.42, 1.1, 0.92]),
    P(box(0.12, 2.6, 0.12), '#7C4A21', [-1.42, 1.3, -0.92]),
    P(box(0.12, 2.6, 0.12), '#7C4A21', [1.42, 1.3, -0.92]),
    // rak miring belakang
    P(box(2.6, 0.08, 0.7), '#A66A38', [0, 0.9, -0.5], [0.45, 0, 0]),
    P(box(2.6, 0.08, 0.7), '#A66A38', [0, 1.45, -0.62], [0.45, 0, 0]),
  ];
  // Peti buah di counter & rak
  const crateColors = ['#E8372C', '#FF8A1F', '#FFB300', '#2F8F4E', '#E91E63', '#9BD770'];
  const crate = (x: number, y: number, z: number, tilt: number, color: string) => {
    parts.push(P(box(0.62, 0.2, 0.42), '#C08850', [x, y, z], [tilt, 0, 0]));
    parts.push(P(box(0.64, 0.04, 0.44), '#8B5A2B', [x, y + 0.08, z], [tilt, 0, 0]));
    for (let i = 0; i < 6; i++) {
      const fx = x - 0.2 + (i % 3) * 0.2;
      const fz = z - 0.08 + Math.floor(i / 3) * 0.16;
      parts.push(P(new THREE.OctahedronGeometry(0.08, 0), color, [fx, y + 0.15 - Math.floor(i / 3) * tilt * 0.12, fz], [0, i * 0.7, 0], [1, 0.85, 1]));
    }
  };
  crate(-0.85, 1.12, 0.62, 0, crateColors[0]);
  crate(0, 1.12, 0.62, 0, crateColors[3]);
  crate(0.85, 1.12, 0.62, 0, crateColors[2]);
  crate(-0.8, 1.02, -0.45, 0.45, crateColors[1]);
  crate(0.0, 1.02, -0.45, 0.45, crateColors[4]);
  crate(0.8, 1.02, -0.45, 0.45, crateColors[5]);
  crate(-0.6, 1.56, -0.58, 0.45, crateColors[2]);
  crate(0.4, 1.56, -0.58, 0.45, crateColors[0]);
  // semangka besar di depan & timbangan
  parts.push(P(sph(0.22, 10, 8), '#2D6A4F', [-1.75, 0.22, 0.9], undefined, [1, 0.85, 1.2]));
  parts.push(P(sph(0.18, 10, 8), '#2D6A4F', [1.75, 0.2, 0.75], undefined, [1, 0.85, 1.2]));
  parts.push(P(cyl(0.16, 0.18, 0.06, 10), '#B0BEC5', [1.05, 1.07, 0.5]));
  parts.push(P(box(0.08, 0.16, 0.08), '#78909C', [1.05, 1.0, 0.5]));
  // papan harga (kapur)
  parts.push(P(box(0.5, 0.6, 0.05), '#2E3B32', [-1.8, 0.62, 1.1], [-0.15, 0.3, 0]));
  parts.push(P(box(0.56, 0.66, 0.03), '#8B5A2B', [-1.8, 0.62, 1.08], [-0.15, 0.3, 0]));
  parts.push(P(box(0.04, 0.6, 0.04), '#7C4A21', [-1.8, 0.3, 0.98]));

  // Kanopi bergaris: 8 strip miring menurun ke depan
  const mainParts: Part[] = [];
  const altParts: Part[] = [];
  const stripes = 8;
  const width = 3.3 / stripes;
  const tilt = 0.32;
  for (let i = 0; i < stripes; i++) {
    const x = -1.65 + width * (i + 0.5);
    const target = i % 2 === 0 ? mainParts : altParts;
    target.push(P(box(width, 0.07, 2.35), '#FFFFFF', [x, 2.45, 0.05], [tilt, 0, 0]));
    // valance bergelombang di depan
    target.push(P(cyl(width / 2, width / 2, 0.06, 10, ), '#FFFFFF', [x, 2.02, 1.18], [Math.PI / 2, 0, 0], [1, 1, 1]));
    target.push(P(box(width, 0.2, 0.06), '#FFFFFF', [x, 2.12, 1.18]));
  }
  return { base: mergeParts(parts), stripesMain: mergeParts(mainParts), stripesAlt: mergeParts(altParts), glass: null };
};

// ----------------------------------------------------------------------------
// v1.8 — Kios Tier 2 (Kios Buah Lebar) & Tier 3 (Pasar Mini Tropis)
// Tetap 1 geometri statis + 1 geometri tenda 2 warna (ikut warna tema Mode Dekor) + kaca lampu
// (digabung ke kaca kebun) → TIDAK menambah draw call.
// ----------------------------------------------------------------------------
const CRATE_COLORS = ['#E8372C', '#FF8A1F', '#FFB300', '#2F8F4E', '#E91E63', '#9BD770', '#FFC83D', '#7A5A2E'];
/** Peti buah penuh (fruits = jumlah buah, ditumpuk 2 lapis bila penuh) */
const fullCrate = (parts: Part[], x: number, y: number, z: number, tilt: number, color: string, wide = 0.62, heaped = false) => {
  parts.push(P(box(wide, 0.2, 0.42), '#C08850', [x, y, z], [tilt, 0, 0]));
  parts.push(P(box(wide + 0.02, 0.04, 0.44), '#8B5A2B', [x, y + 0.08, z], [tilt, 0, 0]));
  parts.push(P(box(wide + 0.02, 0.03, 0.03), '#8B5A2B', [x, y - 0.02, z + 0.21], [tilt, 0, 0]));
  const cols = Math.max(3, Math.round(wide / 0.2));
  for (let i = 0; i < cols * 2; i++) {
    const fx = x - ((cols - 1) * 0.2) / 2 + (i % cols) * 0.2;
    const fz = z - 0.08 + Math.floor(i / cols) * 0.16;
    parts.push(P(new THREE.OctahedronGeometry(0.085, 0), color, [fx, y + 0.15 - Math.floor(i / cols) * tilt * 0.12, fz], [0, i * 0.7, 0], [1, 0.85, 1]));
  }
  if (heaped) for (let i = 0; i < cols - 1; i++) parts.push(P(new THREE.OctahedronGeometry(0.08, 0), color, [x - ((cols - 2) * 0.2) / 2 + i * 0.2, y + 0.26, z], [0, i, 0], [1, 0.85, 1]));
};
/** Bohlam gantung: rangka + kabel (statis); kaca bulat (menyala) dikembalikan terpisah */
const hangingBulb = (parts: Part[], glass: Part[], x: number, y: number, z: number, cord = 0.18) => {
  parts.push(P(cyl(0.008, 0.008, cord, 3), '#2B2B2B', [x, y + 0.1 + cord / 2, z]));
  parts.push(P(cyl(0.035, 0.05, 0.05, 6), '#2B2B2B', [x, y + 0.1, z]));
  glass.push(P(sph(0.085, 6, 4), '#FFFFFF', [x, y, z]));
};

const buildKioskTier2 = (): KioskGeometrySet => {
  const parts: Part[] = [];
  const glass: Part[] = [];
  const HW = 1.68; // setengah lebar (lebih lebar dari Tier 1: 1,5)
  parts.push(P(box(HW * 2 + 0.1, 0.12, 2.12), '#A66A38', [0, 0.06, 0]));
  parts.push(P(box(HW * 2 - 0.3, 0.06, 0.3), '#8B5A2B', [0, 0.03, 1.2]));
  // meja pajangan depan: panel papan + kantong peti
  parts.push(P(box(HW * 2 - 0.06, 0.86, 0.52), '#B97A45', [0, 0.55, 0.62]));
  for (let i = 0; i < 6; i++) parts.push(P(box(0.04, 0.8, 0.02), '#9C6235', [-HW + 0.35 + i * ((HW * 2 - 0.7) / 5), 0.55, 0.885]));
  parts.push(P(box(HW * 2 + 0.06, 0.09, 0.66), '#D9A066', [0, 1.0, 0.62]));
  parts.push(P(box(HW * 2 - 0.02, 0.06, 0.06), '#7C4A21', [0, 0.32, 0.9]));
  // tiang
  for (const x of [-HW + 0.02, HW - 0.02]) {
    parts.push(P(box(0.13, 2.36, 0.13), '#7C4A21', [x, 1.18, 0.95]));
    parts.push(P(box(0.13, 2.7, 0.13), '#7C4A21', [x, 1.35, -0.95]));
  }
  // rak belakang 2 tingkat (penuh)
  parts.push(P(box(HW * 2 - 0.2, 0.08, 0.72), '#A66A38', [0, 0.92, -0.48], [0.45, 0, 0]));
  parts.push(P(box(HW * 2 - 0.2, 0.08, 0.72), '#A66A38', [0, 1.48, -0.62], [0.45, 0, 0]));
  // meja penuh peti buah (4 peti di meja + 4 + 3 di rak)
  [-1.2, -0.4, 0.4, 1.2].forEach((x, i) => fullCrate(parts, x, 1.13, 0.62, 0, CRATE_COLORS[i], 0.72, true));
  [-1.15, -0.38, 0.38, 1.15].forEach((x, i) => fullCrate(parts, x, 1.04, -0.45, 0.45, CRATE_COLORS[i + 4], 0.7));
  [-0.85, 0, 0.85].forEach((x, i) => fullCrate(parts, x, 1.58, -0.58, 0.45, CRATE_COLORS[(i * 3 + 1) % 8], 0.74));
  // peti bertumpuk di lantai depan kiri-kanan
  for (const sx of [-1, 1]) {
    fullCrate(parts, sx * 1.4, 0.18, 1.12, 0, sx < 0 ? '#2F8F4E' : '#FF8A1F', 0.5);
    parts.push(P(sph(0.2, 8, 6), '#2D6A4F', [sx * 1.92, 0.2, 0.7], undefined, [1, 0.85, 1.2]));
  }
  // timbangan & papan harga kapur
  parts.push(P(cyl(0.16, 0.18, 0.06, 6), '#B0BEC5', [1.25, 1.07, 0.35]));
  parts.push(P(box(0.08, 0.16, 0.08), '#78909C', [1.25, 1.0, 0.35]));
  parts.push(P(box(0.5, 0.6, 0.05), '#2E3B32', [-2.05, 0.62, 1.05], [-0.15, 0.3, 0]));
  parts.push(P(box(0.56, 0.66, 0.03), '#8B5A2B', [-2.05, 0.62, 1.03], [-0.15, 0.3, 0]));
  parts.push(P(box(0.04, 0.6, 0.04), '#7C4A21', [-2.05, 0.3, 0.93]));
  // papan nama kayu berbingkai (plat atlas pas di dalam bingkai)
  const sg = KIOSK_SIGN[2];
  const sy = sg.signY;
  const sz = sg.signZ - 35 - 0.05;
  parts.push(P(box(2.46, 0.78, 0.08), '#6D4426', [0, sy, sz], [sg.signTilt, 0, 0]));
  parts.push(P(box(2.62, 0.1, 0.12), '#4E2F18', [0, sy + 0.42, sz], [sg.signTilt, 0, 0]));
  parts.push(P(box(2.62, 0.1, 0.12), '#4E2F18', [0, sy - 0.42, sz], [sg.signTilt, 0, 0]));
  for (const x of [-1.27, 1.27]) {
    parts.push(P(box(0.1, 0.92, 0.12), '#4E2F18', [x, sy, sz], [sg.signTilt, 0, 0]));
    parts.push(P(ico(0.08, 0), '#E9C46A', [x, sy + 0.5, sz]));
    parts.push(P(box(0.07, 0.5, 0.07), '#7C4A21', [x * 0.8, sy - 0.62, sz - 0.08]));
  }
  // bingkai papan BUKA/TUTUP
  parts.push(P(box(0.74, 0.42, 0.05), '#7C4A21', [sg.statusX - 23.5, sg.statusY, sg.statusZ - 35 - 0.03]));
  // lampu kios: 2 bohlam di bawah tenda + 1 lampu meja
  hangingBulb(parts, glass, -0.85, 1.98, 1.02);
  hangingBulb(parts, glass, 0.85, 1.98, 1.02);
  // tenda bergaris lebih lebar (10 strip) + valance bergelombang
  const mainParts: Part[] = [];
  const altParts: Part[] = [];
  const stripes = 10;
  const span = HW * 2 + 0.5;
  const width = span / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = -span / 2 + width * (i + 0.5);
    const target = i % 2 === 0 ? mainParts : altParts;
    target.push(P(box(width, 0.08, 2.5), '#FFFFFF', [x, 2.55, 0.06], [0.32, 0, 0]));
    target.push(P(cyl(width / 2, width / 2, 0.06, 6), '#FFFFFF', [x, 2.06, 1.24], [Math.PI / 2, 0, 0]));
    target.push(P(box(width, 0.22, 0.06), '#FFFFFF', [x, 2.17, 1.24]));
    // sisi tenda (penutup samping) di dua strip terluar
    if (i === 0 || i === stripes - 1) target.push(P(box(0.05, 0.36, 2.2), '#FFFFFF', [x + (i === 0 ? -width / 2 : width / 2), 2.3, 0.1], [0.32, 0, 0]));
  }
  return { base: mergeParts(parts), stripesMain: mergeParts(mainParts), stripesAlt: mergeParts(altParts), glass: mergeParts(glass) };
};

const buildKioskTier3 = (): KioskGeometrySet => {
  const parts: Part[] = [];
  const glass: Part[] = [];
  const mainParts: Part[] = [];
  const altParts: Part[] = [];
  const HW = 1.82;
  // lantai ubin batu alam dengan tepi batu
  parts.push(P(box(HW * 2 + 0.12, 0.14, 2.26), '#9E9A93', [0, 0.07, 0]));
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 3; j++) parts.push(P(box(0.56, 0.012, 0.62), (i + j) % 2 ? '#D8C8AE' : '#C9B79C', [-HW + 0.34 + i * 0.6, 0.146, -0.72 + j * 0.68]));
  parts.push(P(box(HW * 2 - 0.4, 0.08, 0.32), '#8A867F', [0, 0.04, 1.27]));
  // meja depan anyaman bambu + daun meja kayu gelap
  parts.push(P(box(HW * 2 - 0.1, 0.86, 0.54), '#D9B26F', [0, 0.57, 0.66]));
  for (let i = 0; i < 9; i++) parts.push(P(box(HW * 2 - 0.08, 0.035, 0.02), i % 2 ? '#C49A55' : '#E6C27F', [0, 0.2 + i * 0.085, 0.935]));
  parts.push(P(box(HW * 2 + 0.06, 0.1, 0.68), '#6D4C33', [0, 1.04, 0.66]));
  // tiang (4) & balok tengah penopang tenda ganda
  for (const x of [-HW + 0.02, HW - 0.02]) {
    parts.push(P(box(0.14, 2.42, 0.14), '#5A3E2B', [x, 1.21, 1.05]));
    parts.push(P(box(0.14, 2.6, 0.14), '#5A3E2B', [x, 1.3, -1.0]));
  }
  parts.push(P(box(0.12, 2.42, 0.12), '#5A3E2B', [0, 1.21, -1.0]));
  parts.push(P(box(HW * 2, 0.12, 0.12), '#5A3E2B', [0, 2.42, 1.05]));
  parts.push(P(box(HW * 2, 0.12, 0.12), '#5A3E2B', [0, 2.42, -1.0]));
  // rak pajangan bertingkat (3 anak tangga) penuh peti
  for (let k = 0; k < 3; k++) {
    const y = 0.5 + k * 0.42;
    const z = -0.2 - k * 0.3;
    parts.push(P(box(HW * 2 - 0.3, 0.08, 0.34), '#8B5A2B', [0, y, z]));
    parts.push(P(box(HW * 2 - 0.3, y, 0.06), '#7C4A21', [0, y / 2, z - 0.17]));
    const n = 4 - (k === 2 ? 1 : 0);
    for (let i = 0; i < n; i++) fullCrate(parts, -((n - 1) * 0.84) / 2 + i * 0.84, y + 0.13, z, 0, CRATE_COLORS[(i + k * 3) % 8], 0.66, k === 0);
  }
  // meja depan: 5 peti penuh
  [-1.36, -0.68, 0, 0.68, 1.36].forEach((x, i) => fullCrate(parts, x, 1.17, 0.66, 0, CRATE_COLORS[(i * 2 + 1) % 8], 0.6, true));
  // meja samping depan + tumpukan kelapa, semangka, pisang gantung
  for (const sx of [-1, 1]) {
    parts.push(P(box(0.6, 0.5, 0.44), '#B07A45', [sx * 1.62, 0.39, 1.38]));
    fullCrate(parts, sx * 1.62, 0.72, 1.38, 0, sx < 0 ? '#FFB300' : '#E91E63', 0.54, true);
  }
  [[-2.12, 0.18, 0.3], [-2.22, 0.18, 0.62], [-2.08, 0.4, 0.46]].forEach(([x, y, z]) => parts.push(P(ico(0.17, 0), '#7A5A2E', [x, y, z])));
  parts.push(P(sph(0.22, 8, 6), '#2D6A4F', [2.12, 0.22, 0.5], undefined, [1, 0.85, 1.2]));
  for (const x of [-1.1, 1.1]) {
    parts.push(P(cyl(0.008, 0.008, 0.3, 3), '#5D4037', [x, 2.2, 0.2]));
    for (let i = 0; i < 5; i++) parts.push(P(cyl(0.03, 0.025, 0.24, 5), '#FFD54F', [x + (i - 2) * 0.05, 1.96, 0.2 + (i % 2) * 0.04], [0, 0, (i - 2) * 0.25]));
  }
  // papan nama berbingkai ukir emas di depan (plat atlas pas di dalamnya)
  const sg = KIOSK_SIGN[3];
  const sy = sg.signY;
  const sz = sg.signZ - 35 - 0.05;
  parts.push(P(box(2.42, 0.74, 0.08), '#5A3E2B', [0, sy, sz], [sg.signTilt, 0, 0]));
  parts.push(P(box(2.56, 0.08, 0.11), '#D4A017', [0, sy + 0.39, sz], [sg.signTilt, 0, 0]));
  parts.push(P(box(2.56, 0.08, 0.11), '#D4A017', [0, sy - 0.39, sz], [sg.signTilt, 0, 0]));
  for (const x of [-1.25, 1.25]) {
    parts.push(P(box(0.08, 0.86, 0.11), '#D4A017', [x, sy, sz], [sg.signTilt, 0, 0]));
    parts.push(P(box(0.06, 0.62, 0.06), '#5A3E2B', [x * 0.7, sy - 0.62, sz - 0.04]));
  }
  parts.push(P(box(0.74, 0.42, 0.05), '#5A3E2B', [sg.statusX - 23.5, sg.statusY, sg.statusZ - 35 - 0.03]));
  // ---------- tenda ganda berhias (sisi bergantian warna utama/kedua tema)
  const y0 = 2.48;
  const tentH = 0.82;
  const hd = 1.36;
  const cz = 0.02;
  [-0.92, 0.92].forEach((cx, ti) => {
    const hw = 0.94;
    const apex: V3 = [cx, y0 + tentH, cz];
    const inside: V3 = [cx, y0 + tentH * 0.3, cz];
    const c = [
      [cx - hw, y0, cz + hd],
      [cx + hw, y0, cz + hd],
      [cx + hw, y0, cz - hd],
      [cx - hw, y0, cz - hd],
    ] as V3[];
    for (let f = 0; f < 4; f++) {
      const a = c[f];
      const b = c[(f + 1) % 4];
      // tiap sisi dibagi 2 segitiga → belang 2 warna per sisi
      const mid: V3 = [(a[0] + b[0]) / 2, y0, (a[2] + b[2]) / 2];
      ((f + ti) % 2 === 0 ? mainParts : altParts).push(triPart(a, mid, apex, '#FFFFFF', inside));
      ((f + ti) % 2 === 0 ? altParts : mainParts).push(triPart(mid, b, apex, '#FFFFFF', inside));
    }
    // valance bergelombang depan & belakang
    for (const zf of [cz + hd, cz - hd]) {
      for (let i = 0; i < 5; i++) {
        const x = cx - hw + (hw * 2 * (i + 0.5)) / 5;
        (i % 2 === 0 ? altParts : mainParts).push(P(cyl(0.19, 0.19, 0.05, 6), '#FFFFFF', [x, y0 - 0.06, zf], [Math.PI / 2, 0, 0]));
      }
    }
    // finial emas di puncak
    parts.push(P(cyl(0.025, 0.025, 0.3, 4), '#5A3E2B', [cx, y0 + tentH + 0.1, cz]));
    parts.push(P(ico(0.08, 0), '#D4A017', [cx, y0 + tentH + 0.27, cz]));
    // bendera kecil di puncak
    mainParts.push(P(box(0.2, 0.12, 0.015), '#FFFFFF', [cx + 0.11, y0 + tentH + 0.2, cz]));
  });
  // untaian bendera segitiga (bunting) di depan antartiang
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const x = -HW + t * HW * 2;
    const y = 2.3 - Math.sin(t * Math.PI) * 0.12;
    (i % 2 ? altParts : mainParts).push(P(cone(0.09, 0.18, 3), '#FFFFFF', [x, y - 0.08, 1.12], [Math.PI, 0, 0]));
  }
  parts.push(P(box(HW * 2, 0.015, 0.015), '#3E2A1E', [0, 2.29, 1.12]));
  // lampu gantung hangat: untaian bohlam depan + 2 lentera belakang
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    hangingBulb(parts, glass, -HW + 0.15 + t * (HW * 2 - 0.3), 2.04 - Math.sin(t * Math.PI) * 0.1, 1.2, 0.12);
  }
  for (const x of [-0.95, 0.95]) {
    parts.push(P(cyl(0.008, 0.008, 0.3, 3), '#2B2B2B', [x, 2.27, -0.55]));
    parts.push(P(cyl(0.12, 0.08, 0.06, 6), '#3E2A1E', [x, 2.1, -0.55]));
    parts.push(P(cyl(0.07, 0.11, 0.05, 6), '#3E2A1E', [x, 1.82, -0.55]));
    glass.push(P(cyl(0.09, 0.075, 0.22, 6), '#FFFFFF', [x, 1.96, -0.55]));
  }
  return { base: mergeParts(parts), stripesMain: mergeParts(mainParts), stripesAlt: mergeParts(altParts), glass: mergeParts(glass) };
};

// ============================================================================
// KARAKTER (petani & NPC) — bagian tubuh terpisah agar bisa dianimasikan
// ============================================================================
export interface CharacterGeometrySet {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  arm: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  basket?: THREE.BufferGeometry;
  can?: THREE.BufferGeometry;
}

export interface FarmerPalette {
  skin: string;
  shirt: string;
  overall: string;
  hat: string;
  hatBand: string;
  boots: string;
  hair: string;
  mustache?: boolean;
}

export const PLAYER_PALETTE: FarmerPalette = {
  skin: '#F2C29B',
  shirt: '#E5534B',
  overall: '#3D6FB6',
  hat: '#F2CC5B',
  hatBand: '#E63946',
  boots: '#6D4C33',
  hair: '#5A3A22',
};

export const PAK_TANI_PALETTE: FarmerPalette = {
  skin: '#D9A27A',
  shirt: '#FFFFFF',
  overall: '#4E7D3A',
  hat: '#E3B94B',
  hatBand: '#7C4A21',
  boots: '#4E342E',
  hair: '#DADADA',
  mustache: true,
};

const charCache = new Map<string, CharacterGeometrySet>();

const headParts = (skin: string, hair: string): Part[] => [
  P(sph(0.26, 14, 12), skin, [0, 0, 0]),
  P(sph(0.06, 8, 6), skin, [0, -0.02, 0.25]),
  P(sph(0.055, 10, 8), '#1E1E1E', [-0.1, 0.04, 0.22], undefined, [1, 1.25, 0.6]),
  P(sph(0.055, 10, 8), '#1E1E1E', [0.1, 0.04, 0.22], undefined, [1, 1.25, 0.6]),
  P(sph(0.018, 6, 5), '#FFFFFF', [-0.085, 0.07, 0.255]),
  P(sph(0.018, 6, 5), '#FFFFFF', [0.115, 0.07, 0.255]),
  P(sph(0.05, 8, 6), '#FF9AA2', [-0.17, -0.06, 0.18], undefined, [1, 0.6, 0.4]),
  P(sph(0.05, 8, 6), '#FF9AA2', [0.17, -0.06, 0.18], undefined, [1, 0.6, 0.4]),
  P(torus(0.055, 0.014, 4, 8, Math.PI), '#8B3A3A', [0, -0.09, 0.235], [0.25, 0, Math.PI], [1, 0.8, 1]),
  P(sph(0.27, 12, 10), hair, [0, 0.05, -0.04], undefined, [1, 0.92, 0.95]),
  P(sph(0.05, 6, 5), skin, [-0.26, 0, 0], undefined, [0.6, 1, 1]),
  P(sph(0.05, 6, 5), skin, [0.26, 0, 0], undefined, [0.6, 1, 1]),
];

export const getFarmerGeometry = (pal: FarmerPalette): CharacterGeometrySet => {
  const key = `farmer:${Object.values(pal).join('|')}`;
  const hit = charCache.get(key);
  if (hit) return hit;
  const head = headParts(pal.skin, pal.hair);
  // topi jerami lebar
  head.push(P(cyl(0.5, 0.52, 0.04, 16), pal.hat, [0, 0.16, 0], [0.08, 0, 0]));
  head.push(P(cyl(0.24, 0.28, 0.2, 14), pal.hat, [0, 0.28, -0.01]));
  head.push(P(cyl(0.285, 0.285, 0.06, 14), pal.hatBand, [0, 0.22, -0.01]));
  head.push(P(torus(0.5, 0.025, 4, 18), '#D9B04A', [0, 0.16, 0], [Math.PI / 2 + 0.08, 0, 0]));
  if (pal.mustache) {
    head.push(P(sph(0.06, 6, 5), '#EDEDED', [-0.05, -0.07, 0.24], [0, 0, 0.3], [1.3, 0.5, 0.6]));
    head.push(P(sph(0.06, 6, 5), '#EDEDED', [0.05, -0.07, 0.24], [0, 0, -0.3], [1.3, 0.5, 0.6]));
  }
  const torso: Part[] = [
    P(cyl(0.2, 0.24, 0.42, 12), pal.shirt, [0, 0.21, 0]),
    P(cyl(0.215, 0.25, 0.3, 12), pal.overall, [0, 0.12, 0]),
    P(box(0.24, 0.2, 0.06), pal.overall, [0, 0.33, 0.18]),
    P(box(0.05, 0.26, 0.04), pal.overall, [-0.1, 0.36, 0.17], [0.15, 0, 0]),
    P(box(0.05, 0.26, 0.04), pal.overall, [0.1, 0.36, 0.17], [0.15, 0, 0]),
    P(sph(0.025, 6, 5), '#FFC83D', [-0.1, 0.42, 0.205]),
    P(sph(0.025, 6, 5), '#FFC83D', [0.1, 0.42, 0.205]),
    P(box(0.12, 0.08, 0.02), '#2F5A96', [0, 0.28, 0.215]),
    P(cyl(0.08, 0.1, 0.06, 8), pal.skin, [0, 0.45, 0]),
  ];
  const arm: Part[] = [
    P(cyl(0.065, 0.075, 0.18, 8), pal.shirt, [0, -0.09, 0]),
    P(cyl(0.055, 0.06, 0.16, 8), pal.skin, [0, -0.24, 0]),
    P(sph(0.07, 8, 6), pal.skin, [0, -0.34, 0]),
  ];
  const leg: Part[] = [
    P(cyl(0.075, 0.07, 0.24, 8), pal.overall, [0, -0.12, 0]),
    P(box(0.13, 0.09, 0.2), pal.boots, [0, -0.27, 0.035]),
  ];
  const basket: Part[] = [
    P(cyl(0.2, 0.15, 0.3, 10), '#B07A3B', [0, 0, 0]),
    P(torus(0.2, 0.025, 4, 12), '#8B5A2B', [0, 0.15, 0], [Math.PI / 2, 0, 0]),
    P(torus(0.18, 0.015, 4, 12), '#8B5A2B', [0, 0.02, 0], [Math.PI / 2, 0, 0]),
    P(box(0.035, 0.36, 0.02), '#6D4C33', [-0.12, 0.06, 0.18], [0.35, 0, 0]),
    P(box(0.035, 0.36, 0.02), '#6D4C33', [0.12, 0.06, 0.18], [0.35, 0, 0]),
  ];
  const can: Part[] = [
    P(cyl(0.1, 0.11, 0.18, 10), '#4FB0D9', [0, 0, 0]),
    P(cyl(0.02, 0.025, 0.24, 5), '#3A93BC', [0, 0.04, 0.16], [1.0, 0, 0]),
    P(cyl(0.035, 0.02, 0.04, 6), '#2B7EA5', [0, 0.13, 0.26], [1.0, 0, 0]),
    P(torus(0.07, 0.012, 4, 10), '#3A93BC', [0, 0.12, -0.04], [0, Math.PI / 2, 0]),
  ];
  const set: CharacterGeometrySet = {
    torso: mergeParts(torso),
    head: mergeParts(head),
    arm: mergeParts(arm),
    leg: mergeParts(leg),
    basket: mergeParts(basket),
    can: mergeParts(can),
  };
  charCache.set(key, set);
  return set;
};

const npcLookKey = (raw: NpcLook): string => {
  const look = resolveLook(raw);
  return `${look.shirt}|${look.pants}|${look.skin}|${look.hair}|${look.hat}|${look.hatColor}|${look.glasses ? 'g' : ''}|${look.outfit ?? ''}|${look.gender}|${look.hairStyle}`;
};

export const getNpcGeometry = (raw: NpcLook): CharacterGeometrySet => {
  const key = `npc:${npcLookKey(raw)}`;
  const hit = charCache.get(key);
  if (hit) return hit;
  // v1.21: profil terpusat — gender & gaya rambut sama persis dengan ilustrasi 2D di etalase
  const look = resolveLook(raw);
  const female = look.gender === 'female';
  const head = headParts(look.skin, look.hair);
  if (female && look.hat !== 'scarf') {
    // bulu mata tipis (penanda wajah perempuan)
    head.push(P(box(0.05, 0.014, 0.01), '#1E1E1E', [-0.135, 0.105, 0.225], [0, 0, 0.45]));
    head.push(P(box(0.05, 0.014, 0.01), '#1E1E1E', [0.135, 0.105, 0.225], [0, 0, -0.45]));
  }
  if (look.hat === 'cap') {
    head.push(P(sph(0.275, 12, 8, ), look.hatColor, [0, 0.07, -0.02], undefined, [1, 0.75, 1]));
    head.push(P(box(0.3, 0.03, 0.2), look.hatColor, [0, 0.1, 0.25]));
  } else if (look.hat === 'straw') {
    head.push(P(cone(0.45, 0.28, 12), '#E8C25A', [0, 0.26, 0]));
  } else if (look.hat === 'scarf') {
    // kerudung/hijab: menutup kepala & leher (wajah tetap terbuka) — juntaian di dada ada di bagian torso
    head.push(P(sph(0.28, 12, 10), look.hatColor, [0, 0.04, -0.05], undefined, [1.02, 1, 0.98]));
    head.push(P(cyl(0.2, 0.25, 0.2, 12), look.hatColor, [0, -0.22, -0.02]));
  } else if (look.hat === 'peci') {
    // peci hitam
    head.push(P(cyl(0.235, 0.245, 0.15, 12), look.hatColor, [0, 0.25, -0.02], [-0.06, 0, 0]));
    head.push(P(cyl(0.23, 0.23, 0.02, 12), '#2E2E2E', [0, 0.33, -0.025], [-0.06, 0, 0]));
  } else if (look.hat === 'chef') {
    // v1.9 VIP Chef: topi koki putih tinggi menggembung
    head.push(P(cyl(0.25, 0.25, 0.16, 6), '#FFFFFF', [0, 0.25, -0.02]));
    head.push(P(sph(0.26, 8, 6), '#FFFFFF', [0, 0.46, -0.02], undefined, [1.12, 0.78, 1.12]));
    head.push(P(sph(0.13, 6, 4), '#F4F4F4', [0.14, 0.52, 0.06]));
    head.push(P(sph(0.13, 6, 4), '#F4F4F4', [-0.13, 0.5, -0.08]));
    head.push(P(openCyl(0.255, 0.255, 0.03, 6), '#E5E5E5', [0, 0.19, -0.02]));
  } else if (look.hat === 'sunhat') {
    // v1.9 VIP Turis: topi pantai lebar + pita merah muda
    head.push(P(cyl(0.52, 0.54, 0.03, 6), look.hatColor, [0, 0.17, 0], [0.1, 0, 0]));
    head.push(P(cyl(0.22, 0.27, 0.18, 6), look.hatColor, [0, 0.27, -0.01]));
    head.push(P(openCyl(0.272, 0.272, 0.055, 6), female ? '#FF6B9A' : '#2B2D42', [0, 0.215, -0.01]));
    if (female) head.push(P(ico(0.06, 0), '#FFE066', [0.24, 0.24, 0.06]));
    if (female && look.hairStyle === 'ponytail') head.push(P(sph(0.095, 8, 6), look.hair, [0.25, -0.12, -0.2], undefined, [0.72, 1.7, 0.72]));
  } else if (look.hat === 'none' && female) {
    if (look.hairStyle === 'ponytail') {
      // kuncir kuda menjuntai di sisi kanan-belakang (terlihat dari depan, sama dengan ilustrasi 2D) + ikat rambut merah muda
      head.push(P(sph(0.1, 8, 6), look.hair, [-0.2, -0.04, 0.02], undefined, [0.55, 1.25, 0.8]));
      head.push(P(sph(0.085, 8, 6), look.hair, [0.14, 0.13, -0.22]));
      head.push(P(sph(0.095, 8, 6), look.hair, [0.25, -0.1, -0.2], undefined, [0.72, 1.75, 0.72]));
      head.push(P(ico(0.04, 0), '#FF6B9A', [0.18, 0.08, -0.22]));
    } else if (look.hairStyle === 'bob') {
      head.push(P(sph(0.29, 12, 8), look.hair, [0, -0.04, -0.07], undefined, [1.06, 0.95, 0.92]));
      head.push(P(sph(0.11, 8, 6), look.hair, [-0.22, -0.1, 0.02], undefined, [0.7, 1.3, 1]));
      head.push(P(sph(0.11, 8, 6), look.hair, [0.22, -0.1, 0.02], undefined, [0.7, 1.3, 1]));
    } else {
      head.push(P(sph(0.1, 8, 6), look.hair, [0, 0.2, -0.18]));
    }
  }
  if (look.glasses) {
    // kacamata hitam
    head.push(P(box(0.11, 0.07, 0.02), '#151515', [-0.1, 0.045, 0.245]));
    head.push(P(box(0.11, 0.07, 0.02), '#151515', [0.1, 0.045, 0.245]));
    head.push(P(box(0.1, 0.02, 0.02), '#151515', [0, 0.06, 0.25]));
  }
  const torso: Part[] = [
    P(cyl(0.19, 0.23, 0.42, 12), look.shirt, [0, 0.21, 0]),
    P(cyl(0.21, 0.23, 0.12, 12), look.pants, [0, 0.04, 0]),
    P(cyl(0.08, 0.1, 0.06, 8), look.skin, [0, 0.45, 0]),
  ];
  if (look.hat === 'scarf') {
    // juntaian kerudung menutup bahu & menjuntai rapi di dada (depan & belakang)
    torso.push(P(cyl(0.15, 0.25, 0.16, 12), look.hatColor, [0, 0.42, 0]));
    torso.push(P(sph(0.17, 10, 6), look.hatColor, [0, 0.3, 0.13], undefined, [1.05, 1.0, 0.5]));
    torso.push(P(sph(0.16, 8, 6), look.hatColor, [0, 0.32, -0.12], undefined, [1.05, 0.9, 0.45]));
  }
  if (look.outfit === 'apron') {
    // celemek koki + syal merah di leher + kancing ganda
    torso.push(P(box(0.3, 0.36, 0.03), '#F7F7F7', [0, 0.16, 0.215], [-0.08, 0, 0]));
    torso.push(P(box(0.32, 0.04, 0.03), '#DCDCDC', [0, 0.12, 0.225]));
    torso.push(P(cyl(0.1, 0.11, 0.05, 6), '#E63946', [0, 0.42, 0.02]));
    torso.push(P(sph(0.02, 5, 3), '#9AA0A6', [-0.07, 0.36, 0.2]));
    torso.push(P(sph(0.02, 5, 3), '#9AA0A6', [0.07, 0.36, 0.2]));
  } else if (look.outfit === 'flowers') {
    // kemeja bunga turis
    const spots: Array<[number, number, number, string]> = [
      [-0.1, 0.32, 0.18, '#FFFFFF'],
      [0.11, 0.24, 0.19, '#FFE066'],
      [-0.02, 0.14, 0.215, '#FFFFFF'],
      [0.14, 0.38, 0.14, '#FFFFFF'],
      [-0.15, 0.18, 0.15, '#FFE066'],
      [0.05, 0.3, -0.19, '#FFFFFF'],
      [-0.1, 0.18, -0.2, '#FFE066'],
    ];
    spots.forEach(([x, y, z, c]) => torso.push(P(ico(0.035, 0), c, [x, y, z], undefined, [1, 1, 0.45])));
    torso.push(P(box(0.12, 0.12, 0.03), '#6B4423', [0.1, 0.31, 0.2], [0, 0, 0.1]));
  } else if (look.hat !== 'scarf') {
    torso.push(P(box(0.1, 0.1, 0.02), '#FFFFFF', [0.08, 0.3, 0.205]));
  }
  const arm: Part[] = [
    P(cyl(0.06, 0.07, 0.2, 8), look.shirt, [0, -0.1, 0]),
    P(cyl(0.05, 0.055, 0.14, 8), look.skin, [0, -0.25, 0]),
    P(sph(0.065, 8, 6), look.skin, [0, -0.34, 0]),
  ];
  const leg: Part[] = [P(cyl(0.07, 0.065, 0.24, 8), look.pants, [0, -0.12, 0]), P(box(0.12, 0.08, 0.19), '#3E2723', [0, -0.27, 0.03])];
  const set: CharacterGeometrySet = { torso: mergeParts(torso), head: mergeParts(head), arm: mergeParts(arm), leg: mergeParts(leg) };
  charCache.set(key, set);
  return set;
};

// ============================================================================
// Utilitas tekstur kanvas (papan nama — tanpa font eksternal)
// ============================================================================
export type SignLine = { text: string; size: number; color: string };

/** Menggambar papan kayu bertulisan ke area (x, y, w, h) sebuah kanvas */
export const drawSign = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lines: SignLine[], bg: string): void => {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(124,74,33,0.35)';
  ctx.lineWidth = 6;
  for (let ly = 30; ly < h; ly += 46) {
    ctx.beginPath();
    ctx.moveTo(x, y + ly);
    ctx.lineTo(x + w, y + ly + 4);
    ctx.stroke();
  }
  const total = lines.reduce((acc, l) => acc + l.size * 1.15, 0);
  let ty = y + (h - total) / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const l of lines) {
    let size = l.size;
    ctx.font = `900 ${size}px "Lilita One", "Nunito", "Arial Rounded MT Bold", system-ui, sans-serif`;
    while (ctx.measureText(l.text).width > w - 40 && size > 14) {
      size -= 2;
      ctx.font = `900 ${size}px "Lilita One", "Nunito", system-ui, sans-serif`;
    }
    ctx.lineWidth = Math.max(4, size * 0.14);
    ctx.strokeStyle = '#FFF8E7';
    ctx.strokeText(l.text, x + w / 2, ty);
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, x + w / 2, ty);
    ty += l.size * 1.15;
  }
  ctx.restore();
};

export const makeSignTexture = (lines: SignLine[], bg: string, w = 512, h = 192): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) drawSign(ctx, 0, 0, w, h, lines, bg);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

// ============================================================================
// MOTOR SKUTER KEBUN (maju ke +z lokal)
// ============================================================================
export interface MotorGeometrySet {
  body: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  /** v1.26 — rangka tanpa setang (setang + garpu + lampu depan berbelok terpisah) */
  frame: THREE.BufferGeometry;
  /** v1.26 — setang, garpu depan, lampu & spion; titik putar = sumbu kemudi (z 0,48 lokal motor) */
  steer: THREE.BufferGeometry;
}
/** sumbu kemudi motor (z lokal) = posisi roda depan */
export const MOTOR_STEER_Z = 0.48;
export const MOTOR_WHEEL_Z = 0.48;
export const MOTOR_WHEEL_RADIUS = 0.22;
let motorCache: MotorGeometrySet | null = null;
export const getMotorGeometry = (): MotorGeometrySet => {
  if (motorCache) return motorCache;
  const teal = '#2A9D8F';
  const frameParts: Part[] = [
    P(box(0.34, 0.08, 0.62), '#4B5563', [0, 0.32, 0]),
    P(box(0.4, 0.3, 0.56), teal, [0, 0.5, -0.26]),
    P(box(0.42, 0.06, 0.6), '#FFFFFF', [0, 0.36, -0.26]),
    P(box(0.33, 0.09, 0.52), '#5D4037', [0, 0.69, -0.23]),
    P(box(0.38, 0.58, 0.12), teal, [0, 0.58, 0.36], [-0.28, 0, 0]),
    P(box(0.22, 0.07, 0.34), teal, [0, 0.52, 0.5]),
    P(box(0.42, 0.04, 0.32), '#6B7280', [0, 0.76, -0.62]),
    P(box(0.38, 0.22, 0.3), '#C08850', [0, 0.89, -0.62]),
    P(sph(0.07, 7, 5), '#FF8A1F', [-0.1, 1.03, -0.6]),
    P(sph(0.07, 7, 5), '#E8372C', [0.05, 1.04, -0.66]),
    P(sph(0.07, 7, 5), '#9BD770', [0.12, 1.02, -0.56]),
    P(cyl(0.04, 0.05, 0.38, 6), '#9CA3AF', [0.17, 0.3, -0.46], [Math.PI / 2, 0, 0]),
    P(box(0.06, 0.06, 0.06), '#E63946', [0, 0.62, -0.56]),
  ];
  // bagian kemudi, dibuat relatif terhadap sumbu kemudi (z − 0,48) agar bisa diputar di tempat
  const sz = (z: number) => z - MOTOR_STEER_Z;
  const steerParts = (dz: (z: number) => number): Part[] => [
    P(cyl(0.03, 0.03, 0.52, 6), '#9CA3AF', [0, 0.86, dz(0.44)], [-0.32, 0, 0]),
    P(cyl(0.024, 0.024, 0.62, 6), '#1F2937', [0, 1.1, dz(0.52)], [0, 0, Math.PI / 2]),
    P(cyl(0.035, 0.035, 0.1, 6), '#111827', [0.3, 1.1, dz(0.52)], [0, 0, Math.PI / 2]),
    P(cyl(0.035, 0.035, 0.1, 6), '#111827', [-0.3, 1.1, dz(0.52)], [0, 0, Math.PI / 2]),
    P(sph(0.075, 10, 8), '#FFE082', [0, 1.0, dz(0.62)]),
    P(box(0.16, 0.12, 0.1), teal, [0, 1.0, dz(0.56)]),
    P(box(0.03, 0.18, 0.03), '#1F2937', [0.22, 1.2, dz(0.5)]),
    P(box(0.03, 0.18, 0.03), '#1F2937', [-0.22, 1.2, dz(0.5)]),
    P(sph(0.045, 6, 5), '#CFD8DC', [0.22, 1.3, dz(0.5)]),
    P(sph(0.045, 6, 5), '#CFD8DC', [-0.22, 1.3, dz(0.5)]),
  ];
  motorCache = {
    body: mergeParts([...frameParts, ...steerParts((z) => z)]),
    wheel: mergeParts([
      P(cyl(MOTOR_WHEEL_RADIUS, MOTOR_WHEEL_RADIUS, 0.12, 14), '#1F2937', [0, 0, 0], [0, 0, Math.PI / 2]),
      P(cyl(0.1, 0.1, 0.135, 10), '#CBD5E1', [0, 0, 0], [0, 0, Math.PI / 2]),
      P(box(0.14, 0.03, 0.3), '#94A3B8', [0, 0, 0]),
    ]),
    frame: mergeParts(frameParts),
    steer: mergeParts(steerParts(sz)),
  };
  return motorCache;
};

// ============================================================================
// DISTRIK PASAR KOTA — toko, lampu jalan, air mancur, dan rumah latar
// ============================================================================
export type ShopKind = 'seed' | 'upgrade' | 'fish' | 'toy' | 'boutique' | 'bakery';
const SHOP_STYLE: Record<ShopKind, { wall: string; roof: string; awn: [string, string]; accent: string }> = {
  seed: { wall: '#FFF3D6', roof: '#4E8A33', awn: ['#5DBB46', '#FFD23F'], accent: '#3E7D2A' },
  upgrade: { wall: '#F2E2C9', roof: '#8D5A3B', awn: ['#E07A1F', '#FFF1D6'], accent: '#7C4A21' },
  fish: { wall: '#E8F6FB', roof: '#2F6690', awn: ['#2B7BBA', '#FFFFFF'], accent: '#1F4E79' },
  toy: { wall: '#FFF0E0', roof: '#C0392B', awn: ['#E63946', '#FFD23F'], accent: '#9E1E28' },
  boutique: { wall: '#FCE4F1', roof: '#8E44AD', awn: ['#E56BB3', '#C7A4EA'], accent: '#6C2F8A' },
  bakery: { wall: '#F7E7CE', roof: '#A0522D', awn: ['#C8553D', '#FFF1D6'], accent: '#7B3F00' },
};

const shopProps = (kind: ShopKind, w: number): Part[] => {
  const cw = w * 0.56;
  const out: Part[] = [];
  const counter = (c: string) => {
    out.push(P(box(cw, 0.78, 0.62), c, [0, 0.39, 0.62]));
    out.push(P(box(cw + 0.08, 0.06, 0.7), '#E9D5B0', [0, 0.8, 0.62]));
  };
  switch (kind) {
    case 'seed':
      counter('#B97A45');
      ['#FF8A1F', '#E8372C', '#9BD770', '#FF9800', '#E53935', '#E91E63'].forEach((c, i) => {
        out.push(P(box(0.16, 0.22, 0.03), c, [-cw / 2 + 0.2 + i * (cw - 0.4) / 5, 0.95, 0.52], [-0.2, 0, 0]));
      });
      for (let i = 0; i < 3; i++) {
        const x = -cw / 2 + 0.3 + i * 0.4;
        out.push(P(cyl(0.11, 0.08, 0.16, 8), '#C1694F', [x, 0.92, 0.78]));
        out.push(P(ico(0.1, 0), '#4CAF50', [x, 1.06, 0.78]));
      }
      out.push(P(ico(0.24, 0), '#C9A66B', [cw / 2 + 0.35, 0.22, 0.75], undefined, [1, 0.9, 0.85]));
      out.push(P(ico(0.2, 0), '#B98352', [cw / 2 + 0.4, 0.5, 0.75], undefined, [1, 0.9, 0.85]));
      break;
    case 'upgrade':
      counter('#8D6E63');
      out.push(P(box(0.36, 0.16, 0.2), '#546E7A', [-0.4, 0.92, 0.62]));
      out.push(P(box(0.5, 0.04, 0.08), '#90A4AE', [0.1, 0.86, 0.6], [0, 0.5, 0]));
      out.push(P(cyl(0.1, 0.11, 0.18, 10), '#4FB0D9', [0.45, 0.93, 0.62]));
      out.push(P(cyl(0.25, 0.25, 0.08, 14), '#37474F', [cw / 2 + 0.35, 0.3, 0.5], [0, 0, 1.3]));
      out.push(P(box(0.14, 0.12, 0.24), '#6D4C33', [-cw / 2 - 0.3, 0.06, 0.7]));
      out.push(P(box(0.14, 0.12, 0.24), '#6D4C33', [-cw / 2 - 0.1, 0.06, 0.7]));
      break;
    case 'fish':
      out.push(P(box(cw, 0.7, 0.66), '#ECEFF1', [0, 0.35, 0.62]));
      out.push(P(box(cw - 0.1, 0.06, 0.58), '#B3E5FC', [0, 0.72, 0.62]));
      for (let i = 0; i < 4; i++) {
        const x = -cw / 2 + 0.28 + i * (cw - 0.5) / 3;
        out.push(P(ico(0.1, 0), i % 2 ? '#90A4AE' : '#5C8DB8', [x, 0.8, 0.62], [0, 0.4, 0], [1.9, 0.6, 0.7]));
        out.push(P(cone(0.08, 0.12, 4), '#5C8DB8', [x - 0.2, 0.8, 0.62], [0, 0, Math.PI / 2]));
      }
      out.push(P(sph(0.06, 6, 5), '#FFF176', [cw / 2 - 0.15, 0.8, 0.8]));
      break;
    case 'toy':
      counter('#FFD23F');
      ['#E63946', '#2A9D8F', '#8338EC', '#F77F00', '#4CAF50'].forEach((c, i) => {
        out.push(P(box(0.18, 0.18, 0.18), c, [-cw / 2 + 0.2 + i * 0.25, 0.92 + (i % 2) * 0.05, 0.6], [0, i * 0.4, 0]));
      });
      out.push(P(sph(0.13, 10, 8), '#FFEB3B', [cw / 2 - 0.2, 0.96, 0.62]));
      out.push(P(sph(0.08, 8, 6), '#FFEB3B', [cw / 2 - 0.12, 1.12, 0.62]));
      out.push(P(cone(0.04, 0.08, 5), '#FF9800', [cw / 2 - 0.04, 1.11, 0.62], [0, 0, -Math.PI / 2]));
      out.push(P(sph(0.16, 10, 8), '#E63946', [cw / 2 + 0.45, 0.16, 0.8]));
      break;
    case 'boutique':
      out.push(P(cyl(0.025, 0.025, 1.3, 5), '#9E9E9E', [-cw / 2, 0.65, 0.7]));
      out.push(P(cyl(0.025, 0.025, 1.3, 5), '#9E9E9E', [cw / 2, 0.65, 0.7]));
      out.push(P(cyl(0.02, 0.02, cw, 5), '#9E9E9E', [0, 1.28, 0.7], [0, 0, Math.PI / 2]));
      ['#E56BB3', '#4FC3F7', '#FFD54F', '#81C784', '#BA68C8', '#FF8A65'].forEach((c, i) => {
        out.push(P(box(0.26, 0.5, 0.05), c, [-cw / 2 + 0.2 + i * (cw - 0.4) / 5, 0.98, 0.7]));
      });
      break;
    case 'bakery':
      counter('#D7B48A');
      for (let i = 0; i < 5; i++) {
        out.push(P(ico(0.11, 0), i % 2 ? '#C68642' : '#E0A458', [-cw / 2 + 0.25 + i * (cw - 0.5) / 4, 0.9, 0.62], [0, i, 0], [1.6, 0.75, 0.9]));
      }
      out.push(P(cyl(0.06, 0.05, 0.1, 8), '#FFFFFF', [cw / 2 - 0.1, 0.88, 0.8]));
      break;
    default:
      break;
  }
  return out;
};

const shopCache = new Map<string, THREE.BufferGeometry>();
export const getShopGeometry = (kind: ShopKind, width: number): THREE.BufferGeometry => {
  const key = `${kind}:${width}`;
  const hit = shopCache.get(key);
  if (hit) return hit;
  const st = SHOP_STYLE[kind];
  const w = width;
  const parts: Part[] = [
    P(box(w - 0.15, 3.0, 4.2), st.wall, [0, 1.5, -2.6]),
    P(box(w + 0.05, 0.25, 4.6), st.roof, [0, 3.12, -2.6]),
    P(box(w + 0.05, 0.62, 0.16), st.accent, [0, 3.3, -0.42]),
    P(box(w - 1.5, 1.25, 0.05), '#BFE9F7', [-0.35, 1.45, -0.48]),
    P(box(w - 1.4, 0.1, 0.12), st.accent, [-0.35, 2.12, -0.46]),
    P(box(w - 1.4, 0.1, 0.12), st.accent, [-0.35, 0.78, -0.46]),
    P(box(0.8, 1.7, 0.06), '#8B5A2B', [w / 2 - 0.75, 0.85, -0.46]),
    P(sph(0.04, 6, 5), '#FFC83D', [w / 2 - 0.5, 0.85, -0.42]),
    P(box(w * 0.78, 0.66, 0.08), '#FFF8E7', [0, 2.95, -0.32]),
    P(box(w * 0.78 + 0.1, 0.72, 0.05), st.accent, [0, 2.95, -0.36]),
  ];
  const stripes = Math.max(4, Math.round(w * 1.6));
  const sw = (w - 0.1) / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = -(w - 0.1) / 2 + sw * (i + 0.5);
    const c = st.awn[i % 2];
    parts.push(P(box(sw, 0.06, 1.35), c, [x, 2.32, 0.18], [0.38, 0, 0]));
    parts.push(P(cyl(sw / 2, sw / 2, 0.05, 10), c, [x, 1.98, 0.8], [Math.PI / 2, 0, 0]));
    parts.push(P(box(sw, 0.16, 0.05), c, [x, 2.06, 0.8]));
  }
  parts.push(...shopProps(kind, w));
  const g = mergeParts(parts);
  shopCache.set(key, g);
  return g;
};

export interface LampGeometrySet {
  base: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
}
let lampCache: LampGeometrySet | null = null;
export const getStreetLampGeometry = (): LampGeometrySet => {
  if (lampCache) return lampCache;
  lampCache = {
    base: mergeParts([
      P(cyl(0.16, 0.2, 0.16, 8), '#2F4F4F', [0, 0.08, 0]),
      P(cyl(0.05, 0.07, 2.5, 8), '#2F4F4F', [0, 1.3, 0]),
      P(box(0.42, 0.05, 0.05), '#2F4F4F', [0.17, 2.5, 0]),
      P(cone(0.22, 0.2, 6), '#2F4F4F', [0.36, 2.55, 0]),
    ]),
    glass: mergeParts([P(sph(0.13, 10, 8), '#FFFFFF', [0.36, 2.38, 0])]),
  };
  return lampCache;
};

export interface FountainGeometrySet {
  base: THREE.BufferGeometry;
  water: THREE.BufferGeometry;
}
let fountainCache: FountainGeometrySet | null = null;
export const getFountainGeometry = (): FountainGeometrySet => {
  if (fountainCache) return fountainCache;
  const parts: Part[] = [P(cyl(0.95, 1.0, 0.36, 18), '#B8BCC0', [0, 0.18, 0]), P(cyl(0.82, 0.82, 0.37, 18), '#8EA3AD', [0, 0.19, 0])];
  parts.push(P(cyl(0.14, 0.18, 0.95, 10), '#C9CDD1', [0, 0.6, 0]));
  parts.push(P(cyl(0.42, 0.18, 0.18, 14), '#B8BCC0', [0, 1.05, 0]));
  parts.push(P(sph(0.12, 10, 8), '#C9CDD1', [0, 1.3, 0]));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(P(ico(0.09, 0), i % 2 ? '#E56BB3' : '#FFD23F', [Math.cos(a) * 0.98, 0.42, Math.sin(a) * 0.98]));
  }
  fountainCache = {
    base: mergeParts(parts),
    water: mergeParts([P(cyl(0.8, 0.8, 0.03, 18), '#FFFFFF', [0, 0.32, 0]), P(cyl(0.36, 0.36, 0.03, 14), '#FFFFFF', [0, 1.12, 0])]),
  };
  return fountainCache;
};

let umbrellaCache: THREE.BufferGeometry | null = null;
export const getUmbrellaTableGeometry = (): THREE.BufferGeometry => {
  if (umbrellaCache) return umbrellaCache;
  const parts: Part[] = [
    P(cyl(0.32, 0.32, 0.05, 12), '#FFFFFF', [0, 0.72, 0]),
    P(cyl(0.04, 0.05, 0.72, 6), '#9E9E9E', [0, 0.36, 0]),
    P(cyl(0.025, 0.025, 1.3, 5), '#9E9E9E', [0, 1.3, 0]),
    P(cone(0.85, 0.32, 8), '#C8553D', [0, 1.92, 0]),
    P(cone(0.86, 0.08, 8), '#FFF1D6', [0, 1.78, 0]),
    P(box(0.28, 0.4, 0.28), '#A66A38', [0.55, 0.2, 0]),
    P(box(0.28, 0.4, 0.28), '#A66A38', [-0.55, 0.2, 0]),
    P(cyl(0.05, 0.04, 0.1, 8), '#FFFFFF', [0.12, 0.8, 0.05]),
  ];
  umbrellaCache = mergeParts(parts);
  return umbrellaCache;
};

let planterCache: THREE.BufferGeometry | null = null;
export const getPlanterTreeGeometry = (): THREE.BufferGeometry => {
  if (planterCache) return planterCache;
  const tree = OBSTACLE_BUILDERS.tree_a().map((pt) => ({ ...pt, s: 0.85 }) as Part);
  tree.forEach((pt) => {
    if (pt.p) pt.p = [pt.p[0] * 0.85, pt.p[1] * 0.85 + 0.42, pt.p[2] * 0.85];
  });
  planterCache = mergeParts([P(box(0.95, 0.42, 0.95), '#A1887F', [0, 0.21, 0]), P(box(0.8, 0.05, 0.8), '#5D4037', [0, 0.43, 0]), ...tree]);
  return planterCache;
};

let backdropCache: THREE.BufferGeometry | null = null;
export const getTownBackdropGeometry = (): THREE.BufferGeometry => {
  if (backdropCache) return backdropCache;
  const walls = ['#FDE2E4', '#E2ECE9', '#FFF1C1', '#DCE8F5', '#F4E1D2', '#E7DFF6'];
  const roofs = ['#C0392B', '#2F6690', '#4E8A33', '#8E44AD', '#A0522D', '#D35435'];
  const parts: Part[] = [];
  const rnd = seededRand(5);
  for (let i = 0; i < 12; i++) {
    const x = 1 + i * 3.25;
    const h = 3.6 + rnd() * 2.4;
    const z = 9.8 + rnd() * 0.8;
    parts.push(P(box(3.05, h, 3), walls[i % walls.length], [x, h / 2, z]));
    parts.push(P(cone(2.3, 1.3, 4), roofs[i % roofs.length], [x, h + 0.65, z], [0, Math.PI / 4, 0]));
    for (let r = 0; r < 2; r++) {
      parts.push(P(box(0.6, 0.6, 0.05), '#BFE9F7', [x - 0.6 + r * 1.2, h - 1.1, z + 1.52]));
    }
  }
  backdropCache = mergeParts(parts);
  return backdropCache;
};

/** Bangun semua geometri tanaman di awal agar tanam pertama tidak memicu spike CPU */
export const prewarmCropGeometries = (): void => {
  (Object.keys(CROP_BUILDERS) as CropId[]).forEach((c) => {
    ([0, 1, 2] as CropStage[]).forEach((st) => getCropGeometry(c, st));
  });
};

// ============================================================================
// v1.2 — PIPELINE PERFORMA: low-poly, baking per chunk, merge statis, blob
// ============================================================================
import { EXPAND_SIGN_CELL as _SIGN, FIXED_LANTERN_CELLS as _LANTERNS, FRONT_FENCE_Z as _FRONT, PAK_TANI_SPOT as _PT, RESEARCH_BOARD_CELL as _BOARD, TOWN_SHOPS as _SHOPS } from '../data/catalog';

/** Pohon/batu/semak super ringan (≈30–50 segitiga) + cakram bayangan palsu (tanpa shadow map) */
const shadowDisc = (r: number, c = '#3E7C33'): Part => P(new THREE.CircleGeometry(r, 6), c, [0, 0.012, 0], [-Math.PI / 2, 0, 0]);
const openCone = (r: number, h: number, seg = 5) => new THREE.ConeGeometry(r, h, Math.min(seg, 6), 1, true);
const LOW_OBSTACLE: Record<ObstacleKind, () => Part[]> = {
  tree_a: () => [shadowDisc(0.6), P(openCyl(0.12, 0.17, 0.95, 3), '#6B4A2E', [0, 0.47, 0]), P(ico(0.7, 0), '#2F7D3A', [0, 1.45, 0], undefined, [1, 0.95, 1])],
  tree_b: () => [shadowDisc(0.55), P(openCyl(0.1, 0.14, 0.7, 3), '#5D4037', [0, 0.35, 0]), P(openCone(0.68, 1.05), '#22663A', [0, 1.0, 0]), P(openCone(0.5, 0.9), '#2E8048', [0, 1.6, 0])],
  tree_c: () => [shadowDisc(0.66), P(openCyl(0.1, 0.16, 1.45, 3), '#7A5A3A', [0, 0.72, 0]), P(ico(0.75, 0), '#3F9B3A', [0, 1.8, 0], undefined, [1.15, 0.6, 1.05])],
  // batu & semak duduk langsung di tanah — tanpa cakram bayangan
  rock: () => [P(new THREE.OctahedronGeometry(0.5, 0), '#8E9095', [0, 0.24, 0], [0.25, 0.7, 0.12], [1.2, 0.7, 1])],
  bush: () => [P(ico(0.38, 0), '#3E8E3A', [0, 0.3, 0], undefined, [1.1, 0.9, 1.1])],
};
export const getLowObstacleGeometry = (kind: ObstacleKind, withDisc = true): THREE.BufferGeometry =>
  cached(`lowobs:${kind}:${withDisc}`, () => {
    const parts = LOW_OBSTACLE[kind]();
    const hasDisc = kind !== 'rock' && kind !== 'bush';
    return stripHidden(mergeParts(withDisc || !hasDisc ? parts : parts.slice(1)));
  });

export interface BakeItem {
  geo: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  tint?: number;
}

/** Memanggang banyak salinan geometri (posisi+normal+warna) menjadi 1 BufferGeometry — 1 draw call */
export const bakeGeometries = (items: BakeItem[], keepUv = false): THREE.BufferGeometry => {
  let total = 0;
  // geometri ber-indeks dibuka dulu agar urutan vertex = urutan segitiga
  items = items.map((it) => (it.geo.index ? { ...it, geo: it.geo.toNonIndexed() } : it));
  for (const it of items) total += it.geo.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const uvs = keepUv ? new Float32Array(total * 2) : null;
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let o = 0;
  for (const it of items) {
    const pa = it.geo.getAttribute('position') as THREE.BufferAttribute;
    const na = it.geo.getAttribute('normal') as THREE.BufferAttribute;
    const ca = it.geo.getAttribute('color') as THREE.BufferAttribute | undefined;
    const ua = it.geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    nm.getNormalMatrix(it.matrix);
    const t = it.tint ?? 1;
    for (let i = 0; i < pa.count; i++, o++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(it.matrix);
      pos[o * 3] = v.x;
      pos[o * 3 + 1] = v.y;
      pos[o * 3 + 2] = v.z;
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      nor[o * 3] = v.x;
      nor[o * 3 + 1] = v.y;
      nor[o * 3 + 2] = v.z;
      col[o * 3] = (ca ? ca.getX(i) : 1) * t;
      col[o * 3 + 1] = (ca ? ca.getY(i) : 1) * t;
      col[o * 3 + 2] = (ca ? ca.getZ(i) : 1) * t;
      if (uvs && ua) {
        uvs[o * 2] = ua.getX(i);
        uvs[o * 2 + 1] = ua.getY(i);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (uvs) g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeBoundingSphere();
  return g;
};

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
export const composeMatrix = (x: number, y: number, z: number, ry = 0, s: number | V3 = 1, rx = 0, rz = 0): THREE.Matrix4 => {
  tmpP.set(x, y, z);
  tmpQ.setFromEuler(tmpE.set(rx, ry, rz));
  if (typeof s === 'number') tmpS.set(s, s, s);
  else tmpS.set(...s);
  return tmpM.compose(tmpP, tmpQ, tmpS).clone();
};

// ---- Pagar: 1 kotak satuan untuk tiang & rel (1 InstancedMesh, warna per instance)
export const getUnitBoxGeometry = (color = '#FFFFFF'): THREE.BufferGeometry =>
  cached(`unitbox:${color}`, () => {
    const g = box(1, 1, 1);
    // BoxGeometry: grup ke-4 (indeks 18–23) adalah sisi bawah (-y) — dibuang
    const idx = g.getIndex();
    if (idx) {
      const arr = Array.from(idx.array as ArrayLike<number>);
      g.setIndex([...arr.slice(0, 18), ...arr.slice(24)]);
    }
    return mergeParts([P(g, color)]);
  });

/** Rel pagar: hanya sisi atas + depan + belakang (6 segitiga) — ujungnya tertutup tiang */
export const getRailGeometry = (): THREE.BufferGeometry =>
  cached('rail', () => {
    const g = box(1, 1, 1);
    const idx = g.getIndex();
    if (idx) {
      const arr = Array.from(idx.array as ArrayLike<number>);
      // grup BoxGeometry: +x,-x,+y,-y,+z,-z (masing-masing 6 indeks) → simpan +y, +z, -z
      g.setIndex([...arr.slice(12, 18), ...arr.slice(24, 36)]);
    }
    return mergeParts([P(g, '#C08850')]);
  });

// ---- Gerbang & papan Perluas Lahan (statis, digabung)
export const getGateGeometry = (): THREE.BufferGeometry =>
  cached('gate', () => {
    const parts: Part[] = [];
    for (const x of [-1.5, 1.5]) {
      parts.push(P(box(0.24, 2.3, 0.24), '#8B5A2B', [x, 1.15, 0]));
      parts.push(P(cone(0.2, 0.24, 4), '#6B4423', [x, 2.36, 0], [0, Math.PI / 4, 0]));
      const dir = x < 0 ? 1 : -1;
      const ang = x < 0 ? -1.15 : 1.15;
      const cx = x + Math.cos(ang) * 0.62 * dir;
      const cz = -Math.sin(ang) * 0.62 * dir;
      parts.push(P(box(1.1, 0.75, 0.06), '#B97A45', [cx, 0.55, cz], [0, ang, 0]));
    }
    parts.push(P(box(3.5, 0.16, 0.2), '#7C4A21', [0, 2.12, 0]));
    parts.push(P(box(2.5, 0.58, 0.08), '#A66A38', [0, 2.5, 0.06]));
    [-1.2, -0.6, 0.6, 1.2].forEach((x, i) => parts.push(P(ico(0.11, 0), i % 2 ? '#FF6B9A' : '#FFC83D', [x, 2.22, 0.12])));
    return mergeParts(parts);
  });

export const getExpandSignGeometry = (): THREE.BufferGeometry =>
  cached('expandsign', () =>
    mergeParts([
      P(box(0.1, 1.2, 0.1), '#7C4A21', [0, 0.6, -0.05]),
      P(box(1.25, 0.6, 0.08), '#A66A38', [0, 1.15, 0]),
      P(ico(0.09, 0), '#FFC83D', [0.55, 1.47, 0.03]),
    ]),
  );

export const getResearchBoardGeometry = (): THREE.BufferGeometry =>
  cached('researchboard', () =>
    mergeParts([
      P(box(0.08, 1.1, 0.08), '#7C4A21', [-0.42, 0.55, 0]),
      P(box(0.08, 1.1, 0.08), '#7C4A21', [0.42, 0.55, 0]),
      P(box(1.0, 0.7, 0.06), '#8B5A2B', [0, 0.95, 0.02]),
    ]),
  );

/** Rumah: lantai + interior + teras + lampu digabung jadi 1; pintu, 4 dinding, atap tetap terpisah (cutaway) */
export const getHouseStaticGeometry = (tier: BuildingTier = 1): THREE.BufferGeometry =>
  cached(`house_static:${tier}`, () => {
    const h = getHouseGeometry(tier);
    const lamp = mergeParts([P(cone(0.14, 0.16, 8), '#FFE7A3', [1.5, 0.12 + 0.88, -1.5])]);
    return stripHidden(mergeGeometries([h.floor, h.interior, h.porch, lamp], false) ?? h.floor);
  });

export const getWellStaticGeometry = (): THREE.BufferGeometry =>
  cached('well_static', () => {
    const w = getWellGeometry();
    return bakeGeometries([
      { geo: w.base, matrix: new THREE.Matrix4() },
      { geo: w.bucket, matrix: composeMatrix(-0.3, 1.2, -0.3) },
    ]);
  });

/** Kios: badan + bingkai papan nama + bingkai papan status digabung (Tier 2/3: bingkai sudah di badan) */
export const getKioskStaticGeometry = (tier: BuildingTier = 1): THREE.BufferGeometry =>
  cached(`kiosk_static:${tier}`, () => {
    const k = getKioskGeometry(tier);
    if (tier !== 1) return k.base;
    const extras = mergeParts([
      P(box(2.3, 0.62, 0.08), '#7C4A21', [0, 2.95, 0.55], [-0.12, 0, 0]),
      P(box(0.72, 0.4, 0.05), '#7C4A21', [-1.42, 1.55, 1.02]),
    ]);
    return mergeGeometries([k.base, extras], false) ?? k.base;
  });

const recolor = (g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry => {
  const c = g.clone();
  const col = new THREE.Color(hex);
  const attr = c.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < attr.count; i++) attr.setXYZ(i, col.r, col.g, col.b);
  return c;
};

/** Kanopi bergaris dua warna dalam satu geometri (dibuat ulang hanya saat warna tenda berubah) */
export const getKioskStripesGeometry = (main: string, alt: string, tier: BuildingTier = 1): THREE.BufferGeometry =>
  cached(`kiosk_stripes:${main}:${alt}:${tier}`, () => {
    const k = getKioskGeometry(tier);
    return mergeGeometries([recolor(k.stripesMain, main), recolor(k.stripesAlt, alt)], false) ?? k.stripesMain;
  });

export const getGateLanternsGeometry = (cells: Array<[number, number]>): { base: THREE.BufferGeometry; glass: THREE.BufferGeometry } => {
  const lantern = getDecorGeometry('lantern');
  const extra = lantern.extra ?? lantern.base;
  return {
    base: cached('gate_lanterns', () => bakeGeometries(cells.map(([x, z]) => ({ geo: lantern.base, matrix: composeMatrix(x + 0.5, 0, z + 0.5) })))),
    glass: cached('gate_lanterns_glass', () => bakeGeometries(cells.map(([x, z]) => ({ geo: extra, matrix: composeMatrix(x + 0.5, 0, z + 0.5) })))),
  };
};

// ---- Karakter digabung (NPC & Pak Tani): 1 draw call per karakter
const characterPose = (set: CharacterGeometrySet, withBasket: boolean): BakeItem[] => {
  const items: BakeItem[] = [
    { geo: set.leg, matrix: composeMatrix(-0.1, 0.315, 0) },
    { geo: set.leg, matrix: composeMatrix(0.1, 0.315, 0) },
    { geo: set.torso, matrix: composeMatrix(0, 0.3, 0) },
    { geo: set.head, matrix: composeMatrix(0, 1.04, 0) },
    { geo: set.arm, matrix: composeMatrix(-0.25, 0.7, 0, 0, 1, 0, 0.1) },
    { geo: set.arm, matrix: composeMatrix(0.25, 0.7, 0, 0, 1, 0, -0.1) },
  ];
  if (withBasket && set.basket) items.push({ geo: set.basket, matrix: composeMatrix(0, 0.6, -0.27, 0, 1, -0.12) });
  return items;
};

export const getNpcMergedGeometry = (look: NpcLook): THREE.BufferGeometry =>
  cached(`npcm:${npcLookKey(look)}`, () => stripHidden(bakeGeometries(characterPose(getNpcGeometry(look), false)), -0.9));

export const getPakTaniMergedGeometry = (): THREE.BufferGeometry =>
  cached('paktani_m', () => stripHidden(bakeGeometries(characterPose(getFarmerGeometry(PAK_TANI_PALETTE), false)), -0.9));

export const PAK_TANI_POS = _PT;

// ---- Panah tutorial & penanda toko
export const getArrowGeometry = (): THREE.BufferGeometry =>
  cached('arrow', () => mergeParts([P(cone(0.28, 0.45, 4), '#FFC83D', [0, 0, 0], [Math.PI, 0, 0]), P(box(0.16, 0.42, 0.16), '#FFC83D', [0, 0.42, 0])]));

// ---- Bayangan blob bersama (pengganti shadow map real-time)
export const BLOB_GEO = new THREE.CircleGeometry(0.5, 10).rotateX(-Math.PI / 2);
export const BLOB_MAT = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false });

// ---- Distrik Pasar Kota: SEMUA properti statis berwarna-vertex dipanggang jadi 1 mesh
const TOWN_LAMPS: Array<[number, number, number]> = [
  [6.5, 23.4, 0],
  [12.5, 23.4, 0],
  [18.5, 23.4, 0],
  [24.5, 23.4, 0],
  [30.5, 23.4, 0],
  [36, 23.4, 0],
  [9, 27.8, Math.PI],
  [21.5, 27.8, Math.PI],
  [33, 27.8, Math.PI],
];
export const getTownStaticGeometry = (): THREE.BufferGeometry =>
  cached('town_static', () => {
    const items: BakeItem[] = [];
    _SHOPS.forEach((shop) => {
      const w = shop.maxX - shop.minX + 1;
      items.push({ geo: getShopGeometry(shop.kind, w), matrix: composeMatrix((shop.minX + shop.maxX + 1) / 2, 0, 19) });
    });
    items.push({ geo: getTownBackdropGeometry(), matrix: new THREE.Matrix4() });
    const lamp = getStreetLampGeometry();
    TOWN_LAMPS.forEach(([x, z, r]) => items.push({ geo: lamp.base, matrix: composeMatrix(x, 0, z, r) }));
    items.push({ geo: getFountainGeometry().base, matrix: composeMatrix(20, 0, 29) });
    [10.5, 30.5].forEach((x) => items.push({ geo: getPlanterTreeGeometry(), matrix: composeMatrix(x, 0, 29.5) }));
    const bench = getDecorGeometry('bench').base;
    [14.5, 26.5].forEach((x) => items.push({ geo: bench, matrix: composeMatrix(x, 0, 29.5, Math.PI) }));
    [31.5, 33.5].forEach((x) => items.push({ geo: getUmbrellaTableGeometry(), matrix: composeMatrix(x, 0, 20.5) }));
    // penanda di atas Toko Benih (hijau) & Bengkel (oranye) — ikut statis
    const marker = (c: string) => mergeParts([P(new THREE.OctahedronGeometry(0.32, 0), c)]);
    const seed = _SHOPS[0];
    const up = _SHOPS[1];
    items.push({ geo: marker('#5DBB46'), matrix: composeMatrix((seed.minX + seed.maxX + 1) / 2, 4.2, 19.6) });
    items.push({ geo: marker('#F28C28'), matrix: composeMatrix((up.minX + up.maxX + 1) / 2, 4.2, 19.6) });
    return bakeGeometries(items);
  });

export const getTownLampGlassGeometry = (): THREE.BufferGeometry =>
  cached('town_glass', () => {
    const g = getStreetLampGeometry().glass;
    return bakeGeometries(TOWN_LAMPS.map(([x, z, r]) => ({ geo: g, matrix: composeMatrix(x, 0, z, r) })));
  });

/** Atlas papan nama 6 toko: 1 tekstur + 1 geometri = 1 draw call */
let signAtlas: { geometry: THREE.BufferGeometry; texture: THREE.CanvasTexture } | null = null;
export const getTownSignAtlas = () => {
  if (signAtlas) return signAtlas;
  const rowH = 120;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = rowH * _SHOPS.length;
  const ctx = canvas.getContext('2d');
  _SHOPS.forEach((shop, i) => {
    if (!ctx) return;
    const y = i * rowH;
    ctx.fillStyle = '#FFF8E7';
    ctx.fillRect(0, y, 640, rowH);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 56;
    ctx.font = `900 ${size}px "Lilita One", "Nunito", system-ui, sans-serif`;
    while (ctx.measureText(shop.name).width > 600 && size > 20) {
      size -= 2;
      ctx.font = `900 ${size}px "Lilita One", "Nunito", system-ui, sans-serif`;
    }
    ctx.fillStyle = '#5C3A1C';
    ctx.fillText(shop.name, 320, y + rowH / 2 + 2);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const planes = _SHOPS.map((shop, i) => {
    const w = shop.maxX - shop.minX + 1;
    const pw = w * 0.74;
    const g = new THREE.PlaneGeometry(pw, pw * (rowH / 640) * 1.6);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const v0 = 1 - (i + 1) / _SHOPS.length;
    const v1 = 1 - i / _SHOPS.length;
    for (let k = 0; k < uv.count; k++) uv.setY(k, v0 + uv.getY(k) * (v1 - v0));
    g.translate((shop.minX + shop.maxX + 1) / 2, 2.95, 19.725);
    return g;
  });
  const geometry = mergeGeometries(planes, false) ?? planes[0];
  signAtlas = { geometry, texture };
  return signAtlas;
};

// ---- Tekstur label sprite (dibuat sekali per isi label, lalu dipakai ulang)
const labelCache = new Map<string, THREE.SpriteMaterial>();
export const getLabelMaterial = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.SpriteMaterial => {
  const hit = labelCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Label tajam & hemat memori: tanpa mipmap, filter linear (teks tidak buram saat zoom out)
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  labelCache.set(key, m);
  return m;
};

export const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/** Panah kompas datar (menunjuk +z) untuk tutorial — 1 draw call */
export const getCompassArrowGeometry = (): THREE.BufferGeometry =>
  cached('compass', () =>
    mergeParts([P(cone(0.26, 0.42, 3), '#FF9F1C', [0, 0, 0.36], [Math.PI / 2, 0, 0]), P(box(0.16, 0.06, 0.42), '#FFC83D', [0, 0, 0])]),
  );

// ============================================================================
// v1.4 — penggabungan lanjutan (draw call ↓)
// ============================================================================
/** Motor utuh (badan + 2 roda) = 1 draw call */
export const getMotorMergedGeometry = (): THREE.BufferGeometry =>
  cached('motor_merged', () => {
    const m = getMotorGeometry();
    return bakeGeometries([
      { geo: m.body, matrix: new THREE.Matrix4() },
      { geo: m.wheel, matrix: composeMatrix(0, 0.22, 0.48) },
      { geo: m.wheel, matrix: composeMatrix(0, 0.22, -0.48) },
    ]);
  });

/** Badan petani: torso + kepala (+ keranjang) dalam 1 geometri; tangan & kaki di-instance */
export const getFarmerUpperGeometry = (pal: FarmerPalette, withBasket: boolean): THREE.BufferGeometry =>
  cached(`farmer_upper:${Object.values(pal).join('|')}:${withBasket}`, () => {
    const g = getFarmerGeometry(pal);
    const items: BakeItem[] = [
      { geo: g.torso, matrix: new THREE.Matrix4() },
      { geo: g.head, matrix: composeMatrix(0, 0.74, 0) },
    ];
    if (withBasket && g.basket) items.push({ geo: g.basket, matrix: composeMatrix(0, 0.3, -0.27, 0, 1, -0.12) });
    return bakeGeometries(items);
  });

/** Cangkang rumah (4 dinding + atap) opak = 1 draw call saat pemain di luar rumah */
export const getHouseShellGeometry = (tier: BuildingTier = 1): THREE.BufferGeometry =>
  cached(`house_shell:${tier}`, () => {
    const h = getHouseGeometry(tier);
    return stripHidden(mergeGeometries([h.walls.back, h.walls.front, h.walls.left, h.walls.right, h.roof], false) ?? h.roof);
  });

/** Rumah statis + pintu tertutup — dipakai saat tidak ada animasi pintu */
export const FARM_FRONT_Z = _FRONT + 0.5;

/**
 * Semua properti statis kebun dipanggang ke 1 geometri berkoordinat dunia:
 * gerbang, papan Perluas Lahan, papan Riset Pasar, lentera gerbang, sumur, dan kios (+ kanopi).
 * Dibuat ulang hanya saat warna tenda berubah atau override .glb berubah.
 */
export const getFarmPropsGeometry = (main: string, alt: string, includeWell: boolean, includeKiosk: boolean, kioskTier: BuildingTier = 1, coop = false): THREE.BufferGeometry =>
  cached(`farm_props:${main}:${alt}:${includeWell}:${includeKiosk}:${kioskTier}:${coop}`, () => {
    const lantern = getDecorGeometry('lantern');
    const items: BakeItem[] = [
      { geo: getGateGeometry(), matrix: composeMatrix(20, 0, FARM_FRONT_Z) },
      { geo: getExpandSignGeometry(), matrix: composeMatrix(_SIGN[0] + 0.5, 0, _SIGN[1] + 0.5) },
      { geo: getResearchBoardGeometry(), matrix: composeMatrix(_BOARD[0] + 0.5, 0, _BOARD[1] + 0.45) },
      ..._LANTERNS.map(([x, z]) => ({ geo: lantern.base, matrix: composeMatrix(x + 0.5, 0, z + 0.5) })),
    ];
    if (includeWell) items.push({ geo: getWellStaticGeometry(), matrix: composeMatrix(22, 0, 23) });
    // v1.9: Kandang Ayam dipanggang bersama properti kebun (0 draw call tambahan)
    if (coop) items.push({ geo: getCoopGeometry(), matrix: composeMatrix(20, 0, 24) });
    if (includeKiosk) {
      items.push({ geo: getKioskStaticGeometry(kioskTier), matrix: composeMatrix(23.5, 0, 35) });
      items.push({ geo: getKioskStripesGeometry(main, alt, kioskTier), matrix: composeMatrix(23.5, 0, 35) });
    }
    return stripHidden(bakeGeometries(items));
  });

/**
 * Kaca menyala malam (1 draw call): lentera gerbang + (v1.8) lampu teras Vila Tropis
 * + bohlam/lentera Kios Tier 2/3. Dibuat ulang hanya saat tier bangunan berubah.
 */
export const getFarmGlassGeometry = (houseTier: BuildingTier = 1, kioskTier: BuildingTier = 1, houseLamps = true, kioskLamps = true): THREE.BufferGeometry => {
  const houseGlass = houseLamps ? getHouseLampGlassLocal(houseTier) : null;
  const kioskGlass = kioskLamps ? getKioskGeometry(kioskTier).glass : null;
  const gate = getGateLanternsGeometry(_LANTERNS).glass;
  if (!houseGlass && !kioskGlass) return gate;
  return cached(`farm_glass:${houseLamps ? houseTier : 0}:${kioskLamps ? kioskTier : 0}`, () => {
    const items: BakeItem[] = [{ geo: gate, matrix: new THREE.Matrix4() }];
    if (houseGlass) items.push({ geo: houseGlass, matrix: composeMatrix(17, 0, 24) });
    if (kioskGlass) items.push({ geo: kioskGlass, matrix: composeMatrix(23.5, 0, 35) });
    return bakeGeometries(items);
  });
};

/** Air sumur & kolam dalam koordinat dunia */
export const getWellWaterWorldGeometry = (): THREE.BufferGeometry =>
  cached('well_water_world', () => bakeGeometries([{ geo: getWellGeometry().water, matrix: composeMatrix(22, 0, 23) }]));

// ============================================================================
// v1.6 — Payung warga (1 geometri bersama, warna-warni per sektor) & Distrik Pak Tani
// ============================================================================
/** Payung low-poly: kanopi 6 sektor warna-warni + tongkat. Dipakai 1 InstancedMesh (1 draw call). */
export const getUmbrellaGeometry = (): THREE.BufferGeometry =>
  cached('umbrella', () => {
    const canopy = new THREE.ConeGeometry(0.58, 0.3, 6, 1, true).toNonIndexed();
    canopy.translate(0, 1.92, 0);
    const pos = canopy.getAttribute('position') as THREE.BufferAttribute;
    const palette = ['#E63946', '#FFD93D', '#2A9D8F', '#F4A261', '#8338EC', '#4ECDC4'].map((h) => new THREE.Color(h));
    const col = new Float32Array(pos.count * 3);
    for (let t = 0; t < pos.count; t += 3) {
      const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
      const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
      const sec = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 6) % 6;
      const c = palette[sec];
      for (let k = 0; k < 3; k++) {
        col[(t + k) * 3] = c.r;
        col[(t + k) * 3 + 1] = c.g;
        col[(t + k) * 3 + 2] = c.b;
      }
    }
    canopy.setAttribute('color', new THREE.BufferAttribute(col, 3));
    canopy.deleteAttribute('uv');
    canopy.computeVertexNormals();
    const stick = mergeParts([P(openCyl(0.022, 0.022, 0.95, 3), '#5C3A1C', [0, 1.42, 0]), P(new THREE.OctahedronGeometry(0.05, 0), '#5C3A1C', [0, 2.1, 0])]);
    return mergeGeometries([canopy, stick], false) ?? stick;
  });

/** Bilah kincir angin (berputar lewat ref di useFrame) */
export const getWindmillBladesGeometry = (): THREE.BufferGeometry =>
  cached('windmill_blades', () => {
    const parts: Part[] = [P(cyl(0.16, 0.16, 0.22, 6), '#7C4A21', [0, 0, 0], [Math.PI / 2, 0, 0])];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      parts.push(P(box(0.08, 1.5, 0.05), '#8D6E4E', [Math.sin(a) * 0.8, Math.cos(a) * 0.8, 0.1], [0, 0, -a]));
      parts.push(P(box(0.36, 1.2, 0.03), i % 2 ? '#FFF8E7' : '#F2D7A6', [Math.sin(a) * 0.9 + Math.cos(a) * 0.17, Math.cos(a) * 0.9 - Math.sin(a) * 0.17, 0.13], [0, 0, -a]));
    }
    return stripHidden(mergeParts(parts), -2);
  });

/** Balai Tani: rumah kayu besar beratap pelana + teras + papan nama (papan tulisan = atlas terpisah) */
const getDistrictHallGeometry = (): THREE.BufferGeometry =>
  cached('district_hall', () => {
    const wood = '#B07A45';
    const woodDark = '#8A5A33';
    const parts: Part[] = [
      P(box(8, 0.3, 6), '#9C6B3D', [0, 0.15, 0]), // lantai panggung
      P(box(7.4, 2.4, 5.2), '#E9D2A6', [0, 1.5, -0.2]), // dinding
      P(box(7.6, 0.25, 5.4), woodDark, [0, 2.75, -0.2]),
      P(box(1.3, 1.9, 0.08), '#7A4B26', [0, 1.25, 2.44]), // pintu
      P(box(1.1, 0.8, 0.08), '#9EDBF5', [-2.3, 1.7, 2.44]), // jendela
      P(box(1.1, 0.8, 0.08), '#9EDBF5', [2.3, 1.7, 2.44]),
      P(box(1.3, 0.12, 0.12), woodDark, [-2.3, 1.25, 2.47]),
      P(box(1.3, 0.12, 0.12), woodDark, [2.3, 1.25, 2.47]),
      P(box(8, 0.15, 1.6), wood, [0, 0.3, 3.4]), // teras
      P(box(1.8, 0.15, 0.6), woodDark, [0, 0.12, 4.4]), // anak tangga
    ];
    // atap pelana: prisma segitiga memanjang sumbu-x, puncak ke atas (lebar 6,4 · tinggi 2,2)
    const roof = new THREE.CylinderGeometry(1, 1, 8.6, 3, 1, false);
    roof.rotateZ(Math.PI / 2);
    roof.rotateX(-Math.PI / 2);
    roof.scale(1, 1.467, 3.7);
    parts.push(P(roof, '#C0392B', [0, 3.53, -0.2]));
    parts.push(P(box(8.7, 0.16, 0.2), '#8E2A20', [0, 5.0, -0.2])); // bubungan
    parts.push(P(box(4.5, 1.32, 0.1), '#5C3A1C', [0, 3.25, 3.0])); // papan nama (tulisan dari atlas)
    // tiang teras & atap teras
    [-3.6, -1.2, 1.2, 3.6].forEach((x) => parts.push(P(box(0.18, 2.2, 0.18), woodDark, [x, 1.4, 4.0])));
    parts.push(P(box(8.2, 0.14, 2.0), '#A93226', [0, 2.55, 3.3], [0.22, 0, 0]));
    // tong & karung di teras
    parts.push(P(cyl(0.3, 0.3, 0.6, 6), '#8D6E4E', [-3.2, 0.68, 3.0]));
    parts.push(P(ico(0.32, 0), '#D9C49A', [3.1, 0.62, 3.1], undefined, [1, 0.8, 1]));
    return stripHidden(mergeParts(parts));
  });

const getHayBaleGeometry = (): THREE.BufferGeometry =>
  cached('hay', () => mergeParts([P(cyl(0.42, 0.42, 0.9, 6), '#E9C46A', [0, 0.4, 0], [0, 0, Math.PI / 2]), P(box(0.05, 0.86, 0.86), '#C9A44A', [0.3, 0.4, 0])]));

const getWindmillTowerGeometry = (): THREE.BufferGeometry =>
  cached('windmill_tower', () =>
    stripHidden(
      mergeParts([
        P(cyl(0.55, 0.95, 4.2, 6), '#E6D3B3', [0, 2.1, 0]),
        P(cone(0.85, 1.1, 6), '#8E3B2F', [0, 4.7, 0]),
        P(box(0.6, 1.0, 0.08), '#7A4B26', [0, 0.55, 0.92]),
        P(box(0.45, 0.45, 0.08), '#9EDBF5', [0, 2.6, 0.74]),
      ]),
    ),
  );

const getFencePieceGeometry = (): THREE.BufferGeometry =>
  cached('district_fence', () =>
    stripHidden(mergeParts([P(box(0.14, 0.85, 0.14), '#8A5A33', [0, 0.42, 0]), P(box(1.0, 0.09, 0.06), '#B07A45', [0.5, 0.62, 0]), P(box(1.0, 0.09, 0.06), '#B07A45', [0.5, 0.32, 0])])),
  );

const getBoardGeometry = (): THREE.BufferGeometry =>
  cached('district_board', () =>
    stripHidden(mergeParts([P(box(0.14, 1.7, 0.14), '#7A4B26', [-0.9, 0.85, 0]), P(box(0.14, 1.7, 0.14), '#7A4B26', [0.9, 0.85, 0]), P(box(2.1, 1.05, 0.1), '#8A5A33', [0, 1.35, -0.02])])),
  );

/** Semua properti statis Distrik Pak Tani dipanggang jadi SATU mesh vertex-color (1 draw call) */
export const getDistrictStaticGeometry = (): THREE.BufferGeometry =>
  cached('district_static', () => {
    const items: BakeItem[] = [];
    items.push({ geo: getDistrictHallGeometry(), matrix: composeMatrix(20, 0, 15.5) });
    items.push({ geo: getWindmillTowerGeometry(), matrix: composeMatrix(31, 0, 17) });
    const hay = getHayBaleGeometry();
    [
      [27.5, 14.6, 0.2],
      [28.6, 14.8, -0.15],
      [28.1, 15.6, 0.4],
      [28.05, 15.05, 0.1, 0.82],
    ].forEach(([x, z, r, y = 0]) => items.push({ geo: hay, matrix: composeMatrix(x, y, z, r) }));
    items.push({ geo: getBoardGeometry(), matrix: composeMatrix(DISTRICT_BOARD_POS.x, 0, DISTRICT_BOARD_POS.z) });
    // petak kebun percontohan: tanah cokelat (versi farm berwarna putih & diwarnai per-instance) + tanaman matang
    const soil = cached('district_soil', () =>
      stripHidden(
        mergeParts([
          P(box(0.94, 0.1, 0.94), '#8A5A33', [0, 0.05, 0]),
          P(ridgeBox(0.86, 0.05, 0.13), '#9C6B3D', [0, 0.115, -0.28]),
          P(ridgeBox(0.86, 0.05, 0.13), '#9C6B3D', [0, 0.115, 0]),
          P(ridgeBox(0.86, 0.05, 0.13), '#9C6B3D', [0, 0.115, 0.28]),
        ]),
      ),
    );
    const demo: CropId[] = ['wortel', 'tomat', 'kubis', 'semangka', 'jeruk', 'buah_naga', 'mangga', 'kelapa', 'apel'];
    let k = 0;
    for (let z = 14; z <= 18; z += 2)
      for (let x = 9; x <= 13; x += 2) {
        items.push({ geo: soil, matrix: composeMatrix(x + 0.5, 0, z + 0.5) });
        items.push({ geo: getCropGeometry(demo[k % demo.length], 2), matrix: composeMatrix(x + 0.5, 0.13, z + 0.5, k * 0.9) });
        k += 1;
      }
    // pagar kayu keliling halaman (depan terbuka ke jalan)
    const fence = getFencePieceGeometry();
    for (let x = 6; x < 34; x++) items.push({ geo: fence, matrix: composeMatrix(x, 0, 11.6) });
    for (let z = 12; z < 26; z++) {
      items.push({ geo: fence, matrix: composeMatrix(5.6, 0, z, -Math.PI / 2) });
      items.push({ geo: fence, matrix: composeMatrix(34.4, 0, z, -Math.PI / 2) });
    }
    // pepohonan di belakang & samping (luar pagar)
    const treeKinds: ObstacleKind[] = ['tree_a', 'tree_b', 'tree_c'];
    let n = 0;
    for (let x = 1; x < 40; x += 2.4)
      for (let z = 4; z < 11; z += 2.3) {
        const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
        if (h > 0.62) continue;
        items.push({ geo: getLowObstacleGeometry(treeKinds[n % 3], false), matrix: composeMatrix(x + h, 0, z + (h - 0.5), h * 6, 1 + h * 0.4) });
        n += 1;
      }
    for (let z = 12; z < 27; z += 2.6) {
      [1.5, 3.4, 36.5, 38.4].forEach((x, i) => {
        const h = Math.abs(Math.sin(x * 3.1 + z * 7.7) * 4375.85) % 1;
        if (h > 0.7) return;
        items.push({ geo: getLowObstacleGeometry(treeKinds[(i + Math.floor(z)) % 3], false), matrix: composeMatrix(x, 0, z + h, h * 6, 1 + h * 0.3) });
      });
    }
    // semak & pohon di seberang jalan (z > 30) agar tepi peta tidak kosong
    for (let x = -10; x < 44; x += 2.2) {
      const h = Math.abs(Math.sin(x * 9.17) * 1753.3) % 1;
      if (h > 0.55) continue;
      items.push({ geo: getLowObstacleGeometry(h < 0.32 ? 'bush' : 'tree_a', false), matrix: composeMatrix(x + h, 0, 31.4 + h * 2.2, h * 6, 0.9 + h * 0.4) });
    }
    // lentera di jalur masuk
    const lamp = getDecorGeometry('lantern').base;
    [
      [14.5, 22.5],
      [25.5, 22.5],
    ].forEach(([x, z]) => items.push({ geo: lamp, matrix: composeMatrix(x, 0, z) }));
    return stripHidden(bakeGeometries(items));
  });

export const getDistrictLampGlassGeometry = (): THREE.BufferGeometry =>
  cached('district_glass', () => {
    const g = getDecorGeometry('lantern').extra;
    if (!g) return new THREE.BufferGeometry();
    return bakeGeometries(
      [
        [14.5, 22.5],
        [25.5, 22.5],
      ].map(([x, z]) => ({ geo: g, matrix: composeMatrix(x, 0, z) })),
    );
  });

const DISTRICT_BOARD_POS = { x: 23.2, z: 20.4 };
export const DISTRICT_WINDMILL_HUB = { x: 31, y: 3.9, z: 17.95 };

/** Atlas tulisan distrik: papan "Balai Tani Pak Tani" + "Papan Rekrutmen" = 1 tekstur, 1 draw call */
let districtAtlas: { geometry: THREE.BufferGeometry; texture: THREE.CanvasTexture } | null = null;
export const getDistrictSignAtlas = () => {
  if (districtAtlas) return districtAtlas;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawSign(ctx, 0, 0, 512, 192, [{ text: 'Balai Tani Pak Tani', size: 58, color: '#5C3A1C' }], '#F2D7A6');
    drawSign(
      ctx,
      0,
      192,
      512,
      192,
      [
        { text: 'Papan Rekrutmen', size: 54, color: '#7C4A21' },
        { text: 'Pekerja Kebun Permanen', size: 34, color: '#2F7D2B' },
      ],
      '#FFF8E7',
    );
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const hall = new THREE.PlaneGeometry(4.2, 1.1);
  const hu = hall.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < hu.count; i++) hu.setY(i, 0.5 + hu.getY(i) * 0.5);
  hall.translate(20, 3.25, 18.56);
  const board = new THREE.PlaneGeometry(1.95, 0.92);
  const bu = board.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < bu.count; i++) bu.setY(i, bu.getY(i) * 0.5);
  board.translate(DISTRICT_BOARD_POS.x, 1.35, DISTRICT_BOARD_POS.z + 0.04);
  const geometry = mergeGeometries([hall, board], false) ?? hall;
  districtAtlas = { geometry, texture };
  return districtAtlas;
};

/** Pekerja kebun = NPC gabungan + properti peran (1 draw call per pekerja):
 *  Budi: caping (dari look 'straw') + kantong benih · Siti: gembor biru · Joko: celemek oranye */
export const getWorkerGeometry = (role: WorkerRole, look: NpcLook): THREE.BufferGeometry =>
  cached(`worker:${role}`, () => {
    const props: Part[] = [];
    if (role === 'harvester') {
      // Rina: baju kuning dengan selempang & kerah merah + keranjang panen anyaman di punggung
      props.push(P(box(0.08, 0.5, 0.03), '#D32F2F', [0.02, 0.6, 0.205], [0, 0, 0.62])); // selempang depan
      props.push(P(box(0.36, 0.06, 0.24), '#D32F2F', [0, 0.86, 0.0])); // kerah
      props.push(P(box(0.38, 0.06, 0.25), '#C62828', [0, 0.36, 0.0])); // ikat pinggang
      props.push(P(box(0.05, 0.36, 0.03), '#8D6E63', [-0.12, 0.7, -0.2], [0.2, 0, 0])); // tali keranjang
      props.push(P(box(0.05, 0.36, 0.03), '#8D6E63', [0.12, 0.7, -0.2], [0.2, 0, 0]));
      props.push(P(cyl(0.2, 0.15, 0.38, 6), '#B07A45', [0, 0.66, -0.36], [-0.12, 0, 0])); // keranjang
      props.push(P(torus(0.2, 0.025, 4, 6), '#8B5A2B', [0, 0.85, -0.38], [Math.PI / 2 - 0.12, 0, 0]));
      for (let i = 0; i < 3; i++) props.push(P(box(0.4, 0.022, 0.02), '#8B5A2B', [0, 0.54 + i * 0.1, -0.2], [-0.12, 0, 0]));
      // hasil panen menyembul dari keranjang
      props.push(P(ico(0.08, 0), '#FF8A1F', [-0.07, 0.9, -0.38]));
      props.push(P(ico(0.075, 0), '#E8372C', [0.07, 0.91, -0.34]));
      props.push(P(ico(0.07, 0), '#9BD770', [0.02, 0.93, -0.44]));
      props.push(P(cone(0.03, 0.14, 4), '#4CAF50', [-0.08, 1.0, -0.4]));
    } else if (role === 'planter') {
      props.push(P(sph(0.13, 8, 6), '#C9A66B', [0.27, 0.46, 0.06], undefined, [1, 1.2, 0.8]));
      props.push(P(box(0.05, 0.02, 0.2), '#7C4A21', [0.22, 0.6, 0.06], [0, 0, 0.6]));
      props.push(P(cone(0.55, 0.32, 10), '#E9C46A', [0, 1.33, 0])); // caping lebar
    } else if (role === 'waterer') {
      props.push(P(cyl(0.11, 0.13, 0.2, 10), '#3FA7E0', [0.3, 0.3, 0.12]));
      props.push(P(cyl(0.025, 0.03, 0.3, 6), '#2F80ED', [0.3, 0.38, 0.32], [1.0, 0, 0]));
      props.push(P(new THREE.TorusGeometry(0.08, 0.02, 4, 8, Math.PI), '#1C6FB8', [0.3, 0.42, 0.08], [0, Math.PI / 2, 0]));
      props.push(P(sph(0.045, 6, 4), '#9ED8F5', [0.3, 0.47, 0.46]));
    } else {
      props.push(P(box(0.38, 0.44, 0.04), '#FF7A00', [0, 0.49, 0.215])); // celemek oranye
      props.push(P(box(0.4, 0.05, 0.03), '#C25E00', [0, 0.64, 0.226]));
      props.push(P(box(0.05, 0.22, 0.03), '#C25E00', [-0.13, 0.78, 0.18], [0.35, 0, 0]));
      props.push(P(box(0.05, 0.22, 0.03), '#C25E00', [0.13, 0.78, 0.18], [0.35, 0, 0]));
      props.push(P(box(0.15, 0.1, 0.02), '#FFE0B2', [0, 0.43, 0.24])); // kantong
    }
    return bakeGeometries([
      { geo: getNpcMergedGeometry(role === 'planter' ? { ...look, hat: 'none' } : look), matrix: new THREE.Matrix4() },
      { geo: mergeParts(props), matrix: new THREE.Matrix4() },
    ]);
  });

// ============================================================================
// v1.9 — Kandang Ayam, ayam, hewan peliharaan, bendera Hari Pasar Raya
// ============================================================================
/** Kandang Ayam statis (lokal; pusat = dunia (20, 0, 24)) — dipanggang ke properti kebun (0 draw call tambahan) */
export const getCoopGeometry = (): THREE.BufferGeometry =>
  cached('coop', () => {
    const WOOD = '#E9C79A';
    const WOOD_D = '#B98352';
    const DARK = '#7C4A21';
    const ROOF = '#D9603B';
    const parts: Part[] = [
      // tanah jerami area umbaran
      P(box(1.8, 0.02, 2.55), '#D9B26B', [0, 0.012, 0.65]),
      P(box(0.5, 0.022, 0.4), '#C79A55', [-0.3, 0.014, 0.4], [0, 0.3, 0]),
      P(box(0.4, 0.022, 0.3), '#C79A55', [0.4, 0.014, 1.2], [0, -0.4, 0]),
      // rumah ayam panggung
      P(box(1.84, 0.08, 1.42), WOOD_D, [0, 0.42, -1.25]),
      P(box(1.7, 0.7, 1.26), WOOD, [0, 0.81, -1.25]),
      P(box(1.66, 0.48, 0.48), WOOD, [0, 1.16, -1.25], [Math.PI / 4, 0, 0], [1, 1, 1]),
      // atap pelana terakota
      P(box(1.98, 0.06, 0.86), ROOF, [0, 1.36, -0.95], [0.62, 0, 0]),
      P(box(1.98, 0.06, 0.86), ROOF, [0, 1.36, -1.55], [-0.62, 0, 0]),
      P(box(2.02, 0.08, 0.1), '#A8432A', [0, 1.63, -1.25]),
      // pintu, jendela, papan
      P(box(0.36, 0.44, 0.02), '#4A2E1A', [0.32, 0.68, -0.615]),
      P(box(0.44, 0.05, 0.03), DARK, [0.32, 0.92, -0.61]),
      P(box(0.28, 0.22, 0.02), '#5B3A22', [-0.38, 0.86, -0.615]),
      P(box(0.34, 0.04, 0.03), DARK, [-0.38, 0.99, -0.61]),
      P(box(0.34, 0.04, 0.03), DARK, [-0.38, 0.73, -0.61]),
      P(box(1.72, 0.04, 0.03), WOOD_D, [0, 0.5, -0.615]),
      P(box(1.72, 0.04, 0.03), WOOD_D, [0, 1.12, -0.615]),
      // tangga titian ke pintu
      P(box(0.3, 0.04, 0.78), '#A66A38', [0.32, 0.22, -0.3], [0.57, 0, 0]),
    ];
    for (let i = 0; i < 4; i++) parts.push(P(box(0.3, 0.03, 0.03), DARK, [0.32, 0.38 - i * 0.1, -0.52 + i * 0.15], [0.57, 0, 0]));
    // tiang panggung
    for (const x of [-0.82, 0.82]) for (const z of [-1.88, -0.62]) parts.push(P(box(0.09, 0.42, 0.09), DARK, [x, 0.21, z]));
    // kotak sarang bertutup di sisi kanan + jerami
    parts.push(P(box(0.3, 0.32, 0.62), WOOD_D, [1.0, 0.68, -1.25]));
    parts.push(P(box(0.36, 0.05, 0.68), ROOF, [1.02, 0.87, -1.25], [0, 0, -0.35]));
    parts.push(P(box(0.26, 0.05, 0.56), '#E2B45C', [0.98, 0.82, -1.25]));
    // pagar umbaran: tiang + 2 palang + kisi
    const posts: Array<[number, number]> = [
      [-0.92, -0.6],
      [-0.92, 0.4],
      [-0.92, 1.92],
      [0.92, -0.6],
      [0.92, 0.4],
      [0.92, 1.92],
      [-0.3, 1.92],
      [0.3, 1.92],
    ];
    posts.forEach(([x, z]) => {
      parts.push(P(box(0.08, 0.62, 0.08), DARK, [x, 0.31, z]));
      parts.push(P(cone(0.07, 0.1, 4), '#6B4423', [x, 0.67, z], [0, Math.PI / 4, 0]));
    });
    for (const y of [0.24, 0.52]) {
      for (const x of [-0.92, 0.92]) parts.push(P(box(0.04, 0.04, 2.52), '#A66A38', [x, y, 0.66]));
      parts.push(P(box(0.62, 0.04, 0.04), '#A66A38', [-0.61, y, 1.92]));
      parts.push(P(box(0.62, 0.04, 0.04), '#A66A38', [0.61, y, 1.92]));
    }
    for (let i = 0; i < 6; i++) {
      const z = -0.4 + i * 0.4;
      parts.push(P(box(0.02, 0.44, 0.02), '#D8CFC0', [-0.92, 0.32, z]));
      parts.push(P(box(0.02, 0.44, 0.02), '#D8CFC0', [0.92, 0.32, z]));
    }
    for (const x of [-0.75, -0.5, 0.5, 0.75]) parts.push(P(box(0.02, 0.44, 0.02), '#D8CFC0', [x, 0.32, 1.92]));
    // pintu umbaran (setengah terbuka)
    parts.push(P(box(0.56, 0.36, 0.03), '#C08850', [-0.02, 0.3, 2.05], [0, 0.5, 0]));
    // palung pakan + air minum
    parts.push(P(box(0.52, 0.1, 0.16), '#8B5A2B', [-0.5, 0.06, 1.48]));
    parts.push(P(box(0.46, 0.02, 0.1), '#F2C94C', [-0.5, 0.115, 1.48]));
    parts.push(P(cyl(0.14, 0.12, 0.06, 6), '#78909C', [0.55, 0.035, 1.5]));
    parts.push(P(cyl(0.11, 0.11, 0.012, 6), '#7FD3F0', [0.55, 0.068, 1.5]));
    // butiran jagung tercecer
    const corn: Array<[number, number]> = [
      [-0.2, 1.2],
      [0.1, 0.9],
      [-0.4, 0.7],
      [0.3, 0.4],
      [0.05, 1.5],
    ];
    corn.forEach(([x, z]) => parts.push(P(box(0.03, 0.02, 0.03), '#F2C94C', [x, 0.03, z])));
    return stripHidden(mergeParts(parts));
  });

/** Ayam (menghadap +z, titik pangkal = kaki) — 1 InstancedMesh untuk 3 ayam */
export const getChickenGeometry = (): THREE.BufferGeometry =>
  cached('chicken', () =>
    mergeParts([
      P(sph(0.13, 8, 6), '#FFFFFF', [0, 0.2, 0], undefined, [0.9, 0.85, 1.15]),
      P(sph(0.07, 6, 4), '#F0F0F0', [0.11, 0.21, -0.01], undefined, [0.45, 0.75, 1.15]),
      P(sph(0.07, 6, 4), '#F0F0F0', [-0.11, 0.21, -0.01], undefined, [0.45, 0.75, 1.15]),
      P(cone(0.075, 0.16, 4), '#FFFFFF', [0, 0.29, -0.13], [-0.75, 0, 0]),
      P(sph(0.075, 6, 4), '#FFFFFF', [0, 0.34, 0.1]),
      P(box(0.025, 0.06, 0.08), '#E53935', [0, 0.42, 0.1]),
      P(sph(0.026, 5, 3), '#E53935', [0, 0.29, 0.165]),
      P(cone(0.026, 0.065, 4), '#FFB300', [0, 0.335, 0.19], [Math.PI / 2, 0, 0]),
      P(sph(0.016, 5, 3), '#1E1E1E', [0.052, 0.36, 0.145]),
      P(sph(0.016, 5, 3), '#1E1E1E', [-0.052, 0.36, 0.145]),
      P(cyl(0.013, 0.013, 0.12, 4), '#FFB300', [0.045, 0.06, 0]),
      P(cyl(0.013, 0.013, 0.12, 4), '#FFB300', [-0.045, 0.06, 0]),
      P(box(0.04, 0.012, 0.07), '#FFB300', [0.045, 0.006, 0.03]),
      P(box(0.04, 0.012, 0.07), '#FFB300', [-0.045, 0.006, 0.03]),
    ]),
  );

/** Hewan peliharaan: badan berdiri / duduk (menghadap +z) + ekor terpisah (dikibaskan via ref) */
export const getPetGeometry = (kind: 'kucing' | 'shiba', pose: 'stand' | 'sit', main: string, belly: string, accent: string): THREE.BufferGeometry =>
  cached(`pet:${kind}:${pose}:${main}`, () => {
    const dog = kind === 'shiba';
    const k = dog ? 1.15 : 1;
    const parts: Part[] = [];
    const sit = pose === 'sit';
    const hy = sit ? 0.58 : 0.48; // tinggi kepala
    const hz = sit ? 0.14 : 0.26;
    // badan
    if (sit) {
      parts.push(P(sph(0.2, 8, 6), main, [0, 0.25, -0.04], [-0.75, 0, 0], [0.85, 0.8, 1.25]));
      parts.push(P(sph(0.13, 6, 4), belly, [0, 0.3, 0.1], [-0.5, 0, 0], [0.9, 1.2, 0.6]));
      // kaki depan tegak + kaki belakang terlipat
      for (const x of [-0.08, 0.08]) {
        parts.push(P(cyl(0.042, 0.04, 0.26, 5), main, [x, 0.13, 0.12]));
        parts.push(P(sph(0.045, 5, 3), belly, [x, 0.02, 0.15], undefined, [1, 0.6, 1.3]));
        parts.push(P(sph(0.09, 6, 4), main, [x * 1.6, 0.1, -0.12], undefined, [0.7, 0.8, 1.2]));
      }
    } else {
      parts.push(P(sph(0.2, 8, 6), main, [0, 0.3, 0], undefined, [0.82, 0.72, 1.35]));
      parts.push(P(sph(0.14, 6, 4), belly, [0, 0.25, 0.06], undefined, [0.85, 0.7, 1.3]));
      for (const x of [-0.09, 0.09])
        for (const z of [-0.15, 0.15]) {
          parts.push(P(cyl(0.042, 0.04, 0.22, 5), main, [x, 0.11, z]));
          parts.push(P(sph(0.045, 5, 3), belly, [x, 0.02, z + 0.02], undefined, [1, 0.6, 1.3]));
        }
    }
    // garis loreng (kucing) / pelana punggung (shiba)
    if (!dog) {
      for (let i = 0; i < 3; i++)
        parts.push(P(box(sit ? 0.24 : 0.27, 0.022, 0.04), accent, [0, sit ? 0.39 - i * 0.07 : 0.435, sit ? -0.12 - i * 0.04 : -0.12 + i * 0.12], [sit ? -0.75 : 0, 0, 0]));
    } else {
      parts.push(P(sph(0.16, 6, 4), accent, [0, sit ? 0.37 : 0.42, sit ? -0.1 : -0.05], sit ? [-0.75, 0, 0] : undefined, [0.75, 0.35, 1.1]));
    }
    // kepala
    parts.push(P(sph(0.16, 8, 6), main, [0, hy, hz], undefined, dog ? [1, 0.95, 1.05] : [1.05, 0.95, 0.95]));
    parts.push(P(sph(dog ? 0.085 : 0.07, 6, 4), belly, [0, hy - 0.05, hz + (dog ? 0.15 : 0.12)], undefined, dog ? [0.95, 0.75, 1.25] : [1.25, 0.8, 0.8]));
    parts.push(P(sph(0.025, 5, 3), dog ? '#2B1B10' : '#F48FB1', [0, hy - 0.02, hz + (dog ? 0.25 : 0.19)]));
    parts.push(P(sph(0.024, 5, 3), '#1E1E1E', [0.065, hy + 0.04, hz + 0.135], undefined, [1, 1.3, 0.6]));
    parts.push(P(sph(0.024, 5, 3), '#1E1E1E', [-0.065, hy + 0.04, hz + 0.135], undefined, [1, 1.3, 0.6]));
    if (dog) {
      parts.push(P(sph(0.06, 5, 3), belly, [0.09, hy - 0.04, hz + 0.08], undefined, [1, 0.8, 1]));
      parts.push(P(sph(0.06, 5, 3), belly, [-0.09, hy - 0.04, hz + 0.08], undefined, [1, 0.8, 1]));
      parts.push(P(box(0.24, 0.045, 0.06), '#E63946', [0, hy - 0.16, hz - 0.02])); // kalung
    } else {
      parts.push(P(box(0.2, 0.035, 0.05), '#2EC4B6', [0, hy - 0.15, hz - 0.03])); // kalung
      parts.push(P(sph(0.022, 5, 3), '#FFC83D', [0, hy - 0.18, hz + 0.01]));
    }
    // telinga segitiga
    for (const sx of [-1, 1]) {
      parts.push(P(cone(dog ? 0.065 : 0.06, dog ? 0.13 : 0.12, 4), main, [sx * 0.09, hy + 0.15, hz - 0.02], [0, Math.PI / 4, sx * -0.2]));
      parts.push(P(cone(0.035, 0.08, 4), dog ? belly : '#F8BBD0', [sx * 0.09, hy + 0.14, hz + 0.01], [0, Math.PI / 4, sx * -0.2]));
    }
    return mergeParts(parts.map((pt) => ({ ...pt, s: typeof pt.s === 'number' ? pt.s * k : pt.s ? [pt.s[0] * k, pt.s[1] * k, pt.s[2] * k] : k, p: pt.p ? [pt.p[0] * k, pt.p[1] * k, pt.p[2] * k] : pt.p })));
  });

/** Ekor (pangkal di titik 0, memanjang ke -z & naik) */
export const getPetTailGeometry = (kind: 'kucing' | 'shiba', main: string, belly: string): THREE.BufferGeometry =>
  cached(`pet_tail:${kind}:${main}`, () =>
    kind === 'shiba'
      ? mergeParts([
          P(torus(0.1, 0.045, 4, 8, Math.PI * 1.3), main, [0, 0.1, -0.02], [0, Math.PI / 2, 0.3]),
          P(sph(0.05, 5, 3), belly, [0, 0.19, 0.05]),
        ])
      : mergeParts([
          P(cyl(0.032, 0.04, 0.22, 5), main, [0, 0.06, -0.09], [-1.0, 0, 0]),
          P(cyl(0.028, 0.032, 0.2, 5), main, [0, 0.2, -0.18], [-0.35, 0, 0]),
          P(sph(0.034, 5, 3), '#C0611B', [0, 0.3, -0.21]),
        ]),
  );

// ---- Bendera Hari Pasar Raya (1 mesh gabungan, berkibar via shader + uniform waktu dari ref)
export const buntingUniforms = { uTime: { value: 0 } };
export const buntingMaterial = (() => {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = buntingUniforms.uTime;
    shader.vertexShader =
      'uniform float uTime;\nattribute float aSway;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  transformed.z += sin(uTime * 3.4 + position.x * 2.3) * aSway * 0.08;\n  transformed.x += cos(uTime * 2.7 + position.x * 1.7) * aSway * 0.03;',
      );
  };
  m.customProgramCacheKey = () => 'bunting_v19';
  return m;
})();

const BUNTING_COLORS = ['#E63946', '#FFC83D', '#2EC4B6', '#FF6B9A', '#7BC96F', '#3A86FF'];
const KIOSK_FRONT_POSTS: Record<BuildingTier, { hw: number; z: number; h: number }> = {
  1: { hw: 1.42, z: 0.92, h: 2.2 },
  2: { hw: 1.66, z: 0.95, h: 2.36 },
  3: { hw: 1.8, z: 1.05, h: 2.42 },
};

/** Untai bendera segitiga antara 2 titik dunia (melengkung), + atribut aSway (0 = tali, 1 = ujung bendera) */
const pushBunting = (pos: number[], col: number[], sway: number[], ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number, flags: number, seed: number) => {
  const c = new THREE.Color();
  const at = (t: number): [number, number, number] => [ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(Math.PI * t) * sag, az + (bz - az) * t];
  const tri = (p1: number[], p2: number[], p3: number[], hex: string, s1: number, s2: number, s3: number) => {
    c.set(hex);
    pos.push(...p1, ...p2, ...p3);
    for (let i = 0; i < 3; i++) col.push(c.r, c.g, c.b);
    sway.push(s1, s2, s3);
  };
  // tali
  const seg = 12;
  for (let i = 0; i < seg; i++) {
    const p = at(i / seg);
    const q = at((i + 1) / seg);
    tri([p[0], p[1] + 0.018, p[2]], [q[0], q[1] + 0.018, q[2]], [q[0], q[1] - 0.018, q[2]], '#F4F1EA', 0, 0, 0);
    tri([p[0], p[1] + 0.018, p[2]], [q[0], q[1] - 0.018, q[2]], [p[0], p[1] - 0.018, p[2]], '#F4F1EA', 0, 0, 0);
  }
  // bendera segitiga
  for (let i = 0; i < flags; i++) {
    const t0 = (i + 0.2) / flags;
    const t1 = (i + 0.8) / flags;
    const p = at(t0);
    const q = at(t1);
    const m = at((t0 + t1) / 2);
    tri([p[0], p[1], p[2]], [q[0], q[1], q[2]], [m[0], m[1] - 0.3, m[2] + 0.01], BUNTING_COLORS[(i + seed) % BUNTING_COLORS.length], 0, 0, 1);
  }
};

/** Bendera kios (antara tiang depan, sesuai tier) + gerbang kebun — dalam koordinat dunia */
export const getBuntingGeometry = (kioskTier: BuildingTier): THREE.BufferGeometry =>
  cached(`bunting:${kioskTier}`, () => {
    const pos: number[] = [];
    const col: number[] = [];
    const sway: number[] = [];
    const kp = KIOSK_FRONT_POSTS[kioskTier];
    // di depan tiang kios, di bawah tepi tenda (terlihat jelas dari kamera isometrik)
    const kz = 35 + kp.z + 0.16;
    const ky = kp.h - 0.34;
    pushBunting(pos, col, sway, 23.5 - kp.hw, ky, kz, 23.5 + kp.hw, ky, kz, 0.24, 9, 0);
    // untaian samping kanan: tiang depan → tiang belakang
    pushBunting(pos, col, sway, 23.5 + kp.hw + 0.07, ky, 35 + kp.z, 23.5 + kp.hw + 0.07, ky + 0.12, 35 - 0.95, 0.2, 5, 3);
    const gz = FARM_FRONT_Z + 0.2;
    pushBunting(pos, col, sway, 18.45, 2.3, gz, 21.55, 2.3, gz, 0.42, 9, 1);
    // untaian kedua di gerbang: dari puncak tiang ke tengah atas papan nama
    pushBunting(pos, col, sway, 18.45, 2.38, gz - 0.05, 20, 2.86, gz - 0.05, 0.14, 4, 4);
    pushBunting(pos, col, sway, 20, 2.86, gz - 0.05, 21.55, 2.38, gz - 0.05, 0.14, 4, 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  });

// ============================================================================
// v1.25 — Lalu lintas jalan: motor bebek + pengendara berhelm, sedan & pick-up pasar (low-poly, 1 mesh/kendaraan).
// Semua menghadap +X (rotation.y = 0 → melaju ke +X; π → ke −X). Roda & lampu = InstancedMesh terpisah (lihat RoadTraffic).
// ============================================================================
export const MOTOR_VARIANTS = [
  { body: '#E63946', helmet: '#FFFFFF', shirt: '#2A9D8F', pants: '#264653', skin: '#E0A87E' },
  { body: '#1D6FB8', helmet: '#FFD93D', shirt: '#F4A261', pants: '#3D405B', skin: '#C68642' },
  { body: '#2B2D42', helmet: '#E76F51', shirt: '#90BE6D', pants: '#2B2D42', skin: '#8D5524' },
  { body: '#F4D35E', helmet: '#1D3557', shirt: '#FF6B9A', pants: '#264653', skin: '#F1C27D' },
] as const;
/** titik roda motor (x, y) — roda di lajur tengah z = 0 */
export const MOTOR_WHEELS: Array<[number, number, number]> = [
  [0.43, 0.2, 0],
  [-0.43, 0.2, 0],
];
export const MOTOR_WHEEL_R = 0.2;
export const MOTOR_LAMPS: Array<[number, number, number]> = [[0.47, 0.84, 0]];

export const getTrafficMotorGeometry = (variant: number): THREE.BufferGeometry =>
  cached(`traffic_motor_${variant}`, () => {
    const v = MOTOR_VARIANTS[variant % MOTOR_VARIANTS.length];
    return mergeParts([
      // bodi skuter / motor bebek
      P(box(0.58, 0.08, 0.3), '#3A3A3A', [0.02, 0.3, 0]),
      P(box(0.46, 0.3, 0.34), v.body, [-0.22, 0.46, 0]),
      P(box(0.46, 0.09, 0.3), '#2B2B2B', [-0.2, 0.66, 0]),
      P(box(0.13, 0.52, 0.36), v.body, [0.3, 0.52, 0], [0, 0, -0.32]),
      P(box(0.26, 0.06, 0.24), v.body, [0.43, 0.38, 0], [0, 0, 0.25]),
      P(cyl(0.035, 0.035, 0.42), '#555555', [0.38, 0.74, 0], [0, 0, -0.32]),
      P(box(0.06, 0.05, 0.52), '#333333', [0.43, 0.94, 0]),
      P(box(0.06, 0.1, 0.14), '#FFF3B0', [0.46, 0.84, 0]),
      P(box(0.05, 0.06, 0.12), '#D62828', [-0.46, 0.55, 0]),
      // pengendara berhelm
      P(box(0.42, 0.12, 0.3), v.pants, [-0.06, 0.76, 0]),
      P(box(0.12, 0.34, 0.1), v.pants, [0.12, 0.55, 0.11]),
      P(box(0.12, 0.34, 0.1), v.pants, [0.12, 0.55, -0.11]),
      P(box(0.24, 0.44, 0.34), v.shirt, [-0.16, 1.02, 0], [0, 0, -0.12]),
      P(box(0.34, 0.08, 0.08), v.shirt, [0.12, 1.06, 0.19], [0, 0, -0.35]),
      P(box(0.34, 0.08, 0.08), v.shirt, [0.12, 1.06, -0.19], [0, 0, -0.35]),
      P(sph(0.045), v.skin, [0.33, 0.96, 0.21]),
      P(sph(0.045), v.skin, [0.33, 0.96, -0.21]),
      P(sph(0.15), v.skin, [-0.13, 1.36, 0]),
      P(sph(0.19, 8, 6), v.helmet, [-0.15, 1.42, 0]),
      P(box(0.05, 0.12, 0.26), '#1E1E1E', [0.02, 1.38, 0]),
    ]);
  });

export const CAR_VARIANTS = [
  { kind: 'sedan', body: '#E63946', roof: '#F1F1F1' },
  { kind: 'pickup', body: '#2A9D8F', roof: '#2A9D8F' },
  { kind: 'sedan', body: '#457B9D', roof: '#457B9D' },
  { kind: 'pickup', body: '#F4A261', roof: '#F4A261' },
] as const;
export const CAR_WHEELS: Array<[number, number, number]> = [
  [0.62, 0.22, 0.44],
  [0.62, 0.22, -0.44],
  [-0.62, 0.22, 0.44],
  [-0.62, 0.22, -0.44],
];
export const CAR_WHEEL_R = 0.22;
export const CAR_LAMPS: Array<[number, number, number]> = [
  [0.99, 0.47, 0.3],
  [0.99, 0.47, -0.3],
];

export const getTrafficCarGeometry = (variant: number): THREE.BufferGeometry =>
  cached(`traffic_car_${variant}`, () => {
    const v = CAR_VARIANTS[variant % CAR_VARIANTS.length];
    const glass = '#2E4A62';
    const parts: Part[] = [
      P(box(1.94, 0.36, 0.96), v.body, [0, 0.4, 0]),
      P(box(0.1, 0.14, 0.92), '#B9BEC4', [0.99, 0.3, 0]),
      P(box(0.1, 0.14, 0.92), '#B9BEC4', [-0.99, 0.3, 0]),
      P(box(0.04, 0.1, 0.2), '#FFF3B0', [0.985, 0.47, 0.3]),
      P(box(0.04, 0.1, 0.2), '#FFF3B0', [0.985, 0.47, -0.3]),
      P(box(0.04, 0.1, 0.18), '#C1121F', [-0.985, 0.47, 0.32]),
      P(box(0.04, 0.1, 0.18), '#C1121F', [-0.985, 0.47, -0.32]),
      P(box(1.7, 0.05, 0.98), '#3A3A3A', [0, 0.23, 0]),
    ];
    if (v.kind === 'sedan') {
      parts.push(
        P(box(1.02, 0.3, 0.88), glass, [-0.1, 0.73, 0]),
        P(box(0.96, 0.07, 0.86), v.roof, [-0.12, 0.91, 0]),
        P(box(0.06, 0.3, 0.86), v.body, [-0.1, 0.73, 0]),
      );
    } else {
      // pick-up pasar: kabin depan + bak terbuka berisi peti buah
      parts.push(
        P(box(0.62, 0.36, 0.9), glass, [0.42, 0.76, 0]),
        P(box(0.6, 0.07, 0.88), v.roof, [0.41, 0.97, 0]),
        P(box(0.06, 0.36, 0.88), v.body, [0.12, 0.76, 0]),
        P(box(1.02, 0.08, 0.94), v.body, [-0.47, 0.62, 0.0]),
        P(box(1.02, 0.18, 0.06), v.body, [-0.47, 0.7, 0.45]),
        P(box(1.02, 0.18, 0.06), v.body, [-0.47, 0.7, -0.45]),
        P(box(0.32, 0.22, 0.32), '#C8954C', [-0.66, 0.77, 0.2]),
        P(box(0.32, 0.22, 0.32), '#B5803E', [-0.3, 0.77, -0.18]),
        P(sph(0.07), '#FF8A1F', [-0.66, 0.92, 0.2]),
        P(sph(0.07), '#E8372C', [-0.3, 0.92, -0.18]),
        P(sph(0.07), '#FFD23F', [-0.62, 0.92, 0.28]),
      );
    }
    return mergeParts(parts);
  });

/** roda (sumbu putar = Z lokal → berguling saat melaju sepanjang X) */
export const getTrafficWheelGeometry = (): THREE.BufferGeometry =>
  cached('traffic_wheel', () =>
    mergeParts([
      P(new THREE.CylinderGeometry(1, 1, 0.12, 10), '#1F1F1F', [0, 0, 0], [Math.PI / 2, 0, 0]),
      P(new THREE.CylinderGeometry(0.45, 0.45, 0.13, 6), '#BFC3C7', [0, 0, 0], [Math.PI / 2, 0, 0]),
    ]),
  );

/** pendar lampu depan (sore/malam) — bola kecil tak terpengaruh cahaya */
export const getTrafficLampGeometry = (): THREE.BufferGeometry => cached('traffic_lamp', () => new THREE.SphereGeometry(0.09, 6, 4));

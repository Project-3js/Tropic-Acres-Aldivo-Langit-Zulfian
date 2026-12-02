import { useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CropId, CropStage, DecorItemId, NpcLook, ObstacleKind } from '../types/game';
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
  pipe: () => ({
    base: mergeParts([
      P(box(1.0, 0.12, 0.16), '#9A9A94', [0, 0.06, -0.3]),
      P(box(1.0, 0.12, 0.16), '#9A9A94', [0, 0.06, 0.3]),
      P(box(1.0, 0.04, 0.5), '#6B4E37', [0, 0.02, 0]),
      P(dodec(0.07), '#B5B5AE', [0.3, 0.14, -0.32], undefined, [1, 0.6, 1]),
      P(dodec(0.06), '#B5B5AE', [-0.25, 0.14, 0.31], undefined, [1, 0.6, 1]),
    ]),
    extra: mergeParts([P(box(1.0, 0.03, 0.44), '#FFFFFF', [0, 0.07, 0])]),
    extraKind: 'water',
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
};

const decorCache = new Map<DecorItemId, DecorGeometrySet>();
export const getDecorGeometry = (id: DecorItemId): DecorGeometrySet => {
  const hit = decorCache.get(id);
  if (hit) return hit;
  const set = DECOR_BUILDERS[id]();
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

let houseCache: HouseGeometrySet | null = null;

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

export const getHouseGeometry = (): HouseGeometrySet => {
  if (houseCache) return houseCache;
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

  houseCache = {
    floor: mergeParts(floorParts),
    interior: mergeParts(interior),
    porch: mergeParts(porch),
    door: mergeParts(door),
    walls: { back: mergeParts(back), front: mergeParts(front), left: mergeParts(left), right: mergeParts(right) },
    roof: mergeParts(roof),
    lampGlass: mergeParts([P(cone(0.14, 0.16, 8), '#FFFFFF', [1.5, FL + 0.88, -1.5])]),
  };
  return houseCache;
};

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
  // tiang & atap
  parts.push(P(box(0.09, 1.5, 0.09), '#7C4A21', [wx - 0.62, 0.75, wz]));
  parts.push(P(box(0.09, 1.5, 0.09), '#7C4A21', [wx + 0.62, 0.75, wz]));
  parts.push(P(cyl(0.05, 0.05, 1.3, 6), '#8B5A2B', [wx, 1.25, wz], [0, 0, Math.PI / 2]));
  parts.push(P(cyl(0.07, 0.07, 0.3, 8), '#C9A66B', [wx, 1.25, wz], [0, 0, Math.PI / 2]));
  parts.push(P(box(0.05, 0.2, 0.05), '#7C4A21', [wx + 0.72, 1.18, wz + 0.08]));
  parts.push(P(box(1.6, 0.07, 0.7), '#C8553D', [wx, 1.68, wz - 0.26], [0.6, 0, 0]));
  parts.push(P(box(1.6, 0.07, 0.7), '#D35435', [wx, 1.68, wz + 0.26], [-0.6, 0, 0]));
  parts.push(P(box(1.65, 0.08, 0.1), '#8E3420', [wx, 1.88, wz]));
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
}
let kioskCache: KioskGeometrySet | null = null;
export const getKioskGeometry = (): KioskGeometrySet => {
  if (kioskCache) return kioskCache;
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
  kioskCache = { base: mergeParts(parts), stripesMain: mergeParts(mainParts), stripesAlt: mergeParts(altParts) };
  return kioskCache;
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

export const getNpcGeometry = (look: NpcLook): CharacterGeometrySet => {
  const key = `npc:${look.shirt}|${look.pants}|${look.skin}|${look.hair}|${look.hat}|${look.hatColor}`;
  const hit = charCache.get(key);
  if (hit) return hit;
  const head = headParts(look.skin, look.hair);
  if (look.hat === 'cap') {
    head.push(P(sph(0.275, 12, 8, ), look.hatColor, [0, 0.07, -0.02], undefined, [1, 0.75, 1]));
    head.push(P(box(0.3, 0.03, 0.2), look.hatColor, [0, 0.1, 0.25]));
  } else if (look.hat === 'straw') {
    head.push(P(cone(0.45, 0.28, 12), '#E8C25A', [0, 0.26, 0]));
  } else if (look.hat === 'scarf') {
    head.push(P(sph(0.28, 12, 10), look.hatColor, [0, 0.04, -0.05], undefined, [1.02, 1, 0.98]));
  } else {
    head.push(P(sph(0.1, 8, 6), look.hair, [0, 0.2, -0.18]));
  }
  const torso: Part[] = [
    P(cyl(0.19, 0.23, 0.42, 12), look.shirt, [0, 0.21, 0]),
    P(cyl(0.21, 0.23, 0.12, 12), look.pants, [0, 0.04, 0]),
    P(cyl(0.08, 0.1, 0.06, 8), look.skin, [0, 0.45, 0]),
    P(box(0.1, 0.1, 0.02), '#FFFFFF', [0.08, 0.3, 0.205]),
  ];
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
}
let motorCache: MotorGeometrySet | null = null;
export const getMotorGeometry = (): MotorGeometrySet => {
  if (motorCache) return motorCache;
  const teal = '#2A9D8F';
  const body: Part[] = [
    P(box(0.34, 0.08, 0.62), '#4B5563', [0, 0.32, 0]),
    P(box(0.4, 0.3, 0.56), teal, [0, 0.5, -0.26]),
    P(box(0.42, 0.06, 0.6), '#FFFFFF', [0, 0.36, -0.26]),
    P(box(0.33, 0.09, 0.52), '#5D4037', [0, 0.69, -0.23]),
    P(box(0.38, 0.58, 0.12), teal, [0, 0.58, 0.36], [-0.28, 0, 0]),
    P(box(0.22, 0.07, 0.34), teal, [0, 0.52, 0.5]),
    P(cyl(0.03, 0.03, 0.52, 6), '#9CA3AF', [0, 0.86, 0.44], [-0.32, 0, 0]),
    P(cyl(0.024, 0.024, 0.62, 6), '#1F2937', [0, 1.1, 0.52], [0, 0, Math.PI / 2]),
    P(cyl(0.035, 0.035, 0.1, 6), '#111827', [0.3, 1.1, 0.52], [0, 0, Math.PI / 2]),
    P(cyl(0.035, 0.035, 0.1, 6), '#111827', [-0.3, 1.1, 0.52], [0, 0, Math.PI / 2]),
    P(sph(0.075, 10, 8), '#FFE082', [0, 1.0, 0.62]),
    P(box(0.16, 0.12, 0.1), teal, [0, 1.0, 0.56]),
    P(box(0.03, 0.18, 0.03), '#1F2937', [0.22, 1.2, 0.5]),
    P(box(0.03, 0.18, 0.03), '#1F2937', [-0.22, 1.2, 0.5]),
    P(sph(0.045, 6, 5), '#CFD8DC', [0.22, 1.3, 0.5]),
    P(sph(0.045, 6, 5), '#CFD8DC', [-0.22, 1.3, 0.5]),
    P(box(0.42, 0.04, 0.32), '#6B7280', [0, 0.76, -0.62]),
    P(box(0.38, 0.22, 0.3), '#C08850', [0, 0.89, -0.62]),
    P(sph(0.07, 7, 5), '#FF8A1F', [-0.1, 1.03, -0.6]),
    P(sph(0.07, 7, 5), '#E8372C', [0.05, 1.04, -0.66]),
    P(sph(0.07, 7, 5), '#9BD770', [0.12, 1.02, -0.56]),
    P(cyl(0.04, 0.05, 0.38, 6), '#9CA3AF', [0.17, 0.3, -0.46], [Math.PI / 2, 0, 0]),
    P(box(0.06, 0.06, 0.06), '#E63946', [0, 0.62, -0.56]),
  ];
  motorCache = {
    body: mergeParts(body),
    wheel: mergeParts([
      P(cyl(0.22, 0.22, 0.12, 14), '#1F2937', [0, 0, 0], [0, 0, Math.PI / 2]),
      P(cyl(0.1, 0.1, 0.135, 10), '#CBD5E1', [0, 0, 0], [0, 0, Math.PI / 2]),
      P(box(0.14, 0.03, 0.3), '#94A3B8', [0, 0, 0]),
    ]),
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
export const getHouseStaticGeometry = (): THREE.BufferGeometry =>
  cached('house_static', () => {
    const h = getHouseGeometry();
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

/** Kios: badan + bingkai papan nama + bingkai papan status digabung */
export const getKioskStaticGeometry = (): THREE.BufferGeometry =>
  cached('kiosk_static', () => {
    const k = getKioskGeometry();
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
export const getKioskStripesGeometry = (main: string, alt: string): THREE.BufferGeometry =>
  cached(`kiosk_stripes:${main}:${alt}`, () => {
    const k = getKioskGeometry();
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
  cached(`npcm:${look.shirt}|${look.pants}|${look.skin}|${look.hair}|${look.hat}|${look.hatColor}`, () => stripHidden(bakeGeometries(characterPose(getNpcGeometry(look), false)), -0.9));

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
export const getHouseShellGeometry = (): THREE.BufferGeometry =>
  cached('house_shell', () => {
    const h = getHouseGeometry();
    return stripHidden(mergeGeometries([h.walls.back, h.walls.front, h.walls.left, h.walls.right, h.roof], false) ?? h.roof);
  });

/** Rumah statis + pintu tertutup — dipakai saat tidak ada animasi pintu */
export const FARM_FRONT_Z = _FRONT + 0.5;

/**
 * Semua properti statis kebun dipanggang ke 1 geometri berkoordinat dunia:
 * gerbang, papan Perluas Lahan, papan Riset Pasar, lentera gerbang, sumur, dan kios (+ kanopi).
 * Dibuat ulang hanya saat warna tenda berubah atau override .glb berubah.
 */
export const getFarmPropsGeometry = (main: string, alt: string, includeWell: boolean, includeKiosk: boolean): THREE.BufferGeometry =>
  cached(`farm_props:${main}:${alt}:${includeWell}:${includeKiosk}`, () => {
    const lantern = getDecorGeometry('lantern');
    const items: BakeItem[] = [
      { geo: getGateGeometry(), matrix: composeMatrix(20, 0, FARM_FRONT_Z) },
      { geo: getExpandSignGeometry(), matrix: composeMatrix(_SIGN[0] + 0.5, 0, _SIGN[1] + 0.5) },
      { geo: getResearchBoardGeometry(), matrix: composeMatrix(_BOARD[0] + 0.5, 0, _BOARD[1] + 0.45) },
      ..._LANTERNS.map(([x, z]) => ({ geo: lantern.base, matrix: composeMatrix(x + 0.5, 0, z + 0.5) })),
    ];
    if (includeWell) items.push({ geo: getWellStaticGeometry(), matrix: composeMatrix(22, 0, 23) });
    if (includeKiosk) {
      items.push({ geo: getKioskStaticGeometry(), matrix: composeMatrix(23.5, 0, 35) });
      items.push({ geo: getKioskStripesGeometry(main, alt), matrix: composeMatrix(23.5, 0, 35) });
    }
    return stripHidden(bakeGeometries(items));
  });

/** Kaca lentera gerbang (1) — emissive menyala malam */
export const getFarmGlassGeometry = (): THREE.BufferGeometry => getGateLanternsGeometry(_LANTERNS).glass;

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
export const getWorkerGeometry = (role: 'planter' | 'waterer' | 'seller', look: NpcLook): THREE.BufferGeometry =>
  cached(`worker:${role}`, () => {
    const props: Part[] = [];
    if (role === 'planter') {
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

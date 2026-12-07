import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { EXPAND_SIGN_CELL, FENCE_LEVELS, KIOSK_CLOSE, RESEARCH_BOARD_CELL, canopySecondary } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { useFrameTask } from '../systems/FrameBus';
import { cameraRuntime, playerRuntime } from '../systems/runtime';
import type { BuildingTier, FenceLevel } from '../types/game';
import {
  FARM_FRONT_Z,
  KIOSK_SIGN,
  NO_RAYCAST,
  drawSign,
  getFarmGlassGeometry,
  getFarmPropsGeometry,
  getHouseGeometry,
  getHouseShellGeometry,
  getHouseStaticGeometry,
  getWellWaterWorldGeometry,
  lanternGlassMaterial,
  useModelOverride,
  vertexMaterial,
  waterMaterial,
  type SignLine,
} from './AssetRegistry';
import { ModelSlot } from './ModelSlot';

// ============================================================================
// Rumah Utama: statis 1 + pintu 1 + cangkang opak 1 (saat di luar).
// Saat pemain masuk (cutaway), cangkang disembunyikan dan 4 dinding + atap
// transparan ditampilkan untuk animasi memudar.
// ============================================================================
type WallKey = 'back' | 'front' | 'left' | 'right';
const WALL_KEYS: WallKey[] = ['back', 'front', 'left', 'right'];
const WALL_NORMALS: Record<WallKey, [number, number]> = { back: [0, -1], front: [0, 1], left: [-1, 0], right: [1, 0] };
const makeFadeMaterial = (): THREE.MeshLambertMaterial => {
  const m = vertexMaterial(true).clone();
  m.transparent = true;
  m.opacity = 1;
  return m;
};
const WALL_MATS: Record<WallKey, THREE.MeshLambertMaterial> = { back: makeFadeMaterial(), front: makeFadeMaterial(), left: makeFadeMaterial(), right: makeFadeMaterial() };
const ROOF_MAT = makeFadeMaterial();
const fadeRuntime = { k: 0, fading: false };

const fadeTo = (mat: THREE.MeshLambertMaterial, target: number): void => {
  if (Math.abs(mat.opacity - target) < 0.002) {
    mat.opacity = target;
  } else {
    mat.opacity += (target - mat.opacity) * fadeRuntime.k;
  }
  if (mat.opacity < 0.999) fadeRuntime.fading = true;
  mat.depthWrite = mat.opacity > 0.5;
};

/**
 * Rumah prosedural Tier 1–3. Struktur mesh SAMA untuk semua tier (statis, pintu, cangkang,
 * 4 dinding + atap pudar) → efek cutaway saat masuk rumah berjalan identik di setiap tier.
 */
const HouseProcedural = memo(({ tier }: { tier: BuildingTier }) => {
  const geo = getHouseGeometry(tier);
  const wallRefs = useRef<Partial<Record<WallKey, THREE.Mesh>>>({});
  const roofRef = useRef<THREE.Mesh>(null);
  const shellRef = useRef<THREE.Mesh>(null);
  const doorRef = useRef<THREE.Group>(null);
  useFrameTask((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useGameStore.getState();
    const inside = st.screen === 'PLAYING' && st.mode !== 'decor' && st.location === 'farm' && playerRuntime.insideHouse;
    const camX = Math.sin(cameraRuntime.azimuth);
    const camZ = Math.cos(cameraRuntime.azimuth);
    fadeRuntime.k = 1 - Math.exp(-dt * 8);
    fadeRuntime.fading = inside;
    for (let i = 0; i < WALL_KEYS.length; i++) {
      const key = WALL_KEYS[i];
      const [nx, nz] = WALL_NORMALS[key];
      fadeTo(WALL_MATS[key], inside && nx * camX + nz * camZ > 0.2 ? 0.08 : 1);
    }
    fadeTo(ROOF_MAT, inside ? 0.08 : 1);
    const parts = fadeRuntime.fading;
    if (shellRef.current) shellRef.current.visible = !parts;
    if (roofRef.current) roofRef.current.visible = parts;
    for (let i = 0; i < WALL_KEYS.length; i++) {
      const m = wallRefs.current[WALL_KEYS[i]];
      if (m) m.visible = parts;
    }
    const door = doorRef.current;
    if (door) {
      const d = Math.hypot(playerRuntime.pos.x - 17, playerRuntime.pos.z - 26);
      const open = d < 2.2 || inside ? -1.7 : -0.25;
      if (Math.abs(open - door.rotation.y) > 0.001) door.rotation.y += (open - door.rotation.y) * fadeRuntime.k;
    }
  }, 12);
  return (
    <group>
      <mesh name="rumah-statis" geometry={getHouseStaticGeometry(tier)} material={vertexMaterial(true)} receiveShadow raycast={NO_RAYCAST} />
      <group ref={doorRef} position={[-0.95, 0.1, 1.94]} rotation={[0, -0.25, 0]}>
        <mesh geometry={geo.door} material={vertexMaterial(true)} raycast={NO_RAYCAST} />
      </group>
      <mesh name="rumah-cangkang" ref={shellRef} geometry={getHouseShellGeometry(tier)} material={vertexMaterial(true)} castShadow raycast={NO_RAYCAST} />
      {WALL_KEYS.map((key) => (
        <mesh
          key={key}
          ref={(m) => {
            if (m) wallRefs.current[key] = m;
          }}
          geometry={geo.walls[key]}
          material={WALL_MATS[key]}
          visible={false}
          raycast={NO_RAYCAST}
        />
      ))}
      <mesh ref={roofRef} geometry={geo.roof} material={ROOF_MAT} visible={false} raycast={NO_RAYCAST} />
    </group>
  );
});
HouseProcedural.displayName = 'HouseProcedural';

// ============================================================================
// Atlas papan nama kebun: gerbang, Perluas Lahan, Riset Pasar, nama kios, BUKA/TUTUP
// = 1 tekstur + 1 geometri = 1 draw call. Tekstur digambar ulang hanya saat isinya berubah.
// ============================================================================
const ATLAS_W = 512;
const ATLAS_H = 1024;
interface AtlasRow {
  y: number;
  w: number;
  h: number;
}
const ROWS: Record<'gate' | 'expand' | 'research' | 'kiosk' | 'status', AtlasRow> = {
  gate: { y: 0, w: 512, h: 112 },
  expand: { y: 120, w: 512, h: 224 },
  research: { y: 352, w: 320, h: 220 },
  kiosk: { y: 580, w: 512, h: 180 },
  status: { y: 768, w: 256, h: 128 },
};

const signPlane = (row: AtlasRow, width: number, height: number, m: THREE.Matrix4): THREE.BufferGeometry => {
  const g = new THREE.PlaneGeometry(width, height);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const u1 = row.w / ATLAS_W;
  const vTop = 1 - row.y / ATLAS_H;
  const vBot = 1 - (row.y + row.h) / ATLAS_H;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u1, vBot + uv.getY(i) * (vTop - vBot));
  g.applyMatrix4(m);
  return g;
};

const mkMatrix = (x: number, y: number, z: number, rx = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(1, 1, 1));
const atlasBase = (): THREE.BufferGeometry[] => {
  const [sx, sz] = EXPAND_SIGN_CELL;
  const [rx, rz] = RESEARCH_BOARD_CELL;
  return [
    signPlane(ROWS.gate, 2.32, 0.48, mkMatrix(20, 2.5, FARM_FRONT_Z + 0.105)),
    signPlane(ROWS.expand, 1.15, 0.5, mkMatrix(sx + 0.5, 1.15, sz + 0.545)),
    signPlane(ROWS.research, 0.9, 0.6, mkMatrix(rx + 0.5, 0.95, rz + 0.51)),
  ];
};
/** Plat papan nama kios menyesuaikan bingkai tiap tier (v1.8) — tetap 1 geometri atlas = 1 draw call */
const atlasCache = new Map<string, THREE.BufferGeometry>();
const getAtlasGeometry = (withKiosk: boolean, tier: BuildingTier): THREE.BufferGeometry => {
  const key = withKiosk ? `k${tier}` : 'none';
  const hit = atlasCache.get(key);
  if (hit) return hit;
  const list = atlasBase();
  if (withKiosk) {
    const L = KIOSK_SIGN[tier];
    list.push(signPlane(ROWS.kiosk, 2.18, 0.52, mkMatrix(23.5, L.signY, L.signZ, L.signTilt)));
    list.push(signPlane(ROWS.status, 0.64, 0.32, mkMatrix(L.statusX, L.statusY, L.statusZ)));
  }
  const g = mergeAll(list);
  atlasCache.set(key, g);
  return g;
};

function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  list.forEach((g) => (total += g.getAttribute('position').count));
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const idx: number[] = [];
  let o = 0;
  list.forEach((g) => {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    const u = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      pos.set([p.getX(i), p.getY(i), p.getZ(i)], (o + i) * 3);
      nor.set([n.getX(i), n.getY(i), n.getZ(i)], (o + i) * 3);
      uvs.set([u.getX(i), u.getY(i)], (o + i) * 2);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) idx.push(index.getX(i) + o);
    o += p.count;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

const atlasCanvas = document.createElement('canvas');
atlasCanvas.width = ATLAS_W;
atlasCanvas.height = ATLAS_H;
const ATLAS_TEX = new THREE.CanvasTexture(atlasCanvas);
ATLAS_TEX.colorSpace = THREE.SRGBColorSpace;
ATLAS_TEX.anisotropy = 4;
const ATLAS_MAT = new THREE.MeshLambertMaterial({ map: ATLAS_TEX });

const drawRow = (ctx: CanvasRenderingContext2D, row: AtlasRow, lines: SignLine[], bg: string) => drawSign(ctx, 0, row.y, row.w, row.h, lines, bg);

const FarmSignAtlas = memo(({ farmName, fenceLevel, kioskOpen, withKiosk, kioskTier }: { farmName: string; fenceLevel: FenceLevel; kioskOpen: boolean; withKiosk: boolean; kioskTier: BuildingTier }) => {
  useEffect(() => {
    const ctx = atlasCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
    const cost = FENCE_LEVELS[fenceLevel].upgradeCost;
    drawRow(ctx, ROWS.gate, [{ text: farmName, size: 64, color: '#7C4A21' }], '#FFF8E7');
    drawRow(
      ctx,
      ROWS.expand,
      // v1.15: papan hanya penunjuk — perluasan pagar dilakukan di Mode Dekor (tab Kebun & Air)
      cost === null
        ? [
            { text: 'Lahan Maksimal', size: 56, color: '#7C4A21' },
            { text: FENCE_LEVELS[fenceLevel].sizeLabel, size: 44, color: '#2F8F4E' },
          ]
        : [
            { text: 'Perluas Lahan', size: 58, color: '#7C4A21' },
            { text: 'di Mode Dekor', size: 46, color: '#2F8F4E' },
          ],
      '#FFF8E7',
    );
    drawRow(
      ctx,
      ROWS.research,
      [
        { text: 'Riset Pasar', size: 50, color: '#FFFFFF' },
        { text: 'Tren hari ini!', size: 38, color: '#FFC83D' },
      ],
      '#2E3B32',
    );
    drawRow(
      ctx,
      ROWS.kiosk,
      [
        { text: farmName, size: 60, color: '#7C4A21' },
        { text: 'Buah & Sayur Segar', size: 34, color: '#2F8F4E' },
      ],
      '#FFF8E7',
    );
    if (kioskOpen) drawRow(ctx, ROWS.status, [{ text: 'BUKA', size: 92, color: '#2F7D2B' }], '#E9F9DD');
    else drawRow(ctx, ROWS.status, [{ text: 'TUTUP', size: 84, color: '#B3261E' }], '#FFE5E2');
    ATLAS_TEX.needsUpdate = true;
  }, [farmName, fenceLevel, kioskOpen]);
  return <mesh geometry={getAtlasGeometry(withKiosk, kioskTier)} material={ATLAS_MAT} raycast={NO_RAYCAST} matrixAutoUpdate={false} />;
});
FarmSignAtlas.displayName = 'FarmSignAtlas';

// ============================================================================
// Komposisi: properti statis (1) + atlas papan (1) + kaca lentera (1) + air sumur (1) + rumah (3)
// v1.8: Rumah & Kios Tier 1–3 hanya menukar geometri yang dipanggang → jumlah draw call TETAP.
// ============================================================================
export const FarmStructures = memo(
  ({
    farmName,
    canopyColorHex,
    fenceLevel,
    houseTier,
    kioskTier,
    coopBuilt,
  }: {
    farmName: string;
    canopyColorHex: string;
    fenceLevel: FenceLevel;
    houseTier: BuildingTier;
    kioskTier: BuildingTier;
    coopBuilt: boolean;
  }) => {
  const kioskOpen = useGameStore((st) => (st.screen !== 'PLAYING' || st.mode === 'visit' ? true : st.progress.kioskOpen && st.clockMinutes < KIOSK_CLOSE));
  const wellGlb = useModelOverride('well');
  const kioskGlb = useModelOverride('kiosk');
  const houseGlb = useModelOverride('house');
  const props = useMemo(
    () => getFarmPropsGeometry(canopyColorHex, canopySecondary(canopyColorHex), !wellGlb, !kioskGlb, kioskTier, coopBuilt),
    [canopyColorHex, wellGlb, kioskGlb, kioskTier, coopBuilt],
  );
  const glass = useMemo(() => getFarmGlassGeometry(houseTier, kioskTier, !houseGlb, !kioskGlb), [houseTier, kioskTier, houseGlb, kioskGlb]);
  return (
    <group>
      <group position={[17, 0, 24]}>
        <ModelSlot assetKey="house">
          <HouseProcedural tier={houseTier} />
        </ModelSlot>
      </group>
      <mesh name="properti-kebun" geometry={props} material={vertexMaterial(true)} castShadow receiveShadow raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      <mesh geometry={glass} material={lanternGlassMaterial} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      {!wellGlb && <mesh geometry={getWellWaterWorldGeometry()} material={waterMaterial} raycast={NO_RAYCAST} matrixAutoUpdate={false} />}
      {wellGlb && (
        <group position={[22, 0, 23]}>
          <ModelSlot assetKey="well">{null}</ModelSlot>
        </group>
      )}
      {kioskGlb && (
        <group position={[23.5, 0, 35]}>
          <ModelSlot assetKey="kiosk">{null}</ModelSlot>
        </group>
      )}
      <FarmSignAtlas farmName={farmName} fenceLevel={fenceLevel} kioskOpen={kioskOpen} withKiosk={!kioskGlb} kioskTier={kioskTier} />
    </group>
  );
  },
);
FarmStructures.displayName = 'FarmStructures';

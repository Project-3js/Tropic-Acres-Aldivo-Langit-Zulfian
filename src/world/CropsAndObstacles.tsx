import { useFrameTask } from '../systems/FrameBus';

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CROP_ORDER, DECOR_ITEMS, FENCE_LEVELS, TREE_CROPS, cellIndex, cellX, cellZ } from '../data/catalog';
import { checkPlacementQuick, useGameStore } from '../store/useGameStore';
import { cropProgress, cropStage, isGoldenCandidate } from '../systems/CropMath';
import { objectMapOf } from '../systems/FarmIndex';
import { decorRuntime, emitParticles, holdRuntime } from '../systems/runtime';
import { getActiveObstacles, hash3 } from '../systems/Wilderness';
import type { CropId, CropStage, DecorItemId, FenceLevel, GridObject, ObstacleKind, WildernessData } from '../types/game';
import {
  BLOB_GEO,
  BLOB_MAT,
  NO_RAYCAST,
  bakeGeometries,
  composeMatrix,
  getCropGeometry,
  getDecorGeometry,
  getLowObstacleGeometry,
  getSoilGeometry,
  lanternGlassMaterial,
  stripHidden,
  useModelOverride,
  vertexMaterial,
  waterMaterial,
  type BakeItem,
  type OverrideKey,
} from './AssetRegistry';
import { ModelSlot } from './ModelSlot';

const SOIL_DRY = new THREE.Color('#B98352');
const SOIL_WET = new THREE.Color('#6B4423');
const tmpObj = new THREE.Object3D();
const tmpColor = new THREE.Color();
const roundCap = (n: number, step = 8) => Math.max(step, Math.ceil(n / step) * step);
/** v1.9 — aksen Tanaman Emas: tint vertex-color hangat keemasan + cincin cahaya di tanah */
// warna instance > 1 (tekstur float) → daun & buah tampak bercahaya keemasan, bukan sekadar lebih gelap
const GOLD_TINT = new THREE.Color().setRGB(3.2, 1.75, 0.25);
const WHITE = new THREE.Color('#FFFFFF');
const HALO_GEO = new THREE.RingGeometry(0.3, 0.5, 14, 1).rotateX(-Math.PI / 2);
const HALO_MAT = new THREE.MeshBasicMaterial({
  color: '#FFC107',
  transparent: true,
  opacity: 0.7,
  depthWrite: false,
  side: THREE.DoubleSide,
});

// ----------------------------------------------------------------------------
// Petak tanah: 1 InstancedMesh. Warna basah berubah halus saat tahan-siram (tanpa setState)
// ----------------------------------------------------------------------------
const SoilLayer = memo(({ soils }: { soils: GridObject[] }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const capacity = roundCap(soils.length, 32);
  const indexByCell = useMemo(() => {
    const m = new Map<number, number>();
    soils.forEach((o, i) => m.set(cellIndex(o.x, o.z), i));
    return m;
  }, [soils]);
  const holdIdx = useRef(-1);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    soils.forEach((o, i) => {
      tmpObj.position.set(o.x + 0.5, 0, o.z + 0.5);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      mesh.setMatrixAt(i, tmpObj.matrix);
      mesh.setColorAt(i, o.crop?.isWatered ? SOIL_WET : SOIL_DRY);
    });
    mesh.count = soils.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    holdIdx.current = -1;
  }, [soils, capacity]);
  useFrameTask(() => {
    const mesh = ref.current;
    if (!mesh || !mesh.instanceColor) return;
    if (holdRuntime.active) {
      const i = indexByCell.get(holdRuntime.cell);
      if (i === undefined) return;
      holdIdx.current = i;
      tmpColor.copy(SOIL_DRY).lerp(SOIL_WET, holdRuntime.progress);
      mesh.setColorAt(i, tmpColor);
      mesh.instanceColor.needsUpdate = true;
    } else if (holdIdx.current >= 0) {
      const i = holdIdx.current;
      holdIdx.current = -1;
      const o = soils[i];
      if (o) {
        mesh.setColorAt(i, o.crop?.isWatered ? SOIL_WET : SOIL_DRY);
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }, 10);
  return <instancedMesh key={capacity} ref={ref} args={[getSoilGeometry(), vertexMaterial(true), capacity]} matrixAutoUpdate={false} raycast={NO_RAYCAST} />;
});
SoilLayer.displayName = 'SoilLayer';

// ----------------------------------------------------------------------------
// Tanaman: SATU BatchedMesh untuk 9 jenis × 3 fase = 1 draw call (multi-draw),
// apa pun campuran tanamannya. Progres dihitung tiap 0,25 dtk, ayunan ±25 Hz, tanpa setState.
// ----------------------------------------------------------------------------
interface CropSlot {
  obj: GridObject;
  cropIdx: number;
  tree: boolean;
  yaw: number;
  phase: number;
  /** v1.9: tanaman ini menjadi Tanaman Emas saat matang */
  golden: boolean;
}

interface CropBatch {
  mesh: THREE.BatchedMesh;
  ids: number[];
  geoIds: number[]; // indeks = cropIdx * 3 + fase
}

const CROP_INDEX = new Map<CropId, number>(CROP_ORDER.map((id, i) => [id, i]));

const createCropBatch = (cap: number): CropBatch => {
  let verts = 0;
  for (const id of CROP_ORDER) for (let st = 0; st < 3; st++) verts += getCropGeometry(id, st as CropStage).getAttribute('position').count;
  const mesh = new THREE.BatchedMesh(cap, verts, 0, vertexMaterial(true));
  const geoIds: number[] = [];
  for (const id of CROP_ORDER) for (let st = 0; st < 3; st++) geoIds.push(mesh.addGeometry(getCropGeometry(id, st as CropStage)));
  mesh.name = 'tanaman';
  mesh.sortObjects = false; // material opak — tak perlu urut jarak
  mesh.perObjectFrustumCulled = true;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.raycast = NO_RAYCAST;
  mesh.visible = false;
  return { mesh, ids: [], geoIds };
};

const useCropSlots = (soils: GridObject[]): CropSlot[] =>
  useMemo<CropSlot[]>(() => {
    const out: CropSlot[] = [];
    for (const o of soils) {
      if (!o.crop) continue;
      out.push({
        obj: o,
        cropIdx: CROP_INDEX.get(o.crop.cropId) ?? 0,
        tree: TREE_CROPS.has(o.crop.cropId),
        yaw: hash3(o.x, o.z, 11) * Math.PI * 2,
        phase: hash3(o.x, o.z, 5) * Math.PI * 2,
        golden: isGoldenCandidate(o.crop),
      });
    }
    return out;
  }, [soils]);

/** Kilau saat naik fase + kilau berkala saat siap panen (dipakai kedua jalur render) */
const cropSparkle = (c: CropSlot, stage: number, t: number, prevStage: Map<string, number>, sparkleAt: Map<string, number>): void => {
  const id = c.obj.id;
  const prev = prevStage.get(id);
  const gold = c.golden && stage === 2;
  if (prev !== undefined && stage > prev) emitParticles(gold ? 'gold' : 'sparkle', c.obj.x + 0.5, 0.5, c.obj.z + 0.5, gold ? 16 : stage === 2 ? 8 : 4, 0.3);
  if (prev !== stage) prevStage.set(id, stage);
  if (stage === 2 && t > (sparkleAt.get(id) ?? 0)) {
    // Tanaman Emas berkilau lebih sering (partikel ringan dari pool bersama)
    sparkleAt.set(id, t + (gold ? 1.4 : 3) + (c.phase % 1.5));
    emitParticles(gold ? 'gold' : 'sparkle', c.obj.x + 0.5, 0.9, c.obj.z + 0.5, gold ? 3 : 2, 0.25);
  }
};

const haloMatrix = (c: CropSlot, t: number): THREE.Matrix4 => {
  const k = 1 + Math.sin(t * 3.2 + c.phase) * 0.12;
  tmpObj.position.set(c.obj.x + 0.5, 0.17, c.obj.z + 0.5);
  tmpObj.rotation.set(0, t * 0.6 + c.phase, 0);
  tmpObj.scale.set(k, 1, k);
  tmpObj.updateMatrix();
  return tmpObj.matrix;
};

/** Cincin cahaya emas di bawah Tanaman Emas matang — 1 InstancedMesh, tersembunyi bila tidak ada */
const GoldHalos = ({ cap, meshRef }: { cap: number; meshRef: React.MutableRefObject<THREE.InstancedMesh | null> }) => (
  <instancedMesh
    key={`halo_${cap}`}
    ref={(m) => {
      meshRef.current = m;
      if (m) {
        m.count = 0;
        m.visible = false;
        m.renderOrder = 2;
      }
    }}
    args={[HALO_GEO, HALO_MAT, cap]}
    frustumCulled={false}
    castShadow={false}
    raycast={NO_RAYCAST}
  />
);

const cropMatrix = (c: CropSlot, stage: number, p: number, t: number): THREE.Matrix4 => {
  const s = stage === 0 ? 0.6 + (p / 0.34) * 0.4 : stage === 1 ? 0.65 + ((p - 0.34) / 0.66) * 0.35 : 1 + Math.sin(t * 3 + c.phase) * 0.025;
  const sway = 0.035 * (stage + 1);
  tmpObj.position.set(c.obj.x + 0.5, 0.13, c.obj.z + 0.5);
  tmpObj.rotation.set(Math.cos(t * 1.2 + c.phase) * sway * 0.6, c.yaw, Math.sin(t * 1.5 + c.phase) * sway);
  tmpObj.scale.setScalar(s);
  tmpObj.updateMatrix();
  return tmpObj.matrix;
};

const treeBlobMatrix = (c: CropSlot, stage: number): THREE.Matrix4 => {
  const bs = stage === 2 ? 1.5 : 0.9;
  tmpObj.position.set(c.obj.x + 0.5, 0.15, c.obj.z + 0.5);
  tmpObj.rotation.set(0, 0, 0);
  tmpObj.scale.set(bs, 1, bs);
  tmpObj.updateMatrix();
  return tmpObj.matrix;
};

const TreeBlobs = ({ cap, meshRef }: { cap: number; meshRef: React.MutableRefObject<THREE.InstancedMesh | null> }) => (
  <instancedMesh
    key={`blob_${cap}`}
    ref={(m) => {
      meshRef.current = m;
      if (m) {
        m.count = 0;
        m.visible = false;
      }
    }}
    args={[BLOB_GEO, BLOB_MAT, cap]}
    frustumCulled={false}
    raycast={NO_RAYCAST}
  />
);

/** Jalur utama (WEBGL_multi_draw tersedia): semua tanaman = 1 draw call */
const CropLayerBatched = memo(({ soils }: { soils: GridObject[] }) => {
  const crops = useCropSlots(soils);
  const cap = roundCap(crops.length, 32);
  const batch = useMemo(() => createCropBatch(cap), [cap]);
  useEffect(
    () => () => {
      batch.mesh.dispose();
    },
    [batch],
  );
  let treeN = 0;
  let goldN = 0;
  for (const c of crops) {
    if (c.tree) treeN++;
    if (c.golden) goldN++;
  }
  const treeCap = roundCap(treeN);
  const goldCap = roundCap(goldN);
  const blobRef = useRef<THREE.InstancedMesh | null>(null);
  const haloRef = useRef<THREE.InstancedMesh | null>(null);
  const progress = useRef(new Float32Array(0));
  const shownGeo = useRef(new Int32Array(0));
  const shownGold = useRef(new Int8Array(0));
  const prevStage = useRef(new Map<string, number>());
  const sparkleAt = useRef(new Map<string, number>());
  const timers = useRef({ anim: -1, growth: -1 });

  // Sinkronkan jumlah instance dengan jumlah tanaman (pakai ulang id yang ada)
  useLayoutEffect(() => {
    const { mesh, ids, geoIds } = batch;
    while (ids.length < crops.length) ids.push(mesh.addInstance(geoIds[0]));
    while (ids.length > crops.length) mesh.deleteInstance(ids.pop() as number);
    progress.current = new Float32Array(crops.length);
    shownGeo.current = new Int32Array(crops.length).fill(-1);
    shownGold.current = new Int8Array(crops.length).fill(-1);
    timers.current.anim = -1;
    timers.current.growth = -1;
    mesh.visible = false; // tampil lagi setelah matriks pertama ditulis
  }, [crops, batch]);

  useFrameTask((state) => {
    const t = state.clock.elapsedTime;
    if (t - timers.current.anim < 0.04) return;
    timers.current.anim = t;
    const { mesh, ids, geoIds } = batch;
    const n = Math.min(crops.length, ids.length);
    const prog = progress.current;
    const shown = shownGeo.current;
    if (t - timers.current.growth >= 0.25) {
      timers.current.growth = t;
      const now = Date.now();
      for (let i = 0; i < n; i++) prog[i] = cropProgress(crops[i].obj.crop as NonNullable<GridObject['crop']>, now);
    }
    let blobN = 0;
    let haloN = 0;
    const blob = blobRef.current;
    const halo = haloRef.current;
    const goldShown = shownGold.current;
    for (let i = 0; i < n; i++) {
      const c = crops[i];
      const p = prog[i];
      const stage = cropStage(p);
      const gid = geoIds[c.cropIdx * 3 + stage];
      if (shown[i] !== gid) {
        mesh.setGeometryIdAt(ids[i], gid);
        shown[i] = gid;
      }
      const gold = c.golden && stage === 2 ? 1 : 0;
      if (goldShown[i] !== gold) {
        mesh.setColorAt(ids[i], gold ? GOLD_TINT : WHITE);
        goldShown[i] = gold;
      }
      mesh.setMatrixAt(ids[i], cropMatrix(c, stage, p, t));
      cropSparkle(c, stage, t, prevStage.current, sparkleAt.current);
      if (blob && stage >= 1 && c.tree && blobN < treeCap) blob.setMatrixAt(blobN++, treeBlobMatrix(c, stage));
      if (halo && gold && haloN < goldCap) halo.setMatrixAt(haloN++, haloMatrix(c, t));
    }
    mesh.visible = n > 0;
    if (halo) {
      halo.count = haloN;
      halo.visible = haloN > 0;
      if (haloN > 0) halo.instanceMatrix.needsUpdate = true;
    }
    if (blob) {
      blob.count = blobN;
      blob.visible = blobN > 0;
      if (blobN > 0) blob.instanceMatrix.needsUpdate = true;
    }
  }, 10);

  return (
    <group>
      <primitive object={batch.mesh} />
      {treeN > 0 && <TreeBlobs cap={treeCap} meshRef={blobRef} />}
      {goldN > 0 && <GoldHalos cap={goldCap} meshRef={haloRef} />}
    </group>
  );
});
CropLayerBatched.displayName = 'CropLayerBatched';

/**
 * Cadangan bila perangkat tidak punya WEBGL_multi_draw (BatchedMesh akan jatuh ke 1 draw call per tanaman):
 * InstancedMesh per (jenis × fase) — hanya yang terisi yang digambar.
 */
const CropLayerInstanced = memo(({ soils }: { soils: GridObject[] }) => {
  const crops = useCropSlots(soils);
  const types = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of crops) m.set(c.cropIdx, (m.get(c.cropIdx) ?? 0) + 1);
    return [...m.entries()].map(([idx, n]) => ({ idx, cap: roundCap(n) }));
  }, [crops]);
  let treeN = 0;
  let goldN = 0;
  for (const c of crops) {
    if (c.tree) treeN++;
    if (c.golden) goldN++;
  }
  const treeCap = roundCap(treeN);
  const goldCap = roundCap(goldN);
  const haloRef = useRef<THREE.InstancedMesh | null>(null);
  const meshes = useRef<Array<THREE.InstancedMesh | null>>(new Array(CROP_ORDER.length * 3).fill(null));
  const counts = useRef(new Int32Array(CROP_ORDER.length * 3));
  const blobRef = useRef<THREE.InstancedMesh | null>(null);
  const progress = useRef(new Float32Array(0));
  const prevStage = useRef(new Map<string, number>());
  const sparkleAt = useRef(new Map<string, number>());
  const timers = useRef({ anim: -1, growth: -1 });

  useFrameTask((state) => {
    const t = state.clock.elapsedTime;
    if (t - timers.current.anim < 0.04) return;
    timers.current.anim = t;
    if (progress.current.length !== crops.length) {
      progress.current = new Float32Array(crops.length);
      timers.current.growth = -1;
    }
    const prog = progress.current;
    if (t - timers.current.growth >= 0.25) {
      timers.current.growth = t;
      const now = Date.now();
      for (let i = 0; i < crops.length; i++) prog[i] = cropProgress(crops[i].obj.crop as NonNullable<GridObject['crop']>, now);
    }
    const cnt = counts.current;
    cnt.fill(0);
    let blobN = 0;
    let haloN = 0;
    const blob = blobRef.current;
    const halo = haloRef.current;
    for (let i = 0; i < crops.length; i++) {
      const c = crops[i];
      const p = prog[i];
      const stage = cropStage(p);
      const k = c.cropIdx * 3 + stage;
      const mesh = meshes.current[k];
      if (!mesh) continue;
      // fase matang: warna per-instance (emas / putih) agar aksen Tanaman Emas tetap muncul di jalur cadangan
      if (stage === 2 && (goldN > 0 || mesh.instanceColor)) mesh.setColorAt(cnt[k], c.golden ? GOLD_TINT : WHITE);
      if (halo && stage === 2 && c.golden && haloN < goldCap) halo.setMatrixAt(haloN++, haloMatrix(c, t));
      mesh.setMatrixAt(cnt[k]++, cropMatrix(c, stage, p, t));
      cropSparkle(c, stage, t, prevStage.current, sparkleAt.current);
      if (blob && stage >= 1 && c.tree && blobN < treeCap) blob.setMatrixAt(blobN++, treeBlobMatrix(c, stage));
    }
    for (let k = 0; k < meshes.current.length; k++) {
      const m = meshes.current[k];
      if (!m) continue;
      m.count = cnt[k];
      m.visible = cnt[k] > 0; // InstancedMesh kosong tetap 1 draw call — sembunyikan
      if (m.visible) m.instanceMatrix.needsUpdate = true;
      if (m.visible && m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (halo) {
      halo.count = haloN;
      halo.visible = haloN > 0;
      if (haloN > 0) halo.instanceMatrix.needsUpdate = true;
    }
    if (blob) {
      blob.count = blobN;
      blob.visible = blobN > 0;
      if (blobN > 0) blob.instanceMatrix.needsUpdate = true;
    }
  }, 10);

  return (
    <group>
      {types.map(({ idx, cap }) =>
        [0, 1, 2].map((st) => (
          <instancedMesh
            key={`${idx}_${st}_${cap}`}
            ref={(m) => {
              meshes.current[idx * 3 + st] = m;
              if (m) {
                m.count = 0;
                m.visible = false;
              }
            }}
            args={[getCropGeometry(CROP_ORDER[idx], st as CropStage), vertexMaterial(true), cap]}
            frustumCulled={false}
            castShadow={TREE_CROPS.has(CROP_ORDER[idx]) && st === 2}
            raycast={NO_RAYCAST}
          />
        )),
      )}
      {treeN > 0 && <TreeBlobs cap={treeCap} meshRef={blobRef} />}
      {goldN > 0 && <GoldHalos cap={goldCap} meshRef={haloRef} />}
    </group>
  );
});
CropLayerInstanced.displayName = 'CropLayerInstanced';

const CropLayer = memo(({ soils }: { soils: GridObject[] }) => {
  const gl = useThree((s) => s.gl);
  const multiDraw = useMemo(() => gl.extensions.has('WEBGL_multi_draw'), [gl]);
  return multiDraw ? <CropLayerBatched soils={soils} /> : <CropLayerInstanced soils={soils} />;
});
CropLayer.displayName = 'CropLayer';

// ----------------------------------------------------------------------------
// Dekorasi UGC + jalan setapak: dipanggang jadi 1 mesh vertex-color (+1 kaca, +1 air)
// dan 1 InstancedMesh kepala sprinkler yang berputar. Berapa pun jenis dekorasinya,
// biayanya maksimal 4 draw call. Dibangun ulang hanya saat dekorasi dipasang/dibongkar.
// ----------------------------------------------------------------------------
const OVERRIDABLE: Partial<Record<DecorItemId, OverrideKey>> = {
  sprinkler: 'sprinkler',
  lantern: 'lantern',
  bench: 'bench',
  mini_pond: 'mini_pond',
  fruit_rack: 'fruit_rack',
  coconut_cart: 'coconut_cart',
};

const SprinklerHeads = memo(({ items, geometry }: { items: GridObject[]; geometry: THREE.BufferGeometry }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const cap = roundCap(items.length, 4);
  const angle = useRef(0);
  useFrameTask((_, dt) => {
    const heads = ref.current;
    if (!heads) return;
    angle.current += Math.min(dt, 0.05) * 4.2;
    for (let i = 0; i < items.length; i++) {
      const o = items[i];
      tmpObj.position.set(o.x + 0.5, 0.78, o.z + 0.5);
      tmpObj.rotation.set(0, angle.current, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      heads.setMatrixAt(i, tmpObj.matrix);
    }
    heads.count = items.length;
    heads.instanceMatrix.needsUpdate = true;
  }, 10);
  return <instancedMesh key={cap} ref={ref} args={[geometry, vertexMaterial(true), cap]} frustumCulled={false} raycast={NO_RAYCAST} />;
});
SprinklerHeads.displayName = 'SprinklerHeads';

interface DecorBake {
  base: THREE.BufferGeometry | null;
  glass: THREE.BufferGeometry | null;
  water: THREE.BufferGeometry | null;
  heads: GridObject[];
  headGeo: THREE.BufferGeometry | null;
  models: Array<{ o: GridObject; key: OverrideKey }>;
}

const DecorLayer = memo(({ pieces, woods, stones }: { pieces: GridObject[]; woods: GridObject[]; stones: GridObject[] }) => {
  const ovSprinkler = useModelOverride('sprinkler');
  const ovLantern = useModelOverride('lantern');
  const ovBench = useModelOverride('bench');
  const ovPond = useModelOverride('mini_pond');
  const ovRack = useModelOverride('fruit_rack');
  const ovCart = useModelOverride('coconut_cart');
  const bake = useMemo<DecorBake>(() => {
    const ov: Partial<Record<OverrideKey, string | null>> = {
      sprinkler: ovSprinkler,
      lantern: ovLantern,
      bench: ovBench,
      mini_pond: ovPond,
      fruit_rack: ovRack,
      coconut_cart: ovCart,
    };
    const base: BakeItem[] = [];
    const glass: BakeItem[] = [];
    const water: BakeItem[] = [];
    const heads: GridObject[] = [];
    const models: DecorBake['models'] = [];
    let headGeo: THREE.BufferGeometry | null = null;
    const addPath = (o: GridObject, type: 'path_wood' | 'path_stone') =>
      base.push({ geo: getDecorGeometry(type).base, matrix: composeMatrix(o.x + 0.5, 0.004, o.z + 0.5, o.rot * (Math.PI / 2)) });
    for (const o of woods) addPath(o, 'path_wood');
    for (const o of stones) addPath(o, 'path_stone');
    for (const o of pieces) {
      const key = OVERRIDABLE[o.type];
      if (key && ov[key]) {
        models.push({ o, key });
        continue;
      }
      if (!(o.type in DECOR_ITEMS)) continue; // v1.16: tipe dekorasi lama yang sudah dihapus → lewati
      const set = getDecorGeometry(o.type);
      const m = composeMatrix(o.x + 0.5, 0, o.z + 0.5, o.rot * (Math.PI / 2));
      base.push({ geo: set.base, matrix: m });
      if (!set.extra) continue;
      if (set.extraKind === 'sprinkler_head') {
        heads.push(o);
        headGeo = set.extra;
      } else (set.extraKind === 'water' ? water : glass).push({ geo: set.extra, matrix: m });
    }
    return {
      base: base.length ? stripHidden(bakeGeometries(base)) : null,
      glass: glass.length ? bakeGeometries(glass) : null,
      water: water.length ? bakeGeometries(water) : null,
      heads,
      headGeo,
      models,
    };
  }, [pieces, woods, stones, ovSprinkler, ovLantern, ovBench, ovPond, ovRack, ovCart]);
  useEffect(
    () => () => {
      bake.base?.dispose();
      bake.glass?.dispose();
      bake.water?.dispose();
    },
    [bake],
  );
  return (
    <>
      {bake.base && <mesh name="dekorasi" geometry={bake.base} material={vertexMaterial(true)} matrixAutoUpdate={false} raycast={NO_RAYCAST} />}
      {bake.glass && <mesh name="dekorasi-kaca" geometry={bake.glass} material={lanternGlassMaterial} matrixAutoUpdate={false} raycast={NO_RAYCAST} />}
      {bake.water && <mesh name="dekorasi-air" geometry={bake.water} material={waterMaterial} matrixAutoUpdate={false} raycast={NO_RAYCAST} />}
      {bake.headGeo && bake.heads.length > 0 && <SprinklerHeads items={bake.heads} geometry={bake.headGeo} />}
      {bake.models.map(({ o, key }) => (
        <group key={o.id} position={[o.x + 0.5, 0, o.z + 0.5]} rotation={[0, o.rot * (Math.PI / 2), 0]}>
          <ModelSlot assetKey={key}>{null}</ModelSlot>
        </group>
      ))}
    </>
  );
});
DecorLayer.displayName = 'DecorLayer';

// ----------------------------------------------------------------------------
// Rintangan hutan liar: low-poly dipanggang per chunk 14×14 (frustum culling per chunk).
// Membersihkan 1 rintangan hanya membangun ulang chunk-nya sendiri.
// v1.8: chunk 10 → 14 (maks. 9 chunk, bukan 16) agar draw call tetap ≤ 65 saat kamera paling jauh
// dengan 4 pekerja & 5 pelanggan; segitiga tetap rendah (±30–50 per rintangan).
// ----------------------------------------------------------------------------
const CHUNK = 14;
const ObstacleChunk = memo(({ cellsKey, cells }: { cellsKey: string; cells: Array<[number, ObstacleKind]> }) => {
  const geometry = useMemo(() => {
    const items: BakeItem[] = cells.map(([idx, kind]) => {
      const x = cellX(idx);
      const z = cellZ(idx);
      const h = hash3(x, z, 31);
      const sc = kind === 'bush' ? 0.85 + h * 0.35 : kind === 'rock' ? 0.8 + h * 0.4 : 0.85 + h * 0.4;
      return {
        geo: getLowObstacleGeometry(kind),
        matrix: composeMatrix(x + 0.5 + (h - 0.5) * 0.2, 0, z + 0.5 + (hash3(x, z, 37) - 0.5) * 0.2, h * Math.PI * 2, [sc, sc * (0.9 + hash3(x, z, 41) * 0.25), sc]),
        tint: 0.88 + hash3(x, z, 43) * 0.22,
      };
    });
    return bakeGeometries(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellsKey]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name="rintangan" geometry={geometry} material={vertexMaterial(true)} matrixAutoUpdate={false} raycast={NO_RAYCAST} />;
});
ObstacleChunk.displayName = 'ObstacleChunk';

const ObstacleChunks = memo(({ wilderness }: { wilderness: WildernessData }) => {
  const chunks = useMemo(() => {
    const m = new Map<string, Array<[number, ObstacleKind]>>();
    getActiveObstacles(wilderness).forEach((kind, idx) => {
      const key = `${Math.floor(cellX(idx) / CHUNK)}_${Math.floor(cellZ(idx) / CHUNK)}`;
      const list = m.get(key) ?? [];
      list.push([idx, kind]);
      m.set(key, list);
    });
    return [...m.entries()].map(([key, cells]) => ({ key, cells, cellsKey: cells.map((c) => c[0]).join(',') }));
  }, [wilderness]);
  return (
    <>
      {chunks.map((c) => (
        <ObstacleChunk key={c.key} cellsKey={c.cellsKey} cells={c.cells} />
      ))}
    </>
  );
});
ObstacleChunks.displayName = 'ObstacleChunks';

// ----------------------------------------------------------------------------
// Penanda target aksi — selalu ter-mount, posisi & visibilitas via useFrame
// ----------------------------------------------------------------------------
const RING_GEO = new THREE.RingGeometry(0.42, 0.5, 24).rotateX(-Math.PI / 2);
const RING_MAT = new THREE.MeshBasicMaterial({ color: '#FFF6B0', transparent: true, opacity: 0.9, depthWrite: false });
const TargetIndicator = memo(() => {
  const ref = useRef<THREE.Mesh>(null);
  useFrameTask((state) => {
    const m = ref.current;
    if (!m) return;
    const it = useGameStore.getState().interaction;
    if (!it || it.cell < 0) {
      m.visible = false;
      return;
    }
    m.visible = true;
    m.position.set(it.x, 0.16, it.z);
    m.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 6) * 0.08);
    RING_MAT.opacity = it.enabled ? 0.9 : 0.45;
  }, 10);
  return <mesh ref={ref} geometry={RING_GEO} material={RING_MAT} visible={false} raycast={NO_RAYCAST} />;
});
TargetIndicator.displayName = 'TargetIndicator';

// ----------------------------------------------------------------------------
// Mode Dekor: grid tipis + ghost preview hijau/merah
// ----------------------------------------------------------------------------
const DecorGrid = memo(({ fenceLevel }: { fenceLevel: FenceLevel }) => {
  const b = FENCE_LEVELS[fenceLevel].bounds;
  const geometry = useMemo(() => {
    const pts: number[] = [];
    for (let x = b.minX + 1; x <= b.maxX; x++) pts.push(x, 0.03, b.minZ + 1, x, 0.03, b.maxZ);
    for (let z = b.minZ + 1; z <= b.maxZ; z++) pts.push(b.minX + 1, 0.03, z, b.maxX, 0.03, z);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [b.minX, b.maxX, b.minZ, b.maxZ]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry} raycast={NO_RAYCAST}>
      <lineBasicMaterial color="#FFFFFF" transparent opacity={0.35} />
    </lineSegments>
  );
});
DecorGrid.displayName = 'DecorGrid';

const GHOST_MAT = new THREE.MeshBasicMaterial({ color: '#4ADE80', transparent: true, opacity: 0.5, depthWrite: false });
const PAD_MAT = new THREE.MeshBasicMaterial({ color: '#4ADE80', transparent: true, opacity: 0.35, depthWrite: false });
const PAD_GEO = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);

const DecorGhost = () => {
  const item = useGameStore((s) => s.decor.selectedItem);
  const erase = useGameStore((s) => s.decor.erase);
  const rotation = useGameStore((s) => s.decor.rotation);
  const groupRef = useRef<THREE.Group>(null);
  const geo = item ? getDecorGeometry(item).base : null;
  useFrameTask((state) => {
    const g = groupRef.current;
    if (!g) return;
    const x = decorRuntime.hoverX;
    const z = decorRuntime.hoverZ;
    if (x < 0 || z < 0 || (!item && !erase)) {
      g.visible = false;
      return;
    }
    g.visible = true;
    g.position.set(x + 0.5, 0, z + 0.5);
    const st = useGameStore.getState();
    const ok = erase
      ? objectMapOf(st.farm.gridObjects).has(cellIndex(x, z))
      : checkPlacementQuick(st.farm, x, z).ok && (!item || st.progress.coins >= DECOR_ITEMS[item].price);
    const col = erase ? (ok ? '#F97316' : '#94A3B8') : ok ? '#4ADE80' : '#EF4444';
    GHOST_MAT.color.set(col);
    PAD_MAT.color.set(col);
    PAD_MAT.opacity = 0.35 + Math.sin(state.clock.elapsedTime * 6) * 0.08;
  }, 10);
  return (
    <group ref={groupRef} visible={false}>
      <mesh position={[0, 0.04, 0]} geometry={PAD_GEO} material={PAD_MAT} raycast={NO_RAYCAST} />
      {geo && !erase && <mesh geometry={geo} material={GHOST_MAT} rotation={[0, rotation * (Math.PI / 2), 0]} position={[0, 0.02, 0]} raycast={NO_RAYCAST} />}
    </group>
  );
};

// ----------------------------------------------------------------------------
// Komposisi
// ----------------------------------------------------------------------------
interface Props {
  gridObjects: GridObject[];
  wilderness: WildernessData;
  fenceLevel: FenceLevel;
  showDecorTools: boolean;
}

export const CropsAndObstacles = memo(({ gridObjects, wilderness, fenceLevel, showDecorTools }: Props) => {
  const groups = useMemo(() => {
    const soils: GridObject[] = [];
    const woods: GridObject[] = [];
    const stones: GridObject[] = [];
    const pieces: GridObject[] = [];
    for (const o of gridObjects) {
      if (o.type === 'soil') soils.push(o);
      else if (o.type === 'path_wood') woods.push(o);
      else if (o.type === 'path_stone') stones.push(o);
      else pieces.push(o);
    }
    return { soils, woods, stones, pieces };
  }, [gridObjects]);
  const keyOf = (list: GridObject[]) => list.map((o) => `${o.id}:${o.x}:${o.z}:${o.rot}`).join('|');
  const woodsKey = keyOf(groups.woods);
  const stonesKey = keyOf(groups.stones);
  const piecesKey = keyOf(groups.pieces);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const woods = useMemo(() => groups.woods, [woodsKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stones = useMemo(() => groups.stones, [stonesKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pieces = useMemo(() => groups.pieces, [piecesKey]);
  return (
    <group>
      <SoilLayer soils={groups.soils} />
      <CropLayer soils={groups.soils} />
      <DecorLayer pieces={pieces} woods={woods} stones={stones} />
      <ObstacleChunks wilderness={wilderness} />
      <TargetIndicator />
      {showDecorTools && (
        <>
          <DecorGrid fenceLevel={fenceLevel} />
          <DecorGhost />
        </>
      )}
    </group>
  );
});
CropsAndObstacles.displayName = 'CropsAndObstacles';

import { useFrameTask } from '../systems/FrameBus';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FENCE_LEVELS, FIXED_PATH_CELLS, GRID_SIZE, isInsideFence } from '../data/catalog';
import { FARM_ROAD } from './RoadTraffic';
import { useGameStore } from '../store/useGameStore';
import { cameraRuntime, decorRuntime, envRuntime, playerRuntime } from '../systems/runtime';
import { hash3 } from '../systems/Wilderness';
import { SoundEngine } from '../systems/SoundEngine';
import { WEATHER_INFO, weatherRuntime } from '../systems/Weather';
import { umbrellaRuntime } from './Umbrellas';
import type { FenceLevel, ObstacleKind } from '../types/game';
import { NO_RAYCAST, bakeGeometries, composeMatrix, getLowObstacleGeometry, lanternGlassMaterial, vertexMaterial, waterMaterial, type BakeItem } from './AssetRegistry';

// ----------------------------------------------------------------------------
// Keyframe waktu (0 = tengah malam, 0.25 = fajar, 0.5 = siang, 0.75 = senja)
// ----------------------------------------------------------------------------
interface SkyKey {
  t: number;
  sky: string;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
}

// 0 = 00:00 · 0.1875 = 04:30 · 0.25 = 06:00 · 0.375 = 09:00 · 0.667 = 16:00 · 0.79 = 19:00
const SKY_KEYS: SkyKey[] = [
  { t: 0.0, sky: '#14204A', sun: '#7084D8', sunI: 0.32, hemiSky: '#36477E', hemiGround: '#1E2742', hemiI: 0.56 },
  { t: 0.17, sky: '#1A2552', sun: '#7A88DA', sunI: 0.34, hemiSky: '#3A4A84', hemiGround: '#212A48', hemiI: 0.56 },
  { t: 0.1875, sky: '#4B3F7A', sun: '#9C86D8', sunI: 0.45, hemiSky: '#5E5698', hemiGround: '#2E3452', hemiI: 0.6 },
  { t: 0.22, sky: '#C98A9A', sun: '#FFB08A', sunI: 0.85, hemiSky: '#E7B6B8', hemiGround: '#5F7A55', hemiI: 0.7 },
  { t: 0.25, sky: '#F6C08E', sun: '#FFD6A8', sunI: 1.25, hemiSky: '#FFE2C2', hemiGround: '#78985A', hemiI: 0.8 },
  { t: 0.29, sky: '#A8E2F7', sun: '#FFF6DF', sunI: 1.8, hemiSky: '#D6F2FF', hemiGround: '#84B86B', hemiI: 0.92 },
  { t: 0.375, sky: '#93D6F5', sun: '#FFFFFF', sunI: 2.0, hemiSky: '#DAF5FF', hemiGround: '#88BC6E', hemiI: 0.96 },
  { t: 0.5, sky: '#8FD3F4', sun: '#FFFFFF', sunI: 2.1, hemiSky: '#DAF5FF', hemiGround: '#88BC6E', hemiI: 0.98 },
  { t: 0.667, sky: '#BFE0EE', sun: '#FFF1D2', sunI: 1.9, hemiSky: '#E8F2F2', hemiGround: '#8CB466', hemiI: 0.92 },
  { t: 0.72, sky: '#F6C27E', sun: '#FFC27A', sunI: 1.55, hemiSky: '#FFE3BC', hemiGround: '#8CAA60', hemiI: 0.85 },
  { t: 0.77, sky: '#EE8A5E', sun: '#FF8A50', sunI: 1.1, hemiSky: '#FFB48A', hemiGround: '#6F8A55', hemiI: 0.7 },
  { t: 0.79, sky: '#5E4F8E', sun: '#B08AD8', sunI: 0.62, hemiSky: '#6B6AA8', hemiGround: '#344060', hemiI: 0.62 },
  { t: 0.833, sky: '#22306A', sun: '#7E8EE0', sunI: 0.42, hemiSky: '#44579A', hemiGround: '#252F52', hemiI: 0.6 },
  { t: 0.9, sky: '#16224A', sun: '#7084D8', sunI: 0.32, hemiSky: '#36477E', hemiGround: '#1E2742', hemiI: 0.56 },
  { t: 1.0, sky: '#14204A', sun: '#7084D8', sunI: 0.32, hemiSky: '#36477E', hemiGround: '#1E2742', hemiI: 0.56 },
];

const cA = new THREE.Color();
const cB = new THREE.Color();
const RAIN_GRAY = new THREE.Color();
const FLASH = new THREE.Color('#EEF4FF');
const lerpColor = (out: THREE.Color, a: string, b: string, k: number) => out.copy(cA.set(a)).lerp(cB.set(b), k);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Lentera & lampu toko: menyala 19:00 – 06:00 */
export const nightFactor = (t: number): number => {
  if (t > 0.5) return smoothstep(0.775, 0.8, t);
  return 1 - smoothstep(0.235, 0.26, t);
};



// ----------------------------------------------------------------------------
// Tekstur tanah 40×40: terang di dalam pagar, lantai hutan di luar
// ----------------------------------------------------------------------------
/** Jalan setapak tetap ikut dilukis ke tekstur tanah (hemat 1 draw call + ±1.200 segitiga) */
const PATH_SET = new Set(FIXED_PATH_CELLS.map(([x, z]) => z * GRID_SIZE + x));
const buildGroundTexture = (level: FenceLevel): THREE.CanvasTexture => {
  const px = 8;
  const canvas = document.createElement('canvas');
  canvas.width = GRID_SIZE * px;
  canvas.height = GRID_SIZE * px;
  const ctx = canvas.getContext('2d');
  const b = FENCE_LEVELS[level].bounds;
  if (ctx) {
    for (let z = 0; z < GRID_SIZE; z++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const h = hash3(x, z, 99);
        let col: string;
        if (z >= 34) col = h < 0.5 ? '#6CC551' : '#63BE4C';
        else if (isInsideFence(b, x, z) || (z === b.maxZ && x >= 19 && x <= 20)) col = h < 0.55 ? '#6CC551' : '#5BB847';
        else col = h < 0.5 ? '#4E9F3D' : '#47933A';
        const path = PATH_SET.has(z * GRID_SIZE + x);
        ctx.fillStyle = path ? (h < 0.5 ? '#E3C08F' : '#DDB985') : col;
        ctx.fillRect(x * px, z * px, px, px);
        if (path) {
          ctx.fillStyle = 'rgba(160,140,110,0.55)';
          ctx.fillRect(x * px + 1 + Math.floor(h * 3), z * px + 2, 2, 2);
          ctx.fillRect(x * px + 5, z * px + 5 - Math.floor(h * 2), 2, 2);
        } else if (h > 0.82) {
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(x * px + 2, z * px + 2, 3, 3);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  return tex;
};

/**
 * v1.26 — jalan TANAH pedesaan alami Kebun Kita z 35–40,45 (tanpa marka/garis putih apa pun):
 *  tepi utara  : antrean & jalur pembeli kios (tanah padat)
 *  tengah      : tanah lebih gelap & aus bekas lintasan motor (kiri ← / kanan →), alur ban samar bergelombang
 *  tepi selatan: jalur pejalan kaki, tanah lebih terang · tepi jalan memudar ke rumput (tanpa garis lurus)
 *  Marka jalan (garis putih/kuning, zebra) HANYA ada di Distrik Pasar Kota.
 */
const ROAD_TEX_H = 128;
const roadY = (z: number) => ((z - FARM_ROAD.minZ) / (FARM_ROAD.maxZ - FARM_ROAD.minZ)) * ROAD_TEX_H;
const buildRoadTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = ROAD_TEX_H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // dasar tanah: gradasi lembut utara → selatan (tanpa batas lajur yang tegas)
    const grad = ctx.createLinearGradient(0, 0, 0, ROAD_TEX_H);
    grad.addColorStop(0, '#D2AC78');
    grad.addColorStop(0.08, '#DDB988');
    grad.addColorStop(0.5, '#D6AF7B');
    grad.addColorStop(0.62, '#CFA56F');
    grad.addColorStop(0.86, '#DEBF8F');
    grad.addColorStop(1, '#CFAE7C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, ROAD_TEX_H);
    // bercak tanah aus (lebih gelap) di bagian yang sering dilalui motor
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * 512;
      const y = roadY(37.9 + Math.random() * 1.7);
      ctx.fillStyle = 'rgba(150,104,62,0.14)';
      ctx.beginPath();
      ctx.ellipse(x, y, 10 + Math.random() * 26, 2.5 + Math.random() * 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // kerikil & butiran tanah
    for (let i = 0; i < 1700; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * ROAD_TEX_H;
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(160,115,72,0.28)' : 'rgba(255,240,210,0.32)';
      ctx.fillRect(x, y, 1.5 + Math.random() * 3, 1 + Math.random() * 1.8);
    }
    // alur ban motor: dua jejak samar bergelombang (bukan garis lurus)
    ctx.strokeStyle = 'rgba(128,88,52,0.26)';
    ctx.lineWidth = 2.2;
    [38.3, 39.2].forEach((z, k) => {
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 8) {
        const y = roadY(z) + Math.sin((x / 512) * Math.PI * 6 + k * 1.7) * 1.4 + Math.sin((x / 512) * Math.PI * 22 + k) * 0.5;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
    // tepi jalan memudar ke rumput: rumpun rumput kecil di kedua tepi
    for (let i = 0; i < 140; i++) {
      const north = i % 2 === 0;
      const x = Math.random() * 512;
      const y = north ? Math.random() * 5 : ROAD_TEX_H - Math.random() * 5;
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(110,160,70,0.55)' : 'rgba(130,175,80,0.45)';
      ctx.fillRect(x, y - 1.5, 2 + Math.random() * 4, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(10, 1);
  return tex;
};

// ----------------------------------------------------------------------------
// Hutan di luar peta: low-poly, dipanggang ke 8 chunk statis (frustum culling per chunk)
// ----------------------------------------------------------------------------
const OuterForest = memo(() => {
  const chunks = useMemo(() => {
    const buckets = new Map<string, BakeItem[]>();
    for (let z = -12; z < 54; z += 2.1) {
      for (let x = -13; x < 53; x += 2.1) {
        const inMapArea = x > -1.2 && x < 41.2 && z > -1.2 && z < 41.2;
        const onRoad = z > 34 && z < 40.5;
        if (inMapArea || onRoad) continue;
        const h = hash3(Math.floor(x * 10), Math.floor(z * 10), 7);
        const front = z > 40;
        if (h > (front ? 0.26 : 0.46)) continue;
        const r = hash3(Math.floor(x * 10), Math.floor(z * 10), 13);
        const kind: ObstacleKind = front ? (r < 0.75 ? 'bush' : 'tree_a') : r < 0.4 ? 'tree_a' : r < 0.72 ? 'tree_b' : r < 0.92 ? 'tree_c' : 'bush';
        const sc = 0.9 + r * 0.55;
        // v1.8: blok 22 unit (≤ 9 chunk statis, sebelumnya 16) — hemat draw call saat kamera menjauh
        const key = `${Math.floor((x + 13) / 22)}_${Math.floor((z + 12) / 22)}`;
        const list = buckets.get(key) ?? [];
        list.push({
          geo: getLowObstacleGeometry(kind, false),
          matrix: composeMatrix(x + (r - 0.5) * 0.8, 0, z + (h - 0.5) * 0.8, r * Math.PI * 2, [sc, sc * (0.9 + h * 0.3), sc]),
          tint: 0.85 + h * 0.25,
        });
        buckets.set(key, list);
      }
    }
    return [...buckets.entries()].map(([key, items]) => ({ key, geometry: bakeGeometries(items) }));
  }, []);
  useEffect(() => () => chunks.forEach((c) => c.geometry.dispose()), [chunks]);
  return (
    <group>
      {chunks.map((c) => (
        <mesh name="hutan-luar" key={c.key} geometry={c.geometry} material={vertexMaterial(true)} raycast={NO_RAYCAST} matrixAutoUpdate={false} />
      ))}
    </group>
  );
});
OuterForest.displayName = 'OuterForest';

// ----------------------------------------------------------------------------
// Komponen utama lingkungan
// ----------------------------------------------------------------------------
export const SceneEnvironment = memo(() => {
  const { scene, gl } = useThree();
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const quality = useGameStore((s) => s.settings.quality);
  const bg = useMemo(() => new THREE.Color('#8FD3F4'), []);
  const fog = useMemo(() => new THREE.Fog('#8FD3F4', 70, 150), []);
  const target = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    scene.background = bg;
    scene.fog = fog;
    return () => {
      scene.background = null;
      scene.fog = null;
    };
  }, [scene, bg, fog]);

  useEffect(() => {
    const light = sunRef.current;
    if (!light) return undefined;
    scene.add(light.target);
    return () => {
      scene.remove(light.target);
    };
  }, [scene]);

  // Shadow map real-time hanya di mode Tinggi (512px). Rendah/Sedang memakai blob shadow.
  useEffect(() => {
    const light = sunRef.current;
    if (!light) return;
    const high = quality === 'high';
    gl.shadowMap.enabled = high;
    gl.shadowMap.type = THREE.PCFShadowMap;
    light.castShadow = high;
    light.shadow.mapSize.set(512, 512);
    if (light.shadow.map) {
      light.shadow.map.dispose();
      light.shadow.map = null;
    }
    scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!mat) return;
      (Array.isArray(mat) ? mat : [mat]).forEach((m) => {
        m.needsUpdate = true;
      });
    });
  }, [quality, gl, scene]);

  useFrameTask((state, rawDt) => {
    const st = useGameStore.getState();
    const dt = Math.min(rawDt, 0.1);
    // --- jam dunia: animasi tidur > jam in-game > diorama menu
    const sl = envRuntime.sleep;
    if (sl.active) {
      const p = Math.min(1, (performance.now() - sl.start) / sl.duration);
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      envRuntime.timeOfDay = (sl.from + (sl.to - sl.from) * e) % 1;
    } else if (st.screen === 'PLAYING') {
      envRuntime.timeOfDay = envRuntime.clock / 1440;
    }
    const t = envRuntime.timeOfDay;
    let i = 0;
    while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].t < t) i += 1;
    const a = SKY_KEYS[i];
    const b = SKY_KEYS[i + 1];
    const k = Math.min(1, Math.max(0, (t - a.t) / Math.max(0.0001, b.t - a.t)));
    lerpColor(bg, a.sky, b.sky, k);
    fog.color.copy(bg);
    const sun = sunRef.current;
    const hemi = hemiRef.current;
    if (sun) {
      lerpColor(sun.color, a.sun, b.sun, k);
      sun.intensity = a.sunI + (b.sunI - a.sunI) * k;
    }
    if (hemi) {
      lerpColor(hemi.color, a.hemiSky, b.hemiSky, k);
      lerpColor(hemi.groundColor, a.hemiGround, b.hemiGround, k);
      hemi.intensity = a.hemiI + (b.hemiI - a.hemiI) * k;
    }
    // --- cuaca: langit kelabu, cahaya matahari meredup, kabut menebal, kilat lembut saat hujan deras
    const wType = st.screen === 'PLAYING' ? st.progress.weather.current : 'cerah';
    const info = WEATHER_INFO[wType];
    const wk = 1 - Math.exp(-dt * 1.2);
    weatherRuntime.dim += (info.dim - weatherRuntime.dim) * wk;
    weatherRuntime.drops += (info.drops - weatherRuntime.drops) * (1 - Math.exp(-dt * 0.9));
    if (info.drops === 0 && weatherRuntime.drops < 3) weatherRuntime.drops = 0;
    weatherRuntime.umbrella = info.umbrella;
    weatherRuntime.heavy = wType === 'hujan_deras';
    umbrellaRuntime.on = info.umbrella && st.screen === 'PLAYING';
    const dim = weatherRuntime.dim;
    if (dim > 0.002) {
      const L = bg.r * 0.3 + bg.g * 0.59 + bg.b * 0.11;
      RAIN_GRAY.setRGB(L * 0.8, L * 0.86, L * 0.94);
      bg.lerp(RAIN_GRAY, Math.min(1, dim * 1.1));
      if (sun) {
        sun.intensity *= 1 - dim * 0.85;
        sun.color.lerp(RAIN_GRAY.setRGB(0.82, 0.86, 0.92), dim * 0.6);
      }
      if (hemi) {
        hemi.intensity *= 1 - dim * 0.42;
        hemi.color.lerp(RAIN_GRAY.setRGB(0.72, 0.78, 0.86), dim * 0.5);
      }
    }
    const nowMs = performance.now();
    if (weatherRuntime.heavy && st.screen === 'PLAYING') {
      if (weatherRuntime.nextFlashAt === 0) weatherRuntime.nextFlashAt = nowMs + 3000 + Math.random() * 5000;
      if (nowMs > weatherRuntime.nextFlashAt) {
        weatherRuntime.flash = 1;
        weatherRuntime.nextFlashAt = nowMs + 5000 + Math.random() * 9000;
        SoundEngine.thunder();
      }
    } else weatherRuntime.nextFlashAt = 0;
    if (weatherRuntime.flash > 0.001) {
      weatherRuntime.flash *= Math.exp(-dt * 5.5);
      const f = weatherRuntime.flash * (0.6 + Math.sin(nowMs * 0.05) * 0.4);
      bg.lerp(FLASH, f * 0.32);
      if (hemi) hemi.intensity += f * 0.7;
    } else weatherRuntime.flash = 0;
    fog.color.copy(bg);
    fog.near = 70 - dim * 22;
    fog.far = 150 - dim * 36;

    const night = nightFactor(t);
    lanternGlassMaterial.emissiveIntensity = 0.06 + night * 2.4 + dim * 0.5;
    waterMaterial.emissiveIntensity = 0.12 + Math.sin(state.clock.elapsedTime * 2.2) * 0.06 + night * 0.05;

    // --- bayangan lembut mengikuti pemain
    if (st.screen === 'MAIN_MENU') target.set(20, 0, 26);
    else if (st.mode === 'decor' || cameraRuntime.freeLook) target.copy(cameraRuntime.pan);
    else target.set(playerRuntime.pos.x, 0, playerRuntime.pos.z);
    if (sun) {
      const phi = (Math.min(0.78, Math.max(0.24, t)) - 0.5) * Math.PI;
      sun.position.set(target.x + 14 * Math.cos(phi) + 2, 24, target.z + 10 + 7 * Math.sin(phi));
      sun.target.position.copy(target);
      sun.target.updateMatrixWorld();
    }
  }, 60);

  return (
    <>
      <hemisphereLight ref={hemiRef} args={['#D8F4FF', '#86BA6D', 0.95]} />
      <ambientLight intensity={0.18} />
      <directionalLight
        ref={sunRef}
        intensity={2}
        position={[30, 24, 36]}
        shadow-mapSize={[512, 512]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-camera-near={1}
        shadow-camera-far={80}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[20, -0.03, 20]} raycast={NO_RAYCAST} matrixAutoUpdate={false} ref={(m) => m?.updateMatrix()}>
        <planeGeometry args={[260, 260]} />
        <meshLambertMaterial color="#58AE45" />
      </mesh>
    </>
  );
});
SceneEnvironment.displayName = 'SceneEnvironment';

/** Alas kebun 40×40, jalan utama luar pagar, dan hutan luar — statis & di-memo */
export const FarmGround = memo(({ fenceLevel, decor }: { fenceLevel: FenceLevel; decor: boolean }) => {
  const groundTex = useMemo(() => buildGroundTexture(fenceLevel), [fenceLevel]);
  const roadTex = useMemo(() => buildRoadTexture(), []);
  useEffect(() => () => groundTex.dispose(), [groundTex]);
  const onGroundClick = (e: ThreeEvent<MouseEvent>) => {
    const st = useGameStore.getState();
    if (e.delta > 8 || (st.screen === 'PLAYING' && st.location !== 'farm')) return;
    e.stopPropagation();
    st.tapGround(e.point.x, e.point.z, e.ray.direction.x, e.ray.direction.z);
  };
  const onGroundMove = (e: ThreeEvent<PointerEvent>) => {
    if (useGameStore.getState().mode !== 'decor') return;
    decorRuntime.hoverX = Math.floor(e.point.x);
    decorRuntime.hoverZ = Math.floor(e.point.z);
  };
  const onGroundLeave = () => {
    decorRuntime.hoverX = -1;
    decorRuntime.hoverZ = -1;
  };
  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[GRID_SIZE / 2, 0, GRID_SIZE / 2]}
        receiveShadow
        onClick={onGroundClick}
        onPointerMove={decor ? onGroundMove : undefined}
        onPointerLeave={decor ? onGroundLeave : undefined}
      >
        <planeGeometry args={[GRID_SIZE, GRID_SIZE]} />
        <meshLambertMaterial map={groundTex} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[20, 0.012, (FARM_ROAD.minZ + FARM_ROAD.maxZ) / 2]} receiveShadow raycast={NO_RAYCAST} name="jalan-kebun">
        <planeGeometry args={[110, FARM_ROAD.maxZ - FARM_ROAD.minZ]} />
        <meshLambertMaterial map={roadTex} />
      </mesh>
      <OuterForest />
    </group>
  );
});
FarmGround.displayName = 'FarmGround';

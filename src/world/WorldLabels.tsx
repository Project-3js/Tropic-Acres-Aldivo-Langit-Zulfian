import { useFrame } from '@react-three/fiber';
import { memo, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { EGG_PRICE, OBSTACLES, PAK_TANI_SPOT, cellX, cellZ, produceName, stockOf, trendPrice } from '../data/catalog';
import { selectActiveFarm, useGameStore } from '../store/useGameStore';
import { npcPose, type NpcPose } from '../systems/NpcPaths';
import { registerAnchor, screenAnchors, unregisterAnchor } from '../systems/ScreenAnchors';
import { getActiveObstacles } from '../systems/Wilderness';
import type { NpcState, ProduceId } from '../types/game';
import { CropIcon } from '../ui/CropIcon';

// ----------------------------------------------------------------------------
// Proyektor tunggal di dalam Canvas: memproyeksikan semua label ke layar
// ----------------------------------------------------------------------------
export const AnchorProjector = () => {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    screenAnchors.forEach((a) => {
      if (!a.getPos(v)) {
        if (a.el.style.visibility !== 'hidden') a.el.style.visibility = 'hidden';
        return;
      }
      v.project(camera);
      if (v.z > 1 || v.x < -1.3 || v.x > 1.3 || v.y < -1.3 || v.y > 1.3) {
        if (a.el.style.visibility !== 'hidden') a.el.style.visibility = 'hidden';
        return;
      }
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      a.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      if (a.el.style.visibility !== 'visible') a.el.style.visibility = 'visible';
    });
  });
  return null;
};

// ----------------------------------------------------------------------------
// Lapisan DOM (di luar Canvas) — React hanya render saat data label berubah
// ----------------------------------------------------------------------------
const Anchored = ({ id, getPos, children }: { id: string; getPos: (v: THREE.Vector3) => boolean; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  const getPosRef = useRef(getPos);
  getPosRef.current = getPos;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    registerAnchor(id, el, (v) => getPosRef.current(v));
    return () => unregisterAnchor(id);
  }, [id]);
  return (
    <div ref={ref} className="anchor">
      <div className="anchor__inner">{children}</div>
    </div>
  );
};

const NpcBalloon = memo(({ npc, playMode }: { npc: NpcState; playMode: boolean }) => {
  // telur disimpan di progress.eggs, hasil kebun di progress.harvest → stockOf() menangani keduanya
  const canFulfill = useGameStore((s) => stockOf(s.progress, npc.order.cropId) >= npc.order.qty);
  const trend = useGameStore((s) => s.progress.marketTrend);
  const pose = useMemo<NpcPose>(() => ({ x: 0, z: 0, dirX: 0, dirZ: 1, moving: false, jump: 0, appear: 1 }), []);
  const getPos = (v: THREE.Vector3) => {
    const st = useGameStore.getState();
    if (st.screen === 'PLAYING' && st.location !== 'farm') return false;
    npcPose(npc, Date.now(), pose);
    v.set(pose.x, 2.05 + pose.jump, pose.z);
    return true;
  };
  // telur tidak pernah masuk tren pasar
  const cropId = npc.order.cropId;
  const hot = playMode && cropId !== 'telur' && trend.today.includes(cropId);
  // harga telur tetap (EGG_PRICE), hasil kebun mengikuti tren hari ini
  const price = (cropId === 'telur' ? EGG_PRICE : trendPrice(cropId, trend)) * npc.order.qty;
  return (
    <Anchored id={`npc_${npc.id}`} getPos={getPos}>
      {npc.phase === 'SERVED' ? (
        <div className="order-balloon order-balloon--thanks">Terima kasih!</div>
      ) : (
        <div className={`order-balloon ${playMode && canFulfill ? 'order-balloon--ready' : ''}`}>
          <CropIcon crop={npc.order.cropId} size={26} />
          <span className="order-balloon__qty">×{npc.order.qty}</span>
          {playMode && <span className="order-balloon__price">{price}</span>}
          {hot && <span className="order-balloon__hot">🔥</span>}
        </div>
      )}
    </Anchored>
  );
});
NpcBalloon.displayName = 'NpcBalloon';

const NpcBalloons = () => {
  const npcs = useGameStore((s) => s.npcs);
  const playMode = useGameStore((s) => s.screen === 'PLAYING' && s.mode === 'play');
  return (
    <>
      {npcs
        .filter((n) => n.phase === 'WAITING' || n.phase === 'SERVED')
        .map((n) => (
          <NpcBalloon key={`${n.id}_${n.phase}`} npc={n} playMode={playMode} />
        ))}
    </>
  );
};

const ObstaclePriceTag = () => {
  const cell = useGameStore((s) =>
    s.screen === 'PLAYING' && s.mode === 'play' && s.location === 'farm' ? (s.interaction?.kind === 'clear' ? s.interaction.cell : s.selectedObstacle) : null,
  );
  const coins = useGameStore((s) => s.progress.coins);
  const wilderness = useGameStore((s) => selectActiveFarm(s).wilderness);
  if (cell === null) return null;
  const kind = getActiveObstacles(wilderness).get(cell);
  if (!kind) return null;
  const def = OBSTACLES[kind];
  const y = kind === 'rock' || kind === 'bush' ? 1.25 : 2.6;
  return (
    <Anchored id={`price_${cell}`} getPos={(v) => (v.set(cellX(cell) + 0.5, y, cellZ(cell) + 0.5), true)}>
      <div className={`price-tag ${coins >= def.clearCost ? '' : 'price-tag--poor'}`}>
        <span className="price-tag__name">{def.name}</span>
        <span className="price-tag__cost">
          <span className="coin-dot" /> {def.clearCost} Koin
        </span>
      </div>
    </Anchored>
  );
};

const PakTaniLabel = () => {
  const show = useGameStore((s) => s.screen === 'PLAYING' && s.mode === 'play' && s.location === 'farm' && s.tutorial.active);
  if (!show) return null;
  return (
    <Anchored id="paktani" getPos={(v) => (v.set(PAK_TANI_SPOT.x, 2.15, PAK_TANI_SPOT.z), true)}>
      <div className="npc-label">Pak Tani</div>
    </Anchored>
  );
};

export const WorldLabelLayer = () => (
  <div className="world-labels" aria-hidden="true">
    <NpcBalloons />
    <ObstaclePriceTag />
    <PakTaniLabel />
  </div>
);

export const cropName = (id: ProduceId): string => produceName(id);

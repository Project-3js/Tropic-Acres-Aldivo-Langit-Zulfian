import { useFrameTask } from '../systems/FrameBus';

import { memo, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CROPS, OBSTACLES, PAK_TANI_SPOT, cellX, cellZ, trendPrice } from '../data/catalog';
import { selectActiveFarm, useGameStore } from '../store/useGameStore';
import { npcPose, type NpcPose } from '../systems/NpcPaths';
import { getActiveObstacles } from '../systems/Wilderness';
import type { CropId, NpcState } from '../types/game';
import { NO_RAYCAST, getLabelMaterial, roundRect } from './AssetRegistry';

// Label dunia 3D sebagai THREE.Sprite dengan CanvasTexture yang di-cache per isi label.
// Tidak ada DOM per label, tidak ada React root tambahan.
const FONT = '"Nunito", "Lilita One", system-ui, sans-serif';
const CENTER_BOTTOM = new THREE.Vector2(0.5, 0);

const fitText = (ctx: CanvasRenderingContext2D, text: string, max: number, size: number, weight = 900) => {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (ctx.measureText(text).width > max && s > 14) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
};

const balloonMaterial = (crop: CropId, qty: number, price: number | null, ready: boolean, hot: boolean) =>
  getLabelMaterial(`b:${crop}:${qty}:${price}:${ready}:${hot}`, 340, 120, (ctx) => {
    const border = ready ? '#2F7D2B' : '#7C4A21';
    roundRect(ctx, 6, 6, 328, 86, 26);
    ctx.fillStyle = ready ? '#E9F9DD' : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = border;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(152, 90);
    ctx.lineTo(170, 116);
    ctx.lineTo(188, 90);
    ctx.closePath();
    ctx.fillStyle = border;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(52, 49, 26, 0, Math.PI * 2);
    ctx.fillStyle = CROPS[crop].color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#5C3A1C';
    ctx.stroke();
    ctx.fillStyle = '#5C3A1C';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    fitText(ctx, `${CROPS[crop].name} ×${qty}`, price !== null ? 160 : 250, 32);
    ctx.fillText(`${CROPS[crop].name} ×${qty}`, 88, 50);
    if (price !== null) {
      roundRect(ctx, 252, 26, 72, 46, 12);
      ctx.fillStyle = hot ? '#E8572A' : '#FFC83D';
      ctx.fill();
      ctx.fillStyle = hot ? '#FFFFFF' : '#5C3A1C';
      ctx.textAlign = 'center';
      fitText(ctx, String(price), 64, 28);
      ctx.fillText(String(price), 288, 50);
    }
  });

const thanksMaterial = () =>
  getLabelMaterial('thanks', 300, 100, (ctx) => {
    roundRect(ctx, 6, 6, 288, 70, 24);
    ctx.fillStyle = '#E9F9DD';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#2F7D2B';
    ctx.stroke();
    ctx.fillStyle = '#2F7D2B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 34px ${FONT}`;
    ctx.fillText('Terima kasih!', 150, 42);
  });

const tagMaterial = (name: string, cost: number, afford: boolean) =>
  getLabelMaterial(`t:${name}:${cost}:${afford}`, 300, 120, (ctx) => {
    roundRect(ctx, 6, 6, 288, 108, 22);
    ctx.fillStyle = '#FFF8E7';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#7C4A21';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8A5A33';
    fitText(ctx, name, 260, 26);
    ctx.fillText(name, 150, 38);
    ctx.fillStyle = afford ? '#7C4A21' : '#B3261E';
    ctx.font = `900 36px ${FONT}`;
    ctx.fillText(`${cost} Koin`, 150, 80);
  });

const pakTaniMaterial = () =>
  getLabelMaterial('paktani', 220, 70, (ctx) => {
    roundRect(ctx, 4, 4, 212, 62, 16);
    ctx.fillStyle = '#7C4A21';
    ctx.fill();
    ctx.fillStyle = '#FFF8E7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 34px ${FONT}`;
    ctx.fillText('Pak Tani', 110, 37);
  });

const NpcBalloonSprite = memo(({ npc, playMode, register }: { npc: NpcState; playMode: boolean; register: (id: string, s: THREE.Sprite | null) => void }) => {
  const ready = useGameStore((s) => s.progress.harvest[npc.order.cropId] >= npc.order.qty);
  const trend = useGameStore((s) => s.progress.marketTrend);
  const material =
    npc.phase === 'SERVED'
      ? thanksMaterial()
      : balloonMaterial(npc.order.cropId, npc.order.qty, playMode ? trendPrice(npc.order.cropId, trend) * npc.order.qty : null, playMode && ready, playMode && trend.today.includes(npc.order.cropId));
  const aspect = npc.phase === 'SERVED' ? 3 : 340 / 120;
  return (
    <sprite
      ref={(s) => register(npc.id, s)}
      material={material}
      scale={[0.62 * aspect, 0.62, 1]}
      center={CENTER_BOTTOM}
      renderOrder={20}
      raycast={NO_RAYCAST}
    />
  );
});
NpcBalloonSprite.displayName = 'NpcBalloonSprite';

export const FarmSpriteLabels = memo(() => {
  const npcs = useGameStore((s) => s.npcs);
  const playMode = useGameStore((s) => s.screen === 'PLAYING' && s.mode === 'play');
  const priceCell = useGameStore((s) =>
    s.screen === 'PLAYING' && s.mode === 'play' && s.location === 'farm' ? (s.interaction?.kind === 'clear' ? s.interaction.cell : s.selectedObstacle) : null,
  );
  const coins = useGameStore((s) => s.progress.coins);
  const wilderness = useGameStore((s) => selectActiveFarm(s).wilderness);
  const pakTani = useGameStore((s) => s.screen === 'PLAYING' && s.mode === 'play' && s.tutorial.active);
  const sprites = useRef(new Map<string, THREE.Sprite>());
  const npcsRef = useRef(npcs);
  npcsRef.current = npcs;
  const pose = useMemo<NpcPose>(() => ({ x: 0, z: 0, dirX: 0, dirZ: 1, moving: false, jump: 0, appear: 1 }), []);
  const register = useMemo(
    () => (id: string, s: THREE.Sprite | null) => {
      if (s) sprites.current.set(id, s);
      else sprites.current.delete(id);
    },
    [],
  );
  useFrameTask(() => {
    if (sprites.current.size === 0) return;
    const now = Date.now();
    for (const n of npcsRef.current) {
      const sp = sprites.current.get(n.id);
      if (!sp) continue;
      npcPose(n, now, pose);
      sp.position.set(pose.x, 1.92 + pose.jump, pose.z);
    }
  }, 30);
  const kind = priceCell !== null ? getActiveObstacles(wilderness).get(priceCell) : undefined;
  return (
    <group>
      {npcs
        .filter((n) => n.phase === 'WAITING' || n.phase === 'SERVED')
        .map((n) => (
          <NpcBalloonSprite key={`${n.id}_${n.phase}`} npc={n} playMode={playMode} register={register} />
        ))}
      {priceCell !== null && kind && (
        <sprite
          position={[cellX(priceCell) + 0.5, kind === 'rock' || kind === 'bush' ? 1.0 : 2.3, cellZ(priceCell) + 0.5]}
          material={tagMaterial(OBSTACLES[kind].name, OBSTACLES[kind].clearCost, coins >= OBSTACLES[kind].clearCost)}
          scale={[1.5, 0.6, 1]}
          center={CENTER_BOTTOM}
          renderOrder={20}
          raycast={NO_RAYCAST}
        />
      )}
      {pakTani && (
        <sprite position={[PAK_TANI_SPOT.x, 1.95, PAK_TANI_SPOT.z]} material={pakTaniMaterial()} scale={[1.1, 0.35, 1]} center={CENTER_BOTTOM} renderOrder={20} raycast={NO_RAYCAST} />
      )}
    </group>
  );
});
FarmSpriteLabels.displayName = 'FarmSpriteLabels';

import { useFrameTask } from '../systems/FrameBus';

import { memo, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OBSTACLES, PAK_TANI_SPOT, QUEUE_BALLOON_BASE_Y, QUEUE_BALLOON_STEP, QUEUE_SLOTS, cellX, cellZ, orderFulfillable, produceName } from '../data/catalog';
import { cameraRuntime } from '../systems/runtime';
import { drawCropIcon } from './cropIconCanvas';
import { selectActiveFarm, useGameStore } from '../store/useGameStore';
import { npcPose, type NpcPose } from '../systems/NpcPaths';
import { getActiveObstacles } from '../systems/Wilderness';
import type { NpcState, ProduceId } from '../types/game';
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

/** Lidah api kecil (badge tren) — digambar manual agar seragam di semua perangkat (tanpa emoji) */
const drawFlameBadge = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) => {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#E8572A';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
  const k = r / 30;
  ctx.save();
  ctx.translate(cx, cy + 2 * k);
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.bezierCurveTo(10, -8, 15, -2, 13, 7);
  ctx.bezierCurveTo(11, 15, 4, 18, 0, 18);
  ctx.bezierCurveTo(-4, 18, -11, 15, -13, 7);
  ctx.bezierCurveTo(-14, 0, -9, -5, -6, -10);
  ctx.bezierCurveTo(-5, -4, -2, -2, 0, -2);
  ctx.bezierCurveTo(1, -9, -1, -15, 0, -20);
  ctx.closePath();
  ctx.fillStyle = '#FFD93D';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.bezierCurveTo(6, 8, 7, 12, 5, 15);
  ctx.bezierCurveTo(3, 17, -3, 17, -5, 15);
  ctx.bezierCurveTo(-7, 12, -4, 7, 0, 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
};

const BALLOON_W = 512;
const BALLOON_H = 192;
const BALLOON_ASPECT = BALLOON_W / BALLOON_H;
const BALLOON_HEIGHT = 0.8;
const BALLOON_MIN_PX = 36;

/**
 * Balon pesanan 512×192 (CanvasTexture tajam, tanpa mipmap) — di-cache per cropId+qty+canFulfill+isTrend.
 * Latar krem #FFFDF5, bingkai cokelat tebal (hijau #16A34A bila stok cukup), ikon 96×96 di kiri,
 * nama tebal + "×3" besar di kanan, badge api kecil bila komoditas sedang tren.
 */
const balloonMaterial = (crop: ProduceId, qty: number, canFulfill: boolean, isTrend: boolean) =>
  getLabelMaterial(`b6:${crop}:${qty}:${canFulfill}:${isTrend}`, BALLOON_W, BALLOON_H, (ctx) => {
    const border = canFulfill ? '#16A34A' : '#7C4A21';
    // badan balon + ekor
    roundRect(ctx, 10, 10, 492, 140, 40);
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = border;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(226, 146);
    ctx.lineTo(256, 186);
    ctx.lineTo(286, 146);
    ctx.closePath();
    ctx.fillStyle = border;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(236, 142);
    ctx.lineTo(256, 168);
    ctx.lineTo(276, 142);
    ctx.closePath();
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    // ikon 96×96 di atas lingkaran lembut
    ctx.beginPath();
    ctx.arc(80, 80, 56, 0, Math.PI * 2);
    ctx.fillStyle = canFulfill ? '#DCFCE7' : '#F6EEDC';
    ctx.fill();
    drawCropIcon(ctx, crop, 32, 32, 96);
    // teks kanan: nama tebal + jumlah besar
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5C3A1C';
    const name = produceName(crop);
    fitText(ctx, name, isTrend ? 250 : 320, 50, 900);
    ctx.fillText(name, 154, 52);
    ctx.fillStyle = canFulfill ? '#15803D' : '#7C4A21';
    ctx.font = `900 80px ${FONT}`;
    ctx.fillText(`×${qty}`, 150, 110);
    if (canFulfill) {
      // centang kecil: stok cukup, siap dilayani
      const qx = 150 + ctx.measureText(`×${qty}`).width + 22;
      ctx.beginPath();
      ctx.arc(qx + 20, 110, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#16A34A';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(qx + 9, 110);
      ctx.lineTo(qx + 17, 119);
      ctx.lineTo(qx + 32, 101);
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }
    if (isTrend) drawFlameBadge(ctx, 452, 54, 30);
  });

/** bintang 5 sudut (badge VIP) */
const drawStar = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string) => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
};

const drawCheck = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) => {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#16A34A';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.5, cy);
  ctx.lineTo(cx - r * 0.14, cy + r * 0.4);
  ctx.lineTo(cx + r * 0.52, cy - r * 0.4);
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
};

/**
 * v1.9 — Balon pesanan borongan Pelanggan VIP: bingkai emas tebal #F59E0B, badge "⭐ VIP",
 * dua ikon komoditas + jumlah masing-masing, centang hijau bila kedua stok cukup.
 */
const vipBalloonMaterial = (a: ProduceId, qa: number, b: ProduceId, qb: number, canFulfill: boolean) =>
  getLabelMaterial(`v9:${a}:${qa}:${b}:${qb}:${canFulfill}`, BALLOON_W, BALLOON_H, (ctx) => {
    const gold = '#F59E0B';
    roundRect(ctx, 10, 24, 492, 124, 40);
    ctx.fillStyle = '#FFFBEB';
    ctx.fill();
    ctx.lineWidth = 13;
    ctx.strokeStyle = gold;
    ctx.stroke();
    // garis dalam tipis agar terasa "premium"
    roundRect(ctx, 22, 36, 468, 100, 30);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FCD34D';
    ctx.stroke();
    // ekor
    ctx.beginPath();
    ctx.moveTo(226, 144);
    ctx.lineTo(256, 186);
    ctx.lineTo(286, 144);
    ctx.closePath();
    ctx.fillStyle = gold;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(237, 140);
    ctx.lineTo(256, 166);
    ctx.lineTo(275, 140);
    ctx.closePath();
    ctx.fillStyle = '#FFFBEB';
    ctx.fill();
    // badge ⭐ VIP di tepi atas kiri
    roundRect(ctx, 24, 2, 150, 46, 23);
    ctx.fillStyle = '#D97706';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    drawStar(ctx, 54, 25, 15, '#FFF3B0');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `900 32px ${FONT}`;
    ctx.fillText('VIP', 76, 27);
    // dua komoditas
    const item = (crop: ProduceId, qty: number, x: number) => {
      ctx.beginPath();
      ctx.arc(x + 40, 92, 44, 0, Math.PI * 2);
      ctx.fillStyle = canFulfill ? '#DCFCE7' : '#FEF3C7';
      ctx.fill();
      drawCropIcon(ctx, crop, x + 2, 54, 76);
      ctx.fillStyle = canFulfill ? '#15803D' : '#92400E';
      ctx.font = `900 62px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(`×${qty}`, x + 88, 96);
    };
    item(a, qa, 30);
    // pemisah "+"
    ctx.fillStyle = '#D97706';
    ctx.font = `900 46px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('+', 236, 94);
    item(b, qb, 262);
    if (canFulfill) drawCheck(ctx, 470, 40, 24);
  });

/** v1.23 — pesanan kombinasi pelanggan biasa (mis. Wortel + Tomat di hari pertama): gaya balon biasa, tanpa lencana VIP */
const comboBalloonMaterial = (a: ProduceId, qa: number, b: ProduceId, qb: number, canFulfill: boolean) =>
  getLabelMaterial(`c23:${a}:${qa}:${b}:${qb}:${canFulfill}`, BALLOON_W, BALLOON_H, (ctx) => {
    const border = canFulfill ? '#16A34A' : '#7C4A21';
    roundRect(ctx, 10, 10, 492, 140, 40);
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = border;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(226, 146);
    ctx.lineTo(256, 186);
    ctx.lineTo(286, 146);
    ctx.closePath();
    ctx.fillStyle = border;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(236, 142);
    ctx.lineTo(256, 168);
    ctx.lineTo(276, 142);
    ctx.closePath();
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    const item = (crop: ProduceId, qty: number, x: number) => {
      ctx.beginPath();
      ctx.arc(x + 40, 80, 44, 0, Math.PI * 2);
      ctx.fillStyle = canFulfill ? '#DCFCE7' : '#F6EEDC';
      ctx.fill();
      drawCropIcon(ctx, crop, x + 2, 42, 76);
      ctx.fillStyle = canFulfill ? '#15803D' : '#7C4A21';
      ctx.font = `900 62px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${qty}`, x + 88, 84);
    };
    item(a, qa, 30);
    ctx.fillStyle = '#7C4A21';
    ctx.font = `900 46px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+', 236, 82);
    item(b, qb, 262);
    if (canFulfill) drawCheck(ctx, 470, 40, 24);
  });

const vipThanksMaterial = () =>
  getLabelMaterial('thanks_vip9', BALLOON_W, BALLOON_H, (ctx) => {
    roundRect(ctx, 30, 22, 452, 112, 40);
    ctx.fillStyle = '#FFFBEB';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#F59E0B';
    ctx.stroke();
    drawStar(ctx, 86, 78, 30, '#F59E0B');
    drawStar(ctx, 426, 78, 30, '#F59E0B');
    ctx.fillStyle = '#B45309';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 52px ${FONT}`;
    ctx.fillText('Luar biasa!', 256, 80);
  });

const thanksMaterial = () =>
  getLabelMaterial('thanks6', BALLOON_W, BALLOON_H, (ctx) => {
    roundRect(ctx, 40, 22, 432, 112, 40);
    ctx.fillStyle = '#ECFDF3';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#16A34A';
    ctx.stroke();
    ctx.fillStyle = '#15803D';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 58px ${FONT}`;
    ctx.fillText('Terima kasih!', 256, 80);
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
  const canFulfill = useGameStore((s) => playMode && orderFulfillable(s.progress, npc.order));
  const crop = npc.order.cropId;
  const isTrend = useGameStore((s) => playMode && !npc.vip && crop !== 'telur' && s.progress.marketTrend.today.includes(crop));
  const extra = npc.order.extra;
  const material =
    npc.phase === 'SERVED'
      ? npc.vip
        ? vipThanksMaterial()
        : thanksMaterial()
      : npc.vip && extra
        ? vipBalloonMaterial(crop, npc.order.qty, extra.cropId, extra.qty, canFulfill)
        : extra
          ? comboBalloonMaterial(crop, npc.order.qty, extra.cropId, extra.qty, canFulfill)
          : balloonMaterial(crop, npc.order.qty, canFulfill, isTrend);
  return (
    <sprite
      ref={(s) => register(npc.id, s)}
      material={material}
      scale={[BALLOON_HEIGHT * BALLOON_ASPECT, BALLOON_HEIGHT, 1]}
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
  const lift = useRef(new Map<string, number>());
  useFrameTask((state, rawDt) => {
    if (sprites.current.size === 0) return;
    const now = Date.now();
    const k = 1 - Math.exp(-Math.min(rawDt, 0.05) * 8);
    // Balon tetap terbaca saat kamera menjauh: tinggi minimal ±34 px di layar
    const h = Math.max(BALLOON_HEIGHT, BALLOON_MIN_PX / Math.max(1, (state.camera as THREE.OrthographicCamera).zoom));
    // jarak naik per peringkat cukup agar balon setinggi h tak bertumpuk (antrean tampil diagonal ±0,83 unit)
    const step = Math.max(QUEUE_BALLOON_STEP, (h + 0.1 - 0.83) / 0.788);
    // urutan "kedalaman layar" sesuai sudut kamera: yang lebih jauh di layar dinaikkan bertahap → tak saling tutup
    const fx = -Math.sin(cameraRuntime.azimuth);
    const fz = -Math.cos(cameraRuntime.azimuth);
    const list = npcsRef.current;
    for (const n of list) {
      const sp = sprites.current.get(n.id);
      if (!sp) continue;
      npcPose(n, now, pose);
      const depth = QUEUE_SLOTS[n.slot].x * fx + QUEUE_SLOTS[n.slot].z * fz;
      // rank = jumlah balon lain yang lebih dekat ke kamera (tampil lebih rendah di layar)
      let rank = 0;
      for (const o of list) {
        if (o === n || !sprites.current.has(o.id)) continue;
        const s = QUEUE_SLOTS[o.slot];
        if (s.x * fx + s.z * fz < depth - 0.3) rank += 1;
      }
      const target = QUEUE_BALLOON_BASE_Y + rank * step;
      if (sp.scale.y !== h) sp.scale.set(h * BALLOON_ASPECT, h, 1);
      const cur = lift.current.get(n.id) ?? target;
      const next = cur + (target - cur) * k;
      lift.current.set(n.id, next);
      sp.position.set(pose.x, next + pose.jump, pose.z);
    }
    if (lift.current.size > 12) for (const id of lift.current.keys()) if (!sprites.current.has(id)) lift.current.delete(id);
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

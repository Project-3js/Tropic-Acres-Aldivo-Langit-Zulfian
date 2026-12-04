import { memo, useRef } from 'react';
import * as THREE from 'three';
import { WORKER_HOME_SPOTS } from '../data/catalog';
import { WORKERS, WORKER_ORDER } from '../data/workers';
import { workersVisible } from '../systems/WorkerBrain';
import { useGameStore } from '../store/useGameStore';
import { useFrameTask } from '../systems/FrameBus';
import { emitParticles } from '../systems/runtime';
import { workerRuntime, type WorkerIcon } from '../systems/WorkerRuntime';
import type { WorkerRole } from '../types/game';
import { NO_RAYCAST, getLabelMaterial, getWorkerGeometry, roundRect, vertexMaterial } from './AssetRegistry';
import { pushUmbrella } from './Umbrellas';

// ============================================================================
// Pekerja kebun di dunia 3D. Otak (WorkerBrain, interval) mengisi workerRuntime;
// komponen ini HANYA menggerakkan mesh lewat ref di frame task (tanpa setState):
// jalan menyusuri w.path, menandai w.arrived, animasi kerja, partikel air/tanah,
// payung saat gerimis/hujan, dan gelembung status (zzz / benih habis / hujan / jeda).
// 1 draw call per pekerja + 1 sprite status hanya saat sedang istirahat.
// ============================================================================
const SPEED = 2.5;
const FONT = '"Nunito", "Lilita One", system-ui, sans-serif';
const CENTER_BOTTOM = new THREE.Vector2(0.5, 0);

const ICON_TEXT: Record<Exclude<WorkerIcon, 'none'>, string> = {
  zzz: 'Semua basah',
  seed: 'Benih habis',
  full: 'Petak penuh',
  rain: 'Hujan menyiram',
  storm: 'Berteduh',
  moon: 'Kios tutup',
  stock: 'Stok habis',
  pause: 'Istirahat',
  tutorial: 'Tunggu tutorial',
  basket: 'Keranjang penuh',
  ripe: 'Belum ada matang',
};

const drawIcon = (ctx: CanvasRenderingContext2D, icon: Exclude<WorkerIcon, 'none'>, cx: number, cy: number) => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (icon === 'zzz') {
    // tetes air + centang: semua tanaman basah
    ctx.fillStyle = '#3EC5E8';
    ctx.beginPath();
    ctx.moveTo(-4, -18);
    ctx.bezierCurveTo(-4, -18, -18, 0, -18, 6);
    ctx.arc(-4, 6, 14, Math.PI, 0, true);
    ctx.bezierCurveTo(10, 0, -4, -18, -4, -18);
    ctx.fill();
    ctx.strokeStyle = '#16A34A';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(6, 8);
    ctx.lineTo(12, 15);
    ctx.lineTo(22, 0);
    ctx.stroke();
  } else if (icon === 'seed' || icon === 'stock') {
    // kantong benih / keranjang kosong dicoret
    ctx.fillStyle = icon === 'seed' ? '#C9A66B' : '#B07A45';
    ctx.beginPath();
    ctx.moveTo(-14, -8);
    ctx.quadraticCurveTo(-20, 18, 0, 20);
    ctx.quadraticCurveTo(20, 18, 14, -8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7C4A21';
    ctx.fillRect(-12, -14, 24, 7);
    ctx.strokeStyle = '#B3261E';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-17, 18);
    ctx.lineTo(17, -16);
    ctx.stroke();
  } else if (icon === 'full') {
    // petak tanah penuh tanaman
    ctx.fillStyle = '#8A5A33';
    ctx.fillRect(-18, 4, 36, 14);
    ctx.strokeStyle = '#2F8F4E';
    ctx.lineWidth = 4;
    [-10, 0, 10].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x, -8);
      ctx.stroke();
      ctx.fillStyle = '#43A047';
      ctx.beginPath();
      ctx.ellipse(x - 4, -10, 5, 3, -0.5, 0, Math.PI * 2);
      ctx.ellipse(x + 4, -12, 5, 3, 0.5, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (icon === 'rain' || icon === 'storm') {
    ctx.fillStyle = icon === 'storm' ? '#6B7A8F' : '#8FA3B8';
    ctx.beginPath();
    ctx.arc(-8, -6, 10, 0, Math.PI * 2);
    ctx.arc(6, -9, 12, 0, Math.PI * 2);
    ctx.arc(14, -2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-14, -4, 28, 9);
    if (icon === 'storm') {
      ctx.fillStyle = '#FFC83D';
      ctx.beginPath();
      ctx.moveTo(2, 4);
      ctx.lineTo(-6, 16);
      ctx.lineTo(1, 16);
      ctx.lineTo(-3, 26);
      ctx.lineTo(9, 12);
      ctx.lineTo(2, 12);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = '#2F80ED';
      ctx.lineWidth = 3.5;
      [-10, 0, 10].forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(x, 10);
        ctx.lineTo(x - 3, 18);
        ctx.stroke();
      });
    }
  } else if (icon === 'moon') {
    ctx.fillStyle = '#5B6CFF';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(8, -5, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  } else if (icon === 'basket') {
    // keranjang penuh buah
    ctx.fillStyle = '#B07A45';
    ctx.beginPath();
    ctx.moveTo(-18, -2);
    ctx.lineTo(18, -2);
    ctx.lineTo(13, 18);
    ctx.lineTo(-13, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7C4A21';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -2, 15, Math.PI, 0);
    ctx.stroke();
    [['#E8372C', -9, -8], ['#FF8A1F', 1, -11], ['#9BD770', 10, -7], ['#FFC83D', -3, -4]].forEach(([c, x, y]) => {
      ctx.fillStyle = c as string;
      ctx.beginPath();
      ctx.arc(x as number, y as number, 6, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (icon === 'ripe') {
    // tanaman masih tumbuh + jam pasir kecil
    ctx.strokeStyle = '#2F8F4E';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-6, 18);
    ctx.lineTo(-6, -2);
    ctx.stroke();
    ctx.fillStyle = '#43A047';
    ctx.beginPath();
    ctx.ellipse(-12, -4, 7, 4, -0.5, 0, Math.PI * 2);
    ctx.ellipse(0, -8, 7, 4, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#C9A66B';
    ctx.beginPath();
    ctx.moveTo(6, -14);
    ctx.lineTo(20, -14);
    ctx.lineTo(13, -2);
    ctx.closePath();
    ctx.moveTo(6, 10);
    ctx.lineTo(20, 10);
    ctx.lineTo(13, -2);
    ctx.closePath();
    ctx.fill();
  } else if (icon === 'tutorial') {
    ctx.fillStyle = '#FFC83D';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7C4A21';
    ctx.font = `900 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);
  } else {
    ctx.fillStyle = '#7C4A21';
    ctx.fillRect(-11, -14, 8, 28);
    ctx.fillRect(3, -14, 8, 28);
  }
  ctx.restore();
};

const statusMaterial = (role: WorkerRole, icon: Exclude<WorkerIcon, 'none'>) =>
  getLabelMaterial(`wstat2:${role}:${icon}`, 300, 104, (ctx) => {
    const def = WORKERS[role];
    roundRect(ctx, 6, 6, 288, 78, 26);
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = def.accent;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(136, 82);
    ctx.lineTo(150, 100);
    ctx.lineTo(164, 82);
    ctx.closePath();
    ctx.fillStyle = def.accent;
    ctx.fill();
    drawIcon(ctx, icon, 46, 45);
    ctx.fillStyle = '#5C3A1C';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `900 30px ${FONT}`;
    ctx.fillText(def.name, 82, 32);
    ctx.font = `800 22px ${FONT}`;
    ctx.fillStyle = '#7C6A55';
    ctx.fillText(ICON_TEXT[icon], 82, 62);
  });

const lerpAngle = (a: number, b: number, k: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

const Worker = memo(({ role }: { role: WorkerRole }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const spriteRef = useRef<THREE.Sprite>(null);
  const phase = useRef(Math.random() * 10);
  const lastFx = useRef(0);
  const lastIcon = useRef<WorkerIcon>('zzz');
  useFrameTask((state, rawDt) => {
    const m = meshRef.current;
    const sp = spriteRef.current;
    if (!m) return;
    const st = useGameStore.getState();
    const show = workersVisible(st);
    m.visible = show;
    if (sp) sp.visible = false;
    if (!show) return;
    const dt = Math.min(rawDt, 0.05);
    const w = workerRuntime[role];
    const now = state.clock.elapsedTime * 1000; // jam render monoton (bukan jam dinding)
    let moving = false;
    // --- jalan menyusuri jalur
    if (w.path.length > 0) {
      const p = w.path[0];
      const dx = p.x - w.x;
      const dz = p.z - w.z;
      const d = Math.hypot(dx, dz);
      // Latih Pekerja: langkah ×1,35 (Lv. 2) / ×1,75 (Lv. 3)
      const step = SPEED * w.speed * dt;
      if (d <= step || d < 0.02) {
        w.x = p.x;
        w.z = p.z;
        w.path.shift();
      } else {
        w.x += (dx / d) * step;
        w.z += (dz / d) * step;
        moving = true;
        w.facing = lerpAngle(w.facing, Math.atan2(dx, dz), 1 - Math.exp(-dt * 12));
      }
      if (w.path.length === 0) w.arrived = true;
    } else {
      if (!w.arrived) w.arrived = true;
      if (!Number.isNaN(w.idleFacing)) w.facing = lerpAngle(w.facing, w.idleFacing, 1 - Math.exp(-dt * 5));
    }
    // --- animasi: langkah bergoyang, membungkuk saat bekerja
    const working = w.animLeft > 0 || w.activity === 'work';
    if (moving) phase.current += dt * 10 * w.speed;
    const sw = moving ? Math.sin(phase.current) : 0;
    const t = state.clock.elapsedTime;
    const bend = working ? 0.22 + Math.sin(t * 9) * 0.06 : 0;
    m.position.set(w.x, moving ? Math.abs(sw) * 0.05 : Math.sin(t * 1.8 + phase.current) * 0.01, w.z);
    m.rotation.set(bend, w.facing, sw * 0.09);
    // --- partikel kerja (antrian partikel, bukan store)
    if (working && now - lastFx.current > (role === 'waterer' ? 140 : 420)) {
      lastFx.current = now;
      const fx = w.x + Math.sin(w.facing) * 0.45;
      const fz = w.z + Math.cos(w.facing) * 0.45;
      if (role === 'waterer') emitParticles('water', fx, 0.35, fz, 4, 0.16);
      else if (role === 'planter') emitParticles('dirt', fx, 0.15, fz, 5, 0.2);
      else if (role === 'harvester') emitParticles('leaf', fx, 0.4, fz, 4, 0.22);
      else emitParticles('coin', w.x, 1.2, w.z + 0.6, 2, 0.15);
    }
    // --- payung (gerimis/hujan) & gelembung status
    // Joko di balik kios sudah terlindung tenda → tanpa payung
    const underTent = role === 'seller' && Math.hypot(w.x - WORKER_HOME_SPOTS.seller.x, w.z - WORKER_HOME_SPOTS.seller.z) < 0.6;
    if (!underTent) pushUmbrella(w.x, m.position.y, w.z, w.facing, 0.92, sw);
    if (sp) {
      const icon = w.icon;
      if (icon !== 'none' && !moving) {
        if (icon !== lastIcon.current) {
          sp.material = statusMaterial(role, icon);
          lastIcon.current = icon;
        }
        sp.visible = true;
        sp.position.set(w.x, 1.85, w.z);
      }
    }
  }, 5);
  const def = WORKERS[role];
  return (
    <group>
      <mesh ref={meshRef} geometry={getWorkerGeometry(role, def.look)} material={vertexMaterial(false)} scale={0.92} raycast={NO_RAYCAST} visible={false} />
      <sprite ref={spriteRef} material={statusMaterial(role, 'zzz')} scale={[1.15, 0.4, 1]} center={CENTER_BOTTOM} renderOrder={19} raycast={NO_RAYCAST} visible={false} />
    </group>
  );
});
Worker.displayName = 'Worker';

/** Jam pekerja: semua jeda & durasi kerja = akumulator detik dari delta frame (tanpa timestamp) */
const WorkerClock = () => {
  useFrameTask((_, rawDt) => {
    if (useGameStore.getState().screen !== 'PLAYING') return;
    workerRuntime.tick(Math.min(rawDt, 0.1));
  }, 4);
  return null;
};

/** Semua pekerja yang sudah direkrut (muncul di kebun pemain) */
export const FarmWorkers = memo(() => {
  const hired = useGameStore((s) => WORKER_ORDER.filter((r) => s.progress.workers[r].hired).join(','));
  if (!hired) return <WorkerClock />;
  return (
    <group>
      <WorkerClock />
      {(hired.split(',') as WorkerRole[]).map((r) => (
        <Worker key={r} role={r} />
      ))}
    </group>
  );
});
FarmWorkers.displayName = 'FarmWorkers';

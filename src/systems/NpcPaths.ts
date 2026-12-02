import { NPC_LANE_Z, QUEUE_SLOTS } from '../data/catalog';
import type { NpcState } from '../types/game';

// ============================================================================
// Lintasan NPC pelanggan berbasis waktu (pose = fungsi dari fase & waktu),
// sehingga render per-frame tidak perlu menulis state React.
// ============================================================================
export const NPC_SPEED = 2.1; // unit per detik
export const NPC_SPAWN_MS = 600;
export const NPC_SERVED_MS = 1400;
export const NPC_PATIENCE_MS = 150000;

type Pt = [number, number];

export const arrivalPoints = (npc: NpcState): Pt[] => {
  const slot = QUEUE_SLOTS[npc.slot];
  return [
    [npc.spawnX, NPC_LANE_Z],
    [slot.x, NPC_LANE_Z],
    [slot.x, slot.z],
  ];
};

export const leavePoints = (npc: NpcState): Pt[] => {
  // berbalik di tengah jalan (belum sampai antrean)
  if (npc.turnX !== undefined)
    return [
      [npc.turnX, NPC_LANE_Z],
      [npc.exitX, NPC_LANE_Z],
    ];
  const slot = QUEUE_SLOTS[npc.slot];
  return [
    [slot.x, slot.z],
    [slot.x, NPC_LANE_Z],
    [npc.exitX, NPC_LANE_Z],
  ];
};

const polyLength = (pts: Pt[]): number => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
};

export const arriveDurationMs = (npc: NpcState): number => (polyLength(arrivalPoints(npc)) / NPC_SPEED) * 1000;
export const leaveDurationMs = (npc: NpcState): number => (polyLength(leavePoints(npc)) / NPC_SPEED) * 1000;

export interface NpcPose {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  moving: boolean;
  jump: number;
  appear: number;
}

const sample = (pts: Pt[], dist: number, out: NpcPose): void => {
  let remaining = Math.max(0, dist);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const seg = Math.hypot(bx - ax, bz - az);
    if (seg <= 1e-6) continue;
    if (remaining <= seg || i === pts.length - 1) {
      const t = Math.min(1, remaining / seg);
      out.x = ax + (bx - ax) * t;
      out.z = az + (bz - az) * t;
      out.dirX = (bx - ax) / seg;
      out.dirZ = (bz - az) / seg;
      out.moving = t < 1;
      return;
    }
    remaining -= seg;
  }
  const last = pts[pts.length - 1];
  out.x = last[0];
  out.z = last[1];
  out.moving = false;
};

export const npcPose = (npc: NpcState, now: number, out: NpcPose): NpcPose => {
  const elapsed = Math.max(0, now - npc.phaseStartedAt);
  out.jump = 0;
  out.appear = 1;
  switch (npc.phase) {
    case 'SPAWNING': {
      const pts = arrivalPoints(npc);
      out.x = pts[0][0];
      out.z = pts[0][1];
      out.dirX = Math.sign(pts[1][0] - pts[0][0]) || 1;
      out.dirZ = 0;
      out.moving = false;
      out.appear = Math.min(1, elapsed / NPC_SPAWN_MS);
      break;
    }
    case 'WALKING_TO_SLOT':
      sample(arrivalPoints(npc), (elapsed / 1000) * NPC_SPEED, out);
      break;
    case 'WAITING': {
      const slot = QUEUE_SLOTS[npc.slot];
      out.x = slot.x;
      out.z = slot.z;
      out.dirX = 0;
      out.dirZ = -1;
      out.moving = false;
      break;
    }
    case 'SERVED': {
      const slot = QUEUE_SLOTS[npc.slot];
      out.x = slot.x;
      out.z = slot.z;
      out.dirX = 0;
      out.dirZ = -1;
      out.moving = false;
      out.jump = Math.abs(Math.sin((elapsed / 1000) * Math.PI * 3)) * 0.45;
      break;
    }
    case 'LEAVING':
      sample(leavePoints(npc), (elapsed / 1000) * NPC_SPEED, out);
      break;
    default:
      break;
  }
  return out;
};

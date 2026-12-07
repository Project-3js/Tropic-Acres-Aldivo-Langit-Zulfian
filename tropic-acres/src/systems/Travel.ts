import type { TravelPath } from '../data/catalog';
import type { GameLocation } from '../types/game';

// ============================================================================
// Motor Fast Travel — pose motor & pemain dihitung dari waktu (tanpa setState)
// ============================================================================
/** Kurva laju motor: 'in' = mulai pelan lalu melaju santai (berangkat), 'out' = melaju lalu melambat halus sampai berhenti (tiba) */
export type TravelEase = 'in' | 'out' | 'inOut';

export const travelRuntime = {
  active: false,
  scene: 'farm' as GameLocation,
  path: [] as TravelPath,
  mountAt: 0,
  start: 0,
  duration: 900,
  ease: 'inOut' as TravelEase,
};

// "Slow and steady": percepatan linear di awal (ease-in) lalu laju tetap; tiba = kebalikannya (ease-out).
const ACCEL = 0.45; // porsi waktu untuk menambah / mengurangi laju
const VMAX = 1 / (1 - ACCEL / 2);
const easeInCruise = (t: number): number => (t < ACCEL ? (VMAX * t * t) / (2 * ACCEL) : VMAX * (ACCEL / 2 + (t - ACCEL)));
const easeCruiseOut = (t: number): number => 1 - easeInCruise(1 - t);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const EASE: Record<TravelEase, (t: number) => number> = { in: easeInCruise, out: easeCruiseOut, inOut: easeInOut };

export interface TravelPose {
  x: number;
  z: number;
  heading: number;
  /** 0..1 progres jalan, -1 saat masih naik ke jok */
  t: number;
  hop: number;
}


export const beginTravel = (scene: GameLocation, path: TravelPath, delayMs: number, duration: number, ease: TravelEase = 'inOut'): void => {
  const now = performance.now();
  travelRuntime.active = true;
  travelRuntime.scene = scene;
  travelRuntime.path = path;
  travelRuntime.mountAt = now;
  travelRuntime.start = now + delayMs;
  travelRuntime.duration = duration;
  travelRuntime.ease = ease;
};

export const travelPose = (now: number, out: TravelPose): TravelPose => {
  const pts = travelRuntime.path;
  const raw = (now - travelRuntime.start) / travelRuntime.duration;
  const mountK = Math.min(1, Math.max(0, (now - travelRuntime.mountAt) / Math.max(1, travelRuntime.start - travelRuntime.mountAt)));
  out.hop = raw < 0 ? Math.sin(mountK * Math.PI) * 0.45 : 0;
  out.t = raw < 0 ? -1 : Math.min(1, raw);
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let d = Math.min(1, EASE[travelRuntime.ease](Math.max(0, Math.min(1, raw)))) * total;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const seg = Math.hypot(bx - ax, bz - az);
    if (d <= seg || i === pts.length - 1) {
      const k = seg > 0 ? Math.min(1, d / seg) : 1;
      out.x = ax + (bx - ax) * k;
      out.z = az + (bz - az) * k;
      out.heading = Math.atan2(bx - ax, bz - az);
      return out;
    }
    d -= seg;
  }
  return out;
};

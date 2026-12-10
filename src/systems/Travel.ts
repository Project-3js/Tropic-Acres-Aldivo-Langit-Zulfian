import type { TravelLegEase, TravelRoute } from '../data/catalog';
import type { GameLocation } from '../types/game';

// ============================================================================
// Motor Fast Travel — pose motor & pemain dihitung dari waktu (tanpa setState)
//
// v1.26 — kemudi motor yang konsisten:
//  • Satu konvensi arah untuk semua: heading = atan2(dx, dz), maju = (sin h, cos h) — sama dengan jalan kaki
//    (PlayerCharacter) dan sama dengan arah hadap mesh motor (lampu depan di +Z lokal).
//  • Rute = beberapa "leg"; tiap tikungan dibulatkan (kurva Bezier kuadrat) lalu disampel rapat, sehingga arah
//    hadap selalu = garis singgung lintasan (tidak ada lompatan sudut 45°/90° di tikungan).
//  • Berangkat: motor dimundurkan pelan keluar parkiran sambil berbelok (leg `rev`, hadap = singgung + π),
//    berhenti, lalu melaju maju — bukan lagi berputar 180° seketika di tempat.
//  • Pose juga memberi laju (u/dtk, negatif saat mundur) & kelengkungan → roda berputar sesuai laju,
//    setang/roda depan berbelok, badan miring di tikungan.
// ============================================================================
/** Kurva laju motor: 'in' = mulai pelan lalu melaju santai (berangkat), 'out' = melaju lalu melambat halus sampai berhenti (tiba) */
export type TravelEase = 'in' | 'out' | 'inOut';

// "Slow and steady": percepatan linear di awal (ease-in) lalu laju tetap; tiba = kebalikannya (ease-out).
const ACCEL = 0.45; // porsi waktu untuk menambah / mengurangi laju
const VMAX = 1 / (1 - ACCEL / 2);
const easeInCruise = (t: number): number => (t < ACCEL ? (VMAX * t * t) / (2 * ACCEL) : VMAX * (ACCEL / 2 + (t - ACCEL)));
const easeCruiseOut = (t: number): number => 1 - easeInCruise(1 - t);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
// v1.26 — trapesium (naik 30% · rata · turun 30%): mundur pelan keluar parkiran tanpa lonjakan laju
const TRAP = 0.3;
const TRAP_V = 1 / (1 - TRAP);
const easeTrap = (t: number): number =>
  t < TRAP ? (TRAP_V * t * t) / (2 * TRAP) : t > 1 - TRAP ? 1 - (TRAP_V * (1 - t) * (1 - t)) / (2 * TRAP) : TRAP_V * (TRAP / 2 + (t - TRAP));
const EASE: Record<TravelLegEase, (t: number) => number> = { in: easeInCruise, out: easeCruiseOut, inOut: easeInOut, trap: easeTrap };

/** satu sampel lintasan: posisi, arah singgung (heading konvensi atan2(dx, dz)) & jarak kumulatif */
interface RouteSample {
  x: number;
  z: number;
  tan: number;
  s: number;
}
interface BakedLeg {
  rev: boolean;
  from: number;
  to: number;
  ease: (t: number) => number;
  samples: RouteSample[];
  length: number;
}

const angleLerp = (a: number, b: number, k: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

/** polyline → tikungan dibulatkan (Bezier kuadrat, radius ≤ r & ≤ setengah segmen) → sampel tiap ±0,12 unit */
export const roundedPolyline = (pts: Array<[number, number]>, r: number): Array<[number, number]> => {
  if (pts.length < 3) return pts.slice();
  const out: Array<[number, number]> = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const [cx, cz] = pts[i + 1];
    const l1 = Math.hypot(bx - ax, bz - az);
    const l2 = Math.hypot(cx - bx, cz - bz);
    const cut = Math.min(r, l1 / 2, l2 / 2);
    if (cut < 0.01) {
      out.push(pts[i]);
      continue;
    }
    const p1: [number, number] = [bx - ((bx - ax) / l1) * cut, bz - ((bz - az) / l1) * cut];
    const p2: [number, number] = [bx + ((cx - bx) / l2) * cut, bz + ((cz - bz) / l2) * cut];
    const n = 10;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      out.push([u * u * p1[0] + 2 * u * t * bx + t * t * p2[0], u * u * p1[1] + 2 * u * t * bz + t * t * p2[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  // sampel ulang dengan jarak rata agar laju & arah hadap halus
  const dense: Array<[number, number]> = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const [ax, az] = out[i - 1];
    const [bx, bz] = out[i];
    const seg = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(seg / 0.12));
    for (let k = 1; k <= steps; k++) dense.push([ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps]);
  }
  return dense;
};

const bakeCache = new WeakMap<TravelRoute, BakedLeg[]>();
const bake = (route: TravelRoute): BakedLeg[] => {
  const hit = bakeCache.get(route);
  if (hit) return hit;
  let from = 0;
  const legs = route.map((leg) => {
    const pts = roundedPolyline(leg.pts, leg.r ?? 1.2);
    const samples: RouteSample[] = [];
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      samples.push({ x: pts[i][0], z: pts[i][1], tan: Math.atan2(b[0] - a[0], b[1] - a[1]), s });
    }
    const baked: BakedLeg = { rev: !!leg.rev, from, to: from + leg.frac, ease: EASE[leg.ease], samples, length: s };
    from += leg.frac;
    return baked;
  });
  bakeCache.set(route, legs);
  return legs;
};

/** panjang total rute (unit dunia) */
export const routeLength = (route: TravelRoute): number => bake(route).reduce((a, l) => a + l.length, 0);

export const travelRuntime = {
  active: false,
  scene: 'farm' as GameLocation,
  route: [] as TravelRoute,
  mountAt: 0,
  start: 0,
  duration: 900,
};

export interface TravelPose {
  x: number;
  z: number;
  /** arah hadap motor (atan2(dx, dz)) — saat mundur = singgung lintasan + π */
  heading: number;
  /** 0..1 progres jalan, -1 saat masih naik ke jok */
  t: number;
  hop: number;
  /** laju (unit/dtk); negatif saat motor mundur */
  speed: number;
  /** kelengkungan lintasan (rad/unit, + = belok ke kiri pengendara) */
  curv: number;
  /** jarak tempuh kumulatif sejak berangkat (untuk putaran roda) */
  odo: number;
  rev: boolean;
}

export const beginTravel = (scene: GameLocation, route: TravelRoute, delayMs: number, duration: number): void => {
  const now = performance.now();
  travelRuntime.active = true;
  travelRuntime.scene = scene;
  travelRuntime.route = route;
  travelRuntime.mountAt = now;
  travelRuntime.start = now + delayMs;
  travelRuntime.duration = duration;
};

const sampleAt = (leg: BakedLeg, d: number, out: { x: number; z: number; tan: number }): void => {
  const sm = leg.samples;
  if (d <= 0 || sm.length < 2) {
    out.x = sm[0].x;
    out.z = sm[0].z;
    out.tan = sm[0].tan;
    return;
  }
  if (d >= leg.length) {
    const e = sm[sm.length - 1];
    out.x = e.x;
    out.z = e.z;
    out.tan = e.tan;
    return;
  }
  // pencarian biner pada jarak kumulatif
  let lo = 0;
  let hi = sm.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sm[mid].s <= d) lo = mid;
    else hi = mid;
  }
  const a = sm[lo];
  const b = sm[hi];
  const k = b.s > a.s ? (d - a.s) / (b.s - a.s) : 0;
  out.x = a.x + (b.x - a.x) * k;
  out.z = a.z + (b.z - a.z) * k;
  out.tan = angleLerp(a.tan, b.tan, k);
};

const tmpA = { x: 0, z: 0, tan: 0 };
const tmpB = { x: 0, z: 0, tan: 0 };

/** posisi pada rute untuk progres waktu u (0..1) → jarak di leg & leg-nya */
const locate = (legs: BakedLeg[], u: number): { leg: BakedLeg; d: number; odoBefore: number } => {
  let odo = 0;
  for (let i = 0; i < legs.length; i++) {
    const L = legs[i];
    if (u < L.to || i === legs.length - 1) {
      const span = Math.max(1e-6, L.to - L.from);
      const lt = Math.min(1, Math.max(0, (u - L.from) / span));
      return { leg: L, d: Math.min(1, L.ease(lt)) * L.length, odoBefore: odo };
    }
    odo += L.length;
  }
  return { leg: legs[legs.length - 1], d: legs[legs.length - 1].length, odoBefore: odo };
};

export const travelPose = (now: number, out: TravelPose): TravelPose => {
  const legs = bake(travelRuntime.route);
  if (legs.length === 0) return out;
  const raw = (now - travelRuntime.start) / travelRuntime.duration;
  const mountK = Math.min(1, Math.max(0, (now - travelRuntime.mountAt) / Math.max(1, travelRuntime.start - travelRuntime.mountAt)));
  out.hop = raw < 0 ? Math.sin(mountK * Math.PI) * 0.45 : 0;
  out.t = raw < 0 ? -1 : Math.min(1, raw);
  const u = Math.max(0, Math.min(1, raw));
  const cur = locate(legs, u);
  sampleAt(cur.leg, cur.d, tmpA);
  out.x = tmpA.x;
  out.z = tmpA.z;
  out.rev = cur.leg.rev;
  out.heading = cur.leg.rev ? tmpA.tan + Math.PI : tmpA.tan;
  out.odo = cur.odoBefore + cur.d;
  // laju dari selisih jarak 1/60 dtk ke depan (dalam leg yang sama) · kelengkungan dari arah 0,25 unit ke depan
  const dtMs = 16;
  const u2 = Math.min(1, u + dtMs / travelRuntime.duration);
  const nxt = locate(legs, u2);
  const ds = nxt.leg === cur.leg ? nxt.d - cur.d : 0;
  const v = raw < 0 || raw >= 1 ? 0 : ds / (dtMs / 1000);
  out.speed = cur.leg.rev ? -v : v;
  sampleAt(cur.leg, Math.min(cur.leg.length, cur.d + 0.25), tmpB);
  let dh = tmpB.tan - tmpA.tan;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  out.curv = cur.d + 0.25 <= cur.leg.length ? dh / 0.25 : 0;
  return out;
};

/** pose baru (untuk useMemo) */
export const makeTravelPose = (x = 0, z = 0, heading = 0): TravelPose => ({ x, z, heading, t: 0, hop: 0, speed: 0, curv: 0, odo: 0, rev: false });

/** v1.26 — kemiringan badan motor (& pengendara) di tikungan: ∝ kelengkungan × laju², belok kiri = miring ke kiri */
export const motorLean = (p: TravelPose): number => {
  if (p.t < 0 || p.t >= 1) return 0;
  const v = Math.abs(p.speed);
  return Math.max(-0.24, Math.min(0.24, -p.curv * v * v * 0.012));
};

import { CROPS, FERTILIZERS, GOLD_CHANCE, GOLD_CHANCE_FERT } from '../data/catalog';
import type { CropStage, CropState } from '../types/game';

/**
 * Formula pertumbuhan berbasis timestamp:
 *   progress = min(1, ((now - plantedAt)/1000 + bonusSec) / growthSec)
 * Selama isWatered === true, setiap 1 detik nyata menambah +2 detik bonus (3x lipat).
 * Bonus air dihitung dari wateredAt agar tidak perlu menulis state tiap detik.
 * v1.9 — Pupuk: sejak fertAt, laju tumbuh (termasuk bonus siram) dikali (1 + boost):
 *   Pupuk Subur +45%, Pupuk Emas +25%.
 */
const wetSince = (c: CropState, from: number, now: number): number => (c.isWatered ? (Math.max(0, now - Math.max(c.wateredAt, from)) / 1000) * 2 : 0);

export const fertBoost = (c: CropState): number => (c.fert ? FERTILIZERS[c.fert].boost : 0);

/** detik tumbuh tambahan dari pupuk sejak ditaburkan */
export const fertilizerBonusSec = (c: CropState, now: number): number => {
  if (!c.fert || c.fertAt === undefined) return 0;
  const since = Math.max(c.fertAt, c.plantedAt);
  const base = Math.max(0, now - since) / 1000 + wetSince(c, since, now);
  return base * fertBoost(c);
};

export const effectiveBonusSec = (c: CropState, now: number): number => {
  const wet = c.isWatered ? (Math.max(0, now - c.wateredAt) / 1000) * 2 : 0;
  return c.bonusSec + wet + fertilizerBonusSec(c, now);
};

export const cropProgress = (c: CropState, now: number): number => {
  const def = CROPS[c.cropId];
  const elapsed = Math.max(0, now - c.plantedAt) / 1000;
  return Math.min(1, (elapsed + effectiveBonusSec(c, now)) / def.growthSec);
};

export const cropStage = (progress: number): CropStage => (progress >= 1 ? 2 : progress >= 0.34 ? 1 : 0);

export const isMature = (c: CropState, now: number): boolean => cropProgress(c, now) >= 1;

export const secondsLeft = (c: CropState, now: number): number => {
  const def = CROPS[c.cropId];
  const p = cropProgress(c, now);
  const speed = (c.isWatered ? 3 : 1) * (1 + fertBoost(c));
  return Math.max(0, Math.ceil(((1 - p) * def.growthSec) / speed));
};

/** angka acak tanaman (save lama tanpa goldRoll → diturunkan stabil dari waktu tanam) */
export const goldRollOf = (c: CropState): number => {
  if (typeof c.goldRoll === 'number') return c.goldRoll;
  const v = Math.sin(c.plantedAt * 0.000123 + 7.13) * 43758.5453;
  return v - Math.floor(v);
};

/** Tanaman ini akan / sudah menjadi Tanaman Emas saat matang (10%, atau 45% dengan Pupuk Emas) */
export const isGoldenCandidate = (c: CropState): boolean => goldRollOf(c) < (c.fert === 'emas' ? GOLD_CHANCE_FERT : GOLD_CHANCE);

/** Tanaman Emas yang sudah matang */
export const isGoldenRipe = (c: CropState, now: number): boolean => isGoldenCandidate(c) && cropProgress(c, now) >= 1;

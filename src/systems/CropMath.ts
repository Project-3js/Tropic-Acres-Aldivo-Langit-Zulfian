import { CROPS } from '../data/catalog';
import type { CropStage, CropState } from '../types/game';

/**
 * Formula pertumbuhan berbasis timestamp:
 *   progress = min(1, ((now - plantedAt)/1000 + bonusSec) / growthSec)
 * Selama isWatered === true, setiap 1 detik nyata menambah +2 detik bonus (3x lipat).
 * Bonus air dihitung dari wateredAt agar tidak perlu menulis state tiap detik.
 */
export const effectiveBonusSec = (c: CropState, now: number): number => {
  const wet = c.isWatered ? (Math.max(0, now - c.wateredAt) / 1000) * 2 : 0;
  return c.bonusSec + wet;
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
  const speed = c.isWatered ? 3 : 1;
  return Math.max(0, Math.ceil(((1 - p) * def.growthSec) / speed));
};

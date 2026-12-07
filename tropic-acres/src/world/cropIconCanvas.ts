import { CROP_ICON_SHAPES } from '../data/cropIcons';
import type { ProduceId } from '../types/game';

// ============================================================================
// Penggambar Canvas 2D untuk ikon komoditas — memakai bentuk path yang SAMA persis
// dengan <CropIcon> SVG (src/data/cropIcons.tsx). Dipakai tekstur THREE.Sprite/CanvasTexture.
// ============================================================================
const pathCache = new Map<string, Path2D>();
const toPath = (d: string): Path2D => {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
};

/** Gambar ikon komoditas di (x, y) dengan sisi `size` piksel */
export const drawCropIcon = (ctx: CanvasRenderingContext2D, crop: ProduceId, x: number, y: number, size: number): void => {
  const k = size / 48;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of CROP_ICON_SHAPES[crop]) {
    const p = toPath(s.d);
    ctx.globalAlpha = s.op ?? 1;
    if (s.fill) {
      ctx.fillStyle = s.fill;
      ctx.fill(p);
    }
    if (s.stroke) {
      ctx.strokeStyle = s.stroke;
      ctx.lineWidth = s.sw ?? 2;
      ctx.stroke(p);
    }
  }
  ctx.restore();
};

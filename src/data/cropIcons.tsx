import type { ProduceId } from '../types/game';

// ============================================================================
// SATU SUMBER KEBENARAN ikon 9 komoditas.
// Setiap ikon = daftar bentuk berupa string path SVG (viewBox 48×48).
//  - UI React  : <CropIcon> merender bentuk ini sebagai <path> SVG (tajam di semua DPI)
//  - Dunia 3D  : cropIconCanvas.ts menggambar bentuk yang SAMA lewat Path2D ke CanvasTexture
// Jadi ikon di Toko Benih, Kantong Benih, Riset Pasar, Keranjang, Naik Level, Quest,
// Panel Pekerja, dan balon pelanggan 3D dijamin identik — tidak ada lagi ikon tertukar.
// ============================================================================
export interface IconShape {
  d: string;
  fill?: string;
  stroke?: string;
  sw?: number;
  op?: number;
}

const OUT = '#5C3A1C';
const LEAF = '#3E9B3A';
const LEAF_DARK = '#1F5E28';

/** lingkaran sebagai path (Path2D & SVG sama-sama memahami perintah busur) */
const circle = (cx: number, cy: number, r: number): string => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const ellipse = (cx: number, cy: number, rx: number, ry: number): string => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
const dots = (pts: Array<[number, number]>, r: number): string => pts.map(([x, y]) => circle(x, y, r)).join('');

export const CROP_ICON_SHAPES: Record<ProduceId, IconShape[]> = {
  // Wortel oranye meruncing + daun hijau di atasnya
  wortel: [
    { d: 'M28 17C24 10 25 5 29 3C31 8 31 13 28 17Z', fill: LEAF, stroke: LEAF_DARK, sw: 1.2 },
    { d: 'M30 18C33 11 38 8 43 9C41 14 36 18 30 18Z', fill: '#5CBF4A', stroke: LEAF_DARK, sw: 1.2 },
    { d: 'M27 19C21 14 16 13 12 15C16 20 22 21 27 19Z', fill: '#4CAF50', stroke: LEAF_DARK, sw: 1.2 },
    { d: 'M24 16C30 15 34 19 33 24L14 41C11 43.5 8 41 9.5 38L21 19C22 17.5 23 16.3 24 16Z', fill: '#FF8A1F', stroke: OUT, sw: 2.2 },
    { d: 'M20 26l4.5 2.6M16.5 31.5l3.8 2.2M24 21l3.4 2M13.5 36.5l2.6 1.4', stroke: '#D9630F', sw: 2 },
    { d: ellipse(25, 20.5, 2.2, 1.3), fill: '#FFFFFF', op: 0.45 },
  ],
  // Tomat merah bulat mengilap + kelopak bintang hijau
  tomat: [
    { d: circle(24, 28, 15), fill: '#E8372C', stroke: OUT, sw: 2.2 },
    { d: 'M14 34C17 40 30 42 35 35C31 38 21 39 14 34Z', fill: '#B71C1C', op: 0.45 },
    { d: ellipse(17.5, 23, 3.8, 2.4), fill: '#FFFFFF', op: 0.65 },
    { d: 'M24 7v6', stroke: '#2E8B3A', sw: 2.6 },
    { d: 'M24 11.5L26.6 16.6L32.4 15.4L28.6 19.6L33.2 22.8L26.9 22.2L24 26.4L21.1 22.2L14.8 22.8L19.4 19.6L15.6 15.4L21.4 16.6Z', fill: '#2E8B3A', stroke: LEAF_DARK, sw: 1.2 },
  ],
  // Kubis bulat hijau muda dengan garis lipatan daun
  kubis: [
    { d: circle(24, 27, 16), fill: '#8FD068', stroke: OUT, sw: 2.2 },
    { d: 'M24 11C15 18 15 34 24 43M24 11C33 18 33 34 24 43M9 25C16 31 32 31 39 25M13 17C18 12 30 12 35 17', stroke: '#4E9A3A', sw: 2 },
    { d: circle(24, 27, 6.5), fill: '#D8F2B0', stroke: '#6CB24E', sw: 1.5 },
    { d: ellipse(17, 20, 2.6, 1.7), fill: '#FFFFFF', op: 0.4 },
  ],
  // Jeruk bulat oranye cerah bertekstur titik + 1 daun hijau
  jeruk: [
    { d: circle(24, 27.5, 15), fill: '#FF9800', stroke: OUT, sw: 2.2 },
    { d: dots([[18, 23], [28, 21], [32.5, 29], [20, 33.5], [26.5, 35.5], [15, 29.5], [30.5, 24.5], [23.5, 29], [33, 33.5], [17, 37]], 0.95), fill: '#E07000' },
    { d: ellipse(18.5, 21.5, 3.4, 2.2), fill: '#FFFFFF', op: 0.55 },
    { d: 'M24 13V9', stroke: '#6D4C33', sw: 2.6 },
    { d: 'M24 10C27 4 34 3 38.5 5C35.5 10.5 29 12 24 10Z', fill: LEAF, stroke: LEAF_DARK, sw: 1.2 },
    { d: 'M25.5 9.4C29 7.6 33 6.2 37 5.6', stroke: '#2E7D32', sw: 1 },
  ],
  // Semangka: potongan bergaris hijau tua, daging merah, biji hitam
  semangka: [
    { d: 'M4.5 19A19.5 19.5 0 0 0 43.5 19Z', fill: '#2F8F4E', stroke: OUT, sw: 2.2 },
    { d: 'M9.5 30.5l2.4-3.6M16.5 35.6l1.4-4M24 37.6v-4M31.5 35.6l-1.4-4M38.5 30.5l-2.4-3.6', stroke: '#17552B', sw: 2.2 },
    { d: 'M8.5 19A15.5 15.5 0 0 0 39.5 19Z', fill: '#E8F5C8' },
    { d: 'M11 19A13 13 0 0 0 37 19Z', fill: '#F0414B' },
    { d: 'M11 19H37', stroke: '#FF7A80', sw: 1.4 },
    { d: ellipse(18, 23.5, 1.3, 2.1) + ellipse(24, 27, 1.3, 2.1) + ellipse(30, 23.5, 1.3, 2.1) + ellipse(21, 29.5, 1.1, 1.7) + ellipse(27, 29.5, 1.1, 1.7), fill: '#2B1B10' },
  ],
  // Apel merah khas berlekuk atas-bawah + tangkai cokelat & daun hijau
  apel: [
    { d: 'M24 16C20 11.5 9.5 12 8.8 23C8 33.5 15 43 20 42.2C22 41.8 23 41 24 41.6C25 41 26 41.8 28 42.2C33 43 40 33.5 39.2 23C38.5 12 28 11.5 24 16Z', fill: '#E53935', stroke: OUT, sw: 2.2 },
    { d: 'M30 17C35 19 37 26 35 33C33.5 27 32 21 30 17Z', fill: '#B71C1C', op: 0.4 },
    { d: ellipse(16, 23, 3, 4.6), fill: '#FFFFFF', op: 0.5 },
    { d: 'M24 16C24 11.5 25 8.5 27.2 6', stroke: '#6D4C33', sw: 2.8 },
    { d: 'M26.5 9C29.5 4 35.5 4 38.5 6C35.5 11 30.5 12 26.5 9Z', fill: '#43A047', stroke: LEAF_DARK, sw: 1.2 },
    { d: 'M21.6 40.6Q24 38.8 26.4 40.6', stroke: '#8E1E1A', sw: 1.3 },
  ],
  // Buah naga magenta (#E91E63) dengan sirip/sisik hijau khas
  buah_naga: [
    { d: 'M14.5 20C9 17 7 13 7 9.5C11 10.5 15 13.5 17.5 18Z', fill: '#7CB342', stroke: '#33691E', sw: 1.1 },
    { d: 'M33.5 20C39 17 41 13 41 9.5C37 10.5 33 13.5 30.5 18Z', fill: '#7CB342', stroke: '#33691E', sw: 1.1 },
    { d: 'M13 31.5C8 31.5 5 29.5 3.6 26.5C7.6 25.5 11.6 26.4 15 28.5Z', fill: '#7CB342', stroke: '#33691E', sw: 1.1 },
    { d: 'M35 31.5C40 31.5 43 29.5 44.4 26.5C40.4 25.5 36.4 26.4 33 28.5Z', fill: '#7CB342', stroke: '#33691E', sw: 1.1 },
    { d: 'M24 13C22.8 9 22.8 5.5 24 2.5C25.4 5.5 25.4 9 24 13Z', fill: '#7CB342', stroke: '#33691E', sw: 1.1 },
    { d: ellipse(24, 27, 12, 15), fill: '#E91E63', stroke: OUT, sw: 2.2 },
    { d: 'M18 24C15.8 21.4 15 19.2 15 16.8C18 17.8 20.2 20.2 21.2 23Z', fill: '#8BC34A', stroke: '#33691E', sw: 0.9 },
    { d: 'M30 24C32.2 21.4 33 19.2 33 16.8C30 17.8 27.8 20.2 26.8 23Z', fill: '#8BC34A', stroke: '#33691E', sw: 0.9 },
    { d: 'M20.5 35C18.5 33 17.6 30.8 17.6 28.4C20.6 29.4 22.6 31.4 23.2 33.8Z', fill: '#8BC34A', stroke: '#33691E', sw: 0.9 },
    { d: 'M27.5 35C29.5 33 30.4 30.8 30.4 28.4C27.4 29.4 25.4 31.4 24.8 33.8Z', fill: '#8BC34A', stroke: '#33691E', sw: 0.9 },
    { d: 'M24 21C23 18.6 23 16.2 24 13.8C25 16.2 25 18.6 24 21Z', fill: '#8BC34A', stroke: '#33691E', sw: 0.9 },
    { d: ellipse(19, 24, 2.4, 3.4), fill: '#FFFFFF', op: 0.35 },
  ],
  // Mangga lonjong melengkung kuning-oranye dengan semburat merah-hijau
  mangga: [
    { d: 'M13 31C9 20 18 10 29 12C40 14 42.5 29 34 37C27 44 16 41.5 13 31Z', fill: '#FFB300', stroke: OUT, sw: 2.2 },
    { d: 'M31 15C38 18 40.5 28 35 35C33.2 29.5 31.5 22 31 15Z', fill: '#FF5722', op: 0.5 },
    { d: 'M14.5 33C13 27 15 22 19 19C17 25 17.2 31 20.4 37.4C17.5 37 15.6 35.4 14.5 33Z', fill: '#8BC34A', op: 0.6 },
    { d: ellipse(20.5, 20.5, 3.2, 2), fill: '#FFFFFF', op: 0.5 },
    { d: 'M28 12.2C28 9 29.2 7 31 6', stroke: '#6D4C33', sw: 2.6 },
    { d: 'M30 8C34 3 40 3 44 5C40 10 35 11 30 8Z', fill: LEAF, stroke: LEAF_DARK, sw: 1.2 },
  ],
  // Kelapa cokelat tua berserabut dengan tiga "mata" — jelas beda dari apel/mangga
  kelapa: [
    { d: circle(24, 26.5, 16), fill: '#6B4423', stroke: '#3B2612', sw: 2.2 },
    { d: 'M11.5 20l4.2 2M9.8 27.2l4.4.4M12.6 34.6l3.8-1.6M36.5 20l-4.2 2M38.2 27.2l-4.4.4M35.4 34.6l-3.8-1.6M20 40l1-3.2M28 40l-1-3.2M18 13l2.2 3M30 13l-2.2 3M24 41.5v-3.4', stroke: '#9A6B3E', sw: 1.7 },
    { d: ellipse(24, 15.5, 7.5, 3.2), fill: '#8D6239' },
    { d: circle(20, 22.5, 2.7) + circle(28, 22.5, 2.7) + circle(24, 29, 2.7), fill: '#24150A' },
    { d: ellipse(16.5, 19, 2.6, 1.6), fill: '#FFFFFF', op: 0.3 },
  ],
  // v1.9 — Telur Segar: telur krem berbintik di atas sarang jerami kecil
  telur: [
    { d: 'M7 37C9 44 39 44 41 37C36 40.5 12 40.5 7 37Z', fill: '#E2B45C', stroke: '#8A5A22', sw: 1.8 },
    { d: 'M24 6C31.5 6 37 18 37 27C37 35.5 31 41 24 41C17 41 11 35.5 11 27C11 18 16.5 6 24 6Z', fill: '#FBEBD0', stroke: OUT, sw: 2.2 },
    { d: dots([[28, 17], [31, 25], [26.5, 31], [19, 33.5], [30, 33]], 1.1), fill: '#D8B58A' },
    { d: ellipse(19, 16.5, 3.2, 5), fill: '#FFFFFF', op: 0.75 },
    { d: 'M10 39.5l3-2.2M16 41.2l2.2-2.6M32 41.2l-2.2-2.6M38 39.5l-3-2.2', stroke: '#B8862F', sw: 1.4 },
  ],
};

/** Ikon komoditas untuk UI React — dipakai di SELURUH aplikasi (re-export lewat ui/CropIcon) */
export const CropIcon = ({ crop, size = 32, title }: { crop: ProduceId; size?: number; title?: string }) => {
  const shapes = CROP_ICON_SHAPES[crop];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} data-crop-icon={crop}>
      {title && <title>{title}</title>}
      {shapes.map((s, i) => (
        <path
          key={i}
          d={s.d}
          fill={s.fill ?? 'none'}
          stroke={s.stroke}
          strokeWidth={s.stroke ? (s.sw ?? 2) : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={s.op}
        />
      ))}
    </svg>
  );
};

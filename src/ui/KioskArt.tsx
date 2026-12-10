import { memo, type ReactNode } from 'react';
import { CROP_ICON_SHAPES } from '../data/cropIcons';
import type { BuildingTier, ProduceId } from '../types/game';

// ============================================================================
// Ilustrasi Mode Etalase Kios (SVG statis ringan, tanpa gambar eksternal)
//  • v1.21 Kantong Plastik belanja semi-transparan berlipat + 2 gagang (T1 plastik pasar bening · T2 plastik hijau
//    berlabel SEGAR · T3 kantong premium krem berpita, emas untuk VIP) — isi tampil DI BALIK lapisan plastik
//  • v1.21 Keranjang anyaman berisi tumpukan hasil panen yang mengikuti stok (kosong · dasar · penuh · menggunung)
//  • latar jalan & bangunan per Tier · lentera · papan tanda · timbangan · tanaman mini
// ============================================================================

/** ikon komoditas sebagai <g> SVG (bentuk sama persis dengan <CropIcon>) — dipakai di dalam SVG kantong */
export const SvgCrop = ({ id, x, y, size, rot = 0 }: { id: ProduceId; x: number; y: number; size: number; rot?: number }) => (
  <g transform={`translate(${x - size / 2} ${y - size / 2}) rotate(${rot} ${size / 2} ${size / 2}) scale(${size / 48})`} data-bag-crop={id}>
    {CROP_ICON_SHAPES[id].map((sh, i) => (
      <path key={i} d={sh.d} fill={sh.fill ?? 'none'} stroke={sh.stroke} strokeWidth={sh.stroke ? (sh.sw ?? 2) : undefined} strokeLinecap="round" strokeLinejoin="round" opacity={sh.op} />
    ))}
  </g>
);

export type BagKind = 'bening' | 'segar' | 'premium';
export const bagKindOf = (tier: BuildingTier): BagKind => (tier === 3 ? 'premium' : tier === 2 ? 'segar' : 'bening');
interface BagPal {
  film: string;
  inner: string;
  edge: string;
  fold: string;
}
const BAG_PAL: Record<BagKind, BagPal> = {
  bening: { film: 'rgba(255,255,255,0.38)', inner: 'rgba(205,222,230,0.55)', edge: '#8FAAB8', fold: 'rgba(110,140,155,0.45)' },
  segar: { film: 'rgba(206,242,196,0.5)', inner: 'rgba(150,205,140,0.5)', edge: '#4E9E4E', fold: 'rgba(60,130,60,0.4)' },
  premium: { film: 'rgba(255,243,215,0.62)', inner: 'rgba(225,200,150,0.55)', edge: '#C9A227', fold: 'rgba(170,130,40,0.4)' },
};

/** 'open' = terbuka di meja · 'tied' = gagang diikat simpul · 'cinch' = animasi menarik & mengikat gagang */
export type BagState = 'open' | 'tied' | 'cinch';

/** lapisan BELAKANG kantong (dinding dalam + gagang) — viewBox 0 0 120 110 */
const BagBack = ({ kind, state }: { kind: BagKind; state: BagState }) => {
  const c = BAG_PAL[kind];
  return (
    <>
      {state !== 'tied' && (
        <g className="kc-sbag__open">
          <path className="kc-sbag__hdl kc-sbag__hdl--l" d="M22 43 C19 22 26 9 36 9 C46 9 51 22 48 43" stroke={c.edge} strokeWidth="3.4" fill="none" strokeLinecap="round" />
          <path className="kc-sbag__hdl kc-sbag__hdl--r" d="M72 43 C69 22 74 9 84 9 C94 9 101 22 98 43" stroke={c.edge} strokeWidth="3.4" fill="none" strokeLinecap="round" />
          <path d="M14 41 L106 41 L101 104 Q60 110 19 104 Z" fill={c.inner} />
          <path d="M14 41 Q60 33 106 41" stroke={c.edge} strokeWidth="1.6" fill="none" opacity="0.8" />
        </g>
      )}
      {state !== 'open' && (
        <g className="kc-sbag__tied">
          <path d="M20 46 C32 41 43 30 53 23 L67 23 C77 30 88 41 100 46 L99 104 Q60 110 21 104 Z" fill={c.inner} />
        </g>
      )}
    </>
  );
};

/** lapisan DEPAN kantong (plastik semi-transparan + lipatan + kilau + label/pita) */
const BagFront = ({ kind, state, vip }: { kind: BagKind; state: BagState; vip: boolean }) => {
  const c = BAG_PAL[kind];
  const ribbon = vip ? '#D4AF37' : '#C0392B';
  return (
    <>
      {state !== 'tied' && (
        <g className="kc-sbag__open">
          <path d="M14 41 Q60 49 106 41 L101 104 Q60 110 19 104 Z" fill={c.film} stroke={c.edge} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M14 41 Q60 49 106 41" stroke={c.edge} strokeWidth="2.4" fill="none" />
        </g>
      )}
      {state !== 'open' && (
        <g className="kc-sbag__tied">
          <path d="M20 46 C32 41 43 30 53 23 L67 23 C77 30 88 41 100 46 L99 104 Q60 110 21 104 Z" fill={c.film} stroke={c.edge} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M53 23 C44 5 31 7 39 19 Z" fill={c.film} stroke={c.edge} strokeWidth="1.8" strokeLinejoin="round" className="kc-sbag__ear kc-sbag__ear--l" />
          <path d="M67 23 C76 5 89 7 81 19 Z" fill={c.film} stroke={c.edge} strokeWidth="1.8" strokeLinejoin="round" className="kc-sbag__ear kc-sbag__ear--r" />
          <ellipse className="kc-sbag__knot" cx="60" cy="22" rx="8" ry="5.5" fill={c.inner} stroke={c.edge} strokeWidth="1.8" />
          <path d="M46 30 Q50 40 47 52 M74 30 Q70 40 73 52" stroke={c.fold} strokeWidth="1" fill="none" />
        </g>
      )}
      {/* lipatan alami, lipatan dasar & kilau cahaya tipis */}
      <path d="M31 50 Q28 76 31 103 M89 50 Q92 77 89 103" stroke={c.fold} strokeWidth="1.1" fill="none" />
      <path d="M21 97 Q60 104 99 97" stroke={c.fold} strokeWidth="1" fill="none" />
      <path d="M25 55 Q22 74 25.5 93" stroke="#FFFFFF" strokeWidth="3.2" opacity="0.75" fill="none" strokeLinecap="round" />
      <path d="M95 60 Q97 70 95.5 80" stroke="#FFFFFF" strokeWidth="1.8" opacity="0.55" fill="none" strokeLinecap="round" />
      {kind === 'segar' && (
        <g data-bag-label="SEGAR">
          <rect x="42" y="76" width="36" height="14" rx="3" fill="#3E9E46" opacity="0.92" />
          <text x="60" y="86.5" textAnchor="middle" fontSize="9" fontWeight="900" fill="#F4FFE8" fontFamily="system-ui, sans-serif">
            SEGAR
          </text>
        </g>
      )}
      {kind === 'premium' && (
        <g data-bag-ribbon={vip ? 'gold' : 'red'}>
          <rect x="19.5" y="78" width="81" height="6" fill={ribbon} opacity="0.9" />
          {state !== 'open' && (
            <g className="kc-sbag__bow">
              <path d="M60 26 Q46 14 44 25 Q47 31 60 28 Z M60 26 Q74 14 76 25 Q73 31 60 28 Z" fill={ribbon} />
              <circle cx="60" cy="27" r="3.2" fill={ribbon} />
            </g>
          )}
        </g>
      )}
    </>
  );
};

/** posisi isi kantong (satuan viewBox, dari dasar ke atas, maks. 9 tampil) */
export const bagSlots = (n: number, size: number): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  const perRow = 3;
  for (let i = 0; i < Math.min(n, 9); i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const inRow = Math.min(perRow, n - row * perRow);
    const x = 60 + (col - (inRow - 1) / 2) * size * 0.92 + (row % 2 === 1 ? 4 : 0);
    const y = 100 - size * 0.5 - row * size * 0.62;
    out.push([x, y]);
  }
  return out;
};

/**
 * Kantong plastik belanja (HTML pembungkus: dinding belakang → isi → plastik depan), viewBox 120×110.
 * `children` = isi berupa elemen HTML (dipakai di meja agar tiap item bisa beranimasi melesat masuk).
 */
export const ShoppingBag = memo(
  ({ tier, vip = false, state = 'open', children }: { tier: BuildingTier; vip?: boolean; state?: BagState; children?: ReactNode }) => {
    const kind = bagKindOf(tier);
    return (
      <span className={`kc-sbag kc-sbag--${kind} is-${state}`} data-bag={kind} data-bag-state={state}>
        <svg className="kc-sbag__layer" viewBox="0 0 120 110" aria-hidden="true">
          <BagBack kind={kind} state={state} />
        </svg>
        <span className="kc-sbag__items">{children}</span>
        <svg className="kc-sbag__layer kc-sbag__layer--front" viewBox="0 0 120 110" aria-hidden="true">
          <BagFront kind={kind} state={state} vip={vip} />
        </svg>
      </span>
    );
  },
);
ShoppingBag.displayName = 'ShoppingBag';

/** kantong terikat berisi belanjaan sebagai <g> SVG murni (dipegang pelanggan di sprite) */
export const SvgTiedBag = ({ tier, vip, items }: { tier: BuildingTier; vip: boolean; items: ProduceId[] }) => {
  const kind = bagKindOf(tier);
  const slots = bagSlots(items.length, 26);
  return (
    <g data-bag={kind} data-bag-state="tied">
      <BagBack kind={kind} state="tied" />
      {items.slice(0, 9).map((id, i) => (
        <SvgCrop key={i} id={id} x={slots[i][0]} y={slots[i][1]} size={26} rot={((i * 37) % 24) - 12} />
      ))}
      <BagFront kind={kind} state="tied" vip={vip} />
    </g>
  );
};

/** tumpukan kantong plastik terlipat (tombol "Kantong Plastik") */
export const BagStack = ({ tier }: { tier: BuildingTier }) => {
  const c = BAG_PAL[bagKindOf(tier)];
  return (
    <svg viewBox="0 0 40 30" width="36" height="27" aria-hidden="true" className="kc-bagstack">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${i * 2} ${16 - i * 6})`}>
          <path d="M4 4 L32 4 L30 14 L6 14 Z" fill={c.film.replace(/[\d.]+\)$/, '0.95)')} stroke={c.edge} strokeWidth="1.6" />
          <path d="M9 4 Q9 0 13 0 Q17 0 17 4 M23 4 Q23 0 27 0 Q31 0 31 4" stroke={c.edge} strokeWidth="1.3" fill="none" />
          <path d="M8 6 L7.4 12" stroke="#FFFFFF" strokeWidth="1.2" opacity="0.8" />
        </g>
      ))}
    </svg>
  );
};

// ----------------------------------------------------------------------------
// v1.22 — Latar seberang meja SERAGAM di semua Tier: tepi kebun tempat kios berdiri di peta
// (jalan tanah, pagar kayu kebun, perbukitan hijau, semak, pepohonan rindang & 2 pohon kelapa).
// Yang berubah saat upgrade hanya bangunan & perlengkapan kiosnya. Langit, matahari/bulan, bintang,
// awan, angin, hujan & kilat diatur lewat atribut data-phase / data-weather (CSS, tanpa setState per frame).
// ----------------------------------------------------------------------------
const TREES: Array<[number, number, number, string]> = [
  [36, 98, 26, '#4FA65A'],
  [112, 90, 32, '#3E8E4A'],
  [196, 102, 22, '#4FA65A'],
  [268, 94, 28, '#3E8E4A'],
  [356, 100, 24, '#4FA65A'],
  [430, 90, 31, '#3E8E4A'],
  [520, 100, 23, '#4FA65A'],
  [600, 92, 29, '#3E8E4A'],
];

/**
 * v1.27 — lanskap dibagi dua lapis agar warga yang melintas berjalan DI BELAKANG pagar kebun:
 *  belakang = bukit, pohon, jalan tanah desa di balik pagar · `children` (warga melintas) ·
 *  depan = semak, pagar kayu, jalan tanah depan kios (menutupi pinggang–kaki warga). Satu rona sore/malam untuk semua.
 */
export const CounterScenery = memo(({ tier, phase, weather, sunX, sunY, children }: { tier: BuildingTier; phase: string; weather: string; sunX: number; sunY: number; children?: ReactNode }) => (
  <div className="kc-scene" data-scenery="kebun" data-scenery-tier={tier} data-phase={phase} data-weather={weather} aria-hidden="true">
    <span className="kc-sky kc-sky--pagi" />
    <span className="kc-sky kc-sky--siang" />
    <span className="kc-sky kc-sky--sore" />
    <span className="kc-sky kc-sky--malam" />
    <span className="kc-sky kc-sky--mendung" />
    <span className="kc-sky kc-sky--hujan" />
    <span className="kc-stars" />
    <span className="kc-moon" />
    <span className="kc-sun" style={{ left: `${sunX}%`, top: `${sunY}%` }} />
    <span className="kc-clouds">
      <i className="kc-cloud kc-cloud--1" />
      <i className="kc-cloud kc-cloud--2" />
      <i className="kc-cloud kc-cloud--3" />
      <i className="kc-cloud kc-cloud--4" />
    </span>
    <svg className="kc-land kc-land--back" viewBox="0 0 640 200" preserveAspectRatio="xMidYMax slice">
      {/* perbukitan */}
      <path d="M0 116 Q80 88 170 108 Q260 82 360 104 Q450 80 540 100 Q600 90 640 98 L640 200 L0 200 Z" fill="#A9D488" />
      <path d="M0 132 Q120 110 250 126 Q380 108 500 124 Q580 116 640 122 L640 200 L0 200 Z" fill="#8CC56B" />
      {/* pohon kelapa di kedua sisi (tepi kebun tropis) */}
      {[
        [8, 1],
        [628, -1],
      ].map(([x, d]) => (
        <g key={x} className="kc-tree kc-tree--palm">
          <path d={`M${x} 140 Q${x + d * 6} 100 ${x + d * 14} 58`} stroke="#8B5A2B" strokeWidth="5" fill="none" strokeLinecap="round" />
          <g className="kc-tree__crown">
            {[-60, -25, 10, 40, 75].map((a) => (
              <path key={a} d={`M${x + d * 14} 58 q${Math.cos((a * Math.PI) / 180) * 26 * d} ${Math.sin((a * Math.PI) / 180) * 14 - 6} ${Math.cos((a * Math.PI) / 180) * 40 * d} ${Math.sin((a * Math.PI) / 180) * 20 + 8}`} stroke="#3E8E4A" strokeWidth="6" fill="none" strokeLinecap="round" />
            ))}
          </g>
        </g>
      ))}
      {TREES.map(([x, y, r, c], i) => (
        <g key={i} className="kc-tree">
          <rect x={x - 3} y={y} width="6" height="32" fill="#7A4A22" />
          <g className="kc-tree__crown">
            <circle cx={x} cy={y - 4} r={r} fill={c} />
            <circle cx={x + r * 0.45} cy={y + 2} r={r * 0.6} fill={c} />
            <circle cx={x - r * 0.35} cy={y - r * 0.45} r={r * 0.55} fill="#6CC070" opacity="0.7" />
          </g>
        </g>
      ))}
      {/* v1.27 — jalan tanah desa di balik pagar: lintasan warga yang sekadar lewat */}
      <path d="M0 119.5 Q160 116 320 118 Q480 120 640 116.5 L640 140 L0 140 Z" fill="#D7B582" data-road="belakang" />
      <path d="M0 119.5 Q160 116 320 118 Q480 120 640 116.5" stroke="#C2995F" strokeWidth="1.4" fill="none" />
    </svg>
    {children}
    <svg className="kc-land kc-land--front" viewBox="0 0 640 200" preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient id="kc-wet" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="0.5" stopColor="#E6F2FF" stopOpacity="0.75" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* tepi rumput di kaki pagar: menutup pinggang ke bawah warga yang lewat di jalan balik pagar */}
      <path d="M0 140.5 L640 140.5 L640 148 L0 152 Z" fill="#8CC56B" data-verge="1" />
      {/* semak */}
      {[22, 90, 150, 236, 310, 392, 470, 548, 612].map((x, i) => (
        <ellipse key={x} cx={x} cy={136 + (i % 2) * 2} rx={18 + (i % 3) * 4} ry="9" fill={i % 2 ? '#5DAE57' : '#6CBB5F'} />
      ))}
      {/* pagar kayu kebun */}
      <rect x="0" y="128" width="640" height="3.5" fill="#B98A50" />
      <rect x="0" y="138" width="640" height="3.5" fill="#A9793F" />
      {Array.from({ length: 16 }, (_, i) => (
        <rect key={i} x={i * 42 + 6} y="122" width="5" height="26" rx="1" fill="#A9793F" />
      ))}
      {/* jalan tanah depan kios + kilau basah & genangan saat hujan */}
      <path d="M0 150 L640 146 L640 200 L0 200 Z" fill="#D9B07A" />
      <path d="M0 166 Q320 156 640 164 M0 184 Q320 176 640 182" stroke="#C69A62" strokeWidth="3" fill="none" />
      <g className="kc-wet">
        <path d="M0 158 Q320 150 640 156 L640 162 Q320 156 0 164 Z" fill="url(#kc-wet)" />
        <ellipse cx="140" cy="176" rx="38" ry="5" fill="#9DB6CC" opacity="0.7" />
        <ellipse cx="470" cy="172" rx="46" ry="5.5" fill="#9DB6CC" opacity="0.7" />
      </g>
    </svg>
    <span className="kc-scene__tint" />
  </div>
));
CounterScenery.displayName = 'CounterScenery';

/** bohlam gantung sederhana (Tier 1 — Kios Kayu) */
export const Bulb = () => (
  <svg viewBox="0 0 20 30" width="14" height="22" aria-hidden="true" className="kc-bulb">
    <line x1="10" y1="0" x2="10" y2="9" stroke="#5C3A1C" strokeWidth="1.2" />
    <rect x="7" y="8" width="6" height="4" rx="1" fill="#6B6B6B" />
    <ellipse cx="10" cy="18" rx="6" ry="7" fill="#FFF3C4" stroke="#E0B84A" strokeWidth="0.8" className="kc-bulb__glass" />
  </svg>
);

/** payung warga (warna panel = payung 3D di kebun: merah · kuning · hijau tosca · jingga · ungu · biru muda) */
const UMBRELLA_PANELS = ['#E63946', '#FFD93D', '#2A9D8F', '#F4A261', '#8338EC', '#4ECDC4'];
export const SvgUmbrella = ({ hand }: { hand: 'l' | 'r' }) => {
  const hx = hand === 'l' ? 36.5 : 63.5;
  // payung disandarkan miring di atas bahu (tetap terlihat walau kepala dekat tiket menggantung)
  const tilt = hand === 'l' ? -30 : 30;
  const ax = hand === 'l' ? 42 : 58;
  const rim = 21;
  const w = 76 / 6;
  return (
    <g className="ks-umbrella" data-umbrella="1">
      <path d={`M${hx} 80 L${ax} 4`} stroke="#5C3A1C" strokeWidth="1.8" />
      <path d={`M${hx} 80 q0 5 ${hand === 'l' ? 3 : -3} 5`} stroke="#5C3A1C" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <g transform={`rotate(${tilt} 50 ${rim})`}>
        {UMBRELLA_PANELS.map((c, i) => {
          const x0 = 12 + i * w;
          return <path key={c} d={`M50 3 L${x0} ${rim} Q${x0 + w / 2} ${rim - 4} ${x0 + w} ${rim} Z`} fill={c} stroke="rgba(0,0,0,0.15)" strokeWidth="0.5" />;
        })}
        <circle cx="50" cy="2.5" r="1.6" fill="#5C3A1C" />
      </g>
    </g>
  );
};

/** lentera gantung hangat (Tier 3) */
export const Lantern = () => (
  <svg viewBox="0 0 20 34" width="16" height="27" aria-hidden="true" className="kc-lantern">
    <line x1="10" y1="0" x2="10" y2="6" stroke="#5A2617" strokeWidth="1.2" />
    <rect x="5" y="5" width="10" height="3" rx="1" fill="#D4AF37" />
    <ellipse cx="10" cy="18" rx="8" ry="10" fill="#E63946" />
    <ellipse cx="10" cy="18" rx="4" ry="8" fill="#FF8A5B" opacity="0.7" />
    <rect x="5" y="27" width="10" height="3" rx="1" fill="#D4AF37" />
  </svg>
);

// ----------------------------------------------------------------------------
// v1.21 — Keranjang anyaman di atas meja: tumpukan hasil panen mengikuti stok AKTUAL
//   stok 0 = keranjang kosong (anyaman dalam terlihat) & redup · 1–3 = lapisan dasar · 4–8 = penuh rata bibir
//   · ≥ 9 = melimpah menggunung di atas bibir keranjang
// ----------------------------------------------------------------------------
export type PileLevel = 'empty' | 'base' | 'full' | 'heap';
export const pileLevel = (stock: number): PileLevel => (stock <= 0 ? 'empty' : stock <= 3 ? 'base' : stock <= 8 ? 'full' : 'heap');

const FULL: Array<[number, number]> = [
  [-1.08, -0.28],
  [-0.36, -0.36],
  [0.36, -0.36],
  [1.08, -0.28],
  [-0.74, 0.06],
  [0, 0.1],
  [0.74, 0.06],
];
const HEAP: Array<[number, number]> = [
  ...FULL,
  [-0.76, -0.74],
  [0, -0.82],
  [0.76, -0.74],
  [-0.38, -1.18],
  [0.38, -1.18],
  [0, -1.56],
];
/** posisi tumpukan (satuan = ukuran ikon; y relatif terhadap garis mulut keranjang, + = ke bawah) */
export const pilePositions = (stock: number): Array<[number, number]> => {
  const lv = pileLevel(stock);
  if (lv === 'empty') return [];
  if (lv === 'base') return stock === 1 ? [[0, 0.16]] : stock === 2 ? [[-0.46, 0.16], [0.46, 0.18]] : [[-0.82, 0.18], [0, 0.12], [0.82, 0.18]];
  return lv === 'full' ? FULL : HEAP;
};

const BASKET: Record<BuildingTier, { body: string; weave: string; rim: string; inner: string; trim?: string }> = {
  1: { body: '#D9B26F', weave: '#B98A47', rim: '#8B5A2B', inner: '#6E4A22' },
  2: { body: '#C08A52', weave: '#9C6A38', rim: '#6B4423', inner: '#4E3018' },
  3: { body: '#8A3E22', weave: '#5A2617', rim: '#4A1C10', inner: '#2E120A', trim: '#D4AF37' },
};

export const ProduceBasket = memo(({ id, stock, tier, size }: { id: ProduceId; stock: number; tier: BuildingTier; size: number }) => {
  const pos = pilePositions(stock);
  const lv = pileLevel(stock);
  const c = BASKET[tier];
  // urutan gambar: belakang/atas dulu → depan/bawah terakhir (menumpuk alami)
  const order = pos.map((p, i) => ({ p, i })).sort((a, b) => a.p[1] - b.p[1]);
  return (
    <span className={`kc-basket kc-basket--t${tier}`} data-pile={pos.length} data-level={lv} data-basket-fill={c.body}>
      <svg className="kc-basket__back" viewBox="0 0 100 64" preserveAspectRatio="none" aria-hidden="true">
        <ellipse cx="50" cy="16" rx="47" ry="14" fill={c.inner} />
        <path d="M8 13 Q50 27 92 13 M16 8 Q50 19 84 8 M28 4.5 Q50 11 72 4.5" stroke={c.weave} strokeWidth="1.5" fill="none" opacity="0.75" />
        <path d="M27 3 L29 28 M50 2 L50 30 M73 3 L71 28" stroke={c.weave} strokeWidth="1.3" opacity="0.6" />
        <ellipse cx="50" cy="16" rx="47" ry="14" fill="none" stroke={c.rim} strokeWidth="3.5" />
      </svg>
      {pos.length > 0 && (
        <span className="kc-basket__pile" aria-hidden="true">
          {order.map(({ p: [x, y], i }) => (
            <span
              key={i}
              className="kc-basket__fruit"
              style={{ transform: `translate(${(x * size - size / 2).toFixed(1)}px, ${(y * size - size / 2).toFixed(1)}px) rotate(${((i * 37) % 26) - 13}deg)` }}
            >
              <CropGlyph id={id} size={size} />
            </span>
          ))}
        </span>
      )}
      <svg className="kc-basket__front" viewBox="0 0 100 64" preserveAspectRatio="none" aria-hidden="true">
        <path d="M3 16 Q50 44 97 16 C96 38 92 54 85 62 L15 62 C8 54 4 38 3 16 Z" fill={c.body} />
        <path d="M5 30 Q50 52 95 30 M8.5 42 Q50 59 91.5 42 M12.5 53 Q50 64 87.5 53" stroke={c.weave} strokeWidth="2.6" fill="none" />
        <path d="M20 26 Q19 44 22 61 M35 29 Q34 46 36 62 M50 30 L50 62 M65 29 Q66 46 64 62 M80 26 Q81 44 78 61" stroke={c.weave} strokeWidth="1.3" fill="none" opacity="0.7" />
        <path d="M3 16 Q50 44 97 16" stroke={c.rim} strokeWidth="5" fill="none" strokeLinecap="round" />
        {c.trim && <path d="M3 16 Q50 44 97 16 M15 62 L85 62" stroke={c.trim} strokeWidth="1.8" fill="none" />}
        <path d="M15 62 L85 62" stroke={c.rim} strokeWidth="2.4" />
      </svg>
    </span>
  );
});
ProduceBasket.displayName = 'ProduceBasket';

/** ikon komoditas HTML (svg ringan) untuk tumpukan keranjang */
const CropGlyph = ({ id, size }: { id: ProduceId; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    {CROP_ICON_SHAPES[id].map((sh, i) => (
      <path key={i} d={sh.d} fill={sh.fill ?? 'none'} stroke={sh.stroke} strokeWidth={sh.stroke ? (sh.sw ?? 2) : undefined} strokeLinecap="round" strokeLinejoin="round" opacity={sh.op} />
    ))}
  </svg>
);

/** papan tanda gantung di tiang kanan — naik kelas mengikuti Tier Kios */
export const HangingSign = ({ tier, farmName, bonus }: { tier: BuildingTier; farmName: string; bonus: number }) => (
  <div className={`kc-signboard kc-signboard--t${tier}`} data-signboard={tier} aria-label="Papan tanda kios">
    <span className="kc-signboard__ropes" aria-hidden="true" />
    {tier === 3 ? (
      <>
        <b className="kc-signboard__name">{farmName}</b>
        <span className="kc-signboard__sub">Buah & Sayur Segar</span>
        <span className="kc-signboard__badge">+{bonus}% Harga Jual</span>
      </>
    ) : (
      <b className="kc-signboard__name">Buah & Sayur Segar!</b>
    )}
  </div>
);

/** timbangan kuningan (aksen meja Tier 2) */
export const BrassScale = () => (
  <svg className="kc-scale" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
    <path d="M15 4 v20 M7 26 h16" stroke="#9A6B12" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M5 10 h20" stroke="#C8962A" strokeWidth="2" strokeLinecap="round" />
    <path d="M2 17 l3 -7 l3 7 z M22 17 l3 -7 l3 7 z" fill="#E9B949" stroke="#9A6B12" strokeWidth="1" />
    <circle cx="15" cy="4" r="2" fill="#E9B949" />
  </svg>
);

/** tanaman tropis mini dalam pot (aksen Tier 3) */
export const MiniPlant = () => (
  <svg className="kc-plant" width="30" height="34" viewBox="0 0 30 34" aria-hidden="true">
    <path d="M15 22 C6 18 2 10 4 4 C10 8 14 14 15 22 Z" fill="#2E7D4F" />
    <path d="M15 22 C24 18 28 9 26 3 C20 8 16 14 15 22 Z" fill="#3FA266" />
    <path d="M15 22 C13 14 14 7 17 1 C19 8 18 15 15 22 Z" fill="#4FB676" />
    <path d="M8 22 L22 22 L20 33 L10 33 Z" fill="#B5543C" stroke="#D4AF37" strokeWidth="1.2" />
  </svg>
);

/**
 * v1.25 — pengendara motor yang melintas pelan di jalan desa di belakang antrean (latar Mode Etalase).
 * viewBox 0 0 120 100 · garis "pinggang" (bibir meja) y≈78 → roda tersembunyi di balik meja.
 */
export const SvgScooterRider = ({ body, helmet, shirt, skin, dir }: { body: string; helmet: string; shirt: string; skin: string; dir: 'l2r' | 'r2l' }) => (
  <svg viewBox="0 0 120 100" className="kc-moto" aria-hidden="true" style={{ transform: dir === 'r2l' ? 'scaleX(-1)' : undefined }}>
    <g className="kc-moto__ride">
      {/* roda & bodi skuter */}
      <circle cx="28" cy="86" r="11" fill="#2B2B2B" />
      <circle cx="28" cy="86" r="4.5" fill="#BFC3C7" />
      <circle cx="94" cy="86" r="11" fill="#2B2B2B" />
      <circle cx="94" cy="86" r="4.5" fill="#BFC3C7" />
      <path d="M14 80 Q16 64 34 62 L70 62 Q78 62 80 72 L84 80 Z" fill={body} />
      <path d="M78 76 L90 46 Q93 40 98 42 L101 44 L92 78 Z" fill={body} />
      <rect x="34" y="56" width="34" height="7" rx="3" fill="#2B2B2B" />
      <path d="M95 40 L104 36" stroke="#333" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="100" y="44" width="7" height="6" rx="2" fill="#FFF3B0" />
      {/* pengendara berhelm */}
      <path d="M44 58 L58 58 L74 70 L70 74 L54 66 L44 66 Z" fill="#264653" />
      <path d="M40 58 Q38 36 52 30 L62 30 Q70 36 68 58 Z" fill={shirt} />
      <path d="M62 36 Q78 40 96 40" stroke={shirt} strokeWidth="7" fill="none" strokeLinecap="round" />
      <circle cx="96" cy="40" r="3.6" fill={skin} />
      <circle cx="56" cy="22" r="9" fill={skin} />
      <path d="M45 22 Q45 8 57 8 Q69 8 68 22 Z" fill={helmet} />
      <rect x="61" y="15" width="8" height="6" rx="2" fill="#1E1E1E" />
    </g>
  </svg>
);

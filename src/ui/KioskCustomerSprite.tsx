import { memo } from 'react';
import { resolveLook } from '../data/npcProfiles';
import type { BuildingTier, NpcLook, ProduceId } from '../types/game';
import { SvgTiedBag, SvgUmbrella } from './KioskArt';

// ============================================================================
// v1.21 — Pelanggan etalase: proporsi MANUSIA DEWASA bergaya kartun (bukan chibi), setengah badan.
//  • kepala oval dewasa + rahang, leher, bahu ±1,7× lebar kepala, torso penuh sampai garis meja,
//    lengan baju + lengan bawah + tangan; #1 menunjuk ringan ke keranjang yang dipesan
//  • warna & aksesori dari `look` yang SAMA dengan model 3D (resolveLook): baju, sabuk celana, kulit, rambut,
//    kerudung (juntai di dada), peci, topi cap, caping, topi koki + celemek (VIP), topi pantai + kemeja bunga
//    + kacamata + kamera (VIP), rambut pendek (laki-laki) · kuncir kuda / sebahu / cepol (perempuan)
// viewBox 0 -4 100 130 · garis pinggang y≈113 (tersembunyi di balik meja) · animasi murni CSS.
// ============================================================================

export type SpriteMood = 'idle' | 'happy' | 'sad';

/** rasio lebar/tinggi sprite & titik-titik penting (satuan viewBox) */
export const SPRITE_VB = { x: 0, y: -4, w: 100, h: 130, headTop: 19.5, waist: 113 } as const;
export const SPRITE_RATIO = SPRITE_VB.w / SPRITE_VB.h;
/** puncak topi/rambut per jenis (untuk posisi bulatan nomor antrean) */
export const hatTopOf = (look: NpcLook): number => {
  const l = resolveLook(look);
  switch (l.hat) {
    case 'chef':
      return -1;
    case 'straw':
      return 8;
    case 'sunhat':
      return 13;
    case 'cap':
    case 'peci':
    case 'scarf':
      return 17;
    default:
      return l.hairStyle === 'bun' ? 12 : 19;
  }
};

const EYE = '#1E1E1E';
const CHEEK = '#FF9AA2';
const MOUTH = '#8B3A3A';
const LINE = 'rgba(0,0,0,0.16)';

type L = ReturnType<typeof resolveLook>;

const Hat = ({ look }: { look: L }) => {
  const female = look.gender === 'female';
  switch (look.hat) {
    case 'cap':
      return (
        <g className="ks-hat" data-hat="cap">
          <path d="M35.5 34 C35.5 22 41.5 17.5 50 17.5 C58.5 17.5 64.5 22 64.5 34 Q50 29 35.5 34 Z" fill={look.hatColor} />
          <path d="M34 34 Q50 28.5 66 34 Q66 37.5 50 37.2 Q34 37.5 34 34 Z" fill={look.hatColor} stroke={LINE} strokeWidth="0.8" />
          <path d="M50 18 L50 30" stroke={LINE} strokeWidth="0.7" />
          <circle cx="50" cy="18.4" r="1.3" fill={look.hatColor} stroke={LINE} strokeWidth="0.5" />
        </g>
      );
    case 'peci':
      return (
        <g className="ks-hat" data-hat="peci">
          <path d="M37 33.5 L38 21 Q50 17 62 21 L63 33.5 Q50 31 37 33.5 Z" fill={look.hatColor} />
          <path d="M38 21 Q50 17 62 21 Q50 24 38 21 Z" fill="#3A3A3A" />
          <path d="M37.4 30.5 Q50 28 62.6 30.5" stroke="#444" strokeWidth="0.7" fill="none" />
        </g>
      );
    case 'straw':
      return (
        <g className="ks-hat" data-hat="straw">
          <path d="M21 33 L50 8 L79 33 Q50 38.5 21 33 Z" fill="#E8C25A" stroke="#B98A2E" strokeWidth="1" />
          <path d="M35.5 20.5 Q50 24 64.5 20.5 M28 27 Q50 32 72 27" stroke="#C99A3A" strokeWidth="0.8" fill="none" />
        </g>
      );
    case 'chef':
      return (
        <g className="ks-hat" data-hat="chef">
          <rect x="37" y="17" width="26" height="12" rx="2" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <circle cx="41.5" cy="12" r="7" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <circle cx="50" cy="7.5" r="8.5" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <circle cx="58.5" cy="12" r="7" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <rect x="37" y="25.5" width="26" height="3.5" fill="#E5E5E5" />
        </g>
      );
    case 'sunhat':
      return (
        <g className="ks-hat" data-hat="sunhat">
          <ellipse cx="50" cy="29.5" rx="25" ry="5" fill={look.hatColor} stroke="#C59A45" strokeWidth="0.8" />
          <path d="M38.5 29.5 Q38.5 13 50 13 Q61.5 13 61.5 29.5 Z" fill={look.hatColor} stroke="#C59A45" strokeWidth="0.8" />
          <rect x="38.5" y="24" width="23" height="3.6" fill={female ? '#FF6B9A' : '#2B2D42'} />
          {female && <circle cx="59" cy="25" r="2.7" fill="#FFE066" />}
        </g>
      );
    default:
      return null;
  }
};

const Mouth = ({ mood }: { mood: SpriteMood }) =>
  mood === 'happy' ? (
    <path d="M45.5 49.5 Q50 55.5 54.5 49.5 Z" fill={MOUTH} />
  ) : mood === 'sad' ? (
    <path d="M46.5 52 Q50 49 53.5 52" stroke={MOUTH} strokeWidth="1.5" fill="none" strokeLinecap="round" />
  ) : (
    <path d="M46.3 50 Q50 52.8 53.7 50" stroke={MOUTH} strokeWidth="1.5" fill="none" strokeLinecap="round" />
  );

/** rambut di BELAKANG wajah (kuncir, rambut sebahu, cepol) */
const HairBack = ({ look }: { look: L }) => {
  if (look.hat === 'scarf' || look.hat === 'chef' || look.hat === 'peci' || look.gender === 'male') return null;
  if (look.hairStyle === 'bob')
    return <path d="M34 40 C33 26 40 20 50 20 C60 20 67 26 66 40 L66.5 55.5 Q62.5 58 59 54.5 L41 54.5 Q37.5 58 33.5 55.5 Z" fill={look.hair} data-hair="bob" />;
  if (look.hairStyle === 'bun') return <circle cx="50" cy="18.5" r="6.5" fill={look.hair} data-hair="bun" />;
  // kuncir kuda menjuntai di belakang bahu kanan
  return <path d="M58 27 C68 27 71 40 67.5 54 C66.5 58 63 59 62.5 55 C64 46 62.5 36 57 31 Z" fill={look.hair} data-hair="ponytail" />;
};

/** rambut di ATAS kepala (pendek rapi / poni) — tidak dipakai bila berkerudung */
const HairTop = ({ look }: { look: L }) => {
  if (look.hat === 'scarf') return null;
  if (look.gender === 'male')
    return (
      <path
        d="M36.4 39 C35 27 41 21.5 50 21.5 C59 21.5 65 27 63.6 39 C62.5 33 60 30 55 29.3 C51 30.5 45 30.5 41.5 29.6 C38.5 31 37 34 36.4 39 Z"
        fill={look.hair}
        data-hair="cap"
        data-hair-style="short"
      />
    );
  return (
    <path
      d="M36.5 39 C35.5 26 41.5 21 50 21 C58.5 21 64.5 26 63.5 39 C61 31.5 56.5 29 50.5 30.5 C46 28.5 40 31 36.5 39 Z"
      fill={look.hair}
      data-hair="cap"
      data-hair-style={look.hairStyle}
    />
  );
};

/** kerudung: menutup kepala, telinga & leher, menjuntai rapi di dada (digambar di atas baju) */
const Hijab = ({ look }: { look: L }) => (
  <g className="ks-hijab" data-hair="scarf" data-hijab="1">
    <path
      d="M50 18 C38 18 32.5 27 32.5 38.5 C32.5 47 35 53.5 38.5 58 C32.5 60.5 29.5 64 29 67.5 C35 74 42 77.5 50 78.5 C58 77.5 65 74 71 67.5 C70.5 64 67.5 60.5 61.5 58 C65 53.5 67.5 47 67.5 38.5 C67.5 27 62 18 50 18 Z"
      fill={look.hatColor}
    />
    <path d="M40 63 Q50 71 60 63 M43 70 Q50 75 57 70" stroke={LINE} strokeWidth="0.9" fill="none" />
    <path d="M38.5 30.5 Q50 24.5 61.5 30.5" stroke="rgba(0,0,0,0.12)" strokeWidth="2.2" fill="none" />
  </g>
);

const Face = ({ look, mood }: { look: L; mood: SpriteMood }) => {
  const scarf = look.hat === 'scarf';
  const female = look.gender === 'female';
  return (
    <g className="ks-head">
      <HairBack look={look} />
      {!scarf && (
        <>
          <ellipse cx="36.3" cy="41" rx="2.6" ry="4" fill={look.skin} />
          <ellipse cx="63.7" cy="41" rx="2.6" ry="4" fill={look.skin} />
        </>
      )}
      {scarf ? (
        <ellipse cx="50" cy="41.5" rx="11.6" ry="14.3" fill={look.skin} data-face="1" />
      ) : (
        <path d="M37 34 C37 23 63 23 63 34 L63 41 C63 50.5 57 57 50 57 C43 57 37 50.5 37 41 Z" fill={look.skin} data-face="1" />
      )}
      <HairTop look={look} />
      {/* alis: tebal (laki-laki) · melengkung tipis (perempuan) */}
      <path d={female ? 'M41.6 35.4 Q44.5 33.6 47.2 35' : 'M41.2 35.6 L47.4 34.8'} stroke={look.hair} strokeWidth={female ? 1 : 1.8} fill="none" strokeLinecap="round" />
      <path d={female ? 'M52.8 35 Q55.5 33.6 58.4 35.4' : 'M52.6 34.8 L58.8 35.6'} stroke={look.hair} strokeWidth={female ? 1 : 1.8} fill="none" strokeLinecap="round" />
      <ellipse cx="44.5" cy="40" rx="1.9" ry="2.4" fill={EYE} />
      <ellipse cx="55.5" cy="40" rx="1.9" ry="2.4" fill={EYE} />
      <circle cx="45.1" cy="39.2" r="0.65" fill="#FFFFFF" />
      <circle cx="56.1" cy="39.2" r="0.65" fill="#FFFFFF" />
      {female && <path d="M42.3 38.6 L41.2 37.6 M57.7 38.6 L58.8 37.6" stroke={EYE} strokeWidth="0.8" strokeLinecap="round" />}
      <path d="M50.3 42 Q52 45.6 49.6 46.4" stroke="rgba(0,0,0,0.2)" strokeWidth="1" fill="none" strokeLinecap="round" />
      <ellipse cx="41" cy="46" rx="2.6" ry="1.4" fill={CHEEK} opacity={female ? 0.6 : 0.3} />
      <ellipse cx="59" cy="46" rx="2.6" ry="1.4" fill={CHEEK} opacity={female ? 0.6 : 0.3} />
      <Mouth mood={mood} />
      {look.glasses && (
        <g data-acc="glasses">
          <rect x="40" y="37.3" width="9" height="5.4" rx="1.8" fill="#151515" />
          <rect x="51" y="37.3" width="9" height="5.4" rx="1.8" fill="#151515" />
          <rect x="48.5" y="38.6" width="3" height="1.2" fill="#151515" />
        </g>
      )}
      <Hat look={look} />
    </g>
  );
};

/** torso dewasa: leher, bahu lebar (±1,7× kepala), baju sampai garis meja + sabuk celana */
const Torso = ({ look }: { look: L }) => (
  <g className="ks-torso">
    <path d="M45 54 L45 63 Q50 65.5 55 63 L55 54 Z" fill={look.skin} />
    <path d="M45 56.5 Q50 60 55 56.5 L55 59.5 Q50 62.5 45 59.5 Z" fill="rgba(0,0,0,0.12)" />
    <path
      d="M30 71 C30 65.5 35 63 42 62 L45 61.5 Q50 65 55 61.5 L58 62 C65 63 70 65.5 70 71 L71.5 126 L28.5 126 Z"
      fill={look.shirt}
      stroke={LINE}
      strokeWidth="0.8"
      data-part="shirt"
    />
    <path d="M28.8 112 L71.2 112 L71.5 126 L28.5 126 Z" fill={look.pants} data-part="pants-band" />
    {look.outfit === 'apron' ? (
      <g data-acc="apron">
        <path d="M38 77 L62 77 L63.5 112 L36.5 112 Z" fill="#F7F7F7" stroke="#DCDCDC" strokeWidth="0.6" />
        <path d="M38 77 L45 63 M62 77 L55 63" stroke="#DCDCDC" strokeWidth="1.4" />
        <rect x="36.8" y="96" width="26.4" height="2.2" fill="#DCDCDC" />
        <path d="M43.5 62 Q50 69.5 56.5 62 L54 68 Q50 70.5 46 68 Z" fill="#E63946" />
        <circle cx="42" cy="82" r="1" fill="#9AA0A6" />
        <circle cx="58" cy="82" r="1" fill="#9AA0A6" />
        <circle cx="42" cy="89" r="1" fill="#9AA0A6" />
        <circle cx="58" cy="89" r="1" fill="#9AA0A6" />
      </g>
    ) : look.outfit === 'flowers' ? (
      <g data-acc="flowers">
        <circle cx="37" cy="76" r="2.1" fill="#FFFFFF" />
        <circle cx="62" cy="80" r="2.1" fill="#FFE066" />
        <circle cx="44" cy="92" r="2.1" fill="#FFFFFF" />
        <circle cx="64" cy="98" r="1.9" fill="#FFFFFF" />
        <circle cx="35" cy="102" r="1.9" fill="#FFE066" />
        <circle cx="53" cy="106" r="1.9" fill="#FFFFFF" />
        <path d="M45 63 L56 81" stroke="#3E2723" strokeWidth="1" />
        <rect x="52" y="79" width="11" height="8" rx="1.5" fill="#6B4423" data-acc="camera" />
        <circle cx="57.5" cy="83" r="2.3" fill="#2B2B2B" />
      </g>
    ) : look.hat === 'scarf' ? null : (
      <>
        <path d="M45 62 L50 68.5 L55 62" stroke={LINE} strokeWidth="1" fill="none" />
        <rect x="55.5" y="80" width="8" height="6.5" rx="1" fill="#FFFFFF" opacity="0.92" data-acc="pocket" />
      </>
    )}
  </g>
);

/** lengan santai: lengan baju pendek → lengan bawah → tangan bertumpu di dekat meja */
const Arm = ({ look, side }: { look: L; side: 'l' | 'r' }) => {
  const m = side === 'l' ? (x: number) => x : (x: number) => 100 - x;
  return (
    <g className={`ks-arm ks-arm--${side}`}>
      <path d={`M${m(30)} 69 Q${m(26)} 76 ${m(25.6)} 86`} stroke={look.shirt} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d={`M${m(25.8)} 85 Q${m(25)} 96 ${m(31.5)} 106.5`} stroke={look.skin} strokeWidth="7" strokeLinecap="round" fill="none" />
      <ellipse cx={m(33)} cy="108" rx="4.2" ry="3.6" fill={look.skin} />
    </g>
  );
};

/** v1.21 — tangan menunjuk ringan ke keranjang yang dipesan (sisi & sudut dari posisi keranjang di layar) */
const PointArm = ({ look, side, aim }: { look: L; side: 'l' | 'r'; aim: number }) => {
  const m = side === 'l' ? (x: number) => x : (x: number) => 100 - x;
  return (
    <g transform={`rotate(${side === 'l' ? aim : -aim} ${m(30)} 69)`} data-aim={aim}>
    <g className={`ks-arm ks-arm--point ks-arm--point-${side}`} data-pose="point" data-point-side={side}>
      <path d={`M${m(30)} 69 Q${m(24)} 75 ${m(20.5)} 83`} stroke={look.shirt} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d={`M${m(20.5)} 83 Q${m(15.5)} 90 ${m(11.5)} 96.5`} stroke={look.skin} strokeWidth="7" strokeLinecap="round" fill="none" />
      <ellipse cx={m(10)} cy="98.5" rx="4.2" ry="3.8" fill={look.skin} />
      <path d={`M${m(8.6)} 100.6 L${m(5)} 105.4`} stroke={look.skin} strokeWidth="2.4" strokeLinecap="round" />
    </g>
    </g>
  );
};

/** lengan terangkat di depan dada: memegang simpul kantong (setelah dibungkus) atau gagang payung (saat hujan) */
const RaisedArm = ({ look, side, kind }: { look: L; side: 'l' | 'r'; kind: 'carry' | 'umbrella' }) => {
  const m = side === 'r' ? (x: number) => x : (x: number) => 100 - x;
  return (
    <g className={`ks-arm ks-arm--${kind}`}>
      <path d={`M${m(70)} 69 Q${m(75)} 77 ${m(73.5)} 86`} stroke={look.shirt} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d={`M${m(73.5)} 85 Q${m(72)} 80 ${m(65)} 77`} stroke={look.skin} strokeWidth="7" strokeLinecap="round" fill="none" />
      <ellipse cx={m(63.5)} cy="76.5" rx="4" ry="3.6" fill={look.skin} />
    </g>
  );
};

// ----------------------------------------------------------------------------
// v1.23 — tampak BELAKANG (pelanggan berbalik badan lalu berjalan pergi membawa kantong)
// ----------------------------------------------------------------------------
/** kepala dari belakang: rambut menutup kepala (atau kerudung / topi), telinga di sisi */
const HeadBack = ({ look }: { look: L }) => {
  const scarf = look.hat === 'scarf';
  const male = look.gender === 'male';
  return (
    <g className="ks-head" data-facing="back">
      {!scarf && (
        <>
          <ellipse cx="36.3" cy="41" rx="2.6" ry="4" fill={look.skin} />
          <ellipse cx="63.7" cy="41" rx="2.6" ry="4" fill={look.skin} />
          <path d="M37 34 C37 23 63 23 63 34 L63 41 C63 50.5 57 57 50 57 C43 57 37 50.5 37 41 Z" fill={look.skin} />
        </>
      )}
      {scarf ? (
        <path
          d="M50 18 C38 18 32.5 27 32.5 38.5 C32.5 47 35 53.5 38.5 58 C32.5 60.5 29.5 64 29 67.5 C35 74 42 77.5 50 78.5 C58 77.5 65 74 71 67.5 C70.5 64 67.5 60.5 61.5 58 C65 53.5 67.5 47 67.5 38.5 C67.5 27 62 18 50 18 Z"
          fill={look.hatColor}
          data-hair="scarf"
          data-hijab="1"
        />
      ) : male ? (
        <path d="M36.2 40 C35 26 41 21 50 21 C59 21 65 26 63.8 40 C63 47 60 51.5 56 53 L44 53 C40 51.5 37 47 36.2 40 Z" fill={look.hair} data-hair="back" />
      ) : look.hairStyle === 'bob' ? (
        <path d="M34 40 C33 25 40 20 50 20 C60 20 67 25 66 40 L66.5 56 Q50 60 33.5 56 Z" fill={look.hair} data-hair="back-bob" />
      ) : (
        <>
          <path d="M36 40 C35 25.5 41 20.5 50 20.5 C59 20.5 65 25.5 64 40 C63 47 60 52 56 53.5 L44 53.5 C40 52 37 47 36 40 Z" fill={look.hair} data-hair="back" />
          {look.hairStyle === 'bun' ? (
            <circle cx="50" cy="20.5" r="6.5" fill={look.hair} data-hair="bun" />
          ) : (
            // kuncir kuda menjuntai di tengah punggung atas
            <>
              <path d="M46.5 38 C44 46 45 56 48 62 Q50 64.5 52 62 C55 56 56 46 53.5 38 Z" fill={look.hair} data-hair="ponytail" />
              <rect x="46.8" y="36" width="6.4" height="3" rx="1.4" fill="#FF6B9A" />
            </>
          )}
        </>
      )}
      <Hat look={look} />
    </g>
  );
};

/** punggung: baju polos + jahitan tengah + sabuk celana (tanpa kerah / saku / celemek depan) */
const TorsoBack = ({ look }: { look: L }) => (
  <g className="ks-torso">
    <path d="M45 54 L45 63 Q50 65.5 55 63 L55 54 Z" fill={look.skin} />
    <path
      d="M30 71 C30 65.5 35 63 42 62 L45 61.5 Q50 63.5 55 61.5 L58 62 C65 63 70 65.5 70 71 L71.5 126 L28.5 126 Z"
      fill={look.shirt}
      stroke={LINE}
      strokeWidth="0.8"
      data-part="shirt"
    />
    <path d="M50 64 L50 112" stroke={LINE} strokeWidth="0.8" />
    {look.outfit === 'apron' && <path d="M38 96 L62 96 M47 96 L44 104 M53 96 L56 104" stroke="#F2F2F2" strokeWidth="2.4" strokeLinecap="round" data-acc="apron-tie" />}
    {look.outfit === 'flowers' && (
      <g data-acc="flowers">
        <circle cx="38" cy="80" r="2.1" fill="#FFFFFF" />
        <circle cx="61" cy="86" r="2.1" fill="#FFE066" />
        <circle cx="45" cy="100" r="1.9" fill="#FFFFFF" />
      </g>
    )}
    <path d="M28.8 112 L71.2 112 L71.5 126 L28.5 126 Z" fill={look.pants} data-part="pants-band" />
  </g>
);

/** tangan kanan menekuk menenteng kantong di samping badan (terlihat di atas meja saat berjalan pergi) */
const CarryBackArm = ({ look }: { look: L }) => (
  <g className="ks-arm ks-arm--carry-back">
    <path d="M70 69 Q75 74 75.8 79" stroke={look.shirt} strokeWidth="10" strokeLinecap="round" fill="none" />
    <path d="M75.8 78 Q77 82 74.5 84" stroke={look.skin} strokeWidth="7" strokeLinecap="round" fill="none" />
    <ellipse cx="74" cy="84" rx="4" ry="3.6" fill={look.skin} />
  </g>
);

// ----------------------------------------------------------------------------
// v1.27 — tampak SAMPING / serong (profil, menghadap ke KANAN; dibalik scaleX(-1) oleh pemanggil untuk arah kiri)
//  untuk warga yang melintas di jalan belakang. Bagian tubuh terpisah agar bisa beranimasi saat berjalan:
//  lengan jauh (di balik badan, sedikit lebih gelap) & lengan dekat berporos di bahu (51, 67), kepala + rambut /
//  topi / kerudung, kuncir kuda & juntai kerudung yang bergoyang. Proporsi sama dengan tampak depan.
// ----------------------------------------------------------------------------
/** warna lebih gelap untuk sisi badan yang jauh dari kamera */
const shade = (hex: string, f: number): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v * f)))
    .toString(16)
    .padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
};
/** titik poros bahu tampak samping (satuan viewBox) */
const SHOULDER = { x: 51, y: 67 } as const;
/** kotak tak terlihat berpusat di poros → `transform-origin: 50% 50%` (fill-box) = tepat di bahu */
const Pivot = () => <rect x={SHOULDER.x - 60} y={SHOULDER.y - 60} width="120" height="120" fill="none" stroke="none" />;

/** lengan menggantung tampak samping (berayun depan–belakang dari bahu saat berjalan) */
const SideArm = ({ look, far }: { look: L; far: boolean }) => {
  const shirt = far ? shade(look.shirt, 0.78) : look.shirt;
  const skin = far ? shade(look.skin, 0.82) : look.skin;
  return (
    <g className={`ks-sarm ks-sarm--${far ? 'far' : 'near'}`} data-arm={far ? 'far' : 'near'}>
      <Pivot />
      <path d="M51 67 Q51.8 75.5 51.5 84.5" stroke={shirt} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M51.6 83.5 Q52.2 94 53.2 103" stroke={skin} strokeWidth="7" strokeLinecap="round" fill="none" />
      <ellipse cx="53.6" cy="105" rx="4" ry="3.6" fill={skin} />
    </g>
  );
};

/** lengan dekat terangkat memegang gagang payung di depan badan (tidak berayun) */
const SideUmbrellaArm = ({ look }: { look: L }) => (
  <g className="ks-sarm ks-sarm--hold" data-arm="hold">
    <path d="M51 67 Q56 74.5 57.6 82.5" stroke={look.shirt} strokeWidth="10" strokeLinecap="round" fill="none" />
    <path d="M57.6 82 Q60.6 81 63 79.4" stroke={look.skin} strokeWidth="7" strokeLinecap="round" fill="none" />
    <ellipse cx="63.6" cy="79.2" rx="3.8" ry="3.5" fill={look.skin} />
  </g>
);

const SideMouth = ({ mood }: { mood: SpriteMood }) =>
  mood === 'happy' ? (
    <path d="M60.6 49.6 Q62.6 53 64.3 49.6 Z" fill={MOUTH} />
  ) : mood === 'sad' ? (
    <path d="M61.2 51.4 Q62.6 50 63.9 51.2" stroke={MOUTH} strokeWidth="1.3" fill="none" strokeLinecap="round" />
  ) : (
    <path d="M61.2 50.1 Q62.7 51.1 64 50" stroke={MOUTH} strokeWidth="1.3" fill="none" strokeLinecap="round" />
  );

const SideHat = ({ look }: { look: L }) => {
  const female = look.gender === 'female';
  switch (look.hat) {
    case 'cap':
      return (
        <g className="ks-hat" data-hat="cap">
          <path d="M38.2 33.5 C38 23.5 44.2 19.6 51.6 19.6 C58.6 19.6 63.6 23.8 64.2 31.8 Q51 29.8 38.2 33.5 Z" fill={look.hatColor} />
          {/* lidah topi menjorok ke DEPAN (arah jalan) */}
          <path d="M60.5 30.8 Q68.5 30.2 74.2 33.6 Q68.5 35.5 60.5 34.4 Z" fill={look.hatColor} stroke={LINE} strokeWidth="0.8" data-hat-brim="front" />
          <circle cx="51.4" cy="19.9" r="1.3" fill={look.hatColor} stroke={LINE} strokeWidth="0.5" />
        </g>
      );
    case 'peci':
      return (
        <g className="ks-hat" data-hat="peci">
          <path d="M40 33 L41 21.8 Q51.5 18.8 62 21.8 L63 32.4 Q51.5 30.4 40 33 Z" fill={look.hatColor} />
          <path d="M41 21.8 Q51.5 18.8 62 21.8 Q51.5 24.6 41 21.8 Z" fill="#3A3A3A" />
          <path d="M40.4 30.2 Q51.5 28.2 62.7 29.8" stroke="#444" strokeWidth="0.7" fill="none" />
        </g>
      );
    case 'straw':
      return (
        <g className="ks-hat" data-hat="straw">
          <path d="M23.5 33 L51 8 L78.5 33 Q51 38.5 23.5 33 Z" fill="#E8C25A" stroke="#B98A2E" strokeWidth="1" />
          <path d="M36.5 20.5 Q51 24 65.5 20.5 M29 27 Q51 32 73 27" stroke="#C99A3A" strokeWidth="0.8" fill="none" />
        </g>
      );
    case 'chef':
      return (
        <g className="ks-hat" data-hat="chef">
          <rect x="39" y="17" width="25" height="12" rx="2" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <circle cx="43" cy="12" r="7" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <circle cx="51.5" cy="7.5" r="8.5" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <circle cx="59.5" cy="12" r="7" fill="#FFFFFF" stroke="#D8D2C4" strokeWidth="0.8" />
          <rect x="39" y="25.5" width="25" height="3.5" fill="#E5E5E5" />
        </g>
      );
    case 'sunhat':
      return (
        <g className="ks-hat" data-hat="sunhat">
          <ellipse cx="51.5" cy="29.5" rx="25" ry="4.6" fill={look.hatColor} stroke="#C59A45" strokeWidth="0.8" />
          <path d="M40 29.5 Q40 13 51.5 13 Q63 13 63 29.5 Z" fill={look.hatColor} stroke="#C59A45" strokeWidth="0.8" />
          <rect x="40" y="24" width="23" height="3.6" fill={female ? '#FF6B9A' : '#2B2D42'} />
          {female && <circle cx="42.5" cy="25" r="2.7" fill="#FFE066" />}
        </g>
      );
    default:
      return null;
  }
};

/** kepala tampak samping: profil wajah (dahi, hidung, bibir, dagu) + mata menghadap arah jalan */
const SideHead = ({ look, mood }: { look: L; mood: SpriteMood }) => {
  const scarf = look.hat === 'scarf';
  const female = look.gender === 'female';
  const male = look.gender === 'male';
  const covered = scarf || look.hat === 'chef' || look.hat === 'peci';
  const bob = !covered && female && look.hairStyle === 'bob';
  return (
    <g className="ks-head" data-facing="side">
      {/* rambut di belakang kepala: kuncir kuda (bergoyang) / cepol */}
      {!covered && female && look.hairStyle === 'bun' && <circle cx="40.5" cy="25" r="6.2" fill={look.hair} data-hair="bun" />}
      {!covered && female && look.hairStyle === 'ponytail' && (
        <g className="ks-ponytail" data-hair="ponytail">
          <path d="M41 26.5 C33.5 27.5 30.5 35.5 31.2 45.5 C31.6 50.8 34.2 54.2 36.4 52.6 C35 46 35.8 38.2 41.8 32.6 Z" fill={look.hair} />
          <rect x="38.2" y="27.2" width="4.6" height="3.6" rx="1.4" fill="#FF6B9A" transform="rotate(-24 40.5 29)" />
        </g>
      )}
      {/* wajah profil (dagu & rahang, hidung menjorok ke depan) */}
      <path
        d="M38.5 39 C37.5 27.5 44 22 51.5 22 C59 22 63.8 27 63.8 34.5 L63.8 38.5 L66.4 43.2 Q66.9 44.6 64.6 45 L64.2 48.2 Q63.8 54 58.5 56.6 Q54.5 58.2 50.5 57.2 C43.5 55.5 39 49 38.5 39 Z"
        fill={look.skin}
        data-face="side"
      />
      {/* rambut atas & belakang (garis rambut di dahi, cambang di depan telinga) */}
      {!scarf &&
        (male ? (
          <path
            d="M38.2 40.5 C36.8 28 43 21.2 51.5 21.2 C59 21.2 64.2 25.8 64.2 32 C61.5 29.6 58 28.9 54.5 29.4 C52.5 31.5 51.2 34.5 50.8 38.2 L49.6 38.6 C49 36.5 46.5 35.5 44.6 36.6 C43.6 39.5 43.6 43.5 44.4 46.6 C41.4 46.6 38.9 44.4 38.2 40.5 Z"
            fill={look.hair}
            data-hair="side-short"
          />
        ) : (
          <path
            d="M38 40.5 C36.5 27.5 43 20.8 51.5 20.8 C59.5 20.8 64.6 26 64.2 33.5 C62 30.8 58.5 29.6 55 30.4 C53 32.5 51.5 35.5 51 39 L49.6 39.4 C49 37 46.5 36 44.8 37 C43.8 40 44 44 44.8 47.4 C41.6 47.4 38.8 44.8 38 40.5 Z"
            fill={look.hair}
            data-hair="side-cap"
          />
        ))}
      {bob && <path d="M40.5 29.5 C35.6 36.5 35 48.5 37.6 57.4 Q42.6 60.4 49.2 57.6 L49.8 44 Z" fill={look.hair} data-hair="bob" />}
      {/* telinga (tertutup kerudung / rambut sebahu) */}
      {!scarf && !bob && (
        <>
          <ellipse cx="47.2" cy="41.6" rx="2.5" ry="3.9" fill={look.skin} />
          <path d="M47.9 39.6 Q46.2 41.6 47.9 43.6" stroke="rgba(0,0,0,0.18)" strokeWidth="0.8" fill="none" />
        </>
      )}
      {scarf && (
        <>
          {/* kerudung: menutup kepala, telinga & leher; wajah terbuka di depan; menjuntai ke dada */}
          <path
            d="M61 27 C58.5 22 53.5 19 47.5 19.5 C39.5 20.5 34.5 28 34.5 38.5 C34.5 47 36.5 53.5 40 58 C37 61 35.2 65.5 35 70 C41.5 74.5 49.5 76.5 57.5 75.5 C62 74.8 65.2 72.2 66.8 68.6 C65 63.8 62 60.8 58.8 59 C57.2 58 56 56.8 55.6 55 C54.8 51.5 54.5 47 54.8 42 C55 36.5 57 31 61 27 Z"
            fill={look.hatColor}
            data-hair="scarf"
            data-hijab="1"
          />
          <path d="M61 27 C57 31 55 36.5 54.8 42 C54.5 47 54.8 51.5 55.6 55" stroke="rgba(0,0,0,0.13)" strokeWidth="1.6" fill="none" />
          <path d="M41 63 Q50 70 60 66" stroke={LINE} strokeWidth="0.9" fill="none" />
        </>
      )}
      {/* mata menghadap arah jalan + alis */}
      <path
        d={female ? 'M56.8 35.3 Q59 33.9 61.3 35' : 'M56.4 35.2 L61.4 34.9'}
        stroke={look.hair}
        strokeWidth={female ? 1 : 1.8}
        fill="none"
        strokeLinecap="round"
      />
      <ellipse cx="58.8" cy="39.7" rx="1.6" ry="2.3" fill={EYE} data-eye="side" />
      <circle cx="59.3" cy="38.9" r="0.55" fill="#FFFFFF" />
      {female && <path d="M60.2 38.4 L61.4 37.4" stroke={EYE} strokeWidth="0.8" strokeLinecap="round" />}
      <path d="M64.3 41.4 Q65.6 43.5 64.6 44.6" stroke="rgba(0,0,0,0.18)" strokeWidth="0.9" fill="none" strokeLinecap="round" />
      <ellipse cx="57.4" cy="46.6" rx="2.4" ry="1.3" fill={CHEEK} opacity={female ? 0.6 : 0.3} />
      <SideMouth mood={mood} />
      {look.glasses && (
        <g data-acc="glasses">
          <rect x="56" y="37.3" width="7.2" height="5" rx="1.6" fill="#151515" />
          <path d="M56 39 L47.6 40.2" stroke="#151515" strokeWidth="1.1" />
        </g>
      )}
      <SideHat look={look} />
    </g>
  );
};

/** badan tampak samping: leher, punggung–dada (lebih ramping dari tampak depan), sabuk celana */
const SideTorso = ({ look }: { look: L }) => (
  <g className="ks-torso" data-facing="side">
    <path d="M46.5 52 L46 63 Q51 65.5 56 63 L55.5 53 Z" fill={look.skin} />
    <path d="M46.2 56.5 Q51 60 55.8 56.5 L55.8 59.6 Q51 62.6 46.2 59.6 Z" fill="rgba(0,0,0,0.12)" />
    <path
      d="M39.5 71 C39.5 65 44 62 49.5 61.6 L54 61.6 C59.5 62 63.4 65.5 63.8 71.5 L64.6 92 Q65 102 63.8 112 L64.2 126 L38.2 126 L38.6 112 Q37.6 101 38.6 91 Z"
      fill={look.shirt}
      stroke={LINE}
      strokeWidth="0.8"
      data-part="shirt"
    />
    <path d="M38.6 112 L63.8 112 L64.2 126 L38.2 126 Z" fill={look.pants} data-part="pants-band" />
    {look.outfit === 'apron' ? (
      <path d="M57.5 72 L64.6 73.5 L64.6 112 L56.5 112 Z" fill="#F7F7F7" stroke="#DCDCDC" strokeWidth="0.6" data-acc="apron" />
    ) : look.outfit === 'flowers' ? (
      <g data-acc="flowers">
        <circle cx="45" cy="78" r="2" fill="#FFFFFF" />
        <circle cx="57" cy="90" r="2" fill="#FFE066" />
        <circle cx="44" cy="102" r="1.9" fill="#FFFFFF" />
      </g>
    ) : look.hat === 'scarf' ? null : (
      <path d="M52 62 L57.6 67.6" stroke={LINE} strokeWidth="1" fill="none" />
    )}
  </g>
);

/**
 * Pelanggan etalase (selalu setengah badan). `carry` = memegang kantong plastik terikat (setelah dibungkus).
 * `pose="point"` + `pointSide` = tangan menunjuk ke keranjang yang dipesan (pelanggan #1 di depan meja).
 * v1.27 — `facing="side"` = tampak samping menghadap kanan (warga melintas); `walking` = siklus jalan aktif
 * (ayunan lengan dari bahu, pantulan langkah, kepala/topi/kerudung memantul) lewat kelas CSS `is-walking`.
 */
export const KioskCustomerSprite = memo(
  ({
    look: raw,
    vip,
    height = 150,
    mood = 'idle',
    carry = null,
    carryItems = [],
    pose = 'idle',
    pointSide = 'l',
    aim = 0,
    umbrella = false,
    facing = 'front',
    walking = false,
  }: {
    look: NpcLook;
    vip: boolean;
    height?: number;
    mood?: SpriteMood;
    carry?: BuildingTier | null;
    carryItems?: ProduceId[];
    pose?: 'idle' | 'point';
    pointSide?: 'l' | 'r';
    /** sudut tambahan lengan menunjuk (derajat) */
    aim?: number;
    /** v1.22 — gerimis / hujan ringan: memegang payung (sama dengan payung warga 3D) */
    umbrella?: boolean;
    /** v1.23 — 'back' = tampak belakang (berbalik badan & berjalan pergi) · v1.27 — 'side' = profil menghadap kanan */
    facing?: 'front' | 'back' | 'side';
    /** v1.27 — siklus jalan aktif (isWalking) */
    walking?: boolean;
  }) => {
    const look = resolveLook(raw);
    const w = height * SPRITE_RATIO;
    if (facing === 'side') {
      return (
        <svg
          className={`ks ks--side${walking ? ' is-walking' : ''}${vip ? ' ks--vip' : ''}`}
          width={w}
          height={height}
          viewBox={`${SPRITE_VB.x} ${SPRITE_VB.y} ${SPRITE_VB.w} ${SPRITE_VB.h}`}
          aria-hidden="true"
          data-facing="side"
          data-walking={walking ? '1' : undefined}
          data-gender={look.gender}
          data-hair-style={look.hairStyle}
          data-hat={look.hat}
          data-umbrella={umbrella ? 'r' : undefined}
        >
          <g className="ks-body">
            {look.hat === 'scarf' && (
              // juntai kerudung di punggung — bergoyang mengikuti langkah
              <path className="ks-hijab-tail" d="M38.5 55 C34.6 61.5 33 70 34 78.5 Q37.6 80.6 40.6 77.4 C40 70.4 41.2 63.2 43.4 57.6 Z" fill={shade(look.hatColor, 0.88)} />
            )}
            <SideArm look={look} far />
            <SideTorso look={look} />
            <SideHead look={look} mood={mood} />
            {umbrella ? (
              <>
                <SvgUmbrella hand="r" />
                <SideUmbrellaArm look={look} />
              </>
            ) : (
              <SideArm look={look} far={false} />
            )}
          </g>
        </svg>
      );
    }
    if (facing === 'back') {
      const umbrellaBack = umbrella ? 'l' : null;
      return (
        <svg
          className={`ks-back${vip ? ' ks--vip' : ''}`}
          width={w}
          height={height}
          viewBox={`${SPRITE_VB.x} ${SPRITE_VB.y} ${SPRITE_VB.w} ${SPRITE_VB.h}`}
          aria-hidden="true"
          data-facing="back"
          data-gender={look.gender}
          data-carry={carry ? 'bag' : undefined}
        >
          <g className="ks-body">
            <TorsoBack look={look} />
            {umbrellaBack ? null : <Arm look={look} side="l" />}
            {carry ? <CarryBackArm look={look} /> : <Arm look={look} side="r" />}
            <HeadBack look={look} />
            {carry && (
              <g className="ks-carry-back" data-carry="bag" transform="translate(56 77.4) scale(0.3)">
                <SvgTiedBag tier={carry} vip={vip} items={carryItems} />
              </g>
            )}
            {umbrellaBack && (
              <>
                <SvgUmbrella hand="l" />
                <RaisedArm look={look} side="l" kind="umbrella" />
              </>
            )}
          </g>
        </svg>
      );
    }
    const pointing = pose === 'point' && !carry;
    // payung dipegang tangan yang tidak menunjuk / tidak membawa kantong
    const umbrellaHand: 'l' | 'r' | null = umbrella ? (pointing && pointSide === 'l' ? 'r' : 'l') : null;
    return (
      <svg
        className={`ks${vip ? ' ks--vip' : ''}`}
        width={w}
        height={height}
        viewBox={`${SPRITE_VB.x} ${SPRITE_VB.y} ${SPRITE_VB.w} ${SPRITE_VB.h}`}
        aria-hidden="true"
        data-look={`${look.hat}|${look.shirt}|${look.pants}|${look.skin}|${look.hair}|${look.hatColor}|${look.outfit ?? ''}|${look.glasses ? 1 : 0}`}
        data-gender={look.gender}
        data-hair-style={look.hairStyle}
        data-bust="1"
        data-adult="1"
        data-umbrella={umbrellaHand ?? undefined}
      >
        {vip && <ellipse cx="50" cy="60" rx="34" ry="40" fill="#FFE08A" opacity="0.42" className="ks-glow" />}
        <g className="ks-body">
          <Torso look={look} />
          {look.hat === 'scarf' && <Hijab look={look} />}
          {umbrellaHand === 'l' ? null : pointing && pointSide === 'l' ? <PointArm look={look} side="l" aim={aim} /> : <Arm look={look} side="l" />}
          {!carry && umbrellaHand !== 'r' && (pointing && pointSide === 'r' ? <PointArm look={look} side="r" aim={aim} /> : <Arm look={look} side="r" />)}
          {carry && (
            <g className="ks-arm--pre">
              <Arm look={look} side="r" />
            </g>
          )}
          <Face look={look} mood={mood} />
          {carry && (
            <>
              <g className="ks-carry" data-carry="bag" transform="translate(45.5 70) scale(0.3)">
                <SvgTiedBag tier={carry} vip={vip} items={carryItems} />
              </g>
              <RaisedArm look={look} side="r" kind="carry" />
            </>
          )}
          {umbrellaHand && (
            <>
              <SvgUmbrella hand={umbrellaHand} />
              <RaisedArm look={look} side={umbrellaHand} kind="umbrella" />
            </>
          )}
        </g>
      </svg>
    );
  },
);
KioskCustomerSprite.displayName = 'KioskCustomerSprite';

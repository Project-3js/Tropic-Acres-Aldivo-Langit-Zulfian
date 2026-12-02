import type { CropId, DecorItemId } from '../types/game';

// Ikon SVG buatan sendiri — konsisten di Android & iOS (tanpa emoji)
const STROKE = '#7C4A21';

export const CropIcon = ({ crop, size = 32 }: { crop: CropId; size?: number }) => {
  const body = (() => {
    switch (crop) {
      case 'wortel':
        return (
          <>
            <path d="M30 11 l-2 7 M34 13 l-5 6 M38 18 l-8 3" stroke="#3E9B3A" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M29 18 C35 22 33 28 29 32 L13 42 C10 43.5 7.5 41 9 38 L19 22 C22 17 26 16 29 18Z" fill="#FF8A1F" stroke={STROKE} strokeWidth="2" />
            <path d="M18 30 l4 2 M22 25 l3 2 M15 36 l3 1.5" stroke="#D96A12" strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case 'tomat':
        return (
          <>
            <circle cx="24" cy="27" r="14" fill="#E8372C" stroke={STROKE} strokeWidth="2" />
            <path d="M24 12 l3 5 5-1 -3 4 4 3 -6 0 -3 4 -3-4 -6 0 4-3 -3-4 5 1z" fill="#3E9B3A" />
            <ellipse cx="18" cy="24" rx="3.2" ry="2" fill="#FFFFFF" opacity=".55" />
          </>
        );
      case 'kubis':
        return (
          <>
            <circle cx="24" cy="26" r="15" fill="#9BD770" stroke={STROKE} strokeWidth="2" />
            <path d="M24 12 C17 20 17 32 24 40 M24 12 C31 20 31 32 24 40 M10 24 C17 29 31 29 38 24" stroke="#5EA84A" strokeWidth="2" fill="none" />
            <circle cx="24" cy="26" r="6" fill="#D4F0AE" />
          </>
        );
      case 'semangka':
        return (
          <g transform="translate(0 6)">
            <path d="M6 14 A18 18 0 0 0 42 14 Z" fill="#2F8F4E" stroke={STROKE} strokeWidth="2" />
            <path d="M9.5 14 A14.5 14.5 0 0 0 38.5 14 Z" fill="#E8F5C8" />
            <path d="M12 14 A12 12 0 0 0 36 14 Z" fill="#F0525A" />
            <ellipse cx="18" cy="19" rx="1.3" ry="2" fill="#2B1B10" />
            <ellipse cx="24" cy="22" rx="1.3" ry="2" fill="#2B1B10" />
            <ellipse cx="30" cy="19" rx="1.3" ry="2" fill="#2B1B10" />
          </g>
        );
      case 'buah_naga':
        return (
          <>
            <path d="M15 22 l-6 -3 M33 22 l6 -3 M14 32 l-6 1 M34 32 l6 1 M24 12 l0 -6 M19 14 l-3 -5 M29 14 l3 -5" stroke="#8BC34A" strokeWidth="3" strokeLinecap="round" />
            <ellipse cx="24" cy="27" rx="12" ry="15" fill="#E91E63" stroke={STROKE} strokeWidth="2" />
            <path d="M18 22 l3 3 M28 30 l3 3 M20 34 l2 3 M27 19 l2 3" stroke="#B5124B" strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case 'mangga':
        return (
          <>
            <path d="M14 30 C10 18 22 10 32 14 C42 18 40 34 30 39 C22 43 16 38 14 30Z" fill="#FFB300" stroke={STROKE} strokeWidth="2" />
            <path d="M33 18 C34 26 32 33 26 37" stroke="#FF7043" strokeWidth="4" fill="none" opacity=".45" strokeLinecap="round" />
            <path d="M28 13 C30 7 36 6 41 8 C37 12 33 14 28 13Z" fill="#3E9B3A" />
          </>
        );
      case 'kelapa':
      default:
        return (
          <>
            <circle cx="24" cy="26" r="15" fill="#7A5A2E" stroke="#4E3418" strokeWidth="2" />
            <path d="M12 21 C17 15 31 15 36 21" stroke="#A47C4A" strokeWidth="3" fill="none" strokeLinecap="round" />
            <circle cx="20" cy="24" r="2.3" fill="#3B2612" />
            <circle cx="28" cy="24" r="2.3" fill="#3B2612" />
            <circle cx="24" cy="30" r="2.3" fill="#3B2612" />
            <path d="M24 11 C26 6 32 5 35 7" stroke="#3E9B3A" strokeWidth="3" fill="none" strokeLinecap="round" />
          </>
        );
    }
  })();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {body}
    </svg>
  );
};

export const CoinIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="#FFC83D" stroke="#B57A00" strokeWidth="2" />
    <circle cx="12" cy="12" r="6" fill="none" stroke="#E0A100" strokeWidth="1.6" />
    <path d="M10.5 9.5 h3 v5 h-3z" fill="#B57A00" />
  </svg>
);

export const DropIcon = ({ size = 20, fill = '#3EC5E8' }: { size?: number; fill?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2 C12 2 4.5 10.5 4.5 15 A7.5 7.5 0 0 0 19.5 15 C19.5 10.5 12 2 12 2Z" fill={fill} stroke="#1C7FA3" strokeWidth="1.8" />
    <ellipse cx="9.5" cy="14" rx="1.6" ry="2.6" fill="#FFFFFF" opacity=".6" />
  </svg>
);

export const DecorIcon = ({ item, size = 40 }: { item: DecorItemId; size?: number }) => {
  const body = (() => {
    switch (item) {
      case 'soil':
        return (
          <>
            <rect x="6" y="12" width="36" height="26" rx="5" fill="#B98352" stroke={STROKE} strokeWidth="2" />
            <path d="M11 20 h26 M11 26 h26 M11 32 h26" stroke="#8A5A33" strokeWidth="3" strokeLinecap="round" />
          </>
        );
      case 'sprinkler':
        return (
          <>
            <path d="M8 18 C14 8 34 8 40 18" stroke="#3EC5E8" strokeWidth="3" fill="none" strokeDasharray="3 4" strokeLinecap="round" />
            <rect x="22" y="18" width="4" height="20" fill="#B0BAC2" stroke="#5E6A73" strokeWidth="1.5" />
            <rect x="15" y="15" width="18" height="5" rx="2.5" fill="#2F80ED" />
            <ellipse cx="24" cy="40" rx="10" ry="3" fill="#7E8A94" />
          </>
        );
      case 'pipe':
        return (
          <>
            <rect x="4" y="14" width="40" height="20" rx="3" fill="#9A9A94" stroke={STROKE} strokeWidth="2" />
            <rect x="4" y="19" width="40" height="10" fill="#3EC5E8" />
            <path d="M10 24 q4 -3 8 0 t8 0 t8 0" stroke="#FFFFFF" strokeWidth="1.8" fill="none" />
          </>
        );
      case 'path_wood':
        return (
          <>
            <rect x="6" y="8" width="36" height="9" rx="2" fill="#B07A45" stroke={STROKE} strokeWidth="1.8" />
            <rect x="6" y="19.5" width="36" height="9" rx="2" fill="#C08850" stroke={STROKE} strokeWidth="1.8" />
            <rect x="6" y="31" width="36" height="9" rx="2" fill="#A86F3D" stroke={STROKE} strokeWidth="1.8" />
          </>
        );
      case 'path_stone':
        return (
          <>
            <path d="M8 12 l10 -3 8 5 -3 9 -12 1z" fill="#C4BBAD" stroke="#7D7468" strokeWidth="1.8" />
            <path d="M28 10 l10 2 2 9 -9 3 -5 -7z" fill="#B8AE9F" stroke="#7D7468" strokeWidth="1.8" />
            <path d="M10 28 l11 -1 4 9 -8 5 -9 -4z" fill="#CFC6B8" stroke="#7D7468" strokeWidth="1.8" />
            <path d="M29 28 l9 1 2 8 -10 3z" fill="#BDB3A4" stroke="#7D7468" strokeWidth="1.8" />
          </>
        );
      case 'bamboo_fence':
        return (
          <>
            {[10, 19, 28, 37].map((x, i) => (
              <rect key={x} x={x - 3} y={i % 2 ? 8 : 11} width="6" height={i % 2 ? 32 : 29} rx="3" fill={i % 2 ? '#C8B560' : '#B5A64C'} stroke="#7D7330" strokeWidth="1.5" />
            ))}
            <rect x="4" y="18" width="40" height="3.5" rx="1.7" fill="#9DBF5A" />
            <rect x="4" y="30" width="40" height="3.5" rx="1.7" fill="#9DBF5A" />
          </>
        );
      case 'lantern':
        return (
          <>
            <rect x="22" y="22" width="4" height="20" fill="#5B3A22" />
            <path d="M16 12 l8 -6 8 6z" fill="#3E2A1A" />
            <rect x="17" y="12" width="14" height="12" rx="2" fill="#FFE7A3" stroke="#3E2A1A" strokeWidth="2.5" />
            <circle cx="24" cy="18" r="9" fill="#FFB347" opacity=".25" />
            <ellipse cx="24" cy="43" rx="7" ry="2.5" fill="#6B6B6B" />
          </>
        );
      case 'bench':
        return (
          <>
            <rect x="8" y="18" width="32" height="6" rx="2" fill="#B97A45" stroke={STROKE} strokeWidth="1.8" />
            <rect x="12" y="24" width="4" height="14" fill={STROKE} />
            <rect x="32" y="24" width="4" height="14" fill={STROKE} />
            <rect x="6" y="30" width="36" height="4" rx="2" fill="#A66A38" />
            <rect x="14" y="16" width="20" height="3" fill="#E63946" />
          </>
        );
      case 'mini_pond':
        return (
          <>
            <ellipse cx="24" cy="26" rx="18" ry="12" fill="#9EA3A8" stroke="#6D7075" strokeWidth="2" />
            <ellipse cx="24" cy="26" rx="14" ry="8.5" fill="#3EC5E8" />
            <circle cx="29" cy="25" r="3.5" fill="#4CAF50" />
            <circle cx="29" cy="24" r="1.4" fill="#F48FB1" />
          </>
        );
      case 'fruit_rack':
        return (
          <>
            <rect x="7" y="10" width="4" height="30" fill={STROKE} />
            <rect x="37" y="10" width="4" height="30" fill={STROKE} />
            <rect x="9" y="14" width="30" height="9" rx="1.5" fill="#C08850" stroke={STROKE} strokeWidth="1.5" />
            <rect x="9" y="28" width="30" height="9" rx="1.5" fill="#C08850" stroke={STROKE} strokeWidth="1.5" />
            {[14, 20, 26, 32].map((x, i) => (
              <circle key={x} cx={x} cy="14" r="3" fill={['#E8372C', '#FFB300', '#9BD770', '#E91E63'][i]} />
            ))}
            {[14, 20, 26, 32].map((x, i) => (
              <circle key={`b${x}`} cx={x} cy="28" r="3" fill={['#FF8A1F', '#2F8F4E', '#E8372C', '#FFB300'][i]} />
            ))}
          </>
        );
      case 'coconut_cart':
      default:
        return (
          <>
            <path d="M10 14 L24 6 L38 14z" fill="#E63946" stroke="#9E1E28" strokeWidth="1.5" />
            <rect x="23" y="13" width="2" height="12" fill="#BDBDBD" />
            <rect x="8" y="24" width="32" height="10" rx="2" fill="#2A9D8F" stroke="#1C6B61" strokeWidth="1.8" />
            <circle cx="16" cy="22" r="4" fill="#6D8B3A" />
            <circle cx="24" cy="21" r="4" fill="#7A5A2E" />
            <circle cx="32" cy="22" r="4" fill="#6D8B3A" />
            <circle cx="15" cy="38" r="5" fill="#4A3426" />
            <circle cx="15" cy="38" r="2" fill="#C9A66B" />
          </>
        );
    }
  })();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {body}
    </svg>
  );
};

export const PakTaniAvatar = ({ size = 64 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="38" r="17" fill="#D9A27A" stroke={STROKE} strokeWidth="2" />
    <ellipse cx="32" cy="22" rx="27" ry="6.5" fill="#E3B94B" stroke="#A9842A" strokeWidth="2" />
    <path d="M18 22 C18 8 46 8 46 22z" fill="#EBC45A" stroke="#A9842A" strokeWidth="2" />
    <rect x="18.5" y="17" width="27" height="4" fill="#7C4A21" />
    <ellipse cx="25.5" cy="36" rx="2.6" ry="3.4" fill="#1E1E1E" />
    <ellipse cx="38.5" cy="36" rx="2.6" ry="3.4" fill="#1E1E1E" />
    <circle cx="26.3" cy="34.8" r="0.9" fill="#FFFFFF" />
    <circle cx="39.3" cy="34.8" r="0.9" fill="#FFFFFF" />
    <path d="M23 45 C27 41 31 43 32 44 C33 43 37 41 41 45 C37 46 34 45.5 32 45 C30 45.5 27 46 23 45z" fill="#EDEDED" stroke="#9E9E9E" strokeWidth="1" />
    <path d="M27 49 Q32 52 37 49" stroke="#8B3A3A" strokeWidth="2" fill="none" strokeLinecap="round" />
    <ellipse cx="20" cy="42" rx="3" ry="2" fill="#FF9AA2" opacity=".7" />
    <ellipse cx="44" cy="42" rx="3" ry="2" fill="#FF9AA2" opacity=".7" />
  </svg>
);

import type { DecorItemId } from '../types/game';

// Ikon SVG buatan sendiri — konsisten di Android & iOS (tanpa emoji)
const STROKE = '#7C4A21';

// Ikon komoditas: SATU sumber di src/data/cropIcons.tsx (versi lama tidak punya kasus 'jeruk' & 'apel'
// sehingga keduanya jatuh ke ikon kelapa). Semua pemakai mengimpor dari sini → otomatis ikon baru.
export { CropIcon } from '../data/cropIcons';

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
      // ---- v1.9 dekorasi eksklusif Pencapaian
      case 'trophy_gold':
        return (
          <>
            <rect x="12" y="38" width="24" height="6" rx="1.5" fill="#7C4A21" />
            <rect x="15" y="33" width="18" height="6" rx="1.5" fill="#9A5F2E" />
            <path d="M21 33 h6 l-1-6 h-4z" fill="#C98A00" />
            <path d="M13 8 h22 c0 10-4 17-11 18 c-7-1-11-8-11-18z" fill="#F2B705" stroke="#B45309" strokeWidth="1.8" />
            <path d="M13 11 c-6 0-6 9 1 9 M35 11 c6 0 6 9-1 9" stroke="#C98A00" strokeWidth="2.4" fill="none" strokeLinecap="round" />
            <path d="M24 11 l1.8 3.8 4.2.5-3.1 2.9.8 4.1-3.7-2.1-3.7 2.1.8-4.1-3.1-2.9 4.2-.5z" fill="#FFF3B0" />
          </>
        );
      case 'golden_statue':
        return (
          <>
            <rect x="12" y="38" width="24" height="6" rx="1.5" fill="#8E9095" />
            <rect x="15" y="33" width="18" height="6" rx="1.5" fill="#B8BCC0" />
            <path d="M20 14 l-3-9 5 5 2-8 2 8 5-5-3 9z" fill="#7CB342" stroke="#33691E" strokeWidth="1.2" strokeLinejoin="round" />
            <ellipse cx="24" cy="23.5" rx="8" ry="10" fill="#F2B705" stroke="#B45309" strokeWidth="1.8" />
            <path d="M18 19 l12 9 M18 27 l12-9 M20 15.5 l9 15 M28 15.5 l-9 15" stroke="#C98A00" strokeWidth="1.2" />
            <ellipse cx="21" cy="19" rx="2" ry="3" fill="#FFF3B0" opacity="0.8" />
          </>
        );
      case 'mini_fountain':
        return (
          <>
            <ellipse cx="24" cy="38" rx="19" ry="6" fill="#B8AE9F" stroke="#7C6F5E" strokeWidth="1.6" />
            <ellipse cx="24" cy="36.5" rx="15" ry="3.6" fill="#3EC5E8" />
            <rect x="21.5" y="20" width="5" height="16" fill="#D9D2C3" stroke="#9E978A" strokeWidth="1.2" />
            <ellipse cx="24" cy="20" rx="9" ry="3" fill="#CFC6B8" stroke="#9E978A" strokeWidth="1.4" />
            <ellipse cx="24" cy="19.4" rx="6.5" ry="1.8" fill="#7FE3F7" />
            <path d="M24 16 c-6-8-11-2-13 6 M24 16 c6-8 11-2 13 6" stroke="#3EC5E8" strokeWidth="2" fill="none" strokeLinecap="round" />
            <circle cx="24" cy="12" r="2.6" fill="#FF7043" />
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

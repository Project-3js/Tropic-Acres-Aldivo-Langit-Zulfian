import { useEffect, useState } from 'react';

// ============================================================================
// useMobileKeyboard — memantau keyboard virtual HP lewat window.visualViewport.
// HP landscape (tinggi ±360–430 px): keyboard menutup ±75% layar → kolom ketik di dalam
// modal tidak terlihat. Hook ini memberi tahu komponen input untuk memakai
// "Floating Input Bar" di tepi atas layar (lihat SmartTextInput).
// ============================================================================
export interface MobileKeyboardState {
  /** perangkat sentuh (pointer: coarse) dengan layar pendek (≤ 520 px) → pakai bar mengambang */
  compact: boolean;
  /** keyboard virtual sedang terbuka (visual viewport / innerHeight menyusut jauh) */
  keyboardOpen: boolean;
  /** pergeseran visual viewport (px) — iOS menggulir viewport saat keyboard muncul */
  offsetTop: number;
  /** tinggi area yang benar-benar terlihat di atas keyboard (px) */
  visibleHeight: number;
}

export const SHORT_SCREEN_PX = 520;

/** Tinggi layout terbesar per orientasi (sebelum keyboard muncul) — acuan deteksi keyboard */
const baseline = { landscape: 0, portrait: 0 };

const isCoarse = (): boolean => {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
};

export const readKeyboardState = (): MobileKeyboardState => {
  const vv = window.visualViewport;
  const landscape = window.innerWidth >= window.innerHeight;
  const key = landscape ? 'landscape' : 'portrait';
  const layoutH = window.innerHeight;
  const visibleH = vv ? vv.height : layoutH;
  const active = document.activeElement;
  const typing = !!active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
  // perbarui acuan hanya saat tidak sedang mengetik (Android "resize" ikut mengecilkan innerHeight)
  if (!typing || layoutH > baseline[key]) baseline[key] = layoutH;
  const base = baseline[key] || layoutH;
  const shortSide = Math.min(window.screen?.width || layoutH, window.screen?.height || layoutH);
  const compact = isCoarse() && (base <= SHORT_SCREEN_PX || shortSide <= SHORT_SCREEN_PX);
  const keyboardOpen = typing && (visibleH < base * 0.8 || layoutH < base * 0.8);
  return { compact, keyboardOpen, offsetTop: vv ? Math.max(0, vv.offsetTop) : 0, visibleHeight: visibleH };
};

const same = (a: MobileKeyboardState, b: MobileKeyboardState) =>
  a.compact === b.compact && a.keyboardOpen === b.keyboardOpen && Math.abs(a.offsetTop - b.offsetTop) < 1 && Math.abs(a.visibleHeight - b.visibleHeight) < 1;

export const useMobileKeyboard = (): MobileKeyboardState => {
  const [state, setState] = useState<MobileKeyboardState>(() =>
    typeof window === 'undefined' ? { compact: false, keyboardOpen: false, offsetTop: 0, visibleHeight: 0 } : readKeyboardState(),
  );
  useEffect(() => {
    const update = () => {
      const next = readKeyboardState();
      setState((prev) => (same(prev, next) ? prev : next));
    };
    update();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return state;
};

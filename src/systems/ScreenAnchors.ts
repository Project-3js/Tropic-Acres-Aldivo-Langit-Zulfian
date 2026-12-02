import type * as THREE from 'three';

// ============================================================================
// Label DOM yang ditambatkan ke posisi dunia 3D. Satu proyektor di useFrame
// menulis transform semua label sekaligus — pengganti <Html> drei yang membuat
// React root baru per label (sumber stutter saat teks mengambang muncul).
// ============================================================================
export interface ScreenAnchor {
  el: HTMLElement;
  /** isi posisi dunia ke `out`; kembalikan false untuk menyembunyikan */
  getPos: (out: THREE.Vector3) => boolean;
}

export const screenAnchors = new Map<string, ScreenAnchor>();

export const registerAnchor = (id: string, el: HTMLElement, getPos: ScreenAnchor['getPos']): void => {
  screenAnchors.set(id, { el, getPos });
};

export const unregisterAnchor = (id: string): void => {
  screenAnchors.delete(id);
};

import { useFrameTask } from '../systems/FrameBus';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { CAMERA_AZIMUTH, cameraRuntime, inputRuntime, playerRuntime, type PathPoint } from '../systems/runtime';
import type { GameLocation } from '../types/game';

// ============================================================================
// Kamera isometrik TERKUNCI (elevasi 38°, sudut 45°) + geser layar (drag-to-pan) di semua mode.
//  - Sentuhan dimulai di Joystick / HUD tidak pernah sampai ke kanvas → tidak menggeser kamera.
//  - Geser > 8 px = PAN kamera (1:1 dengan jari, dibatasi tepi peta). < 8 px = ketuk biasa
//    (handler ketuk tanah di R3F memakai e.delta > 8 untuk mengabaikan geseran).
//  - Pinch 2 jari & scroll mouse = zoom.
//  - Free-look: kamera diam di area yang dilihat sampai karakter bergerak lagi, lalu meluncur
//    halus kembali mengikuti karakter. Tombol 🎯 Fokus = kembali seketika.
// Tidak ada rotasi kiri/kanan saat bermain.
// ============================================================================
const ELEVATION = THREE.MathUtils.degToRad(38);
const DISTANCE = 60;
const MIN_ZOOM = 20;
const MAX_ZOOM = 90;
const DRAG_THRESHOLD_PX = 8;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Batas geser per peta (unit dunia) */
const PAN_BOUNDS: Record<GameLocation, { minX: number; maxX: number; minZ: number; maxZ: number }> = {
  farm: { minX: 0, maxX: 40, minZ: 0, maxZ: 40 },
  town: { minX: -2, maxX: 42, minZ: 10, maxZ: 34 },
  district: { minX: 2, maxX: 38, minZ: 6, maxZ: 34 },
};

const clampPan = (loc: GameLocation) => {
  const b = PAN_BOUNDS[loc];
  cameraRuntime.pan.x = Math.min(b.maxX, Math.max(b.minX, cameraRuntime.pan.x));
  cameraRuntime.pan.z = Math.min(b.maxZ, Math.max(b.minZ, cameraRuntime.pan.z));
};

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export const CameraRig = () => {
  const { camera, gl, size } = useThree();
  const focus = useMemo(() => new THREE.Vector3(20, 0, 27), []);
  const menuFocus = useMemo(() => new THREE.Vector3(20.5, 0, 27), []);
  const prevScreen = useRef<string>('MAIN_MENU');
  const zoomRef = useRef(40);
  const sizeRef = useRef(size);
  const lastPath = useRef<PathPoint[]>(playerRuntime.path);
  sizeRef.current = size;

  // Input kanvas: scroll, pinch, dan geser layar (semua mode saat bermain)
  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number; sx: number; sy: number }>();
    let pinchStart = 0;
    let pinchZoom = cameraRuntime.targetZoom;
    let dragging = false;

    const canPan = () => {
      const st = useGameStore.getState();
      return st.screen === 'PLAYING' && !st.traveling && !st.sleeping;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraRuntime.targetZoom = clampZoom(cameraRuntime.targetZoom * Math.exp(-e.deltaY * 0.0012));
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
      dragging = false;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
        pinchZoom = cameraRuntime.targetZoom;
      }
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY, sx: prev.sx, sy: prev.sy };
      pointers.set(e.pointerId, cur);
      if (pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchStart > 10) cameraRuntime.targetZoom = clampZoom(pinchZoom * (d / pinchStart));
        dragging = false;
        return;
      }
      if (!canPan()) return;
      if (!dragging) {
        // belum melewati ambang 8 px → masih dianggap ketukan
        if (Math.hypot(cur.x - cur.sx, cur.y - cur.sy) < DRAG_THRESHOLD_PX) return;
        dragging = true;
        // mulai free-look dari titik fokus yang sedang tampil
        if (!cameraRuntime.freeLook) {
          cameraRuntime.pan.copy(focus);
          cameraRuntime.freeLook = true;
        }
        return;
      }
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const zoomPx = zoomRef.current;
      const az = CAMERA_AZIMUTH;
      const rightX = Math.cos(az);
      const rightZ = -Math.sin(az);
      const fwdX = -Math.sin(az);
      const fwdZ = -Math.cos(az);
      const k = 1 / zoomPx;
      const kv = 1 / (zoomPx * Math.sin(ELEVATION));
      cameraRuntime.pan.x += -dx * k * rightX + dy * kv * fwdX;
      cameraRuntime.pan.z += -dx * k * rightZ + dy * kv * fwdZ;
      clampPan(useGameStore.getState().location);
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchStart = 0;
      // sisa 1 jari setelah pinch: jangkar ulang agar tidak melompat
      pointers.forEach((p) => {
        p.sx = p.x;
        p.sy = p.y;
      });
      if (pointers.size === 0) dragging = false;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [gl, focus]);

  useFrameTask((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const st = useGameStore.getState();
    const cam = camera as THREE.OrthographicCamera;

    if (prevScreen.current !== st.screen) {
      if (st.screen === 'PLAYING') {
        focus.set(playerRuntime.pos.x, 0, playerRuntime.pos.z);
        cameraRuntime.freeLook = false;
      }
      prevScreen.current = st.screen;
    }

    let desiredZoom = cameraRuntime.targetZoom;
    if (st.screen === 'MAIN_MENU') {
      // diorama Main Menu berputar pelan (hanya di menu)
      cameraRuntime.azimuth += dt * 0.07;
      focus.lerp(menuFocus, 1 - Math.exp(-dt * 2));
      desiredZoom = 46;
    } else {
      // Bermain: sudut terkunci di 45°. Dari menu, kembali lewat putaran terpendek.
      const turns = Math.round((cameraRuntime.azimuth - CAMERA_AZIMUTH) / (Math.PI * 2));
      const target = CAMERA_AZIMUTH + turns * Math.PI * 2;
      cameraRuntime.azimuth += (target - cameraRuntime.azimuth) * (1 - Math.exp(-dt * 7));
      if (Math.abs(target - cameraRuntime.azimuth) < 1e-4) cameraRuntime.azimuth = CAMERA_AZIMUTH;

      if (cameraRuntime.snap) {
        cameraRuntime.snap = false;
        cameraRuntime.freeLook = false;
        focus.set(playerRuntime.pos.x, 0, playerRuntime.pos.z);
      }
      // Karakter mulai bergerak lagi (joystick / WASD / ketuk-jalan) → kamera kembali mengikuti
      const path = playerRuntime.path;
      const newPath = path !== lastPath.current && path.length > 0;
      lastPath.current = path;
      if (cameraRuntime.freeLook) {
        const joy = Math.hypot(inputRuntime.joyX, inputRuntime.joyY) > 0.12;
        const keys = MOVE_KEYS.some((k) => inputRuntime.keys.has(k));
        if (joy || keys || newPath || st.traveling || st.sleeping) cameraRuntime.freeLook = false;
      }
      if (st.mode === 'decor' || cameraRuntime.freeLook) {
        focus.lerp(cameraRuntime.pan, 1 - Math.exp(-dt * 12));
      } else {
        const tx = playerRuntime.pos.x;
        const tz = playerRuntime.pos.z;
        focus.x += (tx - focus.x) * (1 - Math.exp(-dt * 5));
        focus.z += (tz - focus.z) * (1 - Math.exp(-dt * 5));
        cameraRuntime.pan.set(focus.x, 0, focus.z);
      }
    }

    // zoom responsif terhadap tinggi layar
    const scale = Math.min(1.6, Math.max(0.7, sizeRef.current.height / 700));
    const zoomPx = desiredZoom * scale;
    zoomRef.current += (zoomPx - zoomRef.current) * (1 - Math.exp(-dt * 6));
    if (Math.abs(cam.zoom - zoomRef.current) > 0.001) {
      cam.zoom = zoomRef.current;
      cam.updateProjectionMatrix();
    }

    // goyang kamera kecil saat aksi berat
    let sx = 0;
    let sz = 0;
    if (cameraRuntime.shake > 0) {
      cameraRuntime.shake = Math.max(0, cameraRuntime.shake - dt);
      const s = cameraRuntime.shake * 0.35;
      sx = (Math.random() - 0.5) * s;
      sz = (Math.random() - 0.5) * s;
    }

    const az = cameraRuntime.azimuth;
    const horiz = Math.cos(ELEVATION) * DISTANCE;
    cam.position.set(focus.x + Math.sin(az) * horiz + sx, Math.sin(ELEVATION) * DISTANCE, focus.z + Math.cos(az) * horiz + sz);
    cam.lookAt(focus.x + sx, 0, focus.z + sz);
  }, 50);

  return null;
};

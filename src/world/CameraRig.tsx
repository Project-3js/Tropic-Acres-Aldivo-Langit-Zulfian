import { useFrameTask } from '../systems/FrameBus';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { cameraRuntime, playerRuntime } from '../systems/runtime';

// Kamera isometrik tinggi ala Clash of Clans (elevasi ~38°, rotasi awal 45°)
const ELEVATION = THREE.MathUtils.degToRad(38);
const DISTANCE = 60;
const MIN_ZOOM = 20;
const MAX_ZOOM = 90;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export const CameraRig = () => {
  const { camera, gl, size } = useThree();
  const focus = useMemo(() => new THREE.Vector3(20, 0, 27), []);
  const menuFocus = useMemo(() => new THREE.Vector3(20.5, 0, 27), []);
  const prevScreen = useRef<string>('MAIN_MENU');
  const zoomRef = useRef(40);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // Input: scroll, pinch, dan pan (mode dekor)
  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchStart = 0;
    let pinchZoom = cameraRuntime.targetZoom;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraRuntime.targetZoom = clampZoom(cameraRuntime.targetZoom * Math.exp(-e.deltaY * 0.0012));
    };
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
        pinchZoom = cameraRuntime.targetZoom;
      }
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, cur);
      if (pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchStart > 10) cameraRuntime.targetZoom = clampZoom(pinchZoom * (d / pinchStart));
        return;
      }
      const st = useGameStore.getState();
      if (st.mode !== 'decor' || st.screen !== 'PLAYING') return;
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const zoomPx = zoomRef.current;
      const az = cameraRuntime.azimuth;
      const rightX = Math.cos(az);
      const rightZ = -Math.sin(az);
      const fwdX = -Math.sin(az);
      const fwdZ = -Math.cos(az);
      const k = 1 / zoomPx;
      const kv = 1 / (zoomPx * Math.sin(ELEVATION));
      cameraRuntime.pan.x += -dx * k * rightX + dy * kv * fwdX;
      cameraRuntime.pan.z += -dx * k * rightZ + dy * kv * fwdZ;
      cameraRuntime.pan.x = Math.min(40, Math.max(0, cameraRuntime.pan.x));
      cameraRuntime.pan.z = Math.min(40, Math.max(0, cameraRuntime.pan.z));
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchStart = 0;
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
  }, [gl]);

  useFrameTask((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const st = useGameStore.getState();
    const cam = camera as THREE.OrthographicCamera;

    // transisi dari menu: snap indeks rotasi ke orbit terdekat
    if (prevScreen.current !== st.screen) {
      if (st.screen === 'PLAYING') {
        cameraRuntime.azimuthIndex = Math.round((cameraRuntime.azimuth - Math.PI / 4) / (Math.PI / 2));
        focus.set(playerRuntime.pos.x, 0, playerRuntime.pos.z);
      }
      prevScreen.current = st.screen;
    }

    let desiredZoom = cameraRuntime.targetZoom;
    if (st.screen === 'MAIN_MENU') {
      cameraRuntime.azimuth += dt * 0.07;
      focus.lerp(menuFocus, 1 - Math.exp(-dt * 2));
      desiredZoom = 46; // bingkai lebih dekat: lebih sedikit potongan hutan → lebih sedikit draw call
    } else {
      const targetAz = Math.PI / 4 + cameraRuntime.azimuthIndex * (Math.PI / 2);
      cameraRuntime.azimuth += (targetAz - cameraRuntime.azimuth) * (1 - Math.exp(-dt * 7));
      if (cameraRuntime.snap) {
        cameraRuntime.snap = false;
        focus.set(playerRuntime.pos.x, 0, playerRuntime.pos.z);
      }
      if (st.mode === 'decor') {
        focus.lerp(cameraRuntime.pan, 1 - Math.exp(-dt * 10));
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

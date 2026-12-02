import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { formatClock } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { useFrameTask } from '../systems/FrameBus';
import { perfRuntime } from '../systems/PerfStats';
import { envRuntime } from '../systems/runtime';
import type { GraphicsQuality } from '../types/game';

/** DPR dasar per kualitas grafis */
export const BASE_DPR: Record<GraphicsQuality, number> = { low: 0.75, medium: 0.9, high: 1.25 };
const MIN_SCALE = 0.65;
const SOFTWARE_GPU = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;

/**
 * Monitor performa + resolusi adaptif. Diperbarui tiap 500 ms langsung ke DOM (0 re-render React).
 * Bila FPS < 48 selama 2 detik, resolusi render diturunkan bertahap (min 65%);
 * bila ≥ 57 selama 6 detik, dinaikkan kembali.
 */
export const PerfMonitor = () => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const setDpr = useThree((s) => s.setDpr);
  const quality = useGameStore((s) => s.settings.quality);
  const acc = useRef({ frames: 0, t: performance.now(), low: 0, high: 0 });
  perfRuntime.gl = gl;
  perfRuntime.scene = scene;

  useEffect(() => {
    perfRuntime.scale = 1;
    acc.current.low = 0;
    acc.current.high = 0;
    setDpr(BASE_DPR[quality]);
  }, [quality, setDpr]);

  useEffect(() => {
    const ctx = gl.getContext();
    let name = '';
    try {
      const ext = ctx.getExtension('WEBGL_debug_renderer_info');
      name = String(ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
    } catch {
      name = '';
    }
    perfRuntime.gpu = name;
    perfRuntime.software = SOFTWARE_GPU.test(name);
    if (perfRuntime.software) {
      const id = window.setTimeout(() => {
        useGameStore
          .getState()
          .pushToast('Akselerasi grafis browser tampaknya mati — game digambar oleh CPU sehingga patah-patah. Aktifkan akselerasi hardware di pengaturan browser.', 'warning');
      }, 1500);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [gl]);

  useFrameTask(() => {
    const a = acc.current;
    a.frames += 1;
    const now = performance.now();
    const span = now - a.t;
    if (span < 500) return;
    a.t = now;
    const frames = a.frames;
    a.frames = 0;
    if (span > 2000) return; // tab sempat tersembunyi — abaikan sampel ini
    perfRuntime.fps = Math.round((frames * 1000) / span);
    perfRuntime.calls = gl.info.render.calls;
    perfRuntime.triangles = gl.info.render.triangles;

    // resolusi adaptif
    if (perfRuntime.fps < 48) {
      a.low += 1;
      a.high = 0;
      if (a.low >= 4 && perfRuntime.scale > MIN_SCALE) {
        perfRuntime.scale = Math.max(MIN_SCALE, perfRuntime.scale - 0.1);
        setDpr(BASE_DPR[useGameStore.getState().settings.quality] * perfRuntime.scale);
        a.low = 0;
      }
    } else if (perfRuntime.fps >= 57) {
      a.high += 1;
      a.low = 0;
      if (a.high >= 12 && perfRuntime.scale < 1) {
        perfRuntime.scale = Math.min(1, perfRuntime.scale + 0.05);
        setDpr(BASE_DPR[useGameStore.getState().settings.quality] * perfRuntime.scale);
        a.high = 0;
      }
    } else {
      a.low = 0;
      a.high = 0;
    }

    const el = perfRuntime.el;
    if (el) {
      let text = `FPS: ${perfRuntime.fps} | Calls: ${perfRuntime.calls} | Tris: ${(perfRuntime.triangles / 1000).toFixed(1)}k | Clock: ${formatClock(envRuntime.clock)}`;
      if (perfRuntime.scale < 1) text += ` | Res ${Math.round(perfRuntime.scale * 100)}%`;
      if (perfRuntime.software) text += ' | ⚠ GPU software';
      el.textContent = text;
      el.title = perfRuntime.gpu;
    }
  }, 100);
  return null;
};

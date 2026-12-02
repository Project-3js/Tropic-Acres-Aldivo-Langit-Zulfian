import { useFrame, type RootState } from '@react-three/fiber';
import { useEffect, useRef } from 'react';

// ============================================================================
// SATU loop frame terpusat. Komponen mendaftarkan tugas lewat useFrameTask();
// hanya <FrameDriver /> yang memakai useFrame. Urutan: angka kecil jalan duluan.
// ============================================================================
type FrameFn = (state: RootState, delta: number) => void;
interface Task {
  order: number;
  ref: { current: FrameFn };
}

const tasks: Task[] = [];

export const useFrameTask = (fn: FrameFn, order = 10): void => {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const t: Task = { order, ref };
    tasks.push(t);
    tasks.sort((a, b) => a.order - b.order);
    return () => {
      const i = tasks.indexOf(t);
      if (i >= 0) tasks.splice(i, 1);
    };
  }, [order]);
};

export const frameTaskCount = (): number => tasks.length;

export const FrameDriver = () => {
  useFrame((state, delta) => {
    for (let i = 0; i < tasks.length; i++) tasks[i].ref.current(state, delta);
  });
  return null;
};

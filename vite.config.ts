import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' agar build bisa dibungkus Capacitor (Android/iOS) maupun di-hosting di sub-folder.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          r3f: ['@react-three/fiber', '@react-three/drei'],
          ui: ['framer-motion', 'lucide-react'],
        },
      },
    },
  },
});

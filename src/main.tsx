import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { useGameStore } from './store/useGameStore';
import * as runtime from './systems/runtime';
import { perfRuntime } from './systems/PerfStats';
import * as weather from './systems/Weather';
import { workerRuntime } from './systems/WorkerRuntime';
import { gridOccupancy } from './systems/GridOccupancy';
import * as bulk from './systems/BulkClear';

// Hook debug hanya di mode pengembangan (untuk uji otomatis & inspeksi)
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__TA = { store: useGameStore, runtime, perf: perfRuntime, weather, workers: workerRuntime, grid: gridOccupancy, bulk };
}

const root = document.getElementById('root');
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

import { create } from 'zustand';
import type { OnlineFarmRow } from '../services/onlineFarmService';

// ============================================================================
// Status UI Kunjungan Online (sementara, TIDAK disimpan ke save).
// Identitas (kode TA-XXXX, token, waktu sinkron) ada di progress.online pada store utama.
// ============================================================================
export type OnlineSyncStatus = 'disabled' | 'idle' | 'syncing' | 'ok' | 'error' | 'offline';

interface OnlineUiState {
  status: OnlineSyncStatus;
  message: string;
  list: OnlineFarmRow[];
  listLoading: boolean;
  listError: string;
  listLoadedAt: number;
  /** kode kebun yang sedang dimuat untuk dikunjungi */
  loadingCode: string | null;
  set: (patch: Partial<Omit<OnlineUiState, 'set'>>) => void;
}

export const useOnlineStore = create<OnlineUiState>((set) => ({
  status: 'idle',
  message: '',
  list: [],
  listLoading: false,
  listError: '',
  listLoadedAt: 0,
  loadingCode: null,
  set: (patch) => set(patch),
}));

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL proyek Supabase, mis. https://abcd1234.supabase.co (kosong = mode offline) */
  readonly VITE_SUPABASE_URL?: string;
  /** anon public key proyek Supabase (aman di klien; keamanan dijaga RLS + RPC) */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

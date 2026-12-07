-- =============================================================================
-- Tropic Acres v1.10 — Kunjungan Online (Supabase)
--
-- Cara pakai: buka Supabase → SQL Editor → New query → tempel SELURUH file ini → Run.
-- Aman dijalankan ulang (idempotent): tabel/fungsi/policy dibuat ulang tanpa menghapus data.
--
-- Model keamanan (tanpa login, ramah game publik):
--   • Tabel asli TIDAK bisa disentuh langsung oleh klien (RLS aktif tanpa policy untuk anon,
--     hak akses tabel dicabut). Semua akses lewat:
--       - VIEW  public.farms_public            → baca kebun (TANPA kolom owner_token)
--       - RPC   public.upsert_farm(...)         → buat/perbarui kebun SENDIRI (wajib owner_token cocok)
--       - RPC   public.send_farm_interaction()  → kirim Like / Bantu Siram (anti-dobel 20 jam)
--       - RPC   public.claim_farm_interactions()→ pemilik mengambil kunjungan yang belum diklaim
--   • public.increment_farm_likes() hanya dipanggil dari dalam send_farm_interaction
--     (eksekusi langsung oleh anon dicabut agar Like tidak bisa di-spam).
--   • owner_token = UUID acak yang disimpan di localStorage pemain (bukan password; jangan dibagikan).
-- =============================================================================

create extension if not exists pgcrypto; -- gen_random_uuid() (sudah bawaan PG13+, aman diulang)

-- -----------------------------------------------------------------------------
-- 1) Tabel kebun
-- -----------------------------------------------------------------------------
create table if not exists public.farms (
  farm_code   text primary key,
  owner_token text not null,
  farm_name   text not null,
  level       int  not null default 1,
  day         int  not null default 1,
  likes_count int  not null default 0,
  snapshot    jsonb not null,
  updated_at  timestamptz not null default now(),
  constraint farms_code_format  check (farm_code ~ '^TA-[2-9A-HJ-NP-Z]{4}$'),
  constraint farms_name_len     check (char_length(farm_name) between 1 and 40),
  constraint farms_token_len    check (char_length(owner_token) between 16 and 64),
  constraint farms_level_range  check (level between 1 and 99),
  constraint farms_day_range    check (day between 1 and 100000),
  constraint farms_likes_pos    check (likes_count >= 0),
  constraint farms_snapshot_obj check (jsonb_typeof(snapshot) = 'object')
);

create index if not exists farms_updated_at_idx on public.farms (updated_at desc);
create index if not exists farms_name_lower_idx on public.farms (lower(farm_name));

-- -----------------------------------------------------------------------------
-- 2) Tabel interaksi kunjungan (Like / Bantu Siram)
-- -----------------------------------------------------------------------------
create table if not exists public.farm_interactions (
  id                uuid primary key default gen_random_uuid(),
  target_farm_code  text not null references public.farms(farm_code) on delete cascade,
  visitor_name      text not null,
  visitor_farm_code text,
  action_type       text not null check (action_type in ('like', 'water')),
  claimed           boolean not null default false,
  created_at        timestamptz not null default now(),
  constraint interactions_name_len check (char_length(visitor_name) between 1 and 40)
);

create index if not exists farm_interactions_target_idx
  on public.farm_interactions (target_farm_code, claimed, created_at desc);

-- -----------------------------------------------------------------------------
-- 3) RLS: aktif, TANPA policy untuk anon/authenticated → akses langsung ke tabel ditolak.
--    (Supabase memberi hak default ke anon pada tabel baru; dicabut eksplisit di bawah.)
-- -----------------------------------------------------------------------------
alter table public.farms enable row level security;
alter table public.farm_interactions enable row level security;

revoke all on table public.farms from anon, authenticated;
revoke all on table public.farm_interactions from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4) View publik: kolom aman saja (owner_token TIDAK pernah terekspos)
-- -----------------------------------------------------------------------------
create or replace view public.farms_public as
  select
    f.farm_code,
    f.farm_name,
    f.level,
    f.day,
    f.likes_count,
    coalesce(f.snapshot -> 'featured', '[]'::jsonb) as featured,
    f.snapshot,
    f.updated_at
  from public.farms f;

-- view ini sengaja berjalan dengan hak pemiliknya (melewati RLS tabel) → HANYA boleh SELECT
revoke all on public.farms_public from anon, authenticated;
grant select on public.farms_public to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5) RPC: tambah Like (internal — tidak bisa dipanggil langsung oleh klien)
-- -----------------------------------------------------------------------------
create or replace function public.increment_farm_likes(p_farm_code text)
returns int
language sql
security definer
set search_path = public
as $$
  update public.farms
     set likes_count = likes_count + 1
   where farm_code = p_farm_code
  returning likes_count;
$$;

revoke all on function public.increment_farm_likes(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6) RPC: buat / perbarui kebun sendiri (verifikasi owner_token)
--    Mengembalikan {"likes_count": n}. Error:
--      farm_code_taken → kode sudah dipakai token lain (klien membuat kode baru)
--      invalid_*       → data tidak valid
-- -----------------------------------------------------------------------------
create or replace function public.upsert_farm(
  p_farm_code   text,
  p_owner_token text,
  p_farm_name   text,
  p_level       int,
  p_day         int,
  p_snapshot    jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row   public.farms%rowtype;
  v_name  text := left(btrim(coalesce(p_farm_name, '')), 40);
begin
  if p_farm_code is null or p_farm_code !~ '^TA-[2-9A-HJ-NP-Z]{4}$' then
    raise exception 'invalid_farm_code';
  end if;
  if p_owner_token is null or char_length(p_owner_token) not between 16 and 64 then
    raise exception 'invalid_owner_token';
  end if;
  if v_name = '' then
    raise exception 'invalid_farm_name';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' or pg_column_size(p_snapshot) > 200000 then
    raise exception 'invalid_snapshot';
  end if;

  select * into v_row from public.farms where farm_code = p_farm_code for update;

  if not found then
    insert into public.farms (farm_code, owner_token, farm_name, level, day, snapshot)
    values (p_farm_code, p_owner_token, v_name,
            least(greatest(coalesce(p_level, 1), 1), 99),
            least(greatest(coalesce(p_day, 1), 1), 100000),
            p_snapshot)
    returning * into v_row;
    return jsonb_build_object('likes_count', v_row.likes_count, 'created', true);
  end if;

  if v_row.owner_token <> p_owner_token then
    raise exception 'farm_code_taken';
  end if;

  -- rem ringan: abaikan unggahan beruntun < 5 detik (klien sudah throttle 20 detik)
  if v_row.updated_at > now() - interval '5 seconds' then
    return jsonb_build_object('likes_count', v_row.likes_count, 'created', false, 'skipped', true);
  end if;

  update public.farms
     set farm_name  = v_name,
         level      = least(greatest(coalesce(p_level, 1), 1), 99),
         day        = least(greatest(coalesce(p_day, 1), 1), 100000),
         snapshot   = p_snapshot,
         updated_at = now()
   where farm_code = p_farm_code
  returning * into v_row;

  return jsonb_build_object('likes_count', v_row.likes_count, 'created', false);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7) RPC: kirim interaksi Like / Bantu Siram ke kebun teman
--    • 1× per 20 jam per pengunjung (kode kebun, atau nama bila tanpa kode) per jenis per kebun
--    • tidak bisa ke kebun sendiri, maks. 300 interaksi belum diklaim per kebun (anti-banjir)
--    Mengembalikan {"accepted": bool, "likes_count": n}
-- -----------------------------------------------------------------------------
create or replace function public.send_farm_interaction(
  p_target_code       text,
  p_visitor_name      text,
  p_visitor_farm_code text,
  p_action            text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_likes   int;
  v_name    text := left(btrim(coalesce(p_visitor_name, '')), 40);
  v_code    text := nullif(btrim(coalesce(p_visitor_farm_code, '')), '');
  v_pending int;
begin
  if p_action not in ('like', 'water') then
    raise exception 'invalid_action';
  end if;
  if v_name = '' then
    raise exception 'invalid_visitor_name';
  end if;
  if v_code is not null and v_code !~ '^TA-[2-9A-HJ-NP-Z]{4}$' then
    v_code := null;
  end if;
  if v_code is not null and v_code = p_target_code then
    raise exception 'self_visit';
  end if;

  select likes_count into v_likes from public.farms where farm_code = p_target_code;
  if not found then
    raise exception 'farm_not_found';
  end if;

  -- anti-dobel: pengunjung yang sama, jenis yang sama, dalam 20 jam terakhir
  if exists (
    select 1 from public.farm_interactions i
     where i.target_farm_code = p_target_code
       and i.action_type = p_action
       and coalesce(i.visitor_farm_code, 'nama:' || lower(i.visitor_name)) = coalesce(v_code, 'nama:' || lower(v_name))
       and i.created_at > now() - interval '20 hours'
  ) then
    return jsonb_build_object('accepted', false, 'likes_count', v_likes);
  end if;

  select count(*) into v_pending from public.farm_interactions
   where target_farm_code = p_target_code and claimed = false;
  if v_pending >= 300 then
    raise exception 'too_many_pending';
  end if;

  insert into public.farm_interactions (target_farm_code, visitor_name, visitor_farm_code, action_type)
  values (p_target_code, v_name, v_code, p_action);

  if p_action = 'like' then
    v_likes := public.increment_farm_likes(p_target_code);
  end if;

  return jsonb_build_object('accepted', true, 'likes_count', v_likes);
end;
$$;

-- -----------------------------------------------------------------------------
-- 8) RPC: pemilik mengambil kunjungan yang belum diklaim (sekaligus menandai claimed = true)
--    Mengembalikan {"likes_count": n, "items": [{visitor_name, visitor_farm_code, action_type, created_at}]}
--    Interaksi yang sudah diklaim > 30 hari dibersihkan otomatis (hemat kuota).
-- -----------------------------------------------------------------------------
create or replace function public.claim_farm_interactions(p_farm_code text, p_owner_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_likes int;
  v_items jsonb;
begin
  select owner_token, likes_count into v_token, v_likes from public.farms where farm_code = p_farm_code;
  if not found then
    raise exception 'farm_not_found';
  end if;
  if v_token <> coalesce(p_owner_token, '') then
    raise exception 'not_owner';
  end if;

  with taken as (
    update public.farm_interactions
       set claimed = true
     where target_farm_code = p_farm_code
       and claimed = false
    returning visitor_name, visitor_farm_code, action_type, created_at
  )
  select coalesce(
           jsonb_agg(jsonb_build_object(
             'visitor_name', visitor_name,
             'visitor_farm_code', visitor_farm_code,
             'action_type', action_type,
             'created_at', created_at
           ) order by created_at),
           '[]'::jsonb)
    into v_items
    from taken;

  delete from public.farm_interactions
   where target_farm_code = p_farm_code
     and claimed = true
     and created_at < now() - interval '30 days';

  return jsonb_build_object('likes_count', v_likes, 'items', v_items);
end;
$$;

-- -----------------------------------------------------------------------------
-- 9) Hak eksekusi RPC publik (anon = pemain tanpa login)
-- -----------------------------------------------------------------------------
revoke all on function public.upsert_farm(text, text, text, int, int, jsonb) from public;
revoke all on function public.send_farm_interaction(text, text, text, text) from public;
revoke all on function public.claim_farm_interactions(text, text) from public;

grant execute on function public.upsert_farm(text, text, text, int, int, jsonb) to anon, authenticated;
grant execute on function public.send_farm_interaction(text, text, text, text) to anon, authenticated;
grant execute on function public.claim_farm_interactions(text, text) to anon, authenticated;

-- Selesai. Uji cepat (opsional, di SQL Editor):
--   select public.upsert_farm('TA-AB23', 'token-uji-1234567890', 'Kebun Uji', 3, 5, '{"v":1,"featured":["tomat"]}');
--   select * from public.farms_public;
--   delete from public.farms where farm_code = 'TA-AB23';

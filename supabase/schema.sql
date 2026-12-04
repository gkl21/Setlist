-- Setlist app: database setup.
-- Paste all of this into Supabase > SQL Editor > New query, then click Run.
-- Safe to run again: it only creates things that are missing and replaces the functions.
-- Then set the passcode for creating bands with supabase/set-passcode.sql.

create extension if not exists pgcrypto;

create sequence if not exists record_rev;

create table if not exists bands (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  code       text not null unique,
  prefs      jsonb not null default '{}'::jsonb,
  rev        bigint not null default nextval('record_rev'),
  created_at timestamptz not null default now()
);

-- One table for members, songs and set lists. Each record is stored as JSON,
-- so new fields can be added in the app without changing the database.
create table if not exists records (
  id         uuid primary key,
  band_id    uuid not null references bands(id) on delete cascade,
  kind       text not null check (kind in ('member', 'song', 'setlist')),
  data       jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  rev        bigint not null default nextval('record_rev'),
  updated_at timestamptz not null default now()
);

create index if not exists records_band_rev on records (band_id, rev);

-- Lock the tables. The app can only use the functions below.
alter table bands   enable row level security;
alter table records enable row level security;
revoke all on bands, records from anon, authenticated;
revoke all on sequence record_rev from anon, authenticated;

-- Makes a code like WILD-FERN-4821.
create or replace function make_band_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  words text[] := array[
    'AMBER','ANVIL','ARROW','ASPEN','ATLAS','BANJO','BASIL','BATON','BAYOU','BEACON',
    'BIRCH','BISON','BLAZE','BLUFF','BRASS','BRAVO','BRICK','BROOK','CABIN','CACTUS',
    'CANOE','CEDAR','CHALK','CHORD','CIDER','CLOUD','COBRA','COMET','CORAL','CRANE',
    'CREEK','CROWN','DELTA','DINGO','DRIFT','DUNES','EAGLE','EMBER','FABLE','FALCON',
    'FERN','FIDDLE','FINCH','FLARE','FLINT','FORGE','FOX','GECKO','GHOST','GLADE',
    'GRAIN','GROVE','HAVEN','HAWK','HAZEL','HERON','HONEY','IVORY','JADE','JAZZ',
    'KOALA','LARK','LEMON','LOTUS','LUNAR','MAPLE','MARSH','MESA','MOOSE','NEON',
    'NOVA','OAK','OCEAN','OLIVE','ONYX','ORBIT','OTTER','PANDA','PEARL','PINE',
    'PIXEL','PLUM','POLAR','QUAIL','RAVEN','REEF','RIDGE','RIVER','ROBIN','ROCKET',
    'SAGE','SHALE','SPARK','STONE','STORM','TIGER','TULIP','VELVET','WILD','WREN'];
  b bytea;
  v_code text;
begin
  loop
    b := gen_random_bytes(4);
    v_code := words[1 + get_byte(b, 0) % 100] || '-' ||
            words[1 + get_byte(b, 1) % 100] || '-' ||
            lpad(((get_byte(b, 2) * 256 + get_byte(b, 3)) % 10000)::text, 4, '0');
    exit when not exists (select 1 from bands where bands.code = v_code);
  end loop;
  return v_code;
end $$;

create or replace function band_json(b bands) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', b.id, 'name', b.name, 'code', b.code, 'prefs', b.prefs);
$$;

-- Creating a band needs the owner's passcode. Only a bcrypt hash of it is stored.
create table if not exists app_settings (
  id          int primary key default 1 check (id = 1),
  create_hash text
);
alter table app_settings enable row level security;
revoke all on app_settings from anon, authenticated;

drop function if exists create_band(text);

create or replace function create_band(p_name text, p_passcode text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare b bands; h text;
begin
  select create_hash into h from app_settings where id = 1;
  if h is null then
    raise exception 'Band creation is locked. The app owner needs to set a passcode.';
  end if;
  if p_passcode is null or crypt(p_passcode, h) <> h then
    perform pg_sleep(1);  -- slows down guessing
    raise exception 'Wrong passcode';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Band name is required';
  end if;
  insert into bands (name, code) values (left(trim(p_name), 80), make_band_code())
  returning * into b;
  return band_json(b);
end $$;

create or replace function join_band(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bands;
begin
  select * into b from bands where code = upper(trim(p_code));
  if not found then return null; end if;
  return band_json(b);
end $$;

-- Sends this device's queued changes and returns everything that changed
-- since the device last synced (p_since = the highest rev it has seen).
-- The latest change to reach the server wins.
create or replace function sync(p_code text, p_changes jsonb, p_since bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  b bands;
  c jsonb;
  out_records jsonb;
  max_rev bigint;
begin
  select * into b from bands where code = upper(trim(p_code));
  if not found then
    raise exception 'Band code not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_changes) = 'array' and jsonb_array_length(p_changes) > 500 then
    raise exception 'Too many changes in one sync';
  end if;

  for c in select * from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb)) loop
    if c->>'kind' = 'band' then
      update bands set
        name  = coalesce(nullif(left(trim(c->'data'->>'name'), 80), ''), name),
        prefs = coalesce(c->'data'->'prefs', prefs),
        rev   = nextval('record_rev')
      where id = b.id;
    elsif c->>'kind' in ('member', 'song', 'setlist') then
      insert into records as r (id, band_id, kind, data, deleted_at)
      values (
        (c->>'id')::uuid, b.id, c->>'kind', coalesce(c->'data', '{}'::jsonb),
        case when (c->>'deleted')::boolean then now() end)
      on conflict (id) do update set
        data       = excluded.data,
        deleted_at = case when (c->>'deleted')::boolean then coalesce(r.deleted_at, now()) end,
        rev        = nextval('record_rev'),
        updated_at = now()
      where r.band_id = b.id;  -- never touch another band's record
    end if;
  end loop;

  -- Empty the Bin: anything deleted more than 30 days ago.
  delete from records where band_id = b.id and deleted_at < now() - interval '30 days';

  select * into b from bands where id = b.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'kind', kind, 'data', data,
           'deleted_at', deleted_at, 'rev', rev) order by rev), '[]'::jsonb),
         coalesce(max(rev), 0)
    into out_records, max_rev
    from records
   where band_id = b.id and rev > coalesce(p_since, 0);

  return jsonb_build_object(
    'band', band_json(b),
    'records', out_records,
    'rev', greatest(max_rev, coalesce(p_since, 0)),
    'server_time', now());
end $$;

revoke all on function make_band_code() from public, anon, authenticated;
revoke all on function band_json(bands) from public, anon, authenticated;
grant execute on function create_band(text, text) to anon, authenticated;
grant execute on function join_band(text) to anon, authenticated;
grant execute on function sync(text, jsonb, bigint) to anon, authenticated;

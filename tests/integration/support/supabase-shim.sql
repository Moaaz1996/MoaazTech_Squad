-- Test-only stand-in for the parts of a Supabase database that the migrations rely on.
-- On real Supabase (local CLI stack, staging, production) these objects already exist and this file is
-- never applied. It mirrors Supabase's definitions closely enough for migration and RLS tests in PGlite.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema if not exists auth;
create schema if not exists extensions;
grant usage on schema public, extensions to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  email_confirmed_at timestamptz,  -- RULE-046: verified address (Supabase sets it on confirmation)
  created_at timestamptz default now()
);

-- Same contract as Supabase's auth.uid(): the `sub` claim of the request JWT.
create function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Same contract as Supabase's auth.jwt(): all claims of the request JWT (e.g. `aal`, SEC-001).
create function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;
grant execute on function auth.jwt() to anon, authenticated, service_role;

-- Supabase Realtime (ADR-017): the table Broadcast authorisation policies are written on, and the function
-- returning the topic being joined (Realtime sets it per connection; tests set `realtime.topic`).
create schema if not exists realtime;
create table realtime.messages (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  extension text not null,
  event text,
  payload jsonb,
  private boolean default false,
  inserted_at timestamptz not null default now()
);
alter table realtime.messages enable row level security;
create function realtime.topic() returns text
language sql stable
as $$ select nullif(current_setting('realtime.topic', true), '') $$;
grant usage on schema realtime to anon, authenticated, service_role;
grant execute on function realtime.topic() to public;

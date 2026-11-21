-- =====================================================================================================
-- Slice 1 (foundation): sign-in state, sessions, re-authentication, OpenRouter PKCE binding,
-- one connection per purpose and role.
-- Design: ADR-004 (auth), ADR-010 (AI connections), ADR-014 (encryption), api-documentation.md API-002..020.
-- All tables are in `ops` (server only): RLS on, no grants to client roles.
-- =====================================================================================================

-- Sessions (RULE-065): the browser holds an opaque random token in the HttpOnly `msq_session` cookie;
-- only its SHA-256 hash is stored.
alter table ops.user_session
  add column token_hash text,
  add column ip_hash    text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
  add column user_agent text check (user_agent is null or char_length(user_agent) <= 120);
create unique index user_session_token_uk on ops.user_session (token_hash) where token_hash is not null;

-- Sign-in challenge between the password step (API-002) and the second factor (API-003 / API-004 / API-005).
-- Valid 5 minutes. The Supabase Auth AAL1 access token needed for the TOTP calls is stored sealed
-- (AES-256-GCM envelope, ADR-014), never in clear.
create table ops.auth_challenge (
  id                 uuid primary key default gen_random_uuid(),
  token_hash         text not null,
  account_id         uuid not null references public.account (id) on delete cascade,
  user_id            uuid not null references public.app_user (id) on delete cascade,
  provider_session   bytea not null,
  enroll_factor_id   text,                 -- set by API-004 until confirmed by API-005
  expires_at         timestamptz not null,
  used_at            timestamptz,
  created_at         timestamptz not null default now(),
  constraint auth_challenge_token_uk unique (token_hash)
);
create index auth_challenge_expiry_idx on ops.auth_challenge (expires_at);

-- RULE-066: sign-in locked for 15 minutes after 5 failures in 15 minutes (per account, keyed by e-mail hash).
create table ops.auth_lockout (
  email_hash    text primary key,
  locked_until  timestamptz not null,
  updated_at    timestamptz not null default now()
);

-- API-007: short-lived re-authentication grant (5 minutes) bound to one session.
create table ops.reauth_grant (
  token_hash  text primary key,
  session_id  uuid not null references ops.user_session (id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

-- API-016/017: OpenRouter PKCE state is bound to the session and remembers the requested purpose and role.
alter table ops.oauth_pkce_state
  add column session_id uuid references ops.user_session (id) on delete cascade,
  add column purpose    text check (purpose in ('chat', 'speech', 'embedding')),
  add column role       text check (role in ('primary', 'backup'));

-- API-015: "only one connection per purpose and role". Deferrable so a primary/backup swap (API-018) can run
-- in one transaction.
alter table public.ai_connection
  add constraint ai_connection_purpose_role_uk unique (account_id, purpose, role) deferrable initially deferred;

-- Same protections as every other ops table (ADR-014, ADR-016).
alter table ops.auth_challenge enable row level security;
alter table ops.auth_lockout enable row level security;
alter table ops.reauth_grant enable row level security;
revoke all on ops.auth_challenge, ops.auth_lockout, ops.reauth_grant from anon, authenticated;
grant all on ops.auth_challenge, ops.auth_lockout, ops.reauth_grant to service_role;

create trigger auth_lockout_set_updated_at before update on ops.auth_lockout
  for each row execute function app.set_updated_at();

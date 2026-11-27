-- Slice 8: Telegram channel (US-041, US-043, US-045; FR-043, FR-045, FR-047, FR-048; ADR-012, ADR-015).
-- channel_link, link_code, unlinked_contact and inbound_event exist since the initial schema; this migration adds
-- the Telegram conversation thread of a link, one active link per account, the inbound queue processed by the job
-- runner and the pending confirmations shown with Telegram buttons.

-- The web thread that holds the Telegram conversation (US-043: "saved in a web thread"). A purged thread clears it;
-- the next message starts a new thread.
alter table public.channel_link
  add column thread_id uuid,
  add constraint channel_link_thread_fk
    foreign key (thread_id, account_id) references public.thread (id, account_id) on delete set null (thread_id);

-- v1: one active Telegram link per account (a new link replaces the old one). Unique per external user stays
-- global (initial schema), so one bot can serve many accounts in v2.
create unique index channel_link_account_active_uk on public.channel_link (account_id, channel) where status = 'active';
create index link_code_account_idx on public.link_code (account_id, channel) where used_at is null;
create index inbound_event_received_idx on public.inbound_event (received_at);

-- Inbound messages and button presses of linked chats, waiting for the `telegram.inbound` job (ADR-012: the
-- webhook only acknowledges and enqueues). Job payloads hold ids only (data-model.md §6), so the text waits here
-- and the row is deleted once processed (rows left by a dead job are purged by the nightly housekeeping).
create table ops.channel_inbound (
  id                   uuid primary key default gen_random_uuid(),
  account_id           uuid not null references public.account (id) on delete cascade,
  link_id              uuid not null references public.channel_link (id) on delete cascade,
  kind                 text not null check (kind in ('message', 'callback')),
  text                 text check (text is null or char_length(text) <= 10000),
  callback_id          text check (callback_id is null or char_length(callback_id) <= 100),
  callback_data        text check (callback_data is null or octet_length(callback_data) <= 64),
  telegram_message_id  bigint,
  created_at           timestamptz not null default now()
);
create index channel_inbound_account_idx on ops.channel_inbound (account_id, created_at);

-- Pending confirmations offered with Telegram buttons (RULE-032): an ambiguous reminder time and a tracking task
-- card. Button data carries only this id and the choice (Telegram allows 64 bytes). Valid one hour, used once.
create table ops.channel_action (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.account (id) on delete cascade,
  link_id     uuid not null references public.channel_link (id) on delete cascade,
  kind        text not null check (kind in ('reminder', 'tracking')),
  payload     jsonb not null,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint channel_action_expiry check (expires_at > created_at)
);
create index channel_action_expiry_idx on ops.channel_action (account_id, expires_at);

alter table ops.channel_inbound enable row level security;
alter table ops.channel_action enable row level security;
revoke all on ops.channel_inbound, ops.channel_action from anon, authenticated;
grant all on ops.channel_inbound, ops.channel_action to service_role;

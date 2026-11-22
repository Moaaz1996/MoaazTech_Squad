-- =====================================================================================================
-- Slice 2 (agents): model-list cache for API-021.
-- Design: ADR-010 (AI gateway), api-documentation.md API-021 ("Cached for 1 hour per connection").
-- Server only (ops): RLS on, no grants to client roles. Agents, aliases and instruction versions already
-- exist in the initial schema (RULE-006, RULE-047, RULE-067).
-- =====================================================================================================

-- One row per connection: the provider's model list as returned by API-021, stored as {"items": [...]}
-- (ids, names, context window, tool support). No keys and no owner content. Deleted with the connection.
create table ops.model_list_cache (
  connection_id  uuid primary key,
  account_id     uuid not null,
  models         jsonb not null check (coalesce(jsonb_typeof(models -> 'items'), '') = 'array'),
  fetched_at     timestamptz not null,
  foreign key (connection_id, account_id) references public.ai_connection (id, account_id) on delete cascade
);

alter table ops.model_list_cache enable row level security;
revoke all on ops.model_list_cache from anon, authenticated;
grant all on ops.model_list_cache to service_role;

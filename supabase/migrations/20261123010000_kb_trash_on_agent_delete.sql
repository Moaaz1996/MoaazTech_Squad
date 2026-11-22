-- =====================================================================================================
-- Slice 2 (agents), owner decision 2026-11-22 (OQ-5, option b): when the owner deletes a custom agent,
-- Knowledge Base items that only that agent could see go to the Trash (RULE-064: kept 30 days, restorable).
-- Design: api-documentation.md API-030 ("KB items scoped to it are kept"), RULE-017, RULE-064.
-- =====================================================================================================

-- RULE-017 applies to live items. A trashed item may keep scope "agents" with no agent left (its only agent
-- was deleted); it is not used by any agent while in the Trash (RULE-064).
create or replace function app.check_kb_scope(p_kb_item uuid) returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.kb_item k
    where k.id = p_kb_item
      and k.trashed_at is null
      and k.scope = 'agents'
      and not exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = k.id)
  ) then
    raise exception using errcode = 'check_violation', message = 'KB_SCOPE_REQUIRES_AGENTS', hint = 'RULE-017';
  end if;
end
$$;

-- Restoring such an item (trashed_at back to null): RULE-017 knows only "shared" or "assigned to named
-- agents", so an item with no agent left comes back as shared. The owner can then assign it again.
create function app.kb_item_restore_scope() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trashed_at is null and old.trashed_at is not null and new.scope = 'agents'
     and not exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = new.id) then
    new.scope := 'shared';
  end if;
  return new;
end
$$;
create trigger kb_item_restore_scope
  before update of trashed_at on public.kb_item
  for each row execute function app.kb_item_restore_scope();

-- Restores that make an item live again are checked for RULE-017 at commit, like scope changes.
create constraint trigger kb_item_restore_agents_required
  after update of trashed_at on public.kb_item
  deferrable initially deferred
  for each row when (new.trashed_at is null)
  execute function app.kb_item_scope_trigger();

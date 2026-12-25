-- CR-026, build 2 (RULE-158, RULE-126, RULE-076; EC-312..EC-314; ADR-030, amendment). Own knowledge, shared by hand.
--   1. Who a shared item or file is for: `kb_item_member`, `document_member`; `agent_lost_kept` for EC-312.
--   2. New knowledge in an organization is private to the person who adds it; what was there stays shared.
--   3. Everybody reads and writes the own knowledge; owner and admins may only delete or narrow what others share.
--   4. Only `app.set_knowledge_sharing` changes who sees something.
-- No data is deleted.

-- -----------------------------------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------------------------------
create table public.kb_item_member (
  account_id  uuid not null,
  kb_item_id  uuid not null,
  user_id     uuid not null,
  created_at  timestamptz not null default now(),
  primary key (kb_item_id, user_id),
  foreign key (kb_item_id, account_id) references public.kb_item (id, account_id) on delete cascade,
  foreign key (account_id, user_id) references public.membership (account_id, user_id) on delete cascade
);
create index kb_item_member_user_idx on public.kb_item_member (account_id, user_id);
create table public.document_member (
  account_id   uuid not null,
  document_id  uuid not null,
  user_id      uuid not null,
  created_at   timestamptz not null default now(),
  primary key (document_id, user_id),
  foreign key (document_id, account_id) references public.document (id, account_id) on delete cascade,
  foreign key (account_id, user_id) references public.membership (account_id, user_id) on delete cascade
);
create index document_member_user_idx on public.document_member (account_id, user_id);

-- EC-312: the person was asked about knowledge of agents that are gone, and keeps this one.
alter table public.kb_item add column agent_lost_kept boolean not null default false;
alter table public.document add column agent_lost_kept boolean not null default false;

-- Identical bytes are reused only among the own files (RULE-011); two people may keep the same file.
drop index public.document_knowledge_sha256_uk;
create unique index document_knowledge_sha256_uk on public.document (account_id, owner_user_id, sha256)
  where purpose = 'knowledge';

-- An item always belongs to the person of its file, and is seen by the same people.
update public.kb_item k set owner_user_id = d.owner_user_id, share_scope = d.share_scope
  from public.document d
  where d.id = k.source_document_id and (k.owner_user_id, k.share_scope) is distinct from (d.owner_user_id, d.share_scope);

-- -----------------------------------------------------------------------------------------------------
-- 2. Who may do what
-- -----------------------------------------------------------------------------------------------------
-- The content: its creator; of somebody who left the team, the owner and the admins.
create function app.may_change_knowledge(p_owner uuid, p_share text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_owner = (select app.current_user_id())
    or (p_share <> 'private' and (select app.current_member_role()) in ('owner', 'admin')
        and not exists (select 1 from public.membership m
                        where m.account_id = (select app.current_account()) and m.user_id = p_owner and m.state = 'active'))
$$;

-- What others share with the person of the request, for an agent this person can use (EC-313).
create function app.my_agents() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select g.id from public.agent g join app.current_account_agents() v on v.agent_id = g.id
  where g.chosen_at is not null and app.agent_available(g.id)
$$;
create function app.kb_items_shared_with_me() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select k.id from public.kb_item k
  where k.account_id = (select app.current_account()) and k.share_scope <> 'private'
    and (k.share_scope = 'account' or exists (select 1 from public.kb_item_member m
           where m.kb_item_id = k.id and m.user_id = (select app.current_user_id())))
    and (k.scope = 'shared' or exists (select 1 from public.kb_item_agent ka
           where ka.kb_item_id = k.id and ka.agent_id in (select app.my_agents())))
$$;
create function app.documents_shared_with_me() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select d.id from public.document d
  where d.account_id = (select app.current_account()) and d.purpose = 'knowledge' and d.share_scope <> 'private'
    and (d.share_scope = 'account' or exists (select 1 from public.document_member m
           where m.document_id = d.id and m.user_id = (select app.current_user_id())))
    and (d.access_scope = 'shared' or exists (select 1 from public.document_agent da
           where da.document_id = d.id and da.agent_id in (select app.my_agents())))
$$;

-- The people somebody can share with. A member sees names only here; a person without a name is shown by the address.
create function app.team_people() returns table (user_id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, coalesce(nullif(btrim(u.display_name), ''), u.email)
  from public.membership m
  join public.account a on a.id = m.account_id and a.type = 'organization'
  join public.app_user u on u.id = m.user_id
  where m.account_id = (select app.current_account()) and m.state = 'active'
  order by 2, 1
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. Policies
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['kb_item', 'kb_item_agent', 'document'] loop
    execute format('drop policy %I on public.%I', t || '_admin_insert', t);
    execute format('drop policy %I on public.%I', t || '_admin_update', t);
    execute format('drop policy %I on public.%I', t || '_admin_delete', t);
  end loop;
end
$$;

drop policy kb_item_tenant on public.kb_item;
create policy kb_item_tenant_select on public.kb_item for select to msq_app
  using (account_id = (select app.current_account())
         and (owner_user_id = (select app.current_user_id())
              or (share_scope <> 'private' and ((select app.current_member_role()) in ('owner', 'admin')
                                                or id in (select app.kb_items_shared_with_me())))));
create policy kb_item_tenant_insert on public.kb_item for insert to msq_app
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy kb_item_tenant_update on public.kb_item for update to msq_app
  using (account_id = (select app.current_account())
         and (owner_user_id = (select app.current_user_id())
              or (share_scope <> 'private' and (select app.current_member_role()) in ('owner', 'admin'))))
  with check (account_id = (select app.current_account())
              and (owner_user_id = (select app.current_user_id())
                   or (share_scope <> 'private' and (select app.current_member_role()) in ('owner', 'admin'))));
create policy kb_item_tenant_delete on public.kb_item for delete to msq_app
  using (account_id = (select app.current_account())
         and (owner_user_id = (select app.current_user_id())
              or (share_scope <> 'private' and (select app.current_member_role()) in ('owner', 'admin'))));

drop policy document_tenant on public.document;
create policy document_tenant_select on public.document for select to msq_app
  using (account_id = (select app.current_account())
         and (owner_user_id = (select app.current_user_id())
              or (purpose = 'knowledge' and share_scope <> 'private'
                  and ((select app.current_member_role()) in ('owner', 'admin')
                       or id in (select app.documents_shared_with_me())))));
create policy document_tenant_insert on public.document for insert to msq_app
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy document_tenant_update on public.document for update to msq_app
  using (account_id = (select app.current_account())
         and (owner_user_id = (select app.current_user_id())
              or (purpose = 'knowledge' and share_scope <> 'private'
                  and (select app.current_member_role()) in ('owner', 'admin'))))
  with check (account_id = (select app.current_account())
              and (owner_user_id = (select app.current_user_id())
                   or (purpose = 'knowledge' and share_scope <> 'private'
                       and (select app.current_member_role()) in ('owner', 'admin'))));
create policy document_tenant_delete on public.document for delete to msq_app
  using (account_id = (select app.current_account())
         and (owner_user_id = (select app.current_user_id())
              or (purpose = 'knowledge' and share_scope <> 'private'
                  and (select app.current_member_role()) in ('owner', 'admin'))));

-- The rows of an item or a file: seen by who sees it (its own policy decides), changed by who may change its content.
drop policy kb_item_agent_tenant on public.kb_item_agent;
create policy kb_item_agent_tenant_select on public.kb_item_agent for select to msq_app
  using (account_id = (select app.current_account())
         and exists (select 1 from public.kb_item k where k.id = kb_item_id));
drop policy document_agent_tenant on public.document_agent;
create policy document_agent_tenant_select on public.document_agent for select to msq_app
  using (account_id = (select app.current_account())
         and exists (select 1 from public.document d where d.id = document_id));
drop policy document_chunk_tenant on public.document_chunk;
create policy document_chunk_tenant_select on public.document_chunk for select to msq_app
  using (account_id = (select app.current_account())
         and exists (select 1 from public.document d where d.id = document_id));
do $$
declare
  r record;
  allowed text;
begin
  for r in select * from (values ('kb_item_agent', 'kb_item', 'kb_item_id'), ('document_agent', 'document', 'document_id'),
                                 ('document_chunk', 'document', 'document_id')) as v (tab, parent, col)
  loop
    allowed := format('account_id = (select app.current_account()) and exists (select 1 from public.%I x where x.id = %I '
                      || 'and app.may_change_knowledge(x.owner_user_id, x.share_scope))', r.parent, r.col);
    execute format('create policy %I on public.%I for insert to msq_app with check (%s)', r.tab || '_tenant_insert', r.tab, allowed);
    execute format('create policy %I on public.%I for update to msq_app using (%s) with check (%s)',
                   r.tab || '_tenant_update', r.tab, allowed, allowed);
    execute format('create policy %I on public.%I for delete to msq_app using (%s)', r.tab || '_tenant_delete', r.tab, allowed);
  end loop;
end
$$;

-- Who something is shared with: the creator, the owner and the admins see all, another member only the own row. Written by
-- the function below.
create policy kb_item_member_tenant_select on public.kb_item_member for select to msq_app
  using (account_id = (select app.current_account())
         and (user_id = (select app.current_user_id())
              or exists (select 1 from public.kb_item k where k.id = kb_item_id
                           and (k.owner_user_id = (select app.current_user_id())
                                or (select app.current_member_role()) in ('owner', 'admin')))));
create policy document_member_tenant_select on public.document_member for select to msq_app
  using (account_id = (select app.current_account())
         and (user_id = (select app.current_user_id())
              or exists (select 1 from public.document d where d.id = document_id
                           and (d.owner_user_id = (select app.current_user_id())
                                or (select app.current_member_role()) in ('owner', 'admin')))));
-- "Delete everything" (RULE-093) removes the rows of the items it removes.
create policy kb_item_member_tenant_delete on public.kb_item_member for delete to msq_app
  using (account_id = (select app.current_account())
         and exists (select 1 from public.kb_item k where k.id = kb_item_id
                       and app.may_change_knowledge(k.owner_user_id, k.share_scope)));
create policy document_member_tenant_delete on public.document_member for delete to msq_app
  using (account_id = (select app.current_account())
         and exists (select 1 from public.document d where d.id = document_id
                       and app.may_change_knowledge(d.owner_user_id, d.share_scope)));

do $$
declare
  t text;
begin
  foreach t in array array['kb_item_member', 'document_member'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create policy %I on public.%I as restrictive for all to authenticated '
                   || 'using ((select auth.jwt() ->> ''aal'') = ''aal2'') with check ((select auth.jwt() ->> ''aal'') = ''aal2'')',
                   t || '_require_aal2', t);
    execute format('grant select, delete on public.%I to msq_app', t);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. Triggers: what the app writes is private first, and only the function below changes who sees it
-- -----------------------------------------------------------------------------------------------------
create function app.knowledge_new() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Without a person (migrations, clean-up) the given value stays; a person's new knowledge is private in every role.
  if current_user <> 'msq_app' and app.current_user_id() is null then return new; end if;
  new.share_scope := case when exists (select 1 from public.account a
                                       where a.id = new.account_id and a.type = 'organization') then 'private' else 'account' end;
  return new;
end
$$;
create trigger document_new before insert on public.document for each row execute function app.knowledge_new();

-- An item from a file is seen by the people of the file. The lock on the file makes "Stop sharing" wait for this item, or
-- this item wait for it, so no item keeps an older choice.
create function app.kb_item_new() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user <> 'msq_app' and app.current_user_id() is null then return new; end if;
  if new.source_document_id is not null then
    select d.share_scope into new.share_scope from public.document d where d.id = new.source_document_id for share;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  else
    new.share_scope := case when exists (select 1 from public.account a
                                         where a.id = new.account_id and a.type = 'organization') then 'private' else 'account' end;
  end if;
  return new;
end
$$;
create trigger kb_item_new before insert on public.kb_item for each row execute function app.kb_item_new();

create function app.kb_item_file_members() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.kb_item_member (account_id, kb_item_id, user_id)
    select m.account_id, new.id, m.user_id from public.document_member m
    where m.document_id = new.source_document_id and m.account_id = new.account_id
    on conflict do nothing;
  return null;
end
$$;
create trigger kb_item_file_members after insert on public.kb_item
  for each row when (new.source_document_id is not null and new.share_scope = 'members')
  execute function app.kb_item_file_members();

-- Owner and admins may put what somebody else shares in the Trash and take it out again, nothing more (RULE-158).
create function app.knowledge_guard() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_free constant text[] := array['trashed_at', 'purge_at', 'updated_at', 'tsv'];
begin
  if current_user <> 'msq_app' then return new; end if;
  if (new.owner_user_id, new.share_scope) is distinct from (old.owner_user_id, old.share_scope)
     or (not app.may_change_knowledge(old.owner_user_id, old.share_scope)
         and to_jsonb(new) - v_free is distinct from to_jsonb(old) - v_free) then
    raise exception 'FORBIDDEN' using errcode = 'P0001', hint = 'RULE-158';
  end if;
  return new;
end
$$;
create trigger knowledge_guard before update on public.kb_item for each row execute function app.knowledge_guard();
create trigger knowledge_guard before update on public.document for each row execute function app.knowledge_guard();

-- Who leaves the team is taken off the lists; coming back gives nothing back by itself.
create function app.membership_knowledge() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.kb_item_member m where m.account_id = new.account_id and m.user_id = new.user_id;
  delete from public.document_member m where m.account_id = new.account_id and m.user_id = new.user_id;
  return null;
end
$$;
create trigger membership_knowledge after update of state on public.membership
  for each row when (old.state = 'active' and new.state <> 'active') execute function app.membership_knowledge();

-- -----------------------------------------------------------------------------------------------------
-- 5. Sharing (API-163, API-164)
-- -----------------------------------------------------------------------------------------------------
-- Names are unique among the files for the whole team (EC-224): does somebody else's file hold the name of this one?
create function app.team_file_name_taken(p_document uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.document d join public.document o on o.account_id = d.account_id and o.id <> d.id
                 where d.id = p_document and d.account_id = (select app.current_account()) and d.purpose = 'knowledge'
                   and o.purpose = 'knowledge' and o.share_scope = 'account' and o.trashed_at is null
                   and o.owner_user_id <> d.owner_user_id
                   and app.document_name_key(o.filename) = app.document_name_key(d.filename))
$$;

create function app.write_document_sharing(p_document uuid, p_scope text, p_members uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.document d set share_scope = p_scope where d.id = p_document;
  delete from public.document_member m where m.document_id = p_document;
  insert into public.document_member (account_id, document_id, user_id)
    select d.account_id, d.id, x.id from public.document d cross join unnest(p_members) as x (id) where d.id = p_document;
  -- Its items follow, also those in the Trash.
  update public.kb_item k set share_scope = p_scope where k.source_document_id = p_document;
  delete from public.kb_item_member m using public.kb_item k where k.id = m.kb_item_id and k.source_document_id = p_document;
  insert into public.kb_item_member (account_id, kb_item_id, user_id)
    select k.account_id, k.id, x.id from public.kb_item k cross join unnest(p_members) as x (id)
    where k.source_document_id = p_document;
end
$$;

/**
 * The person who added an item or a file chooses who else gets it: nobody (`private`), chosen members or the whole team.
 * Owner and admins can only take away from what somebody else shares; for a person who left they decide like the creator.
 */
create function app.set_knowledge_sharing(p_kind text, p_id uuid, p_scope text, p_members uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
  v_me uuid := (select app.current_user_id());
  v_admin boolean := (select app.current_member_role()) in ('owner', 'admin');
  v_members uuid[] := '{}';
  v_old uuid[];
  v_owner uuid;
  v_scope text;
  v_file uuid;
begin
  if p_scope not in ('private', 'members', 'account') then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  if p_kind = 'document' then
    select d.owner_user_id, d.share_scope into v_owner, v_scope from public.document d
      where d.id = p_id and d.account_id = v_account and d.purpose = 'knowledge' for update;
    v_old := array(select m.user_id from public.document_member m where m.document_id = p_id);
  else
    select k.owner_user_id, k.share_scope, k.source_document_id into v_owner, v_scope, v_file from public.kb_item k
      where k.id = p_id and k.account_id = v_account and k.trashed_at is null for update;
    v_old := array(select m.user_id from public.kb_item_member m where m.kb_item_id = p_id);
  end if;
  if v_owner is null or (v_owner <> v_me and (v_scope = 'private' or not v_admin)) then
    -- Something a member can see but not change: refused. Everything else does not exist for this person.
    if v_owner is not null and v_scope <> 'private'
       and (p_kind = 'document' and p_id in (select app.documents_shared_with_me())
            or p_kind <> 'document' and p_id in (select app.kb_items_shared_with_me())) then
      raise exception 'FORBIDDEN' using errcode = 'P0001', hint = 'RULE-158';
    end if;
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.account a where a.id = v_account and a.type = 'organization') then
    raise exception 'FORBIDDEN' using errcode = 'P0001', hint = 'RULE-126';
  end if;
  if v_file is not null then raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-076'; end if;

  if p_scope = 'members' then
    v_members := array(select distinct x.id from unnest(p_members) as x (id) where x.id <> v_owner);
    if cardinality(v_members) = 0 or exists (select 1 from unnest(v_members) as x (id) where not exists (
         select 1 from public.membership m where m.account_id = v_account and m.user_id = x.id and m.state = 'active')) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-158';
    end if;
  end if;
  if not app.may_change_knowledge(v_owner, v_scope)
     and (p_scope = 'account' and v_scope <> 'account'
          or p_scope = 'members' and v_scope = 'members' and not v_members <@ v_old) then
    raise exception 'FORBIDDEN' using errcode = 'P0001', hint = 'RULE-158';
  end if;

  if p_kind = 'document' then
    if p_scope = 'account' and v_scope <> 'account' and app.team_file_name_taken(p_id) then
      raise exception 'DOCUMENT_NAME_EXISTS' using errcode = 'P0001', hint = 'RULE-126';
    end if;
    perform app.write_document_sharing(p_id, p_scope, v_members);
  else
    update public.kb_item k set share_scope = p_scope where k.id = p_id;
    delete from public.kb_item_member m where m.kb_item_id = p_id;
    insert into public.kb_item_member (account_id, kb_item_id, user_id) select v_account, p_id, x.id from unnest(v_members) as x (id);
  end if;
end
$$;

-- What replaces something takes its place for the same people (RULE-020, RULE-077). The person of the request may change
-- both.
create function app.copy_knowledge_sharing(p_kind text, p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
  v_scope text;
begin
  if p_kind = 'document' then
    select o.share_scope into v_scope from public.document o join public.document n on n.id = p_to
      where o.id = p_from and o.account_id = v_account and n.account_id = v_account
        and o.purpose = 'knowledge' and n.purpose = 'knowledge' and n.owner_user_id = o.owner_user_id
        and app.may_change_knowledge(o.owner_user_id, o.share_scope)
      for update;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    perform app.write_document_sharing(p_to, v_scope, array(select m.user_id from public.document_member m where m.document_id = p_from));
  else
    select o.share_scope into v_scope from public.kb_item o join public.kb_item n on n.id = p_to
      where o.id = p_from and o.account_id = v_account and n.account_id = v_account and n.source_document_id is null
        and o.owner_user_id = (select app.current_user_id()) and n.owner_user_id = o.owner_user_id
      for update;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    update public.kb_item k set share_scope = v_scope where k.id = p_to;
    delete from public.kb_item_member m where m.kb_item_id = p_to;
    insert into public.kb_item_member (account_id, kb_item_id, user_id)
      select m.account_id, p_to, m.user_id from public.kb_item_member m where m.kb_item_id = p_from;
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- Rights
-- -----------------------------------------------------------------------------------------------------
revoke execute on function app.may_change_knowledge(uuid, text), app.my_agents(), app.kb_items_shared_with_me(),
  app.documents_shared_with_me(), app.team_people(), app.team_file_name_taken(uuid), app.knowledge_new(),
  app.kb_item_new(), app.kb_item_file_members(),
  app.knowledge_guard(), app.membership_knowledge(), app.write_document_sharing(uuid, text, uuid[]),
  app.set_knowledge_sharing(text, uuid, text, uuid[]), app.copy_knowledge_sharing(text, uuid, uuid) from public, anon, authenticated;
grant execute on function app.may_change_knowledge(uuid, text), app.my_agents(), app.kb_items_shared_with_me(),
  app.documents_shared_with_me(), app.team_people(), app.team_file_name_taken(uuid), app.set_knowledge_sharing(text, uuid, text, uuid[]),
  app.copy_knowledge_sharing(text, uuid, uuid) to msq_app;

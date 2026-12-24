-- =====================================================================================================
-- CR-022, CR-023 `wave_c_training` (ADR-043 §4, ADR-044 §3, §4; SEC-095). US-140, US-144; FR-158, FR-162, FR-163;
-- RULE-143, RULE-147, RULE-117; EC-269, EC-280..EC-283. Design: data-model.md §2.12.2 and §4.
--
-- What it does (additive: no table or column is dropped, no customer row changes):
--   1. The training knowledge of an agent: items (files and texts), their text parts, and the links to versions. No role has a
--      grant on these tables. A version keeps its links once it has left the draft state.
--   2. `staff_view` functions of the training part of the page Agents; each reads the staff member and the right again.
--   3. The agent test: its numbers (never a text), 200 a day for the platform (P).
--   4. `app.search_agent_expertise`: the only way for a customer's answer to reach the text of the published version.
--   5. The hourly clean-up of files that are refused, withdrawn or in no version for 30 days (P).
--   6. A citation may have the kind `expertise`: this check constraint is replaced by a wider one.
--
-- The deployed code keeps working with it: it does not know the tables, and an agent without training answers as before.
-- Rollback: drop the two triggers on `catalogue_agent_version`, the functions and the tables. Prefer a forward fix.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Items, their text and the versions that use them
-- -----------------------------------------------------------------------------------------------------
create table platform.catalogue_knowledge (
  id                   uuid primary key,       -- chosen by the server: it is part of the storage key
  catalogue_agent_id   uuid not null references platform.catalogue_agent (id) on delete cascade,
  kind                 text not null check (kind in ('file', 'text')),
  title                text not null check (char_length(title) between 1 and 200),
  storage_key          text unique,            -- null: a text, or a file that is gone from the storage
  mime_type            text check (char_length(mime_type) <= 150),
  size_bytes           integer not null check (size_bytes between 1 and 26214400),
  sha256               text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  status               text not null check (status in ('uploading', 'processing', 'ready', 'refused', 'withdrawn')),
  refused_reason       text check (refused_reason in ('no_text', 'damaged', 'password', 'type_not_allowed', 'too_large',
                                                      'too_slow')),
  rights_confirmed_at  timestamptz not null default now(),
  added_by             uuid,                   -- no foreign key, as in platform.setting
  withdrawn_at         timestamptz,
  withdrawn_by         uuid,
  withdraw_reason      text check (char_length(withdraw_reason) between 1 and 500),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint catalogue_knowledge_file check (kind = 'file' or (storage_key is null and mime_type is null)),
  constraint catalogue_knowledge_withdrawn check ((status = 'withdrawn') = (withdrawn_at is not null))
);
create unique index catalogue_knowledge_same_uk on platform.catalogue_knowledge (catalogue_agent_id, sha256)
  where status not in ('refused', 'withdrawn');
create trigger catalogue_knowledge_set_updated_at before update on platform.catalogue_knowledge
  for each row execute function app.set_updated_at();

create table platform.catalogue_knowledge_chunk (
  knowledge_id  uuid not null references platform.catalogue_knowledge (id) on delete cascade,
  position      integer not null check (position >= 1),
  content       text not null check (char_length(content) between 1 and 1500),
  tsv           tsvector generated always as (
                  to_tsvector('simple', content) || to_tsvector('arabic', content) || to_tsvector('english', content)
                ) stored,
  primary key (knowledge_id, position)
);
create index catalogue_knowledge_chunk_tsv_idx on platform.catalogue_knowledge_chunk using gin (tsv);

create table platform.catalogue_version_knowledge (
  catalogue_agent_id  uuid not null,
  version             integer not null,
  knowledge_id        uuid not null references platform.catalogue_knowledge (id) on delete cascade,
  primary key (catalogue_agent_id, version, knowledge_id),
  foreign key (catalogue_agent_id, version)
    references platform.catalogue_agent_version (catalogue_agent_id, version) on delete cascade
);
create index catalogue_version_knowledge_item_idx on platform.catalogue_version_knowledge (knowledge_id);

alter table platform.catalogue_knowledge enable row level security;
alter table platform.catalogue_knowledge_chunk enable row level security;
alter table platform.catalogue_version_knowledge enable row level security;

-- What a version uses is fixed with its text; only withdrawing an item reaches older versions (EC-283).
create function platform.catalogue_links_fixed() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_state text;
begin
  select v.state into v_state from platform.catalogue_agent_version v
    where v.catalogue_agent_id = coalesce(new.catalogue_agent_id, old.catalogue_agent_id)
      and v.version = coalesce(new.version, old.version);
  if v_state <> 'draft' and not (tg_op = 'DELETE' and exists (
       select 1 from platform.catalogue_knowledge k where k.id = old.knowledge_id and k.status = 'withdrawn')) then
    raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-147';
  end if;
  return coalesce(new, old);
end
$$;
create trigger catalogue_version_knowledge_fixed before insert or update or delete on platform.catalogue_version_knowledge
  for each row execute function platform.catalogue_links_fixed();

-- A new draft starts with the knowledge of the version in use, else of the newest one before it.
create function platform.catalogue_draft_knowledge() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into platform.catalogue_version_knowledge (catalogue_agent_id, version, knowledge_id)
  select new.catalogue_agent_id, new.version, l.knowledge_id
  from platform.catalogue_version_knowledge l
  join platform.catalogue_knowledge k on k.id = l.knowledge_id and k.status = 'ready'
  where l.catalogue_agent_id = new.catalogue_agent_id
    and l.version = coalesce(
      (select c.current_version from platform.catalogue_agent c where c.id = new.catalogue_agent_id),
      (select max(v.version) from platform.catalogue_agent_version v
       where v.catalogue_agent_id = new.catalogue_agent_id and v.version < new.version));
  return null;
end
$$;
create trigger catalogue_draft_knowledge after insert on platform.catalogue_agent_version
  for each row when (new.state = 'draft') execute function platform.catalogue_draft_knowledge();

-- EC-280, EC-281: a draft leaves its state only when every file is read; refused files are not part of it.
create function platform.catalogue_knowledge_ready() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from platform.catalogue_version_knowledge l using platform.catalogue_knowledge k
    where l.catalogue_agent_id = old.catalogue_agent_id and l.version = old.version
      and k.id = l.knowledge_id and k.status = 'refused';
  if exists (select 1 from platform.catalogue_version_knowledge l join platform.catalogue_knowledge k on k.id = l.knowledge_id
             where l.catalogue_agent_id = old.catalogue_agent_id and l.version = old.version and k.status <> 'ready') then
    raise exception 'KNOWLEDGE_NOT_READY' using errcode = 'P0001', hint = 'RULE-147';
  end if;
  return new;
end
$$;
create trigger catalogue_knowledge_ready before update of state on platform.catalogue_agent_version
  for each row when (old.state = 'draft' and new.state <> 'draft') execute function platform.catalogue_knowledge_ready();

-- -----------------------------------------------------------------------------------------------------
-- 2. Training in the portal
-- -----------------------------------------------------------------------------------------------------
create function platform.catalogue_knowledge_json(p_item platform.catalogue_knowledge) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', p_item.id, 'kind', p_item.kind, 'title', p_item.title, 'sizeBytes', p_item.size_bytes,
                            'status', p_item.status, 'refusedReason', p_item.refused_reason,
                            'addedBy', (select s.email_norm from platform.staff s where s.id = p_item.added_by),
                            'addedAt', p_item.created_at)
$$;

-- The draft of a request, locked in the same order as a save or a publish: first the agent, then the version.
create function platform.lock_catalogue_draft(p_agent uuid, p_version integer) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_slug text;
  v_state text;
begin
  select c.slug into v_slug from platform.catalogue_agent c where c.id = p_agent and c.deleted_at is null for update;
  select v.state into v_state from platform.catalogue_agent_version v
    where v.catalogue_agent_id = p_agent and v.version = p_version for update;
  if v_slug is null or v_state is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_state <> 'draft' then raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-147'; end if;
  return v_slug;
end
$$;

-- API-240: the items of a version, oldest first.
create function staff_view.catalogue_knowledge(p_staff uuid, p_agent uuid, p_version integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  return (select coalesce(jsonb_agg(platform.catalogue_knowledge_json(k) order by k.created_at, k.id), '[]'::jsonb)
          from platform.catalogue_version_knowledge l join platform.catalogue_knowledge k on k.id = l.knowledge_id
          where l.catalogue_agent_id = p_agent and l.version = p_version);
end
$$;

-- API-241. The same content twice in one agent is one item: the existing one is linked, and uploaded only when its file never
-- arrived. The revision of the draft grows, so nobody publishes knowledge they have not seen (SEC-065).
create function staff_view.add_catalogue_knowledge(p_staff uuid, p_agent uuid, p_version integer, p_item jsonb, p_parts jsonb,
                                                   p_request uuid)
returns table (item jsonb, upload_key text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'catalogue.manage');
  v_slug text := platform.lock_catalogue_draft(p_agent, p_version);
  v_item platform.catalogue_knowledge;
  v_count integer;
  v_bytes bigint;
begin
  select * into v_item from platform.catalogue_knowledge k
    where k.catalogue_agent_id = p_agent and k.sha256 = p_item ->> 'sha256' and k.status not in ('refused', 'withdrawn')
    for update;
  if not found then
    insert into platform.catalogue_knowledge (id, catalogue_agent_id, kind, title, storage_key, mime_type, size_bytes, sha256,
                                              status, added_by)
    values ((p_item ->> 'id')::uuid, p_agent, p_item ->> 'kind', p_item ->> 'title', p_item ->> 'storageKey',
            p_item ->> 'mimeType', (p_item ->> 'sizeBytes')::integer, p_item ->> 'sha256',
            case p_item ->> 'kind' when 'text' then 'ready' else 'uploading' end, p_staff)
    returning * into v_item;
    if v_item.kind = 'text' then
      insert into platform.catalogue_knowledge_chunk (knowledge_id, position, content)
      select v_item.id, x.n, x.content from jsonb_array_elements_text(p_parts -> 'parts') with ordinality as x(content, n);
    end if;
  end if;
  insert into platform.catalogue_version_knowledge (catalogue_agent_id, version, knowledge_id)
    values (p_agent, p_version, v_item.id) on conflict do nothing;
  if found then
    select count(*), sum(k.size_bytes) into v_count, v_bytes
      from platform.catalogue_version_knowledge l join platform.catalogue_knowledge k on k.id = l.knowledge_id
      where l.catalogue_agent_id = p_agent and l.version = p_version and k.status <> 'refused';
    if v_count > 100 or v_bytes > 209715200 then                                        -- RULE-147 (P): 100 items, 200 MB
      raise exception 'KNOWLEDGE_LIMIT_REACHED' using errcode = 'P0001', hint = 'RULE-147';
    end if;
    update platform.catalogue_agent_version v set revision = v.revision + 1
      where v.catalogue_agent_id = p_agent and v.version = p_version;
    insert into platform.staff_audit (actor_staff_id, actor_role, action, item_ids, after, request_id)
    values (p_staff, v_role, 'catalogue.knowledge_add', array[p_agent, v_item.id],
            jsonb_build_object('agent', v_slug, 'version', p_version, 'kind', v_item.kind, 'bytes', v_item.size_bytes), p_request);
  end if;
  return query select platform.catalogue_knowledge_json(v_item),
                      case when v_item.status = 'uploading' then v_item.storage_key end;
end
$$;

-- API-242, before reading: what was announced. A file that is already read or refused stays as it is.
create function staff_view.catalogue_knowledge_file(p_staff uuid, p_agent uuid, p_id uuid)
returns table (item jsonb, storage_key text, mime_type text, size_bytes integer, sha256 text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  return query select platform.catalogue_knowledge_json(k), k.storage_key, k.mime_type, k.size_bytes, k.sha256
    from platform.catalogue_knowledge k
    where k.id = p_id and k.catalogue_agent_id = p_agent and k.kind = 'file' and k.status <> 'withdrawn';
end
$$;

-- API-242: `processing`, then `ready` with the text, or `refused` with the reason. Null: withdrawn or gone meanwhile.
create function staff_view.set_catalogue_knowledge(p_staff uuid, p_agent uuid, p_id uuid, p_status text, p_reason text,
                                                   p_parts jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_item platform.catalogue_knowledge;
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  if p_status not in ('processing', 'ready', 'refused') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  update platform.catalogue_knowledge k set status = p_status, refused_reason = p_reason
    where k.id = p_id and k.catalogue_agent_id = p_agent and k.kind = 'file' and k.status in ('uploading', 'processing')
    returning * into v_item;
  if not found then
    select * into v_item from platform.catalogue_knowledge k where k.id = p_id and k.catalogue_agent_id = p_agent;
    return case when v_item.id is not null then platform.catalogue_knowledge_json(v_item) end;
  end if;
  if p_status = 'ready' then
    insert into platform.catalogue_knowledge_chunk (knowledge_id, position, content)
    select p_id, x.n, x.content from jsonb_array_elements_text(p_parts -> 'parts') with ordinality as x(content, n);
  end if;
  return platform.catalogue_knowledge_json(v_item);
end
$$;

-- API-243: out of the draft; other versions keep it.
create function staff_view.remove_catalogue_knowledge(p_staff uuid, p_agent uuid, p_version integer, p_id uuid, p_request uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'catalogue.manage');
  v_slug text := platform.lock_catalogue_draft(p_agent, p_version);
begin
  delete from platform.catalogue_version_knowledge l
    where l.catalogue_agent_id = p_agent and l.version = p_version and l.knowledge_id = p_id;
  if not found then return; end if;
  update platform.catalogue_knowledge k set updated_at = now() where k.id = p_id;     -- the 30 days of the clean-up start
  update platform.catalogue_agent_version v set revision = v.revision + 1
    where v.catalogue_agent_id = p_agent and v.version = p_version;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, item_ids, after, request_id)
  values (p_staff, v_role, 'catalogue.knowledge_remove', array[p_agent, p_id],
          jsonb_build_object('agent', v_slug, 'version', p_version), p_request);
end
$$;

-- API-244 (platform owner, EC-283): out of every version at once, and its text is gone. Again: nothing more happens.
create function staff_view.withdraw_catalogue_knowledge(p_staff uuid, p_agent uuid, p_id uuid, p_reason text, p_request uuid)
returns table (item jsonb, storage_key text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := platform.require_platform_owner(p_staff);
  v_slug text;
  v_item platform.catalogue_knowledge;
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select c.slug into v_slug from platform.catalogue_agent c where c.id = p_agent for update;
  select * into v_item from platform.catalogue_knowledge k where k.id = p_id and k.catalogue_agent_id = p_agent for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_item.status <> 'withdrawn' then
    update platform.catalogue_knowledge k
      set status = 'withdrawn', refused_reason = null, withdrawn_at = now(), withdrawn_by = p_staff, withdraw_reason = btrim(p_reason)
      where k.id = p_id returning * into v_item;
    delete from platform.catalogue_version_knowledge l where l.knowledge_id = p_id;
    delete from platform.catalogue_knowledge_chunk x where x.knowledge_id = p_id;
    insert into platform.staff_audit (actor_staff_id, actor_role, action, item_ids, before, reason, request_id)
    values (p_staff, v_role, 'catalogue.knowledge_withdraw', array[p_agent, p_id],
            jsonb_build_object('agent', v_slug, 'kind', v_item.kind, 'bytes', v_item.size_bytes), btrim(p_reason), p_request);
  end if;
  return query select platform.catalogue_knowledge_json(v_item), v_item.storage_key;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. The agent test (RULE-143): numbers only
-- -----------------------------------------------------------------------------------------------------
create table platform.agent_test_usage (
  id                  uuid primary key default gen_random_uuid(),
  staff_id            uuid not null,           -- no foreign key, as in platform.setting
  catalogue_agent_id  uuid not null references platform.catalogue_agent (id) on delete cascade,
  version             integer not null,
  model_id            text check (char_length(model_id) <= 200),
  tokens_in           integer not null default 0 check (tokens_in >= 0),
  tokens_out          integer not null default 0 check (tokens_out >= 0),
  cost_micros_usd     bigint not null default 0 check (cost_micros_usd >= 0),
  created_at          timestamptz not null default now()
);
create index agent_test_usage_created_idx on platform.agent_test_usage (created_at);
alter table platform.agent_test_usage enable row level security;

revoke all on platform.catalogue_knowledge, platform.catalogue_knowledge_chunk, platform.catalogue_version_knowledge,
  platform.agent_test_usage from public, anon, authenticated;

-- API-239: the text of the version for one test message. The row is written before the call, so parallel requests cannot pass
-- the number of the day (UTC).
create function staff_view.start_agent_test(p_staff uuid, p_agent uuid, p_version integer, p_limit integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_prompt jsonb;
  v_used integer;
  v_id uuid;
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  select jsonb_build_object('slug', c.slug, 'isBuiltin', c.is_builtin, 'nameEn', v.name_en, 'nameAr', v.name_ar,
                            'roleEn', v.role_en, 'disclaimer', v.disclaimer, 'instructions', v.instructions)
    into v_prompt
    from platform.catalogue_agent c join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id
    where c.id = p_agent and c.deleted_at is null and v.version = p_version;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('agent-test'));
  select count(*) into v_used from platform.agent_test_usage u
    where u.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if v_used >= p_limit then raise exception 'TEST_LIMIT_REACHED' using errcode = 'P0001', hint = 'RULE-143'; end if;
  insert into platform.agent_test_usage (staff_id, catalogue_agent_id, version) values (p_staff, p_agent, p_version)
    returning id into v_id;
  return v_prompt || jsonb_build_object('usageId', v_id, 'left', p_limit - v_used - 1);
end
$$;

create function staff_view.finish_agent_test(p_staff uuid, p_id uuid, p_model text, p_in integer, p_out integer, p_cost bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  update platform.agent_test_usage u set model_id = p_model, tokens_in = p_in, tokens_out = p_out, cost_micros_usd = p_cost
    where u.id = p_id and u.staff_id = p_staff;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. The expertise in an answer (ADR-044 §4): the best parts of one version, without title, file name or id
-- -----------------------------------------------------------------------------------------------------
create function platform.search_version_expertise(p_agent uuid, p_version integer, p_query text, p_limit integer)
returns table (content text)
language sql stable security definer set search_path = ''
as $$
  with q as (select to_tsquery('simple', p_query) || to_tsquery('english', p_query) || to_tsquery('arabic', p_query) as tsq)
  select x.content
  from platform.catalogue_version_knowledge l
  join platform.catalogue_knowledge k on k.id = l.knowledge_id and k.status = 'ready'
  join platform.catalogue_knowledge_chunk x on x.knowledge_id = k.id
  cross join q
  where l.catalogue_agent_id = p_agent and l.version = p_version and x.tsv @@ q.tsq
  order by ts_rank_cd(x.tsv, q.tsq) desc, k.created_at, x.position
  limit least(greatest(p_limit, 0), 8)
$$;

-- An agent of the open account that is on; the version is always the published one (as app.current_agent_instructions).
create function app.search_agent_expertise(p_agent uuid, p_query text, p_limit integer) returns table (content text)
language sql stable security definer set search_path = ''
as $$
  select e.content
  from public.agent g
  join platform.catalogue_agent c on c.id = g.catalogue_agent_id and c.enabled
  cross join lateral platform.search_version_expertise(c.id, c.current_version, p_query, p_limit) e
  where g.id = p_agent and g.account_id = (select app.current_account()) and g.enabled
$$;

create function staff_view.search_test_expertise(p_staff uuid, p_agent uuid, p_version integer, p_query text, p_limit integer)
returns table (content text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  return query select e.content from platform.search_version_expertise(p_agent, p_version, p_query, p_limit) e;
end
$$;

alter table public.message_citation drop constraint message_citation_kind_check;
alter table public.message_citation add constraint message_citation_kind_check
  check (kind in ('web', 'kb', 'document', 'expertise'));

-- -----------------------------------------------------------------------------------------------------
-- 5. Clean-up (hourly step): the server deletes each file it gets here, then confirms it
-- -----------------------------------------------------------------------------------------------------
create function platform.expired_catalogue_files() returns table (id uuid, storage_key text)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from platform.agent_test_usage u where u.created_at < now() - interval '13 months';
  -- In no version for 30 days, or of an agent deleted 30 days ago: nobody can link it again from now on.
  update platform.catalogue_knowledge k set status = 'refused'
    where k.status in ('uploading', 'processing', 'ready') and k.updated_at < now() - interval '30 days'
      and (not exists (select 1 from platform.catalogue_version_knowledge l where l.knowledge_id = k.id)
           or exists (select 1 from platform.catalogue_agent c
                      where c.id = k.catalogue_agent_id and c.deleted_at < now() - interval '30 days'));
  delete from platform.catalogue_knowledge_chunk x using platform.catalogue_knowledge k
    where k.id = x.knowledge_id and k.status = 'refused';
  delete from platform.catalogue_knowledge k
    where k.status = 'refused' and k.storage_key is null and k.updated_at < now() - interval '30 days'
      and not exists (select 1 from platform.catalogue_version_knowledge l where l.knowledge_id = k.id);
  -- 15 minutes: until then a signed upload address may still write the file.
  return query select k.id, k.storage_key from platform.catalogue_knowledge k
    where k.status in ('refused', 'withdrawn') and k.storage_key is not null
      and k.updated_at < now() - interval '15 minutes' limit 200;
end
$$;

create function platform.catalogue_file_deleted(p_id uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  update platform.catalogue_knowledge k set storage_key = null where k.id = p_id and k.status in ('refused', 'withdrawn')
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Grants
-- -----------------------------------------------------------------------------------------------------
revoke execute on all functions in schema platform, staff_view from public, anon, authenticated;
revoke execute on function app.search_agent_expertise(uuid, text, integer) from public;
grant execute on function app.search_agent_expertise(uuid, text, integer) to msq_app;
grant execute on function platform.expired_catalogue_files(), platform.catalogue_file_deleted(uuid) to msq_system;
grant execute on function staff_view.catalogue_knowledge(uuid, uuid, integer),
  staff_view.add_catalogue_knowledge(uuid, uuid, integer, jsonb, jsonb, uuid),
  staff_view.catalogue_knowledge_file(uuid, uuid, uuid),
  staff_view.set_catalogue_knowledge(uuid, uuid, uuid, text, text, jsonb),
  staff_view.remove_catalogue_knowledge(uuid, uuid, integer, uuid, uuid),
  staff_view.withdraw_catalogue_knowledge(uuid, uuid, uuid, text, uuid),
  staff_view.start_agent_test(uuid, uuid, integer, integer),
  staff_view.finish_agent_test(uuid, uuid, text, integer, integer, bigint),
  staff_view.search_test_expertise(uuid, uuid, integer, text, integer)
  to msq_staff;

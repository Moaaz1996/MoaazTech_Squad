-- CR-045 (US-188; RULE-198; FR-214): the list of a customer's knowledge (API-175) in numbered pages.
--   p_offset   where the page starts; with it the answer is {items, total}, without it the list as before
-- The same function with one more parameter that has a default, so the deployed code keeps working. Its checks are unchanged:
-- the audit entry, the open grant and the platform owner (RULE-130).
-- Rollback: drop it and create the function of 20270102000000 again, with its rights.

drop function staff_view.knowledge_read(uuid, uuid, uuid, timestamptz, uuid, integer);

create function staff_view.knowledge_read(p_staff uuid, p_session uuid, p_entry uuid, p_after_at timestamptz, p_after_id uuid,
                                          p_limit integer, p_offset integer default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_action text;
  v_item uuid;
  v_account uuid;
  v_rows jsonb;
  v_total integer;
begin
  select e.action, e.item_ids[1], g.account_id into v_action, v_item, v_account
    from platform.staff_audit e
    join platform.knowledge_grant g on g.id = (e.after ->> 'grantId')::uuid and g.account_id = e.target_account_id
    where e.id = p_entry and e.outcome = 'done' and e.actor_staff_id = p_staff and e.at > now() - interval '1 minute'
      and e.action in ('knowledge.list', 'knowledge.item_open', 'knowledge.file_open')
      and g.staff_id = p_staff and g.staff_session_id = p_session and g.revoked_at is null and g.expires_at > now()
      and staff_view.is_platform_owner(p_staff, p_session);
  if not found then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;

  if v_action = 'knowledge.item_open' then
    return (select jsonb_build_object('id', k.id, 'title', coalesce(k.title, left(k.body, 80)), 'body', k.body,
                                      'scope', k.share_scope, 'updatedAt', k.updated_at)
            from public.kb_item k where k.id = v_item and k.account_id = v_account);
  elsif v_action = 'knowledge.file_open' then
    return (select jsonb_build_object('id', d.id, 'name', d.filename, 'mimeType', d.mime_type, 'sizeBytes', d.size_bytes,
                                      'storageKey', d.storage_key)
            from public.document d where d.id = v_item and d.account_id = v_account and d.purpose = 'knowledge');
  end if;
  if p_offset is not null then
    select (select count(*) from public.kb_item k where k.account_id = v_account and k.trashed_at is null)
         + (select count(*) from public.document d
              where d.account_id = v_account and d.purpose = 'knowledge' and d.trashed_at is null
                and d.status in ('processing', 'ready', 'no_text'))
      into v_total;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'id', x.id, 'title', x.title, 'scope', x.share_scope,
                                               'updatedAt', x.updated_at) order by x.updated_at desc, x.id desc), '[]'::jsonb)
    into v_rows
    from (select * from (
            select 'kb_item' as kind, k.id, coalesce(k.title, left(k.body, 80)) as title, k.share_scope, k.updated_at
              from public.kb_item k where k.account_id = v_account and k.trashed_at is null
            union all
            select 'knowledge_file', d.id, d.filename, d.share_scope, d.updated_at
              from public.document d where d.account_id = v_account and d.purpose = 'knowledge' and d.trashed_at is null
                and d.status in ('processing', 'ready', 'no_text')) u
          where p_after_at is null or (u.updated_at, u.id) < (p_after_at, p_after_id)
          order by u.updated_at desc, u.id desc
          limit least(greatest(p_limit, 1), 101)
          offset greatest(coalesce(p_offset, 0), 0)) x;
  return case when p_offset is null then v_rows else jsonb_build_object('items', v_rows, 'total', v_total) end;
end
$$;

revoke execute on function staff_view.knowledge_read(uuid, uuid, uuid, timestamptz, uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function staff_view.knowledge_read(uuid, uuid, uuid, timestamptz, uuid, integer, integer) to msq_staff;

-- =====================================================================================================
-- CR-024 `wave_c_coordinator` (ADR-044 amendment). US-146; FR-165; RULE-148, RULE-145, RULE-146; EC-285..EC-289.
-- Design: data-model.md §2.12.2.
--
-- The Coordinator is an agent of the plan like the others and takes a place. What it does (no table or column is dropped):
--   1. The list of a plan may contain the Coordinator, and only an account that chose it has it.
--   2. The functions of the choice, of another plan and of the swap have no exception for it any more.
--   3. Every existing account keeps its Coordinator as a chosen agent, also above its number; a plan with a list gets the
--      Coordinator as the last entry and its number goes up by one (P).
--
-- The deployed code keeps working with it: it shows the Coordinator of every existing account as before.
-- Rollback: a forward fix that puts the exceptions back; the rows of step 3 are harmless.
-- =====================================================================================================

-- An account that was never opened since an agent was added gets its missing rows while the Coordinator is still on by itself.
select app.add_account_agents(a.id) from public.account a;

-- 1. RULE-148: an account without the Coordinator has its row switched off. A chosen one stays on (RULE-067).
alter table public.agent drop constraint agent_coordinator_enabled;
update public.agent g set chosen_at = a.created_at
  from public.account a where a.id = g.account_id and g.is_coordinator and g.chosen_at is null;
alter table public.agent add constraint agent_coordinator_enabled
  check (not is_coordinator or enabled = (chosen_at is not null));

-- A list has no agent for chosen accounts and none without a published text.
create or replace function platform.plan_agent_check() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from platform.catalogue_agent c
                 where c.id = new.catalogue_agent_id and c.deleted_at is null and c.visibility = 'all'
                   and c.current_version is not null) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-145';
  end if;
  return new;
end
$$;

-- 2. The published agents an account may use, in the order of its plan: the plan's agents and the extra agents for this account.
create or replace function app.allowed_agents(p_account uuid) returns table (catalogue_agent_id uuid, place integer, is_on boolean)
language sql stable security definer set search_path = ''
as $$
  with p as (
    select p.id, p.all_agents from public.account a
    join platform.plan p on p.id = coalesce(
      (select s.plan_id from app.account_subscription_now(a.id) s),
      (select d.id from platform.plan d where d.account_type = a.type and d.is_default_trial and d.archived_at is null))
    where a.id = p_account)
  select c.id, coalesce(l.position, 1000 + c.position), c.enabled
  from platform.catalogue_agent c
  left join p on true
  left join platform.plan_agent l on l.plan_id = p.id and l.catalogue_agent_id = c.id
  where c.deleted_at is null and c.current_version is not null
    and case c.visibility
          when 'restricted' then exists (select 1 from platform.catalogue_agent_account x
                                         where x.catalogue_agent_id = c.id and x.account_id = p_account)
          else coalesce(p.all_agents, false) or l.plan_id is not null end
$$;

-- The rows an account still needs, switched off until the customer chooses them.
create or replace function app.add_account_agents(p_account uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  with added as (
    insert into public.agent (account_id, catalogue_agent_id, slug, name_en, name_ar, role_en, role_ar, is_builtin,
                              is_coordinator, enabled, disclaimer, current_version)
    select p_account, c.id, c.slug, c.name_en, c.name_ar, c.role_en, c.role_ar, c.is_builtin, c.is_coordinator,
           false, c.disclaimer, c.current_version
    from app.allowed_agents(p_account) l join platform.catalogue_agent c on c.id = l.catalogue_agent_id
    where not exists (select 1 from public.agent g where g.account_id = p_account and g.catalogue_agent_id = c.id)
    order by l.place
    on conflict (account_id, catalogue_agent_id) do nothing     -- two requests at the same moment
    returning id, catalogue_agent_id)
  insert into public.agent_alias (account_id, agent_id, alias, kind, created_at)
  select p_account, n.id, a.alias, a.kind, now() + a.place * interval '1 microsecond'
  from added n join platform.catalogue_alias a on a.catalogue_agent_id = n.catalogue_agent_id
$$;

create or replace function app.choose_agent() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not new.enabled or new.chosen_at is not null then return new; end if;
  perform 1 from public.account a where a.id = new.account_id for update;
  if not app.agent_allowed(new.account_id, new.catalogue_agent_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0001', hint = 'RULE-145';
  end if;
  if (select count(*) from public.agent g where g.account_id = new.account_id and g.chosen_at is not null)
     >= (select e.enabled_agent_limit from app.account_entitlements(new.account_id) e) then
    raise exception 'AGENT_LIMIT_REACHED' using errcode = 'P0001', hint = 'RULE-146';
  end if;
  new.chosen_at := clock_timestamp();
  return new;
end
$$;

create or replace function app.fit_agents_to_plan(p_account uuid, p_start_over boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_limit integer;
  v_lost uuid[];
begin
  perform 1 from public.account a where a.id = p_account for update;
  perform app.add_account_agents(p_account);
  select e.enabled_agent_limit into v_limit from app.account_entitlements(p_account) e;

  with kept as (
    select g.id from public.agent g join app.allowed_agents(p_account) l on l.catalogue_agent_id = g.catalogue_agent_id
    where g.account_id = p_account and g.chosen_at is not null and not p_start_over
    order by g.chosen_at, l.place limit v_limit
  ), lost as (
    update public.agent g set chosen_at = null, enabled = false, paused_by_platform = false
    where g.account_id = p_account and g.chosen_at is not null and g.id not in (select k.id from kept k)
    returning g.id)
  select array_agg(x.id) into v_lost from lost x;

  if (select count(*) from app.allowed_agents(p_account)) <= v_limit then
    update public.agent g
      set chosen_at = clock_timestamp(), enabled = l.is_on, paused_by_platform = not l.is_on
    from app.allowed_agents(p_account) l
    where g.account_id = p_account and g.catalogue_agent_id = l.catalogue_agent_id
      and g.chosen_at is null;
  end if;
  perform app.pause_agent_tasks(array(select g.id from public.agent g where g.id = any (v_lost) and not g.enabled));
end
$$;

-- The portal: the plans of an agent, the agents of an account, and the swap.
create or replace function staff_view.catalogue_agent(p_staff uuid, p_agent uuid, p_version integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'catalogue.manage');
  v_agent platform.catalogue_agent;
  v_selected platform.catalogue_agent_version;
begin
  select * into v_agent from platform.catalogue_agent c where c.id = p_agent and c.deleted_at is null;
  if not found then return null; end if;
  select * into v_selected from platform.catalogue_agent_version v
    where v.catalogue_agent_id = p_agent and (p_version is null or v.version = p_version)
    order by (v.state in ('draft', 'pending_approval')) desc, (v.version = v_agent.current_version) desc nulls last,
             v.version desc
    limit 1;
  if not found then return null; end if;
  return jsonb_build_object(
    'agent', platform.catalogue_agent_json(p_agent),
    'versions', (
      select jsonb_agg(jsonb_build_object('version', v.version, 'state', v.state,
                                          'isCurrent', v.version is not distinct from v_agent.current_version,
                                          'author', s.email_norm, 'createdAt', v.created_at, 'decidedAt', v.decided_at,
                                          'decisionReason', v.decision_reason) order by v.version desc)
      from platform.catalogue_agent_version v left join platform.staff s on s.id = v.author_staff_id
      where v.catalogue_agent_id = p_agent),
    'selected', jsonb_build_object(
      'version', v_selected.version, 'revision', v_selected.revision, 'state', v_selected.state,
      'nameEn', v_selected.name_en, 'nameAr', v_selected.name_ar, 'roleEn', v_selected.role_en,
      'roleAr', v_selected.role_ar, 'aliases', to_jsonb(v_selected.aliases), 'disclaimer', v_selected.disclaimer,
      'instructions', v_selected.instructions, 'knowledge', '[]'::jsonb),
    'plans', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nameEn', p.name_en, 'nameAr', p.name_ar) order by p.code), '[]')
      from platform.plan p
      where p.archived_at is null and ((p.all_agents and v_agent.visibility = 'all' and v_agent.current_version is not null)
        or exists (select 1 from platform.plan_agent l where l.plan_id = p.id and l.catalogue_agent_id = p_agent))),
    'accountsUsing', (select count(*) from public.agent g where g.catalogue_agent_id = p_agent and g.enabled))
    || case when v_role = 'platform_owner' then jsonb_build_object('accounts', (
         select coalesce(jsonb_agg(jsonb_build_object('id', a.account_id, 'name', coalesce(s.name, s.owner_email))
                                   order by a.created_at, a.account_id), '[]')
         from platform.catalogue_agent_account a join staff_view.account_summary s on s.account_id = a.account_id
         where a.catalogue_agent_id = p_agent)) else '{}'::jsonb end;
end
$$;

create or replace function staff_view.account_agents(p_staff uuid, p_account uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'accounts.agents');
  return (
    select jsonb_build_object(
      'limit', e.enabled_agent_limit,
      'chosen', (
        select coalesce(jsonb_agg(jsonb_build_object('agentId', g.catalogue_agent_id, 'nameEn', g.name_en, 'nameAr', g.name_ar,
                                                     'enabled', g.enabled, 'chosenAt', g.chosen_at)
                                  order by g.chosen_at, g.name_en), '[]')
        from public.agent g where g.account_id = a.id and g.chosen_at is not null),
      'available', (
        select coalesce(jsonb_agg(jsonb_build_object('agentId', c.id, 'nameEn', c.name_en, 'nameAr', c.name_ar)
                                  order by l.place), '[]')
        from app.allowed_agents(a.id) l join platform.catalogue_agent c on c.id = l.catalogue_agent_id
        where l.is_on and not exists (
          select 1 from public.agent g where g.account_id = a.id and g.catalogue_agent_id = c.id and g.chosen_at is not null)))
    from public.account a cross join lateral app.account_entitlements(a.id) e where a.id = p_account);
end
$$;

create or replace function staff_view.swap_account_agent(p_staff uuid, p_account uuid, p_old uuid, p_new uuid, p_reason text,
                                              p_request uuid)
returns table (user_id uuid, old_en text, old_ar text, new_en text, new_ar text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.agents');
  v_region text;
  v_old public.agent;
  v_new public.agent;
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select a.region into v_region from public.account a where a.id = p_account for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform app.add_account_agents(p_account);
  select * into v_old from public.agent g
    where g.account_id = p_account and g.catalogue_agent_id = p_old and g.chosen_at is not null;
  if not found then raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-146'; end if;
  select * into v_new from public.agent g
    where g.account_id = p_account and g.catalogue_agent_id = p_new and g.chosen_at is null;
  if not found or not app.agent_allowed(p_account, p_new) then
    raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-146';
  end if;
  update public.agent g set chosen_at = null, enabled = false, paused_by_platform = false where g.id = v_old.id;
  update public.agent g set chosen_at = v_old.chosen_at, enabled = true where g.id = v_new.id;
  perform app.pause_agent_tasks(array[v_old.id]);
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, item_ids, before, after,
                                    reason, request_id)
  values (p_staff, v_role, 'account.agent_swap', v_region, p_account, array[p_old, p_new],
          jsonb_build_object('agent', v_old.slug), jsonb_build_object('agent', v_new.slug), btrim(p_reason), p_request);
  return query select m.user_id, v_old.name_en, v_old.name_ar, v_new.name_en, v_new.name_ar
    from public.membership m where m.account_id = p_account and m.state = 'active' and m.role in ('owner', 'admin');
end
$$;

-- 3. RULE-148 (P): the plans that already have a list. The number of a plan with all agents does not change.
with coordinator as (
  select c.id from platform.catalogue_agent c where c.is_coordinator and c.deleted_at is null
), added as (
  insert into platform.plan_agent (plan_id, catalogue_agent_id, position)
    select l.plan_id, c.id, max(l.position) + 1
    from platform.plan_agent l join platform.plan p on p.id = l.plan_id cross join coordinator c
    where not p.all_agents
    group by l.plan_id, c.id
    having not bool_or(l.catalogue_agent_id = c.id)
  returning plan_id)
update platform.plan p set enabled_agent_limit = least(p.enabled_agent_limit + 1, 100)
  where p.id in (select a.plan_id from added a);

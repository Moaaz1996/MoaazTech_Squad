-- Wave C (CR-030; ADR-040 §11; RULE-163, EC-327; US-160; API-205, API-206): the form of a plan.
--   1. The system makes the code of a plan: P (paid) or F (free: a trial), I (individual) or O (organization), and a number of
--      at least three digits that goes on from the highest one, for example PI-001. The plans there are get such a code too,
--      the oldest first. The internal plan keeps its name, because the first set-up finds it by that; so does the archived team
--      trial, which no rule allows any more.
--   2. Making and changing a plan and its discount needs no reason any more. The audit entry still has who, what and when.
-- The code that is deployed before this keeps working: the code it sends is ignored, its reason is kept.
-- Rollback: `save_plan` and the check of the code as in 20270112000000 and 20261226000000, then drop `next_plan_code`.

alter table platform.plan drop constraint plan_code_check;
alter table platform.plan add constraint plan_code_check check (code ~ '^[A-Za-z0-9-]{2,40}$');

create function platform.next_plan_code(p_kind text, p_account_type text) returns text
language sql stable set search_path = ''
as $$
  select x.prefix || case when x.number < 1000 then lpad(x.number::text, 3, '0') else x.number::text end
    from (select k.prefix,
                 1 + coalesce((select max(substr(p.code, 4)::int) from platform.plan p
                                where p.code ~ ('^' || k.prefix || '[0-9]{3,9}$')), 0) as number
            from (select case p_kind when 'paid' then 'P' when 'trial' then 'F' end
                         || case p_account_type when 'individual' then 'I' when 'organization' then 'O' end
                         || '-' as prefix) k) x
$$;
revoke execute on function platform.next_plan_code(text, text) from public;

do $$
declare
  v_plan platform.plan;
begin
  -- The team trial was archived before "no trial for a team" (plan_trial_personal, not validated for it): its row stays as it is.
  for v_plan in select * from platform.plan p
                 where p.kind = 'paid' or (p.kind = 'trial' and p.account_type = 'individual')
                 order by p.created_at, p.id loop
    update platform.plan p set code = platform.next_plan_code(v_plan.kind, v_plan.account_type) where p.id = v_plan.id;
  end loop;
end
$$;

CREATE OR REPLACE FUNCTION staff_view.save_plan(p_staff uuid, p_plan uuid, p_values jsonb, p_reason text, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := platform.require_platform_owner(p_staff);
  v_before jsonb;
  v platform.plan;
  v_agents uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('platform-plan'));
  if p_plan is null then
    v.id := gen_random_uuid();
    v.kind := p_values ->> 'kind';
    v.account_type := p_values ->> 'account_type';
    v.code := platform.next_plan_code(v.kind, v.account_type);       -- RULE-163: under the lock above (EC-327)
    v.is_default_trial := false;
    v.all_agents := false;
    v.is_offered := false;
    v.created_at := now();
    v.updated_at := now();
  else
    select * into v from platform.plan p where p.id = p_plan for update;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    v_before := platform.plan_json(p_plan);
    -- An account type never loses its default trial by this: another plan takes over first.
    if v.is_default_trial and ((p_values ->> 'archived')::boolean or not (p_values ->> 'is_default_trial')::boolean) then
      raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-132';
    end if;
  end if;
  v.name_en := coalesce(p_values ->> 'name_en', v.name_en);
  v.name_ar := coalesce(p_values ->> 'name_ar', v.name_ar);
  v.trial_days := coalesce((p_values ->> 'trial_days')::int, v.trial_days);
  v.seat_limit := coalesce((p_values ->> 'seat_limit')::int, v.seat_limit);
  v.enabled_agent_limit := coalesce((p_values ->> 'enabled_agent_limit')::int, v.enabled_agent_limit);
  v.invitations_per_day := coalesce((p_values ->> 'invitations_per_day')::int, v.invitations_per_day);
  v.storage_quota_bytes := coalesce((p_values ->> 'storage_quota_bytes')::bigint, v.storage_quota_bytes);
  v.active_task_limit := coalesce((p_values ->> 'active_task_limit')::int, v.active_task_limit);
  v.platform_search_monthly_limit :=
    coalesce((p_values ->> 'platform_search_monthly_limit')::int, v.platform_search_monthly_limit);
  v.is_default_trial := coalesce((p_values ->> 'is_default_trial')::boolean, v.is_default_trial);
  v.all_agents := coalesce((p_values ->> 'all_agents')::boolean, v.all_agents);
  v.is_offered := coalesce((p_values ->> 'is_offered')::boolean, v.is_offered);
  if p_values ? 'monthly_token_limit' then v.monthly_token_limit := (p_values ->> 'monthly_token_limit')::bigint; end if;
  if (p_values ->> 'archived') is not null then
    v.archived_at := case when (p_values ->> 'archived')::boolean then coalesce(v.archived_at, now()) end;
  end if;
  if v.archived_at is not null then v.is_offered := false; end if;
  if v.is_default_trial and v.archived_at is null then
    update platform.plan p set is_default_trial = false
      where p.account_type = v.account_type and p.is_default_trial and p.archived_at is null and p.id <> v.id;
  end if;
  if p_plan is null then
    insert into platform.plan select v.*;
  else
    update platform.plan p
      set name_en = v.name_en, name_ar = v.name_ar, trial_days = v.trial_days, seat_limit = v.seat_limit,
          enabled_agent_limit = v.enabled_agent_limit, invitations_per_day = v.invitations_per_day,
          storage_quota_bytes = v.storage_quota_bytes, active_task_limit = v.active_task_limit,
          platform_search_monthly_limit = v.platform_search_monthly_limit, is_default_trial = v.is_default_trial,
          all_agents = v.all_agents, archived_at = v.archived_at, monthly_token_limit = v.monthly_token_limit,
          is_offered = v.is_offered
      where p.id = p_plan;
  end if;
  if p_values ? 'agent_ids' then
    v_agents := array(select x::uuid from jsonb_array_elements_text(p_values -> 'agent_ids') as x);
    delete from platform.plan_agent l where l.plan_id = v.id;
    insert into platform.plan_agent (plan_id, catalogue_agent_id, position)
      select v.id, a.id, a.i::int from unnest(v_agents) with ordinality as a(id, i);
  end if;
  if p_values ? 'prices' or jsonb_typeof(p_values -> 'discount') = 'object' then           -- RULE-159: paid plans only
    if v.kind <> 'paid' then raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-159'; end if;
  end if;
  if p_values ? 'prices' then
    delete from platform.plan_price r where r.plan_id = v.id and p_values -> 'prices' ? r.period;
    insert into platform.plan_price (plan_id, period, amount_minor)
      select v.id, k.key, k.value::bigint from jsonb_each_text(p_values -> 'prices') k where k.value is not null;
  end if;
  if p_values ? 'discount' then perform platform.put_discount(p_staff, v.id, null, p_values -> 'discount'); end if;
  if v.archived_at is null and not v.all_agents
     and not exists (select 1 from platform.plan_agent l where l.plan_id = v.id) then       -- EC-277
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-145';
  end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, item_ids, before, after, reason, request_id)
  values (p_staff, v_role, case when p_plan is null then 'plan.create' else 'plan.change' end, array[v.id], v_before,
          platform.plan_json(v.id), nullif(btrim(p_reason), ''), p_request);
  return v.id;
exception when check_violation or not_null_violation or foreign_key_violation then
  raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
end
$function$
;

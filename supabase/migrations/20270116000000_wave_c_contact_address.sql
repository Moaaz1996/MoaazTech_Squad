-- Wave C, landing page (CR-031; ADR-040 §12; RULE-162, EC-326; US-159; API-226, API-227): the public contact address.
--   1. `platform.setting.contact_email`: empty until the platform owner sets it.
--   2. The platform owner changes it in the portal, without a reason (RULE-117); who, when, before and after are in the audit log.
--   3. `app.public_contact_email()`: the landing page reads this one address and nothing else.
-- The deployed code keeps working with it. Rollback: drop the two functions, create the view of 20270110000000 again, drop the column.
alter table platform.setting
  add column contact_email text
    constraint setting_contact_email_check check (char_length(contact_email) <= 254 and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+$');

create or replace view staff_view.platform_setting with (security_barrier = true) as
select s.automatic_trial_start, s.automatic_trials_per_day, app.automatic_trials_today() as automatic_trials_today,
       s.summary_enabled, to_char(s.summary_time, 'HH24:MI') as summary_time, s.summary_topics, s.summary_language,
       s.contact_email
from platform.setting s;

-- Null takes the address away. Nothing is written when it stays the same.
create function staff_view.set_contact_email(p_staff uuid, p_email text, p_request uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'settings.change');
  v_old text;
begin
  if v_role <> 'platform_owner' then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select s.contact_email into v_old from platform.setting s for update;
  if v_old is not distinct from p_email then return; end if;
  update platform.setting s set contact_email = p_email, updated_at = now(), updated_by_staff_id = p_staff;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, before, after, request_id)
  values (p_staff, v_role, 'setting.change', jsonb_build_object('contactEmail', v_old),
          jsonb_build_object('contactEmail', p_email), p_request);
end
$$;

create function app.public_contact_email() returns text
language sql stable security definer set search_path = ''
as $$ select s.contact_email from platform.setting s $$;

revoke execute on function staff_view.set_contact_email(uuid, text, uuid), app.public_contact_email()
  from public, anon, authenticated;
grant execute on function staff_view.set_contact_email(uuid, text, uuid) to msq_staff;
grant execute on function app.public_contact_email() to msq_global;

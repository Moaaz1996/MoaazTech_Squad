-- TESTS ONLY. Since CR-020 C3 an account acts only with a live subscription (RULE-132). Tests that insert an active account,
-- or set one to active by SQL, get a plan without an end here, as if the platform staff had given it: the internal plan for
-- an individual account, the limits of the organization trial for an organization. Deferred, and only for an account without
-- any subscription, so the real activation (API-172), the owner bootstrap and tests with their own subscription win.
create schema test_support;
create function test_support.live_subscription() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan uuid := (select p.id from platform.plan p
                  where p.code = case new.type when 'organization' then 'trial-organization' else 'internal' end);
begin
  if new.type = 'platform' then return null; end if;   -- CR-028: the workspace works without any subscription (RULE-161)
  if new.state = 'active' and not exists (select 1 from public.account_subscription s where s.account_id = new.id) then
    insert into public.account_subscription (account_id, plan_id, status, live_since, reason)
    values (new.id, v_plan, 'active', timestamptz '2000-01-01', 'test');   -- the test clock may be in the past
  elsif tg_op = 'UPDATE' and new.type <> old.type then
    update public.account_subscription s set plan_id = v_plan where s.account_id = new.id;
  end if;
  return null;
end
$$;
create constraint trigger test_live_subscription after insert or update of state, type on public.account
  deferrable initially deferred for each row execute function test_support.live_subscription();

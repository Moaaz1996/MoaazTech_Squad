-- =====================================================================================================
-- Phase 07 security review fixes (docs/07-security/security-review.md).
-- Never edit this file after it has been applied anywhere; add a new migration instead.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- SEC-001 (NFR-004, RULE-065, ADR-004): the second factor cannot be skipped through the Supabase Data API or
-- Realtime. The browser carries the project's publishable key (Realtime), so anyone who knows the owner's
-- password can ask Supabase Auth directly for a password-only (AAL1) `authenticated` token. The app never
-- uses such a token for data (the server connects as the database owner), but the `authenticated` grants and
-- owner policies of the initial migration would let it read and change every row of the account wherever the
-- `public` schema is exposed through the Data API (the Supabase dashboard default). A restrictive policy on
-- every table with row-level security requires `aal = aal2` (password + TOTP) for any `authenticated` access,
-- as Supabase documents for enforcing MFA. Restrictive policies are AND-ed with the existing ones, so the
-- account isolation of ADR-016 is unchanged. Realtime tokens use the separate `msq_realtime` role (ADR-017)
-- and are not affected.
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select n.nspname as schema_name, c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname = 'public' and c.relrowsecurity
  loop
    execute format(
      'create policy %I on %I.%I as restrictive for all to authenticated '
      || 'using ((select auth.jwt() ->> ''aal'') = ''aal2'') '
      || 'with check ((select auth.jwt() ->> ''aal'') = ''aal2'')',
      r.table_name || '_require_aal2', r.schema_name, r.table_name);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- TD-050 / DEF-007 (RULE-062, EC-036): a job that was already running when "Delete everything" committed must
-- not leave data behind. The deletion job waits until every such job's lock has expired before it sweeps
-- storage (src/modules/privacy/data-rights.ts), so the account stays `deleting` for the whole life of any
-- such job. Rows those jobs could still create that hang on the account alone (and not on a purged parent,
-- which a foreign key already refuses) are refused here while the account is `deleting`: notifications,
-- usage records, budget alerts, daily reports, proposals and web-search counters. Nothing of the account is
-- written to these tables by the deletion itself.
-- -----------------------------------------------------------------------------------------------------
create function app.reject_write_while_deleting() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.account a where a.id = new.account_id and a.status = 'deleting') then
    raise exception 'ACCOUNT_DELETING' using errcode = 'P0001', hint = 'RULE-062: the account is being deleted';
  end if;
  return new;
end
$$;
revoke all on function app.reject_write_while_deleting() from public, anon, authenticated;

create trigger notification_not_while_deleting before insert on public.notification
  for each row execute function app.reject_write_while_deleting();
create trigger ai_usage_not_while_deleting before insert on public.ai_usage
  for each row execute function app.reject_write_while_deleting();
create trigger budget_alert_not_while_deleting before insert on public.budget_alert
  for each row execute function app.reject_write_while_deleting();
create trigger daily_report_not_while_deleting before insert on public.daily_report
  for each row execute function app.reject_write_while_deleting();
create trigger proposal_not_while_deleting before insert on public.proposal
  for each row execute function app.reject_write_while_deleting();
create trigger web_search_usage_not_while_deleting before insert on ops.web_search_usage
  for each row execute function app.reject_write_while_deleting();

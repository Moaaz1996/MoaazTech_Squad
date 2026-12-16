-- =====================================================================================================
-- CR-017 slice B4: "Delete everything" removes only the categories the owner ticked (RULE-093; owner decisions
-- Q-21, Q-22 of 2026-12-15). US-056, FR-065, RULE-062, EC-127, EC-146..EC-151, API-104, SEC-002 / TD-050.
-- Design: data-model.md §2.10 ("public.deletion_request.categories", "Delete everything by category"), CR-017 §3.7.
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. Apply it to staging (owner approval at that moment)
-- BEFORE the B4 code is deployed there (SEC-025 deploy order: the B4 code writes `categories` and `sweep_prefixes`
-- on every deletion, so code before migration makes "Delete everything" fail). Apply it after
-- `20261217000000_password_save_check.sql`. Never edit this file after it has been applied anywhere; add a new
-- migration instead. The applied migrations `20261215000000`, `20261216000000` and `20261217000000` are not changed.
--
-- Changes (additive; existing rows are kept and completed):
--   1. `public.deletion_request.categories text[] not null`: the ticked categories (13 keys, none repeated, at least
--      one). Existing rows were full deletions and get all 13.
--   2. `public.deletion_request.sweep_prefixes text[] not null default '{}'` (as built, progress.md §3am, DEV-183):
--      the storage prefixes of the removed items (one per removed document, meeting or export, e.g.
--      `documents/<account>/<document>`). With some categories kept, the background job can no longer sweep the
--      account's whole `documents/` prefix (it holds chat attachments and knowledge files), so the transaction that
--      removes the rows records which objects go. Prefixes hold ids only, never a file name or content.
--   3. SEC-002 / TD-050 scoped to the categories being removed (DEV-184): `app.reject_write_while_deleting()` now
--      takes the table's category as its trigger argument and refuses an insert only while the account is
--      `deleting` AND an open deletion request (not completed) includes that category. With every category ticked
--      this is exactly the SEC-002 behaviour; with some ticked, new rows of the kept categories are accepted
--      (a notification while only "Reminders" is being removed is not refused). The six triggers are re-created
--      with their category: notification → notifications; ai_usage, budget_alert, ops.web_search_usage →
--      ai_connections; daily_report → reports_tracking; proposal → knowledge.
--   4. SEC-045 (phase 07 B4 review; closes TD-075): six more tables get the same refusal, the account-only tables a
--      job that was still running could write into after the purge (no parent row whose removal a foreign key
--      would enforce): note, task → notes_tasks; reminder → reminders; thread → chats; kb_item → knowledge;
--      scheduled_task → reports_tracking. A write the owner makes there while that category is still being removed
--      (at most the lock of a running job, about 6 minutes) is answered `409 CONFLICT`.
--
-- RLS, grants, the restrictive `<table>_require_aal2` policies and the activity event list are not changed. The
-- sign-in data (`app_user.totp_enabled`, `ops.user_session`, `ops.auth_challenge`, `ops.auth_email_code`,
-- `ops.reauth_grant`, `ops.auth_lockout`) is not touched by this migration or by "Delete everything".
-- =====================================================================================================

-- RULE-093: the 13 category keys of openapi.yaml `DeleteCategory`, in the dialog's order.
create function app.delete_categories_valid(p_categories text[]) returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_categories is not null
    and cardinality(p_categories) between 1 and 13
    and p_categories <@ array['chats', 'knowledge', 'notes_tasks', 'reminders', 'meetings', 'reports_tracking',
                              'notifications', 'agents', 'ai_connections', 'telegram', 'exports', 'activity_log',
                              'preferences']::text[]
    and cardinality(p_categories) = (select count(distinct c) from unnest(p_categories) as c)
$$;
revoke all on function app.delete_categories_valid(text[]) from public, anon, authenticated;

-- Storage prefixes of removed items: one of the five storage prefixes (ADR-006), then the request's own account id
-- and the item's part, so the background sweep can never reach another account's objects or a whole prefix.
create function app.sweep_prefixes_valid(p_prefixes text[], p_account uuid) returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_prefixes is not null
    and not exists (
      select 1 from unnest(p_prefixes) as p
      where p !~ ('^(documents|doc-text|meeting-audio|meeting-text|exports)/' || p_account::text
                  || '/[0-9A-Za-z_-][0-9A-Za-z._/-]{0,199}$')
    )
$$;
revoke all on function app.sweep_prefixes_valid(text[], uuid) from public, anon, authenticated;

alter table public.deletion_request
  add column categories text[],
  add column sweep_prefixes text[] not null default '{}';

update public.deletion_request
set categories = array['chats', 'knowledge', 'notes_tasks', 'reminders', 'meetings', 'reports_tracking',
                       'notifications', 'agents', 'ai_connections', 'telegram', 'exports', 'activity_log',
                       'preferences']::text[]
where categories is null;

alter table public.deletion_request
  alter column categories set not null,
  add constraint deletion_request_categories_check check (app.delete_categories_valid(categories)),
  add constraint deletion_request_sweep_prefixes_check check (app.sweep_prefixes_valid(sweep_prefixes, account_id));

-- -----------------------------------------------------------------------------------------------------
-- SEC-002 / TD-050, scoped by category (RULE-093). The function keeps its name and grants; the trigger argument
-- names the category of the table. Without an argument (no such trigger exists any more) it refuses as before.
-- -----------------------------------------------------------------------------------------------------
create or replace function app.reject_write_while_deleting() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.account a where a.id = new.account_id and a.status = 'deleting')
     and (
       tg_nargs = 0
       or exists (
         select 1 from public.deletion_request d
         where d.account_id = new.account_id and d.completed_at is null and tg_argv[0] = any (d.categories)
       )
     ) then
    raise exception 'ACCOUNT_DELETING' using errcode = 'P0001', hint = 'RULE-062, RULE-093: this data is being deleted';
  end if;
  return new;
end
$$;
revoke all on function app.reject_write_while_deleting() from public, anon, authenticated;

drop trigger notification_not_while_deleting on public.notification;
drop trigger ai_usage_not_while_deleting on public.ai_usage;
drop trigger budget_alert_not_while_deleting on public.budget_alert;
drop trigger daily_report_not_while_deleting on public.daily_report;
drop trigger proposal_not_while_deleting on public.proposal;
drop trigger web_search_usage_not_while_deleting on ops.web_search_usage;

create trigger notification_not_while_deleting before insert on public.notification
  for each row execute function app.reject_write_while_deleting('notifications');
create trigger ai_usage_not_while_deleting before insert on public.ai_usage
  for each row execute function app.reject_write_while_deleting('ai_connections');
create trigger budget_alert_not_while_deleting before insert on public.budget_alert
  for each row execute function app.reject_write_while_deleting('ai_connections');
create trigger daily_report_not_while_deleting before insert on public.daily_report
  for each row execute function app.reject_write_while_deleting('reports_tracking');
create trigger proposal_not_while_deleting before insert on public.proposal
  for each row execute function app.reject_write_while_deleting('knowledge');
create trigger web_search_usage_not_while_deleting before insert on ops.web_search_usage
  for each row execute function app.reject_write_while_deleting('ai_connections');

-- SEC-045 (closes TD-075): the account-only tables a still-running job could write into after the purge.
create trigger note_not_while_deleting before insert on public.note
  for each row execute function app.reject_write_while_deleting('notes_tasks');
create trigger task_not_while_deleting before insert on public.task
  for each row execute function app.reject_write_while_deleting('notes_tasks');
create trigger reminder_not_while_deleting before insert on public.reminder
  for each row execute function app.reject_write_while_deleting('reminders');
create trigger thread_not_while_deleting before insert on public.thread
  for each row execute function app.reject_write_while_deleting('chats');
create trigger kb_item_not_while_deleting before insert on public.kb_item
  for each row execute function app.reject_write_while_deleting('knowledge');
create trigger scheduled_task_not_while_deleting before insert on public.scheduled_task
  for each row execute function app.reject_write_while_deleting('reports_tracking');

-- CR-035 (US-151, US-152; RULE-152..RULE-154, RULE-156; FR-170, FR-171; ADR-049): app links, step 2: Outlook mail.
--   1. Cards of the kinds `mail` and `reply`. Mails are never stored; a card holds the text that the person sends.
--   2. public.app_recipient: a keyed hash of each address that the person confirmed a mail to, for the mark "New recipient".
--   3. Sources of the kind `mail` under an answer: the subject and the link to the mail in the person's own mailbox.
--   4. The activity log knows `app_mail_sent` (provider only: no address, no text).
--   5. The nightly step ends the mail part 30 days after the plan stopped to include it, and leaves files and calendars alone (EC-302).
-- No data is changed. The deployed code keeps working with it.
-- Rollback: put app.clean_up_app_links(), app.end_app_links() and the three checks back, drop column
-- public.app_connection.mail_paused_since and table public.app_recipient.

alter table public.app_action drop constraint app_action_kind_check,
  add constraint app_action_kind_check check (kind in ('event_create', 'event_update', 'event_cancel', 'mail', 'reply'));
-- RULE-153: at most 20 confirmed mails for each person and day.
create index app_action_mail_idx on public.app_action (account_id, owner_user_id, confirmed_at) where kind in ('mail', 'reply');

alter table public.message_citation drop constraint message_citation_kind_check,
  add constraint message_citation_kind_check check (kind in ('web', 'kb', 'document', 'expertise', 'mail'));

alter table public.activity_log drop constraint activity_log_event_check,
  add constraint activity_log_event_check check (event in (
    'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added',
    'key_removed', 'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded', 'delete_everything',
    'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled', 'password_changed', 'password_reset',
    'member_invited', 'invitation_cancelled', 'member_joined', 'member_role_changed', 'member_removed', 'member_left',
    'ownership_offered', 'ownership_offer_ended', 'ownership_transferred', 'place_changed', 'account_deleted', 'account_restored',
    'mfa_backup_code_used', 'mfa_backup_codes_created', 'app_connected', 'app_disconnected', 'app_event_changed', 'app_mail_sent'));

create table public.app_recipient (
  account_id    uuid not null references public.account (id) on delete cascade,
  owner_user_id uuid not null default app.current_user_id(),
  address_hash  text not null check (char_length(address_hash) = 64),
  created_at    timestamptz not null default now(),
  primary key (account_id, owner_user_id, address_hash)
);
create index app_recipient_owner_idx on public.app_recipient (owner_user_id);
alter table public.app_recipient enable row level security;
revoke all on public.app_recipient from public, anon, authenticated;
grant select, insert, update, delete on public.app_recipient to msq_app;
create policy app_recipient_require_aal2 on public.app_recipient as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy app_recipient_tenant on public.app_recipient for all to msq_app
  using (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()))
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy app_recipient_account_writable_insert on public.app_recipient as restrictive for insert to msq_app
  with check (app.account_writable(account_id));

alter table public.app_connection add column mail_paused_since timestamptz;  -- EC-302: only the mail part is not in the plan

create or replace function app.end_app_links() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'membership' then
    delete from public.app_connection c where c.account_id = new.account_id and c.owner_user_id = new.user_id;
    delete from public.app_recipient r where r.account_id = new.account_id and r.owner_user_id = new.user_id;
  elsif tg_table_name = 'login' then
    delete from public.app_connection c where c.owner_user_id = new.user_id;
    delete from public.app_recipient r where r.owner_user_id = new.user_id;
  else
    delete from public.app_connection c where c.account_id = new.id;
    delete from public.app_recipient r where r.account_id = new.id;
  end if;
  return null;
end
$$;

create or replace function app.clean_up_app_links(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  n integer;
begin
  update public.app_connection c set paused_since = case when x.used then null else p_now end
    from (select d.id, exists (select 1 from unnest(d.parts) q where app.app_part_in_plan(d.account_id, q)) as used
          from public.app_connection d) x
    where x.id = c.id and x.used = (c.paused_since is not null);
  delete from public.app_connection c where c.paused_since <= p_now - interval '30 days';
  get diagnostics n = row_count;
  -- EC-302: a plan with files and calendars but without mail. The connection stays, its mail part ends after 30 days.
  update public.app_connection c set mail_paused_since = case when x.paused then p_now end
    from (select d.id, 'mail' = any (d.parts) and cardinality(d.parts) > 1
                       and not app.app_part_in_plan(d.account_id, 'mail') as paused
          from public.app_connection d) x
    where x.id = c.id and x.paused = (c.mail_paused_since is null);
  update public.app_connection c set parts = array_remove(c.parts, 'mail'), mail_paused_since = null
    where c.mail_paused_since <= p_now - interval '30 days';
  update public.app_action a set state = 'expired' where a.state = 'open' and a.expires_at <= p_now;
  -- RULE-156 g: the content of a card goes 30 days after the card ended.
  update public.app_action a set payload = '{}', before = null
    where a.expires_at <= p_now - interval '29 days' and a.payload <> '{}';
  return n;
end
$$;

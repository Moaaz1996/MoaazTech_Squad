-- CR-035 (US-148, FR-167, RULE-149, RULE-150, EC-293..EC-295, EC-348; ADR-049): app links, step 1b: files from OneDrive and Google Drive.
--   1. public.document_source: which file at Microsoft or Google a copy was made from ("Get newest version").
--   2. When a connection with Google ends, whatever the reason, the copies of files from that Google account and everything that was
--      taken from them are deleted (Google's terms). Copies from OneDrive stay.
--   3. ops.storage_deletion: stored files whose rows a trigger deleted; the nightly step deletes them from the storage.
-- No data is changed. The deployed code keeps working with it.
-- Rollback: drop trigger app_connection_google_files on public.app_connection, function app.delete_google_files(),
-- tables ops.storage_deletion and public.document_source.

create table public.document_source (
  document_id      uuid primary key,
  account_id       uuid not null references public.account (id) on delete cascade,
  owner_user_id    uuid not null default app.current_user_id(),
  provider         text not null check (provider in ('microsoft', 'google')),
  external_account text not null check (char_length(external_account) between 1 and 300),  -- app_connection.external_id
  file_id          text not null check (char_length(file_id) between 1 and 500),
  created_at       timestamptz not null default now(),
  foreign key (document_id, account_id) references public.document (id, account_id) on delete cascade
);
create index document_source_account_idx on public.document_source (account_id, owner_user_id, provider, external_account);

alter table public.document_source enable row level security;
revoke all on public.document_source from public, anon, authenticated;
grant select, insert, update, delete on public.document_source to msq_app;
create policy document_source_require_aal2 on public.document_source as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy document_source_tenant on public.document_source for all to msq_app
  using (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()))
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy document_source_account_writable_insert on public.document_source as restrictive for insert to msq_app
  with check (app.account_writable(account_id));

create table ops.storage_deletion (
  storage_key text primary key check (char_length(storage_key) between 1 and 500),
  created_at  timestamptz not null default now()
);
alter table ops.storage_deletion enable row level security;
revoke all on ops.storage_deletion from public, anon, authenticated;
grant select, insert, update, delete on ops.storage_deletion to msq_system;
create policy storage_deletion_system on ops.storage_deletion for all to msq_system using (true) with check (true);

create function app.delete_google_files() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_files uuid[] := array(select s.document_id from public.document_source s
                          where s.account_id = old.account_id and s.owner_user_id = old.owner_user_id
                            and s.provider = 'google' and s.external_account = old.external_id);
begin
  if cardinality(v_files) = 0 then return null; end if;
  insert into ops.storage_deletion (storage_key)
    select k.key from public.document d cross join lateral (values (d.storage_key), (d.text_key)) k (key)
    where d.id = any (v_files) and k.key is not null
    on conflict do nothing;
  delete from public.proposal p where p.account_id = old.account_id and p.source_document_id = any (v_files);
  delete from public.kb_item i where i.account_id = old.account_id and i.source_document_id = any (v_files);
  delete from public.document d where d.account_id = old.account_id and d.id = any (v_files);
  return null;
end
$$;
create trigger app_connection_google_files after delete on public.app_connection
  for each row when (old.provider = 'google') execute function app.delete_google_files();
revoke execute on function app.delete_google_files() from public, anon, authenticated;

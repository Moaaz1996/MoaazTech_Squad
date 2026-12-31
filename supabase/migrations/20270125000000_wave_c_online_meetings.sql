-- CR-037 (US-173..US-176; RULE-175..RULE-180; FR-193..FR-197; ADR-051): record online meetings with sound and optional video.
--   1. public.meeting_chunk gets the video of the same 5 minutes. `size_bytes` holds ALL stored bytes of the part (sound and video),
--      so the functions that count the storage of an account stay as they are.
--   2. Bytes of recordings and uploads that are no longer stored stop counting.
--   3. public.account.storage_notice: the highest mark (80 or 100 %) that was already told (RULE-179).
--   4. app.note_storage_use(): compares the use with the marks; gives the people to tell only when a mark was passed.
--   5. Sources of the kind `meeting` under an answer of the Coordinator (RULE-180).
-- The deployed code keeps working with it.
-- Rollback: drop function app.note_storage_use(); recreate view app.customer_account and the functions that read it, then drop
-- column public.account.storage_notice; drop the three columns of public.meeting_chunk;
-- put the check message_citation_kind_check back (first delete the rows of the kind `meeting`).

alter table public.meeting_chunk
  add column video_key text check (video_key is null or char_length(video_key) between 1 and 500),
  add column video_bytes integer check (video_bytes is null or video_bytes between 1 and 50331648),  -- 48 MB (RULE-176)
  add constraint meeting_chunk_video_check check ((video_key is null) = (video_bytes is null));
comment on column public.meeting_chunk.size_bytes is 'All stored bytes of the part: sound and video (CR-037)';

update public.meeting_chunk set size_bytes = null where storage_key is null and size_bytes is not null;
update public.meeting set upload_size_bytes = null where upload_key is null and upload_size_bytes is not null;

alter table public.account add column storage_notice smallint not null default 0 check (storage_notice in (0, 80, 100));
-- The view of the customers has every column of the table (CR-028).
create or replace view app.customer_account as select a.* from public.account a where a.type <> 'platform';

alter table public.message_citation drop constraint message_citation_kind_check,
  add constraint message_citation_kind_check
    check (kind in ('web', 'kb', 'document', 'expertise', 'mail', 'meeting'));

-- RULE-179: security definer, because the use of the whole account and its leader are not visible to every member. Only for the
-- account of the context; the row lock lets one of two uploads at the same moment tell people.
create function app.note_storage_use() returns table (level smallint, user_id uuid)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := app.current_account();
  v_quota   bigint;
  v_used    bigint;
  v_old     smallint;
  v_new     smallint;
begin
  select a.storage_notice into v_old from public.account a where a.id = v_account for update;
  if not found then return; end if;
  select e.storage_quota_bytes into v_quota from app.current_account_entitlements() e;
  select u.storage_bytes into v_used from app.current_account_usage() u;
  v_new := case when coalesce(v_quota, 0) <= 0 then 0
                when v_used >= v_quota then 100
                when v_used::numeric > v_quota::numeric * 0.8 then 80
                else 0 end;
  if v_new = v_old then return; end if;
  update public.account a set storage_notice = v_new where a.id = v_account;
  if v_new < v_old then return; end if;
  return query
    select v_new, m.user_id from public.membership m
    where m.account_id = v_account and m.state = 'active'
      and (m.role in ('owner', 'admin') or m.user_id = app.current_user_id());
end
$$;
revoke execute on function app.note_storage_use() from public;
grant execute on function app.note_storage_use() to msq_app;

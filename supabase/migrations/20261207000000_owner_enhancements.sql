-- =====================================================================================================
-- CR-012: owner enhancements (FR-102, FR-103, FR-108; RULE-080, RULE-081; EC-084). Design: data-model.md §2.8.
--
-- Additive only: three nullable columns, one check per column, the pin limit and one partial index. Nothing is
-- removed or renamed and existing rows stay valid. Every new column is covered by the existing RLS policies of
-- its table (`account_id = app.current_account()`, `app_user` included) and by the restrictive
-- `<table>_require_aal2` policies (CR-007), which apply per table, not per column.
--
-- Applied to staging by hand with the owner's approval (CR-012 §4). Never edit this file after it has been
-- applied anywhere; add a new migration instead.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. The owner's display name (FR-102, RULE-081, CR-012 D-1, D-2)
-- -----------------------------------------------------------------------------------------------------
-- Optional, per person (a v2 team member has their own, ADR-016). The domain layer also normalises to NFC,
-- trims every Unicode space, rejects text-direction override and isolate characters and stores an empty
-- result as null. Exported with the app_user row (account.json); "Delete everything" sets it to null.
alter table public.app_user
  add column display_name text,
  add constraint app_user_display_name_check check (
    display_name is null
    or (
      char_length(display_name) between 1 and 60
      and display_name = btrim(display_name)
      and display_name !~ '[[:cntrl:]]'
    )
  );

comment on column public.app_user.display_name is
  'CR-012 FR-102 RULE-081: the owner''s display name (1-60, trimmed, no control characters) or null (the e-mail is shown). Never sent to AI providers, Telegram or e-mails.';

-- -----------------------------------------------------------------------------------------------------
-- 2. Agent colours (FR-103, CR-012 D-3)
-- -----------------------------------------------------------------------------------------------------
-- One of the 8 palette keys of design-system.md §2.4, or null = automatic (the built-in role colour or the
-- stable colour from the id, DEV-127). Built-in agents may have one too.
alter table public.agent
  add column colour text,
  add constraint agent_colour_check check (
    colour is null or colour in ('violet', 'amber', 'pink', 'rose', 'cyan', 'teal', 'lime', 'blue')
  );

comment on column public.agent.colour is
  'CR-012 FR-103: palette key (violet, amber, pink, rose, cyan, teal, lime, blue) or null = automatic.';

-- -----------------------------------------------------------------------------------------------------
-- 3. Pinned conversations (FR-108, RULE-080, RULE-018)
-- -----------------------------------------------------------------------------------------------------
-- `thread.pinned` stays the flag the retention job reads (RULE-018); `pinned_at` orders pinned threads (most
-- recently pinned first, CR-012 D-9). Backfill: the Trash removes a pin (RULE-080), and a pin that is kept
-- takes the thread's last update as its pin time.
alter table public.thread
  add column pinned_at timestamptz;

update public.thread set pinned = false where pinned and trashed_at is not null;
update public.thread set pinned_at = updated_at where pinned and pinned_at is null;

alter table public.thread
  add constraint thread_pinned_at_matches check (pinned = (pinned_at is not null));

comment on column public.thread.pinned_at is
  'CR-012 FR-108 RULE-080: when the thread was pinned; set exactly when pinned is true.';

-- RULE-080: at most 10 pinned threads not in the Trash per account, checked at commit (the same pattern as the
-- RULE-067 agent limit). The transaction-scoped advisory lock per account makes two pins committed at the same
-- moment count one after the other, so they can never pass together (EC-084): the second waits for the first
-- to commit and then counts with a fresh snapshot (READ COMMITTED takes one per statement).
create function app.check_pinned_thread_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('thread_pinned_limit:' || new.account_id::text, 0)
  );
  if (
    select count(*) from public.thread t
    where t.account_id = new.account_id and t.pinned and t.trashed_at is null
  ) > 10 then
    raise exception using errcode = 'check_violation', message = 'PIN_LIMIT_REACHED', hint = 'RULE-080';
  end if;
  return null;
end
$$;
revoke all on function app.check_pinned_thread_limit() from public, anon, authenticated;

create constraint trigger thread_pinned_limit
  after insert or update of pinned, trashed_at on public.thread
  deferrable initially deferred
  for each row when (new.pinned and new.trashed_at is null)
  execute function app.check_pinned_thread_limit();

-- Pinned conversations first and the pin count (data-model.md §4).
create index thread_pinned_idx on public.thread (account_id, pinned_at desc)
  where pinned and trashed_at is null;

-- CR-026, build 3 (RULE-105, RULE-118; FR-175; ADR-030, amendment "Telegram with two places").
--   1. DEF-042: every member of a team can link the own Telegram; until now one link per account was possible.
--   2. `ended_with_place`: the link ended because the person left the team, not because the person unlinked it.
--   3. The places of a linked person, and moving the link to another one of them without a new code.
-- No data is deleted.

-- -----------------------------------------------------------------------------------------------------
-- 1. One active link per person and account
-- -----------------------------------------------------------------------------------------------------
drop index public.channel_link_account_active_uk;
create unique index channel_link_account_active_uk on public.channel_link (account_id, owner_user_id, channel)
  where status = 'active';

-- -----------------------------------------------------------------------------------------------------
-- 2. A link that ended with the membership
-- -----------------------------------------------------------------------------------------------------
alter table public.channel_link add column ended_with_place boolean not null default false;

create function app.membership_channel_link() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.channel_link l set ended_with_place = true
    where l.account_id = new.account_id and l.owner_user_id = new.user_id and l.status = 'active';
  return null;
end
$$;
create trigger membership_channel_link after update of state on public.membership
  for each row when (old.state = 'active' and new.state <> 'active') execute function app.membership_channel_link();

-- -----------------------------------------------------------------------------------------------------
-- 3. Places
-- -----------------------------------------------------------------------------------------------------
-- The person behind a Telegram account: who has its active link, or had its last one until leaving that team. A person who
-- unlinked it is nobody here (US-041).
create function app.channel_person(p_external text) returns table (link_id uuid, user_id uuid, account_id uuid)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.owner_user_id, l.account_id
  from (select * from public.channel_link c where c.channel = 'telegram' and c.external_user_id = p_external
        order by (c.status = 'active') desc, c.linked_at desc, c.ended_with_place desc limit 1) l
  join identity.login i on i.user_id = l.owner_user_id and i.state = 'active'
  where l.status = 'active' or l.ended_with_place
$$;

-- Before an account is known (webhook): the accounts this person can open. Names only of the person's own places.
create function app.channel_places(p_external text)
returns table (user_id uuid, account_id uuid, account_type text, name text, is_current boolean)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, a.id, a.type, case when a.type = 'organization' then a.name end,
         exists (select 1 from public.channel_link l where l.id = p.link_id and l.status = 'active' and l.account_id = a.id)
  from app.channel_person(p_external) p
  join public.membership m on m.user_id = p.user_id and m.state = 'active'
  join public.account a on a.id = m.account_id
  where app.can_open_account(p.user_id, a.id)
  order by (a.type = 'individual') desc, lower(a.name), a.created_at, a.id
$$;

-- The same for the person of the request: is there more than one place, and what is this one called?
create function app.my_places() returns table (account_id uuid, account_type text, name text)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.type, case when a.type = 'organization' then a.name end
  from public.membership m join public.account a on a.id = m.account_id
  where m.user_id = (select app.current_user_id()) and m.state = 'active' and app.can_open_account(m.user_id, a.id)
  order by (a.type = 'individual') desc, lower(a.name), a.created_at, a.id
$$;

-- "Switch": ends the links of this Telegram account in the other accounts, with their encrypted chat ids. Only for the
-- person who linked it; the caller then writes the link of the current account in the same transaction.
create function app.channel_leave_other_places(p_external text, p_now timestamptz) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
begin
  -- Two presses at the same time wait for each other.
  perform 1 from public.channel_link l where l.channel = 'telegram' and l.external_user_id = p_external order by l.id for update;
  if v_account is null or not exists (select 1 from app.channel_person(p_external) p
                                      where p.user_id = (select app.current_user_id())) then
    raise exception 'NOT_FOUND' using errcode = 'P0001', hint = 'RULE-105';
  end if;
  perform app.channel_end_external_links(p_external, v_account, p_now);
end
$$;

revoke execute on function app.membership_channel_link(), app.channel_person(text), app.channel_places(text), app.my_places(),
  app.channel_leave_other_places(text, timestamptz) from public, anon, authenticated;
grant execute on function app.channel_places(text) to msq_global;
grant execute on function app.my_places(), app.channel_leave_other_places(text, timestamptz) to msq_app;

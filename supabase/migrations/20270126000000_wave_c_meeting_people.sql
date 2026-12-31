-- CR-039 (US-178; RULE-182; FR-199; ADR-051): the participants of an online meeting are the names on its screen.
--   people          names that were read; the pictures themselves are never stored
--   people_pictures how many pictures were read, at most 40 for a meeting
--   people_problem  why the list is empty: `no_model` = the connected AI reads no pictures, `none_read` = no name was found
-- Only new columns with a default, so the deployed code keeps working with it.
-- Rollback: drop the three columns.

alter table public.meeting
  add column people text[] not null default '{}' check (cardinality(people) <= 100),
  add column people_pictures smallint not null default 0 check (people_pictures between 0 and 40),
  add column people_problem text check (people_problem in ('no_model', 'none_read'));

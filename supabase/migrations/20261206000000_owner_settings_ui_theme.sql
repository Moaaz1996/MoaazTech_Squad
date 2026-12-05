-- =====================================================================================================
-- CR-011: appearance setting (FR-100; US-063; ADR-020). Design: data-model.md §2.7.
--
-- Additive only: one new column with a default, so existing rows get `auto` and nothing else changes. Covered by
-- the existing owner_settings RLS and aal2 policies; exported with the other settings and reset by "Delete
-- everything" with them (the row is deleted and seeded again with its defaults). Applied to staging by hand with
-- the owner's approval. Never edit this file after it has been applied anywhere; add a new migration instead.
-- =====================================================================================================

alter table public.owner_settings
  add column ui_theme text not null default 'auto',
  add constraint owner_settings_ui_theme_check check (ui_theme in ('light', 'dark', 'auto'));

comment on column public.owner_settings.ui_theme is
  'CR-011 FR-100: appearance light | dark | auto (auto follows the device colour scheme).';

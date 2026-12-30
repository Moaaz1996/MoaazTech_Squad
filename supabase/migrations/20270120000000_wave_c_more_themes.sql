-- CR-034 (US-167, FR-187, RULE-170): seven more themes. The choice of a person and the first value of an account accept them.
-- Only the two lists of allowed values change; no row changes.
alter table public.owner_settings
  drop constraint owner_settings_ui_theme_check,
  add constraint owner_settings_ui_theme_check check (
    ui_theme in ('auto', 'light', 'sky', 'sand', 'blossom', 'dark', 'midnight', 'ocean', 'sunset', 'gold')
  );

alter table public.member_settings
  drop constraint member_settings_ui_theme_check,
  add constraint member_settings_ui_theme_check check (
    ui_theme in ('auto', 'light', 'sky', 'sand', 'blossom', 'dark', 'midnight', 'ocean', 'sunset', 'gold')
  );

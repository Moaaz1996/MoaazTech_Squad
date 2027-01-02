# Data Model — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options (owner, 2026-11-21) |
| 0.3 | 2026-11-21 | solution-architect | CR-004: ERD aligned with the slice 0 migration; later-slice features listed (§2.4) |
| 0.4 | 2026-11-27 | solution-architect | CR-005: ERD and tables aligned with every phase 05 migration (`20261121000000` … `20261130000000`); `ops` schema drawn (§2.4); constraints, indexes, retention and seed data as built |
| 0.5 | 2026-11-28 | solution-architect | CR-007: phase 07 database protections (restrictive `aal2` policies, no new rows while an account is `deleting`, the deletion job's wait for running jobs) and the owner's session and export decisions (D-1..D-4) |
| 0.6 | 2026-12-03 | solution-architect | CR-008: object storage may be Supabase Storage instead of R2 (`STORAGE_PROVIDER`); storage notes and retention table; no table or column change |
| 0.7 | 2026-12-04 | solution-architect (CR-009) | Knowledge files and chat attachments: `document.thread_id`, `document.access_scope` + `document_agent`, `kb_item.source_document_id`, proposal columns for files and in-chat questions, per-kind duplicate indexes, backfill (§2.6). **Designed, not applied**: the migration is written after CR-009 is merged and applied to staging by hand with the owner's approval |
| 0.8 | 2026-12-05 | solution-architect (CR-010) | §2.6 applied to staging as two migrations (names and dates); job kinds `kb.chat_check`, `telegram.kb_question`, `document.copy_object`; DQ-4 closed |
| 0.9 | 2026-12-05 | solution-architect (CR-011) | `owner_settings.ui_theme` (Light / Dark / Auto, §2.7). **Designed, not applied**: the migration is written in the CR-011 build and applied to staging by hand with the owner's approval |
| 0.10 | 2026-12-06 | solution-architect (CR-012) | Owner enhancements (§2.8): `app_user.display_name`, `agent.colour`, `thread.pinned_at` and the 10-pin limit (RULE-080, RULE-081). **Designed, not applied**: the migration is written in the CR-012 build and applied to staging by hand with the owner's approval |
| 0.11 | 2026-12-11 | business-analyst (CR-014) | §2.6 note: `document_knowledge_sha256_uk` also covers files in the Trash, so a Replace with identical content reuses the stored row (no new row, no migration) |
| 0.12 | 2026-12-14 | business-analyst (CR-016) | §2.9: `export_job.status` gains `cancelled` (ENH-003) and `app_user.second_factor_enabled` (ENH-009). **Designed, not applied**: two small migrations, applied to staging by hand with the owner's approval |
| 0.13 | 2026-12-14 | developer (CR-016 slice A4) | §2.9: correction, `activity_log.event` has a check list, so `export_cancelled` needs its own small migration (`20261214010000_activity_export_cancelled.sql`); both A4 migrations listed, not applied |
| 0.14 | 2026-12-15 | business-analyst (CR-017; owner decisions of 2026-12-15 included) | §2.10 sign-in security: `app_user.totp_enabled` replaces the never-applied `second_factor_enabled`; new `ops.auth_email_code` (purposes `sign_in`, `reauthenticate`, `change_password`, `password_reset`); `ops.mfa_recovery_code` dropped; challenge purposes `sign_in`, `authenticator_on`, `password_change`, `password_reset`; `ops.user_session.password_change_required`; `public.deletion_request.categories` (delete by category); events `mfa_disabled`, `password_changed`, `password_reset`; "Delete everything" never touches sign-in data or sessions. §2.9 rows marked superseded; §3, §5 and §6 rows. **Designed, not applied**: the A5 migration of PR #88 is rewritten before it is applied anywhere |
| 0.15 | 2026-12-15 | developer (CR-017 slice B3) | §2.10: the B3 migration `20261216000000_password_change.sql` (**not applied anywhere**; staging by hand with the owner's approval before the merge): `ops.user_session.password_change_required`; `ops.auth_challenge` gains `password_change_required`, `new_password_hmac`, `email_verified_at`, `totp_verified_at` and, as built, `password_set_at` and `completed_at` (DEV-167) with a check per purpose; RLS and grants unchanged |
| 0.16 | 2026-12-16 | business-analyst (CR-018) | §2.11 certain save result: `ops.auth_challenge` gains `save_state`, `save_token_hash`, `save_deadline` and `pending_password` (the new password sealed with the key-encryption key, only while a save is pending, at most 24 h), job `auth.password_save_check`; §5 row. No data change for the password rules (RULE-097; the password is never stored by the app). **Designed, not applied** (version 0.15 is the CR-017 B3 as-built row of PR #92) |
| 0.17 | 2026-12-16 | developer (CR-018 B3b, PR #92) | As built: migration `20261217000000_password_save_check.sql` (**not applied**; staging by hand with the owner's approval before the merge). §2.11 as-built notes: the attempt becomes `pending` with the sealed copy when it is claimed, before the first identity-provider call (DEV-174); one more column `save_finished_at` (DEV-173); the checks are written null-safe (DEV-181) |
| 0.18 | 2026-12-16 | developer (CR-017 slice B4) | §2.10 as built: migration `20261218000000_delete_by_category.sql` (**not applied anywhere**; staging by hand with the owner's approval before the merge): `deletion_request.categories` and `deletion_request.sweep_prefixes` (DEV-183), the SEC-002 refusal scoped to the categories being deleted (DEV-184); purge plan per category in `account-data.ts` (DEV-185..DEV-189) |
| 0.19 | 2026-12-17 | solution-architect (CR-020) | §2.12 Wave C (**designed, not applied**): regional tables (`membership`, `invitation`, `ownership_transfer`, `account_limit`, `member_settings`, scope tables, `ops.region_session`, `ops.outbox`, `ops.command_inbox`, `ops.error_event`, `staff_view`), changed columns (`account` type/name/region/state, `owner_user_id` on private tables, `share_scope`, catalogue links, member keys), global tables (`identity.*`, `platform.*`), RLS for `msq_app`, region placement, migration plan per slice; §3, §4, §5, §6 and §9 rows |
| 0.20 | 2026-12-18 | solution-architect (CR-020 rev 3) | §2.12 rewritten for the owner decisions of 2026-12-18 (**designed, not applied**): one EU database (no regional / global split, no projections, no hand-off), `platform.staff_session`, plans (`platform.plan`, `account_subscription`, `account_limit` as overrides), search counters and packs, `agent.web_search_mode`, catalogue version states; Google / Microsoft tables deferred |
| 0.20b | 2026-12-18 | solution-architect (CR-020 rev 3b) | Owner answers of 2026-12-18 (**designed, not applied**): `account_search_pack` becomes `account_addon` (kind `searches` or `tasks`, size and price set by staff, expires with the subscription's plan period, task add-ons raise the active-task limit); `platform.staff_invitation` (one-time set-up link), `platform.staff.app_enrolled_at`, `platform.staff_session.enrolment_only` (staff authenticator app required, ADR-038 §3a); `platform.staff_backup_code` only if Q-10 is accepted |
| 0.20c | 2026-12-18 | solution-architect (CR-020 rev 3c) | Owner answer to Q-10 of 2026-12-18 22:29 UTC (**designed, not applied**): `identity.mfa_backup_code` for **every** login that uses the authenticator app (replaces the reserved, never designed `platform.staff_backup_code`); login activity events `mfa_backup_code_used`, `mfa_backup_codes_created`; staff audit actions `staff.backup_code_used`, `staff.backup_codes_created`, `staff.app_replaced` |
| 0.20d | 2026-12-18 | solution-architect (CR-020 rev 3d) | Owner decisions of 2026-12-18 22:44 UTC (**designed, not applied**): staff are **separate identities** (ADR-042): `platform.staff` keyed by its own `id` with `email_norm`; new `staff_credential` (Argon2id with keyring pepper), `staff_totp_factor` (sealed secret, replay guard), `staff_backup_code`, `staff_lockout`, `staff_password_reset`; `identity.login` and `identity.mfa_backup_code` hold customer logins only; staff references renamed to `staff_id` |
| 0.21 | 2026-12-24 | solution-architect (CR-021) | `platform.setting`, `platform.automatic_trial`, `plan_order`, `account_place`, `account_place_usage`, `account.description` and new `platform.plan` columns for the automatic trial, paid teams and places (**designed**; built: `platform.setting`, `platform.automatic_trial` and the archived organization trial, migration `20261227000000`) |
| 0.22 | 2026-12-24 | solution-architect (CR-022) | `platform.ai_connection`, `platform.agent_test_usage`, `staff_view.platform_totals`, `staff_view.ai_connection_totals`, one index on `message` (built with portal part A, `20261228000000_wave_c_platform_ai.sql`; `agent_test_usage` follows with part B) |
| 0.23 | 2026-12-24 | solution-architect (CR-023) | `platform.plan.all_agents`, `platform.plan_agent`, `platform.catalogue_knowledge`, `catalogue_knowledge_chunk`, `catalogue_version_knowledge`, `agent.chosen_at`, functions `app.agent_allowed`, `app.fit_agents_to_plan`, `app.search_agent_expertise` (built with portal part B1, `20261229000000_wave_c_catalogue.sql`: the catalogue, `all_agents`, `plan_agent`, `chosen_at`, `agent_allowed`, `fit_agents_to_plan`; the knowledge tables and `search_agent_expertise` follow with part B2) |
| 0.24 | 2026-12-24 | solution-architect (CR-024) | The Coordinator may be in `platform.plan_agent` and uses `agent.chosen_at` and the number like every agent; migration `20261231000000_wave_c_coordinator.sql` (built 2026-12-24; staging: see staging-status.md). `app.has_coordinator` is a query of the server instead of a function (DEV-247) |
| 0.25 | 2026-12-25 | developer (CR-020 C3) | Error logs and agent usage as built: migration `20270101000000_wave_c_error_log.sql` (staging: see staging-status.md) creates `ops.error_event`, `platform.error_log`, `platform.error_reference`, `platform.group_errors`, `platform.clean_up_error_log`, `staff_view.error_log`, `staff_view.error_log_filters` and `staff_view.agent_usage`; `error_alert_setting` stays designed only (DEV-250) |
| 0.26 | 2026-12-25 | developer (CR-020 C3) | Limits, logins, forgotten staff password and knowledge access as built: migration `20270102000000_wave_c_limits_logins_knowledge.sql` (staging: see staging-status.md) creates `platform.staff_password_reset`, `platform.knowledge_grant`, `staff_view.platform_owner` and the functions `account_limits`, `set_account_limits`, `find_login`, `set_login_state`, `start_knowledge_access`, `record_knowledge_access`, `knowledge_read`; `app.channel_link_by_external` and `app.channel_account_deactivated` refuse a deactivated login (DEV-251) |
| 0.27 | 2026-12-25 | developer (CR-021) | Teams as built: migration `20270103000000_wave_c_teams.sql` (staging: see staging-status.md) creates `account_place`, `account_place_usage`, the plan columns `member_plan_id`, `monthly_token_limit`, `is_offered`, one owned team per person, and the functions behind API-207, API-230, API-231 and API-232; a limit change is the activity event `place_changed`. `plan_order` and `account.description` wait for online payment (DEV-252) |
| 0.28 | 2026-12-25 | solution-architect (CR-026) | The team owner divides the limits: `account_place.search_part` and `task_part`; member plans (`member_plan_id`, account type `member`) withdrawn; `agent.availability` and `agent_member`, `kb_item_member` and `document_member` are built with it; new knowledge in an organization is `private` (ADR-030, amendment). Not built yet |
| 0.29 | 2026-12-25 | developer (CR-026) | Build 1 as built: migration `20270104000000_wave_c_team_limits.sql` (staging: see staging-status.md): the two parts of a place, `account.parts_reset_at` (the owner is told once that the parts are equal again), `agent.availability`, `agent_member (account_id, agent_id, user_id, created_at)`; member plans dropped. `kb_item_member` and `document_member` come with build 2 |
| 0.30 | 2026-12-25 | developer (CR-026) | Build 2 as built: migration `20270105000000_wave_c_own_knowledge.sql` (staging: see staging-status.md): `kb_item_member (account_id, kb_item_id, user_id)` and `document_member (account_id, document_id, user_id)`; `kb_item.agent_lost_kept`, `document.agent_lost_kept` (the person chose to keep knowledge of a removed agent); `document_knowledge_sha256_uk` is per person; new knowledge of a person in an organization is `private` by trigger; `app.set_knowledge_sharing` is the only way to change the scope; one policy per command instead of the admin policies on `kb_item`, `kb_item_agent` and `document` |
| 0.31 | 2026-12-25 | developer (CR-026) | Build 3 as built: migration `20270106000000_wave_c_telegram_places.sql` (staging: see staging-status.md): one active Telegram link per **person** and account (`channel_link_account_active_uk`, DEF-042), `channel_link.ended_with_place`, `app.channel_places`, `app.my_places`, `app.channel_leave_other_places` |
| 0.32 | 2026-12-25 | developer (CR-020 C8) | Web searches as built: migration `20270107000000_wave_c_search_limits.sql` (staging: see staging-status.md): `account_search_usage (account_id, period_start, platform_used, limit_reached_at)`, `ops.search_reservation (id, account_id, place_id, period_start, released_at, created_at)` kept 90 days; `app.reserve_platform_search`, `app.release_platform_search`, `app.current_search_usage`. `account_place_usage.platform_searches` is now counted. Differences from the design: DEV-258 |
| 0.33 | 2026-12-25 | developer (CR-020 C3, C8) | Add-ons as built: migration `20270108000000_wave_c_addons.sql` (staging: see staging-status.md): `account_addon` with `place_id` (null = the whole account), `account_search_usage.addon_used`, `ops.search_reservation.addon_id` (null = the plan); `app.account_entitlements()` includes the add-ons of the whole account; `staff_view.grant_addon`, `staff_view.account_addons`, `app.current_addons`, trigger `account_subscription_addons`. No `bought_by_user_id` until online payment. Differences from the design: DEV-259 |
| 0.34 | 2026-12-25 | developer (CR-020 C8) | The search mode as built: migration `20270109000000_wave_c_search_mode.sql` (staging: see staging-status.md): `agent.web_search_mode` (default `auto`), `account_search_usage.provider_used` with `app.count_provider_searches`, `staff_view.search_usage` and `staff_view.search_usage_totals` (API-209) |
| 0.35 | 2026-12-26 | developer (CR-020 C3) | The daily summary as built: migration `20270110000000_wave_c_daily_summary.sql` (staging: see staging-status.md): seven columns of `platform.setting`, `platform.claim_daily_summary`, `platform.daily_summary`, `platform.end_daily_summary`, `staff_view.set_daily_summary` (SEC-079, DEV-261) |
| 0.36 | 2026-12-26 | developer (CR-020 C7) | Deletion as built: migration `20270111000000_wave_c_delete_account.sql` (staging: see staging-status.md): `account.delete_reminded`, table `platform.deletion_record`, events `account_deleted`, `account_restored`, `login_deleted`, `login_restored` (US-115, DEV-262) |
| 0.37 | 2026-12-26 | developer (CR-027) | Prices and discounts as built: migration `20270112000000_wave_c_plan_prices.sql` (staging: see staging-status.md): `platform.plan_price`, `platform.discount`, four columns of `account_subscription` (US-156, US-157, DEV-263) |
| 0.38 | 2026-12-26 | developer (CR-028) | The platform owner's workspace as built: migration `20270113000000_wave_c_workspace.sql` (staging: see staging-status.md): account type `platform`, `platform.workspace`, view `app.customer_account` (US-158, ADR-045, DEV-264) |
| 0.39 | 2026-12-26 | developer (CR-030) | Codes of plans: made by `platform.next_plan_code` (P or F, I or O, a number of three digits or more), check `^[A-Za-z0-9-]{2,40}$`; `staff_view.save_plan` needs no reason. Migration `20270115000000_wave_c_plan_form.sql` (US-160, ADR-040 §11, DEV-266) |
| 0.40 | 2026-12-26 | developer (CR-031) | `platform.setting.contact_email`: the contact address of the landing page. Migration `20270116000000_wave_c_contact_address.sql` (US-159, ADR-040 §12) |
| 0.41 | 2026-12-26 | developer (CR-020 C3, DEF-043) | `identity.mfa_backup_code` (§2.12.2) **built**: table, trigger that keeps one set per login, rights only for `msq_global`; the events `mfa_backup_code_used` and `mfa_backup_codes_created` in `public.activity_log` and `identity.login_activity`. Migration `20270117000000_wave_c_customer_backup_codes.sql` (US-133, RULE-136) |
| 0.42 | 2026-12-30 | developer (CR-032) | `public.agent_memory`, `membership.agent_memory`, `message.skill` (§2.12.1); `catalogue_agent_version.skills`, `platform.catalogue_language_check` (§2.12.2) **built**. Migration `20270118000000_wave_c_agent_skills_memory.sql` (RULE-164..RULE-166, ADR-046) |
| 0.43 | 2026-12-30 | developer (CR-033) | `account_subscription.billing_period` also `free` and `lifetime` (price 0; `lifetime` without `ends_at`: check `account_subscription_special`); function `app.public_plans()` for the price page, only for `msq_global`. Migration `20270119000000_wave_c_public_plans.sql` (RULE-167, RULE-169, ADR-047) |
| 0.44 | 2026-12-30 | developer (CR-034) | `owner_settings.ui_theme` and `member_settings.ui_theme` also `sky`, `sand`, `blossom`, `midnight`, `ocean`, `sunset`, `gold`. Migration `20270120000000_wave_c_more_themes.sql` (RULE-170, ADR-048) |
| 0.45 | 2026-12-30 | developer (CR-036) | `teams` accepted in every channel column; `channel_link.blocked_at`, `owner_settings.teams_expert_access`, `ops.channel_inbound.message_ref`, `platform.setting.teams_channel`; external id of a Teams person `teams:` + keyed hash. Migration `20270121000000_wave_c_teams_channel.sql` (RULE-173, ADR-050) |
| 0.46 | 2026-12-30 | developer (CR-035) | `public.app_connection`, `public.app_action` (§2.12.1); `plan.app_files_calendars`, `plan.app_mail`, `setting.apps_open`, `account.app_links_enabled`, `oauth_pkce_state.app_request`; three activity events; `app.linked_secrets()`. Migration `20270122000000_wave_c_app_links.sql` (RULE-149, RULE-153, RULE-154, ADR-049) |
| 0.47 | 2026-12-30 | developer (CR-035) | `public.document_source`, `ops.storage_deletion`, trigger `app_connection_google_files` (§2.12.1). Migration `20270123000000_wave_c_app_files.sql` |
| 0.48 | 2026-12-30 | developer (CR-035) | `public.app_recipient`, `app_connection.mail_paused_since`, kinds `mail` / `reply` of `app_action`, kind `mail` of `message_citation`, event `app_mail_sent` (§2.12.1). Migration `20270124000000_wave_c_app_mail.sql` |
| 0.49 | 2026-12-31 | developer (CR-037) | `meeting_chunk.video_key`, `meeting_chunk.video_bytes`, `account.storage_notice`, function `app.note_storage_use()`, kind `meeting` of `message_citation`; `meeting_chunk.size_bytes` is all stored bytes of a part. Transcripts and minutes stay until the user deletes them (owner, 2026-12-31). Migration `20270125000000_wave_c_online_meetings.sql` |
| 0.50 | 2026-12-31 | developer (CR-039) | `meeting.people` (names read from the screen, at most 100), `meeting.people_pictures` (at most 40), `meeting.people_problem` (`no_model`, `none_read`). The pictures are not stored. Migration `20270126000000_wave_c_meeting_people.sql` |
| 0.51 | 2027-01-01 | developer (CR-041) | `meeting_chunk.transcript_lines` (jsonb object with `lines`: seconds from the start of the part and text, one for every minute; null for older parts). Migration `20270127000000_wave_c_transcript_lines.sql` |
| 0.52 | 2027-01-01 | developer (CR-043) | `public.calendar_link` (§2.12.1); `task.details`, `created_via`, `source_message_id`, `done_at`; kinds `entry_add`, `entry_change`, `entry_done`, `entry_delete` of `app_action`, which may be without a connection; `app_connection.looked_at`; `setting.look_minutes_microsoft`, `look_minutes_google`; `note` is used only for its Trash. Migration `20270128000000_wave_c_my_day.sql` (RULE-189..RULE-192, ADR-052) |
| 0.53 | 2027-01-02 | developer (CR-044) | `daily_report.trashed_at`, `purge_at`, `erased_at` with the check `daily_report_erased`, the trigger `daily_report_set_purge_at` and the index `daily_report_purge_idx`. Migration `20270129000000_wave_c_report_trash.sql` (RULE-195) |
| 0.54 | 2027-01-02 | developer (CR-045) | `staff_view.knowledge_read` has the optional parameter `p_offset`: with it the list comes as `{items, total}` for numbered pages (RULE-198). Its checks are unchanged. Migration `20270130000000_wave_c_knowledge_pages.sql` |

Database: **PostgreSQL 15+ on Supabase** ([ADR-003](adr/ADR-003-database-and-kb-search.md)). Large binary and long text
(documents, extracted document text, audio, exports, backups) live in **object storage**: **Cloudflare R2**, or **Supabase
Storage** (private buckets in the environment's own Supabase project, `eu-central-1`) when `STORAGE_PROVIDER=supabase`
([ADR-006](adr/ADR-006-file-storage.md), CR-008 amendment); the database stores their keys and checksums. The `storage_key`
columns hold the same object keys with either provider; Supabase Storage's own `storage` schema is not read or written by
the app's tables (the app reaches it through the storage port only). Secrets are in a separate schema with envelope encryption
([ADR-014](adr/ADR-014-secrets-and-encryption.md)). Every business table carries `account_id` for v2 tenancy
([ADR-016](adr/ADR-016-tenancy-ready-data-model.md)).

> **Plain language:** this is the list of "boxes" the app keeps information in, how they connect, which rules the
> database itself enforces (so a bug cannot break them), how long each kind of data is kept, and how sensitive it is.

## 1. Conventions

| Topic | Convention |
|---|---|
| Keys | `id uuid primary key default gen_random_uuid()` (UUID v4; v7 when available). Natural keys only as unique constraints |
| Tenancy | `account_id uuid not null references account(id) on delete cascade` on every business table; RLS policy `account_id = app.current_account()` for the `authenticated` role, plus a **restrictive** policy `<table>_require_aal2` on every `public` table with RLS so `authenticated` access also needs a password + TOTP token (`aal2`) (phase 07, SEC-001; CR-007); server jobs use the service role and pass `account_id` explicitly |
| Time | `timestamptz` (UTC) for instants; local schedules as `time` + `text` IANA zone; `date` for local calendar dates |
| Soft delete / Trash | `trashed_at timestamptz null`, `purge_at timestamptz null` (RULE-064, 30 days); queries exclude trashed rows by default (partial indexes `where trashed_at is null`) |
| Enums | Postgres `text` + `check (col in (...))` (easier to extend than enum types) |
| Money | `bigint` USD micro-units (`*_micros_usd`) |
| Text search | `tsvector` generated columns: `simple` (all text) + `arabic` and `english` configs; GIN indexes; `pg_trgm` GIN for fuzzy names |
| Audit | `created_at default now()`, `updated_at` maintained by trigger |
| Schemas | `public` (app tables, not exposed to the browser: the Data API is restricted to nothing for `anon`; in staging and production the Data API is switched off or exposes no schema, phase 09 checklist C-1 in `docs/07-security/security-review.md` §7), `secure` (secrets, no grants to client roles), `ops` (jobs, idempotency, rate limits) |

## 2. Entity-relationship diagrams

The diagrams match the schema after all phase 05 migrations (checked column by column against the migrated database for
CR-005). The audit columns `created_at` / `updated_at` (§1) are on most tables and are not drawn. Columns marked "CR-005"
were added during phase 05; the deviation numbers (DEV-xx) are in `docs/05-development/progress.md` §4.

### 2.1 Account, agents, chat, documents, Knowledge Base

```mermaid
erDiagram
  account ||--o{ app_user : has
  account ||--|| owner_settings : has
  account ||--o{ ai_connection : has
  ai_connection ||--|| secret : "key stored in"
  account ||--o{ data_transfer_ack : records
  account ||--o{ agent : has
  agent ||--o{ agent_alias : "named by"
  agent ||--o{ agent_instruction_version : versions
  account ||--o{ thread : has
  thread ||--o{ message : contains
  thread ||--o{ chat_turn : runs
  chat_turn ||--o{ message : produces
  agent ||--o{ message : writes
  message ||--o{ message_citation : cites
  message ||--o| answer_rating : "rated by"
  message ||--o{ message_document : attaches
  document ||--o{ message_document : "attached to"
  thread |o--o{ document : "owns attachments (CR-009)"
  document ||--o{ document_agent : "access (CR-009)"
  agent ||--o{ document_agent : "may use file"
  document |o--o{ kb_item : "source of (CR-009)"
  message |o--o{ proposal : "question in chat (CR-009)"
  thread |o--o{ kb_item : "source of (EC-035)"
  account ||--o{ document : has
  document ||--o{ document_chunk : "split into"
  account ||--o{ kb_item : has
  kb_item ||--o{ kb_item_agent : "scoped to"
  agent ||--o{ kb_item_agent : sees
  account ||--o{ proposal : has
  proposal }o--o| kb_item : "creates or conflicts with"
  daily_report ||--o{ proposal : proposes
  daily_report |o--o| notification : "delivered as"

  account {
    uuid id PK
    text name
    text status "active or deleting"
    timestamptz created_at
  }
  app_user {
    uuid id PK "equals auth.users.id"
    uuid account_id FK
    text email UK
    text display_name "optional, 1-60 (CR-012)"
    text role "owner (admin, member reserved for v2)"
  }
  owner_settings {
    uuid account_id PK
    text ui_language
    text ui_theme "light, dark or auto (CR-011)"
    text report_language
    text answer_language
    text time_zone
    time daily_report_time
    bool daily_report_enabled
    text_array daily_report_channels
    int retention_days "30 to 730"
    bool telegram_expert_access
    bool teams_expert_access
    uuid light_model_connection_id FK
    text light_model_id
    text budget_unit
    bigint budget_amount
    bool budget_hard_stop
    bool semantic_kb_search
  }
  ai_connection {
    uuid id PK
    uuid account_id FK
    text purpose "chat speech embedding"
    text role "primary backup"
    text provider
    text label
    text key_last4
    uuid secret_id FK
    text base_url
    text status "active invalid out_of_credit"
    timestamptz tested_at
  }
  secret {
    uuid id PK "table secure.secret"
    uuid account_id FK
    bytea ciphertext
    bytea iv
    bytea wrapped_dek
    int kek_version
  }
  data_transfer_ack {
    uuid id PK
    uuid account_id FK
    text provider
    int notice_version
    timestamptz acknowledged_at
  }
  agent {
    uuid id PK
    uuid account_id FK
    text slug UK
    text name_en
    text name_ar
    text role_en
    text role_ar
    bool is_builtin
    bool is_coordinator
    bool enabled
    text disclaimer "legal finance hr or null"
    text colour "palette key or null = automatic (CR-012)"
    text web_search_mode "auto provider platform or off (RULE-131)"
    uuid model_connection_id FK
    text model_id
    int current_version
  }
  agent_alias {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    text alias
    text alias_norm UK "per account"
    text kind "name_en name_ar alias"
  }
  agent_instruction_version {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    int version_no
    text text "max 8000 chars"
    int restored_from
  }
  thread {
    uuid id PK
    uuid account_id FK
    text title "max 80"
    tsvector title_tsv "generated, thread search"
    text status "active archived"
    bool pinned
    timestamptz pinned_at "set when pinned (CR-012)"
    uuid_array last_addressees
    text running_summary
    uuid summary_upto_message_id
    timestamptz last_message_at
    timestamptz trashed_at
    timestamptz purge_at
  }
  chat_turn {
    uuid id PK
    uuid account_id FK
    uuid thread_id FK
    uuid owner_message_id FK
    uuid_array addressees
    bool discuss
    int current_round "1 to 3"
    text status "queued running stopping stopped completed failed; one running per thread"
    bool stop_requested
    uuid retry_message_id FK "API-043 retry"
  }
  message {
    uuid id PK
    uuid account_id FK
    uuid thread_id FK
    uuid turn_id FK
    text author_type "owner agent system"
    uuid agent_id FK
    text channel "web telegram teams"
    text content
    text status
    text mode "single multi review consolidated"
    int round
    text system_code "why a reply failed or is incomplete (DEV-28)"
    int tokens_in
    int tokens_out
    tsvector tsv "generated, message search"
    timestamptz created_at
  }
  message_citation {
    uuid id PK
    uuid account_id FK
    uuid message_id FK
    text kind "web kb document"
    text title
    text url
    timestamptz accessed_at
    uuid kb_item_id FK
    uuid document_id FK
    bool stale
  }
  answer_rating {
    uuid message_id PK
    uuid account_id FK
    text rating "good needs_correction"
    text correction
    uuid proposal_id FK
  }
  document {
    uuid id PK
    uuid account_id FK
    text sha256 UK "per account"
    text filename
    text mime_type
    bigint size_bytes "max 25 MB"
    text storage_key
    text text_key "extracted text in object storage"
    text status
    text rejection_reason
    text no_text_reason "scanned_unreadable or model_cannot_read_images"
    text purpose "context knowledge (CR-005, not returned)"
    uuid thread_id FK "CR-009: set for context (chat attachment) only"
    text access_scope "CR-009: shared agents (knowledge files)"
    int page_count "CR-005"
    timestamptz processing_started_at "CR-005"
    timestamptz trashed_at
    timestamptz purge_at
  }
  document_chunk {
    uuid id PK
    uuid account_id FK
    uuid document_id FK
    int chunk_no
    text content
    tsvector tsv
    vector embedding "optional, not created in v1 (semantic search off)"
  }
  kb_item {
    uuid id PK
    uuid account_id FK
    text title
    text body "max 8000 chars"
    text scope "shared agents"
    text source_type
    text source_ref
    uuid source_thread_id FK "set null on thread delete (EC-035)"
    uuid source_document_id FK "CR-009: set null on file purge"
    date valid_until
    text content_hash
    tsvector tsv
    vector embedding "optional, not created in v1 (semantic search off)"
    timestamptz trashed_at
    timestamptz purge_at
  }
  kb_item_agent {
    uuid kb_item_id PK
    uuid agent_id PK
    uuid account_id FK
  }
  document_agent {
    uuid document_id PK
    uuid agent_id PK
    uuid account_id FK
  }
  message_document {
    uuid message_id PK
    uuid document_id PK
    uuid account_id FK
    timestamptz created_at
  }
  proposal {
    uuid id PK
    uuid account_id FK
    text kind "kb_item instruction_change"
    text origin "daily_report correction upload chat"
    uuid daily_report_id FK
    int number
    text text
    text scope
    uuid target_agent_id FK
    uuid source_thread_id FK
    text flag "none duplicate conflict"
    uuid related_kb_item_id FK
    text status "pending accepted rejected expired"
    timestamptz expires_at
    timestamptz decided_at
    text decided_via "web telegram teams"
    uuid resulting_kb_item_id FK
    uuid_array agent_ids "CR-005: agents for scope agents"
    text title "CR-005"
    date valid_until "CR-005"
    text source_ref "CR-005"
    uuid source_document_id FK "CR-009"
    uuid source_message_id FK "CR-009"
    uuid answer_message_id FK "CR-009"
    text choice "CR-009: keep_old use_new keep_both"
  }
  daily_report {
    uuid id PK
    uuid account_id FK
    date report_date
    text kind "scheduled on_demand"
    timestamptz covers_from
    timestamptz covers_to
    bool ai_used
    text content
    text language
    text status "generated sent partially_sent, read from the notification's deliveries"
    uuid notification_id FK "CR-005"
    timestamptz trashed_at
    timestamptz purge_at
    timestamptz erased_at
  }
```

### 2.2 Coordinator, scheduler, meetings

```mermaid
erDiagram
  account ||--o{ scheduled_task : has
  agent ||--o{ scheduled_task : runs
  scheduled_task ||--o{ task_run : "run history"
  scheduled_task ||--o{ reported_item : "already reported"
  account ||--o{ reminder : has
  account ||--o{ task : has
  account ||--o{ note : has
  account ||--o{ meeting : has
  meeting ||--o{ meeting_chunk : "audio chunks"
  meeting ||--o| mom : "minutes"
  meeting ||--o{ task : "action items"

  scheduled_task {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    text topic "max 300"
    text frequency "daily weekly monthly"
    time local_time
    smallint_array weekdays
    smallint month_day "1 to 28"
    text_array channels
    text status "active paused (deleted is not used: delete is permanent, DEV-77)"
    text paused_reason "owner agent_disabled"
    timestamptz next_run_at
  }
  task_run {
    uuid id PK
    uuid account_id FK
    uuid scheduled_task_id FK
    date local_date UK "one per task per day"
    timestamptz scheduled_for
    int attempt "1 to 4"
    text status
    text error_code "failure or skip reason (DEV-74)"
    int new_items
    uuid notification_id FK
    timestamptz finished_at "CR-005"
    text report "CR-005, max 40000"
  }
  reported_item {
    uuid scheduled_task_id PK
    text item_key PK "normalised url or title"
    uuid account_id FK
    timestamptz first_reported_at
  }
  reminder {
    uuid id PK
    uuid account_id FK
    text text "max 500"
    timestamptz due_at
    text time_zone
    int_array advance_notices "15 60 1440"
    text_array channels
    text status "scheduled delivered done cancelled"
    timestamptz snoozed_until
    bool resent
    text created_via "web telegram chat teams"
    uuid source_message_id FK "CR-005"
    timestamptz last_fired_at "CR-005"
  }
  task {
    uuid id PK
    uuid account_id FK
    text title "max 300"
    text assignee "CR-005: who owns it, 1 to 200 chars (DEV-88)"
    timestamptz due_at
    text priority "high medium low"
    text status "todo in_progress done"
    uuid source_meeting_id FK
    timestamptz trashed_at
    timestamptz purge_at
  }
  note {
    uuid id PK
    uuid account_id FK
    text body
    text created_via
    tsvector tsv
    timestamptz trashed_at
    timestamptz purge_at
  }
  meeting {
    uuid id PK
    uuid account_id FK
    text title
    text source "recorded uploaded"
    text status
    timestamptz consent_confirmed_at "not null"
    text language_hint
    int duration_seconds "max 10800"
    bool keep_audio
    timestamptz transcribed_at
    timestamptz audio_delete_after
    text transcript_key "object storage"
    text summary
    timestamptz started_at "CR-005"
    timestamptz ended_at "CR-005"
    timestamptz last_chunk_at "CR-005, idle finish after 15 min"
    text upload_key "CR-005, uploaded file until split"
    text upload_mime "CR-005"
    bigint upload_size_bytes "CR-005, max 300 MB"
    text finish_reason "CR-005: stopped limit_reached upload_complete interrupted"
    text failure_code "CR-005 (DEV-58), returned as failureCode since phase 06"
    text_array people "CR-039, names on the screen, max 100"
    smallint people_pictures "CR-039, max 40"
    text people_problem "CR-039: no_model none_read"
    timestamptz trashed_at
    timestamptz purge_at
  }
  meeting_chunk {
    uuid id PK
    uuid account_id FK
    uuid meeting_id FK
    int seq UK "0 to 35 per meeting"
    text storage_key
    int duration_seconds "max 300"
    text status
    text transcript_text
    jsonb transcript_lines "CR-041: text with a time for every minute"
    bigint size_bytes "CR-005; CR-037: sound and video"
    text mime_type "CR-005, read from the bytes"
    text error_code "CR-005"
    text video_key "CR-037"
    int video_bytes "CR-037, max 48 MB"
  }
  mom {
    uuid meeting_id PK
    uuid account_id FK
    text status "draft saved"
    jsonb content "title participants topics decisions action_items open_issues"
    text language
    timestamptz saved_at
  }
```

### 2.3 Notifications, channels, usage, security and operations

```mermaid
erDiagram
  account ||--o{ notification : has
  notification ||--o{ notification_delivery : "sent via"
  account ||--o{ notification_preference : sets
  account ||--o{ channel_link : links
  account ||--o{ link_code : issues
  account ||--o{ ai_usage : meters
  account ||--o{ budget_alert : raises
  account ||--o{ activity_log : records
  account ||--o{ export_job : requests
  account ||--o{ deletion_request : requests
  account ||--o{ job : schedules
  channel_link |o--o| thread : "saves Telegram messages in"

  notification {
    uuid id PK
    uuid account_id FK
    text type "reminder daily_report scheduled_report system_alert"
    text title
    text body
    text link
    text source_type
    uuid source_id
    timestamptz read_at
    text dedupe_key UK "CR-005: per account, one alert per event (DEV-49)"
  }
  notification_delivery {
    uuid id PK
    uuid account_id FK
    uuid notification_id FK
    text channel UK "per notification"
    text status
    int attempts
    timestamptz next_attempt_at
    text last_error_code
    text provider_message_id
  }
  notification_preference {
    uuid account_id PK
    text type PK
    text channel PK
    bool enabled
  }
  channel_link {
    uuid id PK
    uuid account_id FK
    text channel "telegram teams"
    timestamptz blocked_at
    text external_user_id UK "per channel when active"
    uuid chat_secret_id FK "encrypted chat id"
    text display_name
    text status "active unlinked; one active per account"
    timestamptz linked_at
    uuid thread_id FK "CR-005: web thread for Telegram messages"
  }
  link_code {
    uuid id PK
    uuid account_id FK
    text channel
    text code_hash UK
    timestamptz expires_at "10 minutes"
    timestamptz used_at
  }
  unlinked_contact {
    text channel PK
    text external_user_hash PK
    timestamptz last_generic_reply_at
  }
  inbound_event {
    text channel PK
    text external_event_id PK "telegram update_id"
    timestamptz received_at
  }
  ai_usage {
    uuid id PK
    uuid account_id FK
    uuid agent_id FK
    uuid connection_id FK
    text job_kind
    text model_id
    int tokens_in
    int tokens_out
    int audio_seconds "CR-005: speech-to-text (DEV-92)"
    bigint cost_micros_usd
    date usage_month "owner's local month (DEV-93)"
  }
  budget_alert {
    uuid account_id PK
    date usage_month PK
    int threshold PK "80 or 100"
    timestamptz sent_at
  }
  activity_log {
    uuid id PK
    uuid account_id FK
    text event "includes agent_deleted (CR-005)"
    text ip_hash
    text user_agent
    jsonb metadata "no content"
    timestamptz created_at
  }
  export_job {
    uuid id PK
    uuid account_id FK
    text status
    text storage_key
    timestamptz ready_at
    timestamptz expires_at "7 days"
    bigint size_bytes "CR-005"
    text error_code "CR-005"
    timestamptz downloaded_at "CR-005: first link given"
  }
  deletion_request {
    uuid id PK
    uuid account_id FK
    timestamptz requested_at
    timestamptz completed_at
    timestamptz backups_purge_by "30 days"
  }
  job {
    uuid id PK "table ops.job"
    uuid account_id FK
    text kind "e.g. chat.run_thread, report.daily (architecture.md)"
    jsonb payload "ids only"
    timestamptz run_at
    text status "queued running succeeded failed cancelled dead"
    int attempts
    int max_attempts
    timestamptz locked_until
    uuid lock_token
    text dedupe_key UK
    text last_error_code
  }
```

### 2.4 Operations schema (`ops`) and secrets

Tables in `ops` have row level security on and no grants to browser roles; only the server uses them. `secure.secret` is in §2.1.

```mermaid
erDiagram
  account ||--o{ user_session : "signed in as"
  user_session ||--o{ reauth_grant : "re-authenticated by"
  user_session ||--o{ oauth_pkce_state : "binds"
  account ||--o{ auth_challenge : "second factor"
  account ||--o{ idempotency_key : stores
  account ||--o{ model_price : prices
  ai_connection ||--o| model_list_cache : caches
  account ||--o{ web_search_usage : counts
  channel_link ||--o{ channel_inbound : queues
  channel_link ||--o{ channel_action : "pending buttons"

  user_session {
    uuid id PK
    uuid account_id FK
    uuid user_id
    text token_hash UK "SHA-256 of the opaque cookie token (DEV-10)"
    text ip_hash
    text user_agent
    timestamptz last_activity_at "idle timeout: 60 min as built, 30 min from Wave C (RULE-065)"
    timestamptz created_at "sign-in time, 12-hour maximum session (CR-007)"
    timestamptz revoked_at
  }
  reauth_grant {
    text token_hash PK
    uuid session_id FK
    timestamptz expires_at "5 minutes"
  }
  auth_challenge {
    uuid id PK
    text token_hash UK
    uuid account_id FK
    uuid user_id
    bytea provider_session "encrypted, between password and TOTP"
    text enroll_factor_id
    timestamptz expires_at
    timestamptz used_at
  }
  auth_lockout {
    text email_hash PK
    timestamptz locked_until "15 minutes (RULE-066)"
  }
  login_attempt {
    uuid id PK
    text email_hash
    text ip_hash
    bool succeeded
  }
  mfa_recovery_code {
    uuid id PK
    uuid user_id UK "with code_hash"
    text code_hash "scrypt"
    timestamptz used_at
  }
  oauth_pkce_state {
    text state_hash PK
    uuid account_id FK
    uuid session_id FK "bound to the session"
    bytea verifier_ciphertext
    text purpose
    text role
    timestamptz expires_at "10 minutes"
  }
  idempotency_key {
    uuid account_id PK
    uuid key PK
    text request_hash
    text status "in_progress completed"
    int response_status
    jsonb response
    timestamptz expires_at "24 hours"
  }
  rate_limit_bucket {
    text key PK
    float tokens
    timestamptz refilled_at
  }
  model_price {
    uuid id PK "CR-005 surrogate key"
    uuid account_id FK
    uuid connection_id FK "null = every connection (DEV-91)"
    text model_id "unique with account and connection or any"
    bigint input_micros_per_mtok
    bigint output_micros_per_mtok
    bigint micros_per_audio_minute "CR-005, speech models"
  }
  model_list_cache {
    uuid connection_id PK
    uuid account_id FK
    jsonb models "1 hour (DEV-17)"
    timestamptz fetched_at
  }
  web_search_usage {
    uuid account_id PK
    date usage_month PK "provider's UTC month"
    text provider PK "tavily brave"
    int lookups
    int failures
  }
  channel_inbound {
    uuid id PK
    uuid account_id FK
    uuid link_id FK
    text kind "message callback"
    text text "queued Telegram text (DEV-79)"
    text callback_id
    text callback_data
    bigint telegram_message_id
    text message_ref
  }
  channel_action {
    uuid id PK
    uuid account_id FK
    uuid link_id FK
    text kind "reminder tracking"
    jsonb payload "pending confirmation, 1 hour, single use"
    timestamptz expires_at
    timestamptz used_at
  }
```

`ops.job` is drawn in §2.3. The `auth_challenge`, `auth_lockout`, `reauth_grant`, session columns and PKCE session binding
come from migration `20261122000000` (DEV-14); `model_list_cache` from `20261123000000` (DEV-17); `web_search_usage` from
`20261125000000` (DEV-38); `channel_inbound` and `channel_action` from `20261129000000` (DEV-79); the `model_price` changes
from `20261130000000` (DEV-91).

### 2.5 Migrations and what each one added

The diagrams above match the slice 0 migration `supabase/migrations/20261121000000_initial_schema.sql` (CR-004). In particular:
- every business table, including child tables, carries `account_id`;
- children reference their parent with a composite `(parent_id, account_id)` foreign key, so a row can never point at another
  account's data;
- `document` has the Trash columns;
- `kb_item.source_thread_id` is `on delete set null` (EC-035);
- message attachments use the `message_document` join table.

Phase 05 added the rest in one migration per slice (CR-005). Each migration only adds; existing rows stay valid.

| Migration | Slice | Adds |
|---|---|---|
| `20261121000000_initial_schema.sql` | 0 | 50 tables in `public`, `ops`, `secure`; `account_id` and composite foreign keys everywhere; RLS on every table; the rule constraints and triggers of §3 |
| `20261122000000_auth_sessions_and_connections.sql` | 1 | `ops.auth_challenge`, `ops.auth_lockout`, `ops.reauth_grant`; session token hash, IP hash and user agent on `ops.user_session`; session binding of `ops.oauth_pkce_state`; deferrable unique `(account_id, purpose, role)` on `ai_connection` (DEV-14) |
| `20261123000000_agents_model_cache.sql` | 2 | `ops.model_list_cache` (DEV-17) |
| `20261123010000_kb_trash_on_agent_delete.sql` | 2 | RULE-017 checked for live KB items only; an item with no agent left comes back `shared` when restored from the Trash (DEV-20) |
| `20261123020000_agent_deleted_activity.sql` | 2 | Activity event `agent_deleted` (DEV-23) |
| `20261124000000_chat_turns_and_realtime.sql` | 3 | `chat_turn.retry_message_id`; one running turn per thread (unique index); role `msq_realtime` without table grants, `app.realtime_topic_allowed(topic)` and a read-only Broadcast policy on `realtime.messages` (where the Realtime schema exists; DEV-26) |
| `20261125000000_knowledge.sql` | 4 | `document.purpose`, `page_count`, `processing_started_at`; proposal `agent_ids`, `title`, `valid_until`, `source_ref` with RULE-017 and instruction-target checks; trigram index on `kb_item.body`; the RULE-016 owner-action trigger on `kb_item` (DEV-35); `ops.web_search_usage` (DEV-38). pgvector is **not** added: semantic search stays off (DEV-03, ADR-003 "optional") |
| `20261126000000_jobs_and_notifications.sql` | 5 | `notification.dedupe_key` (unique per account, DEV-49); retention, bounce and lock-expiry indexes; `ops.jobs_tick()` and the `pg_cron` 15-second schedule calling API-108 through `pg_net` with secrets from Supabase Vault (only where `pg_cron` and `pg_net` exist) |
| `20261127000000_coordinator_and_meetings.sql` | 6 | Reminder `source_message_id`, `last_fired_at`, text ≤ 500; task title ≤ 300; meeting `started_at`, `ended_at`, `last_chunk_at`, `upload_key`, `upload_mime`, `upload_size_bytes` (≤ 300 MB), `finish_reason`, `failure_code`; chunk `size_bytes`, `mime_type`, `error_code`; task and note list, purge and trigram indexes (DEV-64) |
| `20261128000000_reports_and_scheduler.sql` | 7 | `task_run.finished_at`, `report` (≤ 40,000); `daily_report.notification_id`; run-history, report and active-task indexes (DEV-71) |
| `20261129000000_telegram.sql` | 8 | `channel_link.thread_id` (set null when the thread is purged); one active Telegram link per account; `ops.channel_inbound`, `ops.channel_action` (DEV-79) |
| `20261130000000_privacy_and_usage.sql` | 9 | `task.assignee` (DEV-88); `ai_usage.audio_seconds` and a time index (DEV-92); `ops.model_price` surrogate key, nullable `connection_id`, `micros_per_audio_minute`, account foreign key (DEV-91); `export_job.size_bytes`, `error_code`, `downloaded_at` (DEV-94) |
| `20261201000000_security_hardening.sql` | Phase 07 (CR-007) | SEC-001: a restrictive policy `<table>_require_aal2` (`as restrictive for all to authenticated`, `using` and `with check` `(select auth.jwt() ->> 'aal') = 'aal2'`) on every `public` table with RLS, created in a loop over the tables that exist when it runs. SEC-002 / TD-050: function `app.reject_write_while_deleting()` (`security definer`, empty `search_path`, no grants to client roles) and `before insert` triggers `<table>_not_while_deleting` on `notification`, `ai_usage`, `budget_alert`, `daily_report`, `proposal` and `ops.web_search_usage` (§3) |

### 2.6 Knowledge files and chat attachments (CR-009, applied to staging)

CR-010: built as two migrations, both applied to staging by hand with the owner's approval (CR-009 D-10):
`20261204000000_knowledge_files_and_attachments.sql` (part 1, applied 2026-12-04: everything below except the in-chat
question) and `20261205000000_knowledge_chat_question.sql` (part 2, applied 2026-12-05 before PR #44 was merged, additive only:
`proposal.source_message_id`, `answer_message_id`, `choice`, origin and source type `chat`, channel action kind `kb_question`).
Phase 09 adds the pipeline step. Rationale:
[ADR-019](adr/ADR-019-knowledge-files-and-attachments.md).

| Change | Detail | Rule |
|---|---|---|
| `document.thread_id uuid null` | Composite foreign key `(thread_id, account_id)` → `thread`, `on delete cascade` (purging the thread purges its attachment rows; the purge job deletes their objects first, §5). `check ((purpose = 'context') = (thread_id is not null))` | RULE-074, RULE-075 |
| Attachments follow the thread's Trash | The thread Trash/restore path sets and clears `trashed_at`/`purge_at` of the thread's documents in the same transaction; a `before update` trigger refuses trashing or restoring a `context` document whose thread is not changing with it (`409 CONFLICT` in the API) | RULE-075 |
| `document.access_scope text not null default 'shared'` | `check (access_scope in ('shared','agents'))`; meaningful for `purpose = 'knowledge'` | RULE-076 |
| Table `document_agent (document_id, agent_id, account_id)` | Primary key `(document_id, agent_id)`; composite foreign keys with `account_id`, `on delete cascade`; RLS and the `aal2` policy like `kb_item_agent`; deferred trigger: a **live** knowledge file with `access_scope = 'agents'` needs ≥ 1 row (same pattern as RULE-017) | RULE-076 |
| `kb_item.source_document_id uuid null` | Composite foreign key → `document`, `on delete set null` (the file purge leaves the items, RULE-064); index `(source_document_id)`. Trigger: an item with `source_document_id` gets its scope and `kb_item_agent` rows from the file; a direct scope change of such an item is refused | RULE-064, RULE-076 |
| `proposal.source_document_id`, `source_message_id`, `answer_message_id`, `choice` | `source_document_id` → `document` (`on delete set null`); `source_message_id` (owner's statement) and `answer_message_id` (the reply that shows the question) → `message`, `on delete set null`; `choice text null check (choice in ('keep_old','use_new','keep_both'))`, set only with `status = 'accepted'` or `'rejected'` for `origin = 'chat'` | RULE-078 |
| `proposal.origin` adds `chat`; `kb_item.source_type` adds `chat` | Check constraints widened | RULE-078 |
| Duplicate indexes per kind | Drop `document_sha256_uk (account_id, sha256)`; add unique `(account_id, sha256) where purpose = 'knowledge'` and unique `(account_id, thread_id, sha256) where purpose = 'context'`. CR-014: the knowledge index also covers files in the Trash, so one content has one stored knowledge row; a Replace with identical content (EC-087..EC-089) reuses that row and needs no schema change | RULE-011, EC-067, EC-087 |
| `ops.channel_action.kind` adds `kb_question` | Telegram buttons for a question; expires with the proposal (7 days) instead of 1 hour | RULE-078, EC-077 |
| Job kind `document.replace` | Payload ids only: `{ oldDocumentId, newDocumentId }` (§2.3 `ops.job`) | RULE-077 |
| Job kinds `kb.chat_check`, `telegram.kb_question`, `document.copy_object` (CR-010) | Payload ids only (§2.3 `ops.job`): the owner's message and the turn; the reply whose card is sent; `{ documentId, sourceDocumentId }`. Purpose and retries in architecture.md §job kinds | RULE-078, DEV-108, DEV-111, DEV-113 |
| Names | **No** unique index on knowledge-file names: uniqueness (NFC, trimmed, case-insensitive) is checked in the app under a per-account advisory lock (PR #41 approach), because lower-casing in SQL depends on the collation | RULE-077 |

**Backfill** (same migration, staging only):
1. `context` documents attached to messages get the `thread_id` of the first such message's thread. A document attached in more
   than one thread gets one new row per further thread; the object is copied by a one-off job (an object key is never shared).
2. Attachments of trashed threads get the thread's `trashed_at` and `purge_at`.
3. `context` documents attached to no message become `knowledge` files as decided in CR-009 **D-1** (proposed: shown as "not added
   to knowledge yet").
4. `access_scope` of each existing knowledge file is `agents` with one `document_agent` row, the **Business Analyst** (CR-009
   **D-2**, owner decision 2026-12-04); the items linked in step 5 follow it (D-5).
5. `kb_item.source_document_id` is set where `source_type = 'upload'` and `source_ref` equals the name of exactly one knowledge
   file (live preferred); otherwise it stays null and the item is listed. Proposals are linked the same way.
6. Two live knowledge files with the same name stop the migration with a list (CR-009 **D-3**, proposed (a)).

 with a small Supabase shim; a CI job also applies them to the Supabase CLI
stack to test `pg_cron`, `pg_net`, Vault, Realtime and Auth (project-structure.md §5).

### 2.7 Appearance setting (CR-011, designed, not applied)

| Change | Rule in the database | Requirement |
|---|---|---|
| `owner_settings.ui_theme text not null default 'auto'` | `check (ui_theme in ('light','dark','auto'))`; additive, existing rows get `auto`; covered by the existing `owner_settings` RLS and `aal2` policies; included in the data export with the other settings and reset by "Delete everything" with them | FR-100 |

The folded side menu is **not** stored in the database: it is a per-device cookie (`msq_sidebar`, ADR-020).

### 2.8 Owner enhancements (CR-012, designed, not applied)

One additive migration (suggested name `20261207000000_owner_enhancements.sql`). Nothing is removed or renamed; existing
rows stay valid; every new column is covered by the existing RLS policies of its table (`account_id = app.current_account()`,
`app_user` included) and by the restrictive `<table>_require_aal2` policies (CR-007), because those
apply per table, not per column.

| Change | Rule in the database | Requirement |
|---|---|---|
| `app_user.display_name text null` | `check (display_name is null or (char_length(display_name) between 1 and 60 and display_name = btrim(display_name) and display_name !~ '[[:cntrl:]]'))`. The domain layer also normalises to NFC, trims every Unicode space, rejects text-direction override and isolate characters (U+202A–U+202E, U+2066–U+2069) and stores an empty result as `null`. Per person, not per account (a v2 team member has their own, ADR-016). In the data export (`account.json` already holds the `app_user` row). "Delete everything" keeps the `app_user` row (§5), so it **sets `display_name = null`** explicitly | FR-102, RULE-081 |
| `agent.colour text null` | `check (colour is null or colour in ('violet','amber','pink','rose','cyan','teal','lime','blue'))`; `null` = automatic (built-in role colour or the stable colour from the id, DEV-127). Built-in agents may have a colour too. Custom agents are deleted with their colour; "Delete everything" re-creates the built-in agents with `null` | FR-103 |
| `thread.pinned_at timestamptz null` | Backfill `pinned_at = updated_at where pinned and trashed_at is null`, and `pinned = false` for threads already in the Trash (RULE-080: the Trash removes a pin); then `check (pinned = (pinned_at is not null))` named `thread_pinned_at_matches`. `thread.pinned` stays the flag the retention job reads (RULE-018), so the job does not change | FR-108, RULE-080 |
| Pin limit | Deferred constraint trigger `thread_pinned_limit` (`after insert or update of pinned, trashed_at`, initially deferred) calling `app.check_pinned_thread_limit()`, which raises `PIN_LIMIT_REACHED` (`check_violation`, hint `RULE-080`) when the account has more than 10 threads with `pinned and trashed_at is null`; the same pattern as the RULE-067 agent limit. The domain layer locks the account's pinned rows (`select … for update`) before counting, so two pins at the same moment cannot pass together (EC-084) | RULE-080 |
| Trash removes the pin | API-038 sets `pinned = false, pinned_at = null` in the same `update` that sets `trashed_at` (domain layer) | RULE-080 |

Not stored in the database: the Undo window (client only, ADR-021), table sorting and filters (page address only, CR-012 D-10),
the chart (computed from `ai_usage`, §2.3). Security activity filters use the existing index `activity_log (account_id,
created_at desc)`: one owner writes at most a few thousand entries in 365 days (RULE-072), so filtering `event` on that range is
cheap and no new index is needed. The per-day usage filter uses the existing `ai_usage` time index.

### 2.9 Pre-production polish (CR-016, designed; slice A4 built, not applied to staging)

| Change | Detail | Rule |
|---|---|---|
| `export_job.status` gains `cancelled` | The check becomes `status in ('queued', 'building', 'ready', 'expired', 'failed', 'cancelled')`. The partial unique index `export_job_one_in_progress` stays on `('queued', 'building')`, so a cancelled export frees the account at once. Cancelling is a conditional update `where status in ('queued','building')`; the job marks an export ready only with `where status = 'building'` and deletes the stored object when 0 rows change. A cancelled export is exported in `privacy.json` like the others and its stray ZIP, if any, is removed by the nightly export clean-up | RULE-086, EC-099 |
| ~~`app_user.second_factor_enabled boolean not null default true`~~ **Superseded by CR-017 (§2.10), never applied** | Per person, not per account (ADR-016), so an organisation rule can override it in Wave C. Existing rows become `true`. **Must not be writable through the Data API**: no `update` grant for `authenticated`; the server changes it. In the data export (`account.json` already holds the `app_user` row). "Delete everything" keeps the row and **resets it to `true` (P)** (account starts like a new one, RULE-062) | RULE-088 |
| Activity events | `activity_log.event` gets `mfa_disabled` and `export_cancelled`. **Correction (slice A4):** the column is text **with a check list** (`activity_log_event_check`, last widened by `20261123020000_agent_deleted_activity.sql`), so each event needs a migration that widens the check, and the code `ActivityEvent` grows too. `export_cancelled` is added by `20261214010000_activity_export_cancelled.sql` (A4); the A5 migration must keep `export_cancelled` when it adds `mfa_disabled` | FR-067 |
| Migrations built in Wave A (designed, **not applied** to any database, staging by hand with the owner's approval) | `20261214000000_export_cancelled.sql` (A4: `export_job.status` check), `20261214010000_activity_export_cancelled.sql` (A4: `activity_log.event` check) | RULE-086 |
| No change | The restrictive `<table>_require_aal2` policies (CR-007), the `msq_realtime` role and the recovery-code table `mfa_recovery_code` (rows are deleted when the second factor is turned off, a new set is written when it is turned on). **CR-017:** the recovery-code table is dropped (§2.10) | RULE-088 |
| No change | Agent aliases are rows of `agent_alias` (ENH-015): a one-off data update, no schema change | RULE-006 |

### 2.10 Sign-in security and delete by category (CR-017, designed, not applied)

Replaces the CR-016 second-factor design of §2.9 before any of it was applied. The rewritten A5 migration of PR #88
(`20261215000000_…`, never applied anywhere) holds the sign-in part (B1/B2); the password part (B3) and the delete part (B4) each add a
small migration. Each is applied to staging by hand with the owner's approval at that moment, migration first and code after (SEC-025).

```mermaid
erDiagram
  app_user ||--o{ auth_email_code : "is sent"
  auth_challenge ||--o{ auth_email_code : "sign-in, change, reset codes"
  user_session ||--o{ auth_email_code : "signed-in codes"
  auth_email_code {
    uuid id PK
    uuid account_id FK
    uuid user_id FK
    text purpose "sign_in, reauthenticate, change_password, password_reset"
    uuid challenge_id FK "sign_in, change_password, password_reset"
    uuid session_id FK "reauthenticate, change_password"
    text code_hash "HMAC-SHA-256 with a server key"
    smallint attempts "0..5"
    timestamptz created_at
    timestamptz expires_at "created_at + 10 minutes"
    timestamptz used_at
    timestamptz superseded_at
    text delivery_id "mail provider id, no code"
  }
```

| Change | Detail | Rule |
|---|---|---|
| `app_user.totp_enabled boolean not null default false` | Replaces `second_factor_enabled` (never applied). Per person, not per account (ADR-016). The migration sets it to `true` for every user with a **verified** TOTP factor in `auth.mfa_factors` (the staging owner today, EC-130); if the migration role cannot read `auth.mfa_factors`, a one-off script through the Admin API does it before the code is deployed (not verified which applies on hosted Supabase). **Not writable through the Data API**: column grants as in A5 (no `update` for `authenticated` on this column); only the server changes it, through API-117..API-119 and the repair of EC-118 / EC-119. In the data export as part of the `app_user` row | RULE-091 |
| New table `ops.auth_email_code` | One row per code sent. `purpose` check list as above; checks `(purpose in ('sign_in','change_password','password_reset')) = (challenge_id is not null)` and `(purpose in ('reauthenticate','change_password')) = (session_id is not null)`; both FKs `on delete cascade`. `code_hash` only (keyed HMAC, the key in the server environment, never in the database); **no column can hold the code** and the code is never logged (RULE-094). `attempts` check `between 0 and 5`. Index `(user_id, purpose, created_at desc)` for "newest code" and the limits of RULE-090 (one code per 60 s, at most 5 per account per 60 min, counted on this table). A new code sets `superseded_at` on the older open code of the same purpose and challenge or session in the same transaction. RLS on, no grants to `anon` / `authenticated`; `service_role` only | RULE-090, RULE-089, RULE-094 |
| `ops.mfa_recovery_code` dropped | Recovery codes are removed (CR-017 §7 Q-7); the migration drops the table and its rows | RULE-091 |
| `ops.auth_challenge.purpose` | Values `sign_in`, `authenticator_on`, `password_change` and `password_reset` (the A5 draft used `enable_second_factor`). `session_id` required for `authenticator_on` and `password_change`; `password_reset` has no session. New nullable columns: `password_change_required boolean` (sign-in: the yes/no result of the length check, RULE-096; the length itself is never stored), `new_password_hmac text` (password_change: binds step 2 to step 1; the password is never stored), `email_verified_at`, `totp_verified_at` (password_reset steps), `used_at`. The existing encrypted provider-session column is reused for `password_change`. `expires_at` moves forward to 10 minutes after each new code and after the reset codes are accepted, never more than 30 minutes after `created_at` (check constraint `expires_at <= created_at + interval '30 minutes'`). For an unknown address in "Forgot password" no row is written | RULE-089, RULE-092, RULE-095, RULE-096 |
| `ops.user_session.password_change_required boolean not null default false` | Copied from the sign-in challenge; read by the route guard that answers `PASSWORD_CHANGE_REQUIRED` (RULE-096). Disappears with the session when the password is changed or reset | RULE-096 |
| Activity events | `activity_log_event_check` widened with `mfa_disabled`, `password_changed` and `password_reset` (keeping `export_cancelled`); the code's `ActivityEvent` list and the OpenAPI enum grow in the same build slice. The `sign_in` entry records the method (`email` / `totp`) in its metadata; `mfa_enrolled` / `mfa_disabled` are the only record of the owner's switch (no alert); `delete_everything` records the categories. Metadata comes from an allow-list, never from a request body (RULE-094) | FR-067, RULE-094 |
| As built in B3: `ops.auth_challenge.password_set_at`, `completed_at` (DEV-167) | `timestamptz`, only for `password_change` and `password_reset` (check). `password_set_at` is written when the attempt is claimed, in the same transaction as the job `auth.revoke_sessions`, before the identity provider is asked: a second confirmation of the same attempt finds it claimed and loses (EC-125); a provider refusal clears it again for a reset (another password may be tried) and leaves a change closed. `completed_at` is written by the one transaction that ends every session, writes the activity entry and the alert, and cancels the job, so that step runs exactly once whether the request or the job gets there first. The Send Email Hook reads `password_set_at` to tell the app's own change from one made outside the app (DEV-160). Migration `20261216000000_password_change.sql` | RULE-092, RULE-095 |
| Password change and reset | Every `ops.user_session` of the person is revoked in one transaction; `reauth_grant`, open `auth_challenge` and `auth_email_code` rows of those sessions go with them (cascade), and open `password_change` / `password_reset` challenges are closed; if the transaction fails after the identity provider changed the password, the job `auth.revoke_sessions` (existing `ops.job` table) retries it (EC-124) | RULE-092, RULE-095 |
| `public.deletion_request.categories text[] not null` | The categories the owner ticked (check: non-empty, each value one of `chats`, `knowledge`, `notes_tasks`, `reminders`, `meetings`, `reports_tracking`, `notifications`, `agents`, `ai_connections`, `telegram`, `exports`, `activity_log`, `preferences`; no repeats). Existing rows get all 13 (they were full deletions) | RULE-093 |
| "Delete everything" by category | `PURGE_ORDER` becomes a map from each category to its tables (CR-017 §3.7), applied in the existing fixed order for the ticked categories only; dependent clean-ups: `scheduled_task` rows of removed custom agents (FK cascade), knowledge rows visible only to removed custom agents moved to the Trash (`deleted_at` set) unless `knowledge` is ticked, `owner_settings.light_model_connection_id` and `agent.model_connection_id` nulled by their FKs when `ai_connections` is ticked; a pending `export_job` is cancelled in every case. **Never touched:** `app_user` (except `display_name` under `preferences`), `ops.user_session`, `ops.auth_challenge`, `ops.auth_email_code`, `ops.reauth_grant`, `ops.auth_lockout`, `app_user.totp_enabled` and the identity provider's factor (the A5 reset to "on" is removed, SEC-023). The guard test checks that every table holding account data is in exactly one category or in the "never removed" list (RULE-093, EC-127) | RULE-093, RULE-062 |
| As built in B4: `public.deletion_request.sweep_prefixes text[] not null default '{}'` (DEV-183) | The storage prefixes the deletion job must sweep when only part of a shared prefix goes: `documents/`, `doc-text/` (one folder per document) when only one of `chats` / `knowledge` is ticked, and `exports/<account>/<export id>` for a pending export cancelled while `exports` is not ticked. Check (`app.sweep_prefixes_valid`): every entry is `<area>/<the row's account_id>/<item>` with `area` one of `documents`, `doc-text`, `meeting-audio`, `meeting-text`, `exports`, the item 1..200 characters of `[0-9A-Za-z._/-]` not starting with a dot (no whole-account prefix, no other account, no `..` start). Whole account prefixes are derived from `categories` (all of `chats` + `knowledge` for documents, `meetings` for meeting audio and text, `exports` for exports) and are never stored. Migration `20261218000000_delete_by_category.sql` | RULE-093, EC-147, EC-150 |
| As built in B4: SEC-002 refusal by category (DEV-184) | `app.reject_write_while_deleting()` takes the category as a trigger argument: an insert is refused only while the account is `deleting` **and** an open `deletion_request` (`completed_at is null`) has that category ticked. Triggers: `notification` (`notifications`), `ai_usage`, `budget_alert`, `ops.web_search_usage` (`ai_connections`), `daily_report` (`reports_tracking`), `proposal` (`knowledge`). The account is still `deleting` for every deletion, so no job is claimed until the sweep (as before); the job's start waits for running jobs (`runningJobsEnd`, TD-050) whatever is ticked | SEC-002, RULE-093 |
| As built in B4: purge plan | `PURGE_PLAN` in `src/modules/privacy/account-data.ts`: ordered steps `{category, table, where?}`; `PURGE_ORDER` and the map category → tables are derived from it. Three tables are split between categories: `document` and `document_chunk` (`purpose = 'context'` → `chats`, otherwise `knowledge`) and `secure.secret` (the chat-id secrets of Telegram links → `telegram`, every other secret of the account, also an orphan → `ai_connections`, DEV-188). `ops.oauth_pkce_state` → `ai_connections`. Built-in agents are reset in place (same ids, DEV-185). Queued and running jobs of the removed data are set `cancelled` (`last_error_code = 'DELETE_EVERYTHING'`), never deleted, and finished jobs stay (DEV-187); completed `ops.idempotency_key` rows are cleared on every deletion. The guard test (`tests/integration/delete-by-category.test.ts`, TC-348) fails when a table with an `account_id` is in no category, not in `NEVER_REMOVED` and not in the always-cleared lists | RULE-093, EC-127 |
| No change | The restrictive `<table>_require_aal2` policies (CR-007): an e-mailed code never produces a provider AAL2 token, and the app never uses provider tokens for data, so the policies stay as they are (ADR-016 CR-017 note); the `msq_realtime` role; `ops.auth_lockout` (codes count towards it) | RULE-065, RULE-066 |
### 2.11 Certain save result of a new password (CR-018, designed, not applied)

RULE-099 (owner decision 2026-12-16; replaces DEV-170): when the identity provider does not answer while a new password is set, the
app retries the same update and, if it still cannot reach the provider, keeps the save **pending** and finishes it in the background
(ADR-004 amendment CR-018 §3). The password rules of RULE-097 need no data: the app never stores a password, and the forced change keeps
using the yes/no flag `password_change_required` (now set for any password that does not meet RULE-097).

| Change | Detail | Rule |
|---|---|---|
| `ops.auth_challenge.save_state text` | Null until the provider was asked and gave no answer; then `pending`, finally `saved` or `not_saved` (as built, DEV-174: `pending` from the claim, before the first call, so a restart mid-call is still finished). Check: only for `password_change` and `password_reset`; values in the list. The final transaction moves it with `where save_state = 'pending'`, so exactly one of the request and the job runs finish it | RULE-099 |
| `ops.auth_challenge.save_token_hash text` | SHA-256 (64 hex) of the `saveToken` returned with `202`; read by API-129; useless 10 minutes after the result (P) | RULE-099 |
| `ops.auth_challenge.save_deadline timestamptz` | End of the keep window (claim + 24 h, P); the job stops retrying there (CR-018 Q-7) | RULE-099 |
| `ops.auth_challenge.pending_password bytea` | Option A of CR-018 §3.6 (Q-6): the new password sealed with the keyring's key-encryption key (AES-256-GCM, additional data = attempt id and user id; ADR-014), written only when the request goes pending (as built, DEV-174: written at the claim and deleted at once when the request gets a certain answer). Check: `pending_password is null or save_state = 'pending'` (as built null-safe: `save_state is not distinct from 'pending'`, DEV-181); set to null in the same transaction as the result, when the attempt ends and at the deadline. Never logged, never in a job payload, never returned. Not used if the owner chooses another option | RULE-099, NFR-026 |
| Job `auth.password_save_check` | Existing `ops.job` table; payload: attempt id only; retries every 30 s for 10 minutes, then every 2 minutes (P), until an answer or the deadline. Works next to the job `auth.revoke_sessions` of B3 (EC-124) | RULE-099 |
| `ops.auth_challenge.save_finished_at timestamptz` | As built (DEV-173): when `save_state` became `saved` or `not_saved`; API-129 answers until 10 minutes after it and housekeeping keeps the row that long. Check: only with `saved` / `not_saved` | RULE-099 |
| `Me.passwordSavePending` | Derived from an open challenge with `save_state = 'pending'` for the person; no column | RULE-099 |

Migration: added to PR #92 (or folded into its not-yet-applied `20261216000000_password_change.sql`, P), applied to staging only with
the owner's approval at that moment, migration first and code after (SEC-025, B3-C1). RLS and grants unchanged; `ops` stays server-only.

### 2.12 Wave C: accounts, organizations, plans, admin portal (CR-020, designed, not applied)

ADR-022, ADR-023, ADR-027..ADR-034, ADR-036..ADR-041 (ADR-024..ADR-026 superseded by revision 3). Nothing here is applied anywhere; each
slice writes its migration, which is rehearsed on a copy of the staging database and applied to staging **by hand with the owner's
approval, migration first and code after** (SEC-025, ADR-036).

**One database, one region (ADR-037).** Every table below is in the one EU (Frankfurt) Supabase database. Account content and account
settings live in `public` / `secure` / `ops` and are reached by `msq_app` under RLS; the `identity` and `platform` schemas hold **no
customer content** and are reached by `msq_global` (and `msq_staff` through `staff_view`). Keeping that boundary is what lets a later CR
move `identity` and `platform` behind their own host when a second region is added.

#### 2.12.1 Account tables

```mermaid
erDiagram
  account ||--|| account_limit : "overrides"
  account ||--o{ account_subscription : has
  plan ||--o{ account_subscription : "used by"
  account ||--o{ account_search_usage : counts
  account ||--o{ account_addon : has
  account_subscription ||--o{ account_addon : "valid in period of"
  account ||--o{ membership : has
  app_user ||--o{ membership : is
  account ||--o{ invitation : sends
  account ||--o{ ownership_transfer : offers
  account ||--o{ member_settings : has
  app_user ||--o{ member_settings : has
  account ||--o{ agent : has
  agent ||--o{ agent_member : "available to"
  kb_item ||--o{ kb_item_member : "shared with"
  document ||--o{ document_member : "shared with"
  account ||--o{ error_event : logs
  account {
    uuid id PK
    text type "individual or organization"
    text name "organization only, 2..80"
    text region "eu only in Wave C, immutable"
    text state "read_only, active, deactivated, deleting"
    text status "existing purge lock"
    timestamptz activated_at
    timestamptz delete_after
    text state_before_delete
    timestamptz upgraded_at
  }
  account_subscription {
    uuid id PK
    uuid account_id FK
    uuid plan_id FK
    text status "trial, active, expired, cancelled"
    timestamptz starts_at
    timestamptz ends_at "null = no end"
    uuid set_by_user_id
    text reason
  }
  account_limit {
    uuid account_id PK
    int seat_limit "null = plan"
    bigint storage_quota_bytes "null = plan"
    int active_task_limit "null = plan"
    int enabled_agent_limit "null = plan"
    int invitations_per_day "null = plan"
    int platform_search_monthly_limit "null = plan"
  }
  account_search_usage {
    uuid account_id PK
    date period_start PK "first day of the UTC month"
    int platform_used
    int provider_used
    timestamptz limit_reached_at
  }
  account_addon {
    uuid id PK
    uuid account_id FK
    uuid subscription_id FK
    uuid place_id FK "null: the whole account"
    text kind "searches or tasks"
    int quantity
    int remaining "searches only"
    bigint price_amount_minor
    text price_currency "ISO 4217"
    timestamptz granted_at
    timestamptz expires_at "end of the plan period"
    uuid granted_by
    text reason
  }
  membership {
    uuid account_id PK
    uuid user_id PK
    text role "owner, admin, member"
    text account_type "copy, for the one-individual index"
    text state "active, left, removed"
    timestamptz joined_at
    timestamptz ended_at
    timestamptz private_purge_at
  }
  app_user {
    uuid id PK "login id"
    text email
    text display_name
  }
  invitation {
    uuid id PK
    uuid account_id FK
    text email_norm
    text role "admin or member"
    text token_hash "SHA-256"
    timestamptz expires_at "created + 3 days"
    timestamptz accepted_at
    timestamptz cancelled_at
    timestamptz superseded_at
  }
  ownership_transfer {
    uuid id PK
    uuid account_id FK
    uuid from_user_id
    uuid to_user_id
    timestamptz expires_at "created + 7 days"
    timestamptz accepted_at
    timestamptz cancelled_at
  }
  member_settings {
    uuid account_id PK
    uuid user_id PK
    text ui_language
    text time_zone
    text ui_theme
  }
  agent {
    uuid id PK
    uuid account_id
    uuid catalogue_agent_id
    bool enabled
    text availability "all or chosen"
    text web_search_mode "auto, provider, platform, off"
  }
  agent_member {
    uuid agent_id PK
    uuid user_id PK
    uuid account_id
  }
  kb_item_member {
    uuid kb_item_id PK
    uuid user_id PK
    uuid account_id
  }
  document_member {
    uuid document_id PK
    uuid user_id PK
    uuid account_id
  }
  error_event {
    uuid id PK
    timestamptz occurred_at
    uuid account_id "nullable"
    uuid user_id "nullable"
    text action
    text error_code
    int http_status
    text reference
  }
```

| Change | Detail | Rule / ADR |
|---|---|---|
| `account` columns | `type`, `name`, `region` (`check (region in ('eu'))` in Wave C; trigger refuses any update), `state`, `state_changed_at`, `activated_at`, `delete_requested_at`, `delete_after`, `state_before_delete`, `upgraded_at`; `status` keeps its RULE-062 meaning | RULE-100..RULE-102, RULE-119..RULE-121; ADR-023, ADR-032, ADR-037 |
| `membership` (new) | PK `(account_id, user_id)`; partial unique `(account_id) where role = 'owner' and state = 'active'`; deferred trigger "every live account has one active owner"; `account_type` copied from `account` by trigger; **partial unique `(user_id) where account_type = 'individual' and state = 'active'`** (one individual account per login, replaces the global index) | RULE-100, RULE-106, RULE-107, RULE-110; ADR-023 |
| `app_user` | The person profile; `account_id` and `role` move to `membership`; FK to `auth.users` dropped; `totp_enabled` moves to `identity.login` | ADR-023 §4 |
| `invitation` (new) | Token SHA-256; partial unique `(account_id, email_norm) where open`; `expires_at = created_at + 3 days`; seat and daily limits (from the plan) under transaction-level advisory locks; insert needs a live subscription | RULE-108, RULE-124, RULE-132; EC-186..EC-191 |
| `ownership_transfer` (new) | Partial unique `(account_id) where accepted_at is null and cancelled_at is null`; trigger cancels when the target leaves | RULE-110; EC-194 |
| `account_subscription` (new) | Partial unique `(account_id) where status in ('trial','active')`; FK `plan_id → platform.plan`; check `ends_at > starts_at`; written only by definer functions (`staff_view.activate_account`, `staff_view.set_account_subscription`, upgrade); `msq_app` `select` for the active account | RULE-120, RULE-132; ADR-040 |
| `platform.setting` (new, CR-021) | One row (`id boolean primary key default true check (id)`): `automatic_trial_start boolean not null default true`, `automatic_trials_per_day integer not null default 50 check (between 0 and 10000)`, `updated_at`, `updated_by_staff_id`; read by staff, written only by `staff_view.set_platform_setting` (platform owner, reason, audit) | RULE-120; ADR-040 §7 |
| `platform.setting`, daily summary (DEV-261) | `summary_enabled boolean default true`, `summary_time time default '08:00'` (Riyadh, full or half hour), `summary_topics text[]` (one to four of `new_accounts`, `trials_ending`, `staff_changes`, `errors`), `summary_language` (`en`, `ar`); state of the sending: `summary_sent_on`, `summary_covered_until`, `summary_retry_at`. Written by `staff_view.set_daily_summary` (platform owner, reason, audit) and by the job step through `platform.claim_daily_summary` and `platform.end_daily_summary` | SEC-079, RULE-116, RULE-117 |
| `platform.setting`, contact (CR-031) | `contact_email text`, null: no contact; at most 254 characters, the form of an address. Written by `staff_view.set_contact_email` (platform owner, audit, no reason); the landing page reads it through `app.public_contact_email()` (only `msq_global`) | RULE-162; ADR-040 §12 |
| `platform.deletion_record` (DEV-262) | `id uuid` (of the account or the person), `kind` (`individual`, `organization`, `login`, `platform`), `requested_at`, `deleted_at`; no name and no e-mail address; row rules on, no role may read it. `account.delete_reminded` = the reminder sent last (7 or 1) |
| `platform.workspace` (CR-028) | PK `staff_id` (no FK to a customer table); `account_id → account` and `user_id → app_user`, each unique and on delete cascade. The account has the type `platform`, one member (its owner, without a login), no subscription. Row rules on, no role may read it; written by `staff_view.open_workspace` (platform owner only). When the role or the state of the staff member changes, a trigger starts the deletion | RULE-161; ADR-045 |
| `app.customer_account` (view, CR-028) | `account` without the type `platform`, with the same columns: a new column of `account` is added in the same migration. Every function and view of `staff_view` and `platform`, and the system steps about customers, read it instead of `account` | RULE-161; TC-546; ADR-045 §6 |
| `platform.plan_price` (CR-027) | PK `(plan_id, period)`, `period` `month` or `year`, `amount_minor bigint` (US cents, 0 to 1,000,000,000); FK plan on delete cascade; paid plans only. Row rules on, no role may read it; written by `staff_view.save_plan` | RULE-159; ADR-040 §10 |
| `platform.discount` (CR-027) | Exactly one of `plan_id` and `account_id`, each unique and on delete cascade; `percent` 1 to 100, `applies_to` (`month`, `year`, `both`; an account: `both`), `starts_on`, `ends_on` (days in Riyadh), `created_by`. Row rules on, no role may read it. `platform.price_now()` is the one place that computes a price | RULE-160, EC-317, EC-319; ADR-040 §10 |
| `account_subscription`, price (CR-027) | `billing_period`, `list_price_minor`, `discount_percent`, `price_minor`: all four or none (trials, the internal plan, rows from before). The app role cannot read them; the owner of the account sees them through `app.current_subscription_price()` | RULE-159, EC-315; ADR-040 §10 |
| `platform.automatic_trial` (new, CR-021) | PK `user_id`, FK `user_id → identity.login` on delete cascade; `account_id` (no FK), `started_at`; written only by `app.start_automatic_trial`; index on `started_at` for the daily count | RULE-120, EC-252; ADR-040 §7 |
| `account.description` (new, CR-021) | `text null`, 1..500 characters, organizations only; changed by the owner and admins | RULE-138 |
| `platform.plan` (CR-021) | `account_type` also `member`; `member_plan_id → platform.plan` (required for organization plans, null otherwise; trigger: points to a member plan); `monthly_token_limit bigint null check (> 0)`; `is_offered boolean not null default false` (paid and not archived only); check: `kind = 'trial'` only with `individual` (not validated for the archived day-1 row) **CR-026 (built):** type `member` and `member_plan_id` go; `platform_search_monthly_limit` and `active_task_limit` of an organization plan are team totals | RULE-138, RULE-139; ADR-040 §8 |
| `platform.plan_order` (new, CR-021) | FK user (on delete cascade), plan; `account_id` null = a new team, then `team_name` 2..80 is required; `team_description` ≤ 500; status `open`, `paid`, `cancelled`, `expired`, `refund_due`; unique `provider_reference`; partial unique `(user_id) where status = 'open' and account_id is null` and `(account_id) where status = 'open'`; written only by definer functions; no card data | RULE-138, RULE-140; ADR-040 §8 |
| `membership` (CR-021) | Second partial unique index: one owned organization per user | RULE-138, RULE-110; EC-256, EC-263 |
| `account_place` (new, CR-021) | FK `(account_id, user_id) → membership`; `member_plan_id → platform.plan`; check: not both `user_id` and `invitation_id`; partial unique `(account_id, user_id)` and `(invitation_id)` where `closed_at is null`; `token_limit` not above the plan (trigger); trigger on `membership`: every active member of an organization gets one open place, or the change is refused (as built, DEV-252); written only by definer functions; restrictive policy: a member reads the own place only **CR-026 (built):** `search_part`, `task_part` `integer null check (>= 0)`, null = equal part; the sum of the parts set by hand is never above the total (definer function under the seat lock); `member_plan_id` goes | RULE-139; EC-257..EC-260; ADR-040 §8 |
| `account_place_usage` (new, CR-021) | PK `(place_id, period_start)`; counters ≥ 0; written only by the reservation and usage functions (row lock); no person in the row | RULE-139, RULE-109; EC-258; ADR-040 §8 |
| `account_addon` (CR-021) | `place_id null`, `bought_by_user_id null`: set = belongs to that place or that member; ends when the member leaves | RULE-135; EC-261 |
| `account_limit` | 1:1; columns become **nullable overrides** of the plan (`null` = plan value); effective values from `app.account_entitlements()` (rev 3b: `active_task_limit` plus the live task add-ons); RULE-026 and RULE-067 triggers read the effective value; written only by `staff_view.set_account_limits` | RULE-124; ADR-040 §5 |
| `account_search_usage` (new) | PK `(account_id, period_start)`; counters ≥ 0; written only by `app.reserve_platform_search()` / `app.release_platform_search()` (definer, row lock) and the provider-search counter step | RULE-131; ADR-041 §3 |
| `account_addon` (new; rev 3b, was `account_search_pack`) | `kind in ('searches','tasks')`; `quantity` 1..100,000 for searches, 1..1,000 for tasks; `remaining between 0 and quantity` when `kind = 'searches'`, `remaining is null` when `kind = 'tasks'`; `price_amount_minor >= 0`, `price_currency ~ '^[A-Z]{3}$'`; FK `(subscription_id, account_id)` to the account's subscription, which must be live at insert; `expires_at` = the subscription's `ends_at`, or the end of the current UTC month when it has none (P), moved with a trial extension, ended when the subscription is replaced (P); index `(account_id, kind, expires_at)`; written only by `staff_view.grant_addon`, the subscription functions and the search reservation function | RULE-131, RULE-135; ADR-040 §5a, ADR-041 §3 |
| `member_settings` (new) | Per-member preferences that were in `owner_settings` (language, time zone, theme, notification channels); `owner_settings` keeps account-wide settings | ADR-030 |
| `owner_user_id uuid not null` on private tables | `thread` (and `message`, `chat_turn`, `message_citation`, `message_document`, `answer_rating`), chat attachments (`document` with `purpose = 'context'`), `reminder`, `task`, `note`, `meeting` (+ `meeting_chunk`, `mom`), `scheduled_task` (+ `task_run`, `reported_item`), `daily_report`, the member's `proposal`, `notification` (+ deliveries), `channel_link`, `export_job`, `member_settings` (ADR-030 §1); children by composite FK `(parent_id, account_id, owner_user_id)` | RULE-126; ADR-022 §4, ADR-030 |
| `kb_item.share_scope`, `document.share_scope` | `private` / `members` / `account` (check); `owner_user_id` (creator); unique names per scope (EC-224) | RULE-126; ADR-030 |
| `kb_item_member`, `document_member` (new) | Chosen members for `share_scope = 'members'` | ADR-030 |
| `agent.catalogue_agent_id`, `agent.catalogue_version`, `agent.availability`, `agent.web_search_mode` | Link to the catalogue; `availability` `all` or `chosen`; `agent_member` (new) for chosen members; `web_search_mode` `auto` (default) / `provider` / `platform` / `off` (check), changed by owner or admin only | RULE-114, RULE-131; ADR-029, ADR-041 |
| `agent.chosen_at` (CR-023) | When the customer chose the agent; a chosen agent takes a place of the plan, also while it is off. Set by trigger `app.check_enabled_agent_limit` after checking `app.agent_allowed` and the number; changed only by `app.fit_agents_to_plan`, `staff_view.swap_account_agent` (permission `accounts.agents`, new value in `platform.staff_permissions_valid`) or when the catalogue agent is deleted; not writable by `msq_app` | RULE-146; ADR-044 §2 |
| `agent_memory` (new, CR-032) | What an agent remembers about one person: `account_id`, `owner_user_id`, `agent_id`, `kind` `fact` / `preference`, `content` 1 to 300, `content_hash` (unique for person and agent), `source_message_id` (null when the message is deleted), `edited`, `seen_at`, a text search column. Only this person in this account reads and writes it, also in a team; at most 200 for a person and agent | RULE-165; ADR-046 §2 |
| `membership.agent_memory` (CR-032) | Switch of the memory for this person in this account, default on; changed only by `app.set_agent_memory` | RULE-165 |
| `app_connection` (new, CR-035) | One account of a person at Microsoft or Google: `account_id`, `owner_user_id`, `provider`, `external_id` (unique for person and provider), `address`, `parts` (`files`, `calendar`, `mail`), `agent_ids`, `in_today`, `in_report`, `state` `active` / `reconnect`, `secret_id` (key, encrypted; a trigger deletes it with the row), `consent_version`, `consent_at`, `last_used_at`, `paused_since` (deleted 30 days later). Row rules: the person alone, also in a team | RULE-149, RULE-154 |
| `app_action` (new, CR-035) | A card: `connection_id`, `message_id`, `kind`, `payload`, `before`, `version`, `state`, `expires_at` (24 hours), `confirmed_at`. Content emptied 30 days after its end; goes with the connection and with the message. Row rules as above | RULE-153, RULE-156 |
| `calendar_link` (new, CR-043) | The event that belongs to a task or a reminder: `connection_id`, exactly one of `task_id` and `reminder_id` (unique), `event_id` (null until it was made), `event_version` (the provider's mark that we know), `state` `pending` / `ok` / `ask`, `unlink` (remove the event, keep the entry), `changed_at` (our last change, EC-387), `busy_until` (one request at a time). No content. Goes with the entry and with the connection. Row rules: the person alone, also in a team | RULE-190; ADR-052 |
| `app_action` (CR-043) | Also holds the Coordinator's cards for own entries (`entry_*`, no connection) and the changes of events made on My day (no message) | RULE-191 |
| `task` (CR-043) | `details` (up to 20,000 characters), `created_via`, `source_message_id` (origin), `done_at`. Every live note was copied into a task with the same id; trigger `task_note_gone` deletes the old note with its task | RULE-189, RULE-192 |
| `app_recipient` (new, CR-035) | Addresses that a person confirmed a mail to: `account_id`, `owner_user_id`, `address_hash` (keyed hash, never the address), `created_at`. For the mark "New recipient". Row rules: the person alone; deleted when the person leaves, or the account or the login is deleted | RULE-153, EC-304 |
| `app_connection.mail_paused_since` (CR-035) | Since when only the mail part is not in the plan; after 30 days `mail` is taken out of `parts` | EC-302 |
| `document_source` (new, CR-035) | Where a copied file came from: `document_id` (key), `account_id`, `owner_user_id`, `provider`, `external_account`, `file_id`. Row rules: the person alone. When a Google connection is deleted, `app.delete_google_files()` deletes these documents, the knowledge and the proposals taken from them | RULE-150, EC-348 |
| `ops.storage_deletion` (new, CR-035) | Keys of stored files whose rows that trigger deleted; emptied at disconnecting or by the nightly step. System role only | EC-348 |
| `account.app_links_enabled` (CR-035) | Switch of a team, default on; changed only by `app.set_app_links` | RULE-154 |
| `message.skill` (CR-032) | The skill chosen for a message: agent, key and its two names, never the method | RULE-164; ADR-046 §1 |
| `message_citation.source` | `platform` or `provider` (which search produced the citation) | RULE-014; ADR-041 |
| `ai_connection.owner_user_id` (nullable), `account.member_keys_allowed` | Null = the account's key; set = a member's own key | RULE-112, RULE-113; ADR-031 |
| `ai_usage.user_id` | Usage per member and agent (counts only) for the staff page | RULE-129; ADR-029 |
| `ops.user_session.active_account_id` | The customer session's active account; idle limit 30 minutes (setting) | RULE-065, RULE-105; ADR-038 |
| `ops.job.user_id`, `ops.job.priority` | The member the job runs as; priority classes for fairness | ADR-034 |
| `ops.error_event` (new) | Closed columns only (no message, URL, file name, e-mail); written in its own short transaction; grouped into `platform.error_log` every 15 s; deleted after 7 days | RULE-125; ADR-033 |
| `staff_view` schema (new) | Views `account_summary` (incl. plan, subscription status and trial end), `member_list`, `agent_usage`, `storage_totals`, `ai_connection_status`, `search_usage`; table `platform_owner` (one row, guarded migration step); definer functions `activate_account`, `set_account_state`, `set_account_limits`, `set_account_subscription`, `grant_addon` (rev 3b, was `grant_search_pack`), `knowledge_read` | RULE-116, RULE-130, RULE-132; ADR-027, ADR-028, ADR-040 |
| **Not built (deferred, ADR-037 / ADR-039)** | `ops.region_session`, `ops.outbox` (plane events), `ops.command_inbox`, `staff_view.knowledge_grant` (the grant is `platform.knowledge_grant`) | — |

#### 2.12.2 Identity and platform tables (same database, `msq_global`)

```mermaid
erDiagram
  login ||--o{ user_session : has
  login ||--o{ terms_acceptance : accepts
  login ||--o{ login_activity : logs
  login ||--o{ mfa_backup_code : "has (app on)"
  staff ||--|| staff_credential : "password, rev 3d"
  staff ||--o{ staff_totp_factor : "app, rev 3d"
  staff ||--o{ staff_backup_code : "has, rev 3d"
  staff ||--o{ staff_session : has
  staff ||--o{ staff_invitation : "sends (platform owner)"
  staff ||--o{ staff_audit : writes
  staff ||--o{ knowledge_grant : "platform owner only"
  staff_session ||--o{ knowledge_grant : "bound to"
  plan ||--o{ account_subscription : "used by"
  error_log ||--o{ error_reference : has
  catalogue_agent ||--o{ catalogue_agent_version : has
  catalogue_agent ||--o{ catalogue_agent_account : "restricted to"
  login {
    uuid user_id PK "= auth.users.id"
    text email_norm UK
    text state "active, deactivated, deleting"
    bool password_set "always true in Wave C"
    bool totp_enabled
    uuid last_account_id
    timestamptz delete_after
  }
  mfa_backup_code {
    uuid id PK
    uuid user_id FK "login, rev 3c"
    uuid set_id "one set per login"
    text code_hash "HMAC-SHA-256, keyring key"
    timestamptz created_at
    timestamptz used_at "null = unused"
  }
  user_session {
    uuid id PK
    text token_hash
    uuid user_id
    uuid active_account_id
    timestamptz last_activity_at "idle 30 min"
  }
  staff {
    uuid id PK "staff id, rev 3d (was user_id)"
    text email_norm UK "among staff only"
    text state "active, removed"
    text role "platform_owner, account_manager, operations"
    text_array permissions "closed list"
    timestamptz app_enrolled_at "null = must enrol, rev 3b"
  }
  staff_credential {
    uuid staff_id PK
    text password_hash "argon2id PHC string, rev 3d"
    int pepper_version "keyring version"
    timestamptz password_changed_at
  }
  staff_totp_factor {
    uuid id PK
    uuid staff_id FK
    bytea ciphertext "sealed secret, keyring"
    int kek_version
    timestamptz verified_at "null = pending, 10 min"
    bigint last_used_step "replay guard"
  }
  staff_backup_code {
    uuid id PK
    uuid staff_id FK
    uuid set_id
    text code_hash "HMAC-SHA-256, own purpose label"
    timestamptz used_at
  }
  staff_lockout {
    text email_key PK "keyed hash of the e-mail"
    int failures
    timestamptz window_start
    timestamptz locked_until
  }
  staff_password_reset {
    uuid id PK
    uuid staff_id FK
    text code_hash
    int attempts
    timestamptz expires_at "15 min"
    timestamptz used_at
  }
  staff_invitation {
    uuid id PK
    text email_norm
    uuid staff_id "set for reenrol (rev 3d, was user_id)"
    text purpose "invitation or reenrol"
    text role
    text_array permissions
    text token_hash UK
    timestamptz expires_at "created + 24 h"
    timestamptz used_at
    timestamptz superseded_at
    uuid created_by
  }
  staff_session {
    uuid id PK
    text token_hash UK
    uuid staff_id "rev 3d, was user_id"
    bool enrolment_only "rev 3b"
    timestamptz last_activity_at "idle 30 min"
    timestamptz expires_at "created + 2 h"
    timestamptz reauth_at
    timestamptz revoked_at
  }
  staff_audit {
    uuid id PK
    timestamptz at
    uuid actor_staff_id "rev 3d"
    text action
    text outcome
    uuid account_id
    text reason
    jsonb before_after
  }
  knowledge_grant {
    uuid id PK
    uuid staff_id "rev 3d"
    uuid account_id
    uuid staff_session_id
    timestamptz expires_at "15 min"
    timestamptz revoked_at
  }
  plan {
    uuid id PK
    text code UK
    text kind "trial, paid, internal"
    text account_type "individual or organization"
    int trial_days
    bool is_default_trial
    int seat_limit
    int enabled_agent_limit
    int invitations_per_day
    bigint storage_quota_bytes
    int active_task_limit
    int platform_search_monthly_limit
    timestamptz archived_at
  }
  error_log {
    uuid id PK
    uuid account_id
    uuid user_id
    text action
    text error_code
    timestamptz bucket "5 minutes"
    int count
  }
  error_reference {
    text reference PK
    uuid error_log_id FK
  }
  catalogue_agent {
    uuid id PK
    text name
    text visibility "all or restricted"
    bool enabled
    int current_version
  }
  catalogue_agent_version {
    uuid catalogue_agent_id PK
    int version PK
    text state "draft, pending_approval, published, rejected"
    uuid author_staff_id "rev 3d"
    uuid decided_by "staff id"
    text instructions "8,000 max"
  }
```

| Table | Schema | Key constraints | Rule / ADR |
|---|---|---|---|
| `login` | `identity` | **Customer logins only** (revision 3d, ADR-042: a staff identity with the same e-mail is a separate `platform.staff` row and never a row here); `email_norm` unique; `state` check; `password_set` true | RULE-100, RULE-122, RULE-123; ADR-038, ADR-039 |
| `signup_pending` | `identity` | Expires 24 h; code hash only; no region column | RULE-101; ADR-039 |
| `terms_acceptance` | `identity` | Version and time per login | RULE-101, FR-144 |
| `login_activity` | `identity` | Security events of the customer login (sign-in, password changed, deleted; revision 3d: staff events go only to `staff_audit`) | FR-067 |
| `user_session` | `ops` (existing) | Gains `active_account_id`; idle 30 minutes, 12 hours max | RULE-065; ADR-038 §2 |
| `staff` | `platform` | **Revision 3d (ADR-042, RULE-137):** a separate staff identity: `id` PK (the staff id; replaces `user_id`), `email_norm` unique among staff (the same address may exist in `identity.login`; never joined or compared), `state`; no foreign key to `identity.login` or `auth.users`. Partial unique `(role) where role = 'platform_owner'`; trigger needs `session_user` = the migration role **and** `msq.platform_owner_change = on` (SEC-060); check: permissions ⊆ closed list, platform owner row has empty permissions | RULE-115, RULE-130; ADR-027, ADR-028 |
| `staff_session` (new) | `platform` | `staff_id` FK → `platform.staff` (revision 3d; was `user_id`). Unique `token_hash`; `expires_at = created_at + 2 hours` (an `enrolment_only` session: at most 30 minutes, P, and only the enrolment endpoints API-216, API-217, API-202, API-203); idle 30 minutes checked against `last_activity_at`; revoked on staff change or removal, staff password change (other sessions) or reset (API-223, API-225), app reset (API-218); revision 3d: never by a customer-login change; only the admin host reads it (`platform.staff_session_by_token()`); a normal session is created only when `staff.app_enrolled_at is not null` and the second step was the staff app code or a staff backup code | RULE-133, RULE-134, RULE-137; ADR-038 §3, §3a; ADR-042 |
| `staff_credential` (new, rev 3d) | `platform` | One row per staff identity (`staff_id` PK, FK → `staff` on delete cascade); `password_hash` is a self-describing string `$argon2id$v=19$m=65536,t=3,p=1$<salt>$<hash>` (or the scrypt fallback `$scrypt$ln=17,r=8,p=1$…`) computed with a keyring-derived pepper (`pepper_version` = the KEK version, HKDF purpose `staff_password`); re-hashed after a successful sign-in when the parameters or the KEK version are old; written only by API-215, API-223, API-225; no plain password, no grant to `msq_app`, `msq_staff` or the Data API; the row of a removed staff member is deleted with the factor and codes (P) | RULE-137, RULE-097, RULE-094; ADR-042 §2 |
| `staff_totp_factor` (new, rev 3d) | `platform` | `staff_id` FK; the secret (160 bits, new for every enrolment) sealed with the envelope encryption of ADR-014 (`ciphertext`, `iv`, `wrapped_dek`, `kek_version`; associated data `staff_totp:<staff_id>:<id>`); at most one verified and one unverified row per staff member (partial unique indexes); an unverified row is deleted after 10 minutes or at the next start; `last_used_step` advanced only by `update … where last_used_step is null or last_used_step < $step` (a code is used once); API-218, a replacement (API-217) and the runbook delete the old rows | RULE-134, RULE-137; ADR-042 §3 |
| `staff_backup_code` (new, rev 3d; the reserved name of rev 3b, now built) | `platform` | Same rules as `identity.mfa_backup_code` (10 rows per set, one `set_id`, conditional single use, set replaced in one transaction with the `staff` row locked), keyed by `staff_id` FK, HMAC-SHA-256 with its **own** keyring purpose label `staff_backup_code` (a customer code can never match); deleted by API-218, the runbook and an app replacement; never touched by the customer host | RULE-136, RULE-137; ADR-042 §3 |
| `staff_lockout` (new, rev 3d) | `platform` | Keyed by a keyed hash of the normalised e-mail (also for e-mails that are not staff, so the lock reveals nothing); RULE-066 numbers (5 failures in 15 minutes → locked 15 minutes); counts wrong passwords and codes on API-198, API-199, API-201, API-225; separate from the customer `ops.auth_lockout`; rows older than 24 hours are deleted by the cleanup job | RULE-066, RULE-137; ADR-042 §4 |
| `staff_password_reset` (new, rev 3d) | `platform` | One open row per staff member (a new request supersedes it); `code_hash` (keyring HMAC, as `ops.auth_email_code`), 15 minutes, 5 wrong attempts end it; consumed by a conditional update at API-225; only for an active staff member with an enrolled app | RULE-137, RULE-090; ADR-042 §5 |
| `staff_invitation` (new, rev 3b) | `platform` | Unique `token_hash` (SHA-256 of a 256-bit token); `purpose in ('invitation','reenrol')`; `expires_at = created_at + 24 hours` (P); single use (`used_at` set by a conditional update); a new link for the same e-mail or login sets `superseded_at` on the open one (partial unique `(email_norm) where used_at is null and superseded_at is null`); `role` and `permissions` follow the `staff` checks (never `platform_owner`); holds the keyed hash of the new password and the e-mailed code state of the set-up attempt (15 minutes, P); written only by `msq_global` for the platform owner (API-181, API-218) and the set-up endpoints (API-214, API-215) | RULE-134; ADR-038 §3a |
| `staff.app_enrolled_at` (rev 3b) | `platform` | Set by API-217 when the authenticator app is confirmed; cleared by API-218; while null the staff identity gets no normal staff session; ~~for a login with an active staff row the customer host refuses to switch the app off~~ (revision 3d: withdrawn, the customer login is a separate identity) | RULE-134; ADR-038 §3a |
| `mfa_backup_code` (new, rev 3c) | `identity` | **Revision 3d: customer logins only**; staff codes are in `platform.staff_backup_code` (ADR-042 §3). ~~One table for every login that uses the authenticator app (customers and staff; the app belongs to the login, RULE-100, RULE-104).~~ `user_id` FK → `identity.login` on delete cascade; `code_hash` 64 hex, HMAC-SHA-256 with a key derived from the keyring (no new secret), unique per `user_id`; at most one `set_id` per login (rows are replaced only by one transaction that locks the `identity.login` row, deletes every row of the login and inserts 10 new rows with a new `set_id`; check trigger: an insert whose `set_id` differs from an existing row of the login is refused); `used_at` set once by `update … where used_at is null` (single use under concurrency); every row of the login is deleted in the transaction that sets `login.totp_enabled = false` (switch-off API-117, EC-119 repair) and when a new set is made (API-119, API-220). Read and written only by `msq_global` in the auth module; no grant to `msq_app`, `msq_staff` or the Data API; never in `staff_view`. Used rows stay until the next set or deletion (P); the plain codes are never stored | RULE-136, RULE-094; ADR-004 (rev 3c), ADR-038 §3a |
| `staff_audit` | `platform` | Append-only: no `update` / `delete` grant to app roles; trigger refuses every update, and every delete except of rows older than 2 years (P) through the one `security definer` retention function (SEC-060) | RULE-117, NFR-035 |
| `knowledge_grant` | `platform` | `staff_id` (revision 3d; was `user_id`); `id` = the audit entry id; `staff_session_id` FK (the grant works only in that session, SEC-077 a); 15 minutes (P) | RULE-130; ADR-028 |
| `plan` (new) | `platform` | `code` unique, made by the system (CR-030, RULE-163); check ranges of ADR-040 §1 (`enabled_agent_limit` 1..100, `invitations_per_day` 0..50, `platform_search_monthly_limit` 0..100,000, `seat_limit = 1` for individual plans); `trial_days` required iff `kind = 'trial'`; partial unique `(account_type) where kind = 'trial' and is_default_trial and archived_at is null`; written only by `msq_global` for the platform owner (API-205, API-206) | RULE-124, RULE-132; ADR-040 |
| `error_log`, `error_reference`, `error_alert_setting` | `platform` | Unique group key; unique `reference`; 90 days (P) | RULE-125; ADR-033 |
| `catalogue_agent`, `catalogue_agent_version`, `catalogue_alias`, `catalogue_agent_account` | `platform` | Names and aliases unique across the catalogue; versions append-only; `state` check; one `published` version is current; a version moves `draft → pending_approval → published | rejected` only through API-190, API-212, API-213 (published / rejected only by the platform owner); instructions ≤ 8,000 | RULE-114; ADR-029 |
| `plan.all_agents`, `plan_agent` (new, CR-023) | `platform` | `all_agents` boolean (existing plans `true`, new plans `false`); `plan_agent` primary key `(plan_id, catalogue_agent_id)`, unique `(plan_id, position)` deferrable; no restricted agent and no Coordinator (trigger); an offered or default trial plan needs `all_agents` or one row (deferred check); no rows for member plans | RULE-145; ADR-044 §1 |
| `catalogue_knowledge` (new, CR-023) | `platform` | `catalogue_agent_id`, `kind` `file` / `text`, `title` ≤ 200, `storage_key`, `mime_type`, `size_bytes` ≤ 25 MB, `sha256`, `status` `uploading` / `processing` / `ready` / `refused` / `withdrawn`, `refused_reason`, `rights_confirmed_at` not null, `added_by`, `withdrawn_at`, `withdrawn_by`, `withdraw_reason`; unique `(catalogue_agent_id, sha256)` where not refused or withdrawn; no grant to `msq_app`, `msq_system`, `msq_global` | RULE-147; ADR-044 §3 |
| `catalogue_knowledge_chunk` (new, CR-023) | `platform` | `knowledge_id` (cascade), `position`, `content` ≤ 1,500, `tsv` generated (simple, Arabic, English) with a GIN index; no grant to customer roles | RULE-147; ADR-044 §3 |
| `catalogue_version_knowledge` (new, CR-023) | `platform` | Primary key `(catalogue_agent_id, version, knowledge_id)`; changes only while the version is a draft, except by withdrawing (trigger); at most 100 items and 200 MB a version | RULE-147; ADR-044 §3 |
| `ai_connection` (new, CR-022) | `platform` | The platform's own AI connections: `role` `primary` or `backup` (unique), `provider` (same list as `public.ai_connection`), `label` ≤ 60, `key_last4`, `status` `active` / `invalid` / `out_of_credit`, `base_url` https only, `tested_at`, sealed key (`ciphertext`, `iv`, `wrapped_dek`, `kek_version`; associated data `platform_ai:<id>`), `updated_by_staff_id`; no grant to `msq_app`, `msq_system`, `msq_global`; `msq_staff` only through definer functions | RULE-142, RULE-113; ADR-043 §3 |
| `agent_test_usage` (new, CR-022) | `platform` | `staff_id`, `catalogue_agent_id`, `version`, `model_id`, `tokens_in`, `tokens_out`, `cost_micros_usd`, `created_at`; numbers only, no text; the row is reserved before the call under the day's lock (200 a day, P); kept 13 months (P) | RULE-143; ADR-043 §4 |
| `catalogue_agent_version.skills` (CR-032) | `platform` | `jsonb`, at most 6, checked by `platform.skills_valid`; fixed with the version. Customers read them through `app.agent_skills()` (without the method); the engine reads one method through `app.agent_skill_method` | RULE-164; ADR-046 §1 |
| `catalogue_language_check` (new, CR-032) | `platform` | One row for a version: revision, staff member, date, passed in Arabic and in English; no text | RULE-166; ADR-046 §3 |
| **Not built (deferred)** | `identity` | `login_method`, `membership_index`, `account_directory`, `invitation_index`, `region_handoff`, OAuth provider state rows | ADR-037, ADR-039 |

#### 2.12.3 RLS for the tenant role `msq_app` (ADR-022 §4)

| Table group | `using` / `with check` |
|---|---|
| Account level (settings, account AI connections, agents, account knowledge, invitations) | `account_id = (select app.current_account())`; writes to admin tables add `(select app.current_member_role()) in ('owner','admin')`; `invitation` is also **read** by owner and admins only (SEC-059); `agent.web_search_mode` is in the owner / admin column grant only |
| `account`, `account_limit`, `account_subscription`, `account_search_usage`, `account_addon` (SEC-058) | `account`: `id = (select app.current_account())`; `msq_app` has only the column grant `update (name, member_keys_allowed)`; the other four: `select` for the active account (subscription and usage pages), **no write grant**; changes only through `security definer` functions |
| `app_user` (SEC-059) | `id = (select app.current_user_id())` or an active `membership` of that person in `(select app.current_account())` (read); update only the own row (`display_name`) |
| Private to a member (list in §2.12.1) | `account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id())` |
| Knowledge with scopes (`kb_item`, knowledge `document`) | `account_id = (select app.current_account())` and (`share_scope = 'account'` or `owner_user_id = (select app.current_user_id())` or (`share_scope = 'members'` and (role in owner/admin or a row in `kb_item_member` / `document_member` for the user))) |
| `membership` | Members read the rows of the active account (names in member lists for owner and admins only, through the route); writes only through definer functions |
| `secure.secret` | `select` for `msq_app`: same account and, for a member's own key, `owner_user_id = (select app.current_user_id())` |
| All content tables | Restrictive `<table>_account_writable` for insert, update, delete: `app.account_writable(account_id)` = state `active` **and** status `active` **and** a live subscription (ADR-040); exemptions in ADR-022 §4 |
| `ops.job`, `ops.idempotency_key`, `ops.rate_limit_bucket`, `ops.user_session` | Explicit `msq_app` policies for its own account or session; `ops.job` insert only `with check (account_id = (select app.current_account()) and user_id = (select app.current_user_id()))`, no `update` or `delete` (SEC-057); the session is found by `app.user_session_by_token()` (SEC-070); other `ops` tables: no grant |
| `identity.*`, `platform.*` | No grant to `msq_app`; the account menu uses `app.my_accounts()`, limits use `app.account_entitlements()`, the catalogue is read through read-only views |
| `staff_view.*` | No grant to `msq_app`; only `msq_staff` |
| `staff_view.platform_totals`, `staff_view.ai_connection_totals` (CR-022) | Definer functions, execute only for `msq_staff`; check the staff permissions again; return counts and names of catalogue agents open to every account, no account id and no content |
| `app.agent_allowed`, `app.fit_agents_to_plan`, `app.search_agent_expertise` (CR-023) | Definer functions. `msq_app` executes the first and the third, both only for the account of the session; the second is called only by the functions that change a subscription. The search returns text parts of the current published version, no title, file name or id |

`app.current_account()` returns the account only for an **active member** of an account in an allowed state (ADR-022 §3), so every
policy above also enforces "removed member refused at the next request" and "deactivated account cannot be opened".

#### 2.12.4 Migration plan (per slice, ADR-036)

| Slice | Migration (name to be set in the slice) | Data change for account 1 |
|---|---|---|
| C1 | `wave_c_roles_and_context` (M1) | Roles created (passwords set by the owner in the dashboard); `app.current_account()` replaced; `msq_app` policies added |
| C1 | `wave_c_account_model` (M2) | Account 1: `individual`, `eu`, `active`; owner membership; `platform.plan` day-1 rows; account 1 on the "Internal" plan without end (P) |
| C1 | `wave_c_private_items` (M3) | `owner_user_id` backfilled with the owner; composite FKs after the backfill; knowledge `share_scope = 'account'` |
| C1 | `wave_c_identity` (M4) | `identity.login` from `auth.users` and `app_user` (no method or index rows) |
| C2 | `wave_c_signup_invitations` | None (new tables: `signup_pending`, `invitation`, `ownership_transfer`; `user_session.active_account_id`) |
| C3 | `wave_c_platform_staff` (M5) | Platform owner row (guarded); `staff_session`; `staff_view` schema; `staff_audit`; `error_event`, `error_log`; `account_subscription`, `account_limit` overrides, add-ons (`account_addon`); `staff_invitation`, `staff.app_enrolled_at`, `staff_session.enrolment_only` (rev 3b); `identity.mfa_backup_code` (rev 3c; no rows: logins that already have the app make their first set from the security page, P); rev 3d: `platform.staff` keyed by its own `id` with `email_norm`, `staff_credential`, `staff_totp_factor`, `staff_backup_code`, `staff_lockout`, `staff_password_reset`; the platform owner's staff row has no credential until his `reenrol` link is used (ADR-036 amendment) |
| C4 | `wave_c_ai_keys` | `ai_connection.owner_user_id` null (account key) for existing connections |
| C5 | `wave_c_catalogue` (M6) | Built-in agents become catalogue agents from account 1's current texts (published, P); custom agents become restricted catalogue agents allowed for account 1; `agent.web_search_mode = 'auto'`; `account_search_usage` **CR-023:** the same release adds the plan lists and the expertise tables; existing plans start with "all agents" | **CR-022:** built now, with the portal's Agents page; the same release adds `wave_c_platform_ai` (`platform.ai_connection`, `platform.agent_test_usage`) and the totals functions; no customer data changes for these
| C6 | `wave_c_knowledge_scopes` | `kb_item_member`, `document_member`; per-scope unique names (conflicts listed, not guessed) |
| C7 | `wave_c_account_states` (M7) | None (account 1 is already active with a plan) |

Every migration **stops and lists conflicts** instead of guessing. The two-account harness (NFR-032) runs in CI from slice C1.

## 3. Constraints that enforce business rules

| Rule | Enforcement in the database (plus domain-layer checks) |
|---|---|
| RULE-006 unique names and aliases | `agent_alias(account_id, alias_norm)` **unique**; `alias_norm = lower(unaccent(normalize(alias, NFKC)))` with Arabic letter normalisation (أ/إ/آ→ا, ة→ه, ى→ي, remove tatweel and diacritics) done by an immutable SQL function; English and Arabic names are inserted as `kind = name_en/name_ar` rows so one index covers all |
| RULE-067 ≤ 20 enabled agents; built-ins not deletable; Coordinator always enabled | Deferred constraint trigger counting `enabled` agents per account; `check (not is_coordinator or enabled)`; partial unique index `agent(account_id) where is_coordinator`; `before delete` trigger rejecting `is_builtin` |
| RULE-047 instructions ≤ 8,000 chars, every save versioned | `check (char_length(text) <= 8000)`; `unique (agent_id, version_no)`; no UPDATE grant on versions (append-only) |
| RULE-009 message 1–20,000 chars | `check (author_type <> 'owner' or char_length(content) between 1 and 20000)` (mention-only check in domain layer) |
| RULE-004 ≤ 3 rounds | `check (round between 1 and 3)`; `chat_turn.current_round between 1 and 3` |
| RULE-008 / RULE-064 Trash 30 days | `purge_at = trashed_at + interval '30 days'` set by trigger; nightly purge job; `kb_item.source_thread_id` is `on delete set null` so accepted KB items survive thread deletion (EC-035) |
| RULE-011 file limits, dedupe | `check (size_bytes between 1 and 26214400)`; `check (mime_type in (...))`; `unique (account_id, sha256)` |
| RULE-017 KB scope | `check (scope in ('shared','agents'))`; trigger: a **live** item with `scope = 'agents'` requires ≥ 1 `kb_item_agent` row at commit (deferred); a trashed item may keep `agents` with no agent left (agent deleted, DEV-20) and a trigger sets it `shared` when it leaves the Trash; retrieval SQL filters `scope = 'shared' or exists (kb_item_agent where agent_id = $agent)`; proposals with scope `agents` need ≥ 1 `agent_ids` |
| RULE-019 stale | `stale` is computed at query time (`valid_until < local_today`), never stored, so it is always correct |
| RULE-020 nothing stored until owner chooses | Duplicate/conflict checks run before insert; flagged items go to `proposal` (`flag in ('duplicate','conflict')`), not `kb_item`. CR-009: a section whose `content_hash` matches a live item with the same `source_document_id` (or the replaced file's id) is skipped (DEV-103) |
| RULE-074 / RULE-075 chat attachments (CR-009) | `check ((purpose = 'context') = (thread_id is not null))`; thread cascade; trigger refuses trashing/restoring an attachment alone (§2.6) |
| RULE-076 agent access per knowledge file (CR-009) | `document.access_scope` + `document_agent`; trigger copies the file's access to items with `source_document_id` and refuses item-level changes (§2.6) |
| RULE-077 unique knowledge-file names (CR-009) | App check under a per-account advisory lock; no database index (§2.6) |
| RULE-078 in-chat question (CR-009) | `proposal` with `origin = 'chat'`; first decision wins with the same `status = 'pending'` update as RULE-025; expiry as RULE-024 |
| RULE-016 agents never write KB | A `before insert` trigger on `kb_item` refuses any insert unless the transaction set `msq.kb_owner_action = on` (transaction-local), which only the `kb` module's owner-action path does (CR-005, DEV-35: one code path instead of security-definer functions; same guarantee whatever the caller). Agents have no tool that writes: chat knowledge reaches the KB through corrections, uploads and the daily report as `proposal` rows (DEV-37) |
| RULE-024 proposals expire after 7 days | `expires_at = created_at + 7 days`; hourly job sets `status = 'expired'` where pending and past |
| RULE-025 first decision wins | Decision = `update proposal set status=… where id=$1 and status='pending' returning *`; 0 rows → `PROPOSAL_ALREADY_DECIDED` |
| RULE-021 one scheduled report per local day | `unique (account_id, report_date) where kind = 'scheduled'` |
| RULE-022 ≤ 10 proposals per report | `check` via trigger on `proposal` insert with `daily_report_id` (count ≤ 10) |
| RULE-026 ≤ 20 active tasks; schedule shape | Deferred trigger counting `status='active'`; `check (month_day between 1 and 28)`; `check (frequency <> 'weekly' or cardinality(weekdays) >= 1)`; `check (frequency <> 'monthly' or month_day is not null)` |
| RULE-026 at most once per day per task | `task_run unique (scheduled_task_id, local_date)` |
| RULE-029 only new items | `reported_item primary key (scheduled_task_id, item_key)`; both normalised URL and normalised title are inserted as keys; insert … on conflict do nothing tells which items are new |
| RULE-030 future reminders; notice offsets | Domain check against `now()` (a DB check cannot use `now()` reliably); `check (advance_notices <@ array[15,60,1440])` |
| RULE-031 re-send at most once | `resent bool`; re-send job only `where not resent` |
| RULE-033 consent before recording | `meeting.consent_confirmed_at timestamptz not null` |
| RULE-071 uploaded meeting audio ≤ 300 MB and ≤ 3 h (CR-003) | API-083 checks size (`file.sizeBytes ≤ 314572800`); the split job re-checks duration and sets `meeting.status = failed` with `MEETING_LIMIT_REACHED` if over 3 h (EC-061) |
| RULE-073 image text only with a vision-capable model (CR-003) | `document.no_text_reason = model_cannot_read_images` when the chat model cannot read images; retrieval excludes `no_text` documents, so agents cannot claim to have read them (EC-062) |
| RULE-072 retention (CR-003) | Nightly job deletes `activity_log` older than 365 days, decided `proposal` rows 90 days after `decided_at` (the foreign key points from `proposal.resulting_kb_item_id` to `kb_item`, so deleting the proposal leaves the KB item unchanged, EC-063), and `notification` + `notification_delivery` 90 days after creation |
| RULE-034 ≤ 3 h | `check (duration_seconds <= 10800)`; `meeting_chunk check (seq between 0 and 35)`, `unique (meeting_id, seq)` |
| RULE-036 audio deletion | `audio_delete_after = transcribed_at + 30 days` unless `keep_audio`; daily purge job deletes chunk objects and sets keys null |
| RULE-037 task defaults | `priority default 'medium'`, `status default 'todo'`, checks on allowed values; `overdue` computed at query time |
| RULE-038 in-app always on | `check (channel <> 'in_app' or enabled)` on `notification_preference`; deliveries always include in-app (the `notification` row itself) |
| RULE-042 link codes 10 min, single use | `code_hash unique`; claim = `update link_code set used_at=now() where code_hash=$1 and used_at is null and expires_at > now()`; generic reply throttled by `unlinked_contact.last_generic_reply_at` (24 h) |
| RULE-044 retries | `notification_delivery.attempts <= 4` (1 + 3 retries); `unique (notification_id, channel)` |
| RULE-050 secrets | `secure.secret` holds only ciphertext; no SELECT grant for `authenticated`/`anon`; `ai_connection.key_last4 char(4)` |
| RULE-051 test before save | `ai_connection` insert only through the `ai` module after a passing test (`tested_at not null` check) |
| RULE-054 alerts once per threshold | `budget_alert primary key (account_id, usage_month, threshold)` |
| RULE-062 delete everything | One transaction sets `account.status = 'deleting'` (no job of the account is claimed while deleting) and deletes every row of the account in a fixed order (content, secrets, channel links, jobs, notifications, history), signs out the other sessions, re-creates a new owner's defaults and writes `deletion_request` and one `delete_everything` activity entry; the `privacy.delete_everything` job deletes the stored objects and sets the account `active` again (CR-005, DEV-89). **CR-017 (RULE-093):** only the tables of the ticked categories are emptied (§2.10), in the same fixed order; **no session is signed out**; sign-in tables (`app_user` except `display_name` under Preferences, `user_session`, `auth_*`, `reauth_grant`) are never touched; `deletion_request.categories` records the choice |
| RULE-062, EC-036: a job still running during the deletion leaves nothing behind (phase 07, SEC-002 / TD-050 / DEF-007; CR-007) | (1) Before the purge, the same transaction locks every `ops.job` row of the account (`select … for update`) and takes the latest `locked_until` of the jobs that are `running` (other than `privacy.delete_everything`). The `privacy.delete_everything` job is queued with `run_at` = that time, so storage is swept only after every such job has stopped: a run never outlives its 6-minute lock (functions stop at 300 s). The account therefore stays `deleting` for **up to about 6 minutes** when a job was running (new background work of the account waits), and is `active` again as soon as the sweep finishes. (2) Trigger function `app.reject_write_while_deleting()`: `before insert` on `notification`, `ai_usage`, `budget_alert`, `daily_report`, `proposal` and `ops.web_search_usage` raises `ACCOUNT_DELETING` (SQLSTATE `P0001`) while the row's account has `status = 'deleting'`. These are the tables a running job could still write that hang on the account alone; rows whose parent was purged are already refused by the composite foreign keys. The deletion itself writes nothing to these tables |
| NFR-004, RULE-065 second factor enforced in the database (phase 07, SEC-001; CR-007) | Restrictive RLS policy `<table>_require_aal2` on every `public` table with RLS, for all commands to `authenticated`: `(select auth.jwt() ->> 'aal') = 'aal2'` in `using` and `with check`. AND-ed with the owner policy, so a password-only (AAL1) Supabase token reads and writes nothing even if the Data API is exposed; AAL2 behaviour unchanged. The server (database owner) and the Realtime role `msq_realtime` are not affected. A table added by a later migration needs the same policy |
| RULE-063 export expiry | `export_job.expires_at = ready_at + 7 days` (trigger); one export queued or building per account (partial unique index); the nightly job deletes expired export files. Download links are presigned for 15 minutes, never beyond `expires_at` (CR-007; not stored, TD-060) |
| RULE-065/066 sessions and lockout | `user_session.last_activity_at` (idle check), `login_attempt` index on `(email_hash, created_at)` for the 15-minute window. Maximum session length: a session whose `user_session.created_at` is 12 hours old or more is refused and revoked (CR-007, owner decision D-1; checked in the domain layer, no new column; TD-057) |
| RULE-018 retention | Nightly job: notify 7 days before purge (`thread.last_message_at + retention_days - 7`), purge non-pinned threads after `retention_days` |
| RULE-004 / EC-007 one turn at a time per thread (CR-005) | Partial unique index `chat_turn (thread_id) where status in ('running','stopping')` |
| RULE-042 one active Telegram link (CR-005) | Partial unique indexes `channel_link (account_id, owner_user_id, channel)` (CR-026, DEF-042) and `(channel, external_user_id)` where `status = 'active'` |
| Alerts once (CR-005, DEV-49) | Partial unique index `notification (account_id, dedupe_key)` |
| Task owner (CR-005, DEV-88) | `task.assignee` null or 1–200 characters |
| RULE-080 ≤ 10 pinned conversations (CR-012) | `thread_pinned_at_matches` check; deferred constraint trigger `thread_pinned_limit` (§2.8) |
| RULE-081 display name (CR-012) | `app_user.display_name` length, trim and no-control-character check (§2.8) |
| Agent colour (CR-012) | `agent.colour` in the 8 palette keys or `null` (§2.8) |
| Price table (CR-005, DEV-91) | Unique `ops.model_price (account_id, coalesce(connection_id, nil uuid), model_id)`; prices ≥ 0 |
| Speech usage (CR-005, DEV-92) | `ai_usage.audio_seconds >= 0`; `usage_month` is the first day of a month |
| RULE-100 one individual account per login (CR-020) | Partial unique `membership (user_id) where account_type = 'individual' and state = 'active'` (§2.12.1; the global index is deferred with ADR-024) |
| RULE-102 region never changes (CR-020) | Trigger on `account` refuses any update of `region`; `check (region in ('eu'))` in Wave C (ADR-037) |
| RULE-106 individual account has one member (CR-020) | Trigger: an `individual` account has one `membership` row, role `owner` |
| RULE-110 exactly one owner (CR-020) | Partial unique `membership (account_id) where role = 'owner' and state = 'active'` + deferred trigger "every live account has one active owner" |
| RULE-108 invitations (CR-020) | Partial unique open invitation per `(account_id, email_norm)`; `expires_at = created_at + 3 days`; single use by conditional update |
| RULE-124 seats and limits (CR-020) | Seat check under `pg_advisory_xact_lock`; RULE-026 / RULE-067 triggers read the effective limit (`account_limit` override or plan value, `app.account_entitlements()`) |
| RULE-132 no action without a live subscription (CR-020 rev 3) | `app.account_writable()` requires a live `account_subscription`; partial unique current subscription per account |
| RULE-131 platform-search cap (CR-020 rev 3) | `app.reserve_platform_search()` locks the usage row and refuses above the plan limit plus live search add-ons; counters ≥ 0 |
| RULE-135 add-ons (CR-020 rev 3b) | `account_addon` checks (kind, quantity, remaining, price); `expires_at` from the live subscription's period; `app.account_entitlements()` adds live task add-ons to `active_task_limit`, read by the RULE-026 trigger |
| RULE-134 staff authenticator app (CR-020 rev 3b) | `platform.staff_session_by_token()` returns a normal session only when `staff.app_enrolled_at is not null`; `staff_invitation` single use by conditional update; set-up token stored as SHA-256 |
| RULE-137 separate staff identities (CR-020 rev 3d) | No foreign key or join between `platform.staff*` and `identity.login` / `auth.users`; `staff.email_norm` unique among staff only; `staff_totp_factor.last_used_step` advanced by a conditional update (each code once); one verified factor per staff member; staff and customer backup codes in different tables with different HMAC purpose labels |
| RULE-114 catalogue drafts (CR-020 rev 3) | `catalogue_agent_version.state` check; published / rejected set only by the platform-owner endpoints |
| RULE-118 isolation (CR-020) | `msq_app` policies with `app.current_account()` (active member, allowed state) on every account table; composite FKs `(parent_id, account_id[, owner_user_id])` |
| RULE-119 read-only state (CR-020) | Restrictive `<table>_account_writable` policies |
| RULE-115 one platform owner (CR-020) | Partial unique `platform.staff (role) where role = 'platform_owner'` + guard setting `msq.platform_owner_change` |
| RULE-117 audit cannot be changed (CR-020) | Trigger on `platform.staff_audit` refuses update and delete except the guarded 2-year retention step |
| RULE-130 no knowledge permission (CR-020) | Check: `platform.staff.permissions` ⊆ closed list without a knowledge value; `staff_view.knowledge_read` checks the grant, its staff session and `staff_view.platform_owner` |
| RULE-126 unique names per scope (CR-020) | Unique knowledge names per `(account_id, share_scope, owner_user_id)` for private items and per account for shared items (EC-224) |

## 4. Indexes

| Table | Index | Purpose |
|---|---|---|
| `thread` | `(account_id, status, last_message_at desc) where trashed_at is null`; GIN `title_tsv` | Thread list, search (FR-005) |
| `message` | `(thread_id, created_at desc)`; GIN `tsv` (generated from `content`, `simple` + `arabic` + `english`) | Paging, search (FR-005) |
| `kb_item` | GIN `tsv`; GIN `title gin_trgm_ops`; `(account_id, content_hash)`; HNSW `embedding vector_cosine_ops` (only when semantic search on; later migration, §2.4); `(account_id, valid_until)` | Retrieval, duplicate check, stale list |
| `kb_item_agent` | `(agent_id, kb_item_id)` | Scope filter |
| `document` | `unique (account_id, sha256)` (CR-009: replaced by unique `(account_id, sha256) where purpose = 'knowledge'` and unique `(account_id, thread_id, sha256) where purpose = 'context'`; index `(thread_id)`) | Dedupe per kind |
| `kb_item` (CR-009) | `(source_document_id)` | Items of a file, access change, replace |
| `document_agent` (CR-009) | `(agent_id, document_id)` | Access filter |
| `document_chunk` | `(document_id, chunk_no)`; GIN `tsv`; HNSW `embedding` (optional; later migration, §2.4) | Document retrieval |
| `proposal` | `(account_id, status, expires_at)`; `(daily_report_id, number)` | Inbox, expiry, "accept 2" commands |
| `job` | `(status, run_at) where status = 'queued'`; `unique (dedupe_key) where dedupe_key is not null` | Tick claim |
| `reminder` | `(account_id, status, due_at)` | Agenda, scheduling |
| `task` | `(account_id, status, due_at) where trashed_at is null` | Agenda, overdue |
| `notification` | `(account_id, created_at desc)`; `(account_id) where read_at is null` | Centre, unread count |
| `notification_delivery` | `(status, next_attempt_at)` | Retries |
| `channel_link` | `unique (channel, external_user_id) where status = 'active'` | Inbound lookup (v2: one bot, many accounts) |
| `ai_usage` | `(account_id, usage_month, agent_id)` | Dashboard, budget |
| `activity_log` | `(account_id, created_at desc)` | Log view |
| `agent_alias` | `unique (account_id, alias_norm)` | Mention matching. Suggestions (RULE-005) are ranked in the app over the database-normalised names (edit distance plus a prefix bonus; ≤ 20 agents × ≤ 12 names), not by a trigram index (CR-005, DEV-31) |
| `kb_item` (CR-005) | GIN `body gin_trgm_ops` | Duplicate check, substring search |
| `task`, `note` (CR-005) | List, purge and trigram indexes | Lists, search, Trash purge |
| `chat_turn` (CR-005) | Unique `(thread_id) where status in ('running','stopping')` | One running turn per thread |
| `notification` (CR-005) | Unique `(account_id, dedupe_key) where dedupe_key is not null` | One alert per event |
| `ai_usage` (CR-005) | Index by time | Usage per day |
| `thread` (CR-012) | `(account_id, pinned_at desc) where pinned and trashed_at is null` | Pinned conversations first, pin limit (RULE-080) |
| `export_job` (CR-005) | Unique `(account_id) where status in ('queued','building')`; list index | One export at a time |
| `membership` (CR-020) | `(user_id, state)`; partial unique owner | Account menu in the region; one owner |
| Private tables (CR-020) | `(account_id, owner_user_id, …)` leading columns on the existing list indexes | RLS policy by column comparison |
| `ops.job` (CR-020) | `(status, priority, run_at)` and `(account_id, status)` | Fair claim (ADR-034) |
| `platform.staff_session` (CR-020 rev 3) | Unique `token_hash`; `(staff_id) where revoked_at is null` (rev 3d) | Staff session lookup, revocation |
| `account_subscription` (CR-020 rev 3) | Partial unique current per account; `(status, ends_at)` | Guard, trial reminders |
| `ops.error_event` (CR-020) | `(shipped_at) where shipped_at is null` | Grouping every 15 s |
| `account` (CR-020 rev 3) | trigram on `name` | Admin search (`staff_view.account_summary`) |
| `platform.staff_audit` (CR-020) | `(at desc)`, `(account_id, at desc)`, `(actor_staff_id, at desc)` (rev 3d) | Audit filters |
| `platform.staff` (CR-020 rev 3d) | Unique `email_norm`; partial unique `(staff_id) where verified_at is not null` and `(staff_id) where verified_at is null` on `staff_totp_factor`; unique `(staff_id, code_hash)` on `staff_backup_code` | Staff sign-in lookup, one factor, single-use codes |
| `platform.error_log` (CR-020) | `(last_at desc)`, `(account_id, last_at desc)`, `(error_code, last_at desc)`, `(region, last_at desc)`; unique `error_reference.reference` | Logs page within 3 s (NFR-034) |
| `message` (CR-022) | Partial `(created_at) where author_type = 'agent'` | Dashboard answer counts (ADR-043 §2) |

## 5. Data retention and deletion

| Data | Kept | Deleted by | Rule |
|---|---|---|---|
| Threads, messages, citations | 365 days after last message (owner: 30–730); pinned kept | Nightly retention job; 7-day notice | RULE-018 |
| Trashed threads/items | 30 days in Trash | Nightly purge job | RULE-008, RULE-064 |
| KB items | Until the owner deletes them | Owner (Trash 30 days) | RULE-016 |
| Proposals | Pending ≤ 7 days; decided proposals kept 90 days for audit, then removed | Hourly/nightly jobs | RULE-024, RULE-072 (CR-003), EC-063: the KB item stays |
| Documents (file + extracted text) | Until deleted by the owner; text follows the file | Owner (Trash 30 days) | RULE-064 |
| Knowledge files (CR-009) | Until deleted by the owner; after 30 days in the Trash the row, text and object are deleted; the KB items taken from it stay (`source_document_id` set null) | Nightly purge job | RULE-064, EC-073 |
| Chat attachments (CR-009) | As long as their conversation; trashed and restored with it; deleted (row, text, object) when the conversation is purged (Trash, retention or "Delete everything") | Nightly purge / retention job | RULE-075, EC-066 |
| In-chat questions (CR-009) | As proposals: pending ≤ 7 days, decided kept 90 days | Hourly/nightly jobs | RULE-078, RULE-024, RULE-072 |
| Recording of a meeting: sound and video (CR-037) | 30 days after transcription unless "Keep the recording" | Daily purge job | RULE-036 |
| Transcripts, summaries, MoM | Until the user deletes them (owner, 2026-12-31) | User (Trash 30 days) | RULE-036, RULE-180 |
| Daily reports | Until the person deletes them, then 30 days in the Trash (CR-044; the retention job never deleted them, TD-086) | Trash job | RULE-195, RULE-064 |
| Notifications + deliveries | 90 days | Nightly job | RULE-072 (CR-003) |
| Activity log | 365 days | Nightly job | FR-067, RULE-072 (CR-003) |
| Owner's display name (CR-012) | Until the owner clears it | Owner; "Delete everything" sets it to null | RULE-081 |
| `ai_usage` | 24 months (counts only) | Nightly job | FR-052 |
| Telegram queue and confirmations (`ops.channel_inbound`, `ops.channel_action`), old link codes and update ids | Until processed / 1 hour / short-lived | Nightly job (CR-005, DEV-79) | RULE-042 |
| Model-list cache, challenges, OAuth states, re-auth grants, idle sessions | Until expired | Nightly job (CR-005) | — |
| E-mailed sign-in, confirmation and reset codes (`ops.auth_email_code`, CR-017) | Until 24 hours after expiry (hash only) | Nightly job; at once with their session or challenge (cascade). Not removed by "Delete everything" (sign-in data, RULE-093) | RULE-090, RULE-094 |
| Sealed copy of a new password while a save is pending (`ops.auth_challenge.pending_password`, CR-018) | Only while `save_state = 'pending'`, at most 24 hours (P) | Set to null in the transaction that writes the result, when the attempt ends, and at the deadline by the job `auth.password_save_check` | RULE-099, NFR-026 |
| Jobs, idempotency keys, rate buckets, login attempts | 30 days / 24 h / 1 h / 30 days | Nightly job | — |
| Exports | 7 days | Nightly job deletes expired export files | RULE-063 |
| Backups | 30 days rolling | R2 lifecycle (destination without R2 open until phase 09, CR-008) | RULE-062, NFR-014 |
| Staff audit log (CR-020) | 2 years (P) | Guarded retention step (`msq.audit_retention`) | RULE-117, NFR-035 |
| Logs page groups and references (CR-020) | 90 days (P); regional `ops.error_event` 7 days after shipping | Nightly job | RULE-125 |
| Sign-up pending rows (CR-020) | 24 hours | `signup.cleanup` (removes the unusable Supabase user too) | RULE-101 |
| Invitations (CR-020) | Open 3 days; closed rows kept 90 days (P) for the inviter's list, then deleted | `invitation.expire`, nightly job | RULE-108 |
| Ownership offers (CR-020) | 7 days open; closed rows 90 days (P) | `ownership.expire` | RULE-110 |
| Staff sessions (CR-020 rev 3) | 2 hours valid; rows deleted after 30 days | Nightly job | ADR-038 |
| Search usage counters (CR-020 rev 3) | 24 months (P); add-ons kept 24 months after they expired at the end of their plan period (rev 3b, P) | Nightly job | ADR-041 |
| Staff set-up links (CR-020 rev 3b) | Valid 24 hours (P), single use; rows deleted 90 days after use, expiry or supersession (P) | Nightly job | ADR-038 §3a |
| Private items of a member who left or was removed (CR-020) | 30 days after `ended_at` | `member.private_purge` | RULE-109, EC-195 |
| Account in `deleting` (CR-020) | 30 days, then everything of the account; a tombstone row (id, region, type, dates, no name) stays | `account.purge_due` | RULE-121 |
| Login in `deleting` (CR-020) | 30 days, then the login and the Supabase user | Nightly job | RULE-122 |
| Knowledge-access grants (CR-020) | 15 minutes valid; rows kept with the audit entry | — | RULE-130 |
| Everything on "Delete everything" | Rows deleted at once in the request's transaction; stored objects deleted by the `privacy.delete_everything` job within minutes, at the earliest when every job that was running has stopped (up to about 6 minutes, phase 07 SEC-002; CR-007); backups age out within 30 days (CR-005, DEV-89) | Request + job | RULE-062 |

## 6. PII and sensitivity classification

| Class | Meaning | Examples (tables/fields) | Controls |
|---|---|---|---|
| **S — Secret** | Credentials that grant access | `secure.secret` (AI keys, OpenRouter key), Telegram chat id ciphertext, PKCE verifiers, TOTP factors (in Supabase Auth), recovery code hashes (dropped by CR-017), e-mailed code hashes (`ops.auth_email_code`, CR-017) | Envelope encryption (AES-256-GCM, KEK outside DB); never logged/exported; `keyLast4` only |
| **C — Confidential content** | The owner's own content, possibly employer/client confidential and third-party personal data (PDPL) | `message.content`, `thread.title/running_summary`, documents and text, `kb_item`, `proposal.text`, transcripts, audio, `mom`, `note`, `task.title`, `task.assignee` (names of people), `reminder.text`, `daily_report.content`, `scheduled_task.topic`, `task_run.report`, queued Telegram text (`ops.channel_inbound`), export ZIP files | Encrypted at rest (provider), RLS, never in logs/analytics (NFR-008), sent only to the owner's chosen AI provider with the transfer notice (RULE-012), minimised context (RULE-070), exported on request, deleted per §5 |
| **P — Personal (owner identity)** | Identifies the owner | `app_user.email`, `app_user.display_name` (CR-012), Telegram `display_name`, `external_user_id`, IP **hashes** (salted SHA-256), user agent (truncated) | Minimal storage; IPs never stored raw; email used only for notifications |
| **O — Operational** | Counts and states without content | `ai_usage`, `job` (payload holds IDs only), `notification_delivery`, `task_run.error_code`, `activity_log.event` | May appear in logs/Sentry as IDs and codes |
| CR-020 additions | Wave C | **P:** `identity.login.email_norm`, `app_user.email`, `invitation.email_norm`, `membership` (who belongs where), `account.name` (organization names may identify a business), `login_activity` IP hashes; **S:** `identity.mfa_backup_code.code_hash` (rev 3c), `platform.staff_credential.password_hash`, `platform.staff_totp_factor` (sealed secret), `platform.staff_backup_code.code_hash`, `platform.staff_password_reset.code_hash` (rev 3d), `platform.staff.email_norm` (P, rev 3d), `invitation.token_hash`, `user_session.token_hash`, `staff_session.token_hash` (CR-020 rev 3); **O:** `account_subscription`, `account_search_usage`, `account_search_pack`, `platform.plan` (counts and settings, no content); **C:** knowledge read through `staff_view.knowledge_read` (platform owner only); **O:** `ops.error_event`, `platform.error_log`, `staff_audit` (ids, codes, reasons written by staff) | P and S never leave their plane except the e-mail copy needed in the region; C never reaches the global plane; marker tests (NFR-034) |

Meeting participants' voices and names appear in **C** data; consent is recorded per meeting (RULE-033).

## 7. Encryption at rest for keys

1. On save, the server creates a random 256-bit data key (DEK) and encrypts the secret with AES-256-GCM (random 96-bit IV).
2. The DEK is wrapped (AES-256-GCM) with the key-encryption key `APP_KEK` (environment secret, `kek_version` recorded).
3. `secure.secret` stores `ciphertext`, `iv`, `wrapped_dek`, `kek_version`. The database never sees the plaintext or the KEK.
4. Reveal happens in memory, per call, only inside the `ai` and `channels` modules; plaintext is never returned by any API.
5. Rotation: deploy a new KEK version, re-wrap all DEKs in a job, then remove the old version.
6. "Delete everything" deletes the `secret` rows; backups containing ciphertext become useless without the KEK and expire within 30 days.

## 8. Seed data

- One `account`, one `app_user` (owner, created by a CLI seed script; no sign-up), default `owner_settings` (Asia/Riyadh,
  21:00 report, 365-day retention, Telegram expert access **off** until the owner switches it on after reading the terms (RULE-043; owner decided experts are ON in v1)), default notification preferences (in-app on for all types). Minimum owner password: 8 characters (owner decision OQ-2, 2026-11-22).
- The 8 built-in agents (FR-001) with English/Arabic names, aliases, role texts, version-1 instructions and disclaimers for
  Legal, Finance and HR (RULE-058). CR-005 (DEV-19): no safety-baseline keys are stored; the protected baseline is computed in
  code from the `disclaimer` column and the built-in Finance slug, and every agent gets the untrusted-content and mention rules,
  so nothing the owner or an API can edit removes it (RULE-047).
- CR-005 (DEV-21): these rows are created with the owner by `npm run owner:create` (and, idempotently by slug, on the first agent
  listing of an account created earlier), not by `seed.sql`, which holds no owner data or secret. "Delete everything" re-creates
  the same defaults (DEV-89).

## 9. Open questions

| # | Question | Answer |
|---|---|---|
| DQ-1 | Activity log retention (not set in phase 03) | ✅ 365 days (RULE-072, CR-003, merged) |
| DQ-2 | Keep decided proposals for audit | ✅ 90 days (RULE-072, CR-003) |
| DQ-3 | Notification history retention | ✅ 90 days (RULE-072, CR-003) |
| DQ-4 | Backfill choices for CR-009 (stored-only files, access of existing files, duplicate names) | Answered 2026-12-04: CR-009 D-1 (a), D-2 Business Analyst only, D-3 (a) |
| DQ-5 | Organization name in the global directory (CR-020 Q-1) | **Closed (CR-020 rev 3):** no global directory in Wave C (EU only, ADR-037); the question returns with a second region |
| DQ-6 | Retention of closed invitations and ownership offers | Proposed 90 days (P, CR-020); owner may change |

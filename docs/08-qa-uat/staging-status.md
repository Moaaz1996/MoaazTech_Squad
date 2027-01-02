# Staging status and handover

> **Read this first** when continuing phase 08 in a new session, after `CLAUDE.md`.
> It records the live state of staging that is not in any approved document. Keep it current: update it whenever a
> service is connected, a setting is added, a decision is made or a phase 08 step finishes.
> **Never put secret values here.** Only names, places and non-secret identifiers.

Last updated: 2026-12-25 (CR-026 build 1: team limits migration applied)

## 1. Where the project is
| Item | State |
|---|---|
| Phases 01–07 | Approved (gate files on `main`; 03 rev 6, 04 rev 7 after CR-009) |
| Phase 08 (QA & UAT) | **In progress.** Staging is live; services are being connected one by one |
| Phase 08 PR (`phase/08-qa-uat`, carries `gates/08-qa-uat.approved`) | Not opened yet. **QA agent started 2026-12-11** (step 1: [test-plan.md](test-plan.md), coverage picture, local runs). CR-008, CR-011 and CR-012 are merged to `main` (the migrations named in section 2 were applied to staging with the owner's approval) |
| Last merged PR | #44 (CR-009 part 2: the in-chat knowledge question) |

## 2. Staging environment
| Item | Value |
|---|---|
| App address | `https://moaaztech-squad-staging.vercel.app` |
| Vercel | Team **MoaazTech** (Hobby), project **`moaaztech-squad-staging`**, function region **fra1**, Fluid Compute on, **no Git connection** (deploys only through GitHub Actions) |
| Supabase | Project **`moaaztech-squad-staging`**, ref **`gsfiovkwqhikushiflss`**, region **eu-central-1 (Frankfurt)**, free plan. Data API **off**; RLS on new tables on; email sign-ups **off**; TOTP MFA on |
| Supabase GitHub integration | Not linked (owner decision: our pipeline owns database changes) |
| Owner account | Created 2026-11-29 (Arabic UI, Asia/Riyadh); TOTP verified; 10 recovery codes stored; 8 agents seeded |
| Production | **Not created yet.** Phase 09 creates a separate Vercel project **`moaaztech-squad`** and its own Supabase project |

### Deploying to staging
- **Automatic** on every merge to `main` (`.github/workflows/deploy.yml`, `DEPLOY_TARGET=vercel`).
- **By hand:** GitHub → Actions → Deploy → Run workflow → branch `main`, environment `staging`. Needed after changing a Vercel environment variable.
- The workflow's smoke test calls `SMOKE_URL_STAGING` (`/api/v1/health`).

### ⚠️ Database changes on staging are NOT applied by the pipeline yet
- The 13 migrations on `main` (up to `20261201000000_security_hardening.sql`) were applied to staging on 2026-11-28 through the Supabase connector, one by one, with owner approval.
- `20261204000000_knowledge_files_and_attachments.sql` (CR-009 part 1) was applied to staging on 2026-12-04 with the owner's approval, after PR #43 was merged, and verified: the 5 knowledge files are Business Analyst only; the 24 items linked to them are Business Analyst only; 0 chat attachments; no other change; the Supabase security advisor shows no new findings.
- `20261205000000_knowledge_chat_question.sql` (CR-009 part 2) was applied to staging on 2026-12-05 with the owner's approval, **before** PR #44 was merged (the merge deploys code that reads the new columns), and verified: the 3 new proposal columns (`source_message_id`, `answer_message_id`, `choice`) exist; Telegram action kind `kb_question` is allowed; no existing row changed (24 live knowledge items, 20 pending suggestions, as before). PR #44 was then merged.
- `20261206000000_owner_settings_ui_theme.sql` (CR-011 build PR 1) was applied to staging on 2026-12-05 with the owner's approval, before PR #48 was merged, and verified (column `owner_settings.ui_theme`, default `auto`, check `light | dark | auto`).
- `20261207000000_owner_enhancements.sql` (CR-012 build PR 1, PR #54) was applied to staging on 2026-12-06 with the owner's approval, **before** PR #54 was merged (the merged code reads `display_name` and `colour` on every signed-in page), and verified: the 3 columns `app_user.display_name`, `agent.colour`, `thread.pinned_at` and their 3 checks exist; the deferred trigger `thread_pinned_limit` and `app.check_pinned_thread_limit()` (`search_path=""`, not executable by `authenticated`) exist; index `thread_pinned_idx` exists; no existing row changed (5 threads, none pinned; no names or colours set).
- `20261214000000_export_cancelled.sql` and `20261214010000_activity_export_cancelled.sql` (CR-016 slice A4, PR #86) were applied to staging on 2026-12-15 through the Supabase connector with the owner's approval, **after** PR #86 was merged (the merge had already deployed the code; only Cancel export failed in between). Verified: `export_job_status_check` allows `cancelled`, `activity_log_event_check` allows `export_cancelled`, the 3 exports and 53 activity rows are unchanged, no new security advisor findings.
- One-off alias update (CR-016 slice A2, ENH-015, Q-17) applied to staging on 2026-12-15 with the owner's approval, as SQL equivalent to `npm run agents:update-aliases -- --apply`: the alias rows of Legal, UX, Finance, HR, Technical Lead and Coordinator were replaced with the `builtins.ts` table (Business Analyst and Product Manager unchanged; no custom agents, so nothing skipped). 32 alias rows, all with `alias_norm` set.
- `20261215000000_sign_in_security.sql` (CR-017 slices B1 + B2, PR #88) was applied to staging on 2026-12-15 through the Supabase connector with the owner's approval, **before** PR #88 was merged (SEC-025: the B1/B2 code reads `totp_enabled` at sign-in). Verified: the owner's `totp_enabled` is `true` (verified TOTP factor), `ops.auth_email_code` exists with RLS on and grants only to `postgres` / `service_role`, `ops.mfa_recovery_code` is gone (the owner's 10 recovery codes deleted, CR-017 Q-7/Q-9), `authenticated` cannot update `totp_enabled` but can still update `display_name`, `activity_log_event_check` allows `mfa_disabled` / `password_changed` / `password_reset`, the 2 old challenges became `sign_in`. Only new advisor line: the INFO "RLS enabled, no policy" for `ops.auth_email_code`, the same as every other server-only `ops` table. Until PR #88 is merged, recovery-code sign-in on staging fails; app-code sign-in still works. Owner steps for the same change: Send Email Hook pointed at `/api/v1/webhooks/auth-email` (done), its secret in Vercel as `SUPABASE_AUTH_HOOK_SECRET`, e-mail OTP expiry 300 s.
- `20261216000000_password_change.sql` (CR-017 slice B3, PR #92) was applied to staging on 2026-12-16 through the Supabase connector with the owner's approval, **before** PR #92 was merged (B3-C1: the B3 code reads `ops.user_session.password_change_required` on every signed-in request). Verified: the session column exists with no session flagged, the 6 new `ops.auth_challenge` columns and their 4 checks exist (8 challenge checks in all), no new security advisor findings. Supabase settings done by the owner on 2026-12-15: e-mail OTP expiry 300 s, e-mail OTP length 6, minimum password length 8.
- `20261217000000_password_save_check.sql` (CR-018, built into PR #92) was applied to staging on 2026-12-16 through the Supabase connector with the owner's approval, **before** PR #92 was merged (migration before code). Verified: the 5 new `ops.auth_challenge` columns (`save_state`, `save_token_hash`, `save_deadline`, `pending_password`, `save_finished_at`), their 5 checks and 2 indexes exist, no row has a save state, `authenticated` still cannot read the table, no new security advisor findings. Keep Supabase's own leaked-password protection **off** (SEC-041; the app runs its own check).
- `20261218000000_delete_by_category.sql` (CR-017 slice B4, PR #95) was applied to staging on 2026-12-16 through the Supabase connector with the owner's approval, **before** PR #95 was merged (SEC-025: the B4 code writes `categories` and `sweep_prefixes` on every deletion). Verified: `public.deletion_request.categories` (not null) and `sweep_prefixes` (default `{}`) exist with their 2 checks (staging had no deletion requests, so nothing to backfill); `app.delete_categories_valid` and `app.sweep_prefixes_valid` exist (`search_path=""`, not executable by `anon` / `authenticated`); `app.reject_write_while_deleting()` re-created; all 12 insert-refusal triggers exist with their category (the 6 re-created plus the 6 SEC-045 ones on note, task, reminder, thread, kb_item, scheduled_task); no new security advisor findings. TD-077 (revoke Data API write on `deletion_request`) goes in the next migration.
- `20261224000000_wave_c_sign_up.sql` (CR-020 slice C2a, PR #107) was applied to staging on 2026-12-24 (10:06 UTC) through the Supabase connector with the owner's approval, **before** PR #107 was merged. Verified: `identity.signup_pending`, `terms_acceptance` and `login_activity` exist with RLS on; the four functions exist (`search_path=""`, executable only by `msq_app` / `msq_global` / `msq_system` as written); the five `*_account_writable_*` policies of `notification` and `notification_delivery` are gone, the tenant policies stay; row counts unchanged (48 notifications, 61 deliveries, 1 account, 1 login); the hourly clean-up would remove no user. New advisor note (info): `terms_acceptance` has RLS and no policy, which is intended (only `msq_system` uses it). A new account waits for activation; until slice C3 activation is one SQL update, with the owner's approval.
- `20261225000000_wave_c_members.sql` (CR-020 slice C2b, PR #108) was applied to staging on 2026-12-24 (10:25 UTC) through the Supabase connector with the owner's approval, **before** PR #108 was merged. Verified: the 21 functions, 32 policies, 27 constraints, 28 columns and 9 indexes are identical to a PostgreSQL 16 rehearsal of the repository's files; `member_settings` has the owner's row with the account's language, time zone and theme; row counts unchanged (1 account, 1 login, 48 notifications, 27 knowledge items, 11 documents, 8 agents, 74 activity entries); no new advisor finding. Items of people who left are hidden, not deleted, until the deletion job of slice C7 (TD-080).
- `20261226000000_wave_c_platform_staff.sql` (CR-020 slice C3a, PR #110) was applied to staging on 2026-12-24 (14:11 UTC) through the Supabase connector with the owner's approval, **before** PR #110 was merged. Verified: the stored migration is byte for byte the repository's file; functions, policies, constraints, columns, triggers, views and grants are identical to a PostgreSQL 16 rehearsal of the repository's files (two known text differences: the escapes in `app.normalize_alias`, and how index definitions of `public` name their schema); accounts (2), logins, memberships, agents, knowledge, documents and messages unchanged; the owner's account has the plan "Internal" without an end, his test organization a trial until 2027-01-07; no staff identity exists yet (the owner creates his own, §2 C3a step 3). Recorded there as version `20261224141124`.
- `20261227000000_wave_c_automatic_trial.sql` (CR-021, first part, PR #111) was applied to staging on 2026-12-24 (15:47 UTC) through the Supabase connector with the owner's approval, **before** PR #111 was merged. The SQL statements are the repository's; some header and section comments were left out of the stored copy. Verified: functions, policies, constraints, columns, triggers, views and grants are identical to a PostgreSQL 16 rehearsal of the repository's files (the same two known text differences as above); accounts (2, both active), logins, memberships and plans of accounts unchanged; the switch is on with 50 a day; no automatic trial exists yet; "Trial – organization" is archived; clients cannot run the new functions. Recorded there as version `20261224154740`.
- `20261228000000_wave_c_platform_ai.sql` (CR-022, portal part A, PR #113) was applied to staging on 2026-12-24 (18:04 UTC, stored version `20261224180459`) through the Supabase connector with the owner's approval, **before** PR #113 was merged. The SQL statements are the repository's; the long header and some section comments were left out of the stored copy. Verified: functions, policies, constraints, columns, indexes, triggers, views and grants equal a PostgreSQL 16 rehearsal, except the two known text differences of `app.normalize_alias` and of the index definitions in `public`; the five dashboard functions answer for the platform owner; `platform.ai_connection` is empty and no app role can read it.
- `20261229000000_wave_c_catalogue.sql` (CR-023, portal part B1, PR #115) was applied to staging on 2026-12-24 (20:49 UTC, stored version `20261224204904`) through the Supabase connector with the owner's approval. PR #115 had been merged 9 minutes earlier, so for that time the new app ran on the old database. The SQL statements are the repository's; the header and comment lines were left out of the stored copy. Verified: columns, constraints, policies, triggers, views and grants equal the PostgreSQL 16 rehearsal; all 33 new or replaced functions equal the repository's text without its comment lines; the index definitions in `public` differ only in the known text way. 2 accounts with 16 agents, names, short names and instructions unchanged; 14 agents count as chosen, the 2 Coordinators do not; all 3 plans have "all agents".
- `20261230000000_wave_c_training.sql` (CR-022 and CR-023, portal part B2, PR #118) was applied to staging on 2026-12-24 (22:23 UTC, stored version `20261224222302`) through the Supabase connector with the owner's approval, **before** PR #118 was merged. The SQL statements are the repository's; the comments were left out of the stored copy. Verified: columns, constraints, policies, triggers, views and grants equal the PostgreSQL 16 rehearsal; the 18 new functions equal it in text and rights; `indexes public` and older functions in `app` and `staff_view` differ only in the known text way. 2 accounts, 16 agents, 116 messages, 32 citations and 9 agent versions unchanged; no training item yet.
- `20261231000000_wave_c_coordinator.sql` (CR-024, PR #120) was applied to staging on 2026-12-24 (22:42 UTC, stored version `20261224224234`) through the Supabase connector with the owner's approval, **before** PR #120 was merged. The SQL statements are the repository's; the comments were left out of the stored copy. Verified: the constraints of `public` and all triggers equal the PostgreSQL 16 rehearsal; the 8 replaced functions equal it in text and rights. 2 accounts, 16 agents and 116 messages unchanged; both Coordinators count as chosen now (16 of 16); all 3 plans still have "all agents".
- `20270101000000_wave_c_error_log.sql` (CR-020 C3, PR #124) was applied to staging on 2026-12-25 (11:16 UTC, stored version `20261225111635`) through the Supabase connector with the owner's approval, **before** PR #124 was merged. The SQL statements are the repository's; the section headings were left out of the stored copy. Verified: columns, constraints, indexes and policies of all schemas equal the PostgreSQL 16 rehearsal, except the index list of `public`, which this migration does not change and which already differed before it; the 6 new or replaced functions equal it in text, and their rights are as written in the migration.
- `20270102000000_wave_c_limits_logins_knowledge.sql` (CR-020 C3, PR #125) was applied to staging on 2026-12-25 (11:32 UTC, stored version `20261225113257`) through the Supabase connector with the owner's approval, **before** PR #125 was merged. The SQL statements are the repository's; the section headings were left out of the stored copy. Verified in the same way as the error log migration: columns, constraints, indexes and policies equal the PostgreSQL 16 rehearsal (with the same older difference in the index list of `public`), the 13 new or replaced functions equal it in text, and the table of the platform owner has its one row.
- `20270103000000_wave_c_teams.sql` (CR-021, PR #126) was applied to staging on 2026-12-25 (11:58 UTC, stored version `20261225115858`) through the Supabase connector with the owner's approval, **before** PR #126 was merged. The SQL statements are the repository's; the header and section comments were left out of the stored copy. Verified in the same way: columns, constraints, indexes, policies and triggers equal the PostgreSQL 16 rehearsal (with the same older difference in the index list of `public`), and the 29 new or replaced functions equal it in text. The one organization has its 5 places, 1 of them used by its owner; accounts (2), agents (16) and messages (116) unchanged.
- `20270104000000_wave_c_team_limits.sql` (CR-026 build 1, PR #128) was applied to staging on 2026-12-25 (19:34 UTC, stored version `20261225193413`) through the Supabase connector with the owner's approval, **before** PR #128 was merged (19:35 UTC). Verified: columns, constraints, indexes, policies and triggers equal the expected state (with the same older difference in the index list of `public`), and all 26 new or replaced functions equal the file in text. No member plan is left; the 5 places of the one organization keep 300 searches and 5 tasks each.
- `20270105000000_wave_c_own_knowledge.sql` (CR-026 build 2, PR #129) was applied to staging on 2026-12-25 (20:28 UTC, stored version `20261225202821`) through the Supabase connector with the owner's approval, **before** PR #129 was merged. Verified: columns, constraints, policies and triggers equal the expected state (with the same older difference in the index list of `public`), and all 14 new functions equal the file in text. The 11 knowledge files and attachments and the 27 items that were there keep the scope `account`.
- `20270106000000_wave_c_telegram_places.sql` (CR-026 build 3, PR #130) was applied to staging on 2026-12-25 (21:30 UTC, stored version `20261225213029`) through the Supabase connector with the owner's approval, **before** PR #130 was merged. Verified: columns, policies and triggers of `public`, the new index, the grants and all 5 new functions equal the expected state.
- `20270107000000_wave_c_search_limits.sql` (CR-020 C8, first part, PR #131) was applied to staging on 2026-12-25 (22:04 UTC, stored version `20261225220442`) through the Supabase connector with the owner's approval, **before** PR #131 was merged. Verified: columns, constraints, policies and triggers of all schemas, the indexes of `ops`, the grants and all 3 new functions equal the expected state.
- `20270108000000_wave_c_addons.sql` (CR-020 C3 and C8, PR #132) was applied to staging on 2026-12-25 (23:17 UTC, stored version `20261225231737`) through the Supabase connector with the owner's approval, **before** PR #132 was merged. Verified: columns, constraints, policies and triggers of all schemas, the indexes of `ops` and `platform`, the grants and all 14 new or replaced functions equal the expected state.
- `20270109000000_wave_c_search_mode.sql` (CR-020 C8, PR #134) was applied to staging on 2026-12-26 (00:19 UTC, stored version `20261226001919`) through the Supabase connector with the owner's approval, **before** PR #134 was merged. Verified: columns, constraints, policies and triggers of all schemas, the indexes of `ops` and `platform`, the grants and all 5 new functions equal the expected state.
- `20270110000000_wave_c_daily_summary.sql` (CR-020 C3, PR #136) was applied to staging on 2026-12-26 (00:40 UTC, stored version `20261226004003`) through the Supabase connector with the owner's approval, **before** PR #136 was merged. Verified: columns, constraints, policies and triggers of all schemas, the indexes of `ops` and `platform`, the grants and all 4 new functions equal the expected state; `staff_view.account_currency` is gone. The first summary is due on 2026-12-27, 8:00 in Riyadh.
- `20270111000000_wave_c_delete_account.sql` (CR-020 C7, PR #137) was applied to staging on 2026-12-26 (01:08 UTC, stored version `20261226010857`) through the Supabase connector with the owner's approval, **before** PR #137 was merged. Verified: columns, constraints, policies and triggers of all schemas, the indexes of `identity`, `ops` and `platform`, and text and grants of all 15 functions equal the expected state. No account was being deleted.
- `20270112000000_wave_c_plan_prices.sql` (CR-027, PR #138) was applied to staging on 2026-12-26 (11:58 UTC, stored version `20261226115809`) through the Supabase connector with the owner's approval, **before** PR #138 was merged. Verified: columns, constraints, policies and triggers of all schemas, the indexes of `identity`, `ops` and `platform`, and text and grants of all 13 new or replaced functions equal the expected state. No plan has a price yet.
- `20270113000000_wave_c_workspace.sql` (CR-028, PR #140) was applied to staging on 2026-12-26 (14:29 UTC, stored version `20261226142908`) through the Supabase connector with the owner's approval, **before** PR #140 was merged. Verified: columns, constraints, policies and triggers of all schemas, the indexes of `identity`, `ops` and `platform`, and text and grants of all 31 new or replaced functions equal the expected state.
- `20270114000000_wave_c_function_rights.sql` (SEC-097) and `20270115000000_wave_c_plan_form.sql` (CR-030), both PR #142, were applied to staging on 2026-12-26 (16:12 UTC, stored versions `20261226161222` and `20261226161230`) through the Supabase connector with the owner's approval, **before** PR #142 was merged. Verified: columns and constraints of all schemas, the rights of all functions in `app`, `platform` and `staff_view` and the text of the two functions equal the expected state; no function of `app` can be run by everybody. The plans now have the codes `FI-001` and `PI-001`.
- `20270116000000_wave_c_contact_address.sql` (CR-031, PR #145) was applied to staging on 2026-12-26 (17:36 UTC, stored version `20261226173655`) through the Supabase connector with the owner's approval, **before** PR #145 was merged. Verified: columns and constraints of all schemas, the rights of all functions in `app`, `platform` and `staff_view` and the text of the two new functions equal the expected state. The address is empty until the owner sets it in the portal (Settings, Contact).
- `20270117000000_wave_c_customer_backup_codes.sql` (CR-020 rev 3c, DEF-043, PR #147) was applied to staging on 2026-12-26 (20:54 UTC, stored version `20261226205444`) through the Supabase connector with the owner's approval, **before** PR #147 was merged. Verified: columns, constraints, policies and triggers of all schemas and the new function equal the PostgreSQL 16 rehearsal; the table has row security, rights only for `msq_global`, and no rows. The other differences are the known ones of the earlier migrations.
- `20270118000000_wave_c_agent_skills_memory.sql` (CR-032, PR #149) was applied to staging on 2026-12-30 (11:05 UTC, stored version `20261230110525`) through the Supabase connector with the owner's approval, **before** PR #149 was merged. Verified: columns, constraints, policies and triggers of all schemas, the 12 new or changed functions and the three skills of each of the 8 built-in agents equal the PostgreSQL 16 rehearsal. The other differences are the known ones of the earlier migrations.
- `20270119000000_wave_c_public_plans.sql` (CR-033, PR #154) was applied to staging on 2026-12-30 (11:43 UTC, stored version `20261230114342`) through the Supabase connector with the owner's approval, **before** PR #154 was merged. Verified: columns, constraints, policies and triggers of all schemas, the three functions and the two checks equal the PostgreSQL 16 rehearsal; `app.public_plans()` answers with the trial and the paid plan. The other differences are the known ones of the earlier migrations.
- `20270120000000_wave_c_more_themes.sql` (CR-034, PR #155) was applied to staging on 2026-12-30 (12:07 UTC, stored version `20261230120723`) through the Supabase connector with the owner's approval, **before** PR #155 was merged. Verified: all columns and constraints of the schema `public` equal the PostgreSQL 16 rehearsal, both checks are validated.
- `20270121000000_wave_c_teams_channel.sql` (CR-036, PR #156) was applied to staging on 2026-12-30 (12:49 UTC, stored version `20261230124924`) through the Supabase connector with the owner's approval, **before** PR #156 was merged. Verified: all columns and constraints, the policies, the eight functions with their rights and the view of the settings equal the PostgreSQL 16 rehearsal. The channel is closed.
- `20270122000000_wave_c_app_links.sql` (CR-035 step 1a, PR #157) was applied to staging on 2026-12-30 (13:25 UTC, stored version `20261230132518`) through the Supabase connector with the owner's approval, **before** PR #157 was merged. Verified: all columns, constraints, policies and triggers, the new indexes, the nine functions and four views equal the PostgreSQL 16 rehearsal (the two new tables also carry Supabase's own default right for `service_role`). Every app is closed; the paid plan and the internal plan include files and calendars.
- `20270123000000_wave_c_app_files.sql` (CR-035 step 1b, PR #158) was applied to staging on 2026-12-30 (15:40 UTC, stored version `20261230154031`) through the Supabase connector with the owner's approval, **before** PR #158 was merged. Verified: all columns, constraints, policies, triggers and the new function with its rights equal the PostgreSQL 16 rehearsal (the new public table also carries Supabase's own default right for `service_role`). Every app is still closed.
- `20270124000000_wave_c_app_mail.sql` (CR-035 step 2, PR #159) was applied to staging on 2026-12-30 (16:28 UTC, stored version `20261230162814`) through the Supabase connector with the owner's approval, **before** PR #159 was merged. Verified: all columns, constraints, policies and triggers, the new indexes and the two functions with their rights equal the PostgreSQL 16 rehearsal (the new public table also carries Supabase's own default right for `service_role`). Every app is still closed.
- `20270125000000_wave_c_online_meetings.sql` (CR-037, PR #165) was applied to staging on 2026-12-31 (16:51 UTC, stored version `20261231165123`) through the Supabase connector with the owner's approval, **before** PR #165 was merged. Verified: all columns, constraints, policies and triggers and the new function with its rights equal the PostgreSQL 16 rehearsal.
- `20270126000000_wave_c_meeting_people.sql` (CR-039, PR #168) was applied to staging on 2026-12-31 (23:10 UTC, stored version `20261231231045`) through the Supabase connector with the owner's approval, **before** PR #168 was merged. Verified: all columns, constraints, policies and triggers equal the PostgreSQL 16 rehearsal.
- `20270127000000_wave_c_transcript_lines.sql` (CR-041, PR #172) was applied to staging on 2027-01-01 (13:05 UTC, stored version `20270101130548`) through the Supabase connector with the owner's approval, **before** PR #172 was merged. Verified: all columns, constraints, policies and triggers equal a fresh database with all migrations (the known differences only). One empty column; no existing data changed.
- `20270128000000_wave_c_my_day.sql` (CR-043, PR #176) was applied to staging on 2027-01-01 (21:11 UTC, stored version `20270101211154`) through the Supabase connector with the owner's approval, **before** PR #176 was merged. Verified: columns, constraints, policies and triggers of all schemas and the indexes of the other schemas equal the expected state (with the same older difference in the index list of `public`), and both new functions equal the file in text and rights. The one note was copied into a task; 6 cards unchanged.
- `20270129000000_wave_c_report_trash.sql` (CR-044) and `20270130000000_wave_c_knowledge_pages.sql` (CR-045, both PR #179) were applied to staging on 2027-01-02 (10:56 UTC, stored versions `20270102105621` and `20270102105640`) through the Supabase connector with the owner's approval, **before** PR #179 was merged. Verified: columns, constraints, policies and triggers of all schemas and the indexes of the other schemas equal the expected state (with the same older difference in the index list of `public`; the trigger `test_live_subscription` exists only in the local test database), the new index is there, and the changed function equals the file in text and rights.
- **Any new file in `supabase/migrations/` must be applied to staging by hand** (with owner approval), until phase 09 adds the migration step to the deploy pipeline.
- One-off staging correction (2026-11-29, owner-approved): `app.normalize_alias` was re-created to match `main` exactly, after a copy error during the first apply. Verified with 7 checks.

### Staging migrations (CR-020 Wave C slice C1, PR "Wave C tenancy core")

**Applied 2026-12-19** (record below). Rehearsed on PGlite and on a real PostgreSQL 16 (progress.md §3an). Apply **in this order**,
each as **one transaction**, with the owner's approval, **right before** the C1 PR is merged (the merge deploys the code
that needs them). Take a backup or `pg_dump` of staging first (R-37).

1. `20261219000000_wave_c_roles_and_context.sql` (M1): roles `msq_app`, `msq_system`, `msq_staff`, `msq_global` (login,
   **no password**); account-context functions; tenant policies on every account table; revokes every `anon` /
   `authenticated` table grant in `public`, `secure`, `ops` (closes TD-077). No DROP of tables or columns.
2. `20261219010000_wave_c_account_model.sql` (M2): stops and lists conflicts first; account type / region / state
   (account 1 = individual, EU, active); `membership`, `account_limit`; state wall policies. **Contains DROP:** policies
   `app_user_owner_*` and `app_user_tenant`, constraint `app_user_id_fkey`, columns `app_user.account_id` and
   `app_user.role` (copied into `membership` first), `account_name_check` (re-created); `account.name` becomes nullable.
3. `20261219020000_wave_c_private_items.sql` (M3): stops if an account has no owner; `owner_user_id` on 24 private
   tables (backfilled with the owner), `share_scope` on knowledge, `ops.job.user_id`. **Contains DROP POLICY** (the M1
   tenant policies of those tables, replaced by member-private ones); no table or column dropped.
4. `20261219030000_wave_c_identity.sql` (M4): stops and lists conflicts first; schemas `identity`, `platform`;
   `identity.login` (from `auth.users` + `app_user`); sign-in tables keyed by the login; `msq_global` grants.
   **Contains DROP:** column `app_user.totp_enabled` (moved to `identity.login` first) and three foreign keys
   (`user_session_user_id_fkey`, `auth_challenge_user_id_fkey`, `auth_email_code_user_id_fkey`, re-created on the login).

**Deploy order matters (SEC-025 class):** after M2 the code now on `main` fails (it reads `app_user.account_id`), so
merge the C1 PR immediately after M4. Until the owner switches the connection strings (next block) the app keeps
connecting as the database owner, which works but does not yet use the RLS wall.

**After the merge (owner steps, names only, never values in chat or in the repo):**
- In the Supabase SQL editor set a password for each of `msq_app`, `msq_system`, `msq_global` (`alter role … with
  password '…'`), kept in the password manager. `msq_staff` stays without a password until C3.
- Vercel staging: `DATABASE_URL` → user `msq_app.<project-ref>` on the 6543 transaction pooler; add
  `SYSTEM_DATABASE_URL` (user `msq_system.<project-ref>`) and `GLOBAL_DATABASE_URL` (user `msq_global.<project-ref>`);
  redeploy. The app refuses to start if `DATABASE_URL` is `msq_app` without the other two. `scripts/create-owner.ts`
  uses `SYSTEM_DATABASE_URL` (or the direct owner connection).
- **W-C1b (security condition):** check that the pooler accepts `msq_app.<project-ref>` in transaction mode and that two
  interleaved transactions with different account contexts never see each other's values; record the evidence here.
- `APP_HOST` / `ADMIN_HOST`: leave unset on staging until staging has its own domain (SEC-081: a separate registrable
  domain, not a subdomain of production); when set, any other host (including `*.vercel.app`) answers 404, so update
  `SMOKE_URL_STAGING` at the same time. Before that: decide DNS-only or proxied for the hosts (SEC-088, written in
  ADR-035) and run the dangling-DNS check (W-C1c).

**Done on staging (C1 record):**
- 2026-12-19 ~20:50 UTC: M1–M4 applied with the owner's approval; row counts unchanged. PR #104 merged afterwards.
- 2026-12-23 ~21:48 UTC: connection strings switched (values as Secret, Production environment). Verified in
  `pg_stat_activity` / `pg_stat_statements`: `msq_app`, `msq_system` and `msq_global` connect through the pooler and run
  queries; a sign-in succeeded at 21:49 UTC. No password failures after the fix.
- First attempt failed with "password authentication failed" for `msq_system` / `msq_global` (the database passwords did
  not match the Vercel values; pages showed a server error). Fixed by re-running `alter role … password` with the values
  from the connection strings; no redeploy needed.
- **W-C1b passed** 2026-12-23 22:02 UTC, started by the owner
  ([run 51448367249](https://github.com/Moaaz1996/MoaazTech_Squad/actions/runs/51448367249), commit `bf491e7`): as `msq_app` on the staging
  transaction pooler, 25 interleaved pairs and 25 x 6 mixed transactions (real account, strangers, no context). All 6 server connections
  served different contexts, and no transaction saw another context or its rows. The run used TLS.
- SEC-089: the app now requires TLS for every remote database connection. Nothing to change in Vercel. Before this fix the driver default was
  no encryption unless the connection string asked for it.
- The GitHub secrets `STAGING_APP_DATABASE_URL` and `STAGING_ISOLATION_ACCOUNT` are only for this check and can be deleted.

### CR-020 slice C3, first part (C3a): database change and the set-up of the admin portal

The database change is applied (2026-12-24, see the list of migrations above). CR-021 later removes the trial for organizations.

**Without the settings below the customer app works as before, and the portal answers 404 everywhere.** Owner steps after the
merge (names only, never values in chat or in the repo):

1. Vercel → staging project → Settings → Domains: add a second free `*.vercel.app` name for the portal (SEC-081: not a
   subdomain of a customer address). Settings → Build and Deployment → Node.js version: 24.x (it was 26.x on 2026-12-24).
2. Supabase SQL editor: `alter role msq_staff with password '…'` (letters and digits, kept in the password manager).
3. Supabase SQL editor: `select * from platform.owner_setup_link('<your own e-mail address>');`. It shows the path of a one-time
   link (24 hours, shown once) and `platform_owner_staff_id`. Do not share either; run it again for a new link.
4. Vercel environment variables (Production): `STAFF_DATABASE_URL` (user `msq_staff.<project-ref>`, transaction pooler,
   port 6543, as Secret), `APP_HOST` (the app address of the table above, host name only), `ADMIN_HOST` (the new name, host name
   only), `PLATFORM_OWNER_STAFF_ID` (from step 3).
5. Check that every caller uses the host of `APP_HOST`, because any other host answers 404 from now on: Supabase Vault
   `msq_app_url`, GitHub variable `SMOKE_URL_STAGING`, the Telegram and Resend webhook addresses.
6. GitHub → Actions → Deploy → Run workflow (staging). Then open `https://<ADMIN_HOST><setup_path>`.
7. **For training files (CR-023, portal part B2; done on staging 2026-12-24):** the browser sends a file straight to the storage, and the bucket accepts only
   the addresses in its CORS policy. Cloudflare → R2 → bucket `msq-staging` → Settings → CORS policy: add `https://<ADMIN_HOST>` to
   `AllowedOrigins`, next to the app address. Without it, adding a file in the portal ends with "The upload did not finish"; texts and
   the test chat work. Production needs both addresses from the start.

**Microsoft Teams (CR-036), later and optional.** Without these steps nothing about Teams is shown to customers.
1. A free app and bot registration at Microsoft (Azure Bot), message address `https://<APP_HOST>/api/v1/channels/teams/webhook`, channel Microsoft Teams on.
2. Vercel environment variables (Production, as Secret): `TEAMS_APP_ID`, `TEAMS_APP_SECRET`, `TEAMS_TENANT_ID`; then deploy.
3. Admin portal → Settings → Channels: switch on "Microsoft Teams for customers". Test with one company account before customers use it (R-55).

**Connected calendars, files and Outlook mail (CR-035), later and optional.** Until these steps are done no customer sees an app.
1. Google Cloud: a project with an OAuth client (web), return address `https://<APP_HOST>/api/v1/apps/google/callback`, rights `calendar.events` and `drive.file`; the Calendar and Drive services for AI agents and the Picker on.
   Up to 100 named test persons work before Google's check; for all customers that check is needed.
2. Microsoft Entra: an app registration (any organization and personal accounts), return address `https://<APP_HOST>/api/v1/apps/microsoft/callback`, rights `Calendars.ReadWrite`, `Files.Read`, and for mail
   `Mail.Read` and `Mail.Send` (delegated). Company users need their administrator's yes (EC-290).
3. Vercel environment variables (Production, as Secret): `GOOGLE_APPS_CLIENT_ID`, `GOOGLE_APPS_CLIENT_SECRET`, `MICROSOFT_APPS_CLIENT_ID`, `MICROSOFT_APPS_CLIENT_SECRET`; then deploy.
4. Admin portal → Settings → Apps: switch the app on. For mail also: Plans → the plan → "Connected apps: mail". Test with the own account before customers use it (R-54).

## 3. Settings in place (names only)
| Where | Names |
|---|---|
| GitHub → Actions **secrets** | `VERCEL_TOKEN`, `VERCEL_ORG_ID` (= team id `team_mkgRf5AniPHBV1WKgFi0RRbb`), `VERCEL_PROJECT_ID` (= the **staging** project) |
| GitHub → Actions **variables** | `DEPLOY_TARGET` = `vercel`, `SMOKE_URL_STAGING` |
| Vercel → staging project → Environment Variables (**Production** environment) | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL` (user `msq_app`), `SYSTEM_DATABASE_URL` (`msq_system`), `GLOBAL_DATABASE_URL` (`msq_global`) as Secret (Supavisor, 6543), `APP_KEK`, `APP_KEK_VERSION`=1, `JOB_HMAC_SECRET`, `IP_HASH_SALT`, `TAVILY_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM` (since 2026-12-23 `MoaazTech Squad <no-reply@mail.moaaztech.com>`; the owner verified `mail.moaaztech.com` in Resend and reported the change done; before: `onboarding@resend.dev`), `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (added 2026-12-23, Cloudflare Turnstile, slice C2), `R2_ACCOUNT_ID`, `R2_BUCKET` (= `msq-staging`) as Config; `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` as Secret. `STORAGE_PROVIDER` unset (R2 is the default) |
| Supabase → Vault | `msq_app_url`, `msq_job_hmac_secret` (= same value as `JOB_HMAC_SECRET`) |
| In the app (encrypted, per account) | Groq **chat** (primary, active) and Groq **speech** (active). Agents Legal & BA on `openai/gpt-oss-120b`; light model `openai/gpt-oss-20b`. Monthly AI budget not set (free tier) |

The owner keeps all secret values in a password manager (database password, `APP_KEK`, Groq and Tavily keys, recovery codes).

## 4. Services
| Service | Purpose | Status | Notes |
|---|---|---|---|
| Supabase | Database, sign-in, live updates, job timer | ✅ Connected | Job tick every 15 s answers 200 |
| Vercel | Hosting | ✅ Connected | |
| Groq (free) | Agents' AI and voice | ✅ Connected | Free-tier limits; per-provider request budget (DEF-022). Signed up via Google/GitHub (Groq blocks outlook.com e-mails) |
| Tavily (free plan, no card) | Web search | ✅ Connected | Free monthly quota; app alerts at 80 % |
| Telegram (test bot) | Telegram channel | ✅ Connected 2026-12-01 | A separate **test bot** for staging (display name "MoaazTech (Test)"). The owner's **`MoaazTech_bot`** is reserved, unused, for production in phase 09. Webhook registered; description has the privacy link; owner's account linked; expert access off. The first webhook secret appeared in a screenshot and was rotated |
| Resend (free, no domain) | E-mail alerts | ✅ Connected 2026-12-01 | Sends from `onboarding@resend.dev` to the owner's own address only; bounce/complaint webhook to `/api/v1/webhooks/email`. A test reminder e-mail was received. Reminders reach e-mail only if ticked in Settings → Notifications |
| Cloudflare R2 (free tier) | Documents and meeting uploads, export | ✅ Connected 2026-12-04 | The owner enabled R2 (10 GB free). Bucket `msq-staging`, **EU jurisdiction**, CORS allows PUT and GET from the staging address with `content-type`. API token "msq-staging": Object Read & Write on that bucket only. Verified: 5 document uploads (ready), data export built, downloaded and opened (after DEF-027). Supabase Storage stays as a fallback option (PR #36, `STORAGE_PROVIDER=supabase`); it was chosen on 2026-12-03 and replaced by R2 the next day when R2 turned out to be available |
| Brave Search | Backup web search | Optional, skipped | |
| Sentry | Error monitoring | Phase 09 (owner decision in CR-005 §6.1) | |
| OpenRouter | Alternative AI | Not connected (owner does not want to add credit). Its data policy was set: no training, no free-endpoint training | |

## 5. Phase 08 progress
**Done**
- Code fixes for CR-007 security decisions and code-review follow-ups (PR #25).
- One Vercel project per environment with a stable staging address (PR #26).
- Staging defects found and fixed:
  - DEF-017: pages hung because of query pipelining through Supavisor (PR #28)
  - DEF-018: browser autofill outside sign-in (PR #30)
  - DEF-019: default model and model list (PR #31)
  - DEF-020: request too large shown as "busy" (PR #31)
  - DEF-021: rate limit treated as no credit, connection switched off (PR #31)
  - DEF-022: per-provider request budget (PR #31)
- Verified on staging:
  - sign-in with TOTP
  - fast signed-in pages
  - chat with Groq
  - web search with sources (Legal)
  - daily report ran successfully on 2026-11-30 and 2026-12-01
  - nightly maintenance

- Also fixed:
  - DEF-023: verification-code autofill (PR #33)
  - ENH-002: auto-verify after 6 digits (PR #33)
  - DEF-024/025: relative reminder times and the light-model parse fallback (PR #33)
- Connected Telegram (test bot) and Resend; test e-mail received.
- Connected **Cloudflare R2** for file storage; uploads and the data export verified (2026-12-04).
- Also fixed on 2026-12-04:
  - DEF-026: failed background jobs now log a safe reason code (PR #37)
  - DEF-027: R2 refused server-side saves (411, missing length) because Next.js rebuilt the request as a stream (PR #38)
  - DEF-028: Arabic dates shown in the wrong order on 12 screens (PR #39)
  - ENH-005 (owner request): one knowledge file per file name, with Replace or Cancel; replacing moves only the file, knowledge stays; chat attachments exempt (PR #41, merged; no migration)
  - DEF-029: "add to knowledge" made several jobs for one document and a long document ran past the run timeout (PR #40, merged). This closes the `RUN_TIMEOUT` item for document `d30ee5c1…` found on 2026-12-04.
- **CR-009** (knowledge files and chat attachments, owner decisions D-1..D-10 of 2026-12-04) approved and merged (PR #42).
- **Vercel function region confirmed by the owner: Frankfurt (`fra1`).** The `bom1` seen in one log line was the edge entry point, not where the function ran. Item closed.
- **CR-009 part 1 merged** (PR #43; progress.md §3s). Its migration `20261204000000_knowledge_files_and_attachments.sql` was applied to staging on 2026-12-04 with the owner's approval and verified (5 knowledge files and 24 linked items Business Analyst only, 0 attachments, no other change, no new security advisor findings). OQ-22 answered by the owner on 2026-12-04: keep as built (DEV-105).
- **CR-009 part 2 merged** (PR #44; the in-chat knowledge question, RULE-078 / US-062, web card and Telegram buttons; progress.md §3t). Its migration `20261205000000_knowledge_chat_question.sql` was applied to staging on 2026-12-05 with the owner's approval before the merge and verified (3 new proposal columns, Telegram kind `kb_question` allowed, no existing row changed: 24 live items, 20 pending suggestions).
- **Knowledge small fixes** on `fix/knowledge-small-fixes` (no migration; progress.md §3u): the Suggestions tab quotes the existing item next to the owner's statement for a chat question (TD-068, DEV-116), and the hourly job marks expired lines on open Telegram knowledge cards and removes their buttons (TD-067).

**Open items found on staging (to look at)**
- None open. Closed on 2026-12-04: the `RUN_TIMEOUT` of "add to knowledge" (fixed by DEF-029, PR #40) and the `bom1` region in a Vercel log (the owner confirmed the functions run in Frankfurt; `bom1` was the edge entry).

**Waiting for the owner**
- Review and merge the knowledge small fixes PR (`fix/knowledge-small-fixes`; no migration, nothing to apply by hand).

**Next steps (in order)**
1. Merge #39 (DEF-028), then #36 (Supabase Storage fallback, after it is updated from main), then **CR-008** (#35, updated: staging storage is R2).
2. Test the knowledge question on staging on the web and on Telegram (CR-009 part 2 is merged and its migration applied); merge the knowledge small fixes PR.
3. Start the **QA agent** (phase 08):
   - test plan
   - the full automated suite against staging
   - the phase 08 TD items (see `docs/05-development/progress.md` §5, targets "phase 08")
   - the owner's real samples (voice, meetings, files)
   - `test-report.md` and `uat-signoff.md`
4. Owner runs **UAT** and reviews the privacy policy text and the provider policy links.
5. Phase 08 PR, then phase 09.

## 6. Decisions and items waiting for a change request
These go into the next CR (to be numbered **CR-008**):
- Phase 08 document edits made on fix branches:
  - `project-structure.md` (env vars, `DATABASE_URL` mode)
  - `architecture.md` (cookie note)
  - `openapi.yaml` / `api-documentation.md` ("planned" notes removed)
- DEV-98 (default-model rule, replaces DEV-30), DEV-99, DEV-100, OQ-15 (exact retry wait field, budget setting): see progress.md §3n.
- Two Vercel projects per environment (PR #26; ADR-005 wording).
- Staging migrations applied by hand until phase 09 (ADR-007 / deploy pipeline).
- File storage: staging uses Cloudflare R2 as designed (ADR-006); Supabase Storage added as a fallback option (DEV-102). The Supabase Free-plan limits (D-1, D-2) apply only if it is ever switched on; backups (D-3) and the production storage choice (D-5) are phase 09 decisions.
- ENH-002 / DEV-101 (auto-verify, one-time-code field), DEF-018 rule (no autofill outside credentials), DEF-024 (relative reminder times).
- ENH-005 / DEV-104 (unique knowledge file names; API-046 409 and `replaceDocumentId`, API-107 `?replace=true`, a new business rule): see progress.md §3r.
- **CR-008 is being written** on branch `cr/008-phase08-changes`.

## 7. Backlog
`docs/backlog/v2-backlog.md`:
- **V2-001:** use the customer's own AI subscription (ChatGPT, Claude, any)
- **ENH-001:** agent confidentiality rule (owner wants it soon; needs a CR)
- **ENH-003:** cancel a pending data export (button appears after 3 minutes)
- **ENH-004:** readable copies in the data export (PDF for notes, minutes, reports and chats; CSV for reminders, tasks and usage; an index page)
- **ENH-005:** one knowledge file per file name, Replace or Cancel (PR #41, merged; documented by CR-009)
- **Owner knowledge model (2026-12-04):** documented by CR-009 (PR #42). Part 1 (one Knowledge page, agent access per file, chat attachments for their chat only, "Upload only" removed: ENH-006 and ENH-008) merged in PR #43; part 2 (the in-chat knowledge question, ENH-007) merged in PR #44

## 8. Notes for the next session
- **Tools:** the GitHub MCP tools are retired. Use `gh api` REST for PRs and CI (`gh` porcelain like `gh pr` fails).
- **What the Supabase connector can do:** read and write the staging project.
- **What the Vercel connector can do:** read the account but **not** the project (no logs, no project changes). Ask the owner for screenshots of Vercel Logs and Settings when needed.
- **Network:** this session's network cannot open `*.vercel.app`; follow deploys through GitHub Actions and the database.
- **Working practices:**
  - every change goes through a PR the owner squash-merges
  - agents commit and push after each step
  - run agents that work in parallel in separate git worktrees
- **Owner preferences:**
  - plain-language summaries
  - one service or step at a time
  - free tiers, no credit cards, no paid credit
  - Arabic UI

## Decisions of 2026-12-11 (phase 08)
- Phase 08 is signed off on the **current scope** (single owner). More users and sign-up are planned before production as a separate CR after phase 08 (changes RULE-065 / BR-020; needs security review and QA regression).
- Staging is **not** reset. TC-287 is measured on the first real setup.
- The staging smoke test uses the owner's staging account (PR #64); secrets `STAGING_SMOKE_EMAIL`, `STAGING_SMOKE_PASSWORD`, `STAGING_SMOKE_TOTP_SECRET` are added by the owner in GitHub. UAT starts after the QA runs succeed.

## Saved for later: owner requests (2026-12-07)

Remind the owner of both items as soon as phase 08 (QA & UAT) is complete.

1. **Merge or remove pages.** The owner will give a list of pages to merge or remove (many pages are not useful).
   This becomes the next change request.
2. **Business presentation or document.** A deck or document on the platform's business value:
   - what the logo «فريق معاذ» means (design-system.md §9.1);
   - what we provide;
   - why us.

   Ask the owner whether they want slides, a document or both.

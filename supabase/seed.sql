-- Local development seed (applied by `npx supabase db reset`).
-- The schema comes from the migrations. The owner, default settings, notification preferences and the 8
-- built-in agents (names, aliases, roles, instruction version 1, disclaimers; FR-001, data-model.md §8) are
-- created together by scripts/create-owner.ts (`npm run owner:create`), so no password is ever stored here.
-- Accounts created before slice 2 get the built-in agents the first time the agent list is opened.
select 1;

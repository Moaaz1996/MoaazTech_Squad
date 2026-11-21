-- Local development seed (applied by `npx supabase db reset`).
-- Slice 0 ships the schema only. The 8 built-in agents with their names, aliases, roles, version-1
-- instructions and disclaimers (FR-001, data-model.md §8) and the default settings are seeded by the
-- foundation slice together with US-007, so the seed and its tests land in the same PR.
-- No owner password is ever stored here; the owner is created with scripts/create-owner.ts (later slice).
select 1;

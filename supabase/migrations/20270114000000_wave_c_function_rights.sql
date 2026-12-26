-- Wave C, security review (SEC-097): PostgreSQL lets every role run a new function. The default privilege of 20261219000000
-- was set for the schema `app`, and such a setting can only add rights, never take them away; so functions made after it could
-- be run by every role with access to the schema. This takes the right away; the roles keep their own grants. A migration
-- that adds a function must revoke it itself, and the test "SEC-097" in tenancy-c1.test.ts fails when it does not.
-- No data and no function is changed. Rollback: grant execute on the functions of the schema `app` to public.
revoke execute on all functions in schema app from public;

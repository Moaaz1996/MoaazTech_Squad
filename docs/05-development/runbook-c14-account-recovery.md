# Runbook C-14: recover the owner account by hand

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-12-15 | developer (CR-017 slice B3) | First text. Slice B5 moves it into the phase 09 release checklist and runbook |
| 0.2 | 2026-12-16 | developer (CR-017 slice B5) | Step 3 uses the password rules of RULE-097 (CR-018), not RULE-096; step 8 added: end a pending password save by hand (SEC-044, B3b-C4) |

**When to use it.** Only when the owner cannot get back in with the app's own screens:

| Situation | Use first | This runbook |
|---|---|---|
| Forgot the password | "Forgot password" on the sign-in page (API-125..API-128): a code to the account's e-mail, plus the app code when the authenticator app is on | No |
| Lost the phone with the authenticator app | Sign in with "E-mail me a code", then turn the app off and on again in Settings → Security | No |
| Lost the mailbox, app on | Sign in with the app code, then change the e-mail with the operator | No |
| Lost both the phone and the mailbox, or "Forgot password" refuses because the app is on and the phone is gone | — | **Yes** |
| Suspected takeover (alerts "password changed outside the app" or "authenticator added outside the app", unknown sessions) | — | **Yes** |

The operator is the repository owner. Nobody pastes keys, passwords or codes into chat, tickets or this document.

## Steps

1. **Check who is asking.** Confirm the request through a channel the attacker cannot control (in person or a known phone
   number). Write down the time and the reason (not the person's secrets).
2. **Remove the authenticator factors** (only if the phone is lost or a factor was added outside the app). Supabase dashboard
   → Authentication → Users → the owner → remove the MFA factors. Then, in the SQL editor of the same project:

   ```sql
   update public.app_user set totp_enabled = false where id = $1;  -- $1: the owner's user id
   ```

   The app now asks for an e-mailed code at every sign-in (RULE-089, RULE-091).
3. **Set a new password** (only if the owner cannot use "Forgot password"). From a trusted machine with the server key loaded
   from the environment (never typed into a chat or a file in the repository), call the Supabase Auth admin update for the
   owner's user id with the new password (`auth.admin.updateUserById`). The password must meet RULE-097 (8 to 20 characters with a capital letter, a small letter, a digit and a special character, English characters only). Give
   the new password to the owner in person; they change it in Settings → Security at once.
   The admin update sends no "password changed" e-mail and the app does not see it, so step 4 is required.
4. **End every app session.** In the SQL editor:

   ```sql
   update ops.user_session set revoked_at = now() where user_id = $1 and revoked_at is null;
   ```

   Re-authentication grants end with their sessions. Telegram links are not sessions and stay; unlink Telegram in Settings →
   Telegram after signing in if the takeover may have used it.
5. **Clear a lockout** if the owner is locked (RULE-066) and the 15 minutes cannot be waited:

   ```sql
   delete from ops.auth_lockout where locked_until > now();
   ```

   The table is keyed by a keyed hash of the e-mail address, not by the user id; v1 has one owner, so every live row is theirs.

6. **The owner signs in** with the password and an e-mailed code, checks Settings → Activity for unknown entries, turns the
   authenticator app on again if wanted (a new QR code), and changes the password if step 3 was used.
7. **Record it**: date, reason, steps used, in the release log of phase 09 (no secrets).
8. **End a pending password save by hand** (SEC-044). Only if the owner is told "An earlier password change is still being
   confirmed" for much longer than expected (the app ends it by itself after 24 hours). First find out whether Supabase
   kept the new password: ask the owner to try signing in with the **new** password. Then, in the SQL editor:

   ```sql
   -- the pending save of this person (look first)
   select id, purpose, save_deadline from ops.auth_challenge where user_id = $1 and save_state = 'pending';
   -- end it: the sealed copy of the new password is removed in the same statement
   update ops.auth_challenge
      set save_state = 'not_saved', pending_password = null, save_finished_at = now()
    where user_id = $1 and save_state = 'pending';
   ```

   If the new password **did** work at Supabase, also do step 4 (end every app session) and tell the owner: the by-hand end
   sends no alert and no activity entry. If it did not work, nothing else is needed and the owner can try again. A deleted
   sealed copy stays unreadable without the key encryption key, but it can remain in database backups for their retention
   period (SEC-042).

## Checks

- The integration test `US-099 TC-347 runbook C-14` (tests/integration/password-change.test.ts) runs the statement of step 4
  and proves that every app session is signed out by it.
- Supabase's own password-recovery e-mail stays refused by the Send Email Hook (API-123, C-15); do not use "Send password
  recovery" from the dashboard, it sends nothing.

# API Sequence Diagrams — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options (owner, 2026-11-21) |
| 0.3 | 2026-11-27 | solution-architect | CR-005: diagrams match phase 05 as built (job kinds, turn hand-over, one review round, Telegram processing, delete everything, recurring jobs) |
| 0.4 | 2026-11-28 | solution-architect | CR-007: sign-in (12-hour maximum session), Telegram linking (re-authentication, "Telegram linked" alert), delete everything (wait for running jobs, no new rows while deleting) |
| 0.5 | 2026-12-04 | solution-architect (CR-009) | Three new flows, to be built: knowledge-file upload with Replace or Cancel, knowledge-file access change, in-chat knowledge question (web and Telegram); note on the document upload flow |
| 0.6 | 2026-12-05 | solution-architect (CR-010) | CR-009 flows marked built; in-chat question checked by `kb.chat_check` after the turn and sent to Telegram by `telegram.kb_question` |
| 0.7 | 2026-12-06 | solution-architect (CR-012) | Three new flows, to be built: Undo after Move to Trash, Undo of a permanent delete (incl. leaving the page), restore several Trash items |
| 0.8 | 2026-12-11 | business-analyst (CR-014) | Knowledge file upload: the name is checked before the identical-content reuse; Replace with identical content completes at once (DEF-032) |
| 0.9 | 2026-12-11 | business-analyst (CR-015) | Voice input: dictation language chosen next to the mic and sent as `languageHint` (`ar` / `en`), Arabic vocabulary hint added by the API (DEF-036); knowledge file upload: EC-023 message says "this content" (DEF-037) |
| 0.10 | 2026-12-14 | developer (CR-016 slice A4) | New flow: data export with readable copies and Cancel (API-102, API-103, API-116; RULE-086, RULE-087), as built |
| 0.12 | 2026-12-15 | developer (CR-017 slices B1, B2) | Sign-in redrawn as built (password, then always a code: e-mailed at once with the app off, the owner's choice with the app on; factor repair EC-118 / EC-119); new flows: re-authentication with a code (API-007, API-121), authenticator switch (API-117..API-119), Supabase Send Email Hook (API-123) |
| 0.13 | 2026-12-15 | developer (CR-017 slice B3) | Change password and forgot password redrawn as built: the attempt is claimed together with a retried revocation job before the identity provider is asked; a refusal cancels the job; one transaction ends every session, writes the activity entry and the alert, and cancels the job; the job does it when the request could not (EC-124). Forgot password: the work runs after the identical `202` answer |
| 0.11 | 2026-12-15 | business-analyst (CR-017) | Two new flows, to be built in slice B3: change password (checks first, then the code; every session ends) and forgot password (identical answer, reset code, app code when the app is on, every session ends). Notes on Sign-in and Delete everything: CR-017 changes them (code every time, explicit choice, forced change; delete by category, no sign-out); those diagrams are redrawn by build slices B1 and B4 |
| 0.14 | 2026-12-16 | business-analyst (CR-018) | New flow, to be built in PR #92 (slice B3b): confirm whether a new password was saved (RULE-099, replaces DEV-170): retry of the same admin update, pending state with a sealed copy, background check `auth.password_save_check`, exactly-once finish, API-129. The change-password and forgot-password flows keep their shape; their policy step is RULE-097 (version 0.13 is the CR-017 B3 as-built row of PR #92) |
| 0.15 | 2026-12-16 | developer (CR-017 slice B4) | Delete everything redrawn as built: tick categories, summary, phrase, then password and code; only the ticked categories go, no session is signed out, the SEC-002 refusal applies to the ticked categories only, the job sweeps the stored files of the removed categories (DEV-182..DEV-189) |
| 0.16 | 2026-12-17 | solution-architect (CR-020) | Wave C flows, proposed, to be built in slices C1..C7: sign-up with region choice, Google or Microsoft sign-in and sign-up, invitation, account menu and switch with the regional hand-off and session check, request with account context (RLS), staff pages and state change, platform owner knowledge access, Logs write path, delete account with 30 days to restore |
| 0.17 | 2026-12-18 | solution-architect (CR-020 revision 3) | Owner decisions of 2026-12-18: Wave C redrawn for one EU deployment with a customer host and an admin host (no hand-off, no internal calls); sign-up without region; Google or Microsoft flow deferred; account switch on one host; idle sign-out after 30 minutes; new flows: staff sign-in with the 2-hour limit (`wave-c-staff-sign-in`), plans and trials (`wave-c-plans-trials`), web search with the monthly limit (`wave-c-web-search`), catalogue approval by the platform owner (`wave-c-catalogue-approval`); knowledge access with re-authentication and a session-bound grant |
| 0.17b | 2026-12-18 | solution-architect (CR-020 revision 3b) | Staff sign-in redrawn with the authenticator app code only (no e-mailed code, no `LOGIN_DEACTIVATED` on the admin host); new flow wave-c-staff-onboarding (set-up link, new password, first-set-up code, app enrolment, app reset by the platform owner); web search: add-ons and the D-R1 note |
| 0.17c | 2026-12-18 | solution-architect (CR-020 revision 3c) | New flow wave-c-backup-codes (owner answer to Q-10): backup codes shown once when the app is turned on, used instead of the app code at sign-in, alert e-mail and staff audit, a new set after re-authentication, the platform owner replacing his lost app; onboarding note updated |
| 0.17d | 2026-12-18 | solution-architect (CR-020 revision 3d) | Separate staff identities (ADR-042): staff sign-in, onboarding and backup codes redrawn on the staff credential store (no Supabase Auth on the admin host, staff lockout per e-mail, set-up never touches a customer login, every enrolment a new secret); new flow wave-c-staff-password-reset (API-223..API-225) |

One diagram per main flow plus the important failure paths. Each is labelled with `API-###`, `US-###` and the business
rules it enforces. Participants: **W** = web app (browser), **A** = API route handlers, **J** = job runner, **DB** =
Postgres (Supabase), **RT** = Supabase Realtime, **GW** = ModelGateway, **AI** = owner's AI provider, **R2** = object
storage (Cloudflare R2, or Supabase Storage when `STORAGE_PROVIDER=supabase`, CR-008; same calls), **TG** = Telegram, **M** = email provider.

> **Plain language:** these pictures show, step by step, who talks to whom when something happens: for example what
> happens between pressing "send" and seeing two agents answer, or what happens at 21:00 when the daily report is due.

## Sign-in

API-002, API-003, API-120 · US-001, US-098 · RULE-065, RULE-066, RULE-089, RULE-090, RULE-094 · EC-110..EC-119 (CR-017 slice B1, as built)

The password never signs in by itself (RULE-089). No enrolment and no recovery codes at sign-in (API-004, API-005
removed, Q-7, Q-8). Codes are never in a response, page, URL, log or activity entry (RULE-094); only an HMAC of an
e-mailed code is stored. A correct password alone is not recorded as a success (it would reset the failure count).

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant Auth as Supabase Auth
  participant DB as Database
  participant M as Email provider (Resend)
  O->>W: Email + password
  W->>A: POST /auth/sign-in (API-002)
  A->>DB: Locked? (RULE-066)
  alt locked
    A-->>W: 423 AUTH_LOCKED (no code is sent)
  else not locked
    A->>Auth: Verify password (returns the user's factors)
    alt wrong password or unknown e-mail
      A->>DB: login_attempt failed, sign_in_failed (5th: lockout + e-mail job)
      A-->>W: 401 INVALID_CREDENTIALS (same answer for both)
    else correct
      A->>DB: Compare totp_enabled with the verified factors
      opt app off but a verified factor exists (EC-118, enrolled outside the app)
        A->>Auth: Admin DELETE factor
        A->>DB: mfa_disabled (provider_factor_removed) + security alert (in-app + e-mail)
      end
      opt app on but no verified factor (EC-119)
        A->>DB: totp_enabled = false, mfa_disabled (no_provider_factor) + security alert
      end
      A->>DB: auth_challenge sign_in (10 min, at most 30 min)
      alt app off (default)
        A->>Auth: Sign the provider session out
        A->>DB: Limits (60 s, 5 per hour), auth_email_code (HMAC only)
        A->>M: E-mail the 6-digit code (10 s time-out)
        alt sent
          A-->>W: 200 challenge, methods [email], emailCodeSent true, emailHint, codeExpiresAt
        else mail refused or limit reached
          A->>DB: Delete the unsent code row
          A-->>W: 200 challenge, emailCodeSent false (resendAvailableAt when limited)
        end
      else app on
        A->>DB: Keep the provider session (encrypted) in the challenge
        A-->>W: 200 challenge, methods [totp, email], emailCodeSent false (nothing e-mailed yet)
        O->>W: Choose "Use my app" or "E-mail me a code"
      end
    end
  end
  opt "E-mail me a code" or "Send a new code" (after 60 s)
    W->>A: POST /auth/mfa/email-code (API-120)
    A->>DB: Locked? limits? older code superseded, new HMAC row, challenge extended (max 30 min)
    A->>M: E-mail the code
    A-->>W: 200 sentTo (masked), expiresAt, resendAvailableAt, or 503 EMAIL_CODE_NOT_SENT / 429 / 423
  end
  O->>W: 6 digits (submitted at the 6th digit)
  W->>A: POST /auth/mfa/verify {challengeToken, method, code} (API-003)
  alt method email
    A->>DB: Newest usable code of this challenge, constant-time HMAC compare
  else method totp (only while the app is on)
    A->>Auth: Challenge + verify with the stored provider session
  end
  alt wrong
    A->>DB: login_attempt failed (RULE-066); e-mailed code: attempts + 1 (5th ends it)
    A-->>W: 401 MFA_CODE_INVALID
  else right
    A->>DB: One transaction: challenge used, code used, user_session, sign_in (method email_code or totp)
    A-->>W: 200 Session (HttpOnly cookie)
  end
  Note over W,A: Each later request updates last_activity_at; 60 idle minutes give 401 SESSION_IDLE_TIMEOUT, 12 hours after sign-in 401 UNAUTHENTICATED (RULE-065)
```

## Re-authentication (CR-017)

API-007, API-121 · US-002, US-055, US-056 · RULE-063, RULE-066, RULE-089 (slice B1, as built)

Every sensitive action (AI keys, Telegram linking, export, delete everything) asks for the password **and** a code.

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant Auth as Supabase Auth
  participant DB as Database
  participant M as Email provider (Resend)
  O->>W: Password, then "E-mail me a code" or (app on) "Use my app"
  opt E-mail me a code
    W->>A: POST /auth/email-code {purpose: reauthenticate} (API-121)
    A->>DB: Locked? limits? HMAC row bound to this session
    A->>M: E-mail the code
    A-->>W: 200 sentTo, expiresAt, resendAvailableAt (or 503 EMAIL_CODE_NOT_SENT)
  end
  O->>W: 6 digits
  W->>A: POST /auth/reauthenticate {password, method, code} (API-007)
  A->>Auth: Verify password
  alt wrong password
    A->>DB: login_attempt failed
    A-->>W: 401 INVALID_CREDENTIALS
  else correct
    alt method email
      A->>DB: Newest reauthenticate code of this session (HMAC compare)
    else method totp
      A->>Auth: Verify app code (refused without counting while the app is off)
    end
    A->>Auth: Sign the provider session out
    alt wrong code
      A->>DB: login_attempt failed (RULE-066)
      A-->>W: 401 MFA_CODE_INVALID
    else right
      A->>DB: Code used + reauth_grant (5 minutes) in one transaction
      A-->>W: 200 reauthToken
    end
  end
```

## Authenticator app switch (CR-017)

API-117, API-118, API-119 · US-096 · RULE-091 · EC-103..EC-106, EC-143..EC-145 (slice B2, as built)

No password, no code, no warning, no alert e-mail and no session signed out (Q-10..Q-12); only an activity entry.
The app keeps no provider session, so the server mints a short one for each factor call (ADR-004 amendment §5).

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app (Settings)
  participant A as API
  participant Auth as Supabase Auth
  participant DB as Database
  alt switch on (app off)
    O->>W: Switch on
    W->>A: POST /auth/mfa/enable (API-118, no body)
    A->>Auth: Admin list factors, admin DELETE each (SEC-020: no old factor survives)
    A->>Auth: Admin generate_link magiclink (no e-mail) + verify token_hash = short session
    A->>Auth: Enrol TOTP with it, then sign it out
    A->>DB: Close older set-ups, auth_challenge authenticator_on (10 min, this session)
    A-->>W: 200 challengeToken, factorId, otpauthUri (QR + key)
    O->>W: First app code
    W->>A: POST /auth/mfa/enable/confirm (API-119)
    A->>Auth: Mint a short session, verify the code, sign it out
    alt wrong code (not counted towards RULE-066)
      A->>DB: attempts + 1
      A-->>W: 401 MFA_CODE_INVALID (5th: set-up closed, factor removed, 409 CONFLICT)
    else right
      A->>DB: Challenge used, totp_enabled = true, mfa_enrolled (one transaction)
      A-->>W: 200 authenticatorAppEnabled true
    end
  else switch off (app on)
    O->>W: Switch off
    W->>A: POST /auth/mfa/disable (API-117, no body)
    A->>Auth: Admin list factors, admin DELETE every TOTP factor (refusal: 503, nothing changes)
    A->>DB: totp_enabled = false, open sign-in challenges and set-ups closed, mfa_disabled
    A-->>W: 200 authenticatorAppEnabled false
  end
  Note over W,A: Already on / already off / set-up gone (another tab, EC-144): 409 CONFLICT and the screen shows the server's state
```

## Supabase Send Email Hook (CR-017)

API-123 · RULE-089, RULE-092 · C-15, C-16, SEC-019 (endpoint built in slice B1; set at Supabase by the owner)

```mermaid
sequenceDiagram
  autonumber
  participant X as Anyone calling Supabase Auth directly
  participant Auth as Supabase Auth
  participant A as API (/webhooks/auth-email)
  participant DB as Database
  X->>Auth: Magic link / sign-up / recovery / e-mail change ...
  Auth->>A: POST hook (Standard Webhooks signature)
  alt signature missing or wrong, or no secret configured
    A-->>Auth: 401 WEBHOOK_SIGNATURE_INVALID (Supabase sends nothing)
  else e-mail that would let someone in (any non-notification type)
    A->>DB: At most one in-app alert per hour
    A-->>Auth: 403 {error: {http_code, message}} (Supabase sends nothing)
  else *_notification
    A->>DB: password changed / account changed: security alert (in-app + e-mail); factor notifications: none
    A-->>Auth: 200 {}
  end
  Note over A: Only the action type and the outcome are logged; the payload's token and link are never read into a log, response or table
```

## AI connection

API-022, API-015, API-016, API-017 · US-002, US-003, US-005 · RULE-012, RULE-049, RULE-050, RULE-051

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant GW as ModelGateway
  participant AI as AI provider
  participant OR as OpenRouter
  participant DB as Database
  O->>W: Choose provider (API key or OpenRouter)
  W->>A: GET /privacy/data-transfer-acknowledgements
  opt no acknowledgement for this provider and notice version
    W->>O: Show transfer notice (provider, outside KSA, policy link)
    O->>W: Acknowledge
    W->>A: POST /privacy/data-transfer-acknowledgements
  end
  W->>A: POST /auth/reauthenticate (password + TOTP)
  A-->>W: reauthToken (5 min)
  alt direct API key
    W->>A: POST /ai/connections (apiKey, X-Reauth-Token, Idempotency-Key)
    A->>GW: test(provider, key)
    GW->>AI: Minimal request (list models or 1-token call)
    alt rejected
      AI-->>GW: 401 or 402
      A-->>W: 422 AI_KEY_REJECTED or AI_OUT_OF_CREDIT (nothing saved, RULE-051)
    else ok
      A->>DB: Encrypt key (DEK wrapped by KEK), insert secret + ai_connection, activity_log key_added
      A-->>W: 201 AiConnection (keyLast4 only, RULE-050)
    end
  else OpenRouter connect (PKCE)
    W->>A: POST /ai/connections/openrouter/start
    A->>DB: Store state + encrypted code_verifier (10 min)
    A-->>W: authUrl (code_challenge S256, callback_url)
    W->>OR: Owner signs in and approves
    OR-->>W: Redirect to callback with code
    W->>A: GET /ai/connections/openrouter/callback?code&state
    A->>DB: Check state belongs to session
    A->>OR: POST auth/keys (code, code_verifier)
    OR-->>A: User-controlled API key
    A->>GW: test(openrouter, key)
    A->>DB: Encrypt + save connection
    A-->>W: 200 HTML result page, then back to AI settings
  end
```

## Chat mention routing

API-041, API-044, API-040 · US-013, US-014, US-015, US-016, US-023, US-053 · RULE-001, RULE-002, RULE-003, RULE-005, RULE-006, RULE-009, RULE-058, RULE-070

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant J as Job runner
  participant GW as ModelGateway
  participant AI as AI provider
  participant RT as Realtime
  W->>A: POST /realtime/token
  A-->>W: Token with role msq_realtime (read-only, no table grants), subscribe thread topic
  O->>W: "@Legal @Finance is this clause OK?"
  W->>A: POST /threads/{id}/messages (Idempotency-Key)
  A->>A: Validate 1..20,000 chars, not mention-only (RULE-009)
  A->>DB: Match mentions on agent_alias.alias_norm (RULE-006)
  alt no mention, new web thread, no agentIds
    A-->>W: 422 ROUTING_PICKER_REQUIRED (0 AI calls, RULE-002)
  else more than 4 agents or @team, no confirmToken
    A-->>W: 409 CONFIRMATION_REQUIRED + confirmToken (RULE-003)
    O->>W: Confirm
    W->>A: POST again with confirmToken
  else all mentions unknown or disabled
    A-->>W: 422 NO_VALID_ADDRESSEE + suggestions (RULE-005)
  else valid addressees
    A->>DB: BEGIN insert owner message, chat_turn(addressees in mention order), chat.run_thread job, idempotency key COMMIT
    A-->>W: 202 turnId, addressees, notices for unknown mentions
    A->>J: after() runs the chat.run_thread job now (no wait for tick)
    loop each addressee in order (RULE-004)
      J->>DB: Load agent, instructions, baseline, last 20 messages + summary
      J->>DB: KB search in agent scope (FTS + trigram, top 6, RULE-017)
      J->>GW: stream(context up to 8,000 tokens, only tool web_search, read-only)
      GW->>AI: Streaming request
      loop tokens
        AI-->>GW: Delta
        GW-->>J: Delta
        J-)RT: message.delta (batched about 150 ms)
        RT-)W: Show text as it arrives
      end
      J->>J: Append disclaimer by code for Legal/Finance/HR (RULE-058)
      J->>DB: Save agent message, citations, KB items used, ai_usage
      J-)RT: message.completed
      opt about 200 s used and replies remain (CR-005)
        J->>DB: Queue a follow-up chat.run_thread job that resumes this turn and skips existing replies
      end
    end
    J->>DB: chat_turn completed, thread.last_addressees updated
  end
  Note over W,A: While subscribed the screen also reads GET /threads/{id}/messages every 5 s, and every 0.7 s if Realtime fails
  Note over W,J: A message sent while replies run is stored and queued as the next turn (EC-007)
```

## Discuss round

API-041 (discuss: true), API-042 · US-017 · RULE-004, EC-008

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant J as Job runner
  participant DB as Database
  participant GW as ModelGateway
  participant RT as Realtime
  O->>W: "@BA @PM review this plan" + Discuss on
  W->>A: POST /threads/{id}/messages (discuss: true)
  A->>DB: chat_turn(discuss, rounds max 3)
  A-->>W: 202
  Note over J: Round 1 answers, each agent sees earlier answers of the round
  J->>GW: BA answer (round 1)
  J-)RT: stream BA
  J->>GW: PM answer, sees BA answer (round 1)
  J-)RT: stream PM
  opt one review round (round 2, owner decision OQ-6, CR-005)
    J->>DB: Check stop_requested
    alt owner pressed Stop
      W->>A: POST /threads/{id}/turns/{turnId}/stop
      A->>DB: stop_requested = true
      A-->>W: 202
      J->>DB: Keep partial text as stopped, end turn
    else continue
      J->>GW: BA reviews PM (earlier answers passed as excerpts of up to 1,500 characters)
      J-)RT: stream review
      J->>GW: PM reviews BA
      J-)RT: stream review
    end
  end
  J->>GW: First-mentioned agent (BA) writes consolidated answer (round 3) listing agreements and every disagreement
  J-)RT: stream consolidated answer (mode consolidated)
  J->>DB: Save, turn completed
```

## AI provider failure, backup

API-041 (turn steps), API-043 · US-004 · RULE-052, EC-014, EC-015, EC-016, EC-017, EC-064

CR-008 (DEV-99, DEV-100): explicit billing errors only mean out of credit; rate limits and too-large requests are separate
classes (ADR-010 CR-008 amendment), and a connection marked out of credit gets one attempt when no other connection can answer.

```mermaid
sequenceDiagram
  autonumber
  participant J as Job runner
  participant GW as ModelGateway
  participant P as Primary connection
  participant B as Backup connection
  participant DB as Database
  participant RT as Realtime
  participant N as NotificationService
  J->>GW: stream(agent request)
  opt primary is marked out_of_credit (EC-015, CR-008)
    Note over GW,B: Skipped while the backup can answer. If none can, one attempt, and a success sets it back to active
  end
  GW->>P: Request
  alt 401 invalid or revoked key (EC-014)
    P-->>GW: 401
    GW->>DB: ai_connection.status = invalid (stop using it)
    GW->>N: System alert "AI key invalid, update it"
  else 402 or explicit billing error, out of credit (EC-015)
    P-->>GW: 402
    GW->>DB: status = out_of_credit
    GW->>N: System alert "AI provider credit is used up" (no retry)
  else 429 rate limit, even with a billing link (EC-016, CR-008)
    loop up to 3 retries within 60 s, waiting as the provider asks when it fits
      GW->>P: Retry
    end
    Note over GW,DB: Status unchanged, no alert, failure code AI_RATE_LIMITED
  else 413 or request too large (EC-064, CR-008)
    P-->>GW: 413
    Note over GW,P: Not resent unchanged, failure code AI_REQUEST_TOO_LARGE
  else timeout, overload or 5xx
    loop up to 3 retries within 60 s, jittered back-off
      GW->>P: Retry
    end
  else stream stops part-way (EC-017)
    P--xGW: Connection dropped
    GW->>DB: Save partial text, status incomplete
    GW-)RT: message.completed (incomplete, Retry button)
  end
  opt primary failed and a backup connection exists
    GW->>B: Same request once (model mapped by owner settings)
    alt backup ok
      B-->>GW: Stream
      GW-->>J: Answer (message notes "answered via backup connection")
    else backup fails too
      GW-->>J: Failure code
    end
  end
  alt still failing
    J->>DB: Agent's own reply saved as failed with systemCode AI_BUSY, AI_RATE_LIMITED, AI_REQUEST_TOO_LARGE, AI_KEY_INVALID or AI_OUT_OF_CREDIT (CR-005, CR-008)
    J-)RT: Show the explanation, Retry and a link to AI settings on that reply
  end
  Note over J,DB: Owner can press Retry on an incomplete reply, which calls POST /messages/{id}/retry (API-043)
```

## Document upload, KB indexing

API-046, API-047, API-048, API-056, API-052 · US-019, US-046, US-022, US-025 · RULE-011, RULE-012, RULE-016, RULE-017, RULE-020

> **CR-009 (built, PR #43):** the optional "owner adds it to the Knowledge Base" step below runs **by itself** for a knowledge
> file (`purpose = knowledge`) with the file's access; a chat attachment (`purpose = context`, with `threadId`) is never added.
> The name check and Replace are in [Knowledge file upload with Replace or Cancel](#knowledge-file-upload-with-replace-or-cancel-cr-009).

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant R2 as Object storage
  participant J as Job runner
  participant DB as Database
  participant GW as ModelGateway
  O->>W: Pick file(s)
  W->>W: Check type, size 25 MB, count 10, compute SHA-256 (RULE-011)
  W->>A: POST /documents/upload-url (filename, mime, size, sha256)
  alt transfer notice not acknowledged (first upload)
    A-->>W: 428 TRANSFER_NOTICE_REQUIRED (RULE-012)
  else same sha256 already stored (EC-023; for a knowledge file only when its name is free, CR-014)
    A-->>W: 200 existing document, duplicate true (no upload)
  else new
    A->>DB: document awaiting_upload
    A-->>W: 201 signed PUT URL (10 min, one key, exact length)
    W->>R2: PUT file
    W->>A: POST /documents/{id}/complete
    A->>DB: status processing, document.extract job (after() starts it at once)
    A-->>W: 202
    J->>R2: GET file
    J->>J: Verify magic bytes + hash, extract text
    alt corrupt or password-protected (EC-021)
      J->>DB: status rejected + reason
    else image and the chat model cannot read images (RULE-073, EC-062)
      J->>DB: status no_text, model_cannot_read_images
    else no extractable text (EC-022)
      J->>DB: status no_text (owner told before use)
    else text extracted
      J->>R2: PUT extracted text (doc-text prefix)
      J->>DB: document_chunk rows (about 800 tokens each) + tsvector, status ready
      opt semantic KB search on (optional, not enabled in v1)
        J->>GW: embed(chunks) via owner's embedding connection
        J->>DB: Store vectors
      end
    end
  end
  opt owner adds it to the Knowledge Base (FR-049)
    W->>A: POST /kb/items/from-document (scope shared or agents)
    A-->>W: 202 jobId of the kb.from_document job
    J->>DB: For each section, exact hash + trigram duplicate check, near matches checked by light model for conflict
    alt no duplicate or conflict
      J->>DB: Insert kb_item + scope rows (owner action, RULE-016)
    else duplicate or conflict (RULE-020)
      J->>DB: Insert proposal with flag (nothing stored until owner chooses)
    end
  end
```

## Daily report

API-108, API-109, API-062, API-061 · US-026, US-027 · RULE-021, RULE-022, RULE-023, RULE-053, RULE-054, RULE-019, RULE-037

```mermaid
sequenceDiagram
  autonumber
  participant C as pg_cron (every 15 s)
  participant J as Job runner
  participant DB as Database
  participant GW as ModelGateway (light model)
  participant N as NotificationService
  participant TG as Telegram
  participant M as Email
  C->>J: POST /internal/jobs/tick (HMAC)
  J->>DB: Recurring step: report time (21:00 owner zone) passed and no report.daily job for this local date, so create one (dedupe key per date)
  J->>DB: Claim report.daily job
  J->>DB: Already a scheduled report for this local date?
  alt yes (RULE-021)
    J->>DB: Skip
  else no
    J->>DB: Collect chat activity since last report, tasks overdue and tomorrow, reminders, scheduled results, stale KB items
    alt no chat activity (RULE-023)
      alt nothing at all to report
        J->>DB: No report and no notification today
      else tasks or results exist
        J->>DB: Short report "no chat activity", 0 AI calls
      end
    else chat activity
      J->>DB: Budget check (RULE-054)
      alt hard stop on and budget reached
        J->>DB: Report without AI summary (lists only)
      else ok
        J->>GW: Summarise per thread and agent, propose up to 10 KB items (light model, RULE-053)
        Note over J,GW: AI failure is retried after 5 and 15 min, the last attempt sends lists only
        J->>DB: Duplicate/conflict flags on proposals, numbering 1..10, expires in 7 days
      end
    end
    J->>DB: Insert daily_report (unique per local date)
    J->>N: notify(daily_report, channels from settings)
    N->>DB: In-app notification (always)
    par deliveries
      N->>TG: Report + numbered proposals with Accept/Reject buttons
    and
      N->>M: Title and link only (ADR-011, owner decision OQ-11 c)
    end
  end
  Note over J,DB: No job is queued ahead, the tick creates the next job once tomorrow's time has passed (CR-005, RULE-027)
  Note over J,DB: Send today's report (API-062) creates an on_demand report, a one-line report if nothing happened (OQ-11 b), and does not move the schedule
```

## KB proposal decision

API-058, API-059, API-100 · US-027, US-048 · RULE-016, RULE-020, RULE-024, RULE-025, EC-034, EC-045

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant TG as Telegram
  participant A as API
  participant J as Job runner
  participant DB as Database
  par Owner accepts on the web
    O->>W: Edit text and scope, Accept proposal 2
    W->>A: POST /kb/proposals/{id}/decision (accept)
    A->>DB: UPDATE proposal SET status accepted WHERE id AND status pending
    alt 1 row updated (first decision)
      A->>DB: Insert kb_item with scope (RULE-016)
      A-->>W: 200 accepted
    else 0 rows (already decided)
      A-->>W: 409 PROPOSAL_ALREADY_DECIDED (RULE-025)
    end
  and Owner sends "reject 2" on Telegram at the same time
    O->>TG: reject 2
    TG->>A: POST /channels/telegram/webhook
    A->>J: Store in ops.channel_inbound, enqueue telegram.inbound
    J->>DB: Same conditional UPDATE (reject, decided_via telegram)
    alt 0 rows
      J->>TG: "Proposal 2 was already accepted"
    end
  end
  Note over DB: Only one UPDATE can win because of the WHERE status pending condition (EC-045)
  opt conflict-flagged proposal
    W->>A: decision accept + conflictResolution keep_both, replace or discard (RULE-020)
  end
  Note over J,DB: Hourly job expires pending proposals older than 7 days (RULE-024, EC-034)
  Note over A,DB: Accepting an instruction_change adds the text to the end of the instructions as a new version (OQ-8, CR-005)
```

## Scheduled task run

API-064, API-108, API-109, API-067 · US-028, US-029, US-030, US-031 · RULE-026, RULE-027, RULE-028, RULE-029, RULE-014, RULE-054, RULE-058

```mermaid
sequenceDiagram
  autonumber
  participant C as pg_cron
  participant J as Job runner
  participant DB as Database
  participant GW as ModelGateway
  participant S as Search (Tavily, Brave)
  participant N as NotificationService
  C->>J: tick
  J->>DB: Recurring step: next_run_at reached, so create scheduled_task.run job (one per task and local date) and move next_run_at on
  J->>DB: Claim scheduled_task.run job
  J->>DB: Insert task_run (task, local_date) unique, else skip (once per day)
  alt run is older than 24 h (missed)
    J->>DB: task_run skipped MISSED, continue from now with no catch-up (RULE-028)
  else agent disabled or task paused
    J->>DB: task_run skipped AGENT_DISABLED or TASK_PAUSED (RULE-068)
  else hard stop on and budget reached (RULE-054)
    J->>DB: task_run skipped BUDGET_HARD_STOP, owner already alerted
  else run
    J->>GW: Plan up to 3 short queries for the topic (light model)
    loop each query (max 3, within RULE-015's 5, 20 s each)
      GW->>S: query (max 200 chars, RULE-013)
      alt Tavily error or quota
        GW->>S: Brave fallback
      end
    end
    J->>DB: INSERT reported_item (task, url_key) and (task, title_key) ON CONFLICT DO NOTHING
    alt nothing new (RULE-029)
      J->>N: "No new items since <date>"
    else new items
      J->>GW: Agent's model writes the report for at most 10 new items, sources with links and access dates (RULE-014) and the Legal/Finance/HR disclaimer are added by code
      J->>N: notify(scheduled_report, task channels)
    end
    J->>DB: task_run succeeded with finishedAt and report (next_run_at already moved, RULE-027)
  end
  opt failure (provider or web down, EC-047)
    J->>DB: task_run retrying with errorCode, attempt + 1, run_at = now + 10 min
    Note over J,DB: Up to 3 retries, 10 minutes apart (RULE-028)
    alt all 3 retries failed
      J->>DB: task_run failed with reason
      J->>N: System alert "Tracking <topic> failed: reason"
    end
  end
```

## Reminder delivery

API-069, API-070, API-072, API-108, API-109, API-101 · US-033, US-039, US-040, US-045 · RULE-030, RULE-031, RULE-032, RULE-038, RULE-044, RULE-046, EC-013, EC-055, EC-060

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant J as Job runner
  participant N as NotificationService
  participant TG as Telegram
  participant M as Email provider
  O->>W: "Remind me at 5 to call the bank"
  Note over W: In chat, remind me at the start of a message opens the same card instead of sending (CR-005)
  W->>A: POST /reminders/parse
  A-->>W: ambiguous true, interpretation "Today 17:00?" (RULE-032)
  O->>W: Confirm
  W->>A: POST /reminders (dueAt, advance notices, channels)
  alt dueAt in the past
    A-->>W: 422 REMINDER_IN_PAST (RULE-030)
  else ok
    A->>DB: Insert reminder + reminder.fire jobs (due time and advance notices)
    A-->>W: 201
  end
  Note over J: At due time (tick every 15 s, target 60 s or less at p95)
  J->>DB: Claim reminder.fire
  J->>N: notify(reminder)
  N->>DB: In-app notification (always on, RULE-038)
  par Telegram
    N->>TG: sendMessage with Done and Snooze buttons
    alt 429 or 5xx or network error
      loop up to 3 retries within 15 min (RULE-044)
        N->>TG: Retry (honour retry_after)
      end
      alt still failing (EC-013)
        N->>M: Fallback email
        N->>DB: delivery failed, visible in notification centre
      end
    else ok
      TG-->>N: 200
    end
  and Email (if chosen)
    N->>M: Send
    opt later bounce (EC-055)
      M->>A: POST /webhooks/email (Svix signed)
      A->>DB: delivery failed, system alert "Email not delivered" (RULE-046)
    end
  end
  opt no Done after 1 hour
    J->>N: Re-send once (resent = true, RULE-031)
  end
  O->>TG: Tap Snooze 1 h
  TG->>A: webhook callback_query
  A->>J: Store in ops.channel_inbound, enqueue telegram.inbound
  J->>DB: snoozed_until = now + 1 h, new reminder.fire job, re-send reset (CR-005)
```

## Telegram linking

API-007, API-098, API-100 · US-041 · RULE-042, EC-009, EC-057 · CR-007 (owner decision D-2: re-authentication and the "Telegram linked" alert are built in phase 08, TD-058)

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant TG as Telegram
  actor X as Stranger
  O->>W: Settings, Link Telegram
  W->>A: POST /auth/reauthenticate (password + TOTP)
  A-->>W: reauthToken (5 min)
  W->>A: POST /channels/telegram/link-codes (X-Reauth-Token)
  alt token missing or expired (CR-007)
    A-->>W: 403 REAUTH_REQUIRED, no code created
  else ok
    A->>DB: Invalidate old codes, store hash of new 8-char code, expires in 10 min
    A-->>W: code + deep link t.me/bot?start=CODE
  end
  O->>TG: Open link, Start
  TG->>A: POST /channels/telegram/webhook (secret token)
  A->>A: Verify secret token (constant time), dedupe update_id
  A-->>TG: 200
  Note over A: start codes and unlinked senders are handled in this invocation after the response, not as a job (no account yet, CR-005)
  A->>DB: UPDATE link_code SET used_at WHERE hash AND unused AND not expired
  alt claimed
    A->>DB: End earlier links of the account and of this Telegram user, insert channel_link (encrypted chat id), activity_log channel_linked
    A->>TG: "Linked to MoaazTech Squad"
    A->>DB: Notification "Telegram linked" (system alert, in-app, e-mail forced whatever the choices, CR-007)
  else expired or used (EC-057)
    A->>TG: "Code expired or used. Create a new one in the web app." (at most 3 per sender and hour)
  end
  X->>TG: Message to the bot
  TG->>A: webhook
  A-->>TG: 200
  A->>DB: No active link for this Telegram user
  A->>DB: Generic reply sent in last 24 h?
  alt no
    A->>TG: "This is a private assistant." in English and Arabic (once per 24 h, RULE-042)
  else yes
    A->>A: Ignore (no AI call, no data)
  end
```

## Telegram inbound

API-100 · US-043, US-032, US-033, US-034, US-027, US-045 · RULE-002, RULE-043, RULE-045, RULE-048, RULE-058

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner on Telegram
  participant TG as Telegram
  participant A as API (webhook)
  participant J as Job runner
  participant CS as Channel and chat services
  participant DB as Database
  participant GW as ModelGateway
  O->>TG: "@Legal is this clause valid?"
  TG->>A: POST /channels/telegram/webhook
  A->>DB: Insert inbound_event (update_id) or ignore duplicate
  A->>DB: Store text in ops.channel_inbound
  A->>J: Enqueue telegram.inbound (ids only)
  A-->>TG: 200 (fast)
  J->>CS: Process the queued message once (never repeated)
  CS->>DB: Load link, settings
  alt quick command (remind, note, task, today, report, accept N, reject N, track)
    CS->>DB: Run Coordinator command in owner zone
    Note over CS: Clear reminder time saved at once and confirmed, ambiguous time offered as buttons, nothing saved until chosen (OQ-13 b)
    CS->>TG: Result
  else more than 4 agents or team mention (RULE-003)
    CS->>TG: "Please send this in the web app" (confirmation and discuss mode are web only, OQ-13 a)
  else expert mention or expert tracking request and telegramExpertAccess off (RULE-043, EC-054, OQ-13 c)
    CS->>TG: "Expert questions are answered in the web app" + link (no expert AI call)
  else routed to agents
    Note over CS: No mention, so previous addressee in the Telegram thread, else Coordinator (RULE-002)
    CS->>GW: Same routing and turn code as the web (chat.run_thread job, no streaming)
    GW-->>CS: Answer + citations
    CS->>CS: Append disclaimer for Legal, Finance, HR (RULE-058)
    alt answer longer than about 4,000 chars (RULE-045)
      CS->>GW: Summary up to 1,000 chars (light model)
      CS->>TG: Summary + disclaimer + link to full answer in web app
    else fits
      CS->>TG: Answer (split into Markdown-safe message, 1 msg/s per chat)
    end
    Note over CS,TG: Each reply is sent by a telegram.reply job with the agent's name, sources and disclaimer, retried 1, 4, 9 min
    CS->>DB: Save messages in the Telegram thread (visible on web too)
  end
```

## Meeting recording

API-083, API-084, API-085, API-086, API-088, API-089, API-090 · US-035, US-036, US-037, US-038 · RULE-033, RULE-034, RULE-035, RULE-036, EC-039, EC-040, EC-041

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app (recorder)
  participant A as API
  participant R2 as Object storage
  participant J as Job runner
  participant DB as Database
  participant STT as Speech provider
  participant GW as ModelGateway
  O->>W: Tick "all participants informed and agreed"
  Note over W: Record button disabled until ticked (RULE-033, EC-039)
  W->>A: POST /meetings (consentConfirmed true, source recorded)
  A->>DB: meeting with consent_confirmed_at
  A-->>W: 201
  opt uploaded recording instead (US-038)
    W->>R2: PUT file (one signed URL, max 300 MB)
    J->>R2: GET file
    J->>J: meeting.split with mediabunny checks 3 h and copies packets into pieces of 5 min or less, no decoding (CR-005)
    J->>R2: PUT pieces, delete the original
  end
  loop every 5 minutes (chunk seq 0..35)
    W->>A: POST /meetings/{id}/chunks/upload-url (seq)
    A-->>W: Signed PUT
    W->>R2: PUT chunk (Opus-codec audio at 32 kbps, about 1.2 MB)
    W->>A: POST /meetings/{id}/chunks/{seq}/complete
    A->>J: Enqueue meeting.transcribe_chunk
    J->>R2: GET chunk
    J->>STT: Transcribe (language hint ar, en or auto)
    alt provider error
      J->>DB: Retry after 30 s, 2 min, 5 min, then the part is marked failed in the transcript
    else ok
      J->>DB: chunk transcript saved
    end
  end
  alt owner stops
    W->>A: POST /meetings/{id}/finish (stopped)
  else 2:50:00 warning then 3:00:00 limit (RULE-034)
    W->>A: POST /meetings/{id}/finish (limit_reached)
  else browser closed or connection lost (EC-040)
    J->>DB: No chunk for 15 min, server finishes with what was uploaded
  end
  J->>DB: meeting.finalize once every uploaded chunk is done
  J->>R2: Store joined transcript (both languages kept, EC-041)
  J->>GW: Summary (light model)
  J->>GW: MoM draft by the Coordinator agent's model in the main language: title, date, participants, topics, decisions, action items with owner and date, open issues (RULE-035)
  J->>DB: mom draft, audio_delete_after = now + 30 days unless keep audio (RULE-036)
  O->>W: Edit MoM, Save
  W->>A: PUT /meetings/{id}/mom
  O->>W: Create tasks from 3 action items
  W->>A: POST /meetings/{id}/mom/tasks
  A-->>W: 201 three task ids (action item owner becomes the task assignee, CR-005)
  Note over J,DB: A failed meeting stores failure_code and the owner gets an in-app alert naming the limit (CR-005)
```

## Voice input

API-093 · US-018, US-032 · RULE-010, RULE-083, RULE-084, EC-024, EC-025, EC-026, EC-090..EC-094 (CR-015)

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant STT as Speech provider
  participant DB as Database
  Note over O,W: CR-015: dictation language Arabic or English next to every mic button; first use = app language, then remembered on this device (RULE-083)
  O->>W: Choose dictation language (optional), press mic
  alt microphone permission denied (EC-026)
    W->>O: How to allow the microphone, text input still works
  else allowed
    W->>W: Record Opus-codec audio at 32 kbps, auto-stop at 5:00 (EC-025); show the language next to the timer, choice locked (EC-091)
    O->>W: Stop
    W->>A: POST /speech/transcriptions (multipart, max 4 MB, languageHint ar or en, CR-015)
    alt longer than 5 minutes or too large
      A-->>W: 422 VOICE_TOO_LONG or 413 PAYLOAD_TOO_LARGE
    else ok
      opt languageHint ar (RULE-084)
        A->>DB: Read enabled agents' names and role titles
        A->>A: Vocabulary hint = product name, owner's word list (server setting), agent names, role titles, Latin-letter terms; cut to 224 tokens (EC-093)
      end
      A->>STT: Transcribe (whisper-large-v3, temperature 0, language ar or en, prompt only for ar)
      alt no usable speech connection (none, key rejected, no credit, provider without speech)
        A-->>W: 409 NO_SPEECH_CONNECTION with what to fix (CR-005)
      else provider busy after retries
        A-->>W: 429 AI_RATE_LIMITED
      else no speech recognised, or only the hint echoed back (EC-024, EC-094)
        A-->>W: 422 SPEECH_NOT_RECOGNISED, nothing sent
      else text
        A-->>W: 200 text (audio not stored, audio seconds metered)
        W->>O: Show editable transcript
        O->>W: Edit and press Send (RULE-010: nothing sent without confirmation)
        W->>A: POST /threads/{id}/messages (normal chat flow)
      end
    end
  end
```

## Delete everything

API-007, API-104 · US-056 · RULE-062, RULE-093, EC-036, EC-146..EC-151 · built in CR-017 slice B4

The owner ticks the categories (nothing is ticked at first; "Select all" ticks all 13), reads the summary of what is removed and
what stays, types the phrase, then confirms with the password and a code (RULE-089). With every category ticked the result is the
full reset of RULE-062. No session is signed out (EC-149).

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant J as Job runner
  participant R2 as Object storage
  O->>W: Settings, Privacy, Delete everything
  O->>W: Tick categories (Continue disabled while none is ticked, EC-146)
  W-->>O: Summary, will be removed (with effects, EC-147), will stay, export note (EC-150)
  O->>W: Type "DELETE EVERYTHING" or «احذف كل شيء»
  O->>W: Password and a code (app or e-mail)
  W->>A: POST /auth/reauthenticate
  A-->>W: reauthToken (kept 4 minutes by the page)
  W->>A: POST /privacy/delete-everything (X-Reauth-Token, phrase, categories)
  alt token missing or expired
    A-->>W: 403 REAUTH_REQUIRED, back to the password and code
  else categories missing, empty, unknown or repeated
    A-->>W: 400 VALIDATION_FAILED
  else phrase wrong
    A-->>W: 422 DELETE_CONFIRMATION_MISMATCH, back to the phrase (the token is reused)
  else ok
    A->>DB: BEGIN
    A->>DB: account.status = deleting (no job of the account is claimed)
    A->>DB: Latest locked_until of running jobs (SEC-002, TD-050)
    A->>DB: Cancel a pending export unless Data exports is ticked (EC-150)
    A->>DB: Delete the rows of the ticked categories only, in the fixed order, with the dependencies of section 3.7 (EC-147)
    A->>DB: Cancel queued and running jobs of the removed data; clear completed idempotency keys
    A->>DB: Reset built-in agents (Agents) or settings and notification choices (Preferences) when ticked
    A->>DB: deletion_request (categories, sweep_prefixes, backups_purge_by), activity delete_everything (categories), privacy.delete_everything job at that locked_until
    A->>DB: COMMIT
    A-->>W: 202 receipt with the categories; every session stays signed in (EC-149)
    opt a job of the account was still running
      Note over J,DB: While deleting, inserts into a ticked category are refused (ACCOUNT_DELETING trigger with the category as argument, DEV-184)
    end
    J->>R2: Delete whole account prefixes of fully removed areas, and the item prefixes in sweep_prefixes (DEV-183)
    J->>DB: deletion completed; account.status = active unless another deletion is still open
    Note over J,DB: The nightly sweep (TD-047) repeats the storage sweep for late files
    Note over R2: Backups expire by lifecycle within 30 days (RULE-062)
  end
```

## Data export, readable copies and Cancel (CR-016)

API-102, API-103, API-116 · US-055, US-094, US-095 · RULE-063, RULE-086, RULE-087, TD-046 · EC-099, EC-100, EC-101, EC-102 · built in slice A4

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant J as Job runner (privacy.export)
  participant DB as Database
  participant R2 as Object storage
  O->>W: Settings, Privacy, Request export (after the password and code)
  W->>A: POST /privacy/exports (X-Reauth-Token)
  A->>DB: export_job queued (one in progress per account), activity export_requested, job privacy.export (dedupe export:id)
  A-->>W: 202 queued
  par the job builds the export
    J->>DB: queued or building to building, only where status is still queued or building
    alt update changed 0 rows (cancelled meanwhile)
      J-->>J: Return, nothing stored
    end
    J->>DB: Read every area (JSON files), then the readable copies of the owner's non-trashed items
    loop each note, minutes, daily report, chat
      J->>J: Build the PDF (embedded Arabic font, right to left, owner's time zone)
      alt one PDF fails (EC-101)
        J->>J: Skip it, list it as "not available" in README.html and manifest.json
      end
      J->>DB: Every 25 copies: still not cancelled?
    end
    J->>J: CSV for reminders, Coordinator tasks and usage (UTF-8 with byte-order mark, formula-safe cells), README.html, manifest.json
    alt content over 512 MB with the readable copies (EC-102)
      J->>DB: status failed (EXPORT_TOO_LARGE), alert as before
    else
      J->>DB: Cancelled meanwhile? then stop
      J->>R2: PUT exports/account/id.zip
      J->>DB: UPDATE export_job set ready where status = building
      alt 0 rows changed (cancel was recorded first, EC-099)
        J->>R2: DELETE the ZIP just stored
      else 1 row
        J->>DB: exportReady notification
      end
    end
  and the owner waits
    W->>A: GET /privacy/exports/id (every 2 s)
    A-->>W: queued or building
    Note over W: Before 3 minutes: hint "you can cancel it after 3 minutes". From 3 minutes: Cancel
    O->>W: Cancel, then confirm
    W->>A: POST /privacy/exports/id/cancel (no re-authentication)
    alt queued or building, created at least 3 minutes ago
      A->>DB: BEGIN, export_job to cancelled (conditional update), queued retry job (dedupe export:id) to cancelled, activity export_cancelled, COMMIT
      A->>R2: DELETE the ZIP if the job already stored it (a stray one is also removed by the nightly clean-up)
      A-->>W: 200 Export cancelled
      Note over W,DB: "Request export" is free at once (the one-in-progress index covers queued and building only). The request still counts towards the 3 per day. No "failed" alert
    else ready, failed, expired, cancelled or younger than 3 minutes (EC-100)
      A-->>W: 409 CONFLICT, nothing changes
    end
  end
```

## Budget alert

API-010, API-024 · US-006 · RULE-054, EC-049

```mermaid
sequenceDiagram
  autonumber
  participant J as Job runner
  participant GW as ModelGateway
  participant DB as Database
  participant N as NotificationService
  actor O as Owner
  GW->>DB: After each AI call, insert ai_usage (tokens, estimated cost micros)
  GW->>DB: Sum this month (owner zone) vs budget
  Note over GW,DB: Speech-to-text cost counts in a USD budget, a token budget counts tokens only (OQ-14 c, CR-005)
  alt 80 % or more and no 80 % alert this month
    GW->>DB: Insert budget_alert (month, 80)
    GW->>N: System alert "80 % of your AI budget used"
  end
  alt 100 % or more and no 100 % alert this month
    GW->>DB: Insert budget_alert (month, 100)
    GW->>N: System alert "AI budget reached"
  end
  Note over J: Before scheduled AI work (tracking task, daily report summary)
  J->>DB: Budget reached and hard stop on?
  alt yes
    J->>DB: Skip scheduled AI work (reminders always continue)
    J->>N: Included once in alert, until next month or budget raised
  else no
    J->>GW: Proceed
  end
  O->>N: Sees alert
  O->>DB: Raise budget via PATCH /settings, scheduled work resumes on next run
```

## Job runner

API-108, API-109 · US-026, US-029, US-031, US-033 · RULE-027, RULE-028, RULE-044

```mermaid
sequenceDiagram
  autonumber
  participant C as pg_cron + pg_net
  participant T as API tick endpoint
  participant DB as Database
  participant R as API run endpoint
  participant H as Job handler
  C->>T: POST /internal/jobs/tick (X-MSQ-Timestamp, X-MSQ-Signature)
  T->>T: Verify HMAC and timestamp skew (60 s or less)
  T->>DB: Recurring steps, each idempotent by dedupe key: nightly and hourly maintenance, due daily reports, due tracking runs, re-queue dead chat runners
  T->>DB: UPDATE job SET status running, lock_token, locked_until = now + 6 min WHERE id IN (SELECT due queued jobs FOR UPDATE SKIP LOCKED LIMIT 20)
  T-->>C: 200 claimed N
  loop each claimed job
    T-)R: POST /internal/jobs/{id}/run (HMAC over the JSON body with lockToken)
    Note over T,R: The tick waits at most 10 s for each call to be accepted
    R->>DB: Check lock_token still current, else 409
    R->>H: Execute (max 300 s)
    alt success
      H->>DB: status succeeded
    else retryable failure
      H->>DB: attempts + 1, run_at = now + policy delay, status queued
    else attempts exhausted
      H->>DB: status dead, owner alert via NotificationService
    end
  end
  Note over DB: Jobs whose lock expired (crash or timeout) are claimed again by a later tick. Account status deleting blocks all claims.
  Note over T,H: Jobs created by an owner request also start at once with after() in that request, the tick is the safety net (CR-005)
```

## Knowledge file upload with Replace or Cancel (CR-009)

API-046, API-047, API-056, API-107 · US-058, US-060 · RULE-074, RULE-076, RULE-077, RULE-020, RULE-064 · EC-068, EC-069, EC-070, EC-072, EC-078, EC-087..EC-089 · built (CR-009, PR #41, #43); CR-014 identical-content branches to be built (DEF-032 fix)

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant R2 as Object storage
  participant J as Job runner
  O->>W: Knowledge, Files, Add knowledge file (access: all or chosen agents)
  W->>A: POST /documents/upload-url (purpose knowledge, filename, sha256, access)
  A->>DB: Per-account advisory lock, look for a live knowledge file with the same name (NFC, trimmed, case-insensitive)
  alt name held and no replaceDocumentId (EC-068, EC-072; CR-014: also when the sha256 is identical, EC-087)
    A-->>W: 409 DOCUMENT_NAME_EXISTS with existingDocument
    W->>O: "name already exists. Replace or Cancel?"
    alt Cancel
      Note over W,DB: Nothing uploaded, nothing changed
    else Replace
      W->>A: POST /documents/upload-url (same, replaceDocumentId = existing id)
      alt same sha256 as the file being replaced (CR-014, EC-087)
        A->>DB: Rename to the sent spelling if different, nothing else
        A-->>W: 200 same document, duplicate true, upload null
        W->>O: "replaced; the content was identical, nothing in your knowledge changed"
      else same sha256 as another live knowledge file (CR-014, EC-088)
        A-->>W: 200 that other document, duplicate true, upload null
        W->>O: "this content is already in your knowledge as name"
      else same sha256 as a knowledge file in the Trash (CR-014, EC-089)
        A->>DB: Restore it under the sent name, replaced file only to the Trash, its items relinked
        A-->>W: 200 restored document, duplicate true, upload null
      else new content
        A->>DB: New document awaiting_upload, replacesDocumentId set
        A-->>W: 201 signed PUT URL
      end
    end
  else name free, same sha256 as a live knowledge file (EC-023)
    A-->>W: 200 that document, duplicate true, upload null
    W->>O: "this content is already in your knowledge as name; nothing new added" (CR-015, DEF-037)
  else name free (files in the Trash hold no name)
    A->>DB: New document awaiting_upload with access
    A-->>W: 201 signed PUT URL
  end
  W->>R2: PUT file
  W->>A: POST /documents/{id}/complete
  A-->>W: 202, document.extract job
  J->>R2: GET file, check, extract text
  alt rejected, failed, or not uploaded within 1 hour (EC-069)
    J->>DB: New file rejected or expired, old file and its items unchanged
  else ready or no_text (EC-070)
    opt replacement
      J->>DB: document.replace job, old file only to the Trash, its kb_item and pending proposals re-linked to the new file with the same access
    end
    opt ready
      J->>DB: kb.from_document with the file's access, sections identical to items from this file skipped (DEV-103), changed and new ones checked (EC-078)
      J->>DB: New items, or proposals for duplicates and conflicts (RULE-020)
    end
  end
```

## Knowledge file access change (CR-009)

API-110, API-111 · US-059 · RULE-076, RULE-017, RULE-067 · EC-074, EC-075 · built (CR-009, PR #41, #43)

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant J as Job runner
  O->>W: Files tab, file, Agents, choose HR and Legal
  W->>A: PUT /documents/{id}/access (scope agents, agentIds)
  A->>A: Validate 1 to 20 existing agents, knowledge file only
  A->>DB: One transaction, set document access and document_agent rows
  A->>DB: Same transaction, every kb_item with source_document_id = id (live or in the Trash) and its pending proposals get the same scope and agents
  A-->>W: 200 access, kbItemsUpdated, proposalsUpdated
  opt the file is still being added (EC-074)
    J->>DB: kb.from_document reads the file's access for each new section, so later items get the new access
  end
  Note over A,DB: The next answer of every agent uses the new access (RULE-017 retrieval filter)
```

## In-chat knowledge question (CR-009)

API-041, API-112, API-058, API-100 · US-062 · RULE-078, RULE-016, RULE-017, RULE-020, RULE-024, RULE-025, RULE-069 · EC-076, EC-077, EC-079 · built (CR-009, PR #44); CR-010: the check is the job `kb.chat_check` after the turn, once per turn (DEV-111, DEV-112), and the Telegram card is sent by `telegram.kb_question` (DEV-113)

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app or Telegram
  participant A as API
  participant J as Job runner
  participant DB as Database
  participant GW as ModelGateway
  participant TG as Telegram
  O->>W: "@Finance VAT is now 5% for us"
  W->>A: POST /threads/{id}/messages (or Telegram webhook)
  A-->>W: 202
  J->>GW: Agent reply (as today)
  J->>DB: Store reply
  J->>DB: Duplicate and conflict check of the owner's statements against items Finance may use only (RULE-017), never file text (RULE-069)
  alt check cannot run (EC-079)
    J->>DB: Proposal origin chat, pending, no question shown
  else repeat or contradiction found
    J->>GW: Light model confirms conflict
    J->>DB: Proposal origin chat, flag, related item, source and answer message, expires in 7 days
    J->>W: Reply shows one card, one line per clash (up to 5), each with Keep old, Use new, Keep both (more wait on Suggestions)
    opt owner on Telegram
      J->>TG: One message, one row of three inline buttons per line (channel_action kind kb_question)
    end
  end
  O->>W: Use new
  W->>A: POST /kb/proposals/{id}/answer (choice use_new) or Telegram callback
  A->>DB: UPDATE proposal SET status accepted, choice WHERE status pending
  alt 0 rows (EC-077)
    A-->>W: 409 PROPOSAL_ALREADY_DECIDED, Telegram buttons removed
  else expired (EC-076)
    A-->>W: 410 PROPOSAL_EXPIRED
  else decided
    A->>DB: Insert kb_item source chat with the related item's access, old item to the Trash (use_new only)
    A-->>W: 200 proposal with choice, card and Telegram message updated
  end
```

## Undo after Move to Trash (CR-012)

API-038, API-050, API-055, API-077, API-082, API-092, API-039, API-107 · US-067 · RULE-079, RULE-064, RULE-075, RULE-077 · EC-080, EC-082, EC-083 · ADR-021 · to be built

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  O->>W: Move to Trash (confirm dialog, D-7)
  W->>A: DELETE /notes/{id} (or the item's Move to Trash endpoint)
  A->>DB: trashed_at = now, purge_at = +30 days (a pinned thread loses its pin, RULE-080)
  A-->>W: 204
  W->>O: Toast "Moved to the Trash" with Undo (6 s, paused on hover or focus)
  alt Undo within 6 s
    O->>W: Undo
    W->>A: POST /trash/note/{id}/restore (threads: POST /threads/{id}/restore)
    alt name now taken (knowledge file, EC-080)
      A-->>W: 409 DOCUMENT_NAME_EXISTS
      W->>O: Replace or Cancel dialog (Cancel leaves it in the Trash)
    else restored
      A->>DB: trashed_at = null (attachments with their thread, RULE-075)
      A-->>W: 204 / 200
      W->>O: Item back in the list, focus on it
    end
  else no Undo, or a newer toast replaces it (EC-082)
    W->>O: Toast closes, item stays in the Trash for 30 days
  end
```

## Undo of a permanent delete (CR-012)

API-066, API-030 · US-067 · RULE-079 · EC-081, EC-082 · ADR-021 · to be built

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  O->>W: Delete tracking task (confirm dialog)
  W->>W: Hide the task, hold the request (one pending delete per tab)
  W->>O: Toast "Task deleted" with Undo (6 s, paused on hover or focus)
  alt Undo within 6 s
    O->>W: Undo
    W->>W: Drop the held request, show the task again
    Note over A,DB: Nothing was sent, nothing changes
  else 6 s over, toast closed, or a newer toast (EC-082)
    W->>A: DELETE /scheduled-tasks/{id} (X-Requested-With, Origin)
    A->>DB: Delete task, runs and reported items, cancel queued runs
    A-->>W: 204
  else page left, tab closed or hidden (EC-081)
    W->>A: DELETE with keepalive (same headers and cookie)
    alt delivered
      A->>DB: Delete as above
    else offline or session ended
      Note over W,DB: Nothing deleted, the task shows again on the next visit
    end
  end
```

## Restore several Trash items (CR-012)

API-106, API-115 · US-068 · RULE-082, RULE-064, RULE-075, RULE-077 · EC-085 · to be built

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  O->>W: Tick items (or Select all on this page, at most 50), Restore selected
  W->>A: POST /trash/restore {items: [{type, id}, ...]}
  A->>A: Validate 1..50 items, drop repeats
  loop each item, own transaction
    alt thread
      A->>DB: Restore thread and its chat attachments (as API-039)
    else other type
      A->>DB: Restore as API-107 without replace
    end
    alt not in the Trash, past 30 days, name taken, attachment alone
      A->>A: Result not_found / gone / name_exists / conflict
    else
      A->>A: Result restored
    end
  end
  A-->>W: 200 {restored, results}
  W->>O: Toast "n items restored", list of items not restored with the reason
```

## Change password (CR-017)

API-122, API-121, API-124 · US-099 · RULE-092, RULE-096, RULE-089, RULE-090, RULE-066, RULE-094 · EC-124, EC-125, EC-141, EC-142, EC-152 · as built (slice B3)

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant Auth as Supabase Auth
  participant DB as Database
  participant M as Email provider
  O->>W: Settings, Security, Change password (current, new, confirm)
  W->>W: New and confirm must match (confirm is never sent)
  W->>A: POST /auth/password {currentPassword, newPassword}
  A->>DB: Lockout check (RULE-066)
  alt locked
    A-->>W: 423 AUTH_LOCKED, no code sent
  else not locked
    A->>Auth: Check current password (provider session kept server-side only)
    alt wrong current password
      A->>DB: login_attempt failed (counts to RULE-066)
      A-->>W: 401 INVALID_CREDENTIALS, no code sent
    else correct
      A->>A: Policy 8..64 characters, not the current one
      A->>A: Leaked-password check (Supabase or Pwned Passwords range, first 5 hash characters only)
      alt any rule fails
        A-->>W: 422 PASSWORD_TOO_WEAK with every reason (not counted)
      else policy passed
        A->>DB: auth_challenge password_change (encrypted provider session, keyed hash of the new password)
        alt app off
          A->>DB: auth_email_code change_password (hash only)
          A->>M: Send code at once (10 s timeout, no retry)
          alt send failed
            A->>DB: Close the attempt
            A-->>W: 503 EMAIL_CODE_NOT_SENT, nothing changed (EC-152)
          else sent
            A-->>W: 200 changeToken, methods [email], emailCodeSent true
          end
        else app on
          A-->>W: 200 changeToken, methods [totp, email], emailCodeSent false
          O->>W: Choose E-mail me a code or Use my app
          opt E-mail me a code
            W->>A: POST /auth/email-code {purpose change_password, changeToken}
            A->>M: Send code at once
            A-->>W: 200 sentTo (masked), expiresAt
          end
        end
        O->>W: Enter the code
        W->>A: POST /auth/password/confirm {changeToken, method, code, newPassword}
        alt code wrong
          A->>DB: login_attempt failed (counts to RULE-066)
          A-->>W: 401 MFA_CODE_INVALID
        else newPassword differs from step 1, or attempt expired
          A-->>W: 409 CONFLICT, start again (EC-141, EC-142)
        else ok
          A->>DB: BEGIN, claim the attempt (password_set_at; a second confirmation loses, 409, EC-125), use the code, enqueue job auth.revoke_sessions (in 30 s, dedupe per attempt), COMMIT
          A->>Auth: PUT /admin/users/{id} new password (SEC-031: PUT /user needs AAL2 when a factor is verified)
          alt provider refuses (4xx: weak_password pwned or length → 422; anything else → 503)
            A->>DB: Cancel the job; the attempt stays closed; no session ends, no alert
            A-->>W: 422 PASSWORD_TOO_WEAK or 503, start again
          else changed
            A->>DB: BEGIN, completed_at (exactly once), revoke every user_session incl. this one, close grants, challenges and codes
            A->>DB: activity_log password_changed, alert e-mail and in-app alert, cancel the job, COMMIT
            A-->>W: 200 signedOut true, cookie cleared
            W->>O: Password changed. Sign in with your new password
          end
          A->>Auth: Sign out the provider session of step 1
        end
      end
    end
  end
  Note over A,DB: If step 3 fails, or the provider's answer is unknown, the job auth.revoke_sessions (retries 15 s, 30 s, 60 s) runs the same transaction once (EC-124)
  Note over A,Auth: The provider's own "password changed" notice (API-123) raises no second alert within 10 minutes of the app's own change (DEV-160)
```

## Forgot password (CR-017)

API-125, API-126, API-127, API-128 · US-100 · RULE-095, RULE-090, RULE-091, RULE-092, RULE-096, RULE-066, RULE-094 · EC-133..EC-139, EC-152 · as built (slice B3)

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant Auth as Supabase Auth
  participant DB as Database
  participant M as Email provider
  O->>W: Sign-in page, Forgot password, e-mail address
  W->>A: POST /auth/password-reset {email}
  A-->>W: 202 always the same text at once; the work below runs after the answer (EC-133, TC-354)
  alt address is the account's verified address, not locked, limits allow
    A->>DB: auth_challenge password_reset, auth_email_code password_reset (hash only)
    A->>M: Send reset code (failure logged without the code, not shown)
  else any other case
    Note over A,DB: Nothing stored, nothing sent
  end
  O->>W: Enter the reset code
  W->>A: POST /auth/password-reset/verify {email, code}
  alt unknown address, wrong, expired or used code, or locked
    A->>DB: Wrong code for the account counts to RULE-066
    A-->>W: 401 MFA_CODE_INVALID (never 423, EC-135)
  else ok
    A-->>W: 200 resetToken (single use, 10 min), appCodeRequired
  end
  opt appCodeRequired (authenticator app on)
    O->>W: Enter the app code
    W->>A: POST /auth/password-reset/app-code {resetToken, code}
    A->>Auth: Admin generate_link magiclink (no e-mail sent), exchange the hashed token server-side
    A->>Auth: Challenge and verify the TOTP factor with that provider session
    A->>Auth: Sign the provider session out
    alt app code wrong
      A->>DB: login_attempt failed (counts to RULE-066)
      A-->>W: 401 MFA_CODE_INVALID
    else ok
      A->>DB: Mark the app code accepted on the reset attempt
      A-->>W: 204
    end
  end
  O->>W: New password twice
  W->>A: POST /auth/password-reset/complete {resetToken, newPassword}
  alt token expired or used, or app code missing when required
    A-->>W: 401 MFA_CODE_INVALID, start again (EC-136, EC-137)
  else policy fails (8..64, leaked, same as current)
    A-->>W: 422 PASSWORD_TOO_WEAK with every reason (EC-138)
  else ok
    A->>DB: BEGIN, claim the reset (password_set_at), enqueue job auth.revoke_sessions, COMMIT
    A->>Auth: Admin update password (PUT /admin/users/id)
    alt provider refuses
      A->>DB: Cancel the job, reopen the reset for another password
      A-->>W: 422 PASSWORD_TOO_WEAK
    else changed
      A->>DB: BEGIN, completed_at (exactly once), revoke every user_session, close grants and open attempts
      A->>DB: activity_log password_reset, alert e-mail and in-app alert, cancel the job, COMMIT
      A-->>W: 200 signedOut true
    end
    W->>O: Password reset. Sign in with your new password and a code
  end
  Note over W,Auth: Supabase's own reset e-mails stay refused by the Send Email Hook (API-123, C-15)
```

## Confirm whether a new password was saved (CR-018)

API-124, API-128, API-129 · US-102 · RULE-099, RULE-092, RULE-095, RULE-094 · EC-164..EC-169 · NFR-026 · to be built (PR #92, slice B3b).
Starts after the attempt was claimed with the job `auth.revoke_sessions` (as built in B3) and replaces the DEV-170 handling of an
unknown answer. Option A of CR-018 §3.6 (sealed copy) is drawn; the owner confirms it in CR-018 Q-6.

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant J as Job auth.password_save_check
  participant Auth as Supabase Auth
  A->>Auth: PUT /admin/users/{id} new password (time-out 8 s, P)
  alt stored (2xx)
    A->>DB: BEGIN, every session ends, activity, alert, cancel revoke job, COMMIT
    A-->>W: 200 saved
    W->>O: Password changed. Sign in with your new password
  else definite refusal
    A->>DB: Cancel the revoke job, change closed or reset reopened
    A-->>W: 422 PASSWORD_TOO_WEAK or 503 PASSWORD_NOT_SAVED
    W->>O: Your password was not changed. Try again
  else no answer (time-out, network, 5xx, 408, 409, 429)
    loop up to 2 more times, within 30 s (P)
      A->>Auth: PUT /admin/users/{id} the same new password (idempotent in effect)
    end
    alt a retry is stored
      A->>DB: Same as stored above
      A-->>W: 200 saved
    else refused for a reason the first call would also have hit (422, 400, 401, 403, 404)
      A->>DB: Same as refusal above
      A-->>W: 503 PASSWORD_NOT_SAVED
    else still no answer
      A->>DB: BEGIN, save_state pending, save_token_hash, save_deadline 24 h (P), pending_password sealed with the KEK (AES-256-GCM, AAD attempt and user), enqueue job (ids only), COMMIT
      A-->>W: 202 PasswordSavePending saveToken
      W->>O: We couldn't confirm the change yet
      loop every 10 s (P) while the page is open
        W->>A: POST /auth/password/save-status saveToken
        A-->>W: 200 pending
      end
      loop every 30 s for 10 min, then every 2 min (P), until an answer or the deadline
        J->>DB: Open the sealed copy (memory only)
        J->>Auth: PUT /admin/users/{id} the same new password
      end
      alt stored
        J->>DB: BEGIN, save_state saved WHERE save_state pending (only one winner), every session ends, activity, alert, pending_password null, COMMIT
        W->>A: POST /auth/password/save-status
        A-->>W: 200 saved
        W->>O: Password changed. Sign in with your new password
      else refused (trusted)
        J->>DB: BEGIN, save_state not_saved WHERE save_state pending, pending_password null, in-app notice (change) or reset reopened, COMMIT
        A-->>W: 200 not_saved
        W->>O: Your password was not changed. Try again
      else deadline reached, still no answer
        J->>DB: pending_password null, ending as decided in CR-018 Q-7 (recommended: every session ends, e-mail)
      end
    end
  end
  Note over A,DB: While pending, API-122 and API-128 of the same person answer 409 PASSWORD_SAVE_PENDING, sign-in is unchanged
  Note over A,Auth: Supabase's "password changed" notice (API-123) during the pending save and up to 10 minutes after the result raises no second alert (DEV-160)
```

---

# Wave C flows (CR-020, proposed, to be built in slices C1..C7)

Revision 3 (owner decisions of 2026-12-18): one EU deployment, two hosts, no Google or Microsoft sign-in, no hand-off and no
calls between regions. Participants for Wave C: **O** = the person using the web app, **W** = the web app in the browser,
**A** = route handlers on the customer host `APP_HOST`, **AD** = route handlers on the admin host `ADMIN_HOST` (same Vercel
project, a host guard picks the routes), **DB** = the EU Postgres (roles `msq_app`, `msq_staff`, `msq_global`, `msq_system`),
**Auth** = Supabase Auth, **M** = e-mail provider, **J** = job runner, **AI** = the customer's AI provider, **T** = the platform
search provider (Tavily behind an adapter). ADRs: ADR-022 (isolation), ADR-023 (accounts), ADR-027 (staff), ADR-028
(knowledge access), ADR-029 (catalogue), ADR-032 (lifecycle), ADR-033 (Logs), ADR-037 (EU only), ADR-038 (hosts and sessions),
ADR-039 (sign-up), ADR-040 (plans and trials), ADR-041 (web search).

<a id="wave-c-sign-up"></a>
## Sign-up with e-mail and password (CR-020 revision 3)

API-130, API-131 · US-103, US-114, US-127 · RULE-100, RULE-101, RULE-119, RULE-120, RULE-132, RULE-090 · EC-170, EC-172, EC-174

```mermaid
sequenceDiagram
  autonumber
  actor O
  participant W
  participant A
  participant DB
  participant Auth
  participant M
  O->>W: Language, e-mail, password, terms (as a user only, CR-021; no region choice, EU only)
  W->>A: POST /auth/sign-up (botToken)
  A->>A: Rate limit 5/hour per IP, bot check, RULE-097 password, fields
  alt e-mail already has a login (EC-170)
    A->>M: "Someone tried to sign up with your address" (no code)
    A-->>W: 202 SignUpAccepted (decoy token, same body and timing)
  else Supabase user exists but no login (SEC-061)
    A->>Auth: delete that user, delete its pending row, then continue as a new e-mail
  else new e-mail
    A->>Auth: Admin createUser (email_confirm false, random password, no sign-in possible)
    A->>DB: identity.signup_pending (24 h), sign_up code hash (RULE-090)
    A->>M: 6-digit sign_up code (never in a response or log, RULE-094)
    A-->>W: 202 SignUpAccepted
  end
  O->>W: Code from the e-mail
  W->>A: POST /auth/sign-up/verify
  alt wrong, expired, used or decoy
    A-->>W: 401 MFA_CODE_INVALID (same answer)
  else code correct
    A->>Auth: Admin update: e-mail confirmed, real password set
    A->>DB: BEGIN identity.login, terms_acceptance, account (region eu, state read_only, no subscription), owner membership, member profile, settings, catalogue agent rows, user_session (active_account_id), COMMIT
    A-->>W: 201 SignedIn, cookie __Host-msq_session
    Note over A,DB: CR-021: the same transaction starts the trial of the personal account (ADR-040 §7) when the switch is on and the conditions of RULE-120 hold. Not for a sign-up from an invitation
    W->>O: Account home; the banner "This account is waiting for activation" only when the trial did not start (RULE-120)
  end
  Note over A,DB: If the transaction fails nothing is kept and the person can try again, there is no saga (ADR-039). Activation by staff starts the trial (wave-c-plans-trials)
```

<a id="wave-c-social-sign-in"></a>
## Google or Microsoft sign-in (deferred, not in Wave C)

The owner decided on 2026-12-18 that there is no SSO at launch (ADR-039). API-132..API-134 and API-141..API-143 are deferred;
their ids stay reserved. Sign-in stays e-mail and password, then the e-mailed code or, when the person turned the authenticator
app on, their choice of the app code or the e-mailed code (CR-017).

<a id="wave-c-invitation"></a>
## Invitation: invite, accept, and failure paths (CR-020)

API-153, API-139, API-140 · US-107 · RULE-108, RULE-124, RULE-132 · EC-186..EC-191, EC-232

```mermaid
sequenceDiagram
  autonumber
  actor Admin as Owner or admin
  participant W
  participant A
  participant DB
  participant M
  actor I as Invited person
  Admin->>W: Invite e-mail, role
  W->>A: POST /account/invitations (X-Account-Id, Idempotency-Key)
  A->>DB: BEGIN withAccountContext, pg_advisory_xact_lock(account)
  alt no live subscription (trial or plan ended, SEC-074)
    A-->>W: 403 SUBSCRIPTION_INACTIVE
  else already a member
    A-->>W: 409 ALREADY_MEMBER
  else open invitation exists
    A-->>W: 409 INVITATION_PENDING (use Resend)
  else members + open invitations >= plan seats
    A-->>W: 422 SEAT_LIMIT_REACHED
  else plan invitations per day used (trial 5)
    A-->>W: 429 INVITATION_LIMIT_REACHED
  else ok
    A->>DB: invitation (token SHA-256, expires 3 days), COMMIT
    A->>M: e-mail with the link (token only in the link)
    A-->>W: 201 Invitation
  end
  I->>W: opens the link
  W->>A: GET /invitations/{token}
  A->>DB: app.invitation_preview(token hash) (definer, msq_global)
  alt not found, expired, cancelled, superseded, used, account deactivated or deleting
    A-->>W: 410 INVITATION_INVALID "Ask your admin for a new one"
  else valid
    A-->>W: 200 organization name, role, masked e-mail
  end
  I->>W: Accept (signs in or signs up first, no account type asked)
  W->>A: POST /invitations/{token}/accept
  alt signed-in e-mail differs
    A-->>W: 403 INVITATION_EMAIL_MISMATCH (masked address)
  else same e-mail
    A->>DB: UPDATE invitation SET accepted_at WHERE accepted_at IS NULL AND cancelled_at IS NULL AND expires_at > now()
    alt 0 rows
      A-->>W: 410 INVITATION_INVALID
    else claimed
      A->>DB: seat re-check under the lock, membership (role), member profile, notice to the inviter, user_session.active_account_id = the organization, COMMIT
      A-->>W: 200 ActiveAccountResult (the web app reloads its data)
    end
  end
```

<a id="wave-c-account-switch"></a>
## Account menu and switch (CR-020 revision 3)

API-135, API-137 · US-105 · RULE-104, RULE-105 · EC-183, EC-184

```mermaid
sequenceDiagram
  autonumber
  actor O
  participant W1 as Tab 1
  participant W2 as Tab 2
  participant A
  participant DB
  O->>W1: Open the account menu
  W1->>A: GET /me/accounts
  A->>DB: app.my_accounts() (definer: memberships of the session user, names, roles, subscription status)
  A-->>W1: 200 AccountMenu (last used first, pending invitations)
  O->>W1: Choose organization B
  W1->>A: POST /me/active-account accountId B
  A->>DB: membership of U in B active? then user_session.active_account_id = B, login.last_account_id = B
  A-->>W1: 200 ActiveAccountResult, the page reloads its data for B
  W2->>A: POST /notes (X-Account-Id A, page still loaded for A)
  A->>DB: session active_account_id = B
  A-->>W2: 409 ACCOUNT_SWITCHED "You switched account in another tab. Reload the page." (EC-184)
  Note over W1,A: No new sign-in, no hand-off and no second cookie: one customer session on one host (ADR-038 §2)
```

<a id="wave-c-account-context"></a>
## A request with account context, idle sign-out, and why a forgotten filter cannot leak (CR-020)

Every customer endpoint (API-001..API-129 in Wave C, API-146..API-166, API-210, API-211) · US-105, US-121, US-127 · RULE-065, RULE-105, RULE-109, RULE-126, RULE-132 · NFR-032 · EC-184, EC-185, EC-232

```mermaid
sequenceDiagram
  autonumber
  participant W
  participant A as Customer route handler
  participant MW as Host, session and context guard
  participant DB as Postgres (role msq_app)
  W->>A: POST /notes (cookie __Host-msq_session, X-Account-Id A)
  A->>MW: resolve session
  MW->>MW: Host = APP_HOST? (an /admin or /staff path here answers 404)
  MW->>DB: app.user_session_by_token(hash) (definer, ids and times only)
  alt no activity for 30 minutes (RULE-065) or 12 hours since sign-in
    MW-->>W: 401 SESSION_IDLE_TIMEOUT or 401 UNAUTHENTICATED
  else X-Account-Id differs from active_account_id
    MW-->>W: 409 ACCOUNT_SWITCHED
  else account state forbids the action (ADR-032 guard)
    MW-->>W: 403 ACCOUNT_READ_ONLY / ACCOUNT_DEACTIVATED / ACCOUNT_DELETING
  else a write and no live subscription (trial or plan ended, ADR-040)
    MW-->>W: 403 SUBSCRIPTION_INACTIVE (EC-232)
  else ok
    A->>DB: BEGIN, set_config('app.user_id', U, true), set_config('app.account_id', A, true)
    DB->>DB: app.current_account(): membership of U in A active? state allowed? else NULL
    alt membership ended (removed or left)
      DB-->>A: current_account() is NULL
      A-->>W: 403 MEMBERSHIP_ENDED (EC-185)
    else member
      A->>DB: SELECT * FROM thread ORDER BY updated_at (bug: no account filter)
      DB->>DB: RLS: account_id = app.current_account() AND (owner_user_id IS NULL OR owner_user_id = app.current_user_id())
      DB-->>A: only A's rows, only U's private threads
      A->>DB: last_seen_at = now() (only for requests the person made, not background polling), COMMIT
      A-->>W: 200
    end
  end
  Note over W,A: The web app shows "You will be signed out in 2 minutes" after 28 idle minutes, Stay signed in sends one request
  Note over A,DB: A tenant query outside withAccountContext() throws TENANT_CONTEXT_MISSING (500, recorded in Logs) and reads nothing, msq_app has no BYPASSRLS
  Note over A,DB: The two-account test harness runs every endpoint as account B and asserts zero rows of account A (NFR-032)
```

<a id="wave-c-staff-sign-in"></a>
## Staff sign-in, re-authentication and the 2-hour limit on the admin host (CR-020 revision 3; authenticator app only since revision 3b)

API-198, API-199, API-201..API-203 · US-128, US-135 · RULE-133, RULE-134, RULE-137, RULE-065, RULE-066, RULE-089 · EC-236, EC-237, EC-241, EC-248 · D-W1, D-R2, SEC-055, SEC-066, SEC-080, SEC-086 · revision 3d: separate staff identities (ADR-042)

```mermaid
sequenceDiagram
  autonumber
  actor S as Staff member
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB
  S->>W: admin host sign-in page, e-mail and password
  W->>AD: POST /admin/auth/sign-in (Sec-Fetch-Site same-origin, Origin = ADMIN_ORIGIN)
  AD->>DB: Host = ADMIN_HOST? rate limit 10/min per IP, platform.staff_lockout for the keyed e-mail hash (separate from the customer counter)
  alt e-mail locked (5 failures in 15 min, known or unknown e-mail)
    AD-->>W: 423 AUTH_LOCKED
  end
  AD->>DB: platform.staff by email_norm, platform.staff_credential (never identity.login, never Supabase Auth)
  AD->>AD: Argon2id verify with the keyring pepper (a dummy hash for an unknown e-mail)
  alt wrong password, unknown e-mail or removed staff member
    AD->>DB: staff_lockout failures +1 for the e-mail
    AD-->>W: 401 INVALID_CREDENTIALS (constant minimum time, never LOGIN_DEACTIVATED)
  else app not enrolled (set-up unfinished or reset)
    AD-->>W: 403 AUTHENTICATOR_APP_REQUIRED, ask the platform owner for a new set-up link (EC-241)
  else app enrolled
    opt hash parameters or KEK version old
      AD->>DB: re-hash with the current parameters
    end
    AD-->>W: 200 SignInChallenge methods [totp, backup_code], emailCodeSent false (no e-mail is sent)
  end
  S->>W: authenticator app code
  W->>AD: POST /admin/auth/mfa/verify method totp
  alt method email
    AD-->>W: 400 VALIDATION_FAILED (no e-mailed code for staff sign-in, D-R2)
  else wrong code, or a step not newer than last_used_step (replay)
    AD->>DB: staff_lockout failures +1
    AD-->>W: 401 MFA_CODE_INVALID
  else correct (RFC 6238, secret opened with the keyring, window 1 step)
    AD->>DB: update staff_totp_factor set last_used_step where last_used_step < step (one winner)
    AD->>DB: re-read platform.staff (active, app_enrolled_at set)
    AD->>DB: platform.staff_session (staff_id, token hash, idle 30 min, expires now()+2 h), audit staff.sign_in
    AD-->>W: 200 StaffSession, cookie __Host-msq_staff (SameSite=Strict, Path=/, no Domain)
  end
  Note over W,AD: The customer cookie __Host-msq_session belongs to APP_HOST only and is never sent here. The same e-mail may also be a customer login, a separate identity with its own password, app, codes and lock (EC-236, EC-248)
  W->>AD: GET /admin/accounts (cookie __Host-msq_staff)
  AD->>DB: platform.staff_session_by_token: idle under 30 min, before expires_at, not enrolment-only?
  AD->>DB: platform.staff row re-read: active? permission accounts.view?
  AD-->>W: 200
  S->>W: Add a sub-admin (powerful action)
  W->>AD: POST /admin/staff (no X-Reauth-Token)
  AD-->>W: 403 REAUTH_REQUIRED
  W->>AD: POST /admin/auth/reauthenticate (staff password and staff app code, method totp)
  AD->>DB: staff_reauth bound to this staff_session (5 min), expires_at unchanged
  AD-->>W: 200 ReauthResponse
  W->>AD: POST /admin/staff (X-Reauth-Token)
  AD-->>W: 201 invitation created, set-up link e-mailed (see wave-c-staff-onboarding)
  Note over W,AD: Two hours after the staff sign-in the next call answers 401 UNAUTHENTICATED, whatever the activity, the page asks for password and app code again and keeps the unsaved form (EC-237)
  Note over AD,DB: A change to a staff row (role, permissions, removal, app reset) or a staff password reset deletes that person's staff sessions at once (ADR-038 §3), a customer password change never does (ADR-042)
```

<a id="wave-c-staff-onboarding"></a>
## Staff onboarding: one-time set-up link, new password, first-set-up code, mandatory app enrolment; app reset (CR-020 revision 3b)

API-181, API-214..API-218, API-200, API-203 · US-130, US-131 · RULE-134, RULE-137, RULE-097, RULE-098, RULE-090 · EC-240, EC-241, EC-242, EC-244, EC-248, EC-250 · D-R2, SEC-086 · revision 3d: separate staff identity, a new secret at every enrolment (ADR-042)

```mermaid
sequenceDiagram
  autonumber
  actor PO as Platform owner
  actor N as New sub-admin
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB
  participant M as Mail service
  PO->>AD: POST /admin/staff (e-mail, role, reason, X-Reauth-Token from API-201)
  AD->>DB: platform.staff_invitation purpose invitation (token SHA-256, expires now()+24 h P, an open link for the same e-mail superseded), audit staff.invite
  AD->>M: e-mail with https://ADMIN_HOST/setup/token (single use)
  AD-->>PO: 201 StaffMember status invited
  N->>W: opens the link (page navigation, Referrer-Policy no-referrer, path redacted in logs)
  W->>AD: GET /setup/token (page)
  alt link unknown, expired, used or superseded (EC-240)
    AD-->>W: page "This link is no longer valid. Ask the platform owner for a new one"
  else valid
    AD-->>W: form: new password, confirm new password
  end
  N->>W: new password twice
  W->>AD: POST /admin/auth/setup (setupToken, newPassword, confirmPassword)
  alt password rules fail or the two differ
    AD-->>W: 422 PASSWORD_TOO_WEAK with every reason (RULE-097, RULE-098), link still unused
  else link no longer valid
    AD-->>W: 410 INVITATION_INVALID
  else ok
    AD->>DB: link used (conditional update), set-up attempt 15 min P with a keyed hash of the new password
    AD->>M: one-time staff_setup code (RULE-090), confirms this first set-up only
    AD-->>W: 202 StaffSetupChallenge
  end
  N->>W: e-mailed code (resend with POST /admin/auth/email-code purpose staff_setup)
  W->>AD: POST /admin/auth/setup/verify (setupChallengeToken, code, newPassword again)
  alt wrong or expired code
    AD-->>W: 401 MFA_CODE_INVALID (5 wrong codes end the attempt, a new link is needed)
  else ok
    AD->>DB: one transaction: platform.staff row (own staff id, app_enrolled_at null), staff_credential Argon2id hash with the keyring pepper, enrolment-only staff_session (at most 30 min P), audit staff.setup_done
    Note over AD,DB: No Supabase user is created or changed, a customer login with the same e-mail keeps its password, app, codes and sessions (revision 3d, EC-248)
    AD-->>W: 201 StaffSession enrolmentOnly true
  end
  W->>AD: GET /admin/accounts (enrolment-only session)
  AD-->>W: 403 AUTHENTICATOR_APP_REQUIRED (no portal access until enrolled)
  W->>AD: POST /admin/auth/app/enrol
  AD->>DB: new staff_totp_factor with a new 160-bit random secret sealed with the keyring (unverified factors removed first)
  AD-->>W: 200 QR code, issuer "product Admin" (shown once, never logged, always a new secret)
  N->>W: first app code
  W->>AD: POST /admin/auth/app/enrol/confirm (factorId, code)
  alt wrong code
    AD-->>W: 401 MFA_CODE_INVALID (5 wrong codes end the enrolment P)
  else ok
    AD->>DB: verify the code against the new factor, verified_at and last_used_step set, staff.app_enrolled_at, 10 staff backup codes, revoke the enrolment-only session, new normal staff_session (idle 30 min, 2 h), audit staff.app_enrolled
    AD-->>W: 200 StaffSession, the admin portal opens
  end
  Note over N,AD: If N leaves before enrolling, API-198 later answers 403 AUTHENTICATOR_APP_REQUIRED and the platform owner sends a new link (EC-241). Revision 3d: the customer login with the same e-mail is separate and may switch its own app off (EC-242 changed)
  PO->>AD: POST /admin/staff/{staffId}/authenticator-reset (reason, X-Reauth-Token), the sub-admin lost the phone
  AD->>DB: delete every staff_totp_factor row and staff backup code of the sub-admin (the old secret is gone), app_enrolled_at null, revoke the sub-admin's staff sessions, open link superseded, staff_invitation purpose reenrol (24 h P), audit staff.app_reset
  AD->>M: e-mail with the new set-up link, then the same steps as above (new password, e-mailed code, new app with a new QR code)
  AD-->>PO: 200 StaffMember status app_pending
  Note over PO,AD: The platform owner's own row cannot be reset through the API (409 PLATFORM_OWNER_PROTECTED). Revision 3c: he recovers a lost app with a backup code and replaces it himself (wave-c-backup-codes), the runbook with the migration role is only the last resort (EC-244)
```

<a id="wave-c-backup-codes"></a>
## Backup codes: shown once, used instead of the app code, a new set, the platform owner's lost app (CR-020 revision 3c)

API-117..API-119, API-217, API-003, API-199, API-201, API-216, API-219..API-222 · US-133, US-134, US-135 · RULE-136, RULE-134, RULE-137, RULE-066, RULE-094 · EC-244..EC-247, EC-250 · owner answer to Q-10 (2026-12-18); revision 3d: customer codes in identity.mfa_backup_code, staff codes in platform.staff_backup_code (separate sets, separate HMAC labels)

```mermaid
sequenceDiagram
  autonumber
  actor P as Person (customer or staff)
  participant W as Browser
  participant A as API (customer or admin host)
  participant DB
  participant Auth
  participant M as Mail service
  P->>W: confirm the app with its first code
  W->>A: POST /auth/mfa/enable/confirm (customer) or /admin/auth/app/enrol/confirm (staff)
  A->>Auth: verify the new factor (customer: Supabase, staff: our staff_totp_factor, no Supabase call)
  A->>DB: lock the login (customer) or staff row, delete the old set of that identity only, insert 10 HMAC hashes with a new set_id
  A-->>W: 200 with backupCodes (10 codes, shown once, no-store), never returned again
  Note over P,W: Later the phone is lost
  P->>W: password, then "Use a backup code" (typed by hand, never sent automatically)
  W->>A: POST /auth/mfa/verify or /admin/auth/mfa/verify method backup_code
  A->>DB: HMAC of the normalised code, constant-time compare with the unused hashes of this identity only (a customer code never matches a staff hash)
  alt no match, already used or from an old set
    A->>DB: failed attempt +1 (RULE-066 numbers on the lockout counter of that host)
    A-->>W: 401 MFA_CODE_INVALID
  else match
    A->>DB: update used_at where used_at is null (one winner), session created
    alt customer host
      A->>DB: login_activity mfa_backup_code_used
    else admin host (staff code)
      A->>DB: staff audit staff.backup_code_used (the platform owner sees it)
    end
    A->>M: alert e-mail "A backup code was used ... n codes are left" (sent whatever the notification choices)
    A-->>W: 200 session (admin host: signedInWithBackupCode true)
  end
  P->>W: replace my app (staff) or switch the app off and on (customer)
  W->>A: POST /admin/auth/reauthenticate (password and another backup code)
  A-->>W: 200 X-Reauth-Token (5 min)
  W->>A: POST /admin/auth/app/enrol, then /enrol/confirm with factorId (X-Reauth-Token)
  A->>DB: new staff factor (new secret) verified, every other staff factor deleted
  A->>DB: new backup-code set, audit staff.app_replaced
  A->>M: alert e-mail "your authenticator app was replaced"
  A-->>W: 200 with the new backupCodes
  P->>W: make new codes (Settings, Security)
  W->>A: POST /auth/mfa/backup-codes or /admin/auth/backup-codes (X-Reauth-Token)
  alt no fresh re-authentication, app off, or an enrolment-only staff session
    A-->>W: 403 REAUTH_REQUIRED, 409 CONFLICT, or 403 AUTHENTICATOR_APP_REQUIRED
  else ok
    A->>DB: same replace transaction, old set stops working at once
    A-->>W: 200 BackupCodeSet (shown once)
  end
  Note over A,DB: Switching the app off (customer host), a platform-owner reset of a sub-admin (API-218) and the EC-119 repair delete the factor and every code of that identity in the same transaction (EC-247), switching on again always shows a new QR code and a new set, the old entry is refused (EC-250). The platform owner's migration-role runbook is used only when both the app and every code are lost (EC-244)
```

<a id="wave-c-staff-password-reset"></a>
## Staff password change and forgotten-password reset on the admin host (CR-020 revision 3d)

API-223, API-224, API-225, API-201, API-218 · US-135 · RULE-137, RULE-134, RULE-136, RULE-066, RULE-090, RULE-097, RULE-098 · EC-249, EC-251 · ADR-042 §5

```mermaid
sequenceDiagram
  autonumber
  actor S as Staff member
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB
  participant M as Mail service
  S->>W: Security, change my staff password
  W->>AD: POST /admin/auth/reauthenticate (staff password and staff app code or staff backup code)
  AD-->>W: 200 X-Reauth-Token (5 min, bound to this staff session)
  W->>AD: POST /admin/auth/password (newPassword, confirmPassword, X-Reauth-Token)
  alt rules fail (RULE-097, RULE-098, same as current staff password)
    AD-->>W: 422 PASSWORD_TOO_WEAK with every reason
  else ok
    AD->>DB: one transaction: new Argon2id hash in staff_credential, revoke every other staff session, audit staff.password_changed
    AD->>M: alert e-mail "your staff password was changed"
    AD-->>W: 204 (this session continues, the customer login of the same e-mail is untouched, EC-249)
  end
  Note over S,W: Later the staff member forgets the staff password
  S->>W: Forgot password on the admin host, e-mail
  W->>AD: POST /admin/auth/password-reset (email)
  AD->>DB: active staff member with an enrolled app and not locked?
  opt yes
    AD->>DB: staff_password_reset (code hash, 15 min P, an open one superseded)
    AD->>M: one-time staff_reset code (RULE-090)
  end
  AD-->>W: 202 StaffPasswordResetChallenge (same answer and timing for every e-mail)
  S->>W: e-mailed code, authenticator app code (or a staff backup code), new password twice
  W->>AD: POST /admin/auth/password-reset/complete
  alt any part wrong, challenge expired, used or dummy
    AD->>DB: staff_lockout failures +1, reset attempts +1 (5 end it)
    AD-->>W: 401 MFA_CODE_INVALID (the mailbox alone is never enough)
  else password rules fail
    AD-->>W: 422 PASSWORD_TOO_WEAK
  else ok
    AD->>DB: one transaction: new Argon2id hash, reset consumed, backup code consumed if used, revoke every staff session, audit staff.password_reset
    AD->>M: alert e-mail "your staff password was reset"
    AD-->>W: 204, sign in again with API-198 and API-199
  end
  Note over S,AD: Without the app and without a staff backup code the reset cannot succeed: the platform owner resets the staff login (API-218, new link, new password, new app). The platform owner himself uses the last-resort runbook (EC-251)
```

<a id="wave-c-staff-pages"></a>
## Staff opens an account and activates it (CR-020)

API-167, API-169, API-172 · US-114, US-116, US-127 · RULE-115..RULE-117, RULE-120, RULE-132 · EC-204, EC-210

```mermaid
sequenceDiagram
  autonumber
  actor S as Sub-admin (account_manager)
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB as DB (role msq_staff)
  participant M
  S->>W: Admin portal, Accounts
  W->>AD: GET /admin/accounts?q=
  AD->>DB: staff session valid, platform.staff row and permission accounts.view (every call)
  AD-->>W: 200 DirectoryPage (ids, type, state, subscription, dates, name)
  S->>W: Open account X
  W->>AD: GET /staff/accounts/X
  AD->>DB: BEGIN, INSERT staff audit account.view
  alt audit cannot be written
    AD-->>W: 503 SERVICE_UNAVAILABLE, nothing shown (fail closed)
  else written
    AD->>DB: SELECT FROM staff_view.account_summary WHERE id = X (no grant on content tables), COMMIT
    AD-->>W: 200 metadata, plan, subscription and counts only
  end
  S->>W: Activate, reason
  W->>AD: POST /staff/accounts/X/state active, reason (Sec-Fetch-Site same-origin)
  AD->>AD: permission accounts.state? reason 1..500?
  AD->>DB: BEGIN staff_view.set_account_state(X, active, reason) definer: allowed transition? subscription trial from the default trial plan (ADR-040 §4), audit before/after, COMMIT
  AD->>M: e-mail the owner with the trial end date, in-app notice (RULE-120, RULE-132)
  AD-->>W: 200
  Note over S,AD: A staff cookie on a customer path, or a sub-admin asking for content: 404 or 403, logged as permission.refused or content.refused
```

<a id="wave-c-knowledge-access"></a>
## Platform owner opens a customer's knowledge (CR-020 revision 3)

API-201, API-174, API-175, API-176, API-177 · US-123 · RULE-130, RULE-117 · NFR-039 · EC-226..EC-229 · D-W4

```mermaid
sequenceDiagram
  autonumber
  actor PO as Platform owner
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB as DB (role msq_staff)
  PO->>W: Account X, Open knowledge, reason
  W->>AD: POST /admin/auth/reauthenticate (password and code)
  AD-->>W: 200 ReauthResponse (5 min, bound to the staff session)
  W->>AD: POST /admin/knowledge-access accountId, reason (X-Reauth-Token)
  alt login is not platform_owner or differs from PLATFORM_OWNER_USER_ID
    AD->>DB: audit permission.refused
    AD-->>W: 403 FORBIDDEN (EC-227)
  else reason empty after trimming
    AD-->>W: 422 REASON_REQUIRED (EC-229)
  else allowed
    AD->>DB: BEGIN audit knowledge.access_start (reason), platform.knowledge_grant (15 min, staff_session_id), COMMIT
    AD-->>W: 201 KnowledgeAccessGrant
  end
  W->>AD: GET /staff/knowledge/items?grantId
  AD->>DB: BEGIN audit knowledge.list, staff_view.knowledge_read(grant, staff session, X, 'list')
  DB->>DB: grant valid, not expired, same staff session, user = platform owner?
  alt grant unknown, expired, revoked or from another staff session
    AD-->>W: 403 FORBIDDEN (logged)
  else valid
    DB-->>AD: titles of private and shared knowledge items and names of knowledge files only, COMMIT
    AD-->>W: 200 StaffKnowledgeList
  end
  PO->>W: Open one item or file
  W->>AD: GET /staff/knowledge/items/{id}?grantId
  AD->>DB: audit knowledge.item_open (item id, reason), knowledge_read(..., 'item', id)
  alt id is a message, chat attachment, chat file or meeting (EC-228)
    DB-->>AD: refused
    AD->>DB: audit content.refused
    AD-->>W: 403 FORBIDDEN
  else knowledge item (private or shared)
    DB-->>AD: item (read-only, nothing changes, EC-226)
    AD-->>W: 200
  end
  Note over AD,DB: Sub-admins cannot even ask: no permission value exists (check constraint). The access log is private to the platform owner (API-184), the terms hold one general sentence (RULE-130). No hidden or unlogged path exists
```

<a id="wave-c-plans-trials"></a>
## Plans, trial start, trial end and manual plan change (CR-020 revision 3)

API-204..API-207, API-226, API-227, API-172 · US-127 · RULE-132, RULE-120, RULE-124 · EC-232, EC-233 · SEC-074

```mermaid
sequenceDiagram
  autonumber
  actor PO as Platform owner
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB
  participant J
  participant M
  actor Own as Account owner
  PO->>W: Plan settings, Trial individual: 14 days, agents, storage, tasks, platform searches 300, tokens per month
  W->>AD: PATCH /admin/plans/{planId}
  AD->>DB: platform.plan updated (new trials use it, running trials keep their end date), audit plan.change
  AD-->>W: 200 Plan
  PO->>W: Switch "Start new accounts automatically" on or off, reason (CR-021)
  W->>AD: PATCH /admin/settings
  AD->>DB: platform.setting updated, audit setting.change (before/after, reason)
  AD-->>W: 200 PlatformSettings
  Note over AD,DB: Staff activation (wave-c-staff-pages) creates account_subscription status trial, ends_at = now() + trial days
  loop maintenance.hourly
    J->>DB: subscriptions with ends_at in 3 days or 1 day, not yet reminded
    J->>M: "Your trial ends on (date)" to the account owner
    J->>DB: subscriptions with status trial or active and ends_at <= now()
    J->>DB: status ended, pause scheduled tasks of the account (EC-233)
    J->>M: "Your trial ended, reading and export still work" to the owner
  end
  Own->>Own: next write in the app
  Note over Own,DB: The guard checks ends_at at request time too, so a missed job never lets an ended trial act: 403 SUBSCRIPTION_INACTIVE (EC-232), agents answer ACCOUNT_NOT_ACTIVE
  PO->>W: Account X, Subscription: plan Organization, or extend the trial, reason
  W->>AD: PUT /admin/accounts/X/subscription (manual until Wave D payments)
  AD->>DB: BEGIN account_subscription updated, audit subscription.change (before/after, reason), COMMIT
  AD->>M: e-mail the owner
  AD-->>W: 200 SubscriptionSummary
```

<a id="wave-c-team"></a>
## Create a team by paying for it, places and their limits (CR-021)

API-228..API-232, API-153 · US-136, US-137 · RULE-138, RULE-139, RULE-140 · EC-256..EC-260, EC-262 · SEC-091

```mermaid
sequenceDiagram
  autonumber
  actor Own as Owner
  participant W
  participant A
  participant DB
  participant P as Payment provider
  participant M
  Own->>W: "Create a team"
  W->>A: GET /plans?accountType=organization
  A-->>W: 200 offered plans (places, limits of the member plan)
  Own->>W: Name, description, plan with 5 places
  W->>A: POST /me/plan-orders (team name, description, planId)
  alt the person already owns a team (EC-256)
    A-->>W: 409 TEAM_ALREADY_OWNED
  else
    A->>DB: plan_order open (no account is created)
    A-->>W: 201 address of the payment page
    Own->>P: Pays
    P->>A: Signed confirmation
    A->>DB: BEGIN order locked, organization active, owner membership, subscription, 5 places, the owner takes one, order paid, COMMIT
    A->>M: "Your team is ready"
  end
  Note over P,DB: Same confirmation again: the order is closed, nothing happens. Failed or no payment: no team exists
  Own->>W: Invite Ali with the plan Basic
  W->>A: POST /account/invitations (memberPlanId)
  alt no free place (EC-257)
    A-->>W: 422 SEAT_LIMIT_REACHED
  else
    A->>DB: seat lock, the place keeps the invitation
    A->>M: invitation e-mail
  end
  Note over A,DB: Ali works: before each AI call tokens of his place < limit, after it account_place_usage + tokens
  Note over A,DB: Ali leaves: user_id of the place becomes null, account_place_usage stays (EC-258)
```

<a id="wave-c-web-search"></a>
## Web search in a reply: provider search, platform search and the monthly limit (CR-020 revision 3)

API-211, API-210, API-209, API-208 · US-125, US-126, US-132 · RULE-131, RULE-135, RULE-013, RULE-069 · EC-234, EC-235 · D-R1, SEC-078

```mermaid
sequenceDiagram
  autonumber
  actor O
  participant W
  participant A
  participant DB
  participant AI as AI provider (customer's key)
  participant T as Platform search (Tavily adapter)
  O->>W: Question to agent G
  W->>A: POST /threads/{id}/messages
  A->>DB: agent.web_search_mode (auto by default), model capabilities
  alt mode off
    A->>AI: request without web search
  else provider mode, or auto and the provider supports built-in search (Anthropic, OpenAI)
    A->>AI: request with the provider web search tool (max uses per turn, P)
    alt provider refuses search (disabled by the customer's organization, EC-235)
      AI-->>A: 400 web search not allowed
      A->>A: auto mode: continue as platform search, provider mode: answer without search and say so
    else ok
      AI-->>A: answer with citations (searches billed on the customer's key)
      A->>A: RULE-069: no state-changing tool call after a search result in this turn
    end
  else platform mode, or auto and the provider has no built-in search
    A->>AI: request with the platform web_search tool
    AI-->>A: tool call web_search(query)
    A->>DB: app.reserve_platform_search(account, month) (atomic: used below plan limit + live search add-ons?)
    alt limit reached (EC-234)
      A->>AI: tool result "web search not available"
      A->>DB: reply systemCode PLATFORM_SEARCH_LIMIT_REACHED
    else reserved
      A->>T: search(query) (timeout 10 s)
      alt search fails or times out
        A->>DB: app.release_platform_search (the search does not count)
        A->>AI: tool result "search failed"
      else results
        T-->>A: results (title, url, snippet)
        A->>AI: tool result (untrusted text, RULE-013)
      end
    end
  end
  AI-->>A: final answer
  A->>DB: message, message_citation (source provider or platform)
  A-->>W: answer, when the limit was reached: "This account has used its web searches for this month. The answer was written without a web search. An admin can add a search pack."
  O->>W: Settings, Usage, Web search
  W->>A: GET /account/search-usage
  A-->>W: 200 used, limit, add-on searches left until the plan period end, resets on the 1st (UTC)
  Note over A,T: One search = one web lookup an agent makes, answers from knowledge files or the AI itself do not count. Provider searches are shown but never count against the platform limit
  Note over A,AI: D-R1 (owner, 2026-12-18): RULE-013 is checked only for platform search. In provider search the model writes the query, the RULE-012 notice says "When provider search is used, your question may be sent to your AI provider's search service"
```

<a id="wave-c-catalogue-approval"></a>
## Catalogue: sub-admin draft, platform owner approval and publish (CR-020 revision 3)

API-190, API-212, API-213, API-201 · US-113, US-129 · RULE-114 · EC-238 · D-W2, SEC-054

```mermaid
sequenceDiagram
  autonumber
  actor SA as Sub-admin (catalogue.edit)
  actor PO as Platform owner
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB
  participant M
  SA->>W: Catalogue, agent G, new instructions, Submit for approval
  W->>AD: POST /admin/catalogue/agents/G/versions (submit true)
  alt a version of G is already waiting (EC-238)
    AD-->>W: 409 CONFLICT "A version is already waiting for approval"
  else ok
    AD->>DB: catalogue_agent_version (state pending_approval, created_by), audit catalogue.version_submit
    AD->>M: e-mail the platform owner "A catalogue change is waiting for your approval"
    AD-->>W: 201 version pending
  end
  PO->>W: Catalogue, G, review the difference
  W->>AD: POST /admin/auth/reauthenticate (password and code)
  W->>AD: POST /admin/catalogue/agents/G/versions/{v}/publish (X-Reauth-Token)
  alt caller is not the platform owner
    AD-->>W: 403 FORBIDDEN (audit permission.refused)
  else owner
    AD->>DB: BEGIN version state published, catalogue_agent.current_version = v, audit catalogue.publish, COMMIT
    AD->>M: e-mail the sub-admin who wrote it "Published"
    AD-->>W: 200 CatalogueAgent
  end
  Note over AD,DB: Every account uses version v from the next reply. A reject (API-213) sets state rejected with a reason and e-mails the author, nothing changes for customers
```

<a id="wave-c-portal"></a>
## Dashboard, the platform's own AI connection and an agent test (CR-022)

API-233..API-239, API-201 · US-138, US-139, US-140 · RULE-141, RULE-142, RULE-143, RULE-113 · EC-264..EC-272 · SEC-092, SEC-093

```mermaid
sequenceDiagram
  autonumber
  actor PO as Platform owner
  actor SA as Staff with catalogue.manage
  participant W as Browser on ADMIN_HOST
  participant AD
  participant DB
  participant AI
  SA->>W: Open the portal
  W->>AD: GET /admin/dashboard (timeZone)
  AD->>DB: staff_view.platform_totals(staff, time zone), permissions read inside
  AD-->>W: 200 only the allowed groups, null for a group that failed (EC-265)
  PO->>W: AI connections, provider and key
  W->>AD: POST /admin/auth/reauthenticate (password and code)
  W->>AD: PUT /admin/ai-connections/primary (X-Reauth-Token)
  AD->>AI: test call with the new key
  alt key refused
    AD-->>W: 422 AI_KEY_REJECTED, nothing saved
  else works
    AD->>DB: platform.ai_connection sealed, audit platform_ai.change (no key)
    AD-->>W: 200 provider, state, last 4
  end
  SA->>W: Agents, G, Test version 4, question
  W->>AD: POST /admin/catalogue/agents/G/versions/4/test
  AD->>DB: check permission, reserve one of the day's tests
  alt daily limit reached (EC-269)
    AD-->>W: 429 TEST_LIMIT_REACHED
  else no working platform connection (EC-267)
    AD-->>W: 409 NO_AI_CONNECTION, no customer key is tried
  else ok
    AD->>AI: instructions of version 4 and the messages, no tools
    AD->>DB: tokens and cost only
    AD-->>W: 200 answer (text is not stored)
  end
```

<a id="wave-c-agent-training"></a>
## Agents of a plan, the customer's choice and training an agent (CR-023)

API-206, API-026, API-029, API-240..API-246, API-212, API-239 · US-142..US-145 · RULE-145, RULE-146, RULE-147 · EC-273..EC-284 · SEC-094, SEC-095

```mermaid
sequenceDiagram
  autonumber
  actor PO as Platform owner
  actor SA as Staff with catalogue.manage
  actor C as Customer
  participant AD as Admin host
  participant A as Customer host
  participant DB
  participant ST as Storage
  participant AI as Customer AI provider
  PO->>AD: PATCH /admin/plans/P (agents, limits, reason)
  AD->>DB: plan, plan_agent, audit plan.change
  C->>A: PATCH /agents/HR (enabled true)
  A->>DB: lock account, agent_allowed, count chosen agents without the Coordinator
  alt all places taken (EC-276)
    A-->>C: 422 AGENT_LIMIT_REACHED
  else not in the plan (EC-278)
    A-->>C: 404 NOT_FOUND
  else ok
    A-->>C: 200 agent is chosen and on
  end
  opt the customer chose wrongly (EC-284)
    PO->>AD: POST /admin/accounts/A/agents/swap (HR out, Marketing in, reason)
    AD->>DB: platform owner again, lock account, move the place, audit
    AD-->>PO: 200, the owner and admins of the account are told
  end
  SA->>AD: POST versions/5/knowledge (file, rights confirmed)
  AD-->>SA: 201 item and signed upload address
  SA->>ST: PUT file
  SA->>AD: POST knowledge/K/complete
  AD->>ST: read, check type, size and hash, extract the text
  alt no readable text (EC-280)
    AD-->>SA: 200 status refused with the reason
  else ready
    AD->>DB: text parts, status ready
    AD-->>SA: 200 status ready
  end
  SA->>AD: POST versions/5/test (answer uses the draft knowledge)
  PO->>AD: POST versions/5/publish (X-Reauth-Token)
  AD->>DB: every item ready? version 5 is current
  C->>A: question for the agent
  A->>DB: search_agent_expertise (current published version only)
  A->>AI: instructions, customer knowledge, expertise parts, question
  A-->>C: answer, source "Expertise of HR"
```

<a id="wave-c-logs"></a>
## Logs page: write path and search by reference (CR-020)

API-185 · US-118, US-119 · RULE-125, RULE-094, RULE-116 · NFR-034 · EC-219..EC-221

```mermaid
sequenceDiagram
  autonumber
  actor O
  participant W
  participant A
  participant DB
  participant J
  participant AD
  actor S as Staff (errors.view)
  O->>W: Action fails
  W->>A: request
  A->>A: error (5xx or a tracked code), requestId, reference 7F3K-92QD
  A->>DB: own short transaction: INSERT ops.error_event (occurred_at, account_id, user_id, action id, error_code, http_status, request_id, reference) - closed columns, no text
  A-->>W: problem+json with reference
  W->>O: "Something went wrong. Reference 7F3K-92QD"
  loop every 15 s (error.group system step, same database)
    J->>DB: ungrouped events (batch <= 500)
    J->>DB: upsert platform.error_log group (account, user, action, code, 5-min bucket) count+1, platform.error_reference, mark grouped (deleted after 7 days)
  end
  O->>S: tells the reference
  S->>AD: Logs page, search 7F3K-92QD (admin host)
  AD->>DB: error_reference to group (within 3 s over 90 days, NFR-034)
  AD-->>S: 200 group: time, account, user, action, code, count
```

<a id="wave-c-delete-account"></a>
## Delete an account with 30 days to restore (CR-020)

API-165, API-166, API-144, API-145 · US-115 · RULE-121, RULE-122, RULE-093 · EC-212..EC-216, EC-174

```mermaid
sequenceDiagram
  autonumber
  actor Own as Account owner
  participant W
  participant A
  participant DB
  participant J
  participant M
  Own->>W: Settings, Delete account, phrase
  W->>A: POST /auth/reauthenticate (password and code), then POST /account/delete (X-Reauth-Token, phrase)
  alt phrase wrong
    A-->>W: 422 DELETE_CONFIRMATION_MISMATCH
  else never activated and no content (EC-174)
    A->>DB: delete at once (tombstone row)
    A-->>W: 200 state deleted
  else delete with undo
    A->>DB: BEGIN state deleting, state_before_delete, delete_after now()+30 days, revoke the account's customer sessions, disconnect Telegram links, cancel pending export, COMMIT
    A->>M: e-mail every member and the owner with the final date in their time zone (EC-216)
    A-->>W: 200 AccountDeletion
  end
  Note over W,A: Members now get 403 ACCOUNT_DELETING, only the owner can open it, to restore or download a ready export
  J->>M: reminders 7 days and 1 day before (maintenance.hourly)
  alt owner restores within 30 days
    Own->>W: Restore account
    W->>A: POST /account/restore
    A->>DB: state = state_before_delete, delete_after null (paused tasks stay paused, P)
    A-->>W: 200 Account
  else 30 days over
    J->>DB: account.purge_due: purge plan with all categories (RULE-093), memberships, invitations, stored objects (R2), account becomes a tombstone
    Own->>W: Restore account (late)
    W->>A: POST /account/restore
    A-->>W: 410 GONE (EC-212)
  end
  Note over Own,A: Delete login (API-144) is refused with 409 OWNS_ORGANIZATION while the person owns an organization, also one in deleting (EC-214)
```

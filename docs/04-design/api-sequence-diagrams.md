# API Sequence Diagrams — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options (owner, 2026-11-21) |

One diagram per main flow plus the important failure paths. Each is labelled with `API-###`, `US-###` and the business
rules it enforces. Participants: **W** = web app (browser), **A** = API route handlers, **J** = job runner, **DB** =
Postgres (Supabase), **RT** = Supabase Realtime, **GW** = ModelGateway, **AI** = owner's AI provider, **R2** = object
storage, **TG** = Telegram, **M** = email provider.

> **Plain language:** these pictures show, step by step, who talks to whom when something happens: for example what
> happens between pressing "send" and seeing two agents answer, or what happens at 21:00 when the daily report is due.

## Sign-in

API-002, API-003, API-004, API-005 · US-001 · RULE-065, RULE-066

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant Auth as Supabase Auth
  participant DB as Database
  participant J as Job runner
  participant M as Email provider
  O->>W: Email + password
  W->>A: POST /auth/sign-in
  A->>DB: Count failures for account in last 15 min
  alt locked (5 failures, RULE-066)
    A-->>W: 423 AUTH_LOCKED (retry after lock ends)
  else not locked
    A->>Auth: Verify password
    alt wrong password
      A->>DB: Insert login_attempt (failed)
      opt this was the 5th failure
        A->>DB: activity_log lockout
        A->>DB: Enqueue lockout email job
        J-->>M: Send "sign-in locked" email (async)
      end
      A-->>W: 401 INVALID_CREDENTIALS
    else correct
      A-->>W: 200 challengeToken, mfaEnrollmentRequired
      alt first sign-in, no TOTP yet
        W->>A: POST /auth/mfa/enroll
        A->>Auth: Enrol TOTP factor
        A-->>W: otpauth URI (QR)
        O->>W: Scan, enter 6-digit code
        W->>A: POST /auth/mfa/enroll/confirm
        A-->>W: Session cookies + 10 recovery codes
      else TOTP enrolled
        O->>W: 6-digit code
        W->>A: POST /auth/mfa/verify
        A->>Auth: Verify TOTP (AAL2)
        alt code wrong
          A->>DB: login_attempt failed (counts to RULE-066)
          A-->>W: 401 MFA_CODE_INVALID
        else ok
          A->>DB: Create user_session, activity_log sign_in
          A-->>W: 200 Session (HttpOnly cookies)
        end
      end
    end
  end
  Note over W,A: Each later request updates last_activity_at, and after 60 idle minutes the API returns 401 SESSION_IDLE_TIMEOUT (RULE-065)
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
  A-->>W: Read-only token, subscribe thread channel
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
    A->>DB: BEGIN insert owner message, chat_turn(addressees in mention order), job step 1, idempotency key COMMIT
    A-->>W: 202 turnId, addressees, notices for unknown mentions
    A->>J: after() starts step 1 now (no wait for tick)
    loop each addressee in order (RULE-004)
      J->>DB: Load agent, instructions, baseline, last 20 messages + summary
      J->>DB: KB search in agent scope (FTS + trigram, top 6, RULE-017)
      J->>GW: stream(context up to 8,000 tokens, tools web_search kb_search propose_*)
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
    end
    J->>DB: chat_turn completed, thread.last_addressees updated
  end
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
  loop up to 2 review rounds (total rounds max 3)
    J->>DB: Check stop_requested
    alt owner pressed Stop
      W->>A: POST /threads/{id}/turns/{turnId}/stop
      A->>DB: stop_requested = true
      A-->>W: 202
      J->>DB: Keep partial text as stopped, end turn
    else continue
      J->>GW: BA reviews PM (earlier answers passed as summaries to save tokens)
      J-)RT: stream review
      J->>GW: PM reviews BA
      J-)RT: stream review
    end
  end
  J->>GW: First-mentioned agent (BA) writes consolidated answer listing agreements and every disagreement
  J-)RT: stream consolidated answer (mode consolidated)
  J->>DB: Save, turn completed
```

## AI provider failure, backup

API-041 (turn steps), API-043 · US-004 · RULE-052, EC-014, EC-015, EC-016, EC-017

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
  GW->>P: Request
  alt 401 invalid or revoked key (EC-014)
    P-->>GW: 401
    GW->>DB: ai_connection.status = invalid (stop using it)
    GW->>N: System alert "AI key invalid, update it"
  else 402 or quota, out of credit (EC-015)
    P-->>GW: 402
    GW->>DB: status = out_of_credit
    GW->>N: System alert "AI provider credit is used up" (no retry)
  else 429 or timeout (EC-016)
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
    J->>DB: System message with code AI_BUSY, AI_KEY_INVALID or AI_OUT_OF_CREDIT
    J-)RT: Show clear message to owner
  end
  Note over J,DB: Owner can press Retry on an incomplete reply, which calls POST /messages/{id}/retry (API-043)
```

## Document upload, KB indexing

API-046, API-047, API-048, API-056, API-052 · US-019, US-046, US-022, US-025 · RULE-011, RULE-012, RULE-016, RULE-017, RULE-020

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
  else same sha256 already stored (EC-023)
    A-->>W: 200 existing document, duplicate true (no upload)
  else new
    A->>DB: document awaiting_upload
    A-->>W: 201 signed PUT URL (10 min, one key, exact length)
    W->>R2: PUT file
    W->>A: POST /documents/{id}/complete
    A->>DB: status processing, enqueue document_extract
    A-->>W: 202
    J->>R2: GET file
    J->>J: Verify magic bytes + hash, extract text
    alt corrupt or password-protected (EC-021)
      J->>DB: status rejected + reason
    else no extractable text (EC-022)
      J->>DB: status no_text (owner told before use)
    else text extracted
      J->>R2: PUT extracted text (doc-text prefix)
      J->>DB: document_chunk rows (about 800 tokens each) + tsvector, status ready
      opt semantic KB search on
        J->>GW: embed(chunks) via owner's embedding connection
        J->>DB: Store vectors
      end
    end
  end
  opt owner adds it to the Knowledge Base (FR-049)
    W->>A: POST /kb/items/from-document (scope shared or agents)
    A-->>W: 202 jobId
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
  J->>DB: Claim daily_report job due at 21:00 owner zone
  J->>DB: Already a scheduled report for this local date?
  alt yes (RULE-021)
    J->>DB: Skip, schedule tomorrow
  else no
    J->>DB: Collect chat activity since last report, tasks overdue and tomorrow, reminders, scheduled results, stale KB items
    alt no chat activity (RULE-023)
      alt nothing at all to report
        J->>DB: No report today, schedule tomorrow
      else tasks or results exist
        J->>DB: Short report "no chat activity", 0 AI calls
      end
    else chat activity
      J->>DB: Budget check (RULE-054)
      alt hard stop on and budget reached
        J->>DB: Report without AI summary (lists only)
      else ok
        J->>GW: Summarise per thread and agent, propose up to 10 KB items (light model, RULE-053)
        J->>DB: Duplicate/conflict flags on proposals, numbering 1..10, expires in 7 days
      end
    end
    J->>DB: Insert daily_report (unique per local date)
    J->>N: notify(daily_report, channels from settings)
    N->>DB: In-app notification (always)
    par deliveries
      N->>TG: Report + numbered proposals with Accept/Reject buttons
    and
      N->>M: Report email with link
    end
    J->>DB: Compute next run (same local time tomorrow, RULE-027)
  end
  Note over J,DB: "Send today's report" (API-062) creates an on_demand report and does not move the schedule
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
    A->>J: Enqueue channel_inbound
    J->>DB: Same conditional UPDATE (reject)
    alt 0 rows
      J->>TG: "Proposal 2 was already accepted"
    end
  end
  Note over DB: Only one UPDATE can win because of the WHERE status pending condition (EC-045)
  opt conflict-flagged proposal
    W->>A: decision accept + conflictResolution keep_both, replace or discard (RULE-020)
  end
  Note over J,DB: Hourly job expires pending proposals older than 7 days (RULE-024, EC-034)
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
  J->>DB: Claim scheduled_task_run job (run_at reached)
  J->>DB: Insert task_run (task, local_date) unique, else skip (once per day)
  alt run is older than 24 h (missed)
    J->>DB: task_run skipped, schedule next only (RULE-028)
  else agent disabled or task paused
    J->>DB: Skip (RULE-068)
  else hard stop on and budget reached (RULE-054)
    J->>DB: Skip with reason budget, owner already alerted
  else run
    J->>GW: Plan up to 5 short queries for the topic (light model)
    loop each query (max 5, 20 s each, RULE-015)
      GW->>S: query (max 200 chars, RULE-013)
      alt Tavily error or quota
        GW->>S: Brave fallback
      end
    end
    J->>DB: INSERT reported_item (task, url_key) and (task, title_key) ON CONFLICT DO NOTHING
    alt nothing new (RULE-029)
      J->>N: "No new items since <date>"
    else new items
      J->>GW: Agent writes report with citations for every item (RULE-014) + disclaimer if Legal/Finance/HR
      J->>N: notify(scheduled_report, task channels)
    end
    J->>DB: task_run succeeded, next_run_at = next local time in owner zone (RULE-027)
  end
  opt failure (provider or web down, EC-047)
    J->>DB: attempt + 1, run_at = now + 10 min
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
  W->>A: POST /reminders/parse
  A-->>W: ambiguous true, interpretation "Today 17:00?" (RULE-032)
  O->>W: Confirm
  W->>A: POST /reminders (dueAt, advance notices, channels)
  alt dueAt in the past
    A-->>W: 422 REMINDER_IN_PAST (RULE-030)
  else ok
    A->>DB: Insert reminder + reminder_fire jobs (due time and advance notices)
    A-->>W: 201
  end
  Note over J: At due time (tick every 15 s, target 60 s or less at p95)
  J->>DB: Claim reminder_fire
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
  A->>J: Enqueue channel_inbound
  J->>DB: snoozed_until = now + 1 h, new reminder_fire job
```

## Telegram linking

API-098, API-100 · US-041 · RULE-042, EC-009, EC-057

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant TG as Telegram
  participant J as Job runner
  actor X as Stranger
  O->>W: Settings, Link Telegram
  W->>A: POST /channels/telegram/link-codes
  A->>DB: Invalidate old codes, store hash of new 8-char code, expires in 10 min
  A-->>W: code + deep link t.me/bot?start=CODE
  O->>TG: Open link, Start
  TG->>A: POST /channels/telegram/webhook (secret token)
  A->>A: Verify secret token (constant time), dedupe update_id
  A->>J: Enqueue channel_inbound
  A-->>TG: 200
  J->>DB: UPDATE link_code SET used_at WHERE hash AND unused AND not expired
  alt claimed
    J->>DB: Insert channel_link (encrypted chat id), activity_log channel_linked
    J->>TG: "Linked to MoaazTech Squad"
  else expired or used (EC-057)
    J->>TG: "Code expired or used. Create a new one in the web app."
  end
  X->>TG: Message to the bot
  TG->>A: webhook
  A->>J: Enqueue
  J->>DB: No active link for this Telegram user
  J->>DB: Generic reply sent in last 24 h?
  alt no
    J->>TG: "This is a private assistant." (once per 24 h, RULE-042)
  else yes
    J->>J: Ignore (no AI call, no data)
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
  participant CS as ConversationService
  participant DB as Database
  participant GW as ModelGateway
  O->>TG: "@Legal is this clause valid?"
  TG->>A: POST /channels/telegram/webhook
  A->>DB: Insert inbound_event (update_id) or ignore duplicate
  A->>J: Enqueue channel_inbound
  A-->>TG: 200 (fast)
  J->>CS: handleInbound(link, text)
  CS->>DB: Load link, settings
  alt quick command (remind, note, task, today, report, accept N, reject N)
    CS->>DB: Run Coordinator command in owner zone (ambiguous time asks to confirm, RULE-032)
    CS->>TG: Result
  else expert mention and telegramExpertAccess off (RULE-043, EC-054)
    CS->>TG: "Expert questions are answered in the web app" + link (no expert AI call)
  else routed to agents
    Note over CS: No mention, so previous addressee in the Telegram thread, else Coordinator (RULE-002)
    CS->>GW: Same turn logic as web (no streaming)
    GW-->>CS: Answer + citations
    CS->>CS: Append disclaimer for Legal, Finance, HR (RULE-058)
    alt answer longer than about 4,000 chars (RULE-045)
      CS->>GW: Summary up to 1,000 chars (light model)
      CS->>TG: Summary + disclaimer + link to full answer in web app
    else fits
      CS->>TG: Answer (split into Markdown-safe message, 1 msg/s per chat)
    end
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
  loop every 5 minutes (chunk seq 0..35)
    W->>A: POST /meetings/{id}/chunks/upload-url (seq)
    A-->>W: Signed PUT
    W->>R2: PUT chunk (Opus-codec audio at 32 kbps, about 1.2 MB)
    W->>A: POST /meetings/{id}/chunks/{seq}/complete
    A->>J: Enqueue meeting_chunk_transcribe
    J->>R2: GET chunk
    J->>STT: Transcribe (language hint ar, en or auto)
    alt provider error
      J->>DB: Retry up to 3 times, then chunk failed (owner can retry)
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
  J->>DB: Wait until all uploaded chunks are transcribed
  J->>R2: Store joined transcript (both languages kept, EC-041)
  J->>GW: Summary (light model)
  J->>GW: MoM draft in the main language: title, date, participants, topics, decisions, action items, open issues (RULE-035)
  J->>DB: mom draft, audio_delete_after = now + 30 days unless keep audio (RULE-036)
  O->>W: Edit MoM, Save
  W->>A: PUT /meetings/{id}/mom
  O->>W: Create tasks from 3 action items
  W->>A: POST /meetings/{id}/mom/tasks
  A-->>W: 201 three task ids
```

## Voice input

API-093 · US-018, US-032 · RULE-010, EC-024, EC-025, EC-026

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant STT as Speech provider
  O->>W: Press mic
  alt microphone permission denied (EC-026)
    W->>O: How to allow the microphone, text input still works
  else allowed
    W->>W: Record Opus-codec audio at 32 kbps, auto-stop at 5:00 (EC-025)
    O->>W: Stop
    W->>A: POST /speech/transcriptions (multipart, max 4 MB)
    alt longer than 5 minutes or too large
      A-->>W: 422 VOICE_TOO_LONG or 413 PAYLOAD_TOO_LARGE
    else ok
      A->>STT: Transcribe (speech connection, language hint)
      alt provider busy after retries
        A-->>W: 429 AI_RATE_LIMITED
      else no speech recognised (EC-024)
        A-->>W: 422 SPEECH_NOT_RECOGNISED, nothing sent
      else text
        A-->>W: 200 text (audio not stored)
        W->>O: Show editable transcript
        O->>W: Edit and press Send (RULE-010: nothing sent without confirmation)
        W->>A: POST /threads/{id}/messages (normal chat flow)
      end
    end
  end
```

## Delete everything

API-007, API-104 · US-056 · RULE-062, EC-036

```mermaid
sequenceDiagram
  autonumber
  actor O as Owner
  participant W as Web app
  participant A as API
  participant DB as Database
  participant J as Job runner
  participant R2 as Object storage
  participant TG as Telegram
  O->>W: Settings, Delete everything
  W->>A: POST /auth/reauthenticate (password + TOTP)
  A-->>W: reauthToken (5 min)
  O->>W: Type "DELETE EVERYTHING" or «احذف كل شيء»
  W->>A: POST /privacy/delete-everything (X-Reauth-Token, phrase)
  alt token missing or expired
    A-->>W: 403 REAUTH_REQUIRED
  else phrase wrong
    A-->>W: 422 DELETE_CONFIRMATION_MISMATCH
  else ok
    A->>DB: BEGIN
    A->>DB: account.status = deleting (blocks writes and job claims)
    A->>DB: Cancel all queued jobs and pending deliveries (EC-036)
    A->>DB: Delete secure.secret rows (keys gone), unlink channel_link
    A->>DB: Mark all content deleted (hidden from every query)
    A->>DB: deletion_request (backups_purge_by = now + 30 days), activity_log delete_everything
    A->>DB: COMMIT
    A-->>W: 202 receipt, other sessions signed out
    J->>DB: Hard-delete rows in batches
    J->>R2: Delete all objects under the account prefixes
    J->>TG: Nothing is sent (channels unlinked before any further sends)
    J->>DB: account.status = active (empty account), deletion completed
    Note over R2: Backups expire by lifecycle within 30 days (RULE-062)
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
  T->>DB: UPDATE job SET status running, lock_token, locked_until = now + 6 min WHERE id IN (SELECT due queued jobs FOR UPDATE SKIP LOCKED LIMIT 20)
  T-->>C: 200 claimed N
  loop each claimed job
    T-)R: POST /internal/jobs/{id}/run (HMAC, lock_token)
    R->>DB: Check lock_token still current
    R->>H: Execute (max 300 s)
    alt success
      H->>DB: status succeeded (+ schedule next occurrence if recurring)
    else retryable failure
      H->>DB: attempts + 1, run_at = now + policy delay, status queued
    else attempts exhausted
      H->>DB: status dead, owner alert via NotificationService
    end
  end
  Note over DB: Jobs whose lock expired (crash or timeout) are claimed again by a later tick. Account status deleting blocks all claims.
```

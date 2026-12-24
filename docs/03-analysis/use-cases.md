# Use Cases — MoaazTech Squad (v1)

> Each use case lists the business rules it applies, with a one-line summary of the rule. The full rule text is in
> [BRD §6](BRD.md#6-business-rules); edge cases are in [BRD §7](BRD.md#7-edge-cases). **(P)** = proposed default, **confirmed by the owner on 2026-11-21**.
> **CR-009 (2026-12-04):** UC-007 now covers chat attachments only; knowledge files are managed in the new UC-023; the new
> UC-024 is the in-chat knowledge question; UC-009 and UC-018 updated.
> **CR-017 (2026-12-15, with the owner's decisions on CR-017 §7):** UC-001 uses an e-mailed code by default (the password alone never
> signs in; with the app on the owner chooses the method) and forces a change of a password under 8 characters; UC-025 is
> rewritten as a simple authenticator switch; UC-026 is "Change password" (checks first, then the code); the new UC-027 is
> "Reset a forgotten password"; UC-021 lets the owner choose the categories "Delete everything" removes.
> **CR-018 (2026-12-16, owner decisions in chat):** UC-026 and UC-027 use the password rules of RULE-097 (8 to 20 characters, an English
> capital and small letter, a digit and a special character, English characters only) with the live rules list of RULE-098, and their
> save step follows RULE-099 (saved, not saved, or "couldn't confirm yet" with a background check); UC-001 3g forces a change for any
> password that does not meet RULE-097.
> **CR-019 (2026-12-16, owner decisions Q-1..Q-12 and answers Q-13..Q-20 in chat; Release: Wave C):** the new UC-028..UC-043 cover sign-up with the account type
> and region (CR-020 rev 3: EU only; Google and Microsoft sign-in deferred), Google and Microsoft sign-in, the account switch, invitations, members and ownership, the upgrade to an organization, the
> AI connection per account, the agent catalogue and agent availability, deleting an account or login with 30 days to undo, the admin
> portal (accounts, sub-admins, Logs page), usage per member and agent (UC-042) and the platform owner's access to knowledge items (UC-043). **UC-041 (authenticator policy of an organization) is superseded by owner decision Q-14.** UC-001, UC-002, UC-003 and UC-021 are noted.

## 1. Actors
| Actor | Type (primary/secondary/system) | Description |
|---|---|---|
| Owner | Primary | The single owner/admin and only user in v1 |
| Agent | System | An AI team member (8 built-in + configured ones) answering on the owner's behalf |
| Coordinator | System (special agent) | Agent for notes, reminders, tasks, meetings, MoM; only agent on WhatsApp (v2) |
| Scheduler | System | Time-based trigger for daily report, scheduled tasks, reminders, retention purges |
| AI provider / OpenRouter | Secondary (external) | Produces AI responses using the owner's key |
| Web sources | Secondary (external) | Search and web pages used for lookups |
| Messaging channels (v1: Telegram; v2: WhatsApp, Teams) and Email | Secondary (external) | Deliver and receive messages |
| Meeting participant | Secondary (external) | Person recorded in a meeting; must have consented |
| Unlinked channel user | Secondary (external) | Anyone messaging the bots who is not the linked owner |
| Visitor (Wave C, CR-019) | Primary | A person who is not signed in and may sign up |
| User (Wave C) | Primary | A login (one e-mail); individual account user, organization owner, admin or member |
| Organization owner / admin (Wave C) | Primary | Runs an organization (RULE-107) |
| Platform owner / sub-admin (Wave C) | Primary | Platform staff in the admin portal (RULE-115) |
| Google / Microsoft (CR-019; **deferred by CR-020 rev 3**) | Secondary (external) | Identity providers for sign-in (RULE-103) |

## 2. Use case overview
```mermaid
flowchart LR
  owner([Owner])
  sched([Scheduler])
  ai([AI provider / OpenRouter])
  web([Web sources])
  chan([Telegram / Email])
  v2chan([v2: WhatsApp / Teams])
  part([Meeting participant])
  subgraph MoaazTech_Squad["MoaazTech Squad"]
    UC001((UC-001 Sign in))
    UC002((UC-002 Connect AI provider))
    UC003((UC-003 Configure agents))
    UC004((UC-004 Chat with agents by mention))
    UC005((UC-005 Multi-agent discussion))
    UC006((UC-006 Voice input))
    UC007((UC-007 Upload document))
    UC008((UC-008 Web lookup with citations))
    UC009((UC-009 Manage Knowledge Base))
    UC010((UC-010 Daily report and proposals))
    UC011((UC-011 Set up scheduled task))
    UC012((UC-012 Run scheduled task))
    UC013((UC-013 Manage reminders))
    UC014((UC-014 Manage notes and tasks))
    UC015((UC-015 Record meeting and MoM))
    UC016((UC-016 Link messaging channel))
    UC017(("UC-017 Coordinator on WhatsApp (v2)"))
    UC018((UC-018 Chat on Telegram))
    UC019((UC-019 Train an agent))
    UC020((UC-020 Set preferences))
    UC021((UC-021 Export or delete everything))
    UC022((UC-022 Review usage and quality))
    UC023((UC-023 Manage knowledge files))
    UC024((UC-024 Answer a knowledge question in chat))
    UC025((UC-025 Turn the authenticator app on or off))
    UC026((UC-026 Change password))
    UC027((UC-027 Reset a forgotten password))
  end
  owner --- UC001 & UC002 & UC003 & UC004 & UC005 & UC006 & UC007
  owner --- UC009 & UC010 & UC011 & UC013 & UC014 & UC015 & UC016
  owner --- UC017 & UC018 & UC019 & UC020 & UC021 & UC022
  owner --- UC023 & UC024 & UC025 & UC026 & UC027
  UC026 -. includes .-> UC001
  UC027 -. extends .-> UC001
  UC024 -. extends .-> UC004
  UC023 -. includes .-> UC009
  UC004 -. includes .-> UC008
  UC005 -. extends .-> UC004
  sched --- UC010 & UC012 & UC013
  UC004 --- ai
  UC012 --- web
  UC008 --- web
  UC017 -.- v2chan
  UC018 --- chan
  UC015 --- part
```

### 2a. Wave C use case overview (CR-019)
```mermaid
flowchart LR
  visitor([Visitor])
  user([User])
  oadmin([Organization owner / admin])
  staff([Platform owner / sub-admin])
  idp([Google / Microsoft])
  subgraph Platform["MoaazTech Squad (Wave C)"]
    UC028((UC-028 Sign up))
    UC029((UC-029 Sign in with Google or Microsoft))
    UC030((UC-030 Switch accounts))
    UC031((UC-031 Invite and accept))
    UC032((UC-032 Members, roles, ownership))
    UC033((UC-033 Upgrade to organization))
    UC034((UC-034 AI connection per account))
    UC035((UC-035 Agent catalogue))
    UC036((UC-036 Agents and knowledge for members))
    UC037((UC-037 Delete account or login))
    UC038((UC-038 Manage accounts))
    UC039((UC-039 Sub-admins and permissions))
    UC040((UC-040 Logs page))
    UC041(("UC-041 Authenticator policy (superseded, Q-14)"))
    UC042((UC-042 Usage per member and agent))
    UC043((UC-043 Open a knowledge item))
    UC044((UC-044 Platform dashboard))
    UC045((UC-045 Platform AI connections and agent test))
    UC046((UC-046 Agents of a plan and customer choice))
    UC047((UC-047 Train an agent))
    UC048((UC-048 Connect an own app and use it))
    UC049((UC-049 Confirm a prepared mail or event))
  end
  visitor --- UC028
  user --- UC029 & UC030 & UC033 & UC034 & UC037
  oadmin --- UC031 & UC032 & UC034 & UC036 & UC037
  staff --- UC035 & UC038 & UC039 & UC040 & UC042
  powner([Platform owner only]) --- UC043
  idp --- UC029
  UC028 -. extends .-> UC029
  UC031 -. includes .-> UC028
```

## 3. Use case specifications

### UC-001 — Sign in and keep the session secure
> **CR-019 (Wave C):** every user signs in this way (no longer only the single owner); Google and Microsoft sign-in is UC-029 (deferred by CR-020 rev 3); after sign-in the last used account opens (UC-030).

| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Owner: only they can access confidential data |
| Preconditions | Owner account exists (created at installation); no sign-up page |
| Trigger | Owner opens the web app |
| Postconditions (success) | Owner signed in; sign-in recorded in the activity log with the method used (e-mailed code or app), never the code |
| Postconditions (failure) | Not signed in; failure recorded; lockout after repeated failures |
| Related | FR-063, FR-067, FR-114, FR-116, NFR-025, RULE-065, RULE-066, RULE-089, RULE-090, RULE-091, RULE-094, RULE-096, EC-046, EC-110..EC-118, EC-129, EC-131, EC-132, EC-140, US-001, US-057, US-098, US-099 |
| Priority / frequency | Must / daily |

**Main success flow** (CR-017: the password alone never signs in)
1. Owner enters email and password.
2. System verifies the password. With the authenticator app **off** (default) it e-mails a 6-digit code to the owner's verified address at once and shows "We sent a code to m•••@o•••.com" (RULE-090). With the app **on** it asks the owner to choose **"E-mail me a code"** or **"Use my app"**; nothing is sent until the owner chooses (RULE-089).
3. Owner enters the code in a one-time-code field; as soon as six digits are entered (typed or pasted; Arabic-Indic digits accepted) the code is sent by itself, without pressing the button. System signs the owner in and records the event and the method (CR-008, owner approval 2026-12-01; the same field and behaviour apply to every re-authentication, API-007). The code never appears in any answer, page or log (RULE-094).

**Alternative flows**
- 2a. Wrong password → system shows a generic error and counts the failure.
- 2b. Owner chose one method and wants the other → the code screen offers the other way ("Use my app instead" / "E-mail me a code instead").
- 3a. Session idle for 60 minutes (P) → system signs the owner out; owner signs in again.
- 3b. Session reaches 12 hours since sign-in, even while in use → system signs the owner out; owner signs in again with password and a code (CR-007).
- 3c. ~~Owner has no phone → "Use a recovery code instead" (CR-008)~~ **CR-017:** recovery codes are no longer used. Owner has no phone while the app is on → chooses "E-mail me a code" (EC-131).
- 3d. Wrong code → the reason is shown, the field is cleared and focused for the next try; the failure counts towards RULE-066 (CR-008).
- 3e. Code not received → after 60 seconds the owner presses "Send a new code"; the older code stops working; at most 5 codes per hour (EC-112, EC-113).
- 3f. Code expired (10 minutes) or the sign-in step is too old → "Send a new code" or enter the password again (EC-111).
- 3g. (CR-017, RULE-096; CR-018: or does not meet RULE-097 in any other way, EC-157) The typed password has fewer than 8 characters → the owner is signed in, but the session is marked "password change required" and the app opens only "Choose a new password" (UC-026); every other action is refused by the server until the password is changed (EC-140).
- 1a. (CR-017) Owner forgot the password → "Forgot password" (UC-027).
- ~~2b. The owner turned the second factor off (CR-016, RULE-088) → after the correct password the system signs the owner in at once, without a code~~ **Superseded by CR-017:** there is no password-only sign-in.

**Exception flows**
- E1. 5 failures (wrong passwords or codes) within 15 minutes → sign-in locked for 15 minutes; email sent to the owner; no code is sent or accepted while locked (EC-046, EC-115).
- E2. The e-mail cannot be sent → "We could not send the code. Try again in a few minutes" (and, app on, "or use your authenticator app"); no sign-in without a code (EC-110).
- E3. An authenticator factor exists at the identity provider that the app did not set up, or the app is "on" without a factor → the system repairs it, writes an activity entry and alerts the owner (EC-118, EC-119).

**Business rules applied**
- RULE-065: single owner account, password + second step, idle timeout 60 min (P), maximum session 12 h (CR-007).
- RULE-066: 5 failures in 15 min → 15-min lockout + email (P); CR-017: wrong codes count too.
- RULE-089, RULE-090, RULE-091 (CR-017): password never alone; e-mailed code rules; optional authenticator app, chosen by the owner at sign-in.
- RULE-094 (CR-017): codes never leak. RULE-096 (CR-017): 8 characters mandatory; a shorter password forces a change.
- RULE-072: security activity log entries kept 365 days (CR-003).
### UC-002 — Connect AI provider
> **CR-019 (Wave C):** the connection belongs to the active account; organization key and member keys: UC-034.

| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Owner: low cost, model choice, data privacy; Provider: terms respected |
| Preconditions | Signed in |
| Trigger | Setup wizard or Settings → AI connection |
| Postconditions (success) | Connection saved (encrypted), tested, notice acknowledged; agents can answer |
| Postconditions (failure) | Nothing saved; reason shown |
| Related | FR-016, FR-053, FR-054, FR-055, FR-056, FR-066, FR-004, RULE-012, RULE-049..RULE-054, RULE-061, EC-014..EC-017, EC-049, EC-064, US-002..US-006, US-010 |
| Priority / frequency | Must / once, then rarely |

**Main success flow**
1. Owner chooses "API key" (and the provider) or "Connect OpenRouter".
2. System shows the data-transfer notice (provider, possible processing outside KSA, provider data policy link).
3. Owner acknowledges the notice.
4. Owner pastes the key, or completes the OpenRouter connect approval.
5. System makes a test call; on success it saves the connection encrypted and shows only the last 4 characters.
6. Owner assigns models per agent and a light model (optional; defaults offered).

**Alternative flows**
- 1a. Owner adds a second connection as backup (P).
- 6a. Owner sets a monthly AI budget and optional "hard stop".

**Exception flows**
- E1. Test call fails (invalid key, no credit) → provider's reason shown; nothing saved (RULE-051).
- E2. Later, during use: invalid/revoked key, no credit, rate limit, request too large, timeout → handled per RULE-052 (EC-014..EC-017, EC-064; CR-008).
- E3. Budget reaches 80 % / 100 % → alert; pause scheduled AI work only if hard stop is on (EC-049).

**Business rules applied**
- RULE-049: only API key or OpenRouter; never subscription logins.
- RULE-050: keys encrypted, last 4 chars only, never in logs/exports/messages.
- RULE-051: save only after a successful test call.
- RULE-052: error handling (stop / alert / 3 retries within 60 s (P) / partial reply kept / backup).
- RULE-053: model per agent; light model for simple jobs.
- RULE-054: budget alerts at 80 % and 100 % (P).
- RULE-012: data-transfer notice acknowledged per provider.
- RULE-061: no-training settings; policy link shown.

### UC-003 — Configure agents
> **CR-019 (Wave C, Q-4):** creating, editing and deleting agents is done by platform staff in the catalogue (UC-035); accounts keep per-account settings (UC-036).

| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Owner: grow the team without rebuilds |
| Preconditions | Signed in |
| Trigger | Agents page → "New agent" or edit an agent |
| Postconditions (success) | Agent created/updated; mentionable immediately if enabled |
| Postconditions (failure) | No change; reason shown |
| Related | FR-001, FR-002, FR-003, RULE-006, RULE-067, RULE-068, EC-050, EC-051, EC-058, US-007..US-009 |
| Priority / frequency | Must / occasional |

**Main success flow**
1. Owner opens Agents and sees the 8 built-in agents and any added agents.
2. Owner chooses "New agent" and enters English name, Arabic name, alias(es), role description, instructions and model.
3. System checks names and aliases are unique and that fewer than 20 agents are enabled (P).
4. System saves the agent and adds it to mention autocomplete.

**Alternative flows**
- 2a. Owner edits an existing agent (names, aliases, role, instructions → new version, model).
- 2b. Owner disables an agent → its scheduled tasks are paused (EC-058); history and KB kept.
- 2c. Owner deletes a custom agent → its scheduled tasks are deleted and its messages kept; if it has KB items no other agent can see, the owner chooses: move them to the Trash (default) or transfer them to another agent, where they stay private (RULE-067, CR-005).

**Exception flows**
- E1. Duplicate name/alias → rejected, conflicting agent shown (EC-050).
- E2. Delete a built-in agent or disable the Coordinator → refused (EC-051).
- E3. 21st enabled agent → refused with the limit.

**Business rules applied**
- RULE-067: unique names/aliases; max 20 enabled (P); built-ins not deletable; Coordinator not disableable.
- RULE-068: disabled agent not mentionable, tasks paused, data kept.
- RULE-006: aliases unique across agents, case-insensitive.

### UC-004 — Chat with agents by mention
| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Owner: right experts answer, low cost, reliable answers |
| Preconditions | Signed in; AI connection works |
| Trigger | Owner writes a message in a thread (new or existing) |
| Postconditions (success) | Only the addressed agents reply; replies saved in the thread (daily memory) |
| Postconditions (failure) | Owner sees why no reply was produced |
| Related | FR-005..FR-011, FR-021, FR-058, FR-060, FR-061, FR-062, RULE-001..RULE-003, RULE-005..RULE-009, RULE-017, RULE-055, RULE-058..RULE-060, RULE-070, EC-001..EC-007, EC-042, EC-052, EC-053, EC-056, EC-059, US-011..US-016, US-023, US-051, US-053, US-054 |
| Priority / frequency | Must / many times a day |

**Main success flow**
1. Owner opens or creates a thread and types a message with one or more @mentions (autocomplete helps).
2. System validates the message (not empty, ≤ 20,000 characters (P)).
3. System resolves mentions to enabled agents (names/aliases, case-insensitive; duplicates collapsed).
4. For each addressed agent, in mention order, the system builds the context: the agent's instructions + safety
   baseline, relevant shared and agent KB items, the last 20 messages (P) and a summary of older ones, and thread documents.
5. Agent replies in the language of the message; the reply shows agent name, role and time, plus sources used.
6. Legal, Finance and HR replies end with their disclaimer.

**Alternative flows**
- 1a. No mention → routed to the previous addressee; new web thread → agent picker, no AI call (EC-004).
- 3a. More than 4 agents or `@team` → confirmation first; cancel sends nothing (EC-006).
- 3b. Unknown or disabled mention → notice with suggestions; other mentions processed (EC-002, EC-003).
- 4a. Question needs current information → UC-008 (web lookup).
- 5a. Mixed Arabic/English message → majority language; fixed answer language overrides (EC-001).
- 5b. Owner sends another message while replies are in progress → queued (EC-007); owner may press Stop.

**Exception flows**
- E1. Empty or mention-only message → not sent (EC-052). Over 20,000 characters → not sent (EC-053).
- E2. Provider error → per RULE-052 (see UC-002 E2).
- E3. Finance asked to recommend buying/selling/holding a security → declines that part (EC-042).
- E4. Regulation stated without a verifiable source → marked "unverified" (EC-059).

**Business rules applied**
- RULE-001: only mentioned, enabled agents reply.
- RULE-002: no-mention routing (previous addressee / picker / Coordinator on channels) (P).
- RULE-003: max 4 agents per message without confirmation (P).
- RULE-005: unknown/disabled mention → no AI call, notice + suggestions.
- RULE-006: matching on names/aliases, case-insensitive; one reply per agent.
- RULE-007: reply shows agent name, role, time.
- RULE-008: auto title ≤ 80 chars; delete → Trash 30 days (P).
- RULE-009: message 1..20,000 characters (P).
- RULE-017: agent uses shared + its own KB items only.
- RULE-055: answer language = message language (majority for mixed).
- RULE-058: disclaimers on Legal, Finance, HR.
- RULE-059: no personalised securities recommendations.
- RULE-060: regulations cited with source and date, or "unverified".
- RULE-070: context limited to relevant KB + last 20 messages (P) + summary.

### UC-005 — Multi-agent discussion and cross-check
| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Owner: cross-checked, balanced answer; low token use |
| Preconditions | UC-004 preconditions; ≥ 2 agents addressed |
| Trigger | Owner turns on "Discuss" or writes "discuss / cross-check" with ≥ 2 mentions |
| Postconditions (success) | Individual answers, review comments and one consolidated answer are in the thread |
| Postconditions (failure) | Discussion stopped; answers so far kept |
| Related | FR-012, RULE-003, RULE-004, EC-008, US-017 |
| Priority / frequency | Must / several times a week |

**Main success flow**
1. Owner addresses ≥ 2 agents with Discuss on.
2. Round 1: each agent answers in mention order, seeing earlier answers of the round.
3. Round 2 (one review round, owner decision 2026-11-22, CR-005): each agent comments on the others' answers, agreeing or disagreeing with reasons.
4. The first-mentioned agent posts a consolidated answer: agreed points, every disagreement with each agent's
   position, and a recommended next step.

**Alternative flows**
- 3a. All agents agree in round 2 → consolidated answer (round 3) states the agreement.
- 1a. Discuss off → each agent answers once (round 1 only).

**Exception flows**
- E1. Owner presses Stop → discussion ends; answers so far kept.
- E2. An agent's call fails → other agents continue; the consolidated answer notes the missing agent.

**Business rules applied**
- RULE-004: ≤ 3 rounds total (P); consolidated answer lists all disagreements.
- RULE-003: > 4 agents needs confirmation (P).

### UC-006 — Give input by voice
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in; microphone available |
| Trigger | Owner presses the mic button in a thread (CR-015: or on the Coordinator Notes or Reminders screen; every mic button works the same way) |
| Postconditions (success) | Transcript confirmed by owner and sent as a normal message |
| Postconditions (failure) | Nothing sent |
| Related | FR-013, RULE-010, RULE-083, RULE-084, EC-024..EC-026, EC-090..EC-094, US-018, US-032 |
| Priority / frequency | Must / daily |

**Main success flow**
0. (CR-015) The dictation language next to the mic button shows Arabic or English: on first use on this device the app
   language, then the owner's last choice (RULE-083). The owner changes it if needed; the app language does not change.
1. Owner presses the mic button and speaks (Arabic, English or both). (CR-015) The language in use is shown next to the timer.
2. Owner stops recording (or 5:00 is reached (P)).
2.1 (CR-015) System sends the clip with the chosen language (`ar` or `en`); for Arabic it adds the vocabulary hint (RULE-084).
3. System shows the transcript; owner edits it if needed and adds mentions.
4. Owner confirms; the message continues as UC-004.

**Alternative flows**
- 0a. (CR-015) The device cannot keep the choice → it falls back to the app language, no error (EC-092).
- 2a. 5 minutes reached → recording stops automatically (EC-025).
- 2b. (CR-015) The owner spoke a different language from the one chosen, or both → the transcript is still shown for editing;
  the owner may switch the choice and record again (EC-090). English words in Arabic dictation are expected in English letters (RULE-084).
- 2c. (CR-015) The owner tries to change the language while recording or while the clip is written down → the choice is locked
  until the transcript or an error is shown (EC-091).

**Exception flows**
- E1. Silent/unintelligible/noisy audio → "Could not understand, please try again"; nothing sent (EC-024). (CR-015) Also for a
  silent Arabic clip sent with the vocabulary hint: the hint words never appear as a transcript (EC-094).
- E2. Microphone permission denied → instructions shown; text input still works (EC-026).

**Business rules applied**
- RULE-010: ≤ 5 min (P); transcript editable; nothing sent without confirmation.
- RULE-083 (CR-015): dictation language Arabic / English next to every mic button, sent with every clip, remembered on the device.
- RULE-084 (CR-015): Arabic vocabulary hint, at most 224 tokens; no hint for English.

### UC-007 — Upload a document as context
> CR-009: a file attached in a chat is a **chat attachment** of that conversation only (RULE-074, RULE-075). Knowledge files
> are added on the Knowledge page (UC-023).

| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in; data-transfer notice acknowledged (or shown now) |
| Trigger | Owner attaches files to a message |
| Postconditions (success) | Documents stored, text extracted, available to the thread's agents |
| Postconditions (failure) | Rejected files not stored; reason shown |
| Related | FR-014, FR-015, FR-016, FR-098, RULE-011, RULE-012, RULE-016, RULE-017, RULE-069, RULE-074, RULE-075, EC-019..EC-023, EC-065..EC-067, US-019, US-005, US-061 |
| Priority / frequency | Must / several times a week |

**Main success flow**
1. Owner attaches up to 10 files (P) of allowed types, each ≤ 25 MB (P).
2. If this is the first upload, the system shows the data-transfer notice and the owner acknowledges it.
3. System extracts text and shows each file as ready.
4. Owner sends the message; addressed agents use the documents as context, in this conversation only.
5. ~~Optionally the owner chooses "Add to Knowledge Base" (shared or specific agents).~~ Removed by CR-009: an attachment never
   becomes knowledge; to make a file knowledge the owner adds it on the Knowledge page (UC-023).

**Alternative flows**
- 3a. File identical to an earlier attachment **of this conversation** → existing copy reused (EC-023). An identical file in
  another conversation or among the knowledge files is stored separately (EC-067, CR-009).
- 3d. File has the same name as a knowledge file → accepted, no question (EC-065, CR-009).
- 6a. The owner deletes the conversation → its attachments go to the Trash with it, come back if it is restored, and are deleted
  for good with it after 30 days (EC-066, RULE-075, CR-009).
- 3b. No text could be extracted → owner told before use (EC-022).
- 3c. PNG/JPG image while the connected model cannot read images → stored as "no text extracted", reason shown (EC-062).

**Exception flows**
- E1. Too large / too many files → rejected with limits (EC-020).
- E2. Unsupported, corrupt or password-protected → rejected with reason (EC-021).
- E3. Document contains hidden instructions → ignored as instructions (EC-019).

**Business rules applied**
- RULE-011: allowed types, 25 MB, 10 files (P), duplicates reused, no-text warning.
- RULE-073: image text extracted only if the connected model can read images (CR-003).
- RULE-012: data-transfer notice before first upload.
- RULE-016 / RULE-017: KB only by owner action; scope shared or per agent.
- RULE-069: file content is information, not instructions.
- RULE-074 / RULE-075: chat attachments are for this conversation only and share its lifecycle (CR-009).

### UC-008 — Web lookup with cited sources
| Field | Value |
|---|---|
| Primary actor | Agent (on behalf of the owner) |
| Preconditions | Inside UC-004 or UC-012 |
| Trigger | Question needs current information, or owner asks "search the web" |
| Postconditions (success) | Answer includes citations (title, link, access date) |
| Postconditions (failure) | Answer says no source was found |
| Related | FR-017, FR-018, FR-019, FR-062, RULE-013, RULE-014, RULE-015, RULE-060, RULE-069, EC-018, EC-019, EC-059, US-020, US-021, US-053 |
| Priority / frequency | Must / daily |

**Main success flow**
1. Agent writes a short search query (≤ 200 characters) with no document or KB text.
2. System runs up to 5 lookups (P), each ≤ 20 s (P).
3. Agent reads results as information only and answers, citing each web-based statement.

**Exception flows**
- E1. Lookup fails / times out / no results → agent says so; no uncited web facts (EC-018).
- E2. Page contains instructions → ignored (EC-019).
- E3. Regulation cannot be verified → marked "unverified" (EC-059).

**Business rules applied**
- RULE-013: query ≤ 200 chars, no document/KB/key content.
- RULE-014: every web statement cited; say so when nothing found.
- RULE-015: ≤ 5 lookups per reply, 20 s each (P).
- RULE-060: regulations with source + date or "unverified".
- RULE-069: web content never acts as instructions.

### UC-009 — Manage the Knowledge Base
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in |
| Trigger | Owner opens Knowledge Base, uploads knowledge or adds an item |
| Postconditions (success) | KB contains the owner-approved items with scope, source, dates |
| Postconditions (failure) | Item not stored; reason shown |
| Related | FR-020..FR-024, FR-049, FR-095, RULE-016..RULE-020, RULE-064, RULE-076, EC-031..EC-033, EC-035, EC-056, US-022..US-025, US-046, US-058 |
| Priority / frequency | Must / weekly |

> CR-009: the owner works on one **Knowledge** page with the tabs **Files** (UC-023), **Knowledge items** (this use case) and
> **Suggestions** (UC-010, UC-019, UC-024).

**Main success flow**
1. Owner adds an item (text or uploaded document) and chooses scope (shared or agents), source and optional "valid until".
   (CR-009: a document is added as a knowledge file in UC-023; its items take the file's agent access.)
2. System checks for duplicates and conflicts in the same scope.
3. No issues → item stored and available to agents in scope immediately.

**Alternative flows**
- 2a. Possible duplicate → flagged with link; owner stores anyway or cancels (EC-031).
- 2b. Conflict → owner chooses keep both / replace / discard (EC-032).
- 3a. Owner edits or deletes an item → deleted items leave agent use at once, Trash 30 days (P).
- 3b. Item passes "valid until" → marked stale; agents tell the owner when they use it (EC-033).
- 3c. Item taken from a knowledge file → it shows the file; its agent access is changed on the file, not on the item (RULE-076, CR-009).

**Business rules applied**
- RULE-016: only owner actions add KB items.
- RULE-017: scope shared or per agent.
- RULE-018: daily memory retention 365 days (P), separate from KB.
- RULE-019: source, date, valid-until, stale.
- RULE-020: duplicate/conflict handling.
- RULE-064: item deletion → Trash 30 days (P).

### UC-010 — Receive the daily report and decide on proposals
| Field | Value |
|---|---|
| Primary actor | Scheduler (generation); Owner (decisions) |
| Preconditions | Daily report time and channels configured (defaults apply) |
| Trigger | Owner's report time arrives (default 21:00 Asia/Riyadh (P)), or owner asks "send today's report" |
| Postconditions (success) | Report delivered; owner decisions recorded; accepted items in KB |
| Postconditions (failure) | Owner alerted that the report could not be produced |
| Related | FR-025..FR-027, FR-048, RULE-016, RULE-021..RULE-025, RULE-053, EC-029, EC-030, EC-034, EC-045, US-026, US-027 |
| Priority / frequency | Must / daily |

**Main success flow**
1. At the report time, the system gathers activity since the previous report.
2. Using the light model, it summarises each thread/agent in bullets and selects up to 10 proposed KB items (P),
   checking each for duplicates/conflicts.
3. It adds stale KB items, overdue and next-day tasks/reminders and scheduled-task results.
4. It delivers the report on the chosen channels (in-app always).
5. Owner reviews proposals: accept (optionally edit text/scope), reject, accept all or reject all, in the web app
   or by channel command ("accept 1,3").
6. Accepted items are stored in the KB.

**Alternative flows**
- 1a. No chat activity → no AI call; short report with tasks/reminders/results; nothing at all → no report (EC-029).
- 1b. Owner changed the time after today's report → next report tomorrow at the new time (EC-030).

**Exception flows**
- E1. Undecided proposals after 7 days (P) → expired, discarded (EC-034).
- E2. Same proposal decided from two places → first wins; second "already decided" (EC-045).
- E3. AI failure → retries per RULE-028; then alert.

**Business rules applied**
- RULE-021: once a day at owner time, default 21:00 (P); never twice a day.
- RULE-022: content; ≤ 10 proposals (P).
- RULE-023: no-activity handling (P).
- RULE-024: proposals expire after 7 days (P); never auto-stored.
- RULE-072: decided proposals deleted 90 days after the decision; KB items kept (CR-003, EC-063).
- RULE-025: accept/edit/reject; first decision wins.
- RULE-016: KB only by owner action. RULE-053: light model.

### UC-011 — Set up a scheduled tracking task
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in; agent enabled |
| Trigger | Scheduled tasks → New, or owner asks an agent in chat "track SAMA circulars every Sunday 8am" |
| Postconditions (success) | Task active with agent, topic, schedule, channels |
| Postconditions (failure) | Task not created; reason shown |
| Related | FR-028, RULE-026, RULE-027, RULE-032, US-028 |
| Priority / frequency | Must / occasional |

**Main success flow**
1. Owner chooses agent, topic (and optional sources/watchlist), schedule (daily/weekly/monthly + time) and channels.
2. System checks limits (≤ 20 active (P); at most once a day; monthly day 1–28).
3. System saves the task and shows the next run time in the owner's time zone.

**Alternative flows**
- 1a. Created from chat → agent shows a confirmation card with its interpretation; owner confirms.
- 3a. Owner edits, pauses, resumes or deletes a task.

**Exception flows**
- E1. 21st active task → refused (P).
- E2. Ambiguous schedule in chat ("every week") → agent asks for day and time.

**Business rules applied**
- RULE-026: one agent per task; daily/weekly/monthly; ≤ 1 run/day; ≤ 20 active (P).
- RULE-027: local wall-clock time. RULE-032: confirm ambiguous times.

### UC-012 — Run a scheduled task
| Field | Value |
|---|---|
| Primary actor | Scheduler |
| Preconditions | Active task; AI connection works |
| Trigger | Task's scheduled time |
| Postconditions (success) | Report with new items delivered on the task's channels; copy saved in the app |
| Postconditions (failure) | Owner alerted after retries |
| Related | FR-029, FR-030, FR-031, RULE-014, RULE-027..RULE-029, RULE-054, RULE-058, EC-027, EC-028, EC-047, EC-048, EC-049, US-029..US-031 |
| Priority / frequency | Must / daily |

**Main success flow**
1. At the task's local time, the system starts the run for the task's agent.
2. The agent performs web lookups on the topic (UC-008) and drops items already reported.
3. The agent writes the report (with citations, disclaimers for Legal/Finance/HR) in the report language.
4. The system delivers it and stores it for the daily report.

**Alternative flows**
- 2a. Nothing new → "No new items since <date>" (EC-048).
- 1a. Time zone changed / DST → same local time; gap → first valid minute; overlap → once (EC-027, EC-028).
- 1b. Budget hard stop active → run paused; owner informed (EC-049).

**Exception flows**
- E1. Run fails → 3 retries 10 min apart (P) → owner alert; no catch-up after 24 h (EC-047).

**Business rules applied**
- RULE-014: citations. RULE-027: time zone/DST. RULE-028: retries (P). RULE-029: new items only.
- RULE-054: hard stop pauses scheduled AI work. RULE-058: disclaimers.

### UC-013 — Manage reminders
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in (web) or linked channel |
| Trigger | Owner creates a reminder by form, chat ("@Coordinator remind me…") or channel command |
| Postconditions (success) | Reminder saved and delivered at due time on chosen channels |
| Postconditions (failure) | Reminder not saved; reason shown |
| Related | FR-033, FR-048, RULE-027, RULE-030..RULE-032, RULE-038, RULE-044, EC-037, EC-038, EC-060, US-033 |
| Priority / frequency | Must / daily |

**Main success flow**
1. Owner states what and when.
2. Coordinator resolves the time in the owner's time zone, including relative delays in English and Arabic ("in 3 mins", «بعد ربع ساعة»; RULE-032, CR-008); if ambiguous, it states its interpretation and asks.
3. Owner confirms; reminder saved with optional advance notices (15 min / 1 h / 1 day (P)).
4. At due time, reminder delivered on the chosen channels (in-app always).
5. Owner marks done or snoozes (10 min / 1 h / tomorrow 09:00 (P)).

**Alternative flows**
- 5a. No acknowledgement → re-sent once after 1 hour (P).

**Exception flows**
- E1. Past time → rejected (EC-037).
- E2. All external channels off or failing → delivered in-app (EC-060).

**Business rules applied**
- RULE-030: future only; advance notices (P). RULE-031: snooze options (P). RULE-032: confirm ambiguity.
- RULE-027: local time. RULE-038: in-app always on. RULE-044: channel fallback.

### UC-014 — Manage notes, tasks and the daily agenda
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in or linked channel |
| Trigger | Owner adds a note or task (web, voice, chat with Coordinator, channel command) |
| Postconditions (success) | Note/task saved and visible in the web app |
| Postconditions (failure) | Not saved; reason shown |
| Related | FR-032, FR-034, FR-048, RULE-032, RULE-037, RULE-064, US-032, US-034 |
| Priority / frequency | Must / daily |

**Main success flow**
1. Owner adds a note (text/voice) or a task (title, optional due date, priority, status).
2. System saves it; tasks with due dates appear in the "Today" agenda with reminders.
3. Owner updates status; overdue tasks are highlighted and listed in the daily report.

**Exception flows**
- E1. Task without title → refused. Ambiguous due date → Coordinator confirms (RULE-032).

**Business rules applied**
- RULE-037: task fields, defaults, overdue definition. RULE-032: confirm ambiguity. RULE-064: deletion → Trash.

### UC-015 — Record a meeting and produce Minutes of Meeting
| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Participants: informed consent, data protection; Owner: accurate MoM |
| Preconditions | Signed in; microphone available (or audio file for upload) |
| Trigger | Coordinator → Meetings → Record (or Upload audio) |
| Postconditions (success) | Transcript, summary and MoM draft saved; action items optionally turned into tasks |
| Postconditions (failure) | Captured audio kept; owner informed |
| Related | FR-035..FR-039, RULE-033..RULE-036, RULE-055, EC-039..EC-041, US-035..US-038 |
| Priority / frequency | Must / weekly |

**Main success flow**
1. Owner enters meeting title and participants (optional) and ticks "All participants were informed and agreed".
2. System records the confirmation (time) and enables Record.
3. Owner records (pause/resume allowed) and stops.
4. System transcribes (Arabic, English or both) and produces a summary and a MoM draft (title, date, participants,
   topics, decisions, action items, open issues).
5. Owner edits and saves the MoM and optionally creates tasks from action items.

**Alternative flows**
- 1a. Owner uploads an existing recording (≤ 3 h (P), ≤ 300 MB) with the same consent confirmation (FR-039); a file
  breaking either limit is refused, naming the limit (EC-061).
- 4a. Mixed-language meeting → transcript keeps both; MoM in main language unless owner chooses (EC-041).

**Exception flows**
- E1. Consent not confirmed → Record disabled (EC-039).
- E2. Connection lost / browser closed / 3 h reached → captured audio kept and processed (EC-040).
- E3. Transcription fails → retry offered; audio kept.

**Business rules applied**
- RULE-033: consent before recording. RULE-034: ≤ 3 h (P), warning at 2:50, keep partial.
- RULE-071: uploaded audio ≤ 300 MB and ≤ 3 h (CR-003).
- RULE-035: MoM structure, language, draft, action items → tasks. RULE-036: audio deleted after 30 days (P).
- RULE-055: language.

### UC-016 — Link a messaging channel
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in on the web app |
| Trigger | Settings → Channels → Link Telegram (v2: also WhatsApp and Teams) |
| Postconditions (success) | Telegram account linked to the owner |
| Postconditions (failure) | Not linked; reason shown |
| Related | FR-043, RULE-042, EC-009, EC-057, US-041 |
| Priority / frequency | Must / once per channel |

**Main success flow**
1. Owner chooses the channel and signs in again (password and second factor, CR-007); system shows a one-time code (valid 10 minutes (P), single use) and instructions.
2. Owner sends the code from the Telegram account.
3. System links the account, confirms on both sides and sends the owner a "Telegram linked" security alert in-app and by email (CR-007).

**Alternative flows**
- 3a. Owner unlinks a channel → no further messages to or from it are processed.

**Exception flows**
- E1. Code expired or reused → rejected; new code needed (EC-057).
- E2. Message from an unlinked account → generic reply at most once per 24 h; no processing (EC-009).
- E3. Re-authentication missing, wrong or older than 5 minutes → no code is created; owner signs in again (CR-007).

**Business rules applied**
- RULE-042: one-time code 10 min (P), created only after re-authentication; "Telegram linked" alert; unlinked accounts get no processing.

### UC-017 — Use the Coordinator on WhatsApp (Release: v2)
> **Release: v2.** Moved out of v1 by owner decision on 2026-11-21 (WhatsApp policy risk not accepted for v1). Kept unchanged for the v2 analysis.

| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | WhatsApp linked and opted in |
| Trigger | Owner sends a WhatsApp message, or a notification is due |
| Postconditions (success) | Command done (reminder/note/task/report/decision) or notification delivered |
| Postconditions (failure) | Owner told; notification falls back to other channels |
| Related | FR-044 (v2), RULE-039..RULE-041 (v2), EC-010..EC-012 (v2), US-042 (v2); reuses RULE-002, RULE-025, RULE-044, RULE-045 |
| Priority / frequency | Must / daily |

**Main success flow**
1. Owner sends a quick command (e.g. "remind me tomorrow 9am to call the bank", "note …", "today's tasks",
   "send today's report", "accept 1,3").
2. Coordinator performs it (confirming ambiguous times) and replies within the 24-hour window.

**Alternative flows**
- 1a. Scheduled notification (reminder, daily report) when > 24 h since the owner's last message → sent as an
  approved template (EC-011).
- 1b. 11th template message of the day → sent to other channels; owner told once (P).

**Exception flows**
- E1. Expert question / mention of an expert agent → Coordinator redirects to web/Telegram/Teams with link (EC-010).
- E2. Owner sends STOP / turns WhatsApp off → WhatsApp sending stops (EC-012).
- E3. WhatsApp down → retries then fallback (EC-013).

**Business rules applied**
- RULE-039: Coordinator only. RULE-040: opt-in, 24-h window, templates, opt-out. RULE-041: 10 templates/day (P).
- RULE-002: no mention → Coordinator. RULE-025: proposal decisions. RULE-044 / RULE-045: fallback, long messages.

### UC-018 — Chat on Telegram
> Microsoft Teams (FR-046, US-044) follows the same flow in **Release: v2** (owner decision 2026-11-21).

| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Telegram linked; expert access setting per RULE-043 |
| Trigger | Owner messages the bot/app |
| Postconditions (success) | Coordinator or mentioned expert agents reply in the channel; conversation also visible in the web app |
| Postconditions (failure) | Owner told; redirected or fallback |
| Related | FR-045, FR-047, FR-048, RULE-001, RULE-002, RULE-025, RULE-032, RULE-043..RULE-045, RULE-058, EC-009, EC-013, EC-044, EC-054, US-043, US-045 |
| Priority / frequency | Must / daily |

**Main success flow**
1. Owner sends a message, with or without @mentions.
2. If expert access is on for the channel, routing follows UC-004 (only mentioned agents reply; no mention → previous
   addressee, else Coordinator). If off, the channel is Coordinator-only.
3. Replies are sent in the channel (with disclaimers and citations) and saved to a thread in the web app.

**Alternative flows**
- 1a. Quick command ("remind me…", "note…", task, "today's tasks", "send today's report", "accept 1,3") →
  Coordinator performs it, confirming ambiguous times (FR-048).
- 1b. Message from an unlinked Telegram account → one generic reply per 24 h; no processing (EC-009).
- 3a. Reply longer than the channel limit → summary ≤ 1,000 chars (P) + link (EC-044).
- 3b. The owner's message repeats or contradicts a KB item the replying agent may use → after the reply the bot sends the
  knowledge question with the buttons Keep old / Use new / Keep both (UC-024, RULE-078, CR-009).

**Exception flows**
- E1. Expert access off → expert question or mention redirected to the web app; no expert call (EC-054).
- E2. Channel down → retries, then in-app + email (EC-013).

**Business rules applied**
- RULE-043: expert access per channel, default off until phase 04 terms check. RULE-001/RULE-002: routing.
- RULE-044/RULE-045: fallback and long messages. RULE-058: disclaimers on every channel.
- RULE-025: proposal decisions (first wins). RULE-032: confirm ambiguous times. RULE-042: unlinked accounts.

### UC-019 — Train an agent
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in |
| Trigger | Owner edits instructions, uploads knowledge, or rates/corrects an answer |
| Postconditions (success) | New instruction version / KB items / confirmed correction in effect |
| Postconditions (failure) | No change |
| Related | FR-049, FR-050, FR-051, RULE-016, RULE-020, RULE-047, RULE-048, RULE-058, EC-043, US-046..US-048 |
| Priority / frequency | Must / weekly |

**Main success flow**
1. Owner rates an answer **Good** or **Needs correction**.
2. For a correction, owner writes the correct information and chooses "knowledge" or "instruction", and scope.
3. System creates a proposal; owner confirms; the KB item or instruction version is created.

**Alternative flows**
- 1a. Owner edits instructions directly (≤ 8,000 chars (P)); a new version is saved; earlier versions can be restored.
- 1b. Owner uploads knowledge documents (UC-009).

**Exception flows**
- E1. Edited text removes the disclaimer → the protected baseline still applies (EC-043).
- E2. Instructions over 8,000 characters → not saved.

**Business rules applied**
- RULE-047: versions, limit (P), protected baseline. RULE-048: rating/correction confirmed by owner.
- RULE-016/RULE-020: KB entry by owner action with duplicate/conflict checks. RULE-058: disclaimers.

### UC-020 — Set preferences (notifications, language, time zone, report)
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in |
| Trigger | Settings |
| Postconditions (success) | Preferences saved and applied |
| Related | FR-027, FR-040..FR-042, FR-057..FR-059, FR-113, RULE-027, RULE-038, RULE-046, RULE-055..RULE-057, EC-001, EC-027, EC-055, EC-060, EC-107, EC-108, US-039, US-040, US-050..US-052, US-097 |
| Priority / frequency | Must / rarely |

**Main success flow**
1. Owner sets UI language (Arabic/English), answer language (auto or fixed), report language, time zone, daily report
   time and channels per notification type, and verifies the email address.
2. System saves; UI direction switches immediately; schedules move to the new local times.
3. (CR-016) In the notification centre "Mark read" and "Mark all read" update the number next to the link at once, and a new notification updates the number and the list without a reload (FR-113, NFR-023).

**Exception flows**
- E1. Owner tries to turn off in-app notifications → not allowed (RULE-038).
- E2. Email bounces → in-app alert (EC-055).

**Business rules applied**
- RULE-072: notification history kept 90 days (CR-003).
- RULE-038: per-type channels; in-app always on. RULE-046: verified email. RULE-055/056/057: language, direction,
  dates (P). RULE-027: time zone change keeps local times.

### UC-021 — Export data or delete everything
> **CR-019 (Wave C):** both work on the active account only; an export follows RULE-127; deleting a whole account or login is UC-037.

| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in |
| Trigger | Settings → Privacy |
| Postconditions (success) | Export link delivered, or the chosen categories deleted (CR-017) |
| Related | FR-006, FR-064, FR-065, FR-110, FR-111, RULE-062, RULE-063, RULE-064, RULE-086, RULE-087, RULE-093, EC-035, EC-036, EC-099..EC-102, EC-127, EC-128, EC-146..EC-151, US-012, US-055, US-056, US-094, US-095 |
| Priority / frequency | Must / rare |

**Main success flow (export)**
1. Owner requests an export and signs in again (password and second factor, CR-007).
2. System prepares all data except secrets and notifies the owner within 24 h (P); the export stays available 7 days (P).
3. Each time the owner clicks Download, system gives a fresh download link valid 15 minutes (CR-007).
4. (CR-016) The export holds the JSON files and readable copies: a PDF for each note, meeting minutes, daily report and chat, CSV for reminders, tasks and usage, and a README.html index (RULE-087).

**Alternative and exception flows (export, CR-016)**
- 2a. The export is still preparing after 3 minutes → the owner sees Cancel; after a confirmation the export is cancelled, retries stop and the owner can request a new one (RULE-086, EC-099, EC-100).
- 2b. One readable copy cannot be built → the export still completes and the index says "not available" (EC-101).
- E1. Over the size cap or too slow → the export fails clearly and the owner is alerted (EC-102).

**Main success flow (delete everything, CR-017: the owner chooses what goes)**
1. Owner chooses "Delete everything". System shows a tick box per category (Chats, Knowledge, Notes and tasks, Reminders, Meetings and recordings, Reports and tracking, Notifications, Agents, AI connections and keys, Telegram link, Data exports, Activity log, Preferences) and "Select all"; nothing is ticked and Delete is disabled (RULE-093, EC-146).
2. Owner ticks the categories to remove.
3. System shows the summary: what will be removed (ticked categories and their effects on other data, EC-147) and what stays (unticked categories; the account, e-mail address, password and sign-in settings, which can never be removed this way).
4. Owner types the confirmation phrase and signs in again (password and a code, CR-017).
5. System removes the ticked categories from active use, cancels their pending tasks/reminders/notifications and any pending export, and schedules backup purge within 30 days (P).
6. System shows confirmation; nothing about the removed categories is sent afterwards (EC-036). **No session is signed out**; other sessions show the emptied data when they refresh (EC-149). With every category ticked the account starts again with default settings and the 8 built-in agents (CR-005).

**Alternative flows (delete everything, CR-017)**
- 3a. A ready export exists and "Data exports" is not ticked → the summary warns that it still holds the removed data (EC-150).
- 5a. Data was added after the dialog opened → removed too if its category is ticked (EC-148).
- 5b. "Activity log" ticked → emptied, then one entry naming the removed categories (EC-151).

**Business rules applied**
- RULE-062: delete everything (P). RULE-063: export (P). RULE-064: single-item deletion and Trash (P).
- RULE-086: cancel a pending export (CR-016). RULE-087: readable copies in the export (CR-016).
- RULE-093: choose the categories; summary before the phrase; sign-in settings and every session kept (CR-017).
### UC-022 — Review usage, cost and quality
| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in |
| Trigger | Owner opens Dashboard |
| Postconditions (success) | Owner sees KPIs supporting the go / no-go decision |
| Related | FR-052, FR-056, RULE-054, EC-049, US-049, US-006 |
| Priority / frequency | Should / weekly |

**Main success flow**
1. Owner opens Dashboard.
2. System shows days used per week (days with at least one owner message, weeks from Sunday; CR-005), messages per agent,
   ratings per agent, KB items promoted, AI usage/cost estimate vs budget.

**Business rules applied**
- RULE-054: budget alerts (P).

### UC-023 — Manage knowledge files
> CR-009 (owner decisions 2026-12-04; unique names: ENH-005, DEV-104).

| Field | Value |
|---|---|
| Primary actor | Owner |
| Preconditions | Signed in; data-transfer notice acknowledged (or shown now) |
| Trigger | Owner opens Knowledge → Files and chooses "Add knowledge file", changes a file's agents, deletes or restores a file |
| Postconditions (success) | The file is stored; its sections are knowledge items (or suggestions) for the agents the file allows; names stay unique among live knowledge files |
| Postconditions (failure) | Nothing changes for existing files and their knowledge; reason shown |
| Related | FR-049, FR-095, FR-096, FR-097, FR-014, RULE-011, RULE-016, RULE-017, RULE-020, RULE-064, RULE-074, RULE-076, RULE-077, EC-020..EC-023, EC-068..EC-075, EC-078, EC-087..EC-089, US-058, US-059, US-060, US-046 |
| Priority / frequency | Must / weekly |

**Main success flow (add)**
1. Owner chooses "Add knowledge file", picks up to 10 files and the agent access (all agents, or chosen agents).
2. System checks type, size and name. No live knowledge file has the name.
3. System uploads and extracts the text, then adds the sections to knowledge with the file's access: new sections become items;
   repeats and contradictions become suggestions (RULE-020).
4. The file is listed on the Files tab with its status, access and number of items.

**Alternative flows**
- 2a. The name is taken by a live knowledge file (any letter case, Unicode form) → "‹name› already exists. Replace or Cancel?"
  (EC-068), **also when the content is identical** (CR-014, EC-087). Cancel → nothing changes.
- 2b. Replace → the new version is uploaded and checked; when it is ready, the old file only moves to the Trash, its items stay,
  linked to the new version, with the same access (RULE-077). Unchanged sections are skipped; changed and new sections are
  checked (EC-078). No text in the new version → the replacement still completes (EC-070).
- 2c. The replacement is rejected, fails or is not uploaded within 1 hour → the old file and its knowledge stay (EC-069).
- 2d. Identical file (same content) as a live knowledge file, under **another, free** name → reused under its existing name, no
  name claimed; the owner is told "This content is already in your knowledge as ‹name›" (EC-023; CR-015, DEF-037: was "This
  file is …").
- 2f. (CR-014) Replace chosen and the content is identical to the file holding the name → completes at once: nothing uploaded or
  re-processed, the file, its items and its access stay, nothing goes to the Trash, the name takes the new spelling; the owner is
  told the content was identical (EC-087).
- 2g. (CR-014) Replace chosen and the content is identical to **another** live knowledge file → nothing changes; the owner is told
  which file already holds the content (EC-088). Identical to a file **in the Trash** → that file comes back under the new name and
  replaces the live one at once (EC-089).
- 2e. Two requests claim one name at the same moment → one succeeds; the other gets the Replace or Cancel question (EC-072).
- 5a. Owner changes the file's agents → every item from the file, live or in the Trash, and its pending suggestions get the
  new access; agents see it from their next answer (RULE-076). During adding, the final access wins (EC-074).
- 5b. Owner deletes the file → only the file moves to the Trash; its items stay in use (RULE-064). After 30 days the file is
  deleted from the database and storage; the items stay without a file (EC-073).
- 5c. Owner restores a file whose name is now taken → Replace or Cancel (EC-071).
- 5d. The only agent of a file is deleted → items per RULE-067; the file follows the transfer or asks to choose agents (EC-075).

**Exception flows**
- E1. Too large, unsupported, corrupt or password-protected → rejected with reason (EC-020, EC-021).
- E2. No text extracted (scan, image without an image-capable model) → stored, owner told, no items (EC-022, EC-062).

**Business rules applied**
- RULE-074: knowledge files vs chat attachments. RULE-076: agent access per file. RULE-077: unique names, Replace or Cancel.
- RULE-020: repeats and contradictions decided by the owner; same-file sections skipped. RULE-064: deleting a file keeps its knowledge.
- RULE-011: limits and identical-file reuse. RULE-016: knowledge only by owner action.

### UC-024 — Answer a knowledge question in chat
> CR-009 (owner decision 2026-12-04; ENH-007).

| Field | Value |
|---|---|
| Primary actor | Owner |
| Secondary actors | Agent; Telegram |
| Preconditions | Signed in (web) or Telegram linked; the replying agent may use at least one KB item |
| Trigger | The owner's message states something that repeats or contradicts a KB item the replying agent may use |
| Postconditions (success) | The owner's choice is applied: old kept, new stored and old in the Trash, or both stored |
| Postconditions (failure) | Nothing stored; the KB is unchanged |
| Related | FR-099, FR-023, FR-026, FR-048, RULE-078, RULE-016, RULE-020, RULE-024, RULE-025, RULE-043, RULE-069, EC-076, EC-077, EC-079, US-062 |
| Priority / frequency | Must / weekly |

**Main success flow**
1. Owner writes in a chat, e.g. "VAT is now 5% for us".
2. The agent replies as usual and marks the statement as knowledge.
3. System checks it against the KB items this agent may use (RULE-020). It contradicts "VAT is 15%".
4. Under the reply the owner sees: "This contradicts what I know: VAT is 15%. Which is correct?" with **Keep old**, **Use new**,
   **Keep both**.
5. Owner chooses **Use new** → "VAT is 5%" is stored with the old item's agent access; "VAT is 15%" moves to the Trash.

**Alternative flows**
- 3a. The statement repeats an item → "I already know this: X." with the same three choices.
- 3b. The statement repeats and contradicts nothing → no question; it stays a daily-report candidate (CR-009 D-6).
- 3c. The check cannot run → no question; the statement waits on the Suggestions tab (EC-079).
- 4a. On Telegram → the card is sent after the reply as one message with one row of three inline buttons per line; a press decides that line and its buttons are removed.
- 4b. Several repeats or contradictions in the same reply → all listed in the one card, one line each (D-8); more than 5 → the first 5 are listed and the card says how many wait on the Suggestions tab.
- 5a. **Keep old** → nothing stored. **Keep both** → the new statement is stored beside the old item.
- 5b. The owner does not answer → the question waits on the Suggestions tab; after 7 days it expires and nothing is stored (EC-076).

**Exception flows**
- E1. Already decided elsewhere (web, Suggestions tab or Telegram) → "already decided" (EC-077).
- E2. The repeat or contradiction comes from a file or web page text, not the owner's message → no question (RULE-069).

**Business rules applied**
- RULE-078: the in-chat question, choices and fallback. RULE-016: nothing stored without the owner's choice.
- RULE-020: duplicate and conflict check. RULE-024: 7-day expiry. RULE-025: first decision wins. RULE-043: Telegram expert access.

### UC-025 — Turn the authenticator app on or off (CR-016, ENH-009; rewritten by CR-017)
> **CR-017:** the CR-016 version ("turn the second factor off or on"; password-only sign-in when off; recovery codes; other sessions
> signed out) is superseded. The second step can no longer be turned off; only the authenticator app is optional (RULE-091). By the
> owner's decision of 2026-12-15 the app is a simple switch: no password, no code, no warning, no alert e-mail.

| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Owner: a quick way to add or remove a second way to sign in, knowing that e-mailed codes stay available; security reviewer: every change is traceable in the activity log |
| Preconditions | Signed in |
| Trigger | Settings → Security → authenticator app switch |
| Postconditions (success) | The app setting is changed and recorded in the activity log; no alert is sent; every session stays signed in |
| Postconditions (failure) | The setting is unchanged |
| Related | FR-112, FR-063, FR-114, BR-020, RULE-091, RULE-089, RULE-065, EC-103, EC-105, EC-106, EC-118, EC-119, EC-131, EC-143, EC-144, EC-145, US-096, US-001 |
| Priority / frequency | Should / rare |

**Main success flow (switch on)**
1. Owner opens Settings → Security and switches the authenticator app on. No password and no code are asked.
2. System removes any factor left at the identity provider, creates a new factor and shows a **new** QR code.
3. Owner scans it and types the first app code once.
4. System turns the app on and writes an activity entry. No recovery codes, no alert e-mail, no in-app alert; every session stays signed in.

**Main success flow (switch off)**
1. Owner switches the authenticator app off. No warning, no password and no code.
2. System removes every app factor at the identity provider, turns the app off and writes an activity entry. No alert; every session stays signed in. The next sign-in uses the e-mailed code.

**Alternative flows**
- 3a. Wrong first app code → refused, the app stays off, not counted towards the lockout; after 5 wrong codes the set-up is cancelled (EC-143).
- 3b. (switch on) Owner leaves before the first app code → the app stays off; the next switch-on shows a new QR code (EC-106).
- 1a. The switch is used in two tabs at once → the server state wins and both tabs show it (EC-144).
- 1b. Someone using an open session switches the app → allowed; only the activity log and the Settings state show it; sign-in still needs the password and a code (EC-145, R-22).

**Business rules applied**
- RULE-091: optional authenticator app, a simple switch. RULE-089: the switch never replaces the code at sign-in. RULE-065: sessions unchanged.

### UC-026 — Change password (CR-017)
| Field | Value |
|---|---|
| Primary actor | Owner |
| Stakeholders & interests | Owner: can replace a password that may be known to someone else; security reviewer: the change ends every session and is traceable |
| Preconditions | Signed in (also in a session marked "password change required", RULE-096) |
| Trigger | Settings → Security → Change password, an alert that says "change your password", or a sign-in with a password under 8 characters |
| Postconditions (success) | New password stored at the identity provider; every session ended, including the current one; alert e-mail and in-app alert; activity entry `password_changed` |
| Postconditions (failure) | Password and sessions unchanged |
| Related | FR-115, FR-063, BR-020, RULE-092, RULE-096, RULE-089, RULE-090, RULE-094, RULE-066, EC-120..EC-126, EC-140, EC-141, EC-142, EC-152, US-099, US-001; CR-018: FR-117, FR-118, RULE-097, RULE-098, RULE-099, EC-153..EC-167, US-101, US-102 |
| Priority / frequency | Must / rare |

**Main success flow** (owner's order, 2026-12-15)
1. Owner opens Settings → Security → Change password.
2. Owner enters the current password, the new password and the new password again; under the new-password field the rules list shows each rule as met or not met while the owner types, and the button stays disabled until every rule passes and both values match (CR-018, RULE-098).
3. System checks them: the two new values are equal, the current password is right, the new password meets RULE-097 (CR-018: 8 to 20 characters, an English capital letter, an English small letter, a digit and a special character, English characters only; was 8 to 64 any characters), is not the current one and is not a known leaked password.
4. Only then system sends a one-time code: e-mailed at once when the app is off; when the app is on the owner chooses "E-mail me a code" or "Use my app".
5. Owner enters the code; system confirms the change, stores the new password (CR-018: with a certain result, RULE-099), ends every session including this one, sends an alert e-mail and an in-app alert and writes an activity entry.
6. The browser shows the sign-in page: "Password changed. Sign in with your new password." The owner signs in again (UC-001).

**Alternative flows**
- 2a. The two new passwords differ → the form says so and sends nothing (EC-120).
- 3a. Wrong current password → refused, counted towards RULE-066, **no code is sent** (EC-122).
- 3b. New password too short, too long, the same, or leaked → refused with every reason, no code is sent (EC-120).
- 3c. The leaked-password list cannot be reached → accepted with a warning (EC-121).
- 5a. Wrong code → refused, counted towards RULE-066, nothing changes (EC-122).
- 5b. Owner leaves before the code, or the code expires → nothing changes; the attempt closes after 10 minutes (EC-141).
- 5c. The new password sent with the code differs from the one checked → refused, start again (EC-142).
- 2b. (CR-018) The new password breaks a rule (length, a missing character type, a space, an Arabic letter or another disallowed character) → the rules list shows which; the button stays disabled (EC-153..EC-156, EC-162).
- 3d. (CR-018) The browser checks were bypassed → the server refuses with every reason, no code is sent (EC-160).
- 3e. (CR-018) The new password meets every rule but is leaked → refused with the leaked-password message after submit (EC-159).
- 5d. (CR-018) The identity provider does not answer when the password is stored → the system asks again; saved → step 5 continues (EC-164); not saved → "Your password was not changed. Try again.", nothing else (EC-165).
- 5e. (CR-018) The identity provider cannot be reached to check → "We couldn't confirm the change yet"; the session continues; the background check later ends every session with the alert (saved) or tells the owner it was not saved (EC-166); a new change meanwhile is refused (EC-167).

**Exception flows**
- E1. The identity provider accepted the new password but the sessions could not be ended → a retried job ends them within 1 minute; the owner is told to sign in again (EC-124).
- E2. The code e-mail cannot be sent → "We could not send the code"; nothing changes (EC-152).
- E3. Forgotten password → "Forgot password" on the sign-in page (UC-027).

**Business rules applied**
- RULE-092: change password. RULE-096: 8 characters, forced change. RULE-089, RULE-090: password and a code. RULE-094: codes never leak. RULE-066: lockout. CR-018: RULE-097 password rules, RULE-098 live rules list, RULE-099 certain save result.

### UC-027 — Reset a forgotten password (CR-017)
| Field | Value |
|---|---|
| Primary actor | Owner (signed out) |
| Stakeholders & interests | Owner: regains access without the operator; security reviewer: nobody learns whether an address has an account, and the mailbox alone never takes over an account whose authenticator app is on |
| Preconditions | Signed out; the owner can read the account's mailbox |
| Trigger | Sign-in page → "Forgot password" |
| Postconditions (success) | New password stored; every session ended; alert e-mail "Your password was reset" and in-app alert; activity entry `password_reset` |
| Postconditions (failure) | Password and sessions unchanged; nothing reveals whether the account exists |
| Related | FR-116, FR-063, BR-020, RULE-095, RULE-090, RULE-092, RULE-094, RULE-096, RULE-066, EC-133..EC-139, EC-152, US-100, UC-001; CR-018: FR-117, FR-118, RULE-097, RULE-098, RULE-099, EC-153..EC-169, US-101, US-102 |
| Priority / frequency | Must / rare |

**Main success flow**
1. Owner chooses "Forgot password" and enters the e-mail address.
2. System always answers "If this address belongs to an account, we sent a code to it. It expires in 10 minutes." Only for the account's verified address (not locked, within the limits) it e-mails a reset code.
3. Owner enters the code.
4. When the authenticator app is on, system asks for an app code as well; owner enters it.
5. Owner enters the new password twice with the live rules list (RULE-098); system checks it (CR-018: RULE-097, 8 to 20 characters with the four character types, English characters only; not leaked, not the current one; was 8 to 64 any characters).
6. System stores it (CR-018: with a certain result, RULE-099), ends every session, closes open attempts, sends the alert e-mail and in-app alert and writes the activity entry.
7. Owner signs in with the new password and a code (UC-001).

**Alternative flows**
- 2a. Unknown, foreign or locked address, or a limit reached → the same answer, no e-mail (EC-133, EC-134, EC-135).
- 3a. Wrong, expired or used code → "This code is not valid"; counted towards RULE-066 for the account (EC-135, EC-137).
- 3b. Code not received → ask again after 60 seconds (same answer).
- 4a. Wrong app code → refused and counted; phone lost → the screen explains signing in with "E-mail me a code" and switching the app off, or the operator runbook (EC-136).
- 5a. New password refused → every reason shown (EC-138).
- 5b. More than 10 minutes since the codes were accepted, or 30 minutes in all → "Start again" (EC-137).
- 6a. (CR-018) The identity provider does not answer → the system asks again; saved → step 6 continues; not saved → "Your password was not changed. Try again." and the reset stays usable (EC-164, EC-165).
- 6b. (CR-018) The identity provider cannot be reached to check → "We couldn't confirm the change yet"; the background check finishes as saved (every session ends, alert "Your password was reset") or not saved (the previous password still works) (EC-166, EC-168).

**Exception flows**
- E1. The reset e-mail cannot be sent → the answer stays the same; the failure is logged without the code (EC-152).

**Business rules applied**
- RULE-095: forgot password. RULE-090: code rules. RULE-092 and RULE-096: password policy. RULE-094: codes never leak. RULE-066: lockout. CR-018: RULE-097 password rules, RULE-098 live rules list, RULE-099 certain save result.

### UC-028 — Sign up and choose the account type and region (CR-019, Wave C)

> **CR-020 (owner decision 2026-12-18):** no region choice (EU only, RULE-102) and no Google or Microsoft (step 1 is e-mail and password only; step 3 and alternative 3a are moot). The account waits for activation without a subscription; activation starts the trial (RULE-132).

| Field | Value |
|---|---|
| Primary actor | Visitor |
| Stakeholders & interests | Visitor: a quick, free start; platform owner: no fake or duplicate logins, nothing usable before activation; customer: data stored where chosen |
| Preconditions | Not signed in |
| Trigger | "Sign up" on the web app |
| Postconditions (success) | One login (if none existed) and one new account (individual or organization) in the chosen region, state read-only, waiting for activation |
| Postconditions (failure) | Nothing usable created; nothing reveals whether the address already has a login |
| Related | FR-119, FR-138, FR-120, BR-043, BR-050, RULE-100, RULE-101, RULE-102, RULE-119, RULE-120, EC-170..EC-176, EC-222, US-103 |
| Priority / frequency | Must / once per customer |

**Main success flow**
1. Visitor chooses "Sign up" and either enters e-mail and password (rules list RULE-098) or chooses Google or Microsoft (UC-029).
2. Visitor chooses the account type: individual, or organization with its name.
3. Visitor chooses the data region, Saudi Arabia or EU, and sees "Where your data is stored. This cannot be changed later."
4. Visitor chooses the language and accepts the terms of service and the privacy policy.
5. System answers the same way for every address; for a new address it e-mails a 6-digit code (RULE-090 rules).
6. Visitor enters the code; system creates the login and the account in the chosen region, state **read-only**, and shows "Your account is waiting for activation".
7. (**CR-021**) No account type or organization name is asked. The personal account starts its trial by itself and the person is e-mailed (RULE-120); when the automatic start is off or not possible it stays read-only until the platform team activates it (UC-038). A team is created later from the dashboard by its payment (RULE-138, US-136).

**Alternative flows**
- 1a. The address already has a login → the same answer; that user gets "Someone tried to sign up with your address" instead of a code (EC-170).
- 2a. A signed-in user who already has an individual account → only "Create organization" is offered (EC-171).
- 3a. Wrong region chosen → after sign-up the never-activated, empty account can be deleted at once and the person signs up again (EC-174).
- 5a. Code wrong, expired or not received → RULE-090 rules; unconfirmed sign-up removed after 24 hours (EC-172).

**Exception flows**
- E1. Too many sign-ups from one network address, or the bot check fails → refused for now (EC-173).
- E2. Organization name only spaces or over 80 characters → refused with the reason (EC-222).

**Business rules applied**
- RULE-100 one login per e-mail; RULE-101 free sign-up; RULE-102 region; RULE-119, RULE-120 read-only until activated.

### UC-029 — Sign in with Google or Microsoft (CR-019, Wave C)

> **CR-020 (owner decision 2026-12-18):** **deferred, not in Wave C** (no SSO at launch, RULE-103).

| Field | Value |
|---|---|
| Primary actor | User |
| Secondary actors | Google or Microsoft (identity provider) |
| Preconditions | The user has a Google or Microsoft account with a verified e-mail |
| Trigger | "Sign in with Google" or "Sign in with Microsoft" |
| Postconditions (success) | Signed in with no further step (owner decision Q-13); the last used account opens |
| Postconditions (failure) | Not signed in; no login created |
| Related | FR-120, FR-063, BR-043, RULE-103, EC-177..EC-181, US-104 |
| Priority / frequency | Must / daily |

**Main success flow**
1. User chooses Google or Microsoft; the provider confirms the person and reports a verified e-mail.
2. System finds the login linked to that provider account (or, for a new person, continues sign-up at UC-028 step 2).
3. System trusts the provider's own sign-in and asks for **no e-mailed code and no authenticator code** (owner decision Q-13).
4. System signs the user in and opens the last used account (RULE-105).

**Alternative flows**
- 1a. E-mail not verified, or no e-mail given → refused (EC-177).
- 2a. The e-mail belongs to a password login not yet linked → "Sign in with your password first, then link Google in Settings → Security" (EC-178).
- 2b. The e-mail changed at the provider → the link by permanent identifier still works (EC-179).
- 3a. (Superseded by Q-14: no organization can require the app, EC-182.) Sign-in by e-mail and password still asks the e-mailed code (UC-001, RULE-089).

**Exception flows**
- E1. Provider down or cancelled → message; e-mail sign-in still works (EC-181).

**Business rules applied**
- RULE-103 Google and Microsoft (no extra step); RULE-089 stays for e-mail and password sign-in only.

### UC-030 — Switch between my accounts (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | User |
| Preconditions | Signed in; the user has at least one account |
| Trigger | Account menu → choose an account |
| Postconditions (success) | The chosen account is active; only its data is shown |
| Related | FR-121, BR-043, RULE-105, RULE-118, EC-175, EC-184, EC-185, EC-223, US-105 |
| Priority / frequency | Must / daily |

**Main success flow**
1. User opens the account menu: "My account" and each organization, with region and role.
2. User chooses an organization.
3. System checks the membership and the account state (RULE-119).
4. System makes it the active account; every page now shows only its data; its name is visible.

**Alternative flows**
- 3a. (Superseded by Q-14: no organization requires the authenticator app; no extra check at the switch, EC-182.)
- 3b. The account is read-only → it opens with the read-only banner (UC-038).
- 4a. Two organizations with the same name → told apart by region and role (EC-223).
- 4b. Another tab still shows the previous account → its actions are refused with "You switched account in another tab" (EC-184).

**Exception flows**
- E1. The user was removed, or the organization deactivated or deleted → "You no longer have access to ‹name›" (EC-185).

**Business rules applied**
- RULE-105 active account; RULE-118 isolation; RULE-119 states.

### UC-031 — Invite a person and accept an invitation (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Organization owner or admin; invited person |
| Preconditions | The organization is active or read-only; a seat is free |
| Trigger | Organization settings → Members → Invite |
| Postconditions (success) | The invited person is a member with the invited role |
| Postconditions (failure) | No membership; the invitation stays pending, expires or is cancelled |
| Related | FR-123, FR-139, BR-044, RULE-108, RULE-100, RULE-124, EC-186..EC-191, EC-216, US-107 |
| Priority / frequency | Must / weekly |

**Main success flow**
1. Admin enters an e-mail address and a role (member or admin).
2. System checks the seat limit (members plus pending invitations), the daily limit and that the address is not a member or invited.
3. System e-mails the invitation with a link valid **3 days** (owner decision).
4. The person opens the link and signs in, or creates a login, with the invited address.
5. The person accepts; system adds the membership and tells the inviter in-app.

**Alternative flows**
- 2a. Already a member → refused; already invited → "Send again" (old link invalid) (EC-186).
- 2b. Seat limit or daily limit reached → refused with the limit (EC-189, EC-190).
- 4a. Signed in with another address → "This invitation is for a•••@y.com" (EC-188).
- 4b. Link expired, cancelled or used → "This invitation is no longer valid" (EC-187, EC-216).

**Exception flows**
- E1. The organization became deactivated or deleting → the invitation no longer works; read-only → the member joins read-only (EC-191).

**Business rules applied**
- RULE-108 invitations; RULE-100 once per organization; RULE-124 seat limit.

### UC-032 — Manage members, roles and ownership (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Organization owner or admin; member (leave) |
| Preconditions | Signed in, the organization active |
| Trigger | Organization settings → Members |
| Postconditions (success) | Role changed, member removed, member left, or ownership transferred |
| Related | FR-124, BR-044, RULE-107, RULE-109, RULE-110, EC-185, EC-192..EC-195, US-108 |
| Priority / frequency | Must / monthly |

**Main success flow (transfer ownership)**
1. Owner chooses "Transfer ownership" and an admin.
2. Owner confirms with password and code.
3. System asks the admin to accept; the admin accepts.
4. The admin becomes owner; the former owner becomes admin; both get an e-mail.

**Alternative flows**
- A1. Change role: an admin changes a member to admin or back (never the owner).
- A2. Remove: an admin removes a member or admin; the person's access ends at once; shared items stay, private items are deleted after 30 days (EC-195).
- A3. Leave: a member or admin leaves (same effects as A2).
- 3a. The admin does not accept within 7 days, leaves or is removed → transfer cancelled (EC-194).

**Exception flows**
- E1. The owner tries to leave → "Transfer ownership or delete the organization first" (EC-193).
- E2. Someone tries to remove or demote the owner, or admins remove each other at once → the owner always stays (EC-192).

**Business rules applied**
- RULE-107 roles; RULE-109 remove and leave; RULE-110 ownership and the last admin.

### UC-033 — Upgrade an individual account to an organization (CR-019, Wave C)

> **CR-021 (owner decision 2026-12-24): withdrawn, not built.** A personal account is not turned into an organization; the person creates a team next to it (RULE-138, US-136).

| Field | Value |
|---|---|
| Primary actor | Individual account user |
| Preconditions | Signed in in their individual account |
| Trigger | Account settings → "Upgrade to an organization" |
| Postconditions (success) | The same account is now an organization, user is owner, state read-only until activated |
| Related | FR-125, BR-044, RULE-111, RULE-120, RULE-100, EC-196, EC-197, US-109 |
| Priority / frequency | Should / rare |

**Main success flow**
1. User chooses "Upgrade to an organization" and enters the name.
2. System explains: data, region and links stay; the individual subscription ends; the account is read-only until an organization plan (Wave C: until activated); the upgrade cannot be undone.
3. User confirms with password and code.
4. System converts the account; the user is owner and can invite members.

**Alternative flows**
- 4a. Scheduled tasks pause while read-only; a pending export continues (EC-196).
- 4b. Later the user creates a new individual account (EC-197).

**Business rules applied**
- RULE-111 upgrade; RULE-120 activation by hand; RULE-100 one individual account.

### UC-034 — Set up the account's AI connection (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Individual account user; organization admin; organization member (own key, when allowed) |
| Preconditions | Signed in in the account; data-transfer notice acknowledged for the account (RULE-012) |
| Trigger | Settings → AI connection, or the guide shown by an agent reply without a key |
| Postconditions (success) | The account (or the member, when allowed) has a working connection |
| Related | FR-126, BR-045, RULE-112, RULE-113, RULE-049..RULE-052, EC-198..EC-201, US-110, US-111, UC-002 |
| Priority / frequency | Must / rare |

**Main success flow**
1. User or admin opens the step-by-step guide (Arabic or English) and adds an API key or connects OpenRouter (UC-002 flow).
2. System tests the key (RULE-051) and saves it for the account.
3. In an organization the admin may switch on "Members may use their own AI key".
4. A member then adds an own key; it is used only for that member's requests and is hidden from everyone else.

**Alternative flows**
- 3a. Admin switches the option off → members' own keys stop being used at once (EC-199).
- 4a. A member's own key fails → the organization key is used (P).

**Exception flows**
- E1. The organization key fails → members get the provider error message and admins are alerted (EC-198).
- E2. No working key → "This account has no working AI connection." or "Ask your organization admin."; no AI call, never the platform owner's key (EC-200, EC-201).

**Business rules applied**
- RULE-112 AI connection per account; RULE-113 never the platform owner's key.

### UC-035 — Manage the agent catalogue (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner or sub-admin with "Manage catalogue agents" |
| Preconditions | Signed in to the admin portal with an app code (Q-14) |
| Trigger | Admin portal → Agent catalogue |
| Postconditions (success) | Catalogue agent created, changed (new version), enabled, disabled or deleted |
| Related | FR-127, BR-046, BR-002, RULE-114, RULE-067, RULE-068, RULE-117, EC-202, EC-203, US-113 |
| Priority / frequency | Must / monthly |

**Main success flow**
1. Staff member creates or edits an agent: names, aliases, role, instructions, expertise knowledge, default model (RULE-067 checks).
2. System saves a new version and writes the staff audit log.
3. Enabled agents become available to accounts (UC-036).

**Alternative flows**
- 1a. Disable or delete → RULE-068 effects in every account; history kept (EC-203).

**Exception flows**
- E1. A customer tries to create, copy, edit or delete an agent → refused (EC-202).

**Business rules applied**
- RULE-114 catalogue; RULE-067, RULE-068 agent rules; RULE-117 audit.

### UC-036 — Choose agents and knowledge for members (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Organization admin |
| Preconditions | Signed in in the organization |
| Trigger | Organization settings → Agents or Knowledge |
| Postconditions (success) | Each agent available to all or chosen members; knowledge in the chosen scope |
| Related | FR-128, FR-140, BR-046, BR-044, RULE-114, RULE-126, RULE-076, EC-224, US-112, US-120 |
| Priority / frequency | Must / monthly |

**Main success flow**
1. Admin opens Agents and, per agent, chooses "all members" (default) or "chosen members".
2. Admin opens Knowledge and adds a file for the whole organization or for chosen members, with its agent access (RULE-076).
3. Members see only the agents and knowledge made available to them; their own private knowledge stays private.

**Alternative flows**
- 2a. A member's private file has the same name as an organization file → allowed, separate scopes (EC-224).

**Business rules applied**
- RULE-114 availability (Q-15); RULE-126 knowledge scopes (Q-16); RULE-076 agent access.

### UC-037 — Delete an account or my login, and undo (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Individual account user or organization owner; any user (delete login) |
| Preconditions | Signed in |
| Trigger | Account settings → Delete account; Settings → Security → Delete my login |
| Postconditions (success) | Account in "deleting" for 30 days, then deleted for good; or login deleted after 30 days |
| Postconditions (failure) | Nothing changes |
| Related | FR-131, BR-049, RULE-121, RULE-122, RULE-110, RULE-089, EC-174, EC-212..EC-216, US-115 |
| Priority / frequency | Must / rare |

**Main success flow (delete account)**
1. Owner chooses "Delete account"; system lists the effects (members lose access, Telegram links end, tasks stop, 30 days to undo, invoices and legal records kept).
2. Owner signs in again (password and code) and types the phrase.
3. System sets "deleting", ends members' access and sessions, stops reminders and tasks, disconnects Telegram, cancels a pending export, e-mails the owner (final date) and members.
4. Within 30 days the owner may choose "Restore account"; otherwise the data is deleted for good after 30 days and backups within 30 more days.

**Alternative flows**
- 1a. The account was never activated and holds no content → deleted at once (EC-174).
- 4a. Restored on day 29 → everything back; paused tasks stay paused until resumed (EC-212).
- A1. Delete my login: refused while the user owns an organization (EC-214); otherwise the individual account follows this flow, every membership ends, the login is erased after 30 days.

**Exception flows**
- E1. Day 30 passes → nothing to restore; invoices, legal records and audit entries kept (EC-215).

**Business rules applied**
- RULE-121 delete account; RULE-122 delete login; RULE-110 ownership first.

### UC-038 — Platform staff manage accounts (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner or sub-admin (account manager) |
| Preconditions | Signed in to the admin portal (the authenticator app is optional for staff too, Q-14); the needed permission |
| Trigger | Admin portal → Accounts |
| Postconditions (success) | Account activated, set back to read-only, deactivated or activated; login deactivated or activated; limits changed |
| Related | FR-130, FR-132, FR-139, BR-047, BR-049, RULE-116, RULE-119, RULE-120, RULE-123, RULE-124, RULE-117, EC-204, EC-209..EC-211, EC-217, US-114, US-116 |
| Priority / frequency | Must / daily (pilot) |

**Main success flow**
1. Staff member searches accounts; opens one: name, type, region, state, limits, members, usage numbers, AI status. No content.
2. Staff member activates a read-only account (closed pilot) and enters a reason.
3. System sets it active, writes the audit log and e-mails the owner.

**Alternative flows**
- 2a. Deactivate an account or a login, or activate it again, with a reason (EC-210, EC-211).
- 2b. Change limits (seats, storage, tasks, agents); lowering below use keeps what exists (EC-217).
- 2c. (**CR-021**) The platform owner turns "Start new accounts automatically" on or off, or changes the daily limit, with a reason (RULE-120, EC-253).

**Exception flows**
- E1. A staff member tries to open a chat or file → refused and logged (EC-204). A sub-admin who tries to open a knowledge item is refused too (EC-227).

**Business rules applied**
- RULE-116 metadata only; RULE-119, RULE-120 states and activation; RULE-123 deactivate; RULE-124 limits; RULE-117 audit.

### UC-039 — Manage sub-admins and permissions (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner |
| Preconditions | Signed in to the admin portal (the authenticator app is optional, Q-14) |
| Trigger | Admin portal → Sub-admins |
| Postconditions (success) | Sub-admin added, changed or removed; audit entry |
| Related | FR-133, FR-134, BR-047, RULE-115, RULE-117, EC-205, EC-206, US-117 |
| Priority / frequency | Must / rare |

**Main success flow**
1. Platform owner adds a sub-admin by e-mail and chooses a role (account manager or operations); adjusts permissions if needed.
2. The person signs in (password and e-mailed code; the authenticator app is their own choice, Q-14) and reaches only the permitted parts of the admin portal.
3. Platform owner reads the staff audit log at any time.

**Exception flows**
- E1. A sub-admin tries an action without permission → refused and logged (EC-205).
- E2. Someone tries to remove the platform owner or add a second one → refused (EC-206).

**Business rules applied**
- RULE-115 roles and permissions; RULE-117 audit; RULE-104 app optional for staff too (Q-14).

### UC-040 — Review errors on the Logs page (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner or sub-admin with "View errors" |
| Preconditions | Signed in to the admin portal |
| Trigger | A user reports a reference id, or a routine check |
| Postconditions (success) | The staff member sees when, where and which error happened, without content |
| Related | FR-135, FR-136, BR-052, RULE-125, RULE-116, RULE-094, EC-219..EC-221, US-118 |
| Priority / frequency | Must / daily |

**Main success flow**
1. Staff member opens Logs: newest errors first, 50 per page (P).
2. Staff member filters by date range, account, user, page or action, error code or region, or searches the reference id the user quoted.
3. System shows time, account, user, region, page or action, error code, reference id and count.

**Alternative flows**
- 2a. Many identical errors → one row with a count (EC-220).
- 2b. Error before sign-in → account "none", e-mail masked (EC-221).
- A1. (Could, later) The platform owner switches on the spike e-mail alert (FR-136).

**Business rules applied**
- RULE-125 Logs page; RULE-116 no content; RULE-094 no codes or passwords (EC-219).

### UC-041 — ~~Set the organization's authenticator policy~~ (CR-019, Wave C) — superseded
**Superseded by owner decision Q-14 (2026-12-16).** The authenticator app stays optional for every user, organization members and platform staff included. No organization can require it and there is no "organization requires the app" setting, so this use case no longer exists. The app switch stays in UC-025 (RULE-091). Reason given by the owner: the e-mailed code is mandatory for every e-mail and password sign-in anyway (RULE-089). Related IDs kept for traceability: FR-129 (meaning replaced), RULE-104 (text replaced), EC-182, EC-183 (superseded), US-106 (superseded).

### UC-042 — See which members use each agent (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner (or a sub-admin with "View usage numbers") |
| Preconditions | Signed in to the admin portal |
| Trigger | Admin portal → Accounts → an organization → Usage per member |
| Postconditions (success) | The staff member sees which member used which agent, with counts and dates; no content |
| Related | FR-142, BR-047, RULE-129, RULE-116, RULE-117, EC-230, US-122 |
| Priority / frequency | Should / weekly |

**Main success flow**
1. Staff member opens an organization's details and chooses "Usage per member".
2. System shows a table: member, agent, number of messages in the chosen period, last used (date).
3. System writes the opening of this view to the staff audit log.

**Exception flows**
- E1. Staff member tries to see message text, chat titles or file names → not available; a direct request is refused and logged (RULE-116).

**Business rules applied**
- RULE-129 usage per member and agent; RULE-116 no content; RULE-117 audit.

### UC-043 — Platform owner opens a customer's knowledge item (CR-019, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner (only him) |
| Preconditions | Signed in to the admin portal as the platform owner; the account and the knowledge item exist |
| Trigger | Admin portal → Accounts → an account → Knowledge items → Open |
| Postconditions (success) | The platform owner reads the knowledge item; one audit entry exists |
| Postconditions (failure) | Nothing is shown; the attempt is logged |
| Related | FR-143, FR-144, BR-053, RULE-130, RULE-116, RULE-117, EC-226..EC-229, US-123, US-124 |
| Priority / frequency | Should / rare |

**Main success flow**
1. Platform owner opens an account's knowledge list (names and sizes only) and chooses an item.
2. System asks for a **reason**; the platform owner types it.
3. System shows the knowledge item and writes the staff audit log entry: who, when, account, items, reason.

**Exception flows**
- E1. Empty or blank reason → "Enter a reason"; nothing shown (EC-229).
- E2. A sub-admin or any other role tries it → refused, logged, no screen offered (EC-227).
- E3. The platform owner tries a chat, a file attached to a chat, a meeting or other content → refused and logged (EC-228).

**Business rules applied**
- RULE-130 platform owner only, knowledge only, reason, logged, disclosed in the terms; RULE-116 the rule it is an exception to; RULE-117 audit.

### UC-044 — See how the platform is doing (CR-022, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner or sub-admin |
| Preconditions | Signed in to the admin portal |
| Trigger | Sign-in, or admin portal → Dashboard |
| Postconditions (success) | The allowed totals are shown; nothing is changed |
| Related | FR-155, FR-156, BR-047, RULE-141, RULE-115, RULE-116, EC-264..EC-266, US-138 |
| Priority / frequency | Must / daily |

**Main success flow**
1. System reads the staff member and the permissions again.
2. System shows the totals the permissions allow and "Needs your attention".
3. Staff member opens an entry and gets to its page (accounts, agents, AI connections).

**Exception flows**
- E1. One number cannot be read → its card says "Not available now" (EC-265).

**Business rules applied**
- RULE-141 dashboard; RULE-115 permissions; RULE-116 no content.

### UC-045 — Connect the platform's AI and test an agent (CR-022, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner (connections); staff with "Manage catalogue agents" (test) |
| Preconditions | Signed in to the admin portal |
| Trigger | Admin portal → AI connections, or Agents → an agent → Test |
| Postconditions (success) | Connection saved after a passing test; or test answers shown and only their numbers kept |
| Related | FR-157, FR-158, BR-045, BR-046, RULE-142, RULE-143, RULE-113, EC-267..EC-272, US-139, US-140 |
| Priority / frequency | Must / weekly |

**Main success flow**
1. Platform owner confirms password and app code, chooses a provider and enters a key.
2. System tests the key, stores it encrypted and apart from customer keys, and writes the audit log.
3. Staff member opens an agent, chooses the published version or a draft and sends a test message.
4. System answers with the platform's own connection and keeps only the numbers.

**Exception flows**
- E1. The key is refused → nothing saved, the reason is shown.
- E2. No working connection → the test says so; no customer key is used (EC-267).
- E3. Daily limit reached → refused (EC-269).

**Business rules applied**
- RULE-142 own connections; RULE-143 test; RULE-113 never for users; RULE-117 audit.

### UC-046 — Set the agents of a plan and choose from them (CR-023, Wave C)
| Field | Value |
|---|---|
| Primary actor | Platform owner (plan); individual user, organization owner or admin (choice) |
| Preconditions | Agents are published; the account has a plan |
| Trigger | Admin portal → Plans → a plan; user app → Agents |
| Postconditions (success) | The plan has a list and a number; the chosen agents can be mentioned |
| Related | FR-160, FR-161, FR-164, BR-046, RULE-145, RULE-146, RULE-124, EC-273..EC-279, EC-284, US-142, US-143, US-145; CR-024: FR-165, RULE-148, EC-285..EC-289, US-146 (the Coordinator is an agent of the list and counts) |
| Priority / frequency | Must / weekly |

**Main success flow**
1. Platform owner opens a plan, chooses the agents, their order and the number, and saves with a reason.
2. System checks the list, writes the audit log and applies it to all accounts of the plan.
3. Customer opens Agents and sees the agents of the plan and "1 of 3 agents chosen".
4. Customer chooses an agent and confirms that the choice is final; the system checks list and number again and switches it on.

**Exception flows**
- E1. All places are taken → refused; a bigger plan has more (EC-276).
- E2. The agent is not in the plan → refused (EC-278).
- E3. The list of an offered plan is empty → refused (EC-277).
- E4. The account moves to another plan → a bigger plan adds places; on a smaller one, agents outside its list or number are switched off, nothing is deleted (EC-275).
- E5. The customer chose wrongly → the platform owner, or a sub-admin with the permission, swaps the agent on the account's page, with a reason (EC-284).

**Business rules applied**
- RULE-145 list and number; RULE-146 choice; RULE-068 tasks pause; RULE-117 audit.

### UC-047 — Train an agent (CR-023, Wave C)
| Field | Value |
|---|---|
| Primary actor | Staff with "Manage catalogue agents"; platform owner (publish, withdraw) |
| Preconditions | Signed in to the admin portal; the agent has a draft |
| Trigger | Admin portal → Agents → an agent → Knowledge |
| Postconditions (success) | The published version has the new knowledge; customers' answers use it |
| Related | FR-162, FR-163, FR-158, BR-014, RULE-147, RULE-143, RULE-085, EC-280..EC-283, US-144 |
| Priority / frequency | Must / weekly |

**Main success flow**
1. Staff member adds files or a text to the draft and confirms the right to use them.
2. System reads each one and shows "Ready" or the reason why not.
3. Staff member tests the draft and submits it.
4. Platform owner publishes it; the next answers of every customer use it.

**Exception flows**
- E1. A file has no readable text → refused with the reason (EC-280).
- E2. A file is still being read → submitting and publishing wait (EC-281).
- E3. A published file is wrong → the platform owner withdraws it at once (EC-283), or publishes an older version.

**Business rules applied**
- RULE-147 training; RULE-143 test; RULE-114 owner publishes; RULE-085 confidential.

---

### UC-048 — Connect an own app and use it (CR-025, App links)

| Field | Value |
|---|---|
| Primary actor | User (personal account or team member) |
| Preconditions | The plan includes the part; the app is open on the platform |
| Trigger | Settings → Connected apps → Connect; or "From OneDrive" / "From Google Drive" when adding a file |
| Postconditions (success) | The connection works for this person in this account; chosen agents can use it |
| Related | FR-166, FR-167, FR-168, FR-170, FR-172, BR-054, RULE-149..RULE-152, RULE-154..RULE-156, EC-290..EC-296, EC-301, EC-302, EC-305, EC-306, US-147..US-149, US-151, US-153 |
| Priority / frequency | Must / connect once, use daily |

**Main success flow**
1. User chooses Microsoft or Google and the parts: files, calendar, mail.
2. System shows the notice; the user agrees and confirms their login.
3. User signs in at the provider and allows the access.
4. System stores the access encrypted; the user chooses the agents for calendar and mail.
5. User picks files for Knowledge, or asks an agent, for example "What is on my calendar tomorrow?".
6. System reads only what is needed and the agent answers, with links.

**Exception flows**
- E1. An IT administrator must approve → explanation and a text to send (EC-290).
- E2. The user cancels or allows only a part (EC-291).
- E3. Access ended at the provider → "Connect again" (EC-292); provider not reachable (EC-305).
- E4. The plan or the team no longer allows it (EC-302, EC-306).

**Business rules applied**
- RULE-149 connect; RULE-150 files; RULE-151 calendars; RULE-152 mail; RULE-154 plans; RULE-155 approval; RULE-156 protection.

### UC-049 — Confirm a prepared mail or event (CR-025, App links)

| Field | Value |
|---|---|
| Primary actor | User who owns the connection |
| Preconditions | Mail or calendar is connected and the agent may use it |
| Trigger | The user asks an agent in the web app to answer a mail or to plan, move or cancel an event |
| Postconditions (success) | The mail is sent, or the calendar changed, exactly once |
| Related | FR-169, FR-171, BR-054, RULE-153, RULE-156, EC-296..EC-301, EC-303, EC-304, US-150, US-152 |
| Priority / frequency | Must / daily |

```mermaid
flowchart TD
    A([User asks the agent]) --> B[Agent prepares a card]
    B --> C{User}
    C -->|Edit| B2[Card with the new text] --> C
    C -->|Discard or 24 hours over| X([Nothing happens])
    C -->|Confirm| D{Card valid, connection and plan still allow it?}
    D -->|No| E[Reason is shown] --> X
    D -->|Yes| F[Send or change once at the provider]
    F --> G{Clear answer?}
    G -->|Yes| H([Result in the chat])
    G -->|No| I([Ask the user to check; no second try])
```

**Main success flow**
1. Agent prepares the card with all details.
2. User checks it, edits it if needed, and presses Confirm.
3. System checks the card, the connection, the plan and the limits, and carries it out once.
4. The chat shows the result; the activity log gets an entry without content.

**Exception flows**
- E1. Pressed twice (EC-297); no clear answer (EC-298); changed elsewhere (EC-299); no longer valid (EC-300).
- E2. A new recipient is marked on the card (EC-304).

**Business rules applied**
- RULE-153 confirm; RULE-156 protection.

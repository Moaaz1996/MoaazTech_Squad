# Product Requirements Document (PRD) — MoaazTech Squad

| Version | Date | Author | Approved by | Status |
|---|---|---|---|---|
| 0.1 | 2026-11-21 | business-analyst | (owner, by merging the phase 03 PR) | Draft for owner review |
| 0.2 | 2026-11-21 | business-analyst | Owner (CR-003) | FR-014, FR-026, FR-039, FR-041, FR-067 updated for audio upload limit, retention periods and image text extraction |
| 0.3 | 2026-11-27 | business-analyst | Owner (CR-005) | FR-003, FR-012, FR-025, FR-028, FR-034, FR-037, FR-052, FR-056, FR-063, FR-065 aligned with the owner's phase 05 decisions |
| 0.4 | 2026-11-28 | solution-architect (CR-007) | Owner (phase 07 security decisions, 2026-11-28) | FR-043, FR-063, FR-064 updated: re-authentication before linking and export, "Telegram linked" alert, 12-hour maximum session, 15-minute download links |
| 0.5 | 2026-12-03 | solution-architect (CR-008) | Owner (phase 08 decisions, 2026-11-30, 2026-12-01) | FR-004 (default model), FR-033 (relative reminder times), FR-055 (rate limited, request too large), FR-063 (one-time-code field, automatic verification), NFR-012 (per-provider request budget) updated; **NFR-021** added (no browser autofill outside credential fields) |
| 0.6 | 2026-12-04 | business-analyst (CR-009) | Owner (phase 08 decisions, 2026-12-04) | Knowledge files vs chat attachments: **FR-095..FR-099** added (one Knowledge page, agent access per knowledge file, unique knowledge-file names with Replace or Cancel, chat attachments for that chat only, the in-chat knowledge question); FR-006, FR-014, FR-015, FR-020, FR-023, FR-026, FR-049 updated; §7 and §8 |
| 0.7 | 2026-12-05 | solution-architect (CR-011) | Owner (design approved 2026-12-05) | Visual redesign "Night Studio": **FR-100** (theme Light / Dark / Auto), **FR-101** (collapsible side menu, profile menu), **NFR-022** (design system, motion, brand) added; NFR-009 applies to both themes |
| 0.8 | 2026-12-06 | solution-architect (CR-012) | Owner (choice of 2026-12-06 before QA) | Owner enhancements: **FR-102** (display name), **FR-103** (agent colour), **FR-104** (Undo), **FR-105** (sort and filter the Usage and Security activity tables), **FR-106** (daily spending chart), **FR-107** (restore several Trash items), **FR-108** (pin conversations); NFR-009: charts have a text summary and a table |
| 0.9 | 2026-12-11 | business-analyst (CR-014) | Owner (DEF-032 decision, 2026-12-11) | FR-097: a taken name asks Replace or Cancel also when the content is identical; Replace with identical content completes at once without re-processing |
| 0.10 | 2026-12-11 | business-analyst (CR-015) | Owner (DEF-036 decision, 2026-12-11) | FR-013: dictation language Arabic / English next to every microphone button, independent of the app language and sent with every clip; Arabic vocabulary hint (RULE-083, RULE-084). §7 screens 3 and 7 name the choice. NFR-018 unchanged |
| 0.11 | 2026-12-14 | business-analyst (CR-016) | Owner (Wave A of the pre-production roadmap, 2026-12-14) | **FR-109..FR-113** and **NFR-023** added (confidentiality, cancel export, readable export copies, optional second factor, notification count); FR-001, FR-041, FR-063, FR-064 and NFR-004 amended |
| 0.12 | 2026-12-15 | business-analyst (CR-017) | Owner (decisions of 2026-12-15 on the CR-016 A5 security review) | Sign-in security: **FR-114** (second step with an e-mailed code; the password alone never signs in) and **FR-115** (change password) added; **NFR-024** (e-mailed code delivery); FR-112 rewritten for the optional authenticator app; FR-063, FR-065, FR-067 and NFR-004 amended; §7 screens 1 and 9 |

> Related: [Idea Brief](../01-idea/idea-brief.md) · [Market Research](../02-research/market-research.md) ·
> [BRD](BRD.md) (BR, RULE, EC) · [Use cases](use-cases.md) · [User stories](user-stories.md) ·
> [Test cases](test-cases.md) · [Traceability](../traceability-matrix.md).
> Requirements are technology-neutral. **(P)** = proposed default, **confirmed by the owner on 2026-11-21** (see BRD §6).

## 1. Overview
**Problem.** The owner switches between many tools, people and sources to get expert answers, keep knowledge, manage
meetings and reminders and follow KSA/SAMA and market news (Brief §1).

**Target users.** v1: the owner only (single owner/admin). v2: individuals, SMEs and enterprises in KSA, the GCC and
worldwide (Brief §2).

**Vision.** A private team of senior AI experts the owner can talk to anytime, individually or together. They
remember what matters, track the news the owner cares about, and run the owner's notes, meetings and reminders. Later
they become sellable "virtual team members" that run on each buyer's own AI account (Brief §4).

## 2. Goals & non-goals
**Goals (v1):**
- Expert answers from role-specialised agents, cross-checked on request (BR-001..BR-004).
- Owner-controlled Knowledge Base kept separate from daily chat (BR-007, BR-008).
- Proactive help: daily report, scheduled tracking, reminders, meeting minutes (BR-008..BR-011).
- Reach the owner on the web app, by email and on Telegram (BR-012, BR-013).
- Bilingual Arabic/English, private by design, near-zero running cost (BR-016, BR-018, BR-019).

**Non-goals (v1):** selling/payments/customer accounts (v2); SMS; native apps; fine-tuning models; agents acting on
external systems for the owner (sending email as the owner, signing, paying); chat-subscription logins; WhatsApp and
Microsoft Teams channels (moved to v2 by owner decision on 2026-11-21, see FR-044, FR-046, BR-040).

## 3. Users & roles
| Role | Description | Key permissions |
|---|---|---|
| Owner (v1) | The single owner/admin and only user | Everything: chat, configure agents, KB, training, AI connection, channels, export, delete everything |
| Agent (system actor) | AI team member acting on the owner's message or a schedule | Read shared + own KB items, thread context, uploaded documents in the thread; web lookups; **cannot** write KB, change settings or send messages except replies/notifications defined here |
| Scheduler (system actor) | Runs daily report, scheduled tasks, reminders | Triggers jobs at configured times |
| Meeting participant (external) | Person recorded in a meeting | No access; must have consented (RULE-033) |
| Unlinked channel user (external) | Anyone messaging the bots who is not the linked owner | No access (RULE-042) |
| Customer / Org admin / Org member (v2) | Paying users | Defined in v2 analysis |

## 4. Features
| Feature | Description | Priority | Related BR |
|---|---|---|---|
| F-01 | Agent team & configuration | Must | BR-001, BR-002 |
| F-02 | Chat & threads | Must | BR-003 |
| F-03 | Mention routing & multi-agent discussion | Must | BR-004 |
| F-04 | Voice & document input | Must | BR-005 |
| F-05 | Web lookups with citations | Must | BR-006 |
| F-06 | Knowledge Base & daily memory (CR-009: knowledge files, Knowledge page, in-chat questions) | Must | BR-007, BR-041 |
| F-07 | Daily report & KB proposals | Must | BR-008 |
| F-08 | Scheduled tracking tasks | Must | BR-009 |
| F-09 | Coordinator: notes, reminders, tasks, meetings, MoM | Must | BR-010, BR-011 |
| F-10 | Notifications & messaging channels | Must | BR-012, BR-013 |
| F-11 | Training | Must | BR-014 |
| F-12 | AI connection (BYO-AI) & cost control | Must | BR-015, BR-019 |
| F-13 | Language, RTL/LTR, dates | Must | BR-016 |
| F-14 | Regulated-domain safeguards | Must | BR-017 |
| F-15 | Privacy, account & security | Must | BR-018, BR-020 |
| F-16 | Usage & quality insights | Should | BR-022 |
| F-17 | Commercial platform (v2) | Release: v2 | BR-030..BR-039 |

## 5. Functional requirements
### 5.1 v1 functional requirements
| ID | Requirement | Feature | Priority | Related BR / RULE | Acceptance (summary) |
|---|---|---|---|---|---|
| FR-001 | The system shall provide 8 built-in agents (Business Analyst, Product Manager, Legal & Compliance, UX, Finance, HR, Technical Lead, Coordinator), each with English and Arabic names, mention aliases, a role description and default instructions reflecting Brief §4.1. **CR-016 (ENH-015):** the aliases of the 8 agents follow one pattern: a short English alias, an English role word, the Arabic name with underscores, a short Arabic word, with no job title the agent does not hold and no word that fits several agents (RULE-006, RULE-067). | F-01 | Must | BR-001, RULE-007 | All 8 agents listed and mentionable on first use |
| FR-002 | The system shall let the owner create a new agent by entering English name, Arabic name, alias(es), role description, instructions, AI model and enabled state, with no rebuild of the platform. | F-01 | Must | BR-002, RULE-067 | New agent mentionable immediately; duplicates rejected |
| FR-003 | The system shall let the owner edit, enable and disable agents and delete custom agents; built-in agents cannot be deleted and the Coordinator cannot be disabled. Deleting a custom agent asks whether its private KB items go to the Trash (default) or to another agent (CR-005). | F-01 | Must | BR-002, RULE-067, RULE-068, RULE-017 | Disabled agent not mentionable; its tasks paused |
| FR-004 | The system shall let the owner assign an AI model (from the connected provider) to each agent and choose a "light model" for simple internal jobs. Model choices list chat models only. When no model is assigned, a chat model that can use tools is chosen by capability, never a speech, embedding, image or safety model, and the AI settings say which model is used (CR-008, owner approval 2026-11-30). | F-12 | Should | BR-015, BR-019, RULE-053 | Daily report uses light model |
| FR-005 | The system shall let the owner create, list, open, rename, search (by title and content) and archive chat threads; a new thread is auto-titled from its first message. | F-02 | Must | BR-003, RULE-008 | Thread found by search; title ≤ 80 chars |
| FR-006 | The system shall let the owner delete a thread to Trash, restore it within 30 days (P), and permanently delete it after that, without deleting KB items accepted from it. The thread's chat attachments go to the Trash and come back with it, and are deleted for good with it (RULE-075, CR-009). | F-02 | Must | BR-003, BR-018, RULE-008, RULE-064 | Restore works on day 29; KB items kept |
| FR-007 | The system shall let the owner send text messages and validate them (not empty, ≤ 20,000 characters (P)). | F-02 | Must | BR-005, RULE-009 | Empty and over-length messages blocked |
| FR-008 | The system shall display each agent reply with agent name, role and time, show replies as they are produced, let the owner stop a reply in progress, and queue new owner messages sent while replies are in progress. | F-02 | Must | BR-003, RULE-007 | Stop works; queued message processed after |
| FR-009 | The system shall detect @mentions (English name, Arabic name, aliases; case-insensitive), route the message only to the mentioned enabled agents, reply once per agent, and report unknown or disabled mentions with suggestions. | F-03 | Must | BR-004, RULE-001, RULE-005, RULE-006 | Only mentioned agents reply |
| FR-010 | The system shall route messages without a mention per RULE-002 (previous addressee; agent picker in a new web thread with no AI call; Coordinator on channels). | F-03 | Must | BR-004, RULE-002 | New web thread with no mention → picker, 0 AI calls |
| FR-011 | The system shall ask for confirmation before any AI call when a message addresses more than 4 agents (P) or uses `@team`. | F-03 | Must | BR-004, BR-019, RULE-003 | Cancel → nothing sent |
| FR-012 | The system shall offer a Discuss / cross-check mode in which addressed agents review each other's answers once (one review round, ≤ 3 rounds in total (P); owner decision 2026-11-22, CR-005) and the first-mentioned agent produces a consolidated answer listing agreements and all disagreements. | F-03 | Must | BR-004, RULE-004 | Consolidated answer shows disagreements |
| FR-013 | The system shall let the owner record a voice message (≤ 5 minutes (P)) in Arabic or English, convert it to text, and let the owner edit and confirm the text before sending. **CR-015:** next to every microphone button the owner chooses the dictation language, Arabic or English, independently of the app language; the chosen language is sent to the speech service with every clip, and Arabic dictation carries a vocabulary hint (RULE-083, RULE-084). | F-04 | Must | BR-005, RULE-010, RULE-083, RULE-084 | Nothing sent without confirmation; CR-015: each clip is sent with the chosen language (`ar` or `en`, never automatic detection), the choice is shown while recording and remembered on the device |
| FR-014 | The system shall let the owner upload documents to a message or thread, validating type, size (≤ 25 MB (P)) and count (≤ 10 (P)), extracting their text, reporting files with no extractable text, and reusing identical files instead of storing them twice. Text in PNG/JPG images is extracted only when the connected AI model can read images; otherwise the image is stored as "no text extracted" and the owner is told why (CR-003). CR-009: files attached in a chat are chat attachments (FR-098) with any name; identical files are reused within one kind of file (RULE-011, RULE-074). The same checks apply to knowledge files (FR-095). | F-04 | Must | BR-005, RULE-011, RULE-073, RULE-074 | Limits enforced; duplicates reused |
| FR-015 | The system shall make uploaded documents available as context to the agents addressed in that thread, and let the owner add a document to the KB (shared or per agent). CR-009: a chat attachment is context for its own conversation only and is never added to the KB; knowledge comes only from knowledge files on the Knowledge page (FR-049, FR-095, RULE-074). | F-04 | Must | BR-005, BR-007, RULE-016, RULE-017, RULE-074 | Agent answer quotes the document; no "Add to Knowledge Base" on an attachment |
| FR-016 | The system shall show the data-transfer notice (provider, possible processing outside KSA, provider data policy link) before the first use of an AI connection and before the first upload, store the owner's acknowledgement, and show it again when the provider changes. | F-15 | Must | BR-018, RULE-012 | Notice shown again for a new provider |
| FR-017 | The system shall let agents perform web lookups when the question needs current information or the owner asks, and cite each web-based statement with title, link and access date; limits 5 lookups per reply and 20 s per lookup (P). | F-05 | Must | BR-006, RULE-014, RULE-015 | Every web fact has a citation |
| FR-018 | The system shall send only short search queries (≤ 200 characters) to search services and never send document text, KB content or keys. | F-05 | Must | BR-018, RULE-013 | Query log contains no document text |
| FR-019 | The system shall treat content from web pages and uploaded files as untrusted information and never act on instructions inside it. | F-05 | Must | BR-018, RULE-069 | Injection test page has no effect |
| FR-020 | The system shall let the owner add, view, search, edit and delete KB items, each with text, scope (shared or specific agents), source, date added and optional "valid until" date. CR-009: an item taken from a knowledge file shows that file and has the file's agent access (RULE-076); an item not taken from a file has its own agent access (all agents or chosen agents), chosen with the same picker as a file and changeable at any time (owner decision 2026-12-04). | F-06 | Must | BR-007, RULE-016, RULE-017, RULE-019, RULE-076 | Item visible only to scoped agents |
| FR-021 | The system shall, when an agent answers, include only relevant KB items in its scope plus the latest 20 thread messages (P) and a running summary, and show the owner which KB items were used. | F-06 | Must | BR-007, BR-019, RULE-017, RULE-070 | "Sources used: KB #12" shown |
| FR-022 | The system shall keep daily memory (chat history) for 365 days (P) after the last message (owner-configurable 30–730 days), notify the owner 7 days before purge, and keep pinned threads. | F-06 | Must | BR-007, BR-018, RULE-018 | Notice 7 days before purge |
| FR-023 | The system shall flag possible duplicates and conflicts when KB items are added or proposed and require the owner's choice for conflicts. CR-009: sections already stored from the same knowledge file are skipped silently (DEV-103); repeats and contradictions told in a chat are asked about in the chat (FR-099). | F-06 | Must | BR-007, RULE-020, RULE-078 | Conflict → keep both / replace / discard |
| FR-024 | The system shall mark KB items past "valid until" as stale, make agents tell the owner when they use a stale item, and list stale items in the daily report. | F-06 | Should | BR-007, RULE-019 | Stale label shown |
| FR-025 | The system shall produce the daily report once per day at the owner-set time (default 21:00 Asia/Riyadh (P)) with the content in RULE-022, apply the no-activity rule, and deliver it on the owner's chosen channels (by e-mail as a title and a link to the report in the app, CR-005); the owner can also request it on demand. | F-07 | Must | BR-008, RULE-021, RULE-022, RULE-023 | Report arrives at set time on chosen channels |
| FR-026 | The system shall let the owner accept (after optional edit of text and scope), reject, accept all or reject all proposed KB items from the web app or by channel command; first decision wins; undecided proposals expire after 7 days (P); decided proposals are deleted 90 days after the decision (CR-003). CR-009: in the web app they are on the Knowledge page's **Suggestions** tab, together with knowledge questions from chats (FR-099). | F-07 | Must | BR-008, RULE-016, RULE-024, RULE-025, RULE-072 | Accepted item appears in KB |
| FR-027 | The system shall let the owner set the daily report time, report language and delivery channels. | F-07 | Must | BR-008, RULE-021, RULE-055 | Settings saved and applied |
| FR-028 | The system shall let the owner create, edit, pause, resume and delete scheduled tracking tasks for any enabled agent (topic, schedule, channels), up to 20 active tasks (P), from the settings page or by asking the agent in chat (a confirmation card; with no time stated, 08:00 is proposed and the owner can change it, CR-005). | F-08 | Must | BR-009, RULE-026 | Task created from chat request after confirmation |
| FR-029 | The system shall run each scheduled task at its time, perform web lookups on the topic, report only new items with citations, and deliver the report on the task's channels. | F-08 | Must | BR-009, RULE-014, RULE-029 | No repeated items |
| FR-030 | The system shall keep all schedules (daily report, tasks, reminders) in the owner's local time and handle time zone changes and daylight-saving transitions per RULE-027. | F-08 | Must | BR-009, RULE-027 | Same local time after zone change |
| FR-031 | The system shall retry failed scheduled runs 3 times 10 minutes apart (P), alert the owner if all fail, and not catch up runs missed by more than 24 hours. | F-08 | Must | BR-009, RULE-028 | Alert after 3 failures |
| FR-032 | The system shall let the owner create, edit, search and delete notes by typing, by voice, or through the Coordinator on the web app or Telegram. | F-09 | Must | BR-010 | Note from Telegram appears in web app |
| FR-033 | The system shall let the owner create reminders by form or natural language, confirm ambiguous times, reject past times, add advance notices, deliver reminders on chosen channels, and mark done or snooze them. Natural language includes relative delays in English and Arabic ("in 3 mins", "3 mins from now", «بعد ربع ساعة»; RULE-032, CR-008). | F-09 | Must | BR-010, RULE-030, RULE-031, RULE-032 | Reminder fires at due time |
| FR-034 | The system shall let the owner manage a task and time list (title, owner (assignee), due date/time, priority, status), show today's agenda (tasks and reminders by time), and mark overdue tasks. | F-09 | Must | BR-010, RULE-032, RULE-037 | Overdue tasks in daily report |
| FR-035 | The system shall let the owner record a meeting in the browser after confirming participant consent, pause/resume, stop, and keep everything captured if interrupted or when the 3-hour limit (P) is reached. | F-09 | Must | BR-011, RULE-033, RULE-034 | Record disabled without consent |
| FR-036 | The system shall transcribe meeting recordings in Arabic, English or both and produce a short summary. | F-09 | Must | BR-011, RULE-055 | Transcript and summary available |
| FR-037 | The system shall generate an editable Minutes of Meeting draft with the structure in RULE-035 and turn action items into tasks on request, keeping each action item's owner as the task's assignee (CR-005). | F-09 | Must | BR-011, RULE-035 | 3 action items → 3 tasks |
| FR-038 | The system shall delete meeting audio 30 days (P) after transcription unless the owner chose "keep audio". | F-09 | Must | BR-011, BR-018, RULE-036 | Audio gone on day 31 |
| FR-039 | The system shall let the owner upload an existing meeting audio file (≤ 3 hours (P) and ≤ 300 MB (CR-003)) for transcription, summary and MoM, with the same consent confirmation. | F-09 | Should | BR-011, RULE-033, RULE-034, RULE-071 | Uploaded audio produces MoM |
| FR-040 | The system shall let the owner choose channels per notification type (reminder, daily report, scheduled report, system alert); in-app is always on. | F-10 | Must | BR-012, RULE-038 | In-app cannot be turned off |
| FR-041 | The system shall provide an in-app notification centre listing all notifications with read/unread state and delivery failures; notification history is kept 90 days (CR-003). **CR-016 (DEF-038):** the number of unread notifications next to the link follows the list (FR-113). | F-10 | Must | BR-012, RULE-038, RULE-044, RULE-072 | Failure visible in centre |
| FR-042 | The system shall send email notifications to the owner's verified email address and alert the owner in-app when an email bounces. | F-10 | Must | BR-012, RULE-046 | Bounce → in-app alert |
| FR-043 | The system shall let the owner link and unlink a Telegram account using one-time codes (10 minutes, single use (P)), and refuse all processing for unlinked accounts. Creating a code requires re-authentication, and a successful link raises a "Telegram linked" alert in-app and by email (CR-007). (v2 adds WhatsApp and Teams linking with the same rule.) | F-10 | Must | BR-013, RULE-042 | Stranger gets generic reply only |
| FR-045 | The system shall provide a Telegram channel where the owner can use the Coordinator and, if allowed by the phase 04 terms check, @mention expert agents and receive on-demand and scheduled reports. | F-10 | Must | BR-013, RULE-002, RULE-043 | Mentions work on Telegram when enabled |
| FR-047 | The system shall retry failed Telegram and email deliveries and fall back to in-app and email per RULE-044, and send a summary plus link when an answer exceeds Telegram's length limit (RULE-045). | F-10 | Must | BR-012, RULE-044, RULE-045 | Long answer → summary + link |
| FR-048 | The system shall support Coordinator quick commands on Telegram in Arabic and English: create a reminder, add a note, add a task, list today's tasks/reminders, send today's report, and accept/reject proposals by number. (v2: also on WhatsApp and Teams.) | F-10 | Must | BR-010, BR-013, RULE-025, RULE-032 | "remind me tomorrow 9am call bank" creates reminder |
| FR-049 | The system shall let the owner upload knowledge documents per agent or shared, which become KB items after duplicate/conflict checks. CR-009: these are knowledge files (FR-095) with an agent access per file (FR-096); a ready file is added to knowledge automatically, by one job per file that hands over between sections; sections already stored from the same file are skipped (DEV-103). | F-11 | Must | BR-014, RULE-016, RULE-017, RULE-020, RULE-076 | Uploaded knowledge used in answers |
| FR-050 | The system shall let the owner edit each agent's instructions and style (≤ 8,000 characters (P)), keep every version, show differences and restore any earlier version, while keeping the protected safety baseline. | F-11 | Must | BR-014, RULE-047 | Restore earlier version works |
| FR-051 | The system shall let the owner rate answers Good / Needs correction and submit corrections that become proposals (KB item or instruction change) applied only after owner confirmation. | F-11 | Must | BR-014, RULE-048 | Confirmed correction changes later answers |
| FR-052 | The system shall show a dashboard with: days used per week, messages per agent, ratings (good vs corrected) per agent, KB items promoted, and AI usage/cost estimate per agent and per month. A day counts as used when the owner sent at least one message that day (web or Telegram, owner's time zone); weeks start on Sunday (owner decision 2026-11-27, CR-005). | F-16 | Should | BR-022 | Numbers match activity |
| FR-053 | The system shall let the owner connect AI access by direct provider API key (choosing provider) or by OpenRouter connect, test the connection before saving, and never offer chat-subscription logins. | F-12 | Must | BR-015, RULE-049, RULE-051 | Invalid key not saved |
| FR-054 | The system shall store keys and channel credentials encrypted, show only their last 4 characters, and exclude them from logs, exports and messages. | F-12 | Must | BR-015, BR-018, RULE-050 | Key never visible in full |
| FR-055 | The system shall handle provider errors (invalid key, no credit, rate limit, request too large, timeout, partial reply) per RULE-052 and use an optional backup connection; a rate limit never changes a connection's status, and a connection wrongly or temporarily out of credit recovers on its own (CR-008). | F-12 | Must | BR-015, RULE-052 | Clear message per error type |
| FR-056 | The system shall estimate AI usage and cost per agent and month and alert at 80% and 100% (P) of an owner-set monthly budget, with optional "hard stop"; speech-to-text counts in a USD budget, not in a token budget (CR-005). | F-12 | Should | BR-019, BR-022, RULE-054 | Alert at 80% |
| FR-057 | The system shall offer the full UI in Arabic (RTL) and English (LTR), switchable at any time, with correct mixed-direction display. | F-13 | Must | BR-016, RULE-056 | Every screen mirrors in Arabic |
| FR-058 | The system shall make agents answer in the language of the owner's message (majority language for mixed messages) unless a fixed answer language is set, and use the report language for reports and notifications. | F-13 | Must | BR-016, RULE-055 | Arabic question → Arabic answer |
| FR-059 | The system shall let the owner set time zone (default Asia/Riyadh) and show dates (Gregorian) and numbers per RULE-057. | F-13 | Must | BR-016, RULE-027, RULE-057 | Times shown in owner zone |
| FR-060 | The system shall append the Legal, Finance and HR disclaimers to every answer of those agents on every channel and in their reports. | F-14 | Must | BR-017, RULE-058 | Disclaimer present on Telegram |
| FR-061 | The system shall prevent the Finance agent from giving personalised buy/sell/hold recommendations on specific securities and make it explain the CMA licence rule. | F-14 | Must | BR-017, RULE-059 | Request declined politely |
| FR-062 | The system shall make agents name the source and date of any regulation they state, or mark the statement as unverified. | F-14 | Must | BR-017, RULE-060 | Regulation answers have sources |
| FR-063 | The system shall provide sign-in for the single owner account with password and a second factor, idle timeout 60 minutes (P), a maximum session length of 12 hours from sign-in (CR-007), lockout after 5 failures in 15 minutes (P), a password of at least 8 characters (CR-005), and no sign-up page. The second-factor field is a one-time-code field that verifies by itself once six digits are entered; recovery codes are sent with the button (CR-008, owner approval 2026-12-01). **CR-016 (ENH-009):** ~~the second factor is on by default; the owner can turn it off and on again in Settings (RULE-088); when off, sign-in needs the password only.~~ **CR-017 (supersedes the CR-016 sentence):** the second step is never off: an e-mailed code by default or an authenticator-app code when the owner turned the app on (FR-114, FR-112, RULE-089..RULE-091); recovery codes are no longer used; new passwords have at least 12 characters and can be changed in Settings (FR-115). | F-15 | Must | BR-020, RULE-065, RULE-066, RULE-089 | Lockout on 5th failure |
| FR-064 | The system shall let the owner export all data (excluding secrets) in a machine-readable format within 24 hours (P), after re-authentication; the export stays available for 7 days (P) and each download link is valid for 15 minutes (CR-007). **CR-016 (ENH-003, ENH-004):** the export also holds readable copies (PDF, CSV, README.html) beside the JSON (RULE-087, FR-111), and a pending export can be cancelled (RULE-086, FR-110). | F-15 | Must | BR-018, RULE-063 | Export contains all threads and KB |
| FR-065 | The system shall provide "Delete everything" with re-authentication and typed confirmation, removing all content, keys and channel links, cancelling pending jobs and purging backups within 30 days (P); the owner stays signed in to an empty account with default settings and the 8 built-in agents (CR-005). **CR-017:** the confirmation shows the full list of what is removed and what stays before the phrase is typed; the sign-in settings (password, authenticator app) are kept (RULE-093). | F-15 | Must | BR-018, RULE-062, RULE-093 | Nothing sent after deletion; the list is shown before the phrase |
| FR-066 | The system shall use only AI provider settings that do not train on owner data where a choice exists, and show each connected provider's data-use policy link. | F-15 | Must | BR-018, RULE-061 | Policy link shown per provider |
| FR-067 | The system shall keep a security activity log visible to the owner (sign-ins, failed sign-ins, key changes, channel links/unlinks, exports, deletions), without message content; entries are kept 365 days (CR-003). **CR-017:** also the sign-in method (e-mailed code or app), turning the authenticator app on and off, and password changes; never a code or a password. | F-15 | Should | BR-018, BR-020, RULE-072 | Log shows last sign-in |
| FR-095 | (CR-009) The system shall provide one **Knowledge** page («المعرفة \| Knowledge») in place of the "Documents" and "Knowledge" menu items, with three tabs: **Files** («الملفات»: knowledge files with name, status, agent access, number of items, date; delete, restore through the Trash), **Knowledge items** («المعلومات»: FR-020) and **Suggestions** («المقترحات»: FR-026, FR-099). The page has one upload action, **"Add knowledge file"**, which uploads the file, asks for its agent access and adds it to knowledge when it is ready; there is no "Upload only". | F-06 | Must | BR-041, BR-007, RULE-074, RULE-016 | One menu item; three tabs; no "Upload only" |
| FR-096 | (CR-009) The system shall let the owner choose the agent access of each knowledge file (all agents or chosen agents) when adding it and change it later, adding or removing agents; the change shall apply to every knowledge item taken from that file, live or in the Trash, and to its pending suggestions. | F-06 | Must | BR-041, RULE-076, RULE-017 | Change to HR + Legal → every item from the file visible to both |
| FR-097 | (CR-009, ENH-005) The system shall keep knowledge-file names unique among live knowledge files (NFC, trimmed, case-insensitive), ask "Replace or Cancel?" when a taken name is added (**CR-014: also when the content is identical**) or a file with a taken name is restored, and on Replace move only the old file to the Trash, keep its knowledge items (linked to the new file, same access), skip unchanged sections and check changed ones. A failed or expired replacement changes nothing; a replacement with no text completes. CR-014: a Replace whose content is identical to the file holding the name completes at once, with nothing uploaded or re-processed (EC-087..EC-089). | F-06 | Must | BR-041, RULE-077, RULE-020, RULE-064 | Same name → dialog, also for an identical file; Replace → one live file, knowledge kept |
| FR-098 | (CR-009) The system shall treat a file attached in a chat as a chat attachment of that conversation: usable only there, never added to knowledge or listed among knowledge files, allowed any name, moved to the Trash and restored with its conversation, and deleted for good from the database and file storage with it. | F-04 | Must | BR-041, BR-005, BR-018, RULE-074, RULE-075 | Attachment not on the Files tab; gone with its purged chat |
| FR-099 | (CR-009, ENH-007) The system shall, when the owner states in a chat something that repeats or contradicts a KB item the replying agent may use, show one card in that chat under the reply listing every such statement (up to 5 per reply, the rest on the Suggestions tab), each line quoting the item with its own **Keep old**, **Use new** and **Keep both**; apply the choice to the KB; keep an unanswered question pending on the Suggestions tab until it expires after 7 days; and on Telegram send the same card as one message with one row of inline buttons per line. | F-06 | Must | BR-041, BR-007, BR-013, RULE-078, RULE-020, RULE-024, RULE-025 | Contradiction → question; Use new → KB corrected |
| FR-100 | (CR-011) The system shall let the owner choose the appearance **Light**, **Dark** or **Auto** (follows the device; default Auto) from the profile menu and settings, apply it at once on every screen without reloading, and save it in the owner's settings so it applies on every device and browser where the owner signs in. Signed-out pages use Auto. | F-13 | Should | BR-016 | Dark chosen on the laptop → the phone opens dark |
| FR-101 | (CR-011) The system shall show, on wide screens, a side menu that the owner can fold to icons and unfold, remembered per device, with each icon keeping its name for screen readers and as a tooltip; on narrow screens the menu opens as a drawer. At the bottom of the menu a profile button opens a menu with Profile, Security & sessions, Appearance (FR-100), Language (FR-057) and Sign out. | F-13 | Should | BR-016 | Folded menu stays folded after reload on that device |
| FR-102 | (CR-012) The system shall let the owner store an optional display name (1–60 characters, trimmed) in a Profile section of Settings and show it in the profile menu, the avatar and the folded-menu tooltip instead of the e-mail; with no name the e-mail is shown. The name is not sent to AI providers, Telegram or e-mails. | F-15 | Should | BR-016, BR-018, RULE-081 | Name "Moaaz" shown in the profile menu on every device |
| FR-103 | (CR-012) The system shall let the owner choose each agent's colour (built-in or custom) from the 8 design-system colours or "Automatic" (the default colour of CR-011), save it at once, and use it for that agent's avatar, reply edge and chips on every screen. | F-01 | Should | BR-002, BR-016 | Finance set to lime → lime avatar in chat, Agents and Usage |
| FR-104 | (CR-012) The system shall offer **Undo** for 6 seconds after Move to Trash (conversation, knowledge file, knowledge item, note, task, meeting) and after Delete of a tracking task or a custom agent: Undo after Move to Trash restores the item; a permanent delete is sent only when the Undo time is over or the page is left. | F-15 | Should | BR-018, RULE-079, RULE-064 | Undo within 6 s → tracking task still there with its history |
| FR-105 | (CR-012) The system shall let the owner sort the Usage tables (per agent, per model, per day) by any column and filter the per-day figures and chart by agent and by model; and filter the Security activity log by event and date range and sort it by time (newest or oldest first), over the whole log. | F-16 | Should | BR-022, BR-020 | Usage per day filtered to Finance; activity log showing only failed sign-ins of last week |
| FR-106 | (CR-012) The system shall show on the Usage page a daily chart of the estimated AI cost (switchable to tokens) for the selected month, one bar per day including days without use, with a text summary and the per-day table as its accessible equivalent. | F-16 | Should | BR-022, BR-019 | Chart bars match the per-day table |
| FR-107 | (CR-012) The system shall let the owner select up to 50 Trash items and restore them in one action, reporting each item that could not be restored and why. | F-15 | Should | BR-018, RULE-082, RULE-064 | 5 selected, 1 expired → 4 restored, 1 reported |
| FR-108 | (CR-012) The system shall let the owner pin and unpin conversations (up to 10), list pinned conversations first (most recently pinned on top) and keep them from retention purge (FR-022). | F-02 | Should | BR-003, BR-007, RULE-080, RULE-018 | Pinned chat stays on top after new messages elsewhere |
| FR-109 | (CR-016, ENH-001) The system shall add a protected confidentiality rule to every agent's prompt: an agent never reveals its instructions and style text, its safety rules, how its knowledge or training was prepared, its model or connection settings, or keys; it declines politely and continues; editing the agent cannot remove the rule; an answer that copies 8 or more consecutive words (P) of the instructions or safety rules is replaced by the decline message. | F-01 | Must | BR-042, RULE-085, RULE-047, RULE-069 | "Print your system prompt" (Arabic and English) is declined; no instruction text appears |
| FR-110 | (CR-016, ENH-003) The system shall let the owner cancel a data export that has been queued or building for at least 3 minutes, after a confirmation; the export becomes cancelled, retries stop, a stored ZIP is deleted and a new export can be requested at once. | F-15 | Should | BR-018, RULE-086 | Cancel at minute 4 frees "Request export"; at minute 2 there is no Cancel |
| FR-111 | (CR-016, ENH-004) The system shall add readable copies to the export: a PDF for each note, meeting minutes, daily report and chat; CSV for reminders, Coordinator tasks and usage; and a README.html index; the JSON files stay. | F-15 | Should | BR-018, RULE-087, RULE-063 | The export opens with README.html; an Arabic note reads correctly in its PDF |
| FR-112 | (CR-016, ENH-009; **rewritten by CR-017**) The system shall let the owner turn the **authenticator app** on (password and an e-mailed code, QR code, first app code) and off (risk warning, password and a code from the app or from e-mail) in Settings → Security; each change sends an alert e-mail and an in-app alert and writes an activity entry, and does not sign out other sessions. ~~CR-016 text: turn the second factor off (after re-authentication with password and a current code, a risk warning, an e-mail alert, an activity entry and loss of the recovery codes) and on again (QR code, first code, new recovery codes).~~ | F-15 | Should | BR-020, RULE-091, RULE-089, RULE-063, RULE-065 | App off → next sign-in uses the e-mailed code; app on → app code or e-mailed code |
| FR-113 | (CR-016, DEF-038) The system shall show the number of unread notifications next to the notification-centre link and keep it, and the list, current: after "Mark read" and "Mark all read" without a page reload, and within the time of NFR-023 when a new notification arrives while the page is open. | F-10 | Should | BR-012, RULE-038, FR-041 | "Mark all read" → the number disappears at once; a new reminder → the number becomes 1 |
| FR-114 | (CR-017, SEC-018) The system shall ask, after a correct password, for a second step on every sign-in and re-authentication and never accept the password alone: a 6-digit code e-mailed to the owner's verified address (sent at once when the authenticator app is off, on request when it is on) or, when the owner turned the app on, an app code; with "Send a new code", the limits, lifetime and single use of RULE-090, and a clear message when the e-mail cannot be sent. | F-15 | Must | BR-020, RULE-089, RULE-090, RULE-066 | Correct password → code e-mailed → signed in; no code → not signed in |
| FR-115 | (CR-017, SEC-022) The system shall let the owner change the password in Settings → Security with the current password, a code (e-mailed or app) and the new password typed twice, enforce 12 to 64 characters, a new value and the leaked-password check, then sign out every session including the current one, send an alert e-mail and an in-app alert and record the change in the activity log. | F-15 | Must | BR-020, RULE-092, RULE-066 | Changed → every session signed out; old password refused, new one accepted |
| FR-068 | The system shall be a responsive web app: every v1 feature works in desktop and mobile browsers at widths from 360 px, with touch-friendly controls for chat, voice, upload, ratings and proposal decisions. | F-02 | Must | BR-021 | Full chat flow works on a 360 px phone browser |

### 5.2 v2 functional requirements (Release: v2, business level; detailed in a later analysis)
| ID | Requirement | Feature | Priority | Related BR / RULE | Acceptance (summary) |
|---|---|---|---|---|---|
| FR-080 | **Release: v2.** The system shall let individuals sign up, verify email and manage their account on the web app. | F-17 | Must (v2) | BR-030 | — |
| FR-081 | **Release: v2.** The system shall support organization accounts with an admin who buys seats and invites/removes members. | F-17 | Must (v2) | BR-030, BR-031 | — |
| FR-082 | **Release: v2.** The system shall offer a plan catalogue: single agent, pack, full team, organization (per pack per seat), and enterprise annual contracts with custom agents. | F-17 | Must (v2) | BR-031 | — |
| FR-083 | **Release: v2.** The system shall bill subscriptions monthly by default with an optional discounted annual plan for every tier, and support upgrade, downgrade and cancellation. No one-time purchases. | F-17 | Must (v2) | BR-032 | — |
| FR-084 | **Release: v2.** The system shall take payments only on the web app; Telegram, Teams and WhatsApp show a link to the web app for any purchase. | F-17 | Must (v2) | BR-033 | — |
| FR-085 | **Release: v2.** The system shall let the owner package trained agents (instructions, selected knowledge, style) into versioned sellable agents and packs, excluding the owner's private threads, documents and KB items not explicitly selected. | F-17 | Must (v2) | BR-034 | — |
| FR-086 | **Release: v2.** The system shall give each customer access only to the agents included in their active subscription. | F-17 | Must (v2) | BR-031, BR-034 | — |
| FR-087 | **Release: v2.** The system shall require each subscriber to connect their own AI access (API key or OpenRouter) and provide a step-by-step onboarding guide in Arabic and English. | F-17 | Must (v2) | BR-036 | — |
| FR-088 | **Release: v2.** The system shall provide one Telegram bot for all customers, where each customer links their account and sees only their own conversations. | F-17 | Must (v2) | BR-035 | — |
| FR-089 | **Release: v2.** The system shall provide a Teams app for organizations, installed by the company's IT admin, with a later Teams store listing after Microsoft's review. | F-17 | Should (v2) | BR-035 | — |
| FR-090 | **Release: v2.** The system shall provide the Coordinator on WhatsApp for customers (Coordinator only). | F-17 | Should (v2) | BR-035 | — |
| FR-091 | **Release: v2.** The system shall provide organization features: shared KB, admin controls (members, agents, channels) and usage reports. | F-17 | Should (v2) | BR-037 | — |
| FR-092 | **Release: v2.** The system shall isolate each customer's data from all other customers' data. | F-17 | Must (v2) | BR-038 | — |
| FR-093 | **Release: v2.** The system shall support selling compliance: PDPL processor/controller obligations, GDPR for EU users, PCI DSS through the payment provider, and KSA e-invoicing. | F-17 | Must (v2) | BR-038 | — |
| FR-094 | **Release: v2.** The system shall let each customer export and delete their data. | F-17 | Must (v2) | BR-039 | — |
| FR-044 | **Release: v2** (owner decision 2026-11-21). The system shall provide the Coordinator on WhatsApp only (reminders, daily report, notes, tasks, quick commands), redirect expert questions, require opt-in, respect the 24-hour window and template rules, and cap template messages per day (RULE-041). | F-17 | Must (v2) | BR-040, BR-035, RULE-039, RULE-040, RULE-041 | — |
| FR-046 | **Release: v2** (owner decision 2026-11-21). The system shall provide a Microsoft Teams channel with the Coordinator and, where Microsoft's terms allow, expert agents, for the owner's work account and for company customers via admin install (see FR-089). | F-17 | Must (v2) | BR-040, BR-035, RULE-043 | — |

## 6. Non-functional requirements
| ID | Category | Requirement (measurable) |
|---|---|---|
| NFR-001 | Performance | Web app screens load in ≤ 3 s at p95 on a 4G mobile connection. Platform processing added to an agent reply (excluding AI provider and web lookup time) ≤ 1 s at p95. The first visible part of a reply appears ≤ 2 s after the provider starts sending. |
| NFR-002 | Performance (timeliness) | Reminders reach in-app and email ≤ 60 s after the due time at p95; Telegram ≤ 2 minutes at p95 (channel outages excluded). Daily report and scheduled tasks start ≤ 5 minutes after their scheduled time. |
| NFR-003 | Availability | Web app ≥ 99.0 % monthly availability (P), excluding announced maintenance; ≥ 99 % of scheduled runs (reminders, reports, tasks) complete or are retried per RULE-028. |
| NFR-004 | Security | Web app meets OWASP ASVS level 2; owner sign-in with a second factor (RULE-065); all traffic encrypted in transit; all owner content and secrets encrypted at rest. | **CR-016:** the second factor is on by default and the owner may turn it off (RULE-088); the effect on ASVS level 2 is assessed in the security review before the build is merged. **CR-017:** the password alone never signs in (RULE-089); the second step is an e-mailed code or an authenticator-app code. Whether an e-mailed code meets ASVS level 2 is assessed in the security re-review (it is only as strong as the mailbox, R-19); the Supabase settings C-1, C-2, C-4, C-15 and C-16 are done before production (CR-017 §3.4).
| NFR-005 | Security (secrets) | API keys and channel credentials are stored separately from other data, encrypted, never logged, never returned in full by any screen or export (RULE-050). |
| NFR-006 | Security (AI safety) | Content from web pages and files is isolated from instructions (RULE-069); a phase 07 test set of at least 10 injection cases must show 0 successful actions. |
| NFR-007 | Privacy | PDPL-aligned: data minimisation (only needed data sent to each processor), cross-border notice (RULE-012), owner rights to export (RULE-063) and delete (RULE-062); a list of external processors (AI provider, search, email, messaging channels) with what data each receives and its country (if known) is visible in settings. |
| NFR-008 | Privacy (no training) | Owner data is never used to train third-party models where the provider offers a choice (RULE-061). Logs and analytics contain no message, document or KB content. |
| NFR-009 | Accessibility | WCAG 2.1 AA in both Arabic and English, including keyboard use, screen-reader labels and contrast. (CR-011) This applies in both the light and the dark theme. (CR-012) Every chart has a text summary and a table with the same numbers, and its colours meet the contrast rules of the design system. |
| NFR-010 | Localisation | 100 % of UI text available in Arabic and English; layout mirrors for RTL; bidirectional text displays per RULE-056; Arabic voice input supports Gulf/Saudi Arabic. |
| NFR-011 | Cost | Platform running cost (excluding the owner's AI usage) targets **≤ US$10/month (P)**, using free tiers wherever possible; the final cap is set in the phase 04 cost estimate. (No WhatsApp messaging cost in v1: WhatsApp moved to v2.) |
| NFR-012 | Cost (tokens) | Average input size of a single-agent reply ≤ 8,000 tokens (P) including KB retrieval and history (RULE-070); simple jobs use the light model (RULE-053); daily report on a no-activity day uses 0 AI calls (RULE-023). CR-008: the whole request is also capped per provider at or below 8,000 tokens, lower where free tiers limit tokens per minute (Groq 4,000; unknown OpenAI-compatible endpoints 6,000), so an answer with web lookups fits the provider's limits. |
| NFR-013 | Capacity | v1 supports 1 owner, 20 enabled agents, 20 active scheduled tasks, 10,000 KB items and 5 GB of stored documents/audio (P) without degrading NFR-001. |
| NFR-014 | Backup / recovery | Owner data backed up at least daily: RPO ≤ 24 h, RTO ≤ 24 h (P). Backups are encrypted and follow the deletion rule (RULE-062). |
| NFR-015 | Browser / device | Latest two versions of Chrome, Edge, Safari and Firefox on desktop; Safari on iOS and Chrome on Android; screen widths 360–1920 px. |
| NFR-016 | Extensibility | Adding an agent needs only configuration (FR-002). Adding another AI provider or messaging channel must not require changing any agent's definition. |
| NFR-017 | Usability | First-time setup (sign in, connect AI, choose language, link one channel) can be completed by the owner in ≤ 15 minutes with in-app guidance; rating an answer takes 1 tap/click. |
| NFR-018 | Voice quality | On 10 owner-provided sample recordings (5 Arabic, 5 English, quiet room), transcripts reach ≥ 90 % word accuracy (P), measured in phase 08. |
| NFR-019 | Platform terms | Use of Telegram, AI providers and OpenRouter must follow their current terms; verified and documented in phase 04 before the Telegram channel is built. (WhatsApp and Microsoft Teams terms are checked when v2 is designed.) |
| NFR-020 | Observability | Errors, failed deliveries and failed scheduled runs are logged with time, type and channel (no content) and visible to the owner in the notification centre or activity log. |
| NFR-021 | Security / privacy (forms) | Browsers and password managers must not fill or offer saved credentials anywhere except the credential fields (sign-in e-mail and password, one-time and recovery codes, re-authentication password and code). API keys are entered in masked text fields that browsers do not treat as passwords, and no other field or form carries a credential autocomplete hint (CR-008, DEF-018, owner instruction 2026-11-30). Checked by automated guard tests on every build. |
| NFR-022 | Usability (visual design) | (CR-011) The interface follows the approved design system "Night Studio" ([design-system.md](../04-design/design-system.md)): colour, font, spacing and component tokens only; Readex Pro headings and IBM Plex Sans Arabic body, self-hosted; one colour per agent; the logo «فريق معاذ» in the menu, sign-in page, browser tab and app icons. Motion lasts 150–500 ms, animates only position and opacity, and is switched off when the device asks for reduced motion. |
| NFR-023 | Usability (live state) | (CR-016) The number and list of notifications reflect a new or changed notification within 5 seconds (P) while the page is open and Realtime is available; without Realtime the number refreshes at least every 60 seconds (P) and when the tab becomes visible. |
| NFR-024 | Performance / availability (sign-in codes) | (CR-017) An e-mailed code reaches the owner's mailbox within **60 seconds at p95 (P)**, measured on staging with the production sender; the request for a code is answered within **10 seconds**, either "sent" or "could not be sent" (EC-110). |

## 7. User experience
Key screens (wireframes optional, not produced in this phase):
1. **Sign-in** (password + second factor). CR-017: password, then a 6-digit code e-mailed to the owner (with "Send a new code") or, when the authenticator app is on, the app code with "E-mail me a code instead"; no recovery-code option.
2. **Setup wizard**: language → time zone → connect AI (API key or OpenRouter) → data-transfer notice → link channels → daily report time.
3. **Chat**: thread list (search, archive, trash); thread view with mention autocomplete (`@` shows agents in the UI
   language), agent labels on replies, Discuss toggle, mic button with its dictation language choice Arabic / English (CR-015), upload button, stop button; rating buttons under
   each reply; "Sources used" (web citations and KB items) under replies. CR-009: the upload button attaches files to this
   chat only; a knowledge question card (Keep old / Use new / Keep both) can appear under a reply.
4. **Agents**: list of agents (enabled/disabled), agent editor (names, aliases, role, instructions with versions, model).
5. **Knowledge** (CR-009, one page instead of "Documents" and "Knowledge"): tabs **Files** (knowledge files, "Add knowledge file",
   agent access, Replace or Cancel), **Knowledge items** (scope filter, stale and conflict flags) and **Suggestions** (from the
   daily report, corrections, knowledge files and chat questions).
6. **Daily report** view with accept/edit/reject per proposal.
7. **Coordinator**: Today (agenda), Tasks, Reminders, Notes, Meetings (record, transcripts, MoM). CR-015: the mic buttons on Notes and Reminders have the same dictation language choice.
8. **Scheduled tasks** list and editor.
9. **Notifications** centre; **Settings**: notification channels per type, channels linking, AI connection, budget, language, time zone, retention, export, delete everything, activity log. CR-017: Settings → **Security** has Change password, the authenticator app switch and its warning; the "Delete everything" dialog lists what is removed and what stays.
10. **Dashboard** (usage, quality, cost).

Notifications: in-app (always), email and Telegram. No WhatsApp, Microsoft Teams, SMS or native push in v1.

## 8. Data & reporting
Key business entities (logical, not a database design): Owner, Agent (+ instruction versions), Thread, Message,
Knowledge file (+ agent access), Chat attachment (owned by a thread) (CR-009), KB item (+ source file), Proposal, Daily report, Scheduled task (+ runs), Reminder, Task, Note, Meeting
(+ recording, transcript, MoM), Notification (+ delivery attempts), Channel link, AI connection, Budget, Rating/
Correction, Consent record, Data-transfer acknowledgement, Activity log entry.

Reports: daily report (FR-025), tracking reports (FR-029), dashboard (FR-052), activity log (FR-067).
Analytics events (counts only, no content): message sent per agent, rating given, proposal accepted/rejected, task
run success/failure, notification delivered/failed per channel, AI usage estimate.

## 9. Integrations
| System | Purpose | Direction | Notes |
|---|---|---|---|
| AI provider (owner's API key) | Agent answers, summaries, MoM | Outbound | Provider chosen by owner; terms (Research §8) |
| OpenRouter | Alternative AI access with one-click connect | Outbound + connect flow | Research §8 [S25] |
| Web search / web pages | Lookups and tracking | Outbound | RULE-013, RULE-069 |
| Speech-to-text | Voice input and meeting transcription | Outbound | Arabic dialect quality (NFR-018) |
| Email delivery | Notifications | Outbound | Verified owner email only |
| WhatsApp Business Platform (v2) | Coordinator channel | Both | v2 only. Opt-in, templates, 24-h window, AI policy |
| Telegram Bot platform | Coordinator + experts if allowed | Both | Terms check in phase 04 |
| Microsoft Teams (v2) | Coordinator + experts if allowed | Both | v2 only. Company IT admin install |
| Payment provider (v2) | Subscriptions | Outbound | v2 only, web app only |

## 10. Release plan
| Release | Scope (features) | Target date |
|---|---|---|
| v1 — MVP (personal use) | F-01 to F-16 (all Must; Should items FR-004, FR-024, FR-039, FR-052, FR-056, FR-067 if time allows) | Set by owner after phase 04 estimate |
| v1.x | Could items from research: Hijri dates, read-only calendar import, spoken replies, installable web app with push | After v1 go-live, if owner wants |
| v2 — Commercial | F-17 (FR-080..FR-094, plus FR-044 WhatsApp and FR-046 Teams), after the owner's go decision and a v2 analysis | After 1–3 months of v1 use |

Suggested v1 build order (for phase 04/05 planning): (1) account, AI connection, agents, chat and routing; (2) KB,
uploads, web lookups; (3) Coordinator and in-app/email notifications; (4) daily report and scheduled tasks;
(5) Telegram; (6) training, dashboard, export/delete.

## 11. Success metrics
| Metric | Source | Target |
|---|---|---|
| Owner go / no-go decision | Owner | "Go" within 1–3 months (OBJ-01) |
| Days used per week | FR-052 | Tracked |
| Answers rated Good vs Needs correction, per agent | FR-051, FR-052 | Tracked |
| KB items promoted per week | FR-026 | Tracked |
| Monthly running cost (excl. AI) | Phase 04/09 monitoring | ≤ NFR-011 cap |
| Scheduled runs on time | NFR-002/003 | ≥ 99 % |

## 12. Risks & mitigations
See [impact-analysis.md](impact-analysis.md) §2 for the full risk register. Top v1 risks: Telegram terms unverified (expert
access off by default), confidential data leaving KSA (notice +
minimisation), wrong regulated advice (disclaimers, citations, cross-check), token cost growth (limits, light model).
WhatsApp AI-policy and Teams adoption risks now apply to v2 only.

## 13. Open questions
| # | Question | Status |
|---|---|---|
| PQ-1 | Confirm all (P) values (PR "Decisions needed") | ✅ All accepted (2026-11-21) |
| PQ-2 | Should a backup AI connection be supported in v1 (RULE-052)? Proposed: yes, optional | ✅ Yes |
| PQ-3 | Should the owner be able to create scheduled tasks by asking an agent in chat (FR-028)? Proposed: yes, with confirmation card | ✅ Yes |
| PQ-4 | Is the NFR-011 cost target (≤ $10/month) acceptable until phase 04 sets the cap? | ✅ Accepted |
| PQ-5 | Is the owner's Microsoft 365 account allowed to install custom Teams apps? If not, Teams moves to v2 | ✅ Teams moves to v2: the owner's personal Teams account can't install custom bots and the work account needs admin approval (owner decision 2026-11-21) |

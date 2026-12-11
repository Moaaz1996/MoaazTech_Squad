# Change Request CR-015 — Voice input: Arabic / English choice next to every microphone, Arabic vocabulary hint; "This content" wording

| Field | Value |
|---|---|
| Raised by | Owner (decisions on DEF-036, GitHub issue #70, and DEF-037, issue #75, 2026-12-11). Written up by the business-analyst |
| Raised in phase | 08 (UAT-28 / TC-282; UAT-10 retest) |
| Date | 2026-12-11 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium (DEF-036 blocks UAT-28 / NFR-018; DEF-037 is wording only) |
| Status | Proposed |

> **Summary for the owner**
>
> **A. Voice input (DEF-036).** On staging you accepted about 65 % of your Gulf/Saudi Arabic dictation; the mark is 90 %. Today the
> app never tells the speech service which language you speak, and gives it no word list. Your decisions of 2026-12-11:
>
> - **A small Arabic / English choice next to every microphone button** (chat message box, Coordinator Notes, Coordinator
>   Reminders). It does **not** depend on the app language: the app can stay in Arabic while you dictate in English. The app sends
>   your choice to the speech service with every clip (`ar` or `en`), never "detect automatically".
> - **A vocabulary hint for Arabic dictation** (at most 224 tokens, the speech service's limit): the product name, your list of
>   recurring words, the names and role titles of your agents. **English words inside Arabic sentences stay in English letters**
>   (for example "API"; your answer of 2026-12-11), so the hint writes those terms in English letters.
> - **Unchanged:** model `whisper-large-v3`, temperature 0, 32 kbit/s recording, and the **90 % pass mark** (you confirmed it).
>
> **B. Wording (DEF-037).** When the same content is added under a **different** name, the message becomes "This **content** is
> already in your knowledge as ‹name›. Nothing new was added." / «هذا المحتوى موجود في معرفتك باسم ‹name›. لم تُضف معرفة جديدة.»
> (amends CR-014 §7 Q-6 (3)).
>
> **No code is changed by this CR.** The build comes in a separate fix PR after you merge this one (§8). Ten questions are in §7,
> each with a proposed answer; merging this PR accepts every proposed answer you did not change. The one I most need from you is
> **Q-6: your 10 to 20 recurring words** (it can come later; the hint works without it).

## 1. What is wrong or missing

**A. DEF-036.** Read in the code on `main` (4ad2c96) and in the QA note `docs/08-qa-uat/def-036-voice-options.md` (branch
`phase/08-qa-uat`, commit 209dea4):

- `src/components/voice-input.tsx` `MicButton` has a `languageHint` property with default `'auto'`. None of the three callers sets
  it: `chat-composer.tsx:495`, `coordinator-screens.tsx:196` (Reminders) and `coordinator-screens.tsx:612` (Notes). So every clip
  is posted with `languageHint=auto`, and `src/modules/speech/service.ts` sends **no `language`** to the provider.
- `src/modules/ai/speech.ts` (`attempt()`) sends `model`, `response_format=verbose_json`, `temperature=0` and, only when given,
  `language`. It never sends a `prompt`.
- The contract already has the field end to end: API-093 `VoiceUpload.languageHint` (`ar`, `en`, `auto`), the route
  `src/app/api/v1/speech/transcriptions/route.ts`, `SpeechService.transcribeVoice` and `SpeechRequest.language`. There is **no
  `prompt` field** in the contract, and none is needed: the hint is built on the server (§3.1).
- No approved document says which language is sent or offers a choice. FR-013 says "record … in Arabic or English"; ADR-008 does
  not name the Whisper parameters; the sequence diagram says "language hint".

**B. DEF-037.** CR-014 §7 Q-6 (3) fixed the EC-023 message as "This **file** is already in your knowledge as ‹name›…". On the UAT-10
retest the owner asked for "This **content** …", because the file under the new name is a different file with the same content.
The approved texts that quote it: BRD EC-023, UC-023 2d, US-060, TC-062, TC-291, the knowledge-file upload sequence diagram.

## 2. Why it matters (evidence)

- DEF-036 (issue #70), UAT-28 / TC-282 on staging, 2026-12-11: about 65 % accepted on 5 Gulf/Saudi Arabic samples; mark 90 %
  (NFR-018, NFR-010; CR-013 Q-4). The owner also dictates in English while the app is in Arabic, so "follow the app language"
  (the plain fix in the QA note) is not enough.
- Groq documentation (speech-to-text and API reference, read through Context7 on 2026-12-11):
  `language` is optional, ISO-639-1, and "will improve accuracy and latency"; `prompt` is optional, "guide[s] the model's style or
  specif[ies] how to spell unfamiliar words", is **limited to 224 tokens** and should be in the same language as the audio;
  `temperature` 0 is the recommended default. Groq publishes **no Arabic-dialect accuracy figure**, so the gain is measured by
  TC-282, not promised here.
- A new visible control and a new request rule change FR-013, UC-006, US-018, API-093 and ADR-008 (approved deliverables), so a
  CR is needed (CLAUDE.md rule 2.7). DEF-037 changes text fixed by an approved CR, so it is batched here (issue #75).

## 3. Proposed change

### 3.1 Rules (proposed answers of §7 included)

| Topic | Before (as approved and built) | After (CR-015) |
|---|---|---|
| Language sent | None (`auto`); the model guesses | The language the owner chose, `ar` or `en`, with every clip (**RULE-083**) |
| Where the choice is | Nowhere | Next to **every** mic button: chat message box, Coordinator Notes, Coordinator Reminders |
| Link to the app language | — | Independent. Only the **first** default comes from the app language (Q-1) |
| Memory | — | Remembered **on this device** (browser storage), one value for all mic buttons; no database (Q-2) |
| While recording | Timer and Stop | The language is shown next to the timer; the choice is locked until the transcript or an error (Q-4, EC-091) |
| Vocabulary hint | None | Arabic clips only, ≤ 224 tokens, built on the server (**RULE-084**): (1) «فريق معاذ», "MoaazTech Squad"; (2) the owner's word list; (3) enabled agents' Arabic names; (4) their Arabic role titles (text before the first colon of the role, e.g. «مدير منتج أول»); (5) English terms in English letters (agents' English names and Latin aliases, e.g. "BA", "PM"). No duplicates; cut by whole entries from the end (EC-093) |
| English words in Arabic dictation | Not defined | **English letters** (owner decision 2026-12-11), e.g. "API" not «إيه بي آي» |
| English clips | — | No hint (Q-8) |
| Model, temperature, audio | `whisper-large-v3`, 0, WebM/Opus 32 kbit/s | **Unchanged** |
| Meetings | Own language selector, no hint | **Unchanged** (Q-10) |
| Pass mark (NFR-018, TC-282) | ≥ 90 %, "pending Q-4" in TC-282 | **≥ 90 %, confirmed by the owner 2026-12-11**; NFR-018 text unchanged |
| EC-023 message | "This file is already in your knowledge as ‹name›. Nothing new was added." / «هذا الملف موجود في معرفتك باسم ‹name›. لم تُضف معرفة جديدة.» | "This content is already in your knowledge as ‹name›. Nothing new was added." / «هذا المحتوى موجود في معرفتك باسم ‹name›. لم تُضف معرفة جديدة.» (DEF-037) |

New edge cases: **EC-090** wrong or mixed language spoken; **EC-091** choice changed while recording; **EC-092** the device cannot
keep the choice; **EC-093** hint over 224 tokens or empty; **EC-094** silent Arabic clip must not return the hint words.

### 3.2 Exact text changes

| Document | Section | Before | After |
|---|---|---|---|
| `03-analysis/BRD.md` | Version table | last row 0.8 (CR-014) | new row **0.9** (CR-015) |
| `03-analysis/BRD.md` | RULE-010 rule text (appended after "…the owner is asked to try again.") | — | "**CR-015:** the dictation language is chosen next to the microphone button and sent with every clip (RULE-083); Arabic dictation carries a vocabulary hint (RULE-084)." |
| `03-analysis/BRD.md` | New §6.15 "Voice input language and vocabulary (CR-015)" | — | **RULE-083** (choice next to every mic button, two options, independent of the app language, sent as `ar` / `en`, never automatic; first use = app language (P); remembered on this device for all mic buttons (P); locked while recording and transcribing; language shown next to the timer (P)) and **RULE-084** (Arabic vocabulary hint ≤ 224 tokens, order (1)–(5) as §3.1, English words in English letters, no hint for English (P), hint only guides spelling, transcript still editable; model, temperature, recording unchanged). Full text in the BRD |
| `03-analysis/BRD.md` | EC-023 | "…and the owner is told "This file is already in your knowledge as ‹name›. Nothing new was added." **CR-014:** …" | "…and the owner is told "This content is already in your knowledge as ‹name›. Nothing new was added." (CR-015, DEF-037; was "This file is …") **CR-014:** …" |
| `03-analysis/BRD.md` | §7 Edge cases | ends at EC-089 | **EC-090..EC-094** (§3.1) |
| `03-analysis/BRD.md` | §12 Open questions | ends at OQ-23 | **OQ-24**: points to §7 of this CR; records the decided English-letters answer |
| `03-analysis/PRD.md` | Version table | last row 0.9 | row **0.10** |
| `03-analysis/PRD.md` | FR-013 | "The system shall let the owner record a voice message (≤ 5 minutes (P)) in Arabic or English, convert it to text, and let the owner edit and confirm the text before sending." · Linked "BR-005, RULE-010" · Acceptance "Nothing sent without confirmation" | same, plus "**CR-015:** next to every microphone button the owner chooses the dictation language, Arabic or English, independently of the app language; the chosen language is sent to the speech service with every clip, and Arabic dictation carries a vocabulary hint (RULE-083, RULE-084)." · Linked adds RULE-083, RULE-084 · Acceptance adds "CR-015: each clip is sent with the chosen language (`ar` or `en`, never automatic detection), the choice is shown while recording and remembered on the device" |
| `03-analysis/PRD.md` | §7 screens 3 and 7 | "mic button"; "Coordinator: Today (agenda), Tasks, Reminders, Notes, Meetings (record, transcripts, MoM)." | "mic button with its dictation language choice Arabic / English (CR-015)"; adds "CR-015: the mic buttons on Notes and Reminders have the same dictation language choice." |
| `03-analysis/PRD.md` | NFR-010, NFR-018 | — | **No change** (the owner confirmed the 90 % mark) |
| `03-analysis/use-cases.md` | UC-006 | Trigger "Owner presses the mic button in a thread"; Related "FR-013, RULE-010, EC-024..EC-026, US-018"; main flow 1–4; alternative 2a; E1 | Trigger adds Notes and Reminders; Related adds RULE-083, RULE-084, EC-090..EC-094, US-032; new step 0 (choice) and 2.1 (sent with language, hint for Arabic); step 1 shows the language next to the timer; new alternatives 0a (EC-092), 2b (EC-090), 2c (EC-091); E1 adds EC-094; rules applied add RULE-083, RULE-084 |
| `03-analysis/use-cases.md` | UC-023 2d | "the owner is told "This file is already in your knowledge as ‹name›" (EC-023)" | "the owner is told "This content is already in your knowledge as ‹name›" (EC-023; CR-015, DEF-037: was "This file is …")" |
| `03-analysis/process-diagrams.md` | — | Checked | **No change.** No process diagram shows the voice steps (P-04 Reminders only names "voice" as an entry point) |
| `03-analysis/user-stories.md` | US-018 | Linked "FR-013, RULE-010, EC-024, EC-025, EC-026, UC-006"; 4 scenarios | Linked adds RULE-083, RULE-084, EC-090..EC-094; note that the story covers all three mic buttons; 6 new scenarios: choice next to every mic button, remembered on this device, shown and locked while recording, Arabic vocabulary hint (English terms in English letters, none for English), wrong language chosen, silent Arabic clip |
| `03-analysis/user-stories.md` | US-032 | Linked "FR-032, RULE-064, UC-014" | adds RULE-083, UC-006 and a note that a dictated note follows US-018 |
| `03-analysis/user-stories.md` | US-060 scenario "Identical file under another name (EC-023)" | "And I am told "This file is already in your knowledge as plan.md. Nothing new was added."" | "…"This content is already in your knowledge as plan.md. Nothing new was added." (CR-015, DEF-037)" |
| `03-analysis/test-cases.md` | Intro | ends with the CR-014 note | CR-015 note |
| `03-analysis/test-cases.md` | TC-180 | Steps "1. Transcribe 2. Compare"; Expected "≥ 90 % word accuracy (P)" | Step 1 "with the dictation language set to the sample's language (CR-015)"; Expected adds "Arabic samples: TC-282 protocol; English samples: the same scoring, run once on the final setting" |
| `03-analysis/test-cases.md` | TC-282 | Expected "Pass mark pending Q-4 (proposed: the ≥ 90 % word accuracy (P) of NFR-018 on these samples). Until the owner answers, the accuracy is recorded without a pass or fail" | The 5-sample protocol (§3.4) and "**Pass:** total correct words / total reference words over the 5 samples ≥ 90 % (NFR-018; mark confirmed by the owner 2026-12-11, answers CR-013 Q-4)"; links add RULE-083, RULE-084; notes "UAT-28 on 2026-12-11: owner accepted about 65 % (DEF-036)" |
| `03-analysis/test-cases.md` | TC-062, TC-291 | "This file is already in your knowledge as …" | "This content is already in your knowledge as …" (TC-291 also quotes the Arabic) |
| `03-analysis/test-cases.md` | §4 | ends at TC-060 | **TC-295..TC-302** (§3.3) |
| `03-analysis/impact-analysis.md` | §1; R-10 | R-10 mitigation ends "choose service in phase 04 with Arabic tests" | new §1 row "Voice input language (CR-015)" (L); R-10 adds "CR-015: the risk happened (UAT-28, about 65 %, DEF-036): language sent explicitly, Arabic vocabulary hint, measured again with TC-282; if still below 90 %, another speech connection or a CR" |
| `04-design/adr/ADR-008-speech-to-text.md` | Header; new "Amendment (CR-015)" | Amended "CR-005"; Related without RULE-083/084 | Amended adds CR-015; Related adds RULE-083, RULE-084, EC-090..EC-094; amendment: context (65 %, documented `language` and `prompt`), changed decision, unchanged settings, consequences (words sent to the provider, echo risk), rejected options |
| `04-design/api-documentation.md` | Version table; API-093 | Rules "RULE-010"; request "`audio`*, `languageHint`"; no word on language or prompt | Row **0.12**; Rules add RULE-083, RULE-084; request says the web app always sends `ar` or `en` and that `auto` / missing stay valid; rules text adds: `languageHint` passed as `language`, `prompt` ≤ 224 tokens for `ar` built on the server from `SPEECH_VOCABULARY_AR` and the enabled agents, none for `en`, never logged, an echoed prompt → `422 SPEECH_NOT_RECOGNISED` |
| `04-design/openapi.yaml` | `info.version`; `info.description`; API-093 `x-rules`, `description`; `VoiceUpload.languageHint` | 0.4.1; `x-rules: [RULE-010]` | **0.4.2**; CR-015 paragraph; `x-rules: [RULE-010, RULE-083, RULE-084]`; same rules as the API documentation; `languageHint` gets a description. **Descriptions only, no schema change**; Redocly lint clean |
| `04-design/api-sequence-diagrams.md` | Version table; "Voice input"; "Knowledge file upload with Replace or Cancel" | Press mic → record → `POST` → "Transcribe (speech connection, language hint)"; EC-023 branch "already in your knowledge as name; nothing new added" | Row **0.9**; choice before the mic, language shown and locked while recording, `languageHint ar or en`, `opt` Arabic: read enabled agents, build the hint, cut to 224 tokens; provider call names model, temperature, language, prompt only for `ar`; "no speech, or only the hint echoed back (EC-094)"; EC-023 branch "this content is already in your knowledge as name; nothing new added (CR-015, DEF-037)" |
| `04-design/design-system.md` | Version table; §8 list; new §8.6 | — | Row **0.3**; "Dictation language choice (CR-015)" component: native radio group «لغة الإملاء» / "Dictation language" before the mic, «العربية» / "English" each with `lang`, short forms on phones, one tab stop, arrow keys, RTL order, disabled while recording, stop button "Stop 0:12 / 5:00 · Arabic", fits 360 px |
| `04-design/project-structure.md` | Version table; environment variables | — | Row **0.6**; `SPEECH_VOCABULARY_AR` (per environment, optional, not a secret but kept out of the public repository, takes effect at the next deploy, never logged) |
| `04-design/data-model.md`, `architecture.md` | — | Checked | **No change.** No column or table (the choice is in the browser, the word list in a server setting, agent names are read from existing tables) |
| `traceability-matrix.md` | Intro; FR-013, FR-032, NFR-018 rows; RULE-010, EC-023 rows; RULE-083, RULE-084, EC-090..EC-094 rows; new §15; coverage summary | — | CR-015 paragraph; new links, DEF-036 and CR-015 columns; §15 map; business rules 79 → 81, edge cases 86 → 91 |
| `change-requests/CR-014-…md` | §7 Q-6 | — | One-line note "Amended by CR-015" under the table; the CR-014 record is otherwise unchanged |
| `gates/03-analysis.approved` | `revision` | 10 | **11** |
| `gates/04-design.approved` | `revision` | 11 | **12** |

### 3.3 New test cases

Full rows in [test-cases.md §4](../03-analysis/test-cases.md#4-voice--documents). Highest TC before this CR: TC-294 (CR-014). No
other branch uses TC-295 or higher (checked on `main`, `phase/08-qa-uat` and the open `fix/DEF-0xx` branches).

| TC | Covers | What it proves | Automation |
|---|---|---|---|
| TC-295 | RULE-083, US-018, US-032 | Choice next to all three mic buttons, two options, first default = app language, independent of the UI language, never `auto` | E2E |
| TC-296 | RULE-083, EC-092 | Remembered on the device and shared by all mic buttons; blocked or bad storage falls back to the app language | E2E |
| TC-297 | RULE-083, FR-013 | `languageHint` `ar` / `en` reaches the provider as `language`; `auto`, missing or other → no language; model and temperature unchanged | Integration |
| TC-298 | RULE-084, EC-093 | Hint content, order, no duplicates, no disabled agent, English terms in English letters, ≤ 224 tokens, cut by whole entries, counts-only logs; no hint for English | Unit + Integration |
| TC-299 | RULE-083, EC-091 | Language shown next to the timer and in the stop button's name; choice locked while recording and transcribing | E2E |
| TC-300 | RULE-083, NFR-009, NFR-010, NFR-015 | Labelled group, keyboard, screen reader, `lang`, RTL order, 360 px, contrast; axe check | E2E (CI, axe) + Manual |
| TC-301 | RULE-084, RULE-010, EC-094, EC-024 | A silent Arabic clip never returns the hint words | Manual (staging smoke) + Integration (echoing fake) |
| TC-302 | RULE-083, RULE-010, EC-090 | Wrong language chosen: transcript editable, nothing sent; switching works | Manual (staging) |

Updated: TC-180 (language per sample), TC-282 (protocol and confirmed mark), TC-062 and TC-291 (DEF-037 wording).

### 3.4 TC-282 protocol (from the QA note §6, adjusted to the owner's decisions)

1. **Same 5 samples every round.** The owner writes the 5 Gulf/Saudi sentences once as text in a private note (never in the
   repository or in an issue; the repository is public). Each is 10 to 20 seconds; quiet room; same microphone; same order.
   Dictation language: Arabic.
2. **One change set per round**, named in the round log.
   - Round 0: today's staging (no language, no hint), to turn the "about 65 %" into a counted baseline. Optional if the owner prefers
     to save time; then UAT-28 stands as the baseline.
   - Round 1: the CR-015 build (`language=ar` + vocabulary hint; `whisper-large-v3`, temperature 0, 32 kbit/s). The QA note's
     separate "language only" round is dropped because the owner chose both changes together.
3. **Score** each sample: accuracy = 1 − (wrong + missing + extra words) / words in the reference. Spelling variants of the same word
   (final ة / ه, hamza forms) count as correct. English words written in English letters count as correct (owner decision
   2026-12-11); the same word written in Arabic letters counts as wrong. The owner lists doubtful cases before scoring.
4. **Pass:** total correct words / total reference words over the 5 samples **≥ 90 %** (NFR-018). The owner's "I accept" judgement is
   noted; the count decides. A sample below 70 % is reported but does not fail the test (Q-9).
5. **Record** each round as text in a comment on issue #70: round, change set, per-sample accuracy, total, the wrong words. No audio,
   no names of people.
6. **English check:** the 5 English samples of TC-180 once on the final setting, dictation language English, same scoring.
7. **Before the owner's round**, QA runs TC-297, TC-298 (CI) and the TC-301 smoke on staging (silent 2-second clip).
8. **If round 1 is below 90 %**, the owner decides: try another speech connection (allowed by ADR-008, no CR), or raise the bitrate
   to 64 kbit/s (contradicts ADR-008 / API-093 text, needs a CR), or change the mark (needs a CR).

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | RULE-010, FR-013, UC-006, US-018, US-032 updated; RULE-083, RULE-084, EC-090..EC-094, TC-295..TC-302 added; TC-180, TC-282 updated. DEF-037: EC-023, UC-023, US-060, TC-062, TC-291 wording. No new BR, FR, US, UC or API. 302 TCs (294 v1); 81 business rules; 91 edge cases |
| Design / API / data model | API-093 behaviour and descriptions; contract **0.4.2, no schema change** (`languageHint` already exists; the prompt is not a request field). ADR-008 amendment, design-system §8.6, one new optional environment variable. **No migration** |
| Privacy | The speech provider now also receives the short word list (product name, agent names and role titles, the owner's words) with the audio. Same provider, same purpose; no new processor. The word list is kept out of the public repository (Q-5) and never logged |
| Cost / limits | No extra request and no extra audio seconds. A test round is about 100 audio seconds (QA note §6) |
| Code already written | Changed later in a separate fix PR (§8), not in this CR |
| Schedule | UAT-28 / TC-282 round 1 after the fix is deployed to staging; UAT-10 message check after the same deploy |

## 5. Affected IDs

Changed: RULE-010, FR-013, UC-006, UC-023, US-018, US-032, US-060, EC-023, TC-062, TC-180, TC-282, TC-291, API-093, ADR-008
(amendment). New: RULE-083, RULE-084, EC-090, EC-091, EC-092, EC-093, EC-094, TC-295, TC-296, TC-297, TC-298, TC-299, TC-300,
TC-301, TC-302, OQ-24. Linked, unchanged: BR-005, FR-032, NFR-009, NFR-010, NFR-015, NFR-018, NFR-020, EC-024, EC-025, EC-026,
RULE-011, RULE-034, FR-014, FR-097, DEF-035, DEF-036, DEF-037.

## 6. Out of scope

- Meetings (record and upload): they keep their own language selector (Arabic, English, both, detect) and get no hint (Q-10).
- Telegram voice messages: not part of v1 voice input.
- Switching to `whisper-large-v3-turbo`, changing the bitrate (32 kbit/s stays), changing the 4 MB / 5-minute limits, converting
  audio in the browser, an AI clean-up pass on the transcript, another speech provider: not decided now (QA note §4). Bitrate and
  the clean-up pass would need their own CR.
- The 90 % mark: unchanged (owner confirmed).
- Editing the word list inside the app: not proposed (needs a database change, Q-5).

## 7. Open questions for the owner

Merging this PR accepts the proposed answers unless you answer otherwise in the PR.

**Decided by the owner on 2026-12-11 (not open):** English words inside Arabic sentences stay in **English letters** (for example
"API"). RULE-084, the hint design and the TC-282 scoring follow this.

| # | Question | Proposed answer |
|---|---|---|
| Q-1 | Which language is selected the first time you use a mic on a device? | **The app language.** After that, your last choice |
| Q-2 | Is the choice remembered? | **Yes, on this device** (stored in the browser), and one choice for all three mic buttons: switch to English in a chat and Notes is in English too. Not shared between your phone and laptop: that would need a database change |
| Q-3 | How should the choice look and work for accessibility? | A small two-option switch just before the mic: «العربية» / "English", each written in its own language (on phones «ع» / "EN"), named "Dictation language" / «لغة الإملاء» for screen readers, one Tab stop and arrow keys, mirrored in Arabic, same height as the mic, fits a 360 px phone (wraps if needed, staying next to the mic). Details in design-system §8.6 |
| Q-4 | Should the current language be visible while recording? | **Yes.** The stop button reads "Stop 0:12 / 5:00 · Arabic" / «إيقاف 0:12 / 5:00 · العربية», and the switch is locked until the text is shown, so a clip is never sent in a language you did not see |
| Q-5 | Where should your recurring-word list be kept and edited? | **A server setting** (`SPEECH_VOCABULARY_AR`) in Vercel → project → Settings → Environment Variables, one per environment (staging, production), words separated by commas. It needs **no database change**, keeps your words out of the repository (the repository is **public**), and takes effect at the next deploy. Alternatives: (a) a list in the code: also no database change, but public and a PR for every change; (b) a field in Settings in the app: you could edit it yourself any time, but it needs a database change (migration), an API change and a new screen, so a later CR. **A database change is not unavoidable** |
| Q-6 | What goes in the hint before you send your list? | Start from what the app already has: «فريق معاذ», "MoaazTech Squad", the Arabic names of your enabled agents (for example «محلل الأعمال», «مدير المنتج», «القائد التقني», «المنسق») and their Arabic role titles (for example «مدير منتج أول», «قائد تقني أول»), then their English names and short names in English letters ("BA", "PM"). Renamed or custom agents are picked up automatically. **Please send 10 to 20 words you use often** (people's roles, product names, English terms such as "API"), as text in the PR or issue #70; only the word list, no sentences from your notes |
| Q-7 | Which comes first in the hint if it gets too long (224 tokens)? | Product name, **your words**, agent names, role titles, then English terms; whole entries are dropped from the end, the clip is never refused |
| Q-8 | Should English dictation get a hint too? | **No, not now.** Your decision covers Arabic; English is checked once with TC-180. If English then fails, an English hint can be added in a small CR |
| Q-9 | The QA note proposed an extra rule: no single sample below 70 %. Keep it? | **Record it, but do not fail on it.** The pass rule stays the NFR-018 total (≥ 90 % over the 5 samples), as you confirmed |
| Q-10 | Should meetings also get the hint? | **No, not in this CR.** Meetings already have their own language selector; add the hint later if meeting transcripts are poor |

## 8. Notes for the build PR (after this CR is merged)

One fix PR, referencing DEF-036, DEF-037, RULE-083, RULE-084, EC-090..EC-094 and TC-295..TC-302:

1. `src/components/voice-input.tsx`: add the dictation language control next to the mic (design-system §8.6), keep the choice in
   browser storage with the app language as default (EC-092), send `languageHint` `ar` or `en` (never `auto`), lock the control while
   recording and transcribing (EC-091), show the language in the stop button and its accessible name.
2. The three mic buttons: `src/components/chat-composer.tsx` (≈ line 495), `src/components/coordinator-screens.tsx` Reminders
   (≈ line 196) and Notes (≈ line 612). They use the shared control; no per-screen choice.
3. `src/modules/ai/speech.ts`: accept an optional `prompt` in `SpeechRequest` and send it as the `prompt` form field; keep
   `whisper-large-v3`, `temperature=0`. `src/modules/speech/service.ts`: for `ar`, build the hint (RULE-084 order, enabled agents read
   through the agents module, `SPEECH_VOCABULARY_AR`), cap it at 224 tokens (Whisper tokenizer in a test, or a conservative limit
   recorded in `progress.md`), log counts only; treat a transcript that is only the echoed hint as `SPEECH_NOT_RECOGNISED` (EC-094).
   The route `src/app/api/v1/speech/transcriptions/route.ts` needs no change.
4. `messages/en.json` and `messages/ar.json`: new `voice.*` keys (control label, options, short forms, stop with language); and
   `knowledgeFiles.alreadyInKnowledge` → "This content is already in your knowledge as {name}. Nothing new was added." /
   «هذا المحتوى موجود في معرفتك باسم {name}. لم تُضف معرفة جديدة.» (DEF-037). Run `npm run lint:i18n`.
5. Tests: unit and integration for TC-297, TC-298 and TC-301 (speech adapter and service, with a fake provider that records the form
   and one that echoes the prompt); **a new e2e spec** for TC-295, TC-296, TC-299 and TC-300 (three screens, Arabic and English UI,
   360 px, axe), next to `tests/e2e/12-voice-mobile.spec.ts`; `tests/e2e/18-document-names.spec.ts` reads
   `alreadyInKnowledge` from the message catalog, so it follows the new wording; check it stays green (TC-062, TC-291).
6. `.env.example`: add `SPEECH_VOCABULARY_AR=` (empty). Update `docs/05-development/progress.md`, the FR-013 Code column of the
   traceability matrix, and close DEF-036 only after TC-282 round 1 passes (DEF-037 after the UAT-10 message check). No migration.

## 9. Decision (owner)

Merging this CR PR approves the changes and the proposed answers in §7 that you did not change. Gate file(s) `revision:`
bumped: `03-analysis` 10 → **11**, `04-design` 11 → **12**.

# DEF-036 — Gulf/Saudi Arabic voice input: options to reach 90 %

| Field | Value |
|---|---|
| Defect | DEF-036 (GitHub issue #70), UAT-28 / TC-282 |
| Requirements | NFR-018 (>= 90 % word accuracy, 5 Arabic + 5 English samples), NFR-010 (Arabic voice input supports Gulf/Saudi Arabic), RULE-010 |
| Result so far | The owner accepted about 65 % of the transcription on 5 Arabic samples (staging, Groq speech) |
| Status of this note | Investigation only. No source code was changed. The owner chooses; a developer then builds |
| Date | 2026-12-11 |

No audio and no owner data are in this file, except the two example sentences the owner already posted in issue #70 (app output, not what was said).

**How to read this note.** "Documented" means stated on the current Groq documentation, read through Context7 (library `/websites/console_groq`, pages speech-to-text, model pages, rate limits, models) on 2026-12-11. "Code" means read in this repository. "Guess" means my judgement, not verified; each guess has a test below.

## 1. What the app sends today (Code)

| Item | Current value | Where |
|---|---|---|
| Endpoint | Groq `POST {base}/audio/transcriptions` (OpenAI-compatible, `https://api.groq.com/openai/v1`) | `src/modules/ai/speech.ts:240`, `src/modules/ai/language-models.ts:33` |
| Model | `whisper-large-v3` (the more accurate of Groq's two Whisper models) | `src/modules/ai/speech.ts:66-70` |
| `language` | Sent only when the caller passes `ar` or `en`. **All three microphone buttons use the default `auto`, so no `language` is sent for any voice input** (chat composer, coordinator note, coordinator input). The model has to detect the language itself | `speech.ts:237`; `src/modules/speech/service.ts:89`; `src/components/voice-input.tsx:32` (default); callers `chat-composer.tsx:495`, `coordinator-screens.tsx:196` and `:612` pass no hint |
| `prompt` | Not sent | `speech.ts:232-237` (no such field) |
| `temperature` | `0` | `speech.ts:236` |
| `response_format` | `verbose_json` (text, language, duration) | `speech.ts:235` |
| Browser recording | `MediaRecorder`, `audio/webm;codecs=opus` (fallbacks `audio/webm`, `audio/mp4`), `audioBitsPerSecond: 32000` | `src/components/voice-input.tsx:14-20, 97` |
| Microphone request | `getUserMedia({ audio: true })`: no sample-rate, channel or processing constraints, browser defaults | `voice-input.tsx:92` |
| Conversion | None. The recorded WebM/MP4 clip is forwarded unchanged (file named `voice.webm` or `voice.m4a`) | `voice-input.tsx:60`, `speech.ts:233` |
| Size limit | 4 MB per voice clip (5 minutes of Opus at 32 kbit/s is about 1.2 MB) | `src/app/api/v1/speech/transcriptions/route.ts:6,38`; API-093 |
| Meetings | Same model and settings; 5-minute chunks, language only when the meeting's hint is `ar` or `en` | `src/modules/meetings/service.ts:617-619` |

## 2. What the current Groq documentation says

| Topic | Documented fact | Source page |
|---|---|---|
| Models | Two Whisper models: `whisper-large-v3` and `whisper-large-v3-turbo` | speech-to-text |
| Accuracy | Word error rate on Groq's table: large-v3 **10.3 %**, large-v3-turbo **12 %**. This is one general figure, **not an Arabic or dialect figure**. Groq publishes no Arabic or Gulf accuracy number that I found | speech-to-text, model comparison table |
| Advice | large-v3 for "error-sensitive and multilingual"; turbo for "best price for performance" | same |
| Price (paid) | large-v3 $0.111 per hour; turbo $0.04 per hour. Minimum billed length 10 seconds per request | same, models page |
| `language` | Optional ISO-639-1 code; "will improve accuracy and latency" | API reference |
| `prompt` | Optional; "guide the model's style or specify how to spell unfamiliar words"; **limited to 224 tokens**; should be in the same language as the audio; guides style and context, not instructions | API reference, prompting guidelines |
| `temperature` | 0 to 1, default 0, "we recommend the default value of 0". At 0 the model raises the temperature itself when thresholds are hit | API reference |
| Audio | The service **downsamples to 16 kHz mono before transcribing**, "optimal for speech recognition". For lower latency use WAV; for smaller files FLAC. Supported types include webm, mp4, m4a, ogg, wav, flac, mp3 | speech-to-text, audio preprocessing |
| File size | 25 MB on the free tier (100 MB developer tier) | speech-to-text |
| Long audio | The model "works optimally with 30-second segments" | whisper-large-v3 model page |
| Rate limits | whisper-large-v3 and turbo, same row: 20 requests per minute, 2,000 per day, 7,200 audio seconds per hour, 28,800 audio seconds per day. The page calls the table "the base limits for the Developer plan" and says exact limits are on the account's limits page, so **the owner should read their own free-tier numbers** (console.groq.com/settings/limits) | rate-limits page |

Not found in the docs: any statement that a prompt or the `language` hint raises Arabic dialect accuracy by a given amount. All "expected effect" below is therefore a guess unless marked Documented.

## 3. Reading the two example transcripts (guess)

Both examples are Arabic script with fluent punctuation-free text, so the model did detect Arabic. The visible errors (a misheard word in sentence 1; a dropped "an" and subject pronoun in sentence 2, which is how Gulf speakers often talk, so this may be faithful dictation rather than an error) look like **dialect and spelling problems, not language-detection problems**. So a language hint may help less than the documentation suggests, and a spelling/style prompt may matter more. This needs the owner's list of wrong words (issue #70, next step 1) to confirm.

## 4. Candidate changes, ranked by expected benefit for the effort

| # | Change | Expected effect | Free-tier cost / limit impact | Fact or guess |
|---|---|---|---|---|
| 1 | **Send `language=ar` when the owner dictates in Arabic.** Today no hint is sent at all. Simplest rule: the app language is Arabic -> `ar`. The `languageHint` field already exists end to end (API-093, `SpeechRequest.language`), only the buttons never set it | Documented to improve accuracy and latency. Size of gain for dialect speech unknown; small to medium (guess). Risk (guess): English words inside Arabic sentences ("API", product names) may be forced into Arabic letters | None. Same request count and seconds | Effect documented; size guess |
| 2 | **Add an Arabic `prompt` (<= 224 tokens)** with a short Gulf/Saudi business sentence and the owner's spellings of recurring words (agent names, "محلل أعمال", "مطور برمجي", the product name). Sent on Arabic requests only | Documented purpose: spelling and style. Likely helps recurring vocabulary and the written style (guess); does not fix mishearing of ordinary dialect words (guess). Known Whisper risk (guess, from general experience, not from the Groq docs): a prompt can be echoed or can cause cut-offs on silence, so it must be tested on silent and very short clips | None on request count; the prompt tokens do not count against the audio limits (not documented either way, so verify on staging) | Parameter documented; effect guess |
| 3 | **Record better audio at the same size.** Raise `audioBitsPerSecond` from 32,000 to 64,000 (5 min about 2.4 MB, still under the 4 MB limit); ask the browser for mono, and compare with `noiseSuppression` / `autoGainControl` off. Groq resamples to 16 kHz mono anyway, so a sample-rate constraint adds nothing (Documented) | Small (guess). 32 kbit/s Opus is generally fine for speech; this mostly guards against noisy phone or laptop microphones. Browser noise suppression sometimes clips quiet or soft consonants (guess) | None for Groq limits (audio seconds unchanged). Upload size doubles, still within the 4 MB cap | Resampling documented; effect guess |
| 4 | **Keep `whisper-large-v3`; do not switch to turbo for accuracy.** Turbo is listed with a higher error rate (12 % vs 10.3 %) and is cheaper | No gain. Turbo is only worth it as an automatic fallback if the owner hits the audio-seconds limit | Same rate-limit row for both models, so turbo does not free quota (Documented, but see the note on the table in section 2) | Documented |
| 5 | **Keep `temperature` at 0.** Already the documented recommendation | No change | None | Documented |
| 6 | **Convert to 16 kHz mono WAV/FLAC in the browser** | Probably none: Groq already does the same downsampling (Documented). WAV 16 kHz mono 16-bit is about 9.6 MB for 5 minutes, which breaks the 4 MB limit of API-093, so it would need an API change | None for Groq; larger uploads | Documented / arithmetic |
| 7 | **Clean-up pass by the agent model** (fix dialect spelling, add "an") before showing the transcript | Could raise perceived accuracy, but it rewrites what the owner said and breaks the "transcript as spoken, owner edits" idea of RULE-010 (guess: owner may not want this) | Uses chat tokens on Groq's small free token limits (8,000 per minute on current models, from the same rate-limits page) | New feature |
| 8 | **Another speech provider** through the existing speech connection (the app already supports OpenAI and any OpenAI-compatible endpoint) | Unknown: I did not check any other provider's Arabic accuracy or price in this task, so I make no claim | Paid, not free | Not investigated |
| 9 | **Speaking habits** (shorter sentences of 10 to 20 seconds, microphone close, quiet room) | Documented 30-second sweet spot; helps any model (guess) | None | Partly documented |

Groq's rate-limit table also lists a model named `canopylabs/orpheus-arabic-saudi`. From its name and its token-style limits it looks like a text-to-speech model (guess, not read in detail); it is not speech-to-text and is not a candidate.

**Recommended order of trial:** 1, then 2 (together as the first test), then 3 if still below 90 %. Do 8 only if 1 to 3 together do not reach 90 %; do 7 only if the owner wants it.

## 5. Change request or plain fix?

CLAUDE.md section 4: product decisions (requirements, design, API, test cases) need a CR; how we work does not.

| Change | Governed by | CR needed? |
|---|---|---|
| 1 Send `language=ar` | FR-013 ("record in Arabic or English"), API-093 already has the `languageHint` field, and the sequence diagram already says "language hint ar, en or auto" (`api-sequence-diagrams.md:678, 726`). The app just does not use it | **Plain fix** if it follows the app language. A new visible Arabic/English/Auto switch on the microphone button is new UI behaviour: **CR** (small) |
| 2 Arabic `prompt` | No FR/NFR/ADR names a prompt. ADR-008 and API-093 do not describe the Whisper parameters | **Plain fix** (internal request detail, no API change). Record it in the ADR-008 amendment at the next CR |
| 3 Bitrate / audio constraints | ADR-008 and API-093 state "Opus codec, 32 kbps" and a 4 MB limit | Changing the bitrate from 32 to 64 kbit/s contradicts ADR-008 and API-093 text: **one-line CR amendment** (or batch it into the next CR per CLAUDE.md). Audio constraints alone are a plain fix |
| 4, 5 | ADR-008 says "Groq Whisper"; no model name in FR/NFR | Staying on large-v3: nothing. Switching to turbo: plain fix, but no benefit |
| 6 | API-093 size limit | **CR** (API change) |
| 7 | RULE-010 (transcript shown, owner edits), new AI use | **CR** |
| 8 | NFR-018 says "transcripts reach 90 % word accuracy" and ADR-008 says "if < 90 %, try another speech connection"; the owner already can add one | No CR to try a connection; **CR** only if the recommended provider changes in the docs |
| Lowering the 90 % pass mark | NFR-018 | **CR** (owner decision). TC-282 itself still has "pass mark pending Q-4" |

So no CR is needed to try options 1 and 2. A CR is needed only for a bitrate change written into ADR-008/API-093, a new language switch, the clean-up pass, WAV upload, or a different pass mark.

## 6. Repeatable test on staging (owner runs, QA scores)

Rules so results are comparable between rounds:

1. **Same 5 samples every round.** The owner writes the 5 Gulf/Saudi sentences once, as text, in a private note (not in the repo). Each is 10 to 20 seconds, quiet room, same microphone. The owner reads them aloud and records them in the app each round, in the same order. (Recording fresh each round changes the audio; if the owner prefers, record once into a private file and replay it near the microphone, noting that this adds room noise.)
2. For each round, only **one change set** is switched on, named in the round log (for example "Round 2: language=ar + prompt").
3. Score each sample: `accuracy = 1 - (wrong + missing + extra words) / words in the reference`. The reference is the owner's written sentence. Wrong spelling variants that mean the same word (for example ة / ه at the end) count as correct; the owner decides the rare doubtful cases and writes them down in advance.
4. **Pass rule (NFR-018, TC-282):** the total over the 5 samples: correct words / reference words >= 90 %. The owner's "I accept the transcript" judgement and the word count are both recorded; the word count decides pass/fail, the judgement is noted.
5. Record for each round (text only, in an issue comment on #70): round name, change set, per-sample accuracy, the total, and the wrong words. No audio, no names of people.
6. A round passes only if the total is >= 90 % **and** no single sample is below 70 % (so one lucky sample cannot hide a bad one). That second line is QA's proposal; the owner may drop it.
7. Also run the 5 English samples once on the final setting, to prove option 1 or 2 did not damage English (NFR-018 covers both languages). Option 1 must never force `ar` onto English dictation: when the app language is English the hint stays `auto` or `en`.

Per-change check before the owner's round (QA, automated, no audio): the unit test for the speech adapter confirms the request carries `language`, `prompt` and `temperature` as intended; a staging smoke call with a silent 2-second clip confirms the prompt is not echoed back as text.

| Round | Change set | Expected |
|---|---|---|
| 0 | Baseline (today: no `language`, no `prompt`, 32 kbit/s). Repeat the 5 samples so the 65 % has a measured word count | Establishes the real baseline |
| 1 | Option 1 alone: `language=ar` | Tells how much the hint is worth |
| 2 | Options 1 + 2: `language=ar` + Arabic prompt | Main candidate |
| 3 | Options 1 + 2 + 3: add 64 kbit/s audio | Only if round 2 < 90 % |
| 4 | Another speech connection (option 8) | Only if round 3 < 90 % |

The free-tier cost of a full test is small: 5 samples of 20 seconds is about 100 seconds per round (each request is billed at least 10 seconds), far inside 7,200 audio seconds per hour and 28,800 per day (Documented, subject to the owner's own limits page).

## 7. What I need from the owner

1. Which options to try first (my suggestion: round 1 then round 2).
2. The wrong words, as text, from the 5 samples (issue #70, step 1): what was said versus what the app wrote, for each of the two example sentences and the other three. This shows whether the problem is dialect words, spelling variants, or language detection.
3. A list of 10 to 20 recurring words the owner uses (agent names, role names, the product name) for the prompt in option 2, and whether English words inside Arabic sentences should stay in English letters.
4. Whether the 90 % pass mark stays (it needs a CR to change) and whether the "no sample below 70 %" extra line is wanted.
5. The free-tier numbers on their Groq limits page, once, to confirm the audio-seconds limits above.

## 8. Not checked

- No other provider's Arabic accuracy, price or limits.
- No real transcription was run; nothing here was measured on audio. All effects marked "guess" are untested.
- Context7 returned Groq's own documentation pages. I did not verify them against the live site.

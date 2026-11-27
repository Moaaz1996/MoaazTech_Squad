# ADR-008 — Speech-to-text: owner's own speech connection (Groq Whisper suggested), chunked audio

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), see the amendment at the end |
| Deciders | The owner, solution-architect |
| Related | FR-013, FR-035, FR-036, FR-039, NFR-010, NFR-018, RULE-010, RULE-034, EC-024..EC-026, EC-040, EC-041, ADR-006, ADR-010 |

## Context
Voice messages ≤ 5 min (RULE-010) and meetings ≤ 3 h (RULE-034) in Arabic (incl. Gulf), English or both; ≥ 90 % word
accuracy on the owner's samples (NFR-018); low cost; model-agnostic. Vercel functions accept ~4.5 MB request bodies and
run ≤ 300 s; Groq's free tier accepts 25 MB per file.

## Options considered
| Criterion (weight) | BYO speech connection (Groq/OpenAI/Gemini) | Browser Web Speech API | Azure AI Speech |
|---|---|---|---|
| Fit to NFRs (×3) | 4 | 2 | 5 |
| Cost at launch / at scale (×2) | 5 | 5 | 3 |
| Time to market (×2) | 5 | 4 | 3 |
| Team skills / hiring (×2) | 4 | 4 | 3 |
| Security & compliance (×3) | 4 | 2 | 4 |
| Lock-in / portability (×1) | 5 | 3 | 2 |
| Ecosystem & maturity (×1) | 4 | 3 | 5 |
| **Weighted score** (max 70) | **61** | **44** | **52** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will add a **speech** purpose to AI connections (ADR-010). Supported: Groq (Whisper models), OpenAI
transcription, and any OpenAI-compatible transcription endpoint; Gemini via its audio input is a later option. The browser records **WebM audio (Opus codec) at 32 kbps
mono** (`audio/mp4` fallback on Safari). **Voice input:** one clip ≤ 5 min (~1.2 MB) posted to `API-093`, transcribed
synchronously, shown for editing (RULE-010). **Meetings:** the recorder cuts **5-minute chunks**, each uploaded to R2 at once
(`API-084/085`) and transcribed by a job; an interruption keeps every uploaded chunk (RULE-034). On finish, chunk
transcripts are joined, then the light model writes the summary and the agent model writes the MoM draft. **Uploaded meeting
files** (FR-039) are split into chunks by a job using a bundled `ffmpeg` binary (phase 05 spike to confirm it fits the
300 s / bundle limits; fallback: split in the browser with WebCodecs).

## Consequences
- Positive:
- Lowest cost (owner pays ~US$0.04–0.11 per audio hour), provider swappable if Arabic accuracy is poor.
- Chunking gives resilience and keeps every request small.
- Negative / trade-offs:
- One more processor receives audio (shown in the transfer notice and processor list).
- Accuracy for Gulf Arabic is unproven until phase 08 measurement.
- Follow-ups:
- Phase 05 spike (labelled, outside `src/`): ffmpeg in a Vercel function on a 3-hour file.
- Phase 08: NFR-018 test with 10 owner recordings; if < 90 %, try another speech connection.

## Amendment (CR-005, 2026-11-27): `mediabunny` replaces ffmpeg for splitting uploaded meetings

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- **Changed decision** (DEV-55): uploaded meeting files are split by the `meeting.split` job in plain TypeScript with
  **`mediabunny`** (MPL-2.0, used unmodified), not with a bundled `ffmpeg` binary. It reads the duration and copies the
  encoded packets into pieces of 5 minutes or less (MP3 → MP3, AAC → M4A, Opus/Vorbis → WebM, PCM → WAV) without decoding;
  pieces are shorter for high-bitrate files so each stays under 20 MB (the speech provider's limit is 25 MB), at most 36.
  No native binary has to fit the Vercel bundle or CI. The browser WebCodecs fallback is not needed.
- The phase 05 spike result is recorded in `docs/05-development/progress.md` (DEV-55) instead of a spike folder: a 3-hour
  WAV is probed and split in milliseconds in tests. A 300 MB file on Vercel is checked on staging in phase 08 (TD-034).
- Transcription retries are 30 s, 2 min, 5 min per chunk; the summary and MoM are retried after 1, 5 and 15 minutes; the MoM
  uses the Coordinator agent's model (DEV-63). Speech-to-text use is metered in `ai_usage.audio_seconds` (DEV-92).

Approval: **owner decision 2026-11-23** ("DEV-55: accepted. `mediabunny` replaces ffmpeg for splitting meeting audio").

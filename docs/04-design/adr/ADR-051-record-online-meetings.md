# ADR-051 — Online meetings are recorded in the person's browser, with video as an extra file beside the sound

| Field | Value |
|---|---|
| Status | **Accepted** (CR-037, merged 2026-12-31). Extends [ADR-008](ADR-008-speech-to-text.md) and [ADR-006](ADR-006-file-storage.md) |
| Date | 2026-12-31 |
| Deciders | The owner (decision of 2026-12-31), solution-architect, security-reviewer |
| Related | BR-011, BR-018; RULE-033..RULE-036, RULE-175..RULE-180; FR-193..FR-197; EC-357..EC-364; US-173..US-176; API-083..API-085, API-272, API-273; R-56; SEC-107, SEC-108 |

## Context
- A page can ask the person to share a tab, a window or the screen, with its sound
  ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)). The person chooses each time; a page can never do it alone. The sound can be missing although it was asked for, so
  it has to be checked.
- The sound is delivered by Chrome and Edge on a computer; not by Firefox, Safari or browsers on phones
  ([support table](https://caniuse.com/mdn-api_mediadevices_getdisplaymedia_audio_capture_support), read on 2026-12-31).
- Assistants that join by a link cost about 0.50 US dollars an hour ([one provider](https://www.recall.ai/product/meeting-bot-api)); Teams holds them in the lobby
  ([report](https://meetingstack.io/insights/teams-blocking-bots/)) and Zoom wants a signed-in person who stays in the meeting
  ([report](https://www.meetingbaas.com/en/blog/zoom-obf-token-changes)).

## Options

| Question | Option | For | Against |
|---|---|---|---|
| Way | **A. Record in the browser** | Every platform; no link; no other company hears the meeting; no cost per hour | Only Chrome and Edge on a computer; the person must be in the meeting |
| | B. Assistant that joins by a link | Works without the person | Cost, another processor of private talks, refused by Teams and Zoom rules |
| | C. Transcripts of Meet, Teams, Zoom | Names of the speakers | Paid plans of the customer; three links to build and keep |
| Video | **A. Own file for each 5 minutes, beside the sound of the same 5 minutes** | The way from sound to minutes stays as it is; an interruption loses at most 5 minutes; fits the store's limit per file | The player goes from part to part |
| | B. One file for the meeting | One download | Lost when the browser closes; too big for the store |

## Decision
Way A and video A.
- The sound of the shared tab, window or screen and the microphone are mixed in the browser into one track. That track is recorded as today (32 kbit/s, parts of 5 minutes) and goes through the same
  transcription. The video is never sent to an AI provider.
- **CR-039 (owner decision 2026-12-31):** the page takes a few still pictures of the shared meeting. Our server sends each to a model of the connected provider that reads pictures, keeps the names only and
  never stores the picture. Text in a picture is data, never an order (RULE-069).
- With video, a second recorder writes the picture with the same mixed sound: at most 1280 × 720, 15 pictures a second, about 1 Mbit/s **(P)**. A part has at most 48 MB **(P)**.
- The clock of the recorder runs on the recorded data, because browsers slow down the timers of a tab in the background.
- `Permissions-Policy` allows `display-capture` for our own site only.
- Video parts are stored under the meeting's own prefix, so deletion, Trash, export and the closing of an account take them along. API-272 gives the parts of a recording (sound, and video if
  there is one) with their start times and signed addresses that live one hour; the page plays them one after the other beside the text of the same part.
- The bytes of video count in the account's storage. When the storage of the plan is full, no video is accepted; the sound goes on.
- After each stored file the use is compared with the marks of 80 % and 100 %; the notices use the existing notifications, once for each time a mark is passed.
- The Coordinator gets two reading tools: find my meetings, and read one meeting (minutes, and the transcript inside the same data marks as today, RULE-069). They run with the person's own account and
  rights and change nothing. API-273 starts the preparation of the minutes again, only for a meeting where it failed.

## Consequences
- Good: works with any meeting service; one code path for the minutes.
- Bad: other sounds of the computer are recorded when the whole screen is shared; the page says so.
- **To check with a real meeting:** Meet in a tab with headphones, and Teams or Zoom as an app on Windows with the sound of the system. The tests use Chromium's simulated screen and microphone.
